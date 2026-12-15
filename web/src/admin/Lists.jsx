import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Archive, ArchiveRestore, ChartColumn, Eye, List, MoreHorizontal, Pencil, Plus, Search, Send, Sun, Trash2, Upload, Users, X } from 'lucide-react';
import { api, asRows, qs } from '../api.js';
import { locale, t, tc, ts } from '../i18n.js';
import {
  Field, Loading, Modal, Notice, PageHead, Pager, Table, Tag, confirmAction,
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

function translated(key, fallback) {
  const value = t(key);
  return value === key ? fallback : value;
}

const menuItem = 'flex w-full cursor-pointer appearance-none items-center gap-2 border-0 bg-transparent px-3 py-1.5 text-left text-sm no-underline transition-colors focus-visible:outline-none';

function MenuLink({ to, icon: Icon, children, danger }) {
  const tone = danger
    ? 'text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10'
    : 'text-foreground hover:bg-muted focus-visible:bg-muted';
  return (
    <Link to={to} className={`${menuItem} ${tone}`}>
      {Icon ? <Icon className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" /> : null}
      {children}
    </Link>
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

  async function setListStatus(l, status) {
    const body = {
      name: l.name,
      type: l.type,
      optin: l.optin,
      status,
      tags: l.tags || [],
      description: l.description || '',
    };
    const data = await action.run(() => api(`/api/lists/${l.id}`, { method: 'PUT', body }));
    if (data) {
      toast(ts('globals.messages.updated', { name: l.name }));
      state.reload();
    }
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
    { key: 'type', label: <SortHead field="type" label={t('globals.fields.type')} {...sortProps} />, render: (l) => <TypeTags list={l} /> },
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
            {manage && l.status !== 'archived' ? (
              <MenuButton disabled={action.busy} icon={Archive} onClick={() => setListStatus(l, 'archived')}>{t('globals.terms.archive')}</MenuButton>
            ) : null}
            {manage && l.status === 'archived' ? (
              <MenuButton disabled={action.busy} icon={ArchiveRestore} onClick={() => setListStatus(l, 'active')}>{translated('globals.buttons.unarchive', 'Unarchive')}</MenuButton>
            ) : null}
            {manage ? (
              <MenuButton danger disabled={action.busy} icon={Trash2} onClick={() => deleteOne(l)}>{t('globals.buttons.delete')}</MenuButton>
            ) : null}
            {canCampaigns ? <MenuDivider /> : null}
            {canCampaigns ? <MenuLink to={`/admin/campaigns?new=1&list_id=${l.id}`} icon={Send}>{t('campaigns.newCampaign')}</MenuLink> : null}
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
        {query ? <Button type="button" className="inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm" variant="outline" onClick={() => update({ query: '' })} title={t('globals.buttons.removeFilter')}>{ts('lists.searchChip', { query })} ×</Button> : null}
        {chips.map((c) => (
          <Button key={c.key} type="button" className="inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm" variant="outline" onClick={() => update({ [c.key]: '' })} title={t('globals.buttons.removeFilter')}>{c.label} ×</Button>
        ))}
        <span className="flex-1" />
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); update({ query: search.trim() }); }}>
          <input type="search" placeholder={t('globals.buttons.search')} value={search} className="h-9 w-56 rounded-md border border-input bg-background px-3 text-sm" onChange={(e) => setSearch(e.target.value)} aria-label={t('lists.searchLists')} />
          <Button type="submit" variant="outline" size="icon" aria-label={t('globals.buttons.search')}><Search className="size-4" /></Button>
          {can('lists:manage_all') ? <Button type="button" variant="default" onClick={() => setListForm('new')}><Plus className="size-4" />{t('globals.buttons.new')}</Button> : null}
        </form>
      </div>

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
        <Modal wide className="overflow-hidden bg-background" title={listForm === 'new' ? t('lists.newList') : t('globals.buttons.edit')} onClose={() => setListForm(null)}>
          <ListForm listId={listForm === 'new' ? null : listForm} onSaved={() => { setListForm(null); state.reload(); }} />
        </Modal>
      ) : null}
    </div>
  );
}

const fieldControl = 'box-border h-9 w-full max-w-full rounded-md border border-input bg-card px-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

const EMPTY_LIST = {
  name: '', type: 'private', optin: 'single', status: 'active', tags: '', description: '',
};

function TagInput({ value, onChange, placeholder }) {
  const tags = String(value || '').split(',').map((part) => part.trim()).filter(Boolean);
  const [draft, setDraft] = useState('');
  const inputRef = useRef(null);

  function write(next) {
    onChange(next.join(', '));
  }

  function commit(raw) {
    const added = String(raw || '').split(/[,\n]/).map((part) => part.trim()).filter(Boolean);
    if (!added.length) {
      setDraft('');
      return;
    }
    const next = [...tags];
    added.forEach((tag) => {
      if (!next.includes(tag)) next.push(tag);
    });
    write(next);
    setDraft('');
  }

  return (
    <div
      className="box-border flex min-h-9 w-full min-w-0 max-w-full flex-wrap items-center gap-1 overflow-hidden rounded-md border border-input bg-card px-2 py-1 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30"
      onClick={() => inputRef.current?.focus()}
    >
      {tags.map((tag) => (
        <span key={tag} className="inline-flex max-w-full min-w-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-sm text-foreground">
          <span className="truncate">{tag}</span>
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 text-muted-foreground"
            aria-label={t('globals.buttons.remove')}
            onClick={(e) => { e.stopPropagation(); write(tags.filter((item) => item !== tag)); }}
          >
            ×
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        value={draft}
        placeholder={tags.length ? '' : placeholder}
        className="box-border h-7 w-0 min-w-0 max-w-none flex-1 basis-0 border-0 bg-transparent p-0 text-sm outline-none"
        onChange={(e) => {
          if (e.target.value.includes(',')) commit(e.target.value);
          else setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit(draft);
          }
          if (e.key === 'Backspace' && !draft && tags.length) write(tags.slice(0, -1));
        }}
        onBlur={() => { if (draft.trim()) commit(draft); }}
      />
    </div>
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
        <form className="flex w-full min-w-0 flex-col gap-4" onSubmit={submit}>
          <div className="max-h-[calc(90vh-9rem)] min-w-0 overflow-x-hidden overflow-y-auto rounded-[8px] border border-border bg-card p-4">
            {!canSave ? <Notice>{t('lists.noPermissionSave')}</Notice> : null}
            <div className="grid grid-cols-1 gap-x-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <Field label={t('globals.fields.name')}>
                <input value={form.name} onChange={set('name')} maxLength={200} required autoFocus className={fieldControl} />
              </Field>
              <Field label={t('globals.fields.type')} help={t('lists.typeHelp')}>
                <select value={form.type} onChange={set('type')} required className={fieldControl}>
                  <option value="private">{t('globals.terms.private')}</option>
                  <option value="public">{t('globals.terms.public')}</option>
                </select>
              </Field>
              <Field label={t('lists.optin')} help={t('lists.optinHelp')}>
                <select value={form.optin} onChange={set('optin')} required className={fieldControl}>
                  <option value="single">{t('lists.optins.single')}</option>
                  <option value="double">{t('lists.optins.double')}</option>
                </select>
              </Field>
            </div>
            <Field label={t('globals.terms.tags')}>
              <TagInput value={form.tags} onChange={(tags) => setForm((f) => ({ ...f, tags }))} placeholder={t('globals.terms.tags')} />
            </Field>
            <Field label={t('globals.fields.description')}>
              <textarea value={form.description} onChange={set('description')} maxLength={2000} className={`${fieldControl} min-h-24 resize-y p-2`} />
            </Field>
            <div className="mt-2 flex items-start gap-3">
              <Switch
                className="mt-0.5"
                checked={form.status === 'archived'}
                onCheckedChange={(value) => setForm((f) => ({ ...f, status: value ? 'archived' : 'active' }))}
                aria-label={t('globals.terms.archived')}
              />
              <div>
                <p className="m-0 text-sm font-medium">{t('globals.terms.archived')}</p>
                <p className="m-0 text-sm text-muted-foreground">{t('lists.archivedHelp')}</p>
              </div>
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

  const viewPoints = viewSeries[0]?.points || [];
  const viewsEmpty = !views.loading && viewPoints.length === 0;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-md border border-border bg-card p-4">
        <h2 className="m-0 mb-3 text-base font-medium">{tc('globals.terms.subscriptions', 2)}</h2>
        <Notice error={subs.error || unsubs.error} />
        {subs.loading || unsubs.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : <LineChart series={subSeries} />}
      </div>
      {canCampaignCharts ? (
        <div className="rounded-md border border-border bg-card p-4">
          <h2 className="m-0 mb-3 text-base font-medium">{t('dashboard.campaignViews')}</h2>
          <Notice error={views.error} />
          {views.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : null}
          {!views.loading && viewsEmpty ? (
            <div className="flex min-h-52 flex-col items-center justify-center gap-2 text-muted-foreground">
              <Sun className="size-6" strokeWidth={1.5} />
              <span>{t('globals.messages.emptyState')}</span>
            </div>
          ) : null}
          {!views.loading && !viewsEmpty ? <LineChart series={viewSeries} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function campaignLists(value) {
  return Array.isArray(value) ? value : [];
}

function campaignDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function ListCampaigns({ listID }) {
  const [page, setPage] = useState(1);
  const state = useLoad(`/api/campaigns${qs({
    list_id: listID, no_body: true, page, per_page: DEFAULT_PER_PAGE, order_by: 'created_at', order: 'desc',
  })}`);
  const rows = asRows(state.data);
  const total = state.data?.total ?? rows.length;
  const columns = [
    {
      key: 'name',
      label: t('globals.fields.name'),
      render: (c) => (
        <div className="flex items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-md text-xs font-semibold text-white" style={{ background: avatarColor(c.name) }}>{initials(c.name)}</span>
          <div className="min-w-0">
            <Link to={`/admin/campaigns/${c.id}`} className="font-semibold no-underline">{c.name}</Link>
            {c.subject ? <div className="text-sm text-muted-foreground">{c.subject}</div> : null}
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {(c.tags || []).map((tg) => (
                <Link key={tg} to={`/admin/campaigns?tag=${encodeURIComponent(tg)}`} className="text-primary no-underline">#{tg}</Link>
              ))}
              {campaignLists(c.lists).map((item) => (
                <span key={item.id || item.name} className="inline-flex items-center gap-1 text-primary">
                  <List className="size-3" strokeWidth={2} />
                  {item.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      ),
    },
    { key: 'status', label: t('globals.fields.status'), render: (c) => <StatusTag status={c.status} /> },
    {
      key: 'stats',
      label: t('globals.terms.stats'),
      className: 'whitespace-nowrap text-sm',
      render: (c) => {
        const pct = c.to_send ? Math.floor((c.sent / c.to_send) * 100) : 0;
        return (
          <>
            <div>{pct}% <span className="text-muted-foreground">{t('globals.terms.sent')}</span></div>
            <div>{num(c.bounces)} <span className="text-muted-foreground">{t('campaigns.statBounces')}</span></div>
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
    { key: 'created_at', label: t('globals.fields.createdAt'), className: 'whitespace-nowrap text-sm', render: (c) => campaignDate(c.created_at) },
    {
      key: 'actions',
      label: '',
      className: 'w-12 text-right',
      render: (c) => (
        <RowMenu label="Actions">
          <MenuLink to={`/admin/campaigns/${c.id}`} icon={Pencil}>{t('globals.buttons.edit')}</MenuLink>
          <MenuLink to={`/admin/campaigns/analytics?id=${c.id}`} icon={ChartColumn}>{t('globals.terms.analytics')}</MenuLink>
        </RowMenu>
      ),
    },
  ];
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <h2 className="m-0 mb-3 text-base font-medium">{t('globals.terms.campaigns')} ({num(total)})</h2>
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
  const { can, canManageList, canSubs } = useListPerms();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const state = useLoad(`/api/lists/${id}`);
  const l = state.data;
  const manage = canManageList(id);
  const title = l?.name || t('globals.terms.list');

  useEffect(() => {
    document.title = `${title} - listmonk`;
  }, [title]);

  const subsLink = (status) => `/admin/subscribers/lists/${id}${status ? `?subscription_status=${status}` : ''}`;
  const counts = l?.subscriber_statuses || {};

  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#d1fae5] text-sm font-semibold text-[#067647]">{initials(l?.name || '')}</span>
        <h1 className="m-0 text-2xl font-semibold">{title}</h1>
      </div>
      <div className="mb-4 inline-flex rounded-md border border-border bg-background p-0.5">
        <button type="button" aria-current="page" className="inline-flex cursor-default items-center gap-1.5 rounded-md border-0 bg-card px-3 py-1.5 text-sm text-foreground shadow-sm">
          <List className="size-4" strokeWidth={2} />
          {t('globals.buttons.view')}
        </button>
        {manage ? (
          <button type="button" className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-3 py-1.5 text-sm text-muted-foreground" onClick={() => setEditing(true)}>
            <Pencil className="size-4" strokeWidth={2} />
            {t('globals.buttons.edit')}
          </button>
        ) : null}
      </div>
      {editing ? (
        <Modal wide className="overflow-hidden bg-background" title={t('globals.buttons.edit')} onClose={() => setEditing(false)}>
          <ListForm listId={Number(id)} onSaved={() => { setEditing(false); state.reload(); }} />
        </Modal>
      ) : null}
      <Loading state={state} />
      {l ? (
        <div className="flex flex-col gap-4">
          <div className="rounded-md border border-border bg-card p-4">
            <h2 className="m-0 mb-3 text-base font-medium">{tc('globals.terms.list', 1)}</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <TypeTags list={l} />
              {(l.tags || []).map((tg) => (
                <Link key={tg} to={`/admin/lists?tag=${encodeURIComponent(tg)}`} className="text-sm text-primary no-underline">#{tg}</Link>
              ))}
              <span className="flex-1" />
              <div className="flex flex-wrap gap-2 font-mono text-xs">
                <Button type="button" title={t('globals.messages.clickToCopy')} variant="outline" size="sm" onClick={() => copyText(l.id, toast)}>{t('globals.fields.id')} {l.id}</Button>
                <Button type="button" title={t('globals.messages.clickToCopy')} variant="outline" size="sm" onClick={() => copyText(l.uuid, toast)}>{t('globals.fields.uuid')} {l.uuid}</Button>
              </div>
            </div>
            <p className="mt-2 mb-0 text-sm text-muted-foreground">{t('globals.fields.createdAt')} {listDate(l.created_at)}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-md border border-border bg-card p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Users className="size-4" strokeWidth={2} />
                {t('globals.terms.subscribers')}
              </div>
              <div className="mt-2 text-3xl font-semibold">{canSubs ? <Link to={subsLink('')}>{num(l.subscriber_count)}</Link> : num(l.subscriber_count)}</div>
            </div>
            {['confirmed', 'unconfirmed', 'unsubscribed'].map((s) => (
              <div className="rounded-md border border-border bg-card p-4" key={s}>
                <div className="text-sm text-muted-foreground">{t(`globals.terms.${s}`)}</div>
                <div className="mt-2 text-3xl font-semibold">{canSubs ? <Link to={subsLink(s)}>{num(counts[s])}</Link> : num(counts[s])}</div>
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
