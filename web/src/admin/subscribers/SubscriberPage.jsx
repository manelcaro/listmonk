import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Eye, List, Pencil, Sun, Undo2 } from 'lucide-react';
import { api, asRows } from '../../api.js';
import { t, tc, ts } from '../../i18n.js';
import { Check, Field, Loading, Modal, Notice, PageHead, Table, Tag, confirmAction, formatDate, useAction, useLoad, useToast , Button } from '../../ui.jsx';
import { COLORS, LineChart, toPoints } from '../lists/charts.jsx';
import { copyText } from '../lists/common.jsx';
import { useSession } from '../session.jsx';
import { BounceMetaModal, LISTS_PATH, ListPicker, ManageListsModal, StatusTag, parseLists } from './common.jsx';

const ATTRIBS_EXAMPLE = '{"job": "developer", "location": "Mars", "has_rocket": true}';

function initials(value) {
  const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

export function Subscriber() {
  const { id, tab } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('subscribers:manage');
  const canBounces = can('bounces:get');
  const isNew = !id;

  const state = useLoad(isNew ? null : `/api/subscribers/${id}`);
  const listsState = useLoad(LISTS_PATH);
  const allLists = asRows(listsState.data);
  const sub = state.data;
  const subs = parseLists(sub?.lists);
  useEffect(() => {
    if (isNew) return;
    document.title = `${sub?.email || t('globals.terms.subscriber')} - listmonk`;
  }, [isNew, sub?.email]);

  if (isNew) {
    return (
      <>
        <PageHead title={t('subscribers.newSubscriber')}>
          <Link to="/admin/subscribers">{t('subscribers.backToSubscribers')}</Link>
        </PageHead>
        {!canManage ? <Notice error={t('subscribers.noPermissionCreate')} /> : null}
        <Notice error={listsState.error} />
        <DetailsForm
          isNew
          allLists={allLists}
          canSave={canManage}
          onSaved={(data) => {
            toast(ts('globals.messages.created', { name: data.email }));
            navigate(`/admin/subscribers/${data.id}`);
          }}
        />
      </>
    );
  }

  const tabs = [
    { id: 'view', label: t('globals.buttons.view'), icon: Eye },
    { id: 'edit', label: t('globals.buttons.edit'), icon: Pencil },
    { id: 'lists', label: `${t('globals.terms.lists')} (${subs.length})`, icon: List },
    ...(canBounces ? [{ id: 'bounces', label: t('globals.terms.bounces'), icon: Undo2 }] : []),
  ];
  const requested = { details: 'edit', activity: 'view' }[tab] || tab;
  const active = tabs.some((x) => x.id === requested) ? requested : 'view';
  const base = `/admin/subscribers/${id}`;

  return (
    <>
      <Loading state={state} />

      {sub ? (
        <>
          <p className="mb-2 text-sm text-muted-foreground">
            <Link to="/admin/subscribers">{t('globals.terms.subscribers')}</Link>
            <span> / {sub.email}</span>
          </p>
          <div className="mb-3 flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#dbeafe] text-sm font-semibold text-[#175cd3]">{initials(sub.name || sub.email)}</span>
            <h1 className="m-0 text-2xl font-semibold">{sub.email}</h1>
            {sub.status !== 'enabled' ? <StatusTag status={sub.status} /> : null}
          </div>
          <div className="mb-4 inline-flex rounded-md border border-border bg-background p-0.5">
            {tabs.map((item) => {
              const on = active === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={on ? 'page' : undefined}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 py-1.5 text-sm ${on ? 'bg-card text-foreground shadow-sm' : 'bg-transparent text-muted-foreground'}`}
                  onClick={() => navigate(item.id === 'view' ? base : `${base}/${item.id}`)}
                >
                  <Icon className="size-4" strokeWidth={2} />
                  {item.label}
                </button>
              );
            })}
          </div>
          {active === 'view' || active === 'edit' ? (
            <div className="flex flex-col gap-4">
              <div className="rounded-md border border-border bg-card p-4">
                <h2 className="m-0 mb-3 text-base font-medium">{tc('globals.terms.subscriber', 1)}</h2>
                <div className="flex flex-wrap items-start gap-3">
                  <div>
                    <div className="text-lg font-semibold">{sub.name || sub.email}</div>
                    <p className="m-0 text-sm text-muted-foreground">{t('globals.fields.createdAt')} {formatDate(sub.created_at)}</p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {subs.map((l) => <Tag key={l.id} kind={l.subscription_status === 'confirmed' ? 'ok' : ''}>{l.name}</Tag>)}
                  </div>
                  <span className="flex-1" />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" title={t('globals.messages.clickToCopy')} variant="outline" size="sm" onClick={() => copyText(sub.id, toast)}>{t('globals.fields.id')} {sub.id}</Button>
                    <Button type="button" title={t('globals.messages.clickToCopy')} variant="outline" size="sm" onClick={() => copyText(sub.uuid, toast)}>{t('globals.fields.uuid')} {sub.uuid}</Button>
                  </div>
                </div>
              </div>
              <ActivityTab id={sub.id} canManage={canManage} />
            </div>
          ) : null}
          {active === 'edit' && canManage ? (
            <Modal wide className="bg-background" title={t('globals.buttons.edit')} onClose={() => navigate(base)}>
              <DetailsForm
                key={sub.updated_at || sub.id}
                sub={sub}
                allLists={allLists}
                canSave={canManage}
                onSaved={(data) => {
                  toast(ts('globals.messages.updated', { name: data.email }));
                  state.reload();
                  navigate(base);
                }}
              />
            </Modal>
          ) : null}
          {active === 'lists' ? <ListsTab sub={sub} subs={subs} allLists={allLists} canManage={canManage} reload={state.reload} /> : null}
          {active === 'bounces' ? <BouncesTab id={sub.id} canManage={can('bounces:manage')} /> : null}
        </>
      ) : null}
    </>
  );
}

export function DetailsForm({ sub, isNew, allLists, canSave, onSaved, formId, onBusy }) {
  const subs = parseLists(sub?.lists);
  const [form, setForm] = useState(() => ({
    email: sub?.email || '',
    name: sub?.name || '',
    status: sub?.status || 'enabled',
    lists: subs.filter((l) => !l.restricted).map((l) => l.id),
    preconfirm: false,
    attribs: JSON.stringify(sub?.attribs || {}, null, 2),
  }));
  const { busy, error, setError, run } = useAction();
  useEffect(() => {
    onBusy?.(busy);
  }, [busy, onBusy]);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const known = [...subs, ...allLists];
  const hasDouble = form.lists.some((lid) => known.find((l) => l.id === lid)?.optin === 'double');
  const statusOf = (lid) => subs.find((l) => l.id === lid)?.subscription_status || '';

  const submit = (e) => {
    e.preventDefault();
    let attribs = {};
    if (form.attribs.trim()) {
      try {
        attribs = JSON.parse(form.attribs);
      } catch (err) {
        setError(`${t('subscribers.invalidJSON')} ${err.message}`);
        return;
      }
      if (!attribs || typeof attribs !== 'object' || Array.isArray(attribs)) {
        setError(ts('subscribers.attribsNotObject', { example: '{"city": "Bengaluru"}' }));
        return;
      }
    }
    const body = {
      email: form.email.trim(),
      name: form.name.trim(),
      status: form.status,
      attribs,
      lists: form.lists,
      preconfirm_subscriptions: form.preconfirm && hasDouble,
    };
    run(async () => {
      const data = isNew
        ? await api('/api/subscribers', { method: 'POST', body })
        : await api(`/api/subscribers/${sub.id}`, { method: 'PUT', body });
      onSaved(data);
    });
  };

  const restricted = subs.filter((l) => l.restricted);

  return (
    <form id={formId} onSubmit={submit} className="rounded-md border border-border bg-card p-4">
      <Notice error={error} />
      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
        <Field label={t('globals.fields.email')}>
          <input type="email" required maxLength={200} value={form.email} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set('email')(e.target.value)} disabled={!canSave} autoFocus={isNew} />
        </Field>
        <Field label={t('globals.fields.name')}>
          <input maxLength={200} value={form.name} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set('name')(e.target.value)} disabled={!canSave} />
        </Field>
      </div>
      <Field className="!my-0 w-full" label={t('globals.fields.status')}>
        <select value={form.status} title={form.status === 'deleted' ? t('subscribers.deletedHelp') : t('subscribers.blocklistedHelp')} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set('status')(e.target.value)} disabled={!canSave || form.status === 'deleted'}>
          {form.status === 'deleted' ? <option value="deleted">{t('globals.terms.deleted')}</option> : (
            <>
              <option value="enabled">{t('globals.terms.enabled')}</option>
              <option value="disabled">{t('globals.terms.disabled')}</option>
              <option value="blocklisted">{t('globals.terms.blocklisted')}</option>
              {!isNew ? <option value="deleted">{t('globals.terms.deleted')}</option> : null}
            </>
          )}
        </select>
      </Field>
      <div className="my-2 flex flex-col gap-1.5">
        <span>{t('globals.terms.lists')}</span>
        <ListPicker lists={allLists} known={subs} value={form.lists} onChange={set('lists')} statusOf={statusOf} disabled={!canSave} />
        {restricted.length ? <small className="text-muted-foreground">{tc('subscribers.restrictedKept', restricted.length)}</small> : null}
        {!isNew ? <small className="text-muted-foreground"> {t('subscribers.removeListHelp')}</small> : null}
      </div>
      <Check
        label={t('subscribers.preconfirmLabel')}
        checked={form.preconfirm && hasDouble}
        disabled={!hasDouble || !canSave}
        onChange={set('preconfirm')}
      />
      <Field className="!my-0 w-full" label={t('subscribers.attribsJson')}>
        <textarea className="min-h-24 w-full rounded-md border border-input bg-background p-2 font-mono text-sm" style={{ minHeight: '10rem' }} title={ts('subscribers.attribsJsonHelp', { example: ATTRIBS_EXAMPLE })} value={form.attribs} onChange={(e) => set('attribs')(e.target.value)} disabled={!canSave} spellCheck={false} />
      </Field>
      {canSave && !formId ? (
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <Button type="submit" disabled={busy} variant="default">{busy ? t('globals.buttons.saving') : isNew ? t('subscribers.create') : t('globals.buttons.save')}</Button>
        </div>
      ) : null}
    </form>
  );
}

function ListsTab({ sub, subs, allLists, canManage, reload }) {
  const toast = useToast();
  const [manageOpen, setManageOpen] = useState(false);
  const { busy, error, run } = useAction();

  const change = (action, listID, status, message) => {
    if (!confirmAction(message)) return;
    run(async () => {
      await api('/api/subscribers/lists', { method: 'PUT', body: { ids: [sub.id], action, target_list_ids: [listID], status: status || '' } });
      toast(t('subscribers.listChangeApplied'));
      reload();
    });
  };

  const onManage = async (payload) => {
    await api('/api/subscribers/lists', { method: 'PUT', body: { ...payload, ids: [sub.id] } });
    setManageOpen(false);
    toast(t('subscribers.listChangeApplied'));
    reload();
  };

  const columns = [
    {
      key: 'name',
      label: t('globals.terms.list'),
      render: (l) => (l.restricted ? <span className="text-muted-foreground">{l.name}</span> : <Link to={`/admin/lists/${l.id}`}>{l.name}</Link>),
    },
    { key: 'optin', label: t('lists.optin'), render: (l) => <Tag kind={l.optin === 'double' ? 'info' : ''}>{l.optin === 'double' || l.optin === 'single' ? t(`lists.optins.${l.optin}`) : l.optin}</Tag> },
    {
      key: 'subscription_status',
      label: t('globals.fields.status'),
      render: (l) => (l.optin === 'single' && l.subscription_status === 'unconfirmed' ? <span className="text-muted-foreground">-</span> : <StatusTag status={l.subscription_status} />),
    },
    { key: 'subscription_created_at', label: t('globals.terms.subscribed'), render: (l) => formatDate(l.subscription_created_at) },
    { key: 'subscription_updated_at', label: t('globals.fields.updatedAt'), render: (l) => formatDate(l.subscription_updated_at) },
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (l) => (l.restricted ? null : (
        <>
          {l.optin === 'double' && l.subscription_status === 'unconfirmed' ? (
            <Button type="button" disabled={busy} variant="outline" size="sm" onClick={() => change('add', l.id, 'confirmed', ts('subscribers.confirmConfirmSub', { name: l.name }))}>{t('globals.buttons.confirm')}</Button>
          ) : null}
          {l.subscription_status === 'unsubscribed' ? (
            <Button type="button" disabled={busy} variant="outline" size="sm" onClick={() => change('add', l.id, 'unconfirmed', ts('subscribers.confirmResubscribe', { name: l.name }))}>{t('subscribers.reSubscribe')}</Button>
          ) : (
            <Button type="button" disabled={busy} variant="outline" size="sm" onClick={() => change('unsubscribe', l.id, '', ts('subscribers.confirmUnsubscribe', { name: l.name }))}>{t('globals.buttons.unsubscribe')}</Button>
          )}
          <Button type="button" disabled={busy} variant="destructive" size="sm" onClick={() => change('remove', l.id, '', ts('subscribers.confirmRemoveSub', { name: l.name }))}>{t('globals.buttons.remove')}</Button>
        </>
      )),
    });
  }

  return (
    <>
      {canManage ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="flex-1" />
          <Button type="button" variant="default" onClick={() => setManageOpen(true)}>{t('subscribers.manageLists')}</Button>
        </div>
      ) : null}
      <Notice error={error} />
      <Table rows={subs} columns={columns} empty={t('subscribers.noSubscriptions')} />
      {manageOpen ? (
        <ManageListsModal target={sub.email} lists={allLists} onSubmit={onManage} onClose={() => setManageOpen(false)} />
      ) : null}
    </>
  );
}

function BouncesTab({ id, canManage }) {
  const toast = useToast();
  const state = useLoad(`/api/subscribers/${id}/bounces`);
  const rows = asRows(state.data);
  const [meta, setMeta] = useState(null);
  const { busy, error, run } = useAction();

  const onClear = () => {
    if (!confirmAction(tc('subscribers.confirmDeleteBounces', rows.length))) return;
    run(async () => {
      await api(`/api/subscribers/${id}/bounces`, { method: 'DELETE' });
      toast(t('subscribers.bouncesDeleted'));
      state.reload();
    });
  };

  const columns = [
    { key: 'type', label: t('globals.fields.type'), render: (b) => <StatusTag status={b.type} /> },
    { key: 'source', label: t('globals.fields.source') },
    {
      key: 'campaign',
      label: t('globals.terms.campaign'),
      render: (b) => (b.campaign?.id ? <Link to={`/admin/campaigns/${b.campaign.id}`}>{b.campaign.name}</Link> : '-'),
    },
    { key: 'created_at', label: t('globals.fields.createdAt'), render: (b) => formatDate(b.created_at) },
    {
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (b) => <Button type="button" variant="outline" size="sm" onClick={() => setMeta(b)}>{t('subscribers.viewMeta')}</Button>,
    },
  ];

  return (
    <>
      {canManage && rows.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="flex-1" />
          <Button type="button" disabled={busy} onClick={onClear} variant="destructive">{t('subscribers.deleteAllBounces')}</Button>
        </div>
      ) : null}
      <Notice error={error} />
      <Loading state={state} />
      {state.data ? <Table rows={rows} columns={columns} empty={t('subscribers.noBounces')} /> : null}
      {meta ? <BounceMetaModal id={meta.id} title={ts('subscribers.bounceTitle', { id: meta.id, type: meta.type, source: meta.source })} onClose={() => setMeta(null)} /> : null}
    </>
  );
}

function ActivityTab({ id, canManage }) {
  const toast = useToast();
  const state = useLoad(`/api/subscribers/${id}/activity`);
  const charts = useLoad(`/api/subscribers/${id}/charts`);
  const viewSeries = useMemo(() => [{ label: t('globals.terms.views'), color: COLORS[0], points: toPoints(charts.data?.campaign_views, 'date') }], [charts.data]);
  const clickSeries = useMemo(() => [{ label: t('globals.terms.clicks'), color: COLORS[2], points: toPoints(charts.data?.link_clicks, 'date') }], [charts.data]);
  const views = parseLists(state.data?.campaign_views);
  const clicks = parseLists(state.data?.link_clicks);
  const { busy, error, run } = useAction();
  const totalViews = views.reduce((n, v) => n + (v.view_count || 0), 0);
  const totalClicks = clicks.reduce((n, c) => n + (c.click_count || 0), 0);

  const onClear = (type, confirmMessage, doneMessage) => {
    if (!confirmAction(confirmMessage)) return;
    run(async () => {
      await api(`/api/subscribers/${id}/activity/${type}`, { method: 'DELETE' });
      toast(doneMessage);
      state.reload();
      charts.reload();
    });
  };

  const campaignCell = (cid, name, subject) => (cid ? (
    <>
      <Link to={`/admin/campaigns/${cid}`}>{name}</Link>
      {subject ? <div className="text-sm text-muted-foreground">{subject}</div> : null}
    </>
  ) : '-');

  return (
    <>
      <Notice error={error} />
      <Loading state={state} />
      {state.data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-border bg-card p-4"><div className="text-sm text-muted-foreground">{t('globals.terms.campaigns')}</div><div className="mt-2 text-3xl font-semibold">{views.length}</div></div>
            <div className="rounded-md border border-border bg-card p-4"><div className="text-sm text-muted-foreground">{t('globals.terms.views')}</div><div className="mt-2 text-3xl font-semibold">{totalViews}</div></div>
            <div className="rounded-md border border-border bg-card p-4"><div className="text-sm text-muted-foreground">{t('globals.terms.clicks')}</div><div className="mt-2 text-3xl font-semibold">{totalClicks}</div></div>
          </div>

          <Notice error={charts.error} />
          {charts.data ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-md border border-border bg-card p-4">
                <h2 className="m-0 mb-3 text-base font-medium">{t('globals.terms.views')}</h2>
                {viewSeries[0].points.length ? <LineChart series={viewSeries} interval="week" legend={false} /> : (
                  <div className="flex min-h-52 flex-col items-center justify-center gap-2 text-muted-foreground">
                    <Sun className="size-6" strokeWidth={1.5} />
                    <span>{t('globals.messages.emptyState')}</span>
                  </div>
                )}
              </div>
              <div className="rounded-md border border-border bg-card p-4">
                <h2 className="m-0 mb-3 text-base font-medium">{t('globals.terms.clicks')}</h2>
                {clickSeries[0].points.length ? <LineChart series={clickSeries} interval="week" legend={false} /> : (
                  <div className="flex min-h-52 flex-col items-center justify-center gap-2 text-muted-foreground">
                    <Sun className="size-6" strokeWidth={1.5} />
                    <span>{t('globals.messages.emptyState')}</span>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <h2>{t('dashboard.campaignViews')}</h2>
            <span className="flex-1" />
            {canManage && views.length ? <Button type="button" disabled={busy} variant="destructive" size="sm" onClick={() => onClear('campaign_views', t('subscribers.confirmClearViews'), t('subscribers.viewsDeleted'))}>{t('subscribers.clearViews')}</Button> : null}
          </div>
          <Table
            rows={views}
            columns={[
              { key: 'name', label: t('globals.terms.campaign'), render: (v) => campaignCell(v.id, v.name, v.subject) },
              { key: 'view_count', label: t('globals.terms.views'), className: 'text-right' },
              { key: 'last_viewed_at', label: t('subscribers.lastViewed'), render: (v) => formatDate(v.last_viewed_at) },
            ]}
            empty={t('subscribers.noCampaignViews')}
          />

          <div className="flex flex-wrap items-center gap-3">
            <h2>{t('dashboard.linkClicks')}</h2>
            <span className="flex-1" />
            {canManage && clicks.length ? <Button type="button" disabled={busy} variant="destructive" size="sm" onClick={() => onClear('link_clicks', t('subscribers.confirmClearClicks'), t('subscribers.clicksDeleted'))}>{t('subscribers.clearClicks')}</Button> : null}
          </div>
          <Table
            rows={clicks}
            rowKey={(c) => `${c.link_id}-${c.campaign_id}`}
            columns={[
              { key: 'campaign', label: t('globals.terms.campaign'), render: (c) => campaignCell(c.campaign_id, c.campaign_name, c.campaign_subject) },
              { key: 'url', label: t('globals.terms.url'), className: 'break-all', render: (c) => <a href={c.url} target="_blank" rel="noopener noreferrer">{c.url}</a> },
              { key: 'click_count', label: t('globals.terms.clicks'), className: 'text-right' },
              { key: 'last_clicked_at', label: t('subscribers.lastClicked'), render: (c) => formatDate(c.last_clicked_at) },
            ]}
            empty={t('subscribers.noLinkClicks')}
          />
        </>
      ) : null}
    </>
  );
}
