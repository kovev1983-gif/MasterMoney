/**
 * Деньги.
 *
 * Внутри программы сумма — целое число копеек. Рубли с плавающей точкой
 * сюда не попадают ни на шаг: 0.1 + 0.2 в двоичной дроби даёт 0.30000000000000004,
 * и при делении месячного бюджета на тридцать дней такая ошибка накапливается
 * до заметных на экране копеек. В базе тот же смысл хранится как numeric(14,2),
 * а numeric из pg приходит строкой — её и разбираем, не превращая в число.
 */

/** Копейки из строки numeric, как её отдаёт PostgreSQL: «1234.50». */
export function kopeksFromNumeric(value: string): number {
  const [whole = '0', frac = ''] = value.trim().split('.');
  const sign = whole.startsWith('-') ? -1 : 1;
  const rub = Math.abs(Number(whole));
  const kop = Number((frac + '00').slice(0, 2));
  return sign * (rub * 100 + kop);
}

/** Копейки в строку для numeric-колонки. */
export function kopeksToNumeric(kopeks: number): string {
  const sign = kopeks < 0 ? '-' : '';
  const abs = Math.abs(Math.round(kopeks));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Рубли, введённые человеком, в копейки. Принимает «1 234,50» и «1234.5».
 *
 * `\s` в JavaScript покрывает и неразрывный пробел U+00A0 — именно им
 * форматируются разряды на экране, и он приезжает обратно, когда сумму
 * копируют оттуда и вставляют в поле ввода.
 */
export function kopeksFromInput(input: string): number | null {
  const cleaned = input.replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d*\.?\d*$/.test(cleaned) || cleaned === '' || cleaned === '-') return null;
  return Math.round(Number(cleaned) * 100);
}

/**
 * Делит сумму на n частей без потери копеек: остаток раскидывается по первым
 * частям. Бюджет 100 ₽ на три дня даёт 33,34 + 33,33 + 33,33, а не три раза
 * по 33,33 с потерянной копейкой.
 */
export function splitEvenly(kopeks: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = Math.trunc(kopeks / parts);
  const rest = kopeks - base * parts;
  const sign = rest < 0 ? -1 : 1;
  return Array.from({ length: parts }, (_, i) => base + (i < Math.abs(rest) ? sign : 0));
}

const RUB_FORMAT = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Сумма для экрана. Копейки по умолчанию не показываем: на календаре четыре
 * числа в клетке, и «12 340,00» вместо «12 340» ломает вёрстку дня.
 * Знак рубля отдельным символом, чтобы вёрстка могла его подсветить.
 */
export function formatRub(kopeks: number, withKopeks = false): string {
  const abs = Math.abs(kopeks);
  const sign = kopeks < 0 ? '−' : '';
  if (!withKopeks) return `${sign}${RUB_FORMAT.format(Math.round(abs / 100))}`;
  const rub = RUB_FORMAT.format(Math.floor(abs / 100));
  return `${sign}${rub},${String(abs % 100).padStart(2, '0')}`;
}

/** Знак рубля. Держим одной константой, чтобы не разъезжался по компонентам. */
export const RUB_SIGN = '₽';
