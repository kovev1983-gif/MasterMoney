/**
 * Бюджеты и их раскладка по дням.
 *
 * Из ТЗ (19:54): длина бюджета и срок его действия задаются отдельно. Бюджет
 * «месяц, 100 000» со сроком действия год означает по сто тысяч в каждом
 * месяце года, а не сто тысяч на год. Внутри периода сумма делится по дням
 * поровну, включая выходные (26:46): недельные семьсот рублей дают по сто
 * рублей в день.
 */
import type { BudgetPeriodKind, FlowKind } from './types.js';
import { type DateStr, addDays, daysBetween, daysInRange } from './dates.js';
import { type Period, nextPeriod, periodsCovering } from './periods.js';

export interface Budget {
  proportional?: boolean;
  id: string;
  kind: FlowKind;
  /** Пусто означает бюджет в целом, без разбивки по категориям. */
  categoryId: string | null;
  periodKind: BudgetPeriodKind;
  amountKopeks: number;
  /** Срок действия. Задаётся отдельно от длины периода. */
  validFrom: DateStr;
  validTo: DateStr;
}

type Validity = Pick<Budget, 'periodKind' | 'validFrom' | 'validTo'>;
type Plan = Validity & Pick<Budget, 'amountKopeks'>;

function budgetPeriods(budget: Validity, from: DateStr, to: DateStr) {
  return budget.periodKind === 'custom'
    ? [{ from: budget.validFrom, to: budget.validTo }]
    : periodsCovering(from, to, budget.periodKind);
}

// Остаток от деления в копейках распределяется по первым дням периода.
function cumulativeShare(amount: number, length: number, elapsed: number): number {
  return Math.floor(amount / length) * elapsed + Math.min(amount % length, elapsed);
}

/**
 * План на каждый день отрезка от одного бюджета.
 *
 * Дневная доля считается от полной длины периода, а не от числа дней,
 * попавших в срок действия. Иначе бюджет, начатый пятнадцатого числа, дал бы
 * во второй половине месяца двойной дневной темп, и человек увидел бы на
 * календаре план, которого не задавал.
 */
export function dailyPlan(budget: Budget, from: DateStr, to: DateStr): Map<DateStr, number> {
  const out = new Map<DateStr, number>();
  if (to < from) return out;

  const windowFrom = from > budget.validFrom ? from : budget.validFrom;
  const windowTo = to < budget.validTo ? to : budget.validTo;
  if (windowTo < windowFrom) return out;

  for (const period of budgetPeriods(budget, windowFrom, windowTo)) {
    const length = daysInRange(period.from, period.to);
    const first = Math.max(0, daysBetween(period.from, windowFrom));
    const end = Math.min(length, daysInRange(period.from, windowTo));
    for (let i = first; i < end; i++) {
      const amount = cumulativeShare(budget.amountKopeks, length, i + 1) - cumulativeShare(budget.amountKopeks, length, i);
      out.set(addDays(period.from, i), amount);
    }
  }
  return out;
}

/**
 * Свод планов нескольких бюджетов по дням.
 *
 * Бюджет в целом и бюджеты по категориям в один свод не смешиваются: по ТЗ
 * это разные строки учёта, и общий бюджет не является суммой категорийных.
 * Отбор нужных бюджетов делает вызывающая сторона.
 */
export function combinedDailyPlan(
  budgets: readonly Budget[],
  from: DateStr,
  to: DateStr,
): Map<DateStr, number> {
  const out = new Map<DateStr, number>();
  for (const budget of budgets) {
    for (const [day, amount] of dailyPlan(budget, from, to)) {
      out.set(day, (out.get(day) ?? 0) + amount);
    }
  }
  return out;
}

/** Сумма плана за отрезок. */
export function planTotal(plan: ReadonlyMap<DateStr, number>, from: DateStr, to: DateStr): number {
  let sum = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) sum += plan.get(d) ?? 0;
  return sum;
}

/** Действует ли бюджет в этот день. */
export function budgetActiveOn(budget: Budget, date: DateStr): boolean {
  return date >= budget.validFrom && date <= budget.validTo;
}

/**
 * Отбор бюджетов под запрос. `categoryId` со значением `null` означает
 * «бюджет в целом», строка — конкретную категорию.
 */
export function pickBudgets(
  budgets: readonly Budget[],
  kind: FlowKind,
  categoryId: string | null,
): Budget[] {
  return budgets.filter((b) => b.kind === kind && b.categoryId === categoryId);
}

/**
 * Сколько периодов бюджета укладывается в срок действия. Нужно на экране
 * установки бюджета: человек вводит сумму на месяц и должен сразу видеть,
 * во что это выльется за год.
 */
export function periodsInValidity(budget: Validity): number {
  return budgetPeriods(budget, budget.validFrom, budget.validTo).length;
}

/** Итого по бюджету за весь срок действия. */
export function totalOverValidity(budget: Plan): number {
  let total = 0;
  for (const period of budgetPeriods(budget, budget.validFrom, budget.validTo)) {
    const length = daysInRange(period.from, period.to);
    const first = Math.max(0, daysBetween(period.from, budget.validFrom));
    const end = Math.min(length, daysInRange(period.from, budget.validTo));
    total += cumulativeShare(budget.amountKopeks, length, end) - cumulativeShare(budget.amountKopeks, length, first);
  }
  return total;
}

/**
 * Срок действия по умолчанию: от начала выбранного периода на указанное
 * число периодов вперёд. Экран установки бюджета предлагает срок,
 * а не заставляет вводить обе даты руками.
 */
export function defaultValidity(
  start: Period,
  count: number,
): { validFrom: DateStr; validTo: DateStr } {
  let last = start;
  for (let i = 1; i < Math.max(1, count); i += 1) last = nextPeriod(last);
  return { validFrom: start.from, validTo: last.to };
}
