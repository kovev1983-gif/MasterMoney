import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

// Даты (DATE, oid 1082) — отдаём строкой YYYY-MM-DD без часовых поясов.
// Иначе pg превратит их в Date в локальной зоне и сдвинет на сутки, а здесь
// сдвиг на сутки — это расход, уехавший в чужой день, и вслед за ним
// поехавшие накопительные цифры на календаре.
pg.types.setTypeParser(1082, (v: string) => v);
// BIGINT (oid 20) — в number: счётчики операций заведомо влезают.
pg.types.setTypeParser(20, (v: string) => Number(v));
// NUMERIC (oid 1700) оставляем строкой намеренно. Деньги разбираются
// в целые копейки функцией kopeksFromNumeric из @msave/shared; превращение
// в double по дороге теряло бы копейки.

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.isTest ? 4 : 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (err) => {
  console.error('Ошибка простаивающего соединения с базой:', err.message);
});

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  return pool.query<T>(text, params as never);
}

/** Одна строка или null. */
export async function queryOne<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<T | null> {
  const r = await pool.query<T>(text, params as never);
  return r.rows[0] ?? null;
}

/** Транзакция с автоматическим ROLLBACK при исключении. */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function checkDb(): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
