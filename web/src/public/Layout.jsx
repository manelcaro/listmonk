import { Link } from 'react-router-dom';
import { DEFAULT_LOGO, siteInfo, usePublicAppearance } from '../appearance.js';
import { t } from '../i18n.js';

export default function PublicLayout({ children, wide }) {
  usePublicAppearance();
  const site = siteInfo();
  return (
    <div className="public">
      <header className="public-header">
        <Link to="/"><img src={site.logo_url || DEFAULT_LOGO} alt={site.site_name || 'listmonk'} className="logo" /></Link>
      </header>
      <main className={`card${wide ? ' wide' : ''}`}>{children}</main>
      {site.show_powered_by !== false && (
        <footer className="public-footer muted">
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
