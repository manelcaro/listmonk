import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, asRows, download, qs } from '../api.js';
import { t, tc, ts } from '../i18n.js';
import { Loading, Modal, Notice, PageHead, Pager, Table, Tag, confirmAction, formatDate, useAction, useLoad, useToast , Button } from '../ui.jsx';
import { useSession } from './session.jsx';
import { LISTS_PATH, ManageListsModal, SortHeader, StatusTag, parseLists } from './subscribers/common.jsx';
import { DetailsForm } from './subscribers/SubscriberPage.jsx';

export { Subscriber } from './subscribers/SubscriberPage.jsx';

const PER_PAGE = [20, 50];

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
  const [sqlOpen, setSqlOpen] = useState(Boolean(filters.query));
  useEffect(() => setSearch(filters.search), [filters.search]);
  useEffect(() => setQuery(filters.query), [filters.query]);

  const [creating, setCreating] = useState(false);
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
    setFilter({ search: search.trim(), query: canSQL && sqlOpen ? query.trim() : '' });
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

  const onDeleteOne = (row) => {
    if (!confirmAction(ts('globals.messages.confirmDeleteNamed', { name: row.email }))) return;
    run(async () => {
      await api(`/api/subscribers/${row.id}`, { method: 'DELETE' });
      toast(ts('globals.messages.deleted', { name: row.email }));
      state.reload();
    });
  };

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

  const columns = [
    {
      key: 'email',
      label: sort(t('globals.fields.email'), 'email'),
      render: (s) => {
        const subs = parseLists(s.lists);
        return (
          <>
            <Link to={`/admin/subscribers/${s.id}`} className={`font-semibold ${s.status === 'blocklisted' ? 'text-muted-foreground line-through' : ''}`}>{s.email}</Link>{' '}
            {s.status !== 'enabled' ? (
              <Button type="button" title={ts('globals.messages.filterBy', { name: t(`globals.terms.${s.status}`) })} variant="link" onClick={() => setFilter({ status: s.status })}>
                <StatusTag status={s.status} />
              </Button>
            ) : null}
            {subs.length ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {subs.slice(0, 3).map((l) => (
                  <Button key={l.id} type="button" title={ts('globals.messages.filterBy', { name: `${l.name} (${t(`globals.terms.${l.subscription_status}`)})` })} disabled={l.restricted} variant="link" onClick={() => pickList(l.id)}
                  >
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
          </>
        );
      },
    },
    { key: 'name', label: sort(t('globals.fields.name'), 'name'), render: (s) => <Link to={`/admin/subscribers/${s.id}`}>{s.name}</Link> },
    { key: 'created_at', label: sort(t('globals.fields.createdAt'), 'created_at'), render: (s) => formatDate(s.created_at) },
    { key: 'updated_at', label: sort(t('globals.fields.updatedAt'), 'updated_at'), render: (s) => formatDate(s.updated_at) },
    {
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (s) => (
        <>
          <Link to={`/admin/subscribers/${s.id}/lists`} className="text-sm">{t('globals.terms.lists')}</Link>{' '}
          <Link to={`/admin/subscribers/${s.id}/activity`} className="text-sm">{t('globals.terms.activity')}</Link>{' '}
          {canBounces ? <><Link to={`/admin/subscribers/${s.id}/bounces`} className="text-sm">{t('globals.terms.bounces')}</Link>{' '}</> : null}
          {canManage ? <Button type="button" disabled={busy} variant="destructive" size="sm" onClick={() => onDeleteOne(s)}>{t('globals.buttons.delete')}</Button> : null}
        </>
      ),
    },
  ];

  return (
    <>
      <PageHead title={`${t('globals.terms.subscribers')}${state.data ? ` (${total})` : ''}`}>
        {canImport ? <Link to={`/admin/subscribers/import${currentList ? `?list_id=${currentList}` : ''}`}>{t('globals.terms.import')}</Link> : null}
        <Button type="button" disabled={busy || !total} onClick={onExport} variant="outline">{t('globals.buttons.exportCsv')}</Button>
        {canManage ? <Button type="button" variant="default" onClick={() => setCreating(true)}>{t('subscribers.newSubscriber')}</Button> : null}
      </PageHead>

      <form className="mb-3 flex flex-wrap items-center gap-2" onSubmit={onSearch}>
        <select value={currentList} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => pickList(e.target.value)} aria-label={t('globals.terms.list')}>
          <option value="">{t('menu.allLists')}</option>
          {allLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          {currentList && !allLists.some((l) => l.id === currentList) ? <option value={currentList}>{listName(currentList)}</option> : null}
        </select>
        <select value={filters.subscription_status} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setFilter({ subscription_status: e.target.value })} aria-label={t('subscribers.subscriptionStatus')}>
          <option value="">{t('subscribers.anySubscriptionStatus')}</option>
          <option value="unconfirmed">{t('globals.terms.unconfirmed')}</option>
          <option value="confirmed">{t('globals.terms.confirmed')}</option>
          <option value="unsubscribed">{t('globals.terms.unsubscribed')}</option>
          <option value="none">{t('subscribers.withoutLists')}</option>
        </select>
        <select value={filters.status} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setFilter({ status: e.target.value })} aria-label={t('subscribers.subscriberStatus')}>
          <option value="">{t('subscribers.anySubscriberStatus')}</option>
          <option value="enabled">{t('globals.terms.enabled')}</option>
          <option value="disabled">{t('globals.terms.disabled')}</option>
          <option value="blocklisted">{t('globals.terms.blocklisted')}</option>
        </select>
        <input type="search" value={search} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setSearch(e.target.value)} placeholder={t('subscribers.queryPlaceholder')} aria-label={t('globals.buttons.search')} />
        <Button type="submit" variant="default">{t('globals.buttons.search')}</Button>
        {canSQL ? (
          <Button type="button" variant="outline" onClick={() => setSqlOpen((o) => !o)}>{sqlOpen ? t('subscribers.hideSql') : t('subscribers.advancedSql')}</Button>
        ) : null}
        <select value={filters.per_page} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setFilter({ per_page: e.target.value })} aria-label={t('globals.terms.perPage')}>
          {PER_PAGE.map((n) => <option key={n} value={n}>{ts('globals.terms.numPerPage', { num: n })}</option>)}
        </select>
        {hasFilters ? <Button type="button" variant="link" onClick={() => navigate('/admin/subscribers')}>{t('globals.buttons.clearFilters')}</Button> : null}
      </form>

      {canSQL && sqlOpen ? (
        <form className="mb-3 [&_textarea]:min-h-20 [&_textarea]:font-mono [&_textarea]:text-sm rounded-md border border-border bg-card p-4" onSubmit={onSearch}>
          <textarea 
            value={query}
            className="min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm" onChange={(e) => setQuery(e.target.value)}
            placeholder="lm_subscribers.name LIKE '%user%' or lm_subscribers.status='blocklisted'"
            aria-label={t('subscribers.sqlQuery')}
          />
          <p className="text-sm text-muted-foreground">
            {t('subscribers.sqlHelp')} <code>{"lm_subscribers.attribs->>'city' = 'Bengaluru'"}</code>.{' '}
            <a href="https://listmonk.app/docs/querying-and-segmentation" target="_blank" rel="noopener noreferrer">{t('globals.buttons.learnMore')}</a>
          </p>
          <div className="flex flex-wrap items-center gap-3 justify-end">
            <Button type="button" disabled={!query.trim() && !filters.query} variant="outline" onClick={() => { setQuery(''); setFilter({ query: '' }); }}>{t('globals.buttons.reset')}</Button>
            <Button type="submit" variant="default">{t('subscribers.runQuery')}</Button>
          </div>
        </form>
      ) : null}

      <Notice error={error} />
      <Loading state={state} />

      {count > 0 ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md bg-accent px-2 py-2">
          <strong>{allMatching ? ts('subscribers.allMatchingSelected', { num: total }) : ts('globals.messages.numSelected', { num: selected.size })}</strong>
          {!allMatching && total > rows.length && selected.size === rows.length ? (
            <Button type="button" variant="link" onClick={() => setAllMatching(true)}>{ts('subscribers.selectAllMatching', { num: total })}</Button>
          ) : null}
          <span className="flex-1" />
          <Button type="button" disabled={busy} onClick={onExport} variant="outline" size="sm">{t('globals.buttons.export')}</Button>
          {canManage ? (
            <>
              <Button type="button" disabled={busy} variant="outline" size="sm" onClick={() => setManageOpen(true)}>{t('subscribers.manageLists')}</Button>
              <Button type="button" disabled={busy} onClick={onBlocklistSelected} variant="outline" size="sm">{t('globals.terms.blocklist')}</Button>
              <Button type="button" disabled={busy} onClick={onDeleteSelected} variant="destructive" size="sm">{t('globals.buttons.delete')} {count}</Button>
            </>
          ) : null}
          <Button type="button" onClick={clearSelection} variant="link" size="sm">{t('globals.buttons.clearSelection')}</Button>
        </div>
      ) : null}

      {state.data ? (
        <>
          <Table
            rows={rows}
            columns={columns}
            selected={selected}
            onSelect={(s) => { setSelected(s); setAllMatching(false); }}
            empty={t('subscribers.noSubscribers')}
          />
          <Pager page={filters.page} perPage={state.data.per_page || filters.per_page} total={total} onPage={(p) => setFilter({ page: p })} />
        </>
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
