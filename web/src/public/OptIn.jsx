import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { useLoad , Button } from '../ui.jsx';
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
      {state.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : null}
      {state.error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{state.error}</p> : null}
      {outcome ? <Outcome data={outcome} /> : null}
      {!outcome && data?.message ? <Outcome data={data} /> : null}
      {!outcome && lists.length ? (
        <section>
          <h1>{t('globals.buttons.confirmSubscription')}</h1>
          <p>{t('public.confirmSubInfo')}</p>
          <ul>{lists.map((l) => <li key={l.uuid}>{l.name}</li>)}</ul>
          <p><Button type="button" disabled={busy} onClick={confirm} variant="default">{t('globals.buttons.confirmSubscription')}</Button></p>
        </section>
      ) : null}
      {error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{error}</p> : null}
    </PublicLayout>
  );
}
