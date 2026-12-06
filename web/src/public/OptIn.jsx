import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useLoad } from '../ui.jsx';
import PublicLayout, { Outcome } from './Layout.jsx';

export default function OptIn() {
  const { subUUID } = useParams();
  const { search } = useLocation();
  // The signed query (l, exp, sig) is sent back unchanged so Go confirms only the signed lists.
  const path = `/api/public/optin/${subUUID}${search}`;
  const state = useLoad(path);
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      setOutcome(await api(path, { method: 'POST', body: { confirm: true } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const data = state.data;
  const lists = data?.Lists || [];
  return (
    <PublicLayout>
      {state.loading ? <p className="muted">Loading.</p> : null}
      {state.error ? <p className="notice error">{state.error}</p> : null}
      {outcome ? <Outcome data={outcome} /> : null}
      {!outcome && data?.message ? <Outcome data={data} /> : null}
      {!outcome && lists.length ? (
        <section>
          <h1>Confirm subscription</h1>
          <p>You have been added to the following mailing lists:</p>
          <ul>{lists.map((l) => <li key={l.uuid}>{l.name}</li>)}</ul>
          <p><button type="button" disabled={busy} onClick={confirm}>Confirm subscription</button></p>
        </section>
      ) : null}
      {error ? <p className="notice error">{error}</p> : null}
    </PublicLayout>
  );
}
