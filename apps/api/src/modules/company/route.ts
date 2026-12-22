import { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import { audit } from '../../shared/audit.js';
import { textField } from '../../shared/input.js';
import { successResponse } from '../../shared/responses/success.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';

const select = { name: true, timezone: true } as const;

function timezone(value: unknown) {
  const zone = textField(value, 'Zona waktu', { max: 60 });
  try {
    new Intl.DateTimeFormat('id', { timeZone: zone });
  } catch {
    throw new AppError('Zona waktu tidak dikenal', 400);
  }
  return zone;
}

export function companyRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('SUPERADMIN'));

  router.get('/', async (_req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    successResponse(res, await db.company.findUniqueOrThrow({ where: { id: companyId }, select }));
  });

  router.post('/', async (req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    const data = {
      name: textField(req.body?.name, 'Nama perusahaan'),
      timezone: timezone(req.body?.timezone),
    };
    const company = await db.$transaction(async (tx) => {
      const updated = await tx.company.update({ where: { id: companyId }, data, select });
      await audit(tx, req, res, {
        entityType: 'company',
        entityId: companyId,
        action: 'update',
        delta: data,
      });
      return updated;
    });
    successResponse(res, company, 'Profil perusahaan disimpan');
  });

  return router;
}
