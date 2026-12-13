import { tr, monthName } from '../../shared/i18n/index.ts';
import { useState } from 'react';
import { addMonths, endOfMonth, startOfMonth, startOfWeek, addDays } from '@msave/shared';

/**
 * Календарик выбора даты (ТЗ 11:04): «сделай такой красивый вебовский
 * календарик, где мы можем на текущем месяце или с перемоткой месяца
 * выставлять дату. Пусть он будет очень удобным и красивым».
 *
 * Родной `input type=date` сюда не годится: в каждом браузере он выглядит
 * по-своему, а на телефоне открывает системный выбор, который к оформлению
 * программы отношения не имеет.
 */
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export function MiniCalendar({ value, onPick }: { value: string; onPick: (date: string) => void }) {
  const [shown, setShown] = useState(() => startOfMonth(value));

  const first = startOfMonth(shown);
  const last = endOfMonth(shown);
  // Сетка всегда начинается с понедельника: иначе столбцы дней недели
  // разъезжаются от месяца к месяцу.
  const gridStart = startOfWeek(first);

  const cells: string[] = [];
  for (let d = gridStart; d <= last || cells.length % 7 !== 0; d = addDays(d, 1)) {
    cells.push(d);
    if (cells.length > 42) break;
  }

  return (
    <div className="minical">
      <div className="minical__head">
        <button type="button" onClick={() => setShown(addMonths(shown, -1))} aria-label={tr("Прошлый месяц")}>
          ‹
        </button>
        <span className="minical__title">
          {monthName(shown)} {shown.slice(0, 4)}
        </span>
        <button type="button" onClick={() => setShown(addMonths(shown, 1))} aria-label={tr("Следующий месяц")}>
          ›
        </button>
      </div>

      <div className="minical__grid">
        {WEEKDAYS.map((w) => (
          <span key={tr(w)} className="minical__weekday">
            {tr(w)}
          </span>
        ))}
        {cells.map((date) => {
          const outside = date < first || date > last;
          return (
            <button
              key={date}
              type="button"
              className={[
                'minical__day',
                outside ? 'minical__day--outside' : '',
                date === value ? 'minical__day--on' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => onPick(date)}
            >
              {Number(date.slice(8, 10))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
