import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { connectDatabase } from './database.ts';

const config = loadConfig();
await connectDatabase(config.MONGODB_URI);

createApp({ jwtSecret: config.JWT_SECRET }).listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`Duka API: http://localhost:${config.PORT}/graphql`);
});
