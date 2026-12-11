import { t, tc } from '../../i18n.js';
import { Field, useToast , Button } from '../../ui.jsx';
import { Area, Num, Section, Switch, Text } from './common.jsx';

const OIDC_PROVIDERS = {
  Google: 'https://accounts.google.com',
  Microsoft: 'https://login.microsoftonline.com/{TENANT_HERE}/v2.0',
  Apple: 'https://appleid.apple.com',
};

function isProductionURL(url) {
  try {
    const u = new URL(url);
    return u.hostname !== 'localhost' && u.hostname !== '127.0.0.1';
  } catch {
    return false;
  }
}

function RoleSelect({ value, onChange, roles, empty, label, help, required }) {
  return (
    <Field label={label} help={help}>
      <select value={value ?? ''} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => onChange(e.target.value)} required={required}>
        <option value="" disabled={required}>{empty}</option>
        {roles.map((r) => <option key={r.id} value={String(r.id)}>{r.name}</option>)}
      </select>
    </Field>
  );
}

export function SecurityTab({ ctx, userRoles, listRoles }) {
  const toast = useToast();
  const oidc = ctx.form['security.oidc'] || {};
  const captcha = ctx.form['security.captcha'] || { altcha: {}, hcaptcha: {} };
  const captchaEnabled = Boolean(captcha.altcha?.enabled || captcha.hcaptcha?.enabled);
  const captchaProvider = captcha.hcaptcha?.enabled ? 'hcaptcha' : 'altcha';
  const rolesOn = Boolean(oidc.auto_create_users || oidc.auto_sync_roles);
  const setOIDC = (key, value) => ctx.set(['security.oidc', key], value);

  function toggleOIDC(on) {
    setOIDC('enabled', on);
    if (on && !oidc.redirect_url) {
      setOIDC('redirect_url', `${(ctx.form['app.root_url'] || '').replace(/\/+$/, '')}/auth/oidc`);
    }
  }

  function setCaptcha(enabled, provider) {
    ctx.set(['security.captcha', 'altcha', 'enabled'], enabled && provider === 'altcha');
    ctx.set(['security.captcha', 'hcaptcha', 'enabled'], enabled && provider === 'hcaptcha');
  }

  function setMapping(n, key, value) {
    ctx.set(['security.oidc', 'roles', n, key], value);
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast(t('globals.messages.copied'));
    } catch {
      toast(t('globals.messages.copyFailed'), 'error');
    }
  }

  const mappings = oidc.roles || [];

  return (
    <>
      <Section title={t('globals.buttons.login')}>
        <Text ctx={ctx} path="security.session_duration" label={t('globals.fields.sessionDuration')} required placeholder="7d" />
      </Section>

      <Section title={t('settings.security.signedLinks')}>
        <Switch
          ctx={ctx}
          path={['security.signed_links', 'enabled']}
          label={t('globals.buttons.enable')}
          help={t('settings.security.signedLinksHelp')}
        />
        <Text
          ctx={ctx}
          path={['security.signed_links', 'ttl']}
          label={t('settings.security.signedLinksTTL')}
          required
          placeholder="120d"
          help={t('settings.security.signedLinksTTLHelp')}
        />
      </Section>

      <Section title={t('settings.security.enableOIDC')}>
        <Switch ctx={ctx} label={t('globals.buttons.enable')} checked={Boolean(oidc.enabled)} onChange={toggleOIDC} help={t('settings.security.OIDCHelp')} />
        {oidc.enabled ? (
          <>
            <Text
              ctx={ctx}
              path={['security.oidc', 'provider_url']}
              label={t('settings.security.OIDCURL')}
              type="url"
              pattern="https?://.*"
              maxLength={300}
              placeholder="https://login.yoursite.com"
              required
            />
            <div className="flex flex-wrap items-center gap-3 text-sm">
              {Object.entries(OIDC_PROVIDERS).map(([name, url]) => (
                <Button key={name} type="button" variant="link" onClick={() => { setOIDC('provider_url', url); setOIDC('provider_name', name); }}
                >
                  {name}
                </Button>
              ))}
            </div>
            <Text ctx={ctx} path={['security.oidc', 'provider_name']} label={t('settings.security.OIDCName')} maxLength={200} />
            <Text ctx={ctx} path={['security.oidc', 'client_id']} label={t('settings.security.OIDCClientID')} maxLength={200} required />
            <Text ctx={ctx} path={['security.oidc', 'client_secret']} label={t('settings.security.OIDCClientSecret')} type="password" maxLength={200} required />
            <Field label={t('settings.security.OIDCRedirectURL')}>
              <div className="flex flex-wrap items-center gap-3 flex-nowrap">
                <input type="url" pattern="https?://.*" required value={oidc.redirect_url || ''} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setOIDC('redirect_url', e.target.value)} />
                <Button type="button" variant="outline" onClick={() => copy(oidc.redirect_url || '')}>{t('globals.buttons.copy')}</Button>
              </div>
            </Field>
            {!isProductionURL(oidc.redirect_url) ? (
              <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive text-sm">{t('settings.security.OIDCRedirectWarning')}</p>
            ) : null}

            <Switch
              ctx={ctx}
              path={['security.oidc', 'verify_email']}
              label={t('settings.security.OIDCVerifyEmail')}
              help={t('settings.security.OIDCVerifyEmailHelp')}
            />
            <Switch
              ctx={ctx}
              path={['security.oidc', 'logout']}
              label={t('settings.security.OIDCLogout')}
              help={t('settings.security.OIDCLogoutHelp')}
            />
            <Switch
              ctx={ctx}
              path={['security.oidc', 'auto_create_users']}
              label={t('settings.security.OIDCAutoCreateUsers')}
              help={t('settings.security.OIDCAutoCreateUsersHelp')}
            />
            <Switch ctx={ctx} path={['security.oidc', 'auto_sync_roles']} label={t('settings.security.OIDCAutoSyncRoles')} />

            <fieldset className="m-0 min-w-0 border-0 p-0" disabled={!rolesOn}>
              <h4>{t('globals.terms.roles')}</h4>
              {!userRoles.length ? <p className="border-l-4 border-primary bg-accent px-3 py-2 text-sm">{t('settings.security.rolesPermission')}</p> : null}
              <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
                <RoleSelect
                  label={t('settings.security.OIDCDefaultUserRole')}
                  value={oidc.default_user_role_id}
                  onChange={(v) => setOIDC('default_user_role_id', v)}
                  roles={userRoles}
                  empty="—"
                  required={rolesOn}
                  help={t('settings.security.OIDCDefaultRoleHelp')}
                />
                <RoleSelect
                  label={t('settings.security.OIDCDefaultListRole')}
                  value={oidc.default_list_role_id}
                  onChange={(v) => setOIDC('default_list_role_id', v)}
                  roles={listRoles}
                  empty={`— ${t('globals.terms.none')} —`}
                  help={t('settings.security.OIDCDefaultRoleHelp')}
                />
              </div>

              <h4>{t('settings.security.OIDCRoleMapping')}</h4>
              <p className="text-muted-foreground text-sm">{t('settings.security.OIDCRoleMappingHelp')}</p>
              {mappings.map((m, n) => (
                <div className="rounded-md border border-border bg-card p-4 my-3 bg-[#fafbfc]" key={n}>
                  <div className="flex flex-wrap items-center gap-3">
                    <strong>#{n + 1}</strong>
                    <span className="flex-1" />
                    <Button type="button" variant="destructive" size="sm" onClick={() => ctx.set(['security.oidc', 'roles'], mappings.filter((_, i) => i !== n))}
                    >
                      {t('globals.buttons.remove')}
                    </Button>
                  </div>
                  <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
                    <Field label={t('settings.security.OIDCClaim')}>
                      <input required placeholder="groups" value={m.claim || ''} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setMapping(n, 'claim', e.target.value)} />
                    </Field>
                    <Field label={t('globals.terms.value')}>
                      <input required placeholder="editors" value={m.match || ''} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setMapping(n, 'match', e.target.value)} />
                    </Field>
                    <RoleSelect
                      label={tc('users.userRole', 1)}
                      value={m.user_role_id}
                      onChange={(v) => setMapping(n, 'user_role_id', v)}
                      roles={userRoles}
                      empty={`— ${t('globals.terms.default')} —`}
                    />
                    <RoleSelect
                      label={tc('users.listRole', 1)}
                      value={m.list_role_id}
                      onChange={(v) => setMapping(n, 'list_role_id', v)}
                      roles={listRoles}
                      empty={`— ${t('globals.terms.default')} —`}
                    />
                  </div>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => ctx.set(['security.oidc', 'roles'], [...mappings, { claim: '', match: '', user_role_id: '', list_role_id: '' }])}
              >
                {t('settings.security.addMapping')}
              </Button>
            </fieldset>
          </>
        ) : null}
      </Section>

      <Section title={t('settings.security.enableCaptcha')}>
        <Switch
          ctx={ctx}
          label={t('globals.buttons.enable')}
          checked={captchaEnabled}
          onChange={(on) => setCaptcha(on, 'altcha')}
          help={t('settings.security.enableCaptchaHelp')}
        />
        {captchaEnabled ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-start gap-2">
                <input type="radio" name="captcha_provider" checked={captchaProvider === 'altcha'} onChange={() => setCaptcha(true, 'altcha')} />
                <span>ALTCHA</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="captcha_provider" checked={captchaProvider === 'hcaptcha'} onChange={() => setCaptcha(true, 'hcaptcha')} />
                <span>{t('settings.security.hcaptchaDeprecated')}</span>
              </label>
            </div>
            {captchaProvider === 'altcha' ? (
              <Num
                ctx={ctx}
                path={['security.captcha', 'altcha', 'complexity']}
                label={t('settings.security.altchaComplexity')}
                min={1000}
                max={1000000}
                help={t('settings.security.altchaComplexityHelp')}
              />
            ) : (
              <>
                <Text
                  ctx={ctx}
                  path={['security.captcha', 'hcaptcha', 'key']}
                  label={t('settings.security.captchaKey')}
                  maxLength={200}
                  help={t('settings.security.captchaKeyHelp')}
                />
                <Text ctx={ctx} path={['security.captcha', 'hcaptcha', 'secret']} label={t('settings.security.captchaSecret')} type="password" maxLength={200} />
              </>
            )}
          </>
        ) : null}
      </Section>

      <Section title={t('settings.security.trustedURLsCORS')}>
        <Area
          ctx={ctx}
          path="security.trusted_urls"
          label={t('settings.security.trustedURLs')}
          rows={5}
          placeholder="https://example.com"
          help={t('settings.security.trustedURLsHelp')}
        />
      </Section>
    </>
  );
}
