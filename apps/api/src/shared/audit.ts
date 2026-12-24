import type { Request, Response } from 'express';
import type { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../modules/auth/user.js';

/** Catat di transaksi yang sama dengan perubahannya. Jangan masukkan kata sandi ke delta. */
export function audit(
  tx: Prisma.TransactionClient,
  req: Request,
  res: Response,
  entry: { entityType: string; entityId: string; action: string; delta?: Prisma.InputJsonObject },
) {
  return tx.auditLog.create({
    data: {
      ...entry,
      actorUserId: (res.locals.user as SessionUser).id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']?.slice(0, 300),
    },
  });
}
