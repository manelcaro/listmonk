import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, asRows, download } from '../../api.js';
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
        <PageHead title="New subscriber">
          <Link to="/admin/subscribers">Back to subscribers</Link>
        </PageHead>
        {!canManage ? <Notice error="You do not have permission to create subscribers." /> : null}
        <Notice error={listsState.error} />
        <DetailsForm
          isNew
          allLists={allLists}
          canSave={canManage}
          onSaved={(data) => {
            toast(`Subscriber ${data.email} created.`);
            navigate(`/admin/subscribers/${data.id}`);
          }}
        />
      </>
    );
  }

  const tabs = [
    { id: 'details', label: 'Details' },
    { id: 'lists', label: `Lists (${subs.length})` },
    ...(canBounces ? [{ id: 'bounces', label: 'Bounces' }] : []),
    { id: 'activity', label: 'Activity' },
  ];
  const active = tabs.some((t) => t.id === tab) ? tab : 'details';
  const base = `/admin/subscribers/${id}`;
  const blocklisted = sub?.status === 'blocklisted';
  const hasOptinSub = subs.some((l) => l.optin === 'double' && !l.restricted);

  const onSendOptin = () => {
    if (!confirmAction(`Send an opt-in confirmation e-mail to ${sub.email}?`)) return;
    run(async () => {
      await api(`/api/subscribers/${id}/optin`, { method: 'POST' });
      toast('Opt-in confirmation e-mail sent.');
    });
  };

  const onBlocklist = () => {
    if (!confirmAction(`Blocklist ${sub.email}? The subscriber is unsubscribed from all lists.`)) return;
    run(async () => {
      await api(`/api/subscribers/${id}/blocklist`, { method: 'PUT' });
      toast(`${sub.email} blocklisted.`);
      state.reload();
    });
  };

  const onExport = () => run(() => download(`/api/subscribers/${id}/export`, {}, `subscriber-${id}.json`));

  const onDelete = () => {
    if (!confirmAction(`Delete the subscriber ${sub.email}? This cannot be undone.`)) return;
    run(async () => {
      await api(`/api/subscribers/${id}`, { method: 'DELETE' });
      toast(`Subscriber ${sub.email} deleted.`);
      navigate('/admin/subscribers');
    });
  };

  return (
    <>
      <PageHead title={sub ? sub.email : 'Subscriber'}>
        {sub && sub.status !== 'enabled' ? <StatusTag status={sub.status} /> : null}
        <Link to="/admin/subscribers">Back to subscribers</Link>
        {sub && canManage && !blocklisted ? (
          <button type="button" className="secondary" disabled={busy || !hasOptinSub} title={hasOptinSub ? '' : 'The subscriber has no double opt-in lists.'} onClick={onSendOptin}>
            Send opt-in e-mail
          </button>
        ) : null}
        {sub && canManage && !blocklisted ? <button type="button" className="secondary" disabled={busy} onClick={onBlocklist}>Blocklist</button> : null}
        {sub ? <button type="button" className="secondary" disabled={busy} onClick={onExport}>Export data</button> : null}
        {sub && canManage ? <button type="button" className="danger" disabled={busy} onClick={onDelete}>Delete</button> : null}
      </PageHead>

      <Notice error={error} />
      <Loading state={state} />

      {sub ? (
        <>
          <div className="sub-meta small muted">
            <span>ID <code>{sub.id}</code></span>
            <span>UUID <code>{sub.uuid}</code></span>
            <span>Created {formatDate(sub.created_at)}</span>
            <span>Updated {formatDate(sub.updated_at)}</span>
          </div>
          <Tabs tabs={tabs} active={active} onChange={(t) => navigate(t === 'details' ? base : `${base}/${t}`)} />
          {active === 'details' ? (
            <DetailsForm
              key={sub.updated_at || sub.id}
              sub={sub}
              allLists={allLists}
              canSave={canManage}
              onSaved={(data) => {
                toast(`Subscriber ${data.email} updated.`);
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
        setError(`Attributes are not valid JSON: ${err.message}`);
        return;
      }
      if (!attribs || typeof attribs !== 'object' || Array.isArray(attribs)) {
        setError('Attributes must be a JSON object, for example {"city": "Bengaluru"}.');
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
        <Field label="E-mail">
          <input type="email" required maxLength={200} value={form.email} onChange={(e) => set('email')(e.target.value)} disabled={!canSave} autoFocus={isNew} />
        </Field>
        <Field label="Name">
          <input maxLength={200} value={form.name} onChange={(e) => set('name')(e.target.value)} disabled={!canSave} />
        </Field>
      </div>
      <Field label="Status" help="Blocklisted subscribers never receive e-mails and are unsubscribed from all lists.">
        <select value={form.status} onChange={(e) => set('status')(e.target.value)} disabled={!canSave}>
          <option value="enabled">Enabled</option>
          <option value="disabled">Disabled</option>
          <option value="blocklisted">Blocklisted</option>
        </select>
      </Field>
      <div className="field">
        <span>Lists</span>
        <ListPicker lists={allLists} known={subs} value={form.lists} onChange={set('lists')} statusOf={statusOf} disabled={!canSave} />
        {restricted.length ? <small className="muted">{restricted.length} subscription(s) to lists you cannot access are kept as they are.</small> : null}
        {!isNew ? <small className="muted"> Removing a list here deletes the subscription. New subscriptions start as unconfirmed on double opt-in lists.</small> : null}
      </div>
      <Check
        label="Preconfirm subscriptions (double opt-in lists are marked confirmed and no opt-in e-mail is sent)"
        checked={form.preconfirm && hasDouble}
        disabled={!hasDouble || !canSave}
        onChange={set('preconfirm')}
      />
      <Field label="Attributes (JSON)" help={`Custom attributes as a JSON object, for example ${ATTRIBS_EXAMPLE}`}>
        <textarea className="code" style={{ minHeight: '10rem' }} value={form.attribs} onChange={(e) => set('attribs')(e.target.value)} disabled={!canSave} spellCheck={false} />
      </Field>
      {canSave ? (
        <div className="row end">
          <button type="submit" disabled={busy}>{busy ? 'Saving.' : isNew ? 'Create' : 'Save'}</button>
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
      toast('List changes applied.');
      reload();
    });
  };

  const onManage = async (payload) => {
    await api('/api/subscribers/lists', { method: 'PUT', body: { ...payload, ids: [sub.id] } });
    setManageOpen(false);
    toast('List changes applied.');
    reload();
  };

  const columns = [
    {
      key: 'name',
      label: 'List',
      render: (l) => (l.restricted ? <span className="muted">{l.name}</span> : <Link to={`/admin/lists/${l.id}`}>{l.name}</Link>),
    },
    { key: 'optin', label: 'Opt-in', render: (l) => <Tag kind={l.optin === 'double' ? 'info' : ''}>{l.optin}</Tag> },
    {
      key: 'subscription_status',
      label: 'Status',
      render: (l) => (l.optin === 'single' && l.subscription_status === 'unconfirmed' ? <span className="muted">-</span> : <StatusTag status={l.subscription_status} />),
    },
    { key: 'subscription_created_at', label: 'Subscribed', render: (l) => formatDate(l.subscription_created_at) },
    { key: 'subscription_updated_at', label: 'Updated', render: (l) => formatDate(l.subscription_updated_at) },
  ];
  if (canManage) {
    columns.push({
      key: 'actions',
      label: '',
      className: 'actions',
      render: (l) => (l.restricted ? null : (
        <>
          {l.optin === 'double' && l.subscription_status === 'unconfirmed' ? (
            <button type="button" className="small secondary" disabled={busy} onClick={() => change('add', l.id, 'confirmed', `Confirm the subscription to ${l.name}?`)}>Confirm</button>
          ) : null}
          {l.subscription_status === 'unsubscribed' ? (
            <button type="button" className="small secondary" disabled={busy} onClick={() => change('add', l.id, 'unconfirmed', `Resubscribe to ${l.name}?`)}>Resubscribe</button>
          ) : (
            <button type="button" className="small secondary" disabled={busy} onClick={() => change('unsubscribe', l.id, '', `Unsubscribe from ${l.name}?`)}>Unsubscribe</button>
          )}
          <button type="button" className="small danger" disabled={busy} onClick={() => change('remove', l.id, '', `Remove the subscription to ${l.name}?`)}>Remove</button>
        </>
      )),
    });
  }

  return (
    <>
      {canManage ? (
        <div className="toolbar">
          <span className="spacer" />
          <button type="button" onClick={() => setManageOpen(true)}>Manage lists</button>
        </div>
      ) : null}
      <Notice error={error} />
      <Table rows={subs} columns={columns} empty="The subscriber has no subscriptions." />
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
    if (!confirmAction(`Delete all ${rows.length} bounce(s) of this subscriber?`)) return;
    run(async () => {
      await api(`/api/subscribers/${id}/bounces`, { method: 'DELETE' });
      toast('Bounces deleted.');
      state.reload();
    });
  };

  const columns = [
    { key: 'type', label: 'Type', render: (b) => <StatusTag status={b.type} /> },
    { key: 'source', label: 'Source' },
    {
      key: 'campaign',
      label: 'Campaign',
      render: (b) => (b.campaign?.id ? <Link to={`/admin/campaigns/${b.campaign.id}`}>{b.campaign.name}</Link> : '-'),
    },
    { key: 'created_at', label: 'Created', render: (b) => formatDate(b.created_at) },
    {
      key: 'actions',
      label: '',
      className: 'actions',
      render: (b) => <button type="button" className="small secondary" onClick={() => setMeta(b)}>View meta</button>,
    },
  ];

  return (
    <>
      {canManage && rows.length ? (
        <div className="toolbar">
          <span className="spacer" />
          <button type="button" className="danger" disabled={busy} onClick={onClear}>Delete all bounces</button>
        </div>
      ) : null}
      <Notice error={error} />
      <Loading state={state} />
      {state.data ? <Table rows={rows} columns={columns} empty="No bounces." /> : null}
      {meta ? <BounceMetaModal id={meta.id} title={`Bounce #${meta.id} (${meta.type}, ${meta.source})`} onClose={() => setMeta(null)} /> : null}
    </>
  );
}

function ActivityTab({ id, canManage }) {
  const toast = useToast();
  const state = useLoad(`/api/subscribers/${id}/activity`);
  const charts = useLoad(`/api/subscribers/${id}/charts`);
  const viewSeries = useMemo(() => [{ label: 'Views', color: COLORS[0], points: toPoints(charts.data?.campaign_views, 'date') }], [charts.data]);
  const clickSeries = useMemo(() => [{ label: 'Clicks', color: COLORS[2], points: toPoints(charts.data?.link_clicks, 'date') }], [charts.data]);
  const views = parseLists(state.data?.campaign_views);
  const clicks = parseLists(state.data?.link_clicks);
  const { busy, error, run } = useAction();
  const totalViews = views.reduce((n, v) => n + (v.view_count || 0), 0);
  const totalClicks = clicks.reduce((n, c) => n + (c.click_count || 0), 0);

  const onClear = (type, label) => {
    if (!confirmAction(`Delete all ${label} of this subscriber?`)) return;
    run(async () => {
      await api(`/api/subscribers/${id}/activity/${type}`, { method: 'DELETE' });
      toast(`The ${label} are deleted.`);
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
            <div className="box"><div className="muted small">Campaigns viewed</div><div className="stat">{views.length}</div></div>
            <div className="box"><div className="muted small">Views</div><div className="stat">{totalViews}</div></div>
            <div className="box"><div className="muted small">Clicks</div><div className="stat">{totalClicks}</div></div>
          </div>

          <Notice error={charts.error} />
          {charts.data ? (
            <div className="grid two" style={{ margin: '1rem 0' }}>
              <div className="box">
                <h3 style={{ marginTop: 0 }}>Views <span className="muted small">(last 12 months, weekly)</span></h3>
                <LineChart series={viewSeries} interval="week" legend={false} />
              </div>
              <div className="box">
                <h3 style={{ marginTop: 0 }}>Clicks <span className="muted small">(last 12 months, weekly)</span></h3>
                <LineChart series={clickSeries} interval="week" legend={false} />
              </div>
            </div>
          ) : null}

          <div className="row">
            <h2>Campaign views</h2>
            <span className="spacer" />
            {canManage && views.length ? <button type="button" className="small danger" disabled={busy} onClick={() => onClear('campaign_views', 'campaign views')}>Clear views</button> : null}
          </div>
          <Table
            rows={views}
            columns={[
              { key: 'name', label: 'Campaign', render: (v) => campaignCell(v.id, v.name, v.subject) },
              { key: 'view_count', label: 'Views', className: 'num' },
              { key: 'last_viewed_at', label: 'Last viewed', render: (v) => formatDate(v.last_viewed_at) },
            ]}
            empty="No campaign views."
          />

          <div className="row">
            <h2>Link clicks</h2>
            <span className="spacer" />
            {canManage && clicks.length ? <button type="button" className="small danger" disabled={busy} onClick={() => onClear('link_clicks', 'link clicks')}>Clear clicks</button> : null}
          </div>
          <Table
            rows={clicks}
            rowKey={(c) => `${c.link_id}-${c.campaign_id}`}
            columns={[
              { key: 'campaign', label: 'Campaign', render: (c) => campaignCell(c.campaign_id, c.campaign_name, c.campaign_subject) },
              { key: 'url', label: 'URL', className: 'url', render: (c) => <a href={c.url} target="_blank" rel="noopener noreferrer">{c.url}</a> },
              { key: 'click_count', label: 'Clicks', className: 'num' },
              { key: 'last_clicked_at', label: 'Last clicked', render: (c) => formatDate(c.last_clicked_at) },
            ]}
            empty="No link clicks."
          />
        </>
      ) : null}
    </>
  );
}
