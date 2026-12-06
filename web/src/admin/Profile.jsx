import { useEffect, useState } from 'react';
import { api } from '../api.js';
import {
  Field, Modal, Notice, PageHead, Tag, useAction, useToast,
} from '../ui.jsx';
import { t, ts } from '../i18n.js';
import { useSession } from './session.jsx';
import './settings.css';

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
          <p className="notice">{t('users.emailChangeSent')}</p>
          <div className="row end"><button type="button" onClick={onClose}>{t('globals.buttons.close')}</button></div>
        </>
      ) : (
        <form onSubmit={onSubmit}>
          <Field label={t('users.newEmail')} help={t('users.newEmailHelp')}>
            <input type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Notice error={act.error} />
          <div className="row end">
            <button type="button" className="secondary" onClick={onClose}>{t('globals.buttons.cancel')}</button>
            <button type="submit" disabled={act.busy}>{act.busy ? t('globals.buttons.sending') : t('globals.buttons.continue')}</button>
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
    <section className="box settings-box">
      <div className="row">
        <h3>{t('users.twoFA')}</h3>
        {enabled ? <Tag kind="ok">{t('users.twoFAOnTotp')}</Tag> : <Tag>{t('users.twoFAOff')}</Tag>}
        <span className="spacer" />
        {enabled && !disabling ? <button type="button" className="danger small" onClick={() => setDisabling(true)}>{t('globals.buttons.disable')}</button> : null}
        {!enabled && !setup ? <button type="button" className="small" disabled={act.busy} onClick={start}>{t('globals.buttons.enable')}</button> : null}
      </div>
      <p className="muted">
        {enabled ? ts('users.twoFAEnabledDesc', { type: 'TOTP' }) : t('users.twoFANotEnabled')}
      </p>

      {setup ? (
        <div className="qr-box">
          <img src={`data:image/png;base64,${setup.qr}`} alt={t('users.totpQR')} />
          <form onSubmit={confirmEnable}>
            <p className="small">{t('users.totpScanQR')}</p>
            <Field label={t('globals.fields.secretKey')}>
              <div className="row nowrap">
                <span className="secret-code">{setup.secret}</span>
                <button type="button" className="secondary small" onClick={copySecret}>{t('globals.buttons.copy')}</button>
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
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <div className="row">
              <button type="submit" disabled={act.busy}>{t('globals.buttons.enable')}</button>
              <button type="button" className="secondary" onClick={cancel}>{t('globals.buttons.cancel')}</button>
            </div>
          </form>
        </div>
      ) : null}

      {disabling ? (
        <form onSubmit={confirmDisable}>
          <Field label={t('globals.fields.password')} help={t('users.twoFADisablePassword')}>
            <input type="password" required minLength={8} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="row">
            <button type="submit" className="danger" disabled={act.busy}>{t('globals.buttons.disable')}</button>
            <button type="button" className="secondary" onClick={cancel}>{t('globals.buttons.cancel')}</button>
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

      <div className="grid two">
        <div>
          <form className="box settings-box" onSubmit={onSubmit}>
            <h3>@{profile.username}</h3>
            {!isAPI ? (
              <Field label={t('globals.fields.email')}>
                <div className="row nowrap">
                  <input type="email" disabled value={profile.email || ''} />
                  {profile.password_login ? (
                    <button type="button" className="secondary" onClick={() => setEmailOpen(true)}>{t('globals.buttons.change')}</button>
                  ) : null}
                </div>
              </Field>
            ) : null}
            <Field label={t('globals.fields.name')}>
              <input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            {profile.password_login ? (
              <div className="grid two">
                <Field label={t('globals.fields.newPassword')} help={t('users.passwordMinKeep')}>
                  <input type="password" minLength={8} maxLength={200} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
                <Field label={t('globals.fields.passwordRepeat')}>
                  <input
                    type="password"
                    minLength={8}
                    maxLength={200}
                    autoComplete="new-password"
                    required={Boolean(password)}
                    value={password2}
                    onChange={(e) => setPassword2(e.target.value)}
                  />
                </Field>
              </div>
            ) : (
              <p className="muted small">{t('users.passwordLoginDisabled')}</p>
            )}
            <Notice error={save.error} />
            <div className="row end">
              <button type="submit" disabled={save.busy}>{save.busy ? t('globals.buttons.saving') : t('globals.buttons.save')}</button>
            </div>
          </form>
        </div>

        {profile.password_login ? <TwoFactor profile={profile} onChanged={reload} /> : null}
      </div>

      {emailOpen ? <EmailDialog onClose={() => setEmailOpen(false)} /> : null}
    </>
  );
}
