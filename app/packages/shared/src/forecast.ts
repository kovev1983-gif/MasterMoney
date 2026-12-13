/**
 * Прогноз на конец периода.
 *
 * Из ТЗ (48:54): «прогноз должен рассчитываться по методике, которая
 * основывается на тренде, который мы ведём. Если расходы постоянно превышаем
 * в течение выбранного периода, то тренд посчитает, сколько мы потратим
 * к концу данного периода».
 *
 * Методика — средний дневной темп по прошедшим дням периода, продлённый до
 * его конца. Она объяснима человеку одной фразой: «тратите столько же в день
 * дальше — придёте вот к этому». Скользящая средняя и регрессия дают на
 * коротком месяце ту же цифру, но объяснить их на экране нечем.
 */
import { type DateStr, daysBetween } from './dates.js';
import { type Period, periodLength } from './periods.js';

export interface Forecast {
  /** Сколько выйдет к концу периода, если темп сохранится. */
  endOfPeriod: number;
  /** Средний темп в день по прошедшим дням. */
  dailyRate: number;
  /** Сколько дней периода уже прошло, включая сегодня. */
  daysElapsed: number;
  daysTotal: number;
  /** Прогноз против плана: больше единицы означает перерасход. */
  ratioToPlan: number | null;
  /** Хватило ли данных. На первом дне периода прогноз честнее не строить. */
  reliable: boolean;
}

export interface ForecastParams {
  period: Period;
  /** Сегодняшний день. Приходит с клиента, ядро его не вычисляет. */
  today: DateStr;
  /** Накопительный факт на сегодня. */
  factToDate: number;
  /** План на весь период. */
  planTotal: number;
  /**
   * На скольких разных днях периода вообще были операции.
   *
   * Без этого числа средний темп врёт на разовых платежах. Аренда в тридцать
   * восемь тысяч, заплаченная пятого числа, на десятый день даёт «темп»
   * в 3 800 рублей в день и прогноз в 114 тысяч за месяц — втрое больше
   * бюджета по статье, хотя платить больше нечего. Не указано — считаем,
   * что расходы шли каждый прошедший день.
   */
  spreadDays?: number;
}

export function forecast(params: ForecastParams): Forecast {
  const { period, today, factToDate, planTotal } = params;

  const daysTotal = periodLength(period);
  // Сегодня входит в прошедшие дни: день идёт, траты по нему уже есть.
  const clampedToday = today < period.from ? period.from : today > period.to ? period.to : today;
  const daysElapsed = Math.max(1, daysBetween(period.from, clampedToday) + 1);

  const dailyRate = factToDate / daysElapsed;
  const endOfPeriod = Math.round(dailyRate * daysTotal);

  return {
    endOfPeriod,
    dailyRate,
    daysElapsed,
    daysTotal,
    ratioToPlan: planTotal > 0 ? endOfPeriod / planTotal : null,
    /*
     * Прогноз считается надёжным при трёх условиях: период идёт, прошло
     * не меньше трёх дней и траты случались не меньше чем в три разных дня.
     * По одному дню темп угадывается плохо: одна крупная покупка в первый
     * день месяца дала бы прогноз в тридцать таких покупок.
     */
    reliable:
      daysElapsed >= 3 &&
      today <= period.to &&
      (params.spreadDays ?? daysElapsed) >= 3,
  };
}

/**
 * Прогноз по каждой категории — для третьей, неоновой линии на прогресс-барах
 * в отчёте (49:49).
 */
export function forecastByCategory(
  factByCategory: ReadonlyMap<string, number>,
  period: Period,
  today: DateStr,
  planByCategory: ReadonlyMap<string, number>,
): Map<string, Forecast> {
  const out = new Map<string, Forecast>();
  const ids = new Set([...factByCategory.keys(), ...planByCategory.keys()]);
  for (const id of ids) {
    out.set(
      id,
      forecast({
        period,
        today,
        factToDate: factByCategory.get(id) ?? 0,
        planTotal: planByCategory.get(id) ?? 0,
      }),
    );
  }
  return out;
}
