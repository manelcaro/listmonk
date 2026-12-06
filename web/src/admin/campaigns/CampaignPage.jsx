import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, asRows, fetchText } from '../../api.js';
import {
  Loading, Notice, PageHead, Tabs, Tag, confirmAction, formatDate, useLoad, useToast,
} from '../../ui.jsx';
import { useSession } from '../session.jsx';
import { MediaPicker } from '../Media.jsx';
import {
  CampaignFields, EDITABLE_STATUSES, buildPayload, formFrom, useCampaignRefs, withDefaults,
} from './form.jsx';
import { PreviewModal, StatusTag } from './shared.jsx';
import { ContentTab } from './ContentTab.jsx';
import {
  ArchiveTab, AttachmentsTab, AttribsTab, OverviewTab,
} from './tabs.jsx';

const TAB_IDS = ['overview', 'campaign', 'content', 'attribs', 'attachments', 'archive'];

// Status changes offered on the campaign page for the current status.
function statusActions(status, form) {
  const out = [];
  const startable = status === 'draft' || status === 'paused';
  if (startable && !form.sendLater) out.push({ status: 'running', label: status === 'paused' ? 'Resume' : 'Start', save: true });
  if (startable && form.sendLater && form.sendAt) out.push({ status: 'scheduled', label: 'Schedule', save: true });
  if (status === 'scheduled') out.push({ status: 'draft', label: 'Unschedule' });
  if (status === 'running') out.push({ status: 'paused', label: 'Pause' });
  if (status === 'running' || status === 'paused') out.push({ status: 'cancelled', label: 'Cancel', danger: true });
  return out;
}

function statusQuestion(name, action, form) {
  return {
    running: action.label === 'Resume' ? `Resume sending ${name}?` : `Start sending ${name} now?`,
    scheduled: `Schedule ${name} to be sent on ${formatDate(new Date(form.sendAt))}?`,
    draft: `Unschedule ${name}? It goes back to draft.`,
    paused: `Pause ${name}?`,
    cancelled: `Cancel ${name}? A cancelled campaign cannot be resumed.`,
  }[action.status];
}

function TestSend({ onSend }) {
  const [open, setOpen] = useState(false);
  const [emails, setEmails] = useState('');
  const [busy, setBusy] = useState(false);
  const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);

  async function send(e) {
    e.preventDefault();
    if (!list.length) return;
    setBusy(true);
    const ok = await onSend(list);
    setBusy(false);
    if (ok) setOpen(false);
  }

  return (
    <div className="test-box">
      <button type="button" className="secondary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>Send test</button>
      {open ? (
        <form className="test-pop" onSubmit={send}>
          <label className="field">
            <span>Subscriber e-mails</span>
            <input autoFocus value={emails} placeholder="a@example.com, b@example.com" onChange={(e) => setEmails(e.target.value)} />
            <small className="muted">The addresses must belong to existing subscribers. The unsaved changes are used.</small>
          </label>
          <div className="row end">
            <button type="button" className="secondary" onClick={() => setOpen(false)}>Close</button>
            <button type="submit" disabled={busy || !list.length}>{busy ? 'Sending' : 'Send'}</button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export function Campaign() {
  const { id, tab: tabParam } = useParams();
  const { can, config } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const refs = useCampaignRefs();
  const state = useLoad(`/api/campaigns/${id}`);
  const [camp, setCamp] = useState(null);
  const [form, setForm] = useState(null);
  const [builderKey, setBuilderKey] = useState(0);
  const [picker, setPicker] = useState(null);
  const [preview, setPreview] = useState(null);
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const tab = TAB_IDS.includes(tabParam) ? tabParam : 'overview';
  const canManage = can('campaigns:manage', 'campaigns:manage_all');
  const canSend = can('campaigns:send');

  useEffect(() => {
    if (!state.data) return;
    setCamp(state.data);
    setForm(withDefaults(formFrom(state.data, config), refs.templates));
    setBuilderKey((k) => k + 1);
    setLive(null);
    // The form resets only when the campaign is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.data]);

  useEffect(() => {
    setForm((f) => withDefaults(f, refs.templates));
  }, [refs.templates]);

  // Polls the live stats while the campaign runs. A missing entry means it has stopped.
  const reloadRef = useRef(state.reload);
  reloadRef.current = state.reload;
  const running = camp?.status === 'running';
  useEffect(() => {
    if (!running) return undefined;
    let alive = true;
    let timer = null;
    async function poll() {
      try {
        const stats = asRows(await api('/api/campaigns/running/stats'));
        if (!alive) return;
        const s = stats.find((x) => x.id === Number(id));
        if (!s) {
          reloadRef.current();
          return;
        }
        setLive(s);
      } catch {
        // Transient errors retry on the next tick.
      }
      if (alive) timer = setTimeout(poll, 2000);
    }
    timer = setTimeout(poll, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [running, id]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const editable = Boolean(camp) && canManage && EDITABLE_STATUSES.includes(camp.status);

  async function save({ quiet } = {}) {
    let payload;
    try {
      payload = buildPayload(form);
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
    setBusy(true);
    try {
      const out = await api(`/api/campaigns/${id}`, { method: 'PUT', body: payload });
      setCamp((c) => ({ ...c, ...out }));
      setForm((f) => ({ ...f, archive_slug: out.archive_slug || '' }));
      if (!quiet) toast(`Updated ${out.name}.`);
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!editable) return undefined;
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editable]);

  async function changeStatus(action) {
    if (!confirmAction(statusQuestion(camp.name, action, form))) return;
    if (action.save && editable && !(await save({ quiet: true }))) return;
    setBusy(true);
    try {
      const out = await api(`/api/campaigns/${id}/status`, { method: 'PUT', body: { status: action.status } });
      toast(`${out?.name || camp.name} is now ${action.status}.`);
      if (action.status === 'running' || action.status === 'scheduled') navigate('/admin/campaigns');
      else state.reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirmAction(`Delete the campaign ${camp.name}?`)) return;
    try {
      await api(`/api/campaigns/${id}`, { method: 'DELETE' });
      toast(`Deleted ${camp.name}.`);
      navigate('/admin/campaigns');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function sendTest(emails) {
    let payload;
    try {
      payload = buildPayload(form);
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
    try {
      await api(`/api/campaigns/${id}/test`, { method: 'POST', body: { ...payload, id: Number(id), subscribers: emails } });
      toast('Sent the test message.');
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  }

  function previewContent() {
    const body = new FormData();
    body.set('template_id', form.template_id ? String(form.template_id) : '');
    body.set('content_type', form.content_type);
    body.set('body', form.body || '');
    setPreview({
      title: form.name,
      plain: form.content_type === 'plain',
      load: () => fetchText(`/api/campaigns/${id}/preview`, { method: 'POST', body }),
    });
  }

  function previewArchive() {
    const body = new FormData();
    body.set('template_id', form.archive_template_id ? String(form.archive_template_id) : '');
    body.set('archive_meta', form.archiveMetaStr || '{}');
    setPreview({
      title: `${form.name} (archive)`,
      plain: false,
      load: () => fetchText(`/api/campaigns/${id}/preview/archive`, { method: 'POST', body }),
    });
  }

  // Opens the media picker. onPick receives one media item, or an array with multiple.
  function pickMedia(onPick, multiple = false) {
    setPicker({ onPick, multiple });
  }

  if (!camp || !form) {
    return (
      <>
        <PageHead title="Campaign" />
        <Loading state={state} />
      </>
    );
  }

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'campaign', label: 'Campaign' },
    { id: 'content', label: 'Content' },
    { id: 'attribs', label: 'Attributes' },
    { id: 'attachments', label: `Attachments${form.media.length ? ` (${form.media.length})` : ''}` },
    { id: 'archive', label: `Archive${form.archive ? ' (on)' : ''}` },
  ];

  return (
    <>
      <PageHead title={camp.name}>
        <div className="camp-head-actions">
          <StatusTag status={camp.status} />
          {camp.type === 'optin' ? <Tag kind="info">opt-in</Tag> : null}
          <Link to="/admin/campaigns">All campaigns</Link>
          <button type="button" className="secondary" onClick={previewContent}>Preview</button>
          {canManage ? <TestSend onSend={sendTest} /> : null}
          {canSend ? statusActions(camp.status, form).map((a) => (
            <button key={a.status} type="button" className={a.danger ? 'danger' : 'secondary'} disabled={busy} onClick={() => changeStatus(a)}>{a.label}</button>
          )) : null}
          {editable ? <button type="button" disabled={busy} onClick={() => save()}>{busy ? 'Saving' : 'Save'}</button> : null}
          {canManage ? <button type="button" className="danger" onClick={remove}>Delete</button> : null}
        </div>
      </PageHead>
      <Notice error={refs.error} />
      {state.error ? <Notice error={state.error} /> : null}
      {!EDITABLE_STATUSES.includes(camp.status) ? (
        <Notice>A {camp.status} campaign cannot be edited.</Notice>
      ) : null}
      {EDITABLE_STATUSES.includes(camp.status) && !canManage ? <Notice>You can view this campaign but not change it.</Notice> : null}

      <Tabs tabs={tabs} active={tab} onChange={(t) => navigate(`/admin/campaigns/${id}/${t}`)} />

      {tab === 'overview' ? <OverviewTab camp={camp} live={live} /> : null}
      {tab === 'campaign' ? (
        <form onSubmit={(e) => { e.preventDefault(); if (editable) save(); }}>
          <fieldset className="bare-fieldset" disabled={!editable}>
            <CampaignFields form={form} set={set} lists={refs.lists} templates={refs.templates} isNew={false} />
          </fieldset>
        </form>
      ) : null}
      {tab === 'content' ? (
        <ContentTab
          campaignId={id}
          form={form}
          set={set}
          templates={refs.templates}
          editable={editable}
          pickMedia={pickMedia}
          builderKey={builderKey}
          onReloadBuilder={() => setBuilderKey((k) => k + 1)}
        />
      ) : null}
      {tab === 'attribs' ? <AttribsTab form={form} set={set} editable={editable} /> : null}
      {tab === 'attachments' ? <AttachmentsTab form={form} set={set} editable={editable} pickMedia={pickMedia} /> : null}
      {tab === 'archive' ? (
        <ArchiveTab
          camp={camp}
          form={form}
          set={set}
          templates={refs.templates}
          canManage={canManage}
          onPreview={previewArchive}
          onSaved={(out) => setCamp((c) => ({ ...c, ...out }))}
        />
      ) : null}

      {picker ? (
        <MediaPicker
          multiple={picker.multiple}
          onClose={() => setPicker(null)}
          onPick={(m) => {
            setPicker(null);
            picker.onPick(m);
          }}
        />
      ) : null}
      {preview ? (
        <PreviewModal title={preview.title} plain={preview.plain} load={preview.load} onClose={() => setPreview(null)} />
      ) : null}
    </>
  );
}
