import { tr, periodLabel } from '../../shared/i18n/index.ts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { nextPeriod, periodOf, prevPeriod, type PeriodKind } from '@msave/shared';
import { Icon } from '../../widgets/AppShell/Icon.tsx';

export const periodNames = {get week() { return tr("Неделя"); },get month() { return tr("Месяц"); },get quarter() { return tr("Квартал"); },get year() { return tr("Год"); }};
const shortMonths = ['янв.','февр.','март','апр.','май','июнь','июль','авг.','сент.','окт.','нояб.','дек.'] as const;
export function PeriodRail({date, kind, selected, onKind, onSelect}: {date:string;kind:PeriodKind;selected:string;
  onKind:(kind:PeriodKind) => void; onSelect:(from:string) => void}) {
  const rail = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [center,setCenter] = useState(() => periodOf(date,kind).from);
  const periods = useMemo(() => {
    const middle = periodOf(center,kind);
    const earlier = [], later = [];
    let past = middle, future = middle;
    for (let i=0; i<32; i++) {
      if (past.from > '0101-01-01') { past = prevPeriod(past); earlier.push(past); }
      if (future.to < '9998-12-31') { future = nextPeriod(future); later.push(future); }
    }
    return [...earlier.reverse(), middle, ...later];
  },[center,kind]);
  function align(el:HTMLDivElement, chip:HTMLButtonElement) {
    el.scrollLeft += chip.getBoundingClientRect().right - el.getBoundingClientRect().right;
  }
  useLayoutEffect(() => {
    const el = rail.current;
    const chip = el?.querySelector<HTMLButtonElement>(`button[data-from="${center}"]`);
    if (el && chip) align(el,chip);
  },[center]);
  useEffect(() => () => clearTimeout(timer.current),[]);
  function selectChip(el:HTMLDivElement, chip:HTMLButtonElement, clicked:boolean) {
    const from = chip.dataset.from!;
    onSelect(from);
    if (clicked) align(el,chip);
    if (el.scrollLeft < 2 || el.scrollWidth - el.scrollLeft - el.clientWidth < 2) setCenter(from);
  }
  function scroll() {
    const el = rail.current;
    if (!el) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const edge = el.getBoundingClientRect().right;
      const chips = Array.from(el.querySelectorAll<HTMLButtonElement>('button'));
      const closest = chips.reduce((a,b) => Math.abs(a.getBoundingClientRect().right-edge) < Math.abs(b.getBoundingClientRect().right-edge) ? a : b);
      selectChip(el,closest,false);
    },150);
  }
  return <div className="period-control">
    <label className="period-pick"><Icon name="calendar"/><span>{periodNames[kind]} ▾</span>
      <select aria-label={tr("Выбрать период")} value={kind} onChange={e => onKind(e.target.value as PeriodKind)}>
        {Object.entries(periodNames).map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    <div className="period-rail" role="group" aria-label={tr("Периоды дашборда")} ref={rail} onScroll={scroll}>{periods.map(p =>
      <button type="button" key={p.from} data-from={p.from} className={kind==='month'?'period-month':undefined}
        aria-label={periodLabel(p) + (kind==='week'?' '+p.from.slice(0,4):'')} aria-pressed={p.from===selected}
        onClick={e => { clearTimeout(timer.current); if (rail.current) selectChip(rail.current,e.currentTarget,true); }}>
        {kind==='month' ? <><b>{tr(shortMonths[Number(p.from.slice(5,7))-1]!)}</b><small>{p.from.slice(0,4)}</small></> :
          <>{periodLabel(p)}{kind==='week' && <small>{p.from.slice(0,4)}</small>}</>}</button>)}</div>
  </div>;
}
