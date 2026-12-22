// Pengajuan Pegawai disetujui Admin/HRD. Pengajuan Admin/HRD disetujui Superadmin.
import { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { audit } from '../../shared/audit.js';
import { idParam, textField } from '../../shared/input.js';
import { successResponse } from '../../shared/responses/success.js';
import { ROLE_NAMES } from '../auth/roles.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';
import { workDate } from '../attendance/geo.js';

const DAY = 86_400_000;
const MAX_DAYS = 90;
// Izin atau sakit boleh diajukan menyusul sampai sekian hari
const MAX_BACKDATE_DAYS = 30;
const DEFAULT_TYPES = [
  { code: 'CUTI', name: 'Cuti Tahunan', isPaid: true },
  { code: 'IZIN', name: 'Izin', isPaid: false },
  { code: 'SAKIT', name: 'Sakit', isPaid: true },
];

function dateField(value: unknown, label: string): Date {
  const text = typeof value === 'string' ? value : '';
  const date = new Date(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(date.getTime())) {
    throw new AppError(`${label} tidak valid`, 400);
  }
  // Menolak tanggal seperti 30 Februari
  if (date.toISOString().slice(0, 10) !== text) throw new AppError(`${label} tidak valid`, 400);
  return date;
}

const include = {
  leaveType: true,
  employee: true,
  approvalRequestAsLeaveRequest: { include: { approvalStepAsApprovalRequest: true } },
} satisfies Prisma.LeaveRequestInclude;

type Row = Prisma.LeaveRequestGetPayload<{ include: typeof include }>;

const output = (row: Row) => ({
  id: row.id,
  employeeName: `${row.employee.firstName} ${row.employee.lastName}`.trim(),
  type: row.leaveType.name,
  startDate: row.startDate.toISOString().slice(0, 10),
  endDate: row.endDate.toISOString().slice(0, 10),
  days: row.numberOfDays.toNumber(),
  reason: row.reason,
  status: row.status,
  notes: row.approvalRequestAsLeaveRequest?.approvalStepAsApprovalRequest[0]?.notes ?? null,
});

function applicant(user: SessionUser) {
  if (!user.employeeId) throw new AppError('Akun ini tidak terdaftar sebagai pegawai', 403);
  return user.employeeId;
}

export function leaveRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('EMPLOYEE', 'HR_ADMIN'));

  router.get('/types', async (_req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    await db.leaveType.createMany({
      data: DEFAULT_TYPES.map((type) => ({ ...type, companyId })),
      skipDuplicates: true,
    });
    successResponse(
      res,
      await db.leaveType.findMany({
        where: { companyId, isActive: true, deletedAt: null },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    );
  });

  router.get('/', async (_req, res) => {
    const employeeId = applicant(res.locals.user as SessionUser);
    const rows = await db.leaveRequest.findMany({
      where: { employeeId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include,
    });
    successResponse(res, rows.map(output));
  });

  router.post('/', async (req, res) => {
    const user = res.locals.user as SessionUser;
    const employeeId = applicant(user);
    const leaveTypeId = idParam(req.body?.leaveTypeId);
    const startDate = dateField(req.body?.startDate, 'Tanggal mulai');
    const endDate = dateField(req.body?.endDate, 'Tanggal selesai');
    const reason = textField(req.body?.reason, 'Alasan', { min: 3, max: 500 });

    const company = await db.company.findUniqueOrThrow({ where: { id: user.companyId } });
    const today = workDate(new Date(), company.timezone).getTime();
    const days = (endDate.getTime() - startDate.getTime()) / DAY + 1;
    if (days < 1) throw new AppError('Tanggal selesai sebelum tanggal mulai', 400);
    if (days > MAX_DAYS) throw new AppError(`Paling lama ${MAX_DAYS} hari`, 400);
    if (startDate.getTime() < today - MAX_BACKDATE_DAYS * DAY) {
      throw new AppError(`Tanggal mulai paling lama ${MAX_BACKDATE_DAYS} hari lalu`, 400);
    }
    const type = await db.leaveType.findFirst({
      where: { id: leaveTypeId, companyId: user.companyId, isActive: true, deletedAt: null },
    });
    if (!type) throw new AppError('Jenis pengajuan tidak ditemukan', 400);

    const reviewer = user.role === 'HR_ADMIN' ? 'SUPERADMIN' : 'HR_ADMIN';
    const created = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${employeeId}))`;
      const overlap = await tx.leaveRequest.findFirst({
        where: {
          employeeId,
          status: { in: ['pending', 'approved'] },
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
      });
      if (overlap) throw new AppError('Sudah ada pengajuan di tanggal tersebut', 409);

      const role = await tx.role.upsert({
        where: { companyId_code: { companyId: user.companyId, code: reviewer } },
        update: {},
        create: { companyId: user.companyId, code: reviewer, name: ROLE_NAMES[reviewer] },
      });
      const leave = await tx.leaveRequest.create({
        data: {
          employeeId,
          leaveTypeId,
          createdByUserId: user.id,
          startDate,
          endDate,
          numberOfDays: days,
          reason,
          status: 'pending',
          approvalRequestAsLeaveRequest: {
            create: {
              createdByUserId: user.id,
              approvalStepAsApprovalRequest: { create: { stepOrder: 1, reviewerRoleId: role.id } },
            },
          },
        },
        include,
      });
      await audit(tx, req, res, {
        entityType: 'leave_request',
        entityId: leave.id,
        action: 'create',
      });
      return leave;
    });
    successResponse(res, output(created), 'Pengajuan terkirim', 201);
  });

  router.post('/:id/cancel', async (req, res) => {
    const employeeId = applicant(res.locals.user as SessionUser);
    const id = idParam(req.params.id);
    await db.$transaction(async (tx) => {
      const { count } = await tx.leaveRequest.updateMany({
        where: { id, employeeId, status: 'pending' },
        data: { status: 'cancelled' },
      });
      if (!count) throw new AppError('Pengajuan tidak bisa dibatalkan', 409);
      await tx.approvalRequest.update({
        where: { leaveRequestId: id },
        data: { status: 'cancelled' },
      });
      await audit(tx, req, res, { entityType: 'leave_request', entityId: id, action: 'cancel' });
    });
    successResponse(res, null, 'Pengajuan dibatalkan');
  });

  return router;
}

/** Pengajuan yang menunggu keputusan peran ini. */
const waitingFor = (user: SessionUser): Prisma.LeaveRequestWhereInput => ({
  status: 'pending',
  employee: { companyId: user.companyId },
  // Tidak ada yang boleh memutuskan pengajuannya sendiri
  ...(user.employeeId ? { employeeId: { not: user.employeeId } } : {}),
  approvalRequestAsLeaveRequest: {
    approvalStepAsApprovalRequest: {
      some: { status: 'pending', reviewerRole: { code: user.role } },
    },
  },
});

export function approvalRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('HR_ADMIN', 'SUPERADMIN'));

  router.get('/', async (_req, res) => {
    const rows = await db.leaveRequest.findMany({
      where: waitingFor(res.locals.user as SessionUser),
      orderBy: { createdAt: 'asc' },
      include,
    });
    successResponse(res, rows.map(output));
  });

  router.post('/:id', async (req, res) => {
    const user = res.locals.user as SessionUser;
    const id = idParam(req.params.id);
    const decision = req.body?.decision;
    if (decision !== 'approved' && decision !== 'rejected') {
      throw new AppError('Keputusan tidak valid', 400);
    }
    const notes = textField(req.body?.notes ?? '', 'Catatan', { min: 0, max: 500 }) || null;

    await db.$transaction(async (tx) => {
      // Syarat diulang di dalam update supaya dua keputusan bersamaan tidak sama-sama tersimpan
      const { count } = await tx.leaveRequest.updateMany({
        where: { id, ...waitingFor(user) },
        data: { status: decision },
      });
      if (!count) throw new AppError('Pengajuan tidak ditemukan atau sudah diputuskan', 409);
      const approval = await tx.approvalRequest.update({
        where: { leaveRequestId: id },
        data: { status: decision },
      });
      await tx.approvalStep.updateMany({
        where: { approvalRequestId: approval.id, status: 'pending' },
        data: { status: decision, decidedByUserId: user.id, decidedAt: new Date(), notes },
      });
      await audit(tx, req, res, {
        entityType: 'leave_request',
        entityId: id,
        action: decision === 'approved' ? 'approve' : 'reject',
      });
    });
    successResponse(res, null, 'Keputusan disimpan');
  });

  return router;
}
