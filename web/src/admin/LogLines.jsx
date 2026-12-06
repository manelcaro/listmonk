import { forwardRef } from 'react';
import { t } from '../i18n.js';
import './settings.css';

// 2021/05/01 00:00:00.000000 init.go:99: reading config: config.toml
const reLine = /^([0-9\s:/]+\.[0-9]{6}) (.+?\.go:[0-9]+|\*):\s(.+)$/;

export function splitLine(l) {
  const m = reLine.exec(l);
  if (!m) return { ts: '', file: '', message: l };
  return { ts: m[1], file: m[2], message: m[3] };
}

// Log lines with the time, the source file and the message styled apart.
export const LogLines = forwardRef(function LogLines({ lines, className = '', empty }, ref) {
  return (
    <div className={`log ${className}`} ref={ref}>
      {lines.length ? lines.map((line, i) => {
        const l = splitLine(line);
        return (
          <div key={i} className={`line${/error/i.test(l.message) ? ' error' : ''}`}>
            {l.ts ? <span className="ts">{l.ts} </span> : null}
            {l.file && l.file !== '*' ? <span className="file">{l.file}: </span> : null}
            <span>{l.message}</span>
          </div>
        );
      }) : <span className="muted">{empty ?? t('logs.empty')}</span>}
    </div>
  );
});
