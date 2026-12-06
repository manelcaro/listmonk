import { useEffect, useRef, useState } from 'react';
import {
  Link, useNavigate, useParams, useSearchParams,
} from 'react-router-dom';
import { api, asRows, fetchText, qs } from '../api.js';
import {
  Check, Field, HtmlFrame, Loading, Notice, PageHead, Table, Tag, confirmAction, formatDate, useAction, useLoad, useToast,
} from '../ui.jsx';
import { useSession } from './session.jsx';
import EmailBuilder from '../email-builder/index.jsx';
import { MediaPicker } from './Media.jsx';
import { PreviewModal, copyText } from './campaigns/shared.jsx';
import './campaigns.css';

const TYPES = [
  { value: 'campaign', label: 'Campaign (HTML)' },
  { value: 'campaign_visual', label: 'Campaign (visual)' },
  { value: 'tx', label: 'Transactional' },
];
const TPL_TAG = '{{ template "content" . }}';
const SORTS = [
  { value: 'created_at:asc', label: 'Oldest first' },
  { value: 'created_at:desc', label: 'Newest first' },
  { value: 'updated_at:desc', label: 'Recently updated' },
  { value: 'name:asc', label: 'Name' },
  { value: 'type:asc', label: 'Type' },
];

function typeLabel(type) {
  return TYPES.find((t) => t.value === type)?.label || type;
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
  const rows = type ? all.filter((t) => t.type === type) : all;

  useEffect(() => setSearch(query), [query]);

  function setParam(changes) {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next);
  }

  async function clone(t) {
    const name = window.prompt('Name of the new template', `Copy of ${t.name}`);
    if (!name || !name.trim()) return;
    try {
      const src = await api(`/api/templates/${t.id}`);
      const out = await api('/api/templates', {
        method: 'POST',
        body: {
          name: name.trim(), type: src.type, subject: src.subject, body: src.body, body_source: src.body_source ?? null,
        },
      });
      toast(`Created ${out.name}.`);
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function setDefault(t) {
    if (!confirmAction(`Make ${t.name} the default campaign template?`)) return;
    try {
      await api(`/api/templates/${t.id}/default`, { method: 'PUT' });
      toast(`${t.name} is now the default template.`);
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function remove(t) {
    if (!confirmAction(`Delete the template ${t.name}?`)) return;
    try {
      await api(`/api/templates/${t.id}`, { method: 'DELETE' });
      toast(`Deleted ${t.name}.`);
      state.reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Name',
      className: 'camp-name',
      render: (t) => (
        <>
          <Link to={`/admin/templates/${t.id}`}>{t.name}</Link>
          {t.is_default ? <> <Tag kind="ok">default</Tag></> : null}
          {t.type === 'tx' && t.subject ? <div className="subject">{t.subject}</div> : null}
        </>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      render: (t) => (
        <button type="button" className="link" title={`Filter by ${typeLabel(t.type)}`} onClick={() => setParam({ type: t.type })}>
          <Tag kind={t.type === 'tx' ? 'warn' : 'info'}>{typeLabel(t.type)}</Tag>
        </button>
      ),
    },
    { key: 'created_at', label: 'Created', className: 'camp-dates', render: (t) => formatDate(t.created_at) },
    { key: 'updated_at', label: 'Updated', className: 'camp-dates', render: (t) => formatDate(t.updated_at) },
    {
      key: 'actions',
      label: '',
      className: 'actions',
      render: (t) => (
        <div className="camp-actions">
          <button
            type="button"
            className="secondary small"
            onClick={() => setPreview({ title: t.name, load: () => fetchText(`/api/templates/${t.id}/preview`) })}
          >
            Preview
          </button>
          <Link to={`/admin/templates/${t.id}`}>{canManage ? 'Edit' : 'View'}</Link>
          {canManage ? <button type="button" className="secondary small" onClick={() => clone(t)}>Clone</button> : null}
          {canManage && !t.is_default && t.type === 'campaign' ? (
            <button type="button" className="secondary small" onClick={() => setDefault(t)}>Set default</button>
          ) : null}
          {canManage && !t.is_default ? <button type="button" className="danger small" onClick={() => remove(t)}>Delete</button> : null}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead title={`Templates${state.data ? ` (${rows.length})` : ''}`}>
        {canManage ? <button type="button" onClick={() => navigate('/admin/templates/new')}>New template</button> : null}
      </PageHead>
      <div className="toolbar">
        <form className="row" onSubmit={(e) => { e.preventDefault(); setParam({ query: search.trim() }); }}>
          <input placeholder="Search templates" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="submit" className="secondary">Search</button>
        </form>
        <select value={type} onChange={(e) => setParam({ type: e.target.value })} aria-label="Type">
          <option value="">All types</option>
          {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select value={sort} onChange={(e) => setParam({ sort: e.target.value })} aria-label="Sort">
          {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {query || type ? <button type="button" className="link" onClick={() => setParams(new URLSearchParams())}>Clear filters</button> : null}
      </div>
      <Loading state={state} />
      {state.data ? <Table rows={rows} columns={columns} empty="No templates." /> : null}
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
    <div className="tpl-live">
      <Notice error={state.error} />
      <HtmlFrame html={state.html} title="Live preview" />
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
    type: TYPES.some((t) => t.value === params.get('type')) ? params.get('type') : 'campaign',
    subject: '',
    body: '',
    body_source: null,
  } : null));
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    if (!state.data) return;
    const t = state.data;
    setTpl(t);
    setForm({
      name: t.name || '', type: t.type || 'campaign', subject: t.subject || '', body: t.body || '', body_source: t.body_source ?? null,
    });
    setBuilderKey((k) => k + 1);
  }, [state.data]);

  async function submit(e) {
    e.preventDefault();
    if (!canManage) return;
    const out = await action.run(async () => {
      if (form.type === 'campaign_visual' && !form.body_source) throw new Error('Add content in the visual editor before saving.');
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
      toast(`Created ${out.name}.`);
      navigate('/admin/templates');
    } else {
      toast(`Updated ${out.name}.`);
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
        <PageHead title="Template" />
        <Loading state={state} />
      </>
    );
  }

  const visual = form.type === 'campaign_visual';
  const title = isNew ? 'New template' : (tpl?.name || 'Template');

  return (
    <>
      <PageHead title={title}>
        {tpl?.is_default ? <Tag kind="ok">default</Tag> : null}
        <Link to="/admin/templates">All templates</Link>
        <button
          type="button"
          className="secondary"
          onClick={() => setPreview({ title: form.name || 'Preview', load: () => previewBody(form.type, form.body) })}
        >
          Preview
        </button>
      </PageHead>
      <form onSubmit={submit}>
        <fieldset className="bare-fieldset" disabled={!canManage}>
          <div className="box" style={{ marginBottom: '1rem' }}>
            <div className="grid two">
              <Field label="Name">
                <input value={form.name} maxLength={200} required autoFocus={isNew} onChange={(e) => set({ name: e.target.value })} />
              </Field>
              <Field label="Type" help={isNew ? '' : 'The type cannot be changed after creation.'}>
                <select
                  value={form.type}
                  disabled={!isNew}
                  onChange={(e) => {
                    set({ type: e.target.value });
                    setBuilderKey((k) => k + 1);
                  }}
                >
                  {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </Field>
            </div>
            {form.type === 'tx' ? (
              <Field label="Subject" help="Can contain template expressions.">
                <input value={form.subject} maxLength={200} required onChange={(e) => set({ subject: e.target.value })} />
              </Field>
            ) : null}
          </div>

          <div className="box">
            <div className="row" style={{ marginBottom: '0.5rem' }}>
              <h3 style={{ margin: 0 }}>Content</h3>
              <span className="spacer" />
              {!visual && canManage ? <button type="button" className="secondary small" onClick={insertImage}>Insert image</button> : null}
              <Check label="Live preview" checked={live} onChange={setLive} />
            </div>
            {visual && canManage ? (
              <EmailBuilder
                key={builderKey}
                ref={builder}
                initialSource={form.body_source}
                onChange={(source, body) => set({ body_source: source, body })}
                onSelectMedia={() => setPicker({ onPick: (m) => builder.current?.insertMedia(m.url) })}
              />
            ) : null}
            {visual && !canManage && form.body_source ? <EmailBuilder key={builderKey} initialSource={form.body_source} readOnly /> : null}
            {visual && !canManage && !form.body_source ? <HtmlFrame html={form.body} title="Content" /> : null}
            {!visual ? (
              <textarea
                ref={code}
                className="code"
                value={form.body}
                spellCheck={false}
                aria-label="Template body"
                placeholder={form.type === 'campaign' ? `<html>...${TPL_TAG}...</html>` : ''}
                onChange={(e) => set({ body: e.target.value })}
              />
            ) : null}
            <p className="small muted">
              {form.type === 'campaign' ? <>The template must contain <code>{TPL_TAG}</code> where the campaign content goes. </> : null}
              <a href="https://listmonk.app/docs/templating" target="_blank" rel="noopener noreferrer">Templating reference</a>
            </p>
            {live ? <LivePreview type={form.type} body={form.body} /> : null}
          </div>
        </fieldset>

        <Notice error={action.error} />
        <div className="row" style={{ marginTop: '1rem' }}>
          {tpl ? <button type="button" className="secondary small copy-chip" onClick={() => copyText(tpl.id, toast)}>ID {tpl.id}</button> : null}
          <span className="spacer" />
          {canManage ? <button type="submit" disabled={action.busy}>{action.busy ? 'Saving' : 'Save'}</button> : null}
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
