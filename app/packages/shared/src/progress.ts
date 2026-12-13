/**
 * Прогресс: четыре числа на каждом дне календаря, цвет дня, цвет превышения
 * и стрелка динамики.
 *
 * Из ТЗ (27:40): слева факт за день и факт накопительно, справа план за день
 * и план накопительно. Накопление считается от начала выбранного окна
 * наблюдения — недели или месяца, а не от начала бюджета.
 */
import type { FlowKind } from './types.js';
import { type DateStr, addDays } from './dates.js';

/** Проведённая операция в том виде, в каком её видит расчёт. */
export interface FactEntry {
  date: DateStr;
  kind: FlowKind;
  categoryId: string;
  amountKopeks: number;
}

/**
 * Степень превышения бюджета. Пороги из ТЗ (31:05): до 10 % жёлтый,
 * от 10 до 25 % оранжевый, свыше 50 % красный. Промежуток от 25 до 50 %
 * в надиктованном задании не назван; по умолчанию он оранжевый, то есть
 * оранжевый тянется до пятидесяти. Решение записано в реестре требований.
 */
export type OverrunLevel = 'none' | 'warn10' | 'warn25' | 'warn50';

/** Пороги в процентах. Целые: сравнение идёт без дробных чисел. */
export const OVERRUN_THRESHOLDS = { warn10: 10, warn25: 50 } as const;

export function overrunLevel(factKopeks: number, planKopeks: number): OverrunLevel {
  // Без бюджета сравнивать не с чем: любой факт «в плане».
  if (planKopeks <= 0) return 'none';
  return levelOf(factKopeks - planKopeks, planKopeks);
}

/**
 * Степень недобора дохода. Считается от плана, а не от факта: недополучить
 * половину плана — это ровно половина, независимо от того, сколько получено.
 * Через `overrunLevel` это выразить нельзя, деление на нулевой факт дало бы
 * бесконечность.
 */
export function shortfallLevel(factKopeks: number, planKopeks: number): OverrunLevel {
  if (planKopeks <= 0) return 'none';
  return levelOf(planKopeks - factKopeks, planKopeks);
}

/**
 * Порог берётся перекрёстным умножением целых копеек, а не делением.
 *
 * Ровно десять процентов превышения — это именно та граница, которую называет
 * ТЗ, и на ней двоичная дробь подводит: 110/100−1 в числах с плавающей точкой
 * даёт 0.10000000000000009, что больше 0.1, и ровно десятипроцентное
 * превышение уезжало из жёлтого в оранжевый.
 */
function levelOf(excessKopeks: number, planKopeks: number): OverrunLevel {
  if (excessKopeks <= 0) return 'none';
  if (excessKopeks * 100 <= planKopeks * OVERRUN_THRESHOLDS.warn10) return 'warn10';
  if (excessKopeks * 100 <= planKopeks * OVERRUN_THRESHOLDS.warn25) return 'warn25';
  return 'warn50';
}

/** Динамика относительно предыдущего дня. */
export type Trend = 'up' | 'down' | 'flat';

export interface DayFigures {
  date: DateStr;
  /** Факт за день. */
  factDay: number;
  /** Факт накопительно с начала окна наблюдения. */
  factTotal: number;
  /** План за день. */
  planDay: number;
  /** План накопительно с начала окна наблюдения. */
  planTotal: number;
  /** Накопительный факт минус накопительный план. */
  deviation: number;
  /**
   * Накопительно отстаём. Для расходов это перерасход, для доходов недобор,
   * и в обоих случаях день красный.
   */
  behind: boolean;
  level: OverrunLevel;
  trend: Trend;
  /**
   * Хорошая ли динамика. У расходов рост отставания плох, у доходов
   * наоборот: чем больше получаем, тем лучше (29:34).
   */
  trendGood: boolean;
}

export interface DayFiguresParams {
  kind: FlowKind;
  /** Границы окна наблюдения: неделя или месяц. */
  from: DateStr;
  to: DateStr;
  /** Проведённые операции. Черновики сюда не попадают никогда. */
  facts: readonly FactEntry[];
  /** План по дням из `dailyPlan`. */
  plan: ReadonlyMap<DateStr, number>;
}

/** Свод фактов по дням: только нужный вид, только окно наблюдения. */
export function factsByDay(
  facts: readonly FactEntry[],
  kind: FlowKind,
  from: DateStr,
  to: DateStr,
): Map<DateStr, number> {
  const out = new Map<DateStr, number>();
  for (const f of facts) {
    if (f.kind !== kind) continue;
    if (f.date < from || f.date > to) continue;
    out.set(f.date, (out.get(f.date) ?? 0) + f.amountKopeks);
  }
  return out;
}

export function dayFigures(params: DayFiguresParams): DayFigures[] {
  const { kind, from, to, plan } = params;
  const facts = factsByDay(params.facts, kind, from, to);

  const out: DayFigures[] = [];
  let factTotal = 0;
  let planTotal = 0;
  let prevDeviation = 0;

  for (let date = from; date <= to; date = addDays(date, 1)) {
    const factDay = facts.get(date) ?? 0;
    const planDay = plan.get(date) ?? 0;
    factTotal += factDay;
    planTotal += planDay;

    // У расходов отставание — это перерасход, у доходов — недобор.
    const deviation = kind === 'expense' ? factTotal - planTotal : planTotal - factTotal;
    const behind = planTotal > 0 && deviation > 0;

    const level =
      kind === 'expense'
        ? overrunLevel(factTotal, planTotal)
        : shortfallLevel(factTotal, planTotal);

    const diff = deviation - prevDeviation;
    const trend: Trend = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';

    out.push({
      date,
      factDay,
      factTotal,
      planDay,
      planTotal,
      deviation,
      behind,
      level: behind ? level : 'none',
      trend,
      // Стрелка вверх означает рост отставания и всегда плоха; вниз означает
      // возврат к плану и всегда хороша. Вид операции уже учтён в deviation.
      trendGood: trend === 'down' || (trend === 'flat' && !behind),
    });

    // Без этой строки отставание всё время сравнивалось бы с нулём, и стрелка
    // показывала бы не динамику, а сам знак отставания.
    prevDeviation = deviation;
  }

  return out;
}

/** Итог за окно наблюдения: последний накопительный день. */
export interface PeriodTotals {
  fact: number;
  plan: number;
  deviation: number;
  behind: boolean;
  level: OverrunLevel;
  /** Доля исполнения: факт к плану. Без плана пусто. */
  ratio: number | null;
}

export function periodTotals(figures: readonly DayFigures[], kind: FlowKind): PeriodTotals {
  const last = figures[figures.length - 1];
  if (!last) {
    return { fact: 0, plan: 0, deviation: 0, behind: false, level: 'none', ratio: null };
  }
  return {
    fact: last.factTotal,
    plan: last.planTotal,
    deviation: last.deviation,
    behind: last.behind,
    level: last.level,
    ratio: last.planTotal > 0 ? last.factTotal / last.planTotal : null,
  };
}

/** Свод по категориям — для прогресс-баров в отчёте. */
export interface CategoryProgress {
  categoryId: string;
  fact: number;
  plan: number;
  /** Доля исполнения. Пусто, если бюджет по категории не установлен. */
  ratio: number | null;
  level: OverrunLevel;
}

export function categoryProgress(
  facts: readonly FactEntry[],
  kind: FlowKind,
  from: DateStr,
  to: DateStr,
  planByCategory: ReadonlyMap<string, number>,
): CategoryProgress[] {
  const factByCategory = new Map<string, number>();
  for (const f of facts) {
    if (f.kind !== kind) continue;
    if (f.date < from || f.date > to) continue;
    factByCategory.set(f.categoryId, (factByCategory.get(f.categoryId) ?? 0) + f.amountKopeks);
  }

  // В список попадают и категории с бюджетом без трат, и траты без бюджета:
  // по ТЗ (44:11) категория без установленного бюджета показывается одним
  // только фактом, а не прячется.
  const ids = new Set<string>([...factByCategory.keys(), ...planByCategory.keys()]);

  return [...ids]
    .map((categoryId) => {
      const fact = factByCategory.get(categoryId) ?? 0;
      const plan = planByCategory.get(categoryId) ?? 0;
      return {
        categoryId,
        fact,
        plan,
        ratio: plan > 0 ? fact / plan : null,
        level: kind === 'expense' ? overrunLevel(fact, plan) : shortfallLevel(fact, plan),
      } satisfies CategoryProgress;
    })
    .sort((a, b) => b.fact - a.fact);
}
