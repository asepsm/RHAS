// Superadmin mengelola Pegawai dan Admin/HRD. Admin/HRD hanya mengelola Pegawai.
import { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import { Prisma } from '../../generated/prisma/client.js';
import { audit } from '../../shared/audit.js';
import { idParam, textField } from '../../shared/input.js';
import { successResponse } from '../../shared/responses/success.js';
import { hashPassword } from '../auth/password.js';
import { ROLES, ROLE_NAMES, type RoleCode } from '../auth/roles.js';
import { MIN_PASSWORD } from '../auth/route.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';

const manageable = (actor: SessionUser): RoleCode[] =>
  actor.role === 'SUPERADMIN' ? ['HR_ADMIN', 'EMPLOYEE'] : ['EMPLOYEE'];

const password = (value: unknown) => {
  const result = typeof value === 'string' ? value : '';
  if (result.length < MIN_PASSWORD || result.length > 200) {
    throw new AppError(`Kata sandi minimal ${MIN_PASSWORD} karakter`, 400);
  }
  return result;
};

function profile(body: Record<string, unknown> = {}) {
  return {
    firstName: textField(body.firstName, 'Nama depan'),
    lastName: textField(body.lastName ?? '', 'Nama belakang', { min: 0 }),
    employeeNumber: textField(body.employeeNumber ?? '', 'NIP', { min: 0, max: 40 }) || null,
  };
}

const include = {
  userAsEmployee: {
    include: { userRoleAsUser: { include: { role: true } } },
  },
} satisfies Prisma.EmployeeInclude;

type Row = Prisma.EmployeeGetPayload<{ include: typeof include }>;

function output(employee: Row) {
  const account = employee.userAsEmployee[0];
  const codes = account?.userRoleAsUser.map((entry) => entry.role.code) ?? [];
  return {
    id: employee.id,
    firstName: employee.firstName,
    lastName: employee.lastName,
    employeeNumber: employee.employeeNumber,
    email: account?.email ?? employee.email,
    role: ROLES.find((role) => codes.includes(role)) ?? null,
    isActive: account?.isActive ?? false,
  };
}

async function findManageable(actor: SessionUser, id: string) {
  const employee = await db.employee.findFirst({
    where: { id, companyId: actor.companyId },
    include,
  });
  const account = employee?.userAsEmployee[0];
  const role = employee && output(employee).role;
  if (!employee || !account || !role) throw new AppError('Pegawai tidak ditemukan', 404);
  if (!manageable(actor).includes(role)) throw new AppError('Anda tidak punya akses', 403);
  return { employee, account };
}

function duplicate(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new AppError('Email atau NIP sudah dipakai', 409);
  }
  throw error;
}

export function employeeRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('SUPERADMIN', 'HR_ADMIN'));

  router.get('/', async (_req, res) => {
    const actor = res.locals.user as SessionUser;
    const employees = await db.employee.findMany({
      where: { companyId: actor.companyId },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      include,
    });
    const allowed = manageable(actor);
    successResponse(
      res,
      employees.map(output).filter((row) => row.role && allowed.includes(row.role)),
    );
  });

  router.post('/', async (req, res) => {
    const actor = res.locals.user as SessionUser;
    const data = profile(req.body);
    const email = textField(req.body?.email, 'Email', { min: 5, max: 150 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('Email tidak valid', 400);
    const role = manageable(actor).find((code) => code === req.body?.role);
    if (!role) throw new AppError('Peran tidak diizinkan', 403);
    const passwordHash = await hashPassword(password(req.body?.password));

    const created = await db
      .$transaction(async (tx) => {
        const record = await tx.role.upsert({
          where: { companyId_code: { companyId: actor.companyId, code: role } },
          update: {},
          create: { companyId: actor.companyId, code: role, name: ROLE_NAMES[role] },
        });
        const employee = await tx.employee.create({
          data: { ...data, email, companyId: actor.companyId, employmentStatus: 'active' },
        });
        await tx.user.create({
          data: {
            email,
            passwordHash,
            employeeId: employee.id,
            userRoleAsUser: { create: { roleId: record.id, assignedByUserId: actor.id } },
          },
        });
        await audit(tx, req, res, {
          entityType: 'employee',
          entityId: employee.id,
          action: 'create',
          delta: { ...data, email, role },
        });
        return tx.employee.findUniqueOrThrow({ where: { id: employee.id }, include });
      })
      .catch(duplicate);
    successResponse(res, output(created), 'Akun dibuat', 201);
  });

  router.post('/:id', async (req, res) => {
    const actor = res.locals.user as SessionUser;
    const { employee, account } = await findManageable(actor, idParam(req.params.id));
    const data = profile(req.body);
    const isActive = req.body?.isActive !== false;
    const updated = await db
      .$transaction(async (tx) => {
        await tx.employee.update({
          where: { id: employee.id },
          data: { ...data, employmentStatus: isActive ? 'active' : 'suspended' },
        });
        await tx.user.update({ where: { id: account.id }, data: { isActive } });
        await audit(tx, req, res, {
          entityType: 'employee',
          entityId: employee.id,
          action: 'update',
          delta: { ...data, isActive },
        });
        return tx.employee.findUniqueOrThrow({ where: { id: employee.id }, include });
      })
      .catch(duplicate);
    successResponse(res, output(updated), 'Data pegawai disimpan');
  });

  router.post('/:id/password', async (req, res) => {
    const actor = res.locals.user as SessionUser;
    const { employee, account } = await findManageable(actor, idParam(req.params.id));
    const passwordHash = await hashPassword(password(req.body?.password));
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: account.id }, data: { passwordHash } });
      await audit(tx, req, res, {
        entityType: 'employee',
        entityId: employee.id,
        action: 'reset_password',
      });
    });
    successResponse(res, null, 'Kata sandi diganti');
  });

  return router;
}
