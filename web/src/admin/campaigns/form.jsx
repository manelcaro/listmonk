import { asRows } from '../../api.js';
import { Check, Field, useLoad } from '../../ui.jsx';
import { useSession } from '../session.jsx';
import { ListPicker, TagsInput, toLocalInput } from './shared.jsx';

export const FORMATS = [
  { value: 'richtext', label: 'Rich text' },
  { value: 'html', label: 'Raw HTML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'plain', label: 'Plain text' },
  { value: 'visual', label: 'Visual' },
];

export const EDITABLE_STATUSES = ['draft', 'scheduled', 'paused'];

// Lists and templates used by the campaign forms.
export function useCampaignRefs() {
  const { can } = useSession();
  const lists = useLoad('/api/lists?minimal=true&per_page=all');
  const templates = useLoad(can('templates:get') ? '/api/templates?no_body=true' : null);
  return {
    lists: asRows(lists.data),
    templates: asRows(templates.data),
    error: lists.error || templates.error,
  };
}

export function templatesOf(templates, type) {
  return templates.filter((t) => t.type === type);
}

export function defaultTemplate(templates) {
  const list = templatesOf(templates, 'campaign');
  return list.find((t) => t.is_default) || list[0] || null;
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
    throw new Error(`${label} is not valid JSON: ${err.message}`);
  }
}

// Builds the campaignReq payload of POST/PUT /api/campaigns. Throws on invalid JSON fields.
export function buildPayload(f) {
  const headers = f.headersOn ? parseJSON(f.headersStr, 'Custom headers', []) : [];
  if (!Array.isArray(headers)) throw new Error('Custom headers must be a JSON array of objects.');
  const attribs = parseJSON(f.attribsStr, 'Attributes', {});
  const archiveMeta = parseJSON(f.archiveMetaStr, 'Archive metadata', {});
  return {
    name: f.name,
    subject: f.subject,
    lists: f.lists,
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

function nextWeek() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(0, 0, 0, 0);
  return toLocalInput(d.toISOString());
}

// The fields of the "campaign" tab and of the new campaign form.
export function CampaignFields({ form, set, lists, templates, isNew, onContentType }) {
  const { config } = useSession();
  const messengers = [...new Set([...(config?.messengers || ['email']), form.messenger].filter(Boolean))];
  const visual = form.content_type === 'visual';
  return (
    <div className="grid two">
      <div className="box">
        <h3>Campaign</h3>
        <Field label="Name">
          <input value={form.name} maxLength={200} required autoFocus={isNew} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Subject" help="Can contain template expressions, for example {{ .Subscriber.FirstName }}.">
          <input value={form.subject} maxLength={5000} required onChange={(e) => set({ subject: e.target.value })} />
        </Field>
        <Field label="Tags">
          <TagsInput value={form.tags} onChange={(tags) => set({ tags })} />
        </Field>
      </div>

      <div className="box">
        <h3>Lists</h3>
        <ListPicker lists={lists} value={form.lists} onChange={(ids) => set({ lists: ids })} />
      </div>

      <div className="box">
        <h3>Sending</h3>
        <Field label="From address">
          <input
            value={form.from_email}
            list="campaign-from-emails"
            maxLength={2000}
            required
            placeholder="Your Name <noreply@yoursite.com>"
            onChange={(e) => set({ from_email: e.target.value })}
          />
          <datalist id="campaign-from-emails">
            {(config?.from_emails || []).map((e) => <option key={e} value={e} />)}
          </datalist>
        </Field>
        <Field label="Messenger">
          <select value={form.messenger} onChange={(e) => set({ messenger: e.target.value })}>
            {messengers.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
        <Field label="Format" help={isNew ? '' : 'Change the format in the Content tab.'}>
          <select value={form.content_type} disabled={!isNew} onChange={(e) => onContentType(e.target.value)}>
            {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </Field>
        {isNew ? (
          <Field label={visual ? 'Visual template' : 'Template'} help={visual ? 'The content of the chosen visual template is copied into the campaign.' : ''}>
            <select
              value={form.template_id ?? ''}
              onChange={(e) => set({ template_id: e.target.value ? Number(e.target.value) : null })}
            >
              {visual ? <option value="">None</option> : null}
              {templatesOf(templates, visual ? 'campaign_visual' : 'campaign').map((t) => (
                <option key={t.id} value={t.id}>{t.name}{t.is_default ? ' (default)' : ''}</option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>

      <div className="box">
        <h3>Schedule</h3>
        <Check
          label="Send later"
          checked={form.sendLater}
          onChange={(on) => set(on && !form.sendAt ? { sendLater: on, sendAt: nextWeek() } : { sendLater: on })}
        />
        {form.sendLater ? (
          <Field label="Date and time">
            <input type="datetime-local" value={form.sendAt} onChange={(e) => set({ sendAt: e.target.value })} />
          </Field>
        ) : null}
      </div>

      <div className="box">
        <h3>Custom headers</h3>
        <Check label="Add custom headers" checked={form.headersOn} onChange={(on) => set({ headersOn: on })} />
        {form.headersOn ? (
          <Field label="Headers" help='A JSON array of objects, for example [{"X-Custom": "value"}].'>
            <textarea className="code" style={{ minHeight: '8rem' }} value={form.headersStr} spellCheck={false} onChange={(e) => set({ headersStr: e.target.value })} />
          </Field>
        ) : null}
      </div>

      {isNew && form.content_type !== 'plain' ? (
        <div className="box">
          <h3>Alternate plain text</h3>
          <Check label="Add a plain text alternative to the HTML message" checked={form.altbody !== null} onChange={(on) => set({ altbody: on ? '' : null })} />
          {form.altbody !== null ? (
            <textarea rows={6} value={form.altbody} onChange={(e) => set({ altbody: e.target.value })} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
