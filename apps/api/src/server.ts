import { createApp } from './app.js';
import { env } from './config/env.js';

createApp().listen(env.PORT, env.HOST, () => {
  console.log('');
  console.log('=======================================');
  console.log(' RHAS API');
  console.log('=======================================');
  console.log(` Running : http://${env.HOST}:${env.PORT}`);
  console.log('=======================================');
});
