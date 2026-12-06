import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, asRows, qs } from '../api.js';
import {
  Check, Field, Loading, Modal, Notice, PageHead, Table, Tag, confirmAction, formatDate, useAction, useLoad, useToast,
} from '../ui.jsx';
import { t, ts, tc } from '../i18n.js';
import { useSession } from './session.jsx';
import './settings.css';

const FILTERS = ['type', 'status', 'user_role_id', 'list_role_id'];

function sortRows(rows, key, dir) {
  const val = (r) => {
    if (key === 'email') return r.email || '';
    return r[key] || '';
  };
  return [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    const c = String(x).localeCompare(String(y), undefined, { numeric: true });
    return dir === 'desc' ? -c : c;
  });
}

export function Users() {
  const { can } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const canManage = can('users:manage');
  const [params, setParams] = useSearchParams();
  const state = useLoad('/api/users');
  const del = useAction();
  const [selected, setSelected] = useState(new Set());
  const [sort, setSort] = useState({ key: 'username', dir: 'asc' });

  const all = asRows(state.data);
  const rows = useMemo(() => {
    let out = all;
    const f = Object.fromEntries(FILTERS.map((k) => [k, params.get(k)]));
    if (f.type) out = out.filter((u) => u.type === f.type);
    if (f.status) out = out.filter((u) => u.status === f.status);
    if (f.user_role_id) out = out.filter((u) => String(u.user_role?.id) === f.user_role_id);
    if (f.list_role_id) out = out.filter((u) => String(u.list_role?.id) === f.list_role_id);
    return sortRows(out, sort.key, sort.dir);
  }, [all, params, sort]);

  const setFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next);
    setSelected(new Set());
  };

  const filterName = (key, value) => {
    if (key === 'type') return value === 'api' ? t('users.type.api') : t('users.type.user');
    if (key === 'status') return t(`globals.terms.${value}`);
    if (key === 'user_role_id') return all.find((u) => String(u.user_role?.id) === value)?.user_role?.name || `#${value}`;
    return all.find((u) => String(u.list_role?.id) === value)?.list_role?.name || `#${value}`;
  };

  const sortBy = (key) => setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }));
  const sortLabel = (key, label) => (
    <button type="button" className="link" onClick={() => sortBy(key)}>
      {label}{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
    </button>
  );

  async function deleteOne(u) {
    if (!confirmAction(ts('globals.messages.confirmDeleteNamed', { name: u.username }))) return;
    const ok = await del.run(() => api(`/api/users/${u.id}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(ts('globals.messages.deleted', { name: u.username }));
      setSelected(new Set());
      state.reload();
    }
  }

  async function deleteSelected() {
    const ids = [...selected];
    if (!ids.length || !confirmAction(ts('globals.messages.confirmDelete', { num: ids.length, name: tc('globals.terms.user', ids.length) }))) return;
    const ok = await del.run(() => api(`/api/users${qs({ id: ids })}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(ts('globals.messages.deletedCount', { name: t('globals.terms.users'), num: ids.length }));
      setSelected(new Set());
      state.reload();
    }
  }

  useEffect(() => {
    if (del.error) toast(del.error, 'error');
  }, [del.error, toast]);

  const columns = [
    {
      key: 'username',
      label: sortLabel('username', t('globals.fields.username')),
      render: (u) => (
        <>
          {canManage ? <Link to={`/admin/users/${u.id}`}>{u.username}</Link> : <span>{u.username}</span>}{' '}
          {u.type === 'api' ? <button type="button" className="link" onClick={() => setFilter('type', 'api')}><Tag kind="info">{t('users.type.api')}</Tag></button> : null}
          {u.status === 'disabled' ? <button type="button" className="link" onClick={() => setFilter('status', 'disabled')}><Tag kind="danger">{t('globals.terms.disabled')}</Tag></button> : null}
          {u.twofa_type === 'totp' ? <Tag kind="ok">2FA</Tag> : null}
          {u.name && u.name !== u.username ? <div className="muted small">{u.name}</div> : null}
        </>
      ),
    },
    { key: 'email', label: sortLabel('email', t('globals.fields.email')), className: 'muted', render: (u) => u.email || '—' },
    {
      key: 'user_role',
      label: tc('users.userRole', 1),
      render: (u) => (u.user_role?.name ? (
        <button type="button" className="link" onClick={() => setFilter('user_role_id', String(u.user_role.id))}>{u.user_role.name}</button>
      ) : '—'),
    },
    {
      key: 'list_role',
      label: tc('users.listRole', 1),
      render: (u) => (u.list_role ? (
        <button type="button" className="link" onClick={() => setFilter('list_role_id', String(u.list_role.id))}>{u.list_role.name}</button>
      ) : <span className="muted">—</span>),
    },
    { key: 'created_at', label: sortLabel('created_at', t('globals.fields.createdAt')), render: (u) => formatDate(u.created_at) },
    { key: 'updated_at', label: sortLabel('updated_at', t('globals.fields.updatedAt')), render: (u) => formatDate(u.updated_at) },
    { key: 'loggedin_at', label: sortLabel('loggedin_at', t('globals.fields.lastLogin')), render: (u) => (u.loggedin_at ? formatDate(u.loggedin_at) : '—') },
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      className: 'actions',
      render: (u) => (
        <>
          <Link to={`/admin/users/${u.id}`}>{t('globals.buttons.edit')}</Link>
          <button type="button" className="danger small" disabled={del.busy} onClick={() => deleteOne(u)}>{t('globals.buttons.delete')}</button>
        </>
      ),
    });
  }

  const active = FILTERS.filter((k) => params.get(k));

  return (
    <>
      <PageHead title={`${t('globals.terms.users')} (${rows.length})`}>
        {canManage ? <button type="button" onClick={() => navigate('/admin/users/new')}>{t('users.newUser')}</button> : null}
      </PageHead>
      <div className="toolbar">
        <select value={params.get('type') || ''} onChange={(e) => setFilter('type', e.target.value)} aria-label={t('globals.fields.type')}>
          <option value="">{t('globals.terms.allTypes')}</option>
          <option value="user">{t('users.type.user')}</option>
          <option value="api">{t('users.type.api')}</option>
        </select>
        <select value={params.get('status') || ''} onChange={(e) => setFilter('status', e.target.value)} aria-label={t('globals.fields.status')}>
          <option value="">{t('globals.terms.allStatuses')}</option>
          <option value="enabled">{t('globals.terms.enabled')}</option>
          <option value="disabled">{t('globals.terms.disabled')}</option>
        </select>
        {active.filter((k) => k.endsWith('role_id')).map((k) => (
          <Tag key={k} kind="info">
            {k === 'user_role_id' ? tc('users.userRole', 1) : tc('users.listRole', 1)}: {filterName(k, params.get(k))}{' '}
            <button type="button" className="link" aria-label={t('globals.buttons.removeFilter')} onClick={() => setFilter(k, '')}>×</button>
          </Tag>
        ))}
        {active.length ? <button type="button" className="link" onClick={() => setParams(new URLSearchParams())}>{t('globals.buttons.clearFilters')}</button> : null}
        <span className="spacer" />
        {canManage && selected.size ? (
          <button type="button" className="danger" disabled={del.busy} onClick={deleteSelected}>{ts('users.deleteSelected', { num: selected.size })}</button>
        ) : null}
      </div>
      <Loading state={state} />
      {state.data ? (
        <Table
          rows={rows}
          columns={columns}
          selected={canManage ? selected : undefined}
          onSelect={setSelected}
          empty={t('globals.messages.emptyState')}
        />
      ) : null}
    </>
  );
}

const emptyUser = (userRoleID) => ({
  id: null,
  type: 'user',
  username: '',
  name: '',
  email: '',
  status: 'enabled',
  password_login: false,
  password: '',
  password2: '',
  user_role_id: userRoleID ?? '',
  list_role_id: '',
});

export function User() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('users:manage');
  const canRoles = can('roles:get');

  const user = useLoad(isNew ? null : `/api/users/${id}`);
  const userRoles = useLoad(canRoles ? '/api/roles/users' : null);
  const listRoles = useLoad(canRoles ? '/api/roles/lists' : null);
  const save = useAction();
  const [form, setForm] = useState(null);
  const [token, setToken] = useState(null);

  const uRoles = asRows(userRoles.data);
  const lRoles = asRows(listRoles.data);

  useEffect(() => {
    if (isNew) {
      if (!canRoles || userRoles.data || userRoles.error) {
        setForm((f) => f || emptyUser(asRows(userRoles.data)[0]?.id));
      }
      return;
    }
    const u = user.data;
    if (!u) return;
    setForm({
      ...emptyUser(),
      ...u,
      email: u.email || '',
      password: '',
      password2: '',
      user_role_id: u.user_role?.id ?? u.user_role_id ?? '',
      list_role_id: u.list_role?.id ?? '',
    });
  }, [isNew, user.data, userRoles.data, userRoles.error, canRoles]);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const onInput = (key) => (e) => set(key)(e.target.value);

  // Without roles:get the selectors only show the current roles.
  const userRoleOpts = uRoles.length ? uRoles.map((r) => ({ id: r.id, name: r.name }))
    : (user.data?.user_role?.id ? [user.data.user_role] : []);
  const listRoleOpts = lRoles.length ? lRoles.map((r) => ({ id: r.id, name: r.name }))
    : (user.data?.list_role ? [user.data.list_role] : []);

  async function onSubmit(e) {
    e.preventDefault();
    if (!canManage) return;
    const f = form;
    const withPassword = f.type !== 'api' && f.password_login;
    if (withPassword && f.password && f.password !== f.password2) {
      save.setError(t('users.passwordMismatch'));
      return;
    }
    const body = {
      username: f.username.trim(),
      name: f.name.trim(),
      email: f.type !== 'api' ? f.email.trim() : '',
      type: f.type,
      status: f.status,
      password_login: f.type !== 'api' ? f.password_login : false,
      password: withPassword && f.password ? f.password : null,
      user_role_id: Number(f.user_role_id),
      list_role_id: f.list_role_id ? Number(f.list_role_id) : null,
    };
    const out = await save.run(() => api(isNew ? '/api/users' : `/api/users/${id}`, { method: isNew ? 'POST' : 'PUT', body }));
    if (out === undefined) return;

    if (isNew) {
      if (out.type === 'api' && out.password) {
        setToken({ value: out.password, name: out.name || out.username });
        return;
      }
      toast(ts('globals.messages.created', { name: out.name || out.username }));
      navigate(`/admin/users/${out.id}`);
      return;
    }
    toast(ts('globals.messages.updated', { name: out.name || out.username }));
    setForm((cur) => ({ ...cur, password: '', password2: '' }));
    user.reload();
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token.value);
      toast(t('globals.messages.copied'));
    } catch {
      toast(t('users.copyTokenFailed'), 'error');
    }
  }

  function closeToken() {
    toast(ts('globals.messages.created', { name: token.name }));
    setToken(null);
    navigate('/admin/users');
  }

  const title = isNew ? t('users.newUser') : (user.data ? (user.data.name || user.data.username) : tc('globals.terms.user', 1));

  return (
    <>
      <PageHead title={title}>
        <Link to="/admin/users">{t('users.backToUsers')}</Link>
      </PageHead>
      {!isNew ? <Loading state={user} /> : null}
      {userRoles.error ? <Notice error={`${t('users.userRoles')}: ${userRoles.error}`} /> : null}
      {listRoles.error ? <Notice error={`${t('users.listRoles')}: ${listRoles.error}`} /> : null}

      {form ? (
        <form onSubmit={onSubmit}>
          <fieldset className="plain-fieldset" disabled={!canManage || save.busy}>
            <div className="grid two">
              <section className="box">
                <h3>{t('globals.terms.profile')}</h3>
                {!isNew && form.status === 'disabled' ? <Tag kind="danger">{t('globals.terms.disabled')}</Tag> : null}
                {!isNew && form.twofa_type === 'totp' ? <Tag kind="ok">{t('users.twoFAOn')}</Tag> : null}
                <Field label={t('globals.fields.type')}>
                  <select value={form.type} onChange={onInput('type')} disabled={!isNew}>
                    <option value="user">{t('users.type.user')}</option>
                    <option value="api">{t('users.type.api')}</option>
                  </select>
                </Field>
                <Field label={t('globals.fields.username')} help={t('users.usernameRules')}>
                  <input
                    required
                    minLength={3}
                    maxLength={200}
                    autoComplete="off"
                    pattern="[a-zA-Z0-9_\-\.@]+"
                    value={form.username}
                    onChange={onInput('username')}
                  />
                </Field>
                <Field label={t('globals.fields.name')}>
                  <input maxLength={200} value={form.name} onChange={onInput('name')} />
                </Field>
                {form.type !== 'api' ? (
                  <Field label={t('globals.fields.email')}>
                    <input type="email" required maxLength={200} value={form.email} onChange={onInput('email')} />
                  </Field>
                ) : null}
                <Field label={t('globals.fields.status')}>
                  <select value={form.status} onChange={onInput('status')}>
                    <option value="enabled">{t('globals.terms.enabled')}</option>
                    <option value="disabled">{t('globals.terms.disabled')}</option>
                  </select>
                </Field>
              </section>

              <div>
                {form.type !== 'api' ? (
                  <section className="box settings-box">
                    <h3>{t('globals.fields.password')}</h3>
                    <Check label={t('users.passwordEnable')} checked={form.password_login} onChange={set('password_login')} />
                    <Field label={t('globals.fields.password')} help={isNew ? t('users.passwordMin') : t('users.passwordKeep')}>
                      <input
                        type="password"
                        minLength={8}
                        maxLength={200}
                        autoComplete="new-password"
                        disabled={!form.password_login}
                        required={form.password_login && isNew}
                        value={form.password}
                        onChange={onInput('password')}
                      />
                    </Field>
                    <Field label={t('globals.fields.passwordRepeat')}>
                      <input
                        type="password"
                        minLength={8}
                        maxLength={200}
                        autoComplete="new-password"
                        disabled={!form.password_login}
                        required={form.password_login && Boolean(form.password)}
                        value={form.password2}
                        onChange={onInput('password2')}
                      />
                    </Field>
                  </section>
                ) : (
                  <section className="box settings-box">
                    <h3>{t('users.apiAccess')}</h3>
                    <p className="muted small">
                      {isNew
                        ? t('users.apiTokenNew')
                        : t('users.apiTokenShown')}
                    </p>
                  </section>
                )}

                <section className="box settings-box">
                  <h3>{t('globals.terms.roles')}</h3>
                  <Field label={tc('users.userRole', 1)}>
                    <select required value={String(form.user_role_id ?? '')} onChange={onInput('user_role_id')}>
                      {!userRoleOpts.length ? <option value="">—</option> : null}
                      {userRoleOpts.map((r) => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
                    </select>
                  </Field>
                  <Field label={tc('users.listRole', 1)}>
                    <select value={String(form.list_role_id ?? '')} onChange={onInput('list_role_id')}>
                      <option value="">— {t('globals.terms.none')} —</option>
                      {listRoleOpts.map((r) => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
                    </select>
                  </Field>
                  {!canRoles ? <p className="muted small">{t('users.rolesGetNeeded')}</p> : null}
                </section>
              </div>
            </div>

            <Notice error={save.error} />
            <div className="row">
              {!isNew ? <span className="muted small">{t('globals.fields.id')} {form.id}</span> : null}
              <span className="spacer" />
              {canManage ? <button type="submit" disabled={save.busy}>{save.busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</button> : null}
            </div>
          </fieldset>
        </form>
      ) : null}

      {token ? (
        <Modal title={t('users.apiTokenTitle')} onClose={closeToken}>
          <p className="notice error">{t('users.apiOneTimeToken')}</p>
          <p className="token-box">{token.value}</p>
          <div className="row end">
            <button type="button" className="secondary" onClick={copyToken}>{t('globals.buttons.copy')}</button>
            <button type="button" onClick={closeToken}>{t('globals.buttons.close')}</button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
