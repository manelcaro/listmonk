import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ChartColumn,
  ChevronRight,
  CircleUser,
  FileCode,
  Images,
  LayoutDashboard,
  List,
  LogOut,
  MailWarning,
  Megaphone,
  PanelLeft,
  Newspaper,
  Plus,
  ScrollText,
  Settings,
  Shield,
  Upload,
  UserRound,
  Users,
  Wrench,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAdminAppearance } from '../appearance.js';
import { t, ts } from '../i18n.js';
import { Button, Modal, Notice, ToastProvider } from '../ui.jsx';
import { Profile } from './Profile.jsx';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { SessionProvider, useSession } from './session.jsx';

const nav = () => [
  {
    group: '',
    items: [{ to: '/admin', label: t('globals.terms.dashboard'), end: true, icon: LayoutDashboard }],
  },
  {
    group: t('globals.terms.lists'),
    icon: List,
    items: [
      { to: '/admin/lists', label: t('menu.allLists'), end: true, icon: List },
      { to: '/admin/lists?status=archived', label: t('globals.terms.archived'), icon: Archive },
      { to: '/admin/lists/analytics', label: t('globals.terms.analytics'), end: true, icon: ChartColumn },
      { to: '/admin/lists/forms', label: t('globals.terms.forms'), end: true, icon: Newspaper },
    ],
  },
  {
    group: t('globals.terms.subscribers'),
    icon: Users,
    perms: ['subscribers:get', 'subscribers:get_all', 'subscribers:import', 'bounces:get'],
    items: [
      { to: '/admin/subscribers', label: t('menu.allSubscribers'), end: true, icon: Users, perms: ['subscribers:get', 'subscribers:get_all'] },
      { to: '/admin/subscribers/import', label: t('globals.terms.import'), icon: Upload, perms: ['subscribers:import'] },
      { to: '/admin/subscribers/bounces', label: t('globals.terms.bounces'), icon: MailWarning, perms: ['bounces:get'] },
    ],
  },
  {
    group: t('globals.terms.campaigns'),
    icon: Megaphone,
    perms: ['campaigns:get', 'campaigns:get_all', 'campaigns:manage', 'campaigns:manage_all', 'media:get', 'templates:get', 'campaigns:get_analytics'],
    items: [
      { to: '/admin/campaigns', label: t('menu.allCampaigns'), end: true, icon: Megaphone, perms: ['campaigns:get', 'campaigns:get_all'] },
      { to: '/admin/campaigns?new=1', label: t('globals.buttons.createNew'), icon: Plus, perms: ['campaigns:manage', 'campaigns:manage_all'] },
      { to: '/admin/campaigns/media', label: t('globals.terms.media'), icon: Images, perms: ['media:get'] },
      { to: '/admin/templates', label: t('globals.terms.templates'), icon: FileCode, perms: ['templates:get'] },
      { to: '/admin/campaigns/analytics', label: t('globals.terms.analytics'), icon: ChartColumn, perms: ['campaigns:get_analytics'] },
    ],
  },
  {
    group: t('globals.terms.users'),
    icon: UserRound,
    perms: ['users:get', 'roles:get'],
    items: [
      { to: '/admin/users', label: t('globals.terms.users'), end: true, icon: UserRound, perms: ['users:get'] },
      { to: '/admin/users/roles', label: t('users.userRoles'), end: true, icon: Shield, perms: ['roles:get'] },
      { to: '/admin/users/roles/lists', label: t('users.listRoles'), icon: Shield, perms: ['roles:get'] },
    ],
  },
  {
    group: t('globals.terms.settings'),
    icon: Settings,
    perms: ['settings:get', 'settings:maintain'],
    items: [
      { to: '/admin/settings', label: t('globals.terms.settings'), end: true, icon: Settings, perms: ['settings:get'] },
      { to: '/admin/settings/maintenance', label: t('globals.terms.maintenance'), icon: Wrench, perms: ['settings:maintain'] },
      { to: '/admin/settings/logs', label: t('globals.terms.logs'), icon: ScrollText, perms: ['settings:get'] },
    ],
  },
];

function isCurrent(pathname, search, to, end) {
  const [path, query = ''] = to.split('?');
  const have = new URLSearchParams(search);
  if (query) {
    if (pathname !== path) return false;
    const want = new URLSearchParams(query);
    for (const [key, value] of want) if (have.get(key) !== value) return false;
    return true;
  }
  if (end && pathname === '/admin/lists' && have.get('status') === 'archived') return false;
  if (end && pathname === '/admin/campaigns' && have.get('new') === '1') return false;
  if (end) return pathname === path;
  return pathname === path || pathname.startsWith(`${path}/`);
}

function sectionActive(pathname, items) {
  return items.some((item) => {
    if (item.to === '/admin') return pathname === '/admin';
    return pathname === item.to || pathname.startsWith(`${item.to}/`);
  });
}

function MenuItems({ items, pathname, search, nested, onPick }) {
  return (
    <SidebarMenu className={nested ? 'pl-4 group-data-[collapsible=icon]:pl-0' : ''}>
      {items.map((i) => {
        const Icon = i.icon;
        return (
          <SidebarMenuItem key={i.to}>
            <SidebarMenuButton
              asChild
              size="sm"
              isActive={isCurrent(pathname, search, i.to, i.end)}
              className="h-7 !text-[#f2f6fb] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
            >
              <Link to={i.to} onClick={onPick}>
                <Icon className="size-4 shrink-0 text-[#f2f6fb]" strokeWidth={2} />
                <span className="group-data-[collapsible=icon]:hidden">{i.label}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

function MenuGroup({ group, icon: Icon, items, pathname, search, openedFromRail }) {
  const { state, setOpen: setSidebarOpen } = useSidebar();
  const collapsed = state === 'collapsed';
  const contains = sectionActive(pathname, items);
  const [open, setOpen] = useState(contains);
  useEffect(() => {
    if (contains) setOpen(true);
  }, [contains]);
  function choose() {
    if (!openedFromRail.current) return;
    openedFromRail.current = false;
    setSidebarOpen(false);
  }
  if (!group) {
    return (
      <SidebarGroup className="px-2 py-0.5 group-data-[collapsible=icon]:px-0">
        <SidebarGroupContent>
          <MenuItems items={items} pathname={pathname} search={search} onPick={choose} />
        </SidebarGroupContent>
      </SidebarGroup>
    );
  }
  return (
    <SidebarGroup className="px-2 py-0.5 group-data-[collapsible=icon]:px-0">
      <button
        type="button"
        aria-expanded={open && !collapsed}
        onClick={() => {
          if (collapsed) {
            openedFromRail.current = true;
            setSidebarOpen(true);
            setOpen(true);
            return;
          }
          setOpen((value) => !value);
        }}
        className={`flex h-8 w-full items-center gap-2 rounded-md border-0 px-2 text-left text-sm !text-[#f2f6fb] hover:bg-[#2c4366] group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0 ${collapsed && contains ? '!bg-[#2c4366]' : 'bg-transparent'}`}
      >
        <Icon className="size-4 shrink-0 text-[#f2f6fb]" strokeWidth={2} />
        <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">{group}</span>
        <ChevronRight className={`size-4 shrink-0 text-[#d5deea] transition-transform group-data-[collapsible=icon]:hidden ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && !collapsed ? (
        <SidebarGroupContent>
          <MenuItems items={items} pathname={pathname} search={search} nested onPick={choose} />
        </SidebarGroupContent>
      ) : null}
    </SidebarGroup>
  );
}

const ProfileDialogContext = createContext(() => {});

export function useProfileDialog() {
  return useContext(ProfileDialogContext);
}

function Nav() {
  const { profile, can } = useSession();
  const openProfile = useProfileDialog();
  const { pathname, search } = useLocation();
  async function logout() {
    try {
      const out = await api('/api/logout', { method: 'POST' });
      window.location.assign(out?.redirect_url || '/admin/login');
    } catch {
      window.location.assign('/admin/login');
    }
  }
  const { toggleSidebar, setOpen: setSidebarOpen } = useSidebar();
  const openedFromRail = useRef(false);
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-2 py-3 group-data-[collapsible=icon]:px-0">
        <button
          type="button"
          onClick={toggleSidebar}
          className="flex h-8 w-full items-center justify-start gap-2 border-0 bg-transparent px-2 text-sm font-semibold !text-[#f2f6fb] group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
        >
          <PanelLeft className="size-4 shrink-0" />
          <span className="truncate group-data-[collapsible=icon]:hidden">listmonk</span>
        </button>
      </SidebarHeader>
      <SidebarContent>
        {nav().filter((g) => !g.perms || can(...g.perms)).map((g) => (
          <MenuGroup
            key={g.group || 'home'}
            group={g.group}
            icon={g.icon}
            pathname={pathname}
            search={search}
            openedFromRail={openedFromRail}
            items={g.items.filter((i) => !i.perms || can(...i.perms))}
          />
        ))}
      </SidebarContent>
      <SidebarFooter className="p-2 group-data-[collapsible=icon]:px-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="sm"
              className="h-7 !text-[#f2f6fb] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
              onClick={() => {
                if (openedFromRail.current) {
                  openedFromRail.current = false;
                  setSidebarOpen(false);
                }
                openProfile();
              }}
            >
              <CircleUser className="size-4 shrink-0 text-[#f2f6fb]" strokeWidth={2} />
              <span className="group-data-[collapsible=icon]:hidden">{profile.name || profile.username}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton size="sm" className="h-7 !text-[#f2f6fb] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0" onClick={logout}>
              <LogOut className="size-4 shrink-0 text-[#f2f6fb]" strokeWidth={2} />
              <span className="group-data-[collapsible=icon]:hidden">{t('globals.buttons.logout')}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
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
        <Notice>
          {t('menu.settingsChanged')}{' '}
          {can('settings:manage') ? <Button type="button" size="sm" disabled={reloading} onClick={reload}>{reloading ? t('globals.buttons.reloading') : t('globals.buttons.reload')}</Button> : null}
        </Notice>
      ) : null}
      {config.update?.update?.is_new ? (
        <Notice>{ts('menu.newVersion', { version: config.update.update.release_version })}</Notice>
      ) : null}
    </>
  );
}

function Shell() {
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [profileOpen, setProfileOpen] = useState(false);
  const openProfile = useCallback(() => setProfileOpen(true), []);
  useAdminAppearance(session.config);
  useEffect(() => {
    if (!location.state?.openProfile) return;
    setProfileOpen(true);
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate]);
  if (session.loading) return <p className="p-8 text-sm text-muted-foreground">{t('globals.messages.loading')}</p>;
  if (session.error) return <div className="m-8"><Notice error={session.error} /></div>;
  if (!session.profile) return null;
  return (
    <ProfileDialogContext.Provider value={openProfile}>
      <SidebarProvider style={{ '--sidebar-width': '220px' }}>
        <Nav />
        <SidebarInset className="min-w-0">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2 md:hidden">
            <SidebarTrigger className="text-foreground" />
          </div>
          <div className="flex min-h-0 flex-1 flex-col px-4 py-4 md:px-8 md:py-6">
            <Banners />
            <Outlet />
          </div>
        </SidebarInset>
        {profileOpen ? (
          <Modal wide title={t('globals.terms.profile')} onClose={() => setProfileOpen(false)}>
            <Profile />
          </Modal>
        ) : null}
      </SidebarProvider>
    </ProfileDialogContext.Provider>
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
