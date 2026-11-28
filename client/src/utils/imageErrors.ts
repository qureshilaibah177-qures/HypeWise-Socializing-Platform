import { ApiClientError } from '@/services/api';
import { describeError } from './apiErrors';

/** A readable reason for a failed image upload. Errors thrown while processing the file already carry a user-facing message. */
export function uploadErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    switch (error.status) {
      case 413:
        return 'That image is larger than 2 MB. Try a smaller one.';
      case 415:
        return 'That file type is not supported. Use a JPEG, PNG or WebP image.';
      case 429:
        return 'Too many uploads right now. Remove an image or wait a moment, then try again.';
      case 422:
        return error.message || 'That image was rejected. Try a different one.';
      default:
        return describeError(error);
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return describeError(error);
}
