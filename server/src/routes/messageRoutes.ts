import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createMessageController } from '../controllers/messageController.js';
import { noStore } from '../middleware/noStore.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import type { AuthService } from '../services/authService.js';
import type { MessageService } from '../services/messageService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toErrorBody } from '../utils/errors.js';
import {
  conversationIdParamSchema,
  conversationListQuerySchema,
  messageListQuerySchema,
  openConversationBodySchema,
  sendMessageBodySchema,
} from '../validators/messageValidators.js';

export interface MessageRoutesOptions {
  auth: AuthService;
  messages: MessageService;
  windowMs: number;
}

const READS_PER_WINDOW = 240;
/** The Messages badge polls this while the socket is down, so it gets more room. */
const COUNT_PER_WINDOW = 300;
const OPEN_PER_WINDOW = 30;
const SEND_PER_WINDOW = 60;
const READ_MARKS_PER_WINDOW = 120;

/** Mounted at /conversations. Every route requires a signed-in user and is never cached. */
export function createMessageRoutes({ auth, messages, windowMs }: MessageRoutesOptions): Router {
  const controller = createMessageController(messages);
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
  const count = limiter(COUNT_PER_WINDOW);
  const open = limiter(OPEN_PER_WINDOW);
  const send = limiter(SEND_PER_WINDOW);
  const mark = limiter(READ_MARKS_PER_WINDOW);
  const idParam = validate({ params: conversationIdParamSchema });

  const router = Router();
  router.use(noStore, createRequireAuth(auth));
  router.get('/', reads, validate({ query: conversationListQuerySchema }), asyncHandler(controller.list));
  // Fixed paths before '/:id', so "unread-count" is never read as an id.
  router.get('/unread-count', count, asyncHandler(controller.unreadCount));
  router.post('/', open, validate({ body: openConversationBodySchema }), asyncHandler(controller.open));
  router.get('/:id', reads, idParam, asyncHandler(controller.get));
  router.get('/:id/messages', reads, validate({ params: conversationIdParamSchema, query: messageListQuerySchema }), asyncHandler(controller.history));
  router.post('/:id/messages', send, validate({ params: conversationIdParamSchema, body: sendMessageBodySchema }), asyncHandler(controller.send));
  router.post('/:id/read', mark, idParam, asyncHandler(controller.markRead));
  return router;
}
