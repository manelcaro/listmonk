import { useEffect } from 'react';
import { api } from './api.js';

const DEFAULT_TITLE = 'listmonk';
const DEFAULT_ICON = '/public/static/favicon.png';
export const DEFAULT_LOGO = '/public/static/logo.svg';

// The site name, logo, and favicon from Settings > General, and the public custom CSS and JS
// from Settings > Appearance. They load once before the first render: changing them restarts the app.
let site = {};

export async function loadSite() {
  try {
    const data = await api('/api/public/appearance');
    if (data && typeof data === 'object') site = data;
  } catch {
    // Without the settings, the pages use the listmonk name, logo, and icon.
  }
}

export function siteInfo() {
  return site;
}

function setIcon(href) {
  const link = document.querySelector('link[rel="icon"]');
  if (link) link.href = href;
}

// The custom CSS and JS from Settings > Appearance. A script runs once per page load,
// so only the style is swapped when the user moves between the public pages and the admin.
const applied = {};

export function applyAppearance(kind, css, js) {
  document.querySelectorAll('style[data-appearance]').forEach((el) => {
    if (el.dataset.appearance !== kind) el.remove();
  });
  if (applied[kind]) {
    if (applied[kind].style && !applied[kind].style.isConnected) document.head.appendChild(applied[kind].style);
    return;
  }
  applied[kind] = {};
  if (css) {
    const style = document.createElement('style');
    style.dataset.appearance = kind;
    style.textContent = css;
    document.head.appendChild(style);
    applied[kind].style = style;
  }
  if (js) {
    const script = document.createElement('script');
    script.dataset.appearance = kind;
    script.textContent = js;
    document.body.appendChild(script);
  }
}

// The public and login pages use the site name and favicon. The admin keeps the listmonk ones.
export function usePublicAppearance() {
  useEffect(() => {
    applyAppearance('public', site.custom_css, site.custom_js);
    document.title = site.site_name || DEFAULT_TITLE;
    setIcon(site.favicon_url || DEFAULT_ICON);
    return () => {
      document.title = DEFAULT_TITLE;
      setIcon(DEFAULT_ICON);
    };
  }, []);
}

// config is the /api/config response that the admin session loads.
export function useAdminAppearance(config) {
  useEffect(() => {
    if (!config) return;
    applyAppearance('admin', config.appearance?.custom_css, config.appearance?.custom_js);
  }, [config]);
}
