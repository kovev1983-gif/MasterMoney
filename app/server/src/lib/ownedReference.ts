import { queryOne } from '../db/pool.js';
import { notFound } from './errors.js';

export async function requireOwnedReference(
  userId: string, table: 'photos' | 'income_sources' | 'persons', id: string | null | undefined,
): Promise<void> {
  if (!id) return;
  const row = await queryOne(`SELECT 1 FROM ${table} WHERE id = $1 AND user_id = $2`, [id, userId]);
  if (!row) throw notFound('Запись не найдена');
}
