import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Ban, Eye, MoreHorizontal, Trash2, X } from 'lucide-react';
import { api, asRows, qs } from '../api.js';
import { locale, t, tc, ts } from '../i18n.js';
import { Loading, Notice, PageHead, Pager, Table, confirmAction, useAction, useLoad, useToast , Button } from '../ui.jsx';
import { useSession } from './session.jsx';
import { BounceMetaModal, FilterSelect, SortHeader, StatusTag } from './subscribers/common.jsx';

const AVATAR = ['#7c6cf0', '#3b82f6', '#14b8a6', '#f59e0b', '#ec4899'];
const chipClass = 'inline-flex h-auto items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm hover:bg-muted focus-visible:bg-muted active:translate-y-0';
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

function bounceDate(value) {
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
        <Button type="button" variant="ghost" size="icon" className="bg-transparent hover:bg-muted focus-visible:bg-muted active:translate-y-0" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <MoreHorizontal className="size-4" />
        </Button>
      )}
      {open && box ? createPortal(
        <div ref={menuRef} className="fixed z-50 min-w-44 rounded-md border border-border bg-card py-1 text-left shadow-md" style={{ top: box.top, right: box.right }} onClick={() => setOpen(false)}>
          {children}
        </div>,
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
  const navigate = useNavigate();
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

  const title = `${t('globals.terms.bounces')}${state.data ? ` (${total})` : ''}`;
  useEffect(() => {
    document.title = `${title} - listmonk`;
  }, [title]);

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

  const columns = [
    {
      key: 'email',
      label: sort(t('globals.fields.email'), 'email'),
      render: (b) => {
        const blocked = b.subscriber_status === 'blocklisted';
        const email = canSubs && b.subscriber_id
          ? <Link to={`/admin/subscribers/${b.subscriber_id}`} className={blocked ? 'text-destructive line-through' : 'font-medium'}>{b.email}</Link>
          : <span className={blocked ? 'text-destructive line-through' : 'font-medium'}>{b.email}</span>;
        return (
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: avatarColor(b.subscriber_name || b.email) }}>
              {initials(b.subscriber_name || b.email)}
            </span>
            <div className="min-w-0">
              {email}
              {b.subscriber_status && b.subscriber_status !== 'enabled' ? <span className="ml-1"><StatusTag status={b.subscriber_status} /></span> : null}
              {b.subscriber_name ? <div className="text-sm text-muted-foreground">{b.subscriber_name}</div> : null}
            </div>
          </div>
        );
      },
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
            <Button type="button" title={ts('globals.messages.filterBy', { name: c.name })} variant="link" className="h-auto bg-transparent p-0 hover:bg-transparent" onClick={() => setFilter({ campaign_id: c.id })}>{t('globals.buttons.filter')}</Button>
          </>
        );
      },
    },
    {
      key: 'source',
      label: sort(t('globals.fields.source'), 'source'),
      render: (b) => <Button type="button" title={ts('globals.messages.filterBy', { name: b.source })} variant="link" className="h-auto bg-transparent p-0 hover:bg-transparent" onClick={() => { setSource(b.source); setFilter({ source: b.source }); }}>{b.source}</Button>,
    },
    {
      key: 'type',
      label: sort(t('globals.fields.type'), 'type'),
      render: (b) => (
        <Button type="button" title={ts('globals.messages.filterBy', { name: b.type })} variant="link" className="h-auto bg-transparent p-0 hover:bg-transparent" onClick={() => setFilter({ type: b.type })}>
          <StatusTag status={b.type} />
        </Button>
      ),
    },
    { key: 'created_at', label: sort(t('globals.fields.createdAt'), 'created_at'), className: 'text-sm text-muted-foreground', render: (b) => bounceDate(b.created_at) },
    {
      key: 'actions',
      label: '',
      className: 'w-12 text-right',
      render: (b) => (
        <RowMenu label="Actions">
          <MenuButton icon={Eye} onClick={() => setMeta(b)}>{t('globals.buttons.view')}</MenuButton>
          {canManage ? <MenuButton danger disabled={busy} icon={Trash2} onClick={() => onDeleteOne(b)}>{t('globals.buttons.delete')}</MenuButton> : null}
        </RowMenu>
      ),
    },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="m-0 text-2xl font-semibold">{title}</h1>
        {filters.type ? <Button type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => setFilter({ type: '' })}>{ts('bounces.filterType', { value: filters.type })} ×</Button> : null}
        {filters.source ? <Button type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => { setSource(''); setFilter({ source: '' }); }}>{ts('bounces.filterSource', { value: filters.source })} ×</Button> : null}
        {filters.campaign_id ? <Button type="button" variant="outline" className={chipClass} title={t('globals.buttons.removeFilter')} onClick={() => setFilter({ campaign_id: '' })}>{ts('bounces.filterCampaign', { id: filters.campaign_id })} ×</Button> : null}
        <span className="flex-1" />
        {canSubs ? <Button type="button" variant="default" className="box-border h-9 active:translate-y-0" onClick={() => navigate('/admin/subscribers')}>{t('globals.terms.subscribers')}</Button> : null}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FilterSelect
          label={t('globals.fields.type')}
          value={filters.type || 'any'}
          onValueChange={(value) => setFilter({ type: value === 'any' ? '' : value })}
          options={[{ value: 'any', label: t('bounces.anyType') }, ...TYPES.map((type) => ({ value: type, label: t(`bounces.${type}`) }))]}
        />
        <FilterSelect
          label={t('globals.fields.source')}
          value={filters.source || 'any'}
          onValueChange={(value) => { const next = value === 'any' ? '' : value; setSource(next); setFilter({ source: next }); }}
          options={[
            { value: 'any', label: t('globals.fields.source') },
            ...SOURCES.map((item) => ({ value: item, label: item })),
            ...(filters.source && !SOURCES.includes(filters.source) ? [{ value: filters.source, label: filters.source }] : []),
          ]}
        />
        <FilterSelect
          label={t('globals.terms.perPage')}
          value={String(filters.per_page)}
          onValueChange={(value) => setFilter({ per_page: value })}
          options={PER_PAGE.map((n) => ({ value: String(n), label: ts('globals.terms.numPerPage', { num: n }) }))}
        />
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
                {rows.length > 0 && rows.every((b) => selected.has(b.id)) && !allMatching && total > rows.length ? (
                  <MenuButton onClick={() => setAllMatching(true)}>{ts('bounces.selectAllMatching', { num: total })}</MenuButton>
                ) : null}
                {canManage ? <MenuButton disabled={busy} icon={Ban} onClick={onBlocklistSelected}>{t('bounces.blocklistSubscribers')}</MenuButton> : null}
                {canManage ? <MenuButton danger disabled={busy} icon={Trash2} onClick={onDeleteSelected}>{ts('bounces.deleteCount', { num: count })}</MenuButton> : null}
                <MenuButton icon={X} onClick={clearSelection}>{t('globals.buttons.clear')}</MenuButton>
              </RowMenu>
            </div>
          ) : null}
          <Table
            rows={rows}
            columns={columns}
            selected={canManage ? selected : undefined}
            onSelect={(s) => { setSelected(s); setAllMatching(false); }}
            empty={t('bounces.empty')}
          />
          <Pager page={filters.page} perPage={state.data.per_page || filters.per_page} total={total} onPage={(p) => setFilter({ page: p })} />
        </div>
      ) : null}

      {meta ? (
        <BounceMetaModal id={meta.id} title={ts('bounces.metaTitle', { id: meta.id, email: meta.email, type: meta.type, source: meta.source })} onClose={() => setMeta(null)} />
      ) : null}
    </>
  );
}

