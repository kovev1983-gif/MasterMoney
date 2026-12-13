import { tr, language, formatRub, monthName } from '../../shared/i18n/index.ts';
import { useEffect, useState } from 'react';
import type { FlowKind } from '@msave/shared';
import { Radar } from '../charts/Radar.tsx';
import { reportApi, today as todayStr, type ReportResponse, type YearResponse } from '../../shared/api/money.ts';

/**
 * Годовое представление (ТЗ 30:38): месяцы складываются в год, у каждого
 * те же четыре цифры. Карточка месяца переворачивается, и на обороте
 * радарная диаграмма по категориям (31:58).
 */
export function YearGrid({
  year,
  kind,
  anchor,
  onPickMonth,
}: {
  year: YearResponse;
  kind: FlowKind;
  anchor: string;
  onPickMonth: (from: string) => void;
}) {
  const [flipped, setFlipped] = useState<string | null>(null);

  return (
    <div className="year">
      {year.months.map((month) => {
        const isFlipped = flipped === month.from;
        return (
          <div key={month.from} className={`ycard${isFlipped ? ' ycard--flipped' : ''}`}>
            <div className="ycard__inner">
              <div className={`ycard__face ycard__front${month.totals.behind ? ' ycard__front--behind' : ''}`}>
                <div className="ycard__head">
                  <button type="button" className="ycard__name" onClick={() => onPickMonth(month.from)}>
                    {monthName(month.from)}
                  </button>
                  <button
                    type="button"
                    className="ycard__flip"
                    onClick={() => setFlipped(month.from)}
                    title={tr("Показать диаграмму по категориям")}
                    aria-label={tr("Перевернуть карточку")}
                  >
                    ⟳
                  </button>
                </div>

                <div className="ycard__figures">
                  <span className="ycard__fact">{formatRub(month.totals.fact)} ₽</span>
                  <span className="ycard__plan">
                    {month.totals.plan > 0 ? tr("план {0} ₽", formatRub(month.totals.plan)) : tr("без бюджета")}
                  </span>
                  {month.totals.plan > 0 && (
                    <span className={`ycard__dev ycard__dev--${month.totals.behind ? 'bad' : 'good'}`}>
                      {month.totals.behind ? '+' : '−'}
                      {formatRub(Math.abs(month.totals.deviation))} ₽
                    </span>
                  )}
                </div>

                {month.totals.plan > 0 && (
                  <div className="ycard__bar">
                    <span
                      className={`ycard__fill ycard__fill--${month.totals.level}`}
                      style={{ width: `${Math.min(100, (month.totals.ratio ?? 0) * 100)}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="ycard__face ycard__back">
                <div className="ycard__head">
                  <span className="ycard__name">{monthName(month.from)}</span>
                  <button
                    type="button"
                    className="ycard__flip"
                    onClick={() => setFlipped(null)}
                    aria-label={tr("Перевернуть обратно")}
                  >
                    ⟲
                  </button>
                </div>
                {isFlipped && <MonthRadar anchor={month.from} kind={kind} />}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Радар по категориям месяца. Данные тянутся только когда карточку
 * перевернули: грузить двенадцать отчётов ради одного взгляда незачем.
 */
function MonthRadar({ anchor, kind }: { anchor: string; kind: FlowKind }) {
  const [report, setReport] = useState<ReportResponse | null>(null);

  useEffect(() => {
    let alive = true;
    void reportApi
      .get({ today: todayStr(), anchor, period: 'month' })
      .then((r) => {
        if (alive) setReport(r);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [anchor]);

  if (!report) return <p className="ycard__loading">{tr("Считаем…")}</p>;

  const side = kind === 'expense' ? report.expense : report.income;
  const names = new Map(report.categories.map((c) => [c.id, c]));

  const axes = side.categories.slice(0, 8).map((c) => ({
    label: names.get(c.categoryId)?.name ?? '—',
    /*
     * Луч — категория, бюджет равен ста процентам, факт строится поверх
     * (ТЗ 33:13). Категория без бюджета точки плана не получает.
     */
    plan: c.plan > 0 ? 1 : null,
    fact: c.plan > 0 ? c.fact / c.plan : null,
    raw: c.fact,
  }));

  if (!axes.length) return <p className="ycard__loading">{tr("Операций за месяц нет")}</p>;

  return <Radar axes={axes} />;
}
