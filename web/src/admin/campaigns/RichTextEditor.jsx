import { useEffect, useRef, useState } from 'react';
import { t, ts } from '../../i18n.js';
import { beautifyHTML } from './convert.jsx';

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
      ref.current.innerHTML = value || '';
      last.current = value;
    }
  }, [value, source]);

  function emit() {
    const html = ref.current.innerHTML;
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
    if (!source) onChange(beautifyHTML(ref.current.innerHTML));
    setSource((s) => !s);
  }

  // Toolbar buttons keep the editor selection by not taking focus.
  const keep = (e) => e.preventDefault();
  const btn = (label, title, onClick) => (
    <button type="button" className="secondary" title={title} onMouseDown={keep} onClick={onClick} disabled={disabled || source}>{label}</button>
  );

  return (
    <div className={`rte${disabled ? ' disabled' : ''}`}>
      <div className="rte-toolbar">
        <select
          aria-label={t('editor.blockFormat')}
          style={{ width: 'auto', padding: '0.1rem 0.4rem' }}
          disabled={disabled || source}
          value=""
          onMouseDown={saveRange}
          onChange={(e) => e.target.value && exec('formatBlock', `<${e.target.value}>`)}
        >
          <option value="">{t('globals.fields.format')}</option>
          {BLOCKS.map((b) => <option key={b.value} value={b.value}>{b.label()}</option>)}
        </select>
        {btn(<b>B</b>, t('editor.bold'), () => exec('bold'))}
        {btn(<i>I</i>, t('editor.italic'), () => exec('italic'))}
        {btn(<u>U</u>, t('editor.underline'), () => exec('underline'))}
        {btn(<s>S</s>, t('editor.strikethrough'), () => exec('strikeThrough'))}
        <span className="sep" />
        {btn(`• ${t('globals.terms.list')}`, t('editor.bulletList'), () => exec('insertUnorderedList'))}
        {btn(`1. ${t('globals.terms.list')}`, t('editor.numberList'), () => exec('insertOrderedList'))}
        <span className="sep" />
        {btn(t('globals.terms.link'), t('editor.insertLink'), link)}
        {btn(t('editor.unlink'), t('editor.removeLink'), () => exec('unlink'))}
        {onRequestImage ? btn(t('globals.terms.image'), t('editor.insertImageFromMedia'), image) : null}
        {btn(t('editor.line'), t('editor.hr'), () => exec('insertHorizontalRule'))}
        {btn(t('globals.buttons.clear'), t('editor.removeFormat'), () => exec('removeFormat'))}
        <span className="spacer" />
        <button type="button" className="secondary" onClick={toggleSource} disabled={disabled}>{source ? t('editor.contentType.visual') : t('editor.htmlSource')}</button>
      </div>
      <div
        ref={ref}
        className="rte-body"
        contentEditable={!disabled && !source}
        suppressContentEditableWarning
        style={source ? { display: 'none' } : undefined}
        onInput={emit}
        onBlur={saveRange}
        onKeyUp={saveRange}
        onMouseUp={saveRange}
      />
      {source ? (
        <textarea className="code" value={value || ''} onChange={(e) => onChange(e.target.value)} disabled={disabled} spellCheck={false} />
      ) : null}
    </div>
  );
}
