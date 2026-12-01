import type { ErrorRequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';

/**
 * An error whose message is safe to show to the patient as-is. Anything else
 * is logged on the server and reported to the app as a generic failure, so
 * internal details (SQL, stack traces, file paths) are never sent out.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const notFound = (message = 'This could not be found.') => new ApiError(404, 'not_found', message);
export const badRequest = (message: string, code = 'invalid_request') => new ApiError(400, code, message);
export const forbidden = (message: string) => new ApiError(403, 'forbidden', message);
export const conflict = (message: string, code = 'conflict') => new ApiError(409, code, message);

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    const where = first?.path.length ? ` (${first.path.join('.')})` : '';
    res.status(400).json({ error: { code: 'invalid_request', message: `Some details are not valid${where}.` } });
    return;
  }
  if (error instanceof multer.MulterError) {
    const message = error.code === 'LIMIT_FILE_SIZE' ? 'This photo is too large.' : 'The photo could not be uploaded.';
    res.status(400).json({ error: { code: 'invalid_upload', message } });
    return;
  }
  if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'invalid_request', message: 'The request could not be read.' } });
    return;
  }
  // Unknown failure: log the details here only, never send them to the app.
  console.error('[carevia] unexpected error:', error);
  res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong on our side. Please try again.' } });
};
