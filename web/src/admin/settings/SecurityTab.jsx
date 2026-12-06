import { Field, useToast } from '../../ui.jsx';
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
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} required={required}>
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
      toast('Copied.');
    } catch {
      toast('Could not copy to the clipboard.', 'error');
    }
  }

  const mappings = oidc.roles || [];

  return (
    <>
      <Section title="Login">
        <Text ctx={ctx} path="security.session_duration" label="Session duration" required placeholder="7d" />
      </Section>

      <Section title="Sign external links">
        <Switch
          ctx={ctx}
          path={['security.signed_links', 'enabled']}
          label="Enable"
          help="Make all outgoing subscriber-related links unique per list, campaign etc. IMPORTANT: Turning this on will invalidate previously sent unsigned URLs (opt-in, unsubscribe etc.)"
        />
        <Text
          ctx={ctx}
          path={['security.signed_links', 'ttl']}
          label="Link expiry"
          required
          placeholder="120d"
          help="Eg: 120d, 24h etc. Use 0 for no expiry. Changes apply to links (opt-in confirmation, unsubscribe etc.) in newly generated emails."
        />
      </Section>

      <Section title="OIDC SSO">
        <Switch ctx={ctx} label="Enable" checked={Boolean(oidc.enabled)} onChange={toggleOIDC} help="Enable OpenID Connect OAuth2 login via an OAuth provider." />
        {oidc.enabled ? (
          <>
            <Text
              ctx={ctx}
              path={['security.oidc', 'provider_url']}
              label="Provider URL"
              type="url"
              pattern="https?://.*"
              maxLength={300}
              placeholder="https://login.yoursite.com"
              required
            />
            <div className="row small">
              {Object.entries(OIDC_PROVIDERS).map(([name, url]) => (
                <button
                  key={name}
                  type="button"
                  className="link"
                  onClick={() => { setOIDC('provider_url', url); setOIDC('provider_name', name); }}
                >
                  {name}
                </button>
              ))}
            </div>
            <Text ctx={ctx} path={['security.oidc', 'provider_name']} label="Provider name" maxLength={200} />
            <Text ctx={ctx} path={['security.oidc', 'client_id']} label="Client ID" maxLength={200} required />
            <Text ctx={ctx} path={['security.oidc', 'client_secret']} label="Client secret" type="password" maxLength={200} required />
            <Field label="Redirect URL for OAuth provider">
              <div className="row nowrap">
                <input type="url" pattern="https?://.*" required value={oidc.redirect_url || ''} onChange={(e) => setOIDC('redirect_url', e.target.value)} />
                <button type="button" className="secondary" onClick={() => copy(oidc.redirect_url || '')}>Copy</button>
              </div>
            </Field>
            {!isProductionURL(oidc.redirect_url) ? (
              <p className="notice error small">This does not seem to be a production URL. Change the Root URL in &apos;General&apos; settings.</p>
            ) : null}

            <Switch
              ctx={ctx}
              path={['security.oidc', 'verify_email']}
              label="Verify e-mail"
              help="Require OIDC provider to confirm that the user's e-mail is verified."
            />
            <Switch
              ctx={ctx}
              path={['security.oidc', 'logout']}
              label="OIDC RP-initiated logout"
              help="Redirect to OIDC provider logout when logging out of listmonk."
            />
            <Switch
              ctx={ctx}
              path={['security.oidc', 'auto_create_users']}
              label="Auto-create users"
              help="Automatically create user on first login if the account doesn't exist."
            />
            <Switch ctx={ctx} path={['security.oidc', 'auto_sync_roles']} label="Auto-sync roles on every login" />

            <fieldset className="plain-fieldset" disabled={!rolesOn}>
              <h4>Roles</h4>
              {!userRoles.length ? <p className="notice small">The role lists need the roles:get permission.</p> : null}
              <div className="grid two">
                <RoleSelect
                  label="Default user role"
                  value={oidc.default_user_role_id}
                  onChange={(v) => setOIDC('default_user_role_id', v)}
                  roles={userRoles}
                  empty="—"
                  required={rolesOn}
                  help="Default role assigned when creating users or syncing roles from OIDC."
                />
                <RoleSelect
                  label="Default list role"
                  value={oidc.default_list_role_id}
                  onChange={(v) => setOIDC('default_list_role_id', v)}
                  roles={listRoles}
                  empty="— None —"
                  help="Default role assigned when creating users or syncing roles from OIDC."
                />
              </div>

              <h4>Claim-based role mapping</h4>
              <p className="muted small">Applied on login. If the claim value does not match, default roles above are assigned.</p>
              {mappings.map((m, n) => (
                <div className="box settings-sub" key={n}>
                  <div className="row">
                    <strong>#{n + 1}</strong>
                    <span className="spacer" />
                    <button
                      type="button"
                      className="danger small"
                      onClick={() => ctx.set(['security.oidc', 'roles'], mappings.filter((_, i) => i !== n))}
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid two">
                    <Field label="Claim">
                      <input required placeholder="groups" value={m.claim || ''} onChange={(e) => setMapping(n, 'claim', e.target.value)} />
                    </Field>
                    <Field label="Value">
                      <input required placeholder="editors" value={m.match || ''} onChange={(e) => setMapping(n, 'match', e.target.value)} />
                    </Field>
                    <RoleSelect
                      label="User role"
                      value={m.user_role_id}
                      onChange={(v) => setMapping(n, 'user_role_id', v)}
                      roles={userRoles}
                      empty="— Default —"
                    />
                    <RoleSelect
                      label="List role"
                      value={m.list_role_id}
                      onChange={(v) => setMapping(n, 'list_role_id', v)}
                      roles={listRoles}
                      empty="— Default —"
                    />
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="secondary small"
                onClick={() => ctx.set(['security.oidc', 'roles'], [...mappings, { claim: '', match: '', user_role_id: '', list_role_id: '' }])}
              >
                Add mapping
              </button>
            </fieldset>
          </>
        ) : null}
      </Section>

      <Section title="CAPTCHA">
        <Switch
          ctx={ctx}
          label="Enable"
          checked={captchaEnabled}
          onChange={(on) => setCaptcha(on, 'altcha')}
          help="Enable CAPTCHA on the public subscription form."
        />
        {captchaEnabled ? (
          <>
            <div className="row">
              <label className="check-field">
                <input type="radio" name="captcha_provider" checked={captchaProvider === 'altcha'} onChange={() => setCaptcha(true, 'altcha')} />
                <span>ALTCHA</span>
              </label>
              <label className="check-field">
                <input type="radio" name="captcha_provider" checked={captchaProvider === 'hcaptcha'} onChange={() => setCaptcha(true, 'hcaptcha')} />
                <span>hCaptcha (deprecated)</span>
              </label>
            </div>
            {captchaProvider === 'altcha' ? (
              <Num
                ctx={ctx}
                path={['security.captcha', 'altcha', 'complexity']}
                label="Altcha Complexity"
                min={1000}
                max={1000000}
                help="Higher values provide better security but slower solving (1000-1000000)."
              />
            ) : (
              <>
                <Text
                  ctx={ctx}
                  path={['security.captcha', 'hcaptcha', 'key']}
                  label="hCaptcha.com SiteKey"
                  maxLength={200}
                  help="Visit www.hcaptcha.com to obtain the key and secret."
                />
                <Text ctx={ctx} path={['security.captcha', 'hcaptcha', 'secret']} label="hCaptcha.com secret" type="password" maxLength={200} />
              </>
            )}
          </>
        ) : null}
      </Section>

      <Section title="Trusted URLs / CORS">
        <Area
          ctx={ctx}
          path="security.trusted_urls"
          label="Trusted URLs"
          rows={5}
          placeholder="https://example.com"
          help="URLs for form redirection and CORS origins for browser Javascript requests. Enter one URL per line (e.g.: https://example.com, http://example.com/thankyou.html). Leave empty to disable. Add * to allow all CORS origins (not valid for redirects and not recommended)."
        />
      </Section>
    </>
  );
}
