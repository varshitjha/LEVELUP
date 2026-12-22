import { Router, type RequestHandler } from 'express';
import type { createAuthController } from '../controllers/auth.controller.ts';
import { createRateLimiter } from '../middleware/rate-limit.ts';
import { validateBody } from '../middleware/validate.ts';
import { loginSchema, registerSchema } from '../schemas/auth.schema.ts';

export function createAuthRouter(deps: {
  authController: ReturnType<typeof createAuthController>;
  requireAuth: RequestHandler;
  loginRateLimitMax: number;
  loginRateLimitWindowMs: number;
}): Router {
  const router = Router();

  const loginLimiter = createRateLimiter({
    keyPrefix: 'auth-login',
    maxRequests: deps.loginRateLimitMax,
    windowMs: deps.loginRateLimitWindowMs,
  });

  const registerLimiter = createRateLimiter({
    keyPrefix: 'auth-register',
    maxRequests: deps.loginRateLimitMax,
    windowMs: deps.loginRateLimitWindowMs,
  });

  router.post('/register', registerLimiter, validateBody(registerSchema), deps.authController.register);
  router.post('/login', loginLimiter, validateBody(loginSchema), deps.authController.login);
  router.post('/logout', deps.authController.logout);
  router.get('/me', deps.requireAuth, deps.authController.me);

  return router;
}
