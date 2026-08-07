import { Response } from 'express';

export function successResponse<T>(res: Response, data: T, message = 'Success', status = 200) {
  return res.status(status).json({
    success: true,
    message,
    data,
  });
}
