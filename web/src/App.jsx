import { Navigate, Route, Routes } from 'react-router-dom';
import Home from './public/Home.jsx';
import SubscribeForm from './public/SubscribeForm.jsx';
import Subscription from './public/Subscription.jsx';
import OptIn from './public/OptIn.jsx';
import { ArchiveItem, ArchiveLatest, ArchiveList } from './public/Archive.jsx';
import PublicLayout from './public/Layout.jsx';
import { Forgot, Login, Reset, TwoFactor, VerifyEmail } from './auth/Auth.jsx';
import AdminLayout from './admin/Layout.jsx';
import { Dashboard } from './admin/Dashboard.jsx';
import { ListForms, ListView, Lists } from './admin/Lists.jsx';
import { CampaignAnalytics, ListAnalytics } from './admin/Analytics.jsx';
import { Campaign, CampaignNew, Campaigns } from './admin/Campaigns.jsx';
import { TemplateEdit, Templates } from './admin/Templates.jsx';
import { Media } from './admin/Media.jsx';
import { Subscriber, Subscribers } from './admin/Subscribers.jsx';
import { Import } from './admin/Import.jsx';
import { Bounces } from './admin/Bounces.jsx';
import { Users } from './admin/Users.jsx';
import { ListRoles, UserRoles } from './admin/Roles.jsx';
import { Settings } from './admin/Settings.jsx';
import { Logs } from './admin/Logs.jsx';
import { Maintenance } from './admin/Maintenance.jsx';
import { PageHead } from './ui.jsx';
import { t } from './i18n.js';

function NotFound() {
  return (
    <PublicLayout>
      <h1>404 - {t('globals.terms.notFound')}</h1>
      <p>{t('public.pageNotFound')}</p>
    </PublicLayout>
  );
}

function AdminNotFound() {
  return (
    <>
      <PageHead title={t('globals.terms.notFound')} />
      <p>{t('public.pageNotFound')}</p>
    </>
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

      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="lists" element={<Lists />} />
        <Route path="lists/new" element={<Navigate to="/admin/lists" replace />} />
        <Route path="lists/forms" element={<ListForms />} />
        <Route path="lists/analytics" element={<ListAnalytics />} />
        <Route path="lists/:id" element={<ListView />} />
        <Route path="lists/:id/edit" element={<Navigate to="/admin/lists" replace />} />

        <Route path="campaigns" element={<Campaigns />} />
        <Route path="campaigns/new" element={<CampaignNew />} />
        <Route path="campaigns/media" element={<Media />} />
        <Route path="campaigns/analytics" element={<CampaignAnalytics />} />
        <Route path="campaigns/:id" element={<Campaign />} />
        <Route path="campaigns/:id/:tab" element={<Campaign />} />

        <Route path="templates" element={<Templates />} />
        <Route path="templates/new" element={<TemplateEdit />} />
        <Route path="templates/:id" element={<TemplateEdit />} />

        <Route path="subscribers" element={<Subscribers />} />
        <Route path="subscribers/lists/:listID" element={<Subscribers />} />
        <Route path="subscribers/import" element={<Import />} />
        <Route path="subscribers/bounces" element={<Bounces />} />
        <Route path="subscribers/new" element={<Navigate to="/admin/subscribers" replace />} />
        <Route path="subscribers/:id" element={<Subscriber />} />
        <Route path="subscribers/:id/:tab" element={<Subscriber />} />

        <Route path="users" element={<Users />} />
        <Route path="users/new" element={<Navigate to="/admin/users" replace />} />
        <Route path="users/roles" element={<UserRoles />} />
        <Route path="users/roles/new" element={<Navigate to="/admin/users/roles" replace />} />
        <Route path="users/roles/lists" element={<ListRoles />} />
        <Route path="users/roles/lists/new" element={<Navigate to="/admin/users/roles/lists" replace />} />
        <Route path="users/roles/lists/:id" element={<Navigate to="/admin/users/roles/lists" replace />} />
        <Route path="users/roles/:id" element={<Navigate to="/admin/users/roles" replace />} />
        <Route path="users/:id" element={<Navigate to="/admin/users" replace />} />
        <Route path="user/profile" element={<Navigate to="/admin" replace state={{ openProfile: true }} />} />

        <Route path="settings" element={<Settings />} />
        <Route path="settings/:tab" element={<Settings />} />
        <Route path="settings/logs" element={<Logs />} />
        <Route path="settings/maintenance" element={<Maintenance />} />
        <Route path="*" element={<AdminNotFound />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
