import { Router, type Router as ExpressRouter } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { db } from '../../core/db.js';
import { AppError } from '../../core/errors/AppError.js';
import { successResponse } from '../../shared/responses/success.js';
import { hashPassword, verifyPassword } from './password.js';
import { endSession, requireAuth, startSession } from './session.js';
import { findById, findByLogin, toSessionUser, type SessionUser } from './user.js';

export const MIN_PASSWORD = 10;
const MAX_PASSWORD = 200;

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const loginName = (body: unknown) =>
  text((body as { login?: unknown } | undefined)?.login)
    .trim()
    .toLowerCase();

// Hanya percobaan gagal yang dihitung
const limiter = (limit: number, perAccount: boolean) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) =>
      ipKeyGenerator(req.ip ?? '') + (perAccount ? `|${loginName(req.body)}` : ''),
    message: { success: false, message: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' },
  });

export function authRoutes(): ExpressRouter {
  const router: ExpressRouter = Router();
  // Dipakai saat akun tidak ditemukan, supaya lama prosesnya sama
  const dummyHash = hashPassword('akun-tidak-ada');

  router.post('/login', limiter(50, false), limiter(5, true), async (req, res) => {
    const login = loginName(req.body);
    const password = text(req.body?.password);
    if (!login || !password || password.length > MAX_PASSWORD) {
      throw new AppError('Isi email atau username dan kata sandi', 400);
    }
    const record = await findByLogin(login);
    const valid = await verifyPassword(password, record?.passwordHash ?? (await dummyHash));
    const user = record && valid ? toSessionUser(record) : null;
    if (!record || !user) throw new AppError('Email/username atau kata sandi salah', 401);

    await db.user.update({ where: { id: record.id }, data: { lastLoginAt: new Date() } });
    await startSession(res, record.id, record.passwordHash);
    successResponse(res, user);
  });

  router.post('/logout', (_req, res) => {
    endSession(res);
    successResponse(res, null);
  });

  router.get('/me', requireAuth, (_req, res) => {
    successResponse(res, res.locals.user as SessionUser);
  });

  router.post('/password', requireAuth, limiter(5, false), async (req, res) => {
    const current = text(req.body?.currentPassword);
    const next = text(req.body?.newPassword);
    if (next.length < MIN_PASSWORD || next.length > MAX_PASSWORD) {
      throw new AppError(`Kata sandi baru minimal ${MIN_PASSWORD} karakter`, 400);
    }
    const record = await findById((res.locals.user as SessionUser).id);
    if (!record || !(await verifyPassword(current, record.passwordHash))) {
      throw new AppError('Kata sandi lama salah', 400);
    }
    const passwordHash = await hashPassword(next);
    await db.user.update({ where: { id: record.id }, data: { passwordHash } });
    await startSession(res, record.id, passwordHash);
    successResponse(res, null, 'Kata sandi diganti');
  });

  return router;
}
