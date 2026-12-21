import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, asRows, qs } from '../api.js';
import {
  Check, Field, Loading, Modal, Notice, PageHead, Table, Tag, confirmAction, formatDate, useAction, useLoad, useToast, Button } from '../ui.jsx';
import { t, ts, tc } from '../i18n.js';
import { useSession } from './session.jsx';

const FILTERS = ['query', 'type', 'status', 'user_role_id', 'list_role_id'];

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
  const canManage = can('users:manage');
  const [params, setParams] = useSearchParams();
  const state = useLoad('/api/users');
  const del = useAction();
  const [selected, setSelected] = useState(new Set());
  const [editor, setEditor] = useState(null);
  const [sort, setSort] = useState({ key: 'username', dir: 'asc' });

  const all = asRows(state.data);
  const rows = useMemo(() => {
    let out = all;
    const f = Object.fromEntries(FILTERS.map((k) => [k, params.get(k)]));
    const q = (f.query || '').trim().toLowerCase();
    if (q) {
      out = out.filter((u) => (u.username || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q));
    }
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
    <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => sortBy(key)}>
      {label}{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
    </Button>
  );

  async function deleteOne(u) {
    if (!confirmAction(`Delete the user ${u.username}? This cannot be undone.`)) return;
    const ok = await del.run(() => api(`/api/users/${u.id}`, { method: 'DELETE' }));
    if (ok !== undefined) {
      toast(ts('globals.messages.deleted', { name: u.username }));
      setSelected(new Set());
      state.reload();
    }
  }

  async function deleteSelected() {
    const ids = [...selected];
    if (!ids.length || !confirmAction(`Delete ${ids.length} user${ids.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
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
          {canManage ? <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setEditor(u.id)}>{u.username}</Button> : <span>{u.username}</span>}{' '}
          {u.type === 'api' ? <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setFilter('type', 'api')}><Tag kind="info">{t('users.type.api')}</Tag></Button> : null}
          {u.status === 'disabled' ? <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setFilter('status', 'disabled')}><Tag kind="danger">{t('globals.terms.disabled')}</Tag></Button> : null}
          {u.twofa_type === 'totp' ? <Tag kind="ok">2FA</Tag> : null}
          {u.name && u.name !== u.username ? <div className="text-muted-foreground text-sm">{u.name}</div> : null}
        </>
      ),
    },
    { key: 'email', label: sortLabel('email', t('globals.fields.email')), className: 'text-muted-foreground', render: (u) => u.email || '—' },
    {
      key: 'user_role',
      label: tc('users.userRole', 1),
      render: (u) => (u.user_role?.name ? (
        <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setFilter('user_role_id', String(u.user_role.id))}>{u.user_role.name}</Button>
      ) : '—'),
    },
    {
      key: 'list_role',
      label: tc('users.listRole', 1),
      render: (u) => (u.list_role ? (
        <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setFilter('list_role_id', String(u.list_role.id))}>{u.list_role.name}</Button>
      ) : <span className="text-muted-foreground">—</span>),
    },
    { key: 'created_at', label: sortLabel('created_at', t('globals.fields.createdAt')), render: (u) => formatDate(u.created_at) },
    { key: 'updated_at', label: sortLabel('updated_at', t('globals.fields.updatedAt')), render: (u) => formatDate(u.updated_at) },
    { key: 'loggedin_at', label: sortLabel('loggedin_at', t('globals.fields.lastLogin')), render: (u) => (u.loggedin_at ? formatDate(u.loggedin_at) : '—') },
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (u) => (
        <div className="flex justify-end gap-1">
          <Button type="button" variant="outline" size="sm" onClick={() => setEditor(u.id)}>{t('globals.buttons.edit')}</Button>
          <Button type="button" disabled={del.busy} variant="destructive" size="sm" onClick={() => deleteOne(u)}>{t('globals.buttons.delete')}</Button>
        </div>
      ),
    });
  }

  const active = FILTERS.filter((k) => params.get(k));
  const queryPlaceholder = t('users.queryPlaceholder') === 'users.queryPlaceholder'
    ? `${t('globals.fields.username')} / ${t('globals.fields.email')}`
    : t('users.queryPlaceholder');

  return (
    <>
      <PageHead title={`${t('globals.terms.users')} (${rows.length})`}>
        {canManage ? <Button type="button" variant="default" onClick={() => setEditor('new')}>{t('users.newUser')}</Button> : null}
      </PageHead>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          type="search"
          value={params.get('query') || ''}
          placeholder={queryPlaceholder}
          aria-label={queryPlaceholder}
          className="w-56"
          onChange={(e) => setFilter('query', e.target.value)}
        />
        <Select value={params.get('type') || 'all'} onValueChange={(value) => setFilter('type', value === 'all' ? '' : value)}>
          <SelectTrigger className="w-44 bg-background" aria-label={t('globals.fields.type')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value="all">{t('globals.terms.allTypes')}</SelectItem>
            <SelectItem value="user">{t('users.type.user')}</SelectItem>
            <SelectItem value="api">{t('users.type.api')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={params.get('status') || 'all'} onValueChange={(value) => setFilter('status', value === 'all' ? '' : value)}>
          <SelectTrigger className="w-44 bg-background" aria-label={t('globals.fields.status')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value="all">{t('globals.terms.allStatuses')}</SelectItem>
            <SelectItem value="enabled">{t('globals.terms.enabled')}</SelectItem>
            <SelectItem value="disabled">{t('globals.terms.disabled')}</SelectItem>
          </SelectContent>
        </Select>
        {active.filter((k) => k.endsWith('role_id')).map((k) => (
          <Tag key={k} kind="info">
            {k === 'user_role_id' ? tc('users.userRole', 1) : tc('users.listRole', 1)}: {filterName(k, params.get(k))}{' '}
            <Button type="button" aria-label={t('globals.buttons.removeFilter')} variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setFilter(k, '')}>×</Button>
          </Tag>
        ))}
        {active.length ? <Button type="button" variant="link" className="h-auto border-0 bg-transparent p-0 shadow-none hover:bg-transparent" onClick={() => setParams(new URLSearchParams())}>{t('globals.buttons.clearFilters')}</Button> : null}
      </div>
      <Loading state={state} />
      {state.data ? (
        <div className="relative">
          {canManage && selected.size ? (
            <div className="absolute top-1.5 right-3 z-10">
              <Button type="button" disabled={del.busy} className="h-8 active:translate-y-0" onClick={deleteSelected} variant="destructive">{ts('users.deleteSelected', { num: selected.size })}</Button>
            </div>
          ) : null}
          <Table
            rows={rows}
            columns={columns}
            selected={canManage ? selected : undefined}
            onSelect={setSelected}
            empty={t('globals.messages.emptyState')}
          />
        </div>
      ) : null}
      {editor != null ? (
        <Modal wide title={editor === 'new' ? t('users.newUser') : t('globals.buttons.edit')} onClose={() => setEditor(null)}>
          <User embedded userId={editor === 'new' ? null : editor} onSaved={() => { setEditor(null); state.reload(); }} />
        </Modal>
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

export function User({ embedded = false, userId = null, onSaved } = {}) {
  const { id: routeId } = useParams();
  const id = embedded ? userId : routeId;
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
      if (onSaved) onSaved();
      else navigate(`/admin/users/${out.id}`);
      return;
    }
    toast(ts('globals.messages.updated', { name: out.name || out.username }));
    setForm((cur) => ({ ...cur, password: '', password2: '' }));
    if (onSaved) onSaved();
    else user.reload();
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
    if (onSaved) onSaved();
    else navigate('/admin/users');
  }

  const title = isNew ? t('users.newUser') : (user.data ? (user.data.name || user.data.username) : tc('globals.terms.user', 1));

  return (
    <>
      {embedded ? null : (
        <PageHead title={title}>
          <Link to="/admin/users">{t('users.backToUsers')}</Link>
        </PageHead>
      )}
      {!isNew ? <Loading state={user} /> : null}
      {userRoles.error ? <Notice error={`${t('users.userRoles')}: ${userRoles.error}`} /> : null}
      {listRoles.error ? <Notice error={`${t('users.listRoles')}: ${listRoles.error}`} /> : null}

      {form ? (
        <form onSubmit={onSubmit}>
          <fieldset className="m-0 min-w-0 border-0 p-0" disabled={!canManage || save.busy}>
            <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
              <section className="rounded-md border border-border bg-card p-4">
                <h3 className="m-0 mb-3 text-base font-medium">{t('globals.terms.profile')}</h3>
                {!isNew && form.status === 'disabled' ? <Tag kind="danger">{t('globals.terms.disabled')}</Tag> : null}
                {!isNew && form.twofa_type === 'totp' ? <Tag kind="ok">{t('users.twoFAOn')}</Tag> : null}
                <Field label={t('globals.fields.type')}>
                  <Select value={form.type} onValueChange={set('type')} disabled={!isNew}>
                    <SelectTrigger className="w-full bg-background" aria-label={t('globals.fields.type')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper" align="start">
                      <SelectItem value="user">{t('users.type.user')}</SelectItem>
                      <SelectItem value="api">{t('users.type.api')}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('globals.fields.username')} help={t('users.usernameRules')}>
                  <Input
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
                  <Input maxLength={200} value={form.name} onChange={onInput('name')} />
                </Field>
                {form.type !== 'api' ? (
                  <Field label={t('globals.fields.email')}>
                    <Input type="email" required maxLength={200} value={form.email} onChange={onInput('email')} />
                  </Field>
                ) : null}
                <Field label={t('globals.fields.status')}>
                  <Select value={form.status} onValueChange={set('status')}>
                    <SelectTrigger className="w-full bg-background" aria-label={t('globals.fields.status')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper" align="start">
                      <SelectItem value="enabled">{t('globals.terms.enabled')}</SelectItem>
                      <SelectItem value="disabled">{t('globals.terms.disabled')}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </section>

              <div>
                {form.type !== 'api' ? (
                  <section className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0">
                    <h3 className="m-0 mb-3 text-base font-medium">{t('globals.fields.password')}</h3>
                    <Check label={t('users.passwordEnable')} checked={form.password_login} onChange={set('password_login')} />
                    <Field label={t('globals.fields.password')} help={isNew ? t('users.passwordMin') : t('users.passwordKeep')}>
                      <Input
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
                      <Input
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
                  <section className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0">
                    <h3 className="m-0 mb-3 text-base font-medium">{t('users.apiAccess')}</h3>
                    <p className="text-muted-foreground text-sm">
                      {isNew
                        ? t('users.apiTokenNew')
                        : t('users.apiTokenShown')}
                    </p>
                  </section>
                )}

                <section className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0">
                  <h3 className="m-0 mb-3 text-base font-medium">{t('globals.terms.roles')}</h3>
                  <Field label={tc('users.userRole', 1)}>
                    <Select value={String(form.user_role_id || '') || undefined} onValueChange={set('user_role_id')} required>
                      <SelectTrigger className="w-full bg-background" aria-label={tc('users.userRole', 1)}>
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent position="popper" align="start">
                        {userRoleOpts.map((r) => <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label={tc('users.listRole', 1)}>
                    <Select value={form.list_role_id ? String(form.list_role_id) : 'none'} onValueChange={(value) => set('list_role_id')(value === 'none' ? '' : value)}>
                      <SelectTrigger className="w-full bg-background" aria-label={tc('users.listRole', 1)}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper" align="start">
                        <SelectItem value="none">— {t('globals.terms.none')} —</SelectItem>
                        {listRoleOpts.map((r) => <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                  {!canRoles ? <p className="text-muted-foreground text-sm">{t('users.rolesGetNeeded')}</p> : null}
                </section>
              </div>
            </div>

            <Notice error={save.error} />
            <div className="flex flex-wrap items-center gap-3">
              {!isNew ? <span className="text-muted-foreground text-sm">{t('globals.fields.id')} {form.id}</span> : null}
              <span className="flex-1" />
              {canManage ? <Button type="submit" disabled={save.busy} variant="default">{save.busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</Button> : null}
            </div>
          </fieldset>
        </form>
      ) : null}

      {token ? (
        <Modal title={t('users.apiTokenTitle')} onClose={closeToken}>
          <p className="border-l-4 border-destructive bg-red-50 px-3 py-2 text-destructive">{t('users.apiOneTimeToken')}</p>
          <p className="break-all rounded-md border border-border bg-muted p-2 font-mono text-sm">{token.value}</p>
          <div className="flex flex-wrap items-center gap-3 justify-end">
            <Button type="button" onClick={copyToken} variant="outline">{t('globals.buttons.copy')}</Button>
            <Button type="button" onClick={closeToken} variant="default">{t('globals.buttons.close')}</Button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
