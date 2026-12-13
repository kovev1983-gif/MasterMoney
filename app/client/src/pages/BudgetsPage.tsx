import { tr, decimal, displayDate, formatRub } from '../shared/i18n/index.ts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BudgetPeriodKind, BudgetRecord, Category, FlowKind, PeriodKind } from '@msave/shared';
import { defaultValidity, dailyPlan, kopeksFromInput, isDateStr, endOfMonth, periodsInValidity, periodOf, totalOverValidity } from '@msave/shared';
import { budgetsApi, classifierApi, today as todayStr } from '../shared/api/money.ts';
import { SlideOver } from '../widgets/SlideOver/SlideOver.tsx';
import { Icon } from '../widgets/AppShell/Icon.tsx';

/**
 * Бюджеты (ТЗ 17:51–20:44).
 *
 * Бюджет ставится либо на доходы или расходы в целом, либо на конкретную
 * категорию. Длина периода и срок действия задаются раздельно: «месяц, сто
 * тысяч» со сроком год означает по сто тысяч в каждом месяце года.
 */
const PERIODS: { value: BudgetPeriodKind; label: string; every: string }[] = [
  { value: 'week', get label() { return tr("Неделя"); }, get every() { return tr("каждую неделю"); } },
  { value: 'month', get label() { return tr("Месяц"); }, get every() { return tr("каждый месяц"); } },
  { value: 'quarter', get label() { return tr("Квартал"); }, get every() { return tr("каждый квартал"); } },
  { value: 'year', get label() { return tr("Год"); }, get every() { return tr("каждый год"); } },
  { value: 'custom', get label() { return tr("Свой период"); }, get every() { return tr("за весь период"); } },
];

/** Сколько периодов предлагать по умолчанию: год работы бюджета. */
const DEFAULT_COUNT: Record<PeriodKind, number> = { week: 52, month: 12, quarter: 4, year: 1 };

const BUDGET_KINDS = ['expense', 'income'] as const;

export function BudgetsPage({ mobile = false }: { mobile?: boolean }) {
  const today = useMemo(todayStr, []);
  const [visibleKind, setVisibleKind] = useState<FlowKind>('expense');
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<{ open: boolean; kind: FlowKind; budget: BudgetRecord | null }>({
    open: false,
    kind: 'expense',
    budget: null,
  });

  const load = useCallback(async () => {
    const [b, c] = await Promise.all([budgetsApi.list(), classifierApi.categories()]);
    setBudgets(b.budgets);
    setCategories(c.categories);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byId = new Map(categories.map((c) => [c.id, c]));

  return (
    <div className="budgets">
      {mobile ? <>
        <div className="segmented budgets__switch" role="group" aria-label={tr("Вид бюджета")}>
          {BUDGET_KINDS.map(kind => (
            <button key={kind} type="button" aria-pressed={kind === visibleKind}
              className={kind === visibleKind ? 'segmented__on' : ''} onClick={() => setVisibleKind(kind)}>
              {kind === 'expense' ? tr("Расходы") : tr("Доходы")}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn--ghost budgets__add"
          onClick={() => setEditing({ open: true, kind: visibleKind, budget: null })}>
          <Icon name="add" />{tr("Добавить бюджет")}
        </button>
      </> : <div className="budgets__head">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => setEditing({ open: true, kind: 'expense', budget: null })}
        >
          {tr("Установить бюджет расходов")}
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => setEditing({ open: true, kind: 'income', budget: null })}
        >
          {tr("Установить бюджет доходов")}
        </button>
      </div>}

      {(mobile ? [visibleKind] : BUDGET_KINDS).map((kind) => {
        const list = budgets.filter((b) => b.kind === kind);
        return (
          <section key={kind} className="budgets__section">
            {!mobile && <h2>{kind === 'expense' ? tr("Расходы") : tr("Доходы")}</h2>}
            {list.length === 0 && (
              <p className="opform__empty">
                {tr("Бюджет не установлен. Пока его нет, календарь показывает только факт.")}
              </p>
            )}
            <div className="cards">
              {list.map((b) => {
                const category = b.categoryId ? byId.get(b.categoryId) : null;
                const period = PERIODS.find((p) => p.value === b.periodKind)!;
                const total = totalOverValidity(b);
                return (
                  <article
                    key={b.id}
                    className={`bcard bcard--${kind}`}
                    style={category ? { borderLeftColor: category.color } : undefined}
                  >
                    <div className="bcard__head">
                      <span className="bcard__target">
                        {category ? (
                          <>
                            {category.glyph && <span aria-hidden="true">{category.glyph} </span>}
                            {category.name}
                          </>
                        ) : (
                          tr("В целом, без категорий")
                        )}
                      </span>
                      <span className="bcard__amount">{formatRub(b.amountKopeks, b.amountKopeks % 100 !== 0)} ₽</span>
                    </div>

                    <p className="bcard__rule">
                      {!mobile && `${formatRub(b.amountKopeks, b.amountKopeks % 100 !== 0)} ₽ `}
                      {period.every} {tr("с")} {displayDate(b.validFrom)} {tr("по")} {displayDate(b.validTo)}
                    </p>
                    <p className="bcard__total">{tr("Всего за срок:")} {formatRub(total, total % 100 !== 0)} ₽</p>
                    {b.comment && <p className="bcard__comment">{b.comment}</p>}

                    <div className="ccard__actions bcard__actions">
                      <button
                        type="button"
                        className={mobile ? 'bcard__icon' : 'btn btn--ghost'}
                        aria-label={mobile ? tr("Править бюджет") : undefined}
                        onClick={() => setEditing({ open: true, kind, budget: b })}
                      >
                        {mobile ? <Icon name="pencil" /> : tr("Править")}
                      </button>
                      <button
                        type="button"
                        className={mobile ? 'bcard__icon bcard__icon--delete' : 'btn btn--danger'}
                        aria-label={mobile ? tr("Удалить бюджет") : undefined}
                        onClick={async () => {
                          await budgetsApi.remove(b.id);
                          await load();
                        }}
                      >
                        {mobile ? <Icon name="trash" /> : tr("Удалить")}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}

      <BudgetEditor
        state={editing}
        categories={categories}
        today={today}
        onClose={() => setEditing({ ...editing, open: false })}
        onSaved={async () => {
          setEditing({ ...editing, open: false });
          await load();
        }}
      />
    </div>
  );
}

export interface CategoryBudgetTarget {
  categoryId: string;
  name: string;
  periodKind: PeriodKind;
  from: string;
}

export function BudgetEditor({
  state,
  categories,
  today,
  onClose,
  onSaved,
  target,
}: {
  state: { open: boolean; kind: FlowKind; budget: BudgetRecord | null };
  categories: Category[];
  today: string;
  onClose: () => void;
  onSaved: () => void;
  target?: CategoryBudgetTarget;
}) {
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [periodKind, setPeriodKind] = useState<BudgetPeriodKind>('month');
  const [startInput, setStartInput] = useState<string | null>(null);
  const [endInput, setEndInput] = useState<string | null>(null);
  const [monthStart, setMonthStart] = useState(true);
  const [amountText, setAmountText] = useState('');
  const [count, setCount] = useState('12');
  const [proportional, setProportional] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state.open) return;
    const b = state.budget;
    setCategoryId(b?.categoryId ?? target?.categoryId ?? null);
    setProportional(b?.proportional ?? false);
    setPeriodKind(b?.periodKind ?? target?.periodKind ?? 'month');
    setAmountText(b ? decimal(String(b.amountKopeks / 100)) : '');
    setStartInput(b?.validFrom ?? target?.from ?? null);
    setMonthStart((b?.periodKind ?? target?.periodKind ?? 'month') === 'month' && (!b || b.validFrom.endsWith('-01')));
    setEndInput(b && (b.periodKind === 'custom' || periodOf(b.validTo, b.periodKind).to !== b.validTo) ? b.validTo : null);
    setCount(String(b ? periodsInValidity(b) : target ? 1 : DEFAULT_COUNT.month));
    setComment(b?.comment ?? '');
    setError(null);
  }, [state.open, state.budget, target]);

  const amountKopeks = kopeksFromInput(amountText);
  const custom = periodKind === 'custom';
  const validFrom = startInput ?? (custom ? today : periodOf(today, periodKind).from);
  const n = Number(count);
  const validCount = Number.isInteger(n) && n >= 1 && n <= 520;
  const validTo = endInput ?? (!isDateStr(validFrom) ? '' : custom ? endOfMonth(validFrom)
    : validCount ? defaultValidity(periodOf(validFrom, periodKind), n).validTo : '');
  const validity = { validFrom, validTo, periodKind };
  const validDates = isDateStr(validFrom) && isDateStr(validTo) && validFrom <= validTo;
  const canSave = validDates && amountKopeks !== null && Number.isSafeInteger(amountKopeks) && amountKopeks > 0;
  const total = canSave ? totalOverValidity({ ...validity, amountKopeks }) : 0;
  const firstDayPlan = proportional && canSave ? dailyPlan({
    ...validity, kind:state.kind, id:state.budget?.id ?? '', categoryId, amountKopeks,
  }, validFrom, validFrom).get(validFrom) : undefined;

  function choosePeriod(next: BudgetPeriodKind) {
    if (next === periodKind) return;
    setPeriodKind(next);
    setMonthStart(next === 'month' && (!startInput || startInput.endsWith('-01')));
    setCount(String(next === 'custom' ? 1 : DEFAULT_COUNT[next]));
    setEndInput(null);
  }

  async function save() {
    if (!canSave || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (state.budget) {
        await budgetsApi.update(state.budget.id, {
          proportional: state.kind === 'expense' && proportional,
          amountKopeks,
          periodKind,
          validFrom: validity.validFrom,
          validTo: validity.validTo,
          comment,
        });
      } else {
        await budgetsApi.create({
          proportional: state.kind === 'expense' && proportional,
          kind: state.kind,
          categoryId,
          periodKind,
          amountKopeks,
          validFrom: validity.validFrom,
          validTo: validity.validTo,
          comment,
        });
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось сохранить бюджет"));
    } finally {
      setBusy(false);
    }
  }

  const kindCategories = categories.filter((c) => c.kind === state.kind && !c.archived);

  return (
    <SlideOver
      open={state.open}
      title={state.budget ? tr("Правка бюджета") : tr("Установка бюджета")}
      subtitle={state.kind === 'expense' ? tr("Расходы") : tr("Доходы")}
      onClose={onClose}
      footer={
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy || !canSave}
          onClick={() => void save()}
        >
          {tr("Сохранить")}
        </button>
      }
    >
      {error && <p className="error">{error}</p>}

      {target && <p className="field">{tr("Категория расходов")} <strong>{target.name}</strong></p>}
      {!state.budget && !target && (
        <div className="field">
          <span>{tr("На что ставим")}</span>
          <div className="opform__chips">
            <button
              type="button"
              className={`chip${categoryId === null ? ' chip--on' : ''}`}
              onClick={() => setCategoryId(null)}
            >
              {tr("В целом")}
            </button>
            {kindCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip${categoryId === c.id ? ' chip--on' : ''}`}
                style={
                  categoryId === c.id
                    ? { borderColor: c.color, background: c.color, color: '#fff' }
                    : { borderColor: c.color, color: c.color }
                }
                onClick={() => setCategoryId(c.id)}
              >
                {c.glyph && <span aria-hidden="true">{c.glyph} </span>}
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="field">
        <span>{tr("Длина периода")}</span>
        <div className="segmented budget-period-options">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              className={periodKind === p.value ? 'segmented__on' : ''}
              aria-pressed={periodKind === p.value}
              onClick={() => choosePeriod(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>{custom ? tr("Сумма за весь период, рублей") : tr("Сумма на один период, рублей")}</span>
        <div className="opform__amount">
          <input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
          <span className="opform__rub" aria-hidden="true">₽</span>
        </div>
      </label>

      <div className="field">
        <label htmlFor="budget-start">{monthStart ? tr("Месяц начала") : tr("Дата начала")}</label>
        <input id="budget-start" type={monthStart ? 'month' : 'date'} value={monthStart ? validFrom.slice(0, 7) : validFrom}
          onChange={e => setStartInput(monthStart && e.target.value ? e.target.value + '-01' : e.target.value)} />
        {!custom && <button type="button" className="budget-date-mode" onClick={() => {
          if (!monthStart && validFrom) setStartInput(validFrom.slice(0, 7) + '-01');
          setMonthStart(!monthStart);
        }}>{monthStart ? tr("Выбрать точную дату") : tr("Выбрать месяц")}</button>}
      </div>
      {!custom && (
        <label className="field">
          <span>{tr("Срок действия, периодов")}</span>
          <input
            type="number"
            min={1}
            max={520}
            value={endInput === null ? count : validDates ? periodsInValidity(validity) : ''}
            onChange={(e) => { setCount(e.target.value); setEndInput(null); }}
          />
        </label>
      )}
      {state.kind === 'expense' && <label className="distribution-option"><input type="checkbox" checked={proportional}
        onChange={e => setProportional(e.target.checked)} />{tr("Пропорциональное распределение")}</label>}
      {firstDayPlan !== undefined && <p>{tr("План на")} {displayDate(validFrom)} — {formatRub(firstDayPlan,firstDayPlan % 100 !== 0)} ₽</p>}
      <label className="field"><span>{tr("Дата окончания включительно")}</span>
        <input type="date" value={isDateStr(validTo) ? validTo : ''} min={validFrom || undefined}
          onChange={e => setEndInput(e.target.value)} /></label>
      {validFrom && validTo && validTo < validFrom && <p className="error" role="alert">{tr("Дата окончания раньше даты начала.")}</p>}
      {!custom && endInput === null && !validCount && <p className="error">{tr("Укажите от 1 до 520 периодов.")}</p>}

      <label className="field">
        <span>{tr("Комментарий")}</span>
        <textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>

      {/* Человек вводит сумму на месяц и сразу видит, во что это выльется
          за весь срок. Без этой строки «месяц» и «год» легко перепутать. */}
      {validDates && <p className="budgets__preview">
        {tr("С")} {displayDate(validFrom)} {tr("по")} {displayDate(validTo)}.
        {' '}{tr("Всего за срок")} {formatRub(total, total % 100 !== 0)} ₽.
        {!custom && (periodOf(validFrom, periodKind).from !== validFrom || periodOf(validTo, periodKind).to !== validTo) &&
          tr(" Неполный календарный период учтён пропорционально дням.")}
      </p>}
    </SlideOver>
  );
}
