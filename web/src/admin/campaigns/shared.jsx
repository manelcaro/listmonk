import { useEffect, useMemo, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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

const AVATAR = ['#7c6cf0', '#3b82f6', '#14b8a6', '#f59e0b', '#ec4899'];

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export function avatarColor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h + ch.charCodeAt(0)) % AVATAR.length;
  return AVATAR[h];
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
    <Modal title={title || t('globals.buttons.preview')} onClose={onClose} wide className="flex max-h-[92vh] flex-col sm:max-w-6xl">
      <Loading state={state} />
      {state.data !== null && !state.error ? (
        plain ? (
          <pre className="max-h-[75vh] overflow-auto">{state.data}</pre>
        ) : (
          <HtmlFrame
            html={state.data}
            title={title || t('globals.buttons.preview')}
            className="h-[75vh] w-full border-0 bg-[#eef1f4]"
          />
        )
      ) : null}
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={onClose}>{t('globals.buttons.close')}</Button>
      </div>
    </Modal>
  );
}

function listOption(l) {
  const count = l.subscriber_count !== undefined ? ` (${l.subscriber_count})` : '';
  const optin = l.optin === 'double' ? ` ${t('lists.optins.double')}` : '';
  return `${l.name}${count}${optin}`;
}

// Checkbox list with a filter. lists: [{id, name}], value: array of ids.
// locked uses a menu: a chosen list leaves the menu and comes back when removed.
export function ListPicker({ lists, value, onChange, disabled, locked }) {
  const [filter, setFilter] = useState('');
  const byId = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const chosen = (
    value.length ? (
      <div className="flex max-h-14 flex-wrap gap-1 overflow-y-auto">
        {value.map((id) => {
          const name = byId.get(id)?.name || ts('campaigns.listId', { id });
          return (
          <Tag key={id} kind="info">
            <span className="grid size-4 shrink-0 place-items-center rounded-full text-[9px] font-semibold text-white" style={{ background: avatarColor(name) }} aria-hidden="true">{initials(name)}</span>
            {name}
            {!disabled ? (
              <Button
                type="button"
                aria-label={t('globals.buttons.remove')}
                variant="ghost"
                className="size-4 border-0 bg-transparent p-0 text-current shadow-none hover:bg-transparent hover:text-foreground focus-visible:bg-transparent"
                onClick={() => toggle(id)}
              >
                ×
              </Button>
            ) : null}
          </Tag>
          );
        })}
      </div>
    ) : null
  );
  if (locked) {
    const available = lists.filter((l) => !value.includes(l.id));
    return (
      <div className="flex flex-col gap-2">
        {chosen}
        <Select key={value.join(',')} disabled={disabled || !available.length} onValueChange={(id) => onChange([...value, Number(id)])}>
          <SelectTrigger className="box-border h-9 w-full cursor-pointer bg-background hover:bg-muted focus-visible:bg-muted" aria-label={t('globals.terms.lists')}>
            <SelectValue placeholder={available.length ? t('campaigns.chooseList') : t('campaigns.noLists')} />
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            {available.map((l) => (
              <SelectItem key={l.id} value={String(l.id)} className="cursor-pointer hover:bg-muted focus:bg-muted focus-visible:bg-muted">{listOption(l)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
  const shown = lists.filter((l) => !filter || l.name.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="overflow-hidden rounded-md border border-input bg-background">
      {value.length ? <div className="border-b border-border px-2 py-1">{chosen}</div> : null}
      <input className="h-9 w-full border-0 border-b border-border bg-background px-2 text-sm" placeholder={t('campaigns.filterLists')} value={filter} onChange={(e) => setFilter(e.target.value)} disabled={disabled} />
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
