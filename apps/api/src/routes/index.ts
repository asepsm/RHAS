import { Router, type Router as ExpressRouter } from 'express';
import { attendanceRoutes } from '../modules/attendance/route.js';
import { authRoutes } from '../modules/auth/route.js';
import { companyRoutes } from '../modules/company/route.js';
import { employeeRoutes } from '../modules/employees/route.js';
import { approvalRoutes, leaveRoutes } from '../modules/leave/route.js';
import { officeRoutes } from '../modules/offices/route.js';
import { healthRoutes } from '../modules/health/index.js';

export function apiRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use('/health', healthRoutes);
  router.use('/attendance', attendanceRoutes());
  router.use('/approvals', approvalRoutes());
  router.use('/auth', authRoutes());
  router.use('/company', companyRoutes());
  router.use('/employees', employeeRoutes());
  router.use('/leave', leaveRoutes());
  router.use('/offices', officeRoutes());
  return router;
}
