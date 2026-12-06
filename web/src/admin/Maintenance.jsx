import { useEffect, useState } from 'react';
import { api, download, qs } from '../api.js';
import {
  Field, Notice, PageHead, confirmAction, useAction, useLoad, useToast,
} from '../ui.jsx';
import { useSession } from './session.jsx';
import { awaitRestart } from './settings/common.jsx';
import './settings.css';

// 'YYYY-MM-DD' for today minus n days, the value format of <input type="date">.
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

const toRFC3339 = (date) => new Date(date).toISOString();

function Result({ text }) {
  return text ? <p className="muted small">{text}</p> : null;
}

function Subscribers() {
  const toast = useToast();
  const act = useAction();
  const [type, setType] = useState('orphan');
  const [result, setResult] = useState('');

  async function run() {
    const label = type === 'orphan' ? 'orphan subscribers (not in any list)' : 'blocklisted subscribers';
    if (!confirmAction(`Delete all ${label}? This cannot be undone.`)) return;
    const out = await act.run(() => api(`/api/maintenance/subscribers/${type}`, { method: 'DELETE' }));
    if (out === undefined) return;
    const msg = `Deleted ${out?.count ?? 0} ${label}.`;
    setResult(msg);
    toast(msg);
  }

  return (
    <section className="box settings-box">
      <h3>Subscribers</h3>
      <div className="maint-row">
        <Field label="Data" help="Orphan subscribers are not subscribed to any list.">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="orphan">Orphan subscribers</option>
            <option value="blocklisted">Blocklisted subscribers</option>
          </select>
        </Field>
        <div className="actions">
          <button type="button" className="danger" disabled={act.busy} onClick={run}>{act.busy ? 'Deleting' : 'Delete'}</button>
        </div>
      </div>
      <Notice error={act.error} />
      <Result text={result} />
    </section>
  );
}

function Subscriptions() {
  const toast = useToast();
  const act = useAction();
  const [date, setDate] = useState(daysAgo(7));
  const [result, setResult] = useState('');

  async function run() {
    if (!date) return;
    if (!confirmAction(`Delete unconfirmed opt-in subscriptions older than ${date}? This cannot be undone.`)) return;
    const path = `/api/maintenance/subscriptions/unconfirmed${qs({ before_date: toRFC3339(date) })}`;
    const out = await act.run(() => api(path, { method: 'DELETE' }));
    if (out === undefined) return;
    const msg = `Deleted ${out?.count ?? 0} unconfirmed subscriptions.`;
    setResult(msg);
    toast(msg);
  }

  return (
    <section className="box settings-box">
      <h3>Subscriptions</h3>
      <div className="maint-row">
        <Field label="Data">
          <select value="optin" disabled>
            <option value="optin">Unconfirmed double opt-in subscriptions</option>
          </select>
        </Field>
        <Field label="Older than">
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="actions">
          <button type="button" className="danger" disabled={act.busy || !date} onClick={run}>{act.busy ? 'Deleting' : 'Delete'}</button>
        </div>
      </div>
      <Notice error={act.error} />
      <Result text={result} />
    </section>
  );
}

const ANALYTICS = { all: 'All analytics', views: 'Campaign views', clicks: 'Link clicks' };

function Analytics() {
  const toast = useToast();
  const del = useAction();
  const exp = useAction();
  const [type, setType] = useState('all');
  const [date, setDate] = useState(daysAgo(7));
  const [expType, setExpType] = useState('views');
  const [expDate, setExpDate] = useState(daysAgo(30));
  const [result, setResult] = useState('');

  async function remove() {
    if (!date) return;
    if (!confirmAction(`Delete ${ANALYTICS[type].toLowerCase()} older than ${date}? This cannot be undone.`)) return;
    const path = `/api/maintenance/analytics/${type}${qs({ before_date: toRFC3339(date) })}`;
    const out = await del.run(() => api(path, { method: 'DELETE' }));
    if (out === undefined) return;
    const msg = `Deleted ${ANALYTICS[type].toLowerCase()} older than ${date}.`;
    setResult(msg);
    toast(msg);
  }

  async function exportCSV() {
    if (!expDate) return;
    const path = `/api/maintenance/analytics/${expType}/export${qs({ since: toRFC3339(expDate) })}`;
    const out = await exp.run(async () => {
      await download(path, {}, `campaign_${expType}.csv`);
      return true;
    });
    if (out) toast('Export downloaded.');
  }

  return (
    <section className="box settings-box">
      <h3>Analytics</h3>
      <div className="maint-row">
        <Field label="Data">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(ANALYTICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Older than">
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="actions">
          <button type="button" className="danger" disabled={del.busy || !date} onClick={remove}>{del.busy ? 'Deleting' : 'Delete'}</button>
        </div>
      </div>
      <Notice error={del.error} />
      <Result text={result} />

      <h4>Export</h4>
      <div className="maint-row">
        <Field label="Data">
          <select value={expType} onChange={(e) => setExpType(e.target.value)}>
            <option value="views">Campaign views</option>
            <option value="clicks">Link clicks</option>
          </select>
        </Field>
        <Field label="From date">
          <input type="date" required value={expDate} onChange={(e) => setExpDate(e.target.value)} />
        </Field>
        <div className="actions">
          <button type="button" disabled={exp.busy || !expDate} onClick={exportCSV}>{exp.busy ? 'Exporting' : 'Export CSV'}</button>
        </div>
      </div>
      <Notice error={exp.error} />
    </section>
  );
}

function Database() {
  const toast = useToast();
  const { reload: reloadSession } = useSession();
  const settings = useLoad('/api/settings');
  const save = useAction();
  const [form, setForm] = useState(null);
  const [restarting, setRestarting] = useState(false);

  useEffect(() => {
    if (!settings.data) return;
    const db = settings.data['maintenance.db'] || {};
    setForm({ vacuum: Boolean(db.vacuum), vacuum_cron_interval: db.vacuum_cron_interval || '0 2 * * *' });
  }, [settings.data]);

  async function onSubmit(e) {
    e.preventDefault();
    const out = await save.run(() => api('/api/settings/maintenance.db', { method: 'PUT', body: form }));
    if (out === undefined) return;
    if (out && out.needs_restart) {
      toast('Settings saved. Pause the running campaigns and reload the app to apply them.');
    } else {
      setRestarting(true);
      const ok = await awaitRestart();
      setRestarting(false);
      toast(ok ? 'Settings saved.' : 'Settings saved, but the app did not answer after the restart.', ok ? 'ok' : 'error');
    }
    settings.reload();
    reloadSession();
  }

  const busy = save.busy || restarting;
  return (
    <form className="box settings-box" onSubmit={onSubmit}>
      <h3>Database</h3>
      <h4>VACUUM</h4>
      <p className="muted small">
        Periodically run VACUUM ANALYZE on the database to reclaim space and refresh the query planner statistics.
      </p>
      {settings.error ? <Notice error={settings.error} /> : null}
      {form ? (
        <fieldset className="plain-fieldset" disabled={busy}>
          <div className="maint-row">
            <label className="check-field">
              <input type="checkbox" checked={form.vacuum} onChange={(e) => setForm((f) => ({ ...f, vacuum: e.target.checked }))} />
              <span>Enabled</span>
            </label>
            <Field label="Cron interval">
              <input
                placeholder="0 2 * * *"
                pattern="((\*|[0-9,\-\/]+)\s+){4}(\*|[0-9,\-\/]+)"
                required={form.vacuum}
                disabled={!form.vacuum}
                value={form.vacuum_cron_interval}
                onChange={(e) => setForm((f) => ({ ...f, vacuum_cron_interval: e.target.value }))}
              />
            </Field>
            <div className="actions">
              <button type="submit" disabled={busy}>{restarting ? 'Restarting' : (save.busy ? 'Saving' : 'Save')}</button>
            </div>
          </div>
        </fieldset>
      ) : null}
      <Notice error={save.error} />
    </form>
  );
}

export function Maintenance() {
  const { can } = useSession();
  const canMaintain = can('settings:maintain');
  const canDB = can('settings:manage') && can('settings:get');

  return (
    <>
      <PageHead title="Maintenance" />
      <p className="muted">
        Free up database space by deleting unused data. These actions are permanent and cannot be undone.
      </p>
      {canMaintain ? (
        <>
          <Subscribers />
          <Subscriptions />
          <Analytics />
        </>
      ) : <Notice error="Maintenance needs the settings:maintain permission." />}
      {canDB ? <Database /> : null}
    </>
  );
}
