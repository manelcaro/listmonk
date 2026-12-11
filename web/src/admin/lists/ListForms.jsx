import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { asRows } from '../../api.js';
import { t } from '../../i18n.js';
import {
  HtmlFrame, Loading, PageHead, useLoad, useToast, Button } from '../../ui.jsx';
import { useSession } from '../session.jsx';
import { copyText } from './common.jsx';

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderFormHTML(lists, checked, redirectURL, config) {
  if (checked.length === 0) return '';
  const sub = config?.public_subscription || {};
  const root = config?.root_url || '';

  const subscribe = escapeAttr(t('globals.buttons.subscribe'));

  let h = `<form method="post" action="${root}/subscription/form" class="listmonk-form">\n`
    + '  <div>\n'
    + `    <h3>${subscribe}</h3>\n`
    + '    <input type="hidden" name="nonce" />\n';

  if (redirectURL) {
    h += `    <input type="hidden" name="next" value="${escapeAttr(redirectURL)}" />\n`;
  }

  h += '\n'
    + `    <p><input type="email" name="email" required placeholder="${escapeAttr(t('globals.fields.email'))}"  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"/></p>\n`
    + `    <p><input type="text" name="name" placeholder="${escapeAttr(t('public.subName'))}"  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"/></p>\n\n`;

  checked.forEach((uuid) => {
    const l = lists.find((x) => x.uuid === uuid);
    if (!l) return;
    h += '    <p>\n'
      + `      <input id="${l.uuid.substr(0, 5)}" type="checkbox" name="l" checked value="${l.uuid}" />\n`
      + `      <label for="${l.uuid.substr(0, 5)}">${l.name}</label>\n`;
    if (l.description) {
      h += '      <br />\n'
        + `      <span>${l.description}</span>\n`;
    }
    h += '    </p>\n';
  });

  if (sub.captcha_enabled) {
    if (sub.captcha_provider === 'altcha') {
      h += '\n'
        + `    <altcha-widget challenge="${root}/api/public/captcha/altcha"></altcha-widget>\n`
        + `    <${'script'} type="module" src="${root}/public/static/altcha.umd.js" async defer></${'script'}>\n`;
    } else if (sub.captcha_provider === 'hcaptcha') {
      h += '\n'
        + `    <div class="h-captcha" data-sitekey="${sub.captcha_key}"></div>\n`
        + `    <${'script'} src="https://js.hcaptcha.com/1/api.js" async defer></${'script'}>\n`;
    }
  }

  h += '\n'
    + `    <input type="submit" value="${subscribe}" />\n`
    + '  </div>\n'
    + '</form>';
  return h;
}

// Shows text between backticks as code.
function withCode(text) {
  return text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
}

export function ListForms() {
  const { config } = useSession();
  const toast = useToast();
  const state = useLoad('/api/lists?type=public&status=active&per_page=all&order_by=name&order=asc');
  const lists = asRows(state.data);
  const [checked, setChecked] = useState([]);
  const [redirectURL, setRedirectURL] = useState('');
  const sub = config?.public_subscription || {};
  const redirectURLs = sub.redirect_urls || [];

  const html = useMemo(() => renderFormHTML(lists, checked, redirectURL, config), [lists, checked, redirectURL, config]);

  function toggle(uuid, on) {
    setChecked((cur) => {
      if (on) return lists.filter((l) => l.uuid === uuid || cur.includes(l.uuid)).map((l) => l.uuid);
      return cur.filter((u) => u !== uuid);
    });
  }

  return (
    <>
      <PageHead title={t('globals.terms.forms')}>
        <Link to="/admin/lists">{t('menu.allLists')}</Link>
        {sub.enabled ? (
          <a href={`${config.root_url}/subscription/form`} target="_blank" rel="noopener noreferrer" title={`${config.root_url}/subscription/form`}>
            {t('forms.publicSubPage')}
          </a>
        ) : null}
      </PageHead>
      <Loading state={state} />
      {state.data && !lists.length ? <p className="rounded-md border border-border bg-card p-4 text-muted-foreground">{t('forms.noPublicLists')}</p> : null}
      {lists.length ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(220px,1fr)_2fr]">
          <div className="rounded-md border border-border bg-card p-4">
            <h2 style={{ marginTop: 0 }}>{t('globals.terms.lists')}</h2>
            <p className="text-muted-foreground text-sm">{t('forms.selectHelp')}</p>
            <ul className="m-0 list-none p-0">
              {lists.map((l) => (
                <li key={l.uuid}>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" checked={checked.includes(l.uuid)} onChange={(e) => toggle(l.uuid, e.target.checked)} />
                    <span>{l.name}</span>
                  </label>
                </li>
              ))}
            </ul>

            <h2>{t('globals.fields.redirectURL')}</h2>
            <p className="text-muted-foreground text-sm">{withCode(t('forms.redirectURLHelp'))}</p>
            {redirectURLs.length ? (
              <ul className="m-0 list-none p-0">
                {['', ...redirectURLs].map((u) => (
                  <li key={u || 'none'}>
                    <label className="flex items-start gap-2">
                      <input type="radio" name="redirect-url" value={u} checked={redirectURL === u} onChange={() => setRedirectURL(u)} />
                      <span>{u || t('globals.terms.none')}</span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="rounded-md border border-border bg-card p-4">
            <h2 style={{ marginTop: 0 }}>{t('forms.formHTML')}</h2>
            <p className="text-muted-foreground text-sm">
              {withCode(t('forms.formHTMLHelp'))}
            </p>
            {checked.length ? (
              <>
                <div className="flex flex-wrap items-center gap-3 justify-end" style={{ marginBottom: '0.5rem' }}>
                  <Button type="button" variant="default" size="sm" onClick={() => copyText(html, toast)}>{t('globals.buttons.copy')}</Button>
                </div>
                <textarea className="min-h-24 font-mono text-sm min-h-24 w-full rounded-md border border-input bg-background p-2 text-sm" readOnly value={html} aria-label={t('forms.formHTML')} onFocus={(e) => e.target.select()} />
                <h3>{t('globals.buttons.preview')}</h3>
                <HtmlFrame html={html} title={t('globals.buttons.preview')} className="h-[70vh] w-full border border-border bg-white h-96" />
              </>
            ) : <p className="text-muted-foreground">{t('forms.selectLists')}</p>}
          </div>
        </div>
      ) : null}
    </>
  );
}
