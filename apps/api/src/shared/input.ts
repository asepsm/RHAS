import { AppError } from '../core/errors/AppError.js';

export function textField(value: unknown, label: string, { min = 1, max = 100 } = {}): string {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length < min || result.length > max) {
    throw new AppError(`${label} harus ${min}-${max} karakter`, 400);
  }
  return result;
}

export function numberField(value: unknown, label: string, min: number, max: number): number {
  const result =
    typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(result) || result < min || result > max) {
    throw new AppError(`${label} harus angka antara ${min} dan ${max}`, 400);
  }
  return result;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function idParam(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new AppError('Tidak ditemukan', 404);
  return value;
}
