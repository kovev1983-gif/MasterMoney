import { Router } from 'express';
import { z } from 'zod';
import { isDateStr, kopeksToNumeric } from '@msave/shared';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { requireOwnedReference } from '../../lib/ownedReference.js';
import { query, queryOne } from '../../db/pool.js';
import { OPERATION_COLUMNS, toOperation, type OperationRow } from '../../lib/entityRows.js';

const dateField = z.string().refine(isDateStr, 'Дата задаётся строкой YYYY-MM-DD');

const operationInput = z.object({
  kind: z.enum(['expense', 'income']),
  categoryId: z.string().uuid('Выберите категорию'),
  // Копейки, целое положительное. Дробных сумм в программе не существует.
  amountKopeks: z.number().int('Сумма задаётся в копейках').positive('Сумма должна быть больше нуля'),
  date: dateField,
  sourceId: z.string().uuid().nullable().default(null),
  personId: z.string().uuid().nullable().default(null),
  comment: z.string().max(4000).default(''),
  /** Сразу провести или оставить черновиком (ТЗ 17:33). */
  post: z.boolean().default(false),
});

const operationPatch = operationInput.partial().omit({ kind: true, post: true });

const listQuery = z.object({
  from: dateField.optional(),
  to: dateField.optional(),
  status: z.enum(['draft', 'posted']).optional(),
  kind: z.enum(['expense', 'income']).optional(),
});

export const operationsRouter = Router();

operationsRouter.use(requireAuth);

operationsRouter.get(
  '/',
  ah(async (req, res) => {
    const filter = listQuery.parse(req.query);
    const values: unknown[] = [req.auth!.sub];
    const where = ['user_id = $1'];

    if (filter.from) {
      values.push(filter.from);
      where.push(`op_date >= $${values.length}`);
    }
    if (filter.to) {
      values.push(filter.to);
      where.push(`op_date <= $${values.length}`);
    }
    if (filter.status) {
      values.push(filter.status);
      where.push(`status = $${values.length}`);
    }
    if (filter.kind) {
      values.push(filter.kind);
      where.push(`kind = $${values.length}`);
    }

    const r = await query<OperationRow>(
      `SELECT ${OPERATION_COLUMNS} FROM operations
        WHERE ${where.join(' AND ')}
        ORDER BY op_date DESC, created_at DESC`,
      values,
    );
    res.json({ operations: r.rows.map(toOperation) });
  }),
);

/** Счётчик непроведённых для шапки (ТЗ 16:54). */
operationsRouter.get(
  '/drafts/count',
  ah(async (req, res) => {
    const row = await queryOne<{ count: number }>(
      `SELECT count(*)::int AS count FROM operations WHERE user_id = $1 AND status = 'draft'`,
      [req.auth!.sub],
    );
    res.json({ count: row?.count ?? 0 });
  }),
);

operationsRouter.post(
  '/',
  ah(async (req, res) => {
    const input = operationInput.parse(req.body);
    await assertCategory(req.auth!.sub, input.categoryId, input.kind);
    assertSides(input.kind, input.sourceId, input.personId);
    await requireOwnedReference(req.auth!.sub, 'income_sources', input.sourceId);
    await requireOwnedReference(req.auth!.sub, 'persons', input.personId);

    const row = await queryOne<OperationRow>(
      `INSERT INTO operations
         (user_id, kind, category_id, amount, op_date, source_id, person_id, comment, status, posted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING ${OPERATION_COLUMNS}`,
      [
        req.auth!.sub,
        input.kind,
        input.categoryId,
        kopeksToNumeric(input.amountKopeks),
        input.date,
        input.sourceId,
        input.personId,
        input.comment,
        input.post ? 'posted' : 'draft',
        input.post ? new Date() : null,
      ],
    );
    res.status(201).json({ operation: toOperation(row!) });
  }),
);

operationsRouter.patch(
  '/:id',
  ah(async (req, res) => {
    const patch = operationPatch.parse(req.body);
    const userId = req.auth!.sub;

    const existing = await queryOne<OperationRow>(
      `SELECT ${OPERATION_COLUMNS} FROM operations WHERE id = $1 AND user_id = $2`,
      [req.params.id, userId],
    );
    if (!existing) throw notFound('Операция не найдена');

    if (patch.categoryId) await assertCategory(userId, patch.categoryId, existing.kind);
    assertSides(
      existing.kind,
      patch.sourceId === undefined ? existing.source_id : patch.sourceId,
      patch.personId === undefined ? existing.person_id : patch.personId,
    );
    await requireOwnedReference(userId, 'income_sources', patch.sourceId);
    await requireOwnedReference(userId, 'persons', patch.personId);

    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };

    if (patch.categoryId !== undefined) push('category_id', patch.categoryId);
    if (patch.amountKopeks !== undefined) push('amount', kopeksToNumeric(patch.amountKopeks));
    if (patch.date !== undefined) push('op_date', patch.date);
    if (patch.sourceId !== undefined) push('source_id', patch.sourceId);
    if (patch.personId !== undefined) push('person_id', patch.personId);
    if (patch.comment !== undefined) push('comment', patch.comment);
    if (!sets.length) throw badRequest('Нечего менять');

    values.push(req.params.id, userId);
    const row = await queryOne<OperationRow>(
      `UPDATE operations SET ${sets.join(', ')}
        WHERE id = $${values.length - 1} AND user_id = $${values.length}
        RETURNING ${OPERATION_COLUMNS}`,
      values,
    );
    res.json({ operation: toOperation(row!) });
  }),
);

/**
 * Провести и отменить. Одна ручка на оба действия: это одно и то же поле,
 * и разводить их по двум маршрутам значило бы дублировать проверку владельца.
 */
const postInput = z.object({ post: z.boolean() });

operationsRouter.post(
  '/:id/post',
  ah(async (req, res) => {
    const { post } = postInput.parse(req.body);
    const row = await queryOne<OperationRow>(
      `UPDATE operations
          SET status = $1, posted_at = $2
        WHERE id = $3 AND user_id = $4
        RETURNING ${OPERATION_COLUMNS}`,
      [post ? 'posted' : 'draft', post ? new Date() : null, req.params.id, req.auth!.sub],
    );
    if (!row) throw notFound('Операция не найдена');
    res.json({ operation: toOperation(row) });
  }),
);

/** «Провести всё» и «отменить всё» за день (ТЗ 10:26). */
const bulkInput = z.object({
  date: dateField,
  post: z.boolean(),
  kind: z.enum(['expense', 'income']).optional(),
});

operationsRouter.post(
  '/bulk-post',
  ah(async (req, res) => {
    const input = bulkInput.parse(req.body);
    const values: unknown[] = [
      input.post ? 'posted' : 'draft',
      input.post ? new Date() : null,
      req.auth!.sub,
      input.date,
      input.post ? 'draft' : 'posted',
    ];
    let sql = `UPDATE operations SET status = $1, posted_at = $2
                WHERE user_id = $3 AND op_date = $4 AND status = $5`;
    if (input.kind) {
      values.push(input.kind);
      sql += ` AND kind = $${values.length}`;
    }
    sql += ` RETURNING ${OPERATION_COLUMNS}`;

    const r = await query<OperationRow>(sql, values);
    res.json({ operations: r.rows.map(toOperation), changed: r.rowCount ?? 0 });
  }),
);

operationsRouter.delete(
  '/:id',
  ah(async (req, res) => {
    const r = await query('DELETE FROM operations WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.auth!.sub,
    ]);
    if (!r.rowCount) throw notFound('Операция не найдена');
    res.status(204).end();
  }),
);

async function assertCategory(userId: string, categoryId: string, kind: string): Promise<void> {
  const row = await queryOne<{ kind: string }>(
    'SELECT kind FROM categories WHERE id = $1 AND user_id = $2',
    [categoryId, userId],
  );
  if (!row) throw notFound('Категория не найдена');
  // Расход в категорию доходов превратил бы трату в поступление во всех отчётах
  if (row.kind !== kind) throw badRequest('Категория не того вида, что операция');
}

function assertSides(kind: string, sourceId: string | null, personId: string | null): void {
  if (kind === 'expense' && sourceId) throw badRequest('У расхода не бывает источника дохода');
  if (kind === 'income' && personId) throw badRequest('У дохода не указывают, на кого потрачено');
}
