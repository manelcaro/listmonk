import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Ban, CalendarClock, ChartColumn, Copy, Eye, List, MoreHorizontal, Pause, Pencil, Play, Plus, Search, Trash2, X,
} from 'lucide-react';
import { api, asRows, fetchText, qs } from '../../api.js';
import { Modal, Loading, Notice, Pager, Table, Tag, confirmAction, formatDate, useLoad, useToast, Button } from '../../ui.jsx';
import { locale, t, ts, tc } from '../../i18n.js';
import { useSession } from '../session.jsx';
import { FilterSelect } from '../subscribers/common.jsx';
import { PreviewModal, StatusTag } from './shared.jsx';
import { CampaignCreateForm } from './CampaignNew.jsx';

const PER_PAGE = 20;
const AVATAR = ['#7c6cf0', '#3b82f6', '#14b8a6', '#f59e0b', '#ec4899'];
const STATUSES = ['draft', 'scheduled', 'running', 'paused', 'finished', 'cancelled'];
const chipClass = 'inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm';
const menuItem = 'flex w-full cursor-pointer appearance-none items-center gap-2 border-0 bg-transparent px-3 py-1.5 text-left text-sm no-underline transition-colors focus-visible:outline-none';

const sorts = () => [
  { value: 'created_at:desc', label: t('campaigns.sortNewest') },
  { value: 'created_at:asc', label: t('campaigns.sortOldest') },
  { value: 'updated_at:desc', label: t('campaigns.sortUpdated') },
  { value: 'started_at:desc', label: t('campaigns.sortStarted') },
  { value: 'send_at:asc', label: t('campaigns.sortScheduled') },
  { value: 'name:asc', label: t('globals.fields.name') },
];

const num = (n) => Number(n || 0).toLocaleString(locale);

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

function avatarColor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h + ch.charCodeAt(0)) % AVATAR.length;
  return AVATAR[h];
}

function campaignDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function parseLists(lists) {
  return Array.isArray(lists) ? lists : [];
}

function statusActions(c) {
  const out = [];
  if (c.status === 'draft' && !c.send_at) out.push({ status: 'running', label: t('campaigns.actionStart'), icon: Play });
  if (c.status === 'draft' && c.send_at) out.push({ status: 'scheduled', label: t('campaigns.actionSchedule'), icon: CalendarClock });
  if (c.status === 'running') out.push({ status: 'paused', label: t('globals.buttons.pause'), icon: Pause });
  if (c.status === 'paused') out.push({ status: 'running', label: t('campaigns.actionResume'), icon: Play });
  if (c.status === 'running' || c.status === 'paused') out.push({ status: 'cancelled', label: t('globals.buttons.cancel'), icon: Ban, danger: true });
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

function RowMenu({ label, children, trigger }) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null);
  const ref = useRef(null);
  const menuRef = useRef(null);
  function place() {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setBox({ top: rect.bottom + 4, right: Math.max(8, window.innerWidth - rect.right) });
  }
  useEffect(() => {
    if (!open) return undefined;
    place();
    function onDoc(e) {
      if (ref.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);
  return (
    <div ref={ref}>
      {trigger ? (
        <span className="inline-flex" onClick={() => setOpen((v) => !v)}>{trigger}</span>
      ) : (
        <Button type="button" variant="ghost" size="icon" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <MoreHorizontal className="size-4" />
        </Button>
      )}
      {open && box ? createPortal(
        <div
          ref={menuRef}
          className="fixed z-50 min-w-44 rounded-md border border-border bg-card py-1 text-left shadow-md"
          style={{ top: box.top, right: box.right }}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>,
        document.body,
      ) : null}
    </div>
  );
}

function MenuLink({ to, icon: Icon, children }) {
  return (
    <Link to={to} className={`${menuItem} text-foreground hover:bg-muted focus-visible:bg-muted`}>
      {Icon ? <Icon className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" /> : null}
      {children}
    </Link>
  );
}

function MenuDivider() {
  return <div className="my-1 border-t border-border" role="separator" />;
}

function MenuButton({ icon: Icon, children, danger, ...props }) {
  const tone = danger
    ? 'text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10'
    : 'text-foreground hover:bg-muted focus-visible:bg-muted';
  return (
    <button type="button" className={`${menuItem} ${tone}`} {...props}>
      {Icon ? <Icon className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" /> : null}
      {children}
    </button>
  );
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
  const creating = params.get('new') === '1';
  const presetLists = params.getAll('list_id').map(Number).filter(Boolean);
  const [orderBy, order] = sort.split(':');
  const [search, setSearch] = useState(query);
  const [selected, setSelected] = useState(new Set());
  const [preview, setPreview] = useState(null);
  const [live, setLive] = useState({});
  const canManage = can('campaigns:manage', 'campaigns:manage_all');
  const canSend = can('campaigns:send');
  const canAnalytics = can('campaigns:get_analytics');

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

  function openNew() {
    const next = new URLSearchParams(params);
    next.set('new', '1');
    next.delete('list_id');
    setParams(next);
  }

  function closeNew() {
    const next = new URLSearchParams(params);
    next.delete('new');
    next.delete('list_id');
    setParams(next, { replace: true });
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
        list_match: src.list_match === 'any' ? 'any' : 'all',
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
      render: (c) => (
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: avatarColor(c.name) }} aria-hidden="true">
            {initials(c.name)}
          </span>
          <div className="min-w-0">
            <Link to={`/admin/campaigns/${c.id}`} className="font-semibold text-foreground no-underline hover:text-primary">{c.name}</Link>
            {c.type === 'optin' ? <> <Button type="button" variant="ghost" className="h-auto bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setParam({ type: 'optin' })}><Tag kind="info">{t('lists.optin')}</Tag></Button></> : null}
            <div className="text-sm text-muted-foreground">{c.subject}</div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {(c.tags || []).map((tg) => (
                <Button key={tg} type="button" variant="ghost" className="h-auto bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setParam({ tag: tg })} title={ts('globals.messages.filterBy', { name: tg })}>
                  <Tag>#{tg}</Tag>
                </Button>
              ))}
              {parseLists(c.lists).map((l) => (l.id ? (
                <Link key={l.id} to={`/admin/subscribers/lists/${l.id}`} className="inline-flex items-center gap-1 text-foreground no-underline hover:text-primary">
                  <List className="size-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  {l.name}
                </Link>
              ) : (
                <span key={l.name} className="inline-flex items-center gap-1 text-muted-foreground">
                  <List className="size-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                  {ts('campaigns.deletedList', { name: l.name })}
                </span>
              )))}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: t('globals.fields.status'),
      render: (c) => (
        <>
          <Button type="button" variant="ghost" className="h-auto bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setParam({ status: c.status })} title={ts('globals.messages.filterBy', { name: t(`globals.terms.${c.status}`) })}><StatusTag status={c.status} /></Button>
          {c.status === 'scheduled' && c.send_at ? <div className="text-sm text-muted-foreground">{campaignDate(c.send_at)}</div> : null}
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
      className: 'whitespace-nowrap text-sm text-muted-foreground',
      render: (c) => {
        const ended = ['finished', 'cancelled', 'paused'].includes(c.status) && c.started_at;
        return (
          <>
            <div>{campaignDate(c.created_at)}</div>
            {c.started_at ? <div>{campaignDate(c.started_at)}</div> : null}
            {ended ? <div>{campaignDate(c.updated_at)}</div> : null}
            {!ended ? <div>{campaignDate(c.updated_at)}</div> : null}
          </>
        );
      },
    },
    {
      key: 'actions',
      label: '',
      className: 'w-12 text-right',
      render: (c) => (
        <RowMenu label="Actions">
          <MenuButton icon={Eye} onClick={() => setPreview(c)}>{t('globals.buttons.preview')}</MenuButton>
          {canSend && statusActions(c).length ? <MenuDivider /> : null}
          {canSend ? statusActions(c).map((action) => (
            <MenuButton key={action.status} danger={action.danger} icon={action.icon} onClick={() => changeStatus(c, action.status)}>{action.label}</MenuButton>
          )) : null}
          <MenuLink to={`/admin/campaigns/${c.id}/campaign`} icon={Pencil}>{t('globals.buttons.edit')}</MenuLink>
          {canManage ? <MenuButton icon={Copy} onClick={() => clone(c)}>{t('globals.buttons.clone')}</MenuButton> : null}
          {canAnalytics ? <MenuLink to={`/admin/campaigns/analytics?id=${c.id}`} icon={ChartColumn}>{t('globals.terms.analytics')}</MenuLink> : null}
          {canManage ? <MenuDivider /> : null}
          {canManage ? <MenuButton danger icon={Trash2} onClick={() => remove(c)}>{t('globals.buttons.delete')}</MenuButton> : null}
        </RowMenu>
      ),
    },
  ];

  const chips = [
    query ? { key: 'query', label: ts('lists.searchChip', { query }) } : null,
    status ? { key: 'status', label: t(`globals.terms.${status}`) } : null,
    tag ? { key: 'tag', label: `#${tag}` } : null,
    type ? { key: 'type', label: type === 'optin' ? t('lists.optin') : type } : null,
  ].filter(Boolean);
  const hasFilters = Boolean(query || status || tag || type);
  const title = `${t('globals.terms.campaigns')}${state.data ? ` (${num(state.data.total ?? rows.length)})` : ''}`;

  useEffect(() => {
    document.title = `${title} - listmonk`;
  }, [title]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-4 flex shrink-0 flex-wrap items-center gap-3">
        <h1 className="m-0 text-2xl font-semibold">{title}</h1>
        {chips.map((chip) => (
          <Button key={chip.key} type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => setParam({ [chip.key]: '' })}>
            {chip.label} ×
          </Button>
        ))}
        <span className="flex-1" />
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); setParam({ query: search.trim() }); }}>
          <input type="search" placeholder={t('campaigns.queryPlaceholder')} value={search} className="h-9 w-56 rounded-md border border-input bg-background px-3 text-sm" onChange={(e) => setSearch(e.target.value)} aria-label={t('globals.buttons.search')} />
          <Button type="submit" variant="outline" size="icon" aria-label={t('globals.buttons.search')}><Search className="size-4" /></Button>
          {canManage ? <Button type="button" variant="default" onClick={openNew}><Plus className="size-4" />{t('campaigns.newCampaign')}</Button> : null}
        </form>
      </div>

      <div className="mb-3 flex shrink-0 flex-wrap items-center gap-2">
        <FilterSelect
          label={t('globals.fields.status')}
          value={status || 'all'}
          onValueChange={(value) => setParam({ status: value === 'all' ? '' : value })}
          options={[
            { value: 'all', label: t('globals.terms.allStatuses') },
            ...STATUSES.map((item) => ({ value: item, label: t(`globals.terms.${item}`) })),
          ]}
        />
        <FilterSelect
          label={t('campaigns.sortBy')}
          value={sort}
          onValueChange={(value) => setParam({ sort: value })}
          options={sorts()}
        />
        {hasFilters ? <Button type="button" variant="link" onClick={() => setParams(new URLSearchParams())}>{t('globals.buttons.clearFilters')}</Button> : null}
      </div>

      <div className="relative min-h-0 flex-1">
        {selected.size > 0 ? (
          <div className="absolute top-1.5 right-3 z-10">
            <RowMenu
              label={ts('globals.messages.numSelected', { num: selected.size })}
              trigger={(
                <Button type="button" className="h-8">
                  {ts('globals.messages.numSelected', { num: num(selected.size) })}
                  <MoreHorizontal className="size-4" />
                </Button>
              )}
            >
              <MenuButton danger icon={Trash2} onClick={removeSelected}>{t('globals.buttons.delete')}</MenuButton>
              <MenuButton icon={X} onClick={() => setSelected(new Set())}>{t('globals.buttons.clear')}</MenuButton>
            </RowMenu>
          </div>
        ) : null}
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
      </div>
      <div className="shrink-0 pt-3">
        <Pager page={page} perPage={PER_PAGE} total={state.data?.total || 0} onPage={(p) => setParam({ page: String(p) })} />
      </div>
      {preview ? (
        <PreviewModal
          title={preview.name}
          plain={preview.content_type === 'plain'}
          load={() => fetchText(`/api/campaigns/${preview.id}/preview`)}
          onClose={() => setPreview(null)}
        />
      ) : null}
      {creating ? (
        <Modal wide className="bg-background" title={t('campaigns.newCampaign')} onClose={closeNew}>
          {canManage ? (
            <CampaignCreateForm
              listIds={presetLists}
              onCreated={(out) => navigate(`/admin/campaigns/${out.id}/content`)}
            />
          ) : (
            <Notice error={t('campaigns.noPermissionCreate')} />
          )}
        </Modal>
      ) : null}
    </div>
  );
}
