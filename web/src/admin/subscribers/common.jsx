import { useMemo, useState } from 'react';
import { Check, Field, Modal, Notice, Tag, useAction, useLoad } from '../../ui.jsx';
import '../subscribers.css';

export const LISTS_PATH = '/api/lists?minimal=true&per_page=all';

const statusKinds = {
  enabled: 'ok',
  confirmed: 'ok',
  disabled: 'warn',
  unconfirmed: 'warn',
  blocklisted: 'danger',
  unsubscribed: 'danger',
  hard: 'danger',
  soft: 'warn',
  complaint: 'info',
};

export function StatusTag({ status }) {
  if (!status) return null;
  return <Tag kind={statusKinds[status]}>{status}</Tag>;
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
    <button type="button" className={`link sort-head${on ? ' on' : ''}`} onClick={() => onSort(field, next)}>
      {label}{on ? (order === 'asc' ? ' ▲' : ' ▼') : ''}
    </button>
  );
}

// Multi list selector. `value` is an array of list IDs. `known` adds lists that are
// not in `lists` (archived or restricted subscriptions) so their names can be shown.
export function ListPicker({ lists, value, onChange, statusOf, known = [], disabled, placeholder = 'Add a list' }) {
  const byID = useMemo(() => {
    const m = new Map();
    known.forEach((l) => m.set(l.id, l));
    lists.forEach((l) => m.set(l.id, l));
    return m;
  }, [lists, known]);
  const chosen = new Set(value);
  const available = lists.filter((l) => !chosen.has(l.id));

  return (
    <div className="list-picker">
      {value.length ? (
        <div className="chips">
          {value.map((id) => {
            const l = byID.get(id);
            const st = statusOf ? statusOf(id) : '';
            return (
              <span key={id} className="chip">
                {l ? l.name : `List #${id}`}
                {l?.optin === 'double' ? <Tag kind="info">double opt-in</Tag> : null}
                {st ? <StatusTag status={st} /> : null}
                {!disabled ? (
                  <button type="button" className="link" aria-label={`Remove ${l ? l.name : id}`} onClick={() => onChange(value.filter((x) => x !== id))}>×</button>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
      {!disabled ? (
        <select value="" onChange={(e) => e.target.value && onChange([...value, Number(e.target.value)])} disabled={!available.length}>
          <option value="">{available.length ? `${placeholder}...` : 'No more lists'}</option>
          {available.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}{l.optin === 'double' ? ' (double opt-in)' : ''}{l.type === 'private' ? ' (private)' : ''}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}

// Add / remove / unsubscribe form for one or many subscribers. onSubmit receives the
// action payload (action, target_list_ids, status) and must return a promise.
export function ManageListsModal({ title = 'Manage lists', target, lists, onSubmit, onClose }) {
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
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        {target ? <p className="muted">{target}</p> : null}
        <Notice error={error} />
        <div className="field">
          <span>Action</span>
          <div className="radio-row">
            {[['add', 'Add'], ['remove', 'Remove'], ['unsubscribe', 'Mark as unsubscribed']].map(([v, label]) => (
              <label key={v}>
                <input type="radio" name="manage-action" value={v} checked={action === v} onChange={() => setAction(v)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
        <Field label="Lists">
          <ListPicker lists={lists} value={ids} onChange={setIDs} />
        </Field>
        {action === 'add' ? (
          <Check
            label="Preconfirm subscriptions (double opt-in lists are marked confirmed and no opt-in e-mail is sent)"
            checked={preconfirm && hasDouble}
            disabled={!hasDouble}
            onChange={setPreconfirm}
          />
        ) : null}
        <div className="row end">
          <button type="button" className="secondary" onClick={onClose}>Close</button>
          <button type="submit" disabled={busy || !ids.length}>{busy ? 'Saving.' : 'Save'}</button>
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
    <Modal title={title || `Bounce #${id}`} onClose={onClose} wide>
      {state.loading ? <p className="muted">Loading.</p> : null}
      <Notice error={state.error} />
      {state.data ? <pre className="json-meta">{typeof meta === 'string' ? meta : JSON.stringify(meta ?? {}, null, 2)}</pre> : null}
    </Modal>
  );
}