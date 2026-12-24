import { randomUUID } from 'node:crypto';
import { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import { audit } from '../../shared/audit.js';
import { idParam, numberField, textField } from '../../shared/input.js';
import { successResponse } from '../../shared/responses/success.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';

function officeInput(body: Record<string, unknown> = {}) {
  return {
    name: textField(body.name, 'Nama kantor'),
    latitude: numberField(body.latitude, 'Latitude', -90, 90),
    longitude: numberField(body.longitude, 'Longitude', -180, 180),
    radiusMeters: Math.round(numberField(body.radiusMeters, 'Radius (meter)', 10, 5000)),
    isActive: body.isActive !== false,
  };
}

const select = {
  id: true,
  name: true,
  latitude: true,
  longitude: true,
  radiusMeters: true,
  isActive: true,
} as const;

type Office = {
  latitude: { toNumber(): number } | null;
  longitude: { toNumber(): number } | null;
};
const output = <T extends Office>(office: T) => ({
  ...office,
  latitude: office.latitude?.toNumber() ?? null,
  longitude: office.longitude?.toNumber() ?? null,
});

export function officeRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('SUPERADMIN'));

  router.get('/', async (_req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    const offices = await db.workLocation.findMany({
      where: { companyId, deletedAt: null },
      orderBy: { name: 'asc' },
      select,
    });
    successResponse(res, offices.map(output));
  });

  router.post('/', async (req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    const data = officeInput(req.body);
    const office = await db.$transaction(async (tx) => {
      const created = await tx.workLocation.create({
        data: { ...data, companyId, code: randomUUID().slice(0, 8) },
        select,
      });
      await audit(tx, req, res, {
        entityType: 'work_location',
        entityId: created.id,
        action: 'create',
        delta: data,
      });
      return created;
    });
    successResponse(res, output(office), 'Kantor disimpan', 201);
  });

  router.post('/:id', async (req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    const id = idParam(req.params.id);
    const data = officeInput(req.body);
    const office = await db.$transaction(async (tx) => {
      const { count } = await tx.workLocation.updateMany({
        where: { id, companyId, deletedAt: null },
        data,
      });
      if (!count) throw new AppError('Kantor tidak ditemukan', 404);
      await audit(tx, req, res, {
        entityType: 'work_location',
        entityId: id,
        action: 'update',
        delta: data,
      });
      return tx.workLocation.findUniqueOrThrow({ where: { id }, select });
    });
    successResponse(res, output(office), 'Kantor disimpan');
  });

  return router;
}
