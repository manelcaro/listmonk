import { Link } from 'react-router-dom';
import { asRows, qs } from '../api.js';
import { Loading, Notice, PageHead, Tag, formatDate, useLoad } from '../ui.jsx';
import { useSession } from './session.jsx';
import { COLORS, LineChart, dayISO, num, toPoints } from './lists/charts.jsx';

const STATUS_KIND = {
  draft: '', scheduled: 'info', running: 'warn', paused: 'warn', finished: 'ok', cancelled: 'danger',
};

function StatCard({ title, value, to, meta }) {
  return (
    <div className="box">
      <small>{title}</small>
      <div className="stat">{to ? <Link to={to}>{num(value)}</Link> : num(value)}</div>
      {meta ? (
        <div className="stat-meta">
          {meta.map((m) => (
            <span key={m.label}>
              <Link to={m.to}><strong>{num(m.value)}</strong></Link> <span className="muted">{m.label}</span>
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
    <div className="grid dash-stats">
      <StatCard
        title="Lists"
        value={c.lists?.total}
        to="/admin/lists"
        meta={[
          { label: 'public', value: c.lists?.public, to: '/admin/lists?type=public' },
          { label: 'private', value: c.lists?.private, to: '/admin/lists?type=private' },
        ]}
      />
      <StatCard
        title="Subscribers"
        value={c.subscribers?.total}
        to="/admin/subscribers"
        meta={[
          { label: 'orphans', value: c.subscribers?.orphans, to: '/admin/subscribers?subscription_status=none' },
          { label: 'blocklisted', value: c.subscribers?.blocklisted, to: '/admin/subscribers?status=blocklisted' },
        ]}
      />
      <StatCard
        title="Campaigns"
        value={c.campaigns?.total}
        to="/admin/campaigns"
        meta={[
          { label: 'scheduled', value: by.scheduled, to: '/admin/campaigns?status=scheduled' },
          { label: 'finished', value: by.finished, to: '/admin/campaigns?status=finished' },
        ]}
      />
      <StatCard title="Messages sent" value={c.messages} />
    </div>
  );
}

function Charts() {
  const state = useLoad('/api/dashboard/charts');
  const d = state.data;
  const boxes = [
    { key: 'campaign_views', title: 'Campaign views', label: 'Views', color: COLORS[0] },
    { key: 'link_clicks', title: 'Link clicks', label: 'Clicks', color: COLORS[2] },
  ];
  return (
    <div className="grid two">
      {boxes.map((b) => (
        <div className="box" key={b.key}>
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
    <div className="box">
      <h2 style={{ marginTop: 0 }}>Recent campaigns</h2>
      <Loading state={state} />
      {state.data ? (
        rows.length ? (
          <table>
            <tbody>
              {rows.map((c) => {
                const from = c.started_at ? dayISO(c.started_at) : dayISO(Date.now() - 30 * 86400e3);
                return (
                  <tr key={c.id}>
                    <td><Link to={`/admin/campaigns/${c.id}`} className={c.status === 'cancelled' ? 'muted' : ''}>{c.name}</Link></td>
                    <td>
                      <Link to={`/admin/campaigns?status=${c.status}`} title={`Filter ${c.status}`}>
                        <Tag kind={STATUS_KIND[c.status]}>{c.status}</Tag>
                      </Link>
                    </td>
                    <td className="muted small">
                      {c.status === 'scheduled' && c.send_at ? formatDate(c.send_at) : formatDate(c.created_at)}
                    </td>
                    <td className="actions">
                      {canAnalytics ? (
                        <Link to={`/admin/campaigns/analytics${qs({ id: c.id, from })}`}>Analytics</Link>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="muted">No campaigns yet.</p>
      ) : null}
    </div>
  );
}

function SystemInfo() {
  const state = useLoad('/api/dashboard/system');
  const s = state.data;
  return (
    <div className="box">
      <h2 style={{ marginTop: 0 }}>System</h2>
      {s ? (
        <>
          <dl className="sys-list">
            <div><dt>Uptime</dt><dd>{s.uptime}</dd></div>
            <div><dt>App memory</dt><dd>{num(s.app_mem_mb)} MB</dd></div>
            {s.has_host_mem ? (
              <div>
                <dt>System memory</dt>
                <dd>{num(s.mem_used_mb)} / {num(s.mem_total_mb)} MB</dd>
                <meter min="0" max="100" value={s.mem_pct} optimum="30" low="70" high="90" title={`${s.mem_pct}%`} />
              </div>
            ) : null}
            {s.has_load ? (
              <div>
                <dt>CPU load</dt>
                <dd>{s.load1} / {s.load5} / {s.load15}</dd>
                <meter min="0" max="100" value={s.load_pct} optimum="30" low="70" high="90" title={`${s.load_pct}%`} />
              </div>
            ) : null}
            <div><dt>CPU cores</dt><dd>{s.num_cpu}</dd></div>
          </dl>
          {s.cache_slow_queries ? (
            <Notice>
              Slow queries are cached. Some counts may lag behind.{' '}
              <a href="https://listmonk.app/docs/maintenance/performance/" target="_blank" rel="noopener noreferrer">Learn more</a>
            </Notice>
          ) : null}
        </>
      ) : <Loading state={state} />}
    </div>
  );
}

export function Dashboard() {
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
  return (
    <>
      <PageHead title="Dashboard" />
      <p className="muted" style={{ marginTop: '-0.5rem' }}>{today}</p>
      <div className="stack">
        <Counts />
        <Charts />
        <div className="grid dash-main">
          <RecentCampaigns />
          <SystemInfo />
        </div>
      </div>
    </>
  );
}
