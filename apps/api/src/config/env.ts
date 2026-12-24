import { fileURLToPath } from 'node:url';
import * as dotenv from 'dotenv';

dotenv.config();

const jwtSecret = process.env.JWT_SECRET ?? '';
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET wajib diisi, minimal 32 karakter');
}

const NODE_ENV = process.env.NODE_ENV || 'development';

export const env = {
  PORT: Number(process.env.PORT) || 9023,
  // Hanya localhost: akses dari luar lewat Cloudflare Tunnel
  HOST: process.env.HOST || '127.0.0.1',
  NODE_ENV,
  IS_PRODUCTION: NODE_ENV === 'production',
  JWT_SECRET: jwtSecret,
  // Foto kegiatan. Harus ikut dicadangkan bersama database.
  UPLOAD_DIR: process.env.UPLOAD_DIR || fileURLToPath(new URL('../../uploads', import.meta.url)),
};
