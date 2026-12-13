import { describe, expect, it } from 'vitest';
import {
  type Budget,
  type FactEntry,
  bucketLabel,
  chartBuckets,
  combinedDailyPlan,
  dailyPlan,
  dayFigures,
  defaultValidity,
  forecast,
  categoryProgress,
  monthsOfYear,
  overrunLevel,
  periodLabel,
  periodOf,
  periodsCovering,
  periodsInValidity,
  periodTotals,
  planTotal,
  shortfallLevel,
  totalOverValidity,
} from '@msave/shared';

/** Бюджет расходов «сто тысяч в месяц» со сроком действия год. */
const monthlyForYear: Budget = {
  id: 'b1',
  kind: 'expense',
  categoryId: null,
  periodKind: 'month',
  amountKopeks: 100_000_00,
  validFrom: '2026-01-01',
  validTo: '2026-12-31',
};

describe('периоды', () => {
  it('границы недели, месяца, квартала и года', () => {
    // 2026-09-10 — четверг
    expect(periodOf('2026-09-10', 'week')).toEqual({
      kind: 'week',
      from: '2026-09-07',
      to: '2026-09-13',
    });
    expect(periodOf('2026-09-10', 'month')).toEqual({
      kind: 'month',
      from: '2026-09-01',
      to: '2026-09-30',
    });
    expect(periodOf('2026-09-10', 'quarter')).toEqual({
      kind: 'quarter',
      from: '2026-07-01',
      to: '2026-09-30',
    });
    expect(periodOf('2026-09-10', 'year')).toEqual({
      kind: 'year',
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });

  it('в году двенадцать месяцев и от 52 до 53 недель', () => {
    expect(periodsCovering('2026-01-01', '2026-12-31', 'month')).toHaveLength(12);
    const weeks = periodsCovering('2026-01-01', '2026-12-31', 'week').length;
    expect(weeks).toBeGreaterThanOrEqual(52);
    expect(weeks).toBeLessThanOrEqual(54);
    expect(monthsOfYear('2026-06-15')).toHaveLength(12);
  });

  it('март попадает в первый квартал, а не во второй', () => {
    expect(periodLabel(periodOf('2026-03-31', 'quarter'))).toBe('I квартал 2026');
    expect(periodLabel(periodOf('2026-04-01', 'quarter'))).toBe('II квартал 2026');
    expect(periodLabel(periodOf('2026-12-31', 'quarter'))).toBe('IV квартал 2026');
  });

  it('подписи периодов', () => {
    expect(periodLabel(periodOf('2026-09-10', 'month'))).toBe('Сентябрь 2026');
    expect(periodLabel(periodOf('2026-09-10', 'week'))).toBe('7 сентября — 13 сентября');
    expect(periodLabel(periodOf('2026-09-10', 'year'))).toBe('2026');
  });

  it('месяц бьётся по неделям, квартал и год помесячно', () => {
    const month = periodOf('2026-09-10', 'month');
    const weeks = chartBuckets(month);
    expect(weeks.length).toBeGreaterThanOrEqual(4);
    // Крайние корзины подрезаны границами месяца
    expect(weeks[0]!.from).toBe('2026-09-01');
    expect(weeks[weeks.length - 1]!.to).toBe('2026-09-30');

    expect(chartBuckets(periodOf('2026-09-10', 'quarter'))).toHaveLength(3);
    expect(chartBuckets(periodOf('2026-09-10', 'year'))).toHaveLength(12);
    expect(chartBuckets(periodOf('2026-09-10', 'week'))).toHaveLength(7);
  });

  it('подписи корзин графика', () => {
    const year = periodOf('2026-09-10', 'year');
    expect(bucketLabel(chartBuckets(year)[0]!, 'year')).toBe('Янв');
    const week = periodOf('2026-09-10', 'week');
    expect(bucketLabel(chartBuckets(week)[0]!, 'week')).toBe('7');
  });
});

describe('раскладка бюджета', () => {
  it('недельные семьсот рублей дают по сто в день, включая выходные', () => {
    const weekly: Budget = {
      id: 'w',
      kind: 'expense',
      categoryId: null,
      periodKind: 'week',
      amountKopeks: 700_00,
      validFrom: '2026-09-07',
      validTo: '2026-09-13',
    };
    const plan = dailyPlan(weekly, '2026-09-07', '2026-09-13');
    expect(plan.size).toBe(7);
    for (const [, value] of plan) expect(value).toBe(100_00);
  });

  it('месяц со сроком действия год означает сумму в каждом месяце', () => {
    expect(totalOverValidity(monthlyForYear)).toBe(100_000_00 * 12);

    // В каждом отдельном месяце ровно сто тысяч, и в коротком, и в длинном
    for (const [from, to] of [
      ['2026-01-01', '2026-01-31'],
      ['2026-02-01', '2026-02-28'],
      ['2026-04-01', '2026-04-30'],
    ] as const) {
      expect(planTotal(dailyPlan(monthlyForYear, from, to), from, to)).toBe(100_000_00);
    }
  });

  it('свой срок через високосный февраль распределяет одну сумму вплоть до последней копейки', () => {
    const custom: Budget = { ...monthlyForYear, periodKind: 'custom', validFrom: '2028-02-28', validTo: '2028-03-02', amountKopeks: 403 };
    expect(periodsInValidity(custom)).toBe(1);
    expect(totalOverValidity(custom)).toBe(403);
    expect([...dailyPlan(custom, '2028-02-01', '2028-03-31').values()]).toEqual([101, 101, 101, 100]);
    expect([...dailyPlan(custom, '2028-03-01', '2028-03-01').values()]).toEqual([101]);
    expect(totalOverValidity({ ...custom, validFrom: custom.validTo })).toBe(403);
  });

  it('итог частичного месяца совпадает с суммой дневных долей', () => {
    const budget = { ...monthlyForYear, validFrom: '2026-04-15', validTo: '2026-05-02', amountKopeks: 3100 };
    const plan = dailyPlan(budget, budget.validFrom, budget.validTo);
    expect(totalOverValidity(budget)).toBe(planTotal(plan, budget.validFrom, budget.validTo));
    expect(totalOverValidity(budget)).toBe(16 * 103 + 2 * 100);
  });

  it('дневной темп зависит от длины месяца, а не от запрошенного окна', () => {
    // Тридцать дней в апреле против тридцати одного в мае: дневная доля разная
    const april = dailyPlan(monthlyForYear, '2026-04-10', '2026-04-10').get('2026-04-10')!;
    const may = dailyPlan(monthlyForYear, '2026-05-10', '2026-05-10').get('2026-05-10')!;
    expect(april).toBeGreaterThan(may);

    // Доля отличается от ровного деления не больше чем на копейку: остаток
    // раскидан по первым дням месяца, поэтому точного равенства тут нет
    expect(Math.abs(april - 100_000_00 / 30)).toBeLessThanOrEqual(1);
    expect(Math.abs(may - 100_000_00 / 31)).toBeLessThanOrEqual(1);

    // Запрошенное окно на долю не влияет: тот же день в широком окне тот же
    const wide = dailyPlan(monthlyForYear, '2026-01-01', '2026-12-31').get('2026-04-10')!;
    expect(wide).toBe(april);
  });

  it('срок действия режет период, но не меняет дневной темп', () => {
    // Бюджет начинается пятнадцатого: со второй половины месяца темп должен
    // остаться прежним, а не удвоиться
    const halfMonth: Budget = { ...monthlyForYear, validFrom: '2026-09-15', validTo: '2026-09-30' };
    const plan = dailyPlan(halfMonth, '2026-09-01', '2026-09-30');
    expect(plan.get('2026-09-14')).toBeUndefined();
    expect(plan.get('2026-09-15')).toBe(Math.trunc(100_000_00 / 30));
    expect(planTotal(plan, '2026-09-01', '2026-09-30')).toBeLessThan(100_000_00);
  });

  it('сумма долей за период сходится с бюджетом на любой длине месяца', () => {
    for (const [from, to] of [
      ['2026-01-01', '2026-01-31'],
      ['2026-02-01', '2026-02-28'],
      ['2024-02-01', '2024-02-29'],
      ['2026-11-01', '2026-11-30'],
    ] as const) {
      const b: Budget = { ...monthlyForYear, validFrom: from, validTo: to };
      expect(planTotal(dailyPlan(b, from, to), from, to)).toBe(100_000_00);
    }
  });

  it('несколько бюджетов складываются по дням', () => {
    const second: Budget = { ...monthlyForYear, id: 'b2', amountKopeks: 50_000_00 };
    const plan = combinedDailyPlan([monthlyForYear, second], '2026-09-01', '2026-09-30');
    expect(planTotal(plan, '2026-09-01', '2026-09-30')).toBe(150_000_00);
  });

  it('срок действия по умолчанию покрывает нужное число периодов', () => {
    expect(defaultValidity(periodOf('2026-01-15', 'month'), 12)).toEqual({
      validFrom: '2026-01-01',
      validTo: '2026-12-31',
    });
    expect(defaultValidity(periodOf('2026-09-10', 'week'), 1)).toEqual({
      validFrom: '2026-09-07',
      validTo: '2026-09-13',
    });
  });
});

describe('цвета превышения', () => {
  it('пороги из ТЗ', () => {
    expect(overrunLevel(100, 100)).toBe('none');
    expect(overrunLevel(90, 100)).toBe('none');
    expect(overrunLevel(105, 100)).toBe('warn10');
    expect(overrunLevel(110, 100)).toBe('warn10');
    expect(overrunLevel(111, 100)).toBe('warn25');
    // Промежуток 25–50 % в ТЗ не назван, по умолчанию остаётся оранжевым
    expect(overrunLevel(140, 100)).toBe('warn25');
    expect(overrunLevel(150, 100)).toBe('warn25');
    expect(overrunLevel(151, 100)).toBe('warn50');
  });

  it('без бюджета сравнивать не с чем', () => {
    expect(overrunLevel(5000, 0)).toBe('none');
    expect(shortfallLevel(0, 0)).toBe('none');
  });

  it('недобор дохода считается от плана и переживает нулевой факт', () => {
    expect(shortfallLevel(100, 100)).toBe('none');
    expect(shortfallLevel(120, 100)).toBe('none');
    expect(shortfallLevel(95, 100)).toBe('warn10');
    expect(shortfallLevel(60, 100)).toBe('warn25');
    expect(shortfallLevel(0, 100)).toBe('warn50');
  });
});

describe('четыре числа на дне', () => {
  const week = periodOf('2026-09-10', 'week');
  const plan = dailyPlan(
    {
      id: 'w',
      kind: 'expense',
      categoryId: null,
      periodKind: 'week',
      amountKopeks: 700_00,
      validFrom: week.from,
      validTo: week.to,
    },
    week.from,
    week.to,
  );

  const facts: FactEntry[] = [
    { date: '2026-09-07', kind: 'expense', categoryId: 'c1', amountKopeks: 50_00 },
    { date: '2026-09-08', kind: 'expense', categoryId: 'c1', amountKopeks: 300_00 },
    { date: '2026-09-09', kind: 'expense', categoryId: 'c2', amountKopeks: 40_00 },
  ];

  const figures = dayFigures({ kind: 'expense', from: week.from, to: week.to, facts, plan });

  it('накопление идёт с начала окна наблюдения', () => {
    expect(figures[0]!.factTotal).toBe(50_00);
    expect(figures[1]!.factTotal).toBe(350_00);
    expect(figures[2]!.factTotal).toBe(390_00);
    expect(figures[2]!.planTotal).toBe(300_00);
  });

  it('день краснеет только при накопительном отставании', () => {
    // В первый день потратили 50 при плане 100 — идём с запасом
    expect(figures[0]!.behind).toBe(false);
    // Во второй накопительно 350 против 200 — обогнали план
    expect(figures[1]!.behind).toBe(true);
    expect(figures[1]!.level).toBe('warn50');
  });

  it('стрелка динамики сравнивает отставание с предыдущим днём', () => {
    // Отставание выросло с −50 до +150
    expect(figures[1]!.trend).toBe('up');
    expect(figures[1]!.trendGood).toBe(false);
    // На третий день потратили 40 при плане 100 — отставание сократилось
    expect(figures[2]!.trend).toBe('down');
    expect(figures[2]!.trendGood).toBe(true);
  });

  it('дни без операций дают ноль, а не пропуск', () => {
    expect(figures).toHaveLength(7);
    expect(figures[6]!.factDay).toBe(0);
    expect(figures[6]!.factTotal).toBe(390_00);
  });

  it('черновики в расчёт не попадают: их просто нет во входных данных', () => {
    const withoutFacts = dayFigures({ kind: 'expense', from: week.from, to: week.to, facts: [], plan });
    expect(withoutFacts[6]!.factTotal).toBe(0);
    expect(withoutFacts.every((d) => !d.behind)).toBe(true);
  });

  it('у доходов отставание — это недобор', () => {
    const incomePlan = dailyPlan(
      {
        id: 'i',
        kind: 'income',
        categoryId: null,
        periodKind: 'week',
        amountKopeks: 700_00,
        validFrom: week.from,
        validTo: week.to,
      },
      week.from,
      week.to,
    );
    const incomeFacts: FactEntry[] = [
      { date: '2026-09-07', kind: 'income', categoryId: 'i1', amountKopeks: 10_00 },
    ];
    const rows = dayFigures({
      kind: 'income',
      from: week.from,
      to: week.to,
      facts: incomeFacts,
      plan: incomePlan,
    });
    // Получили десять рублей при плане сто — недобор, день красный
    expect(rows[0]!.behind).toBe(true);
    expect(rows[0]!.deviation).toBe(90_00);
  });

  it('итог за период берётся с последнего дня', () => {
    const totals = periodTotals(figures, 'expense');
    expect(totals.fact).toBe(390_00);
    expect(totals.plan).toBe(700_00);
    expect(totals.ratio).toBeCloseTo(390 / 700, 5);
  });
});

describe('свод по категориям', () => {
  const facts: FactEntry[] = [
    { date: '2026-09-08', kind: 'expense', categoryId: 'c1', amountKopeks: 300_00 },
    { date: '2026-09-09', kind: 'expense', categoryId: 'c2', amountKopeks: 40_00 },
    { date: '2026-09-09', kind: 'income', categoryId: 'i1', amountKopeks: 900_00 },
  ];

  it('категория без бюджета показывается одним фактом, а не прячется', () => {
    const rows = categoryProgress(
      facts,
      'expense',
      '2026-09-01',
      '2026-09-30',
      new Map([['c1', 200_00]]),
    );
    expect(rows).toHaveLength(2);
    const c2 = rows.find((r) => r.categoryId === 'c2')!;
    expect(c2.plan).toBe(0);
    expect(c2.ratio).toBeNull();
  });

  it('бюджет без трат тоже попадает в список', () => {
    const rows = categoryProgress(
      facts,
      'expense',
      '2026-09-01',
      '2026-09-30',
      new Map([['c3', 500_00]]),
    );
    const c3 = rows.find((r) => r.categoryId === 'c3')!;
    expect(c3.fact).toBe(0);
    expect(c3.ratio).toBe(0);
  });

  it('доходы не смешиваются с расходами', () => {
    const rows = categoryProgress(facts, 'income', '2026-09-01', '2026-09-30', new Map());
    expect(rows).toHaveLength(1);
    expect(rows[0]!.categoryId).toBe('i1');
  });
});

describe('прогноз', () => {
  const september = periodOf('2026-09-10', 'month');

  it('средний темп продлевается до конца периода', () => {
    // Десять дней прошло, потрачено 30 000 — по 3 000 в день, в месяце 30 дней
    const f = forecast({
      period: september,
      today: '2026-09-10',
      factToDate: 30_000_00,
      planTotal: 100_000_00,
    });
    expect(f.daysElapsed).toBe(10);
    expect(f.daysTotal).toBe(30);
    expect(f.endOfPeriod).toBe(90_000_00);
    expect(f.ratioToPlan).toBeCloseTo(0.9, 5);
    expect(f.reliable).toBe(true);
  });

  it('перерасход виден заранее', () => {
    const f = forecast({
      period: september,
      today: '2026-09-10',
      factToDate: 50_000_00,
      planTotal: 100_000_00,
    });
    expect(f.endOfPeriod).toBe(150_000_00);
    expect(f.ratioToPlan).toBeCloseTo(1.5, 5);
  });

  it('на первых днях периода прогноз помечен ненадёжным', () => {
    expect(forecast({ period: september, today: '2026-09-01', factToDate: 5_000_00, planTotal: 0 }).reliable).toBe(false);
    expect(forecast({ period: september, today: '2026-09-03', factToDate: 5_000_00, planTotal: 0 }).reliable).toBe(true);
  });

  it('сегодня за пределами периода не ломает счёт дней', () => {
    const f = forecast({
      period: september,
      today: '2026-10-15',
      factToDate: 90_000_00,
      planTotal: 100_000_00,
    });
    expect(f.daysElapsed).toBe(30);
    expect(f.endOfPeriod).toBe(90_000_00);
  });

  it('разовый платёж прогнозу не подлежит', () => {
    /*
     * Аренда в 38 000, заплаченная один раз пятого числа, на десятый день
     * даёт «темп» 3 800 в день и прогноз 114 000 за месяц — втрое больше
     * бюджета по статье, хотя платить больше нечего. Такой прогноз помечен
     * ненадёжным и на экран не выходит.
     */
    const single = forecast({
      period: september,
      today: '2026-09-10',
      factToDate: 38_000_00,
      planTotal: 40_000_00,
      spreadDays: 1,
    });
    expect(single.reliable).toBe(false);

    // Те же деньги, растянутые на несколько дней, прогнозу поддаются
    const spread = forecast({
      period: september,
      today: '2026-09-10',
      factToDate: 38_000_00,
      planTotal: 40_000_00,
      spreadDays: 6,
    });
    expect(spread.reliable).toBe(true);
  });

  it('без плана доля не считается', () => {
    expect(
      forecast({ period: september, today: '2026-09-10', factToDate: 1000, planTotal: 0 }).ratioToPlan,
    ).toBeNull();
  });
});
