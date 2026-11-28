import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createUserController } from '../controllers/userController.js';
import { noStore } from '../middleware/noStore.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import type { AuthService } from '../services/authService.js';
import { IMAGE_LIMITS, ALLOWED_IMAGE_TYPES } from '../services/imageValidation.js';
import type { SocialServices } from '../services/createSocialServices.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toErrorBody } from '../utils/errors.js';
import {
  paginationQuerySchema,
  searchQuerySchema,
  updateProfileSchema,
  userIdParamSchema,
  usernameParamSchema,
} from '../validators/profileValidators.js';

export interface UserRoutesOptions {
  auth: AuthService;
  social: SocialServices;
  windowMs: number;
}

const WRITES_PER_WINDOW = 120;
const UPLOADS_PER_WINDOW = 20;

export function createUserRoutes({ auth, social, windowMs }: UserRoutesOptions): Router {
  const controller = createUserController(social.profiles, social.follows);
  const router = Router();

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
  const writeLimiter = limiter(WRITES_PER_WINDOW);
  const uploadLimiter = limiter(UPLOADS_PER_WINDOW);

  // Raw binary bodies, one parser per size limit. A non-image Content-Type leaves req.body empty and the controller answers 415.
  const rawImage = (bytes: number) => express.raw({ type: [...ALLOWED_IMAGE_TYPES], limit: bytes });

  // Public: <img> tags cannot send an Authorization header, so image bytes are readable without signing in.
  router.get('/:userId/avatar', validate({ params: userIdParamSchema }), asyncHandler(controller.image('avatar')));
  router.get('/:userId/cover', validate({ params: userIdParamSchema }), asyncHandler(controller.image('cover')));

  // Everything below requires a signed-in user and is never cached.
  router.use(noStore, createRequireAuth(auth));

  router.get('/search', validate({ query: searchQuerySchema }), asyncHandler(controller.search));
  router.get('/me', asyncHandler(controller.getMe));
  router.patch('/me', writeLimiter, validate({ body: updateProfileSchema }), asyncHandler(controller.updateMe));
  router.put('/me/avatar', uploadLimiter, rawImage(IMAGE_LIMITS.avatar), asyncHandler(controller.saveImage('avatar')));
  router.delete('/me/avatar', writeLimiter, asyncHandler(controller.removeImage('avatar')));
  router.put('/me/cover', uploadLimiter, rawImage(IMAGE_LIMITS.cover), asyncHandler(controller.saveImage('cover')));
  router.delete('/me/cover', writeLimiter, asyncHandler(controller.removeImage('cover')));

  router.get('/:username', validate({ params: usernameParamSchema }), asyncHandler(controller.getProfile));
  router.get('/:username/followers', validate({ params: usernameParamSchema, query: paginationQuerySchema }), asyncHandler(controller.followers));
  router.get('/:username/following', validate({ params: usernameParamSchema, query: paginationQuerySchema }), asyncHandler(controller.following));
  router.post('/:username/follow', writeLimiter, validate({ params: usernameParamSchema }), asyncHandler(controller.follow));
  router.delete('/:username/follow', writeLimiter, validate({ params: usernameParamSchema }), asyncHandler(controller.unfollow));

  return router;
}
