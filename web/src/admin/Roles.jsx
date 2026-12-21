import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CircleHelp } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table as DataTable, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, asRows, qs } from '../api.js';
import {
  Check, Field, Loading, Modal, Notice, PageHead, Table, confirmAction, formatDate, useAction, useLoad, useToast, Button } from '../ui.jsx';
import { t, ts, tc } from '../i18n.js';
import { useSession } from './session.jsx';

const KINDS = {
  user: { api: '/api/roles/users', base: '/admin/users/roles', title: 'users.userRoles' },
  list: { api: '/api/roles/lists', base: '/admin/users/roles/lists', title: 'users.listRoles' },
};

const RISKY = {
  'subscribers:sql_query': 'https://listmonk.app/docs/roles-and-permissions/#subscriberssql_query',
  'users:manage': 'https://listmonk.app/docs/roles-and-permissions/#:~:text=users:manage',
};

function isSuperAdminRole(id, config) {
  const superID = Number(config?.super_admin_role_id);
  return superID > 0 && Number(id) === superID;
}

function RoleHelpButton() {
  return (
    <Button asChild variant="outline" size="sm">
      <a href="https://listmonk.app/docs/roles-and-permissions" target="_blank" rel="noopener noreferrer" aria-label={t('roles.learnMore')}>
        <CircleHelp className="size-4" aria-hidden="true" />
        {t('globals.buttons.help')}
      </a>
    </Button>
  );
}

function RoleModalActions({ id }) {
  return (
    <div className="flex items-center gap-2">
      {id ? <span className="text-sm text-muted-foreground">{t('globals.fields.id')} {id}</span> : null}
      <RoleHelpButton />
    </div>
  );
}

function RolesList({ kind }) {
  const k = KINDS[kind];
  const { can, config } = useSession();
  const canManage = can('roles:manage');
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState(null);
  const [search, setSearch] = useState('');
  const state = useLoad(`${k.api}${qs({ query: search })}`);
  const act = useAction();

  useEffect(() => {
    if (act.error) toast(act.error, 'error');
  }, [act.error, toast]);

  async function remove(r) {
    if (!confirmAction(ts('globals.messages.confirmDeleteNamed', { name: r.name }))) return;
    const ok = await act.run(() => api(`/api/roles/${r.id}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(ts('globals.messages.deleted', { name: r.name }));
      state.reload();
    }
  }

  async function clone(r) {
    const name = window.prompt(t('globals.fields.name'), ts('globals.messages.copyOf', { name: r.name }));
    if (!name) return;
    const body = kind === 'list'
      ? { name, lists: (r.lists || []).map((l) => ({ id: l.id, permissions: l.permissions || [] })) }
      : { name, permissions: r.permissions || [] };
    const out = await act.run(() => api(k.api, { method: 'POST', body }));
    if (out !== undefined) {
      toast(ts('globals.messages.created', { name }));
      state.reload();
    }
  }

  const columns = [
    {
      key: 'name',
      label: tc('globals.terms.role', 1),
      render: (r) => (
        <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" style={isSuperAdminRole(r.id, config) ? { fontWeight: 700 } : undefined} onClick={() => setEditor(r.id)}>{r.name}</Button>
      ),
    },
    {
      key: 'perms',
      label: kind === 'list' ? t('globals.terms.lists') : t('globals.terms.permissions'),
      className: 'text-sm text-muted-foreground',
      render: (r) => (kind === 'list' ? (r.lists || []).map((l) => l.name).join(', ') : `${(r.permissions || []).length}`),
    },
    { key: 'created_at', label: t('globals.fields.createdAt'), render: (r) => formatDate(r.created_at) },
    { key: 'updated_at', label: t('globals.fields.updatedAt'), render: (r) => formatDate(r.updated_at) },
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Button type="button" variant="outline" size="sm" onClick={() => setEditor(r.id)}>{t('globals.buttons.edit')}</Button>
          <Button type="button" disabled={act.busy} variant="outline" size="sm" onClick={() => clone(r)}>{t('globals.buttons.clone')}</Button>
          {!isSuperAdminRole(r.id, config) ? (
            <Button type="button" disabled={act.busy} variant="destructive" size="sm" onClick={() => remove(r)}>{t('globals.buttons.delete')}</Button>
          ) : null}
        </div>
      ),
    });
  }

  const rows = asRows(state.data);
  return (
    <>
      <PageHead title={`${t(k.title)} (${rows.length})`}>
        {canManage ? <Button type="button" variant="default" onClick={() => setEditor('new')}>{t('globals.buttons.new')}</Button> : null}
      </PageHead>
      <form className="mb-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(query.trim()); }}>
        <Input type="search" placeholder={t('globals.buttons.search')} aria-label={t('globals.buttons.search')} value={query} className="w-56" onChange={(e) => setQuery(e.target.value)} />
        <Button type="submit" variant="outline">{t('globals.buttons.search')}</Button>
        <span className="flex-1" />
        <Button asChild variant="outline">
          <Link to={kind === 'list' ? KINDS.user.base : KINDS.list.base}>{kind === 'list' ? t('users.userRoles') : t('users.listRoles')}</Link>
        </Button>
      </form>
      <Loading state={state} />
      {state.data ? <Table rows={rows} columns={columns} empty={t('globals.messages.emptyState')} /> : null}
      {editor != null ? (
        <Modal
          wide
          className="gap-2"
          title={editor === 'new'
            ? t(kind === 'list' ? 'users.newListRole' : 'users.newUserRole')
            : t('globals.buttons.edit')}
          actions={<RoleModalActions id={editor === 'new' ? null : editor} />}
          onClose={() => setEditor(null)}
        >
          {kind === 'list' ? (
            <ListRole embedded roleId={editor === 'new' ? null : editor} onSaved={() => { setEditor(null); state.reload(); }} />
          ) : (
            <UserRole embedded roleId={editor === 'new' ? null : editor} onSaved={() => { setEditor(null); state.reload(); }} />
          )}
        </Modal>
      ) : null}
    </>
  );
}

export function UserRoles() {
  return <RolesList kind="user" />;
}

export function ListRoles() {
  return <RolesList kind="list" />;
}

// Mirrors the old view: a new user role starts with the usual non-admin permissions.
function defaultUserPerms(groups) {
  return groups.reduce((acc, g) => {
    if (g.group === 'admin' || g.group === 'users') return acc;
    g.permissions.forEach((p) => {
      if (p !== 'subscribers:sql_query' && !p.startsWith('lists:') && !p.startsWith('settings:')) acc.push(p);
    });
    return acc;
  }, []);
}

function useRole(kind, id) {
  const all = useLoad(id ? KINDS[kind].api : null);
  const role = id && all.data ? asRows(all.data).find((r) => String(r.id) === String(id)) : null;
  const notFound = Boolean(id && all.data && !role);
  return { all, role, notFound };
}

function FormFooter({ disabled, busy }) {
  if (disabled) return null;
  return (
    <div className="flex justify-end">
      <Button type="submit" disabled={busy} variant="default">{busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</Button>
    </div>
  );
}

export function UserRole({ embedded = false, roleId = null, onSaved } = {}) {
  const { id: routeId } = useParams();
  const id = embedded ? roleId : routeId;
  const isNew = !id;
  const navigate = useNavigate();
  const toast = useToast();
  const { can, config, reload: reloadSession } = useSession();
  const groups = useMemo(() => (Array.isArray(config?.permissions) ? config.permissions : []), [config]);
  const { all, role, notFound } = useRole('user', id);
  const save = useAction();
  const [name, setName] = useState('');
  const [perms, setPerms] = useState(() => new Set(isNew ? defaultUserPerms(groups) : []));

  useEffect(() => {
    if (role) {
      setName(role.name || '');
      setPerms(new Set(role.permissions || []));
    }
  }, [role?.id, role?.updated_at]);

  const disabled = !can('roles:manage') || isSuperAdminRole(id, config);
  const allPerms = groups.flatMap((g) => g.permissions);

  const toggle = (p, on) => setPerms((cur) => {
    const next = new Set(cur);
    if (on) next.add(p); else next.delete(p);
    return next;
  });

  async function onSubmit(e) {
    e.preventDefault();
    if (disabled) return;
    const body = { name: name.trim(), permissions: allPerms.filter((p) => perms.has(p)) };
    const out = await save.run(() => api(isNew ? KINDS.user.api : `${KINDS.user.api}/${id}`, { method: isNew ? 'POST' : 'PUT', body }));
    if (out === undefined) return;
    toast(ts(isNew ? 'globals.messages.created' : 'globals.messages.updated', { name: out.name || body.name }));
    reloadSession();
    if (onSaved) onSaved();
    else if (isNew) navigate(KINDS.user.base);
    else all.reload();
  }

  return (
    <>
      {embedded ? null : (
        <PageHead title={isNew ? t('users.newUserRole') : (role?.name || tc('users.userRole', 1))}>
          {!isNew ? <span className="text-sm text-muted-foreground">{t('globals.fields.id')} {id}</span> : null}
          <RoleHelpButton />
          <Link to={KINDS.user.base}>{t('roles.backToUserRoles')}</Link>
        </PageHead>
      )}
      {isSuperAdminRole(id, config) ? <Notice>{t('roles.superAdminLocked')}</Notice> : null}
      {!isNew ? <Loading state={all} /> : null}
      {notFound ? <Notice error={ts('globals.messages.notFound', { name: tc('globals.terms.role', 1) })} /> : null}
      {isNew || role ? (
        <form onSubmit={onSubmit}>
          <fieldset className="m-0 min-w-0 border-0 p-0" disabled={disabled || save.busy}>
            <section className="mb-2 rounded-md border border-border bg-card p-4 [&_h3:first-child]:mt-0">
              <Field label={t('globals.fields.name')}>
                <Input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <h3 className="m-0 text-base font-medium">{t('globals.terms.permissions')}</h3>
                <span className="flex-1" />
                <Button type="button" variant="outline" size="sm" onClick={() => setPerms(perms.size ? new Set() : new Set(allPerms))}
                >
                  {t('roles.toggleAll')}
                </Button>
              </div>
              <DataTable>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-48">{t('globals.fields.group')}</TableHead>
                    <TableHead>{t('globals.terms.permissions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groups.map((g) => (
                    <TableRow key={g.group}>
                      <TableCell className="w-48 font-medium capitalize">{g.group}</TableCell>
                      <TableCell className="whitespace-normal">
                        <div className="flex flex-wrap gap-x-5 gap-y-2">
                          {g.permissions.map((p) => (
                            <label key={p} className="flex items-start gap-2">
                              <Checkbox className="mt-0.5" checked={perms.has(p)} onCheckedChange={(on) => toggle(p, on === true)} />
                              {RISKY[p] ? (
                                <span className="text-destructive">
                                  {p}{' '}
                                  <a href={RISKY[p]} target="_blank" rel="noopener noreferrer" className="text-destructive" title={t('roles.highRiskTitle')}>{t('roles.highRisk')}</a>
                                </span>
                              ) : <span>{p}</span>}
                            </label>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </DataTable>
            </section>
            <Notice error={save.error} />
            <FormFooter disabled={disabled} busy={save.busy} />
          </fieldset>
        </form>
      ) : null}
    </>
  );
}

export function ListRole({ embedded = false, roleId = null, onSaved } = {}) {
  const { id: routeId } = useParams();
  const id = embedded ? roleId : routeId;
  const isNew = !id;
  const navigate = useNavigate();
  const toast = useToast();
  const { can, reload: reloadSession } = useSession();
  const { all, role, notFound } = useRole('list', id);
  const listsState = useLoad('/api/lists?minimal=true&per_page=all');
  const save = useAction();
  const [name, setName] = useState('');
  const [rows, setRows] = useState([]);
  const [cur, setCur] = useState('');

  useEffect(() => {
    if (role) {
      setName(role.name || '');
      setRows((role.lists || []).map((l) => ({ id: l.id, name: l.name, permissions: [...(l.permissions || [])] })));
    }
  }, [role?.id, role?.updated_at]);

  const disabled = !can('roles:manage');
  const allLists = asRows(listsState.data);
  const available = allLists.filter((l) => !rows.some((r) => r.id === l.id));
  const curID = available.some((l) => String(l.id) === cur) ? cur : String(available[0]?.id ?? '');

  function addList() {
    const l = allLists.find((x) => String(x.id) === curID);
    if (!l) return;
    setRows((rs) => [...rs, { id: l.id, name: l.name, permissions: ['list:get', 'list:manage'] }]);
  }

  function togglePerm(listID, perm, on) {
    setRows((rs) => rs.map((r) => {
      if (r.id !== listID) return r;
      const set = new Set(r.permissions);
      if (on) set.add(perm); else set.delete(perm);
      return { ...r, permissions: ['list:get', 'list:manage'].filter((p) => set.has(p)) };
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (disabled) return;
    const body = { name: name.trim(), lists: rows.map((r) => ({ id: r.id, permissions: r.permissions })) };
    const out = await save.run(() => api(isNew ? KINDS.list.api : `${KINDS.list.api}/${id}`, { method: isNew ? 'POST' : 'PUT', body }));
    if (out === undefined) return;
    toast(ts(isNew ? 'globals.messages.created' : 'globals.messages.updated', { name: out.name || body.name }));
    reloadSession();
    if (onSaved) onSaved();
    else if (isNew) navigate(KINDS.list.base);
    else all.reload();
  }

  return (
    <>
      {embedded ? null : (
        <PageHead title={isNew ? t('users.newListRole') : (role?.name || tc('users.listRole', 1))}>
          {!isNew ? <span className="text-sm text-muted-foreground">{t('globals.fields.id')} {id}</span> : null}
          <RoleHelpButton />
          <Link to={KINDS.list.base}>{t('roles.backToListRoles')}</Link>
        </PageHead>
      )}
      {!isNew ? <Loading state={all} /> : null}
      {notFound ? <Notice error={ts('globals.messages.notFound', { name: tc('globals.terms.role', 1) })} /> : null}
      {listsState.error ? <Notice error={`${t('globals.terms.lists')}: ${listsState.error}`} /> : null}
      {isNew || role ? (
        <form onSubmit={onSubmit}>
          <fieldset className="m-0 min-w-0 border-0 p-0" disabled={disabled || save.busy}>
            <section className="mb-2 rounded-md border border-border bg-card p-4 [&_h3:first-child]:mt-0">
              <Field label={t('globals.fields.name')}>
                <Input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            </section>
            <section className="mb-2 rounded-md border border-border bg-card p-4 [&_h3:first-child]:mt-0">
              <h3 className="m-0 mb-3 text-base font-medium">{t('globals.terms.lists')}</h3>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Select value={curID || undefined} onValueChange={setCur} disabled={!available.length}>
                  <SelectTrigger className="w-64 bg-background" aria-label={tc('globals.terms.list', 1)}>
                    <SelectValue placeholder={t('globals.messages.noMoreLists')} />
                  </SelectTrigger>
                  <SelectContent position="popper" align="start">
                    {available.map((l) => <SelectItem key={l.id} value={String(l.id)}>{l.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button type="button" disabled={!curID} onClick={addList} variant="outline">{t('globals.buttons.add')}</Button>
              </div>
              <Table
                rows={rows}
                empty={t('roles.noListsInRole')}
                columns={[
                  { key: 'name', label: tc('globals.terms.list', 1), render: (r) => <Link to={`/admin/lists/${r.id}`}>{r.name}</Link> },
                  {
                    key: 'permissions',
                    label: t('globals.terms.permissions'),
                    render: (r) => (
                      <div className="flex flex-wrap items-center gap-3">
                        <Check label={t('globals.buttons.view')} checked={r.permissions.includes('list:get')} onChange={(on) => togglePerm(r.id, 'list:get', on)} />
                        <Check label={t('globals.buttons.manage')} checked={r.permissions.includes('list:manage')} onChange={(on) => togglePerm(r.id, 'list:manage', on)} />
                      </div>
                    ),
                  },
                  {
                    key: 'actions',
                    label: '',
                    className: 'text-right whitespace-nowrap',
                    render: (r) => (
                      <Button type="button" variant="destructive" size="sm" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>{t('globals.buttons.remove')}</Button>
                    ),
                  },
                ]}
              />
            </section>
            <Notice error={save.error} />
            <FormFooter disabled={disabled} busy={save.busy} />
          </fieldset>
        </form>
      ) : null}
    </>
  );
}
