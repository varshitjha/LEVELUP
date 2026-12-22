import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type Express, type NextFunction, type Response } from 'express';
import { loadServerConfig, type ServerConfig } from './config/env.ts';
import { createAchievementController } from './controllers/achievement.controller.ts';
import { createAuthController } from './controllers/auth.controller.ts';
import { createDashboardController } from './controllers/dashboard.controller.ts';
import { createFocusController } from './controllers/focus.controller.ts';
import { createMissionControlController } from './controllers/mission-control.controller.ts';
import { createStudyPlannerController } from './controllers/study-planner.controller.ts';
import { verifyFirebaseIdToken } from './lib/firebase-admin.ts';
import { createRequireAuth, type FirebaseVerifier } from './middleware/auth.ts';
import { createCsrfProtection } from './middleware/csrf.ts';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';
import { createAchievementRepository } from './repositories/achievement.repository.ts';
import { createDashboardRepository } from './repositories/dashboard.repository.ts';
import { createFocusRepository } from './repositories/focus.repository.ts';
import { createMissionControlRepository } from './repositories/mission-control.repository.ts';
import { createSessionRepository } from './repositories/session.repository.ts';
import { createStudyPlannerRepository } from './repositories/study-planner.repository.ts';
import { createUserRepository } from './repositories/user.repository.ts';
import { createAchievementRouter } from './routes/achievement.routes.ts';
import { createAuthRouter } from './routes/auth.routes.ts';
import { createDashboardRouter } from './routes/dashboard.routes.ts';
import { createDocsRouter } from './routes/docs.routes.ts';
import { createFocusRouter } from './routes/focus.routes.ts';
import { createHealthRouter } from './routes/health.routes.ts';
import { createMissionControlRouter } from './routes/mission-control.routes.ts';
import { createStudyPlannerRouter } from './routes/study-planner.routes.ts';
import { createAchievementService, type AchievementService } from './services/achievement.service.ts';
import { createAuthService, type AuthService } from './services/auth.service.ts';
import { createDashboardService, type DashboardService } from './services/dashboard.service.ts';
import { createFocusService, type FocusService } from './services/focus.service.ts';
import {
  createMissionControlService,
  type MissionControlService,
} from './services/mission-control.service.ts';
import {
  createStudyPlannerService,
  type StudyPlannerService,
} from './services/study-planner.service.ts';
import type { AuthenticatedRequest } from './types/api.ts';

export interface CreateAppOptions {
  config?: ServerConfig;
  authService?: AuthService;
  missionControlService?: MissionControlService;
  dashboardService?: DashboardService;
  focusService?: FocusService;
  achievementService?: AchievementService;
  studyPlannerService?: StudyPlannerService;
  verifyFirebaseToken?: FirebaseVerifier;
}

export function createApiApp(options: CreateAppOptions = {}): Express {
  const config = options.config ?? loadServerConfig();
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Request correlation ID & safe headers (intentionally omits X-Frame-Options for iframe previews)
  app.use((req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Explicit CORS allowlist with credentials (never wildcard *)
  const allowedOriginSet = new Set(config.corsAllowedOrigins.map((origin) => origin.toLowerCase()));
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.trim().replace(/\/+$/, '').toLowerCase();
        if (allowedOriginSet.has(normalized)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    })
  );

  app.use(express.json({ limit: '64kb' }));

  // Wire services (real Drizzle repositories by default; injectable for isolated tests)
  const authService =
    options.authService ??
    createAuthService({
      userRepository: createUserRepository(),
      sessionRepository: createSessionRepository(),
      sessionTtlMs: config.sessionTtlMs,
    });

  const missionControlService =
    options.missionControlService ?? createMissionControlService(createMissionControlRepository());

  const dashboardService =
    options.dashboardService ?? createDashboardService(createDashboardRepository());

  const focusService =
    options.focusService ?? createFocusService(createFocusRepository());

  const achievementService =
    options.achievementService ?? createAchievementService(createAchievementRepository());

  const studyPlannerService =
    options.studyPlannerService ?? createStudyPlannerService(createStudyPlannerRepository());

  const requireAuth = createRequireAuth({
    authService,
    sessionCookieName: config.sessionCookieName,
    verifyFirebaseToken: options.verifyFirebaseToken ?? verifyFirebaseIdToken,
  });

  const authController = createAuthController({
    authService,
    sessionCookieName: config.sessionCookieName,
    sessionTtlMs: config.sessionTtlMs,
  });

  const missionControlController = createMissionControlController(missionControlService);
  const dashboardController = createDashboardController(dashboardService);
  const focusController = createFocusController(focusService);
  const achievementController = createAchievementController(achievementService);
  const studyPlannerController = createStudyPlannerController(studyPlannerService);

  const csrfProtection = createCsrfProtection({
    sessionCookieName: config.sessionCookieName,
    allowedOrigins: config.corsAllowedOrigins,
  });

  // Public system & documentation routes
  app.use('/api', createHealthRouter());
  app.use('/api', createDocsRouter());

  // Auth routes protected by CSRF checks on cookie-authenticated mutations
  app.use(
    '/api/auth',
    csrfProtection,
    createAuthRouter({
      authController,
      requireAuth,
      loginRateLimitMax: config.loginRateLimitMax,
      loginRateLimitWindowMs: config.loginRateLimitWindowMs,
    })
  );

  // Authenticated Dashboard & Mission Control API routes protected by CSRF + requireAuth
  app.use(
    '/api',
    createDashboardRouter({
      controller: dashboardController,
      requireAuth,
    })
  );
  app.use(
    '/api',
    csrfProtection,
    createMissionControlRouter({
      controller: missionControlController,
      requireAuth,
    })
  );
  app.use(
    '/api',
    csrfProtection,
    createFocusRouter({
      controller: focusController,
      requireAuth,
    })
  );
  app.use(
    '/api',
    createAchievementRouter({
      controller: achievementController,
      requireAuth,
    })
  );
  app.use(
    '/api',
    csrfProtection,
    createStudyPlannerRouter({
      controller: studyPlannerController,
      requireAuth,
    })
  );

  // Scoped API 404 handler (leaves frontend SPA routes untouched)
  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
