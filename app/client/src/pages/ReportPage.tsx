import { tr, systemText, formatRub, periodLabel } from '../shared/i18n/index.ts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PeriodKind } from '@msave/shared';
import { overrunLevel, periodOf, shortfallLevel } from '@msave/shared';
import { LineChart } from '../features/charts/LineChart.tsx';
import { ProgressBar } from '../features/charts/ProgressBar.tsx';
import { ExpenseBudgetCards } from '../features/charts/ExpenseBudgetCards.tsx';
import { ExpenseInsights, MoneyPulse } from '../features/charts/MoneyOverview.tsx';
import { Radar } from '../features/charts/Radar.tsx';
import { reportApi, today as todayStr, type ReportResponse, type ReportSide } from '../shared/api/money.ts';
import { useShell } from '../widgets/AppShell/ShellContext.tsx';

/**
 * Отчёт (ТЗ 41:55–51:24).
 *
 * Сверху выбор периода и вывод для человека: в плане или не в плане. Две
 * карточки сравнения, под ними прогресс-бары по категориям двумя блоками,
 * радар и два графика факта против бюджета.
 */
const PERIODS: { value: PeriodKind; label: string }[] = [
  { value: 'week', get label() { return tr("Неделя"); } },
  { value: 'month', get label() { return tr("Месяц"); } },
  { value: 'quarter', get label() { return tr("Квартал"); } },
  { value: 'year', get label() { return tr("Год"); } },
];

export function ReportPage() {
  const today = useMemo(todayStr, []);
  // Берём стабильную функцию, а не объект: разбор в CalendarPage.
  const { setHeaderStats } = useShell();

  const [period, setPeriod] = useState<PeriodKind>('month');
  const [anchor, setAnchor] = useState(today);
  const [cumulative, setCumulative] = useState(false);
  const [showForecast, setShowForecast] = useState(false);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await reportApi.get({ today, anchor, period });
      setReport(data);
      setHeaderStats([
        {
          label: tr("Остаток денег"),
          value: `${formatRub(data.periodBalance.closingKopeks, data.periodBalance.closingKopeks % 100 !== 0)} ₽`,
          bad: data.periodBalance.closingKopeks < 0,
        },
        { label: tr("Период"), value: periodLabel(periodOf(anchor, period)) },
        { label: tr("Расходы"), value: `${formatRub(data.expense.toDate.fact)} ₽` },
        { label: tr("Доходы"), value: `${formatRub(data.income.toDate.fact)} ₽` },
      ]);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось собрать отчёт"));
    }
  }, [anchor, period, today, setHeaderStats]);

  useEffect(() => {
    void load();
  }, [load]);

  const names = useMemo(
    () => new Map((report?.categories ?? []).map((c) => [c.id, c])),
    [report],
  );

  return (
    <div className="report">
      <div className="report__bar">
        <div className="segmented">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              className={period === p.value ? 'segmented__on' : ''}
              onClick={() => setPeriod(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`btn ${showForecast ? 'btn--primary' : 'btn--ghost'}`}
          onClick={() => setShowForecast((v) => !v)}
          title={tr("Показать, во что выльется текущий темп к концу периода")}
        >
          {tr("Прогноз")}
        </button>

        <label className="report__toggle">
          <input type="checkbox" checked={cumulative} onChange={(e) => setCumulative(e.target.checked)} />
          {tr("Накопительно")}
        </label>

        <div className="report__period">
          <button type="button" aria-label={tr("Предыдущий период")} onClick={() => setAnchor(shiftPeriod(anchor, period, -1))}>‹</button>
          <button type="button" title={tr("Вернуться к текущему периоду")} onClick={() => setAnchor(today)}>{periodLabel(periodOf(anchor, period))}</button>
          <button type="button" aria-label={tr("Следующий период")} onClick={() => setAnchor(shiftPeriod(anchor, period, 1))}>›</button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      {report && (
        <>
          <div className="mm-overview">
            <MoneyPulse report={report}/>
            <ExpenseInsights report={report}/>
          </div>
          <div className={`verdict verdict--${report.verdict.onPlan === null ? 'none' : report.verdict.onPlan ? 'good' : 'bad'}`}>
            {systemText(report.verdict.text)}
          </div>

          <div className="report__cards">
            <CompareCard title={tr("Расходы")} side={report.expense} kind="expense" showForecast={showForecast} />
            <CompareCard title={tr("Доходы")} side={report.income} kind="income" showForecast={showForecast} />
          </div>

          <div className="report__columns">
            <section className="report__block">
              <h2>{tr("Расходы по категориям")}</h2>
              <ExpenseBudgetCards report={report} today={today} onSaved={load} />
            </section>

            <section className="report__block">
              <h2>{tr("Доходы по категориям")}</h2>
              {report.income.categories.length === 0 && <p className="opform__empty">{tr("Доходов за период нет.")}</p>}
              {report.income.categories.map((c) => {
                const meta = names.get(c.categoryId);
                const f = report.income.forecasts.find((x) => x.categoryId === c.categoryId);
                return (
                  <ProgressBar
                    key={c.categoryId}
                    label={meta?.name ?? tr("Без категории")}
                    glyph={meta?.glyph ?? null}
                    color={meta?.color ?? '#8b95a7'}
                    fact={c.spentToDate}
                    plan={c.plan}
                    level={shortfallLevel(c.spentToDate, c.plan)}
                    forecast={f && f.reliable ? f.endOfPeriod : null}
                    showForecast={showForecast}
                  />
                );
              })}
            </section>
          </div>

          <section className="report__block">
            <h2>{tr("Расходы по категориям, доля бюджета")}</h2>
            <Radar
              axes={report.expense.categories.slice(0, 8).map((c) => ({
                label: names.get(c.categoryId)?.name ?? '—',
                plan: c.plan > 0 ? 1 : null,
                fact: c.plan > 0 ? c.spentToDate / c.plan : null,
                raw: c.spentToDate,
              }))}
            />
          </section>

          <div className="report__columns">
            <LineChart
              points={pointsThrough(report.expense,report.periodBalance.asOf)}
              through={report.periodBalance.asOf}
              cumulative={cumulative}
              title={tr("Расходы: факт и бюджет")}
              color="var(--red)"
            />
            <LineChart
              points={pointsThrough(report.income,report.periodBalance.asOf)}
              through={report.periodBalance.asOf}
              cumulative={cumulative}
              title={tr("Доходы: факт и план")}
              color="var(--green)"
            />
          </div>

          <div className="report__nav">
            <button type="button" className="btn btn--ghost" onClick={() => setAnchor(shiftPeriod(anchor, period, -1))}>
              {tr("‹ Предыдущий")}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setAnchor(today)}>
              {tr("Текущий")}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setAnchor(shiftPeriod(anchor, period, 1))}>
              {tr("Следующий ›")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Оставляем весь план, но в текущей неделе или месяце считаем только прошедшие дни.
function pointsThrough(side: ReportSide, through: string) {
  const last = side.days.find(d => d.date === through);
  return side.chart.map(point => {
    if (!last || through < point.from || through >= point.to) return point;
    const before = point.factCumulative - point.fact;
    return {...point, fact:last.factTotal - before, factCumulative:last.factTotal};
  });
}

function CompareCard({
  title,
  side,
  kind,
  showForecast,
}: {
  title: string;
  side: ReportSide;
  kind: 'expense' | 'income';
  showForecast: boolean;
}) {
  const t = side.totals;
  const toDate = side.toDate;
  const hasPlan = t.plan > 0;
  const percent = hasPlan ? 100 * toDate.fact / t.plan : 0;
  const level = kind === 'expense' ? overrunLevel(toDate.fact, t.plan) : shortfallLevel(toDate.fact, t.plan);

  /*
   * Полоса показывает исполнение бюджета за весь период, а подпись под ней —
   * отклонение от плана на сегодня. Это разные вещи, и ТЗ (51:00) просит обе:
   * «какой бюджет, сколько на сегодня потратили, сколько должны были
   * потратить и какое отклонение».
   */
  return (
    <article className={`ccompare ccompare--${kind}${toDate.behind ? ' ccompare--behind' : ''}`}>
      <span className="ccompare__title">{title}</span>
      <span className="ccompare__fact">{formatRub(toDate.fact, toDate.fact % 100 !== 0)} ₽</span>
      {t.fact !== toDate.fact && <span className="ccompare__plan">{tr("С учётом будущих записей")} {formatRub(t.fact, t.fact % 100 !== 0)} ₽</span>}
      {hasPlan ? (
        <>
          <span className="ccompare__plan">{tr("бюджет периода")} {formatRub(t.plan)} ₽</span>
          <div className="ccompare__track">
            <span
              className={`pbar__fill pbar__fill--${level}`}
              style={{ width: `${Math.min(100, percent)}%` }}
            />
            <span className="pbar__percent">{Math.round(percent)}%</span>
          </div>
          <span className="ccompare__plan">{tr("на сегодня по плану")} {formatRub(toDate.plan)} ₽</span>
          <span className={`ccompare__dev ccompare__dev--${toDate.behind ? 'bad' : 'good'}`}>
            {toDate.behind ? tr("отставание ") : tr("запас ")}
            {formatRub(Math.abs(toDate.deviation))} ₽
          </span>
        </>
      ) : (
        <span className="ccompare__plan">{tr("бюджет не установлен")}</span>
      )}
      {showForecast && side.forecast.reliable && (
        <span className="ccompare__forecast">
          {tr("прогноз к концу периода")} {formatRub(side.forecast.endOfPeriod)} ₽
        </span>
      )}
    </article>
  );
}

/** Сдвиг опорной даты на период вперёд или назад. */
function shiftPeriod(anchor: string, period: PeriodKind, direction: 1 | -1): string {
  const current = periodOf(anchor, period);
  const [y, m, d] = (direction === 1 ? current.to : current.from).split('-').map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + direction));
  return next.toISOString().slice(0, 10);
}
