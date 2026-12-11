import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, asRows, qs } from '../api.js';
import {
  Check, Field, Loading, Notice, PageHead, Pager, Table, Tabs, formatDate, useLoad, Button } from '../ui.jsx';
import { t, tc, ts } from '../i18n.js';
import { useSession } from './session.jsx';
import {
  COLORS, DonutChart, LineChart, LinksTable, groupPoints, isoDaysAgo, nowISO, num, parseTime, sumPoints,
} from './lists/charts.jsx';

const ACTIVITY_PER_PAGE = 20;
// A function, so the labels are translated at render time and not when the module loads.
const presets = () => [
  { label: t('analytics.preset24Hours'), hours: 24 },
  { label: t('analytics.preset7Days'), days: 7 },
  { label: t('analytics.preset30Days'), days: 30 },
  { label: t('analytics.preset6Months'), months: 6 },
  { label: t('analytics.preset12Months'), months: 12 },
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
    const timer = setTimeout(async () => {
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
      clearTimeout(timer);
    };
  }, [q, open, resource]);

  const chosen = new Set(items.map((i) => i.id));
  const add = (r) => {
    if (!chosen.has(r.id)) onChange([...items, { id: r.id, name: r.name, sent: r.sent || 0 }]);
    setQ('');
  };

  return (
    <div className="relative">
      {items.length ? (
        <div className="mb-1 flex flex-wrap gap-1">
          {items.map((i) => (
            <span key={i.id} className="inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm">
              #{i.id}: {i.name}
              <Button type="button" aria-label={ts('globals.buttons.removeNamed', { name: i.name })} variant="link" onClick={() => onChange(items.filter((x) => x.id !== i.id))}>×</Button>
            </span>
          ))}
        </div>
      ) : null}
      <input 
        type="search"
        value={q}
        placeholder={resource === 'campaigns' ? t('analytics.searchCampaigns') : t('lists.searchLists')}
        aria-label={resource === 'campaigns' ? t('analytics.searchCampaigns') : t('lists.searchLists')}
        className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => { setQ(e.target.value); setOpen(true); }}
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
        <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-72 list-none overflow-y-auto rounded-md border border-border bg-card py-1 shadow-md" role="listbox">
          {error ? <li className="border-destructive bg-red-50 text-destructive text-sm" style={{ padding: '0.35rem 0.6rem' }}>{error}</li> : null}
          {results.map((r) => (
            <li key={r.id}>
              <Button type="button" disabled={chosen.has(r.id)} variant="default" onMouseDown={(e) => e.preventDefault()} onClick={() => add(r)}>
                #{r.id}: {r.name}
                {r.status ? <span className="text-muted-foreground text-sm"> ({r.status})</span> : null}
              </Button>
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
        else errors[specs[i].key] = r.reason?.message || t('globals.terms.error');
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
    <div className="rounded-md border border-border bg-card p-4">
      <div className="flex items-baseline gap-2 [&_h3]:m-0">
        <h3>{title}</h3>
        {total > 0 ? <span className="text-muted-foreground">({num(total)})</span> : null}
      </div>
      <Notice error={error} />
      {!error && (total > 0 || extraTotal > 0) ? (
        <div className="grid items-center gap-4 md:grid-cols-[1fr_180px]">
          <LineChart series={series} interval={interval} />
          <DonutChart slices={slices} />
        </div>
      ) : !error ? <p className="text-muted-foreground">{t('analytics.noData')}</p> : null}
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

  if (state.loading && !Object.keys(state.data).length) return <p className="text-muted-foreground">{t('globals.messages.loading')}</p>;
  return (
    <div className="flex flex-col gap-4">
      {isLists ? box('subscriptions', tc('globals.terms.subscriptions', 2), {
        extraRows: state.data.unsubscriptions, extraLabel: t('globals.terms.unsubscribed'), error: state.errors.subscriptions || state.errors.unsubscriptions,
      }) : null}
      {canCampaignCharts ? (
        <>
          {box('views', t('globals.terms.views'))}
          {showUnique ? box('unique_views', t('analytics.viewsUnique'), { sentPct: !isLists }) : null}
          {box('clicks', t('globals.terms.clicks'))}
          {showUnique ? box('unique_clicks', t('analytics.clicksUnique'), { sentPct: !isLists }) : null}
          {box('bounces', t('globals.terms.bounces'), { sentPct: !isLists })}
          <div className="rounded-md border border-border bg-card p-4">
            <h3 style={{ marginTop: 0 }}>{t('globals.terms.links')}</h3>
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
      label: t('globals.terms.subscriber'),
      render: (r) => (
        <div>
          <Button type="button" variant="link" onClick={() => onParams({ subscriber_id: r.id, page: '' })}>{r.email}</Button>
          {r.name ? <div className="text-muted-foreground text-sm">{r.name}</div> : null}
        </div>
      ),
    },
    { key: 'views', label: t('globals.terms.views'), className: 'text-right', render: (r) => num(r.views) },
    { key: 'clicks', label: t('globals.terms.clicks'), className: 'text-right', render: (r) => num(r.clicks) },
    { key: 'last_activity', label: t('analytics.lastActivity'), render: (r) => formatDate(r.last_activity) },
    {
      key: 'actions', label: '', className: 'text-right whitespace-nowrap', render: (r) => <Link to={`/admin/subscribers/${r.id}`}>{t('globals.terms.subscriber')}</Link>,
    },
  ];
  const eventColumns = [
    { key: 'type', label: t('globals.terms.activity'), render: (e) => (e.type === 'click' || e.type === 'clicks' ? t('analytics.eventClick') : e.type === 'view' || e.type === 'views' ? t('globals.buttons.view') : e.type) },
    {
      key: 'campaign',
      label: t('globals.terms.campaign'),
      render: (e) => (
        <div>
          <Link to={`/admin/campaigns/${e.campaign_id}`}>{e.campaign}</Link>
          {e.campaign_subject ? <div className="text-muted-foreground text-sm">{e.campaign_subject}</div> : null}
        </div>
      ),
    },
    {
      key: 'url',
      label: t('globals.terms.url'),
      className: 'max-w-xl break-words',
      render: (e) => (e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.url}</a> : '—'),
    },
    { key: 'created_at', label: t('analytics.date'), render: (e) => formatDate(e.created_at) },
  ];

  return (
    <div className="flex flex-col gap-4">
      {!config?.privacy?.individual_tracking ? (
        <Notice>{t('analytics.individualTrackingDisabled')}</Notice>
      ) : null}
      {subscriberId ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => onParams({ subscriber_id: '', page: '' })}>{t('globals.buttons.back')}</Button>
          <span>{t('analytics.activityOf')} <Link to={`/admin/subscribers/${subscriberId}`}>{ts('analytics.subscriberId', { id: subscriberId })}</Link></span>
        </div>
      ) : null}
      <div className="rounded-md border border-border bg-card p-4">
        <h3 style={{ marginTop: 0 }}>{t('globals.terms.activity')}</h3>
        <Loading state={state} />
        {state.data ? (
          <Table
            rows={rows}
            columns={subscriberId ? eventColumns : subscriberColumns}
            rowKey={subscriberId ? (e) => `${e.campaign_id}-${e.type}-${e.created_at}-${e.url}` : undefined}
            empty={t('analytics.noActivity')}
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
      <PageHead title={resource === 'lists' ? t('analytics.listAnalytics') : t('analytics.campaignAnalytics')}>
        <Link to={resource === 'lists' ? '/admin/lists' : '/admin/campaigns'}>{resource === 'lists' ? t('menu.allLists') : t('menu.allCampaigns')}</Link>
      </PageHead>

      <form className="rounded-md border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); apply({}); }}>
        <div className="grid items-start gap-4 lg:grid-cols-[2fr_2fr_1fr]">
          <Field label={resource === 'lists' ? t('globals.terms.lists') : t('globals.terms.campaigns')}>
            <ItemPicker resource={resource} items={draft.items} onChange={(items) => setDraft((d) => ({ ...d, items }))} />
          </Field>
          <div className="my-2 flex flex-col gap-1.5">
            <span>{t('globals.terms.range')} <span className="text-muted-foreground text-sm">{rangeLabel(draft.from, draft.to)}</span></span>
            <div className="mb-1 flex flex-wrap gap-1">
              {presets().map((p) => (
                <Button key={p.label} type="button" variant="outline" size="sm" onClick={() => {
                    const r = presetRange(p);
                    if (draft.items.length) apply(r);
                    else setDraft((d) => ({ ...d, ...r }));
                  }}
                >
                  {p.label}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm">{t('globals.fields.fromDate')}
                <input type="datetime-local" value={toLocalInput(draft.from)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setDraft((d) => ({ ...d, from: fromLocalInput(e.target.value) }))} required />
              </label>
              <label className="text-sm">{t('globals.fields.toDate')}
                <input type="datetime-local" value={toLocalInput(draft.to)} min={toLocalInput(draft.from)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setDraft((d) => ({ ...d, to: fromLocalInput(e.target.value) }))} required />
              </label>
            </div>
            {config?.privacy?.disable_tracking ? (
              <p className="text-sm" style={{ color: 'var(--warn)' }}>{t('analytics.trackingDisabled')}</p>
            ) : null}
            {tab !== 'activity' && canCampaignCharts && config?.privacy?.individual_tracking ? (
              <Check label={t('analytics.showUnique')} checked={draft.unique} onChange={(v) => setDraft((d) => ({ ...d, unique: v }))} />
            ) : null}
          </div>
          <div>
            {tab !== 'activity' ? (
              <Field label={t('globals.fields.interval')}>
                <select value={draft.interval} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setDraft((d) => ({ ...d, interval: e.target.value }))}>
                  <option value="day">{tc('globals.terms.day', 1)}</option>
                  <option value="hour">{tc('globals.terms.hour', 1)}</option>
                  <option value="week">{tc('globals.terms.week', 1)}</option>
                  <option value="month">{tc('globals.terms.month', 1)}</option>
                </select>
              </Field>
            ) : null}
            <Button type="submit" disabled={!draft.items.length || !draft.from || !draft.to} variant="default">{t('globals.buttons.view')}</Button>
          </div>
        </div>
      </form>

      {ids.length ? (
        <div style={{ marginTop: '1rem' }}>
          {canActivity ? (
            <Tabs
              tabs={[{ id: 'stats', label: t('globals.terms.stats') }, { id: 'activity', label: t('globals.terms.activity') }]}
              active={tab}
              onChange={(id) => onParams({ tab: id === 'activity' ? 'activity' : '', subscriber_id: '', page: '' })}
            />
          ) : null}
          {tab === 'activity' ? (
            <ActivityView ids={ids} from={from} to={to} subscriberId={subscriberId} page={page} onParams={onParams} />
          ) : (
            <StatsView resource={resource} ids={ids} items={appliedItems} from={from} to={to} interval={interval} unique={unique} />
          )}
        </div>
      ) : (
        <p className="text-muted-foreground" style={{ marginTop: '1rem' }}>
          {resource === 'lists' ? t('analytics.selectLists') : t('analytics.selectCampaigns')}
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
