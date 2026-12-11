import { useState } from 'react';
import { api, asRows, qs } from '../api.js';
import { t, ts, tc } from '../i18n.js';
import {
  Field, Loading, Modal, Notice, PageHead, Pager, confirmAction, formatDate, useAction, useLoad, useToast, Button } from '../ui.jsx';
import { useSession } from './session.jsx';
import { TagsInput, copyText, fileExt } from './campaigns/shared.jsx';

const PER_PAGE = 30;

function isImage(m) {
  return (m.content_type || '').startsWith('image/');
}

function Upload({ onDone }) {
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const [tags, setTags] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inputKey, setInputKey] = useState(0);

  async function upload(e) {
    e.preventDefault();
    if (!files.length) return;
    setBusy(true);
    setError('');
    const results = await Promise.all(files.map(async (file) => {
      const body = new FormData();
      body.set('file', file);
      tags.forEach((tag) => body.append('tags', tag));
      try {
        await api('/api/media', { method: 'POST', body });
        return '';
      } catch (err) {
        return `${file.name}: ${err.message}`;
      }
    }));
    setBusy(false);
    const errors = results.filter(Boolean);
    const ok = files.length - errors.length;
    if (errors.length) setError(errors.join('\n'));
    if (ok) toast(tc('media.uploaded', ok));
    setFiles([]);
    setInputKey((k) => k + 1);
    if (ok) onDone();
  }

  return (
    <form className="rounded-md border border-border bg-card p-4 mb-4" onSubmit={upload}>
      <div className="flex flex-wrap items-center gap-3">
        <input key={inputKey} type="file" multiple onChange={(e) => setFiles([...e.target.files])} style={{ width: 'auto' }} />
        <div style={{ flex: 1, minWidth: '12rem' }}>
          <TagsInput value={tags} onChange={setTags} placeholder={t('media.tagsPlaceholder')} />
        </div>
        <Button type="submit" disabled={!files.length || busy} variant="default">{busy ? t('media.uploading') : `${t('globals.buttons.upload')}${files.length ? ` ${files.length}` : ''}`}</Button>
      </div>
      {error ? <pre className="border-destructive bg-red-50 text-destructive text-sm">{error}</pre> : null}
    </form>
  );
}

function MediaItem({ m, picking, selected, onPick, onOpen, onDelete, canManage }) {
  const toast = useToast();
  const thumb = m.thumb_url ? <img src={m.thumb_url} alt={m.filename} loading="lazy" /> : <span>{fileExt(m.filename)}</span>;
  return (
    <div
      className={`flex flex-col gap-1 rounded-md border border-border bg-card p-2 text-sm break-all ${picking ? 'cursor-pointer hover:outline hover:outline-2 hover:outline-primary' : ''} ${selected ? 'bg-accent outline outline-2 outline-primary' : ''}`}
      onClick={picking ? () => onPick(m) : undefined}
      onKeyDown={picking ? (e) => (e.key === 'Enter' || e.key === ' ') && onPick(m) : undefined}
      role={picking ? 'button' : undefined}
      tabIndex={picking ? 0 : undefined}
      title={m.filename}
    >
      {picking ? <span className="flex h-28 items-center justify-center overflow-hidden bg-[#f7f9fb] text-lg font-bold text-muted-foreground no-underline [&_img]:h-28 [&_img]:w-full [&_img]:object-contain">{thumb}</span> : (
        <a className="flex h-28 items-center justify-center overflow-hidden bg-[#f7f9fb] text-lg font-bold text-muted-foreground no-underline [&_img]:h-28 [&_img]:w-full [&_img]:object-contain" href={m.url} onClick={(e) => { e.preventDefault(); onOpen(m); }}>{thumb}</a>
      )}
      <strong>{m.filename}</strong>
      <span className="text-muted-foreground">{formatDate(m.created_at)}</span>
      {m.tags?.length ? <span className="flex flex-wrap gap-1">{m.tags.map((tag) => <span key={tag} className="">#{tag}</span>)}</span> : null}
      {!picking ? (
        <span className="mt-auto flex flex-wrap gap-1">
          <Button type="button" variant="outline" size="sm" onClick={() => copyText(m.url, toast)}>{t('media.copyUrl')}</Button>
          {canManage ? <Button type="button" variant="outline" size="sm" onClick={() => onOpen(m)}>{t('globals.buttons.edit')}</Button> : null}
          {canManage ? <Button type="button" variant="destructive" size="sm" onClick={() => onDelete(m)}>{t('globals.buttons.delete')}</Button> : null}
        </span>
      ) : null}
    </div>
  );
}

function MediaDetails({ media, canManage, onClose, onSaved }) {
  const toast = useToast();
  const [tags, setTags] = useState(media.tags || []);
  const action = useAction();
  const changed = JSON.stringify([...tags].sort()) !== JSON.stringify([...(media.tags || [])].sort());

  async function save(e) {
    e.preventDefault();
    const out = await action.run(() => api(`/api/media/${media.id}`, { method: 'PUT', body: { tags } }));
    if (out !== undefined) {
      toast(ts('globals.messages.updated', { name: media.filename }));
      onSaved();
    }
  }

  return (
    <Modal title={media.filename} onClose={onClose}>
      <a href={media.url} target="_blank" rel="noopener noreferrer">
        {isImage(media) ? <img className="mx-auto mb-3 block max-h-[50vh] max-w-full" src={media.url} alt={media.filename} /> : <span className="text-3xl font-semibold">{fileExt(media.filename)}</span>}
      </a>
      <p className="text-sm text-muted-foreground">
        {media.content_type}
        {media.meta?.width ? ` · ${media.meta.width} × ${media.meta.height}px` : ''}
        {' · '}
        {formatDate(media.created_at)}
      </p>
      <Field label={t('globals.terms.url')}>
        <input readOnly value={media.url} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onFocus={(e) => e.target.select()} />
      </Field>
      <form onSubmit={save}>
        <Field label={t('globals.terms.tags')}>
          <TagsInput value={tags} onChange={setTags} disabled={!canManage} />
        </Field>
        <Notice error={action.error} />
        <div className="flex flex-wrap items-center gap-3 justify-end">
          <Button type="button" variant="outline" onClick={() => copyText(media.url, toast)}>{t('media.copyUrl')}</Button>
          {canManage ? <Button type="submit" disabled={!changed || action.busy} variant="default">{t('media.saveTags')}</Button> : null}
        </div>
      </form>
    </Modal>
  );
}

// The gallery used by the media page and the picker.
function Gallery({ picking, selectedIds, onPick }) {
  const { can, config } = useSession();
  const toast = useToast();
  const canManage = can('media:manage');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [open, setOpen] = useState(null);
  const [showUpload, setShowUpload] = useState(Boolean(picking));
  const state = useLoad(`/api/media${qs({ page, per_page: PER_PAGE, query, tag })}`);
  const tags = useLoad('/api/media/tags');
  const rows = asRows(state.data);

  function reload() {
    state.reload();
    tags.reload();
  }

  async function remove(m) {
    if (!confirmAction(ts('media.confirmDelete', { name: m.filename }))) return;
    try {
      await api(`/api/media/${m.id}`, { method: 'DELETE' });
      toast(ts('globals.messages.deleted', { name: m.filename }));
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(search.trim()); }}>
          <input placeholder={t('media.searchFiles')} value={search} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setSearch(e.target.value)} />
          <Button type="submit" variant="outline">{t('globals.buttons.search')}</Button>
          {query ? <Button type="button" variant="link" onClick={() => { setSearch(''); setQuery(''); setPage(1); }}>{t('globals.buttons.clear')}</Button> : null}
        </form>
        <span className="flex-1" />
        {config?.media_provider ? <span className="text-muted-foreground text-sm">{ts('media.storage', { provider: config.media_provider })}</span> : null}
        {canManage ? <Button type="button" variant="outline" onClick={() => setShowUpload((v) => !v)}>{showUpload ? t('media.hideUpload') : t('globals.buttons.upload')}</Button> : null}
      </div>
      {canManage && showUpload ? <Upload onDone={() => { setPage(1); reload(); }} /> : null}
      <div className="grid items-start gap-4 md:grid-cols-[180px_1fr]">
        <nav className="flex flex-col gap-1 text-sm [&_button]:text-left" aria-label={t('globals.terms.tags')}>
          <Button type="button" variant={!tag ? 'secondary' : 'ghost'} onClick={() => { setTag(''); setPage(1); }}>{t('globals.terms.all')}</Button>
          {asRows(tags.data).map((tg) => (
            <Button key={tg.tag} type="button" variant={tag === tg.tag ? 'secondary' : 'ghost'} onClick={() => { setTag(tg.tag); setPage(1); }}>
              #{tg.tag} <span className="text-muted-foreground">({tg.count})</span>
            </Button>
          ))}
        </nav>
        <div>
          <Loading state={state} />
          {state.data && !rows.length ? <p className="text-muted-foreground">{t('media.noFiles')}</p> : null}
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(160px,1fr))]">
            {rows.map((m) => (
              <MediaItem
                key={m.id}
                m={m}
                picking={picking}
                selected={selectedIds?.has(m.id)}
                onPick={onPick}
                onOpen={setOpen}
                onDelete={remove}
                canManage={canManage}
              />
            ))}
          </div>
          <Pager page={page} perPage={PER_PAGE} total={state.data?.total || 0} onPage={setPage} />
        </div>
      </div>
      {open ? (
        <MediaDetails
          media={open}
          canManage={canManage}
          onClose={() => setOpen(null)}
          onSaved={() => { setOpen(null); reload(); }}
        />
      ) : null}
    </>
  );
}

export function Media() {
  return (
    <>
      <PageHead title={t('globals.terms.media')} />
      <Gallery />
    </>
  );
}

// Modal gallery for choosing media. With multiple, onPick receives an array of media.
export function MediaPicker({ onPick, onClose, multiple }) {
  const [chosen, setChosen] = useState([]);
  const ids = new Set(chosen.map((m) => m.id));

  function pick(m) {
    if (!multiple) {
      onPick(m);
      return;
    }
    setChosen((list) => (list.some((x) => x.id === m.id) ? list.filter((x) => x.id !== m.id) : [...list, m]));
  }

  return (
    <Modal title={multiple ? t('media.selectMedia') : t('media.selectFile')} onClose={onClose} wide>
      <Gallery picking selectedIds={ids} onPick={pick} />
      {multiple ? (
        <div className="mt-3 flex items-center justify-end gap-2">
          <span className="text-muted-foreground">{ts('globals.messages.numSelected', { num: chosen.length })}</span>
          <Button type="button" onClick={onClose} variant="outline">{t('globals.buttons.cancel')}</Button>
          <Button type="button" disabled={!chosen.length} variant="default" onClick={() => onPick(chosen)}>{t('media.addSelected')}</Button>
        </div>
      ) : null}
    </Modal>
  );
}
