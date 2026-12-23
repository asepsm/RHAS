import { Router, type Router as ExpressRouter } from 'express';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import { dateField, isoDay } from '../../shared/dates.js';
import { successResponse } from '../../shared/responses/success.js';
import { requireAuth, requireRole } from '../auth/session.js';
import type { SessionUser } from '../auth/user.js';

const events = { attendanceEventAsAttendance: { orderBy: { occurredAt: 'asc' } } } as const;

type Events = { eventType: string; occurredAt: Date }[];
const at = (list: Events, type: string) =>
  list.find((event) => event.eventType === type)?.occurredAt ?? null;

const times = (list: Events) => ({
  clockIn: at(list, 'clock_in'),
  clockOut: at(list, 'clock_out'),
});

const timeZoneOf = async (companyId: string) =>
  (await db.company.findUniqueOrThrow({ where: { id: companyId } })).timezone;

export function historyRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  router.use(requireAuth, requireRole('EMPLOYEE', 'HR_ADMIN'));

  // Riwayat sendiri per bulan
  router.get('/', async (req, res) => {
    const user = res.locals.user as SessionUser;
    if (!user.employeeId) throw new AppError('Akun ini tidak terdaftar sebagai pegawai', 403);
    const from = dateField(`${String(req.query.month)}-01`, 'Bulan');
    const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
    const [attendance, leaves] = await Promise.all([
      db.attendance.findMany({
        where: { employeeId: user.employeeId, workDate: { gte: from, lte: to } },
        include: events,
      }),
      db.leaveRequest.findMany({
        where: {
          employeeId: user.employeeId,
          status: 'approved',
          startDate: { lte: to },
          endDate: { gte: from },
        },
        include: { leaveType: true },
      }),
    ]);
    const rows = [
      ...attendance.map((row) => ({
        date: isoDay(row.workDate),
        leave: null as string | null,
        ...times(row.attendanceEventAsAttendance),
      })),
      ...leaves.map((row) => ({
        date: isoDay(row.startDate < from ? from : row.startDate),
        leave: `${row.leaveType.name}${
          row.startDate.getTime() === row.endDate.getTime() ? '' : ` sampai ${isoDay(row.endDate)}`
        }`,
        clockIn: null,
        clockOut: null,
      })),
    ];
    successResponse(res, {
      timeZone: await timeZoneOf(user.companyId),
      rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    });
  });

  // Kehadiran semua pegawai pada satu tanggal, untuk Admin/HRD
  router.get('/team', requireRole('HR_ADMIN'), async (req, res) => {
    const { companyId } = res.locals.user as SessionUser;
    const date = dateField(req.query.date, 'Tanggal');
    const employees = await db.employee.findMany({
      where: {
        companyId,
        employmentStatus: 'active',
        userAsEmployee: {
          some: { userRoleAsUser: { some: { role: { code: 'EMPLOYEE' } } } },
        },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      include: {
        attendanceAsEmployee: { where: { workDate: date }, include: events },
        leaveRequestAsEmployee: {
          where: { status: 'approved', startDate: { lte: date }, endDate: { gte: date } },
          include: { leaveType: true },
        },
      },
    });
    successResponse(res, {
      timeZone: await timeZoneOf(companyId),
      rows: employees.map((employee) => ({
        id: employee.id,
        name: `${employee.firstName} ${employee.lastName}`.trim(),
        leave: employee.leaveRequestAsEmployee[0]?.leaveType.name ?? null,
        ...times(employee.attendanceAsEmployee[0]?.attendanceEventAsAttendance ?? []),
      })),
    });
  });

  return router;
}
