import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useLoad } from '../ui.jsx';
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
  subscribed: 'Thank you for subscribing.',
  optin: 'Check your inbox and confirm the subscription.',
};

export default function SubscribeForm() {
  const [params] = useSearchParams();
  const form = useLoad('/api/public/subscription/form');
  const [selected, setSelected] = useState(null);
  const [altcha, setAltcha] = useState('');
  const [result, setResult] = useState(RESULTS[params.get('result')] || '');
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
      setResult(data?.message || RESULTS.subscribed);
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
        <h1>Subscribe</h1>
        <p>{result}</p>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <h1>Subscribe</h1>
      {form.loading ? <p className="muted">Loading.</p> : null}
      {form.error ? <p className="notice error">{form.error}</p> : null}
      {form.data && !lists.length ? <p className="notice error">There are no public lists to subscribe to.</p> : null}
      {lists.length ? (
        <form onSubmit={onSubmit}>
          <label className="field"><span>E-mail</span><input name="email" type="email" required autoFocus /></label>
          <input name="nonce" className="nonce" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          <label className="field"><span>Name (optional)</span><input name="name" maxLength={2000} /></label>
          <h2>Lists</h2>
          <ul className="plain lists">
            {lists.map((l) => (
              <li key={l.uuid}>
                <label className="check-field">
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
                  <a className="rss" href={`/archive/list/${l.uuid}.xml`}><img src="/public/static/rss.svg" alt="RSS" /></a>
                ) : null}
                {l.description ? <p className="muted small">{l.description}</p> : null}
              </li>
            ))}
          </ul>
          {captcha.provider === 'altcha' ? <Altcha onPayload={setAltcha} /> : null}
          {captcha.provider === 'hcaptcha' ? <HCaptcha siteKey={captcha.key} /> : null}
          <p><button type="submit" disabled={busy || !checked.size}>Subscribe</button></p>
          {error ? <p className="notice error">{error}</p> : null}
          {form.data.enable_public_archive ? <p className="right"><Link to="/archive">Campaign archive</Link></p> : null}
        </form>
      ) : null}
    </PublicLayout>
  );
}
