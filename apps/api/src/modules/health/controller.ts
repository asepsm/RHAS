import { Request, Response } from 'express';
import { successResponse } from '../../shared/responses/success.js';

export function healthController(req: Request, res: Response) {
  return successResponse(res, {
    service: 'RHAS API',
    version: '1.0.0',
    status: 'OK',
  });
}
