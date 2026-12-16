import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../../api.js';
import { locale, t, tc, ts } from '../../i18n.js';
import {
  Check, Field, Notice, confirmAction, useAction, useLoad, useToast, Button } from '../../ui.jsx';
import {
  COLORS, LineChart, isoDaysAgo, nowISO, toPoints,
} from '../lists/charts.jsx';
import { useSession } from '../session.jsx';
import { avatarColor, copyText, fileExt, initials } from './shared.jsx';
import { templatesOf } from './form.jsx';

const num = (n) => Number(n || 0).toLocaleString(locale);
const statLink = 'text-foreground no-underline hover:text-primary';

function shortDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function ListMark({ name }) {
  return (
    <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white" style={{ background: avatarColor(name) }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

function LinkBars({ links }) {
  const rows = links || [];
  if (!rows.length) return <p className="text-sm text-muted-foreground">{t('analytics.chartNoLinks')}</p>;
  const max = Math.max(1, ...rows.map((l) => l.count || 0));
  return (
    <div className="flex flex-col gap-2">
      {rows.map((l, i) => (
        <div key={l.url} className="grid grid-cols-[minmax(8rem,16rem)_1fr] items-center gap-3">
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="truncate text-sm text-foreground no-underline hover:text-primary" title={l.url}>{l.url}</a>
          <span className="block h-3 rounded-sm" style={{ width: `${Math.max(2, ((l.count || 0) / max) * 100)}%`, background: COLORS[i % COLORS.length] }} />
        </div>
      ))}
    </div>
  );
}

export function OverviewTab({ camp, live }) {
  const { can } = useSession();
  const toast = useToast();
  const sent = live?.sent ?? camp.sent;
  const toSend = live?.to_send ?? camp.to_send;
  const pct = toSend ? Math.floor((sent / toSend) * 100) : 0;
  const lists = Array.isArray(camp.lists) ? camp.lists : [];
  const analytics = can('campaigns:get_analytics');
  const counter = (label, value, to) => (
    <div className="rounded-md border border-border bg-card p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-2 text-3xl font-semibold">{to ? <Link to={to} className={statLink}>{num(value)}</Link> : num(value)}</div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-border bg-card p-4">
        <h2 className="m-0 mb-3 text-base font-medium">{tc('globals.terms.campaign', 1)}</h2>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="m-0 font-medium">{camp.name}</p>
            <p className="m-0 text-sm text-muted-foreground">{camp.from_email}</p>
            <p className="m-0 text-sm text-muted-foreground">{ts('campaigns.overviewCreated', { date: shortDate(camp.created_at) })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {lists.length ? lists.map((l) => (l.id ? (
              <Link key={l.id} to={`/admin/subscribers/lists/${l.id}`} className="inline-flex items-center gap-1.5 text-sm text-foreground no-underline hover:text-primary">
                <ListMark name={l.name} />
                {l.name}
              </Link>
            ) : (
              <span key={l.name} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <ListMark name={l.name} />
                {ts('campaigns.deletedList', { name: l.name })}
              </span>
            ))) : <span className="text-sm text-muted-foreground">{t('campaigns.noLists')}</span>}
            <Button type="button" className="font-mono text-xs" title={t('globals.buttons.copy')} variant="outline" size="sm" onClick={() => copyText(camp.id, toast)}>{t('globals.fields.id')} {camp.id}</Button>
            <Button type="button" className="font-mono text-xs" title={t('globals.buttons.copy')} variant="outline" size="sm" onClick={() => copyText(camp.uuid, toast)}>{t('globals.fields.uuid')} {camp.uuid}</Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-md border border-border bg-card p-4">
          <div className="text-sm text-muted-foreground">{t('globals.terms.sent')}</div>
          <div className="mt-2 text-3xl font-semibold">{num(sent)}{toSend && camp.status !== 'finished' ? <span className="text-sm font-normal text-muted-foreground"> / {num(toSend)}</span> : null}</div>
          {camp.status === 'running' ? (
            <>
              <progress value={sent} max={toSend || 1} className="mt-2 w-full" aria-label={t('globals.terms.progress')} />
              <div className="text-sm text-muted-foreground">{pct}% · {Math.round(live?.rate || 0)} / {t('globals.terms.minuteShort')}</div>
            </>
          ) : null}
        </div>
        {counter(t('globals.terms.views'), camp.views, analytics ? `/admin/campaigns/analytics?id=${camp.id}` : null)}
        {counter(t('globals.terms.clicks'), camp.clicks, analytics ? `/admin/campaigns/analytics?id=${camp.id}` : null)}
        {counter(t('globals.terms.bounces'), camp.bounces, can('bounces:get') ? `/admin/subscribers/bounces?campaign_id=${camp.id}` : null)}
      </div>
      {analytics ? <CampaignCharts camp={camp} /> : null}
    </div>
  );
}

// Views, clicks and links of the last 90 days. Campaigns last updated more than four weeks ago
// use a weekly interval.
function CampaignCharts({ camp }) {
  const [range] = useState(() => ({ from: isoDaysAgo(90), to: nowISO() }));
  const old = camp.updated_at && new Date(camp.updated_at).getTime() < Date.now() - 28 * 86400e3;
  const interval = old ? 'week' : 'day';
  const base = { id: camp.id, from: range.from, to: range.to };
  const views = useLoad(`/api/campaigns/analytics/views${qs({ ...base, interval })}`);
  const clicks = useLoad(`/api/campaigns/analytics/clicks${qs({ ...base, interval })}`);
  const links = useLoad(`/api/campaigns/analytics/links${qs(base)}`);
  const viewSeries = useMemo(() => [{ label: t('globals.terms.views'), color: COLORS[0], points: toPoints(views.data) }], [views.data]);
  const clickSeries = useMemo(() => [{ label: t('globals.terms.clicks'), color: COLORS[2], points: toPoints(clicks.data) }], [clicks.data]);

  const chart = (title, state, series) => (
    <div className="rounded-md border border-border bg-card p-4">
      <h2 className="m-0 mb-3 text-base font-medium">{title}</h2>
      <Notice error={state.error} />
      {state.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : !state.error ? <LineChart series={series} interval={interval} legend={false} /> : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-4" style={{ marginTop: '1rem' }}>
      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
        {chart(t('globals.terms.views'), views, viewSeries)}
        {chart(t('globals.terms.clicks'), clicks, clickSeries)}
      </div>
      <div className="rounded-md border border-border bg-card p-4">
        <h2 className="m-0 mb-3 text-base font-medium">{t('globals.terms.links')}</h2>
        <Notice error={links.error} />
        {links.loading ? <p className="text-sm text-muted-foreground">{t('globals.messages.loading')}</p> : !links.error ? <LinkBars links={links.data} /> : null}
      </div>
    </div>
  );
}

export function AttribsTab({ form, set, editable }) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <Field label={t('globals.terms.attribs')} help={t('campaigns.attribsHelp')}>
        <textarea className="min-h-24 w-full rounded-md border border-input bg-background p-2 font-mono text-sm" value={form.attribsStr} spellCheck={false} disabled={!editable} onChange={(e) => set({ attribsStr: e.target.value })} />
      </Field>
    </div>
  );
}

export function AttachmentsTab({ form, set, editable, pickMedia }) {
  function add(items) {
    const list = Array.isArray(items) ? items : [items];
    const next = [...form.media];
    list.forEach((m) => {
      if (!next.some((x) => x.id === m.id)) {
        next.push({
          id: m.id, filename: m.filename, url: m.url, thumb_url: m.thumb_url,
        });
      }
    });
    set({ media: next });
  }

  function remove(m) {
    if (!confirmAction(ts('campaigns.attachConfirmRemove', { name: m.filename }))) return;
    set({ media: form.media.filter((x) => x !== m) });
  }

  return (
    <div className="rounded-md border border-border bg-card p-4">
      <p className="text-muted-foreground text-sm">{t('campaigns.attachHelp')}</p>
      {form.media.length ? (
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
          {form.media.map((m) => (
            <div key={m.id || m.filename} className="flex flex-col gap-1 rounded-md border border-border bg-card p-2 text-sm break-all">
              <span className="flex h-28 items-center justify-center overflow-hidden bg-[#f7f9fb] text-lg font-bold text-muted-foreground no-underline [&_img]:h-28 [&_img]:w-full [&_img]:object-contain">
                {m.thumb_url ? <img src={m.thumb_url} alt={m.filename} /> : <span>{fileExt(m.filename)}</span>}
              </span>
              <strong>{m.filename}</strong>
              {!m.id ? <span className="border-destructive bg-red-50 text-destructive text-sm">{t('campaigns.attachDeleted')}</span> : null}
              {editable ? (
                <span className="mt-auto flex flex-wrap gap-1">
                  <Button type="button" variant="destructive" size="sm" onClick={() => remove(m)}>{t('globals.buttons.remove')}</Button>
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : <p className="text-muted-foreground">{t('campaigns.attachNone')}</p>}
      {editable ? (
        <div className="flex flex-wrap items-center gap-3 justify-end" style={{ marginTop: '0.75rem' }}>
          <Button type="button" variant="default" onClick={() => pickMedia(add, true)}>{t('campaigns.addAttachments')}</Button>
        </div>
      ) : null}
    </div>
  );
}

function parseMeta(text) {
  const s = (text || '').trim();
  if (!s) return {};
  try {
    return JSON.parse(s);
  } catch (err) {
    throw new Error(ts('campaigns.archiveMetaInvalid', { error: err.message }));
  }
}

const DEFAULT_META = JSON.stringify({ email: 'email@domain.com', name: 'Name', attribs: {} }, null, 2);

export function ArchiveTab({
  camp, form, set, templates, canManage, onPreview, onSaved,
}) {
  const { config } = useSession();
  const toast = useToast();
  const action = useAction();
  const canArchive = camp.status !== 'cancelled' && camp.type !== 'optin';
  const editable = canManage && canArchive;
  const url = `${(config?.root_url || window.location.origin).replace(/\/$/, '')}/archive/${camp.archive_slug || camp.uuid}`;

  async function save() {
    const out = await action.run(async () => {
      const meta = parseMeta(form.archiveMetaStr);
      return api(`/api/campaigns/${camp.id}/archive`, {
        method: 'PUT',
        body: {
          archive: form.archive,
          archive_template_id: form.archive_template_id || 0,
          archive_meta: meta,
          archive_slug: form.archive_slug,
        },
      });
    });
    if (out) {
      set({ archive_slug: out.archive_slug || form.archive_slug });
      onSaved(out);
      toast(t('campaigns.archiveSaved'));
    }
  }

  function preview() {
    try {
      parseMeta(form.archiveMetaStr);
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    onPreview();
  }

  return (
    <div className="rounded-md border border-border bg-card p-4">
      {!canArchive ? <Notice>{t('campaigns.archiveUnavailable')}</Notice> : null}
      <Check
        label={t('campaigns.archiveEnable')}
        checked={form.archive}
        disabled={!editable}
        onChange={(archive) => set({ archive })}
      />
      <p className="text-muted-foreground text-sm">{t('campaigns.archiveInfo')}</p>
      {form.archive ? (
        <fieldset className="m-0 min-w-0 border-0 p-0" disabled={!editable}>
          <Field label={t('campaigns.archiveTemplate')} help={form.content_type === 'visual' ? t('campaigns.archiveVisualHelp') : ''}>
            <select 
              value={form.archive_template_id ?? ''}
              disabled={form.content_type === 'visual'}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ archive_template_id: e.target.value ? Number(e.target.value) : null })}
            >
              {!form.archive_template_id ? <option value="">{t('globals.terms.none')}</option> : null}
              {templatesOf(templates, 'campaign').map((tp) => <option key={tp.id} value={tp.id}>{tp.name}</option>)}
            </select>
          </Field>
          <Field label={t('globals.fields.slug')} help={t('campaigns.archiveSlugHelp')}>
            <input value={form.archive_slug} maxLength={200} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ archive_slug: e.target.value })} />
          </Field>
          <p className="text-sm"><a href={url} target="_blank" rel="noopener noreferrer">{url}</a></p>
          <Field label={t('campaigns.archiveMeta')} help={t('campaigns.archiveMetaHelp')}>
            <textarea className="min-h-24 w-full rounded-md border border-input bg-background p-2 font-mono text-sm" style={{ minHeight: '12rem' }} spellCheck={false} value={form.archiveMetaStr} onChange={(e) => set({ archiveMetaStr: e.target.value })} />
          </Field>
          {['', '{}'].includes((form.archiveMetaStr || '').trim()) ? (
            <Button type="button" variant="outline" size="sm" onClick={() => set({ archiveMetaStr: DEFAULT_META })}>{t('campaigns.archiveInsertDefault')}</Button>
          ) : null}
        </fieldset>
      ) : null}
      <Notice error={action.error} />
      <div className="flex flex-wrap items-center gap-3 justify-end" style={{ marginTop: '0.75rem' }}>
        {form.archive ? <Button type="button" onClick={preview} variant="outline">{t('campaigns.archivePreview')}</Button> : null}
        {editable ? <Button type="button" onClick={save} disabled={action.busy} variant="default">{action.busy ? t('globals.buttons.saving') : t('campaigns.archiveSave')}</Button> : null}
      </div>
    </div>
  );
}
