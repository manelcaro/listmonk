import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChartColumn, Eye, MoreHorizontal, Pencil, Plus, Search, Send, Trash2, Upload, X } from 'lucide-react';
import { api, asRows, qs } from '../api.js';
import { locale, t, tc, ts } from '../i18n.js';
import {
  Field, Loading, Modal, Notice, PageHead, Pager, Table, Tabs, Tag, confirmAction, formatDate,
  useAction, useLoad, useToast, Button } from '../ui.jsx';
import { Switch } from '@/components/ui/switch';
import { useSession } from './session.jsx';
import {
  COLORS, LineChart, dayISO, groupPoints, isoDaysAgo, nowISO, num,
} from './lists/charts.jsx';
import {
  SubBreakdown, TypeTags, copyText, createOptinCampaign, normalizeTags, optinLabel,
} from './lists/common.jsx';
import { StatusTag } from './campaigns/shared.jsx';

export { ListForms } from './lists/ListForms.jsx';

const DEFAULT_PER_PAGE = 20;
const AVATAR = ['#7c6cf0', '#3b82f6', '#14b8a6', '#f59e0b', '#ec4899'];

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

function listDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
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

const menuItem = 'flex w-full cursor-pointer appearance-none items-center gap-2 border-0 bg-transparent px-3 py-1.5 text-left text-sm no-underline';

function MenuLink({ to, icon: Icon, children, danger }) {
  return (
    <Link to={to} className={`${menuItem} ${danger ? 'text-destructive' : 'text-foreground'}`}>
      {Icon ? <Icon className="size-4 shrink-0" strokeWidth={2} /> : null}
      {children}
    </Link>
  );
}

function MenuButton({ icon: Icon, children, danger, ...props }) {
  return (
    <button type="button" className={`${menuItem} ${danger ? 'text-destructive' : 'text-foreground'}`} {...props}>
      {Icon ? <Icon className="size-4 shrink-0" strokeWidth={2} /> : null}
      {children}
    </button>
  );
}

function MenuDivider() {
  return <div className="my-1 border-t border-border" role="separator" />;
}
function useListPerms() {
  const session = useSession();
  const { can, profile } = session;
  const canManageAny = can('lists:manage_all')
    || (profile?.list_role?.lists || []).some((l) => (l.permissions || []).includes('list:manage'));
  const canSubs = can('subscribers:get', 'subscribers:get_all');
  const canCampaigns = can('campaigns:manage', 'campaigns:manage_all');
  return { ...session, canManageAny, canSubs, canCampaigns };
}

function SortHead({ field, label, orderBy, order, onSort }) {
  const active = orderBy === field;
  const arrow = active ? (order === 'asc' ? ' ▲' : ' ▼') : '';
  return (
    <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => onSort(field)} title={ts('lists.sortBy', { name: label })}>
      {label}{arrow}
    </Button>
  );
}

export function Lists() {
  const {
    can, canManageList, config, canManageAny, canSubs, canCampaigns,
  } = useListPerms();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page')) || 1;
  const perPage = Number(params.get('per_page')) || DEFAULT_PER_PAGE;
  const query = params.get('query') || '';
  const tag = params.get('tag') || '';
  const type = params.get('type') || '';
  const optin = params.get('optin') || '';
  const status = params.get('status') || '';
  const orderBy = params.get('order_by') || '';
  const order = params.get('order') || '';

  const [search, setSearch] = useState(query);
  const [selected, setSelected] = useState(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [listForm, setListForm] = useState(null);
  const action = useAction();

  const state = useLoad(`/api/lists${qs({
    page, per_page: perPage, query, tag, type, optin, status, order_by: orderBy, order,
  })}`);
  const rows = asRows(state.data);
  const total = state.data?.total || 0;

  useEffect(() => setSearch(query), [query]);
  useEffect(() => {
    setSelected(new Set());
    setAllMatching(false);
  }, [state.data]);

  function update(changes, keepPage = false) {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) next.delete(k);
      else next.set(k, v);
    });
    if (!keepPage) next.delete('page');
    setParams(next);
  }

  function onSort(field) {
    const nextOrder = orderBy === field && order === 'asc' ? 'desc' : 'asc';
    update({ order_by: field, order: nextOrder });
  }

  async function deleteOne(l) {
    if (!confirmAction(ts('lists.confirmDeleteNamed', { name: l.name }))) return;
    const ok = await action.run(() => api(`/api/lists/${l.id}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(ts('globals.messages.deleted', { name: l.name }));
      state.reload();
    }
  }

  async function deleteSelected() {
    const count = allMatching ? total : selected.size;
    if (!count) return;
    if (!confirmAction(tc('lists.confirmDeleteMany', count))) return;
    const path = allMatching
      ? `/api/lists${qs({ query, type, optin, status: status || 'active', tag, all: 'true' })}`
      : `/api/lists${qs({ id: [...selected] })}`;
    const ok = await action.run(() => api(path, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(ts('globals.messages.deletedCount', { name: t('globals.terms.lists'), num: count }));
      state.reload();
    }
  }

  async function optinCampaign(l) {
    if (!confirmAction(ts('lists.confirmOptinCampaign', { name: l.name }))) return;
    const data = await action.run(() => createOptinCampaign(l, config?.from_email));
    if (data) {
      toast(ts('globals.messages.created', { name: data.name }));
      navigate(`/admin/campaigns/${data.id}/content`);
    }
  }

  const sortProps = { orderBy, order, onSort };
  const columns = [
    {
      key: 'name',
      label: <SortHead field="name" label={t('globals.fields.name')} {...sortProps} />,
      render: (l) => (
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: avatarColor(l.name) }}>
            {initials(l.name)}
          </span>
          <div className="min-w-0">
            <Link to={`/admin/lists/${l.id}`} className={l.status === 'archived' ? 'text-muted-foreground' : ''}>{l.name}</Link>
            {l.status === 'archived' ? <> <Tag kind="warn">{t('globals.terms.archived')}</Tag></> : null}
            {l.description ? <div className="max-w-md truncate text-sm text-muted-foreground" title={l.description}>{l.description}</div> : null}
            {l.tags?.length ? (
              <div className="flex flex-wrap gap-2">
                {l.tags.map((tg) => (
                  <Button key={tg} type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => update({ tag: tg })} title={ts('globals.messages.filterBy', { name: `#${tg}` })}>#{tg}</Button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ),
    },
    { key: 'type', label: t('globals.fields.type'), render: (l) => <TypeTags list={l} /> },
    {
      key: 'subscriber_count',
      label: <SortHead field="subscriber_count" label={t('globals.terms.subscribers')} {...sortProps} />,
      render: (l) => (
        <div>
          {canSubs
            ? <Link to={`/admin/subscribers/lists/${l.id}`} title={t('lists.viewSubscribers')}><strong>{num(l.subscriber_count)}</strong></Link>
            : <strong>{num(l.subscriber_count)}</strong>}
          <SubBreakdown list={l} />
        </div>
      ),
    },
    {
      key: 'created_at',
      label: <SortHead field="created_at" label={t('globals.fields.createdAt')} {...sortProps} />,
      className: 'text-sm text-muted-foreground',
      render: (l) => listDate(l.created_at),
    },
    {
      key: 'updated_at',
      label: <SortHead field="updated_at" label={t('globals.fields.updatedAt')} {...sortProps} />,
      className: 'text-sm text-muted-foreground',
      render: (l) => listDate(l.updated_at),
    },
    {
      key: 'actions',
      label: '',
      className: 'w-12 text-right',
      render: (l) => {
        const manage = canManageList(l.id);
        return (
          <RowMenu label="Actions">
            <MenuLink to={`/admin/lists/${l.id}`} icon={Eye}>{t('globals.buttons.view')}</MenuLink>
            <MenuLink to={`/admin/lists/analytics${qs({ id: l.id, from: dayISO(Date.now() - 90 * 86400e3) })}`} icon={ChartColumn}>{t('globals.terms.analytics')}</MenuLink>
            {manage || can('subscribers:import') ? <MenuDivider /> : null}
            {manage ? <MenuButton icon={Pencil} onClick={() => setListForm(l.id)}>{t('globals.buttons.edit')}</MenuButton> : null}
            {can('subscribers:import') ? <MenuLink to={`/admin/subscribers/import?list_id=${l.id}`} icon={Upload}>{t('globals.terms.import')}</MenuLink> : null}
            {manage ? (
              <MenuButton danger disabled={action.busy} icon={Trash2} onClick={() => deleteOne(l)}>{t('globals.buttons.delete')}</MenuButton>
            ) : null}
            {canCampaigns ? <MenuDivider /> : null}
            {canCampaigns ? <MenuLink to={`/admin/campaigns/new?list_id=${l.id}`} icon={Send}>{t('campaigns.newCampaign')}</MenuLink> : null}
            {canCampaigns && l.optin === 'double' ? (
              <MenuButton disabled={action.busy} icon={Send} onClick={() => optinCampaign(l)}>{t('lists.sendOptinCampaign')}</MenuButton>
            ) : null}
          </RowMenu>
        );
      },
    },
  ];

  const chips = [
    status === 'archived' ? { key: 'status', label: t('globals.terms.archived') } : null,
    type ? { key: 'type', label: type === 'public' ? t('globals.terms.public') : t('globals.terms.private') } : null,
    optin ? { key: 'optin', label: optinLabel(optin) } : null,
    tag ? { key: 'tag', label: `#${tag}` } : null,
  ].filter(Boolean);

  const allOnPage = rows.length > 0 && rows.every((l) => selected.has(l.id));

  const title = `${t('globals.terms.lists')}${state.data ? ` (${num(total)})` : ''}`;
  useEffect(() => {
    document.title = `${title} - listmonk`;
  }, [title]);

  const selectedCount = allMatching ? total : selected.size;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-4 flex shrink-0 flex-wrap items-center gap-3">
        <h1 className="m-0 text-2xl font-semibold">{title}</h1>
        <span className="flex-1" />
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); update({ query: search.trim() }); }}>
          <input type="search" placeholder={t('globals.buttons.search')} value={search} className="h-9 w-56 rounded-md border border-input bg-background px-3 text-sm" onChange={(e) => setSearch(e.target.value)} aria-label={t('lists.searchLists')} />
          <Button type="submit" variant="outline" size="icon" aria-label={t('globals.buttons.search')}><Search className="size-4" /></Button>
          {can('lists:manage_all') ? <Button type="button" variant="default" onClick={() => setListForm('new')}><Plus className="size-4" />{t('globals.buttons.new')}</Button> : null}
        </form>
      </div>

      {chips.length || query ? (
        <div className="mb-2 flex flex-wrap gap-2">
          {query ? <Button type="button" className="inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm" variant="outline" onClick={() => update({ query: '' })} title={t('globals.buttons.removeFilter')}>{ts('lists.searchChip', { query })} ×</Button> : null}
          {chips.map((c) => (
            <Button key={c.key} type="button" className="inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm" variant="outline" onClick={() => update({ [c.key]: '' })} title={t('globals.buttons.removeFilter')}>{c.label} ×</Button>
          ))}
        </div>
      ) : null}

      <Notice error={action.error} />

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1 [&_[data-slot=table-container]]:h-full">
          {selectedCount > 0 ? (
            <div className="absolute top-1.5 right-3 z-10">
              <RowMenu
                label={ts('globals.messages.numSelected', { num: selectedCount })}
                trigger={(
                  <Button type="button" className="h-8">
                    {ts('globals.messages.numSelected', { num: num(selectedCount) })}
                    <MoreHorizontal className="size-4" />
                  </Button>
                )}
              >
                {allOnPage && !allMatching && total > rows.length ? (
                  <MenuButton onClick={() => setAllMatching(true)}>{ts('lists.selectAllMatching', { num: num(total) })}</MenuButton>
                ) : null}
                <MenuButton danger disabled={action.busy} icon={Trash2} onClick={deleteSelected}>{t('globals.buttons.delete')}</MenuButton>
                <MenuButton icon={X} onClick={() => { setSelected(new Set()); setAllMatching(false); }}>{t('globals.buttons.clear')}</MenuButton>
              </RowMenu>
            </div>
          ) : null}
          <Loading state={state} />
          {state.data ? (
            <Table
              rows={rows}
              columns={columns}
              empty={t('lists.noLists')}
              selected={canManageAny ? selected : undefined}
              onSelect={(next) => { setSelected(next); setAllMatching(false); }}
            />
          ) : null}
        </div>
        <div className="shrink-0 pt-3">
          <Pager page={page} perPage={perPage} total={total} onPage={(p) => update({ page: p > 1 ? p : '' }, true)} />
        </div>
      </div>
      {listForm != null ? (
        <Modal wide title={listForm === 'new' ? t('lists.newList') : t('globals.buttons.edit')} onClose={() => setListForm(null)}>
          <ListForm listId={listForm === 'new' ? null : listForm} onSaved={() => { setListForm(null); state.reload(); }} />
        </Modal>
      ) : null}
    </div>
  );
}

const EMPTY_LIST = {
  name: '', type: 'private', optin: 'single', status: 'active', tags: '', description: '',
};

function ListTabs({ id, active, onEdit }) {
  const navigate = useNavigate();
  return (
    <Tabs
      tabs={[{ id: 'view', label: t('globals.buttons.view') }, { id: 'edit', label: t('globals.buttons.edit') }]}
      active={active}
      onChange={(tab) => (tab === 'edit' ? onEdit() : navigate(`/admin/lists/${id}`))}
    />
  );
}

export function ListForm({ listId = null, onSaved }) {
  const isNew = listId == null;
  const { can, canManageList } = useSession();
  const toast = useToast();
  const state = useLoad(isNew ? null : `/api/lists/${listId}`);
  const [form, setForm] = useState(isNew ? EMPTY_LIST : null);
  const action = useAction();
  const canSave = isNew ? can('lists:manage_all') : canManageList(listId);

  useEffect(() => {
    if (isNew) setForm(EMPTY_LIST);
    else if (state.data) {
      const l = state.data;
      setForm({
        name: l.name || '',
        type: l.type || 'private',
        optin: l.optin || 'single',
        status: l.status || 'active',
        tags: (l.tags || []).join(', '),
        description: l.description || '',
      });
    }
  }, [isNew, state.data]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const body = {
      name: form.name.trim(),
      type: form.type,
      optin: form.optin,
      status: form.status,
      tags: normalizeTags(form.tags),
      description: form.description || '',
    };
    const data = await action.run(() => api(isNew ? '/api/lists' : `/api/lists/${listId}`, { method: isNew ? 'POST' : 'PUT', body }));
    if (data) {
      toast(ts(isNew ? 'globals.messages.created' : 'globals.messages.updated', { name: data.name }));
      onSaved();
    }
  }

  return (
    <>
      {!isNew ? <Loading state={state} /> : null}
      {form ? (
        <form className="mx-auto flex w-full max-w-3xl flex-col gap-4" onSubmit={submit}>
          <div className="rounded-[8px] border border-border bg-card p-4">
            {!canSave ? <Notice>{t('lists.noPermissionSave')}</Notice> : null}
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
              <Field className="sm:col-span-2 xl:col-span-3" label={t('globals.fields.name')}>
                <input value={form.name} onChange={set('name')} maxLength={200} required autoFocus className="box-border h-9 w-full max-w-full rounded-md border border-input bg-background px-2 text-sm" />
              </Field>
              <Field label={t('globals.fields.type')} help={t('lists.typeHelp')}>
                <select value={form.type} onChange={set('type')} required className="box-border h-9 w-full max-w-full rounded-md border border-input bg-background px-2 text-sm">
                  <option value="private">{t('globals.terms.private')}</option>
                  <option value="public">{t('globals.terms.public')}</option>
                </select>
              </Field>
              <Field label={t('lists.optin')} help={t('lists.optinHelp')}>
                <select value={form.optin} onChange={set('optin')} required className="box-border h-9 w-full max-w-full rounded-md border border-input bg-background px-2 text-sm">
                  <option value="single">{t('lists.optins.single')}</option>
                  <option value="double">{t('lists.optins.double')}</option>
                </select>
              </Field>
              <Field label={t('globals.terms.tags')} help={t('lists.tagsHelp')}>
                <input value={form.tags} onChange={set('tags')} placeholder={t('lists.tagsPlaceholder')} className="box-border h-9 w-full max-w-full rounded-md border border-input bg-background px-2 text-sm" />
              </Field>
              <Field className="sm:col-span-2 xl:col-span-3" label={t('globals.fields.description')}>
                <textarea value={form.description} onChange={set('description')} maxLength={2000} className="box-border min-h-24 w-full max-w-full resize-y rounded-md border border-input bg-background p-2 text-sm" />
              </Field>
            </div>
            <div className="mt-2 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">{t('globals.terms.archived')}</p>
                <p className="text-sm text-muted-foreground">{t('lists.archivedHelp')}</p>
              </div>
              <Switch
                checked={form.status === 'archived'}
                onCheckedChange={(value) => setForm((f) => ({ ...f, status: value ? 'archived' : 'active' }))}
                aria-label={t('globals.terms.archived')}
              />
            </div>
          </div>
          <Notice error={action.error} />
          {canSave ? (
            <div className="flex justify-end">
              <Button type="submit" disabled={action.busy} variant="default">{action.busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</Button>
            </div>
          ) : null}
        </form>
      ) : null}
    </>
  );
}

function ListCharts({ list }) {
  const { can } = useSession();
  const canCampaignCharts = can('campaigns:get', 'campaigns:get_all') && can('campaigns:get_analytics');
  const [range] = useState(() => ({ from: isoDaysAgo(90), to: nowISO() }));
  const base = { id: list.id, from: range.from, to: range.to, interval: 'day' };
  const subs = useLoad(`/api/lists/analytics/subscriptions${qs(base)}`);
  const unsubs = useLoad(`/api/lists/analytics/unsubscriptions${qs(base)}`);
  const views = useLoad(canCampaignCharts ? `/api/lists/analytics/views${qs(base)}` : null);

  const subSeries = useMemo(() => [
    { label: tc('globals.terms.subscriptions', 2), color: COLORS[0], points: groupPoints(subs.data, 'list_id').get(list.id) || [] },
    { label: t('globals.terms.unsubscribed'), color: COLORS[3], dashed: true, points: groupPoints(unsubs.data, 'list_id').get(list.id) || [] },
  ], [subs.data, unsubs.data, list.id]);
  const viewSeries = useMemo(() => [
    { label: t('globals.terms.views'), color: COLORS[2], points: groupPoints(views.data, 'list_id').get(list.id) || [] },
  ], [views.data, list.id]);

  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
      <div className="rounded-md border border-border bg-card p-4">
        <h2 style={{ marginTop: 0 }}>{tc('globals.terms.subscriptions', 2)} <span className="text-muted-foreground text-sm">({t('globals.terms.last90Days')})</span></h2>
        <Notice error={subs.error || unsubs.error} />
        {subs.loading || unsubs.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : <LineChart series={subSeries} />}
      </div>
      {canCampaignCharts ? (
        <div className="rounded-md border border-border bg-card p-4">
          <h2 style={{ marginTop: 0 }}>{t('dashboard.campaignViews')} <span className="text-muted-foreground text-sm">({t('globals.terms.last90Days')})</span></h2>
          <Notice error={views.error} />
          {views.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : <LineChart series={viewSeries} />}
        </div>
      ) : null}
    </div>
  );
}

function ListCampaigns({ listID }) {
  const [page, setPage] = useState(1);
  const state = useLoad(`/api/campaigns${qs({
    list_id: listID, no_body: true, page, per_page: DEFAULT_PER_PAGE, order_by: 'created_at', order: 'desc',
  })}`);
  const rows = asRows(state.data);
  const columns = [
    { key: 'name', label: t('globals.fields.name'), render: (c) => <Link to={`/admin/campaigns/${c.id}`}>{c.name}</Link> },
    { key: 'status', label: t('globals.fields.status'), render: (c) => <StatusTag status={c.status} /> },
    { key: 'created_at', label: t('globals.fields.createdAt'), render: (c) => formatDate(c.created_at) },
    { key: 'sent', label: t('globals.terms.sent'), className: 'text-right', render: (c) => `${num(c.sent)} / ${num(c.to_send)}` },
    { key: 'views', label: t('globals.terms.views'), className: 'text-right', render: (c) => num(c.views) },
    { key: 'clicks', label: t('globals.terms.clicks'), className: 'text-right', render: (c) => num(c.clicks) },
  ];
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <h2 style={{ marginTop: 0 }}>{t('globals.terms.campaigns')}</h2>
      <Loading state={state} />
      {state.data ? (
        <>
          <Table rows={rows} columns={columns} empty={t('lists.noCampaigns')} />
          <Pager page={page} perPage={state.data.per_page} total={state.data.total} onPage={setPage} />
        </>
      ) : null}
    </div>
  );
}

export function ListView() {
  const { id } = useParams();
  const {
    can, canManageList, config, canSubs, canCampaigns,
  } = useListPerms();
  const toast = useToast();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const state = useLoad(`/api/lists/${id}`);
  const action = useAction();
  const l = state.data;
  const manage = canManageList(id);
  const root = config?.root_url || '';

  async function remove() {
    if (!confirmAction(ts('lists.confirmDeleteNamed', { name: l.name }))) return;
    const ok = await action.run(() => api(`/api/lists/${l.id}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(ts('globals.messages.deleted', { name: l.name }));
      navigate('/admin/lists');
    }
  }

  async function optinCampaign() {
    if (!confirmAction(ts('lists.confirmOptinCampaign', { name: l.name }))) return;
    const data = await action.run(() => createOptinCampaign(l, config?.from_email));
    if (data) {
      toast(ts('globals.messages.created', { name: data.name }));
      navigate(`/admin/campaigns/${data.id}/content`);
    }
  }

  const subsLink = (status) => `/admin/subscribers/lists/${id}${status ? `?subscription_status=${status}` : ''}`;
  const counts = l?.subscriber_statuses || {};

  return (
    <>
      <PageHead title={l?.name || t('globals.terms.list')}>
        <Link to="/admin/lists">{t('menu.allLists')}</Link>
        {l && manage ? <Button type="button" disabled={action.busy} onClick={remove} variant="destructive">{t('globals.buttons.delete')}</Button> : null}
      </PageHead>
      <ListTabs id={id} active="view" onEdit={() => setEditing(true)} />
      {editing ? (
        <Modal wide title={t('globals.buttons.edit')} onClose={() => setEditing(false)}>
          <ListForm listId={Number(id)} onSaved={() => { setEditing(false); state.reload(); }} />
        </Modal>
      ) : null}
      <Loading state={state} />
      <Notice error={action.error} />
      {l ? (
        <div className="flex flex-col gap-4">
          <div className="rounded-md border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <TypeTags list={l} />
              {l.status === 'archived' ? <Tag kind="warn">{t('globals.terms.archived')}</Tag> : <Tag kind="ok">{t('lists.active')}</Tag>}
              <span className="flex-1" />
              <div className="flex flex-wrap gap-2 font-mono text-xs">
                <Button type="button" title={t('globals.messages.clickToCopy')} variant="outline" size="sm" onClick={() => copyText(l.id, toast)}>{t('globals.fields.id')} {l.id}</Button>
                <Button type="button" title={t('globals.messages.clickToCopy')} variant="outline" size="sm" onClick={() => copyText(l.uuid, toast)}>{t('globals.fields.uuid')} {l.uuid}</Button>
              </div>
            </div>
            {l.description ? <p>{l.description}</p> : null}
            {l.tags?.length ? (
              <p>{l.tags.map((tg) => <Link key={tg} to={`/admin/lists?tag=${encodeURIComponent(tg)}`} className="">#{tg}</Link>)}</p>
            ) : null}
            <p className="text-muted-foreground text-sm">{ts('lists.createdUpdated', { created: formatDate(l.created_at), updated: formatDate(l.updated_at) })}</p>
            <div className="flex flex-wrap items-center gap-3">
              {manage ? <Button type="button" variant="link" onClick={() => setEditing(true)}>{t('globals.buttons.edit')}</Button> : null}
              {canSubs ? <Link to={subsLink('')}>{t('globals.terms.subscribers')}</Link> : null}
              <Link to={`/admin/lists/analytics${qs({ id, from: dayISO(Date.now() - 90 * 86400e3) })}`}>{t('globals.terms.analytics')}</Link>
              {can('subscribers:import') ? <Link to={`/admin/subscribers/import?list_id=${id}`}>{t('globals.terms.import')}</Link> : null}
              {canCampaigns ? <Link to={`/admin/campaigns/new?list_id=${id}`}>{t('campaigns.newCampaign')}</Link> : null}
              {canCampaigns && l.optin === 'double' ? (
                <Button type="button" disabled={action.busy} onClick={optinCampaign} variant="link">{t('lists.sendOptinCampaign')}</Button>
              ) : null}
              {l.type === 'public' && config?.public_archive ? (
                <>
                  <a href={`${root}/archive/list/${l.uuid}`} target="_blank" rel="noopener noreferrer">{t('lists.publicArchive')}</a>
                  <a href={`${root}/archive/list/${l.uuid}.xml`} target="_blank" rel="noopener noreferrer">
                    <img src="/public/static/rss.svg" alt="" className="inline-block h-3.5 w-3.5 align-middle" /> {t('public.rssFeed')}
                  </a>
                </>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
            <div className="rounded-md border border-border bg-card p-4">
              <small className="text-muted-foreground">{t('globals.terms.subscribers')}</small>
              <div className="text-3xl font-semibold">{canSubs ? <Link to={subsLink('')}>{num(l.subscriber_count)}</Link> : num(l.subscriber_count)}</div>
            </div>
            {['confirmed', 'unconfirmed', 'unsubscribed'].map((s) => (
              <div className="rounded-md border border-border bg-card p-4" key={s}>
                <small className="text-muted-foreground" style={{ textTransform: 'capitalize' }}>{t(`globals.terms.${s}`)}</small>
                <div className="text-3xl font-semibold">{canSubs ? <Link to={subsLink(s)}>{num(counts[s])}</Link> : num(counts[s])}</div>
              </div>
            ))}
          </div>

          <ListCharts list={l} />
          {can('campaigns:get', 'campaigns:get_all') ? <ListCampaigns listID={l.id} /> : null}
        </div>
      ) : null}
    </>
  );
}
