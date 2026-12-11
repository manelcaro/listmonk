import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Notice, PageHead, useAction, useToast , Button } from '../../ui.jsx';
import { t, ts } from '../../i18n.js';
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
      toast(ts('globals.messages.created', { name: out.name }));
      navigate(`/admin/campaigns/${out.id}/content`);
    }
  }

  if (!can('campaigns:manage', 'campaigns:manage_all')) {
    return (
      <>
        <PageHead title={t('campaigns.newCampaign')} />
        <Notice error={t('campaigns.noPermissionCreate')} />
      </>
    );
  }

  return (
    <>
      <PageHead title={t('campaigns.newCampaign')}>
        <Link to="/admin/campaigns">{t('menu.allCampaigns')}</Link>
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
        <div className="flex flex-wrap items-center gap-3 justify-end" style={{ marginTop: '1rem' }}>
          <Button type="submit" disabled={action.busy || !form.lists.length} variant="default">{action.busy ? t('campaigns.creating') : t('globals.buttons.continue')}</Button>
        </div>
        {!form.lists.length ? <p className="text-muted-foreground text-sm text-right">{t('campaigns.chooseList')}</p> : null}
      </form>
    </>
  );
}
