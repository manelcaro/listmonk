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
      throw new Error(`SMTP #${n + 1}: custom headers are not valid JSON.`);
    }
    if (!Array.isArray(headers)) throw new Error(`SMTP #${n + 1}: custom headers must be a JSON array.`);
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
    if (!confirmAction(`Remove SMTP server #${n + 1}?`)) return;
    ctx.set('smtp', ctx.form.smtp.filter((_, i) => i !== n));
  }

  function fill(name) {
    const t = SMTP_TEMPLATES[name];
    let helo = '';
    if (t.hello_hostname) {
      try {
        helo = new URL(config?.root_url || window.location.origin).hostname;
      } catch {
        helo = '';
      }
    }
    ctx.set(base, { ...item, ...t, username: '', password: '', hello_hostname: helo, tls_skip_verify: false });
  }

  async function runTest() {
    if (!item.host || !item.port) {
      test.setError('Enter the host and port first.');
      return;
    }
    if (item.auth_protocol !== 'none' && hasDummy(item.password)) {
      set('password', '');
      toast('Re-enter password to test', 'error');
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
    if (out !== undefined) toast('Test e-mail sent.');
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
            <span>Enabled</span>
          </label>
          <button
            type="button"
            className="secondary small"
            disabled={off}
            onClick={() => { setTesting((t) => !t); setOpen(true); test.setError(''); }}
          >
            Test connection
          </button>
          {count > 1 ? <button type="button" className="danger small" onClick={remove}>Delete</button> : null}
        </span>
      </summary>

      {testing ? (
        <div className="box settings-sub">
          <p className="small"><strong>&apos;From&apos; e-mail:</strong> {fromEmail}</p>
          <Field label="To e-mail">
            <div className="row nowrap">
              <input type="email" required placeholder="email@site.com" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
              <button type="button" disabled={test.busy || !testEmail} onClick={runTest}>{test.busy ? 'Sending' : 'Send e-mail'}</button>
            </div>
          </Field>
          {test.error ? <textarea className="test-error" readOnly rows={4} value={test.error} /> : null}
        </div>
      ) : null}

      <fieldset className="plain-fieldset" disabled={off}>
        <h4>Host</h4>
        <div className="grid two">
          <Text ctx={ctx} path={p('host')} label="Host" maxLength={200} placeholder="smtp.yourmailserver.net" help="SMTP server's host address." />
          <Num ctx={ctx} path={p('port')} label="Port" min={1} max={65535} placeholder="25" help="SMTP server's port." />
        </div>
        <div className="row small">
          {Object.keys(SMTP_TEMPLATES).map((name) => (
            <button key={name} type="button" className="link" onClick={() => fill(name)}>{name}</button>
          ))}
        </div>

        <h4>Auth protocol</h4>
        <Select
          ctx={ctx}
          path={p('auth_protocol')}
          label="Auth protocol"
          options={[['login', 'LOGIN'], ['cram', 'CRAM'], ['plain', 'PLAIN'], ['none', 'None']]}
        />
        <div className="grid two">
          <Text ctx={ctx} path={p('username')} label="Username" maxLength={200} placeholder="mysmtp" disabled={noAuth} />
          <Text ctx={ctx} path={p('password')} label="Password" type="password" maxLength={200} disabled={noAuth} help={PASSWORD_HELP} />
        </div>

        <h4>TLS</h4>
        <Text
          ctx={ctx}
          path={p('hello_hostname')}
          label="HELO hostname"
          maxLength={200}
          help="Optional. Some SMTP servers require a FQDN in the hostname. By default, HELLOs go with `localhost`. Set this if a custom hostname should be used."
        />
        <div className="grid two">
          <Select
            ctx={ctx}
            path={p('tls_type')}
            label="TLS"
            options={[['none', 'Off'], ['STARTTLS', 'STARTTLS'], ['TLS', 'SSL/TLS']]}
            help="TLS/SSL encryption. STARTTLS is commonly used."
          />
          <Switch
            ctx={ctx}
            path={p('tls_skip_verify')}
            label="Skip TLS verification"
            disabled={item.tls_type === 'none'}
            help="Skip hostname check on the TLS certificate."
          />
        </div>

        <h4>Connection</h4>
        <div className="grid two">
          <Num ctx={ctx} path={p('max_conns')} label="Max. connections" min={1} max={65535} placeholder="25" help="Maximum concurrent connections to the server." />
          <Text
            ctx={ctx}
            path={p('idle_timeout')}
            label="Idle timeout"
            maxLength={10}
            placeholder="15s"
            help="Time to wait for new activity on a connection before closing it and removing it from the pool (s for second, m for minute)."
          />
          <Text
            ctx={ctx}
            path={p('wait_timeout')}
            label="Wait timeout"
            maxLength={10}
            placeholder="5s"
            help="Time to wait for new activity on a connection before closing it and removing it from the pool (s for second, m for minute)."
          />
          <Num ctx={ctx} path={p('max_msg_retries')} label="Retries" min={1} max={1000} placeholder="2" help="Number of times to retry when a message fails." />
          <Text
            ctx={ctx}
            path={p('msg_retry_delay')}
            label="Retry delay"
            maxLength={10}
            placeholder="0s"
            help="Time to wait before retrying after an error (s for second, m for minute). 0s disables the delay."
          />
        </div>

        <h4>Name</h4>
        <Text
          ctx={ctx}
          path={p('name')}
          label="Name"
          maxLength={100}
          placeholder="email-primary"
          required={Boolean(item.exclude_from_default)}
          help="Optional unique name for the SMTP server. Must have the prefix email-. Setting this allows the server to be specifically selected for a campaign. eg: email-primary-server. Alphanumeric / dash."
        />
        <Text
          ctx={ctx}
          path={p('from_addresses')}
          label="From addresses/domains"
          placeholder="user@example.com, anothersite.com"
          help="Comma-separated. Optional list of e-mail addresses (user@example.com) or domains (example.com) to route through this SMTP server. If multiple servers specify the same entry, they are used round robin."
        />
        <Switch
          ctx={ctx}
          label="Exclude from default"
          checked={Boolean(item.exclude_from_default && item.name)}
          disabled={!item.name}
          onChange={(v) => set('exclude_from_default', v)}
          help="Exclude this server from the default 'email' messenger and From-address routing. Use it explicitly for campaigns or transactional emails by its name."
        />

        {(item.email_headers || []).length === 0 && !item.showHeaders ? (
          <p><button type="button" className="link" onClick={() => set('showHeaders', true)}>Set custom headers</button></p>
        ) : (
          <Field
            label="Custom headers"
            help={'Optional array of e-mail headers to include in all messages sent from this server. eg: [{"X-Custom": "value"}, {"X-Custom2": "value"}]'}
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
      <button type="button" onClick={() => ctx.set('smtp', [...items, newSMTP()])}>Add SMTP server</button>
    </>
  );
}
