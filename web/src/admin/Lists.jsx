import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, asRows, qs } from '../api.js';
import { t, tc, ts } from '../i18n.js';
import {
  Check, Field, Loading, Notice, PageHead, Pager, Table, Tabs, Tag, confirmAction, formatDate,
  useAction, useLoad, useToast, Button } from '../ui.jsx';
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
    <Button type="button" variant="link" onClick={() => onSort(field)} title={ts('lists.sortBy', { name: label })}>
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
        <div>
          <Link to={`/admin/lists/${l.id}`} className={l.status === 'archived' ? 'text-muted-foreground' : ''}>{l.name}</Link>
          {l.status === 'archived' ? <> <Tag kind="warn">{t('globals.terms.archived')}</Tag></> : null}
          {l.description ? <div className="max-w-md truncate text-sm text-muted-foreground" title={l.description}>{l.description}</div> : null}
          {l.tags?.length ? (
            <div className="flex flex-wrap gap-2">
              {l.tags.map((tg) => (
                <Button key={tg} type="button" variant="link" onClick={() => update({ tag: tg })} title={ts('globals.messages.filterBy', { name: `#${tg}` })}>#{tg}</Button>
              ))}
            </div>
          ) : null}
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
      className: 'text-sm',
      render: (l) => formatDate(l.created_at),
    },
    {
      key: 'updated_at',
      label: <SortHead field="updated_at" label={t('globals.fields.updatedAt')} {...sortProps} />,
      className: 'text-sm',
      render: (l) => formatDate(l.updated_at),
    },
    {
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (l) => {
        const manage = canManageList(l.id);
        return (
          <div className="flex flex-wrap justify-end gap-1 text-sm">
            <Link to={`/admin/lists/${l.id}`}>{t('globals.buttons.view')}</Link>
            <Link to={`/admin/lists/analytics${qs({ id: l.id, from: dayISO(Date.now() - 90 * 86400e3) })}`}>{t('globals.terms.analytics')}</Link>
            {manage ? <Link to={`/admin/lists/${l.id}/edit`}>{t('globals.buttons.edit')}</Link> : null}
            {can('subscribers:import') ? <Link to={`/admin/subscribers/import?list_id=${l.id}`}>{t('globals.terms.import')}</Link> : null}
            {canCampaigns ? <Link to={`/admin/campaigns/new?list_id=${l.id}`}>{t('campaigns.newCampaign')}</Link> : null}
            {canCampaigns && l.optin === 'double' ? (
              <Button type="button" disabled={action.busy} variant="link" onClick={() => optinCampaign(l)}>{t('lists.sendOptinCampaign')}</Button>
            ) : null}
            {manage ? (
              <Button type="button" style={{ color: 'var(--danger)' }} disabled={action.busy} variant="link" onClick={() => deleteOne(l)}>{t('globals.buttons.delete')}</Button>
            ) : null}
          </div>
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

  return (
    <>
      <PageHead title={`${t('globals.terms.lists')}${state.data ? ` (${num(total)})` : ''}`}>
        <Link to="/admin/lists/forms">{t('globals.terms.forms')}</Link>
        <Link to="/admin/lists/analytics">{t('globals.terms.analytics')}</Link>
        {can('lists:manage_all') ? <Button type="button" variant="default" onClick={() => navigate('/admin/lists/new')}>{t('lists.newList')}</Button> : null}
      </PageHead>

      <form className="mb-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); update({ query: search.trim() }); }}>
        <input type="search" placeholder={t('lists.searchLists')} value={search} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setSearch(e.target.value)} aria-label={t('lists.searchLists')} />
        <Button type="submit" variant="outline">{t('globals.buttons.search')}</Button>
        <select value={type} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => update({ type: e.target.value })} aria-label={t('globals.fields.type')}>
          <option value="">{t('globals.terms.allTypes')}</option>
          <option value="public">{t('globals.terms.public')}</option>
          <option value="private">{t('globals.terms.private')}</option>
        </select>
        <select value={optin} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => update({ optin: e.target.value })} aria-label={t('lists.optin')}>
          <option value="">{t('lists.allOptins')}</option>
          <option value="single">{t('lists.optins.single')}</option>
          <option value="double">{t('lists.optins.double')}</option>
        </select>
        <select value={status} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => update({ status: e.target.value })} aria-label={t('globals.fields.status')}>
          <option value="">{t('lists.active')}</option>
          <option value="archived">{t('globals.terms.archived')}</option>
        </select>
        <select value={String(perPage)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => update({ per_page: e.target.value === String(DEFAULT_PER_PAGE) ? '' : e.target.value })} aria-label={t('globals.terms.perPage')}>
          {[20, 50].map((n) => <option key={n} value={n}>{ts('globals.terms.numPerPage', { num: n })}</option>)}
        </select>
      </form>

      {chips.length || query ? (
        <div className="mb-2 flex flex-wrap gap-2">
          {query ? <Button type="button" className="inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm" variant="outline" onClick={() => update({ query: '' })} title={t('globals.buttons.removeFilter')}>{ts('lists.searchChip', { query })} ×</Button> : null}
          {chips.map((c) => (
            <Button key={c.key} type="button" className="inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm" variant="outline" onClick={() => update({ [c.key]: '' })} title={t('globals.buttons.removeFilter')}>{c.label} ×</Button>
          ))}
        </div>
      ) : null}

      <Notice error={action.error} />

      {selected.size > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span>{allMatching ? ts('lists.allMatchingSelected', { num: num(total) }) : ts('globals.messages.numSelected', { num: selected.size })}</span>
          {allOnPage && !allMatching && total > rows.length ? (
            <Button type="button" variant="link" onClick={() => setAllMatching(true)}>{ts('lists.selectAllMatching', { num: num(total) })}</Button>
          ) : null}
          <Button type="button" disabled={action.busy} onClick={deleteSelected} variant="destructive" size="sm">{t('globals.buttons.delete')}</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => { setSelected(new Set()); setAllMatching(false); }}>{t('globals.buttons.clear')}</Button>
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
      <Pager page={page} perPage={perPage} total={total} onPage={(p) => update({ page: p > 1 ? p : '' }, true)} />
    </>
  );
}

const EMPTY_LIST = {
  name: '', type: 'private', optin: 'single', status: 'active', tags: '', description: '',
};

function ListTabs({ id, active }) {
  const navigate = useNavigate();
  return (
    <Tabs
      tabs={[{ id: 'view', label: t('globals.buttons.view') }, { id: 'edit', label: t('globals.buttons.edit') }]}
      active={active}
      onChange={(tab) => navigate(tab === 'edit' ? `/admin/lists/${id}/edit` : `/admin/lists/${id}`)}
    />
  );
}

export function ListEdit() {
  const { id } = useParams();
  const isNew = !id;
  const { can, canManageList } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const state = useLoad(isNew ? null : `/api/lists/${id}`);
  const [form, setForm] = useState(isNew ? EMPTY_LIST : null);
  const action = useAction();
  const canSave = isNew ? can('lists:manage_all') : canManageList(id);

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
    const data = await action.run(() => api(isNew ? '/api/lists' : `/api/lists/${id}`, { method: isNew ? 'POST' : 'PUT', body }));
    if (data) {
      toast(ts(isNew ? 'globals.messages.created' : 'globals.messages.updated', { name: data.name }));
      if (isNew) navigate(`/admin/lists/${data.id}`);
      else state.reload();
    }
  }

  const title = isNew ? t('lists.newList') : (state.data?.name || t('globals.terms.list'));
  return (
    <>
      <PageHead title={title}>
        <Link to="/admin/lists">{t('menu.allLists')}</Link>
      </PageHead>
      {!isNew ? <ListTabs id={id} active="edit" /> : null}
      {!isNew ? <Loading state={state} /> : null}
      {form ? (
        <form className="rounded-md border border-border bg-card p-4" onSubmit={submit} style={{ maxWidth: '720px' }}>
          {!canSave ? <Notice>{t('lists.noPermissionSave')}</Notice> : null}
          <Field label={t('globals.fields.name')}>
            <input value={form.name} onChange={set('name')} maxLength={200} required autoFocus  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"/>
          </Field>
          <Field label={t('globals.fields.type')} help={t('lists.typeHelp')}>
            <select value={form.type} onChange={set('type')} required className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
              <option value="private">{t('globals.terms.private')}</option>
              <option value="public">{t('globals.terms.public')}</option>
            </select>
          </Field>
          <Field label={t('lists.optin')} help={t('lists.optinHelp')}>
            <select value={form.optin} onChange={set('optin')} required className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
              <option value="single">{t('lists.optins.single')}</option>
              <option value="double">{t('lists.optins.double')}</option>
            </select>
          </Field>
          <Field label={t('globals.terms.tags')} help={t('lists.tagsHelp')}>
            <input value={form.tags} onChange={set('tags')} placeholder={t('lists.tagsPlaceholder')}  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"/>
          </Field>
          <Field label={t('globals.fields.description')}>
            <textarea value={form.description} onChange={set('description')} maxLength={2000}  className="min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm"/>
          </Field>
          <Check
            label={t('globals.terms.archived')}
            checked={form.status === 'archived'}
            onChange={(v) => setForm((f) => ({ ...f, status: v ? 'archived' : 'active' }))}
          />
          <p className="text-muted-foreground text-sm" style={{ marginTop: 0 }}>
            {t('lists.archivedHelp')}
          </p>
          <Notice error={action.error} />
          {canSave ? (
            <div className="flex flex-wrap items-center gap-3 justify-end">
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
      <ListTabs id={id} active="view" />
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
              {manage ? <Link to={`/admin/lists/${id}/edit`}>{t('globals.buttons.edit')}</Link> : null}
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
