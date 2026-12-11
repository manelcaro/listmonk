import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, download } from '../api.js';
import { t, tc } from '../i18n.js';
import { useLoad , Button } from '../ui.jsx';
import PublicLayout, { Outcome } from './Layout.jsx';

// Turns a signed subscriber URL from Go into the same path on this origin.
function localPath(signed) {
  try {
    const u = new URL(signed, window.location.origin);
    return u.pathname + u.search;
  } catch {
    return '';
  }
}

// The JSON endpoint for a signed subscriber path. Go checks the signature against the original path.
function apiPath(signed) {
  return `/api/public${localPath(signed)}`;
}

function ManageForm({ data, path, onDone }) {
  const subs = (data.Subscriptions || []).filter((s) => s.subscription_status !== 'unsubscribed');
  const [name, setName] = useState(data.Subscriber?.name || '');
  const [lists, setLists] = useState(new Set(subs.map((s) => s.uuid)));
  const [blocklist, setBlocklist] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone(await api(path, { method: 'POST', body: { name, list_uuids: [...lists], blocklist } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <h1>{t('public.managePrefs')}</h1>
      {data.AllowPreferences ? (
        <>
          <label className="my-2 flex flex-col gap-1.5"><span>{t('globals.fields.name')}</span><input value={name} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setName(e.target.value)} maxLength={256} required /></label>
          {subs.length ? (
            <>
              <h2>{tc('globals.terms.subscriptions', 2)}</h2>
              <p className="text-muted-foreground">{t('public.managePrefsUnsub')}</p>
              <ul className="m-0 list-none p-0">
                {subs.map((s) => (
                  <li key={s.uuid}>
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={lists.has(s.uuid)}
                        onChange={() => {
                          const next = new Set(lists);
                          if (next.has(s.uuid)) next.delete(s.uuid); else next.add(s.uuid);
                          setLists(next);
                        }}
                      />
                      <span>{s.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : null}
      {data.AllowBlocklist ? (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={blocklist} onChange={(e) => setBlocklist(e.target.checked)} required={!data.AllowPreferences} />
          <span>{t('public.unsubFull')}</span>
        </label>
      ) : null}
      <p><Button type="submit" disabled={busy} variant="default">{t('globals.buttons.save')}</Button></p>
      {error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{error}</p> : null}
    </form>
  );
}

function DataForm({ data, onDone }) {
  const [action, setAction] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (action === 'wipe' && !window.confirm(t('public.privacyConfirmWipe'))) return;
    setBusy(true);
    try {
      if (action === 'export') {
        await download(apiPath(data.ExportURL), { method: 'POST' }, 'data.json');
      } else {
        onDone(await api(apiPath(data.WipeURL), { method: 'POST' }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 border-t border-border pt-2">
      <h2>{t('public.privacyTitle')}</h2>
      {data.AllowExport ? (
        <label className="flex items-start gap-2">
          <input type="radio" name="data-action" value="export" checked={action === 'export'} onChange={() => setAction('export')} required />
          <span><strong>{t('public.privacyExport')}</strong><br />{t('public.privacyExportDownloadHelp')}</span>
        </label>
      ) : null}
      {data.AllowWipe ? (
        <label className="flex items-start gap-2">
          <input type="radio" name="data-action" value="wipe" checked={action === 'wipe'} onChange={() => setAction('wipe')} required />
          <span><strong>{t('public.privacyWipe')}</strong><br />{t('public.privacyWipeHelp')}</span>
        </label>
      ) : null}
      <p><Button type="submit" disabled={busy || !action} variant="outline">{t('globals.buttons.continue')}</Button></p>
      {error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{error}</p> : null}
    </form>
  );
}

export default function Subscription() {
  const { campUUID, subUUID } = useParams();
  const { search } = useLocation();
  const path = `/api/public/subscription/${campUUID}/${subUUID}${search}`;
  const state = useLoad(path);
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function post(target, body) {
    setBusy(true);
    setError('');
    try {
      setOutcome(await api(target, { method: 'POST', body }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const data = state.data;
  let content = null;
  if (outcome) {
    content = <Outcome data={outcome} />;
  } else if (data?.message) {
    content = <Outcome data={data} />;
  } else if (data?.ShowManageReq) {
    content = (
      <section>
        <h1>{t('public.managePrefs')}</h1>
        <p>{t('public.manageReqHelp')}</p>
        <p><Button type="button" disabled={busy} variant="default" onClick={() => post(apiPath(data.ManageURL), { action: 'request-manage' })}>{t('public.manageReq')}</Button></p>
      </section>
    );
  } else if (data && !data.ShowManage) {
    content = (
      <section>
        <h1>{t('public.unsubscribeTitle')}</h1>
        <p>{t('public.unsubHelp')}</p>
        <p><Button type="button" disabled={busy} variant="default" onClick={() => post(apiPath(data.UnsubURL), {})}>{t('globals.buttons.unsubscribe')}</Button></p>
        {data.AllowManage ? <p><Link to={localPath(data.ManageURL)}>{t('public.managePrefs')}</Link></p> : null}
      </section>
    );
  } else if (data) {
    content = (
      <>
        {data.AllowPreferences || data.AllowBlocklist ? <ManageForm data={data} path={path} onDone={setOutcome} /> : <h1>{t('public.managePrefs')}</h1>}
        {data.AllowExport || data.AllowWipe ? <DataForm data={data} onDone={setOutcome} /> : null}
      </>
    );
  }

  return (
    <PublicLayout>
      {state.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : null}
      {state.error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{state.error}</p> : null}
      {content}
      {error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{error}</p> : null}
    </PublicLayout>
  );
}
