import { env } from './src/config/env.js';
import { createApp } from './src/app.js';
import { connectDatabase, closeDatabase } from './src/database/mongodb.js';
import { seedMongoIfEmpty } from './src/database/seedMongo.js';
import { seedStore } from './src/data/seed.js';

await connectDatabase();
if (env.storageMode === 'mongodb') await seedMongoIfEmpty();
else await seedStore();
const server = createApp().listen(env.port, (error) => {
  if (error) throw error;
  console.log(`Pharmacy API listening on http://localhost:${env.port}/api`);
  console.log(`Storage: ${env.storageMode === 'mongodb' ? 'MongoDB' : 'in-memory'}.`);
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  server.close(async () => {
    await closeDatabase();
    process.exit(0);
  });
});
