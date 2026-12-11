import { useEffect, useState } from 'react';
import { api, download, qs } from '../api.js';
import { t, tc, ts } from '../i18n.js';
import {
  Field, Notice, PageHead, confirmAction, useAction, useLoad, useToast, Button } from '../ui.jsx';
import { useSession } from './session.jsx';
import { awaitRestart } from './settings/common.jsx';

// 'YYYY-MM-DD' for today minus n days, the value format of <input type="date" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">.
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

const toRFC3339 = (date) => new Date(date).toISOString();

function Result({ text }) {
  return text ? <p className="text-muted-foreground text-sm">{text}</p> : null;
}

function Subscribers() {
  const toast = useToast();
  const act = useAction();
  const [type, setType] = useState('orphan');
  const [result, setResult] = useState('');

  async function run() {
    const orphan = type === 'orphan';
    if (!confirmAction(t(orphan ? 'maintenance.confirmDeleteOrphans' : 'maintenance.confirmDeleteBlocklisted'))) return;
    const out = await act.run(() => api(`/api/maintenance/subscribers/${type}`, { method: 'DELETE' }));
    if (out === undefined) return;
    const count = out?.count ?? 0;
    // tc picks the plural for n > 1, like Go. Zero reads as a plural in English and Spanish.
    const msg = tc(orphan ? 'maintenance.deletedOrphans' : 'maintenance.deletedBlocklisted', count === 1 ? 1 : 2, { num: count });
    setResult(msg);
    toast(msg);
  }

  return (
    <section className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0">
      <h3>{t('globals.terms.subscribers')}</h3>
      <div className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <Field label={t('globals.fields.data')} help={t('maintenance.orphanSubscribersHelp')}>
          <select value={type} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setType(e.target.value)}>
            <option value="orphan">{t('maintenance.orphanSubscribers')}</option>
            <option value="blocklisted">{t('maintenance.blocklistedSubscribers')}</option>
          </select>
        </Field>
        <div className="mt-auto flex flex-wrap gap-1">
          <Button type="button" disabled={act.busy} onClick={run} variant="destructive">{act.busy ? t('globals.buttons.deleting') : t('globals.buttons.delete')}</Button>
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
    if (!confirmAction(ts('maintenance.confirmDeleteOptins', { date }))) return;
    const path = `/api/maintenance/subscriptions/unconfirmed${qs({ before_date: toRFC3339(date) })}`;
    const out = await act.run(() => api(path, { method: 'DELETE' }));
    if (out === undefined) return;
    const msg = ts('maintenance.deletedOptins', { num: out?.count ?? 0 });
    setResult(msg);
    toast(msg);
  }

  return (
    <section className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0">
      <h3>{tc('globals.terms.subscriptions', 2)}</h3>
      <div className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <Field label={t('globals.fields.data')}>
          <select value="optin" disabled className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
            <option value="optin">{t('maintenance.maintenance.unconfirmedOptins')}</option>
          </select>
        </Field>
        <Field label={t('globals.fields.olderThan')}>
          <input type="date" required value={date} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="mt-auto flex flex-wrap gap-1">
          <Button type="button" disabled={act.busy || !date} onClick={run} variant="destructive">{act.busy ? t('globals.buttons.deleting') : t('globals.buttons.delete')}</Button>
        </div>
      </div>
      <Notice error={act.error} />
      <Result text={result} />
    </section>
  );
}

const analyticsNames = () => ({ all: t('maintenance.allAnalytics'), views: t('dashboard.campaignViews'), clicks: t('dashboard.linkClicks') });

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
    if (!confirmAction(ts('maintenance.confirmDeleteOlder', { name: analyticsNames()[type], date }))) return;
    const path = `/api/maintenance/analytics/${type}${qs({ before_date: toRFC3339(date) })}`;
    const out = await del.run(() => api(path, { method: 'DELETE' }));
    if (out === undefined) return;
    const msg = ts('maintenance.deletedOlder', { name: analyticsNames()[type], date });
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
    if (out) toast(t('maintenance.exportDownloaded'));
  }

  return (
    <section className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0">
      <h3>{t('globals.terms.analytics')}</h3>
      <div className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <Field label={t('globals.fields.data')}>
          <select value={type} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setType(e.target.value)}>
            {Object.entries(analyticsNames()).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label={t('globals.fields.olderThan')}>
          <input type="date" required value={date} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="mt-auto flex flex-wrap gap-1">
          <Button type="button" disabled={del.busy || !date} onClick={remove} variant="destructive">{del.busy ? t('globals.buttons.deleting') : t('globals.buttons.delete')}</Button>
        </div>
      </div>
      <Notice error={del.error} />
      <Result text={result} />

      <h4>{t('globals.buttons.export')}</h4>
      <div className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <Field label={t('globals.fields.data')}>
          <select value={expType} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setExpType(e.target.value)}>
            <option value="views">{t('dashboard.campaignViews')}</option>
            <option value="clicks">{t('dashboard.linkClicks')}</option>
          </select>
        </Field>
        <Field label={t('maintenance.fromDate')}>
          <input type="date" required value={expDate} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setExpDate(e.target.value)} />
        </Field>
        <div className="mt-auto flex flex-wrap gap-1">
          <Button type="button" disabled={exp.busy || !expDate} onClick={exportCSV} variant="default">{exp.busy ? t('maintenance.exporting') : t('globals.buttons.exportCsv')}</Button>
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
      toast(t('maintenance.savedNeedsRestart'));
    } else {
      setRestarting(true);
      const ok = await awaitRestart();
      setRestarting(false);
      toast(ok ? t('settings.page.saved') : t('settings.page.savedNoAnswer'), ok ? 'ok' : 'error');
    }
    settings.reload();
    reloadSession();
  }

  const busy = save.busy || restarting;
  return (
    <form className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0" onSubmit={onSubmit}>
      <h3>{t('globals.terms.database')}</h3>
      <h4>{t('maintenance.database.vacuum')}</h4>
      <p className="text-muted-foreground text-sm">
        {t('maintenance.vacuumIntro')}
      </p>
      {settings.error ? <Notice error={settings.error} /> : null}
      {form ? (
        <fieldset className="m-0 min-w-0 border-0 p-0" disabled={busy}>
          <div className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={form.vacuum} onChange={(e) => setForm((f) => ({ ...f, vacuum: e.target.checked }))} />
              <span>{t('globals.terms.enabled')}</span>
            </label>
            <Field label={t('settings.maintenance.cron')}>
              <input 
                placeholder="0 2 * * *"
                pattern="((\*|[0-9,\-\/]+)\s+){4}(\*|[0-9,\-\/]+)"
                required={form.vacuum}
                disabled={!form.vacuum}
                value={form.vacuum_cron_interval}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setForm((f) => ({ ...f, vacuum_cron_interval: e.target.value }))}
              />
            </Field>
            <div className="mt-auto flex flex-wrap gap-1">
              <Button type="submit" disabled={busy} variant="default">{restarting ? t('globals.buttons.restarting') : (save.busy ? t('globals.buttons.saving') : t('globals.buttons.save'))}</Button>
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
      <PageHead title={t('globals.terms.maintenance')} />
      <p className="text-muted-foreground">
        {t('maintenance.intro')}
      </p>
      {canMaintain ? (
        <>
          <Subscribers />
          <Subscriptions />
          <Analytics />
        </>
      ) : <Notice error={ts('globals.messages.permissionDenied', { name: 'settings:maintain' })} />}
      {canDB ? <Database /> : null}
    </>
  );
}
