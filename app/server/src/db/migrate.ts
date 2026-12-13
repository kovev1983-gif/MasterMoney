import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, closePool } from './pool.js';
import { env } from '../config/env.js';

// Путь одинаково разрешается и из src/db (tsx), и из dist/db (сборка):
// оба лежат на один уровень глубже корня пакета.
const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');

async function ensureRegistry(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function appliedMigrations(): Promise<Set<string>> {
  const r = await pool.query<{ name: string }>('SELECT name FROM schema_migrations');
  return new Set(r.rows.map((x) => x.name));
}

export async function runMigrations(): Promise<string[]> {
  await ensureRegistry();
  const applied = await appliedMigrations();

  const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();

  const fresh: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;

    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      fresh.push(file);
      console.log(`  ok ${file}`);
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      console.error(`  СБОЙ ${file}`);
      throw e;
    } finally {
      client.release();
    }
  }
  return fresh;
}

const isEntrypoint =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isEntrypoint) {
  console.log(`Миграции → ${env.DATABASE_URL.replace(/:\/\/([^:]+):[^@]*@/, '://$1:***@')}`);
  try {
    const fresh = await runMigrations();
    console.log(fresh.length ? `Применено миграций: ${fresh.length}` : 'Новых миграций нет.');
  } catch (e) {
    console.error('Миграции не применены:', e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}
