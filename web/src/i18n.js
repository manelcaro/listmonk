import { api } from './api.js';

// The language map of app.lang, with English underneath for missing keys. Go merges both.
// It loads once before the first render: changing app.lang restarts the app.
// The rules match internal/i18n in Go: {param} substitutions and "singular | plural" values.
let lang = {};

// The language code (_.code) for dates and numbers, or 'en' if the browser does not know it.
export let locale = 'en';

const reParam = /\{([a-z0-9-.]+)\}/gi;

export async function loadI18n() {
  try {
    const data = await api('/api/public/lang');
    if (data && typeof data === 'object') lang = data;
  } catch {
    // Without the map, keys show as they are.
  }
  const code = lang['_.code'] || 'en';
  document.documentElement.lang = code;
  try {
    locale = Intl.DateTimeFormat.supportedLocalesOf([code]).length ? code : 'en';
  } catch {
    // A custom language pack with a code that is not a valid locale tag.
    locale = 'en';
  }
}

function singular(value) {
  if (!value.includes('|')) return value;
  return value.split('|')[0].trim();
}

function plural(value) {
  if (!value.includes('|')) return value;
  const chunks = value.split('|');
  return (chunks.length === 2 ? chunks[1] : chunks[0]).trim();
}

// Params can reference other keys, as in {globals.terms.lists}.
function subParams(value) {
  return value.includes('{') ? value.replace(reParam, (_m, key) => t(key)) : value;
}

function substitute(value, params) {
  let out = value;
  Object.entries(params).forEach(([name, v]) => {
    out = out.replaceAll(`{${name}}`, subParams(String(v)));
  });
  return out;
}

function has(key) {
  return Object.prototype.hasOwnProperty.call(lang, key) && typeof lang[key] === 'string';
}

export function t(key) {
  return has(key) ? singular(lang[key]) : key;
}

// ts('globals.messages.notFound', { name: 'x' })
export function ts(key, params = {}) {
  return has(key) ? substitute(singular(lang[key]), params) : key;
}

// tc('globals.terms.list', 2) returns the plural. {num} is n.
export function tc(key, n, params = {}) {
  if (!has(key)) return key;
  const value = n > 1 ? plural(lang[key]) : singular(lang[key]);
  return substitute(value, { num: n, ...params });
}
