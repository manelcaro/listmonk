import { useEffect } from 'react';
import { api } from './api.js';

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

export function usePublicAppearance() {
  useEffect(() => {
    if (applied.public) {
      applyAppearance('public');
      return;
    }
    api('/api/public/appearance')
      .then((d) => applyAppearance('public', d?.custom_css, d?.custom_js))
      .catch(() => {});
  }, []);
}

// /api/settings needs the settings:get permission. Without it the admin has no custom appearance.
export function useAdminAppearance(enabled) {
  useEffect(() => {
    if (!enabled) return;
    if (applied.admin) {
      applyAppearance('admin');
      return;
    }
    api('/api/settings')
      .then((s) => applyAppearance('admin', s?.['appearance.admin.custom_css'], s?.['appearance.admin.custom_js']))
      .catch(() => {});
  }, [enabled]);
}
