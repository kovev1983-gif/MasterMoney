/**
 * Даты — строки `YYYY-MM-DD`, без часовых поясов и без объектов Date в расчётах.
 *
 * «Сегодня» ядро само никогда не вычисляет: день приходит параметром с клиента.
 * Телефон в другом часовом поясе иначе получил бы чужой текущий день, и расход,
 * занесённый вечером, уехал бы на сутки — вместе с ним поехали бы накопительные
 * цифры на календаре.
 */

export type DateStr = string;

const DAY_MS = 86_400_000;

export function isDateStr(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** Разбор в UTC: любые вычисления дней идут в UTC, поэтому сдвига нет. */
function toUtc(date: DateStr): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

function fromUtc(ms: number): DateStr {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: DateStr, days: number): DateStr {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** Разница в днях: b − a. */
export function daysBetween(a: DateStr, b: DateStr): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

export function compareDates(a: DateStr, b: DateStr): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** День недели, 1 — понедельник, 7 — воскресенье. */
export function weekday(date: DateStr): number {
  const wd = new Date(toUtc(date)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** Понедельник недели, в которую попадает день. */
export function startOfWeek(date: DateStr): DateStr {
  return addDays(date, -(weekday(date) - 1));
}

export function endOfWeek(date: DateStr): DateStr {
  return addDays(startOfWeek(date), 6);
}

export function startOfMonth(date: DateStr): DateStr {
  return `${date.slice(0, 7)}-01`;
}

export function endOfMonth(date: DateStr): DateStr {
  const [y, m] = date.split('-').map(Number);
  return fromUtc(Date.UTC(y!, m!, 0));
}

export function startOfQuarter(date: DateStr): DateStr {
  const [y, m] = date.split('-').map(Number);
  const first = Math.floor((m! - 1) / 3) * 3 + 1;
  return `${y}-${String(first).padStart(2, '0')}-01`;
}

export function endOfQuarter(date: DateStr): DateStr {
  return endOfMonth(addMonths(startOfQuarter(date), 2));
}

export function startOfYear(date: DateStr): DateStr {
  return `${date.slice(0, 4)}-01-01`;
}

export function endOfYear(date: DateStr): DateStr {
  return `${date.slice(0, 4)}-12-31`;
}

/**
 * Сдвиг на месяцы с прижатием к последнему дню. 31 января плюс месяц даёт
 * 28 февраля, а не 3 марта: бюджет, поставленный на 31-е, иначе перепрыгивал
 * бы через короткий месяц.
 */
export function addMonths(date: DateStr, months: number): DateStr {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y!, m! - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return fromUtc(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d!, lastDay)));
}

/** Все дни отрезка включительно. */
export function eachDay(from: DateStr, to: DateStr): DateStr[] {
  const out: DateStr[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function daysInRange(from: DateStr, to: DateStr): number {
  return daysBetween(from, to) + 1;
}
