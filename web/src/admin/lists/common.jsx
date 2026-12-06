import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Tag } from '../../ui.jsx';
import '../lists.css';

export const optinLabel = (optin) => (optin === 'double' ? 'Double opt-in' : 'Single opt-in');

export function TypeTags({ list, filterable = true }) {
  const type = <Tag kind={list.type === 'public' ? 'info' : ''}>{list.type === 'public' ? 'Public' : 'Private'}</Tag>;
  const optin = <Tag kind={list.optin === 'double' ? 'ok' : ''}>{optinLabel(list.optin)}</Tag>;
  if (!filterable) return <>{type}{optin}</>;
  return (
    <>
      <Link to={`/admin/lists?type=${list.type}`} title={`Filter ${list.type} lists`}>{type}</Link>
      <Link to={`/admin/lists?optin=${list.optin}`} title={`Filter ${list.optin} opt-in lists`}>{optin}</Link>
    </>
  );
}

// Subscription status proportions of a list, as in the old lists table.
export function SubBreakdown({ list }) {
  const total = Math.max(list.subscriber_count || 0, 1);
  const counts = list.subscriber_statuses || {};
  const statuses = list.optin === 'double' ? ['confirmed', 'unconfirmed', 'unsubscribed'] : ['unsubscribed'];
  const stats = statuses.map((s) => {
    const count = counts[s] || 0;
    return { status: s, count, pct: (count / total) * 100 };
  });
  return (
    <div className="sub-breakdown">
      <div className="sub-bar" role="group" aria-label={`Subscription status of ${list.name}`}>
        {stats.map((s) => (
          <span key={s.status} className={s.status} style={{ width: `${s.pct}%` }} title={`${s.status} ${s.count.toLocaleString()} (${s.pct.toFixed(0)}%)`} />
        ))}
      </div>
      <div className="sub-legend">
        {stats.map((s) => (
          <Link key={s.status} to={`/admin/subscribers/lists/${list.id}?subscription_status=${s.status}`} title={`${s.status} ${s.count.toLocaleString()}`}>
            {s.status} {s.pct.toFixed(0)}%
          </Link>
        ))}
      </div>
    </div>
  );
}

export function normalizeTags(text) {
  return text.split(',').map((t) => t.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean);
}

export async function createOptinCampaign(list, fromEmail) {
  return api('/api/campaigns', {
    method: 'POST',
    body: {
      name: `Opt-in to ${list.name}`,
      subject: `Confirm subscription(s) to ${list.name}`,
      lists: [list.id],
      from_email: fromEmail,
      content_type: 'richtext',
      messenger: 'email',
      type: 'optin',
    },
  });
}

export function copyText(text, toast) {
  if (!navigator.clipboard) {
    toast('The browser does not allow copying to the clipboard.', 'error');
    return;
  }
  navigator.clipboard.writeText(String(text))
    .then(() => toast('Copied.'))
    .catch(() => toast('Could not copy to the clipboard.', 'error'));
}
