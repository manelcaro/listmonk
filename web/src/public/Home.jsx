import { Link } from 'react-router-dom';
import { t } from '../i18n.js';
import PublicLayout from './Layout.jsx';

export default function Home() {
  return (
    <PublicLayout>
      <h1>listmonk</h1>
      <ul className="m-0 list-none p-0">
        <li><Link to="/subscription/form">{t('globals.buttons.subscribe')}</Link></li>
        <li><Link to="/archive">{t('public.archiveTitle')}</Link></li>
        <li><Link to="/admin">{t('globals.buttons.login')}</Link></li>
      </ul>
    </PublicLayout>
  );
}
