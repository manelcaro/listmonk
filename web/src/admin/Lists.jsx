import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, asRows, qs } from '../api.js';
import {
  Check, Field, Loading, Notice, PageHead, Pager, Table, Tabs, Tag, confirmAction, formatDate,
  useAction, useLoad, useToast,
} from '../ui.jsx';
import { useSession } from './session.jsx';
import {
  COLORS, LineChart, dayISO, groupPoints, isoDaysAgo, nowISO, num,
} from './lists/charts.jsx';
import {
  SubBreakdown, TypeTags, copyText, createOptinCampaign, normalizeTags,
} from './lists/common.jsx';
import { StatusTag } from './campaigns/shared.jsx';

export { ListForms } from './lists/ListForms.jsx';

const DEFAULT_PER_PAGE = 20;
const DELETE_NOTE = 'This does not delete subscribers. Scheduled campaigns with no remaining lists will become drafts.';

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
    <button type="button" className="link" onClick={() => onSort(field)} title={`Sort by ${label.toLowerCase()}`}>
      {label}{arrow}
    </button>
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
    if (!confirmAction(`Delete the list "${l.name}"? ${DELETE_NOTE}`)) return;
    const ok = await action.run(() => api(`/api/lists/${l.id}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(`"${l.name}" deleted.`);
      state.reload();
    }
  }

  async function deleteSelected() {
    const count = allMatching ? total : selected.size;
    if (!count) return;
    if (!confirmAction(`Delete ${count} list(s)? ${DELETE_NOTE}`)) return;
    const path = allMatching
      ? `/api/lists${qs({ query, type, optin, status: status || 'active', tag, all: 'true' })}`
      : `/api/lists${qs({ id: [...selected] })}`;
    const ok = await action.run(() => api(path, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(`${count} list(s) deleted.`);
      state.reload();
    }
  }

  async function optinCampaign(l) {
    if (!confirmAction(`Create an opt-in campaign for "${l.name}"?`)) return;
    const data = await action.run(() => createOptinCampaign(l, config?.from_email));
    if (data) {
      toast(`Campaign "${data.name}" created.`);
      navigate(`/admin/campaigns/${data.id}/content`);
    }
  }

  const sortProps = { orderBy, order, onSort };
  const columns = [
    {
      key: 'name',
      label: <SortHead field="name" label="Name" {...sortProps} />,
      render: (l) => (
        <div>
          <Link to={`/admin/lists/${l.id}`} className={l.status === 'archived' ? 'muted' : ''}>{l.name}</Link>
          {l.status === 'archived' ? <> <Tag kind="warn">archived</Tag></> : null}
          {l.description ? <div className="list-desc" title={l.description}>{l.description}</div> : null}
          {l.tags?.length ? (
            <div className="tag-links">
              {l.tags.map((t) => (
                <button key={t} type="button" className="link" onClick={() => update({ tag: t })} title={`Filter by ${t}`}>#{t}</button>
              ))}
            </div>
          ) : null}
        </div>
      ),
    },
    { key: 'type', label: 'Type', render: (l) => <TypeTags list={l} /> },
    {
      key: 'subscriber_count',
      label: <SortHead field="subscriber_count" label="Subscribers" {...sortProps} />,
      render: (l) => (
        <div>
          {canSubs
            ? <Link to={`/admin/subscribers/lists/${l.id}`} title="View subscribers"><strong>{num(l.subscriber_count)}</strong></Link>
            : <strong>{num(l.subscriber_count)}</strong>}
          <SubBreakdown list={l} />
        </div>
      ),
    },
    {
      key: 'created_at',
      label: <SortHead field="created_at" label="Created" {...sortProps} />,
      className: 'small',
      render: (l) => formatDate(l.created_at),
    },
    {
      key: 'updated_at',
      label: <SortHead field="updated_at" label="Updated" {...sortProps} />,
      className: 'small',
      render: (l) => formatDate(l.updated_at),
    },
    {
      key: 'actions',
      label: '',
      className: 'actions',
      render: (l) => {
        const manage = canManageList(l.id);
        return (
          <div className="list-actions">
            <Link to={`/admin/lists/${l.id}`}>View</Link>
            <Link to={`/admin/lists/analytics${qs({ id: l.id, from: dayISO(Date.now() - 90 * 86400e3) })}`}>Analytics</Link>
            {manage ? <Link to={`/admin/lists/${l.id}/edit`}>Edit</Link> : null}
            {can('subscribers:import') ? <Link to={`/admin/subscribers/import?list_id=${l.id}`}>Import</Link> : null}
            {canCampaigns ? <Link to={`/admin/campaigns/new?list_id=${l.id}`}>New campaign</Link> : null}
            {canCampaigns && l.optin === 'double' ? (
              <button type="button" className="link" disabled={action.busy} onClick={() => optinCampaign(l)}>Send opt-in campaign</button>
            ) : null}
            {manage ? (
              <button type="button" className="link" style={{ color: 'var(--danger)' }} disabled={action.busy} onClick={() => deleteOne(l)}>Delete</button>
            ) : null}
          </div>
        );
      },
    },
  ];

  const chips = [
    status === 'archived' ? { key: 'status', label: 'Archived' } : null,
    type ? { key: 'type', label: type === 'public' ? 'Public' : 'Private' } : null,
    optin ? { key: 'optin', label: `${optin} opt-in` } : null,
    tag ? { key: 'tag', label: `#${tag}` } : null,
  ].filter(Boolean);

  const allOnPage = rows.length > 0 && rows.every((l) => selected.has(l.id));

  return (
    <>
      <PageHead title={`Lists${state.data ? ` (${num(total)})` : ''}`}>
        <Link to="/admin/lists/forms">Forms</Link>
        <Link to="/admin/lists/analytics">Analytics</Link>
        {can('lists:manage_all') ? <button type="button" onClick={() => navigate('/admin/lists/new')}>New list</button> : null}
      </PageHead>

      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); update({ query: search.trim() }); }}>
        <input type="search" placeholder="Search lists" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search lists" />
        <button type="submit" className="secondary">Search</button>
        <select value={type} onChange={(e) => update({ type: e.target.value })} aria-label="Type">
          <option value="">All types</option>
          <option value="public">Public</option>
          <option value="private">Private</option>
        </select>
        <select value={optin} onChange={(e) => update({ optin: e.target.value })} aria-label="Opt-in">
          <option value="">All opt-ins</option>
          <option value="single">Single opt-in</option>
          <option value="double">Double opt-in</option>
        </select>
        <select value={status} onChange={(e) => update({ status: e.target.value })} aria-label="Status">
          <option value="">Active</option>
          <option value="archived">Archived</option>
        </select>
        <select value={String(perPage)} onChange={(e) => update({ per_page: e.target.value === String(DEFAULT_PER_PAGE) ? '' : e.target.value })} aria-label="Per page">
          {[20, 50].map((n) => <option key={n} value={n}>{n} per page</option>)}
        </select>
      </form>

      {chips.length || query ? (
        <div className="filter-chips">
          {query ? <button type="button" className="chip" onClick={() => update({ query: '' })} title="Remove filter">Search: {query} ×</button> : null}
          {chips.map((c) => (
            <button key={c.key} type="button" className="chip" onClick={() => update({ [c.key]: '' })} title="Remove filter">{c.label} ×</button>
          ))}
        </div>
      ) : null}

      <Notice error={action.error} />

      {selected.size > 0 ? (
        <div className="toolbar">
          <span>{allMatching ? `All ${num(total)} matching lists selected.` : `${selected.size} selected.`}</span>
          {allOnPage && !allMatching && total > rows.length ? (
            <button type="button" className="link" onClick={() => setAllMatching(true)}>Select all {num(total)} matching lists</button>
          ) : null}
          <button type="button" className="danger small" disabled={action.busy} onClick={deleteSelected}>Delete</button>
          <button type="button" className="secondary small" onClick={() => { setSelected(new Set()); setAllMatching(false); }}>Clear</button>
        </div>
      ) : null}

      <Loading state={state} />
      {state.data ? (
        <Table
          rows={rows}
          columns={columns}
          empty="No lists found."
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
      tabs={[{ id: 'view', label: 'View' }, { id: 'edit', label: 'Edit' }]}
      active={active}
      onChange={(t) => navigate(t === 'edit' ? `/admin/lists/${id}/edit` : `/admin/lists/${id}`)}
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
      toast(isNew ? `"${data.name}" created.` : `"${data.name}" updated.`);
      if (isNew) navigate(`/admin/lists/${data.id}`);
      else state.reload();
    }
  }

  const title = isNew ? 'New list' : (state.data?.name || 'List');
  return (
    <>
      <PageHead title={title}>
        <Link to="/admin/lists">All lists</Link>
      </PageHead>
      {!isNew ? <ListTabs id={id} active="edit" /> : null}
      {!isNew ? <Loading state={state} /> : null}
      {form ? (
        <form className="box" onSubmit={submit} style={{ maxWidth: '720px' }}>
          {!canSave ? <Notice>You do not have permission to save this list.</Notice> : null}
          <Field label="Name">
            <input value={form.name} onChange={set('name')} maxLength={200} required autoFocus />
          </Field>
          <Field label="Type" help="Public lists are open to anyone to subscribe and their names may appear on public pages. On the subscription management page, subscribers only see the names of the public lists they are subscribed to.">
            <select value={form.type} onChange={set('type')} required>
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </Field>
          <Field label="Opt-in" help="Double opt-in sends an e-mail to the subscriber asking for confirmation. On double opt-in lists, campaigns are only sent to confirmed subscribers.">
            <select value={form.optin} onChange={set('optin')} required>
              <option value="single">Single opt-in</option>
              <option value="double">Double opt-in</option>
            </select>
          </Field>
          <Field label="Tags" help="Comma separated. Tags are lowercased and spaces become hyphens.">
            <input value={form.tags} onChange={set('tags')} placeholder="tag-one, tag-two" />
          </Field>
          <Field label="Description">
            <textarea value={form.description} onChange={set('description')} maxLength={2000} />
          </Field>
          <Check
            label="Archived"
            checked={form.status === 'archived'}
            onChange={(v) => setForm((f) => ({ ...f, status: v ? 'archived' : 'active' }))}
          />
          <p className="muted small" style={{ marginTop: 0 }}>
            Archiving hides the list from the lists page, campaigns, and public forms. It can be unarchived anytime.
          </p>
          <Notice error={action.error} />
          {canSave ? (
            <div className="row end">
              <button type="submit" disabled={action.busy}>{action.busy ? 'Saving' : 'Save'}</button>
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
    { label: 'Subscriptions', color: COLORS[0], points: groupPoints(subs.data, 'list_id').get(list.id) || [] },
    { label: 'Unsubscribed', color: COLORS[3], dashed: true, points: groupPoints(unsubs.data, 'list_id').get(list.id) || [] },
  ], [subs.data, unsubs.data, list.id]);
  const viewSeries = useMemo(() => [
    { label: 'Views', color: COLORS[2], points: groupPoints(views.data, 'list_id').get(list.id) || [] },
  ], [views.data, list.id]);

  return (
    <div className="grid two">
      <div className="box">
        <h2 style={{ marginTop: 0 }}>Subscriptions <span className="muted small">(last 90 days)</span></h2>
        <Notice error={subs.error || unsubs.error} />
        {subs.loading || unsubs.loading ? <p className="muted">Loading.</p> : <LineChart series={subSeries} />}
      </div>
      {canCampaignCharts ? (
        <div className="box">
          <h2 style={{ marginTop: 0 }}>Campaign views <span className="muted small">(last 90 days)</span></h2>
          <Notice error={views.error} />
          {views.loading ? <p className="muted">Loading.</p> : <LineChart series={viewSeries} />}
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
    { key: 'name', label: 'Name', render: (c) => <Link to={`/admin/campaigns/${c.id}`}>{c.name}</Link> },
    { key: 'status', label: 'Status', render: (c) => <StatusTag status={c.status} /> },
    { key: 'created_at', label: 'Created', render: (c) => formatDate(c.created_at) },
    { key: 'sent', label: 'Sent', className: 'num', render: (c) => `${num(c.sent)} / ${num(c.to_send)}` },
    { key: 'views', label: 'Views', className: 'num', render: (c) => num(c.views) },
    { key: 'clicks', label: 'Clicks', className: 'num', render: (c) => num(c.clicks) },
  ];
  return (
    <div className="box">
      <h2 style={{ marginTop: 0 }}>Campaigns</h2>
      <Loading state={state} />
      {state.data ? (
        <>
          <Table rows={rows} columns={columns} empty="No campaigns were sent to this list." />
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
    if (!confirmAction(`Delete the list "${l.name}"? ${DELETE_NOTE}`)) return;
    const ok = await action.run(() => api(`/api/lists/${l.id}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(`"${l.name}" deleted.`);
      navigate('/admin/lists');
    }
  }

  async function optinCampaign() {
    if (!confirmAction(`Create an opt-in campaign for "${l.name}"?`)) return;
    const data = await action.run(() => createOptinCampaign(l, config?.from_email));
    if (data) {
      toast(`Campaign "${data.name}" created.`);
      navigate(`/admin/campaigns/${data.id}/content`);
    }
  }

  const subsLink = (status) => `/admin/subscribers/lists/${id}${status ? `?subscription_status=${status}` : ''}`;
  const counts = l?.subscriber_statuses || {};

  return (
    <>
      <PageHead title={l?.name || 'List'}>
        <Link to="/admin/lists">All lists</Link>
        {l && manage ? <button type="button" className="danger" disabled={action.busy} onClick={remove}>Delete</button> : null}
      </PageHead>
      <ListTabs id={id} active="view" />
      <Loading state={state} />
      <Notice error={action.error} />
      {l ? (
        <div className="stack">
          <div className="box">
            <div className="list-head">
              <TypeTags list={l} />
              {l.status === 'archived' ? <Tag kind="warn">Archived</Tag> : <Tag kind="ok">Active</Tag>}
              <span className="spacer" />
              <div className="id-buttons">
                <button type="button" className="secondary small" title="Click to copy" onClick={() => copyText(l.id, toast)}>ID {l.id}</button>
                <button type="button" className="secondary small" title="Click to copy" onClick={() => copyText(l.uuid, toast)}>UUID {l.uuid}</button>
              </div>
            </div>
            {l.description ? <p>{l.description}</p> : null}
            {l.tags?.length ? (
              <p>{l.tags.map((t) => <Link key={t} to={`/admin/lists?tag=${encodeURIComponent(t)}`} className="tag">#{t}</Link>)}</p>
            ) : null}
            <p className="muted small">Created {formatDate(l.created_at)}. Updated {formatDate(l.updated_at)}.</p>
            <div className="row">
              {manage ? <Link to={`/admin/lists/${id}/edit`}>Edit</Link> : null}
              {canSubs ? <Link to={subsLink('')}>Subscribers</Link> : null}
              <Link to={`/admin/lists/analytics${qs({ id, from: dayISO(Date.now() - 90 * 86400e3) })}`}>Analytics</Link>
              {can('subscribers:import') ? <Link to={`/admin/subscribers/import?list_id=${id}`}>Import</Link> : null}
              {canCampaigns ? <Link to={`/admin/campaigns/new?list_id=${id}`}>New campaign</Link> : null}
              {canCampaigns && l.optin === 'double' ? (
                <button type="button" className="link" disabled={action.busy} onClick={optinCampaign}>Send opt-in campaign</button>
              ) : null}
              {l.type === 'public' && config?.public_archive ? (
                <>
                  <a href={`${root}/archive/list/${l.uuid}`} target="_blank" rel="noopener noreferrer">Public archive</a>
                  <a href={`${root}/archive/list/${l.uuid}.xml`} target="_blank" rel="noopener noreferrer">
                    <img src="/public/static/rss.svg" alt="" className="icon" /> RSS feed
                  </a>
                </>
              ) : null}
            </div>
          </div>

          <div className="grid">
            <div className="box">
              <small className="muted">Subscribers</small>
              <div className="stat">{canSubs ? <Link to={subsLink('')}>{num(l.subscriber_count)}</Link> : num(l.subscriber_count)}</div>
            </div>
            {['confirmed', 'unconfirmed', 'unsubscribed'].map((s) => (
              <div className="box" key={s}>
                <small className="muted" style={{ textTransform: 'capitalize' }}>{s}</small>
                <div className="stat">{canSubs ? <Link to={subsLink(s)}>{num(counts[s])}</Link> : num(counts[s])}</div>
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
