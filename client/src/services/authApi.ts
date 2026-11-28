import type { AuthSession, AuthUser, LoginPayload, RegisterPayload } from '@/types/auth';
import { api } from './api';

/*
 * Authentication endpoints. They run with `skipAuth`: credentials and the refresh cookie are what
 * authorise them, not the Bearer token, and a 401 here means "wrong credentials", not "expired token".
 */
export const authApi = {
  register: (payload: RegisterPayload, signal?: AbortSignal) => api.post<AuthSession>('/auth/register', payload, signal, { skipAuth: true }),
  login: (payload: LoginPayload, signal?: AbortSignal) => api.post<AuthSession>('/auth/login', payload, signal, { skipAuth: true }),
  logout: () => api.post<void>('/auth/logout', undefined, undefined, { skipAuth: true }),
  /** Uses the normal client, so an expired access token is refreshed and the call replayed. */
  me: async (signal?: AbortSignal): Promise<AuthUser> => {
    const result = await api.get<{ user: AuthUser }>('/auth/me', signal);
    return result.user;
  },
};
