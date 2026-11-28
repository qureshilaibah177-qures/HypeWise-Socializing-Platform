import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { POST_IMAGE_MAX_BYTES } from '../config/postImages.js';
import { createPostImageController } from '../controllers/postImageController.js';
import { noStore } from '../middleware/noStore.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import type { AuthService } from '../services/authService.js';
import type { ContentServices } from '../services/createContentServices.js';
import { ALLOWED_IMAGE_TYPES } from '../services/imageValidation.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toErrorBody } from '../utils/errors.js';
import { imageIdParamSchema } from '../validators/contentValidators.js';

export interface PostImageRoutesOptions {
  auth: AuthService;
  content: ContentServices;
  windowMs: number;
}

const UPLOADS_PER_WINDOW = 40;
const WRITES_PER_WINDOW = 120;
const DOWNLOADS_PER_WINDOW = 1500;

/** Mounted at /post-images. Upload and discard need a signed-in user; download needs a valid signed link instead. */
export function createPostImageRoutes({ auth, content, windowMs }: PostImageRoutesOptions): Router {
  const controller = createPostImageController(content);
  const requireAuth = createRequireAuth(auth);

  const limiter = (limit: number) =>
    rateLimit({
      windowMs,
      limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json(toErrorBody('RATE_LIMITED', 'Too many requests. Please try again later.'));
      },
    });

  const router = Router();
  router.get('/:id', limiter(DOWNLOADS_PER_WINDOW), validate({ params: imageIdParamSchema }), asyncHandler(controller.serve));
  // Authentication first, so an anonymous caller never reaches the body parser. A non-image Content-Type leaves req.body empty and the controller answers 415.
  router.post(
    '/',
    requireAuth,
    noStore,
    limiter(UPLOADS_PER_WINDOW),
    express.raw({ type: [...ALLOWED_IMAGE_TYPES], limit: POST_IMAGE_MAX_BYTES }),
    asyncHandler(controller.stage),
  );
  router.delete('/:id', requireAuth, noStore, limiter(WRITES_PER_WINDOW), validate({ params: imageIdParamSchema }), asyncHandler(controller.discard));
  return router;
}
