import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, asRows, qs } from '../api.js';
import { Loading, Notice, PageHead, Pager, Table, confirmAction, formatDate, useAction, useLoad, useToast , Button } from '../ui.jsx';
import { t, tc, ts } from '../i18n.js';
import { useSession } from './session.jsx';
import { BounceMetaModal, SortHeader, StatusTag } from './subscribers/common.jsx';

const PER_PAGE = [20, 50, 100];
const TYPES = ['hard', 'soft', 'complaint'];
const SOURCES = ['api', 'pop', 'ses', 'sendgrid', 'postmark', 'forwardemail', 'lettermint', 'azure'];

function parseCampaign(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return null; }
  }
  return value;
}

export function Bounces() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const { can } = useSession();
  const canRead = can('bounces:get');
  const canManage = can('bounces:manage');
  const canSubs = can('subscribers:get', 'subscribers:get_all');

  const filters = {
    page: Number(params.get('page')) || 1,
    per_page: Number(params.get('per_page')) || PER_PAGE[0],
    order_by: params.get('order_by') || '',
    order: params.get('order') || '',
    source: params.get('source') || '',
    type: params.get('type') || '',
    campaign_id: Number(params.get('campaign_id')) || '',
  };
  const path = canRead ? `/api/bounces${qs(filters)}` : null;
  const state = useLoad(path);
  const rows = asRows(state.data);
  const total = state.data?.total || 0;

  const [source, setSource] = useState(filters.source);
  useEffect(() => setSource(filters.source), [filters.source]);

  const [selected, setSelected] = useState(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [meta, setMeta] = useState(null);
  const { busy, error, run } = useAction();

  const clearSelection = () => {
    setSelected(new Set());
    setAllMatching(false);
  };
  useEffect(clearSelection, [path]);

  const setFilter = (changes) => {
    const next = new URLSearchParams(params);
    if (!('page' in changes)) next.delete('page');
    Object.entries(changes).forEach(([k, v]) => {
      next.delete(k);
      if (v !== '' && v !== null && v !== undefined) next.set(k, v);
    });
    setParams(next);
  };

  const filterParams = () => ({ source: filters.source, type: filters.type, campaign_id: filters.campaign_id });
  const count = allMatching ? total : selected.size;
  const ids = [...selected];

  const afterBulk = (message) => {
    toast(message);
    clearSelection();
    state.reload();
  };

  const onDeleteSelected = () => {
    const message = allMatching
      ? ts('bounces.confirmDeleteMatching', { num: total })
      : tc('bounces.confirmDeleteSelected', count);
    if (!confirmAction(message)) return;
    run(async () => {
      const q = allMatching ? { all: true, ...filterParams() } : { id: ids };
      await api(`/api/bounces${qs(q)}`, { method: 'DELETE' });
      afterBulk(tc('bounces.deletedCount', count));
    });
  };

  const onBlocklistSelected = () => {
    const subCount = new Set(rows.filter((b) => selected.has(b.id)).map((b) => b.subscriber_id)).size;
    const message = allMatching
      ? t('bounces.confirmBlocklistMatching')
      : tc('bounces.confirmBlocklistSelected', subCount);
    if (!confirmAction(message)) return;
    run(async () => {
      const q = allMatching ? filterParams() : { id: ids };
      await api(`/api/bounces/blocklist${qs(q)}`, { method: 'PUT' });
      afterBulk(t('bounces.blocklisted'));
    });
  };

  const onDeleteOne = (b) => {
    if (!confirmAction(ts('bounces.confirmDeleteOne', { id: b.id, email: b.email }))) return;
    run(async () => {
      await api(`/api/bounces/${b.id}`, { method: 'DELETE' });
      toast(ts('bounces.deletedOne', { id: b.id }));
      state.reload();
    });
  };

  if (!canRead) {
    return (
      <>
        <PageHead title={t('globals.terms.bounces')} />
        <Notice error={t('bounces.noPermission')} />
      </>
    );
  }

  const sort = (label, field) => (
    <SortHeader label={label} field={field} orderBy={filters.order_by} order={filters.order} onSort={(f, o) => setFilter({ order_by: f, order: o })} />
  );
  const hasFilters = filters.source || filters.type || filters.campaign_id;

  const columns = [
    {
      key: 'email',
      label: sort(t('globals.fields.email'), 'email'),
      render: (b) => (
        <>
          {canSubs && b.subscriber_id ? (
            <Link to={`/admin/subscribers/${b.subscriber_id}`} className={`font-semibold ${b.subscriber_status === 'blocklisted' ? 'text-muted-foreground line-through' : ''}`}>{b.email}</Link>
          ) : <span className="font-semibold">{b.email}</span>}
          {b.subscriber_status && b.subscriber_status !== 'enabled' ? <> <StatusTag status={b.subscriber_status} /></> : null}
          {b.subscriber_name ? <div className="text-muted-foreground text-sm">{b.subscriber_name}</div> : null}
        </>
      ),
    },
    {
      key: 'campaign',
      label: sort(t('globals.terms.campaign'), 'campaign_name'),
      render: (b) => {
        const c = parseCampaign(b.campaign);
        if (!c?.id) return <span className="text-muted-foreground">-</span>;
        return (
          <>
            <Link to={`/admin/campaigns/${c.id}`}>{c.name}</Link>{' '}
            <Button type="button" title={ts('globals.messages.filterBy', { name: c.name })} variant="link" size="sm" onClick={() => setFilter({ campaign_id: c.id })}>{t('globals.buttons.filter')}</Button>
          </>
        );
      },
    },
    {
      key: 'source',
      label: sort(t('globals.fields.source'), 'source'),
      render: (b) => <Button type="button" title={ts('globals.messages.filterBy', { name: b.source })} variant="link" onClick={() => setFilter({ source: b.source })}>{b.source}</Button>,
    },
    {
      key: 'type',
      label: sort(t('globals.fields.type'), 'type'),
      render: (b) => (
        <Button type="button" title={ts('globals.messages.filterBy', { name: b.type })} variant="link" onClick={() => setFilter({ type: b.type })}>
          <StatusTag status={b.type} />
        </Button>
      ),
    },
    { key: 'created_at', label: sort(t('globals.fields.createdAt'), 'created_at'), render: (b) => formatDate(b.created_at) },
    {
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (b) => (
        <>
          <Button type="button" variant="outline" size="sm" onClick={() => setMeta(b)}>{t('globals.buttons.view')}</Button>{' '}
          {canManage ? <Button type="button" disabled={busy} variant="destructive" size="sm" onClick={() => onDeleteOne(b)}>{t('globals.buttons.delete')}</Button> : null}
        </>
      ),
    },
  ];

  return (
    <>
      <PageHead title={`${t('globals.terms.bounces')}${state.data ? ` (${total})` : ''}`}>
        {canSubs ? <Link to="/admin/subscribers">{t('globals.terms.subscribers')}</Link> : null}
      </PageHead>

      <form className="mb-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setFilter({ source: source.trim() }); }}>
        <select value={filters.type} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setFilter({ type: e.target.value })} aria-label={t('globals.fields.type')}>
          <option value="">{t('bounces.anyType')}</option>
          {TYPES.map((type) => <option key={type} value={type}>{t(`bounces.${type}`)}</option>)}
        </select>
        <input list="bounce-sources" value={source} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setSource(e.target.value)} placeholder={t('globals.fields.source')} aria-label={t('globals.fields.source')} />
        <datalist id="bounce-sources">
          {SOURCES.map((s) => <option key={s} value={s} />)}
        </datalist>
        <Button type="submit" variant="default">{t('globals.buttons.filter')}</Button>
        <select value={filters.per_page} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setFilter({ per_page: e.target.value })} aria-label={t('globals.terms.perPage')}>
          {PER_PAGE.map((n) => <option key={n} value={n}>{ts('globals.terms.numPerPage', { num: n })}</option>)}
        </select>
        {hasFilters ? <Button type="button" variant="link" onClick={() => setFilter({ source: '', type: '', campaign_id: '' })}>{t('globals.buttons.clearFilters')}</Button> : null}
      </form>

      {hasFilters ? (
        <div className="mb-2 flex flex-wrap gap-1">
          {filters.type ? <FilterChip label={ts('bounces.filterType', { value: filters.type })} onClear={() => setFilter({ type: '' })} /> : null}
          {filters.source ? <FilterChip label={ts('bounces.filterSource', { value: filters.source })} onClear={() => setFilter({ source: '' })} /> : null}
          {filters.campaign_id ? <FilterChip label={ts('bounces.filterCampaign', { id: filters.campaign_id })} onClear={() => setFilter({ campaign_id: '' })} /> : null}
        </div>
      ) : null}

      <Notice error={error} />
      <Loading state={state} />

      {count > 0 ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md bg-accent px-2 py-2">
          <strong>{allMatching ? ts('bounces.allSelected', { num: total }) : ts('globals.messages.numSelected', { num: selected.size })}</strong>
          {!allMatching && total > rows.length && selected.size === rows.length ? (
            <Button type="button" variant="link" onClick={() => setAllMatching(true)}>{ts('bounces.selectAllMatching', { num: total })}</Button>
          ) : null}
          <span className="flex-1" />
          {canManage ? (
            <>
              <Button type="button" disabled={busy} onClick={onBlocklistSelected} variant="outline" size="sm">{t('bounces.blocklistSubscribers')}</Button>
              <Button type="button" disabled={busy} onClick={onDeleteSelected} variant="destructive" size="sm">{ts('bounces.deleteCount', { num: count })}</Button>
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
            selected={canManage ? selected : undefined}
            onSelect={(s) => { setSelected(s); setAllMatching(false); }}
            empty={t('bounces.empty')}
          />
          <Pager page={filters.page} perPage={state.data.per_page || filters.per_page} total={total} onPage={(p) => setFilter({ page: p })} />
        </>
      ) : null}

      {meta ? (
        <BounceMetaModal id={meta.id} title={ts('bounces.metaTitle', { id: meta.id, email: meta.email, type: meta.type, source: meta.source })} onClose={() => setMeta(null)} />
      ) : null}
    </>
  );
}

function FilterChip({ label, onClear }) {
  return (
    <span className="">
      {label}
      <Button type="button" aria-label={ts('bounces.removeFilter', { label })} onClick={onClear} variant="link">×</Button>
    </span>
  );
}
