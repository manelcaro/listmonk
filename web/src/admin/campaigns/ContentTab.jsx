import { useRef, useState } from 'react';
import { api } from '../../api.js';
import { t, ts } from '../../i18n.js';
import {
  Check, Field, HtmlFrame, confirmAction, useToast, Button } from '../../ui.jsx';
import EmailBuilder, { renderBuilderHtml } from '../../email-builder/index.jsx';
import RichTextEditor from './RichTextEditor.jsx';
import { beautifyHTML, convertContent, htmlToText } from './convert.jsx';
import { FORMATS, defaultTemplate, templatesOf } from './form.jsx';

// Inserts text at the cursor of a textarea and returns the new value.
function insertAtCursor(el, text) {
  if (!el) return null;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  return el.value.slice(0, start) + text + el.value.slice(end);
}

// The content tab of a campaign: format, template, body editor and plain text alternative.
// pickMedia(onPick) opens the media picker and calls onPick(media).
export function ContentTab({
  campaignId, form, set, templates, editable, pickMedia, builderKey, onReloadBuilder,
}) {
  const toast = useToast();
  const builder = useRef(null);
  const code = useRef(null);
  const [visualTpl, setVisualTpl] = useState('');
  const [converting, setConverting] = useState(false);
  const type = form.content_type;
  const visual = type === 'visual';

  async function changeFormat(to) {
    const from = type;
    if (to === from) return;
    if ((form.body || '').trim() && !confirmAction(t('editor.confirmSwitchFormat'))) return;
    setConverting(true);
    try {
      let body;
      let bodySource = null;
      if (from === 'markdown' && (to === 'richtext' || to === 'html')) {
        const html = await api(`/api/campaigns/${campaignId}/content`, {
          method: 'POST',
          body: { body: form.body, content_type: from, from, to },
        });
        body = beautifyHTML(String(html || '').trim());
      } else {
        ({ body, bodySource } = convertContent(form.body, from, to));
      }
      if (to === 'visual') body = await renderBuilderHtml(bodySource);
      let templateId = form.template_id;
      if (to === 'visual') templateId = null;
      else if (from === 'visual') templateId = defaultTemplate(templates)?.id ?? null;
      set({
        content_type: to, body, body_source: bodySource, template_id: templateId,
      });
      onReloadBuilder();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setConverting(false);
    }
  }

  async function importVisualTemplate() {
    if (!visualTpl) return;
    if ((form.body || '').trim() && !confirmAction(t('globals.messages.confirmOverwriteContent'))) return;
    try {
      const tpl = await api(`/api/templates/${visualTpl}`);
      set({ body: tpl.body || '', body_source: tpl.body_source || null });
      onReloadBuilder();
      toast(ts('campaigns.contentImported', { name: tpl.name }));
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function insertImage() {
    pickMedia((m) => {
      const text = type === 'markdown' ? `![${m.filename}](${m.url})` : `<img src="${m.url}" alt="${m.filename}" />`;
      const next = insertAtCursor(code.current, text);
      set({ body: next ?? `${form.body}${text}` });
    });
  }

  let editor;
  if (type === 'richtext') {
    editor = (
      <RichTextEditor
        value={form.body}
        onChange={(body) => set({ body })}
        onRequestImage={(insert) => pickMedia((m) => insert(m.url))}
        disabled={!editable}
      />
    );
  } else if (visual && !editable && !form.body_source) {
    editor = <HtmlFrame html={form.body} title={t('globals.fields.content')} />;
  } else if (visual && !editable) {
    editor = <div className="editor-builder"><EmailBuilder key={builderKey} initialSource={form.body_source} readOnly /></div>;
  } else if (visual) {
    editor = (
      <div className="editor-builder">
      <EmailBuilder
        key={builderKey}
        ref={builder}
        initialSource={form.body_source}
        onChange={(source, body) => set({ body_source: source, body })}
        onSelectMedia={() => pickMedia((m) => builder.current?.insertMedia(m.url))}
      />
      </div>
    );
  } else {
    editor = (
      <>
        {editable && type !== 'plain' ? (
          <div className="flex flex-wrap items-center gap-3" style={{ marginBottom: '0.4rem' }}>
            <Button type="button" onClick={insertImage} variant="outline" size="sm">{t('editor.insertImage')}</Button>
          </div>
        ) : null}
        <textarea 
          ref={code}
          className="min-h-24 font-mono text-sm min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm"
          value={form.body}
          spellCheck={type === 'plain'}
          disabled={!editable}
          aria-label={t('globals.fields.content')}
          onChange={(e) => set({ body: e.target.value })}
        />
      </>
    );
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Field label={t('globals.fields.format')}>
          <select value={type} disabled={!editable || converting} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => changeFormat(e.target.value)}>
            {FORMATS.map((f) => <option key={f.value} value={f.value}>{t(`editor.contentType.${f.value}`)}</option>)}
          </select>
        </Field>
        {!visual ? (
          <Field label={t('globals.terms.template')}>
            <select 
              value={form.template_id ?? ''}
              disabled={!editable}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set({ template_id: e.target.value ? Number(e.target.value) : null })}
            >
              {!form.template_id ? <option value="">{t('globals.terms.none')}</option> : null}
              {templatesOf(templates, 'campaign').map((tp) => (
                <option key={tp.id} value={tp.id}>{tp.name}{tp.is_default ? ` (${t('globals.terms.default')})` : ''}</option>
              ))}
            </select>
          </Field>
        ) : (
          <>
            <Field label={t('campaigns.visualTemplate')}>
              <select value={visualTpl} disabled={!editable} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setVisualTpl(e.target.value)}>
                <option value="">{t('globals.terms.none')}</option>
                {templatesOf(templates, 'campaign_visual').map((tp) => <option key={tp.id} value={tp.id}>{tp.name}</option>)}
              </select>
            </Field>
            <Button type="button" disabled={!editable || !visualTpl} onClick={importVisualTemplate} variant="outline">{t('globals.terms.import')}</Button>
          </>
        )}
        <span className="flex-1" />
        <a className="text-sm" href="https://listmonk.app/docs/templating/#template-expressions" target="_blank" rel="noopener noreferrer">{t('campaigns.contentTemplateExpressions')}</a>
      </div>

      {converting ? <p className="text-muted-foreground">{t('campaigns.contentConverting')}</p> : editor}

      {editable && type !== 'plain' ? (
        <div className="rounded-md border border-border bg-card p-4" style={{ marginTop: '1rem' }}>
          <Check
            label={t('campaigns.addAltText')}
            checked={form.altbody !== null}
            onChange={(on) => {
              if (on) set({ altbody: htmlToText(form.body || '') });
              else if (confirmAction(t('campaigns.contentRemoveAlt'))) set({ altbody: null });
            }}
          />
          {form.altbody !== null ? (
            <textarea rows={10} value={form.altbody} aria-label={t('campaigns.addAltText')} className="min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm" onChange={(e) => set({ altbody: e.target.value })} />
          ) : null}
        </div>
      ) : null}
    </>
  );
}
