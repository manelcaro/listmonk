import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast, Toaster } from 'sonner';
import { api } from './api.js';
import { traceDocument } from './trace.js';
import { locale, t, ts } from './i18n.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Table as DataTable, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs as TabRoot, TabsList, TabsTrigger } from '@/components/ui/tabs';

export { Button };

// Loads a GET endpoint. Pass null as the path to skip loading.
export function useLoad(path) {
  const [state, setState] = useState({ loading: Boolean(path), error: '', data: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) {
      setState({ loading: false, error: '', data: null });
      return undefined;
    }
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    api(path)
      .then((data) => alive && setState({ loading: false, error: '', data }))
      .catch((error) => alive && setState({ loading: false, error: error.message, data: null }));
    return () => { alive = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}

// Wraps an async action with busy and error state.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(async (fn) => {
    setBusy(true);
    setError('');
    try {
      return await fn();
    } catch (err) {
      setError(err.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const push = useCallback((message, kind = 'ok') => {
    if (kind === 'error') toast.error(message);
    else toast.success(message);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <Toaster position="bottom-right" closeButton />
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

// Page title row. Children are the buttons on the right.
export function PageHead({ title, children }) {
  useEffect(() => {
    document.title = `${title} - listmonk`;
  }, [title]);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <h1 className="m-0 text-2xl font-semibold">{title}</h1>
      <span className="flex-1" />
      {children}
    </div>
  );
}

export function Notice({ error, children }) {
  if (error) return <p className="border-l-4 border-destructive bg-red-50 px-3 py-2 text-destructive" role="alert">{error}</p>;
  if (children) return <p className="border-l-4 border-primary bg-accent px-3 py-2">{children}</p>;
  return null;
}

export function Loading({ state }) {
  if (state.loading && !state.data) return <p className="text-sm text-muted-foreground">{t('globals.messages.loading')}</p>;
  if (state.error) return <Notice error={state.error} />;
  return null;
}

export function Table({ rows, columns, empty = t('globals.messages.noRecords'), rowKey, selected, onSelect }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const keyOf = (row, i) => (rowKey ? rowKey(row) : row.id ?? row.uuid ?? i);
  const allSelected = selected && rows.every((r, i) => selected.has(keyOf(r, i)));
  return (
    <DataTable>
      <TableHeader>
        <TableRow>
          {selected ? (
            <TableHead className="w-8">
              <Checkbox
                checked={allSelected}
                onCheckedChange={() => onSelect(allSelected ? new Set() : new Set(rows.map(keyOf)))}
                aria-label={t('globals.messages.selectAllRows')}
              />
            </TableHead>
          ) : null}
          {columns.map((c) => <TableHead key={c.key} className={c.className}>{c.label}</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, i) => {
          const k = keyOf(row, i);
          return (
            <TableRow key={k}>
              {selected ? (
                <TableCell className="w-8">
                  <Checkbox
                    checked={selected.has(k)}
                    onCheckedChange={() => {
                      const next = new Set(selected);
                      if (next.has(k)) next.delete(k); else next.add(k);
                      onSelect(next);
                    }}
                    aria-label={t('globals.messages.selectRow')}
                  />
                </TableCell>
              ) : null}
              {columns.map((c) => (
                <TableCell key={c.key} className={c.className}>{c.render ? c.render(row) : String(row[c.key] ?? '')}</TableCell>
              ))}
            </TableRow>
          );
        })}
      </TableBody>
    </DataTable>
  );
}

export function Pager({ page, perPage, total, onPage }) {
  const records = `${t('globals.terms.records')}: ${total}`;
  if (!total || !perPage || total <= perPage) return total ? <p className="text-sm text-muted-foreground">{records}</p> : null;
  const pages = Math.ceil(total / perPage);
  return (
    <div className="my-3 flex items-center gap-3">
      <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t('globals.buttons.previous')}</Button>
      <span>{ts('globals.terms.pageOf', { page, pages })}. {records}</span>
      <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t('globals.buttons.next')}</Button>
    </div>
  );
}

function placeDialog(el, x, y) {
  if (!el) return;
  // The dialog is already centered with the translate property. A second
  // transform would shift it by another half of its size.
  el.style.transform = '';
  el.style.translate = x || y ? `calc(-50% + ${x}px) calc(-50% + ${y}px)` : '';
}

export function Modal({ title, onClose, children, wide, className = '', actions }) {
  const size = wide
    ? 'max-h-[90vh] min-w-0 overflow-y-auto sm:max-w-5xl *:!min-w-0'
    : 'max-h-[90vh] min-w-0 overflow-y-auto sm:max-w-xl *:!min-w-0';
  const node = useRef(null);
  const drag = useRef(null);
  const pos = useRef({ x: 0, y: 0 });

  function onPointerDown(event) {
    if (event.button !== 0) return;
    const origin = event.target instanceof Element ? event.target : event.target.parentElement;
    if (origin?.closest('button, a, input, select, textarea')) return;
    const rect = node.current?.getBoundingClientRect();
    if (!rect) return;
    const start = {
      px: event.clientX,
      py: event.clientY,
      x: pos.current.x,
      y: pos.current.y,
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    drag.current = start;
    function move(next) {
      if (drag.current !== start) return;
      const dx = next.clientX - start.px;
      const dy = next.clientY - start.py;
      if (!start.moved) {
        if (Math.hypot(dx, dy) < 4) return;
        start.moved = true;
      }
      let x = start.x + dx;
      let y = start.y + dy;
      const left = start.left + (x - start.x);
      const top = start.top + (y - start.y);
      const margin = 8;
      const maxLeft = window.innerWidth - start.width - margin;
      const maxTop = window.innerHeight - start.height - margin;
      const minLeft = Math.min(margin, maxLeft);
      const minTop = Math.min(margin, maxTop);
      const nextLeft = Math.min(Math.max(left, minLeft), Math.max(minLeft, maxLeft));
      const nextTop = Math.min(Math.max(top, minTop), Math.max(minTop, maxTop));
      x += nextLeft - left;
      y += nextTop - top;
      pos.current = { x, y };
      placeDialog(node.current, x, y);
    }
    function up() {
      if (drag.current !== start) return;
      drag.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        ref={node}
        className={`${size} ${className}`}
        aria-describedby={undefined}
      >
        <DialogHeader
          className="cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={onPointerDown}
        >
          <div className="flex min-w-0 items-center gap-2 pr-8">
            <DialogTitle className="min-w-0">{title}</DialogTitle>
            <span className="flex-1" />
            {actions}
          </div>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <TabRoot value={active} onValueChange={onChange}>
      <TabsList className="mb-4 h-auto w-full max-w-full flex-wrap justify-start gap-0.5 rounded-md border border-border bg-background p-0.5">
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.id}
            value={tab.id}
            className="h-auto flex-none cursor-pointer rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground data-active:bg-card data-active:text-foreground data-active:shadow-sm"
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </TabRoot>
  );
}

export function Field({ label, help, children, className = '' }) {
  return (
    <div className={`my-3 flex min-w-0 flex-col gap-1.5 ${className}`}>
      {label ? <Label>{label}</Label> : null}
      {children}
      {help ? <p className="text-sm text-muted-foreground">{help}</p> : null}
    </div>
  );
}

export function Check({ label, checked, onChange, ...rest }) {
  return (
    <label className="my-2 flex items-start gap-2">
      <Checkbox className="mt-0.5" checked={Boolean(checked)} onCheckedChange={(value) => onChange(value === true)} {...rest} />
      <span>{label}</span>
    </label>
  );
}

// Renders a full HTML document (a composed message) isolated from the page styles.
export function HtmlFrame({ html, title = t('globals.buttons.preview'), className = 'frame', autoHeight }) {
  const ref = useRef(null);
  const onLoad = () => {
    if (!ref.current) return;
    try {
      const doc = ref.current.contentDocument;
      traceDocument(doc);
      if (autoHeight) ref.current.style.height = `${doc.documentElement.scrollHeight + 20}px`;
    } catch {
      // The frame is not readable. It keeps the CSS height.
    }
  };
  return (
    <iframe
      ref={ref}
      title={title}
      className={className}
      srcDoc={html}
      onLoad={onLoad}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    />
  );
}

export function formatDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString(locale);
}

const tagVariant = { danger: 'destructive', info: 'outline', warn: 'secondary', ok: 'secondary' };

export function Tag({ children, kind }) {
  const tone = kind === 'ok'
    ? 'border-transparent bg-emerald-600/10 text-[#067647]'
    : kind === 'warn'
      ? 'border-transparent bg-amber-600/10 text-[#b54708]'
      : kind === 'info'
        ? 'border-transparent bg-sky-600/10 text-[#175cd3]'
        : 'border-transparent bg-foreground/10 text-foreground';
  return <Badge variant={tagVariant[kind] || 'secondary'} className={tone}>{children}</Badge>;
}

export function confirmAction(message) {
  return window.confirm(message);
}
