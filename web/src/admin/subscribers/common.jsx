import { useMemo, useState } from 'react';
import { Check, Field, Modal, Notice, Tag, useAction, useLoad } from '../../ui.jsx';
import { t, ts } from '../../i18n.js';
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

const statusKeys = {
  enabled: 'globals.terms.enabled',
  confirmed: 'globals.terms.confirmed',
  disabled: 'globals.terms.disabled',
  unconfirmed: 'globals.terms.unconfirmed',
  blocklisted: 'globals.terms.blocklisted',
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
    <button type="button" className={`link sort-head${on ? ' on' : ''}`} onClick={() => onSort(field, next)}>
      {label}{on ? (order === 'asc' ? ' ▲' : ' ▼') : ''}
    </button>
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
    <div className="list-picker">
      {value.length ? (
        <div className="chips">
          {value.map((id) => {
            const l = byID.get(id);
            const st = statusOf ? statusOf(id) : '';
            return (
              <span key={id} className="chip">
                {l ? l.name : ts('subscribers.listNumber', { id })}
                {l?.optin === 'double' ? <Tag kind="info">{t('lists.optins.double')}</Tag> : null}
                {st ? <StatusTag status={st} /> : null}
                {!disabled ? (
                  <button type="button" className="link" aria-label={ts('globals.buttons.removeNamed', { name: l ? l.name : id })} onClick={() => onChange(value.filter((x) => x !== id))}>×</button>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
      {!disabled ? (
        <select value="" onChange={(e) => e.target.value && onChange([...value, Number(e.target.value)])} disabled={!available.length}>
          <option value="">{available.length ? `${placeholder || t('subscribers.addList')}...` : t('globals.messages.noMoreLists')}</option>
          {available.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}{l.optin === 'double' ? ` (${t('lists.optins.double')})` : ''}{l.type === 'private' ? ` (${t('globals.terms.private')})` : ''}
            </option>
          ))}
        </select>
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
        {target ? <p className="muted">{target}</p> : null}
        <Notice error={error} />
        <div className="field">
          <span>{t('globals.fields.action')}</span>
          <div className="radio-row">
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
        <div className="row end">
          <button type="button" className="secondary" onClick={onClose}>{t('globals.buttons.close')}</button>
          <button type="submit" disabled={busy || !ids.length}>{busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</button>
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
      {state.loading ? <p className="muted">{t('globals.messages.loading')}</p> : null}
      <Notice error={state.error} />
      {state.data ? <pre className="json-meta">{typeof meta === 'string' ? meta : JSON.stringify(meta ?? {}, null, 2)}</pre> : null}
    </Modal>
  );
}
