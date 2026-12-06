import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { api } from '../api.js';
import { useAdminAppearance } from '../appearance.js';
import { t, ts } from '../i18n.js';
import { ToastProvider } from '../ui.jsx';
import { SessionProvider, useSession } from './session.jsx';

const nav = () => [
  { group: '', items: [{ to: '/admin', label: t('globals.terms.dashboard'), end: true }] },
  {
    group: t('globals.terms.lists'),
    items: [
      { to: '/admin/lists', label: t('menu.allLists'), end: true },
      { to: '/admin/lists/forms', label: t('globals.terms.forms'), end: true },
      { to: '/admin/lists/analytics', label: t('globals.terms.analytics'), end: true },
    ],
  },
  {
    group: t('globals.terms.subscribers'),
    perms: ['subscribers:get', 'subscribers:get_all', 'subscribers:import', 'bounces:get'],
    items: [
      { to: '/admin/subscribers', label: t('menu.allSubscribers'), end: true, perms: ['subscribers:get', 'subscribers:get_all'] },
      { to: '/admin/subscribers/import', label: t('globals.terms.import'), perms: ['subscribers:import'] },
      { to: '/admin/subscribers/bounces', label: t('globals.terms.bounces'), perms: ['bounces:get'] },
    ],
  },
  {
    group: t('globals.terms.campaigns'),
    perms: ['campaigns:get', 'campaigns:get_all', 'campaigns:manage', 'campaigns:manage_all', 'media:get', 'templates:get', 'campaigns:get_analytics'],
    items: [
      { to: '/admin/campaigns', label: t('menu.allCampaigns'), end: true, perms: ['campaigns:get', 'campaigns:get_all'] },
      { to: '/admin/campaigns/new', label: t('globals.buttons.createNew'), perms: ['campaigns:manage', 'campaigns:manage_all'] },
      { to: '/admin/campaigns/media', label: t('globals.terms.media'), perms: ['media:get'] },
      { to: '/admin/templates', label: t('globals.terms.templates'), perms: ['templates:get'] },
      { to: '/admin/campaigns/analytics', label: t('globals.terms.analytics'), perms: ['campaigns:get_analytics'] },
    ],
  },
  {
    group: t('globals.terms.users'),
    perms: ['users:get', 'roles:get'],
    items: [
      { to: '/admin/users', label: t('globals.terms.users'), end: true, perms: ['users:get'] },
      { to: '/admin/users/roles', label: t('users.userRoles'), end: true, perms: ['roles:get'] },
      { to: '/admin/users/roles/lists', label: t('users.listRoles'), perms: ['roles:get'] },
    ],
  },
  {
    group: t('globals.terms.settings'),
    perms: ['settings:get', 'settings:maintain'],
    items: [
      { to: '/admin/settings', label: t('globals.terms.settings'), end: true, perms: ['settings:get'] },
      { to: '/admin/settings/maintenance', label: t('globals.terms.maintenance'), perms: ['settings:maintain'] },
      { to: '/admin/settings/logs', label: t('globals.terms.logs'), perms: ['settings:get'] },
    ],
  },
];

function Nav() {
  const { profile, can } = useSession();
  async function logout() {
    try {
      const out = await api('/api/logout', { method: 'POST' });
      window.location.assign(out?.redirect_url || '/admin/login');
    } catch {
      window.location.assign('/admin/login');
    }
  }
  return (
    <nav>
      <NavLink to="/admin" className="brand" end>listmonk</NavLink>
      {nav().filter((g) => !g.perms || can(...g.perms)).map((g) => (
        <div key={g.group || 'home'}>
          {g.group ? <div className="group">{g.group}</div> : null}
          {g.items.filter((i) => !i.perms || can(...i.perms)).map((i) => (
            <NavLink key={i.to} to={i.to} end={i.end}>{i.label}</NavLink>
          ))}
        </div>
      ))}
      <div className="user">
        <NavLink to="/admin/user/profile">{profile.name || profile.username}</NavLink>
        <button type="button" className="secondary small" onClick={logout}>{t('globals.buttons.logout')}</button>
      </div>
    </nav>
  );
}

function Banners() {
  const { config, can } = useSession();
  const [reloading, setReloading] = useState(false);
  if (!config) return null;
  async function reload() {
    setReloading(true);
    try {
      await api('/api/admin/reload', { method: 'POST' });
      setTimeout(() => window.location.reload(), 3000);
    } catch {
      setReloading(false);
    }
  }
  return (
    <>
      {config.needs_restart ? (
        <p className="notice">
          {t('menu.settingsChanged')}{' '}
          {can('settings:manage') ? <button type="button" className="small" disabled={reloading} onClick={reload}>{reloading ? t('globals.buttons.reloading') : t('globals.buttons.reload')}</button> : null}
        </p>
      ) : null}
      {config.update?.update?.is_new ? (
        <p className="notice">{ts('menu.newVersion', { version: config.update.update.release_version })}</p>
      ) : null}
    </>
  );
}

function Shell() {
  const session = useSession();
  useAdminAppearance(session.config);
  if (session.loading) return <p className="muted" style={{ padding: '2rem' }}>{t('globals.messages.loading')}</p>;
  if (session.error) return <p className="notice error" style={{ margin: '2rem' }}>{session.error}</p>;
  if (!session.profile) return null;
  return (
    <div className="shell">
      <Nav />
      <main>
        <Banners />
        <Outlet />
      </main>
    </div>
  );
}

// The layout route of every /admin screen except the login pages.
export default function AdminLayout() {
  return (
    <SessionProvider>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </SessionProvider>
  );
}
