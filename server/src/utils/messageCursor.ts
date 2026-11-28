import { AppError } from './errors.js';

/** Opaque token for paging a conversation's messages: base64url("m.<number>"), the number of the last message returned. */
export function encodeMessageCursor(number: number): string {
  return Buffer.from(`m.${number}`, 'utf8').toString('base64url');
}

export function decodeMessageCursor(cursor: string | undefined): number | null {
  if (cursor === undefined || cursor === '') return null;
  const invalid = () => AppError.validation('The page cursor is invalid.', [{ field: 'query.cursor', message: 'Invalid cursor' }]);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(cursor)) throw invalid();
  const match = /^m\.(\d{1,9})$/.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  if (!match?.[1]) throw invalid();
  const value = Number(match[1]);
  if (value < 1) throw invalid();
  return value;
}
