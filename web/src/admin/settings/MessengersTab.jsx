import { useState } from 'react';
import { confirmAction } from '../../ui.jsx';
import { Num, PASSWORD_HELP, Text } from './common.jsx';

export function newMessenger() {
  return {
    _key: Math.random().toString(36).slice(2),
    enabled: true,
    root_url: '',
    name: '',
    username: '',
    password: '',
    max_conns: 25,
    max_msg_retries: 2,
    timeout: '5s',
  };
}

function MessengerItem({ ctx, item, n }) {
  const [open, setOpen] = useState(!item.uuid);
  const p = (key) => ['messengers', n, key];

  function remove() {
    if (!confirmAction(`Remove messenger #${n + 1}?`)) return;
    ctx.set('messengers', ctx.form.messengers.filter((_, i) => i !== n));
  }

  return (
    <details className="box settings-item" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="muted">#{n + 1}</span> <strong>{item.name || item.root_url}</strong>
        <span className="spacer" />
        <span className="row" onClick={(e) => e.stopPropagation()} role="presentation">
          <label className="check-field">
            <input type="checkbox" checked={Boolean(item.enabled)} onChange={(e) => ctx.set(p('enabled'), e.target.checked)} />
            <span>Enabled</span>
          </label>
          <button type="button" className="danger small" onClick={remove}>Delete</button>
        </span>
      </summary>

      <h4>Messenger</h4>
      <Text ctx={ctx} path={p('name')} label="Name" maxLength={200} placeholder="mymessenger" help="eg: my-sms. Alphanumeric / dash." />
      <Text
        ctx={ctx}
        path={p('root_url')}
        label="URL"
        type="url"
        pattern="https?://.*"
        maxLength={200}
        placeholder="https://postback.messenger.net/path"
        help="Root URL of the Postback server."
      />
      <div className="grid two">
        <Text ctx={ctx} path={p('username')} label="Username" maxLength={200} />
        <Text ctx={ctx} path={p('password')} label="Password" type="password" maxLength={200} placeholder={PASSWORD_HELP} help={PASSWORD_HELP} />
      </div>

      <h4>Connection</h4>
      <div className="grid">
        <Num ctx={ctx} path={p('max_conns')} label="Max. connections" min={1} max={65535} placeholder="25" help="Maximum concurrent connections to the server." />
        <Num ctx={ctx} path={p('max_msg_retries')} label="Retries" min={1} max={1000} placeholder="2" help="Number of times to retry when a message fails." />
        <Text
          ctx={ctx}
          path={p('timeout')}
          label="Request timeout"
          maxLength={10}
          placeholder="5s"
          help="Time to wait for the postback server to respond (s for second, m for minute)."
        />
      </div>
    </details>
  );
}

export function MessengersTab({ ctx }) {
  const items = ctx.form.messengers || [];
  return (
    <>
      <p className="muted">Postback messengers send campaign messages to an external HTTP server (SMS, push notifications and other channels).</p>
      {items.map((item, n) => <MessengerItem key={item._key} ctx={ctx} item={item} n={n} />)}
      <button type="button" onClick={() => ctx.set('messengers', [...items, newMessenger()])}>Add messenger</button>
    </>
  );
}
