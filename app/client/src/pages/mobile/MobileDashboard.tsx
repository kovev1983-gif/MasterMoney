import { tr, formatRub } from '../../shared/i18n/index.ts';
import { useEffect, useState } from 'react';
import { periodOf, type PeriodKind } from '@msave/shared';
import { PeriodRail } from './PeriodRail.tsx';
import { ExpenseBudgetCards } from '../../features/charts/ExpenseBudgetCards.tsx';
import { ExpenseInsights, MoneyPulse } from '../../features/charts/MoneyOverview.tsx';
import { reportApi } from '../../shared/api/money.ts';
import type { ReportResponse } from '../../shared/api/money.ts';

function rub(kopeks: number) {
  return formatRub(kopeks, kopeks % 100 !== 0) + ' ₽';
}

export function MobileDashboard({ date, revision }: { date: string; revision: number }) {
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [kind,setKind] = useState<PeriodKind>('month');
  const [picked,setPicked] = useState('');
  const current = periodOf(date,kind);
  const anchor = picked || current.from;
  useEffect(() => {
    let active = true;
    setFailed(false);
    reportApi.get({ today: date, anchor, period: kind }).then(data => {
      if (active) setReport(data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [date, anchor, kind, revision, attempt]);

  return <div className="pocket-dashboard"><PeriodRail key={kind+current.from} date={date} kind={kind} selected={anchor}
    onKind={k => {setKind(k);setPicked('');}} onSelect={from => setPicked(from===current.from?'':from)} />
    {failed ? <p role="alert">{tr("Не удалось загрузить дашборд.")} <button onClick={() => setAttempt(a=>a+1)}>{tr("Повторить")}</button></p> :
      report?.period.kind === kind && report.period.from === anchor ? <DashboardFigures report={report} date={date} onSaved={() => setAttempt(a => a + 1)}/> :
      <p role="status">{tr("Загружаем расходы…")}</p>}</div>;
}

function DashboardFigures({report,date,onSaved}: {report:ReportResponse;date:string;onSaved:()=>void}) {
  const name = {week:tr("неделю"),month:tr("месяц"),quarter:tr("квартал"),year:tr("год")}[report.period.kind];
  const { expense, income } = report;
  const { plan } = expense.totals;
  const fact = expense.toDate.fact;
  const deviation = fact - plan;
  const categories = new Map(report.categories.map(c => [c.id, c]));
  const daily = expense.days.find(d => d.date === date);

  return (
    <>
      <MoneyPulse report={report}/>
      <dl className="pocket-metrics">
        <div><dt>{tr("Доходы за")} {name}</dt><dd>{rub(income.toDate.fact)}</dd></div>
        <div><dt>{tr("Потрачено за")} {name}</dt><dd>{rub(fact)}</dd></div>
        {daily && <div><dt>{tr("Расходы сегодня")}</dt><dd>{rub(daily.factDay)}</dd></div>}
        {plan > 0 && <div className={deviation > 0 ? 'mm-over' : undefined}><dt>{deviation > 0 ? tr("Сверх бюджета") : tr("Остаток бюджета")}</dt>
          <dd>{rub(Math.abs(deviation))}<progress max={plan} value={Math.min(fact, plan)} aria-label={tr("Использовано бюджета")} />
            <small>{tr("Бюджет на")} {name} {rub(plan)}</small></dd></div>}
        {income.totals.plan > 0 && <div><dt>{income.toDate.fact > income.totals.plan ? tr("Сверх цели") : tr("Осталось до цели")}</dt>
          <dd>{rub(Math.abs(income.totals.plan - income.toDate.fact))}</dd></div>}
      </dl>
      <ExpenseInsights report={report}/>
      <section className="pocket-breakdown">
        <h2>{tr("Расходы по категориям")}</h2><ExpenseBudgetCards report={report} today={date} onSaved={onSaved}/>
      </section>
      <section className="pocket-breakdown">
        <h2>{tr("Доходы по категориям")}</h2>
        {income.categories.length === 0 ? <p>{tr("За этот период записей нет.")}</p>
          : <ul>{income.categories.map(row => {
            const category = categories.get(row.categoryId);
            return <li key={row.categoryId}>
              <div><span>{category?.glyph} {category?.name ?? tr("Категория")}</span><strong>{rub(row.spentToDate)}</strong></div>
              {row.plan > 0 && <p>{tr("Цель на")} {name} {rub(row.plan)} · {row.spentToDate > row.plan ? tr("сверх") : tr("осталось")} {rub(Math.abs(row.plan - row.spentToDate))}</p>}
              {row.fact !== row.spentToDate && <p>{tr("С учётом будущих записей")} {rub(row.fact)}</p>}
              <progress value={Math.min(row.spentToDate, row.plan || income.toDate.fact)} max={row.plan || income.toDate.fact || 1} aria-label={category?.name ?? tr("Категория")} />
            </li>;
          })}</ul>}
      </section>
    </>
  );
}
