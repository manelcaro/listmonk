// Logs every fetch from this page and stamps X-Request-Id so the Go API log can be paired with it.
// The query string is kept, except values whose name looks like a secret.

const SECRET = /token|password|secret|api[_-]?key|authorization|code/i;

function isSecret(key) {
  return SECRET.test(key) || key.toLowerCase() === 'sig';
}

function requestId() {
  if (crypto && crypto.getRandomValues) {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(16).slice(2, 10);
}

function redactSearch(search) {
  if (!search) return '';
  const params = new URLSearchParams(search);
  params.forEach((_, key) => {
    if (isSecret(key)) params.set(key, '***');
  });
  const text = params.toString();
  return text ? `?${text}` : '';
}

function targetOf(input) {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input instanceof Request ? input.url : String(input);
  try {
    const url = new URL(raw, window.location.origin);
    return url.pathname + redactSearch(url.search);
  } catch {
    return raw;
  }
}

const nativeFetch = window.fetch.bind(window);

window.fetch = function tracedFetch(input, init) {
  const id = requestId();
  const method = ((init && init.method) || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const headers = new Headers((init && init.headers) || (input instanceof Request ? input.headers : undefined));
  headers.set('X-Request-Id', id);
  const target = targetOf(input);
  const started = performance.now();
  return nativeFetch(input, { ...(init || {}), headers }).then(
    (response) => {
      const ms = Math.round(performance.now() - started);
      console.info(`react ${id} ${method} ${target} -> ${response.status} ${ms}ms`);
      return response;
    },
    (error) => {
      const ms = Math.round(performance.now() - started);
      const message = error && error.message ? error.message : error;
      console.info(`react ${id} ${method} ${target} error ${message} ${ms}ms`);
      throw error;
    },
  );
};

// A click or a form that makes the browser load a document. fetch does not see these.
function logNavigate(method, raw) {
  console.info(`react ${requestId()} ${method} ${targetOf(raw)} -> navigate`);
}

function onClick(event) {
  if (event.defaultPrevented || (event.button !== 0 && event.button !== 1)) return;
  const node = event.target && event.target.nodeType === 1 ? event.target : event.target && event.target.parentElement;
  const link = node && node.closest ? node.closest('a[href]') : null;
  if (!link) return;
  const href = link.getAttribute('href') || '';
  if (!href || href.startsWith('#') || href.toLowerCase().startsWith('javascript:')) return;
  logNavigate('GET', link.href);
}

function onSubmit(event) {
  if (event.defaultPrevented) return;
  const form = event.target;
  if (!form || !form.action) return;
  logNavigate((form.method || 'GET').toUpperCase(), form.action);
}

const tracedDocs = new WeakSet();

// Attaches the navigation log to a document. The preview iframe is a separate document.
export function traceDocument(doc) {
  if (!doc || tracedDocs.has(doc)) return;
  tracedDocs.add(doc);
  doc.addEventListener('click', onClick, false);
  doc.addEventListener('submit', onSubmit, false);
}

traceDocument(document);

const nativeOpen = window.open.bind(window);
window.open = function tracedOpen(url, ...rest) {
  if (url) logNavigate('GET', String(url));
  return nativeOpen(url, ...rest);
};

try {
  const assign = window.location.assign.bind(window.location);
  window.location.assign = function tracedAssign(url) {
    logNavigate('GET', String(url));
    return assign(url);
  };
} catch {
  // location.assign is not writable in this browser. Link clicks are still logged.
}
