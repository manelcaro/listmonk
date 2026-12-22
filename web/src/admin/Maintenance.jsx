import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { api, download, qs } from '../api.js';
import { t, tc, ts } from '../i18n.js';
import {
  Notice, PageHead, confirmAction, useAction, useLoad, useToast, Button } from '../ui.jsx';
import { useSession } from './session.jsx';

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

const toRFC3339 = (date) => new Date(date).toISOString();

function Result({ text }) {
  return text ? <p className="text-sm text-muted-foreground">{text}</p> : null;
}

const rowClass = 'grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6.5rem]';

function Choice({ id, label, value, onChange, options, disabled }) {
  return (
    <div className="flex min-w-48 flex-1 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="w-full bg-background">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function DateField({ id, label, value, onChange }) {
  return (
    <div className="flex min-w-48 flex-1 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="date" required value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Subscribers() {
  const toast = useToast();
  const act = useAction();
  const [type, setType] = useState('orphan');
  const [result, setResult] = useState('');

  async function run() {
    const confirmKey = { orphan: 'maintenance.confirmDeleteOrphans', blocklisted: 'maintenance.confirmDeleteBlocklisted', deleted: 'maintenance.confirmDeleteDeleted' }[type];
    if (!confirmAction(t(confirmKey))) return;
    const out = await act.run(() => api(`/api/maintenance/subscribers/${type}`, { method: 'DELETE' }));
    if (out === undefined) return;
    const count = out?.count ?? 0;
    const doneKey = { orphan: 'maintenance.deletedOrphans', blocklisted: 'maintenance.deletedBlocklisted', deleted: 'maintenance.deletedDeleted' }[type];
    const msg = tc(doneKey, count === 1 ? 1 : 2, { num: count });
    setResult(msg);
    toast(msg);
  }

  return (
    <section className="mb-4 rounded-md border border-border bg-card p-4">
      <h2 className="m-0 mb-3 text-base font-medium">{t('globals.terms.subscribers')}</h2>
      <div className={rowClass}>
        <div className="min-w-0 sm:col-span-2">
          <Choice
            id="maint-sub-type"
            label={t('globals.fields.data')}
            value={type}
            onChange={setType}
            options={[
              ['orphan', t('maintenance.orphanSubscribers')],
              ['blocklisted', t('maintenance.blocklistedSubscribers')],
              ['deleted', t('maintenance.deletedSubscribers')],
            ]}
          />
        </div>
        <Button type="button" className="sm:col-start-3 sm:justify-self-center" disabled={act.busy} onClick={run} variant="destructive">{act.busy ? t('globals.buttons.deleting') : t('globals.buttons.delete')}</Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t('maintenance.orphanSubscribersHelp')}</p>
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
    <section className="mb-4 rounded-md border border-border bg-card p-4">
      <h2 className="m-0 mb-3 text-base font-medium">{tc('globals.terms.subscriptions', 2)}</h2>
      <div className={rowClass}>
        <Choice
          id="maint-subscr-type"
          label={t('globals.fields.data')}
          value="optin"
          onChange={() => {}}
          disabled
          options={[['optin', t('maintenance.maintenance.unconfirmedOptins')]]}
        />
        <DateField id="maint-subscr-date" label={t('globals.fields.olderThan')} value={date} onChange={setDate} />
        <Button type="button" className="sm:justify-self-center" disabled={act.busy || !date} onClick={run} variant="destructive">{act.busy ? t('globals.buttons.deleting') : t('globals.buttons.delete')}</Button>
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
    <section className="mb-4 rounded-md border border-border bg-card p-4">
      <h2 className="m-0 mb-3 text-base font-medium">{t('globals.terms.analytics')}</h2>
      <div className={`${rowClass} gap-y-3`}>
        <Choice
          id="maint-analytics-type"
          label={t('globals.fields.data')}
          value={type}
          onChange={setType}
          options={Object.entries(analyticsNames())}
        />
        <DateField id="maint-analytics-date" label={t('globals.fields.olderThan')} value={date} onChange={setDate} />
        <Button type="button" className="sm:justify-self-center" disabled={del.busy || !date} onClick={remove} variant="destructive">{del.busy ? t('globals.buttons.deleting') : t('globals.buttons.delete')}</Button>
        <div className="sm:col-span-3">
          <Notice error={del.error} />
          <Result text={result} />
          <h3 className="mt-4 mb-3 text-sm font-medium">{t('globals.buttons.export')}</h3>
        </div>
        <Choice
          id="maint-export-type"
          label={t('globals.fields.data')}
          value={expType}
          onChange={setExpType}
          options={[
            ['views', t('dashboard.campaignViews')],
            ['clicks', t('dashboard.linkClicks')],
          ]}
        />
        <div className="flex w-full flex-col gap-1.5">
          <Label htmlFor="maint-export-date">{t('maintenance.fromDate')}</Label>
          <Input id="maint-export-date" type="date" required value={expDate} onChange={(e) => setExpDate(e.target.value)} />
        </div>
        <Button type="button" className="sm:justify-self-center" disabled={exp.busy || !expDate} onClick={exportCSV}>{exp.busy ? t('maintenance.exporting') : t('globals.buttons.exportCsv')}</Button>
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

  useEffect(() => {
    if (!settings.data) return;
    const db = settings.data['maintenance.db'] || {};
    setForm({ vacuum: Boolean(db.vacuum), vacuum_cron_interval: db.vacuum_cron_interval || '0 2 * * *' });
  }, [settings.data]);

  async function onSubmit(e) {
    e.preventDefault();
    const out = await save.run(() => api('/api/settings/maintenance.db', { method: 'PUT', body: form }));
    if (out === undefined) return;
    if (out && out.pending) {
      toast(t('maintenance.savedNeedsRestart'));
    } else {
      toast(t('settings.page.saved'), 'ok');
    }
    settings.reload();
    reloadSession();
  }

  const busy = save.busy;
  return (
    <form className="mb-4 rounded-md border border-border bg-card p-4" onSubmit={onSubmit}>
      <h2 className="m-0 mb-3 text-base font-medium">{t('globals.terms.database')}</h2>
      <h3 className="m-0 mb-1 text-sm font-medium">{t('maintenance.database.vacuum')}</h3>
      <p className="mb-3 text-sm text-muted-foreground">{t('maintenance.vacuumIntro')}</p>
      {settings.error ? <Notice error={settings.error} /> : null}
      {form ? (
        <fieldset className="m-0 min-w-0 border-0 p-0" disabled={busy}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex h-8 items-center gap-3">
              <Switch id="maint-vacuum" checked={form.vacuum} onCheckedChange={(vacuum) => setForm((f) => ({ ...f, vacuum }))} />
              <Label htmlFor="maint-vacuum">{t('globals.terms.enabled')}</Label>
            </div>
            <div className="flex min-w-48 flex-1 flex-col gap-1.5">
              <Label htmlFor="maint-vacuum-cron">{t('settings.maintenance.cron')}</Label>
              <Input
                id="maint-vacuum-cron"
                placeholder="0 2 * * *"
                pattern="((\*|[0-9,\-\/]+)\s+){4}(\*|[0-9,\-\/]+)"
                required={form.vacuum}
                disabled={!form.vacuum}
                value={form.vacuum_cron_interval}
                onChange={(e) => setForm((f) => ({ ...f, vacuum_cron_interval: e.target.value }))}
              />
            </div>
            <Button type="submit" disabled={busy}>{save.busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</Button>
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
      <p className="mb-4 text-sm text-muted-foreground">{t('maintenance.intro')}</p>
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
