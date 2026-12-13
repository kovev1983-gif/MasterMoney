import { Router } from 'express';
import { z } from 'zod';
import {
  combinedDailyPlan,
  dayFigures,
  formatRub,
  isDateStr,
  periodLabel,
  periodOf,
  periodTotals,
} from '@msave/shared';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { notFound } from '../../lib/errors.js';
import { query, queryOne } from '../../db/pool.js';
import { NEWS_COLUMNS, toNews, type NewsRow } from '../../lib/entityRows.js';
import { loadBudgets, loadFacts, overallBudgets } from '../board/data.js';

const dateField = z.string().refine(isDateStr, 'Дата задаётся строкой YYYY-MM-DD');

export const newsRouter = Router();

newsRouter.use(requireAuth);

newsRouter.get(
  '/',
  ah(async (req, res) => {
    const r = await query<NewsRow>(
      `SELECT ${NEWS_COLUMNS} FROM news WHERE user_id = $1 ORDER BY published_at DESC LIMIT 100`,
      [req.auth!.sub],
    );
    res.json({ news: r.rows.map(toNews) });
  }),
);

const manualInput = z.object({
  kind: z.enum(['summary', 'warning', 'achievement', 'note']).default('note'),
  title: z.string().trim().min(1, 'Укажите заголовок').max(200),
  body: z.string().max(8000).default(''),
});

newsRouter.post(
  '/',
  ah(async (req, res) => {
    const input = manualInput.parse(req.body);
    const row = await queryOne<NewsRow>(
      `INSERT INTO news (user_id, kind, title, body, generated) VALUES ($1, $2, $3, $4, false)
       RETURNING ${NEWS_COLUMNS}`,
      [req.auth!.sub, input.kind, input.title, input.body],
    );
    res.status(201).json({ news: toNews(row!) });
  }),
);

const summaryInput = z.object({
  today: dateField,
  anchor: dateField,
  period: z.enum(['week', 'month', 'quarter', 'year']).default('month'),
});

/**
 * Сводка по доходам и расходам за период (ТЗ 47:11).
 *
 * Цифры на момент публикации кладутся в саму новость. Факты потом изменятся
 * задним числом — операцию проведут, отменят или поправят сумму, — а новость
 * должна остаться такой, какой её прочитали, иначе лента начнёт задним
 * числом переписывать сама себя.
 */
newsRouter.post(
  '/summary',
  ah(async (req, res) => {
    const input = summaryInput.parse(req.body);
    const userId = req.auth!.sub;
    const period = periodOf(input.anchor, input.period);

    const [facts, budgets] = await Promise.all([
      loadFacts(userId, period.from, period.to),
      loadBudgets(userId, period.from, period.to),
    ]);

    const sides = (['expense', 'income'] as const).map((kind) => {
      const plan = combinedDailyPlan(overallBudgets(budgets, kind), period.from, period.to);
      const rows = dayFigures({ kind, from: period.from, to: period.to, facts, plan });
      return { kind, totals: periodTotals(rows, kind) };
    });

    const expense = sides[0]!.totals;
    const income = sides[1]!.totals;

    const lines: string[] = [];
    lines.push(`Расходы: ${formatRub(expense.fact)} ₽${
      expense.plan > 0 ? ` при бюджете ${formatRub(expense.plan)} ₽` : ' (бюджет не установлен)'
    }.`);
    lines.push(`Доходы: ${formatRub(income.fact)} ₽${
      income.plan > 0 ? ` при плане ${formatRub(income.plan)} ₽` : ' (план не установлен)'
    }.`);
    lines.push(`Разница между доходами и расходами: ${formatRub(income.fact - expense.fact)} ₽.`);

    const overspent = expense.plan > 0 && expense.behind;
    if (overspent) {
      lines.push(`Перерасход: ${formatRub(expense.deviation)} ₽.`);
    }

    const kind = overspent ? 'warning' : expense.plan > 0 ? 'achievement' : 'summary';
    const title = overspent
      ? `Перерасход за период ${periodLabel(period)}`
      : `Итоги за период ${periodLabel(period)}`;

    const figures = {
      expenseFact: expense.fact,
      expensePlan: expense.plan,
      incomeFact: income.fact,
      incomePlan: income.plan,
      balance: income.fact - expense.fact,
    };

    const row = await queryOne<NewsRow>(
      `INSERT INTO news (user_id, kind, title, body, period_from, period_to, figures, generated)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true)
       RETURNING ${NEWS_COLUMNS}`,
      [userId, kind, title, lines.join('\n'), period.from, period.to, JSON.stringify(figures)],
    );

    res.status(201).json({ news: toNews(row!) });
  }),
);

newsRouter.delete(
  '/:id',
  ah(async (req, res) => {
    const r = await query('DELETE FROM news WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.auth!.sub,
    ]);
    if (!r.rowCount) throw notFound('Новость не найдена');
    res.status(204).end();
  }),
);
