import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PageSpinner } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';

interface LocationState {
  from?: { pathname: string; search?: string };
}

/**
 * Wraps routes that need a signed-in user. This is a convenience for the UI only: the server enforces
 * authentication on every protected endpoint, so bypassing this component exposes no data.
 */
export function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageSpinner label="Restoring your session" />;
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: { pathname: location.pathname, search: location.search } } satisfies LocationState} />;
  }
  return <Outlet />;
}

/** Wraps routes meant for signed-out visitors (sign in, register); signed-in users go to the app. */
export function GuestRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageSpinner label="Restoring your session" />;
  if (status === 'authenticated') {
    const from = (location.state as LocationState | null)?.from;
    const target = from?.pathname && from.pathname.startsWith('/') && !from.pathname.startsWith('//') ? `${from.pathname}${from.search ?? ''}` : '/home';
    return <Navigate to={target} replace />;
  }
  return <Outlet />;
}
