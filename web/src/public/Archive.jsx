import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { qs } from '../api.js';
import { t } from '../i18n.js';
import { HtmlFrame, Pager, formatDate, useLoad } from '../ui.jsx';
import PublicLayout from './Layout.jsx';

const PER_PAGE = 20;

// Archive URLs from Go are absolute. The SPA route is the same path on this origin.
function archivePath(row) {
  try {
    return new URL(row.url).pathname;
  } catch {
    return `/archive/${row.uuid}`;
  }
}

export function ArchiveList() {
  const { listUUID } = useParams();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page')) || 1;
  const base = listUUID ? `/api/public/archive/list/${listUUID}` : '/api/public/archive';
  const state = useLoad(`${base}${qs({ page, per_page: PER_PAGE })}`);
  const rows = state.data?.results || [];
  const feed = listUUID ? `/archive/list/${listUUID}.xml` : '/archive.xml';

  return (
    <PublicLayout>
      <h1>{t('public.archiveTitle')}</h1>
      <p className="text-right"><a href={feed}><img src="/public/static/rss.svg" alt="" className="inline-block h-3.5 w-3.5 align-middle" /> {t('public.rssFeed')}</a></p>
      {state.loading ? <p className="text-muted-foreground">{t('globals.messages.loading')}</p> : null}
      {state.error ? <p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{state.error}</p> : null}
      {state.data && !rows.length ? <p className="text-muted-foreground">{t('public.archiveEmpty')}</p> : null}
      <ul className="m-0 list-none p-0">
        {rows.map((row) => (
          <li key={row.uuid}>
            <Link to={archivePath(row)}>{row.subject}</Link>
            <br />
            <span className="text-muted-foreground text-sm">{formatDate(row.send_at || row.created_at)}</span>
          </li>
        ))}
      </ul>
      <Pager
        page={state.data?.page || page}
        perPage={state.data?.per_page || PER_PAGE}
        total={state.data?.total || 0}
        onPage={(p) => setParams({ page: String(p) })}
      />
    </PublicLayout>
  );
}

function ArchiveMessage({ path }) {
  const state = useLoad(path);
  const subject = state.data?.subject;
  useEffect(() => {
    if (subject) document.title = subject;
  }, [subject]);
  if (state.loading) return <PublicLayout><p className="text-muted-foreground">{t('globals.messages.loading')}</p></PublicLayout>;
  if (state.error) return <PublicLayout><p className="border-l-4 border-primary bg-accent px-3 py-2 border-destructive bg-red-50 text-destructive">{state.error}</p></PublicLayout>;
  return (
    <div className="fixed inset-0 bg-white">
      <HtmlFrame html={state.data?.html || ''} title={subject || t('globals.terms.campaign')} className="h-[70vh] w-full border border-border bg-white h-full border-0" />
    </div>
  );
}

export function ArchiveItem() {
  const { id } = useParams();
  return <ArchiveMessage path={`/api/public/archive/${encodeURIComponent(id)}`} />;
}

export function ArchiveLatest() {
  return <ArchiveMessage path="/api/public/archive/latest" />;
}
