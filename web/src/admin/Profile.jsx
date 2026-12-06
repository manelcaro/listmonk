import { useEffect, useState } from 'react';
import { api } from '../api.js';
import {
  Field, Modal, Notice, PageHead, Tag, useAction, useToast,
} from '../ui.jsx';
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
    <Modal title="Change e-mail" onClose={onClose}>
      {sent ? (
        <>
          <p className="notice">Click the verification link e-mailed to {email}. Once confirmed, refresh this page.</p>
          <div className="row end"><button type="button" onClick={onClose}>Close</button></div>
        </>
      ) : (
        <form onSubmit={onSubmit}>
          <Field label="New e-mail" help="A verification link is sent to the new address. The e-mail changes once the link is opened.">
            <input type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Notice error={act.error} />
          <div className="row end">
            <button type="button" className="secondary" onClick={onClose}>Cancel</button>
            <button type="submit" disabled={act.busy}>{act.busy ? 'Sending' : 'Continue'}</button>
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
      act.setError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    const out = await act.run(() => api(`/api/users/${profile.id}/twofa`, { method: 'PUT', body: { secret: setup.secret, code } }));
    if (out !== undefined) {
      toast('Two-factor authentication is on.');
      cancel();
      onChanged();
    }
  }

  async function confirmDisable(e) {
    e.preventDefault();
    const out = await act.run(() => api(`/api/users/${profile.id}/twofa`, { method: 'DELETE', body: { password } }));
    if (out !== undefined) {
      toast('Two-factor authentication is off.');
      cancel();
      onChanged();
    }
  }

  async function copySecret() {
    try {
      await navigator.clipboard.writeText(setup.secret);
      toast('Secret copied.');
    } catch {
      toast('Could not copy to the clipboard.', 'error');
    }
  }

  return (
    <section className="box settings-box">
      <div className="row">
        <h3>Two-factor authentication</h3>
        {enabled ? <Tag kind="ok">On (TOTP)</Tag> : <Tag>Off</Tag>}
        <span className="spacer" />
        {enabled && !disabling ? <button type="button" className="danger small" onClick={() => setDisabling(true)}>Disable</button> : null}
        {!enabled && !setup ? <button type="button" className="small" disabled={act.busy} onClick={start}>Enable</button> : null}
      </div>
      <p className="muted">
        {enabled ? 'Your account is protected with TOTP 2FA.' : 'Enable 2FA for additional security when logging into your account.'}
      </p>

      {setup ? (
        <div className="qr-box">
          <img src={`data:image/png;base64,${setup.qr}`} alt="TOTP QR code" />
          <form onSubmit={confirmEnable}>
            <p className="small">Scan the QR code with your authenticator app such as Ente or Google Authenticator and enter the TOTP code below.</p>
            <Field label="Secret key">
              <div className="row nowrap">
                <span className="secret-code">{setup.secret}</span>
                <button type="button" className="secondary small" onClick={copySecret}>Copy</button>
              </div>
            </Field>
            <Field label="TOTP code" help="Enter the 6-digit code from your authenticator app">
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
              <button type="submit" disabled={act.busy}>Enable</button>
              <button type="button" className="secondary" onClick={cancel}>Cancel</button>
            </div>
          </form>
        </div>
      ) : null}

      {disabling ? (
        <form onSubmit={confirmDisable}>
          <Field label="Password" help="Enter your password to turn off two-factor authentication.">
            <input type="password" required minLength={8} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="row">
            <button type="submit" className="danger" disabled={act.busy}>Disable</button>
            <button type="button" className="secondary" onClick={cancel}>Cancel</button>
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
        save.setError("Passwords don't match");
        return;
      }
      body.password = password;
    }
    const out = await save.run(() => api('/api/profile', { method: 'PUT', body }));
    if (out === undefined) return;
    setPassword('');
    setPassword2('');
    toast(password ? 'Profile and password updated. Your other sessions were logged out.' : 'Profile updated.');
    reload();
  }

  return (
    <>
      <PageHead title="Profile">
        {profile.user_role?.name ? <Tag kind="info">{profile.user_role.name}</Tag> : null}
        {profile.list_role?.name ? <Tag>{profile.list_role.name}</Tag> : null}
      </PageHead>

      <div className="grid two">
        <div>
          <form className="box settings-box" onSubmit={onSubmit}>
            <h3>@{profile.username}</h3>
            {!isAPI ? (
              <Field label="E-mail">
                <div className="row nowrap">
                  <input type="email" disabled value={profile.email || ''} />
                  {profile.password_login ? (
                    <button type="button" className="secondary" onClick={() => setEmailOpen(true)}>Change</button>
                  ) : null}
                </div>
              </Field>
            ) : null}
            <Field label="Name">
              <input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            {profile.password_login ? (
              <div className="grid two">
                <Field label="New password" help="Minimum 8 characters. Leave empty to keep the current password.">
                  <input type="password" minLength={8} maxLength={200} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
                <Field label="Repeat password">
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
              <p className="muted small">Password login is disabled for this account.</p>
            )}
            <Notice error={save.error} />
            <div className="row end">
              <button type="submit" disabled={save.busy}>{save.busy ? 'Saving' : 'Save'}</button>
            </div>
          </form>
        </div>

        {profile.password_login ? <TwoFactor profile={profile} onChanged={reload} /> : null}
      </div>

      {emailOpen ? <EmailDialog onClose={() => setEmailOpen(false)} /> : null}
    </>
  );
}
