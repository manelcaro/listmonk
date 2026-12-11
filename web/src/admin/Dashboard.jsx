import { Link } from 'react-router-dom';
import { asRows, qs } from '../api.js';
import { locale, t, tc, ts } from '../i18n.js';
import { Loading, Notice, PageHead, Tag, formatDate, useLoad } from '../ui.jsx';
import { useSession } from './session.jsx';
import { COLORS, LineChart, dayISO, num, toPoints } from './lists/charts.jsx';

const STATUS_KIND = {
  draft: '', scheduled: 'info', running: 'warn', paused: 'warn', finished: 'ok', cancelled: 'danger',
};

function StatCard({ title, value, to, meta }) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <small>{title}</small>
      <div className="text-3xl font-semibold">{to ? <Link to={to}>{num(value)}</Link> : num(value)}</div>
      {meta ? (
        <div className="mt-1 flex justify-between gap-2 text-sm">
          {meta.map((m) => (
            <span key={m.label}>
              <Link to={m.to}><strong>{num(m.value)}</strong></Link> <span className="text-muted-foreground">{m.label}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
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
        title={t('globals.terms.lists')}
        value={c.lists?.total}
        to="/admin/lists"
        meta={[
          { label: tc('globals.terms.public', 2), value: c.lists?.public, to: '/admin/lists?type=public' },
          { label: tc('globals.terms.private', 2), value: c.lists?.private, to: '/admin/lists?type=private' },
        ]}
      />
      <StatCard
        title={t('globals.terms.subscribers')}
        value={c.subscribers?.total}
        to="/admin/subscribers"
        meta={[
          { label: tc('dashboard.orphanSubs', 2), value: c.subscribers?.orphans, to: '/admin/subscribers?subscription_status=none' },
          { label: tc('globals.terms.blocklisted', 2), value: c.subscribers?.blocklisted, to: '/admin/subscribers?status=blocklisted' },
        ]}
      />
      <StatCard
        title={t('globals.terms.campaigns')}
        value={c.campaigns?.total}
        to="/admin/campaigns"
        meta={[
          { label: tc('globals.terms.scheduled', 2), value: by.scheduled, to: '/admin/campaigns?status=scheduled' },
          { label: tc('globals.terms.finished', 2), value: by.finished, to: '/admin/campaigns?status=finished' },
        ]}
      />
      <StatCard title={t('dashboard.messagesSent')} value={c.messages} />
    </div>
  );
}

function Charts() {
  const state = useLoad('/api/dashboard/charts');
  const d = state.data;
  const boxes = [
    { key: 'campaign_views', title: t('dashboard.campaignViews'), label: t('globals.terms.views'), color: COLORS[0] },
    { key: 'link_clicks', title: t('dashboard.linkClicks'), label: t('globals.terms.clicks'), color: COLORS[2] },
  ];
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
      {boxes.map((b) => (
        <div className="rounded-md border border-border bg-card p-4" key={b.key}>
          <h2 style={{ marginTop: 0 }}><Link to="/admin/campaigns/analytics">{b.title}</Link></h2>
          {d ? (
            <LineChart series={[{ label: b.label, color: b.color, points: toPoints(d[b.key], 'date') }]} />
          ) : <Loading state={state} />}
        </div>
      ))}
    </div>
  );
}

function RecentCampaigns() {
  const { can } = useSession();
  const state = useLoad('/api/dashboard/campaigns');
  const rows = asRows(state.data);
  const canAnalytics = can('campaigns:get_analytics');
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <h2 style={{ marginTop: 0 }}>{ts('globals.terms.recent', { name: tc('globals.terms.campaign', 2) })}</h2>
      <Loading state={state} />
      {state.data ? (
        rows.length ? (
          <table>
            <tbody>
              {rows.map((c) => {
                const from = c.started_at ? dayISO(c.started_at) : dayISO(Date.now() - 30 * 86400e3);
                return (
                  <tr key={c.id}>
                    <td><Link to={`/admin/campaigns/${c.id}`} className={c.status === 'cancelled' ? 'text-muted-foreground' : ''}>{c.name}</Link></td>
                    <td>
                      <Link to={`/admin/campaigns?status=${c.status}`} title={ts('dashboard.filterStatus', { status: t(`globals.terms.${c.status}`) })}>
                        <Tag kind={STATUS_KIND[c.status]}>{t(`globals.terms.${c.status}`)}</Tag>
                      </Link>
                    </td>
                    <td className="text-muted-foreground text-sm">
                      {c.status === 'scheduled' && c.send_at ? formatDate(c.send_at) : formatDate(c.created_at)}
                    </td>
                    <td className="mt-auto flex flex-wrap gap-1">
                      {canAnalytics ? (
                        <Link to={`/admin/campaigns/analytics${qs({ id: c.id, from })}`}>{t('globals.terms.analytics')}</Link>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="text-muted-foreground">{t('dashboard.noCampaigns')}</p>
      ) : null}
    </div>
  );
}

function SystemInfo() {
  const state = useLoad('/api/dashboard/system');
  const s = state.data;
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <h2 style={{ marginTop: 0 }}>{t('globals.terms.system')}</h2>
      {s ? (
        <>
          <dl className="m-0 divide-y divide-border">
            <div><dt>{t('dashboard.uptime')}</dt><dd>{s.uptime}</dd></div>
            <div><dt>{t('dashboard.appMemory')}</dt><dd>{num(s.app_mem_mb)} MB</dd></div>
            {s.has_host_mem ? (
              <div>
                <dt>{t('dashboard.systemMemory')}</dt>
                <dd>{num(s.mem_used_mb)} / {num(s.mem_total_mb)} MB</dd>
                <meter min="0" max="100" value={s.mem_pct} optimum="30" low="70" high="90" title={`${s.mem_pct}%`} />
              </div>
            ) : null}
            {s.has_load ? (
              <div>
                <dt>{t('dashboard.cpuLoad')}</dt>
                <dd>{s.load1} / {s.load5} / {s.load15}</dd>
                <meter min="0" max="100" value={s.load_pct} optimum="30" low="70" high="90" title={`${s.load_pct}%`} />
              </div>
            ) : null}
            <div><dt>{t('dashboard.cpuCores')}</dt><dd>{s.num_cpu}</dd></div>
          </dl>
          {s.cache_slow_queries ? (
            <Notice>
              {t('globals.messages.slowQueriesCached')}{' '}
              <a href="https://listmonk.app/docs/maintenance/performance/" target="_blank" rel="noopener noreferrer">{t('globals.buttons.learnMore')}</a>
            </Notice>
          ) : null}
        </>
      ) : <Loading state={state} />}
    </div>
  );
}

export function Dashboard() {
  const today = new Date().toLocaleDateString(locale, {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
  return (
    <>
      <PageHead title={t('globals.terms.dashboard')} />
      <p className="text-muted-foreground" style={{ marginTop: '-0.5rem' }}>{today}</p>
      <div className="flex flex-col gap-4">
        <Counts />
        <Charts />
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] max-lg:grid-cols-1 lg:grid-cols-[2fr_1fr]">
          <RecentCampaigns />
          <SystemInfo />
        </div>
      </div>
    </>
  );
}
