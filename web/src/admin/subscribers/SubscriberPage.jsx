import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, asRows, download } from '../../api.js';
import { t, tc, ts } from '../../i18n.js';
import { Check, Field, Loading, Notice, PageHead, Table, Tabs, Tag, confirmAction, formatDate, useAction, useLoad, useToast } from '../../ui.jsx';
import { COLORS, LineChart, toPoints } from '../lists/charts.jsx';
import { useSession } from '../session.jsx';
import { BounceMetaModal, LISTS_PATH, ListPicker, ManageListsModal, StatusTag, parseLists } from './common.jsx';

const ATTRIBS_EXAMPLE = '{"job": "developer", "location": "Mars", "has_rocket": true}';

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
  const { busy, error, run } = useAction();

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
    { id: 'details', label: t('subscribers.details') },
    { id: 'lists', label: `${t('globals.terms.lists')} (${subs.length})` },
    ...(canBounces ? [{ id: 'bounces', label: t('globals.terms.bounces') }] : []),
    { id: 'activity', label: t('globals.terms.activity') },
  ];
  const active = tabs.some((x) => x.id === tab) ? tab : 'details';
  const base = `/admin/subscribers/${id}`;
  const blocklisted = sub?.status === 'blocklisted';
  const hasOptinSub = subs.some((l) => l.optin === 'double' && !l.restricted);

  const onSendOptin = () => {
    if (!confirmAction(ts('subscribers.confirmSendOptin', { email: sub.email }))) return;
    run(async () => {
      await api(`/api/subscribers/${id}/optin`, { method: 'POST' });
      toast(t('subscribers.sentOptinConfirm'));
    });
  };

  const onBlocklist = () => {
    if (!confirmAction(ts('subscribers.confirmBlocklistOne', { email: sub.email }))) return;
    run(async () => {
      await api(`/api/subscribers/${id}/blocklist`, { method: 'PUT' });
      toast(ts('subscribers.blocklistedOne', { email: sub.email }));
      state.reload();
    });
  };

  const onExport = () => run(() => download(`/api/subscribers/${id}/export`, {}, `subscriber-${id}.json`));

  const onDelete = () => {
    if (!confirmAction(ts('globals.messages.confirmDeleteNamed', { name: sub.email }))) return;
    run(async () => {
      await api(`/api/subscribers/${id}`, { method: 'DELETE' });
      toast(ts('globals.messages.deleted', { name: sub.email }));
      navigate('/admin/subscribers');
    });
  };

  return (
    <>
      <PageHead title={sub ? sub.email : t('globals.terms.subscriber')}>
        {sub && sub.status !== 'enabled' ? <StatusTag status={sub.status} /> : null}
        <Link to="/admin/subscribers">{t('subscribers.backToSubscribers')}</Link>
        {sub && canManage && !blocklisted ? (
          <button type="button" className="secondary" disabled={busy || !hasOptinSub} title={hasOptinSub ? '' : t('subscribers.noDoubleOptin')} onClick={onSendOptin}>
            {t('subscribers.sendOptinConfirm')}
          </button>
        ) : null}
        {sub && canManage && !blocklisted ? <button type="button" className="secondary" disabled={busy} onClick={onBlocklist}>{t('globals.terms.blocklist')}</button> : null}
        {sub ? <button type="button" className="secondary" disabled={busy} onClick={onExport}>{t('globals.buttons.downloadData')}</button> : null}
        {sub && canManage ? <button type="button" className="danger" disabled={busy} onClick={onDelete}>{t('globals.buttons.delete')}</button> : null}
      </PageHead>

      <Notice error={error} />
      <Loading state={state} />

      {sub ? (
        <>
          <div className="sub-meta small muted">
            <span>{t('globals.fields.id')} <code>{sub.id}</code></span>
            <span>{t('globals.fields.uuid')} <code>{sub.uuid}</code></span>
            <span>{t('globals.fields.createdAt')} {formatDate(sub.created_at)}</span>
            <span>{t('globals.fields.updatedAt')} {formatDate(sub.updated_at)}</span>
          </div>
          <Tabs tabs={tabs} active={active} onChange={(next) => navigate(next === 'details' ? base : `${base}/${next}`)} />
          {active === 'details' ? (
            <DetailsForm
              key={sub.updated_at || sub.id}
              sub={sub}
              allLists={allLists}
              canSave={canManage}
              onSaved={(data) => {
                toast(ts('globals.messages.updated', { name: data.email }));
                state.reload();
              }}
            />
          ) : null}
          {active === 'lists' ? <ListsTab sub={sub} subs={subs} allLists={allLists} canManage={canManage} reload={state.reload} /> : null}
          {active === 'bounces' ? <BouncesTab id={sub.id} canManage={can('bounces:manage')} /> : null}
          {active === 'activity' ? <ActivityTab id={sub.id} canManage={canManage} /> : null}
        </>
      ) : null}
    </>
  );
}

function DetailsForm({ sub, isNew, allLists, canSave, onSaved }) {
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
    <form onSubmit={submit} className="box">
      <Notice error={error} />
      <div className="grid two">
        <Field label={t('globals.fields.email')}>
          <input type="email" required maxLength={200} value={form.email} onChange={(e) => set('email')(e.target.value)} disabled={!canSave} autoFocus={isNew} />
        </Field>
        <Field label={t('globals.fields.name')}>
          <input maxLength={200} value={form.name} onChange={(e) => set('name')(e.target.value)} disabled={!canSave} />
        </Field>
      </div>
      <Field label={t('globals.fields.status')} help={t('subscribers.blocklistedHelp')}>
        <select value={form.status} onChange={(e) => set('status')(e.target.value)} disabled={!canSave}>
          <option value="enabled">{t('globals.terms.enabled')}</option>
          <option value="disabled">{t('globals.terms.disabled')}</option>
          <option value="blocklisted">{t('globals.terms.blocklisted')}</option>
        </select>
      </Field>
      <div className="field">
        <span>{t('globals.terms.lists')}</span>
        <ListPicker lists={allLists} known={subs} value={form.lists} onChange={set('lists')} statusOf={statusOf} disabled={!canSave} />
        {restricted.length ? <small className="muted">{tc('subscribers.restrictedKept', restricted.length)}</small> : null}
        {!isNew ? <small className="muted"> {t('subscribers.removeListHelp')}</small> : null}
      </div>
      <Check
        label={t('subscribers.preconfirmLabel')}
        checked={form.preconfirm && hasDouble}
        disabled={!hasDouble || !canSave}
        onChange={set('preconfirm')}
      />
      <Field label={t('subscribers.attribsJson')} help={ts('subscribers.attribsJsonHelp', { example: ATTRIBS_EXAMPLE })}>
        <textarea className="code" style={{ minHeight: '10rem' }} value={form.attribs} onChange={(e) => set('attribs')(e.target.value)} disabled={!canSave} spellCheck={false} />
      </Field>
      {canSave ? (
        <div className="row end">
          <button type="submit" disabled={busy}>{busy ? t('globals.buttons.saving') : isNew ? t('subscribers.create') : t('globals.buttons.save')}</button>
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
      render: (l) => (l.restricted ? <span className="muted">{l.name}</span> : <Link to={`/admin/lists/${l.id}`}>{l.name}</Link>),
    },
    { key: 'optin', label: t('lists.optin'), render: (l) => <Tag kind={l.optin === 'double' ? 'info' : ''}>{l.optin === 'double' || l.optin === 'single' ? t(`lists.optins.${l.optin}`) : l.optin}</Tag> },
    {
      key: 'subscription_status',
      label: t('globals.fields.status'),
      render: (l) => (l.optin === 'single' && l.subscription_status === 'unconfirmed' ? <span className="muted">-</span> : <StatusTag status={l.subscription_status} />),
    },
    { key: 'subscription_created_at', label: t('globals.terms.subscribed'), render: (l) => formatDate(l.subscription_created_at) },
    { key: 'subscription_updated_at', label: t('globals.fields.updatedAt'), render: (l) => formatDate(l.subscription_updated_at) },
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      className: 'actions',
      render: (l) => (l.restricted ? null : (
        <>
          {l.optin === 'double' && l.subscription_status === 'unconfirmed' ? (
            <button type="button" className="small secondary" disabled={busy} onClick={() => change('add', l.id, 'confirmed', ts('subscribers.confirmConfirmSub', { name: l.name }))}>{t('globals.buttons.confirm')}</button>
          ) : null}
          {l.subscription_status === 'unsubscribed' ? (
            <button type="button" className="small secondary" disabled={busy} onClick={() => change('add', l.id, 'unconfirmed', ts('subscribers.confirmResubscribe', { name: l.name }))}>{t('subscribers.reSubscribe')}</button>
          ) : (
            <button type="button" className="small secondary" disabled={busy} onClick={() => change('unsubscribe', l.id, '', ts('subscribers.confirmUnsubscribe', { name: l.name }))}>{t('globals.buttons.unsubscribe')}</button>
          )}
          <button type="button" className="small danger" disabled={busy} onClick={() => change('remove', l.id, '', ts('subscribers.confirmRemoveSub', { name: l.name }))}>{t('globals.buttons.remove')}</button>
        </>
      )),
    });
  }

  return (
    <>
      {canManage ? (
        <div className="toolbar">
          <span className="spacer" />
          <button type="button" onClick={() => setManageOpen(true)}>{t('subscribers.manageLists')}</button>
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
      className: 'actions',
      render: (b) => <button type="button" className="small secondary" onClick={() => setMeta(b)}>{t('subscribers.viewMeta')}</button>,
    },
  ];

  return (
    <>
      {canManage && rows.length ? (
        <div className="toolbar">
          <span className="spacer" />
          <button type="button" className="danger" disabled={busy} onClick={onClear}>{t('subscribers.deleteAllBounces')}</button>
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
      {subject ? <div className="small muted">{subject}</div> : null}
    </>
  ) : '-');

  return (
    <>
      <Notice error={error} />
      <Loading state={state} />
      {state.data ? (
        <>
          <div className="grid">
            <div className="box"><div className="muted small">{t('subscribers.campaignsViewed')}</div><div className="stat">{views.length}</div></div>
            <div className="box"><div className="muted small">{t('globals.terms.views')}</div><div className="stat">{totalViews}</div></div>
            <div className="box"><div className="muted small">{t('globals.terms.clicks')}</div><div className="stat">{totalClicks}</div></div>
          </div>

          <Notice error={charts.error} />
          {charts.data ? (
            <div className="grid two" style={{ margin: '1rem 0' }}>
              <div className="box">
                <h3 style={{ marginTop: 0 }}>{t('globals.terms.views')} <span className="muted small">({t('subscribers.last12MonthsWeekly')})</span></h3>
                <LineChart series={viewSeries} interval="week" legend={false} />
              </div>
              <div className="box">
                <h3 style={{ marginTop: 0 }}>{t('globals.terms.clicks')} <span className="muted small">({t('subscribers.last12MonthsWeekly')})</span></h3>
                <LineChart series={clickSeries} interval="week" legend={false} />
              </div>
            </div>
          ) : null}

          <div className="row">
            <h2>{t('dashboard.campaignViews')}</h2>
            <span className="spacer" />
            {canManage && views.length ? <button type="button" className="small danger" disabled={busy} onClick={() => onClear('campaign_views', t('subscribers.confirmClearViews'), t('subscribers.viewsDeleted'))}>{t('subscribers.clearViews')}</button> : null}
          </div>
          <Table
            rows={views}
            columns={[
              { key: 'name', label: t('globals.terms.campaign'), render: (v) => campaignCell(v.id, v.name, v.subject) },
              { key: 'view_count', label: t('globals.terms.views'), className: 'num' },
              { key: 'last_viewed_at', label: t('subscribers.lastViewed'), render: (v) => formatDate(v.last_viewed_at) },
            ]}
            empty={t('subscribers.noCampaignViews')}
          />

          <div className="row">
            <h2>{t('dashboard.linkClicks')}</h2>
            <span className="spacer" />
            {canManage && clicks.length ? <button type="button" className="small danger" disabled={busy} onClick={() => onClear('link_clicks', t('subscribers.confirmClearClicks'), t('subscribers.clicksDeleted'))}>{t('subscribers.clearClicks')}</button> : null}
          </div>
          <Table
            rows={clicks}
            rowKey={(c) => `${c.link_id}-${c.campaign_id}`}
            columns={[
              { key: 'campaign', label: t('globals.terms.campaign'), render: (c) => campaignCell(c.campaign_id, c.campaign_name, c.campaign_subject) },
              { key: 'url', label: t('globals.terms.url'), className: 'url', render: (c) => <a href={c.url} target="_blank" rel="noopener noreferrer">{c.url}</a> },
              { key: 'click_count', label: t('globals.terms.clicks'), className: 'num' },
              { key: 'last_clicked_at', label: t('subscribers.lastClicked'), render: (c) => formatDate(c.last_clicked_at) },
            ]}
            empty={t('subscribers.noLinkClicks')}
          />
        </>
      ) : null}
    </>
  );
}
