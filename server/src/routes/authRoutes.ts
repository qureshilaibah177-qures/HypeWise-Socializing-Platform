import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthConfig } from '../config/authConfig.js';
import { createAuthController } from '../controllers/authController.js';
import { noStore } from '../middleware/noStore.js';
import { requireTrustedOrigin } from '../middleware/originGuard.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import type { AuthService } from '../services/authService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toErrorBody } from '../utils/errors.js';
import { loginSchema, registerSchema } from '../validators/authValidators.js';

export function createAuthRoutes(options: { auth: AuthService; config: AuthConfig; allowedOrigins: readonly string[] }): Router {
  const { auth, config, allowedOrigins } = options;
  const controller = createAuthController(auth, config);
  const router = Router();

  const credentialLimiter = rateLimit({
    windowMs: config.limits.windowMs,
    limit: config.limits.maxCredentialRequestsPerIp,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json(toErrorBody('RATE_LIMITED', 'Too many attempts. Please try again later.'));
    },
  });
  const trustedOrigin = requireTrustedOrigin(allowedOrigins);
  const requireAuth = createRequireAuth(auth);

  router.use(noStore);
  router.post('/register', trustedOrigin, credentialLimiter, validate({ body: registerSchema }), asyncHandler(controller.register));
  router.post('/login', trustedOrigin, credentialLimiter, validate({ body: loginSchema }), asyncHandler(controller.login));
  router.post('/refresh', trustedOrigin, asyncHandler(controller.refresh));
  router.post('/logout', trustedOrigin, asyncHandler(controller.logout));
  router.get('/me', requireAuth, asyncHandler(controller.me));

  return router;
}
