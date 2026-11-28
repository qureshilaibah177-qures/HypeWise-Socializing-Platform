import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createStoryController } from '../controllers/storyController.js';
import { noStore } from '../middleware/noStore.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import type { AuthService } from '../services/authService.js';
import type { StoryService } from '../services/storyService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toErrorBody } from '../utils/errors.js';
import {
  createStoryBodySchema,
  storyFeedQuerySchema,
  storyIdParamSchema,
  storyUsernameParamSchema,
  storyViewersQuerySchema,
} from '../validators/storyValidators.js';

export interface StoryRoutesOptions {
  auth: AuthService;
  stories: StoryService;
  windowMs: number;
}

const READS_PER_WINDOW = 240;
const CREATES_PER_WINDOW = 30;
const VIEWS_PER_WINDOW = 400;
const WRITES_PER_WINDOW = 60;

/** Mounted at /stories. Every route requires a signed-in user and is never cached. Pictures themselves go through /post-images. */
export function createStoryRoutes({ auth, stories, windowMs }: StoryRoutesOptions): Router {
  const controller = createStoryController(stories);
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
  const reads = limiter(READS_PER_WINDOW);
  const writes = limiter(WRITES_PER_WINDOW);
  const idParam = validate({ params: storyIdParamSchema });

  const router = Router();
  router.use(noStore, createRequireAuth(auth));
  router.get('/', reads, validate({ query: storyFeedQuerySchema }), asyncHandler(controller.feed));
  router.post('/', limiter(CREATES_PER_WINDOW), validate({ body: createStoryBodySchema }), asyncHandler(controller.create));
  // Fixed paths before '/:id'.
  router.get('/user/:username', reads, validate({ params: storyUsernameParamSchema }), asyncHandler(controller.forUser));
  router.delete('/:id', writes, idParam, asyncHandler(controller.remove));
  router.post('/:id/view', limiter(VIEWS_PER_WINDOW), idParam, asyncHandler(controller.view));
  router.get('/:id/viewers', reads, validate({ params: storyIdParamSchema, query: storyViewersQuerySchema }), asyncHandler(controller.viewers));
  return router;
}
