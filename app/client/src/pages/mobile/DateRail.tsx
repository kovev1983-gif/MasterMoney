import { tr, locale } from '../../shared/i18n/index.ts';
import { useLayoutEffect, useRef, useState } from 'react';
import { addDays, isDateStr } from '@msave/shared';
import { Icon } from '../../widgets/AppShell/Icon.tsx';

const weekday = () => new Intl.DateTimeFormat(locale(), { weekday: 'short' });
const fullDate = () => new Intl.DateTimeFormat(locale(), { dateStyle: 'long' });

export function DateRail({ value, today, onChange }: { value: string; today: string; onChange: (date: string) => void }) {
  const end = (d: string) => addDays(d, 6) < today ? addDays(d, 6) : today;
  const [last, setLast] = useState(() => end(value));
  const first = addDays(last, -34);
  const days = Array.from({ length: 35 }, (_, i) => addDays(first, i));
  const rail = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ day: string; offset: number } | null>(null);
  const jump = useRef<string | null>(value);
  const previousToday = useRef(today);
  useLayoutEffect(() => {
    if (previousToday.current !== today && value === today) {
      jump.current = today;
      setLast(today);
    }
    previousToday.current = today;
  }, [today, value]);
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || !el.clientWidth) return;
    if (jump.current) {
      const target = el.querySelector<HTMLElement>(`[data-day="${jump.current}"]`);
      if (target) el.scrollLeft = target.offsetLeft - el.clientWidth + target.offsetWidth;
      jump.current = null;
    } else if (anchor.current) {
      const target = el.querySelector<HTMLElement>(`[data-day="${anchor.current.day}"]`);
      if (target) el.scrollLeft = target.offsetLeft - anchor.current.offset;
    }
    anchor.current = null;
  }, [last, value]);
  function pick(day: string) {
    if (!isDateStr(day) || day > today) return;
    if (day === value && end(day) === last) {
      const target = rail.current?.querySelector<HTMLElement>(`[data-day="${day}"]`);
      if (rail.current && target) rail.current.scrollLeft = target.offsetLeft - rail.current.clientWidth + target.offsetWidth;
      return;
    }
    jump.current = day;
    setLast(end(day));
    onChange(day);
  }
  function extend() {
    const el = rail.current;
    if (!el || anchor.current || jump.current || !el.clientWidth) return;
    const older = el.scrollLeft < 4;
    if (!older && (last === today || el.scrollWidth - el.clientWidth - el.scrollLeft > 4)) return;
    const visible = Array.from(el.children).find(item => (item as HTMLElement).offsetLeft >= el.scrollLeft);
    if (!(visible instanceof HTMLElement) || !visible.dataset.day) return;
    anchor.current = { day: visible.dataset.day, offset: visible.offsetLeft - el.scrollLeft };
    const next = addDays(last, older ? -16 : 16);
    setLast(next > today ? today : next);
  }
  return <div className="date-picker">
    <div className="date-caption"><span>{tr("Дата операции")}</span><strong>{fullDate().format(new Date(value + 'T12:00:00'))}</strong></div>
    <div className="date-controls">
      <label className="date-calendar"><Icon name="calendar" />
        <input type="date" aria-label={tr("Выбрать дату в календаре")} value={value} max={today}
          onClick={e => { try { e.currentTarget.showPicker?.(); } catch { /* браузер открывает календарь самостоятельно */ } }}
          onChange={e => pick(e.target.value)} /></label>
      <div className="date-rail" ref={rail} onScroll={extend} aria-label={tr("Дни")}>
        {days.map(day => <button type="button" key={day} data-day={day} aria-pressed={day === value}
          aria-label={fullDate().format(new Date(day + 'T12:00:00'))} onClick={() => onChange(day)}>
          <small>{day === today ? tr("Сегодня") : weekday().format(new Date(day + 'T12:00:00'))}</small><b>{Number(day.slice(-2))}</b>
        </button>)}
      </div>
    </div>
    {value !== today && <button type="button" className="date-today" onClick={() => pick(today)}>{tr("Вернуться к сегодня")}</button>}
  </div>;
}
