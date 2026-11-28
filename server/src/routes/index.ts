import { Router } from 'express';
import type { AuthConfig } from '../config/authConfig.js';
import type { AppConfig } from '../config/env.js';
import { createHealthController } from '../controllers/healthController.js';
import type { AuthService } from '../services/authService.js';
import type { ContentServices } from '../services/createContentServices.js';
import type { MessageService } from '../services/messageService.js';
import type { StoryService } from '../services/storyService.js';
import type { NotificationService } from '../services/notificationService.js';
import type { SocialServices } from '../services/createSocialServices.js';
import { createAuthRoutes } from './authRoutes.js';
import { createMessageRoutes } from './messageRoutes.js';
import { createNotificationRoutes } from './notificationRoutes.js';
import { createPostImageRoutes } from './postImageRoutes.js';
import { createContentRoutes } from './postRoutes.js';
import { createStoryRoutes } from './storyRoutes.js';
import { createUserRoutes } from './userRoutes.js';

export interface ApiDependencies {
  /** Absent in tests that only exercise unauthenticated routes. */
  auth?: { service: AuthService; config: AuthConfig };
  /** Profiles, follows and search. Needs `auth`, because every route except image bytes requires a signed-in user. */
  social?: SocialServices;
  /** Posts, likes and comments (Phase 4). Needs `auth`. */
  content?: ContentServices;
  /** In-app notifications (Phase 6). Needs `auth`. */
  notifications?: NotificationService;
  /** Private messages (Phase 7). Needs `auth`. */
  messages?: MessageService;
  /** Image stories (Phase 8). Needs `auth`; pictures are uploaded through the Phase 5 image route (`content`). */
  stories?: StoryService;
}

/** Root of /api/v1. Feature routers (users, posts, ...) are mounted here as they are built. */
export function createApiRouter(config: AppConfig, deps: ApiDependencies = {}): Router {
  const router = Router();
  router.get('/health', createHealthController(config));
  if (deps.auth) {
    router.use('/auth', createAuthRoutes({ auth: deps.auth.service, config: deps.auth.config, allowedOrigins: config.clientOrigins }));
    if (deps.content) {
      const routes = createContentRoutes({ auth: deps.auth.service, content: deps.content, windowMs: deps.auth.config.limits.windowMs });
      router.use('/posts', routes.posts);
      router.use('/comments', routes.comments);
      router.use('/post-images', createPostImageRoutes({ auth: deps.auth.service, content: deps.content, windowMs: deps.auth.config.limits.windowMs }));
      // Before the Phase 3 users router: it only answers GET /:username/posts and falls through for everything else.
      router.use('/users', routes.users);
    }
    if (deps.notifications) {
      router.use('/notifications', createNotificationRoutes({ auth: deps.auth.service, notifications: deps.notifications, windowMs: deps.auth.config.limits.windowMs }));
    }
    if (deps.messages) {
      router.use('/conversations', createMessageRoutes({ auth: deps.auth.service, messages: deps.messages, windowMs: deps.auth.config.limits.windowMs }));
    }
    if (deps.stories) {
      router.use('/stories', createStoryRoutes({ auth: deps.auth.service, stories: deps.stories, windowMs: deps.auth.config.limits.windowMs }));
    }
    if (deps.social) {
      router.use('/users', createUserRoutes({ auth: deps.auth.service, social: deps.social, windowMs: deps.auth.config.limits.windowMs }));
    }
  }
  return router;
}
