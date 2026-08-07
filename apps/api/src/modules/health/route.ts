import { Router, type Router as ExpressRouter } from 'express';
import { healthController } from './controller.js';

const router: ExpressRouter = Router();

router.get('/', healthController);

export default router;
