import { useEffect, useState } from 'react';
import { api } from '../api.js';
import {
  Field, Modal, Notice, PageHead, Tag, useAction, useToast, Button } from '../ui.jsx';
import { t, ts } from '../i18n.js';
import { useSession } from './session.jsx';

function EmailDialog({ onClose }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const act = useAction();

  async function onSubmit(e) {
    e.preventDefault();
    const out = await act.run(() => api('/api/profile/email', { method: 'POST', body: { email: email.trim() } }));
    if (out !== undefined) setSent(true);
  }

  return (
    <Modal title={t('users.changeEmail')} onClose={onClose}>
      {sent ? (
        <>
          <p className="border-l-4 border-primary bg-accent px-3 py-2">{t('users.emailChangeSent')}</p>
          <div className="flex flex-wrap items-center gap-3 justify-end"><Button type="button" onClick={onClose} variant="default">{t('globals.buttons.close')}</Button></div>
        </>
      ) : (
        <form onSubmit={onSubmit}>
          <Field label={t('users.newEmail')} help={t('users.newEmailHelp')}>
            <input type="email" required maxLength={200} autoComplete="email" value={email} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Notice error={act.error} />
          <div className="flex flex-wrap items-center gap-3 justify-end">
            <Button type="button" onClick={onClose} variant="outline">{t('globals.buttons.cancel')}</Button>
            <Button type="submit" disabled={act.busy} variant="default">{act.busy ? t('globals.buttons.sending') : t('globals.buttons.continue')}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function TwoFactor({ profile, onChanged }) {
  const toast = useToast();
  const act = useAction();
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [disabling, setDisabling] = useState(false);
  const [password, setPassword] = useState('');
  const enabled = profile.twofa_type === 'totp';

  async function start() {
    const out = await act.run(() => api(`/api/users/${profile.id}/twofa/totp`));
    if (out) {
      setSetup(out);
      setCode('');
    }
  }

  function cancel() {
    setSetup(null);
    setCode('');
    setDisabling(false);
    setPassword('');
    act.setError('');
  }

  async function confirmEnable(e) {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(code)) {
      act.setError(t('users.totpCodeHelp'));
      return;
    }
    const out = await act.run(() => api(`/api/users/${profile.id}/twofa`, { method: 'PUT', body: { secret: setup.secret, code } }));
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
    <section className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0">
      <div className="flex flex-wrap items-center gap-3">
        <h3>{t('users.twoFA')}</h3>
        {enabled ? <Tag kind="ok">{t('users.twoFAOnTotp')}</Tag> : <Tag>{t('users.twoFAOff')}</Tag>}
        <span className="flex-1" />
        {enabled && !disabling ? <Button type="button" variant="destructive" size="sm" onClick={() => setDisabling(true)}>{t('globals.buttons.disable')}</Button> : null}
        {!enabled && !setup ? <Button type="button" disabled={act.busy} onClick={start} variant="default" size="sm">{t('globals.buttons.enable')}</Button> : null}
      </div>
      <p className="text-muted-foreground">
        {enabled ? ts('users.twoFAEnabledDesc', { type: 'TOTP' }) : t('users.twoFANotEnabled')}
      </p>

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
    }
    const out = await save.run(() => api('/api/profile', { method: 'PUT', body }));
    if (out === undefined) return;
    setPassword('');
    setPassword2('');
    toast(password ? t('users.profilePasswordUpdated') : t('users.profileUpdated'));
    reload();
  }

  return (
    <>
      <PageHead title={t('globals.terms.profile')}>
        {profile.user_role?.name ? <Tag kind="info">{profile.user_role.name}</Tag> : null}
        {profile.list_role?.name ? <Tag>{profile.list_role.name}</Tag> : null}
      </PageHead>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        <div>
          <form className="rounded-md border border-border bg-card p-4 mb-4 [&_h3:first-child]:mt-0" onSubmit={onSubmit}>
            <h3>@{profile.username}</h3>
            {!isAPI ? (
              <Field label={t('globals.fields.email')}>
                <div className="flex flex-wrap items-center gap-3 flex-nowrap">
                  <input type="email" disabled value={profile.email || ''}  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"/>
                  {profile.password_login ? (
                    <Button type="button" variant="outline" onClick={() => setEmailOpen(true)}>{t('globals.buttons.change')}</Button>
                  ) : null}
                </div>
              </Field>
            ) : null}
            <Field label={t('globals.fields.name')}>
              <input maxLength={200} value={name} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setName(e.target.value)} />
            </Field>
            {profile.password_login ? (
              <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))] [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
                <Field label={t('globals.fields.newPassword')} help={t('users.passwordMinKeep')}>
                  <input type="password" minLength={8} maxLength={200} autoComplete="new-password" value={password} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setPassword(e.target.value)} />
                </Field>
                <Field label={t('globals.fields.passwordRepeat')}>
                  <input 
                    type="password"
                    minLength={8}
                    maxLength={200}
                    autoComplete="new-password"
                    required={Boolean(password)}
                    value={password2}
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setPassword2(e.target.value)}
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
