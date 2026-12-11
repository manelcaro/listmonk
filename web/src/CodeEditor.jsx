import { useMemo } from 'react';
import hljs from 'highlight.js/lib/core';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import xml from 'highlight.js/lib/languages/xml';
import 'highlight.js/styles/github.css';

hljs.registerLanguage('css', css);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('html', xml);

const INDENT = '  ';

// Code textarea with syntax highlighting. A transparent textarea sits on top of the highlighted
// code; both share one grid cell, so they always have the same size and scroll together.
export function CodeEditor({
  value, onChange, language, disabled, minHeight = '22rem', ...rest
}) {
  const html = useMemo(() => {
    // The trailing newline keeps the last empty line as tall as the textarea's.
    const src = `${value || ''}\n`;
    try {
      return hljs.highlight(src, { language, ignoreIllegals: true }).value;
    } catch {
      return src.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    }
  }, [value, language]);

  function onKeyDown(e) {
    if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    const el = e.target;
    const { selectionStart: start, selectionEnd: end } = el;
    const text = el.value;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;

    let next;
    let selStart;
    let selEnd;
    if (start === end && !e.shiftKey) {
      next = text.slice(0, start) + INDENT + text.slice(end);
      selStart = start + INDENT.length;
      selEnd = selStart;
    } else {
      // Indents or outdents every selected line.
      const block = text.slice(lineStart, end);
      const changed = e.shiftKey
        ? block.replace(/^ {1,2}/gm, '')
        : block.replace(/^/gm, INDENT);
      next = text.slice(0, lineStart) + changed + text.slice(end);
      const firstDelta = e.shiftKey ? -(block.match(/^ {1,2}/)?.[0].length || 0) : INDENT.length;
      selStart = Math.max(lineStart, start + firstDelta);
      selEnd = end + (changed.length - block.length);
    }
    onChange(next);
    requestAnimationFrame(() => el.setSelectionRange(selStart, selEnd));
  }

  return (
    <div className={`max-h-[70vh] overflow-auto rounded-md border border-input bg-background ${disabled ? 'bg-[#f7f9fb]' : ''}`} style={{ minHeight }}>
      <div className="grid min-h-full">
        <pre aria-hidden="true" className="hljs pointer-events-none col-start-1 row-start-1 m-0 bg-transparent p-2 font-mono text-sm" dangerouslySetInnerHTML={{ __html: html }} />
        <textarea
          value={value || ''}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          disabled={disabled}
          className="col-start-1 row-start-1 m-0 resize-none overflow-hidden border-0 bg-transparent p-2 font-mono text-sm text-transparent caret-foreground outline-none"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          {...rest}
        />
      </div>
    </div>
  );
}
