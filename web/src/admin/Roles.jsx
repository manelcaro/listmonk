import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, asRows, qs } from '../api.js';
import {
  Check, Field, Loading, Notice, PageHead, Table, confirmAction, formatDate, useAction, useLoad, useToast,
} from '../ui.jsx';
import { t, ts, tc } from '../i18n.js';
import { useSession } from './session.jsx';
import './settings.css';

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

function RolesList({ kind }) {
  const k = KINDS[kind];
  const { can, config } = useSession();
  const canManage = can('roles:manage');
  const navigate = useNavigate();
  const toast = useToast();
  const [query, setQuery] = useState('');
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
        <Link to={`${k.base}/${r.id}`} style={isSuperAdminRole(r.id, config) ? { fontWeight: 700 } : undefined}>{r.name}</Link>
      ),
    },
    {
      key: 'perms',
      label: kind === 'list' ? t('globals.terms.lists') : t('globals.terms.permissions'),
      className: 'muted small',
      render: (r) => (kind === 'list' ? (r.lists || []).map((l) => l.name).join(', ') : `${(r.permissions || []).length}`),
    },
    { key: 'created_at', label: t('globals.fields.createdAt'), render: (r) => formatDate(r.created_at) },
    { key: 'updated_at', label: t('globals.fields.updatedAt'), render: (r) => formatDate(r.updated_at) },
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      className: 'actions',
      render: (r) => (
        <>
          <Link to={`${k.base}/${r.id}`}>{t('globals.buttons.edit')}</Link>
          <button type="button" className="secondary small" disabled={act.busy} onClick={() => clone(r)}>{t('globals.buttons.clone')}</button>
          {!isSuperAdminRole(r.id, config) ? (
            <button type="button" className="danger small" disabled={act.busy} onClick={() => remove(r)}>{t('globals.buttons.delete')}</button>
          ) : null}
        </>
      ),
    });
  }

  const rows = asRows(state.data);
  return (
    <>
      <PageHead title={`${t(k.title)} (${rows.length})`}>
        {canManage ? <button type="button" onClick={() => navigate(`${k.base}/new`)}>{t('globals.buttons.new')}</button> : null}
      </PageHead>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); setSearch(query.trim()); }}>
        <input type="search" placeholder={t('globals.buttons.search')} aria-label={t('globals.buttons.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" className="secondary">{t('globals.buttons.search')}</button>
        <span className="spacer" />
        <Link to={kind === 'list' ? KINDS.user.base : KINDS.list.base}>{kind === 'list' ? t('users.userRoles') : t('users.listRoles')}</Link>
      </form>
      <Loading state={state} />
      {state.data ? <Table rows={rows} columns={columns} empty={t('globals.messages.emptyState')} /> : null}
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

function FormFooter({ isNew, id, disabled, busy }) {
  return (
    <div className="row">
      {!isNew ? <span className="muted small">{t('globals.fields.id')} {id}</span> : null}
      <a className="small" href="https://listmonk.app/docs/roles-and-permissions" target="_blank" rel="noopener noreferrer">{t('roles.learnMore')}</a>
      <span className="spacer" />
      {!disabled ? <button type="submit" disabled={busy}>{busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</button> : null}
    </div>
  );
}

export function UserRole() {
  const { id } = useParams();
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
    if (isNew) navigate(KINDS.user.base);
    else all.reload();
  }

  return (
    <>
      <PageHead title={isNew ? t('users.newUserRole') : (role?.name || tc('users.userRole', 1))}>
        <Link to={KINDS.user.base}>{t('roles.backToUserRoles')}</Link>
      </PageHead>
      {!isNew ? <Loading state={all} /> : null}
      {notFound ? <Notice error={ts('globals.messages.notFound', { name: tc('globals.terms.role', 1) })} /> : null}
      {isSuperAdminRole(id, config) ? <Notice>{t('roles.superAdminLocked')}</Notice> : null}
      {isNew || role ? (
        <form onSubmit={onSubmit}>
          <fieldset className="plain-fieldset" disabled={disabled || save.busy}>
            <section className="box settings-box">
              <Field label={t('globals.fields.name')}>
                <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <div className="row">
                <h3>{t('globals.terms.permissions')}</h3>
                <span className="spacer" />
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => setPerms(perms.size ? new Set() : new Set(allPerms))}
                >
                  {t('roles.toggleAll')}
                </button>
              </div>
              <div className="table-wrap">
                <table className="perm-table">
                  <thead>
                    <tr><th>{t('globals.fields.group')}</th><th>{t('globals.terms.permissions')}</th></tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => (
                      <tr key={g.group}>
                        <td>{g.group}</td>
                        <td>
                          <div className="perms">
                            {g.permissions.map((p) => (
                              <label key={p} className="check-field">
                                <input type="checkbox" checked={perms.has(p)} onChange={(e) => toggle(p, e.target.checked)} />
                                {RISKY[p] ? (
                                  <span className="perm-risk">
                                    {p}{' '}
                                    <a href={RISKY[p]} target="_blank" rel="noopener noreferrer" className="perm-risk" title={t('roles.highRiskTitle')}>{t('roles.highRisk')}</a>
                                  </span>
                                ) : <span>{p}</span>}
                              </label>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <Notice error={save.error} />
            <FormFooter isNew={isNew} id={id} disabled={disabled} busy={save.busy} />
          </fieldset>
        </form>
      ) : null}
    </>
  );
}

export function ListRole() {
  const { id } = useParams();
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
    if (isNew) navigate(KINDS.list.base);
    else all.reload();
  }

  return (
    <>
      <PageHead title={isNew ? t('users.newListRole') : (role?.name || tc('users.listRole', 1))}>
        <Link to={KINDS.list.base}>{t('roles.backToListRoles')}</Link>
      </PageHead>
      {!isNew ? <Loading state={all} /> : null}
      {notFound ? <Notice error={ts('globals.messages.notFound', { name: tc('globals.terms.role', 1) })} /> : null}
      {listsState.error ? <Notice error={`${t('globals.terms.lists')}: ${listsState.error}`} /> : null}
      {isNew || role ? (
        <form onSubmit={onSubmit}>
          <fieldset className="plain-fieldset" disabled={disabled || save.busy}>
            <section className="box settings-box">
              <Field label={t('globals.fields.name')}>
                <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            </section>
            <section className="box settings-box">
              <h3>{t('globals.terms.lists')}</h3>
              <div className="toolbar">
                <select aria-label={tc('globals.terms.list', 1)} value={curID} disabled={!available.length} onChange={(e) => setCur(e.target.value)}>
                  {!available.length ? <option value="">{t('globals.messages.noMoreLists')}</option> : null}
                  {available.map((l) => <option key={l.id} value={String(l.id)}>{l.name}</option>)}
                </select>
                <button type="button" className="secondary" disabled={!curID} onClick={addList}>{t('globals.buttons.add')}</button>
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
                      <div className="row">
                        <Check label={t('globals.buttons.view')} checked={r.permissions.includes('list:get')} onChange={(on) => togglePerm(r.id, 'list:get', on)} />
                        <Check label={t('globals.buttons.manage')} checked={r.permissions.includes('list:manage')} onChange={(on) => togglePerm(r.id, 'list:manage', on)} />
                      </div>
                    ),
                  },
                  {
                    key: 'actions',
                    label: '',
                    className: 'actions',
                    render: (r) => (
                      <button type="button" className="danger small" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>{t('globals.buttons.remove')}</button>
                    ),
                  },
                ]}
              />
            </section>
            <Notice error={save.error} />
            <FormFooter isNew={isNew} id={id} disabled={disabled} busy={save.busy} />
          </fieldset>
        </form>
      ) : null}
    </>
  );
}
