import * as dotenv from 'dotenv';

dotenv.config();

export const env = {
  PORT: Number(process.env.PORT) || 3002,
  NODE_ENV: process.env.NODE_ENV || 'development',
};
