import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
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
      <h1>Create the first user</h1>
      <p>This user gets the Super Admin role with every permission.</p>
      <form onSubmit={onSubmit}>
        <label className="field"><span>E-mail</span><input name="email" type="email" autoComplete="email" required autoFocus /></label>
        <label className="field"><span>Username</span><input name="username" autoComplete="username" required minLength={3} /></label>
        <label className="field"><span>Password</span><input name="password" type="password" autoComplete="new-password" required minLength={8} /></label>
        <label className="field"><span>Repeat password</span><input name="password2" type="password" autoComplete="new-password" required minLength={8} /></label>
        {error ? <p className="notice error">{error}</p> : null}
        <button type="submit" disabled={busy}>Continue</button>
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
      <h1>Login</h1>
      {info.error ? <p className="notice error">{info.error}</p> : null}
      {loginError ? <p className="notice error">{loginError}</p> : null}
      <form onSubmit={onSubmit}>
        <label className="field"><span>Username</span><input name="username" autoComplete="username" required minLength={3} autoFocus /></label>
        <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required minLength={8} /></label>
        {error ? <p className="notice error">{error}</p> : null}
        <button type="submit" disabled={busy}>Login</button>
      </form>
      {info.data?.oidc_provider ? (
        <form method="post" action="/auth/oidc" className="oidc">
          <input type="hidden" name="nonce" value={info.data.nonce} />
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="secondary">
            {info.data.oidc_provider_logo ? <img src={info.data.oidc_provider_logo} alt="" width="20" height="20" className="icon" /> : null}
            {' '}Login with {info.data.oidc_provider}
          </button>
        </form>
      ) : null}
      <p><Link to="/admin/forgot">Forgot password?</Link></p>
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
      <h1>Two-factor authentication</h1>
      {!token ? <p className="notice error">The login link is incomplete. <Link to="/admin/login">Log in again.</Link></p> : null}
      <form onSubmit={onSubmit}>
        <label className="field">
          <span>Code from your authenticator app</span>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus />
        </label>
        {error ? <p className="notice error">{error}</p> : null}
        <button type="submit" disabled={busy || !token}>Verify</button>
      </form>
      <p><Link to="/admin/login">Back to login</Link></p>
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
      setMessage(data?.message || 'If the account exists, a reset link has been sent.');
    });
  }
  return (
    <PublicLayout>
      <h1>Forgot password</h1>
      {message ? <p>{message}</p> : (
        <form onSubmit={onSubmit}>
          <label className="field"><span>E-mail</span><input name="email" type="email" autoComplete="email" required autoFocus /></label>
          {error ? <p className="notice error">{error}</p> : null}
          <button type="submit" disabled={busy}>Send reset link</button>
        </form>
      )}
      <p><Link to="/admin/login">Back to login</Link></p>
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
      <h1>Reset password</h1>
      {invalid ? (
        <p className="notice error">{check.error || 'The reset link is incomplete.'} <Link to="/admin/forgot">Request a new link.</Link></p>
      ) : (
        <form onSubmit={onSubmit}>
          <p className="muted">{email}</p>
          <label className="field"><span>New password</span><input name="password" type="password" autoComplete="new-password" required minLength={8} autoFocus /></label>
          <label className="field"><span>Repeat password</span><input name="password2" type="password" autoComplete="new-password" required minLength={8} /></label>
          {error ? <p className="notice error">{error}</p> : null}
          <button type="submit" disabled={busy || check.loading}>Save password</button>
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
      setMessage(data?.message || 'The e-mail address has been changed.');
    });
  }

  return (
    <PublicLayout>
      <h1>Verify e-mail</h1>
      {message ? <p>{message}</p> : (
        <>
          <p>Confirm the change of the e-mail address of your account.</p>
          {!token ? <p className="notice error">The verification link is incomplete.</p> : null}
          {error ? <p className="notice error">{error}</p> : null}
          <button type="button" disabled={busy || !token} onClick={verify}>Confirm</button>
        </>
      )}
      <p><Link to="/admin">Go to the admin</Link></p>
    </PublicLayout>
  );
}
