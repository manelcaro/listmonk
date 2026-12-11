import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, asRows, fetchText, qs } from '../../api.js';
import {
  Loading, PageHead, Pager, Table, Tag, confirmAction, formatDate, useLoad, useToast, Button } from '../../ui.jsx';
import { locale, t, ts, tc } from '../../i18n.js';
import { useSession } from '../session.jsx';
import { PreviewModal, StatusTag } from './shared.jsx';

const PER_PAGE = 20;
const STATUSES = ['draft', 'scheduled', 'running', 'paused', 'finished', 'cancelled'];
const sorts = () => [
  { value: 'created_at:desc', label: t('campaigns.sortNewest') },
  { value: 'created_at:asc', label: t('campaigns.sortOldest') },
  { value: 'updated_at:desc', label: t('campaigns.sortUpdated') },
  { value: 'started_at:desc', label: t('campaigns.sortStarted') },
  { value: 'send_at:asc', label: t('campaigns.sortScheduled') },
  { value: 'name:asc', label: t('globals.fields.name') },
];

const num = (n) => Number(n || 0).toLocaleString(locale);

function parseLists(lists) {
  return Array.isArray(lists) ? lists : [];
}

// Status changes available from the list for a campaign row.
function statusActions(c) {
  const out = [];
  if (c.status === 'draft' && !c.send_at) out.push({ status: 'running', label: t('campaigns.actionStart') });
  if (c.status === 'draft' && c.send_at) out.push({ status: 'scheduled', label: t('campaigns.actionSchedule') });
  if (c.status === 'running') out.push({ status: 'paused', label: t('globals.buttons.pause') });
  if (c.status === 'paused') out.push({ status: 'running', label: t('campaigns.actionResume') });
  if (c.status === 'running' || c.status === 'paused') out.push({ status: 'cancelled', label: t('globals.buttons.cancel'), danger: true });
  return out;
}

function confirmStatus(c, status) {
  const msg = {
    running: ts(c.status === 'paused' ? 'campaigns.confirmResume' : 'campaigns.confirmStart', { name: c.name }),
    scheduled: ts('campaigns.confirmScheduleAt', { name: c.name, date: formatDate(c.send_at) }),
    paused: ts('campaigns.confirmPause', { name: c.name }),
    cancelled: ts('campaigns.confirmCancel', { name: c.name }),
  }[status];
  return confirmAction(msg);
}

export function Campaigns() {
  const { can } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page')) || 1;
  const query = params.get('query') || '';
  const status = params.get('status') || '';
  const tag = params.get('tag') || '';
  const type = params.get('type') || '';
  const sort = params.get('sort') || 'created_at:desc';
  const [orderBy, order] = sort.split(':');
  const [search, setSearch] = useState(query);
  const [selected, setSelected] = useState(new Set());
  const [preview, setPreview] = useState(null);
  const [live, setLive] = useState({});
  const canManage = can('campaigns:manage', 'campaigns:manage_all');
  const canSend = can('campaigns:send');

  const state = useLoad(`/api/campaigns${qs({
    page, per_page: PER_PAGE, query, status, tag, type, order_by: orderBy, order, no_body: true,
  })}`);
  const rows = asRows(state.data).map((c) => (live[c.id] ? { ...c, ...live[c.id] } : c));
  const hasRunning = asRows(state.data).some((c) => c.status === 'running');
  const reloadRef = useRef(state.reload);
  reloadRef.current = state.reload;

  useEffect(() => setSearch(query), [query]);
  useEffect(() => {
    setSelected(new Set());
    setLive({});
  }, [state.data]);

  // Polls the live stats of running campaigns. A campaign missing from the stats has stopped.
  useEffect(() => {
    if (!hasRunning) return undefined;
    let alive = true;
    let timer = null;
    const running = asRows(state.data).filter((c) => c.status === 'running').map((c) => c.id);
    async function poll() {
      try {
        const stats = asRows(await api('/api/campaigns/running/stats'));
        if (!alive) return;
        if (running.some((id) => !stats.find((s) => s.id === id))) {
          reloadRef.current();
          return;
        }
        setLive(Object.fromEntries(stats.map((s) => [s.id, { sent: s.sent, to_send: s.to_send, rate: s.rate }])));
      } catch {
        // Transient errors retry on the next tick.
      }
      if (alive) timer = setTimeout(poll, 2000);
    }
    timer = setTimeout(poll, 1000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [hasRunning, state.data]);

  function setParam(changes) {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  }

  async function changeStatus(c, next) {
    if (!confirmStatus(c, next)) return;
    try {
      await api(`/api/campaigns/${c.id}/status`, { method: 'PUT', body: { status: next } });
      toast(ts('globals.messages.statusChanged', { name: c.name, status: t(`globals.terms.${next}`) }));
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function clone(c) {
    const name = window.prompt(t('campaigns.cloneName'), ts('globals.messages.copyOf', { name: c.name }));
    if (!name || !name.trim()) return;
    try {
      const src = await api(`/api/campaigns/${c.id}`);
      const data = {
        name: name.trim(),
        subject: src.subject,
        lists: parseLists(src.lists).map((l) => l.id).filter(Boolean),
        type: src.type,
        from_email: src.from_email,
        content_type: src.content_type,
        messenger: src.messenger,
        tags: src.tags,
        template_id: src.template_id,
        body: src.body,
        body_source: src.body_source,
        altbody: src.altbody,
        headers: src.headers,
        attribs: src.attribs,
        archive: src.archive,
        archive_template_id: src.archive_template_id,
        archive_meta: src.archive_meta,
        media: (src.media || []).map((m) => m.id).filter(Boolean),
      };
      if (src.archive) {
        data.archive_slug = `${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now().toString().slice(-4)}`;
      }
      const out = await api('/api/campaigns', { method: 'POST', body: data });
      toast(ts('globals.messages.created', { name: out.name }));
      navigate(`/admin/campaigns/${out.id}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function remove(c) {
    if (!confirmAction(ts('campaigns.confirmDeleteCampaign', { name: c.name }))) return;
    try {
      await api(`/api/campaigns/${c.id}`, { method: 'DELETE' });
      toast(ts('globals.messages.deleted', { name: c.name }));
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function removeSelected() {
    const ids = [...selected];
    if (!ids.length || !confirmAction(tc('campaigns.confirmDeleteMany', ids.length))) return;
    try {
      await api(`/api/campaigns${qs({ id: ids })}`, { method: 'DELETE' });
      toast(tc('campaigns.deletedMany', ids.length));
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const columns = [
    {
      key: 'name',
      label: t('globals.fields.name'),
      className: '[&_a]:font-semibold [&_a]:no-underline',
      render: (c) => (
        <>
          <Link to={`/admin/campaigns/${c.id}`}>{c.name}</Link>
          {c.type === 'optin' ? <> <Button type="button" variant="link" size="sm" onClick={() => setParam({ type: 'optin' })}><Tag kind="info">{t('lists.optin')}</Tag></Button></> : null}
          <div className="text-sm text-muted-foreground">{c.subject}</div>
          <div className="mt-1 flex flex-wrap gap-1 text-xs">
            {(c.tags || []).map((tg) => (
              <Button key={tg} type="button" variant="link" onClick={() => setParam({ tag: tg })} title={ts('globals.messages.filterBy', { name: tg })}><span className="">#{tg}</span></Button>
            ))}
            {parseLists(c.lists).map((l) => (l.id ? (
              <Link key={l.id} to={`/admin/subscribers/lists/${l.id}`} className="text-primary">{l.name}</Link>
            ) : <span key={l.name} className="">{ts('campaigns.deletedList', { name: l.name })}</span>))}
          </div>
        </>
      ),
    },
    {
      key: 'status',
      label: t('globals.fields.status'),
      render: (c) => (
        <>
          <Button type="button" variant="link" onClick={() => setParam({ status: c.status })} title={ts('globals.messages.filterBy', { name: t(`globals.terms.${c.status}`) })}><StatusTag status={c.status} /></Button>
          {c.status === 'scheduled' && c.send_at ? <div className="text-sm text-muted-foreground">{formatDate(c.send_at)}</div> : null}
        </>
      ),
    },
    {
      key: 'stats',
      label: t('globals.terms.stats'),
      className: 'whitespace-nowrap text-sm',
      render: (c) => {
        const pct = c.to_send ? Math.floor((c.sent / c.to_send) * 100) : 0;
        return (
          <>
            <div>
              {num(c.sent)}
              {c.status !== 'finished' && c.to_send ? ` / ${num(c.to_send)}` : ''}
              {' '}
              <span className="text-muted-foreground">{ts('campaigns.sentPct', { pct })}</span>
            </div>
            {c.status === 'running' ? (
              <div>
                <progress value={c.sent} max={c.to_send || 1} aria-label={t('globals.terms.progress')} />
                {' '}
                <span className="text-muted-foreground">{ts('campaigns.ratePerMin', { rate: Math.round(c.rate || 0) })}</span>
              </div>
            ) : null}
            <div>
              <Link to={`/admin/subscribers/bounces?campaign_id=${c.id}`}>{num(c.bounces)}</Link> <span className="text-muted-foreground">{t('campaigns.statBounces')}</span>
            </div>
          </>
        );
      },
    },
    {
      key: 'analytics',
      label: t('globals.terms.analytics'),
      className: 'whitespace-nowrap text-sm',
      render: (c) => (
        <>
          <div><Link to={`/admin/campaigns/analytics?id=${c.id}`}>{num(c.views)}</Link> <span className="text-muted-foreground">{t('campaigns.statViews')}</span></div>
          <div><Link to={`/admin/campaigns/analytics?id=${c.id}`}>{num(c.clicks)}</Link> <span className="text-muted-foreground">{t('campaigns.statClicks')}</span></div>
        </>
      ),
    },
    {
      key: 'dates',
      label: t('globals.terms.timestamps'),
      className: 'whitespace-nowrap text-xs',
      render: (c) => {
        const ended = ['finished', 'cancelled', 'paused'].includes(c.status) && c.started_at;
        return (
          <>
            <div><span className="text-muted-foreground">{t('globals.fields.createdAt')}</span> {formatDate(c.created_at)}</div>
            {c.started_at ? <div><span className="text-muted-foreground">{t('globals.fields.startedAt')}</span> {formatDate(c.started_at)}</div> : null}
            {ended ? <div><span className="text-muted-foreground">{c.status === 'paused' ? t('globals.terms.paused') : t('globals.fields.endedAt')}</span> {formatDate(c.updated_at)}</div> : null}
            {!ended ? <div><span className="text-muted-foreground">{t('globals.fields.updatedAt')}</span> {formatDate(c.updated_at)}</div> : null}
          </>
        );
      },
    },
    {
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (c) => (
        <div className="flex flex-wrap justify-end gap-1 text-sm">
          <Button type="button" variant="outline" size="sm" onClick={() => setPreview(c)}>{t('globals.buttons.preview')}</Button>
          {canSend ? statusActions(c).map((a) => (
            <Button key={a.status} type="button" variant={a.danger ? 'destructive' : 'outline'} size="sm" onClick={() => changeStatus(c, a.status)}>{a.label}</Button>
          )) : null}
          <Link to={`/admin/campaigns/${c.id}/campaign`}>{t('globals.buttons.edit')}</Link>
          {canManage ? <Button type="button" variant="outline" size="sm" onClick={() => clone(c)}>{t('globals.buttons.clone')}</Button> : null}
          {can('campaigns:get_analytics') ? <Link to={`/admin/campaigns/analytics?id=${c.id}`}>{t('globals.terms.analytics')}</Link> : null}
          {canManage ? <Button type="button" variant="destructive" size="sm" onClick={() => remove(c)}>{t('globals.buttons.delete')}</Button> : null}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead title={`${t('globals.terms.campaigns')}${state.data ? ` (${state.data.total ?? rows.length})` : ''}`}>
        {canManage ? <Button type="button" variant="default" onClick={() => navigate('/admin/campaigns/new')}>{t('campaigns.newCampaign')}</Button> : null}
      </PageHead>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); setParam({ query: search.trim() }); }}>
          <input placeholder={t('campaigns.queryPlaceholder')} value={search} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setSearch(e.target.value)} />
          <Button type="submit" variant="outline">{t('globals.buttons.search')}</Button>
        </form>
        <select value={status} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setParam({ status: e.target.value })} aria-label={t('globals.fields.status')}>
          <option value="">{t('globals.terms.allStatuses')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(`globals.terms.${s}`)}</option>)}
        </select>
        <select value={sort} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setParam({ sort: e.target.value })} aria-label={t('campaigns.sortBy')}>
          {sorts().map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {tag ? <Tag kind="info">#{tag} <Button type="button" variant="link" onClick={() => setParam({ tag: '' })} aria-label={t('campaigns.removeTagFilter')}>×</Button></Tag> : null}
        {type ? <Tag kind="info">{type === 'optin' ? t('lists.optin') : type} <Button type="button" variant="link" onClick={() => setParam({ type: '' })} aria-label={t('campaigns.removeTypeFilter')}>×</Button></Tag> : null}
        {query || status || tag || type ? <Button type="button" variant="link" onClick={() => setParams(new URLSearchParams())}>{t('globals.buttons.clearFilters')}</Button> : null}
        <span className="flex-1" />
        {canManage && selected.size ? <Button type="button" onClick={removeSelected} variant="destructive">{ts('campaigns.deleteSelected', { num: selected.size })}</Button> : null}
      </div>
      <Loading state={state} />
      {state.data ? (
        <Table
          rows={rows}
          columns={columns}
          empty={t('campaigns.noCampaigns')}
          selected={canManage ? selected : undefined}
          onSelect={setSelected}
        />
      ) : null}
      <Pager page={page} perPage={PER_PAGE} total={state.data?.total || 0} onPage={(p) => setParam({ page: String(p) })} />
      {preview ? (
        <PreviewModal
          title={preview.name}
          plain={preview.content_type === 'plain'}
          load={() => fetchText(`/api/campaigns/${preview.id}/preview`)}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </>
  );
}
