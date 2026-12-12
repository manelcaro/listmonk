import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast, Toaster } from 'sonner';
import { api } from './api.js';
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

export function Modal({ title, onClose, children, wide }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={wide ? 'max-h-[90vh] overflow-y-auto sm:max-w-5xl' : 'max-h-[90vh] overflow-y-auto sm:max-w-xl'} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <TabRoot value={active} onValueChange={onChange}>
      <TabsList variant="line" className="mb-4 h-auto w-full justify-start">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>{tab.label}</TabsTrigger>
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
    if (!autoHeight || !ref.current) return;
    try {
      const doc = ref.current.contentDocument;
      ref.current.style.height = `${doc.documentElement.scrollHeight + 20}px`;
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
      sandbox={autoHeight ? 'allow-same-origin allow-popups allow-popups-to-escape-sandbox' : 'allow-popups allow-popups-to-escape-sandbox'}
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
    ? 'border-transparent bg-[#ecfdf3] text-[#067647]'
    : kind === 'warn'
      ? 'border-transparent bg-[#fffaeb] text-[#b54708]'
      : '';
  return <Badge variant={tagVariant[kind] || 'secondary'} className={tone}>{children}</Badge>;
}

export function confirmAction(message) {
  return window.confirm(message);
}
