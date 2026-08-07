import { env } from '../../config/env.js';
import { logger } from '../logger/index.js';

export function printBanner() {
  logger.info('=======================================');
  logger.info(' RHAS API');
  logger.info('=======================================');
  logger.info(` Running : http://localhost:${env.PORT}`);
  logger.info('=======================================');
}
