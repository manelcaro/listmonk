import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { api, asRows } from '../api.js';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Notice, Tag, confirmAction, useAction, useLoad, useToast , Button } from '../ui.jsx';
import { Switch } from '@/components/ui/switch';
import { LogLines } from './LogLines.jsx';
import { t, ts } from '../i18n.js';
import { useSession } from './session.jsx';
import { LISTS_PATH, ListPicker } from './subscribers/common.jsx';

const RUNNING = ['importing', 'stopping'];
const DONE = ['finished', 'stopped', 'failed'];

const CSV_EXAMPLE = `email,name,attributes
user1@mail.com,"User One","{""age"": 42, ""planet"": ""Mars""}"
user2@mail.com,"User Two","{""age"": 24, ""job"": ""Time Traveller""}"`;

function RadioChoice({ name, checked, disabled, title, onChange, children }) {
  return (
    <label className={`inline-flex items-center gap-2 text-sm ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`} title={title || undefined}>
      <input type="radio" name={name} checked={checked} disabled={disabled} className="size-4 accent-primary" onChange={onChange} />
      <span>{children}</span>
    </label>
  );
}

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
  const [params] = useSearchParams();
  const listId = params.get('list_id');
  const next = listId ? `/admin/subscribers/lists/${listId}?import=1` : '/admin/subscribers?import=1';
  return <Navigate to={next} replace />;
}

export function ImportDialog({ listIds = [] }) {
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

  if (!canImport) return <Notice error={t('import.noPermission')} />;

  return (
    <>
      <Notice error={statusError} />
      {!status ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : null}
      {status && current === 'none' ? <ImportForm listIds={listIds} onStarted={setStatus} /> : null}
      {status && current !== 'none' ? <ImportStatus status={status} logs={logs} onStatus={setStatus} /> : null}
    </>
  );
}

function ImportForm({ onStarted, listIds = [] }) {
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
    lists: params.getAll('list_id').map(Number).filter(Boolean).concat(listIds).filter((id, index, all) => all.indexOf(id) === index),
    file: null,
  }));
  const { busy, error, run } = useAction();
  const [help, setHelp] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const setMode = (mode) => setForm((f) => ({
    ...f,
    mode,
    subStatus: mode === 'subscribe' ? 'unconfirmed' : 'unsubscribed',
    overwriteSubStatus: mode === 'subscribe' ? f.overwriteSubStatus : false,
  }));

  const fileName = form.file?.name?.toLowerCase() || '';
  const isJSON = fileName.endsWith('.json');
  const needsDelim = fileName.endsWith('.csv') || fileName.endsWith('.zip') || fileName.endsWith('.xlsx') || !form.file;
  const canUpload = Boolean(form.file) && (!needsDelim || form.delim.length === 1) && (form.mode === 'blocklist' || form.lists.length > 0 || isJSON);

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
    <form className="flex flex-col gap-2" onSubmit={submit}>
      <Notice error={error || listsState.error} />
      <Card size="sm">
        <CardHeader>
          <CardTitle>{t('globals.fields.mode')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-4">
            <RadioChoice name="mode" checked={form.mode === 'subscribe'} onChange={() => setMode('subscribe')}>{t('globals.buttons.subscribe')}</RadioChoice>
            <RadioChoice name="mode" checked={form.mode === 'blocklist'} disabled={!canBlocklist} title={canBlocklist ? '' : t('import.requiresPermission')} onChange={() => setMode('blocklist')}>{t('globals.terms.blocklist')}</RadioChoice>
          </div>
          <div className="flex items-start gap-3">
            <Switch
              id="import-overwrite-user"
              className="mt-0.5"
              checked={form.overwriteUserInfo}
              onCheckedChange={set('overwriteUserInfo')}
              aria-describedby="import-overwrite-user-hint"
            />
            <div>
              <label htmlFor="import-overwrite-user" className="m-0 text-sm font-medium">{t('import.overwriteUserInfo')}</label>
              <p id="import-overwrite-user-hint" className="m-0 text-sm text-muted-foreground">{t('import.overwriteUserInfoHelp')}</p>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <p className="m-0 text-base font-medium">{t('subscribers.subscriptionStatus')}</p>
            <div className="flex flex-wrap items-center gap-4">
              {form.mode === 'subscribe' ? (
                <>
                  <RadioChoice name="subStatus" checked={form.subStatus === 'unconfirmed'} onChange={() => set('subStatus')('unconfirmed')}>{t('globals.terms.unconfirmed')}</RadioChoice>
                  <RadioChoice name="subStatus" checked={form.subStatus === 'confirmed'} onChange={() => set('subStatus')('confirmed')}>{t('globals.terms.confirmed')}</RadioChoice>
                </>
              ) : (
                <RadioChoice name="subStatus" checked disabled>{t('globals.terms.unsubscribed')}</RadioChoice>
              )}
            </div>
          </div>
          {form.mode === 'subscribe' ? (
            <div className="flex items-start gap-3">
              <Switch
                id="import-overwrite-status"
                className="mt-0.5"
                checked={form.overwriteSubStatus}
                onCheckedChange={set('overwriteSubStatus')}
                aria-describedby="import-overwrite-status-hint"
              />
              <div>
                <label htmlFor="import-overwrite-status" className="m-0 text-sm font-medium">{t('import.overwriteSubStatus')}</label>
                <p id="import-overwrite-status-hint" className="m-0 text-sm text-muted-foreground">{t('import.overwriteSubStatusHelp')}</p>
              </div>
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            <label htmlFor="import-delim" className="text-sm font-medium">{t('import.csvDelim')}</label>
            <Input id="import-delim" value={form.delim} maxLength={1} required placeholder="," className="w-16" onChange={(e) => set('delim')(e.target.value)} />
            <p className="m-0 text-sm text-muted-foreground">{t('import.csvDelimHelp')}</p>
          </div>
        </CardContent>
      </Card>

      {form.mode === 'subscribe' ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>{t('globals.terms.lists')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <ListPicker lists={allLists} value={form.lists} onChange={set('lists')} />
            <p className="m-0 text-sm text-muted-foreground">{t('import.listsHint')}</p>
            <p className="m-0 text-sm text-muted-foreground">{t('import.jsonListsHint')}</p>
          </CardContent>
        </Card>
      ) : (
        <p className="m-0 text-sm text-muted-foreground">{t('import.blocklistHint')}</p>
      )}

      <Card size="sm">
        <CardHeader>
          <CardTitle>{t('import.csvFile')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Input id="import-file" type="file" accept=".csv,.zip,.json,.xlsx" className="cursor-pointer file:cursor-pointer" onChange={(e) => set('file')(e.target.files[0] || null)} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" className="h-8 active:translate-y-0" aria-expanded={help} onClick={() => setHelp((open) => !open)}>{t('globals.buttons.help') === 'globals.buttons.help' ? 'Help' : t('globals.buttons.help')}</Button>
            <Button type="submit" disabled={busy || !canUpload} variant="default" className="h-8 active:translate-y-0">{busy ? t('import.uploading') : t('import.uploadAndImport')}</Button>
          </div>
          {help ? <ImportHelp /> : null}
        </CardContent>
      </Card>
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
        <p className="m-0 text-base font-medium">{status.name || t('globals.terms.import')}</p>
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
      <p className="mt-4 text-base font-medium">{t('globals.terms.logs')}</p>
      <LogLines ref={logRef} className="mt-3 min-h-48 max-h-[55vh] overflow-x-hidden break-words [overflow-wrap:anywhere]" lines={(logs || '').split('\n').filter(Boolean)} empty={t('import.noLogs')} />
    </div>
  );
}

function ImportHelp() {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <p className="m-0 text-base font-medium">{t('globals.terms.instructions')}</p>
      <p className="m-0 max-w-prose text-sm text-muted-foreground">{t('import.instructionsHelp')}</p>
      <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs">email, name, attributes</pre>
      <p className="m-0 text-base font-medium">{t('import.csvExample')}</p>
      <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs">{CSV_EXAMPLE}</pre>
      <p className="m-0 max-w-prose text-sm text-muted-foreground">{t('import.jsonHelp')}</p>
      <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs">{`[{"email":"user@mail.com","name":"User","status":"enabled","lists":[1],"attribs":{"city":"Madrid"}}]`}</pre>
    </div>
  );
}
