import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// .env лежит в корне монорепо, а не в server/
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
dotenv.config({ path: path.join(repoRoot, '.env') });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3200),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL обязателен — скопируйте .env.example в .env'),
  TEST_DATABASE_URL: z.string().optional(),
  CLIENT_ORIGIN: z.string().default('http://localhost:5300'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET должен быть не короче 32 символов'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  // Ключ нейросети живёт только на сервере и клиенту не отдаётся.
  // Пустой ключ — штатное состояние: экраны ассистента просто не показываются.
  DEEPSEEK_API_KEY: z.string().default(''),
  DEEPSEEK_BASE_URL: z.string().default('https://api.deepseek.com'),
  AI_MODEL: z.string().default('deepseek-flash'),
  /*
   * Вход по паролю. «off» — программа открывается сразу, без формы входа,
   * и все запросы идут от имени владельца копии. Использовать только локально.
   *
   * По умолчанию «on»: забытая строка в .env должна оставлять программу
   * закрытой, а не открытой всем, кто найдёт адрес.
   */
  PASSWORD_LOGIN: z.enum(['on', 'off']).default('on'),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  console.error('Некорректная конфигурация окружения:\n' + lines.join('\n'));
  process.exit(1);
}

const raw = parsed.data;

/** В NODE_ENV=test работаем с отдельной базой, чтобы не затирать дев-данные. */
const databaseUrl =
  raw.NODE_ENV === 'test' && raw.TEST_DATABASE_URL ? raw.TEST_DATABASE_URL : raw.DATABASE_URL;

export const env = {
  ...raw,
  DATABASE_URL: databaseUrl,
  isProd: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  repoRoot,
};

export type Env = typeof env;
