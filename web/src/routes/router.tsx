import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';

import { handleFor, NAV_ITEMS, type RouteHandle } from '@/config/navigation';
import { RedirectIfSignedIn, RequireAdmin } from '@/features/auth/guards';
import { LoadingState } from '@/components/feedback';
import { AdminLayout } from '@/layouts/admin-layout';
import { ForgotPasswordPage } from '@/pages/auth/forgot-password-page';
import { LoginPage } from '@/pages/auth/login-page';
import { ComingSoonPage } from '@/pages/coming-soon-page';
import { NotFoundPage } from '@/pages/errors/not-found-page';
import { RouteErrorPage } from '@/pages/errors/route-error-page';

/**
 * Pages load on demand (Module 15): the sign-in page doesn't download the
 * charts, and each page's code arrives when it is first opened.
 */
const AuditLogPage = lazy(() => import('@/pages/audit/audit-log-page').then((m) => ({ default: m.AuditLogPage })));
const AnalyticsPage = lazy(() => import('@/pages/analytics/analytics-page').then((m) => ({ default: m.AnalyticsPage })));
const CaregiversPage = lazy(() => import('@/pages/caregivers/caregivers-page').then((m) => ({ default: m.CaregiversPage })));
const DashboardPage = lazy(() => import('@/pages/dashboard/dashboard-page').then((m) => ({ default: m.DashboardPage })));
const PaymentRequestsPage = lazy(() => import('@/pages/payment-requests/payment-requests-page').then((m) => ({ default: m.PaymentRequestsPage })));
const PlansPage = lazy(() => import('@/pages/plans/plans-page').then((m) => ({ default: m.PlansPage })));
const ReportPage = lazy(() => import('@/pages/reports/report-page').then((m) => ({ default: m.ReportPage })));
const SalesPage = lazy(() => import('@/pages/sales/sales-page').then((m) => ({ default: m.SalesPage })));
const SettingsPage = lazy(() => import('@/pages/settings/settings-page').then((m) => ({ default: m.SettingsPage })));
const SubscriptionsPage = lazy(() => import('@/pages/subscriptions/subscriptions-page').then((m) => ({ default: m.SubscriptionsPage })));
const UserDetailsPage = lazy(() => import('@/pages/users/user-details-page').then((m) => ({ default: m.UserDetailsPage })));
const UsersPage = lazy(() => import('@/pages/users/users-page').then((m) => ({ default: m.UsersPage })));

const page = (element: ReactNode) => <Suspense fallback={<LoadingState label="Loading the page…" />}>{element}</Suspense>;

/**
 * Built pages, by path. Every other sidebar item shows ComingSoonPage until
 * its module replaces it here.
 */
const BUILT: Record<string, () => React.ReactElement> = {
  '/': () => <DashboardPage />,
  // `key` gives each list its own state when switching between them.
  '/users': () => <UsersPage key="all" />,
  '/users/basic': () => <UsersPage key="basic" fixedPlan="basic" />,
  '/users/premium': () => <UsersPage key="premium" fixedPlan="premium" />,
  '/plans': () => <PlansPage />,
  '/payment-requests': () => <PaymentRequestsPage />,
  '/subscriptions': () => <SubscriptionsPage />,
  '/sales': () => <SalesPage />,
  '/caregivers': () => <CaregiversPage />,
  '/analytics': () => <AnalyticsPage />,
  // `key` resets the page (and its grouping choice) when switching reports.
  '/reports/users': () => <ReportPage key="users" kind="users" />,
  '/reports/subscriptions': () => <ReportPage key="subscriptions" kind="subscriptions" />,
  '/reports/sales': () => <ReportPage key="sales" kind="sales" />,
  '/reports/caregivers': () => <ReportPage key="caregivers" kind="caregivers" />,
  '/reports/platform': () => <ReportPage key="platform" kind="platform" />,
  '/audit-log': () => <AuditLogPage />,
  '/settings': () => <SettingsPage />,
};

/** Pages reached from another page rather than the sidebar. */
const detailRoutes: RouteObject[] = [
  {
    path: 'users/:id',
    handle: { title: 'User details', crumbs: [{ label: 'Home', to: '/' }, { label: 'User management' }, { label: 'All users', to: '/users' }] } satisfies RouteHandle,
    element: page(<UserDetailsPage />),
  },
];

const pageRoutes: RouteObject[] = NAV_ITEMS.map((item) => {
  const Built = BUILT[item.path];
  const route = { handle: handleFor(item), element: Built ? page(<Built />) : <ComingSoonPage item={item} /> };
  return item.path === '/' ? { index: true, ...route } : { path: item.path.slice(1), ...route };
});

const notFoundHandle: RouteHandle = { title: 'Page not found', crumbs: [] };

/**
 * - /login is the only public page.
 * - Everything else is inside AdminLayout, behind RequireAdmin. That guard
 *   only decides what to show: the backend checks the admin session on
 *   every admin API request.
 */
export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorPage />,
    children: [
      {
        path: '/login',
        handle: { title: 'Sign in', crumbs: [] } satisfies RouteHandle,
        element: (
          <RedirectIfSignedIn>
            <LoginPage />
          </RedirectIfSignedIn>
        ),
      },
      {
        path: '/forgot-password',
        handle: { title: 'Reset password', crumbs: [] } satisfies RouteHandle,
        element: (
          <RedirectIfSignedIn>
            <ForgotPasswordPage />
          </RedirectIfSignedIn>
        ),
      },
      // Design-system gallery (Module 2): development builds only, never shipped.
      ...(import.meta.env.DEV
        ? [{ path: '/design-system', lazy: async () => ({ Component: (await import('@/pages/setup/design-system-page')).DesignSystemPage }) }]
        : []),
      {
        path: '/',
        element: (
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        ),
        children: [...pageRoutes, ...detailRoutes, { path: '*', handle: notFoundHandle, element: <NotFoundPage /> }],
      },
    ],
  },
]);
