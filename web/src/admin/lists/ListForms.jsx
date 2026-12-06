import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { asRows } from '../../api.js';
import {
  HtmlFrame, Loading, PageHead, useLoad, useToast,
} from '../../ui.jsx';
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

// The markup matches the form generator of the old admin (static/admin/assets/js/views/forms.js).
function renderFormHTML(lists, checked, redirectURL, config) {
  if (checked.length === 0) return '';
  const sub = config?.public_subscription || {};
  const root = config?.root_url || '';

  let h = `<form method="post" action="${root}/subscription/form" class="listmonk-form">\n`
    + '  <div>\n'
    + '    <h3>Subscribe</h3>\n'
    + '    <input type="hidden" name="nonce" />\n';

  if (redirectURL) {
    h += `    <input type="hidden" name="next" value="${escapeAttr(redirectURL)}" />\n`;
  }

  h += '\n'
    + '    <p><input type="email" name="email" required placeholder="E-mail" /></p>\n'
    + '    <p><input type="text" name="name" placeholder="Name (optional)" /></p>\n\n';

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
    + '    <input type="submit" value="Subscribe " />\n'
    + '  </div>\n'
    + '</form>';
  return h;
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
      <PageHead title="Forms">
        <Link to="/admin/lists">All lists</Link>
        {sub.enabled ? (
          <a href={`${config.root_url}/subscription/form`} target="_blank" rel="noopener noreferrer" title={`${config.root_url}/subscription/form`}>
            Public subscription page
          </a>
        ) : null}
      </PageHead>
      <Loading state={state} />
      {state.data && !lists.length ? <p className="box muted">There are no public lists to generate a form.</p> : null}
      {lists.length ? (
        <div className="forms-grid">
          <div className="box">
            <h2 style={{ marginTop: 0 }}>Lists</h2>
            <p className="muted small">Select lists to add to the form.</p>
            <ul className="plain">
              {lists.map((l) => (
                <li key={l.uuid}>
                  <label className="check-field">
                    <input type="checkbox" checked={checked.includes(l.uuid)} onChange={(e) => toggle(l.uuid, e.target.checked)} />
                    <span>{l.name}</span>
                  </label>
                </li>
              ))}
            </ul>

            <h2>Redirect URL</h2>
            <p className="muted small">Add URLs in Settings, Security to redirect users after form submission.</p>
            {redirectURLs.length ? (
              <ul className="plain">
                {['', ...redirectURLs].map((u) => (
                  <li key={u || 'none'}>
                    <label className="check-field">
                      <input type="radio" name="redirect-url" value={u} checked={redirectURL === u} onChange={() => setRedirectURL(u)} />
                      <span>{u || 'None'}</span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="box">
            <h2 style={{ marginTop: 0 }}>Form HTML</h2>
            <p className="muted small">
              Use the following HTML to show a subscription form on an external webpage. The form should have the email
              field and one or more <code>l</code> (list UUID) fields. The name field is optional.
            </p>
            {checked.length ? (
              <>
                <div className="row end" style={{ marginBottom: '0.5rem' }}>
                  <button type="button" className="small" onClick={() => copyText(html, toast)}>Copy</button>
                </div>
                <textarea className="code" readOnly value={html} aria-label="Form HTML" onFocus={(e) => e.target.select()} />
                <h3>Preview</h3>
                <HtmlFrame html={html} title="Form preview" className="frame form-preview" />
              </>
            ) : <p className="muted">Select one or more lists.</p>}
          </div>
        </div>
      ) : null}
    </>
  );
}
