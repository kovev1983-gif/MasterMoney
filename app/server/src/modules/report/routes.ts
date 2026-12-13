import { Router } from 'express';
import { z } from 'zod';
import {
  type Budget,
  type FactEntry,
  type FlowKind,
  bucketLabel,
  categoryProgress,
  chartBuckets,
  combinedDailyPlan,
  dailyPlan,
  dayFigures,
  forecast,
  isDateStr,
  kopeksFromNumeric,
  periodOf,
  periodTotals,
} from '@msave/shared';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { query, queryOne } from '../../db/pool.js';
import { budgetsByCategory, loadBudgets, loadFacts, overallBudgets } from '../board/data.js';

const dateField = z.string().refine(isDateStr, 'Дата задаётся строкой YYYY-MM-DD');

const reportQuery = z.object({
  today: dateField,
  anchor: dateField,
  period: z.enum(['week', 'month', 'quarter', 'year']).default('month'),
});

export const reportRouter = Router();

reportRouter.use(requireAuth);

/**
 * Отчёт целиком одним запросом: две карточки сравнения, прогресс-бары
 * по категориям, данные радара, два графика и прогноз.
 *
 * Всё считается тем же ядром, что и календарь. Разные цифры на двух экранах
 * означали бы, что где-то завелась вторая методика.
 */
reportRouter.get(
  '/',
  ah(async (req, res) => {
    const q = reportQuery.parse(req.query);
    const userId = req.auth!.sub;
    const period = periodOf(q.anchor, q.period);
    const balanceDate = period.to < q.today ? period.to : q.today;

    const [facts, budgets, categories, balance] = await Promise.all([
      loadFacts(userId, period.from, period.to),
      loadBudgets(userId, period.from, period.to),
      loadCategories(userId),
      queryOne<{ current_amount: string; opening_amount: string; closing_amount: string }>(
        `SELECT COALESCE(SUM(net), 0) AS current_amount,
                COALESCE(SUM(net) FILTER (WHERE op_date < $3), 0) AS opening_amount,
                COALESCE(SUM(net) FILTER (WHERE op_date <= $4), 0) AS closing_amount
           FROM (SELECT op_date, CASE WHEN kind = 'income' THEN amount ELSE -amount END AS net
                   FROM operations
                  WHERE user_id = $1 AND status = 'posted' AND op_date <= $2) AS posted`,
        [userId, q.today, period.from, balanceDate],
      ),
    ]);

    const expense = buildSide('expense', facts, budgets, period, q.today);
    const income = buildSide('income', facts, budgets, period, q.today);

    res.json({
      period: { kind: period.kind, from: period.from, to: period.to },
      categories,
      balanceKopeks: kopeksFromNumeric(balance!.current_amount),
      periodBalance: {
        asOf: balanceDate,
        openingKopeks: kopeksFromNumeric(balance!.opening_amount),
        closingKopeks: kopeksFromNumeric(balance!.closing_amount),
      },
      expense,
      income,
      /*
       * Простой вывод для человека (ТЗ 42:16): в плане или нет. Расходы
       * в плане, если не обогнали бюджет; доходы — если не отстали. Когда
       * бюджета нет вовсе, судить не о чем и вывод пустой.
       */
      verdict: verdictOf(expense.toDate, income.toDate),
    });
  }),
);

interface ToDate {
  plan: number;
  fact: number;
  deviation: number;
  behind: boolean;
}

/** Каждый лимит участвует в пороге предупреждения по своему правилу. */
function budgetPace(budgets: readonly Budget[], from: string, to: string, today: string) {
  if (!budgets.length) return null;
  let limit = 0;
  let warningLimit = 0;
  let dailyAllowance = 0;
  for (const budget of budgets) {
    for (const [day, amount] of dailyPlan(budget, from, to)) {
      limit += amount;
      if (!budget.proportional || day <= today) warningLimit += amount;
      if (day === today) dailyAllowance += amount;
    }
  }
  return { limit, warningLimit, dailyAllowance, proportional: budgets.some(b => b.proportional) };
}

function buildSide(
  kind: FlowKind,
  facts: readonly FactEntry[],
  budgets: readonly Budget[],
  period: { kind: 'week' | 'month' | 'quarter' | 'year'; from: string; to: string },
  today: string,
) {
  const overallPlan = combinedDailyPlan(overallBudgets(budgets, kind), period.from, period.to);
  const rows = dayFigures({ kind, from: period.from, to: period.to, facts, plan: overallPlan });
  const totals = periodTotals(rows, kind);

  /*
   * Отклонение считается от плана на сегодня, а не от плана за весь период.
   *
   * Иначе десятого числа месяца доходы в 174 тысячи против месячного плана
   * в 180 тысяч читаются как «отстаём», хотя впереди ещё двадцать дней,
   * а расходы в 85 тысяч против тех же 120 тысяч — как «запас», хотя темп
   * ведёт к перерасходу. Полный бюджет периода остаётся рядом отдельным
   * числом: ТЗ (51:00) просит показывать и то и другое.
   */
  const asOf = rows.filter((r) => r.date <= today);
  const last = asOf[asOf.length - 1] ?? rows[0];
  const planToDate = last?.planTotal ?? 0;
  const factToDate = asOf.reduce((s, r) => s + r.factDay, 0);
  const deviationToDate =
    kind === 'expense' ? factToDate - planToDate : planToDate - factToDate;
  const behindToDate = planToDate > 0 && deviationToDate > 0;

  // План по каждой категории: раскладывается тем же ядром, что и общий
  const perCategory = budgetsByCategory(budgets, kind);
  const categoryBudgets = new Map(Array.from(perCategory, ([id, list]) =>
    [id, budgetPace(list, period.from, period.to, today)] as const));
  const planByCategory = new Map(Array.from(categoryBudgets, ([id, pace]) => [id, pace?.limit ?? 0]));
  const generalBudget = budgetPace(budgets.filter(b => b.kind === kind && b.categoryId === null), period.from, period.to, today);

  const progress = categoryProgress(facts, kind, period.from, period.to, planByCategory);

  const factByCategory = new Map<string,number>();
  const referenceDay = today < period.from ? period.from : today > period.to ? period.to : today;
  const daysGone = Math.max(1, asOf.length);

  // На скольких разных днях были операции по каждой категории. Аренда,
  // заплаченная один раз, прогнозу не подлежит.
  const spreadByCategory = new Map<string, Set<string>>();
  for (const f of facts) {
    if (f.kind !== kind) continue;
    if (f.date < period.from || f.date > period.to || f.date > today) continue;
    factByCategory.set(f.categoryId, (factByCategory.get(f.categoryId) ?? 0) + f.amountKopeks);
    const set = spreadByCategory.get(f.categoryId) ?? new Set<string>();
    set.add(f.date);
    spreadByCategory.set(f.categoryId, set);
  }

  // Прогноз по категориям — та самая третья, неоновая линия на баре (ТЗ 49:49)
  const forecasts = progress.map((p) => ({
    categoryId: p.categoryId,
    proportional: (perCategory.get(p.categoryId) ?? []).some(b => b.proportional),
    dailyAllowance: combinedDailyPlan(perCategory.get(p.categoryId) ?? [], referenceDay, referenceDay).get(referenceDay) ?? 0,
    ...forecast({
      period: { kind: period.kind, from: period.from, to: period.to },
      today,
      factToDate: factByCategory.get(p.categoryId) ?? 0,
      planTotal: p.plan,
      spreadDays: spreadByCategory.get(p.categoryId)?.size ?? 0,
    }),
  }));

  // Графики: месяц бьётся по неделям, квартал и год помесячно (ТЗ 45:42)
  const buckets = chartBuckets({ kind: period.kind, from: period.from, to: period.to });
  let runningFact = 0;
  let runningPlan = 0;
  const chart = buckets.map((bucket) => {
    const inBucket = dayFigures({
      kind,
      from: bucket.from,
      to: bucket.to,
      facts,
      plan: overallPlan,
    });
    const t = periodTotals(inBucket, kind);
    runningFact += t.fact;
    runningPlan += t.plan;
    return {
      label: bucketLabel(bucket, period.kind),
      from: bucket.from,
      to: bucket.to,
      fact: t.fact,
      plan: t.plan,
      factCumulative: runningFact,
      planCumulative: runningPlan,
    };
  });

  return {
    totals,
    /** План и факт на сегодняшний день — по ним считается отклонение. */
    toDate: {
      plan: planToDate,
      fact: factToDate,
      deviation: deviationToDate,
      behind: behindToDate,
    },
    days: rows,
    generalBudget,
    categories: progress.map(row => ({ ...row, spentToDate: factByCategory.get(row.categoryId) ?? 0,
      budget: categoryBudgets.get(row.categoryId) ?? null })),
    proportional: budgets.some(b => b.kind === 'expense' && kind === 'expense' && !b.categoryId && b.proportional),
    dailyAllowance: overallPlan.get(referenceDay) ?? 0,
    forecasts,
    chart,
    forecast: forecast({
      period: { kind: period.kind, from: period.from, to: period.to },
      today,
      factToDate,
      planTotal: totals.plan,
      spreadDays: new Set(
        facts.filter((f) => f.kind === kind && f.date >= period.from && f.date <= today).map((f) => f.date),
      ).size,
    }),
    daysGone,
  };
}

function verdictOf(expense: ToDate, income: ToDate): {
  onPlan: boolean | null;
  text: string;
} {
  const hasPlan = expense.plan > 0 || income.plan > 0;
  if (!hasPlan) {
    return { onPlan: null, text: 'Бюджет не установлен: сравнивать факт не с чем' };
  }
  const bad = (expense.plan > 0 && expense.behind) || (income.plan > 0 && income.behind);
  if (!bad) return { onPlan: true, text: 'Вы в плане' };

  if (expense.behind && income.behind) return { onPlan: false, text: 'Тратите больше и получаете меньше плана' };
  if (expense.behind) return { onPlan: false, text: 'Расходы обогнали бюджет' };
  return { onPlan: false, text: 'Доходы отстают от плана' };
}

interface CategoryLite {
  archived: boolean;
  id: string;
  kind: FlowKind;
  code: string;
  name: string;
  color: string;
  glyph: string | null;
}

async function loadCategories(userId: string): Promise<CategoryLite[]> {
  const r = await query<CategoryLite>(
    `SELECT c.id, c.kind, c.code, c.name, c.color, s.glyph, (c.archived_at IS NOT NULL) AS archived
       FROM categories c LEFT JOIN symbols s ON s.id = c.symbol_id
      WHERE c.user_id = $1
      ORDER BY c.kind, c.code`,
    [userId],
  );
  return r.rows;
}
