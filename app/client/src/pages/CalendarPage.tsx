import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Category, FlowKind, IncomeSource, Operation, Person } from '@msave/shared';
import { addMonths, formatRub, monthName, startOfMonth } from '@msave/shared';
import { MonthGrid } from '../features/calendar/MonthGrid.tsx';
import { YearGrid } from '../features/calendar/YearGrid.tsx';
import { DayPanel } from '../features/operations/DayPanel.tsx';
import { boardApi, classifierApi, today as todayStr } from '../shared/api/money.ts';
import type { BoardResponse, YearResponse } from '../shared/api/money.ts';
import { useShell } from '../widgets/AppShell/ShellContext.tsx';

/**
 * Главный экран: календарь месяца, переключатели вида и окна накопления,
 * итоги слева и панель дня справа.
 */
export function CalendarPage() {
  /*
   * Из оболочки берутся именно функции, а не объект целиком.
   *
   * Объект контекста пересобирается каждый раз, когда меняются показатели
   * в шапке, а показатели ставит эта же страница. Стоит положить объект
   * в зависимости загрузки — и получается кольцо: загрузка ставит
   * показатели, показатели меняют объект, объект перезапускает загрузку.
   * React обрывает такое кольцо руганью «Maximum update depth exceeded».
   * Сами функции стабильны, и на них кольцо не замыкается.
   */
  const { setHeaderStats, setDrafts, setQuickAdd } = useShell();
  const today = useMemo(todayStr, []);

  const [anchor, setAnchor] = useState(today);
  const [kind, setKind] = useState<FlowKind>('expense');
  const [windowKind, setWindowKind] = useState<'week' | 'month'>('month');
  const [view, setView] = useState<'month' | 'year'>('month');

  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [year, setYear] = useState<YearResponse | null>(null);
  const [dictionaries, setDictionaries] = useState<{
    categories: Category[];
    sources: IncomeSource[];
    persons: Person[];
  }>({ categories: [], sources: [], persons: [] });

  const [panelDate, setPanelDate] = useState<string | null>(null);
  const [panelKind, setPanelKind] = useState<FlowKind>('expense');
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      if (view === 'month') {
        const data = await boardApi.get({ today, anchor, window: windowKind, kind });
        setBoard(data);
        setDrafts(data.draftsCount);
        setHeaderStats(headerStats(data, today));
      } else {
        const data = await boardApi.year({ today, anchor, kind });
        setYear(data);
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить календарь');
    }
  }, [anchor, kind, view, windowKind, today, setDrafts, setHeaderStats]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    void Promise.all([
      classifierApi.categories(),
      classifierApi.sources(),
      classifierApi.persons(),
    ]).then(([c, s, p]) =>
      setDictionaries({ categories: c.categories, sources: s.sources, persons: p.persons }),
    );
  }, []);

  // Кнопки «плюс» и «минус» в шапке открывают ту же панель дня
  useEffect(() => {
    setQuickAdd((wanted) => {
      setPanelKind(wanted);
      setPanelDate(anchor);
    });
    return () => setQuickAdd(null);
  }, [setQuickAdd, anchor]);

  const shownMonth = startOfMonth(anchor);

  return (
    <div className="calpage">
      <div className="calpage__bar">
        <div className="segmented">
          <button
            type="button"
            className={kind === 'expense' ? 'segmented__on' : ''}
            onClick={() => setKind('expense')}
          >
            Расходы
          </button>
          <button
            type="button"
            className={kind === 'income' ? 'segmented__on' : ''}
            onClick={() => setKind('income')}
          >
            Доходы
          </button>
        </div>

        <div className="segmented">
          <button
            type="button"
            className={view === 'month' ? 'segmented__on' : ''}
            onClick={() => setView('month')}
          >
            Месяц
          </button>
          <button
            type="button"
            className={view === 'year' ? 'segmented__on' : ''}
            onClick={() => setView('year')}
          >
            Год
          </button>
        </div>

        {view === 'month' && (
          <div className="segmented" title="С чего считать накопительную цифру">
            <button
              type="button"
              className={windowKind === 'week' ? 'segmented__on' : ''}
              onClick={() => setWindowKind('week')}
            >
              Накопительно за неделю
            </button>
            <button
              type="button"
              className={windowKind === 'month' ? 'segmented__on' : ''}
              onClick={() => setWindowKind('month')}
            >
              За месяц
            </button>
          </div>
        )}

        <div className="calpage__nav">
          <button type="button" onClick={() => setAnchor(addMonths(anchor, view === 'year' ? -12 : -1))}>
            ‹
          </button>
          <span className="calpage__month">
            {view === 'year' ? anchor.slice(0, 4) : `${monthName(shownMonth)} ${anchor.slice(0, 4)}`}
          </span>
          <button type="button" onClick={() => setAnchor(addMonths(anchor, view === 'year' ? 12 : 1))}>
            ›
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => setAnchor(today)}>
            Сегодня
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="calpage__body">
        <aside className="calpage__totals">
          {/* Итог по неделе показывается, когда выбрано недельное окно;
              итог по месяцу считается всегда (ТЗ 30:18). */}
          {view === 'month' && board && (
            <>
              {windowKind === 'week' && <TotalsCard title="За неделю" totals={board.weekTotals} kind={kind} />}
              <TotalsCard title="За месяц" totals={board.monthTotals} kind={kind} />
              {board.forecast.reliable && (
                <div className="tcard">
                  <span className="tcard__title">Прогноз на конец месяца</span>
                  <span className="tcard__value">{formatRub(board.forecast.endOfPeriod)} ₽</span>
                  <span className="tcard__note">
                    по темпу {formatRub(Math.round(board.forecast.dailyRate))} ₽ в день
                  </span>
                </div>
              )}
            </>
          )}
          {view === 'year' && year && <TotalsCard title="За год" totals={year.yearTotals} kind={kind} />}
        </aside>

        <div className="calpage__grid">
          {view === 'month' && board && (
            <MonthGrid
              month={board.month}
              days={board.days}
              anchor={anchor}
              today={today}
              window={windowKind}
              onPickDay={setAnchor}
              onPickWeek={setAnchor}
              onOpenDay={(date) => {
                setPanelKind(kind);
                setPanelDate(date);
              }}
            />
          )}
          {view === 'year' && year && (
            <YearGrid
              year={year}
              kind={kind}
              anchor={anchor}
              onPickMonth={(from) => {
                setAnchor(from);
                setView('month');
              }}
            />
          )}
        </div>
      </div>

      <DayPanel
        date={panelDate}
        kind={panelKind}
        // Дневная доля бюджета расходов: по ней ассистент решает, ругать
        // за день или похвалить. Берётся из того же расчёта, что и календарь.
        dayPlanKopeks={board?.days.find((d) => d.date === panelDate)?.planDay ?? 0}
        onKindChange={setPanelKind}
        onClose={() => setPanelDate(null)}
        categories={dictionaries.categories}
        sources={dictionaries.sources}
        persons={dictionaries.persons}
        onChanged={() => void reload()}
      />
    </div>
  );
}

function TotalsCard({
  title,
  totals,
  kind,
}: {
  title: string;
  totals: BoardResponse['monthTotals'];
  kind: FlowKind;
}) {
  const hasPlan = totals.plan > 0;
  return (
    <div className={`tcard${totals.behind ? ' tcard--behind' : ''}`}>
      <span className="tcard__title">{title}</span>
      <span className="tcard__value">{formatRub(totals.fact)} ₽</span>
      {hasPlan ? (
        <>
          <span className="tcard__note">план {formatRub(totals.plan)} ₽</span>
          <span className={`tcard__dev tcard__dev--${totals.behind ? 'bad' : 'good'}`}>
            {totals.behind ? 'отставание ' : 'запас '}
            {formatRub(Math.abs(totals.deviation))} ₽
          </span>
        </>
      ) : (
        <span className="tcard__note">
          бюджет {kind === 'expense' ? 'расходов' : 'доходов'} не установлен
        </span>
      )}
    </div>
  );
}

/**
 * Показатели в шапке (ТЗ 48:14): бюджет месяца, сколько должны были
 * потратить на сегодня, сколько потратили и отклонение.
 *
 * «Должны были на сегодня» — это накопительный план того дня, который идёт
 * сейчас, а не итог за месяц. Если открыт прошлый или будущий месяц,
 * берётся его последний день: там «сегодня» уже или ещё не наступало.
 */
function headerStats(board: BoardResponse, today: string) {
  const asOf =
    board.days.find((d) => d.date === today) ??
    [...board.days].reverse().find((d) => d.date < today) ??
    board.days[0];

  const plan = board.monthTotals.plan;
  return [
    { label: 'Бюджет месяца', value: plan > 0 ? `${formatRub(plan)} ₽` : '—' },
    {
      label: 'Должны были потратить',
      value: asOf && plan > 0 ? `${formatRub(asOf.planTotal)} ₽` : '—',
    },
    { label: 'Потратили', value: `${formatRub(board.monthTotals.fact)} ₽` },
    {
      label: 'Отклонение',
      value: plan > 0 ? `${formatRub(board.monthTotals.deviation)} ₽` : '—',
      bad: board.monthTotals.behind,
    },
  ];
}
