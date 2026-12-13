import { Router } from 'express';
import { requireOwnedReference } from '../../lib/ownedReference.js';
import { z } from 'zod';
import { formatCategoryCode } from '@msave/shared';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { query, queryOne, withTransaction } from '../../db/pool.js';
import {
  CATEGORY_COLUMNS,
  CATEGORY_FROM,
  toCategory,
  toIncomeSource,
  toPerson,
  toSymbol,
  type CategoryRow,
  type SimpleRow,
  type SymbolRow,
} from '../../lib/entityRows.js';

const HEX = /^#[0-9a-fA-F]{6}$/;

const categoryInput = z.object({
  kind: z.enum(['expense', 'income']),
  name: z.string().trim().min(1, 'Укажите название').max(120),
  color: z.string().regex(HEX, 'Цвет задаётся шестью шестнадцатеричными цифрами'),
  importance: z.enum(['high', 'normal', 'low']).default('normal'),
  symbolId: z.string().max(64).nullable().default(null),
});

const categoryPatch = categoryInput.partial().omit({ kind: true });

const nameInput = z.object({ name: z.string().trim().min(1, 'Укажите название').max(120) });

export const classifierRouter = Router();

classifierRouter.use(requireAuth);

/* --- Библиотека символов --- */

classifierRouter.get(
  '/symbols',
  ah(async (_req, res) => {
    const r = await query<SymbolRow>('SELECT id, glyph, title, keywords FROM symbols ORDER BY sort');
    res.json({ symbols: r.rows.map(toSymbol) });
  }),
);

/* --- Категории --- */

classifierRouter.get(
  '/categories',
  ah(async (req, res) => {
    const r = await query<CategoryRow>(
      `SELECT ${CATEGORY_COLUMNS},
              (SELECT count(*) FROM operations o WHERE o.category_id = c.id) AS operations_count
         FROM ${CATEGORY_FROM}
        WHERE c.user_id = $1
        ORDER BY c.kind, c.code`,
      [req.auth!.sub],
    );
    res.json({ categories: r.rows.map(toCategory) });
  }),
);

classifierRouter.post(
  '/categories',
  ah(async (req, res) => {
    const input = categoryInput.parse(req.body);
    const userId = req.auth!.sub;

    const category = await withTransaction(async (client) => {
      /*
       * Короткий код выдаётся счётчиком, а не max(code)+1 по таблице.
       * Удалили EXP-03 — номер остаётся дырой навсегда, иначе следующая
       * категория получила бы чужой код, и старая операция в отчёте за
       * прошлый месяц начала бы указывать на неё (ТЗ 02:31).
       */
      const counter = await client.query<{ last: number }>(
        `INSERT INTO category_counters (user_id, kind, last) VALUES ($1, $2, 1)
         ON CONFLICT (user_id, kind) DO UPDATE SET last = category_counters.last + 1
         RETURNING last`,
        [userId, input.kind],
      );
      const code = formatCategoryCode(input.kind, counter.rows[0]!.last);

      const created = await client.query<{ id: string }>(
        `INSERT INTO categories (user_id, kind, code, name, color, importance, symbol_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [userId, input.kind, code, input.name, input.color, input.importance, input.symbolId],
      );
      return created.rows[0]!.id;
    });

    res.status(201).json({ category: await readCategory(userId, category) });
  }),
);

classifierRouter.patch(
  '/categories/:id',
  ah(async (req, res) => {
    const patch = categoryPatch.parse(req.body);
    const userId = req.auth!.sub;

    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };

    if (patch.name !== undefined) push('name', patch.name);
    if (patch.color !== undefined) push('color', patch.color);
    if (patch.importance !== undefined) push('importance', patch.importance);
    if (patch.symbolId !== undefined) push('symbol_id', patch.symbolId);
    if (!sets.length) throw badRequest('Нечего менять');

    values.push(req.params.id, userId);
    const updated = await queryOne<{ id: string }>(
      `UPDATE categories SET ${sets.join(', ')}
        WHERE id = $${values.length - 1} AND user_id = $${values.length}
        RETURNING id`,
      values,
    );
    if (!updated) throw notFound('Категория не найдена');

    res.json({ category: await readCategory(userId, updated.id) });
  }),
);

const deleteQuery = z.object({
  /** Куда перенести операции удаляемой категории. Пусто означает «не переносить». */
  moveTo: z.string().uuid().optional(),
});

classifierRouter.delete(
  '/categories/:id',
  ah(async (req, res) => {
    const { moveTo } = deleteQuery.parse(req.query);
    const userId = req.auth!.sub;
    const id = req.params.id!;

    const result = await withTransaction(async (client) => {
      const own = await client.query('SELECT 1 FROM categories WHERE id = $1 AND user_id = $2', [
        id,
        userId,
      ]);
      if (!own.rowCount) throw notFound('Категория не найдена');

      const used = await client.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM operations WHERE category_id = $1',
        [id],
      );
      const operations = used.rows[0]!.count;

      /*
       * Категория с операциями не удаляется молча. По ТЗ (06:43) программа
       * спрашивает, на какую категорию перенести уже проведённые расходы.
       * Ответ приходит параметром moveTo; без него сервер отвечает отказом
       * и числом операций, а интерфейс показывает выбор.
       */
      if (operations > 0 && !moveTo) {
        throw conflict('У категории есть операции: выберите, на какую категорию их перенести', {
          operations,
        });
      }

      if (operations > 0 && moveTo) {
        if (moveTo === id) throw badRequest('Нельзя перенести операции на удаляемую категорию');
        const target = await client.query<{ kind: string }>(
          'SELECT kind FROM categories WHERE id = $1 AND user_id = $2',
          [moveTo, userId],
        );
        if (!target.rowCount) throw notFound('Категория для переноса не найдена');

        const source = await client.query<{ kind: string }>('SELECT kind FROM categories WHERE id = $1', [id]);
        // Расход нельзя перенести в категорию доходов: в отчётах это
        // превратило бы трату в поступление.
        if (target.rows[0]!.kind !== source.rows[0]!.kind) {
          throw badRequest('Переносить можно только внутри расходов или внутри доходов');
        }

        await client.query('UPDATE operations SET category_id = $1 WHERE category_id = $2', [moveTo, id]);
      }

      // Бюджеты по этой категории теряют ссылку, но не сумму: ON DELETE SET NULL
      await client.query('DELETE FROM categories WHERE id = $1', [id]);
      return { moved: moveTo ? operations : 0 };
    });

    res.json(result);
  }),
);

/* --- Источники дохода --- */

classifierRouter.get(
  '/sources',
  ah(async (req, res) => {
    const r = await query<SimpleRow>(
      'SELECT id, name, archived_at FROM income_sources WHERE user_id = $1 ORDER BY sort, name',
      [req.auth!.sub],
    );
    res.json({ sources: r.rows.map(toIncomeSource) });
  }),
);

classifierRouter.post(
  '/sources',
  ah(async (req, res) => {
    const { name } = nameInput.parse(req.body);
    const row = await queryOne<SimpleRow>(
      `INSERT INTO income_sources (user_id, name, sort)
       VALUES ($1, $2, (SELECT coalesce(max(sort), 0) + 10 FROM income_sources WHERE user_id = $1))
       RETURNING id, name, archived_at`,
      [req.auth!.sub, name],
    );
    res.status(201).json({ source: toIncomeSource(row!) });
  }),
);

classifierRouter.patch(
  '/sources/:id',
  ah(async (req, res) => {
    const { name } = nameInput.parse(req.body);
    const row = await queryOne<SimpleRow>(
      'UPDATE income_sources SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING id, name, archived_at',
      [name, req.params.id, req.auth!.sub],
    );
    if (!row) throw notFound('Источник не найден');
    res.json({ source: toIncomeSource(row) });
  }),
);

classifierRouter.delete(
  '/sources/:id',
  ah(async (req, res) => {
    // Источник не удаляется, а прячется: у операций прошлых месяцев должно
    // остаться, откуда пришли деньги.
    const row = await queryOne<SimpleRow>(
      `UPDATE income_sources SET archived_at = now()
        WHERE id = $1 AND user_id = $2 RETURNING id, name, archived_at`,
      [req.params.id, req.auth!.sub],
    );
    if (!row) throw notFound('Источник не найден');
    res.json({ source: toIncomeSource(row) });
  }),
);

/* --- Люди --- */

classifierRouter.get(
  '/persons',
  ah(async (req, res) => {
    const r = await query<SimpleRow>(
      'SELECT id, name, photo_id, archived_at, is_self FROM persons WHERE user_id = $1 ORDER BY is_self DESC, sort, name',
      [req.auth!.sub],
    );
    res.json({ persons: r.rows.map(toPerson) });
  }),
);

const personInput = nameInput.extend({ photoId: z.string().uuid().nullable().optional() });

classifierRouter.post(
  '/persons',
  ah(async (req, res) => {
    const input = personInput.parse(req.body);
    await requireOwnedReference(req.auth!.sub, 'photos', input.photoId);
    const row = await queryOne<SimpleRow>(
      `INSERT INTO persons (user_id, name, photo_id, sort)
       VALUES ($1, $2, $3, (SELECT coalesce(max(sort), 0) + 10 FROM persons WHERE user_id = $1))
       RETURNING id, name, photo_id, archived_at`,
      [req.auth!.sub, input.name, input.photoId ?? null],
    );
    res.status(201).json({ person: toPerson(row!) });
  }),
);

classifierRouter.patch(
  '/persons/:id',
  ah(async (req, res) => {
    const input = personInput.partial().parse(req.body);
    await requireOwnedReference(req.auth!.sub, 'photos', input.photoId);
    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };
    if (input.name !== undefined) push('name', input.name);
    if (input.photoId !== undefined) push('photo_id', input.photoId);
    if (!sets.length) throw badRequest('Нечего менять');

    values.push(req.params.id, req.auth!.sub);
    const personKey = '$' + (values.length - 1);
    const ownerKey = '$' + values.length;
    const self = await queryOne<SimpleRow>(
      `UPDATE users SET ${sets.join(', ')} WHERE id = ${ownerKey}
         AND EXISTS (SELECT 1 FROM persons WHERE id = ${personKey} AND user_id = ${ownerKey} AND is_self)
       RETURNING ${personKey}::uuid AS id, name, photo_id, NULL AS archived_at, true AS is_self`, values,
    );
    if (self) { res.json({ person: toPerson(self) }); return; }
    const row = await queryOne<SimpleRow>(
      `UPDATE persons SET ${sets.join(', ')}
        WHERE id = $${values.length - 1} AND user_id = $${values.length}
        RETURNING id, name, photo_id, archived_at`,
      values,
    );
    if (!row) throw notFound('Человек не найден');
    res.json({ person: toPerson(row) });
  }),
);

classifierRouter.delete(
  '/persons/:id',
  ah(async (req, res) => {
    const row = await queryOne<SimpleRow>(
      `UPDATE persons SET archived_at = now()
        WHERE id = $1 AND user_id = $2 AND NOT is_self RETURNING id, name, photo_id, archived_at`,
      [req.params.id, req.auth!.sub],
    );
    if (!row) throw notFound('Человек не найден');
    res.json({ person: toPerson(row) });
  }),
);

async function readCategory(userId: string, id: string) {
  const row = await queryOne<CategoryRow>(
    `SELECT ${CATEGORY_COLUMNS},
            (SELECT count(*) FROM operations o WHERE o.category_id = c.id) AS operations_count
       FROM ${CATEGORY_FROM}
      WHERE c.id = $1 AND c.user_id = $2`,
    [id, userId],
  );
  if (!row) throw notFound('Категория не найдена');
  return toCategory(row);
}
