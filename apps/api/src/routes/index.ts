import { Router, type Router as ExpressRouter } from 'express';
import { attendanceRoutes } from '../modules/attendance/route.js';
import { authRoutes } from '../modules/auth/route.js';
import { companyRoutes } from '../modules/company/route.js';
import { employeeRoutes } from '../modules/employees/route.js';
import { activityRoutes } from '../modules/activities/route.js';
import { activityLogRoutes } from '../modules/activity-log/route.js';
import { historyRoutes } from '../modules/history/route.js';
import { approvalRoutes, leaveRoutes } from '../modules/leave/route.js';
import { officeRoutes } from '../modules/offices/route.js';
import { healthRoutes } from '../modules/health/index.js';

export function apiRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use('/health', healthRoutes);
  router.use('/attendance', attendanceRoutes());
  router.use('/activities', activityRoutes());
  router.use('/activity-log', activityLogRoutes());
  router.use('/approvals', approvalRoutes());
  router.use('/auth', authRoutes());
  router.use('/company', companyRoutes());
  router.use('/employees', employeeRoutes());
  router.use('/history', historyRoutes());
  router.use('/leave', leaveRoutes());
  router.use('/offices', officeRoutes());
  return router;
}
