import { t, ts } from '../../i18n.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { Field, confirmAction, useAction, useToast } from '../../ui.jsx';
import { useSession } from '../session.jsx';
import { Num, PASSWORD_HELP, Select, Switch, Text, commas, hasDummy } from './common.jsx';

const SMTP_TEMPLATES = {
  Gmail: { host: 'smtp.gmail.com', port: 465, auth_protocol: 'login', tls_type: 'TLS' },
  'Gmail Relay': { host: 'smtp-relay.gmail.com', port: 465, auth_protocol: 'login', tls_type: 'TLS', hello_hostname: true },
  'Amazon SES': { host: 'email-smtp.YOUR-REGION.amazonaws.com', port: 465, auth_protocol: 'login', tls_type: 'TLS' },
  'Azure ACS': { host: 'smtp.azurecomm.net', port: 587, auth_protocol: 'login', tls_type: 'STARTTLS' },
  Mailgun: { host: 'smtp.mailgun.org', port: 465, auth_protocol: 'login', tls_type: 'TLS' },
  Mailjet: { host: 'in-v3.mailjet.com', port: 465, auth_protocol: 'cram', tls_type: 'TLS' },
  Sendgrid: { host: 'smtp.sendgrid.net', port: 465, auth_protocol: 'login', tls_type: 'TLS' },
  Postmark: { host: 'smtp.postmarkapp.com', port: 587, auth_protocol: 'cram', tls_type: 'STARTTLS' },
  'Forward Email': { host: 'smtp.forwardemail.net', port: 465, auth_protocol: 'login', tls_type: 'TLS' },
  Lettermint: { host: 'smtp.lettermint.co', port: 465, auth_protocol: 'login', tls_type: 'TLS' },
};

export function newSMTP() {
  return {
    _key: Math.random().toString(36).slice(2),
    name: '',
    enabled: true,
    exclude_from_default: false,
    host: '',
    hello_hostname: '',
    port: 587,
    auth_protocol: 'none',
    username: '',
    password: '',
    email_headers: [],
    strEmailHeaders: '[]',
    showHeaders: false,
    from_addresses: '',
    max_conns: 10,
    max_msg_retries: 2,
    msg_retry_delay: '10ms',
    idle_timeout: '15s',
    wait_timeout: '5s',
    tls_type: 'STARTTLS',
    tls_skip_verify: false,
  };
}

// Converts a form SMTP block to the shape the API expects. Throws on invalid custom headers.
export function smtpPayload(item, n) {
  const { _key, strEmailHeaders, showHeaders, ...rest } = item;
  let headers = [];
  const raw = (strEmailHeaders || '').trim();
  if (raw && raw !== '[]') {
    try {
      headers = JSON.parse(raw);
    } catch {
      throw new Error(ts('settings.smtp.headersInvalidJSON', { num: n + 1 }));
    }
    if (!Array.isArray(headers)) throw new Error(ts('settings.smtp.headersNotArray', { num: n + 1 }));
  }
  return {
    ...rest,
    host: (rest.host || '').trim(),
    exclude_from_default: Boolean(rest.exclude_from_default && (rest.name || '').trim()),
    email_headers: headers,
    from_addresses: commas(rest.from_addresses),
  };
}

function SmtpItem({ ctx, item, n, count, fromEmail }) {
  const toast = useToast();
  const { config } = useSession();
  const [open, setOpen] = useState(!item.uuid);
  const [testing, setTesting] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const test = useAction();
  const base = ['smtp', n];
  const p = (key) => [...base, key];
  const set = (key, value) => ctx.set(p(key), value);

  function remove() {
    if (!confirmAction(ts('settings.smtp.confirmRemove', { num: n + 1 }))) return;
    ctx.set('smtp', ctx.form.smtp.filter((_, i) => i !== n));
  }

  function fill(name) {
    const tpl = SMTP_TEMPLATES[name];
    let helo = '';
    if (tpl.hello_hostname) {
      try {
        helo = new URL(config?.root_url || window.location.origin).hostname;
      } catch {
        helo = '';
      }
    }
    ctx.set(base, { ...item, ...tpl, username: '', password: '', hello_hostname: helo, tls_skip_verify: false });
  }

  async function runTest() {
    if (!item.host || !item.port) {
      test.setError(t('settings.smtp.enterHostPort'));
      return;
    }
    if (item.auth_protocol !== 'none' && hasDummy(item.password)) {
      set('password', '');
      toast(t('settings.smtp.testEnterEmail'), 'error');
      return;
    }
    let payload;
    try {
      payload = smtpPayload(item, n);
    } catch (err) {
      test.setError(err.message);
      return;
    }
    const out = await test.run(() => api('/api/settings/smtp/test', { method: 'POST', body: { ...payload, email: testEmail } }));
    if (out !== undefined) toast(t('settings.smtp.testSent'));
  }

  const off = !item.enabled;
  const noAuth = item.auth_protocol === 'none';

  return (
    <details className="box settings-item" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="muted">#{n + 1}</span> <strong>{item.name || item.host}</strong>
        <span className="spacer" />
        <span className="row" onClick={(e) => e.stopPropagation()} role="presentation">
          <label className="check-field">
            <input type="checkbox" checked={Boolean(item.enabled)} onChange={(e) => set('enabled', e.target.checked)} />
            <span>{t('globals.terms.enabled')}</span>
          </label>
          <button
            type="button"
            className="secondary small"
            disabled={off}
            onClick={() => { setTesting((v) => !v); setOpen(true); test.setError(''); }}
          >
            {t('globals.buttons.testConnection')}
          </button>
          {count > 1 ? <button type="button" className="danger small" onClick={remove}>{t('globals.buttons.delete')}</button> : null}
        </span>
      </summary>

      {testing ? (
        <div className="box settings-sub">
          <p className="small"><strong>{t('settings.smtp.fromEmail')}</strong> {fromEmail}</p>
          <Field label={t('settings.smtp.toEmail')}>
            <div className="row nowrap">
              <input type="email" required placeholder="email@site.com" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
              <button type="button" disabled={test.busy || !testEmail} onClick={runTest}>{test.busy ? t('globals.buttons.sending') : t('settings.smtp.sendTest')}</button>
            </div>
          </Field>
          {test.error ? <textarea className="test-error" readOnly rows={4} value={test.error} /> : null}
        </div>
      ) : null}

      <fieldset className="plain-fieldset" disabled={off}>
        <h4>{t('globals.fields.host')}</h4>
        <div className="grid two">
          <Text ctx={ctx} path={p('host')} label={t('globals.fields.host')} maxLength={200} placeholder="smtp.yourmailserver.net" help={t('settings.mailserver.hostHelp')} />
          <Num ctx={ctx} path={p('port')} label={t('globals.fields.port')} min={1} max={65535} placeholder="25" help={t('settings.mailserver.portHelp')} />
        </div>
        <div className="row small">
          {Object.keys(SMTP_TEMPLATES).map((name) => (
            <button key={name} type="button" className="link" onClick={() => fill(name)}>{name}</button>
          ))}
        </div>

        <h4>{t('globals.fields.authProtocol')}</h4>
        <Select
          ctx={ctx}
          path={p('auth_protocol')}
          label={t('globals.fields.authProtocol')}
          options={[['login', 'LOGIN'], ['cram', 'CRAM'], ['plain', 'PLAIN'], ['none', t('globals.terms.none')]]}
        />
        <div className="grid two">
          <Text ctx={ctx} path={p('username')} label={t('globals.fields.username')} maxLength={200} placeholder="mysmtp" disabled={noAuth} />
          <Text ctx={ctx} path={p('password')} label={t('globals.fields.password')} type="password" maxLength={200} disabled={noAuth} help={PASSWORD_HELP} />
        </div>

        <h4>{t('settings.mailserver.tls')}</h4>
        <Text
          ctx={ctx}
          path={p('hello_hostname')}
          label={t('settings.smtp.heloHost')}
          maxLength={200}
          help={t('settings.smtp.heloHostHelp')}
        />
        <div className="grid two">
          <Select
            ctx={ctx}
            path={p('tls_type')}
            label={t('settings.mailserver.tls')}
            options={[['none', t('globals.states.off')], ['STARTTLS', 'STARTTLS'], ['TLS', 'SSL/TLS']]}
            help={t('settings.mailserver.tlsHelp')}
          />
          <Switch
            ctx={ctx}
            path={p('tls_skip_verify')}
            label={t('settings.mailserver.skipTLS')}
            disabled={item.tls_type === 'none'}
            help={t('settings.mailserver.skipTLSHelp')}
          />
        </div>

        <h4>{t('globals.terms.connection')}</h4>
        <div className="grid two">
          <Num ctx={ctx} path={p('max_conns')} label={t('globals.fields.maxConns')} min={1} max={65535} placeholder="25" help={t('settings.mailserver.maxConnsHelp')} />
          <Text
            ctx={ctx}
            path={p('idle_timeout')}
            label={t('globals.fields.idleTimeout')}
            maxLength={10}
            placeholder="15s"
            help={t('settings.mailserver.idleTimeoutHelp')}
          />
          <Text
            ctx={ctx}
            path={p('wait_timeout')}
            label={t('globals.fields.waitTimeout')}
            maxLength={10}
            placeholder="5s"
            help={t('settings.mailserver.waitTimeoutHelp')}
          />
          <Num ctx={ctx} path={p('max_msg_retries')} label={t('globals.fields.retries')} min={1} max={1000} placeholder="2" help={t('settings.mailserver.retriesHelp')} />
          <Text
            ctx={ctx}
            path={p('msg_retry_delay')}
            label={t('globals.fields.retryDelay')}
            maxLength={10}
            placeholder="0s"
            help={t('settings.smtp.retryDelayHelp')}
          />
        </div>

        <h4>{t('globals.fields.name')}</h4>
        <Text
          ctx={ctx}
          path={p('name')}
          label={t('globals.fields.name')}
          maxLength={100}
          placeholder="email-primary"
          required={Boolean(item.exclude_from_default)}
          help={t('settings.mailserver.nameHelp')}
        />
        <Text
          ctx={ctx}
          path={p('from_addresses')}
          label={t('settings.smtp.fromAddresses')}
          placeholder="user@example.com, anothersite.com"
          help={t('settings.smtp.fromAddressesHelp')}
        />
        <Switch
          ctx={ctx}
          label={t('settings.smtp.excludeFromDefault')}
          checked={Boolean(item.exclude_from_default && item.name)}
          disabled={!item.name}
          onChange={(v) => set('exclude_from_default', v)}
          help={t('settings.smtp.excludeFromDefaultHelp')}
        />

        {(item.email_headers || []).length === 0 && !item.showHeaders ? (
          <p><button type="button" className="link" onClick={() => set('showHeaders', true)}>{t('settings.smtp.setCustomHeaders')}</button></p>
        ) : (
          <Field
            label={t('globals.fields.customHeaders')}
            help={t('settings.smtp.customHeadersHelp')}
          >
            <textarea
              rows={4}
              className="mono"
              placeholder={'[{"X-Custom": "value"}]'}
              value={item.strEmailHeaders || ''}
              onChange={(e) => set('strEmailHeaders', e.target.value)}
            />
          </Field>
        )}
      </fieldset>
    </details>
  );
}

export function SmtpTab({ ctx }) {
  const items = ctx.form.smtp || [];
  const fromEmail = (ctx.form['app.from_email'] || '').split('\n')[0];
  return (
    <>
      {items.map((item, n) => (
        <SmtpItem key={item._key} ctx={ctx} item={item} n={n} count={items.length} fromEmail={fromEmail} />
      ))}
      <button type="button" onClick={() => ctx.set('smtp', [...items, newSMTP()])}>{t('settings.smtp.addServer')}</button>
    </>
  );
}
