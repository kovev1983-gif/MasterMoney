import { Router } from 'express';
import { z } from 'zod';
import {
  type DayFigures,
  type FlowKind,
  combinedDailyPlan,
  dayFigures,
  forecast,
  isDateStr,
  monthsOfYear,
  periodOf,
  periodTotals,
  periodsCovering,
  planTotal,
} from '@msave/shared';
import { ah } from '../../middleware/asyncHandler.js';
import { requireAuth } from '../../middleware/auth.js';
import { draftsCount, loadBudgets, loadFacts, overallBudgets } from './data.js';

const dateField = z.string().refine(isDateStr, 'Дата задаётся строкой YYYY-MM-DD');

const boardQuery = z.object({
  /** Сегодняшний день приходит с клиента: сервер в другом часовом поясе. */
  today: dateField,
  /** Выбранный день; по нему определяются показанный месяц и неделя. */
  anchor: dateField,
  /** Окно накопления: неделя или месяц (ТЗ 25:25). */
  window: z.enum(['week', 'month']).default('month'),
  kind: z.enum(['expense', 'income']).default('expense'),
});

export const boardRouter = Router();

boardRouter.use(requireAuth);

/**
 * Календарь целиком одним запросом: четыре числа на каждом дне месяца,
 * итоги по неделе и по месяцу, прогноз и счётчик непроведённых.
 *
 * Плодить запрос на день нельзя: на телефоне тридцать запросов вместо одного
 * заметны сразу.
 */
boardRouter.get(
  '/',
  ah(async (req, res) => {
    const q = boardQuery.parse(req.query);
    const userId = req.auth!.sub;

    const month = periodOf(q.anchor, 'month');
    const week = periodOf(q.anchor, 'week');

    // Неделя на стыке месяцев торчит за его границы, и данные нужны за неё
    // целиком: иначе накопительный итог недели оборвался бы первым числом.
    const from = week.from < month.from ? week.from : month.from;
    const to = week.to > month.to ? week.to : month.to;

    const [facts, budgets, drafts] = await Promise.all([
      loadFacts(userId, from, to),
      loadBudgets(userId, from, to),
      draftsCount(userId),
    ]);

    const plan = combinedDailyPlan(overallBudgets(budgets, q.kind), from, to);

    /*
     * При окне «неделя» накопление обнуляется каждый понедельник, поэтому
     * дни считаются понедельно и потом склеиваются. Один сквозной проход по
     * месяцу дал бы накопление с первого числа, а ТЗ (25:50) просит
     * «накопительно с начала недели».
     */
    const days =
      q.window === 'week'
        ? periodsCovering(month.from, month.to, 'week').flatMap((w) =>
            dayFigures({ kind: q.kind, from: w.from, to: w.to, facts, plan }),
          )
        : dayFigures({ kind: q.kind, from: month.from, to: month.to, facts, plan });

    const monthDays = days.filter((d) => d.date >= month.from && d.date <= month.to);

    const weekDays = dayFigures({ kind: q.kind, from: week.from, to: week.to, facts, plan });
    const monthOnly = dayFigures({ kind: q.kind, from: month.from, to: month.to, facts, plan });

    const monthPlanTotal = planTotal(plan, month.from, month.to);
    const factToDate = monthOnly
      .filter((d) => d.date <= q.today)
      .reduce((sum, d) => sum + d.factDay, 0);

    res.json({
      kind: q.kind,
      window: q.window,
      month: { from: month.from, to: month.to },
      week: { from: week.from, to: week.to },
      days: monthDays,
      // Итог по неделе показывается, когда выбрана неделя; итог по месяцу
      // считается всегда (ТЗ 30:18).
      weekTotals: periodTotals(weekDays, q.kind),
      monthTotals: periodTotals(monthOnly, q.kind),
      forecast: forecast({
        period: month,
        today: q.today,
        factToDate,
        planTotal: monthPlanTotal,
      }),
      draftsCount: drafts,
    });
  }),
);

const yearQuery = z.object({
  today: dateField,
  anchor: dateField,
  kind: z.enum(['expense', 'income']).default('expense'),
});

/** Годовое представление: месяцы складываются в год (ТЗ 30:38). */
boardRouter.get(
  '/year',
  ah(async (req, res) => {
    const q = yearQuery.parse(req.query);
    const userId = req.auth!.sub;
    const year = periodOf(q.anchor, 'year');

    const [facts, budgets] = await Promise.all([
      loadFacts(userId, year.from, year.to),
      loadBudgets(userId, year.from, year.to),
    ]);
    const plan = combinedDailyPlan(overallBudgets(budgets, q.kind), year.from, year.to);

    const months = monthsOfYear(q.anchor).map((month) => {
      const rows = dayFigures({ kind: q.kind, from: month.from, to: month.to, facts, plan });
      return {
        from: month.from,
        to: month.to,
        totals: periodTotals(rows, q.kind),
      };
    });

    const yearRows = dayFigures({ kind: q.kind, from: year.from, to: year.to, facts, plan });

    res.json({
      kind: q.kind,
      year: { from: year.from, to: year.to },
      months,
      yearTotals: periodTotals(yearRows, q.kind),
    });
  }),
);

/** Отдельная ручка счётчика: шапка обновляет его чаще, чем весь календарь. */
boardRouter.get(
  '/drafts',
  ah(async (req, res) => {
    res.json({ count: await draftsCount(req.auth!.sub) });
  }),
);

export type { DayFigures, FlowKind };
