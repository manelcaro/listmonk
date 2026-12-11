import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, asRows } from '../api.js';
import { Check, Field, Notice, PageHead, Tag, confirmAction, useAction, useLoad, useToast , Button } from '../ui.jsx';
import { LogLines } from './LogLines.jsx';
import { t, ts } from '../i18n.js';
import { useSession } from './session.jsx';
import { LISTS_PATH, ListPicker } from './subscribers/common.jsx';

const RUNNING = ['importing', 'stopping'];
const DONE = ['finished', 'stopped', 'failed'];

const CSV_EXAMPLE = `email,name,attributes
user1@mail.com,"User One","{""age"": 42, ""planet"": ""Mars""}"
user2@mail.com,"User Two","{""age"": 24, ""job"": ""Time Traveller""}"`;

function statusLabel(status) {
  switch (status) {
    case 'importing': return t('import.statusImporting');
    case 'stopping': return t('import.statusStopping');
    case 'stopped': return t('import.statusStopped');
    case 'failed': return t('import.statusFailed');
    case 'finished': return t('globals.terms.finished');
    default: return status;
  }
}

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
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [running, done, loadStatus, loadLogs]);

  if (!canImport) {
    return (
      <>
        <PageHead title={t('import.title')} />
        <Notice error={t('import.noPermission')} />
      </>
    );
  }

  return (
    <>
      <PageHead title={t('import.title')}>
        <Link to="/admin/subscribers">{t('globals.terms.subscribers')}</Link>
      </PageHead>
      <Notice error={statusError} />
      {!status ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : null}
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
      && !confirmAction(t('import.subscribeWarning'))) return;
    if (form.mode === 'blocklist'
      && !confirmAction(t('import.confirmBlocklist'))) return;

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
      toast(t('import.importStarted'));
      onStarted(s || { status: 'importing' });
    });
  };

  return (
    <form className="rounded-md border border-border bg-card p-4" onSubmit={submit}>
      <Notice error={error || listsState.error} />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        <div className="my-2 flex flex-col gap-1.5">
          <span>{t('globals.fields.mode')}</span>
          <div className="my-1 flex flex-wrap items-center gap-4">
            <label>
              <input type="radio" name="mode" checked={form.mode === 'subscribe'} onChange={() => setMode('subscribe')} />
              <span>{t('globals.buttons.subscribe')}</span>
            </label>
            <label title={canBlocklist ? '' : t('import.requiresPermission')}>
              <input type="radio" name="mode" checked={form.mode === 'blocklist'} disabled={!canBlocklist} onChange={() => setMode('blocklist')} />
              <span>{t('globals.terms.blocklist')}</span>
            </label>
          </div>
          <Check
            label={t('import.overwriteUserInfoHelp')}
            checked={form.overwriteUserInfo}
            onChange={set('overwriteUserInfo')}
          />
        </div>
        <div className="my-2 flex flex-col gap-1.5">
          <span>{t('subscribers.subscriptionStatus')}</span>
          <div className="my-1 flex flex-wrap items-center gap-4">
            {form.mode === 'subscribe' ? (
              <>
                <label>
                  <input type="radio" name="subStatus" checked={form.subStatus === 'unconfirmed'} onChange={() => set('subStatus')('unconfirmed')} />
                  <span>{t('globals.terms.unconfirmed')}</span>
                </label>
                <label>
                  <input type="radio" name="subStatus" checked={form.subStatus === 'confirmed'} onChange={() => set('subStatus')('confirmed')} />
                  <span>{t('globals.terms.confirmed')}</span>
                </label>
              </>
            ) : (
              <label>
                <input type="radio" name="subStatus" checked readOnly />
                <span>{t('globals.terms.unsubscribed')}</span>
              </label>
            )}
          </div>
          {form.mode === 'subscribe' ? (
            <Check
              label={t('import.overwriteSubStatusHelp')}
              checked={form.overwriteSubStatus}
              onChange={set('overwriteSubStatus')}
            />
          ) : null}
        </div>
        <Field label={t('import.csvDelim')} help={t('import.csvDelimHelp')}>
          <input value={form.delim} maxLength={1} required placeholder="," className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => set('delim')(e.target.value)} style={{ width: '5rem' }} />
        </Field>
      </div>

      {form.mode === 'subscribe' ? (
        <div className="my-2 flex flex-col gap-1.5">
          <span>{t('globals.terms.lists')}</span>
          <ListPicker lists={allLists} value={form.lists} onChange={set('lists')} />
          <small className="text-muted-foreground">{t('import.listsHint')}</small>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{t('import.blocklistHint')}</p>
      )}

      <Field label={t('import.csvFile')} help={t('import.csvFileHint')}>
        <input type="file" accept=".csv,.zip" onChange={(e) => set('file')(e.target.files[0] || null)} />
      </Field>

      <div className="flex flex-wrap items-center gap-3 justify-end">
        <Button type="submit" disabled={busy || !canUpload} variant="default">{busy ? t('import.uploading') : t('import.uploadAndImport')}</Button>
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
    if (running && !confirmAction(t('import.confirmStop'))) return;
    run(async () => {
      const s = await api('/api/import/subscribers', { method: 'DELETE' });
      if (!running) toast(t('import.cleared'));
      onStatus(running ? (s || status) : { status: 'none' });
    });
  };

  return (
    <div className="rounded-md border border-border bg-card p-4 w-full [&_progress]:h-4 [&_progress]:w-full">
      <Notice error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <h2 style={{ margin: 0 }}>{status.name || t('globals.terms.import')}</h2>
        <Tag kind={kind}>{statusLabel(current)}</Tag>
        <span className="flex-1" />
        {running ? (
          <Button type="button" disabled={busy || current === 'stopping'} onClick={onStop} variant="destructive">{t('import.stopImport')}</Button>
        ) : (
          <Button type="button" disabled={busy} onClick={onStop} variant="default">{t('import.doneNewImport')}</Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{ts('import.progress', { num: status.imported || 0, total: status.total || 0, percent: progress })}</p>
      <progress value={progress} max="100" />
      <h3>{t('globals.terms.logs')}</h3>
      <LogLines ref={logRef} className="mt-3 max-h-[50vh]" lines={(logs || '').split('\n').filter(Boolean)} empty={t('import.noLogs')} />
    </div>
  );
}

function ImportHelp() {
  return (
    <div className="rounded-md border border-border bg-card p-4" style={{ marginTop: '1rem' }}>
      <h2>{t('globals.terms.instructions')}</h2>
      <p className="text-muted-foreground">{t('import.instructionsHelp')}</p>
      <pre className="font-mono text-sm">email, name, attributes</pre>
      <h3>{t('import.csvExample')}</h3>
      <pre className="font-mono text-sm">{CSV_EXAMPLE}</pre>
    </div>
  );
}
