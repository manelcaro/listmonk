import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { locale, t, ts } from '../../i18n.js';
import { Tag } from '../../ui.jsx';

export const optinLabel = (optin) => (optin === 'double' ? t('lists.optins.double') : t('lists.optins.single'));

export function TypeTags({ list, filterable = true }) {
  const typeLabel = list.type === 'public' ? t('globals.terms.public') : t('globals.terms.private');
  const type = <Tag kind={list.type === 'public' ? 'info' : ''}>{typeLabel}</Tag>;
  const optin = <Tag kind={list.optin === 'double' ? 'ok' : ''}>{optinLabel(list.optin)}</Tag>;
  if (!filterable) return <>{type}{optin}</>;
  return (
    <>
      <Link to={`/admin/lists?type=${list.type}`} title={ts('globals.messages.filterBy', { name: typeLabel })}>{type}</Link>
      <Link to={`/admin/lists?optin=${list.optin}`} title={ts('globals.messages.filterBy', { name: optinLabel(list.optin) })}>{optin}</Link>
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
    <div className="mt-1">
      <div className="mt-1 flex h-1.5 w-[150px] max-w-full overflow-hidden rounded-full bg-[#eef1f4]" role="group" aria-label={ts('lists.subStatusOf', { name: list.name })}>
        {stats.map((s) => (
          <span key={s.status} className={s.status} style={{ width: `${s.pct}%` }} title={`${t(`globals.terms.${s.status}`)} ${s.count.toLocaleString(locale)} (${s.pct.toFixed(0)}%)`} />
        ))}
      </div>
      <div className="mt-1 flex gap-2 text-xs text-muted-foreground">
        {stats.map((s) => (
          <Link key={s.status} to={`/admin/subscribers/lists/${list.id}?subscription_status=${s.status}`} title={`${t(`globals.terms.${s.status}`)} ${s.count.toLocaleString(locale)}`}>
            {t(`globals.terms.${s.status}`)} {s.pct.toFixed(0)}%
          </Link>
        ))}
      </div>
    </div>
  );
}

export function normalizeTags(text) {
  return text.split(',').map((tag) => tag.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean);
}

export async function createOptinCampaign(list, fromEmail) {
  return api('/api/campaigns', {
    method: 'POST',
    body: {
      name: ts('lists.optinTo', { name: list.name }),
      subject: ts('lists.confirmSub', { name: list.name }),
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
    toast(t('globals.messages.clipboardUnavailable'), 'error');
    return;
  }
  navigator.clipboard.writeText(String(text))
    .then(() => toast(t('globals.messages.copied')))
    .catch(() => toast(t('globals.messages.copyFailed'), 'error'));
}
