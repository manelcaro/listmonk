import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, asRows, postForm } from './api.js';

function useLoad(path) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  useEffect(() => {
    let alive = true;
    api(path)
      .then((data) => alive && setState({ loading: false, error: '', data }))
      .catch((error) => alive && setState({ loading: false, error: error.message, data: null }));
    return () => { alive = false; };
  }, [path]);
  return state;
}

export function Table({ rows, columns }) {
  if (!rows.length) return <p>No rows.</p>;
  return (
    <table>
      <thead>
        <tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={row.id || row.uuid || index}>
            {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : String(row[column.key] ?? '')}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Resource({ title, path, columns, extra }) {
  const state = useLoad(path);
  return (
    <section>
      <h1>{title}</h1>
      {extra}
      {state.loading ? <p>Loading.</p> : null}
      {state.error ? <p className="error">{state.error}</p> : null}
      {state.data ? <Table rows={asRows(state.data)} columns={columns} /> : null}
    </section>
  );
}

export function Home() {
  return (
    <main className="card">
      <h1>listmonk</h1>
      <p><Link to="/subscription/form">Subscribe</Link></p>
      <p><Link to="/archive">Archive</Link></p>
      <p><Link to="/admin/login">Admin</Link></p>
    </main>
  );
}

export function SubscribeForm() {
  const [lists, setLists] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/public/lists').then(setLists).catch((err) => setError(err.message));
  }, []);
  async function onSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    setError('');
    try {
      const data = await api('/api/public/subscription', {
        method: 'POST',
        body: {
          email: form.get('email'),
          name: form.get('name'),
          list_uuids: form.getAll('list'),
        },
      });
      setMessage(data?.has_optin ? 'Check your inbox to confirm.' : 'Subscription received.');
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <main className="card">
      <h1>Subscribe</h1>
      <form onSubmit={onSubmit}>
        <label>Email<input name="email" type="email" required /></label>
        <label>Name<input name="name" /></label>
        {lists.map((list) => (
          <label key={list.uuid}><input type="checkbox" name="list" value={list.uuid} /> {list.name}</label>
        ))}
        <button type="submit">Subscribe</button>
      </form>
      {message ? <p>{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}

export function Archive() {
  return (
    <main>
      <Resource
        title="Archive"
        path="/api/public/archive"
        columns={[
          { key: 'subject', label: 'Subject', render: (row) => <Link to={`/archive/${row.uuid}`}>{row.subject}</Link> },
          { key: 'created_at', label: 'Date' },
        ]}
      />
    </main>
  );
}

export function ArchiveItem() {
  const { id } = useParams();
  const state = useLoad(`/api/public/archive/${id}`);
  return (
    <main className="card">
      <h1>{state.data?.subject || 'Campaign'}</h1>
      {state.error ? <p className="error">{state.error}</p> : null}
      {state.data?.html ? <div dangerouslySetInnerHTML={{ __html: state.data.html }} /> : null}
    </main>
  );
}

export function SubscriptionManage() {
  const { campUUID, subUUID } = useParams();
  const query = window.location.search;
  const path = `/api/public/subscription/${campUUID}/${subUUID}${query}`;
  const state = useLoad(path);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function unsubscribe() {
    setError('');
    try {
      const data = await api(path, { method: 'POST', body: {} });
      setMessage(data?.message || 'Unsubscribed.');
    } catch (err) {
      setError(err.message);
    }
  }
  const sub = state.data?.Subscriber || state.data?.subscriber;
  return (
    <main className="card">
      <h1>Subscription</h1>
      {state.loading ? <p>Loading.</p> : null}
      {state.error ? <p className="error">{state.error}</p> : null}
      {sub ? <p>{sub.email || sub.Email}</p> : null}
      <button type="button" onClick={unsubscribe}>Unsubscribe</button>
      {message ? <p>{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}

export function OptIn() {
  const { subUUID } = useParams();
  const query = window.location.search;
  const path = `/api/public/optin/${subUUID}${query}`;
  const state = useLoad(path);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function confirm() {
    setError('');
    try {
      const data = await api(path, { method: 'POST', body: { confirm: true } });
      setMessage(data?.message || 'Confirmed.');
    } catch (err) {
      setError(err.message);
    }
  }
  const lists = state.data?.Lists || state.data?.lists || [];
  return (
    <main className="card">
      <h1>Confirm subscription</h1>
      {state.loading ? <p>Loading.</p> : null}
      {state.error ? <p className="error">{state.error}</p> : null}
      <ul>{lists.map((list) => <li key={list.uuid || list.UUID}>{list.name || list.Name}</li>)}</ul>
      <button type="button" onClick={confirm}>Confirm</button>
      {message ? <p>{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}

export function Login() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  async function onSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      const data = await api('/api/login', {
        method: 'POST',
        body: { username: form.get('username'), password: form.get('password') },
      });
      if (data?.twofa_token) {
        navigate(`/admin/login/twofa?token=${data.twofa_token}`);
        return;
      }
      navigate('/admin');
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <main className="card">
      <h1>Login</h1>
      <form onSubmit={onSubmit}>
        <label>Username<input name="username" required /></label>
        <label>Password<input name="password" type="password" required /></label>
        <button type="submit">Login</button>
      </form>
      <p><Link to="/admin/forgot">Forgot password</Link></p>
      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}

export function TwoFactor() {
  const [params] = useSearchParams();
  const [error, setError] = useState('');
  async function onSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    const response = await postForm('/admin/login/twofa', { token: params.get('token') || '', code: form.get('code') });
    if (response.status >= 400) setError('The code was rejected.');
    else window.location.assign('/admin');
  }
  return (
    <main className="card">
      <h1>Two-factor authentication</h1>
      <form onSubmit={onSubmit}>
        <label>Code<input name="code" required /></label>
        <button type="submit">Continue</button>
      </form>
      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}

export function Forgot() {
  const [message, setMessage] = useState('');
  async function onSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    await postForm('/admin/forgot', { email: form.get('email') });
    setMessage('If the account exists, a reset link has been sent.');
  }
  return (
    <main className="card">
      <h1>Forgot password</h1>
      <form onSubmit={onSubmit}>
        <label>Email<input name="email" type="email" required /></label>
        <button type="submit">Send link</button>
      </form>
      {message ? <p>{message}</p> : null}
    </main>
  );
}

export function Reset() {
  const [params] = useSearchParams();
  const [message, setMessage] = useState('');
  async function onSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    await postForm('/admin/reset', { token: params.get('token') || '', password: form.get('password') });
    setMessage('Password updated.');
  }
  return (
    <main className="card">
      <h1>Reset password</h1>
      <form onSubmit={onSubmit}>
        <label>New password<input name="password" type="password" required /></label>
        <button type="submit">Save</button>
      </form>
      {message ? <p>{message}</p> : null}
    </main>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  return (
    <main className="card">
      <h1>Verify email</h1>
      <p>Token {params.get('token') || ''}</p>
    </main>
  );
}

const nameCol = { key: 'name', label: 'Name', render: (row) => row.name || row.username || row.email || row.subject };
const idCol = { key: 'id', label: 'Id' };

export function Dashboard() {
  return <Resource title="Dashboard" path="/api/dashboard/counts" columns={[{ key: 'key', label: 'Count' }]} />;
}

export function Lists() {
  return <Resource title="Lists" path="/api/lists" columns={[idCol, { key: 'name', label: 'Name', render: (row) => <Link to={`/admin/lists/${row.id}`}>{row.name}</Link> }]} />;
}

export function ListDetail() {
  const { id } = useParams();
  const state = useLoad(`/api/lists/${id}`);
  return <main className="card"><h1>List {id}</h1><pre>{JSON.stringify(state.data, null, 2)}</pre></main>;
}

export function Campaigns() {
  return <Resource title="Campaigns" path="/api/campaigns" columns={[idCol, { key: 'name', label: 'Name', render: (row) => <Link to={`/admin/campaigns/${row.id}`}>{row.name}</Link> }, { key: 'status', label: 'Status' }]} />;
}

export function CampaignDetail() {
  const { id } = useParams();
  const state = useLoad(`/api/campaigns/${id}`);
  return <main className="card"><h1>Campaign {id}</h1><pre>{JSON.stringify(state.data, null, 2)}</pre></main>;
}

export function Subscribers() {
  return <Resource title="Subscribers" path="/api/subscribers" columns={[idCol, { key: 'email', label: 'Email', render: (row) => <Link to={`/admin/subscribers/${row.id}`}>{row.email}</Link> }]} />;
}

export function SubscriberDetail() {
  const { id } = useParams();
  const state = useLoad(`/api/subscribers/${id}`);
  return <main className="card"><h1>Subscriber {id}</h1><pre>{JSON.stringify(state.data, null, 2)}</pre></main>;
}

export function Templates() {
  return <Resource title="Templates" path="/api/templates" columns={[idCol, nameCol]} />;
}

export function Media() {
  return <Resource title="Media" path="/api/media" columns={[idCol, { key: 'filename', label: 'File' }]} />;
}

export function Bounces() {
  return <Resource title="Bounces" path="/api/bounces" columns={[idCol, { key: 'type', label: 'Type' }, { key: 'source', label: 'Source' }]} />;
}

export function Users() {
  return <Resource title="Users" path="/api/users" columns={[idCol, { key: 'username', label: 'Username' }, { key: 'email', label: 'Email' }]} />;
}

export function Settings() {
  const state = useLoad('/api/settings');
  return <main><h1>Settings</h1>{state.error ? <p className="error">{state.error}</p> : <pre>{JSON.stringify(state.data, null, 2)}</pre>}</main>;
}

export function Logs() {
  return <Resource title="Logs" path="/api/logs" columns={[{ key: 'message', label: 'Message' }]} />;
}

export function Profile() {
  const state = useLoad('/api/profile');
  return <main className="card"><h1>Profile</h1><pre>{JSON.stringify(state.data, null, 2)}</pre></main>;
}

export function ImportPage() {
  return <Resource title="Import" path="/api/import/subscribers" columns={[{ key: 'status', label: 'Status' }]} />;
}

export function Roles() {
  return <Resource title="Roles" path="/api/roles/users" columns={[idCol, nameCol]} />;
}

export function Analytics() {
  return <Resource title="Campaign analytics" path="/api/campaigns/analytics/views" columns={[{ key: 'date', label: 'Date' }, { key: 'count', label: 'Count' }]} />;
}

export function ListAnalytics() {
  return <Resource title="List analytics" path="/api/lists/analytics/views" columns={[{ key: 'date', label: 'Date' }, { key: 'count', label: 'Count' }]} />;
}

export function Forms() {
  return <Lists />;
}

export function Maintenance() {
  return <main className="card"><h1>Maintenance</h1><p>Maintenance actions stay on the Go API.</p></main>;
}
