import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ScopedCssBaseline, ThemeProvider } from '@mui/material';
import App, { DEFAULT_SOURCE } from './App';
import theme from './theme';
import { resetDocument, setReadOnly, subscribeDocument } from './documents/editor/EditorContext';
import { renderHtmlWithMeta } from './utils';

function parseSource(source) {
  if (!source) return DEFAULT_SOURCE;
  if (typeof source === 'object') return source;
  try {
    return JSON.parse(source);
  } catch {
    return DEFAULT_SOURCE;
  }
}

// Fix quotes in Go {{ templating }} that the builder HTML-escapes.
function fixTemplateQuotes(html) {
  return html.replace(/\{\{[^}]*\}\}/g, (m) => m.replace(/&quot;/g, '"'));
}

export function renderBuilderHtml(source) {
  const doc = parseSource(source);
  return fixTemplateQuotes(renderHtmlWithMeta(doc, { rootBlockId: 'root', outlook: Boolean(doc.root?.data?.outlook) }));
}

// The visual editor. It reads initialSource once (the stored body_source) and calls
// onChange(source, body) with the JSON document and its rendered HTML on every edit.
// readOnly shows the preview, HTML and JSON tabs only and never calls onChange.
// Change the React key to load another document.
const EmailBuilder = forwardRef(function EmailBuilder({
  initialSource, onChange, onSelectMedia, readOnly = false, height = '75vh',
}, ref) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSelectMediaRef = useRef(onSelectMedia);
  onSelectMediaRef.current = onSelectMedia;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    resetDocument(parseSource(initialSource));
    setReadOnly(readOnly);
    setReady(true);
    if (readOnly) return () => setReadOnly(false);
    const unsubscribe = subscribeDocument((doc) => {
      const body = fixTemplateQuotes(renderHtmlWithMeta(doc, { rootBlockId: 'root', outlook: Boolean(doc.root?.data?.outlook) }));
      onChangeRef.current?.(JSON.stringify(doc), body);
    });
    return unsubscribe;
    // initialSource and readOnly are read on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onSelect = () => onSelectMediaRef.current?.();
    window.addEventListener('email-builder:select-media', onSelect);
    return () => window.removeEventListener('email-builder:select-media', onSelect);
  }, []);

  useImperativeHandle(ref, () => ({
    // Puts a media URL into the image block that is open in the inspector.
    insertMedia(url) {
      const input = document.querySelector('.email-builder-container .image-url input');
      if (!input) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, url);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
  }), []);

  if (!ready) return null;
  return (
    <div className="email-builder-container" style={{ position: 'relative', height, overflow: 'hidden' }}>
      <ThemeProvider theme={theme}>
        <ScopedCssBaseline sx={{ height: '100%' }}>
          <App data={{}} height={height} />
        </ScopedCssBaseline>
      </ThemeProvider>
    </div>
  );
});

export default EmailBuilder;
