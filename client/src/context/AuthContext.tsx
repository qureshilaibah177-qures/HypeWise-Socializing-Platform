import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { refreshSession } from '@/services/api';
import { authApi } from '@/services/authApi';
import { hasSessionHint, onSessionExpired, onSessionRefreshed, setAccessToken, setSessionHint } from '@/services/session';
import { toast } from '@/store/toastStore';
import type { AuthSession, AuthUser, LoginPayload, RegisterPayload } from '@/types/auth';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // Without a previous sign-in there is nothing to restore, so skip the loading state entirely.
  const [state, setState] = useState<AuthState>(() => ({ status: hasSessionHint() ? 'loading' : 'unauthenticated', user: null }));

  // Restore the session at startup. refreshSession() is single-flight, so React StrictMode's second
  // effect run joins the same request instead of spending the (rotating) refresh token twice.
  useEffect(() => {
    if (!hasSessionHint()) return;
    let cancelled = false;
    refreshSession().then(
      (session) => {
        if (!cancelled) setState({ status: 'authenticated', user: session.user });
      },
      () => {
        // A 401 has already cleared the hint; a network error keeps it so a later load can try again.
        if (!cancelled) setState({ status: 'unauthenticated', user: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const offExpired = onSessionExpired(() => {
      setState((current) => {
        if (current.status === 'authenticated') {
          toast.info('You have been signed out', { description: 'Your session ended. Please sign in again.' });
        }
        return { status: 'unauthenticated', user: null };
      });
      queryClient.clear();
    });
    const offRefreshed = onSessionRefreshed((user) => setState({ status: 'authenticated', user }));
    return () => {
      offExpired();
      offRefreshed();
    };
  }, [queryClient]);

  const accept = useCallback((session: AuthSession): AuthUser => {
    setAccessToken(session.accessToken);
    setSessionHint(true);
    setState({ status: 'authenticated', user: session.user });
    return session.user;
  }, []);

  const login = useCallback(async (payload: LoginPayload) => accept(await authApi.login(payload)), [accept]);
  const register = useCallback(async (payload: RegisterPayload) => accept(await authApi.register(payload)), [accept]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Signing out locally must not depend on the network; the server session also expires on its own.
    }
    setAccessToken(null);
    setSessionHint(false);
    queryClient.clear();
    setState({ status: 'unauthenticated', user: null });
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({ status: state.status, user: state.user, login, register, logout }),
    [state, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
