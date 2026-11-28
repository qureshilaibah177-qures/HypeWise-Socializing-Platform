import { pino, type DestinationStream, type Logger } from 'pino';

/**
 * Paths whose values are replaced with "[redacted]" if they ever appear in a logged object.
 * Covers credentials, password hashes, access/refresh tokens, refresh-token hashes and cookies.
 * This is a safety net: auth code also never logs request bodies, tokens or hashes in the first place.
 */
export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'res.headers["set-cookie"]',
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'token',
  '*.token',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'tokenHash',
  '*.tokenHash',
  'cookie',
  '*.cookie',
  'authorization',
  '*.authorization',
];

/** Structured logger with credential redaction. Never log request bodies for auth routes. */
export function createLogger(level: string, destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
    },
    destination,
  );
}
