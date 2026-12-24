import { createHash } from 'node:crypto';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors/AppError.js';
import type { RoleCode } from './roles.js';
import { findById, toSessionUser, type SessionUser } from './user.js';

const COOKIE = 'rhas_session';
const MAX_AGE_SECONDS = 12 * 60 * 60;
const secret = new TextEncoder().encode(env.JWT_SECRET);
const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: env.IS_PRODUCTION,
  path: '/api',
};

// Ikut berubah saat kata sandi diganti, sehingga sesi lama tidak berlaku
const fingerprint = (passwordHash: string) =>
  createHash('sha256').update(passwordHash).digest('base64url').slice(0, 22);

export async function startSession(res: Response, userId: string, passwordHash: string) {
  const token = await new SignJWT({ pv: fingerprint(passwordHash) })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secret);
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: MAX_AGE_SECONDS * 1000 });
}

export function endSession(res: Response) {
  res.clearCookie(COOKIE, cookieOptions);
}

function readToken(req: Request): string | undefined {
  const entry = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`));
  return entry?.slice(COOKIE.length + 1);
}

async function resolveUser(token: string): Promise<SessionUser | null> {
  let claims;
  try {
    claims = (await jwtVerify(token, secret, { algorithms: ['HS256'] })).payload;
  } catch {
    return null;
  }
  if (!claims.sub) return null;
  // Dibaca dari database tiap permintaan agar penonaktifan akun langsung berlaku
  const user = await findById(claims.sub);
  if (!user || fingerprint(user.passwordHash) !== claims.pv) return null;
  return toSessionUser(user);
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const token = readToken(req);
  const user = token ? await resolveUser(token) : null;
  if (!user) throw new AppError('Silakan masuk terlebih dahulu', 401);
  res.locals.user = user;
  next();
};

export const requireRole =
  (...roles: RoleCode[]): RequestHandler =>
  (_req, res, next) => {
    const user = res.locals.user as SessionUser | undefined;
    if (!user || !roles.includes(user.role)) {
      throw new AppError('Anda tidak punya akses', 403);
    }
    next();
  };
