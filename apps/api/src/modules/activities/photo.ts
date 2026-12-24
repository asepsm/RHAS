// Foto disimpan di disk dengan nama acak. Hanya JPEG; aplikasi mengubah foto ke JPEG sebelum kirim.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors/AppError.js';
import { logger } from '../../core/logger/index.js';

const MAX_BYTES = 2 * 1024 * 1024;
const PREFIX = 'data:image/jpeg;base64,';

const pathOf = (name: string) => join(env.UPLOAD_DIR, basename(name));

export async function savePhoto(value: unknown): Promise<string> {
  if (typeof value !== 'string' || !value.startsWith(PREFIX)) {
    throw new AppError('Foto harus berupa gambar JPEG', 400);
  }
  const data = Buffer.from(value.slice(PREFIX.length), 'base64');
  // Isi berkas diperiksa, tidak hanya label jenisnya
  if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) {
    throw new AppError('Foto harus berupa gambar JPEG', 400);
  }
  if (data.length > MAX_BYTES) throw new AppError('Ukuran foto paling besar 2 MB', 400);
  const name = `${randomUUID()}.jpg`;
  await mkdir(env.UPLOAD_DIR, { recursive: true });
  await writeFile(pathOf(name), data, { mode: 0o600 });
  return name;
}

export async function readPhoto(name: string): Promise<Buffer> {
  try {
    return await readFile(pathOf(name));
  } catch {
    throw new AppError('Foto tidak ditemukan', 404);
  }
}

export async function removePhoto(name: string) {
  await rm(pathOf(name), { force: true }).catch((error: unknown) =>
    logger.warn('Foto gagal dihapus', error),
  );
}
