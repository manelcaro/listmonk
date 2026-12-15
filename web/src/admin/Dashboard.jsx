import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useProfileDialog } from './Layout.jsx';
import { Activity, CircleUser, List, LogOut, Mail, Megaphone, Monitor, Moon, Sun, Users } from 'lucide-react';
import { api, asRows } from '../api.js';
import { locale, t, tc, ts } from '../i18n.js';
import { Loading, Notice, useLoad } from '../ui.jsx';
import { getTheme, setTheme } from '../theme.js';
import { useSession } from './session.jsx';
import { LineChart, num, toPoints } from './lists/charts.jsx';

const CHART_BLUE = '#3b82f6';
const AVATAR = ['#7c6cf0', '#3b82f6', '#14b8a6', '#f59e0b', '#ec4899'];

const STATUS_TONE = {
  draft: 'bg-[#f2f4f7] text-[#344054]',
  scheduled: 'bg-[#fffaeb] text-[#b54708]',
  running: 'bg-[#eff8ff] text-[#175cd3]',
  paused: 'bg-[#fffaeb] text-[#b54708]',
  finished: 'bg-[#ecfdf3] text-[#067647]',
  cancelled: 'bg-[#fef3f2] text-[#b42318]',
};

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

function shortDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function StatCard({ title, value, to, meta, icon: Icon }) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {Icon ? <Icon className="size-4 shrink-0" /> : null}
        <span>{title}</span>
      </div>
      <div className="mt-2 text-3xl font-semibold">
        {to ? <Link to={to}>{num(value)}</Link> : num(value)}
      </div>
      {meta?.length ? (
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3 text-sm">
          {meta.map((m) => (
            <span key={m.label}>
              <Link to={m.to}><strong>{num(m.value)}</strong></Link>
              {' '}
              <span className="text-muted-foreground">{m.label}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Panel({ title, icon: Icon, children }) {
  return (
    <fieldset className="m-0 min-w-0 rounded-md border border-border bg-card px-4 pb-4">
      <legend className="bg-transparent px-1.5">
        <h2 className="m-0 flex items-center gap-1.5 bg-transparent text-sm font-medium">
          {Icon ? <Icon className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={2} /> : null}
          {title}
        </h2>
      </legend>
      {children}
    </fieldset>
  );
}

function StatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[status] || STATUS_TONE.draft}`}>
      {t(`globals.terms.${status}`)}
    </span>
  );
}

function Counts() {
  const state = useLoad('/api/dashboard/counts');
  const c = state.data;
  if (!c) return <Loading state={state} />;
  const by = c.campaigns?.by_status || {};
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
      <StatCard
        icon={List}
        title={t('globals.terms.lists')}
        value={c.lists?.total}
        to="/admin/lists"
        meta={[
          { label: tc('globals.terms.public', 2), value: c.lists?.public, to: '/admin/lists?type=public' },
          { label: tc('globals.terms.private', 2), value: c.lists?.private, to: '/admin/lists?type=private' },
        ]}
      />
      <StatCard
        icon={Users}
        title={t('globals.terms.subscribers')}
        value={c.subscribers?.total}
        to="/admin/subscribers"
        meta={[
          { label: tc('dashboard.orphanSubs', 2), value: c.subscribers?.orphans, to: '/admin/subscribers?subscription_status=none' },
          { label: tc('globals.terms.blocklisted', 2), value: c.subscribers?.blocklisted, to: '/admin/subscribers?status=blocklisted' },
        ]}
      />
      <StatCard
        icon={Megaphone}
        title={t('globals.terms.campaigns')}
        value={c.campaigns?.total}
        to="/admin/campaigns"
        meta={[
          { label: tc('globals.terms.scheduled', 2), value: by.scheduled, to: '/admin/campaigns?status=scheduled' },
          { label: tc('globals.terms.finished', 2), value: by.finished, to: '/admin/campaigns?status=finished' },
        ]}
      />
      <StatCard icon={Mail} title={t('dashboard.messagesSent')} value={c.messages} />
    </div>
  );
}

function Charts() {
  const state = useLoad('/api/dashboard/charts');
  const d = state.data;
  const boxes = [
    { key: 'campaign_views', title: t('dashboard.campaignViews'), label: t('globals.terms.views') },
    { key: 'link_clicks', title: t('dashboard.linkClicks'), label: t('globals.terms.clicks') },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {boxes.map((b) => (
        <Panel title={b.title} key={b.key}>
          {d ? (
            <LineChart
              area
              legend={false}
              series={[{ label: b.label, color: CHART_BLUE, points: toPoints(d[b.key], 'date') }]}
            />
          ) : <Loading state={state} />}
        </Panel>
      ))}
    </div>
  );
}

function RecentCampaigns() {
  const state = useLoad('/api/dashboard/campaigns');
  const rows = asRows(state.data);
  return (
    <Panel title={ts('globals.terms.recent', { name: tc('globals.terms.campaign', 2) })}>
      <Loading state={state} />
      {state.data ? (
        rows.length ? (
          <ul className="m-0 list-none divide-y divide-border p-0">
            {rows.map((c) => {
              const when = c.status === 'scheduled' && c.send_at ? c.send_at : c.created_at;
              return (
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  <span
                    className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-white"
                    style={{ background: avatarColor(c.name) }}
                  >
                    {initials(c.name)}
                  </span>
                  <Link
                    to={`/admin/campaigns/${c.id}`}
                    className={`truncate no-underline ${c.status === 'cancelled' ? 'text-muted-foreground' : 'text-foreground'}`}
                  >
                    {c.name}
                  </Link>
                  <Link
                    to={`/admin/campaigns?status=${c.status}`}
                    title={ts('dashboard.filterStatus', { status: t(`globals.terms.${c.status}`) })}
                    className="no-underline"
                  >
                    <StatusBadge status={c.status} />
                  </Link>
                  <span className="ml-auto shrink-0 text-sm text-muted-foreground">{shortDate(when)}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-muted-foreground">{t('dashboard.noCampaigns')}</p>
      ) : null}
    </Panel>
  );
}

function UsageBar({ value }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#e5e7eb]" title={`${pct}%`}>
      <div className="h-full rounded-full bg-[#16a34a]" style={{ width: `${pct}%`, minWidth: pct > 0 ? 6 : 0 }} />
    </div>
  );
}

function SystemRow({ label, value, pct }) {
  return (
    <div className="border-b border-border py-2.5 last:border-b-0">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="m-0">{value}</dd>
      </div>
      {pct == null ? null : <UsageBar value={pct} />}
    </div>
  );
}

function SystemInfo() {
  const state = useLoad('/api/dashboard/system');
  const s = state.data;
  useEffect(() => {
    const timer = setInterval(() => state.reload(), 2000);
    return () => clearInterval(timer);
  }, [state.reload]);
  return (
    <Panel title={t('globals.terms.system')} icon={Activity}>
      {s ? (
        <>
          <dl className="m-0 mt-1">
            <SystemRow label={t('dashboard.uptime')} value={s.uptime} />
            <SystemRow label={t('dashboard.appMemory')} value={`${num(s.app_mem_mb)} MB`} pct={s.app_mem_pct} />
            {s.has_host_mem ? (
              <SystemRow
                label={t('dashboard.systemMemory')}
                value={`${num(s.mem_used_mb)} / ${num(s.mem_total_mb)} MB`}
                pct={s.mem_pct}
              />
            ) : null}
            {s.has_load || s.has_cpu ? (
              <SystemRow
                label={t('dashboard.cpuLoad')}
                value={s.has_load ? `${s.load1} / ${s.load5} / ${s.load15}` : `${s.cpu_pct}%`}
                pct={s.has_load ? s.load_pct : s.cpu_pct}
              />
            ) : null}
            <SystemRow label={t('dashboard.cpuCores')} value={s.num_cpu} />
          </dl>
          {s.cache_slow_queries ? (
            <Notice>
              {t('globals.messages.slowQueriesCached')}{' '}
              <a href="https://listmonk.app/docs/maintenance/performance/" target="_blank" rel="noopener noreferrer">{t('globals.buttons.learnMore')}</a>
            </Notice>
          ) : null}
        </>
      ) : <Loading state={state} />}
    </Panel>
  );
}

function UserMenu({ name }) {
  const openProfile = useProfileDialog();
  const [open, setOpen] = useState(false);
  const [theme, setCurrent] = useState(getTheme);
  const [box, setBox] = useState(null);
  const ref = useRef(null);
  const menuRef = useRef(null);

  function place() {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setBox({ top: rect.bottom + 6, right: Math.max(8, window.innerWidth - rect.right) });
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
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  async function logout() {
    setOpen(false);
    try {
      const out = await api('/api/logout', { method: 'POST' });
      window.location.assign(out?.redirect_url || '/admin/login');
    } catch {
      window.location.assign('/admin/login');
    }
  }

  function chooseTheme(next) {
    setTheme(next);
    setCurrent(next);
  }

  const themes = [
    { id: 'system', label: 'System theme', icon: Monitor },
    { id: 'light', label: 'Light theme', icon: Sun },
    { id: 'dark', label: 'Dark theme', icon: Moon },
  ];

  return (
    <div ref={ref}>
      <button type="button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)} className="flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-foreground">
        <span className="grid size-8 place-items-center rounded-full bg-[#e7f6ee] text-xs font-semibold text-[#067647]">{initials(name)}</span>
        <span>{name}</span>
      </button>
      {open && box ? createPortal(
        <div ref={menuRef} role="menu" className="fixed z-50 w-44 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md" style={{ top: box.top, right: box.right }}>
          <button type="button" role="menuitem" className="flex w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-sm text-foreground hover:bg-muted" onClick={() => { setOpen(false); openProfile(); }}>
            <CircleUser className="size-4" strokeWidth={2} />
            {t('globals.terms.profile')}
          </button>
          <button type="button" role="menuitem" className="flex w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-sm text-foreground hover:bg-muted" onClick={logout}>
            <LogOut className="size-4" strokeWidth={2} />
            {t('globals.buttons.logout')}
          </button>
          <div className="mt-1 flex justify-center gap-1 border-t border-border pt-1">
            {themes.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-pressed={theme === id}
                title={label}
                className={`grid size-8 cursor-pointer place-items-center rounded-md border-0 ${theme === id ? 'bg-muted text-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted'}`}
                onClick={() => chooseTheme(id)}
              >
                <Icon className="size-4" strokeWidth={2} />
              </button>
            ))}
          </div>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}

export function Dashboard() {
  const { profile } = useSession();
  const today = new Date().toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' });
  const who = profile?.name || profile?.username || '';
  useEffect(() => {
    document.title = `${t('globals.terms.dashboard')} - listmonk`;
  }, []);
  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <h1 className="m-0 text-2xl font-semibold">{today}</h1>
        <span className="flex-1" />
        {who ? <UserMenu name={who} /> : null}
      </div>
      <div className="flex flex-col gap-4">
        <Counts />
        <Charts />
        <div className="grid gap-4 max-lg:grid-cols-1 lg:grid-cols-[2fr_1fr]">
          <RecentCampaigns />
          <SystemInfo />
        </div>
      </div>
    </>
  );
}
