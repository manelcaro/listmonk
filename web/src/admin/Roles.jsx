import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, asRows, qs } from '../api.js';
import {
  Check, Field, Loading, Notice, PageHead, Table, confirmAction, formatDate, useAction, useLoad, useToast,
} from '../ui.jsx';
import { useSession } from './session.jsx';
import './settings.css';

const SUPER_ADMIN_ROLE_ID = 1;

const KINDS = {
  user: { api: '/api/roles/users', base: '/admin/users/roles', title: 'User roles', one: 'user role' },
  list: { api: '/api/roles/lists', base: '/admin/users/roles/lists', title: 'List roles', one: 'list role' },
};

const RISKY = {
  'subscribers:sql_query': 'https://listmonk.app/docs/roles-and-permissions/#subscriberssql_query',
  'users:manage': 'https://listmonk.app/docs/roles-and-permissions/#:~:text=users:manage',
};

function RolesList({ kind }) {
  const k = KINDS[kind];
  const { can } = useSession();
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
    if (!confirmAction(`Delete the ${k.one} "${r.name}"?`)) return;
    const ok = await act.run(() => api(`/api/roles/${r.id}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(`Deleted ${r.name}.`);
      state.reload();
    }
  }

  async function clone(r) {
    const name = window.prompt('Name', `Copy of ${r.name}`);
    if (!name) return;
    const body = kind === 'list'
      ? { name, lists: (r.lists || []).map((l) => ({ id: l.id, permissions: l.permissions || [] })) }
      : { name, permissions: r.permissions || [] };
    const out = await act.run(() => api(k.api, { method: 'POST', body }));
    if (out !== undefined) {
      toast(`Created ${name}.`);
      state.reload();
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Role',
      render: (r) => (
        <Link to={`${k.base}/${r.id}`} style={r.id === SUPER_ADMIN_ROLE_ID ? { fontWeight: 700 } : undefined}>{r.name}</Link>
      ),
    },
    {
      key: 'perms',
      label: kind === 'list' ? 'Lists' : 'Permissions',
      className: 'muted small',
      render: (r) => (kind === 'list' ? (r.lists || []).map((l) => l.name).join(', ') : `${(r.permissions || []).length}`),
    },
    { key: 'created_at', label: 'Created', render: (r) => formatDate(r.created_at) },
    { key: 'updated_at', label: 'Updated', render: (r) => formatDate(r.updated_at) },
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      className: 'actions',
      render: (r) => (
        <>
          <Link to={`${k.base}/${r.id}`}>Edit</Link>
          <button type="button" className="secondary small" disabled={act.busy} onClick={() => clone(r)}>Clone</button>
          {r.id !== SUPER_ADMIN_ROLE_ID ? (
            <button type="button" className="danger small" disabled={act.busy} onClick={() => remove(r)}>Delete</button>
          ) : null}
        </>
      ),
    });
  }

  const rows = asRows(state.data);
  return (
    <>
      <PageHead title={`${k.title} (${rows.length})`}>
        {canManage ? <button type="button" onClick={() => navigate(`${k.base}/new`)}>New</button> : null}
      </PageHead>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); setSearch(query.trim()); }}>
        <input type="search" placeholder="Search" aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" className="secondary">Search</button>
        <span className="spacer" />
        <Link to={kind === 'list' ? KINDS.user.base : KINDS.list.base}>{kind === 'list' ? 'User roles' : 'List roles'}</Link>
      </form>
      <Loading state={state} />
      {state.data ? <Table rows={rows} columns={columns} empty="No roles." /> : null}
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
      {!isNew ? <span className="muted small">ID {id}</span> : null}
      <a className="small" href="https://listmonk.app/docs/roles-and-permissions" target="_blank" rel="noopener noreferrer">Learn more about roles</a>
      <span className="spacer" />
      {!disabled ? <button type="submit" disabled={busy}>{busy ? 'Saving' : 'Save'}</button> : null}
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

  const disabled = !can('roles:manage') || Number(id) === SUPER_ADMIN_ROLE_ID;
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
    toast(`${isNew ? 'Created' : 'Updated'} ${out.name || body.name}.`);
    reloadSession();
    if (isNew) navigate(KINDS.user.base);
    else all.reload();
  }

  return (
    <>
      <PageHead title={isNew ? 'New user role' : (role?.name || 'User role')}>
        <Link to={KINDS.user.base}>Back to user roles</Link>
      </PageHead>
      {!isNew ? <Loading state={all} /> : null}
      {notFound ? <Notice error="The role does not exist." /> : null}
      {Number(id) === SUPER_ADMIN_ROLE_ID ? <Notice>The Super Admin role has every permission and cannot be edited.</Notice> : null}
      {isNew || role ? (
        <form onSubmit={onSubmit}>
          <fieldset className="plain-fieldset" disabled={disabled || save.busy}>
            <section className="box settings-box">
              <Field label="Name">
                <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <div className="row">
                <h3>Permissions</h3>
                <span className="spacer" />
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => setPerms(perms.size ? new Set() : new Set(allPerms))}
                >
                  Toggle all
                </button>
              </div>
              <div className="table-wrap">
                <table className="perm-table">
                  <thead>
                    <tr><th>Group</th><th>Permissions</th></tr>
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
                                    <a href={RISKY[p]} target="_blank" rel="noopener noreferrer" className="perm-risk" title="High risk permission">(high risk)</a>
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
    toast(`${isNew ? 'Created' : 'Updated'} ${out.name || body.name}.`);
    reloadSession();
    if (isNew) navigate(KINDS.list.base);
    else all.reload();
  }

  return (
    <>
      <PageHead title={isNew ? 'New list role' : (role?.name || 'List role')}>
        <Link to={KINDS.list.base}>Back to list roles</Link>
      </PageHead>
      {!isNew ? <Loading state={all} /> : null}
      {notFound ? <Notice error="The role does not exist." /> : null}
      {listsState.error ? <Notice error={`Lists: ${listsState.error}`} /> : null}
      {isNew || role ? (
        <form onSubmit={onSubmit}>
          <fieldset className="plain-fieldset" disabled={disabled || save.busy}>
            <section className="box settings-box">
              <Field label="Name">
                <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            </section>
            <section className="box settings-box">
              <h3>Lists</h3>
              <div className="toolbar">
                <select aria-label="List" value={curID} disabled={!available.length} onChange={(e) => setCur(e.target.value)}>
                  {!available.length ? <option value="">No more lists</option> : null}
                  {available.map((l) => <option key={l.id} value={String(l.id)}>{l.name}</option>)}
                </select>
                <button type="button" className="secondary" disabled={!curID} onClick={addList}>Add</button>
              </div>
              <Table
                rows={rows}
                empty="No lists in this role."
                columns={[
                  { key: 'name', label: 'List', render: (r) => <Link to={`/admin/lists/${r.id}`}>{r.name}</Link> },
                  {
                    key: 'permissions',
                    label: 'Permissions',
                    render: (r) => (
                      <div className="row">
                        <Check label="View" checked={r.permissions.includes('list:get')} onChange={(on) => togglePerm(r.id, 'list:get', on)} />
                        <Check label="Manage" checked={r.permissions.includes('list:manage')} onChange={(on) => togglePerm(r.id, 'list:manage', on)} />
                      </div>
                    ),
                  },
                  {
                    key: 'actions',
                    label: '',
                    className: 'actions',
                    render: (r) => (
                      <button type="button" className="danger small" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>Remove</button>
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
