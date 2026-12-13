/**
 * Тестовый стенд: отдельная база, свой сервер и свой клиент.
 *
 * Прогоны создают учётные записи, категории, бюджеты и операции.
 * Все проверки работают с отдельной тестовой базой.
 *
 * | Что | Основной | Стенд |
 * |---|---|---|
 * | База | moneysave | moneysave_test |
 * | Сервер | 3200 | 3290 |
 * | Клиент | 8082 и 5300 | 5390 |
 *
 * Запуск: node e2e/stack.mjs [--reset] [--password-login=on|off]
 *   --reset             пересоздать тестовую базу с нуля
 *   --password-login    включить вход по паролю, по умолчанию off
 *
 * Общий пакет должен быть собран: npm run build:shared.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const TEST_DB = 'moneysave_test';
const SERVER_PORT = 3290;
const CLIENT_PORT = 5390;

const args = process.argv.slice(2);
const reset = args.includes('--reset');
const passwordLoginArg = args.find((a) => a.startsWith('--password-login='));
const passwordLogin = passwordLoginArg ? passwordLoginArg.split('=')[1] : 'off';
if (passwordLogin !== 'on' && passwordLogin !== 'off') {
  console.error('--password-login принимает только on или off');
  process.exit(2);
}

// Адреса базы собираются из основного DATABASE_URL: логин, пароль и порт
// те же, меняется только имя базы.
const base = new URL(process.env.DATABASE_URL ?? 'postgres://money:money@localhost:5436/moneysave');
const adminUrl = new URL(base);
adminUrl.pathname = '/postgres';
const testUrl = new URL(base);
testUrl.pathname = `/${TEST_DB}`;

const tsxCli = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const viteCli = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
for (const cli of [tsxCli, viteCli]) {
  if (!existsSync(cli)) {
    console.error(`Не найден ${cli}. Выполните npm install в корне приложения.`);
    process.exit(2);
  }
}

async function prepareDatabase() {
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    if (reset) {
      await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
      console.log(`База ${TEST_DB} удалена`);
    }
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [TEST_DB]);
    if (!exists.rowCount) {
      await admin.query(`CREATE DATABASE ${TEST_DB}`);
      console.log(`База ${TEST_DB} заведена`);
    }
  } finally {
    await admin.end();
  }
}

const children = [];

function start(name, cliArgs, cwd, extraEnv) {
  const child = spawn(process.execPath, cliArgs, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const prefix = `[${name}] `;
  child.stdout.on('data', (d) => process.stdout.write(prefix + d.toString()));
  child.stderr.on('data', (d) => process.stderr.write(prefix + d.toString()));
  children.push(child);
  return child;
}

function waitExit(child) {
  return new Promise((resolve) => child.on('exit', (code) => resolve(code)));
}

async function waitFor(url, label) {
  for (let i = 0; i < 90; i += 1) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // ещё не поднялся
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${label} не поднялся за полторы минуты`);
}

function stopAll() {
  for (const child of children) child.kill();
}

process.on('SIGINT', () => {
  stopAll();
  process.exit(0);
});
process.on('SIGTERM', () => {
  stopAll();
  process.exit(0);
});

const serverEnv = {
  NODE_ENV: 'development',
  PORT: String(SERVER_PORT),
  DATABASE_URL: testUrl.toString(),
  CLIENT_ORIGIN: `http://127.0.0.1:${CLIENT_PORT}`,
  PASSWORD_LOGIN: passwordLogin,
};

try {
  await prepareDatabase();

  const migrate = start('migrate', [tsxCli, 'server/src/db/migrate.ts'], ROOT, serverEnv);
  if ((await waitExit(migrate)) !== 0) throw new Error('Миграции тестовой базы не применились');

  start('server', [tsxCli, 'server/src/index.ts'], ROOT, serverEnv);
  start('client', [viteCli], path.join(ROOT, 'client'), {
    MSV_CLIENT_PORT: String(CLIENT_PORT),
    MSV_SERVER_PORT: String(SERVER_PORT),
  });

  await waitFor(`http://127.0.0.1:${SERVER_PORT}/api/health`, 'Сервер стенда');
  await waitFor(`http://127.0.0.1:${CLIENT_PORT}/`, 'Клиент стенда');

  console.log('');
  console.log(`Стенд готов: http://127.0.0.1:${CLIENT_PORT}, база ${TEST_DB}, вход по паролю ${passwordLogin}`);
  console.log('Прогоны: npm run e2e, npm run e2e:api. Остановить: Ctrl+C.');
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  stopAll();
  process.exit(1);
}
