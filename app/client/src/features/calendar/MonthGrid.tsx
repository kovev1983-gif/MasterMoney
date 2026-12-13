import { tr, decimal, formatRub } from '../../shared/i18n/index.ts';
import type { DayFigures } from '@msave/shared';
import { addDays, startOfWeek } from '@msave/shared';

/**
 * Большой календарь месяца (ТЗ 22:14–29:41).
 *
 * Текущая неделя обведена прямоугольной рамкой, выбранный день отмечен
 * кружком, и кружок переезжает плавно. Неделя выбирается нажатием на пустое
 * поле строки, день — нажатием на число. Двойное нажатие открывает панель
 * регистрации.
 *
 * На каждом дне четыре числа: слева факт за день и накопительно, справа план
 * за день и накопительно.
 */
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export function MonthGrid({
  month,
  days,
  anchor,
  today,
  window: windowKind,
  onPickDay,
  onPickWeek,
  onOpenDay,
}: {
  month: { from: string; to: string };
  days: DayFigures[];
  anchor: string;
  today: string;
  window: 'week' | 'month';
  onPickDay: (date: string) => void;
  onPickWeek: (date: string) => void;
  onOpenDay: (date: string) => void;
}) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const anchorWeek = startOfWeek(anchor);

  // Сетка идёт неделями с понедельника и заканчивается той неделей,
  // в которую попадает последний день месяца.
  const rows: string[][] = [];
  for (let weekStart = startOfWeek(month.from); weekStart <= month.to; weekStart = addDays(weekStart, 7)) {
    rows.push(Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)));
  }

  return (
    <div className="cal">
      <div className="cal__weekdays">
        {WEEKDAYS.map((w) => (
          <span key={tr(w)}>{tr(w)}</span>
        ))}
      </div>

      {rows.map((week) => {
        const selected = week[0] === anchorWeek;
        return (
          <div
            key={week[0]}
            className={`cal__week${selected ? ' cal__week--on' : ''}`}
            /*
             * Нажатие по пустому полю строки выбирает неделю (ТЗ 23:20).
             * Проверка на цель обязательна: без неё нажатие по числу дня
             * всплывало бы сюда и выбирало неделю вместо дня.
             */
            onClick={(e) => {
              if (e.target === e.currentTarget) onPickWeek(week[0]!);
            }}
          >
            {week.map((date) => {
              const figures = byDate.get(date);
              const outside = date < month.from || date > month.to;
              /*
               * Будущие дни не красим и стрелку динамики им не рисуем.
               *
               * Накопительное отставание тянется до конца месяца: факт уже
               * набран, а план только досчитывается, и формально «отстаём»
               * оказывается верно и для двадцать пятого числа. Но красный
               * день, в котором ещё ничего не произошло, читается как
               * состоявшийся перерасход и врёт.
               */
              const past = date <= today;
              return (
                <button
                  key={date}
                  type="button"
                  data-date={date}
                  className={[
                    'day',
                    outside ? 'day--outside' : '',
                    date === anchor ? 'day--on' : '',
                    date === today ? 'day--today' : '',
                    past && figures?.behind ? `day--${figures.level}` : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => onPickDay(date)}
                  onDoubleClick={() => onOpenDay(date)}
                  title={outside ? undefined : tr("Двойное нажатие — записать операцию")}
                >
                  <span className="day__number">{Number(date.slice(8, 10))}</span>

                  {figures && !outside && (
                    <span className="day__figures">
                      {/* Слева факт: за день и накопительно с начала окна */}
                      <span className="day__col day__col--fact">
                        <span className="day__value">{short(figures.factDay)}</span>
                        <span className="day__value day__value--dim">{short(figures.factTotal)}</span>
                      </span>
                      {/* Справа план: за день и накопительно */}
                      <span className="day__col day__col--plan">
                        <span className="day__value">{short(figures.planDay)}</span>
                        <span className="day__value day__value--dim">{short(figures.planTotal)}</span>
                      </span>
                    </span>
                  )}

                  {figures && !outside && past && figures.trend !== 'flat' && (
                    <span
                      className={`day__trend day__trend--${figures.trendGood ? 'good' : 'bad'}`}
                      title={
                        figures.trendGood
                          ? tr("Отставание сокращается")
                          : tr("Отставание растёт по сравнению со вчера")
                      }
                      aria-hidden="true"
                    >
                      {figures.trend === 'up' ? '▲' : '▼'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        );
      })}

      <p className="cal__legend">
        {tr("Слева факт за день и накопительно")} {windowKind === 'week' ? tr("с начала недели") : tr("с начала месяца")}{tr(", справа план по бюджету за день и накопительно.")}
      </p>
    </div>
  );
}

/**
 * Числа в клетке дня.
 *
 * Суммы от десяти тысяч сокращаются до «12,3 т»: четыре числа в клетке
 * шириной чуть больше сотни пикселей полными рублями не помещаются, а
 * многоточие вместо цифры хуже, чем округление.
 */
function short(kopeks: number): string {
  const rub = Math.round(kopeks / 100);
  if (rub === 0) return '—';
  if (Math.abs(rub) >= 1_000_000) return tr("{0} млн", decimal((rub / 1_000_000).toFixed(1)));
  if (Math.abs(rub) >= 10_000) return tr("{0} т", decimal((rub / 1000).toFixed(1)));
  return formatRub(kopeks);
}
