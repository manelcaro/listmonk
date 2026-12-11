import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../../api.js';
import { locale, t, ts } from '../../i18n.js';
import {
  Check, Field, Notice, Tag, confirmAction, formatDate, useAction, useLoad, useToast, Button } from '../../ui.jsx';
import {
  COLORS, LineChart, LinksTable, isoDaysAgo, nowISO, toPoints,
} from '../lists/charts.jsx';
import { useSession } from '../session.jsx';
import { StatusTag, copyText, fileExt } from './shared.jsx';
import { templatesOf } from './form.jsx';

const num = (n) => Number(n || 0).toLocaleString(locale);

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
      <div className="text-muted-foreground text-sm">{label}</div>
      <div className="text-3xl font-semibold">{to ? <Link to={to}>{num(value)}</Link> : num(value)}</div>
    </div>
  );

  let when = ts('campaigns.overviewCreated', { date: formatDate(camp.created_at) });
  if (camp.status === 'scheduled' && camp.send_at) when = ts('campaigns.overviewScheduled', { date: formatDate(camp.send_at) });
  else if (camp.status === 'finished' && camp.started_at) when = ts('campaigns.overviewSent', { date: formatDate(camp.started_at) });
  else if (camp.started_at) when = ts('campaigns.overviewStarted', { date: formatDate(camp.started_at) });

  return (
    <>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]" style={{ marginBottom: '1rem' }}>
        <div className="rounded-md border border-border bg-card p-4">
          <h3>{camp.subject}</h3>
          <p className="text-muted-foreground text-sm">{camp.from_email}</p>
          <p className="text-sm">
            <StatusTag status={camp.status} />
            {camp.type === 'optin' ? <> <Tag kind="info">{t('campaigns.overviewOptin')}</Tag></> : null}
            {' '}
            {when}
          </p>
          <p className="text-sm text-muted-foreground">{ts('campaigns.overviewUpdated', { date: formatDate(camp.updated_at) })}</p>
        </div>
        <div className="rounded-md border border-border bg-card p-4">
          <h3>{t('globals.terms.lists')}</h3>
          <div className="flex flex-wrap items-center gap-3">
            {lists.length ? lists.map((l) => (l.id ? (
              <Link key={l.id} to={`/admin/subscribers/lists/${l.id}`} className="text-primary">{l.name}</Link>
            ) : <span key={l.name} className="">{ts('campaigns.deletedList', { name: l.name })}</span>)) : <span className="text-muted-foreground">{t('campaigns.noLists')}</span>}
          </div>
          {camp.tags?.length ? (
            <p className="flex flex-wrap items-center gap-3 text-sm">
              {camp.tags.map((tag) => <Link key={tag} to={`/admin/campaigns?tag=${encodeURIComponent(tag)}`} className="">#{tag}</Link>)}
            </p>
          ) : null}
          <p className="flex flex-wrap items-center gap-3">
            <Button type="button" className="font-mono text-xs" title={t('globals.buttons.copy')} variant="outline" size="sm" onClick={() => copyText(camp.id, toast)}>{t('globals.fields.id')} {camp.id}</Button>
            <Button type="button" className="font-mono text-xs" title={t('globals.buttons.copy')} variant="outline" size="sm" onClick={() => copyText(camp.uuid, toast)}>{t('globals.fields.uuid')} {camp.uuid}</Button>
          </p>
        </div>
      </div>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [&_.stat_a]:no-underline">
        <div className="rounded-md border border-border bg-card p-4">
          <div className="text-muted-foreground text-sm">{t('globals.terms.sent')}</div>
          <div className="text-3xl font-semibold">{num(sent)}{toSend && camp.status !== 'finished' ? <span className="text-muted-foreground text-sm"> / {num(toSend)}</span> : null}</div>
          {camp.status === 'running' ? (
            <>
              <progress value={sent} max={toSend || 1} style={{ width: '100%' }} aria-label={t('globals.terms.progress')} />
              <div className="text-sm text-muted-foreground">{pct}% · {Math.round(live?.rate || 0)} / {t('globals.terms.minuteShort')}</div>
            </>
          ) : null}
        </div>
        {counter(t('globals.terms.views'), camp.views, analytics ? `/admin/campaigns/analytics?id=${camp.id}` : null)}
        {counter(t('globals.terms.clicks'), camp.clicks, analytics ? `/admin/campaigns/analytics?id=${camp.id}` : null)}
        {counter(t('globals.terms.bounces'), camp.bounces, can('bounces:get') ? `/admin/subscribers/bounces?campaign_id=${camp.id}` : null)}
      </div>
      {analytics ? <CampaignCharts camp={camp} /> : null}
      {analytics ? <p><Link to={`/admin/campaigns/analytics?id=${camp.id}`}>{t('campaigns.overviewAnalytics')}</Link></p> : null}
    </>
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
      <h3 style={{ marginTop: 0 }}>{title} <span className="text-muted-foreground text-sm">({t('globals.terms.last90Days')})</span></h3>
      <Notice error={state.error} />
      {state.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : !state.error ? <LineChart series={series} interval={interval} legend={false} /> : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-4" style={{ marginTop: '1rem' }}>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        {chart(t('globals.terms.views'), views, viewSeries)}
        {chart(t('globals.terms.clicks'), clicks, clickSeries)}
      </div>
      <div className="rounded-md border border-border bg-card p-4">
        <h3 style={{ marginTop: 0 }}>{t('globals.terms.links')}</h3>
        <Notice error={links.error} />
        {links.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : !links.error ? <LinksTable links={links.data} /> : null}
      </div>
    </div>
  );
}

export function AttribsTab({ form, set, editable }) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <Field label={t('globals.terms.attribs')} help={t('campaigns.attribsHelp')}>
        <textarea className="min-h-24 font-mono text-sm min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm" value={form.attribsStr} spellCheck={false} disabled={!editable} onChange={(e) => set({ attribsStr: e.target.value })} />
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
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(160px,1fr))]">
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
            <textarea className="min-h-24 font-mono text-sm min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm" style={{ minHeight: '12rem' }} spellCheck={false} value={form.archiveMetaStr} onChange={(e) => set({ archiveMetaStr: e.target.value })} />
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
