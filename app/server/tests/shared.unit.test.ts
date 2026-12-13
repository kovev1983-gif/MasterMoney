import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  daysInRange,
  endOfMonth,
  endOfQuarter,
  eachDay,
  formatCategoryCode,
  formatRub,
  kopeksFromInput,
  kopeksFromNumeric,
  kopeksToNumeric,
  splitEvenly,
  startOfQuarter,
  startOfWeek,
  weightTier,
} from '@msave/shared';

/**
 * Неразрывный пробел U+00A0 — им Intl разделяет разряды в русской локали.
 * Собран из кода символа намеренно: сам по себе он в исходнике неотличим
 * от обычного пробела, и подмена прошла бы незамеченной.
 */
const NBSP = String.fromCharCode(0xa0);

describe('деньги', () => {
  it('разбирает numeric из базы без потери копеек', () => {
    expect(kopeksFromNumeric('1234.50')).toBe(123_450);
    expect(kopeksFromNumeric('0.05')).toBe(5);
    expect(kopeksFromNumeric('100')).toBe(10_000);
    expect(kopeksFromNumeric('-42.99')).toBe(-4_299);
  });

  it('складывает обратно ровно то же значение', () => {
    for (const value of ['0.00', '1234.50', '999999.99', '-42.99']) {
      expect(kopeksToNumeric(kopeksFromNumeric(value))).toBe(value);
    }
  });

  it('принимает то, как человек набирает сумму', () => {
    expect(kopeksFromInput('1 234,50')).toBe(123_450);
    expect(kopeksFromInput('1234.5')).toBe(123_450);
    expect(kopeksFromInput('')).toBeNull();
    expect(kopeksFromInput('сто')).toBeNull();
  });

  it('принимает сумму, скопированную с экрана', () => {
    // Разряды на экране разделены неразрывным пробелом, и он приезжает
    // вместе с текстом при копировании. Обычный пробел этот случай не ловит.
    expect(kopeksFromInput(formatRub(123_450))).toBe(123_500);
    expect(kopeksFromInput(formatRub(123_450, true))).toBe(123_450);
    expect(kopeksFromInput(`1${NBSP}234,50`)).toBe(123_450);
  });

  it('делит сумму без потерянных копеек', () => {
    // 100 рублей на три дня: сумма частей обязана сойтись с исходной
    const parts = splitEvenly(10_000, 3);
    expect(parts).toEqual([3_334, 3_333, 3_333]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10_000);
  });

  it('делит бюджет месяца на любое число дней без расхождения', () => {
    for (const days of [28, 29, 30, 31]) {
      const parts = splitEvenly(100_000_00, days);
      expect(parts).toHaveLength(days);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(100_000_00);
    }
  });

  it('печатает сумму для экрана', () => {
    // Без копеек сумма округляется, а не обрезается: на календаре четыре
    // числа в клетке дня, и копейки туда не помещаются. Половина уходит
    // вверх по модулю, поэтому расход и такой же доход выглядят одинаково.
    expect(formatRub(123_450)).toBe(`1${NBSP}235`);
    expect(formatRub(123_449)).toBe(`1${NBSP}234`);
    expect(formatRub(-123_450)).toBe(`−1${NBSP}235`);
    expect(formatRub(123_450, true)).toBe(`1${NBSP}234,50`);
    expect(formatRub(-50_00)).toBe('−50');
    expect(formatRub(0)).toBe('0');
  });

  it('разряды разделяются неразрывным пробелом', () => {
    // Обычный пробел здесь был бы ошибкой: «1 235» разорвалось бы по
    // переносу строки на «1» и «235». Проверка стоит отдельно, потому что
    // на глаз эти два пробела не различаются и правка прошла бы незаметно.
    expect(formatRub(123_450)).toContain(NBSP);
    expect(formatRub(123_450)).not.toContain(' ');
  });
});

describe('ступени операции', () => {
  it('нижняя граница входит в ступень', () => {
    expect(weightTier(499_99)).toBe('tiny');
    expect(weightTier(500_00)).toBe('small');
    expect(weightTier(1_999_99)).toBe('small');
    expect(weightTier(2_000_00)).toBe('medium');
    expect(weightTier(9_999_99)).toBe('medium');
    expect(weightTier(10_000_00)).toBe('large');
    expect(weightTier(24_999_99)).toBe('large');
    expect(weightTier(25_000_00)).toBe('huge');
    expect(weightTier(499_999_99)).toBe('huge');
    expect(weightTier(500_000_00)).toBe('giant');
  });

  it('ноль и знак', () => {
    expect(weightTier(0)).toBe('tiny');
    expect(weightTier(-30_000_00)).toBe('huge');
  });
});

describe('даты', () => {
  it('неделя начинается с понедельника', () => {
    // 2026-09-10 — четверг
    expect(startOfWeek('2026-09-10')).toBe('2026-09-07');
    expect(startOfWeek('2026-09-07')).toBe('2026-09-07');
    expect(startOfWeek('2026-09-13')).toBe('2026-09-07');
  });

  it('конец месяца в феврале високосного и обычного года', () => {
    expect(endOfMonth('2024-02-10')).toBe('2024-02-29');
    expect(endOfMonth('2026-02-10')).toBe('2026-02-28');
  });

  it('сдвиг на месяц прижимает 31-е к последнему дню короткого месяца', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 3)).toBe('2026-04-30');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('квартал', () => {
    expect(startOfQuarter('2026-09-10')).toBe('2026-07-01');
    expect(endOfQuarter('2026-09-10')).toBe('2026-09-30');
    expect(startOfQuarter('2026-01-01')).toBe('2026-01-01');
    expect(endOfQuarter('2026-12-31')).toBe('2026-12-31');
  });

  it('переход через границу года не сдвигает день', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('дни отрезка включают обе границы', () => {
    expect(daysInRange('2026-09-07', '2026-09-13')).toBe(7);
    expect(eachDay('2026-09-07', '2026-09-09')).toEqual([
      '2026-09-07',
      '2026-09-08',
      '2026-09-09',
    ]);
  });
});

describe('коды категорий', () => {
  it('расход и доход различаются префиксом', () => {
    expect(formatCategoryCode('expense', 1)).toBe('EXP-01');
    expect(formatCategoryCode('income', 12)).toBe('INC-12');
    expect(formatCategoryCode('expense', 137)).toBe('EXP-137');
  });
});
