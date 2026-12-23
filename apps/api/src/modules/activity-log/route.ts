// Menu Aktivitas Superadmin: perubahan data dan absen pada satu tanggal.
import { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { dateField, dayRange } from '../../shared/dates.js';
import { successResponse } from '../../shared/responses/success.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';

const LIMIT = 200;

const LABELS: Record<string, string> = {
  'work_location:create': 'Menambah kantor',
  'work_location:update': 'Mengubah kantor',
  'company:update': 'Mengubah profil perusahaan',
  'employee:create': 'Membuat akun',
  'employee:update': 'Mengubah data',
  'employee:reset_password': 'Mengganti kata sandi',
  'leave_request:create': 'Mengajukan izin/cuti',
  'leave_request:cancel': 'Membatalkan pengajuan',
  'leave_request:approve': 'Menyetujui pengajuan',
  'leave_request:reject': 'Menolak pengajuan',
};

const fullName = (person: { firstName: string; lastName: string }) =>
  `${person.firstName} ${person.lastName}`.trim();

export function activityLogRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('SUPERADMIN'));

  router.get('/', async (req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    const date = dateField(req.query.date, 'Tanggal');
    const { timezone } = await db.company.findUniqueOrThrow({ where: { id: companyId } });
    const range = dayRange(date, timezone);

    const [logs, punches] = await Promise.all([
      db.auditLog.findMany({
        where: {
          occurredAt: range,
          actorUser: { userRoleAsUser: { some: { role: { companyId } } } },
        },
        orderBy: { occurredAt: 'desc' },
        take: LIMIT,
        include: { actorUser: { include: { employee: true } } },
      }),
      db.attendanceEvent.findMany({
        where: { occurredAt: range, attendance: { employee: { companyId } } },
        orderBy: { occurredAt: 'desc' },
        take: LIMIT,
        include: { attendance: { include: { employee: true } }, workLocation: true },
      }),
    ]);

    // Nama objek yang diubah
    const ids = (type: string) =>
      logs.filter((log) => log.entityType === type && log.entityId).map((log) => log.entityId!);
    const [employees, offices, leaves] = await Promise.all([
      db.employee.findMany({ where: { id: { in: ids('employee') }, companyId } }),
      db.workLocation.findMany({ where: { id: { in: ids('work_location') }, companyId } }),
      db.leaveRequest.findMany({
        where: { id: { in: ids('leave_request') }, employee: { companyId } },
        include: { employee: true },
      }),
    ]);
    const targets = new Map<string, string>([
      ...employees.map((row) => [row.id, fullName(row)] as const),
      ...offices.map((row) => [row.id, row.name] as const),
      ...leaves.map((row) => [row.id, fullName(row.employee)] as const),
    ]);

    const rows = [
      ...logs.map((log) => {
        const label = LABELS[`${log.entityType}:${log.action}`] ?? log.action;
        const target = log.entityId ? targets.get(log.entityId) : undefined;
        return {
          id: log.id,
          at: log.occurredAt,
          actor: log.actorUser?.employee
            ? fullName(log.actorUser.employee)
            : (log.actorUser?.email ?? 'Sistem'),
          text: target ? `${label}: ${target}` : label,
        };
      }),
      ...punches.map((event) => ({
        id: event.id,
        at: event.occurredAt,
        actor: fullName(event.attendance.employee),
        text: `Absen ${event.eventType === 'clock_in' ? 'Masuk' : 'Pulang'}${
          event.workLocation ? ` di ${event.workLocation.name}` : ''
        }`,
      })),
    ];
    successResponse(res, {
      timeZone: timezone,
      rows: rows.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, LIMIT),
    });
  });

  return router;
}
