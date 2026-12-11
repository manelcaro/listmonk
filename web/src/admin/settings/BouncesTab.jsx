import { t } from '../../i18n.js';
import { Area, Num, PASSWORD_HELP, Section, Select, Switch, Text } from './common.jsx';

export const BOUNCE_TYPES = [['soft', 'Soft'], ['hard', 'Hard'], ['complaint', 'Complaint']];

const actions = () => [['none', t('globals.terms.none')], ['unsubscribe', t('globals.buttons.unsubscribe')], ['blocklist', t('globals.terms.blocklist')], ['delete', t('globals.buttons.delete')]];

function Mailbox({ ctx, n }) {
  const item = ctx.form['bounce.mailboxes'][n];
  const p = (key) => ['bounce.mailboxes', n, key];
  const noAuth = item.auth_protocol === 'none';
  return (
    <Section>
      <Select ctx={ctx} path={p('type')} label={t('globals.fields.type')} options={[['pop', 'POP']]} />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        <Text ctx={ctx} path={p('host')} label={t('globals.fields.host')} maxLength={200} placeholder="bounce.yourmailserver.net" help={t('settings.bounces.mailboxHostHelp')} />
        <Num ctx={ctx} path={p('port')} label={t('globals.fields.port')} min={1} max={65535} placeholder="995" help={t('settings.bounces.mailboxPortHelp')} />
      </div>
      <Select ctx={ctx} path={p('auth_protocol')} label={t('globals.fields.authProtocol')} options={[['none', 'none'], ['userpass', 'userpass']]} />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        <Text ctx={ctx} path={p('username')} label={t('globals.fields.username')} maxLength={200} placeholder="mysmtp" disabled={noAuth} />
        <Text ctx={ctx} path={p('password')} label={t('globals.fields.password')} type="password" maxLength={200} disabled={noAuth} help={PASSWORD_HELP} />
      </div>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        <Switch ctx={ctx} path={p('tls_enabled')} label={t('settings.mailserver.tls')} help={t('settings.bounces.mailboxTLSHelp')} />
        <Switch
          ctx={ctx}
          path={p('tls_skip_verify')}
          label={t('settings.mailserver.skipTLS')}
          disabled={!item.tls_enabled}
          help={t('settings.mailserver.skipTLSHelp')}
        />
      </div>
      <Text
        ctx={ctx}
        path={p('scan_interval')}
        label={t('settings.bounces.scanInterval')}
        maxLength={10}
        placeholder="15m"
        help={t('settings.bounces.scanIntervalHelp')}
      />
    </Section>
  );
}

function Webhook({ ctx, keyName, title, children }) {
  const on = Boolean(ctx.form[keyName]?.enabled);
  return (
    <Section title={title}>
      <Switch ctx={ctx} path={[keyName, 'enabled']} label={t('globals.buttons.enable')} />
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
        <Switch ctx={ctx} path="bounce.enabled" label={t('settings.bounces.enable')} />
      </Section>

      {f['bounce.enabled'] ? (
        <>
          <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
            {BOUNCE_TYPES.map(([typ]) => (
              <Section key={typ} title={t(`bounces.${typ}`)}>
                <Num
                  ctx={ctx}
                  path={['bounce.actions', typ, 'count']}
                  label={t('settings.bounces.count')}
                  min={1}
                  max={1000}
                  placeholder="3"
                  help={t('settings.bounces.countHelp')}
                />
                <Select ctx={ctx} path={['bounce.actions', typ, 'action']} label={t('globals.fields.action')} options={actions()} />
              </Section>
            ))}
          </div>

          <Section>
            <Switch ctx={ctx} path={['bounce.mailboxes', 0, 'enabled']} label={t('settings.bounces.enableMailbox')} />
          </Section>
          {mailboxes[0]?.enabled ? mailboxes.map((m, n) => <Mailbox key={m.uuid || n} ctx={ctx} n={n} />) : null}

          <Section>
            <Switch
              ctx={ctx}
              path="bounce.webhooks_enabled"
              label={t('settings.bounces.enableWebhooks')}
              help={<a href="https://listmonk.app/docs/bounces" target="_blank" rel="noopener noreferrer">{t('globals.buttons.learnMore')}</a>}
            />
          </Section>

          {f['bounce.webhooks_enabled'] ? (
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
              <Webhook ctx={ctx} keyName="bounce.ses" title="SES">
                <Area ctx={ctx} path={['bounce.ses', 'topic_arns']} label={t('settings.bounces.sesTopicARNs')} rows={3} help={t('globals.messages.onePerLine')} />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.azure" title="Azure ACS">
                <Text
                  ctx={ctx}
                  path={['bounce.azure', 'shared_secret']}
                  label={t('settings.bounces.azureSharedSecret')}
                  type="password"
                  help={t('settings.bounces.azureSharedSecretHelp')}
                />
                <Text
                  ctx={ctx}
                  path={['bounce.azure', 'shared_secret_header']}
                  label={t('settings.bounces.azureSharedSecretHeader')}
                  help={t('settings.bounces.azureSharedSecretHeaderHelp')}
                />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.sendgrid" title="SendGrid">
                <Text ctx={ctx} path={['bounce.sendgrid', 'key']} label={t('settings.bounces.sendgridKey')} type="password" help={PASSWORD_HELP} />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.postmark" title="Postmark">
                <Text
                  ctx={ctx}
                  path={['bounce.postmark', 'username']}
                  label={t('settings.bounces.postmarkUsername')}
                  help={t('settings.bounces.postmarkUsernameHelp')}
                />
                <Text ctx={ctx} path={['bounce.postmark', 'password']} label={t('settings.bounces.postmarkPassword')} type="password" help={PASSWORD_HELP} />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.forwardemail" title="Forward Email">
                <Text ctx={ctx} path={['bounce.forwardemail', 'key']} label={t('settings.bounces.forwardemailKey')} type="password" help={PASSWORD_HELP} />
              </Webhook>
              <Webhook ctx={ctx} keyName="bounce.lettermint" title="Lettermint">
                <Text ctx={ctx} path={['bounce.lettermint', 'key']} label={t('settings.bounces.lettermintKey')} type="password" help={PASSWORD_HELP} />
              </Webhook>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}
