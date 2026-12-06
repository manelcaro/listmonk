// Talks to the Go API on the same origin. Nginx proxies /api to the Go process.
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Called with the HTTP status when an admin API call is rejected for lack of a session.
let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

function encodeBody(options) {
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  let { body } = options;
  if (body !== undefined && body !== null && typeof body !== 'string' && !(body instanceof FormData) && !(body instanceof Blob)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  return { ...options, headers, body, credentials: 'include' };
}

async function errorOf(response) {
  const text = await response.text();
  let message = response.statusText || `HTTP ${response.status}`;
  if (text) {
    try {
      const payload = JSON.parse(text);
      message = payload?.message || payload?.error || message;
    } catch {
      message = text.length < 300 ? text : message;
    }
  }
  if (typeof message !== 'string') message = JSON.stringify(message);
  return new ApiError(message, response.status);
}

export async function api(path, options = {}) {
  const response = await fetch(path, encodeBody(options));
  if (!response.ok) {
    const err = await errorOf(response);
    // A 403 is also a missing permission. Only a lost session sends the user to the login page.
    const lostSession = response.status === 401 || (response.status === 403 && /session/i.test(err.message));
    if (lostSession && path.startsWith('/api/') && !path.startsWith('/api/public/') && onUnauthorized) {
      onUnauthorized(response.status, err);
    }
    throw err;
  }
  const text = await response.text();
  if (!text) return null;
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    return text;
  }
  return payload && typeof payload === 'object' && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
}

// Fetches a file and hands it to the browser as a download.
export async function download(path, options = {}, fallbackName = 'download') {
  const response = await fetch(path, encodeBody(options));
  if (!response.ok) throw await errorOf(response);
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = match ? match[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Fetches a text body (HTML previews) without JSON decoding.
export async function fetchText(path, options = {}) {
  const response = await fetch(path, encodeBody(options));
  if (!response.ok) throw await errorOf(response);
  return response.text();
}

export function asRows(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

export function qs(params) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) value.forEach((v) => q.append(key, v));
    else q.set(key, value);
  });
  const s = q.toString();
  return s ? `?${s}` : '';
}
