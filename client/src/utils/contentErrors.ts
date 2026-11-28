import { ApiClientError } from '@/services/api';
import { describeError } from './apiErrors';

/** The post cannot be shown at all: it does not exist (any more), or the id in the link is not valid. */
export const isUnavailable = (error: unknown): boolean => error instanceof ApiClientError && (error.status === 404 || error.status === 422);

/** The server's message for the text or the images when it rejected them, otherwise a general readable message. */
export function contentErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    const detail = error.details.find((item) => item.field === 'body.content' || item.field === 'content' || item.field === 'body.imageIds' || item.field === 'imageIds');
    if (detail) return detail.message;
  }
  return describeError(error);
}
