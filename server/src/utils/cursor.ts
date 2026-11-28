import type { CursorPosition } from '../repositories/contentTypes.js';
import { AppError } from './errors.js';

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opaque pagination token: base64url("<createdAt ms>.<id>"). Clients must treat it as a black box. */
export function encodeCursor(position: CursorPosition): string {
  return Buffer.from(`${position.createdAt.getTime()}.${position.id}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined): CursorPosition | null {
  if (cursor === undefined || cursor === '') return null;
  const invalid = () => AppError.validation('The page cursor is invalid.', [{ field: 'query.cursor', message: 'Invalid cursor' }]);
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(cursor)) throw invalid();

  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  const dot = text.indexOf('.');
  if (dot < 1) throw invalid();
  const ms = text.slice(0, dot);
  const id = text.slice(dot + 1);
  if (!/^\d{1,15}$/.test(ms) || !ID_PATTERN.test(id)) throw invalid();

  const createdAt = new Date(Number(ms));
  if (Number.isNaN(createdAt.getTime())) throw invalid();
  return { createdAt, id: id.toLowerCase() };
}
