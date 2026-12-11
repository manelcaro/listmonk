import { useEffect, useMemo, useState } from 'react';
import { HtmlFrame, Loading, Modal, Tag , Button } from '../../ui.jsx';
import { t, ts } from '../../i18n.js';

export function parseTags(text) {
  const seen = new Set();
  return String(text || '')
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag && !seen.has(tag.toLowerCase()) && seen.add(tag.toLowerCase()));
}

// Comma separated tags edited as text. value is an array of strings.
export function TagsInput({ value, onChange, placeholder, disabled }) {
  const [text, setText] = useState((value || []).join(', '));
  useEffect(() => {
    if (parseTags(text).join(',') !== (value || []).join(',')) setText((value || []).join(', '));
    // Only external changes of value resync the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input 
      value={text}
      placeholder={placeholder ?? t('campaigns.tagsPlaceholder')}
      disabled={disabled}
      className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => {
        setText(e.target.value);
        onChange(parseTags(e.target.value));
      }}
    />
  );
}

export function fileExt(name) {
  const i = (name || '').lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toUpperCase() : 'FILE';
}

export async function copyText(text, toast) {
  try {
    await navigator.clipboard.writeText(String(text));
    toast(t('globals.messages.copied'));
  } catch {
    toast(t('globals.messages.clipboardUnavailable'), 'error');
  }
}

// Converts an ISO date to the value of an <input type="datetime-local" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"> in local time.
export function toLocalInput(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const STATUS_KIND = {
  draft: '',
  scheduled: 'info',
  running: 'warn',
  paused: 'warn',
  finished: 'ok',
  cancelled: 'danger',
};

export function StatusTag({ status }) {
  return <Tag kind={STATUS_KIND[status]}>{t(`globals.terms.${status}`)}</Tag>;
}

// Shows an HTML (or plain text) preview returned by load().
export function PreviewModal({ title, load, plain, onClose }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  useEffect(() => {
    let alive = true;
    load()
      .then((data) => alive && setState({ loading: false, error: '', data }))
      .catch((err) => alive && setState({ loading: false, error: err.message, data: null }));
    return () => { alive = false; };
    // The preview loads once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Modal title={title || t('globals.buttons.preview')} onClose={onClose} wide>
      <Loading state={state} />
      {state.data !== null && !state.error ? (
        plain ? <pre className="max-h-[70vh] overflow-auto">{state.data}</pre> : <HtmlFrame html={state.data} title={title || t('globals.buttons.preview')} />
      ) : null}
    </Modal>
  );
}

// Checkbox list with a filter. lists: [{id, name}], value: array of ids.
export function ListPicker({ lists, value, onChange, disabled }) {
  const [filter, setFilter] = useState('');
  const byId = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const shown = lists.filter((l) => !filter || l.name.toLowerCase().includes(filter.toLowerCase()));
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="rounded-md border border-input bg-background">
      {value.length ? (
        <div className="flex flex-wrap gap-1 border-b border-border px-2 py-1">
          {value.map((id) => (
            <Tag key={id} kind="info">
              {byId.get(id)?.name || ts('campaigns.listId', { id })}
              {!disabled ? <Button type="button" aria-label={t('globals.buttons.remove')} variant="link" onClick={() => toggle(id)}> ×</Button> : null}
            </Tag>
          ))}
        </div>
      ) : null}
      <input className="rounded-none border-0 border-b border-border h-9 w-full rounded-md border border-input bg-background px-2 text-sm" placeholder={t('campaigns.filterLists')} value={filter} onChange={(e) => setFilter(e.target.value)} disabled={disabled} />
      <div className="max-h-56 overflow-y-auto px-2 py-1">
        {shown.length ? shown.map((l) => (
          <label key={l.id} className="flex items-start gap-2">
            <input type="checkbox" checked={value.includes(l.id)} onChange={() => toggle(l.id)} disabled={disabled} />
            <span>
              {l.name}
              {l.subscriber_count !== undefined ? <span className="text-muted-foreground text-sm"> ({l.subscriber_count})</span> : null}
              {l.optin === 'double' ? <span className="text-muted-foreground text-sm"> {t('lists.optins.double')}</span> : null}
            </span>
          </label>
        )) : <p className="text-muted-foreground text-sm">{t('campaigns.noLists')}</p>}
      </div>
    </div>
  );
}
