/**
 * Периоды: неделя, месяц, квартал, год.
 *
 * Из ТЗ на периоды опираются три разные вещи, и все они обязаны понимать
 * границы одинаково: длина бюджета, окно наблюдения на календаре и разбивка
 * графиков в отчёте. Поэтому границы считаются здесь, а не в каждом экране.
 */
import type { PeriodKind } from './types.js';
import {
  type DateStr,
  addDays,
  addMonths,
  daysInRange,
  endOfMonth,
  endOfQuarter,
  endOfWeek,
  endOfYear,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
} from './dates.js';

export interface Period {
  kind: PeriodKind;
  from: DateStr;
  to: DateStr;
}

export function periodOf(date: DateStr, kind: PeriodKind): Period {
  switch (kind) {
    case 'week':
      return { kind, from: startOfWeek(date), to: endOfWeek(date) };
    case 'month':
      return { kind, from: startOfMonth(date), to: endOfMonth(date) };
    case 'quarter':
      return { kind, from: startOfQuarter(date), to: endOfQuarter(date) };
    case 'year':
      return { kind, from: startOfYear(date), to: endOfYear(date) };
  }
}

export function periodLength(period: Period): number {
  return daysInRange(period.from, period.to);
}

export function containsDay(period: Period, date: DateStr): boolean {
  return date >= period.from && date <= period.to;
}

/** Следующий период того же вида. */
export function nextPeriod(period: Period): Period {
  return periodOf(addDays(period.to, 1), period.kind);
}

export function prevPeriod(period: Period): Period {
  return periodOf(addDays(period.from, -1), period.kind);
}

/**
 * Все периоды заданного вида, которые хоть одним днём попадают в отрезок.
 * На этом стоит раскладка бюджета: «месяц со сроком действия год» — это
 * двенадцать месячных периодов внутри года.
 */
export function periodsCovering(from: DateStr, to: DateStr, kind: PeriodKind): Period[] {
  if (to < from) return [];
  const out: Period[] = [];
  let current = periodOf(from, kind);
  // Верхняя граница на случай ошибки в границах: год недель — это 53 периода,
  // десять лет дней — заведомо больше, чем когда-либо понадобится.
  let guard = 0;
  while (current.from <= to && guard < 4000) {
    out.push(current);
    current = nextPeriod(current);
    guard += 1;
  }
  return out;
}

/**
 * Разбивка периода для графиков в отчёте. По ТЗ: месяц бьётся по неделям,
 * квартал и год — помесячно. Неделя бьётся по дням: без этого недельный
 * график оказался бы одной точкой.
 */
export function chartBuckets(period: Period): Period[] {
  switch (period.kind) {
    case 'week':
      return dayBuckets(period);
    case 'month':
      return clampAll(periodsCovering(period.from, period.to, 'week'), period);
    case 'quarter':
    case 'year':
      return clampAll(periodsCovering(period.from, period.to, 'month'), period);
  }
}

function dayBuckets(period: Period): Period[] {
  const out: Period[] = [];
  for (let d = period.from; d <= period.to; d = addDays(d, 1)) {
    out.push({ kind: 'week', from: d, to: d });
  }
  return out;
}

/**
 * Крайние корзины подрезаются границами периода: неделя на стыке месяцев
 * иначе утащила бы в сентябрьский график несколько августовских дней.
 */
function clampAll(buckets: Period[], period: Period): Period[] {
  return buckets.map((b) => ({
    kind: b.kind,
    from: b.from < period.from ? period.from : b.from,
    to: b.to > period.to ? period.to : b.to,
  }));
}

const MONTHS = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
];

const MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

export function monthName(date: DateStr): string {
  return MONTHS[Number(date.slice(5, 7)) - 1]!;
}

export function monthNameShort(date: DateStr): string {
  return monthName(date).slice(0, 3);
}

function dayAndMonth(date: DateStr): string {
  return `${Number(date.slice(8, 10))} ${MONTHS_GENITIVE[Number(date.slice(5, 7)) - 1]}`;
}

/** Подпись периода для экрана. */
export function periodLabel(period: Period): string {
  const year = period.from.slice(0, 4);
  switch (period.kind) {
    case 'week':
      return `${dayAndMonth(period.from)} — ${dayAndMonth(period.to)}`;
    case 'month':
      return `${capitalize(monthName(period.from))} ${year}`;
    case 'quarter': {
      // Номер квартала считается от нуля: март это (3−1)/3 = 0, то есть
      // первый квартал. Без вычитания единицы март уехал бы во второй.
      const q = Math.floor((Number(period.from.slice(5, 7)) - 1) / 3);
      return `${['I', 'II', 'III', 'IV'][q]} квартал ${year}`;
    }
    case 'year':
      return year;
  }
}

/** Короткая подпись корзины графика. */
export function bucketLabel(bucket: Period, parentKind: PeriodKind): string {
  if (parentKind === 'week') return String(Number(bucket.from.slice(8, 10)));
  if (parentKind === 'month') return `${Number(bucket.from.slice(8, 10))}–${Number(bucket.to.slice(8, 10))}`;
  return capitalize(monthNameShort(bucket.from));
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Двенадцать месяцев года — для годового представления календаря. */
export function monthsOfYear(date: DateStr): Period[] {
  const first = startOfYear(date);
  return Array.from({ length: 12 }, (_, i) => periodOf(addMonths(first, i), 'month'));
}
