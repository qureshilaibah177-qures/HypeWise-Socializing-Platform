import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createNotificationController } from '../controllers/notificationController.js';
import { noStore } from '../middleware/noStore.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import type { AuthService } from '../services/authService.js';
import type { NotificationService } from '../services/notificationService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toErrorBody } from '../utils/errors.js';
import { notificationIdParamSchema, notificationListQuerySchema } from '../validators/notificationValidators.js';

export interface NotificationRoutesOptions {
  auth: AuthService;
  notifications: NotificationService;
  windowMs: number;
}

const LIST_PER_WINDOW = 120;
/** The bell polls this every 30 seconds, so it gets more room than the other routes. */
const COUNT_PER_WINDOW = 300;
const WRITES_PER_WINDOW = 60;

/** Mounted at /notifications. Every route requires a signed-in user and is never cached. */
export function createNotificationRoutes({ auth, notifications, windowMs }: NotificationRoutesOptions): Router {
  const controller = createNotificationController(notifications);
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
  const listLimiter = limiter(LIST_PER_WINDOW);
  const countLimiter = limiter(COUNT_PER_WINDOW);
  const writeLimiter = limiter(WRITES_PER_WINDOW);

  const router = Router();
  router.use(noStore, createRequireAuth(auth));
  router.get('/', listLimiter, validate({ query: notificationListQuerySchema }), asyncHandler(controller.list));
  // Fixed paths are declared before '/:id' so "unread-count" and "read-all" are never read as an id.
  router.get('/unread-count', countLimiter, asyncHandler(controller.unreadCount));
  router.post('/read-all', writeLimiter, asyncHandler(controller.markAllRead));
  router.post('/:id/read', writeLimiter, validate({ params: notificationIdParamSchema }), asyncHandler(controller.markRead));
  return router;
}
