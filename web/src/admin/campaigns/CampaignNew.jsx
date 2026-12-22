import { useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Notice, useAction, useToast, Button } from '../../ui.jsx';
import { t, ts } from '../../i18n.js';
import { useSession } from '../session.jsx';
import {
  CampaignFields, buildPayload, defaultTemplate, formFrom, templatesOf, useCampaignRefs,
} from './form.jsx';

export function CampaignCreateForm({ listIds = [], onCreated }) {
  const { config } = useSession();
  const toast = useToast();
  const refs = useCampaignRefs();
  const action = useAction();
  const formRef = useRef(null);
  const [tab, setTab] = useState('setup');
  const [form, setForm] = useState(() => {
    const next = formFrom({}, config);
    next.lists = listIds;
    return next;
  });
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  useEffect(() => {
    const def = defaultTemplate(refs.templates);
    if (def) setForm((current) => (current.template_id || current.content_type === 'visual' ? current : { ...current, template_id: def.id }));
  }, [refs.templates]);

  function onContentType(type) {
    if (type === 'visual') {
      set({ content_type: type, template_id: templatesOf(refs.templates, 'campaign_visual')[0]?.id ?? null });
    } else {
      const keep = form.content_type !== 'visual' && form.template_id;
      set({ content_type: type, template_id: keep ? form.template_id : defaultTemplate(refs.templates)?.id ?? null });
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (!form.name.trim() || !form.subject.trim() || !form.from_email.trim()) {
      setTab('setup');
      setTimeout(() => formRef.current?.reportValidity(), 0);
      return;
    }
    const out = await action.run(async () => {
      const payload = buildPayload(form);
      return api('/api/campaigns', {
        method: 'POST',
        body: {
          name: payload.name,
          subject: payload.subject,
          lists: payload.lists,
          list_match: payload.list_match,
          from_email: payload.from_email,
          content_type: payload.content_type,
          messenger: payload.messenger,
          type: 'regular',
          tags: payload.tags,
          send_at: payload.send_at,
          headers: payload.headers,
          attribs: payload.attribs,
          template_id: payload.template_id,
          altbody: payload.altbody,
          archive_slug: payload.subject,
          media: [],
        },
      });
    });
    if (out) {
      toast(ts('globals.messages.created', { name: out.name }));
      onCreated(out);
    }
  }

  return (
    <>
      <Notice error={refs.error} />
      <form ref={formRef} onSubmit={submit}>
        <CampaignFields
          form={form}
          set={set}
          lists={refs.lists}
          templates={refs.templates}
          isNew
          tab={tab}
          onTab={setTab}
          onContentType={onContentType}
        />
        <Notice error={action.error} />
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          <span title={!form.lists.length ? t('campaigns.chooseList') : undefined}>
            <Button type="submit" disabled={action.busy || !form.lists.length} variant="default">{action.busy ? t('campaigns.creating') : t('globals.buttons.continue')}</Button>
          </span>
        </div>
      </form>
    </>
  );
}

// Older links pointed at this address. The list now opens the same form in a dialog.
export function CampaignNew() {
  const [params] = useSearchParams();
  const next = new URLSearchParams();
  next.set('new', '1');
  params.getAll('list_id').forEach((id) => next.append('list_id', id));
  return <Navigate to={`/admin/campaigns?${next.toString()}`} replace />;
}
