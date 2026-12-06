import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, asRows, qs } from '../api.js';
import {
  Check, Field, Loading, Notice, PageHead, Pager, Table, Tabs, formatDate, useLoad,
} from '../ui.jsx';
import { useSession } from './session.jsx';
import {
  COLORS, DonutChart, LineChart, LinksTable, groupPoints, isoDaysAgo, nowISO, num, parseTime, sumPoints,
} from './lists/charts.jsx';

const ACTIVITY_PER_PAGE = 20;
const PRESETS = [
  { label: '24 hours', hours: 24 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '6 months', months: 6 },
  { label: '12 months', months: 12 },
];

function presetRange(p) {
  const to = new Date();
  to.setSeconds(0, 0);
  const from = new Date(to);
  if (p.months) {
    from.setDate(1);
    from.setMonth(from.getMonth() - p.months);
    const lastDay = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate();
    from.setDate(Math.min(to.getDate(), lastDay));
  } else if (p.days) {
    from.setDate(from.getDate() - p.days);
  } else {
    from.setTime(from.getTime() - p.hours * 3600e3);
  }
  return { from: from.toISOString(), to: to.toISOString() };
}

const pad = (n) => String(n).padStart(2, '0');

function toLocalInput(value) {
  if (!value) return '';
  const d = new Date(parseTime(value));
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function rangeLabel(from, to) {
  const f = (v) => (v ? toLocalInput(v).replace('T', ' ') : '…');
  return `${f(from)} – ${f(to)}`;
}

function formatCount(count, sent) {
  return sent > 0 ? `${num(count)} (${((count / sent) * 100).toFixed(2)}%)` : num(count);
}

// Search-as-you-type selector for campaigns or lists.
function ItemPicker({ resource, items, onChange }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const data = await api(`/api/${resource}${qs({
          query: q.trim(), order_by: 'created_at', order: 'desc', per_page: 10, no_body: resource === 'campaigns' ? 'true' : '',
        })}`);
        if (alive) {
          setResults(asRows(data));
          setError('');
        }
      } catch (err) {
        if (alive) {
          setResults([]);
          setError(err.message);
        }
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, open, resource]);

  const chosen = new Set(items.map((i) => i.id));
  const add = (r) => {
    if (!chosen.has(r.id)) onChange([...items, { id: r.id, name: r.name, sent: r.sent || 0 }]);
    setQ('');
  };

  return (
    <div className="picker">
      {items.length ? (
        <div className="picker-chips">
          {items.map((i) => (
            <span key={i.id} className="chip">
              #{i.id}: {i.name}
              <button type="button" className="link" aria-label={`Remove ${i.name}`} onClick={() => onChange(items.filter((x) => x.id !== i.id))}>×</button>
            </span>
          ))}
        </div>
      ) : null}
      <input
        type="search"
        value={q}
        placeholder={resource === 'campaigns' ? 'Search campaigns' : 'Search lists'}
        aria-label={resource === 'campaigns' ? 'Search campaigns' : 'Search lists'}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'Enter') {
            e.preventDefault();
            const first = results.find((r) => !chosen.has(r.id));
            if (first) add(first);
          }
        }}
      />
      {open && (results.length || error) ? (
        <ul className="picker-menu" role="listbox">
          {error ? <li className="error small" style={{ padding: '0.35rem 0.6rem' }}>{error}</li> : null}
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" disabled={chosen.has(r.id)} onMouseDown={(e) => e.preventDefault()} onClick={() => add(r)}>
                #{r.id}: {r.name}
                {r.status ? <span className="muted small"> ({r.status})</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// Loads the names of the items whose IDs are in the URL.
function useSelectedItems(resource, ids) {
  const key = ids.join(',');
  const [items, setItems] = useState([]);
  useEffect(() => {
    let alive = true;
    if (!ids.length) {
      setItems([]);
      return undefined;
    }
    Promise.all(ids.map((id) => api(`/api/${resource}/${id}${resource === 'campaigns' ? '?no_body=true' : ''}`)
      .then((d) => ({ id: d.id, name: d.name, sent: d.sent || 0 }))
      .catch(() => ({ id, name: `#${id}`, sent: 0 }))))
      .then((out) => alive && setItems(out));
    return () => { alive = false; };
  }, [resource, key]);
  return items;
}

// Fetches several analytics types in parallel. specs: [{key, type, unique}].
function useAnalytics(resource, ids, from, to, interval, specs) {
  const fetchKey = ids.length ? `${resource}|${ids.join(',')}|${from}|${to}|${interval}|${specs.map((s) => s.key).join(',')}` : '';
  const [state, setState] = useState({ loading: false, data: {}, errors: {} });
  useEffect(() => {
    if (!fetchKey) {
      setState({ loading: false, data: {}, errors: {} });
      return undefined;
    }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    Promise.allSettled(specs.map((s) => api(`/api/${resource}/analytics/${s.type}${qs({
      id: ids, from, to, interval: s.type === 'links' ? '' : interval, unique: s.unique ? 'true' : '',
    })}`))).then((results) => {
      if (!alive) return;
      const data = {};
      const errors = {};
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') data[specs[i].key] = r.value || [];
        else errors[specs[i].key] = r.reason?.message || 'Error';
      });
      setState({ loading: false, data, errors });
    });
    return () => { alive = false; };
  }, [fetchKey]);
  return state;
}

function ChartBox({
  title, rows, items, idKey, interval, sentPct, extraRows, extraLabel, error,
}) {
  const series = useMemo(() => {
    const groups = groupPoints(rows, idKey);
    const extra = extraRows ? groupPoints(extraRows, idKey) : null;
    const out = items.map((it, n) => {
      const points = groups.get(it.id) || [];
      const total = sumPoints(points);
      const extraTotal = extra ? sumPoints(extra.get(it.id)) : 0;
      return {
        label: `#${it.id}: ${it.name}`,
        color: COLORS[n % COLORS.length],
        points,
        note: `${formatCount(total, sentPct ? it.sent : 0)}${extra ? ` (${extraLabel}: ${num(extraTotal)})` : ''}`,
      };
    });
    if (extra) {
      items.forEach((it, n) => {
        out.push({
          label: `#${it.id}: ${it.name}: ${extraLabel}`,
          color: COLORS[n % COLORS.length],
          dashed: true,
          points: extra.get(it.id) || [],
        });
      });
    }
    return out;
  }, [rows, extraRows, items, idKey, sentPct, extraLabel]);

  const total = (rows || []).reduce((a, r) => a + (Number(r.count) || 0), 0);
  const extraTotal = (extraRows || []).reduce((a, r) => a + (Number(r.count) || 0), 0);
  const slices = items.map((it, n) => {
    const value = sumPoints(series[n].points);
    return {
      label: series[n].label, color: series[n].color, value, note: formatCount(value, sentPct ? it.sent : 0),
    };
  });

  return (
    <div className="box">
      <div className="chart-box-head">
        <h3>{title}</h3>
        {total > 0 ? <span className="muted">({num(total)})</span> : null}
      </div>
      <Notice error={error} />
      {!error && (total > 0 || extraTotal > 0) ? (
        <div className="chart-with-donut">
          <LineChart series={series} interval={interval} />
          <DonutChart slices={slices} />
        </div>
      ) : !error ? <p className="muted">No data for this period.</p> : null}
    </div>
  );
}

function StatsView({
  resource, ids, items, from, to, interval, unique,
}) {
  const { can, config } = useSession();
  const isLists = resource === 'lists';
  const canCampaignCharts = !isLists || (can('campaigns:get', 'campaigns:get_all') && can('campaigns:get_analytics'));
  const showUnique = unique && Boolean(config?.privacy?.individual_tracking) && canCampaignCharts;

  const specs = useMemo(() => {
    const s = [];
    if (isLists) {
      s.push({ key: 'subscriptions', type: 'subscriptions' }, { key: 'unsubscriptions', type: 'unsubscriptions' });
    }
    if (canCampaignCharts) {
      s.push({ key: 'views', type: 'views' });
      if (showUnique) s.push({ key: 'unique_views', type: 'views', unique: true });
      s.push({ key: 'clicks', type: 'clicks' });
      if (showUnique) s.push({ key: 'unique_clicks', type: 'clicks', unique: true });
      s.push({ key: 'bounces', type: 'bounces' }, { key: 'links', type: 'links' });
    }
    return s;
  }, [isLists, canCampaignCharts, showUnique]);

  const state = useAnalytics(resource, ids, from, to, interval, specs);
  const idKey = isLists ? 'list_id' : 'campaign_id';
  const box = (key, title, extra = {}) => (
    <ChartBox
      key={key}
      title={title}
      rows={state.data[key]}
      items={items}
      idKey={idKey}
      interval={interval}
      error={state.errors[key]}
      {...extra}
    />
  );

  if (state.loading && !Object.keys(state.data).length) return <p className="muted">Loading.</p>;
  return (
    <div className="stack">
      {isLists ? box('subscriptions', 'Subscriptions', {
        extraRows: state.data.unsubscriptions, extraLabel: 'Unsubscribed', error: state.errors.subscriptions || state.errors.unsubscriptions,
      }) : null}
      {canCampaignCharts ? (
        <>
          {box('views', 'Views')}
          {showUnique ? box('unique_views', 'Views (unique)', { sentPct: !isLists }) : null}
          {box('clicks', 'Clicks')}
          {showUnique ? box('unique_clicks', 'Clicks (unique)', { sentPct: !isLists }) : null}
          {box('bounces', 'Bounces', { sentPct: !isLists })}
          <div className="box">
            <h3 style={{ marginTop: 0 }}>Links</h3>
            <Notice error={state.errors.links} />
            {!state.errors.links ? <LinksTable links={state.data.links} /> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

function ActivityView({
  ids, from, to, subscriberId, page, onParams,
}) {
  const { config } = useSession();
  const path = ids.length ? `/api/campaigns/analytics/activity${qs({
    id: ids, from, to, subscriber_id: subscriberId, page, per_page: ACTIVITY_PER_PAGE,
  })}` : null;
  const state = useLoad(path);
  const rows = asRows(state.data);
  const total = state.data?.total || 0;

  const subscriberColumns = [
    {
      key: 'email',
      label: 'Subscriber',
      render: (r) => (
        <div>
          <button type="button" className="link" onClick={() => onParams({ subscriber_id: r.id, page: '' })}>{r.email}</button>
          {r.name ? <div className="muted small">{r.name}</div> : null}
        </div>
      ),
    },
    { key: 'views', label: 'Views', className: 'num', render: (r) => num(r.views) },
    { key: 'clicks', label: 'Clicks', className: 'num', render: (r) => num(r.clicks) },
    { key: 'last_activity', label: 'Last activity', render: (r) => formatDate(r.last_activity) },
    {
      key: 'actions', label: '', className: 'actions', render: (r) => <Link to={`/admin/subscribers/${r.id}`}>Subscriber</Link>,
    },
  ];
  const eventColumns = [
    { key: 'type', label: 'Activity', render: (e) => (e.type === 'click' || e.type === 'clicks' ? 'Click' : e.type === 'view' || e.type === 'views' ? 'View' : e.type) },
    {
      key: 'campaign',
      label: 'Campaign',
      render: (e) => (
        <div>
          <Link to={`/admin/campaigns/${e.campaign_id}`}>{e.campaign}</Link>
          {e.campaign_subject ? <div className="muted small">{e.campaign_subject}</div> : null}
        </div>
      ),
    },
    {
      key: 'url',
      label: 'URL',
      className: 'link-url',
      render: (e) => (e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.url}</a> : '—'),
    },
    { key: 'created_at', label: 'Date', render: (e) => formatDate(e.created_at) },
  ];

  return (
    <div className="stack">
      {!config?.privacy?.individual_tracking ? (
        <Notice>Individual subscriber tracking is disabled. Activity per subscriber is not recorded.</Notice>
      ) : null}
      {subscriberId ? (
        <div className="row">
          <button type="button" className="secondary small" onClick={() => onParams({ subscriber_id: '', page: '' })}>Back</button>
          <span>Activity of <Link to={`/admin/subscribers/${subscriberId}`}>subscriber #{subscriberId}</Link></span>
        </div>
      ) : null}
      <div className="box">
        <h3 style={{ marginTop: 0 }}>Activity</h3>
        <Loading state={state} />
        {state.data ? (
          <Table
            rows={rows}
            columns={subscriberId ? eventColumns : subscriberColumns}
            rowKey={subscriberId ? (e) => `${e.campaign_id}-${e.type}-${e.created_at}-${e.url}` : undefined}
            empty="No activity for this period."
          />
        ) : null}
        <Pager page={page} perPage={ACTIVITY_PER_PAGE} total={total} onPage={(p) => onParams({ page: p > 1 ? p : '' })} />
      </div>
    </div>
  );
}

function AnalyticsPage({ resource }) {
  const { can, config } = useSession();
  const [params, setParams] = useSearchParams();
  const [defaults] = useState(() => ({ from: isoDaysAgo(30), to: nowISO() }));
  const ids = params.getAll('id').map(Number).filter((n) => n > 0);
  const from = params.get('from') || defaults.from;
  const to = params.get('to') || defaults.to;
  const interval = params.get('interval') || 'day';
  const unique = params.get('unique') === 'true';
  const canActivity = resource === 'campaigns' && can('subscribers:get', 'subscribers:get_all');
  const tab = canActivity && params.get('tab') === 'activity' ? 'activity' : 'stats';
  const subscriberId = params.get('subscriber_id') || '';
  const page = Number(params.get('page')) || 1;

  const selected = useSelectedItems(resource, ids);
  const [draft, setDraft] = useState({
    items: [], from, to, interval, unique,
  });

  useEffect(() => setDraft((d) => ({ ...d, items: selected })), [selected]);
  useEffect(() => setDraft((d) => ({
    ...d, from, to, interval, unique,
  })), [from, to, interval, unique]);

  function apply(next) {
    const d = { ...draft, ...next };
    const p = new URLSearchParams();
    d.items.forEach((i) => p.append('id', i.id));
    if (d.from) p.set('from', d.from);
    if (d.to) p.set('to', d.to);
    if (d.interval && d.interval !== 'day') p.set('interval', d.interval);
    if (d.unique) p.set('unique', 'true');
    if (tab === 'activity') p.set('tab', 'activity');
    setParams(p);
  }

  function onParams(changes) {
    const p = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) p.delete(k);
      else p.set(k, v);
    });
    setParams(p);
  }

  const idsKey = ids.join(',');
  const appliedItems = useMemo(
    () => idsKey.split(',').filter(Boolean).map(Number)
      .map((id) => selected.find((s) => s.id === id) || { id, name: `#${id}`, sent: 0 }),
    [idsKey, selected],
  );
  const canCampaignCharts = resource === 'campaigns' || (can('campaigns:get', 'campaigns:get_all') && can('campaigns:get_analytics'));

  return (
    <>
      <PageHead title={resource === 'lists' ? 'List analytics' : 'Campaign analytics'}>
        <Link to={resource === 'lists' ? '/admin/lists' : '/admin/campaigns'}>{resource === 'lists' ? 'All lists' : 'All campaigns'}</Link>
      </PageHead>

      <form className="box" onSubmit={(e) => { e.preventDefault(); apply({}); }}>
        <div className="analytics-form">
          <Field label={resource === 'lists' ? 'Lists' : 'Campaigns'}>
            <ItemPicker resource={resource} items={draft.items} onChange={(items) => setDraft((d) => ({ ...d, items }))} />
          </Field>
          <div className="field">
            <span>Range <span className="muted small">{rangeLabel(draft.from, draft.to)}</span></span>
            <div className="range-presets">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="secondary small"
                  onClick={() => {
                    const r = presetRange(p);
                    if (draft.items.length) apply(r);
                    else setDraft((d) => ({ ...d, ...r }));
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="dates">
              <label className="small">From
                <input type="datetime-local" value={toLocalInput(draft.from)} onChange={(e) => setDraft((d) => ({ ...d, from: fromLocalInput(e.target.value) }))} required />
              </label>
              <label className="small">To
                <input type="datetime-local" value={toLocalInput(draft.to)} min={toLocalInput(draft.from)} onChange={(e) => setDraft((d) => ({ ...d, to: fromLocalInput(e.target.value) }))} required />
              </label>
            </div>
            {config?.privacy?.disable_tracking ? (
              <p className="small" style={{ color: 'var(--warn)' }}>E-mail tracking is globally disabled. No new views or clicks are being recorded.</p>
            ) : null}
            {tab !== 'activity' && canCampaignCharts && config?.privacy?.individual_tracking ? (
              <Check label="Show unique counts" checked={draft.unique} onChange={(v) => setDraft((d) => ({ ...d, unique: v }))} />
            ) : null}
          </div>
          <div>
            {tab !== 'activity' ? (
              <Field label="Interval">
                <select value={draft.interval} onChange={(e) => setDraft((d) => ({ ...d, interval: e.target.value }))}>
                  <option value="day">Day</option>
                  <option value="hour">Hour</option>
                  <option value="week">Week</option>
                  <option value="month">Month</option>
                </select>
              </Field>
            ) : null}
            <button type="submit" disabled={!draft.items.length || !draft.from || !draft.to}>View</button>
          </div>
        </div>
      </form>

      {ids.length ? (
        <div style={{ marginTop: '1rem' }}>
          {canActivity ? (
            <Tabs
              tabs={[{ id: 'stats', label: 'Stats' }, { id: 'activity', label: 'Activity' }]}
              active={tab}
              onChange={(t) => onParams({ tab: t === 'activity' ? 'activity' : '', subscriber_id: '', page: '' })}
            />
          ) : null}
          {tab === 'activity' ? (
            <ActivityView ids={ids} from={from} to={to} subscriberId={subscriberId} page={page} onParams={onParams} />
          ) : (
            <StatsView resource={resource} ids={ids} items={appliedItems} from={from} to={to} interval={interval} unique={unique} />
          )}
        </div>
      ) : (
        <p className="muted" style={{ marginTop: '1rem' }}>
          Select one or more {resource === 'lists' ? 'lists' : 'campaigns'} and a date range, then click View.
        </p>
      )}
    </>
  );
}

export function ListAnalytics() {
  return <AnalyticsPage resource="lists" />;
}

export function CampaignAnalytics() {
  return <AnalyticsPage resource="campaigns" />;
}
