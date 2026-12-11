import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useLoad , Button } from '../ui.jsx';
import PublicLayout from './Layout.jsx';

const HCAPTCHA_SRC = 'https://js.hcaptcha.com/1/api.js';

function Altcha({ onPayload }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    import('altcha').then(() => alive && setReady(true));
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || !ready) return undefined;
    const onChange = (e) => onPayload(e.detail?.state === 'verified' ? e.detail.payload || '' : '');
    el.addEventListener('statechange', onChange);
    return () => el.removeEventListener('statechange', onChange);
  }, [ready, onPayload]);
  return <altcha-widget ref={ref} challenge="/api/public/captcha/altcha" />;
}

function HCaptcha({ siteKey }) {
  useEffect(() => {
    if (document.querySelector(`script[src="${HCAPTCHA_SRC}"]`)) {
      window.hcaptcha?.render?.(document.querySelector('.h-captcha'));
      return;
    }
    const s = document.createElement('script');
    s.src = HCAPTCHA_SRC;
    s.async = true;
    s.defer = true;
    document.head.appendChild(s);
  }, [siteKey]);
  return <div className="h-captcha" data-sitekey={siteKey} />;
}

// Messages for the redirect Go sends after a plain HTML form posts to /subscription/form.
const RESULTS = {
  subscribed: 'public.subConfirmed',
  optin: 'public.subOptinPending',
};
const resultText = (key) => (RESULTS[key] ? t(RESULTS[key]) : '');

export default function SubscribeForm() {
  const [params] = useSearchParams();
  const form = useLoad('/api/public/subscription/form');
  const [selected, setSelected] = useState(null);
  const [altcha, setAltcha] = useState('');
  const [result, setResult] = useState(resultText(params.get('result')));
  const [error, setError] = useState(params.get('error') || '');
  const [busy, setBusy] = useState(false);

  const lists = form.data?.lists || [];
  const captcha = form.data?.captcha || {};
  const checked = selected || new Set(lists.map((l) => l.uuid));

  async function onSubmit(event) {
    event.preventDefault();
    const f = new FormData(event.target);
    let captchaValue = '';
    if (captcha.provider === 'altcha') captchaValue = altcha || f.get('altcha') || '';
    if (captcha.provider === 'hcaptcha') captchaValue = f.get('h-captcha-response') || '';
    setBusy(true);
    setError('');
    try {
      const data = await api('/api/public/subscription/form', {
        method: 'POST',
        body: {
          email: f.get('email'),
          name: f.get('name'),
          list_uuids: [...checked],
          nonce: f.get('nonce') || '',
          captcha: captchaValue,
        },
      });
      setResult(data?.message || resultText('subscribed'));
    } catch (err) {
      setError(err.message);
      if (captcha.provider === 'hcaptcha') window.hcaptcha?.reset?.();
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <PublicLayout>
        <h1>{t('globals.buttons.subscribe')}</h1>
        <p>{result}</p>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <h1>{t('globals.buttons.subscribe')}</h1>
      {form.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : null}
      {form.error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{form.error}</p> : null}
      {form.data && !lists.length ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{t('public.noListsAvailable')}</p> : null}
      {lists.length ? (
        <form onSubmit={onSubmit}>
          <label className="my-2 flex flex-col gap-1.5"><span>{t('globals.fields.email')}</span><input name="email" type="email" required autoFocus  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"/></label>
          <input name="nonce" className="hidden h-9 w-full rounded-md border border-input bg-background px-2 text-sm" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          <label className="my-2 flex flex-col gap-1.5"><span>{t('public.subName')}</span><input name="name" maxLength={2000}  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"/></label>
          <h2>{t('globals.terms.lists')}</h2>
          <ul className="m-0 list-none p-0">
            {lists.map((l) => (
              <li key={l.uuid}>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={checked.has(l.uuid)}
                    onChange={() => {
                      const next = new Set(checked);
                      if (next.has(l.uuid)) next.delete(l.uuid); else next.add(l.uuid);
                      setSelected(next);
                    }}
                  />
                  <span>{l.name}</span>
                </label>
                {form.data.enable_public_archive ? (
                  <a className="inline-flex items-center" href={`/archive/list/${l.uuid}.xml`}><img src="/public/static/rss.svg" alt="RSS" /></a>
                ) : null}
                {l.description ? <p className="text-muted-foreground text-sm">{l.description}</p> : null}
              </li>
            ))}
          </ul>
          {captcha.provider === 'altcha' ? <Altcha onPayload={setAltcha} /> : null}
          {captcha.provider === 'hcaptcha' ? <HCaptcha siteKey={captcha.key} /> : null}
          <p><Button type="submit" disabled={busy || !checked.size} variant="default">{t('globals.buttons.subscribe')}</Button></p>
          {error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{error}</p> : null}
          {form.data.enable_public_archive ? <p className="text-right"><Link to="/archive">{t('public.archiveTitle')}</Link></p> : null}
        </form>
      ) : null}
    </PublicLayout>
  );
}
