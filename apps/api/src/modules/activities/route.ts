import { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import { workDate } from '../attendance/geo.js';
import { idParam, textField } from '../../shared/input.js';
import { successResponse } from '../../shared/responses/success.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';

const select = { id: true, title: true, description: true, occurredAt: true } as const;

async function context(user: SessionUser) {
  if (!user.employeeId) throw new AppError('Akun ini tidak terdaftar sebagai pegawai', 403);
  const company = await db.company.findUniqueOrThrow({ where: { id: user.companyId } });
  return {
    employeeId: user.employeeId,
    timeZone: company.timezone,
    today: workDate(new Date(), company.timezone),
  };
}

export function activityRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('EMPLOYEE'));

  router.get('/', async (_req, res) => {
    const { employeeId, timeZone, today } = await context(res.locals.user as SessionUser);
    successResponse(res, {
      timeZone,
      rows: await db.activity.findMany({
        where: { employeeId, activityDate: today },
        orderBy: { occurredAt: 'desc' },
        select,
      }),
    });
  });

  router.post('/', async (req, res) => {
    const { employeeId, today } = await context(res.locals.user as SessionUser);
    const title = textField(req.body?.title, 'Judul kegiatan', { min: 3, max: 120 });
    const description =
      textField(req.body?.description ?? '', 'Uraian', { min: 0, max: 1000 }) || null;
    const created = await db.activity.create({
      data: { employeeId, title, description, activityDate: today },
      select,
    });
    successResponse(res, created, 'Kegiatan disimpan', 201);
  });

  // Hanya kegiatan sendiri pada hari yang sama
  router.post('/:id/delete', async (req, res) => {
    const { employeeId, today } = await context(res.locals.user as SessionUser);
    const { count } = await db.activity.deleteMany({
      where: { id: idParam(req.params.id), employeeId, activityDate: today },
    });
    if (!count) throw new AppError('Kegiatan tidak ditemukan', 404);
    successResponse(res, null, 'Kegiatan dihapus');
  });

  return router;
}
