import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Notice, PageHead, useAction, useToast } from '../../ui.jsx';
import { useSession } from '../session.jsx';
import {
  CampaignFields, buildPayload, defaultTemplate, formFrom, templatesOf, useCampaignRefs,
} from './form.jsx';

export function CampaignNew() {
  const { can, config } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const refs = useCampaignRefs();
  const action = useAction();
  const [form, setForm] = useState(() => {
    const f = formFrom({}, config);
    f.lists = params.getAll('list_id').map(Number).filter(Boolean);
    return f;
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    const def = defaultTemplate(refs.templates);
    if (def) setForm((f) => (f.template_id || f.content_type === 'visual' ? f : { ...f, template_id: def.id }));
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
    const out = await action.run(async () => {
      const p = buildPayload(form);
      return api('/api/campaigns', {
        method: 'POST',
        body: {
          name: p.name,
          subject: p.subject,
          lists: p.lists,
          from_email: p.from_email,
          content_type: p.content_type,
          messenger: p.messenger,
          type: 'regular',
          tags: p.tags,
          send_at: p.send_at,
          headers: p.headers,
          attribs: p.attribs,
          template_id: p.template_id,
          altbody: p.altbody,
          archive_slug: p.subject,
          media: [],
        },
      });
    });
    if (out) {
      toast(`Created ${out.name}.`);
      navigate(`/admin/campaigns/${out.id}/content`);
    }
  }

  if (!can('campaigns:manage', 'campaigns:manage_all')) {
    return (
      <>
        <PageHead title="New campaign" />
        <Notice error="You do not have permission to create campaigns." />
      </>
    );
  }

  return (
    <>
      <PageHead title="New campaign">
        <Link to="/admin/campaigns">All campaigns</Link>
      </PageHead>
      <Notice error={refs.error} />
      <form onSubmit={submit}>
        <CampaignFields
          form={form}
          set={set}
          lists={refs.lists}
          templates={refs.templates}
          isNew
          onContentType={onContentType}
        />
        <Notice error={action.error} />
        <div className="row end" style={{ marginTop: '1rem' }}>
          <button type="submit" disabled={action.busy || !form.lists.length}>{action.busy ? 'Creating' : 'Continue'}</button>
        </div>
        {!form.lists.length ? <p className="muted small right">Choose at least one list.</p> : null}
      </form>
    </>
  );
}
