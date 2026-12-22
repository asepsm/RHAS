import { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import { numberField } from '../../shared/input.js';
import { successResponse } from '../../shared/responses/success.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';
import { clock, currentAttendance, nearestOffice } from './service.js';

const position = (body: Record<string, unknown> = {}) => ({
  latitude: numberField(body.latitude, 'Latitude', -90, 90),
  longitude: numberField(body.longitude, 'Longitude', -180, 180),
  accuracy: numberField(body.accuracy, 'Akurasi', 0, 100_000),
});

async function context(user: SessionUser) {
  if (!user.employeeId) throw new AppError('Akun ini tidak terdaftar sebagai pegawai', 403);
  const company = await db.company.findUniqueOrThrow({ where: { id: user.companyId } });
  return { companyId: company.id, employeeId: user.employeeId, timeZone: company.timezone };
}

async function today(user: SessionUser) {
  const { employeeId, timeZone } = await context(user);
  const now = new Date();
  const attendance = await currentAttendance(db, employeeId, timeZone, now);
  const at = (type: string) =>
    attendance?.attendanceEventAsAttendance.find((event) => event.eventType === type)?.occurredAt ??
    null;
  return { now, timeZone, clockIn: at('clock_in'), clockOut: at('clock_out') };
}

export function attendanceRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('EMPLOYEE', 'HR_ADMIN'));

  router.get('/today', async (_req, res) => {
    successResponse(res, await today(res.locals.user as SessionUser));
  });

  // Pratinjau jarak untuk layar. Penentuan sah tetap dihitung ulang saat absen.
  router.post('/check', async (req, res) => {
    const { companyId } = await context(res.locals.user as SessionUser);
    successResponse(res, await nearestOffice(companyId, position(req.body)));
  });

  router.post('/clock', async (req, res) => {
    const user = res.locals.user as SessionUser;
    const type = req.body?.type;
    if (type !== 'clock_in' && type !== 'clock_out') {
      throw new AppError('Jenis absen tidak valid', 400);
    }
    await clock({ ...(await context(user)), type, position: position(req.body) });
    successResponse(res, await today(user), 'Absen tercatat', 201);
  });

  return router;
}
