import { Link } from 'react-router-dom';
import { Check, CircleHelp, Globe, Lock, UserRound, Users, X } from 'lucide-react';
import { api } from '../../api.js';
import { locale, t, ts } from '../../i18n.js';

export const optinLabel = (optin) => (optin === 'double' ? t('lists.optins.double') : t('lists.optins.single'));

function Pill({ to, title, className, children }) {
  const body = (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>
      {children}
    </span>
  );
  if (!to) return body;
  return <Link to={to} title={title} className="no-underline">{body}</Link>;
}

export function TypeTags({ list, filterable = true }) {
  const typeLabel = list.type === 'public' ? t('globals.terms.public') : t('globals.terms.private');
  const typeTo = filterable ? `/admin/lists?type=${list.type}` : '';
  const optinTo = filterable ? `/admin/lists?optin=${list.optin}` : '';
  const TypeIcon = list.type === 'private' ? Lock : Globe;
  const OptinIcon = list.optin === 'double' ? Users : UserRound;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Pill
        to={typeTo}
        title={filterable ? ts('globals.messages.filterBy', { name: typeLabel }) : undefined}
        className={list.type === 'private' ? 'bg-[#fffaeb] text-[#b54708]' : 'bg-[#f2f4f7] text-[#344054]'}
      >
        <TypeIcon className="size-3" strokeWidth={2} />
        {typeLabel}
      </Pill>
      <Pill
        to={optinTo}
        title={filterable ? ts('globals.messages.filterBy', { name: optinLabel(list.optin) }) : undefined}
        className="bg-[#f2f4f7] text-[#344054]"
      >
        <OptinIcon className="size-3" strokeWidth={2} />
        {optinLabel(list.optin)}
      </Pill>
    </span>
  );
}

const STATUS_BAR = { confirmed: '#067647', unconfirmed: '#b54708', unsubscribed: '#b42318' };
const STATUS_ICON = { confirmed: Check, unconfirmed: CircleHelp, unsubscribed: X };

// Subscription status proportions of a list, as in the original lists table.
export function SubBreakdown({ list }) {
  const total = Math.max(list.subscriber_count || 0, 1);
  const counts = list.subscriber_statuses || {};
  const statuses = list.optin === 'double' ? ['confirmed', 'unconfirmed', 'unsubscribed'] : ['confirmed', 'unsubscribed'];
  const stats = statuses.map((s) => {
    const count = counts[s] || 0;
    return { status: s, count, pct: (count / total) * 100 };
  });
  return (
    <div className="mt-1">
      <div className="flex h-1 w-[140px] max-w-full overflow-hidden rounded-full bg-[#eef1f4]" role="group" aria-label={ts('lists.subStatusOf', { name: list.name })}>
        {stats.map((s) => (
          <span key={s.status} style={{ width: `${s.pct}%`, background: STATUS_BAR[s.status] }} title={`${t(`globals.terms.${s.status}`)} ${s.count.toLocaleString(locale)} (${s.pct.toFixed(0)}%)`} />
        ))}
      </div>
      <div className="mt-1 flex gap-2 text-xs text-muted-foreground">
        {stats.map((s) => {
          const Icon = STATUS_ICON[s.status];
          return (
            <Link key={s.status} to={`/admin/subscribers/lists/${list.id}?subscription_status=${s.status}`} title={`${t(`globals.terms.${s.status}`)} ${s.count.toLocaleString(locale)}`} className="inline-flex items-center gap-0.5 no-underline" style={{ color: STATUS_BAR[s.status] }}>
              <Icon className="size-3" strokeWidth={2} />
              {s.pct.toFixed(0)}%
            </Link>
          );
        })}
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
