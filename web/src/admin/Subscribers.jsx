import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Activity, Ban, Download, Eye, List, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { api, asRows, download, qs } from '../api.js';
import { locale, t, tc, ts } from '../i18n.js';
import { Loading, Modal, Notice, PageHead, Pager, Table, Tag, confirmAction, useAction, useLoad, useToast , Button } from '../ui.jsx';
import { Textarea } from '@/components/ui/textarea';
import { useSession } from './session.jsx';
import { FilterSelect, LISTS_PATH, ManageListsModal, SortHeader, StatusTag, parseLists } from './subscribers/common.jsx';
import { DetailsForm } from './subscribers/SubscriberPage.jsx';
import { ImportDialog } from './Import.jsx';

export { Subscriber } from './subscribers/SubscriberPage.jsx';

const PER_PAGE = [20, 50];
const AVATAR = ['#7c6cf0', '#3b82f6', '#14b8a6', '#f59e0b', '#ec4899'];
const menuItem = 'flex w-full cursor-pointer appearance-none items-center gap-2 border-0 bg-transparent px-3 py-1.5 text-left text-sm no-underline transition-colors focus-visible:outline-none';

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

function subDate(value) {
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
        <Button type="button" variant="ghost" size="icon" className="bg-transparent active:translate-y-0 hover:bg-muted focus-visible:bg-muted" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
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

function SqlQuery({ query, applied, onChange, onApply, onReset }) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null);
  const ref = useRef(null);
  const panelRef = useRef(null);
  function place() {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setBox({ top: rect.bottom + 6, right: Math.max(8, window.innerWidth - rect.right) });
  }
  useEffect(() => {
    if (!open) return undefined;
    place();
    panelRef.current?.querySelector('textarea')?.focus();
    function onDoc(e) {
      if (ref.current?.contains(e.target) || panelRef.current?.contains(e.target)) return;
      setOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);
  function apply(e) {
    e.preventDefault();
    onApply();
    setOpen(false);
  }
  return (
    <div ref={ref}>
      <Button type="button" variant="outline" className="box-border h-9 active:translate-y-0" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)}>
        SQL
      </Button>
      {open ? createPortal(
        <form
          ref={panelRef}
          role="dialog"
          aria-label={t('subscribers.sqlQuery')}
          className="fixed z-50 w-[28rem] max-w-[calc(100vw-1rem)] rounded-md border border-border bg-card p-3 shadow-md"
          style={box ? { top: box.top, right: box.right } : { top: -9999, right: 8 }}
          onSubmit={apply}
        >
          <Textarea
            value={query}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) apply(e); }}
            placeholder="lm_subscribers.name LIKE '%user%' or lm_subscribers.status='blocklisted'"
            aria-label={t('subscribers.sqlQuery')}
            className="min-h-28 font-mono text-sm"
          />
          <p className="mt-2 text-sm text-muted-foreground">
            {t('subscribers.advancedQueryHelp')}.{' '}
            <a href="https://listmonk.app/docs/querying-and-segmentation" target="_blank" rel="noopener noreferrer">{t('globals.buttons.learnMore')}</a>
          </p>
          <div className="mt-3 flex items-center justify-end gap-2">
            <Button type="button" variant="outline" disabled={!query.trim() && !applied} onClick={onReset}>{t('globals.buttons.reset')}</Button>
            <Button type="submit" variant="default">{t('subscribers.runQuery')}</Button>
          </div>
        </form>,
        document.body,
      ) : null}
    </div>
  );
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

export function Subscribers() {
  const { listID } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useSession();
  const canRead = can('subscribers:get', 'subscribers:get_all');
  const canManage = can('subscribers:manage');
  const canSQL = can('subscribers:sql_query');
  const canImport = can('subscribers:import');
  const canBounces = can('bounces:get');

  const filters = {
    page: Number(params.get('page')) || 1,
    per_page: Number(params.get('per_page')) || PER_PAGE[0],
    search: params.get('search') || '',
    query: canSQL ? params.get('query') || '' : '',
    subscription_status: params.get('subscription_status') || '',
    status: params.get('status') || '',
    order_by: params.get('order_by') || '',
    order: params.get('order') || '',
    list_id: listID ? [Number(listID)] : params.getAll('list_id').map(Number).filter(Boolean),
  };
  const path = canRead ? `/api/subscribers${qs(filters)}` : null;
  const state = useLoad(path);
  const listsState = useLoad(canRead ? LISTS_PATH : null);
  const allLists = asRows(listsState.data);
  const rows = asRows(state.data);
  const total = state.data?.total || 0;

  const [search, setSearch] = useState(filters.search);
  const [query, setQuery] = useState(filters.query);
  useEffect(() => setSearch(filters.search), [filters.search]);
  useEffect(() => setQuery(filters.query), [filters.query]);

  const [creating, setCreating] = useState(false);
  const [importOpen, setImportOpen] = useState(params.get('import') === '1');
  const [selected, setSelected] = useState(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const { busy, error, run } = useAction();

  const clearSelection = () => {
    setSelected(new Set());
    setAllMatching(false);
  };
  useEffect(clearSelection, [path]);

  const listName = useMemo(() => {
    const m = new Map(allLists.map((l) => [l.id, l.name]));
    return (id) => m.get(id) || `#${id}`;
  }, [allLists]);

  const setFilter = (changes) => {
    const next = new URLSearchParams(params);
    if (!('page' in changes)) next.delete('page');
    Object.entries(changes).forEach(([k, v]) => {
      next.delete(k);
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x));
      else if (v !== '' && v !== null && v !== undefined) next.set(k, v);
    });
    setParams(next);
  };

  const pickList = (id) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    next.delete('list_id');
    const s = next.toString();
    navigate(`${id ? `/admin/subscribers/lists/${id}` : '/admin/subscribers'}${s ? `?${s}` : ''}`);
  };

  const onSearch = (e) => {
    e.preventDefault();
    setFilter({ search: search.trim() });
  };

  const onSort = (field, order) => setFilter({ order_by: field, order });

  const count = allMatching ? total : selected.size;
  const ids = [...selected].map(Number);

  // Body read by subQueryReq in the /api/subscribers/query/* handlers.
  const queryBody = () => ({
    all: !filters.query.trim() && !filters.search.trim(),
    search: filters.search,
    query: filters.query,
    list_ids: filters.list_id,
    subscription_status: filters.subscription_status,
    subscriber_status: filters.status,
  });

  const afterBulk = (message) => {
    toast(message);
    clearSelection();
    state.reload();
  };

  const onDeleteSelected = () => {
    if (!confirmAction(tc('subscribers.confirmDelete', count))) return;
    run(async () => {
      if (allMatching) await api('/api/subscribers/query/delete', { method: 'POST', body: queryBody() });
      else await api(`/api/subscribers${qs({ id: ids })}`, { method: 'DELETE' });
      afterBulk(tc('subscribers.subscribersDeleted', count));
    });
  };

  const onBlocklistSelected = () => {
    if (!confirmAction(tc('subscribers.confirmBlocklist', count))) return;
    run(async () => {
      if (allMatching) await api('/api/subscribers/query/blocklist', { method: 'PUT', body: queryBody() });
      else await api('/api/subscribers/blocklist', { method: 'PUT', body: { ids } });
      afterBulk(tc('subscribers.subscribersBlocklisted', count));
    });
  };

  const onManageLists = async (payload) => {
    if (allMatching) await api('/api/subscribers/query/lists', { method: 'PUT', body: { ...payload, ...queryBody() } });
    else await api('/api/subscribers/lists', { method: 'PUT', body: { ...payload, ids } });
    setManageOpen(false);
    afterBulk(t('subscribers.listChangeApplied'));
  };

  const onExport = () => {
    const useIDs = selected.size > 0 && !allMatching;
    const num = useIDs ? selected.size : total;
    if (!confirmAction(tc('subscribers.confirmExport', num))) return;
    run(async () => {
      await download(`/api/subscribers/export${qs({
        search: filters.search,
        query: filters.query,
        list_id: filters.list_id,
        status: filters.status,
        subscription_status: filters.subscription_status,
        id: useIDs ? ids : undefined,
      })}`, {}, 'subscribers.csv');
    });
  };

  const onDownloadOne = (row) => run(() => download(`/api/subscribers/${row.id}/export`, {}, `subscriber-${row.id}.json`));

  const onDeleteOne = (row) => {
    if (!confirmAction(ts('globals.messages.confirmDeleteNamed', { name: row.email }))) return;
    run(async () => {
      await api(`/api/subscribers/${row.id}`, { method: 'DELETE' });
      toast(ts('globals.messages.deleted', { name: row.email }));
      state.reload();
    });
  };

  const title = `${t('globals.terms.subscribers')}${state.data ? ` (${total})` : ''}`;
  useEffect(() => {
    document.title = `${title} - listmonk`;
  }, [title]);

  if (!canRead) {
    return (
      <>
        <PageHead title={t('globals.terms.subscribers')} />
        <Notice error={t('subscribers.noPermissionView')} />
      </>
    );
  }

  const sort = (label, field) => <SortHeader label={label} field={field} orderBy={filters.order_by} order={filters.order} onSort={onSort} />;
  const currentList = filters.list_id.length === 1 ? filters.list_id[0] : '';
  const hasFilters = filters.search || filters.query || filters.status || filters.subscription_status || filters.list_id.length;
  const filterLabel = {
    enabled: t('globals.terms.enabled'),
    disabled: t('globals.terms.disabled'),
    blocklisted: t('globals.terms.blocklisted'),
    deleted: t('globals.terms.deleted'),
    unconfirmed: t('globals.terms.unconfirmed'),
    confirmed: t('globals.terms.confirmed'),
    unsubscribed: t('globals.terms.unsubscribed'),
    none: t('subscribers.withoutLists'),
  };
  const chipClass = 'inline-flex h-auto items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm hover:bg-muted focus-visible:bg-muted active:translate-y-0';

  const columns = [
    {
      key: 'email',
      label: sort(t('globals.fields.email'), 'email'),
      render: (s) => {
        const subs = parseLists(s.lists);
        const blocked = s.status === 'blocklisted' || s.status === 'deleted';
        return (
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: avatarColor(s.name || s.email) }}>
              {initials(s.name || s.email)}
            </span>
            <div className="min-w-0">
              <Link to={`/admin/subscribers/${s.id}`} className={blocked ? 'font-medium text-destructive line-through no-underline hover:text-destructive' : 'font-medium text-foreground no-underline hover:text-primary'}>{s.email}</Link>
              {s.status !== 'enabled' ? (
                <Button type="button" title={ts('globals.messages.filterBy', { name: t(`globals.terms.${s.status}`) })} variant="link" className="ml-1 h-auto p-0 hover:bg-transparent" onClick={() => setFilter({ status: s.status })}>
                  <StatusTag status={s.status} />
                </Button>
              ) : null}
              {subs.length ? (
                <div className="mt-1 flex flex-wrap gap-1">
                  {subs.slice(0, 3).map((l) => (
                    <Button key={l.id} type="button" title={ts('globals.messages.filterBy', { name: `${l.name} (${t(`globals.terms.${l.subscription_status}`)})` })} disabled={l.restricted} variant="link" className="h-auto p-0 hover:bg-transparent" onClick={() => pickList(l.id)}>
                      <Tag kind={{ confirmed: 'ok', unsubscribed: 'danger' }[l.subscription_status]}>{l.name}</Tag>
                    </Button>
                  ))}
                  {subs.length > 3 ? (
                    <Link to={`/admin/subscribers/${s.id}/lists`} className="text-sm" title={subs.slice(3).map((l) => l.name).join(', ')}>
                      {tc('subscribers.moreLists', subs.length - 3)}
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        );
      },
    },
    { key: 'name', label: sort(t('globals.fields.name'), 'name'), render: (s) => <Link to={`/admin/subscribers/${s.id}`} className={s.status === 'blocklisted' || s.status === 'deleted' ? 'text-destructive line-through no-underline hover:text-destructive' : 'text-foreground no-underline hover:text-primary'}>{s.name}</Link> },
    { key: 'created_at', label: sort(t('globals.fields.createdAt'), 'created_at'), className: 'text-sm text-muted-foreground', render: (s) => subDate(s.created_at) },
    { key: 'updated_at', label: sort(t('globals.fields.updatedAt'), 'updated_at'), className: 'text-sm text-muted-foreground', render: (s) => subDate(s.updated_at) },
    {
      key: 'actions',
      label: '',
      className: 'w-12 text-right',
      render: (s) => (
        <RowMenu label="Actions">
          {canManage ? <MenuLink to={`/admin/subscribers/${s.id}/edit`} icon={Pencil}>{t('globals.buttons.edit')}</MenuLink> : null}
          {canManage ? <MenuDivider /> : null}
          <MenuLink to={`/admin/subscribers/${s.id}`} icon={Eye}>{t('globals.buttons.view')}</MenuLink>
          <MenuLink to={`/admin/subscribers/${s.id}/lists`} icon={List}>{t('globals.terms.lists')}</MenuLink>
          <MenuLink to={`/admin/subscribers/${s.id}/activity`} icon={Activity}>{t('globals.terms.activity')}</MenuLink>
          {canBounces ? <MenuLink to={`/admin/subscribers/${s.id}/bounces`} icon={Activity}>{t('globals.terms.bounces')}</MenuLink> : null}
          <MenuButton disabled={busy} icon={Download} onClick={() => onDownloadOne(s)}>{t('globals.buttons.downloadData')}</MenuButton>
          {canManage ? <MenuDivider /> : null}
          {canManage ? <MenuButton danger disabled={busy} icon={Trash2} onClick={() => onDeleteOne(s)}>{t('globals.buttons.delete')}</MenuButton> : null}
        </RowMenu>
      ),
    },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="m-0 text-2xl font-semibold">{title}</h1>
        {filters.search ? <Button type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => { setSearch(''); setFilter({ search: '' }); }}>{ts('lists.searchChip', { query: filters.search })} ×</Button> : null}
        {currentList ? <Button type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => pickList('')}>{listName(currentList)} ×</Button> : null}
        {filters.subscription_status ? <Button type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => setFilter({ subscription_status: '' })}>{filterLabel[filters.subscription_status]} ×</Button> : null}
        {filters.status ? <Button type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => setFilter({ status: '' })}>{filterLabel[filters.status]} ×</Button> : null}
        {filters.query ? <Button type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => { setQuery(''); setFilter({ query: '' }); }}>SQL ×</Button> : null}
        <span className="flex-1" />
        <form className="flex flex-wrap items-center gap-2" onSubmit={onSearch}>
          <input type="search" value={search} className="box-border h-9 w-56 rounded-md border border-input bg-background px-3 text-sm" onChange={(e) => setSearch(e.target.value)} placeholder={t('subscribers.queryPlaceholder')} aria-label={t('globals.buttons.search')} />
          {canSQL ? (
            <SqlQuery
              query={query}
              applied={filters.query}
              onChange={setQuery}
              onApply={() => setFilter({ query: query.trim() })}
              onReset={() => { setQuery(''); setFilter({ query: '' }); }}
            />
          ) : null}
          <Button type="submit" variant="default" size="icon" className="box-border size-9 active:translate-y-0" aria-label={t('globals.buttons.search')}><Search className="size-4" /></Button>
          {canImport ? (
            <Button type="button" variant="default" className="box-border h-9 active:translate-y-0" onClick={() => setImportOpen(true)}>
              <Upload className="size-4" />{t('globals.terms.import')}
            </Button>
          ) : null}
          <Button type="button" disabled={busy || !total} onClick={onExport} variant="default" className="box-border h-9 active:translate-y-0">
            <Download className="size-4" />{t('globals.buttons.exportCsv')}
          </Button>
          {canManage ? <Button type="button" variant="default" className="box-border h-9 active:translate-y-0" onClick={() => setCreating(true)}><Plus className="size-4" />{t('subscribers.newSubscriber')}</Button> : null}
        </form>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FilterSelect
          label={t('globals.terms.list')}
          value={currentList ? String(currentList) : 'all'}
          onValueChange={(value) => pickList(value === 'all' ? '' : value)}
          options={[
            { value: 'all', label: t('menu.allLists') },
            ...allLists.map((l) => ({ value: String(l.id), label: l.name })),
            ...(currentList && !allLists.some((l) => l.id === currentList) ? [{ value: String(currentList), label: listName(currentList) }] : []),
          ]}
        />
        <FilterSelect
          label={t('subscribers.subscriptionStatus')}
          value={filters.subscription_status || 'any'}
          onValueChange={(value) => setFilter({ subscription_status: value === 'any' ? '' : value })}
          options={[
            { value: 'any', label: t('subscribers.anySubscriptionStatus') },
            { value: 'unconfirmed', label: t('globals.terms.unconfirmed') },
            { value: 'confirmed', label: t('globals.terms.confirmed') },
            { value: 'unsubscribed', label: t('globals.terms.unsubscribed') },
            { value: 'none', label: t('subscribers.withoutLists') },
          ]}
        />
        <FilterSelect
          label={t('subscribers.subscriberStatus')}
          value={filters.status || 'any'}
          onValueChange={(value) => setFilter({ status: value === 'any' ? '' : value })}
          options={[
            { value: 'any', label: t('subscribers.anySubscriberStatus') },
            { value: 'enabled', label: t('globals.terms.enabled') },
            { value: 'disabled', label: t('globals.terms.disabled') },
            { value: 'blocklisted', label: t('globals.terms.blocklisted') },
            { value: 'deleted', label: t('globals.terms.deleted') },
          ]}
        />
        <FilterSelect
          label={t('globals.terms.perPage')}
          value={String(filters.per_page)}
          onValueChange={(value) => setFilter({ per_page: value })}
          options={PER_PAGE.map((n) => ({ value: String(n), label: ts('globals.terms.numPerPage', { num: n }) }))}
        />
        {hasFilters ? <Button type="button" variant="link" className="active:translate-y-0" onClick={() => navigate('/admin/subscribers')}>{t('globals.buttons.clearFilters')}</Button> : null}
      </div>

      <Notice error={error} />
      <Loading state={state} />

      {state.data ? (
        <div className="relative">
          {count > 0 ? (
            <div className="absolute top-1.5 right-3 z-10">
              <RowMenu
                label={ts('globals.messages.numSelected', { num: count })}
                trigger={(
                  <Button type="button" className="h-8 active:translate-y-0">
                    {ts('globals.messages.numSelected', { num: count })}
                    <MoreHorizontal className="size-4" />
                  </Button>
                )}
              >
                {rows.length > 0 && rows.every((s) => selected.has(s.id)) && !allMatching && total > rows.length ? (
                  <MenuButton onClick={() => setAllMatching(true)}>{ts('subscribers.selectAllMatching', { num: total })}</MenuButton>
                ) : null}
                <MenuButton disabled={busy} icon={Download} onClick={onExport}>{t('globals.buttons.export')}</MenuButton>
                {canManage ? <MenuButton disabled={busy} icon={List} onClick={() => setManageOpen(true)}>{t('subscribers.manageLists')}</MenuButton> : null}
                {canManage ? <MenuButton disabled={busy} icon={Ban} onClick={onBlocklistSelected}>{t('globals.terms.blocklist')}</MenuButton> : null}
                {canManage ? <MenuButton danger disabled={busy} icon={Trash2} onClick={onDeleteSelected}>{t('globals.buttons.delete')}</MenuButton> : null}
                <MenuButton icon={X} onClick={clearSelection}>{t('globals.buttons.clear')}</MenuButton>
              </RowMenu>
            </div>
          ) : null}
          <Table
            rows={rows}
            columns={columns}
            selected={selected}
            onSelect={(s) => { setSelected(s); setAllMatching(false); }}
            empty={t('subscribers.noSubscribers')}
          />
          <Pager page={filters.page} perPage={state.data.per_page || filters.per_page} total={total} onPage={(p) => setFilter({ page: p })} />
        </div>
      ) : null}

      {importOpen ? (
        <Modal className="bg-background !max-w-[calc(100vw-2rem)] sm:!max-w-4xl max-h-[92vh] overflow-x-hidden" title={t('import.title')} onClose={() => {
          setImportOpen(false);
          if (params.get('import')) {
            const next = new URLSearchParams(params);
            next.delete('import');
            setParams(next, { replace: true });
          }
          state.reload();
        }}>
          <ImportDialog listIds={filters.list_id} />
        </Modal>
      ) : null}

      {creating ? (
        <Modal wide title={t('subscribers.newSubscriber')} onClose={() => setCreating(false)}>
          <DetailsForm
            isNew
            allLists={allLists}
            canSave={canManage}
            onSaved={(data) => {
              toast(ts('globals.messages.created', { name: data.email }));
              setCreating(false);
              state.reload();
            }}
          />
        </Modal>
      ) : null}

      {manageOpen ? (
        <ManageListsModal
          target={allMatching ? tc('subscribers.targetMatching', count) : tc('subscribers.targetSelected', count)}
          lists={allLists}
          onSubmit={onManageLists}
          onClose={() => setManageOpen(false)}
        />
      ) : null}
    </>
  );
}
