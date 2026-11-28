import type { Request, Response } from 'express';
import type { ContentServices } from '../services/createContentServices.js';
import { AppError } from '../utils/errors.js';

type Handler = (req: Request, res: Response) => Promise<void>;

export function createPostImageController({ images, urls }: Pick<ContentServices, 'images' | 'urls'>) {
  /** The uploader is always the signed-in user; the request cannot name an owner. */
  const stage: Handler = async (req, res) => {
    if (!req.auth) throw AppError.unauthenticated();
    // express.raw leaves req.body as {} when the Content-Type is not an accepted image type or the body is empty.
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new AppError(415, 'VALIDATION_ERROR', 'Send the image as the request body with Content-Type image/jpeg, image/png or image/webp.');
    }
    const staged = await images.stage(req.auth.userId, req.body, req.headers['content-type'] ?? '');
    res.status(201).json({ data: staged });
  };

  const discard: Handler = async (req, res) => {
    if (!req.auth) throw AppError.unauthenticated();
    await images.discard(req.auth.userId, req.params['id'] ?? '');
    res.status(204).end();
  };

  /**
   * Public, because <img> cannot send an Authorization header; access is controlled by the signed, expiring link
   * (checked before the database is touched). A bad, expired or unknown link all answer the same 404.
   */
  const serve: Handler = async (req, res) => {
    const id = req.params['id'] ?? '';
    if (!urls.verify(id, req.query['e'], req.query['s'])) throw AppError.notFound('Image not found.');
    const stored = await images.read(id);
    if (!stored) throw AppError.notFound('Image not found.');

    const body = Buffer.from(stored.data);
    res.set({
      'Content-Type': stored.contentType,
      'Content-Length': String(body.length),
      'Content-Disposition': 'inline',
      // The URL changes every few hours, so the browser may reuse its copy until then; never a shared cache.
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      // Helmet defaults to same-origin, which would stop the app (another origin in development) from displaying it.
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    res.status(200).end(body);
  };

  return { stage, discard, serve };
}
