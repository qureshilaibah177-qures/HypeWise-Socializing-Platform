import type { CookieOptions, Request, Response } from 'express';
import type { AuthConfig } from '../config/authConfig.js';

type CookieSettings = AuthConfig['cookie'];

function baseOptions(settings: CookieSettings): CookieOptions {
  return {
    httpOnly: true,
    secure: settings.secure,
    sameSite: settings.sameSite,
    path: settings.path,
    ...(settings.domain ? { domain: settings.domain } : {}),
  };
}

export function readRefreshCookie(req: Request, settings: CookieSettings): string | undefined {
  const value: unknown = req.cookies?.[settings.name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Persistent sign-ins get an expiry; browser-session sign-ins get a session cookie (no expiry). */
export function setRefreshCookie(
  res: Response,
  settings: CookieSettings,
  token: string,
  options: { persistent: boolean; expiresAt: Date },
): void {
  res.cookie(settings.name, token, { ...baseOptions(settings), ...(options.persistent ? { expires: options.expiresAt } : {}) });
}

export function clearRefreshCookie(res: Response, settings: CookieSettings): void {
  res.clearCookie(settings.name, baseOptions(settings));
}
