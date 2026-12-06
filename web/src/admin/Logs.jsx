import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Loading, PageHead, useLoad } from '../ui.jsx';
import './settings.css';

const POLL_INTERVAL = 10000;

// 2021/05/01 00:00:00.000000 init.go:99: reading config: config.toml
const reLine = /^([0-9\s:/]+\.[0-9]{6}) (.+?\.go:[0-9]+|\*):\s(.+)$/;

function splitLine(l) {
  const m = reLine.exec(l);
  if (!m) return { ts: '', file: '', message: l };
  return { ts: m[1], file: m[2], message: m[3] };
}

export function Logs() {
  const state = useLoad('/api/logs');
  const [auto, setAuto] = useState(true);
  const [filter, setFilter] = useState('');
  const box = useRef(null);
  const { reload } = state;

  useEffect(() => {
    if (!auto) return undefined;
    const t = setInterval(reload, POLL_INTERVAL);
    return () => clearInterval(t);
  }, [auto, reload]);

  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [state.data]);

  const q = filter.trim().toLowerCase();
  const lines = (Array.isArray(state.data) ? state.data : [])
    .filter(Boolean)
    .filter((l) => !q || l.toLowerCase().includes(q))
    .map(splitLine);

  return (
    <>
      <PageHead title="Logs">
        <button type="button" className="secondary" disabled={state.loading} onClick={reload}>
          {state.loading ? 'Refreshing' : 'Refresh'}
        </button>
      </PageHead>
      <div className="toolbar">
        <input type="search" placeholder="Filter lines" aria-label="Filter lines" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <Check label={`Refresh every ${POLL_INTERVAL / 1000} seconds`} checked={auto} onChange={setAuto} />
        <span className="spacer" />
        <span className="muted small">{lines.length} lines</span>
      </div>
      <Loading state={state} />
      {state.data ? (
        <div className="log" ref={box}>
          {lines.length ? lines.map((l, i) => (
            <div key={i} className={`line${/error/i.test(l.message) ? ' error' : ''}`}>
              {l.ts ? <span className="ts">{l.ts} </span> : null}
              {l.file && l.file !== '*' ? <span className="file">{l.file}: </span> : null}
              <span>{l.message}</span>
            </div>
          )) : <span className="muted">No log lines.</span>}
        </div>
      ) : null}
    </>
  );
}
