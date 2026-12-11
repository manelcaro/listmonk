import { useMemo, useState } from 'react';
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

function niceStep(raw) {
  if (raw <= 1) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return m * p;
}

// Multi-series line chart. series: [{label, color, points: [{t, y}], dashed, note}].
// area paints a fill under each line, as on the dashboard.
export function LineChart({ series, interval = 'day', height = 220, legend = true, area = false, empty = t('analytics.noData') }) {
  const { xs, rows } = useMemo(() => alignSeries(series, interval), [series, interval]);
  const [hover, setHover] = useState(null);

  if (!xs.length) return <p className="text-muted-foreground">{empty}</p>;

  const W = 640;
  const H = height;
  const L = 46;
  const R = 14;
  const T = 12;
  const B = 26;
  const top = Math.max(1, ...rows.flat());
  const step = niceStep(top / 4);
  const max = step * Math.ceil(top / step);
  const ticks = [];
  for (let v = 0; v <= max; v += step) ticks.push(v);

  const n = xs.length;
  const span = W - L - R;
  const x = (i) => (n === 1 ? L + span / 2 : L + (i * span) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const labelCount = Math.min(6, n);
  const labelIdx = labelCount === 1 ? [0] : Array.from({ length: labelCount }, (_, k) => Math.round((k * (n - 1)) / (labelCount - 1)));
  const slot = n === 1 ? span : span / (n - 1);

  return (
    <div className="mt-2 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full [&_svg]:overflow-visible [&_svg_text]:fill-muted-foreground [&_.grid-line]:stroke-border [&_.hover-line]:stroke-[#9aa6b4]">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.label).join(', ')} onMouseLeave={() => setHover(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line className="stroke-border" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
              <text x={L - 6} y={y(v) + 4} textAnchor="end">{num(v)}</text>
            </g>
          ))}
          {labelIdx.map((i) => (
            <text key={i} x={x(i)} y={H - 6} textAnchor={n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
              {formatBucket(xs[i], interval)}
            </text>
          ))}
          {hover !== null ? <line className="stroke-[#9aa6b4]" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} /> : null}
          {rows.map((ys, si) => {
            const s = series[si];
            const color = s.color || COLORS[si % COLORS.length];
            const d = ys.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
            const floor = y(0).toFixed(1);
            const areaD = `${d} L${x(n - 1).toFixed(1)},${floor} L${x(0).toFixed(1)},${floor} Z`;
            return (
              <g key={si}>
                {n > 1 && area && !s.dashed ? <path d={areaD} fill={color} fillOpacity="0.15" stroke="none" /> : null}
                {n > 1 ? <path d={d} fill="none" stroke={color} strokeWidth="2" strokeDasharray={s.dashed ? '6 4' : undefined} /> : null}
                {(n === 1 || hover !== null) ? (
                  <circle cx={x(hover ?? 0)} cy={y(ys[hover ?? 0])} r="3.5" fill={color} />
                ) : null}
              </g>
            );
          })}
          {xs.map((ms, i) => (
            <rect
              key={ms}
              x={x(i) - slot / 2}
              y={T}
              width={slot}
              height={H - T - B}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
        {hover !== null ? (
          <div className={`pointer-events-none absolute top-0 z-[2] whitespace-nowrap rounded border border-border bg-card px-2 py-1 text-sm shadow-md ${x(hover) > W / 2 ? '-translate-x-full' : 'ml-2'}`} style={{ left: `${(x(hover) / W) * 100}%` }}>
            <strong>{formatBucket(xs[hover], interval)}</strong>
            {rows.map((ys, si) => (
              <div key={si}>
                <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: series[si].color || COLORS[si % COLORS.length] }} />
                {series[si].label}: {num(ys[hover])}
              </div>
            ))}
          </div>
        ) : null}
      </div>
      {legend ? (
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {series.map((s, si) => (
            <span key={si}>
              <span className={`mr-1 inline-block h-2.5 w-2.5 align-middle ${s.dashed ? 'h-0 w-3.5 rounded-none border-t-2 border-dashed bg-transparent' : 'rounded-sm'}`} style={{ background: s.dashed ? 'transparent' : (s.color || COLORS[si % COLORS.length]), borderColor: s.color || COLORS[si % COLORS.length] }} />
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
  if (!total) return null;

  const R = 50;
  const W = 18;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const arcs = slices.map((s, i) => {
    const len = ((s.value || 0) / total) * C;
    const arc = { ...s, i, len, offset };
    offset += len;
    return arc;
  });
  const active = hover !== null ? slices[hover] : null;

  return (
    <div className="text-center [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-[180px] [&_.donut-value]:fill-foreground [&_.donut-value]:font-semibold [&_.donut-label]:fill-muted-foreground">
      <svg viewBox="0 0 140 140" role="img" aria-label={slices.map((s) => `${s.label}: ${s.note ?? num(s.value)}`).join(', ')} onMouseLeave={() => setHover(null)}>
        <g transform="rotate(-90 70 70)">
          {arcs.map((a) => (a.len > 0 ? (
            <circle
              key={a.i}
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={a.color || COLORS[a.i % COLORS.length]}
              strokeWidth={hover === a.i ? W + 6 : W}
              strokeDasharray={`${a.len} ${C - a.len}`}
              strokeDashoffset={-a.offset}
              onMouseEnter={() => setHover(a.i)}
            />
          ) : null))}
        </g>
        <text x="70" y="68" textAnchor="middle" className="donut-value">{active ? (active.note ?? num(active.value)) : num(total)}</text>
        <text x="70" y="84" textAnchor="middle" className="donut-label">{active ? ts('analytics.chartPctTotal', { pct: (((active.value || 0) / total) * 100).toFixed(1) }) : t('analytics.chartTotal')}</text>
      </svg>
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
