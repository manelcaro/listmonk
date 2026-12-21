import { useMemo, useState } from 'react';
import {
  Area, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { locale, t, ts } from '../../i18n.js';

export const COLORS = ['#0055d4', '#ffb50d', '#41ac9c', '#ee7d5b', '#7fc7bc', '#3a82d6', '#688ed9', '#ffc43d'];

const STEP = { hour: 3600e3, day: 86400e3, week: 7 * 86400e3 };
const MAX_BUCKETS = 1500;

export const num = (n) => Number(n || 0).toLocaleString(locale);

// Date-only strings ("2026-12-01") are local calendar days, not UTC midnight.
export function parseTime(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  return new Date(value).getTime();
}

// Converts API rows ({timestamp|date, count}) to chart points.
export function toPoints(rows, timeKey = 'timestamp') {
  return (rows || []).map((r) => ({ t: parseTime(r[timeKey]), y: Number(r.count) || 0 })).filter((p) => Number.isFinite(p.t));
}

// Splits analytics rows into one point list per item ID.
export function groupPoints(rows, idKey) {
  const out = new Map();
  (rows || []).forEach((r) => {
    const id = r[idKey];
    if (!out.has(id)) out.set(id, []);
    out.get(id).push({ t: parseTime(r.timestamp), y: Number(r.count) || 0 });
  });
  return out;
}

export function sumPoints(points) {
  return (points || []).reduce((acc, p) => acc + p.y, 0);
}

// DATE_TRUNC('month') returns the 1st at midnight in the server time zone. Three days later is
// inside the same month in every browser time zone.
function monthKey(ms) {
  const d = new Date(ms + 3 * 86400e3);
  return d.getFullYear() * 12 + d.getMonth();
}

// The API only returns buckets with data. This places every series on one evenly spaced axis
// and fills the missing buckets with zero.
function alignSeries(series, interval) {
  const all = series.flatMap((s) => s.points.map((p) => p.t));
  if (!all.length) return { xs: [], rows: series.map(() => []) };
  const start = Math.min(...all);
  const end = Math.max(...all);

  let indexOf;
  let timeAt;
  if (interval === 'month') {
    const m0 = monthKey(start);
    const base = new Date(start + 3 * 86400e3);
    indexOf = (ms) => monthKey(ms) - m0;
    timeAt = (i) => new Date(base.getFullYear(), base.getMonth() + i, 1).getTime();
  } else {
    const step = STEP[interval] || STEP.day;
    indexOf = (ms) => Math.round((ms - start) / step);
    timeAt = (i) => start + i * step;
  }
  let n = indexOf(end) + 1;
  if (n > MAX_BUCKETS) {
    const xs = [...new Set(all)].sort((a, b) => a - b);
    const pos = new Map(xs.map((ms, i) => [ms, i]));
    indexOf = (ms) => pos.get(ms);
    timeAt = (i) => xs[i];
    n = xs.length;
  }

  const xs = Array.from({ length: n }, (_, i) => timeAt(i));
  const rows = series.map((s) => {
    const ys = new Array(n).fill(0);
    s.points.forEach((p) => {
      const i = indexOf(p.t);
      if (i >= 0 && i < n) ys[i] += p.y;
    });
    return ys;
  });
  return { xs, rows };
}

export function formatBucket(ms, interval) {
  const d = new Date(ms);
  if (interval === 'hour') return d.toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (interval === 'month') return d.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
  return d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

const AXIS_TICK = { fill: 'var(--muted-foreground)', fontSize: 12 };
const GRID_STROKE = 'var(--border)';

function seriesColor(series, index) {
  return series.color || COLORS[index % COLORS.length];
}

function ChartTooltip({ active, payload, label, interval }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded border border-border bg-card px-2 py-1 text-sm text-foreground">
      <strong>{formatBucket(label, interval)}</strong>
      {payload.map((item) => (
        <div key={item.dataKey}>
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: item.color }} />
          {item.name}: {num(item.value)}
        </div>
      ))}
    </div>
  );
}

function DonutTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const slice = payload[0].payload;
  return (
    <div className="rounded border border-border bg-card px-2 py-1 text-sm text-foreground">
      {slice.label}: {slice.note ?? num(slice.value)}
    </div>
  );
}

// Multi-series line chart. series: [{label, color, points: [{t, y}], dashed, note}].
// area paints a fill under each line, as on the dashboard.
export function LineChart({ series, interval = 'day', height = 220, legend = true, area = false, empty = t('analytics.noData') }) {
  const { xs, rows } = useMemo(() => alignSeries(series, interval), [series, interval]);
  const data = useMemo(() => xs.map((ms, i) => {
    const row = { t: ms };
    rows.forEach((ys, si) => { row[`s${si}`] = ys[i]; });
    return row;
  }), [xs, rows]);

  if (!xs.length) return <p className="text-muted-foreground">{empty}</p>;

  const showDots = xs.length === 1;

  return (
    <div className="mt-2">
      <div role="img" aria-label={series.map((s) => s.label).join(', ')} style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 14, left: 0, bottom: 4 }}>
            <CartesianGrid stroke={GRID_STROKE} vertical={false} />
            <XAxis
              dataKey="t"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: GRID_STROKE }}
              tickFormatter={(value) => formatBucket(value, interval)}
              minTickGap={24}
            />
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={num}
              width="auto"
              allowDecimals={false}
            />
            <Tooltip
              content={(props) => <ChartTooltip {...props} interval={interval} />}
              cursor={{ stroke: 'var(--muted-foreground)' }}
            />
            {series.map((s, si) => {
              const color = seriesColor(s, si);
              const key = `s${si}`;
              if (area && !s.dashed) {
                return (
                  <Area
                    key={key}
                    type="linear"
                    dataKey={key}
                    name={s.label}
                    stroke={color}
                    fill={color}
                    fillOpacity={0.15}
                    strokeWidth={2}
                    dot={showDots}
                    activeDot={{ r: 3.5, fill: color }}
                    isAnimationActive={false}
                  />
                );
              }
              return (
                <Line
                  key={key}
                  type="linear"
                  dataKey={key}
                  name={s.label}
                  stroke={color}
                  strokeWidth={2}
                  strokeDasharray={s.dashed ? '6 4' : undefined}
                  dot={showDots}
                  activeDot={{ r: 3.5, fill: color }}
                  isAnimationActive={false}
                />
              );
            })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {legend ? (
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {series.map((s, si) => (
            <span key={si}>
              <span className={`mr-1 inline-block h-2.5 w-2.5 align-middle ${s.dashed ? 'h-0 w-3.5 rounded-none border-t-2 border-dashed bg-transparent' : 'rounded-sm'}`} style={{ background: s.dashed ? 'transparent' : seriesColor(s, si), borderColor: seriesColor(s, si) }} />
              {s.label}: <strong>{s.note ?? num(sumPoints(s.points))}</strong>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// Share of each item in a total. slices: [{label, value, color, note}].
export function DonutChart({ slices }) {
  const [hover, setHover] = useState(null);
  const total = slices.reduce((a, s) => a + (s.value || 0), 0);
  const data = slices
    .map((s, i) => ({ ...s, color: s.color || COLORS[i % COLORS.length] }))
    .filter((s) => (s.value || 0) > 0);
  if (!total) return null;

  const active = hover !== null ? data[hover] : null;

  return (
    <div className="text-center">
      <div
        className="relative mx-auto h-[140px] w-[140px]"
        role="img"
        aria-label={slices.map((s) => `${s.label}: ${s.note ?? num(s.value)}`).join(', ')}
        onMouseLeave={() => setHover(null)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={41}
              outerRadius={59}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              isAnimationActive={false}
              onMouseEnter={(_, index) => setHover(index)}
            >
              {data.map((slice) => (
                <Cell key={slice.label} fill={slice.color} />
              ))}
            </Pie>
            <Tooltip content={DonutTooltip} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div className="text-sm font-semibold text-foreground">{active ? (active.note ?? num(active.value)) : num(total)}</div>
          <div className="text-sm text-muted-foreground">
            {active ? ts('analytics.chartPctTotal', { pct: (((active.value || 0) / total) * 100).toFixed(1) }) : t('analytics.chartTotal')}
          </div>
        </div>
      </div>
      {active ? <div className="break-words text-sm text-muted-foreground">{active.label}</div> : null}
    </div>
  );
}

// Link click counts as a table with a proportional bar.
export function LinksTable({ links }) {
  const rows = links || [];
  if (!rows.length) return <p className="text-muted-foreground">{t('analytics.chartNoLinks')}</p>;
  const max = Math.max(1, ...rows.map((l) => l.count));
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-card">
      <table>
        <thead>
          <tr>
            <th>{t('globals.terms.url')}</th>
            <th className="text-right">{t('globals.terms.clicks')}</th>
            <th className="w-[30%]" />
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.url}>
              <td className="max-w-xl break-words"><a href={l.url} target="_blank" rel="noopener noreferrer">{l.url}</a></td>
              <td className="text-right">{num(l.count)}</td>
              <td className="w-[30%]"><span className="mt-2 block h-2 min-w-0.5 rounded-full bg-primary" style={{ width: `${(l.count / max) * 100}%` }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function isoDaysAgo(days) {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setTime(d.getTime() - days * 86400e3);
  return d.toISOString();
}

export function nowISO() {
  const d = new Date();
  d.setSeconds(0, 0);
  return d.toISOString();
}

// YYYY-MM-DD for links that open an analytics page.
export function dayISO(date) {
  const d = new Date(date);
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
