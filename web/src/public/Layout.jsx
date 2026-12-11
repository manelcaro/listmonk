import { Link } from 'react-router-dom';
import { DEFAULT_LOGO, siteInfo, usePublicAppearance } from '../appearance.js';
import { t } from '../i18n.js';

export default function PublicLayout({ children, wide }) {
  usePublicAppearance();
  const site = siteInfo();
  return (
    <div className={`mx-auto px-4 py-6 ${wide ? 'max-w-5xl' : 'max-w-[680px]'}`}>
      <header className="mb-4 text-center">
        <Link to="/"><img src={site.logo_url || DEFAULT_LOGO} alt={site.site_name || 'listmonk'} className="mx-auto max-h-12 max-w-full" /></Link>
      </header>
      <main className="rounded-md border border-border bg-card p-6">{children}</main>
      {site.show_powered_by !== false && (
        <footer className="mt-6 text-center text-sm text-muted-foreground">
          {t('public.poweredBy')} <a href="https://listmonk.app" target="_blank" rel="noreferrer">listmonk</a>
        </footer>
      )}
    </div>
  );
}

// Shows the title and message that Go returns for a completed public action.
export function Outcome({ data }) {
  return (
    <section>
      <h1>{data.title || t('globals.messages.done')}</h1>
      <p>{data.message}</p>
    </section>
  );
}
