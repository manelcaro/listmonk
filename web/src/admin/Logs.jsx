import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t, tc, ts } from '../i18n.js';
import { Check, Loading, PageHead, useLoad , Button } from '../ui.jsx';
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
        <Button type="button" disabled={state.loading} onClick={reload} variant="outline">
          {state.loading ? t('globals.buttons.refreshing') : t('globals.buttons.refresh')}
        </Button>
      </PageHead>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" placeholder={t('logs.filterLines')} aria-label={t('logs.filterLines')} value={filter} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setFilter(e.target.value)} />
        <Check label={ts('logs.refreshEvery', { seconds: POLL_INTERVAL / 1000 })} checked={auto} onChange={setAuto} />
        <span className="flex-1" />
        <span className="text-muted-foreground text-sm">{tc('logs.numLines', lines.length)}</span>
      </div>
      <Loading state={state} />
      {state.data ? <LogLines ref={box} lines={lines} /> : null}
    </>
  );
}
