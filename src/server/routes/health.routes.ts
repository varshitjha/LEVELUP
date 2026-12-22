import { Router } from 'express';
import { getHealth, getReadiness } from '../controllers/health.controller.ts';

export function createHealthRouter(): Router {
  const router = Router();
  router.get('/health', getHealth);
  router.get('/health/ready', getReadiness);
  return router;
}

