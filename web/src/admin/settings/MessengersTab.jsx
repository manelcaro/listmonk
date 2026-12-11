import { useState } from 'react';
import { t, ts } from '../../i18n.js';
import { confirmAction , Button } from '../../ui.jsx';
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
    if (!confirmAction(ts('settings.messengers.confirmRemove', { num: n + 1 }))) return;
    ctx.set('messengers', ctx.form.messengers.filter((_, i) => i !== n));
  }

  return (
    <details className="rounded-md border border-border bg-card p-4 mb-4 [&_summary]:flex [&_summary]:cursor-pointer [&_summary]:flex-wrap [&_summary]:items-center [&_summary]:gap-2" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="text-muted-foreground">#{n + 1}</span> <strong>{item.name || item.root_url}</strong>
        <span className="flex-1" />
        <span className="flex flex-wrap items-center gap-3" onClick={(e) => e.stopPropagation()} role="presentation">
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={Boolean(item.enabled)} onChange={(e) => ctx.set(p('enabled'), e.target.checked)} />
            <span>{t('globals.terms.enabled')}</span>
          </label>
          <Button type="button" onClick={remove} variant="destructive" size="sm">{t('globals.buttons.delete')}</Button>
        </span>
      </summary>

      <h4>{t('globals.terms.messenger')}</h4>
      <Text ctx={ctx} path={p('name')} label={t('globals.fields.name')} maxLength={200} placeholder="mymessenger" help={t('settings.messengers.nameHelp')} />
      <Text
        ctx={ctx}
        path={p('root_url')}
        label={t('globals.terms.url')}
        type="url"
        pattern="https?://.*"
        maxLength={200}
        placeholder="https://postback.messenger.net/path"
        help={t('settings.messengers.urlHelp')}
      />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        <Text ctx={ctx} path={p('username')} label={t('globals.fields.username')} maxLength={200} />
        <Text ctx={ctx} path={p('password')} label={t('globals.fields.password')} type="password" maxLength={200} placeholder={PASSWORD_HELP} help={PASSWORD_HELP} />
      </div>

      <h4>{t('globals.terms.connection')}</h4>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        <Num ctx={ctx} path={p('max_conns')} label={t('globals.fields.maxConns')} min={1} max={65535} placeholder="25" help={t('settings.mailserver.maxConnsHelp')} />
        <Num ctx={ctx} path={p('max_msg_retries')} label={t('globals.fields.retries')} min={1} max={1000} placeholder="2" help={t('settings.mailserver.retriesHelp')} />
        <Text
          ctx={ctx}
          path={p('timeout')}
          label={t('settings.messengers.requestTimeout')}
          maxLength={10}
          placeholder="5s"
          help={t('settings.messengers.requestTimeoutHelp')}
        />
      </div>
    </details>
  );
}

export function MessengersTab({ ctx }) {
  const items = ctx.form.messengers || [];
  return (
    <>
      <p className="text-muted-foreground">{t('settings.messengers.description')}</p>
      {items.map((item, n) => <MessengerItem key={item._key} ctx={ctx} item={item} n={n} />)}
      <Button type="button" variant="default" onClick={() => ctx.set('messengers', [...items, newMessenger()])}>{t('settings.messengers.add')}</Button>
    </>
  );
}
