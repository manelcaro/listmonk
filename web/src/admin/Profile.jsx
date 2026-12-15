import { useEffect, useState } from 'react';
import { api } from '../api.js';
import {
  Field, Notice, Tag, useAction, useToast, Button } from '../ui.jsx';
import { t, ts } from '../i18n.js';
import { useSession } from './session.jsx';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

function EmailDialog({ onClose }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const act = useAction();

  async function onSubmit(e) {
    e.preventDefault();
    const out = await act.run(() => api('/api/profile/email', { method: 'POST', body: { email: email.trim(), password } }));
    if (out !== undefined) setSent(true);
  }

  return (
    <section className="rounded-md border border-border bg-card p-4 mb-4">
      <h3 className="mt-0">{t('users.changeEmail')}</h3>
      {sent ? (
        <>
          <p className="border-l-4 border-primary bg-accent px-3 py-2">{t('users.emailChangeSent')}</p>
          <div className="flex flex-wrap items-center gap-3 justify-end"><Button type="button" onClick={onClose} variant="default">{t('globals.buttons.close')}</Button></div>
        </>
      ) : (
        <form onSubmit={onSubmit}>
          <Field label={t('users.newEmail')} help={t('users.newEmailHelp')}>
            <Input type="email" required maxLength={200} autoComplete="email" value={email} className="h-9" onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t('globals.fields.password')}>
            <Input type="password" required minLength={8} autoComplete="current-password" value={password} className="h-9" onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Notice error={act.error} />
          <div className="flex flex-wrap items-center gap-3 justify-end">
            <Button type="button" onClick={onClose} variant="outline">{t('globals.buttons.cancel')}</Button>
            <Button type="submit" disabled={act.busy} variant="default">{act.busy ? t('globals.buttons.sending') : t('globals.buttons.continue')}</Button>
          </div>
        </form>
      )}
    </section>
  );
}

function TwoFactor({ profile, onChanged }) {
  const toast = useToast();
  const act = useAction();
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [enablePassword, setEnablePassword] = useState('');
  const [disabling, setDisabling] = useState(false);
  const [arming, setArming] = useState(false);
  const [password, setPassword] = useState('');
  const enabled = profile.twofa_type === 'totp';
  const switchedOn = enabled ? !disabling : Boolean(setup) || arming;

  async function start() {
    setArming(true);
    const out = await act.run(() => api(`/api/users/${profile.id}/twofa/totp`));
    setArming(false);
    if (out) {
      setSetup(out);
      setCode('');
    }
  }

  function onToggle(value) {
    if (value) {
      setDisabling(false);
      setPassword('');
      if (!enabled && !setup) start();
      return;
    }
    if (setup) {
      cancel();
      return;
    }
    if (enabled) setDisabling(true);
  }

  function cancel() {
    setSetup(null);
    setCode('');
    setDisabling(false);
    setArming(false);
    setPassword('');
    setEnablePassword('');
    act.setError('');
  }

  async function confirmEnable(e) {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(code)) {
      act.setError(t('users.totpCodeHelp'));
      return;
    }
    const out = await act.run(() => api(`/api/users/${profile.id}/twofa`, { method: 'PUT', body: { secret: setup.secret, code, password: enablePassword } }));
    if (out !== undefined) {
      toast(t('users.twoFAEnabled'));
      cancel();
      onChanged();
    }
  }

  async function confirmDisable(e) {
    e.preventDefault();
    const out = await act.run(() => api(`/api/users/${profile.id}/twofa`, { method: 'DELETE', body: { password } }));
    if (out !== undefined) {
      toast(t('users.twoFADisabled'));
      cancel();
      onChanged();
    }
  }

  async function copySecret() {
    try {
      await navigator.clipboard.writeText(setup.secret);
      toast(t('globals.messages.copied'));
    } catch {
      toast(t('globals.messages.copyFailed'), 'error');
    }
  }

  return (
    <section className="mb-4 min-w-0 rounded-md border border-border bg-card p-4 [&_h3:first-child]:mt-0">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="m-0">{t('users.twoFA')}</h3>
          <p className="m-0 text-sm text-muted-foreground">
            {enabled ? ts('users.twoFAEnabledDesc', { type: 'TOTP' }) : t('users.twoFANotEnabled')}
          </p>
        </div>
        <Switch
          checked={switchedOn}
          disabled={act.busy}
          onCheckedChange={onToggle}
          aria-label={t('users.twoFA')}
        />
      </div>

      {setup ? (
        <div className="mt-3 flex flex-wrap items-start gap-5 [&_img]:h-[200px] [&_img]:w-[200px] [&_img]:rounded-md [&_img]:border [&_img]:border-border [&_img]:bg-white">
          <img src={`data:image/png;base64,${setup.qr}`} alt={t('users.totpQR')} />
          <form onSubmit={confirmEnable}>
            <p className="text-sm">{t('users.totpScanQR')}</p>
            <Field label={t('globals.fields.secretKey')}>
              <div className="flex flex-wrap items-center gap-3 flex-nowrap">
                <span className="break-all rounded-md border border-border bg-[#f7f9fb] px-2 py-1 font-mono">{setup.secret}</span>
                <Button type="button" onClick={copySecret} variant="outline" size="sm">{t('globals.buttons.copy')}</Button>
              </div>
            </Field>
            <Field label={t('globals.fields.password')}>
              <Input type="password" required minLength={8} autoComplete="current-password" value={enablePassword} className="h-9" onChange={(e) => setEnablePassword(e.target.value)} />
            </Field>
            <Field label={t('users.totpCode')} help={t('users.totpCodeHelp')}>
              <input 
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="[0-9]{6}"
                placeholder="000000"
                value={code}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={act.busy} variant="default">{t('globals.buttons.enable')}</Button>
              <Button type="button" onClick={cancel} variant="outline">{t('globals.buttons.cancel')}</Button>
            </div>
          </form>
        </div>
      ) : null}

      {disabling ? (
        <form onSubmit={confirmDisable}>
          <Field label={t('globals.fields.password')} help={t('users.twoFADisablePassword')}>
            <input type="password" required minLength={8} autoComplete="current-password" value={password} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={act.busy} variant="destructive">{t('globals.buttons.disable')}</Button>
            <Button type="button" onClick={cancel} variant="outline">{t('globals.buttons.cancel')}</Button>
          </div>
        </form>
      ) : null}

      <Notice error={act.error} />
    </section>
  );
}

export function Profile() {
  const { profile, reload } = useSession();
  const toast = useToast();
  const save = useAction();
  const [name, setName] = useState(profile?.name || '');
  const [password, setPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [emailOpen, setEmailOpen] = useState(false);

  useEffect(() => {
    setName(profile?.name || '');
  }, [profile?.name]);

  if (!profile) return null;
  const isAPI = profile.type === 'api';

  async function onSubmit(e) {
    e.preventDefault();
    const body = { name: name.trim() };
    if (password) {
      if (password !== password2) {
        save.setError(t('users.passwordMismatch'));
        return;
      }
      body.password = password;
      body.current_password = currentPassword;
    }
    const out = await save.run(() => api('/api/profile', { method: 'PUT', body }));
    if (out === undefined) return;
    setPassword('');
    setCurrentPassword('');
    setPassword2('');
    toast(password ? t('users.profilePasswordUpdated') : t('users.profileUpdated'));
    reload();
  }

  return (
    <>
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <form className="mb-4 min-w-0 rounded-md border border-border bg-card p-4 [&_h3:first-child]:mt-0" onSubmit={onSubmit}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="m-0">@{profile.username}</h3>
              {profile.user_role?.name ? <Tag kind="info">{profile.user_role.name}</Tag> : null}
              {profile.list_role?.name ? <Tag>{profile.list_role.name}</Tag> : null}
            </div>
            {!isAPI ? (
              <Field label={t('globals.fields.email')}>
                <div className="flex min-w-0 items-center gap-3">
                  <input type="email" disabled value={profile.email || ''} className="box-border h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm" />
                  {profile.password_login ? (
                    <Button type="button" variant="outline" onClick={() => setEmailOpen(true)}>{t('globals.buttons.change')}</Button>
                  ) : null}
                </div>
              </Field>
            ) : null}
            <Field label={t('globals.fields.name')}>
              <input maxLength={200} value={name} className="box-border h-9 w-full max-w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setName(e.target.value)} />
            </Field>
            {profile.password_login ? (
              <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label={t('globals.fields.currentPassword')}>
                  <Input type="password" minLength={8} maxLength={200} autoComplete="current-password" required={Boolean(password)} value={currentPassword} className="h-9" onChange={(e) => setCurrentPassword(e.target.value)} />
                </Field>
                <Field label={t('globals.fields.newPassword')} help={t('users.passwordMinKeep')}>
                  <input type="password" minLength={8} maxLength={200} autoComplete="new-password" value={password} className="box-border h-9 w-full max-w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setPassword(e.target.value)} />
                </Field>
                <Field label={t('globals.fields.passwordRepeat')}>
                  <input
                    type="password"
                    minLength={8}
                    maxLength={200}
                    autoComplete="new-password"
                    required={Boolean(password)}
                    value={password2}
                    className="box-border h-9 w-full max-w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setPassword2(e.target.value)}
                  />
                </Field>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">{t('users.passwordLoginDisabled')}</p>
            )}
            <Notice error={save.error} />
            <div className="flex flex-wrap items-center gap-3 justify-end">
              <Button type="submit" disabled={save.busy} variant="default">{save.busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</Button>
            </div>
          </form>
        </div>

        {profile.password_login ? <TwoFactor profile={profile} onChanged={reload} /> : null}
      </div>

      {emailOpen ? <EmailDialog onClose={() => setEmailOpen(false)} /> : null}
    </>
  );
}
