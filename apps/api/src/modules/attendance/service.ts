import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { distanceMeters, workDate } from './geo.js';

// Akurasi GPS yang lebih buruk dari ini ditolak
export const MAX_ACCURACY_METERS = 100;
// Absen masuk yang belum ditutup masih bisa Pulang selama ini (shift lewat tengah malam)
const OPEN_HOURS = 16;

export interface Position {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export async function nearestOffice(companyId: string, position: Position) {
  const offices = await db.workLocation.findMany({
    where: {
      companyId,
      isActive: true,
      deletedAt: null,
      latitude: { not: null },
      longitude: { not: null },
    },
  });
  const ranked = offices
    .map((office) => {
      const distance = distanceMeters(position, {
        latitude: office.latitude!.toNumber(),
        longitude: office.longitude!.toNumber(),
      });
      return {
        id: office.id,
        name: office.name,
        radiusMeters: office.radiusMeters,
        distanceMeters: Math.round(distance),
        inside: distance <= office.radiusMeters,
      };
    })
    // Kantor yang areanya mencakup posisi didahulukan, lalu yang terdekat
    .sort((a, b) => Number(b.inside) - Number(a.inside) || a.distanceMeters - b.distanceMeters);
  return ranked[0] ?? null;
}

type Tx = Prisma.TransactionClient;

/** Catatan yang masih terbuka, atau catatan hari ini. */
export async function currentAttendance(tx: Tx, employeeId: string, timeZone: string, now: Date) {
  const include = { attendanceEventAsAttendance: { orderBy: { occurredAt: 'asc' } } } as const;
  const open = await tx.attendance.findFirst({
    where: {
      employeeId,
      attendanceEventAsAttendance: {
        some: {
          eventType: 'clock_in',
          occurredAt: { gte: new Date(now.getTime() - OPEN_HOURS * 3_600_000) },
        },
        none: { eventType: 'clock_out' },
      },
    },
    orderBy: { workDate: 'desc' },
    include,
  });
  return (
    open ??
    tx.attendance.findUnique({
      where: { employeeId_workDate: { employeeId, workDate: workDate(now, timeZone) } },
      include,
    })
  );
}

export async function clock(input: {
  companyId: string;
  employeeId: string;
  timeZone: string;
  type: 'clock_in' | 'clock_out';
  position: Position;
}) {
  const { companyId, employeeId, timeZone, type, position } = input;
  if (position.accuracy > MAX_ACCURACY_METERS) {
    throw new AppError(
      `GPS belum akurat (±${Math.round(position.accuracy)} m). Coba di tempat lebih terbuka.`,
      422,
    );
  }
  const office = await nearestOffice(companyId, position);
  if (!office) throw new AppError('Belum ada kantor aktif. Hubungi Superadmin.', 422);
  if (!office.inside) {
    throw new AppError(
      `Anda di luar radius. Jarak ke ${office.name} ${office.distanceMeters} m, batas ${office.radiusMeters} m.`,
      422,
    );
  }

  await db.$transaction(async (tx) => {
    // Mencegah dua ketukan bersamaan tercatat dua kali
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${employeeId}))`;
    const now = new Date();
    let attendance = await currentAttendance(tx, employeeId, timeZone, now);
    const has = (eventType: string) =>
      attendance?.attendanceEventAsAttendance.some((event) => event.eventType === eventType);

    if (type === 'clock_in' && has('clock_in')) {
      throw new AppError('Anda sudah absen Masuk', 409);
    }
    if (type === 'clock_out' && !has('clock_in')) {
      throw new AppError('Anda belum absen Masuk', 409);
    }
    if (type === 'clock_out' && has('clock_out')) {
      throw new AppError('Anda sudah absen Pulang', 409);
    }

    const status = type === 'clock_in' ? 'partial' : 'present';
    attendance = attendance
      ? await tx.attendance.update({
          where: { id: attendance.id },
          data: { status },
          include: { attendanceEventAsAttendance: true },
        })
      : await tx.attendance.create({
          data: { employeeId, workDate: workDate(now, timeZone), status },
          include: { attendanceEventAsAttendance: true },
        });
    await tx.attendanceEvent.create({
      data: {
        attendanceId: attendance.id,
        workLocationId: office.id,
        eventType: type,
        occurredAt: now,
        latitude: position.latitude,
        longitude: position.longitude,
        accuracy: position.accuracy,
        distanceMeters: office.distanceMeters,
      },
    });
  });
}
