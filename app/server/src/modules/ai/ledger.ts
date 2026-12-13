import { isDateStr } from '@msave/shared';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { z } from 'zod';
import { query } from '../../db/pool.js';

const groupBy = {
  category: 'c.name', person: 'p.name', source: 's.name',
  month: "to_char(o.op_date, 'YYYY-MM')", day: "to_char(o.op_date, 'YYYY-MM-DD')",
};
const date = z.string().refine(isDateStr);
const filter = z.object({
  from: date.optional(), to: date.optional(), kind: z.enum(['expense', 'income']).optional(),
  status: z.enum(['posted', 'draft']).default('posted'),
  category: z.string().max(120).optional(), person: z.string().max(120).optional(),
  source: z.string().max(120).optional(), comment: z.string().max(200).optional(),
  group: z.enum(['category', 'person', 'source', 'month', 'day', 'operations']).default('operations'),
  page: z.number().int().min(1).max(100000).default(1),
});
const text = { type: 'string' };
export const ledgerTools: ChatCompletionTool[] = [
  { type: 'function', function: {
    name: 'ledger', description: 'Доходы и расходы за любой период. Вернёт точные итоги в рублях и страницу строк. Фильтры по именам и комментарию ищут подстроку. Без дат — вся история.',
    parameters: { type: 'object', properties: {
      from: { type: 'string', description: 'Начало включительно, YYYY-MM-DD' },
      to: { type: 'string', description: 'Конец включительно, YYYY-MM-DD' },
      kind: { enum: ['expense','income'] }, status: { enum: ['posted','draft'] },
      category: text, source: text, person: text, comment: text,
      group: { enum: ['operations','category','person','source','month','day'] }, page: { type: 'integer', minimum: 1 },
    }, additionalProperties: false },
  } },
  { type: 'function', function: {
    name: 'directory', description: 'Лимиты и планы за всю историю, справочники категорий, людей или источников дохода пользователя, включая архив.',
    parameters: { type: 'object', properties: { list: { enum: ['budgets','categories','persons','sources'] }, page: { type: 'integer', minimum: 1 } }, required: ['list'], additionalProperties: false },
  } },
];

const lists = {
  budgets: `SELECT b.kind, b.period_kind, b.amount AS rub, b.valid_from, b.valid_to, c.name AS category, b.comment
    FROM budgets b LEFT JOIN categories c ON c.id=b.category_id AND c.user_id=b.user_id WHERE b.user_id=$1 ORDER BY b.valid_from DESC, b.id`,
  categories: 'SELECT kind, code, name, importance, archived_at FROM categories WHERE user_id=$1 ORDER BY kind, code',
  persons: 'SELECT name, archived_at FROM persons WHERE user_id=$1 ORDER BY name, id',
  sources: 'SELECT name, archived_at FROM income_sources WHERE user_id=$1 ORDER BY name, id',
};
const pageSize = 30;
function pageRows(rows: unknown[], page: number) {
  return { rows: rows.slice(0, pageSize), nextPage: rows.length > pageSize ? page + 1 : null };
}
export async function readLedger(user: string, name: string, args: unknown) {
  if (name === 'directory') {
    const { list, page } = z.object({ list: z.enum(['budgets', 'categories', 'persons', 'sources']), page: filter.shape.page }).parse(args);
    const result = await query(lists[list] + ' LIMIT 31 OFFSET $2', [user, (page - 1) * pageSize]);
    return pageRows(result.rows, page);
  }
  if (name !== 'ledger') throw new Error('Unknown function');
  const f = filter.parse(args);
  const params: unknown[] = [user, f.status];
  const where = ['o.user_id=$1', 'o.status=$2'];
  function add(clause: string, value: string | undefined) {
    if (!value) return;
    params.push(value);
    where.push(clause.replace('?', '$' + params.length));
  }
  add('o.op_date >= ?', f.from); add('o.op_date <= ?', f.to); add('o.kind = ?', f.kind);
  add('strpos(lower(c.name),lower(?)) > 0', f.category);
  add('strpos(lower(p.name),lower(?)) > 0', f.person);
  add('strpos(lower(s.name),lower(?)) > 0', f.source);
  add('strpos(lower(o.comment),lower(?)) > 0', f.comment);
  const source = ` FROM operations o JOIN categories c ON c.id=o.category_id AND c.user_id=o.user_id
    LEFT JOIN persons p ON p.id=o.person_id AND p.user_id=o.user_id
    LEFT JOIN income_sources s ON s.id=o.source_id AND s.user_id=o.user_id WHERE ${where.join(' AND ')}`;
  const sum = 'count(*)::int AS count, sum(o.amount) AS rub';
  const rowsSql = f.group === 'operations'
    ? 'SELECT o.op_date, o.kind, o.amount AS rub, c.name AS category, p.name AS person, s.name AS source, o.comment' + source + ' ORDER BY o.op_date DESC, o.created_at DESC, o.id'
    : `SELECT o.kind, ${groupBy[f.group]} AS label, ${sum}` + source + ' GROUP BY 1,2 ORDER BY 1,2';
  const [totals, rows] = await Promise.all([
    query('SELECT o.kind, ' + sum + source + ' GROUP BY o.kind', params),
    query(rowsSql + ` LIMIT 31 OFFSET $${params.length + 1}`, [...params, (f.page - 1) * pageSize]),
  ]);
  return { totals: totals.rows, ...pageRows(rows.rows, f.page) };
}
