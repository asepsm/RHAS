import express, { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import { workDate } from '../attendance/geo.js';
import { dateField } from '../../shared/dates.js';
import { idParam, textField } from '../../shared/input.js';
import { successResponse } from '../../shared/responses/success.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';
import { readPhoto, removePhoto, savePhoto } from './photo.js';

const select = {
  id: true,
  title: true,
  description: true,
  occurredAt: true,
  photoReference: true,
} as const;

// Nama berkas tidak dikirim ke klien
const output = <T extends { photoReference: string | null }>({ photoReference, ...row }: T) => ({
  ...row,
  hasPhoto: Boolean(photoReference),
});

// Admin/HRD hanya melihat kegiatan akun berperan Pegawai di perusahaannya
const staffOf = (companyId: string) => ({
  companyId,
  userAsEmployee: { some: { userRoleAsUser: { some: { role: { code: 'EMPLOYEE' } } } } },
});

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
  router.use(requireAuth);
  const employeeOnly = requireRole('EMPLOYEE');
  router.use(express.json({ limit: '3mb' }));

  router.get('/', employeeOnly, async (_req, res) => {
    const { employeeId, timeZone, today } = await context(res.locals.user as SessionUser);
    successResponse(res, {
      timeZone,
      rows: (
        await db.activity.findMany({
          where: { employeeId, activityDate: today },
          orderBy: { occurredAt: 'desc' },
          select,
        })
      ).map(output),
    });
  });

  router.get('/team', requireRole('HR_ADMIN'), async (req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    const activityDate = dateField(req.query.date, 'Tanggal');
    const { timezone } = await db.company.findUniqueOrThrow({ where: { id: companyId } });
    const rows = await db.activity.findMany({
      where: { activityDate, employee: staffOf(companyId) },
      orderBy: { occurredAt: 'desc' },
      select: { ...select, employee: { select: { firstName: true, lastName: true } } },
    });
    successResponse(res, {
      timeZone: timezone,
      rows: rows.map(({ employee, ...row }) => ({
        ...output(row),
        employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
      })),
    });
  });

  // Foto: pemiliknya, atau Admin/HRD untuk kegiatan pegawai di perusahaannya
  router.get('/:id/photo', requireRole('EMPLOYEE', 'HR_ADMIN'), async (req, res) => {
    const user = res.locals.user as SessionUser;
    const activity = await db.activity.findFirst({
      where: {
        id: idParam(req.params.id),
        ...(user.role === 'HR_ADMIN'
          ? { employee: staffOf(user.companyId) }
          : { employeeId: (await context(user)).employeeId }),
      },
      select,
    });
    if (!activity?.photoReference) throw new AppError('Foto tidak ditemukan', 404);
    res.set('Cache-Control', 'private, no-store');
    res.type('image/jpeg').send(await readPhoto(activity.photoReference));
  });

  router.post('/', employeeOnly, async (req, res) => {
    const { employeeId, today } = await context(res.locals.user as SessionUser);
    const title = textField(req.body?.title, 'Judul kegiatan', { min: 3, max: 120 });
    const description =
      textField(req.body?.description ?? '', 'Uraian', { min: 0, max: 1000 }) || null;
    const photo = req.body?.photo ? await savePhoto(req.body.photo) : null;
    const created = await db.activity
      .create({
        data: { employeeId, title, description, photoReference: photo, activityDate: today },
        select,
      })
      .catch(async (error: unknown) => {
        if (photo) await removePhoto(photo);
        throw error;
      });
    successResponse(res, output(created), 'Kegiatan disimpan', 201);
  });

  // Hanya kegiatan sendiri pada hari yang sama
  router.post('/:id/delete', employeeOnly, async (req, res) => {
    const { employeeId, today } = await context(res.locals.user as SessionUser);
    const where = { id: idParam(req.params.id), employeeId, activityDate: today };
    const activity = await db.activity.findFirst({ where, select });
    const { count } = await db.activity.deleteMany({ where });
    if (!activity || !count) throw new AppError('Kegiatan tidak ditemukan', 404);
    if (activity.photoReference) await removePhoto(activity.photoReference);
    successResponse(res, null, 'Kegiatan dihapus');
  });

  return router;
}
