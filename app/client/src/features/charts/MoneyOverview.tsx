import { tr, displayDate, locale, formatRub } from '../../shared/i18n/index.ts';
import { useId, useMemo, useState } from 'react';
import type { ReportResponse } from '../../shared/api/money.ts';
import './moneyOverview.css';

const periodNames = {get week() { return tr("недели"); }, get month() { return tr("месяца"); }, get quarter() { return tr("квартала"); }, get year() { return tr("года"); }};
const dateFormat = () => new Intl.DateTimeFormat(locale(), {day:'numeric', month:'short', timeZone:'UTC'});
const monthFormat = () => new Intl.DateTimeFormat(locale(), {month:'short', timeZone:'UTC'});
const colors = ['#4051e8', '#14a98d', '#ffac3c', '#9165e7', '#86a8cf'];
const rub = (amount: number) => formatRub(amount, amount % 100 !== 0) + ' ₽';
const dayLabel = (iso: string) => dateFormat().format(new Date(iso)).replace('.', '');
const monthLabel = (iso: string) => monthFormat().format(new Date(iso)).replace('.', '');

/** Only posted figures up to the report cut-off belong on the solid line. */
function Timeline({report, spending}: {report: ReportResponse; spending: boolean}) {
  const {period, periodBalance: balance, expense, income} = report;
  const [cursor, setCursor] = useState<number | null>(null);
  const fill = useId();
  const elapsed = expense.days.filter(row => row.date <= balance.asOf);
  if (!elapsed.length) return <p className="mm-blank">{tr("Период ещё не начался. Показан текущий остаток.")}</p>;
  if (expense.toDate.fact === 0 && (spending || income.toDate.fact === 0)) {
    return <p className="mm-blank">{spending ? tr("За этот период расходов пока нет.") : tr("После первой операции здесь появится график остатка.")}</p>;
  }
  const amounts = elapsed.map((row,i) => spending ? row.factTotal :
    balance.openingKopeks + (income.days[i]?.factTotal ?? 0) - row.factTotal);
  const budget = spending && expense.totals.plan > 0 ? expense.days.map(row => row.planTotal) : [];
  const end = amounts.length - 1;
  const estimate = spending && expense.forecast.reliable && balance.asOf < period.to
    ? expense.forecast.endOfPeriod : null;
  const length = spending ? expense.days.length : elapsed.length;
  const low = spending ? 0 : Math.min(...amounts);
  const high = Math.max(...amounts, ...budget, estimate ?? -Infinity);
  const x = (i: number) => length === 1 ? 154 : 4 + i * 300 / (length - 1);
  const y = (value: number) => high === low ? 44 : 79 - 70 * (value - low) / (high - low);
  const path = (points: number[]) => points.map((v,i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(v).toFixed(2)).join(' ');
  const index = Math.min(end, cursor ?? end);
  const date = elapsed[index]!.date;
  const caption = dayLabel(date) + ' · ' + rub(amounts[index]!);
  const change = balance.closingKopeks - balance.openingKopeks;
  const ticks = Array.from({length: Math.min(5,length)}, (_,i) =>
    Math.round(i * (length - 1) / Math.max(1, Math.min(4, length-1))));
  return <div className="mm-plot">
    <div className="mm-keys">
      <span>{cursor !== null ? caption : spending ? tr("Потрачено ") + rub(expense.toDate.fact) :
        tr("За период ") + (change > 0 ? '+' : '') + rub(change)}</span>
      {budget.length > 0 && <span>{tr("План")}</span>}
      {estimate !== null && <span className="mm-dashed">{tr("Прогноз")}</span>}
    </div>
    <div className="mm-graph">
      <svg viewBox="0 0 308 88" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#a2edff" stopOpacity=".36"/><stop offset="1" stopColor="#a2edff" stopOpacity="0"/>
          </linearGradient>
        </defs>
        {[9,44,79].map(top => <path key={top} d={'M4 '+top+'h300'} stroke="#ffffff2f" strokeDasharray="2 3"/>)}
        {low < 0 && high > 0 && <path d={'M4 '+y(0)+'h300'} stroke="#ffffff8c"/>}
        <path d={path(amounts)+' L'+x(end)+' 88 L'+x(0)+' 88Z'} fill={'url(#'+fill+')'}/>
        <g fill="none" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke">
          {budget.length > 0 && <path d={path(budget)} stroke="#8ee4ff" strokeWidth="2"/>}
          <path d={path(amounts)} stroke="var(--mm-lime)" strokeWidth="2.8"/>
          {estimate !== null && <path d={'M'+x(end)+' '+y(amounts[end]!)+' L304 '+y(estimate)} stroke="var(--mm-lime)" strokeWidth="2" strokeDasharray="4 5"/>}
          <path d={'M'+x(index)+' 2V85'} stroke="var(--mm-hero-ink)" strokeOpacity=".7" strokeDasharray="3 3"/>
        </g>
      </svg>
      <i style={{left:x(index)/3.08+'%',top:y(amounts[index]!)/.88+'%'}}/>
      <input type="range" min={0} max={end} value={index} aria-valuetext={caption}
        aria-label={spending ? tr("Накопленные расходы по дням") : tr("Остаток на конец дня")}
        style={{width: (length === 1 ? 100 : x(end)/3.08)+'%'}}
        onChange={e => setCursor(e.target.valueAsNumber)} onBlur={() => setCursor(null)}
        onKeyDown={e => { if (e.key === 'Escape') setCursor(null); }}/>
    </div>
    <div className="mm-ticks" style={length === 1 ? {justifyContent:'center'} : undefined}>{ticks.map(i => <span key={i}>{dayLabel(expense.days[i]!.date)}</span>)}</div>
    {estimate !== null && <div className="mm-projection">{tr("К концу")} {periodNames[period.kind]} {tr("при таком темпе")} <b>{rub(estimate)}</b></div>}
  </div>;
}

export function MoneyPulse({report}: {report: ReportResponse}) {
  const {period,periodBalance: balance} = report;
  const [spending,setSpending] = useState(false);
  const heading = useId();
  return <section className="mm-pulse" aria-labelledby={heading}>
    <div className="mm-stamp">
      <h2 id={heading}>{tr("Остаток денег")}</h2>
      <time dateTime={balance.asOf}>{tr("На")} {displayDate(balance.asOf)}</time>
    </div>
    <strong style={{fontSize:rub(balance.closingKopeks).length > 13 ? '1.55rem' : undefined}}>{rub(balance.closingKopeks)}</strong>
    {period.from <= balance.asOf && <>
      <div className="mm-open">{tr("На начало")} {periodNames[period.kind]} <strong>{rub(balance.openingKopeks)}</strong></div>
      <div className="mm-switch" role="group" aria-label={tr("График периода")}>
        <button type="button" aria-pressed={!spending} onClick={() => setSpending(false)}>{tr("Остаток")}</button>
        <button type="button" aria-pressed={spending} onClick={() => setSpending(true)}>{tr("Темп расходов")}</button>
      </div>
    </>}
    <Timeline key={period.from+period.kind+spending} report={report} spending={spending}/>
  </section>;
}

function Shares({report}: {report:ReportResponse}) {
  const [focus,setFocus] = useState(0);
  const rows = useMemo(() => {
    const names = new Map(report.categories.map(c => [c.id,c.name]));
    const parts = report.expense.categories.filter(c => c.spentToDate > 0)
      .map(c => ({name:names.get(c.categoryId) ?? tr("Без категории"), value:c.spentToDate}))
      .sort((a,b) => b.value - a.value);
    if (parts.length <= 5) return parts;
    return [...parts.slice(0,4), {name:tr("Остальные"), value:parts.slice(4).reduce((s,row) => s+row.value,0)}];
  }, [report]);
  const total = rows.reduce((s,c) => s+c.value,0);
  const current = rows[focus] ?? rows[0];
  if (!current) return <p>{tr("Здесь появятся доли категорий после первой траты.")}</p>;
  let offset = 0;
  return <div className="mm-shares">
    <div className="mm-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {rows.map((row,i) => {
          const pct = 100 * row.value / total;
          const start = offset;
          offset += pct;
          return <circle key={i} cx="60" cy="60" r="50" pathLength={100} fill="none" stroke={colors[i]}
            strokeWidth={current === row ? 16 : 11} transform="rotate(-90 60 60)"
            strokeDasharray={Math.max(pct * .7, pct - (rows.length === 1 ? 0 : .9))+' 100'}
            strokeDashoffset={-start} onClick={() => setFocus(i)}/>;
        })}
      </svg>
      <div aria-live="polite"><b>{Math.round(100*current.value/total)}%</b><span>{current.name}</span></div>
    </div>
    <div className="mm-ranking">{rows.map((row,i) =>
      <button type="button" key={i} onClick={() => setFocus(i)} aria-pressed={row === current}>
          <i style={{background:colors[i]}}/><span title={row.name}>{row.name}</span><b>{rub(row.value)}</b>
      </button>)}</div>
  </div>;
}

function ExpenseCalendar({report}: {report:ReportResponse}) {
  const [picked,setPicked] = useState('');
  const byMonth = report.period.kind === 'quarter' || report.period.kind === 'year';
  const cells = useMemo(() => {
    const buckets = new Map<string, {date:string; amount:number; future:boolean}>();
    for (const row of report.expense.days) {
      const key = byMonth ? row.date.slice(0,7) : row.date;
      const cell = buckets.get(key) ?? {date:row.date, amount:0, future:row.date > report.periodBalance.asOf};
      if (row.date <= report.periodBalance.asOf) cell.amount += row.factDay;
      buckets.set(key,cell);
    }
    return Array.from(buckets.values());
  }, [report,byMonth]);
  const peak = cells.reduce((a,b) => a.amount > b.amount ? a : b);
  const chosen = cells.find(c => c.date === picked) ?? peak;
  const label = byMonth ? monthLabel : dayLabel;
  const offset = (new Date(report.period.from).getUTCDay() + 6) % 7;
  return <div className={'mm-heat'+(byMonth ? ' mm-months' : '')}>
    <div>
      {!byMonth && [tr("Пн"),tr("Вт"),tr("Ср"),tr("Чт"),tr("Пт"),tr("Сб"),tr("Вс")].map(day => <small key={day}>{day}</small>)}
      {cells.map((cell,i) => {
        const depth = cell.amount ? Math.ceil(4*cell.amount/peak.amount) : 0;
        return <button type="button" key={cell.date} disabled={cell.future} onClick={() => setPicked(cell.date)}
          aria-label={label(cell.date) + (cell.future ? tr(", нет данных") : ', ' + rub(cell.amount))}
          aria-pressed={chosen === cell} data-level={depth}
          style={{gridColumnStart:!i && !byMonth ? offset+1 : undefined}}>
          {byMonth ? monthLabel(cell.date) : Number(cell.date.slice(-2))}
        </button>;
      })}
    </div>
    <p aria-live="polite"><span>{chosen === peak && chosen.amount > 0 ? tr("Максимум · ") : ''}{label(chosen.date)}</span>
      <b>{rub(chosen.amount)}</b></p>
  </div>;
}

function LimitMatrix({report}: {report:ReportResponse}) {
  const {expense, categories, period, periodBalance} = report;
  const forecast = new Map(expense.forecasts.map(f => [f.categoryId, f.endOfPeriod]));
  const names = new Map(categories.map(c => [c.id,c.name]));
  const finished = periodBalance.asOf >= period.to;
  const rows = expense.categories.map(row => ({
    name:names.get(row.categoryId) ?? tr("Без категории"), id:row.categoryId, budget:row.budget,
    spent:row.spentToDate, projection:forecast.get(row.categoryId),
  }));
  if (expense.generalBudget) rows.unshift({
    name:tr("Все расходы"), id:'total', budget:expense.generalBudget,
    spent:expense.toDate.fact, projection:expense.forecast.endOfPeriod,
  });
  return <div className="mm-limits">
    <table>
      <thead><tr><th>{tr("Категория")}</th><th>{tr("Лимит")}</th><th>{tr("Факт")}</th><th>{finished ? tr("Остаток") : tr("Прогноз")}</th></tr></thead>
      <tbody>{rows.map(({name,id,budget,spent,projection}) => {
        if (!budget?.limit) return null;
        const percent = (v:number) => Math.round(v / budget.limit * 100) + '%';
        const over = spent > budget.warningLimit;
        const risk = projection !== undefined && projection > budget.limit;
        return <tr key={id}>
          <th scope="row">{name}</th><td>{rub(budget.limit)}</td>
          <td data-tone={over?'over':'ok'} title={rub(spent)}>{percent(spent)}</td>
          {finished ? <td data-tone={over?'over':'ok'}>{rub(budget.limit - spent)}</td> :
            <td data-tone={!spent ? undefined : over ? 'over' : risk ? 'risk' : 'ok'}
              title={spent && projection !== undefined ? rub(projection) : undefined}>
              {spent && projection !== undefined ? percent(projection) : '—'}
            </td>}
        </tr>;
      })}</tbody>
    </table>
    <p>{finished ? tr("Факт показывает долю использованного лимита.") :
      tr("Доля лимита за период. Жёлтый — риск перерасхода, красный — план уже превышен.")}</p>
  </div>;
}

export function ExpenseInsights({report}: {report: ReportResponse}) {
  const [tab, setTab] = useState<'shares'|'calendar'|'limits'>('shares');
  if (!report.expense.toDate.fact) return null;
  const hasLimits = report.expense.generalBudget || report.expense.categories.some(row => row.budget?.limit);
  const current = !hasLimits && tab === 'limits' ? 'shares' : tab;
  return <section className="mm-insights" aria-label={tr("Анализ расходов")}>
    <div className="mm-insight-head">
      <h2>{tr("Расходы")}</h2>
      <div className="mm-switch" role="group" aria-label={tr("Разбивка расходов")}>
        <button type="button" aria-pressed={current==='shares'} onClick={() => setTab('shares')}>{tr("Доли")}</button>
        <button type="button" aria-pressed={current==='calendar'} onClick={() => setTab('calendar')}>
          {report.period.kind === 'quarter' || report.period.kind === 'year' ? tr("Месяцы") : tr("Дни")}
        </button>
        {hasLimits && <button type="button" aria-pressed={current==='limits'} onClick={() => setTab('limits')}>{tr("Лимиты")}</button>}
      </div>
    </div>
    {current === 'limits' ? <LimitMatrix report={report}/> :
      current === 'calendar' ? <ExpenseCalendar key={report.period.from+report.period.kind} report={report}/>
      : <Shares key={report.period.from+report.period.kind} report={report}/>}
  </section>;
}
