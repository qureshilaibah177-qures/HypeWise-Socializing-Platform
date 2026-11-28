import { describe, expect, it } from 'vitest';
import { ApiClientError } from '@/services/api';
import { uploadErrorMessage } from './imageErrors';

const api = (status: number, message = 'x') => new ApiClientError(status, 'CODE', message);

describe('uploadErrorMessage', () => {
  it('explains too large, unsupported and rate-limited uploads', () => {
    expect(uploadErrorMessage(api(413))).toBe('That image is larger than 2 MB. Try a smaller one.');
    expect(uploadErrorMessage(api(415))).toBe('That file type is not supported. Use a JPEG, PNG or WebP image.');
    expect(uploadErrorMessage(api(429))).toBe('Too many uploads right now. Remove an image or wait a moment, then try again.');
  });
  it('uses the server message for a rejected image (422)', () => {
    expect(uploadErrorMessage(api(422, 'Image is empty'))).toBe('Image is empty');
  });
  it('describes network and server failures in plain words', () => {
    expect(uploadErrorMessage(new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach the server. Check your connection and try again.'))).toBe(
      'Unable to reach the server. Check your connection and try again.',
    );
    expect(uploadErrorMessage(api(500))).toBe('Something went wrong on our side. Please try again in a moment.');
  });
  it('passes on the message of a processing error and falls back for anything else', () => {
    expect(uploadErrorMessage(new Error('That image could not be read. Try a different file.'))).toBe('That image could not be read. Try a different file.');
    expect(uploadErrorMessage('weird')).toBe('Something went wrong. Please try again.');
  });
});
