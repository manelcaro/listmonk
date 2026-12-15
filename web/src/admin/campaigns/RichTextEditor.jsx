import { Button } from '../../ui.jsx';
import DOMPurify from 'dompurify';
import { useEffect, useRef, useState } from 'react';
import { t, ts } from '../../i18n.js';
import { beautifyHTML } from './convert.jsx';

function cleanHtml(html) {
  return DOMPurify.sanitize(html || '');
}

// The labels are functions so that they resolve when the toolbar renders.
const BLOCKS = [
  { value: 'p', label: () => t('editor.paragraph') },
  { value: 'h1', label: () => ts('editor.headingLevel', { level: 1 }) },
  { value: 'h2', label: () => ts('editor.headingLevel', { level: 2 }) },
  { value: 'h3', label: () => ts('editor.headingLevel', { level: 3 }) },
  { value: 'blockquote', label: () => t('editor.blockquote') },
];

// A contentEditable HTML editor. onRequestImage(insert) opens a media picker and calls
// insert(url) with the chosen URL.
export default function RichTextEditor({ value, onChange, onRequestImage, disabled }) {
  const ref = useRef(null);
  const last = useRef(null);
  const range = useRef(null);
  const [source, setSource] = useState(false);

  useEffect(() => {
    if (!source && ref.current && value !== last.current) {
      const html = cleanHtml(value);
      ref.current.innerHTML = html;
      last.current = html;
    }
  }, [value, source]);

  function emit() {
    const raw = ref.current.innerHTML;
    const html = cleanHtml(raw);
    if (html !== raw) ref.current.innerHTML = html;
    last.current = html;
    onChange(html);
  }

  function saveRange() {
    const sel = window.getSelection();
    if (sel.rangeCount && ref.current.contains(sel.anchorNode)) range.current = sel.getRangeAt(0).cloneRange();
  }

  function restoreRange() {
    ref.current.focus();
    if (!range.current) return;
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range.current);
  }

  function exec(cmd, arg) {
    restoreRange();
    document.execCommand(cmd, false, arg);
    saveRange();
    emit();
  }

  function link() {
    saveRange();
    const url = window.prompt(t('editor.linkURL'), 'https://');
    if (!url) return;
    exec('createLink', url);
  }

  function image() {
    saveRange();
    onRequestImage((url) => exec('insertImage', url));
  }

  function toggleSource() {
    if (!source) onChange(cleanHtml(beautifyHTML(ref.current.innerHTML)));
    setSource((s) => !s);
  }

  // Toolbar buttons keep the editor selection by not taking focus.
  const keep = (e) => e.preventDefault();
  const btn = (label, title, onClick) => (
    <Button type="button" title={title} onMouseDown={keep} onClick={onClick} disabled={disabled || source} variant="outline">{label}</Button>
  );

  return (
    <div className={`overflow-hidden rounded-md border border-input bg-background ${disabled ? '[&_.rte-body]:bg-[#f7f9fb]' : ''}`}>
      <div className="flex flex-wrap gap-1 border-b border-border bg-[#fafbfc] p-1">
        <select 
          aria-label={t('editor.blockFormat')}
          style={{ width: 'auto', padding: '0.1rem 0.4rem' }}
          disabled={disabled || source}
          value=""
          onMouseDown={saveRange}
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => e.target.value && exec('formatBlock', `<${e.target.value}>`)}
        >
          <option value="">{t('globals.fields.format')}</option>
          {BLOCKS.map((b) => <option key={b.value} value={b.value}>{b.label()}</option>)}
        </select>
        {btn(<b>B</b>, t('editor.bold'), () => exec('bold'))}
        {btn(<i>I</i>, t('editor.italic'), () => exec('italic'))}
        {btn(<u>U</u>, t('editor.underline'), () => exec('underline'))}
        {btn(<s>S</s>, t('editor.strikethrough'), () => exec('strikeThrough'))}
        <span className="mx-1 w-px self-stretch bg-border" />
        {btn(`• ${t('globals.terms.list')}`, t('editor.bulletList'), () => exec('insertUnorderedList'))}
        {btn(`1. ${t('globals.terms.list')}`, t('editor.numberList'), () => exec('insertOrderedList'))}
        <span className="mx-1 w-px self-stretch bg-border" />
        {btn(t('globals.terms.link'), t('editor.insertLink'), link)}
        {btn(t('editor.unlink'), t('editor.removeLink'), () => exec('unlink'))}
        {onRequestImage ? btn(t('globals.terms.image'), t('editor.insertImageFromMedia'), image) : null}
        {btn(t('editor.line'), t('editor.hr'), () => exec('insertHorizontalRule'))}
        {btn(t('globals.buttons.clear'), t('editor.removeFormat'), () => exec('removeFormat'))}
        <span className="flex-1" />
        <Button type="button" onClick={toggleSource} disabled={disabled} variant="outline">{source ? t('editor.contentType.visual') : t('editor.htmlSource')}</Button>
      </div>
      <div
        ref={ref}
        className="max-h-[70vh] min-h-96 overflow-y-auto p-4 outline-none [&_img]:max-w-full"
        contentEditable={!disabled && !source}
        suppressContentEditableWarning
        style={source ? { display: 'none' } : undefined}
        onInput={emit}
        onBlur={saveRange}
        onKeyUp={saveRange}
        onMouseUp={saveRange}
      />
      {source ? (
        <textarea className="min-h-24 font-mono text-sm min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm" value={value || ''} onChange={(e) => onChange(cleanHtml(e.target.value))} disabled={disabled} spellCheck={false} />
      ) : null}
    </div>
  );
}
