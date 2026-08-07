import { Router } from 'express';

const router = Router();

router.get('/health', (_, res) => {
  res.json({
    success: true,
    message: 'RHAS API Running',
    version: '1.0.0-alpha',
    timestamp: new Date(),
  });
});

export default router;