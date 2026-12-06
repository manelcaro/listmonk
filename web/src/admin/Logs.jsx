import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Loading, PageHead, useLoad } from '../ui.jsx';
import { LogLines } from './LogLines.jsx';

const POLL_INTERVAL = 10000;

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
    .filter((l) => !q || l.toLowerCase().includes(q));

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
      {state.data ? <LogLines ref={box} lines={lines} /> : null}
    </>
  );
}
