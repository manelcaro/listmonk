import { forwardRef } from 'react';
import { t } from '../i18n.js';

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
    <div className={`max-h-[70vh] overflow-auto whitespace-pre-wrap bg-[#0f172a] p-3 font-mono text-sm text-[#e2e8f0] [&_.error]:text-[#fca5a5] [&_.ts]:text-[#94a3b8] [&_.file]:text-[#93c5fd] ${className}`} ref={ref}>
      {lines.length ? lines.map((line, i) => {
        const l = splitLine(line);
        return (
          <div key={i} className={/error/i.test(l.message) ? 'text-[#fca5a5]' : undefined}>
            {l.ts ? <span className="ts">{l.ts} </span> : null}
            {l.file && l.file !== '*' ? <span className="file">{l.file}: </span> : null}
            <span>{l.message}</span>
          </div>
        );
      }) : <span className="text-muted-foreground">{empty ?? t('logs.empty')}</span>}
    </div>
  );
});
