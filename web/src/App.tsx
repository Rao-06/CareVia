import { RouterProvider } from 'react-router/dom';

import { AppErrorBoundary, ToastProvider } from '@/components/feedback';
import { AdminSessionProvider } from '@/features/auth/admin-session';
import { router } from '@/routes/router';

/** Root component: error boundary, toasts and the admin session around the router. */
export function App() {
  return (
    <AppErrorBoundary>
      <ToastProvider>
        <AdminSessionProvider>
          <RouterProvider router={router} />
        </AdminSessionProvider>
      </ToastProvider>
    </AppErrorBoundary>
  );
}
