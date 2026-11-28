import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createContentController } from '../controllers/contentController.js';
import { noStore } from '../middleware/noStore.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import type { AuthService } from '../services/authService.js';
import type { ContentServices } from '../services/createContentServices.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toErrorBody } from '../utils/errors.js';
import {
  commentBodySchema,
  commentIdParamSchema,
  cursorQuerySchema,
  postBodySchema,
  postIdParamSchema,
  updatePostBodySchema,
  usernameParamSchema,
} from '../validators/contentValidators.js';

export interface ContentRoutesOptions {
  auth: AuthService;
  content: ContentServices;
  windowMs: number;
}

const POSTS_PER_WINDOW = 30;
const COMMENTS_PER_WINDOW = 60;
const WRITES_PER_WINDOW = 120;

/**
 * Mounted at /posts, /comments and (for one route) /users. Every route requires a signed-in user and is never cached.
 * The /users mount deliberately applies authentication per route, so Phase 3's public image routes still fall through to the users router.
 */
export function createContentRoutes({ auth, content, windowMs }: ContentRoutesOptions): { posts: Router; comments: Router; users: Router } {
  const controller = createContentController(content);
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
  const postLimiter = limiter(POSTS_PER_WINDOW);
  const commentLimiter = limiter(COMMENTS_PER_WINDOW);
  const writeLimiter = limiter(WRITES_PER_WINDOW);

  const posts = Router();
  posts.use(noStore, requireAuth);
  posts.post('/', postLimiter, validate({ body: postBodySchema }), asyncHandler(controller.createPost));
  // Declared before '/:id' so "feed" is never read as an id.
  posts.get('/feed', validate({ query: cursorQuerySchema }), asyncHandler(controller.feed));
  posts.get('/:id', validate({ params: postIdParamSchema }), asyncHandler(controller.getPost));
  posts.patch('/:id', writeLimiter, validate({ params: postIdParamSchema, body: updatePostBodySchema }), asyncHandler(controller.updatePost));
  posts.delete('/:id', writeLimiter, validate({ params: postIdParamSchema }), asyncHandler(controller.deletePost));
  posts.put('/:id/like', writeLimiter, validate({ params: postIdParamSchema }), asyncHandler(controller.likePost));
  posts.delete('/:id/like', writeLimiter, validate({ params: postIdParamSchema }), asyncHandler(controller.unlikePost));
  posts.get('/:id/comments', validate({ params: postIdParamSchema, query: cursorQuerySchema }), asyncHandler(controller.listComments));
  posts.post('/:id/comments', commentLimiter, validate({ params: postIdParamSchema, body: commentBodySchema }), asyncHandler(controller.createComment));

  const comments = Router();
  comments.use(noStore, requireAuth);
  comments.patch('/:id', writeLimiter, validate({ params: commentIdParamSchema, body: commentBodySchema }), asyncHandler(controller.updateComment));
  comments.delete('/:id', writeLimiter, validate({ params: commentIdParamSchema }), asyncHandler(controller.deleteComment));

  const users = Router();
  users.get('/:username/posts', noStore, requireAuth, validate({ params: usernameParamSchema, query: cursorQuerySchema }), asyncHandler(controller.userPosts));

  return { posts, comments, users };
}
