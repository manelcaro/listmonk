import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, asRows } from '../api.js';
import { t, tc, ts } from '../i18n.js';
import { Loading, Notice, PageHead, Tabs, useLoad, useToast , Button } from '../ui.jsx';
import { useSession } from './session.jsx';
import { AppearanceTab, GeneralTab, MediaTab, PerformanceTab, PrivacyTab } from './settings/BasicTabs.jsx';
import { BOUNCE_TYPES, BouncesTab } from './settings/BouncesTab.jsx';
import { MessengersTab } from './settings/MessengersTab.jsx';
import { SecurityTab } from './settings/SecurityTab.jsx';
import { SmtpTab, smtpPayload } from './settings/SmtpTab.jsx';
import { awaitRestart, commas, hasDummy, isDummy, lines, setIn } from './settings/common.jsx';

// label is a translation key; it is translated when rendered.
const TABS = [
  { id: 'general', label: 'globals.terms.general' },
  { id: 'performance', label: 'globals.terms.performance' },
  { id: 'privacy', label: 'globals.terms.privacy' },
  { id: 'security', label: 'globals.terms.security' },
  { id: 'media', label: 'settings.media.title' },
  { id: 'smtp', label: 'settings.smtp.name' },
  { id: 'bounces', label: 'globals.terms.bounces' },
  { id: 'messengers', label: 'settings.messengers.name' },
  { id: 'appearance', label: 'globals.terms.appearance' },
];

const randKey = () => Math.random().toString(36).slice(2);
const idStr = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
const idNum = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

// Converts the API settings into form state: lists become editable text.
function toForm(data) {
  const d = JSON.parse(JSON.stringify(data));
  d['app.from_email'] = (d['app.from_email'] || []).join('\n');
  d['app.notify_emails'] = (d['app.notify_emails'] || []).join(', ');
  d['privacy.domain_blocklist'] = (d['privacy.domain_blocklist'] || []).join('\n');
  d['privacy.domain_allowlist'] = (d['privacy.domain_allowlist'] || []).join('\n');
  d['security.trusted_urls'] = (d['security.trusted_urls'] || []).join('\n');
  d['upload.extensions'] = (d['upload.extensions'] || []).join(', ');
  d['bounce.ses'] = { ...(d['bounce.ses'] || {}), topic_arns: (d['bounce.ses']?.topic_arns || []).join('\n') };

  const oidc = d['security.oidc'] || {};
  d['security.oidc'] = {
    ...oidc,
    default_user_role_id: idStr(oidc.default_user_role_id),
    default_list_role_id: idStr(oidc.default_list_role_id),
    roles: (oidc.roles || []).map((r) => ({ ...r, user_role_id: idStr(r.user_role_id), list_role_id: idStr(r.list_role_id) })),
  };

  const captcha = d['security.captcha'] || {};
  d['security.captcha'] = { altcha: { enabled: false, complexity: 300000, ...captcha.altcha }, hcaptcha: { enabled: false, key: '', secret: '', ...captcha.hcaptcha } };

  d.smtp = (d.smtp || []).map((s) => ({
    ...s,
    _key: s.uuid || randKey(),
    from_addresses: (s.from_addresses || []).join(', '),
    strEmailHeaders: JSON.stringify(s.email_headers || [], null, 4),
    showHeaders: false,
  }));
  d.messengers = (d.messengers || []).map((m) => ({ ...m, _key: m.uuid || randKey() }));

  if (!Array.isArray(d['bounce.mailboxes']) || d['bounce.mailboxes'].length === 0) {
    d['bounce.mailboxes'] = [{
      enabled: false,
      type: 'pop',
      host: '',
      port: 995,
      auth_protocol: 'userpass',
      username: '',
      password: '',
      return_path: '',
      tls_enabled: true,
      tls_skip_verify: false,
      scan_interval: '15m',
    }];
  }
  const actions = d['bounce.actions'] || {};
  BOUNCE_TYPES.forEach(([typ]) => {
    actions[typ] = { count: 2, action: 'none', ...actions[typ] };
  });
  d['bounce.actions'] = actions;
  if (typeof d['appearance.public.show_powered_by'] !== 'boolean') {
    d['appearance.public.show_powered_by'] = true;
  }
  return d;
}

// Masked secrets are sent as '' so the API keeps the stored value. Throws on partly edited secrets.
function toPayload(form) {
  const d = JSON.parse(JSON.stringify(form));
  const secret = (value, name) => {
    if (isDummy(value)) return '';
    if (hasDummy(value)) throw new Error(ts('globals.messages.passwordChangeFull', { name }));
    return value;
  };

  d.smtp = d.smtp.map((s, i) => {
    const out = smtpPayload(s, i);
    out.password = secret(out.password, ts('settings.page.smtpName', { num: i + 1 }));
    return out;
  });
  d['bounce.mailboxes'] = d['bounce.mailboxes'].map((b, i) => ({
    ...b,
    host: (b.host || '').trim(),
    password: secret(b.password, ts('settings.page.bounceMailboxName', { num: i + 1 })),
  }));
  d.messengers = d.messengers.map(({ _key, ...m }, i) => ({ ...m, password: secret(m.password, ts('settings.page.messengerName', { num: i + 1 })) }));

  d['upload.s3'].aws_secret_access_key = secret(d['upload.s3'].aws_secret_access_key, 'S3');
  d['bounce.sendgrid'].key = secret(d['bounce.sendgrid'].key, 'SendGrid');
  d['bounce.azure'].shared_secret = secret(d['bounce.azure'].shared_secret, t('settings.bounces.azureSharedSecret'));
  d['bounce.postmark'].password = secret(d['bounce.postmark'].password, 'Postmark');
  d['bounce.forwardemail'].key = secret(d['bounce.forwardemail'].key, 'Forward Email');
  d['bounce.lettermint'].key = secret(d['bounce.lettermint'].key, 'Lettermint');
  d['security.captcha'].hcaptcha.secret = secret(d['security.captcha'].hcaptcha.secret, 'hCaptcha');
  d['security.oidc'].client_secret = secret(d['security.oidc'].client_secret, 'OIDC');

  d['app.from_email'] = lines(d['app.from_email']);
  d['app.notify_emails'] = commas(d['app.notify_emails']);
  d['privacy.domain_blocklist'] = lines(d['privacy.domain_blocklist']).map((v) => v.toLowerCase());
  d['privacy.domain_allowlist'] = lines(d['privacy.domain_allowlist']).map((v) => v.toLowerCase());
  d['security.trusted_urls'] = lines(d['security.trusted_urls']);
  d['upload.extensions'] = commas(d['upload.extensions']);
  d['bounce.ses'].topic_arns = lines(d['bounce.ses'].topic_arns);

  const oidc = d['security.oidc'];
  oidc.default_user_role_id = idNum(oidc.default_user_role_id);
  oidc.default_list_role_id = idNum(oidc.default_list_role_id);
  oidc.roles = oidc.roles.map((r) => ({ ...r, user_role_id: idNum(r.user_role_id), list_role_id: idNum(r.list_role_id) }));
  return d;
}

const BLOCKS = '.field, .switch-field';

function blockText(el) {
  const parts = [
    el.querySelector(':scope > span, :scope > .check-field > span')?.textContent,
    el.querySelector(':scope > small')?.textContent,
    el.closest('.settings-box')?.querySelector(':scope > h3')?.textContent,
    el.closest('.settings-panel')?.querySelector(':scope > h2')?.textContent,
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

// While searching, every tab is rendered. This hides the fields whose label, help, section or tab
// do not contain all the terms, and the sections and tabs left without a visible field.
// Returns the number of matching fields.
function useSettingsSearch(ref, terms, form) {
  const [count, setCount] = useState(0);
  const key = terms.join(' ');
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !terms.length) {
      setCount(0);
      return;
    }
    let n = 0;
    root.querySelectorAll(BLOCKS).forEach((el) => {
      const ok = terms.every((term) => blockText(el).includes(term));
      el.classList.toggle('search-hide', !ok);
      if (ok) {
        n += 1;
        el.closest('details')?.setAttribute('open', '');
      }
    });
    root.querySelectorAll('.settings-box, .settings-panel').forEach((el) => {
      const visible = [...el.querySelectorAll(BLOCKS)].some((b) => !b.classList.contains('search-hide'));
      el.classList.toggle('search-hide', !visible);
    });
    setCount(n);
    // form is a dependency because a change can render new fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, key, form]);
  return count;
}

export function Settings() {
  const { tab: tabParam } = useParams();
  const tab = TABS.some((x) => x.id === tabParam) ? tabParam : 'general';
  const navigate = useNavigate();
  const toast = useToast();
  const { can, config, reload: reloadSession } = useSession();
  const canManage = can('settings:manage');
  const canRoles = can('roles:get');

  const state = useLoad('/api/settings');
  const userRoles = useLoad(canRoles ? '/api/roles/users' : null);
  const listRoles = useLoad(canRoles ? '/api/roles/lists' : null);

  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const panelsRef = useRef(null);
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const matches = useSettingsSearch(panelsRef, terms, form);

  useEffect(() => {
    if (state.data) setForm(toForm(state.data));
  }, [state.data]);

  const set = useCallback((path, value) => setForm((f) => setIn(f, path, value)), []);
  const ctx = useMemo(() => ({ form, set }), [form, set]);

  const roleOpts = (rows) => asRows(rows).map((r) => ({ id: r.id, name: r.name }));

  async function onSubmit(e) {
    e.preventDefault();
    if (!canManage || busy) return;
    setError('');
    let payload;
    try {
      payload = toPayload(form);
    } catch (err) {
      setError(err.message);
      toast(err.message, 'error');
      return;
    }

    setBusy(t('globals.buttons.saving'));
    let out;
    try {
      out = await api('/api/settings', { method: 'PUT', body: payload });
    } catch (err) {
      setBusy('');
      setError(err.message);
      toast(err.message, 'error');
      return;
    }

    if (out && out.needs_restart) {
      toast(t('settings.needsRestart'));
    } else {
      setBusy(t('globals.buttons.restarting'));
      const ok = await awaitRestart();
      toast(ok ? t('settings.page.saved') : t('settings.page.savedNoAnswer'), ok ? 'ok' : 'error');
    }
    setBusy('');
    state.reload();
    reloadSession();
  }

  const body = (id) => {
    switch (id) {
      case 'performance': return <PerformanceTab ctx={ctx} />;
      case 'privacy': return <PrivacyTab ctx={ctx} />;
      case 'security': return <SecurityTab ctx={ctx} userRoles={roleOpts(userRoles.data)} listRoles={roleOpts(listRoles.data)} />;
      case 'media': return <MediaTab ctx={ctx} />;
      case 'smtp': return <SmtpTab ctx={ctx} />;
      case 'bounces': return <BouncesTab ctx={ctx} />;
      case 'messengers': return <MessengersTab ctx={ctx} />;
      case 'appearance': return <AppearanceTab ctx={ctx} />;
      default: return <GeneralTab ctx={ctx} />;
    }
  };

  return (
    <form className="flex flex-col" onSubmit={onSubmit}>
      <PageHead title={config?.version ? `${t('globals.terms.settings')} (${config.version})` : t('globals.terms.settings')}>
        {canManage ? (
          <Button type="submit" disabled={!form || Boolean(busy)} variant="default">{busy || t('globals.buttons.save')}</Button>
        ) : null}
      </PageHead>
      <Loading state={state} />
      <Notice error={error} />
      {!canManage && form ? <Notice>{t('settings.page.readOnly')}</Notice> : null}
      {form ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2 max-w-sm">
            <input 
              type="search"
              placeholder={t('settings.page.search')}
              aria-label={t('settings.page.search')}
              value={search}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setSearch(e.target.value)}
            />
            {searching ? <span className="text-muted-foreground text-sm">{matches ? tc('settings.page.matching', matches) : t('settings.page.noMatch')}</span> : null}
          </div>
          {!searching ? <Tabs tabs={TABS.map((x) => ({ ...x, label: t(x.label) }))} active={tab} onChange={(id) => navigate(`/admin/settings/${id}`)} /> : null}
          <fieldset ref={panelsRef} className="m-0 min-w-0 border-0 p-0" disabled={!canManage || Boolean(busy)}>
            {searching ? TABS.map((x) => (
              <div key={x.id} className="[&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-base">
                <h2>
                  <Button type="button" variant="link" onClick={() => { setSearch(''); navigate(`/admin/settings/${x.id}`); }}>{t(x.label)}</Button>
                </h2>
                {body(x.id)}
              </div>
            )) : body(tab)}
          </fieldset>
        </>
      ) : null}
    </form>
  );
}
