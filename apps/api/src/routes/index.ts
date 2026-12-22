import { Router, type Router as ExpressRouter } from 'express';
import { authRoutes } from '../modules/auth/route.js';
import { healthRoutes } from '../modules/health/index.js';

export function apiRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use('/health', healthRoutes);
  router.use('/auth', authRoutes());
  return router;
}
