import { Link } from 'react-router-dom';
import { usePublicAppearance } from '../appearance.js';

export default function PublicLayout({ children, wide }) {
  usePublicAppearance();
  return (
    <div className="public">
      <header className="public-header">
        <Link to="/"><img src="/public/static/logo.svg" alt="listmonk" className="logo" /></Link>
      </header>
      <main className={`card${wide ? ' wide' : ''}`}>{children}</main>
      <footer className="public-footer muted">
        Powered by <a href="https://listmonk.app" target="_blank" rel="noreferrer">listmonk</a>
      </footer>
    </div>
  );
}

// Shows the title and message that Go returns for a completed public action.
export function Outcome({ data }) {
  return (
    <section>
      <h1>{data.title || 'Done'}</h1>
      <p>{data.message}</p>
    </section>
  );
}
