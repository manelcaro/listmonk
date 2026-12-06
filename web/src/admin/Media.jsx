import { useState } from 'react';
import { api, asRows, qs } from '../api.js';
import {
  Field, Loading, Modal, Notice, PageHead, Pager, confirmAction, formatDate, useAction, useLoad, useToast,
} from '../ui.jsx';
import { useSession } from './session.jsx';
import { TagsInput, copyText, fileExt } from './campaigns/shared.jsx';
import './campaigns.css';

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
      tags.forEach((t) => body.append('tags', t));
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
    if (ok) toast(`Uploaded ${ok} file${ok === 1 ? '' : 's'}.`);
    setFiles([]);
    setInputKey((k) => k + 1);
    if (ok) onDone();
  }

  return (
    <form className="box media-upload" onSubmit={upload}>
      <div className="row">
        <input key={inputKey} type="file" multiple onChange={(e) => setFiles([...e.target.files])} style={{ width: 'auto' }} />
        <div style={{ flex: 1, minWidth: '12rem' }}>
          <TagsInput value={tags} onChange={setTags} placeholder="Tags for the uploaded files (comma separated)" />
        </div>
        <button type="submit" disabled={!files.length || busy}>{busy ? 'Uploading' : `Upload${files.length ? ` ${files.length}` : ''}`}</button>
      </div>
      {error ? <pre className="error small">{error}</pre> : null}
    </form>
  );
}

function MediaItem({ m, picking, selected, onPick, onOpen, onDelete, canManage }) {
  const toast = useToast();
  const thumb = m.thumb_url ? <img src={m.thumb_url} alt={m.filename} loading="lazy" /> : <span>{fileExt(m.filename)}</span>;
  return (
    <div
      className={`item${picking ? ' pick' : ''}${selected ? ' selected' : ''}`}
      onClick={picking ? () => onPick(m) : undefined}
      onKeyDown={picking ? (e) => (e.key === 'Enter' || e.key === ' ') && onPick(m) : undefined}
      role={picking ? 'button' : undefined}
      tabIndex={picking ? 0 : undefined}
      title={m.filename}
    >
      {picking ? <span className="thumb">{thumb}</span> : (
        <a className="thumb" href={m.url} onClick={(e) => { e.preventDefault(); onOpen(m); }}>{thumb}</a>
      )}
      <strong>{m.filename}</strong>
      <span className="muted">{formatDate(m.created_at)}</span>
      {m.tags?.length ? <span className="tags">{m.tags.map((t) => <span key={t} className="tag">#{t}</span>)}</span> : null}
      {!picking ? (
        <span className="actions">
          <button type="button" className="secondary small" onClick={() => copyText(m.url, toast)}>Copy URL</button>
          {canManage ? <button type="button" className="secondary small" onClick={() => onOpen(m)}>Edit</button> : null}
          {canManage ? <button type="button" className="danger small" onClick={() => onDelete(m)}>Delete</button> : null}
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
      toast(`Updated ${media.filename}.`);
      onSaved();
    }
  }

  return (
    <Modal title={media.filename} onClose={onClose}>
      <a href={media.url} target="_blank" rel="noopener noreferrer">
        {isImage(media) ? <img className="media-preview-img" src={media.url} alt={media.filename} /> : <span className="stat">{fileExt(media.filename)}</span>}
      </a>
      <p className="small muted">
        {media.content_type}
        {media.meta?.width ? ` · ${media.meta.width} × ${media.meta.height}px` : ''}
        {' · '}
        {formatDate(media.created_at)}
      </p>
      <Field label="URL">
        <input readOnly value={media.url} onFocus={(e) => e.target.select()} />
      </Field>
      <form onSubmit={save}>
        <Field label="Tags">
          <TagsInput value={tags} onChange={setTags} disabled={!canManage} />
        </Field>
        <Notice error={action.error} />
        <div className="row end">
          <button type="button" className="secondary" onClick={() => copyText(media.url, toast)}>Copy URL</button>
          {canManage ? <button type="submit" disabled={!changed || action.busy}>Save tags</button> : null}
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
    if (!confirmAction(`Delete ${m.filename}? Campaigns that use it will lose the file.`)) return;
    try {
      await api(`/api/media/${m.id}`, { method: 'DELETE' });
      toast(`Deleted ${m.filename}.`);
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <>
      <div className="toolbar">
        <form className="row" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(search.trim()); }}>
          <input placeholder="Search files" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="submit" className="secondary">Search</button>
          {query ? <button type="button" className="link" onClick={() => { setSearch(''); setQuery(''); setPage(1); }}>Clear</button> : null}
        </form>
        <span className="spacer" />
        {config?.media_provider ? <span className="muted small">Storage: {config.media_provider}</span> : null}
        {canManage ? <button type="button" className="secondary" onClick={() => setShowUpload((v) => !v)}>{showUpload ? 'Hide upload' : 'Upload'}</button> : null}
      </div>
      {canManage && showUpload ? <Upload onDone={() => { setPage(1); reload(); }} /> : null}
      <div className="media-layout">
        <nav className="media-tags-nav" aria-label="Tags">
          <button type="button" className={`link${!tag ? ' active' : ''}`} onClick={() => { setTag(''); setPage(1); }}>All</button>
          {asRows(tags.data).map((t) => (
            <button key={t.tag} type="button" className={`link${tag === t.tag ? ' active' : ''}`} onClick={() => { setTag(t.tag); setPage(1); }}>
              #{t.tag} <span className="muted">({t.count})</span>
            </button>
          ))}
        </nav>
        <div>
          <Loading state={state} />
          {state.data && !rows.length ? <p className="muted">No files.</p> : null}
          <div className="media-grid">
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
      <PageHead title="Media" />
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
    <Modal title={multiple ? 'Select media' : 'Select a file'} onClose={onClose} wide>
      <Gallery picking selectedIds={ids} onPick={pick} />
      {multiple ? (
        <div className="picker-foot">
          <span className="muted">{chosen.length} selected.</span>
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button type="button" disabled={!chosen.length} onClick={() => onPick(chosen)}>Add selected</button>
        </div>
      ) : null}
    </Modal>
  );
}
