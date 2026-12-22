import { useMemo, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Check, Field, Modal, Notice, Tag, useAction, useLoad , Button } from '../../ui.jsx';
import { t, ts } from '../../i18n.js';

const filterTrigger = 'box-border h-9 cursor-pointer bg-background hover:bg-muted focus-visible:bg-muted';

export function FilterSelect({ value, onValueChange, label, options }) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={filterTrigger} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} className="cursor-pointer hover:bg-muted focus:bg-muted focus-visible:bg-muted">{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export const LISTS_PATH = '/api/lists?minimal=true&per_page=all';

const statusKinds = {
  enabled: 'ok',
  confirmed: 'ok',
  disabled: 'warn',
  unconfirmed: 'warn',
  blocklisted: 'danger',
  deleted: 'danger',
  unsubscribed: 'danger',
  hard: 'danger',
  soft: 'warn',
  complaint: 'info',
};

const statusKeys = {
  enabled: 'globals.terms.enabled',
  confirmed: 'globals.terms.confirmed',
  disabled: 'globals.terms.disabled',
  unconfirmed: 'globals.terms.unconfirmed',
  blocklisted: 'globals.terms.blocklisted',
  deleted: 'globals.terms.deleted',
  unsubscribed: 'globals.terms.unsubscribed',
  hard: 'bounces.hard',
  soft: 'bounces.soft',
  complaint: 'bounces.complaint',
};

export function StatusTag({ status }) {
  if (!status) return null;
  return <Tag kind={statusKinds[status]}>{statusKeys[status] ? t(statusKeys[status]) : status}</Tag>;
}

export function parseLists(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// Sortable column header. Clicking the active column flips the order.
export function SortHeader({ label, field, orderBy, order, onSort }) {
  const on = orderBy === field;
  const next = on && order === 'asc' ? 'desc' : 'asc';
  return (
    <Button type="button" variant="link" className={`h-auto border-0 bg-transparent p-0 text-sm font-semibold shadow-none hover:bg-transparent hover:no-underline ${on ? 'text-primary' : ''}`} onClick={() => onSort(field, next)}>
      {label}{on ? (order === 'asc' ? ' ▲' : ' ▼') : ''}
    </Button>
  );
}

// Multi list selector. `value` is an array of list IDs. `known` adds lists that are
// not in `lists` (archived or restricted subscriptions) so their names can be shown.
export function ListPicker({ lists, value, onChange, statusOf, known = [], disabled, placeholder }) {
  const byID = useMemo(() => {
    const m = new Map();
    known.forEach((l) => m.set(l.id, l));
    lists.forEach((l) => m.set(l.id, l));
    return m;
  }, [lists, known]);
  const chosen = new Set(value);
  const available = lists.filter((l) => !chosen.has(l.id));

  return (
    <div className="flex flex-col gap-2">
      {value.length ? (
        <div className="flex flex-wrap gap-2">
          {value.map((id) => {
            const l = byID.get(id);
            const st = statusOf ? statusOf(id) : '';
            const name = l ? l.name : ts('subscribers.listNumber', { id });
            return (
              <span key={id} className="inline-flex items-center gap-1 rounded-full border border-border bg-[#f7f9fb] px-2 py-0.5 text-sm">
                {name}
                {l?.optin === 'double' ? <Tag kind="info">{t('lists.optins.double')}</Tag> : null}
                {st ? <StatusTag status={st} /> : null}
                {!disabled ? (
                  <Button
                    type="button"
                    aria-label={ts('globals.buttons.removeNamed', { name })}
                    variant="ghost"
                    className="size-4 border-0 bg-transparent p-0 text-muted-foreground shadow-none hover:bg-transparent hover:text-foreground focus-visible:bg-transparent"
                    onClick={() => onChange(value.filter((x) => x !== id))}
                  >
                    ×
                  </Button>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
      {!disabled ? (
        <Select key={value.join('-')} onValueChange={(id) => onChange([...value, Number(id)])} disabled={!available.length}>
          <SelectTrigger className={`${filterTrigger} w-fit`} aria-label={placeholder || t('subscribers.addList')}>
            <SelectValue placeholder={available.length ? `${placeholder || t('subscribers.addList')}...` : t('globals.messages.noMoreLists')} />
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            {available.map((l) => (
              <SelectItem key={l.id} value={String(l.id)} className="cursor-pointer hover:bg-muted focus:bg-muted focus-visible:bg-muted">
                {l.name}{l.optin === 'double' ? ` (${t('lists.optins.double')})` : ''}{l.type === 'private' ? ` (${t('globals.terms.private')})` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  );
}

// Add / remove / unsubscribe form for one or many subscribers. onSubmit receives the
// action payload (action, target_list_ids, status) and must return a promise.
export function ManageListsModal({ title, target, lists, onSubmit, onClose }) {
  const [action, setAction] = useState('add');
  const [ids, setIDs] = useState([]);
  const [preconfirm, setPreconfirm] = useState(false);
  const { busy, error, run } = useAction();
  const hasDouble = ids.some((id) => lists.find((l) => l.id === id)?.optin === 'double');

  const submit = (e) => {
    e.preventDefault();
    if (!ids.length) return;
    run(async () => {
      const payload = { action, target_list_ids: ids };
      if (action === 'add' && preconfirm && hasDouble) payload.status = 'confirmed';
      await onSubmit(payload);
    });
  };

  return (
    <Modal title={title || t('subscribers.manageLists')} onClose={onClose}>
      <form onSubmit={submit}>
        {target ? <p className="text-muted-foreground">{target}</p> : null}
        <Notice error={error} />
        <div className="my-2 flex flex-col gap-1.5">
          <span>{t('globals.fields.action')}</span>
          <div className="my-1 flex flex-wrap items-center gap-4">
            {[['add', t('globals.buttons.add')], ['remove', t('globals.buttons.remove')], ['unsubscribe', t('subscribers.markUnsubscribed')]].map(([v, label]) => (
              <label key={v}>
                <input type="radio" name="manage-action" value={v} checked={action === v} onChange={() => setAction(v)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
        <Field label={t('globals.terms.lists')}>
          <ListPicker lists={lists} value={ids} onChange={setIDs} />
        </Field>
        {action === 'add' ? (
          <Check
            label={t('subscribers.preconfirmLabel')}
            checked={preconfirm && hasDouble}
            disabled={!hasDouble}
            onChange={setPreconfirm}
          />
        ) : null}
        <div className="flex flex-wrap items-center gap-3 justify-end">
          <Button type="button" onClick={onClose} variant="outline">{t('globals.buttons.close')}</Button>
          <Button type="submit" disabled={busy || !ids.length} variant="default">{busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</Button>
        </div>
      </form>
    </Modal>
  );
}

// Shows the meta JSON of one bounce record loaded from GET /api/bounces/:id.
export function BounceMetaModal({ id, title, onClose }) {
  const state = useLoad(`/api/bounces/${id}`);
  let meta = state.data?.meta;
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta); } catch { /* shown as text */ }
  }
  return (
    <Modal title={title || ts('subscribers.bounceNumber', { id })} onClose={onClose} wide>
      {state.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : null}
      <Notice error={state.error} />
      {state.data ? <pre className="max-h-[65vh] overflow-auto font-mono text-sm">{typeof meta === 'string' ? meta : JSON.stringify(meta ?? {}, null, 2)}</pre> : null}
    </Modal>
  );
}
