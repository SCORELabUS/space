import FavoritesProvider from '@/contexts/FavoritesProvider';
import { BrowserRouter, Route, Routes, Navigate, useLocation } from 'react-router';
import SphereAuthPage from '../pages/sphere-auth';
import MainPage from '../pages/main';
import LoggedLayout from '@/layouts/logged-view';
import RegisterPage from '@/pages/register';
import NotFoundPage from '@/pages/not-found';
import useAuth from '@/hooks/useAuth';
import { lazy, type ReactNode } from 'react';

const Activity = lazy(() => import('@/pages/operations/Activity'));
const Playground = lazy(() => import('@/pages/operations/Playground'));
const MembersPage = lazy(() => import('@/pages/members'));
const ApiKeysPage = lazy(() => import('@/pages/api-keys'));
const ServicesPage = lazy(() => import('@/pages/services'));
const ServiceDetailPage = lazy(() => import('@/pages/services/ServiceDetailPage'));
const SettingsPage = lazy(() => import('@/pages/settings'));
const ContractsDashboard = lazy(() => import('@/pages/contracts/ContractsDashboard'));
const ContractDetailPage = lazy(() => import('@/pages/contracts/ContractDetailPage'));
const InstanceMonitoringPage = lazy(() => import('@/pages/instance-monitoring'));
const OrganizationSettingsPage = lazy(() => import('@/pages/organization-settings'));
const UsersPage = lazy(() => import('@/pages/users'));
const OrganizationsPage = lazy(() => import('@/pages/organizations'));

function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) {
    return <Navigate to={`/`} state={{ from: location }} replace />;
  }
  return <>{children}</>;
}

function RequireRole({ children, allowedRoles }: { children: ReactNode; allowedRoles: string[] }) {
  const { user } = useAuth();
  const userRole = user?.role?.trim().toUpperCase();

  if (!allowedRoles.map(r => r.toUpperCase()).includes(userRole)) {
    return <NotFoundPage />;
  }

  return <>{children}</>;
}

export function SpaceRouter() {
  const { config, isAuthenticated, user } = useAuth();
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route
          path="/auth/sphere"
          element={config.provider === 'local' ? <SphereAuthPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/register"
          element={config.provider === 'local' ? <RegisterPage /> : <Navigate to="/" replace />}
        />
        {!isAuthenticated && <Route path="/" element={<MainPage />} />}
        <Route
          element={
            <RequireAuth>
              <FavoritesProvider key={user?.username}>
                <LoggedLayout />
              </FavoritesProvider>
            </RequireAuth>
          }
        >
          {isAuthenticated && <Route index element={<MainPage />} />}
          <Route path="/activity" element={<Activity />} />
          <Route path="/playground" element={<Playground />} />
          <Route path="/contracts/dashboard" element={<ContractsDashboard />} />
          <Route path="/contracts/:userId" element={<ContractDetailPage />} />
          <Route path="/members" element={<MembersPage />} />
          <Route path="/api-keys" element={<ApiKeysPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/services/:name" element={<ServiceDetailPage />} />
          <Route path="/organizations/:orgId">
            <Route index element={<MainPage />} />
            <Route path="activity" element={<Activity />} />
            <Route path="playground" element={<Playground />} />
            <Route path="contracts/dashboard" element={<ContractsDashboard />} />
            <Route path="contracts/:userId" element={<ContractDetailPage />} />
            <Route path="organization-settings" element={<OrganizationSettingsPage />} />
            <Route path="members" element={<MembersPage />} />
            <Route path="api-keys" element={<ApiKeysPage />} />
            <Route path="services" element={<ServicesPage />} />
            <Route path="services/:name" element={<ServiceDetailPage />} />
          </Route>
          <Route
            path="/instance-monitoring"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <InstanceMonitoringPage />
              </RequireRole>
            }
          />
          <Route
            path="/users"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <UsersPage />
              </RequireRole>
            }
          />
          <Route
            path="/organizations"
            element={
              <RequireRole allowedRoles={['ADMIN']}>
                <OrganizationsPage />
              </RequireRole>
            }
          />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/organization-settings" element={<OrganizationSettingsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
