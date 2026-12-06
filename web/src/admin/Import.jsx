import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, asRows } from '../api.js';
import { Check, Field, Notice, PageHead, Tag, confirmAction, useAction, useLoad, useToast } from '../ui.jsx';
import { LogLines } from './LogLines.jsx';
import { useSession } from './session.jsx';
import { LISTS_PATH, ListPicker } from './subscribers/common.jsx';

const RUNNING = ['importing', 'stopping'];
const DONE = ['finished', 'stopped', 'failed'];

const CSV_EXAMPLE = `email,name,attributes
user1@mail.com,"User One","{""age"": 42, ""planet"": ""Mars""}"
user2@mail.com,"User Two","{""age"": 24, ""job"": ""Time Traveller""}"`;

export function Import() {
  const { can } = useSession();
  const canImport = can('subscribers:import');
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [logs, setLogs] = useState('');

  const loadStatus = useCallback(async () => {
    try {
      const s = await api('/api/import/subscribers');
      setStatus(s || { status: 'none' });
      setStatusError('');
      return s;
    } catch (err) {
      setStatusError(err.message);
      return null;
    }
  }, []);

  const loadLogs = useCallback(async () => {
    try {
      const text = await api('/api/import/subscribers/logs');
      setLogs(typeof text === 'string' ? text : '');
    } catch (err) {
      setStatusError(err.message);
    }
  }, []);

  useEffect(() => {
    if (canImport) loadStatus();
  }, [canImport, loadStatus]);

  const current = status?.status || 'none';
  const running = RUNNING.includes(current);
  const done = DONE.includes(current);

  useEffect(() => {
    if (!running) {
      if (done) loadLogs();
      return undefined;
    }
    const tick = () => { loadStatus(); loadLogs(); };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [running, done, loadStatus, loadLogs]);

  if (!canImport) {
    return (
      <>
        <PageHead title="Import subscribers" />
        <Notice error="You do not have permission to import subscribers." />
      </>
    );
  }

  return (
    <>
      <PageHead title="Import subscribers">
        <Link to="/admin/subscribers">Subscribers</Link>
      </PageHead>
      <Notice error={statusError} />
      {!status ? <p className="muted">Loading.</p> : null}
      {status && current === 'none' ? <ImportForm onStarted={setStatus} /> : null}
      {status && current !== 'none' ? <ImportStatus status={status} logs={logs} onStatus={setStatus} /> : null}
      {status && current === 'none' ? <ImportHelp /> : null}
    </>
  );
}

function ImportForm({ onStarted }) {
  const { can } = useSession();
  const toast = useToast();
  const [params] = useSearchParams();
  const listsState = useLoad(LISTS_PATH);
  const allLists = asRows(listsState.data);
  const canBlocklist = can('lists:manage_all');
  const [form, setForm] = useState(() => ({
    mode: 'subscribe',
    subStatus: 'unconfirmed',
    overwriteUserInfo: false,
    overwriteSubStatus: false,
    delim: ',',
    lists: params.getAll('list_id').map(Number).filter(Boolean),
    file: null,
  }));
  const { busy, error, run } = useAction();
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const setMode = (mode) => setForm((f) => ({
    ...f,
    mode,
    subStatus: mode === 'subscribe' ? 'unconfirmed' : 'unsubscribed',
    overwriteSubStatus: mode === 'subscribe' ? f.overwriteSubStatus : false,
  }));

  const canUpload = Boolean(form.file) && form.delim.length === 1 && (form.mode === 'blocklist' || form.lists.length > 0);

  const submit = (e) => {
    e.preventDefault();
    if (!canUpload) return;
    if (form.mode === 'subscribe' && form.overwriteSubStatus
      && !confirmAction('Overwriting subscription statuses can resubscribe subscribers who unsubscribed earlier. Continue?')) return;
    if (form.mode === 'blocklist'
      && !confirmAction('Every e-mail in the file is blocklisted and unsubscribed from all lists. Continue?')) return;

    const body = new FormData();
    body.set('params', JSON.stringify({
      mode: form.mode,
      subscription_status: form.subStatus,
      delim: form.delim,
      lists: form.mode === 'subscribe' ? form.lists : [],
      overwrite: false,
      overwrite_userinfo: form.overwriteUserInfo,
      overwrite_subscription_status: form.mode === 'subscribe' && form.overwriteSubStatus,
    }));
    body.set('file', form.file);
    run(async () => {
      const s = await api('/api/import/subscribers', { method: 'POST', body });
      toast('Import started.');
      onStarted(s || { status: 'importing' });
    });
  };

  return (
    <form className="box" onSubmit={submit}>
      <Notice error={error || listsState.error} />
      <div className="grid">
        <div className="field">
          <span>Mode</span>
          <div className="radio-row">
            <label>
              <input type="radio" name="mode" checked={form.mode === 'subscribe'} onChange={() => setMode('subscribe')} />
              <span>Subscribe</span>
            </label>
            <label title={canBlocklist ? '' : 'Requires the lists:manage_all permission.'}>
              <input type="radio" name="mode" checked={form.mode === 'blocklist'} disabled={!canBlocklist} onChange={() => setMode('blocklist')} />
              <span>Blocklist</span>
            </label>
          </div>
          <Check
            label="Overwrite name and attributes of existing subscribers"
            checked={form.overwriteUserInfo}
            onChange={set('overwriteUserInfo')}
          />
        </div>
        <div className="field">
          <span>Subscription status</span>
          <div className="radio-row">
            {form.mode === 'subscribe' ? (
              <>
                <label>
                  <input type="radio" name="subStatus" checked={form.subStatus === 'unconfirmed'} onChange={() => set('subStatus')('unconfirmed')} />
                  <span>Unconfirmed</span>
                </label>
                <label>
                  <input type="radio" name="subStatus" checked={form.subStatus === 'confirmed'} onChange={() => set('subStatus')('confirmed')} />
                  <span>Confirmed</span>
                </label>
              </>
            ) : (
              <label>
                <input type="radio" name="subStatus" checked readOnly />
                <span>Unsubscribed</span>
              </label>
            )}
          </div>
          {form.mode === 'subscribe' ? (
            <Check
              label="Overwrite the subscription status of existing subscriptions"
              checked={form.overwriteSubStatus}
              onChange={set('overwriteSubStatus')}
            />
          ) : null}
        </div>
        <Field label="CSV delimiter" help="Default is a comma. Use one character.">
          <input value={form.delim} maxLength={1} required placeholder="," onChange={(e) => set('delim')(e.target.value)} style={{ width: '5rem' }} />
        </Field>
      </div>

      {form.mode === 'subscribe' ? (
        <div className="field">
          <span>Lists</span>
          <ListPicker lists={allLists} value={form.lists} onChange={set('lists')} />
          <small className="muted">Imported subscribers are subscribed to these lists. Select at least one.</small>
        </div>
      ) : (
        <p className="muted small">Blocklisted subscribers are unsubscribed from all lists. No list is needed.</p>
      )}

      <Field label="CSV or ZIP file" help="A .csv file, or a .zip file with one .csv file inside.">
        <input type="file" accept=".csv,.zip" onChange={(e) => set('file')(e.target.files[0] || null)} />
      </Field>

      <div className="row end">
        <button type="submit" disabled={busy || !canUpload}>{busy ? 'Uploading.' : 'Upload and import'}</button>
      </div>
    </form>
  );
}

function ImportStatus({ status, logs, onStatus }) {
  const toast = useToast();
  const logRef = useRef(null);
  const { busy, error, run } = useAction();
  const current = status.status;
  const running = RUNNING.includes(current);
  const progress = status.total > 0 ? Math.min(100, Math.ceil((status.imported / status.total) * 100)) : 0;
  const kind = current === 'finished' ? 'ok' : (current === 'failed' || current === 'stopped' ? 'danger' : 'info');

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs]);

  const onStop = () => {
    if (running && !confirmAction('Stop the running import?')) return;
    run(async () => {
      const s = await api('/api/import/subscribers', { method: 'DELETE' });
      if (!running) toast('Import cleared.');
      onStatus(running ? (s || status) : { status: 'none' });
    });
  };

  return (
    <div className="box import-progress">
      <Notice error={error} />
      <div className="row">
        <h2 style={{ margin: 0 }}>{status.name || 'Import'}</h2>
        <Tag kind={kind}>{current}</Tag>
        <span className="spacer" />
        {running ? (
          <button type="button" className="danger" disabled={busy || current === 'stopping'} onClick={onStop}>Stop import</button>
        ) : (
          <button type="button" disabled={busy} onClick={onStop}>Done, new import</button>
        )}
      </div>
      <p className="small muted">{status.imported || 0} of {status.total || 0} records imported ({progress}%).</p>
      <progress value={progress} max="100" />
      <h3>Log</h3>
      <LogLines ref={logRef} className="import-log" lines={(logs || '').split('\n').filter(Boolean)} empty="No log lines yet." />
    </div>
  );
}

function ImportHelp() {
  return (
    <div className="box" style={{ marginTop: '1rem' }}>
      <h2>Instructions</h2>
      <p className="muted">
        Upload a CSV file, or a ZIP file with one CSV file inside, to import subscribers in bulk. The CSV file needs the
        following columns with these exact headers. <code>attributes</code> is optional and holds a JSON object.
      </p>
      <pre className="csv-example">email, name, attributes</pre>
      <h3>Example</h3>
      <pre className="csv-example">{CSV_EXAMPLE}</pre>
    </div>
  );
}
