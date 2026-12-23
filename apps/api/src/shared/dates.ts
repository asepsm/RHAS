import { AppError } from '../core/errors/AppError.js';

export const DAY_MS = 86_400_000;

/** "YYYY-MM-DD" menjadi tengah malam UTC, format kolom DATE. */
export function dateField(value: unknown, label: string): Date {
  const text = typeof value === 'string' ? value : '';
  const date = new Date(`${text}T00:00:00Z`);
  // Perbandingan ulang menolak tanggal seperti 30 Februari
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new AppError(`${label} tidak valid`, 400);
  }
  return date;
}

export const isoDay = (date: Date) => date.toISOString().slice(0, 10);

function offsetMs(at: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(at)
      .map((part) => [part.type, Number(part.value)]),
  );
  const local = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return local - Math.floor(at.getTime() / 1000) * 1000;
}

/** Rentang waktu satu tanggal menurut zona waktu perusahaan. */
export function dayRange(day: Date, timeZone: string): { gte: Date; lt: Date } {
  const start = (value: Date) => new Date(value.getTime() - offsetMs(value, timeZone));
  return { gte: start(day), lt: start(new Date(day.getTime() + DAY_MS)) };
}
