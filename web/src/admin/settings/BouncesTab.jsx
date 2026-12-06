import { Area, Num, PASSWORD_HELP, Section, Select, Switch, Text } from './common.jsx';

export const BOUNCE_TYPES = [['soft', 'Soft'], ['hard', 'Hard'], ['complaint', 'Complaint']];

const ACTIONS = [['none', 'None'], ['unsubscribe', 'Unsubscribe'], ['blocklist', 'Blocklist'], ['delete', 'Delete']];

function Mailbox({ ctx, n }) {
  const item = ctx.form['bounce.mailboxes'][n];
  const p = (key) => ['bounce.mailboxes', n, key];
  const noAuth = item.auth_protocol === 'none';
  return (
    <Section>
      <Select ctx={ctx} path={p('type')} label="Type" options={[['pop', 'POP']]} />
      <div className="grid two">
        <Text ctx={ctx} path={p('host')} label="Host" maxLength={200} placeholder="bounce.yourmailserver.net" help="Mail server's host address." />
        <Num ctx={ctx} path={p('port')} label="Port" min={1} max={65535} placeholder="995" help="Mail server's port." />
      </div>
      <Select ctx={ctx} path={p('auth_protocol')} label="Auth protocol" options={[['none', 'none'], ['userpass', 'userpass']]} />
      <div className="grid two">
        <Text ctx={ctx} path={p('username')} label="Username" maxLength={200} placeholder="mysmtp" disabled={noAuth} />
        <Text ctx={ctx} path={p('password')} label="Password" type="password" maxLength={200} disabled={noAuth} help={PASSWORD_HELP} />
      </div>
      <div className="grid two">
        <Switch ctx={ctx} path={p('tls_enabled')} label="TLS" help="TLS/SSL encryption." />
        <Switch
          ctx={ctx}
          path={p('tls_skip_verify')}
          label="Skip TLS verification"
          disabled={!item.tls_enabled}
          help="Skip hostname check on the TLS certificate."
        />
      </div>
      <Text
        ctx={ctx}
        path={p('scan_interval')}
        label="Scan interval"
        maxLength={10}
        placeholder="15m"
        help="Interval at which the bounce mailbox should be scanned for bounces (s for second, m for minute)."
      />
    </Section>
  );
}

function Webhook({ ctx, keyName, title, children }) {
  const on = Boolean(ctx.form[keyName]?.enabled);
  return (
    <Section title={title}>
      <Switch ctx={ctx} path={[keyName, 'enabled']} label="Enable" />
      {on ? children : null}
    </Section>
  );
}

export function BouncesTab({ ctx }) {
  const f = ctx.form;
  const mailboxes = f['bounce.mailboxes'] || [];
  return (
    <>
      <Section>
        <Switch ctx={ctx} path="bounce.enabled" label="Enable bounce processing" />
      </Section>

      {f['bounce.enabled'] ? (
        <>
          <div className="grid">
            {BOUNCE_TYPES.map(([typ, label]) => (
              <Section key={typ} title={label}>
                <Num
                  ctx={ctx}
                  path={['bounce.actions', typ, 'count']}
                  label="Bounce count"
                  min={1}
                  max={1000}
                  placeholder="3"
                  help="Number of bounces per subscriber"
                />
                <Select ctx={ctx} path={['bounce.actions', typ, 'action']} label="Action" options={ACTIONS} />
              </Section>
            ))}
          </div>

          <Section>
            <Switch ctx={ctx} path={['bounce.mailboxes', 0, 'enabled']} label="Enable bounce mailbox" />
          </Section>
          {mailboxes[0]?.enabled ? mailboxes.map((m, n) => <Mailbox key={m.uuid || n} ctx={ctx} n={n} />) : null}

          <Section>
            <Switch
              ctx={ctx}
              path="bounce.webhooks_enabled"
              label="Enable bounce webhooks"
              help={<a href="https://listmonk.app/docs/bounces" target="_blank" rel="noopener noreferrer">Learn more</a>}
            />
          </Section>

          {f['bounce.webhooks_enabled'] ? (
            <div className="grid two">
              <Webhook ctx={ctx} keyName="bounce.ses" title="SES">
                <Area ctx={ctx} path={['bounce.ses', 'topic_arns']} label="Allowed SNS topic ARNs" rows={3} help="One per line." />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.azure" title="Azure ACS">
                <Text
                  ctx={ctx}
                  path={['bounce.azure', 'shared_secret']}
                  label="Azure Event Grid Shared Secret"
                  type="password"
                  help="Provide the shared secret configured for your Azure Event Grid webhook endpoint."
                />
                <Text
                  ctx={ctx}
                  path={['bounce.azure', 'shared_secret_header']}
                  label="Azure Shared Secret Header Name"
                  help="Optional HTTP header name to read the Azure shared secret from. If empty, listmonk uses X-Listmonk-Webhook-Secret."
                />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.sendgrid" title="SendGrid">
                <Text ctx={ctx} path={['bounce.sendgrid', 'key']} label="SendGrid Key" type="password" help={PASSWORD_HELP} />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.postmark" title="Postmark">
                <Text
                  ctx={ctx}
                  path={['bounce.postmark', 'username']}
                  label="Postmark Username"
                  help="Postmark allows you to enable basic authorization for webhooks. Make sure to enter the same credentials here and in your Postmark webhook settings."
                />
                <Text ctx={ctx} path={['bounce.postmark', 'password']} label="Postmark Password" type="password" help={PASSWORD_HELP} />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.forwardemail" title="Forward Email">
                <Text ctx={ctx} path={['bounce.forwardemail', 'key']} label="Forward Email Key" type="password" help={PASSWORD_HELP} />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.lettermint" title="Lettermint">
                <Text ctx={ctx} path={['bounce.lettermint', 'key']} label="Lettermint Webhook Secret" type="password" help={PASSWORD_HELP} />
              </Webhook>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}
