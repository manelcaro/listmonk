import { Link, Route, Routes } from 'react-router-dom';
import {
  Analytics, Bounces, CampaignDetail, Campaigns, Dashboard,
  Forms, ImportPage, ListAnalytics, ListDetail, Lists, Logs,
  Maintenance, Media, Profile, Roles, Settings,
  SubscriberDetail, Subscribers, Templates, Users,
} from './pages.jsx';
import { Forgot, Login, Reset, TwoFactor, VerifyEmail } from './auth/Auth.jsx';
import Home from './public/Home.jsx';
import SubscribeForm from './public/SubscribeForm.jsx';
import Subscription from './public/Subscription.jsx';
import OptIn from './public/OptIn.jsx';
import { ArchiveItem, ArchiveLatest, ArchiveList } from './public/Archive.jsx';
import PublicLayout from './public/Layout.jsx';
import { useAdminAppearance } from './appearance.js';

function Admin({ children }) {
  useAdminAppearance(true);
  return (
    <div className="shell">
      <nav>
        <strong>listmonk</strong>
        <Link to="/admin">Dashboard</Link>
        <Link to="/admin/lists">Lists</Link>
        <Link to="/admin/lists/analytics">List analytics</Link>
        <Link to="/admin/lists/forms">Forms</Link>
        <Link to="/admin/campaigns">Campaigns</Link>
        <Link to="/admin/campaigns/analytics">Campaign analytics</Link>
        <Link to="/admin/campaigns/media">Media</Link>
        <Link to="/admin/templates">Templates</Link>
        <Link to="/admin/subscribers">Subscribers</Link>
        <Link to="/admin/subscribers/import">Import</Link>
        <Link to="/admin/subscribers/bounces">Bounces</Link>
        <Link to="/admin/users">Users</Link>
        <Link to="/admin/users/roles">Roles</Link>
        <Link to="/admin/user/profile">Profile</Link>
        <Link to="/admin/settings">Settings</Link>
        <Link to="/admin/settings/logs">Logs</Link>
        <Link to="/admin/settings/maintenance">Maintenance</Link>
      </nav>
      <main>{children}</main>
    </div>
  );
}

function NotFound() {
  return (
    <PublicLayout>
      <h1>404 - Not found</h1>
      <p>The page does not exist.</p>
    </PublicLayout>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/subscription/form" element={<SubscribeForm />} />
      <Route path="/subscription/optin/:subUUID" element={<OptIn />} />
      <Route path="/subscription/:campUUID/:subUUID" element={<Subscription />} />
      <Route path="/archive" element={<ArchiveList />} />
      <Route path="/archive/latest" element={<ArchiveLatest />} />
      <Route path="/archive/list/:listUUID" element={<ArchiveList />} />
      <Route path="/archive/:id" element={<ArchiveItem />} />
      <Route path="/admin/login" element={<Login />} />
      <Route path="/admin/login/twofa" element={<TwoFactor />} />
      <Route path="/admin/forgot" element={<Forgot />} />
      <Route path="/admin/reset" element={<Reset />} />
      <Route path="/admin/verify-email" element={<VerifyEmail />} />
      <Route path="/admin" element={<Admin><Dashboard /></Admin>} />
      <Route path="/admin/lists" element={<Admin><Lists /></Admin>} />
      <Route path="/admin/lists/new" element={<Admin><Lists /></Admin>} />
      <Route path="/admin/lists/analytics" element={<Admin><ListAnalytics /></Admin>} />
      <Route path="/admin/lists/forms" element={<Admin><Forms /></Admin>} />
      <Route path="/admin/lists/:id" element={<Admin><ListDetail /></Admin>} />
      <Route path="/admin/campaigns" element={<Admin><Campaigns /></Admin>} />
      <Route path="/admin/campaigns/new" element={<Admin><Campaigns /></Admin>} />
      <Route path="/admin/campaigns/analytics" element={<Admin><Analytics /></Admin>} />
      <Route path="/admin/campaigns/media" element={<Admin><Media /></Admin>} />
      <Route path="/admin/campaigns/:id" element={<Admin><CampaignDetail /></Admin>} />
      <Route path="/admin/templates" element={<Admin><Templates /></Admin>} />
      <Route path="/admin/subscribers" element={<Admin><Subscribers /></Admin>} />
      <Route path="/admin/subscribers/import" element={<Admin><ImportPage /></Admin>} />
      <Route path="/admin/subscribers/bounces" element={<Admin><Bounces /></Admin>} />
      <Route path="/admin/subscribers/:id" element={<Admin><SubscriberDetail /></Admin>} />
      <Route path="/admin/users" element={<Admin><Users /></Admin>} />
      <Route path="/admin/users/roles" element={<Admin><Roles /></Admin>} />
      <Route path="/admin/user/profile" element={<Admin><Profile /></Admin>} />
      <Route path="/admin/settings" element={<Admin><Settings /></Admin>} />
      <Route path="/admin/settings/logs" element={<Admin><Logs /></Admin>} />
      <Route path="/admin/settings/maintenance" element={<Admin><Maintenance /></Admin>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
