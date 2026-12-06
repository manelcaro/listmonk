import { Link } from 'react-router-dom';
import PublicLayout from './Layout.jsx';

export default function Home() {
  return (
    <PublicLayout>
      <h1>listmonk</h1>
      <p>Self-hosted newsletter and mailing list manager.</p>
      <ul className="plain">
        <li><Link to="/subscription/form">Subscribe to a mailing list</Link></li>
        <li><Link to="/archive">Campaign archive</Link></li>
        <li><Link to="/admin">Admin</Link></li>
      </ul>
    </PublicLayout>
  );
}
