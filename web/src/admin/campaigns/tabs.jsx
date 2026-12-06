import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../../api.js';
import { locale, t, ts } from '../../i18n.js';
import {
  Check, Field, Notice, Tag, confirmAction, formatDate, useAction, useLoad, useToast,
} from '../../ui.jsx';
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
    <div className="box">
      <div className="muted small">{label}</div>
      <div className="stat">{to ? <Link to={to}>{num(value)}</Link> : num(value)}</div>
    </div>
  );

  let when = ts('campaigns.overviewCreated', { date: formatDate(camp.created_at) });
  if (camp.status === 'scheduled' && camp.send_at) when = ts('campaigns.overviewScheduled', { date: formatDate(camp.send_at) });
  else if (camp.status === 'finished' && camp.started_at) when = ts('campaigns.overviewSent', { date: formatDate(camp.started_at) });
  else if (camp.started_at) when = ts('campaigns.overviewStarted', { date: formatDate(camp.started_at) });

  return (
    <>
      <div className="grid two" style={{ marginBottom: '1rem' }}>
        <div className="box">
          <h3>{camp.subject}</h3>
          <p className="muted small">{camp.from_email}</p>
          <p className="small">
            <StatusTag status={camp.status} />
            {camp.type === 'optin' ? <> <Tag kind="info">{t('campaigns.overviewOptin')}</Tag></> : null}
            {' '}
            {when}
          </p>
          <p className="small muted">{ts('campaigns.overviewUpdated', { date: formatDate(camp.updated_at) })}</p>
        </div>
        <div className="box">
          <h3>{t('globals.terms.lists')}</h3>
          <div className="row">
            {lists.length ? lists.map((l) => (l.id ? (
              <Link key={l.id} to={`/admin/subscribers/lists/${l.id}`} className="tag info">{l.name}</Link>
            ) : <span key={l.name} className="tag">{ts('campaigns.deletedList', { name: l.name })}</span>)) : <span className="muted">{t('campaigns.noLists')}</span>}
          </div>
          {camp.tags?.length ? (
            <p className="row small">
              {camp.tags.map((tag) => <Link key={tag} to={`/admin/campaigns?tag=${encodeURIComponent(tag)}`} className="tag">#{tag}</Link>)}
            </p>
          ) : null}
          <p className="row">
            <button type="button" className="secondary small copy-chip" title={t('globals.buttons.copy')} onClick={() => copyText(camp.id, toast)}>{t('globals.fields.id')} {camp.id}</button>
            <button type="button" className="secondary small copy-chip" title={t('globals.buttons.copy')} onClick={() => copyText(camp.uuid, toast)}>{t('globals.fields.uuid')} {camp.uuid}</button>
          </p>
        </div>
      </div>

      <div className="grid overview-stats">
        <div className="box">
          <div className="muted small">{t('globals.terms.sent')}</div>
          <div className="stat">{num(sent)}{toSend && camp.status !== 'finished' ? <span className="muted small"> / {num(toSend)}</span> : null}</div>
          {camp.status === 'running' ? (
            <>
              <progress value={sent} max={toSend || 1} style={{ width: '100%' }} aria-label={t('globals.terms.progress')} />
              <div className="small muted">{pct}% · {Math.round(live?.rate || 0)} / {t('globals.terms.minuteShort')}</div>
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
    <div className="box">
      <h3 style={{ marginTop: 0 }}>{title} <span className="muted small">({t('globals.terms.last90Days')})</span></h3>
      <Notice error={state.error} />
      {state.loading ? <p className="muted">{t('globals.messages.loading')}</p> : !state.error ? <LineChart series={series} interval={interval} legend={false} /> : null}
    </div>
  );

  return (
    <div className="stack" style={{ marginTop: '1rem' }}>
      <div className="grid two">
        {chart(t('globals.terms.views'), views, viewSeries)}
        {chart(t('globals.terms.clicks'), clicks, clickSeries)}
      </div>
      <div className="box">
        <h3 style={{ marginTop: 0 }}>{t('globals.terms.links')}</h3>
        <Notice error={links.error} />
        {links.loading ? <p className="muted">{t('globals.messages.loading')}</p> : !links.error ? <LinksTable links={links.data} /> : null}
      </div>
    </div>
  );
}

export function AttribsTab({ form, set, editable }) {
  return (
    <div className="box">
      <Field label={t('globals.terms.attribs')} help={t('campaigns.attribsHelp')}>
        <textarea className="code" value={form.attribsStr} spellCheck={false} disabled={!editable} onChange={(e) => set({ attribsStr: e.target.value })} />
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
    <div className="box">
      <p className="muted small">{t('campaigns.attachHelp')}</p>
      {form.media.length ? (
        <div className="media-grid">
          {form.media.map((m) => (
            <div key={m.id || m.filename} className="item">
              <span className="thumb">
                {m.thumb_url ? <img src={m.thumb_url} alt={m.filename} /> : <span>{fileExt(m.filename)}</span>}
              </span>
              <strong>{m.filename}</strong>
              {!m.id ? <span className="error small">{t('campaigns.attachDeleted')}</span> : null}
              {editable ? (
                <span className="actions">
                  <button type="button" className="danger small" onClick={() => remove(m)}>{t('globals.buttons.remove')}</button>
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : <p className="muted">{t('campaigns.attachNone')}</p>}
      {editable ? (
        <div className="row end" style={{ marginTop: '0.75rem' }}>
          <button type="button" onClick={() => pickMedia(add, true)}>{t('campaigns.addAttachments')}</button>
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
    <div className="box">
      {!canArchive ? <Notice>{t('campaigns.archiveUnavailable')}</Notice> : null}
      <Check
        label={t('campaigns.archiveEnable')}
        checked={form.archive}
        disabled={!editable}
        onChange={(archive) => set({ archive })}
      />
      <p className="muted small">{t('campaigns.archiveInfo')}</p>
      {form.archive ? (
        <fieldset className="bare-fieldset" disabled={!editable}>
          <Field label={t('campaigns.archiveTemplate')} help={form.content_type === 'visual' ? t('campaigns.archiveVisualHelp') : ''}>
            <select
              value={form.archive_template_id ?? ''}
              disabled={form.content_type === 'visual'}
              onChange={(e) => set({ archive_template_id: e.target.value ? Number(e.target.value) : null })}
            >
              {!form.archive_template_id ? <option value="">{t('globals.terms.none')}</option> : null}
              {templatesOf(templates, 'campaign').map((tp) => <option key={tp.id} value={tp.id}>{tp.name}</option>)}
            </select>
          </Field>
          <Field label={t('globals.fields.slug')} help={t('campaigns.archiveSlugHelp')}>
            <input value={form.archive_slug} maxLength={200} onChange={(e) => set({ archive_slug: e.target.value })} />
          </Field>
          <p className="small"><a href={url} target="_blank" rel="noopener noreferrer">{url}</a></p>
          <Field label={t('campaigns.archiveMeta')} help={t('campaigns.archiveMetaHelp')}>
            <textarea className="code" style={{ minHeight: '12rem' }} spellCheck={false} value={form.archiveMetaStr} onChange={(e) => set({ archiveMetaStr: e.target.value })} />
          </Field>
          {['', '{}'].includes((form.archiveMetaStr || '').trim()) ? (
            <button type="button" className="secondary small" onClick={() => set({ archiveMetaStr: DEFAULT_META })}>{t('campaigns.archiveInsertDefault')}</button>
          ) : null}
        </fieldset>
      ) : null}
      <Notice error={action.error} />
      <div className="row end" style={{ marginTop: '0.75rem' }}>
        {form.archive ? <button type="button" className="secondary" onClick={preview}>{t('campaigns.archivePreview')}</button> : null}
        {editable ? <button type="button" onClick={save} disabled={action.busy}>{action.busy ? t('globals.buttons.saving') : t('campaigns.archiveSave')}</button> : null}
      </div>
    </div>
  );
}
