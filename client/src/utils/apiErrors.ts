import { ApiClientError } from '@/services/api';

/**
 * Maps the server's per-field error details (e.g. "body.email" or "email") onto form field names.
 * Fields the form does not have are ignored; the first message per field wins.
 */
export function fieldErrorsFrom<K extends string>(error: ApiClientError, fields: readonly K[]): Partial<Record<K, string>> {
  const result: Partial<Record<K, string>> = {};
  for (const detail of error.details) {
    const name = detail.field?.replace(/^body\./, '');
    const match = fields.find((field) => field === name);
    if (match && result[match] === undefined) result[match] = detail.message;
  }
  return result;
}

/** A readable message for failures the form cannot attribute to a field. */
export function describeError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.status === 0) return error.message;
    if (error.status >= 500) return 'Something went wrong on our side. Please try again in a moment.';
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}
