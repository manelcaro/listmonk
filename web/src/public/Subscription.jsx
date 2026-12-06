import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, download } from '../api.js';
import { useLoad } from '../ui.jsx';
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
      <h1>Manage preferences</h1>
      {data.AllowPreferences ? (
        <>
          <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={256} required /></label>
          {subs.length ? (
            <>
              <h2>Subscriptions</h2>
              <p className="muted">Uncheck a list to unsubscribe from it.</p>
              <ul className="plain">
                {subs.map((s) => (
                  <li key={s.uuid}>
                    <label className="check-field">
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
        <label className="check-field small">
          <input type="checkbox" checked={blocklist} onChange={(e) => setBlocklist(e.target.checked)} required={!data.AllowPreferences} />
          <span>Unsubscribe from all lists and never receive e-mails from here again.</span>
        </label>
      ) : null}
      <p><button type="submit" disabled={busy}>Save</button></p>
      {error ? <p className="notice error">{error}</p> : null}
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
    if (action === 'wipe' && !window.confirm('Delete all your data permanently? This cannot be undone.')) return;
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
    <form onSubmit={onSubmit} className="data-form">
      <h2>Privacy and data</h2>
      {data.AllowExport ? (
        <label className="check-field">
          <input type="radio" name="data-action" value="export" checked={action === 'export'} onChange={() => setAction('export')} required />
          <span><strong>Export your data</strong><br />Download your profile, subscriptions, and activity as a JSON file.</span>
        </label>
      ) : null}
      {data.AllowWipe ? (
        <label className="check-field">
          <input type="radio" name="data-action" value="wipe" checked={action === 'wipe'} onChange={() => setAction('wipe')} required />
          <span><strong>Wipe your data</strong><br />Delete your subscriptions and your data. Campaign statistics stay without your identity.</span>
        </label>
      ) : null}
      <p><button type="submit" className="secondary" disabled={busy || !action}>Continue</button></p>
      {error ? <p className="notice error">{error}</p> : null}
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
        <h1>Manage preferences</h1>
        <p>A link to manage your preferences and data will be e-mailed to you. The link expires after a short time.</p>
        <p><button type="button" disabled={busy} onClick={() => post(apiPath(data.ManageURL), { action: 'request-manage' })}>Send the link</button></p>
      </section>
    );
  } else if (data && !data.ShowManage) {
    content = (
      <section>
        <h1>Unsubscribe</h1>
        <p>Do you want to unsubscribe from this mailing list?</p>
        <p><button type="button" disabled={busy} onClick={() => post(apiPath(data.UnsubURL), {})}>Unsubscribe</button></p>
        {data.AllowManage ? <p><Link to={localPath(data.ManageURL)}>Manage preferences</Link></p> : null}
      </section>
    );
  } else if (data) {
    content = (
      <>
        {data.AllowPreferences || data.AllowBlocklist ? <ManageForm data={data} path={path} onDone={setOutcome} /> : <h1>Manage preferences</h1>}
        {data.AllowExport || data.AllowWipe ? <DataForm data={data} onDone={setOutcome} /> : null}
      </>
    );
  }

  return (
    <PublicLayout>
      {state.loading ? <p className="muted">Loading.</p> : null}
      {state.error ? <p className="notice error">{state.error}</p> : null}
      {content}
      {error ? <p className="notice error">{error}</p> : null}
    </PublicLayout>
  );
}
