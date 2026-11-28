/** Stable, machine-readable error codes. Mirrors docs/ARCHITECTURE.md section 3.2. */
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'INTERNAL_ERROR';

export interface ErrorDetail {
  field?: string;
  message: string;
}

/** An error that is safe to show to the client: its status, code and message are sent as-is. */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: ErrorDetail[];
  /** Extra response headers, e.g. Retry-After on a 429. */
  readonly headers?: Record<string, string>;

  constructor(status: number, code: ErrorCode, message: string, details?: ErrorDetail[], headers?: Record<string, string>) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }

  static validation(message = 'The request contains invalid data.', details?: ErrorDetail[]): AppError {
    return new AppError(422, 'VALIDATION_ERROR', message, details);
  }
  static unauthenticated(message = 'Authentication is required.'): AppError {
    return new AppError(401, 'UNAUTHENTICATED', message);
  }
  static forbidden(message = 'You do not have permission to do that.'): AppError {
    return new AppError(403, 'FORBIDDEN', message);
  }
  static notFound(message = 'The requested resource was not found.'): AppError {
    return new AppError(404, 'NOT_FOUND', message);
  }
  static conflict(message = 'The request conflicts with the current state.', details?: ErrorDetail[]): AppError {
    return new AppError(409, 'CONFLICT', message, details);
  }
  static tooManyRequests(message = 'Too many requests. Please try again later.', retryAfterSeconds?: number): AppError {
    const headers = retryAfterSeconds === undefined ? undefined : { 'Retry-After': String(Math.max(1, Math.ceil(retryAfterSeconds))) };
    return new AppError(429, 'RATE_LIMITED', message, undefined, headers);
  }
}

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: ErrorDetail[];
  };
}

export function toErrorBody(code: ErrorCode, message: string, details?: ErrorDetail[]): ErrorBody {
  return { error: { code, message, ...(details && details.length > 0 ? { details } : {}) } };
}
