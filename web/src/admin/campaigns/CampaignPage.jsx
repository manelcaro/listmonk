import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Archive, Braces, Eye, FileText, Paperclip, Send } from 'lucide-react';
import { api, asRows, fetchText } from '../../api.js';
import {
  Loading, Notice, PageHead, Tag, confirmAction, formatDate, useLoad, useToast, Button } from '../../ui.jsx';
import { t, ts, tc } from '../../i18n.js';
import { useSession } from '../session.jsx';
import { MediaPicker } from '../Media.jsx';
import {
  CampaignFields, EDITABLE_STATUSES, buildPayload, formFrom, useCampaignRefs, withDefaults,
} from './form.jsx';
import { PreviewModal, StatusTag, avatarColor, initials } from './shared.jsx';
import { ContentTab } from './ContentTab.jsx';
import {
  ArchiveTab, AttachmentsTab, AttribsTab, OverviewTab,
} from './tabs.jsx';

const TAB_IDS = ['overview', 'campaign', 'content', 'attribs', 'attachments', 'archive'];

// Status changes offered on the campaign page for the current status.
function statusActions(status, form) {
  const out = [];
  const startable = status === 'draft' || status === 'paused';
  if (startable && !form.sendLater) out.push({ status: 'running', label: status === 'paused' ? t('campaigns.actionResume') : t('campaigns.actionStart'), resume: status === 'paused', save: true });
  if (startable && form.sendLater && form.sendAt) out.push({ status: 'scheduled', label: t('campaigns.actionSchedule'), save: true });
  if (status === 'scheduled') out.push({ status: 'draft', label: t('globals.buttons.unschedule') });
  if (status === 'running') out.push({ status: 'paused', label: t('globals.buttons.pause') });
  if (status === 'running' || status === 'paused') out.push({ status: 'cancelled', label: t('globals.buttons.cancel'), danger: true });
  return out;
}

function statusQuestion(name, action, form) {
  return {
    running: action.resume
      ? ts('campaigns.confirmResume', { name })
      : ts('campaigns.confirmStart', { name }),
    scheduled: ts('campaigns.confirmScheduleAt', { name, date: formatDate(new Date(form.sendAt)) }),
    draft: ts('campaigns.confirmUnschedule', { name }),
    paused: ts('campaigns.confirmPause', { name }),
    cancelled: ts('campaigns.confirmCancel', { name }),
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
    <div className="relative">
      <Button type="button" variant="outline" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{t('campaigns.sendTest')}</Button>
      {open ? (
        <form className="absolute right-0 top-full z-20 mt-1 w-80 rounded-md border border-border bg-card p-3 shadow-lg" onSubmit={send}>
          <label className="my-2 flex flex-col gap-1.5">
            <span>{t('campaigns.testEmails')}</span>
            <input autoFocus value={emails} placeholder="a@example.com, b@example.com" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setEmails(e.target.value)} />
            <small className="text-muted-foreground">{t('campaigns.testEmailsHelp')}</small>
          </label>
          <div className="flex flex-wrap items-center gap-3 justify-end">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t('globals.buttons.close')}</Button>
            <Button type="submit" disabled={busy || !list.length} variant="default">{busy ? t('globals.buttons.sending') : t('globals.buttons.send')}</Button>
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
  useEffect(() => {
    document.title = `${camp?.name || tc('globals.terms.campaign', 1)} - listmonk`;
  }, [camp?.name]);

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
      if (!quiet) toast(ts('globals.messages.updated', { name: out.name }));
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
      toast(ts('globals.messages.statusChanged', { name: out?.name || camp.name, status: t(`globals.terms.${action.status}`) }));
      if (action.status === 'running' || action.status === 'scheduled') navigate('/admin/campaigns');
      else state.reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirmAction(ts('campaigns.confirmDeleteCampaign', { name: camp.name }))) return;
    try {
      await api(`/api/campaigns/${id}`, { method: 'DELETE' });
      toast(ts('globals.messages.deleted', { name: camp.name }));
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
      toast(t('campaigns.testSent'));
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
      title: ts('campaigns.previewArchiveTitle', { name: form.name }),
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
        <PageHead title={tc('globals.terms.campaign', 1)} />
        <Loading state={state} />
      </>
    );
  }

  const tabs = [
    { id: 'overview', label: t('globals.buttons.view'), icon: Eye },
    { id: 'campaign', label: tc('globals.terms.campaign', 1), icon: Send },
    { id: 'content', label: t('globals.fields.content'), icon: FileText },
    { id: 'attribs', label: t('globals.terms.attribs'), icon: Braces },
    { id: 'attachments', label: `${t('globals.terms.attachments')}${form.media.length ? ` (${form.media.length})` : ''}`, icon: Paperclip },
    { id: 'archive', label: form.archive ? t('campaigns.archiveTabEnabled') : t('globals.terms.archive'), icon: Archive },
  ];

  return (
    <>
      <div className="mb-4">
        <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1.5 text-sm text-muted-foreground">
          <Link to="/admin/campaigns" className="text-foreground no-underline hover:text-primary">{t('globals.terms.campaigns')}</Link>
          <span aria-hidden="true">/</span>
          <span className="truncate text-foreground">{camp.name}</span>
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-md text-sm font-semibold text-white" style={{ background: avatarColor(camp.name) }} aria-hidden="true">
            {initials(camp.name)}
          </span>
          <h1 className="m-0 text-2xl font-semibold">{camp.name}</h1>
          <StatusTag status={camp.status} />
          {camp.type === 'optin' ? <Tag kind="info">{t('lists.optin')}</Tag> : null}
          <span className="flex-1" />
          <div className="flex flex-wrap items-center gap-2">
            {canSend ? statusActions(camp.status, form).map((a) => (
              <Button key={a.status} type="button" variant={a.danger ? 'destructive' : 'outline'} disabled={busy} onClick={() => changeStatus(a)}>{a.label}</Button>
            )) : null}
            {editable ? <Button type="button" disabled={busy} variant="outline" onClick={() => save()}>{busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</Button> : null}
            {canManage ? <Button type="button" onClick={remove} variant="destructive">{t('globals.buttons.delete')}</Button> : null}
            {canManage ? <TestSend onSend={sendTest} /> : null}
            <Button type="button" onClick={previewContent} variant="default">{t('globals.buttons.preview')}</Button>
          </div>
        </div>
      </div>
      <Notice error={refs.error} />
      {state.error ? <Notice error={state.error} /> : null}
      {!EDITABLE_STATUSES.includes(camp.status) ? (
        <Notice>{ts('campaigns.cannotEditStatus', { status: t(`globals.terms.${camp.status}`) })}</Notice>
      ) : null}
      {EDITABLE_STATUSES.includes(camp.status) && !canManage ? <Notice>{t('campaigns.viewOnly')}</Notice> : null}

      <div className="mb-4 inline-flex rounded-md border border-border bg-background p-0.5">
        {tabs.map((item) => {
          const on = tab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={on ? 'page' : undefined}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 py-1.5 text-sm ${on ? 'bg-card text-foreground shadow-sm' : 'bg-transparent text-muted-foreground'}`}
              onClick={() => navigate(item.id === 'overview' ? `/admin/campaigns/${id}` : `/admin/campaigns/${id}/${item.id}`)}
            >
              <Icon className="size-4" strokeWidth={2} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' ? <OverviewTab camp={camp} live={live} /> : null}
      {tab === 'campaign' ? (
        <form onSubmit={(e) => { e.preventDefault(); if (editable) save(); }}>
          <fieldset className="m-0 min-w-0 border-0 p-0" disabled={!editable}>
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
