import { useEffect, useRef, useState } from 'react';
import {
  Link, useNavigate, useParams, useSearchParams,
} from 'react-router-dom';
import { api, asRows, fetchText, qs } from '../api.js';
import { t, ts } from '../i18n.js';
import {
  Check, Field, HtmlFrame, Loading, Notice, PageHead, Table, Tag, confirmAction, formatDate, useAction, useLoad, useToast, Button } from '../ui.jsx';
import { useSession } from './session.jsx';
import EmailBuilder from '../email-builder/index.jsx';
import { MediaPicker } from './Media.jsx';
import { PreviewModal, copyText } from './campaigns/shared.jsx';

// The labels are translation keys, resolved when rendering.
const TYPES = [
  { value: 'campaign', label: 'templates.typeCampaignHTML' },
  { value: 'campaign_visual', label: 'templates.typeCampaignVisual' },
  { value: 'tx', label: 'templates.typeTransactional' },
];
const TPL_TAG = '{{ template "content" . }}';
const SORTS = [
  { value: 'created_at:asc', label: () => t('templates.sortOldest') },
  { value: 'created_at:desc', label: () => t('templates.sortNewest') },
  { value: 'updated_at:desc', label: () => t('templates.sortUpdated') },
  { value: 'name:asc', label: () => t('globals.fields.name') },
  { value: 'type:asc', label: () => t('globals.fields.type') },
];

function typeLabel(type) {
  const found = TYPES.find((x) => x.value === type);
  return found ? t(found.label) : type;
}

export function Templates() {
  const { can } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const query = params.get('query') || '';
  const type = params.get('type') || '';
  const sort = params.get('sort') || 'created_at:asc';
  const [orderBy, order] = sort.split(':');
  const [search, setSearch] = useState(query);
  const [preview, setPreview] = useState(null);
  const canManage = can('templates:manage');
  const state = useLoad(`/api/templates${qs({
    query, order_by: orderBy, order, no_body: true,
  })}`);
  const all = asRows(state.data);
  const rows = type ? all.filter((tmpl) => tmpl.type === type) : all;

  useEffect(() => setSearch(query), [query]);

  function setParam(changes) {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next);
  }

  async function clone(tpl) {
    const name = window.prompt(t('templates.cloneName'), ts('globals.messages.copyOf', { name: tpl.name }));
    if (!name || !name.trim()) return;
    try {
      const src = await api(`/api/templates/${tpl.id}`);
      const out = await api('/api/templates', {
        method: 'POST',
        body: {
          name: name.trim(), type: src.type, subject: src.subject, body: src.body, body_source: src.body_source ?? null,
        },
      });
      toast(ts('globals.messages.created', { name: out.name }));
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function setDefault(tpl) {
    if (!confirmAction(ts('templates.confirmDefault', { name: tpl.name }))) return;
    try {
      await api(`/api/templates/${tpl.id}/default`, { method: 'PUT' });
      toast(ts('templates.nowDefault', { name: tpl.name }));
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function remove(tpl) {
    if (!confirmAction(ts('templates.confirmDelete', { name: tpl.name }))) return;
    try {
      await api(`/api/templates/${tpl.id}`, { method: 'DELETE' });
      toast(ts('globals.messages.deleted', { name: tpl.name }));
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const columns = [
    {
      key: 'name',
      label: t('globals.fields.name'),
      className: '[&_a]:font-semibold [&_a]:no-underline',
      render: (tpl) => (
        <>
          <Link to={`/admin/templates/${tpl.id}`}>{tpl.name}</Link>
          {tpl.is_default ? <> <Tag kind="ok">{t('globals.terms.default')}</Tag></> : null}
          {tpl.type === 'tx' && tpl.subject ? <div className="text-sm text-muted-foreground">{tpl.subject}</div> : null}
        </>
      ),
    },
    {
      key: 'type',
      label: t('globals.fields.type'),
      render: (tpl) => (
        <Button type="button" title={ts('globals.messages.filterBy', { name: typeLabel(tpl.type) })} variant="link" onClick={() => setParam({ type: tpl.type })}>
          <Tag kind={tpl.type === 'tx' ? 'warn' : 'info'}>{typeLabel(tpl.type)}</Tag>
        </Button>
      ),
    },
    { key: 'created_at', label: t('globals.fields.createdAt'), className: 'whitespace-nowrap text-xs', render: (tpl) => formatDate(tpl.created_at) },
    { key: 'updated_at', label: t('globals.fields.updatedAt'), className: 'whitespace-nowrap text-xs', render: (tpl) => formatDate(tpl.updated_at) },
    {
      key: 'actions',
      label: '',
      className: 'text-right whitespace-nowrap',
      render: (tpl) => (
        <div className="flex flex-wrap justify-end gap-1 text-sm">
          <Button type="button" variant="outline" size="sm" onClick={() => setPreview({ title: tpl.name, load: () => fetchText(`/api/templates/${tpl.id}/preview`) })}
          >
            {t('globals.buttons.preview')}
          </Button>
          <Link to={`/admin/templates/${tpl.id}`}>{canManage ? t('globals.buttons.edit') : t('globals.buttons.view')}</Link>
          {canManage ? <Button type="button" variant="outline" size="sm" onClick={() => clone(tpl)}>{t('globals.buttons.clone')}</Button> : null}
          {canManage && !tpl.is_default && tpl.type === 'campaign' ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setDefault(tpl)}>{t('globals.buttons.setDefault')}</Button>
          ) : null}
          {canManage && !tpl.is_default ? <Button type="button" variant="destructive" size="sm" onClick={() => remove(tpl)}>{t('globals.buttons.delete')}</Button> : null}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead title={`${t('globals.terms.templates')}${state.data ? ` (${rows.length})` : ''}`}>
        {canManage ? <Button type="button" variant="default" onClick={() => navigate('/admin/templates/new')}>{t('templates.newTemplate')}</Button> : null}
      </PageHead>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); setParam({ query: search.trim() }); }}>
          <input placeholder={t('templates.search')} value={search} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setSearch(e.target.value)} />
          <Button type="submit" variant="outline">{t('globals.buttons.search')}</Button>
        </form>
        <select value={type} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setParam({ type: e.target.value })} aria-label={t('globals.fields.type')}>
          <option value="">{t('globals.terms.allTypes')}</option>
          {TYPES.map((x) => <option key={x.value} value={x.value}>{t(x.label)}</option>)}
        </select>
        <select value={sort} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setParam({ sort: e.target.value })} aria-label={t('templates.sort')}>
          {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label()}</option>)}
        </select>
        {query || type ? <Button type="button" variant="link" onClick={() => setParams(new URLSearchParams())}>{t('globals.buttons.clearFilters')}</Button> : null}
      </div>
      <Loading state={state} />
      {state.data ? <Table rows={rows} columns={columns} empty={t('templates.empty')} /> : null}
      {preview ? <PreviewModal title={preview.title} load={preview.load} onClose={() => setPreview(null)} /> : null}
    </>
  );
}

function previewBody(type, body) {
  const fd = new FormData();
  fd.set('template_type', type);
  fd.set('body', body || '');
  return fetchText('/api/templates/preview', { method: 'POST', body: fd });
}

// Renders the unsaved template body after a pause in typing.
function LivePreview({ type, body }) {
  const [state, setState] = useState({ html: '', error: '' });
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const html = await previewBody(type, body);
        if (alive) setState({ html, error: '' });
      } catch (err) {
        if (alive) setState((s) => ({ ...s, error: err.message }));
      }
    }, 800);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [type, body]);
  return (
    <div className="mt-3">
      <Notice error={state.error} />
      <HtmlFrame html={state.html} title={t('templates.livePreview')} />
    </div>
  );
}

export function TemplateEdit() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const [params] = useSearchParams();
  const { can } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const canManage = can('templates:manage');
  const state = useLoad(isNew ? null : `/api/templates/${id}`);
  const action = useAction();
  const builder = useRef(null);
  const code = useRef(null);
  const [builderKey, setBuilderKey] = useState(0);
  const [picker, setPicker] = useState(null);
  const [preview, setPreview] = useState(null);
  const [live, setLive] = useState(false);
  const [tpl, setTpl] = useState(null);
  const [form, setForm] = useState(() => (isNew ? {
    name: '',
    type: TYPES.some((x) => x.value === params.get('type')) ? params.get('type') : 'campaign',
    subject: '',
    body: '',
    body_source: null,
  } : null));
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    if (!state.data) return;
    const tmpl = state.data;
    setTpl(tmpl);
    setForm({
      name: tmpl.name || '', type: tmpl.type || 'campaign', subject: tmpl.subject || '', body: tmpl.body || '', body_source: tmpl.body_source ?? null,
    });
    setBuilderKey((k) => k + 1);
  }, [state.data]);

  async function submit(e) {
    e.preventDefault();
    if (!canManage) return;
    const out = await action.run(async () => {
      if (form.type === 'campaign_visual' && !form.body_source) throw new Error(t('templates.visualEmpty'));
      const body = {
        name: form.name.trim(),
        type: form.type,
        subject: form.type === 'tx' ? form.subject : '',
        body: form.body,
        body_source: form.type === 'campaign_visual' ? form.body_source : null,
      };
      if (isNew) return api('/api/templates', { method: 'POST', body });
      return api(`/api/templates/${id}`, { method: 'PUT', body });
    });
    if (!out) return;
    if (isNew) {
      toast(ts('globals.messages.created', { name: out.name }));
      navigate('/admin/templates');
    } else {
      toast(ts('globals.messages.updated', { name: out.name }));
      setTpl(out);
    }
  }

  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    if (!canManage) return undefined;
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        submitRef.current(e);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canManage]);

  function insertImage() {
    setPicker({
      onPick: (m) => {
        const el = code.current;
        const text = `<img src="${m.url}" alt="${m.filename}" />`;
        if (!el) {
          set({ body: `${form.body}${text}` });
          return;
        }
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? start;
        set({ body: el.value.slice(0, start) + text + el.value.slice(end) });
      },
    });
  }

  if (!form) {
    return (
      <>
        <PageHead title={t('globals.terms.template')} />
        <Loading state={state} />
      </>
    );
  }

  const visual = form.type === 'campaign_visual';
  const title = isNew ? t('templates.newTemplate') : (tpl?.name || t('globals.terms.template'));

  return (
    <>
      <PageHead title={title}>
        {tpl?.is_default ? <Tag kind="ok">{t('globals.terms.default')}</Tag> : null}
        <Link to="/admin/templates">{t('templates.all')}</Link>
        <Button type="button" variant="outline" onClick={() => setPreview({ title: form.name || t('globals.buttons.preview'), load: () => previewBody(form.type, form.body) })}
        >
          {t('globals.buttons.preview')}
        </Button>
      </PageHead>
      <form onSubmit={submit}>
        <fieldset className="m-0 min-w-0 border-0 p-0" disabled={!canManage}>
          <div className="rounded-md border border-border bg-card p-4" style={{ marginBottom: '1rem' }}>
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
              <Field label={t('globals.fields.name')}>
                <input value={form.name} maxLength={200} required autoFocus={isNew} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ name: e.target.value })} />
              </Field>
              <Field label={t('globals.fields.type')} help={isNew ? '' : t('templates.typeLocked')}>
                <select 
                  value={form.type}
                  disabled={!isNew}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => {
                    set({ type: e.target.value });
                    setBuilderKey((k) => k + 1);
                  }}
                >
                  {TYPES.map((x) => <option key={x.value} value={x.value}>{t(x.label)}</option>)}
                </select>
              </Field>
            </div>
            {form.type === 'tx' ? (
              <Field label={t('globals.fields.subject')} help={t('templates.subjectHelp')}>
                <input value={form.subject} maxLength={200} required className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ subject: e.target.value })} />
              </Field>
            ) : null}
          </div>

          <div className="rounded-md border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-3" style={{ marginBottom: '0.5rem' }}>
              <h3 style={{ margin: 0 }}>{t('globals.fields.content')}</h3>
              <span className="flex-1" />
              {!visual && canManage ? <Button type="button" onClick={insertImage} variant="outline" size="sm">{t('editor.insertImage')}</Button> : null}
              <Check label={t('templates.livePreview')} checked={live} onChange={setLive} />
            </div>
            {visual && canManage ? (
              <div className="editor-builder">
              <EmailBuilder
                key={builderKey}
                ref={builder}
                initialSource={form.body_source}
                onChange={(source, body) => set({ body_source: source, body })}
                onSelectMedia={() => setPicker({ onPick: (m) => builder.current?.insertMedia(m.url) })}
              />
              </div>
            ) : null}
            {visual && !canManage && form.body_source ? <div className="editor-builder"><EmailBuilder key={builderKey} initialSource={form.body_source} readOnly /></div> : null}
            {visual && !canManage && !form.body_source ? <HtmlFrame html={form.body} title={t('globals.fields.content')} /> : null}
            {!visual ? (
              <textarea 
                ref={code}
                className="min-h-24 font-mono text-sm min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm"
                value={form.body}
                spellCheck={false}
                aria-label={t('templates.body')}
                placeholder={form.type === 'campaign' ? `<html>...${TPL_TAG}...</html>` : ''}
                onChange={(e) => set({ body: e.target.value })}
              />
            ) : null}
            <p className="text-sm text-muted-foreground">
              {form.type === 'campaign' ? <>{ts('templates.placeholderHelp', { placeholder: TPL_TAG })}{' '}</> : null}
              <a href="https://listmonk.app/docs/templating" target="_blank" rel="noopener noreferrer">{t('campaigns.templatingRef')}</a>
            </p>
            {live ? <LivePreview type={form.type} body={form.body} /> : null}
          </div>
        </fieldset>

        <Notice error={action.error} />
        <div className="flex flex-wrap items-center gap-3" style={{ marginTop: '1rem' }}>
          {tpl ? <Button type="button" className="font-mono text-xs" variant="outline" size="sm" onClick={() => copyText(tpl.id, toast)}>{t('globals.fields.id')} {tpl.id}</Button> : null}
          <span className="flex-1" />
          {canManage ? <Button type="submit" disabled={action.busy} variant="default">{action.busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</Button> : null}
        </div>
      </form>

      {picker ? (
        <MediaPicker
          onClose={() => setPicker(null)}
          onPick={(m) => {
            setPicker(null);
            picker.onPick(m);
          }}
        />
      ) : null}
      {preview ? <PreviewModal title={preview.title} load={preview.load} onClose={() => setPreview(null)} /> : null}
    </>
  );
}
