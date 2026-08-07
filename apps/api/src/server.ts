import app from './app.js';
import { env } from './config/env.js';

app.listen(env.PORT, () => {
  console.log('');
  console.log('=======================================');
  console.log(' RHAS API');
  console.log('=======================================');
  console.log(` Running : http://localhost:${env.PORT}`);
  console.log('=======================================');
});
