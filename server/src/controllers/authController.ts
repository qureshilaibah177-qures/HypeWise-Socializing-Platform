import type { Request, Response } from 'express';
import type { AuthConfig } from '../config/authConfig.js';
import type { AuthService, AuthSessionResult } from '../services/authService.js';
import type { AuthSessionBody } from '../types/auth.js';
import { AppError } from '../utils/errors.js';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from '../utils/refreshCookie.js';
import type { LoginBody, RegisterBody } from '../validators/authValidators.js';

type AsyncHandler = (req: Request, res: Response) => Promise<void>;

function sessionBody(result: AuthSessionResult): AuthSessionBody {
  // The refresh token is deliberately absent: it only ever travels in the HttpOnly cookie.
  return { user: result.user, accessToken: result.accessToken, expiresIn: result.expiresIn };
}

export function createAuthController(auth: AuthService, config: AuthConfig) {
  const sendSession = (res: Response, status: number, result: AuthSessionResult): void => {
    setRefreshCookie(res, config.cookie, result.refreshToken, { persistent: result.persistent, expiresAt: result.refreshExpiresAt });
    res.status(status).json({ data: sessionBody(result) });
  };

  const register: AsyncHandler = async (req, res) => {
    sendSession(res, 201, await auth.register(req.body as RegisterBody));
  };

  const login: AsyncHandler = async (req, res) => {
    sendSession(res, 200, await auth.login(req.body as LoginBody));
  };

  const refresh: AsyncHandler = async (req, res) => {
    try {
      sendSession(res, 200, await auth.refresh(readRefreshCookie(req, config.cookie)));
    } catch (error) {
      // Only a definitive 401 ends the session; a 409 race must leave the (already rotated) cookie alone.
      if (error instanceof AppError && error.status === 401) clearRefreshCookie(res, config.cookie);
      throw error;
    }
  };

  const logout: AsyncHandler = async (req, res) => {
    await auth.logout(readRefreshCookie(req, config.cookie));
    clearRefreshCookie(res, config.cookie);
    res.status(204).end();
  };

  const me: AsyncHandler = async (req, res) => {
    if (!req.auth) throw AppError.unauthenticated();
    res.json({ data: { user: await auth.getCurrentUser(req.auth.userId) } });
  };

  return { register, login, refresh, logout, me };
}
