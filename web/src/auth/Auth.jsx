import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { t, ts } from '../i18n.js';
import { useLoad } from '../ui.jsx';
import PublicLayout from '../public/Layout.jsx';

// Only same-site admin paths are accepted as the page to return to after login.
function safeNext(value) {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return '/admin';
  return value;
}

function useSubmit() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return { error, busy, submit };
}

// Sends the browser to the next page. A full load makes the admin shell read the new session.
function go(next) {
  window.location.assign(safeNext(next));
}

function afterPasswordLogin(data, next, navigate) {
  if (data?.twofa_token) {
    navigate(`/admin/login/twofa?token=${encodeURIComponent(data.twofa_token)}&next=${encodeURIComponent(safeNext(data.next || next))}`);
    return;
  }
  go(data?.next || next);
}

function Setup({ next }) {
  const { error, busy, submit } = useSubmit();
  function onSubmit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    submit(async () => {
      await api('/api/login/setup', {
        method: 'POST',
        body: { email: f.get('email'), username: f.get('username'), password: f.get('password'), password2: f.get('password2') },
      });
      go(next);
    });
  }
  return (
    <PublicLayout>
      <h1>{t('users.newUser')}</h1>
      <p>{t('users.firstTime')}</p>
      <form onSubmit={onSubmit}>
        <label className="field"><span>{t('globals.fields.email')}</span><input name="email" type="email" autoComplete="email" required autoFocus /></label>
        <label className="field"><span>{t('globals.fields.username')}</span><input name="username" autoComplete="username" required minLength={3} /></label>
        <label className="field"><span>{t('globals.fields.password')}</span><input name="password" type="password" autoComplete="new-password" required minLength={8} /></label>
        <label className="field"><span>{t('globals.fields.passwordRepeat')}</span><input name="password2" type="password" autoComplete="new-password" required minLength={8} /></label>
        {error ? <p className="notice error">{error}</p> : null}
        <button type="submit" disabled={busy}>{t('globals.buttons.continue')}</button>
      </form>
    </PublicLayout>
  );
}

export function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const info = useLoad('/api/login');
  const { error, busy, submit } = useSubmit();

  if (info.data?.needs_setup) return <Setup next={next} />;

  function onSubmit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    submit(async () => {
      const data = await api('/api/login', {
        method: 'POST',
        body: { username: f.get('username'), password: f.get('password'), next },
      });
      afterPasswordLogin(data, next, navigate);
    });
  }

  const loginError = params.get('error');
  return (
    <PublicLayout>
      <h1>{t('globals.buttons.login')}</h1>
      {info.error ? <p className="notice error">{info.error}</p> : null}
      {loginError ? <p className="notice error">{loginError}</p> : null}
      <form onSubmit={onSubmit}>
        <label className="field"><span>{t('globals.fields.username')}</span><input name="username" autoComplete="username" required minLength={3} autoFocus /></label>
        <label className="field"><span>{t('globals.fields.password')}</span><input name="password" type="password" autoComplete="current-password" required minLength={8} /></label>
        {error ? <p className="notice error">{error}</p> : null}
        <button type="submit" disabled={busy}>{t('globals.buttons.login')}</button>
      </form>
      {info.data?.oidc_provider ? (
        <form method="post" action="/auth/oidc" className="oidc">
          <input type="hidden" name="nonce" value={info.data.nonce} />
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="secondary">
            {info.data.oidc_provider_logo ? <img src={info.data.oidc_provider_logo} alt="" width="20" height="20" className="icon" /> : null}
            {' '}{ts('users.loginOIDC', { name: info.data.oidc_provider })}
          </button>
        </form>
      ) : null}
      <p><Link to="/admin/forgot">{t('users.forgotPassword')}</Link></p>
    </PublicLayout>
  );
}

export function TwoFactor() {
  const [params] = useSearchParams();
  const { error, busy, submit } = useSubmit();
  const token = params.get('token') || '';
  const next = safeNext(params.get('next'));

  function onSubmit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    submit(async () => {
      const data = await api('/api/login/twofa', { method: 'POST', body: { token, code: f.get('code'), next } });
      go(data?.next || next);
    });
  }

  return (
    <PublicLayout>
      <h1>{t('users.twoFA')}</h1>
      {!token ? <p className="notice error">{t('globals.messages.invalidLink')}. <Link to="/admin/login">{t('globals.buttons.login')}</Link></p> : null}
      <form onSubmit={onSubmit}>
        <label className="field">
          <span>{t('users.totpCode')}</span>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus />
          <small className="muted">{t('users.totpCodeHelp')}</small>
        </label>
        {error ? <p className="notice error">{error}</p> : null}
        <button type="submit" disabled={busy || !token}>{t('globals.buttons.continue')}</button>
      </form>
      <p><Link to="/admin/login">{t('globals.buttons.login')}</Link></p>
    </PublicLayout>
  );
}

export function Forgot() {
  const [message, setMessage] = useState('');
  const { error, busy, submit } = useSubmit();
  function onSubmit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    submit(async () => {
      const data = await api('/api/login/forgot', { method: 'POST', body: { email: f.get('email') } });
      setMessage(data?.message || t('users.resetLinkSent'));
    });
  }
  return (
    <PublicLayout>
      <h1>{t('users.forgotPassword')}</h1>
      {message ? <p>{message}</p> : (
        <form onSubmit={onSubmit}>
          <label className="field"><span>{t('globals.fields.email')}</span><input name="email" type="email" autoComplete="email" required autoFocus /></label>
          {error ? <p className="notice error">{error}</p> : null}
          <button type="submit" disabled={busy}>{t('globals.buttons.continue')}</button>
        </form>
      )}
      <p><Link to="/admin/login">{t('globals.buttons.login')}</Link></p>
    </PublicLayout>
  );
}

export function Reset() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const email = params.get('email') || '';
  const check = useLoad(token && email ? `/api/login/reset?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}` : null);
  const { error, busy, submit } = useSubmit();

  function onSubmit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    submit(async () => {
      const data = await api('/api/login/reset', {
        method: 'POST',
        body: { token, email, password: f.get('password'), password2: f.get('password2') },
      });
      afterPasswordLogin(data, '/admin', navigate);
    });
  }

  const invalid = !token || !email || check.error;
  return (
    <PublicLayout>
      <h1>{t('users.resetPassword')}</h1>
      {invalid ? (
        <p className="notice error">{check.error || t('users.invalidResetLink')} <Link to="/admin/forgot">{t('users.forgotPassword')}</Link></p>
      ) : (
        <form onSubmit={onSubmit}>
          <p className="muted">{email}</p>
          <label className="field"><span>{t('globals.fields.newPassword')}</span><input name="password" type="password" autoComplete="new-password" required minLength={8} autoFocus /></label>
          <label className="field"><span>{t('globals.fields.passwordRepeat')}</span><input name="password2" type="password" autoComplete="new-password" required minLength={8} /></label>
          {error ? <p className="notice error">{error}</p> : null}
          <button type="submit" disabled={busy || check.loading}>{t('globals.buttons.save')}</button>
        </form>
      )}
    </PublicLayout>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [message, setMessage] = useState('');
  const { error, busy, submit } = useSubmit();

  function verify() {
    submit(async () => {
      const data = await api('/api/profile/email/verify', { method: 'POST', body: { token } });
      setMessage(data?.message || t('users.emailChanged'));
    });
  }

  return (
    <PublicLayout>
      <h1>{t('users.verifyEmail')}</h1>
      {message ? <p>{message}</p> : (
        <>
          <p>{t('users.verifyEmailHelp')}</p>
          {!token ? <p className="notice error">{t('globals.messages.invalidLink')}</p> : null}
          {error ? <p className="notice error">{error}</p> : null}
          <button type="button" disabled={busy || !token} onClick={verify}>{t('globals.buttons.confirm')}</button>
        </>
      )}
      <p><Link to="/admin">{t('globals.terms.admin')}</Link></p>
    </PublicLayout>
  );
}
