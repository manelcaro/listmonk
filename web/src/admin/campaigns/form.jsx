import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { asRows } from '../../api.js';
import { Check, Field, useLoad } from '../../ui.jsx';
import { t, ts, tc } from '../../i18n.js';
import { useSession } from '../session.jsx';
import { ListPicker, TagsInput, toLocalInput } from './shared.jsx';

function ListMatchPicker({ value, onChange, locked }) {
  return (
    <div className="mb-3 flex flex-col gap-1.5">
      <p className="m-0 text-sm font-medium leading-none">{t('campaigns.listMatch')}</p>
      <div className="flex flex-wrap items-center gap-4">
        <label className={`inline-flex items-center gap-2 text-sm ${locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
          <input type="radio" name="list_match" checked={value !== 'any'} disabled={locked} className="size-4 accent-primary" onChange={() => onChange('all')} />
          <span>{t('campaigns.listMatchAll')}</span>
        </label>
        <label className={`inline-flex items-center gap-2 text-sm ${locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
          <input type="radio" name="list_match" checked={value === 'any'} disabled={locked} className="size-4 accent-primary" onChange={() => onChange('any')} />
          <span>{t('campaigns.listMatchAny')}</span>
        </label>
      </div>
      <p className="m-0 text-sm text-muted-foreground">{t('campaigns.listMatchHelp')}</p>
    </div>
  );
}

// The label is read when rendering, after the language has loaded.
export const FORMATS = ['richtext', 'html', 'markdown', 'plain', 'visual'].map((value) => ({
  value,
  get label() { return t(`editor.contentType.${value}`); },
}));

export const EDITABLE_STATUSES = ['draft', 'scheduled', 'paused'];

// Lists and templates used by the campaign forms.
export function useCampaignRefs() {
  const { can } = useSession();
  const lists = useLoad('/api/lists?per_page=all');
  const templates = useLoad(can('templates:get') ? '/api/templates?no_body=true' : null);
  return {
    lists: asRows(lists.data),
    templates: asRows(templates.data),
    error: lists.error || templates.error,
  };
}

export function templatesOf(templates, type) {
  return templates.filter((tmpl) => tmpl.type === type);
}

export function defaultTemplate(templates) {
  const list = templatesOf(templates, 'campaign');
  return list.find((tmpl) => tmpl.is_default) || list[0] || null;
}

function pretty(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  try {
    return JSON.stringify(typeof value === 'string' ? JSON.parse(value) : value, null, 2);
  } catch {
    return String(value);
  }
}

export function formFrom(c, config) {
  const headers = Array.isArray(c.headers) ? c.headers : [];
  return {
    name: c.name || '',
    subject: c.subject || '',
    from_email: c.from_email || config?.from_email || '',
    messenger: c.messenger || 'email',
    content_type: c.content_type || 'richtext',
    tags: c.tags || [],
    lists: (Array.isArray(c.lists) ? c.lists : []).map((l) => l.id).filter(Boolean),
    list_match: c.list_match === 'any' ? 'any' : 'all',
    template_id: c.template_id ?? null,
    body: c.body || '',
    body_source: c.body_source || null,
    altbody: c.altbody ?? null,
    headersOn: headers.length > 0,
    headersStr: pretty(headers, '[]'),
    attribsStr: pretty(c.attribs, '{}'),
    archive: Boolean(c.archive),
    archive_slug: c.archive_slug || '',
    archive_template_id: c.archive_template_id ?? null,
    archiveMetaStr: pretty(c.archive_meta, '{}'),
    sendLater: Boolean(c.send_at),
    sendAt: toLocalInput(c.send_at),
    media: (Array.isArray(c.media) ? c.media : []).map((m) => ({
      id: m.id, filename: m.filename, url: m.url || '', thumb_url: m.thumb_url || '',
    })),
  };
}

// Fills the content and archive templates with the default template when they are not set.
export function withDefaults(f, templates) {
  const def = defaultTemplate(templates);
  if (!f || !def) return f;
  const out = { ...f };
  if (!out.template_id && out.content_type !== 'visual') out.template_id = def.id;
  if (!out.archive_template_id) out.archive_template_id = def.id;
  return out;
}

function parseJSON(text, label, fallback) {
  const s = (text || '').trim();
  if (!s) return fallback;
  try {
    return JSON.parse(s);
  } catch (err) {
    throw new Error(ts('campaigns.invalidJson', { label, error: err.message }));
  }
}

// Builds the campaignReq payload of POST/PUT /api/campaigns. Throws on invalid JSON fields.
export function buildPayload(f) {
  const headers = f.headersOn ? parseJSON(f.headersStr, t('globals.fields.customHeaders'), []) : [];
  if (!Array.isArray(headers)) throw new Error(t('campaigns.headersNotArray'));
  const attribs = parseJSON(f.attribsStr, t('globals.terms.attribs'), {});
  const archiveMeta = parseJSON(f.archiveMetaStr, t('campaigns.archiveMeta'), {});
  return {
    name: f.name,
    subject: f.subject,
    lists: f.lists,
    list_match: f.list_match === 'any' ? 'any' : 'all',
    from_email: f.from_email,
    messenger: f.messenger,
    type: 'regular',
    tags: f.tags,
    send_at: f.sendLater && f.sendAt ? new Date(f.sendAt).toISOString() : null,
    headers,
    attribs,
    template_id: f.template_id || null,
    content_type: f.content_type,
    body: f.body,
    body_source: f.content_type === 'visual' ? f.body_source : null,
    altbody: f.content_type !== 'plain' ? f.altbody : null,
    archive: f.archive,
    archive_slug: f.archive_slug,
    archive_template_id: f.archive_template_id || null,
    archive_meta: archiveMeta,
    media: f.media.filter((m) => m.id).map((m) => m.id),
  };
}

function FromAddress({ value, emails, onChange, className }) {
  const options = [...new Set([...(emails || []), value].filter(Boolean))];
  if (options.length < 2 && !emails?.length) {
    return (
      <input
        value={value}
        required
        maxLength={2000}
        placeholder={t('campaigns.fromAddressPlaceholder')}
        className={className}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger className={`w-full bg-background ${className}`} aria-label={t('globals.fields.fromAddress')}>
        <SelectValue placeholder={t('campaigns.fromAddressPlaceholder')} />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {options.map((email) => <SelectItem key={email} value={email}>{email}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function Toggle({ id, label, checked, onChange }) {
  return (
    <div className="flex items-center gap-3">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
    </div>
  );
}

function nextWeek() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(0, 0, 0, 0);
  return toLocalInput(d.toISOString());
}

// The fields of the "campaign" tab and of the new campaign form.
export function CampaignFields({ form, set, lists, templates, isNew, onContentType, tab = 'setup', onTab }) {
  const { config } = useSession();
  const messengers = [...new Set([...(config?.messengers || ['email']), form.messenger].filter(Boolean))];
  const visual = form.content_type === 'visual';
  const control = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50';
  const cell = '!my-0';
  if (isNew) {
    const editor = 'min-h-0 w-full flex-1 resize-none rounded-md border border-input bg-background p-2 text-sm disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50';
    const showHeaders = tab === 'headers';
    return (
      <div>
        <Tabs value={tab} onValueChange={onTab}>
          <TabsList className="mb-3 h-9 w-full">
            <TabsTrigger value="setup" className="flex-1 cursor-pointer">Setup</TabsTrigger>
            <TabsTrigger value="headers" className="flex-1 cursor-pointer">Headers & Alternate</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative">
          <div className={showHeaders ? 'invisible' : undefined} inert={showHeaders ? true : undefined}>
      <div className="grid items-start gap-x-6 gap-y-3 sm:grid-cols-2">
        <Field className={cell} label={t('globals.fields.name')}>
          <input value={form.name} maxLength={200} required autoFocus className={control} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field className={cell} label={t('globals.fields.subject')}>
          <input value={form.subject} maxLength={5000} required placeholder={t('campaigns.subjectHelp')} title={t('campaigns.subjectHelp')} className={control} onChange={(e) => set({ subject: e.target.value })} />
        </Field>
        <Field className={cell} label={t('globals.terms.tags')}>
          <TagsInput value={form.tags} onChange={(tags) => set({ tags })} />
        </Field>
        <Field className={cell} label={t('globals.fields.fromAddress')}>
          <FromAddress value={form.from_email} emails={config?.from_emails} className={control} onChange={(from_email) => set({ from_email })} />
        </Field>
        <Field className={cell} label={tc('globals.terms.messenger', 1)}>
          <select value={form.messenger} className={control} onChange={(e) => set({ messenger: e.target.value })}>
            {messengers.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
        <Field className={cell} label={t('globals.fields.format')}>
          <select value={form.content_type} className={control} onChange={(e) => onContentType(e.target.value)}>
            {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </Field>
        <div className="grid items-end gap-x-6 sm:col-span-2 sm:grid-cols-2">
          <Field className={cell} label={visual ? t('campaigns.visualTemplate') : tc('globals.terms.template', 1)} help={visual ? t('campaigns.visualTemplateHelp') : ''}>
            <select
              value={form.template_id ?? ''}
              className={control}
              onChange={(e) => set({ template_id: e.target.value ? Number(e.target.value) : null })}
            >
              {visual ? <option value="">{t('globals.terms.none')}</option> : null}
              {templatesOf(templates, visual ? 'campaign_visual' : 'campaign').map((tpl) => (
                <option key={tpl.id} value={tpl.id}>{tpl.is_default ? ts('campaigns.templateDefault', { name: tpl.name }) : tpl.name}</option>
              ))}
            </select>
          </Field>
          <div>
            <Toggle
              id="campaign-send-later"
              label={t('campaigns.sendLater')}
              checked={form.sendLater}
              onChange={(on) => set(on && !form.sendAt ? { sendLater: on, sendAt: nextWeek() } : { sendLater: on })}
            />
            <input
              type="datetime-local"
              value={form.sendAt}
              disabled={!form.sendLater}
              aria-label={t('globals.fields.dateAndTime')}
              className={control}
              onChange={(e) => set({ sendAt: e.target.value })}
            />
          </div>
        </div>
        <div className="sm:col-span-2">
          <p className="mt-0 mb-1.5 text-sm font-medium leading-none">{t('globals.terms.lists')}</p>
          <ListMatchPicker locked value={form.list_match} onChange={(list_match) => set({ list_match })} />
          <ListPicker locked lists={lists} value={form.lists} onChange={(ids) => set({ lists: ids })} />
        </div>
          </div>
        </div>
          <div className={`absolute inset-0 flex flex-col gap-3 overflow-y-auto ${showHeaders ? '' : 'hidden'}`}>
            <Toggle id="campaign-headers" label={t('campaigns.addCustomHeaders')} checked={form.headersOn} onChange={(on) => set({ headersOn: on })} />
            <textarea
              className={`${editor} font-mono`}
              value={form.headersStr}
              disabled={!form.headersOn}
              spellCheck={false}
              placeholder={t('campaigns.headersHelp')}
              title={t('campaigns.headersHelp')}
              aria-label={t('campaigns.headers')}
              onChange={(e) => set({ headersStr: e.target.value })}
            />
            {form.content_type !== 'plain' ? (
              <>
                <Check label={t('campaigns.addAltText')} checked={form.altbody !== null} onChange={(on) => set({ altbody: on ? (form.altbody ?? '') : null })} />
                <textarea
                  className={editor}
                  value={form.altbody ?? ''}
                  disabled={form.altbody === null}
                  aria-label={t('campaigns.altTextTitle')}
                  onChange={(e) => set({ altbody: e.target.value })}
                />
              </>
            ) : null}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
      <div className="rounded-md border border-border bg-card p-4">
        <h3>{tc('globals.terms.campaign', 1)}</h3>
        <Field label={t('globals.fields.name')}>
          <input value={form.name} maxLength={200} required autoFocus={isNew} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label={t('globals.fields.subject')} help={t('campaigns.subjectHelp')}>
          <input value={form.subject} maxLength={5000} required className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ subject: e.target.value })} />
        </Field>
        <Field label={t('globals.terms.tags')}>
          <TagsInput value={form.tags} onChange={(tags) => set({ tags })} />
        </Field>
      </div>

      <div className="rounded-md border border-border bg-card p-4">
        <h3>{t('globals.terms.lists')}</h3>
        <ListMatchPicker value={form.list_match} onChange={(list_match) => set({ list_match })} />
        <ListPicker lists={lists} value={form.lists} onChange={(ids) => set({ lists: ids })} />
      </div>

      <div className="rounded-md border border-border bg-card p-4">
        <h3>{t('campaigns.sending')}</h3>
        <Field label={t('globals.fields.fromAddress')}>
          <FromAddress value={form.from_email} emails={config?.from_emails} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(from_email) => set({ from_email })} />
        </Field>
        <Field label={tc('globals.terms.messenger', 1)}>
          <select value={form.messenger} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ messenger: e.target.value })}>
            {messengers.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
        <Field label={t('globals.fields.format')} help={isNew ? '' : t('campaigns.formatHelp')}>
          <select value={form.content_type} disabled={!isNew} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => onContentType(e.target.value)}>
            {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </Field>
        {isNew ? (
          <Field label={visual ? t('campaigns.visualTemplate') : tc('globals.terms.template', 1)} help={visual ? t('campaigns.visualTemplateHelp') : ''}>
            <select 
              value={form.template_id ?? ''}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ template_id: e.target.value ? Number(e.target.value) : null })}
            >
              {visual ? <option value="">{t('globals.terms.none')}</option> : null}
              {templatesOf(templates, visual ? 'campaign_visual' : 'campaign').map((tpl) => (
                <option key={tpl.id} value={tpl.id}>{tpl.is_default ? ts('campaigns.templateDefault', { name: tpl.name }) : tpl.name}</option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>

      <div className="rounded-md border border-border bg-card p-4">
        <h3>{t('campaigns.schedule')}</h3>
        <Toggle
          id="campaign-send-later"
          label={t('campaigns.sendLater')}
          checked={form.sendLater}
          onChange={(on) => set(on && !form.sendAt ? { sendLater: on, sendAt: nextWeek() } : { sendLater: on })}
        />
        {form.sendLater ? (
          <Field label={t('globals.fields.dateAndTime')}>
            <input type="datetime-local" value={form.sendAt} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ sendAt: e.target.value })} />
          </Field>
        ) : null}
      </div>

      <div className="rounded-md border border-border bg-card p-4">
        <h3>{t('globals.fields.customHeaders')}</h3>
        <Toggle id="campaign-headers-page" label={t('campaigns.addCustomHeaders')} checked={form.headersOn} onChange={(on) => set({ headersOn: on })} />
        {form.headersOn ? (
          <Field label={t('campaigns.headers')} help={t('campaigns.headersHelp')}>
            <textarea className="min-h-32 w-full rounded-md border border-input bg-background p-2 font-mono text-sm" value={form.headersStr} spellCheck={false} onChange={(e) => set({ headersStr: e.target.value })} />
          </Field>
        ) : null}
      </div>

      {isNew && form.content_type !== 'plain' ? (
        <div className="rounded-md border border-border bg-card p-4">
          <h3>{t('campaigns.altTextTitle')}</h3>
          <Check label={t('campaigns.addAltText')} checked={form.altbody !== null} onChange={(on) => set({ altbody: on ? '' : null })} />
          {form.altbody !== null ? (
            <textarea rows={6} value={form.altbody} className="min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm" onChange={(e) => set({ altbody: e.target.value })} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
