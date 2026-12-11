import { Suspense, forwardRef, lazy } from 'react';

// The editor pulls in MUI, prettier, and highlight.js. It loads in its own chunk on first use.
const Builder = lazy(() => import('./EmailBuilder.jsx'));

const EmailBuilder = forwardRef(function LazyEmailBuilder(props, ref) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading the visual editor.</p>}>
      <Builder ref={ref} {...props} />
    </Suspense>
  );
});

export default EmailBuilder;

// Renders a stored body_source document to HTML without mounting the editor.
export async function renderBuilderHtml(source) {
  const m = await import('./EmailBuilder.jsx');
  return m.renderBuilderHtml(source);
}
