import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t, tc, ts } from '../i18n.js';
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
    const timer = setInterval(reload, POLL_INTERVAL);
    return () => clearInterval(timer);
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
      <PageHead title={t('globals.terms.logs')}>
        <button type="button" className="secondary" disabled={state.loading} onClick={reload}>
          {state.loading ? t('globals.buttons.refreshing') : t('globals.buttons.refresh')}
        </button>
      </PageHead>
      <div className="toolbar">
        <input type="search" placeholder={t('logs.filterLines')} aria-label={t('logs.filterLines')} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <Check label={ts('logs.refreshEvery', { seconds: POLL_INTERVAL / 1000 })} checked={auto} onChange={setAuto} />
        <span className="spacer" />
        <span className="muted small">{tc('logs.numLines', lines.length)}</span>
      </div>
      <Loading state={state} />
      {state.data ? <LogLines ref={box} lines={lines} /> : null}
    </>
  );
}
