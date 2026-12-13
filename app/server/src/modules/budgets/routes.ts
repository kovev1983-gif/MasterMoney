import { Router } from 'express';
import { z } from 'zod';
import { isDateStr, kopeksToNumeric } from '@msave/shared';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { query, queryOne } from '../../db/pool.js';
import { BUDGET_COLUMNS, toBudget, type BudgetRow } from '../../lib/entityRows.js';

const dateField = z.string().refine(isDateStr, 'Дата задаётся строкой YYYY-MM-DD');
const budgetPeriod = z.enum(['week', 'month', 'quarter', 'year', 'custom']);

const budgetInput = z
  .object({
    kind: z.enum(['expense', 'income']),
    /** Пусто означает бюджет в целом, без разбивки по категориям. */
    categoryId: z.string().uuid().nullable().default(null),
    periodKind: budgetPeriod,
    proportional: z.boolean().default(false),
    amountKopeks: z.number().int().positive('Сумма должна быть больше нуля'),
    validFrom: dateField,
    validTo: dateField,
    comment: z.string().max(4000).default(''),
  })
  .refine((v) => v.validTo >= v.validFrom, {
    path: ['validTo'],
    message: 'Срок действия кончается раньше, чем начинается',
  });

export const budgetsRouter = Router();

budgetsRouter.use(requireAuth);

budgetsRouter.get(
  '/',
  ah(async (req, res) => {
    const r = await query<BudgetRow>(
      `SELECT ${BUDGET_COLUMNS} FROM budgets WHERE user_id = $1
        ORDER BY kind, valid_from DESC, created_at DESC`,
      [req.auth!.sub],
    );
    res.json({ budgets: r.rows.map(toBudget) });
  }),
);

budgetsRouter.post(
  '/',
  ah(async (req, res) => {
    const input = budgetInput.parse(req.body);
    if (input.categoryId) await assertCategory(req.auth!.sub, input.categoryId, input.kind);

    const row = await queryOne<BudgetRow>(
      `INSERT INTO budgets (user_id, kind, category_id, period_kind, amount, valid_from, valid_to, comment, proportional)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${BUDGET_COLUMNS}`,
      [
        req.auth!.sub,
        input.kind,
        input.categoryId,
        input.periodKind,
        kopeksToNumeric(input.amountKopeks),
        input.validFrom,
        input.validTo,
        input.comment,
        input.proportional,
      ],
    );
    res.status(201).json({ budget: toBudget(row!) });
  }),
);

budgetsRouter.patch(
  '/:id',
  ah(async (req, res) => {
    const patch = z
      .object({
        amountKopeks: z.number().int().positive().optional(),
        periodKind: budgetPeriod.optional(),
        proportional: z.boolean().optional(),
        validFrom: dateField.optional(),
        validTo: dateField.optional(),
        comment: z.string().max(4000).optional(),
      })
      .parse(req.body);

    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };

    if (patch.amountKopeks !== undefined) push('amount', kopeksToNumeric(patch.amountKopeks));
    if (patch.periodKind !== undefined) push('period_kind', patch.periodKind);
    if (patch.proportional !== undefined) push('proportional', patch.proportional);
    if (patch.validFrom !== undefined) push('valid_from', patch.validFrom);
    if (patch.validTo !== undefined) push('valid_to', patch.validTo);
    if (patch.comment !== undefined) push('comment', patch.comment);
    if (!sets.length) throw badRequest('Нечего менять');

    values.push(req.params.id, req.auth!.sub);
    const row = await queryOne<BudgetRow>(
      `UPDATE budgets SET ${sets.join(', ')}
        WHERE id = $${values.length - 1} AND user_id = $${values.length}
        RETURNING ${BUDGET_COLUMNS}`,
      values,
    );
    if (!row) throw notFound('Бюджет не найден');
    res.json({ budget: toBudget(row) });
  }),
);

budgetsRouter.delete(
  '/:id',
  ah(async (req, res) => {
    const r = await query('DELETE FROM budgets WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.auth!.sub,
    ]);
    if (!r.rowCount) throw notFound('Бюджет не найден');
    res.status(204).end();
  }),
);

async function assertCategory(userId: string, categoryId: string, kind: string): Promise<void> {
  const row = await queryOne<{ kind: string }>(
    'SELECT kind FROM categories WHERE id = $1 AND user_id = $2',
    [categoryId, userId],
  );
  if (!row) throw notFound('Категория не найдена');
  if (row.kind !== kind) throw badRequest('Категория не того вида, что бюджет');
}
