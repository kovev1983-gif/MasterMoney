import { createApp } from './app.js';
import { env } from './config/env.js';
import { checkDb, closePool } from './db/pool.js';

const app = createApp();

const server = app.listen(env.PORT, async () => {
  const dbUp = await checkDb();
  console.log(`Сервер запущен: http://localhost:${env.PORT} (${env.NODE_ENV})`);
  console.log(`База данных: ${dbUp ? 'подключена' : 'НЕДОСТУПНА — выполните npm run db:up'}`);
});

async function shutdown(signal: string) {
  console.log(`\n${signal} — останавливаюсь…`);
  server.close(() => void 0);
  await closePool().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
