import { tr, formatRub } from '../../shared/i18n/index.ts';
import { useState } from 'react';
import type { BudgetPace, ReportResponse } from '../../shared/api/money.ts';
import { BudgetEditor, type CategoryBudgetTarget } from '../../pages/BudgetsPage.tsx';
import './expenseBudgetCards.css';

function rub(kopeks: number) {
  return formatRub(kopeks, kopeks % 100 !== 0) + ' ₽';
}

interface CardProps {
  label: string;
  glyph?: string | null;
  spent: number;
  budget: BudgetPace | null;
  shared?: boolean;
  budgetSpent: number;
  forecast: number | null;
  future: boolean;
  finished: boolean;
  assign?: () => void;
}

function ExpenseBudgetCard({label, glyph, spent, budget, shared = false, budgetSpent, forecast, future, finished, assign}: CardProps) {
  const limit = budget?.limit ?? 0;
  const scale = Math.max(spent, limit, forecast ?? 0, 1);
  const percent = (value: number) => (100 * value / scale) + '%';
  const exceeded = budget !== null && budgetSpent > budget.warningLimit;
  const status = exceeded ? 'over' : !budget || forecast === null ? 'neutral' :
    forecast > limit ? 'risk' : 'within';
  const budgetLabel = shared ? tr("Общий бюджет") : tr("Бюджет");
  const overFullLimit = budget !== null && budgetSpent > limit;
  const dailyLabel = shared ? tr("Общий план на сегодня") : tr("План на сегодня");
  const thresholdLabel = budget?.proportional && !finished && !overFullLimit ? dailyLabel : budgetLabel;
  const statusText = {within:tr("В бюджете"), risk:tr("Риск перерасхода"), over:overFullLimit ? tr("Сверх бюджета") : tr("Выше плана"), neutral:''};
  return <article className="expense-budget-card" aria-label={label} data-state={status}>
    <header className="expense-budget-heading">
      <h3>{glyph && <span aria-hidden="true">{glyph} </span>}{label}</h3>
      {statusText[status] && <span className="expense-budget-status">{statusText[status]}</span>}
    </header>
    <p className="expense-budget-amount"><strong>{rub(spent)}</strong>
      {budget && <span> {tr("из")} {rub(limit)}{shared ? tr(" общего бюджета") : ''}</span>}</p>
    {(budget || spent > 0 || forecast !== null) && <div className="expense-budget-scale" aria-hidden="true">
      <div className="expense-budget-plot">
        {budget && <span className="expense-budget-limit" style={{width:percent(limit)}} />}
        <span className="expense-budget-spent" style={{width:percent(spent)}} />
        {forecast !== null && <span className="expense-budget-estimate" style={{width:percent(forecast)}} />}
      </div>
    </div>}
    <dl className="expense-budget-legend">
      {budget && <div><dt><i className="limit-key" />{budgetLabel}</dt><dd>{rub(limit)}</dd></div>}
      <div><dt><i className="forecast-key" />{finished ? tr("Итог периода") : tr("Прогноз")}</dt>
        <dd>{forecast !== null ? rub(forecast) : future ? tr("С начала периода") : tr("После первой траты")}</dd></div>
    </dl>
    {budget?.proportional && !future && !finished && <p className="expense-budget-note">
      {dailyLabel} {rub(budget.warningLimit)} {tr("· на день")} {rub(budget.dailyAllowance)}</p>}
    {exceeded && <p className="expense-budget-over">{thresholdLabel} {tr("превышен на")} {rub(budgetSpent - (overFullLimit ? limit : budget!.warningLimit))}</p>}
    {assign && <button className="expense-budget-assign" type="button" onClick={assign}>{tr("Задать лимит категории")}</button>}
  </article>;
}

export function ExpenseBudgetCards({report, today, onSaved}: {report:ReportResponse; today:string; onSaved:() => void}) {
  const [target,setTarget] = useState<CategoryBudgetTarget | null>(null);
  const {expense, period} = report;
  const future = today < period.from;
  const finished = today > period.to;
  const names = new Map(report.categories.map(c => [c.id,c]));
  const forecasts = new Map(expense.forecasts.map(f => [f.categoryId,f]));
  const overall = expense.generalBudget;
  const showOverall = overall && (expense.categories.length !== 1 || expense.categories[0]?.budget);
  return <div className="expense-budget-cards">
    {showOverall && <ExpenseBudgetCard label={tr("Все расходы")} spent={expense.toDate.fact} budgetSpent={expense.toDate.fact} budget={overall}
      forecast={future || (!expense.toDate.fact && !finished) ? null : expense.forecast.endOfPeriod} future={future} finished={finished}/>}
    {expense.categories.map(row => {
      const meta = names.get(row.categoryId);
      const projection = forecasts.get(row.categoryId);
      const shared = !row.budget && !!overall;
      return <ExpenseBudgetCard key={row.categoryId} label={meta?.name ?? tr("Категория")} glyph={meta?.glyph} spent={row.spentToDate}
        budget={row.budget ?? overall} shared={shared} budgetSpent={shared ? expense.toDate.fact : row.spentToDate}
        forecast={future || (!row.spentToDate && !finished) ? null : projection?.endOfPeriod ?? null} future={future} finished={finished}
        assign={!row.budget && meta && !meta.archived ? () => setTarget({categoryId:row.categoryId, name:meta.name, periodKind:period.kind, from:period.from}) : undefined} />;
    })}
    {!overall && !expense.categories.length && <p>{tr("За этот период расходов и лимитов нет.")}</p>}
    {target && <BudgetEditor state={{open:true,kind:'expense',budget:null}} categories={[]} today={today} target={target}
      onClose={() => setTarget(null)} onSaved={() => {setTarget(null);onSaved();}} />}
  </div>;
}
