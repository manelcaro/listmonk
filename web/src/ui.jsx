import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { locale, t, ts } from './i18n.js';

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
  const [items, setItems] = useState([]);
  const push = useCallback((message, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setItems((list) => [...list, { id, message, kind }]);
    setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), 5000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts">
        {items.map((i) => <div key={i.id} className={`toast ${i.kind}`}>{i.message}</div>)}
      </div>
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
    <div className="page-head">
      <h1>{title}</h1>
      <span className="spacer" />
      {children}
    </div>
  );
}

export function Notice({ error, children }) {
  if (error) return <p className="notice error">{error}</p>;
  if (children) return <p className="notice">{children}</p>;
  return null;
}

export function Loading({ state }) {
  if (state.loading && !state.data) return <p className="muted">{t('globals.messages.loading')}</p>;
  if (state.error) return <p className="notice error">{state.error}</p>;
  return null;
}

export function Table({ rows, columns, empty = t('globals.messages.noRecords'), rowKey, selected, onSelect }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  const keyOf = (row, i) => (rowKey ? rowKey(row) : row.id ?? row.uuid ?? i);
  const allSelected = selected && rows.every((r, i) => selected.has(keyOf(r, i)));
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {selected ? (
              <th className="check">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => onSelect(allSelected ? new Set() : new Set(rows.map(keyOf)))}
                  aria-label={t('globals.messages.selectAllRows')}
                />
              </th>
            ) : null}
            {columns.map((c) => <th key={c.key} className={c.className}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const k = keyOf(row, i);
            return (
              <tr key={k}>
                {selected ? (
                  <td className="check">
                    <input
                      type="checkbox"
                      checked={selected.has(k)}
                      onChange={() => {
                        const next = new Set(selected);
                        if (next.has(k)) next.delete(k); else next.add(k);
                        onSelect(next);
                      }}
                      aria-label={t('globals.messages.selectRow')}
                    />
                  </td>
                ) : null}
                {columns.map((c) => (
                  <td key={c.key} className={c.className}>{c.render ? c.render(row) : String(row[c.key] ?? '')}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, perPage, total, onPage }) {
  const records = `${t('globals.terms.records')}: ${total}`;
  if (!total || !perPage || total <= perPage) return total ? <p className="muted">{records}</p> : null;
  const pages = Math.ceil(total / perPage);
  return (
    <div className="pager">
      <button type="button" className="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t('globals.buttons.previous')}</button>
      <span>{ts('globals.terms.pageOf', { page, pages })}. {records}</span>
      <button type="button" className="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t('globals.buttons.next')}</button>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="link" onClick={onClose} aria-label={t('globals.buttons.close')}>{t('globals.buttons.close')}</button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          className={active === tab.id ? 'active' : ''}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, help, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {help ? <small className="muted">{help}</small> : null}
    </label>
  );
}

export function Check({ label, checked, onChange, ...rest }) {
  return (
    <label className="check-field">
      <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} {...rest} />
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

export function Tag({ children, kind }) {
  return <span className={`tag ${kind || ''}`}>{children}</span>;
}

export function confirmAction(message) {
  return window.confirm(message);
}
