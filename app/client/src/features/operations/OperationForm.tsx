import { tr, decimal, formatRub, weightLevel } from '../../shared/i18n/index.ts';
import { useMemo, useState } from 'react';
import type { Category, FlowKind, IncomeSource, Operation, Person } from '@msave/shared';
import { kopeksFromInput } from '@msave/shared';
import { MiniCalendar } from '../calendar/MiniCalendar.tsx';
import { CategoryChoice } from './CategoryChoice.tsx';
import type { OperationInput } from '../../shared/api/money.ts';

/**
 * Ползунок суммы (ТЗ 11:48).
 *
 * Шкала логарифмическая. Линейная от нуля до полумиллиона бесполезна:
 * покупка на триста рублей и покупка на четыреста стояли бы в одном пикселе,
 * а именно такие траты заносят чаще всего. Основным способом ввода остаётся
 * поле с цифрами, ползунок — для быстрой прикидки.
 */
const SLIDER_MAX = 100_000_00;

function sliderToKopeks(value: number): number {
  if (value <= 0) return 0;
  const kopeks = Math.round((Math.pow(10, value / 100 * Math.log10(SLIDER_MAX + 1)) - 1) / 100) * 100;
  return Math.min(kopeks, SLIDER_MAX);
}

function kopeksToSlider(kopeks: number): number {
  if (kopeks <= 0) return 0;
  return Math.round((Math.log10(kopeks + 1) / Math.log10(SLIDER_MAX + 1)) * 100);
}

export interface OperationFormValue {
  kind: FlowKind;
  categoryId: string;
  amountText: string;
  date: string;
  sourceId: string | null;
  personId: string | null;
  comment: string;
}

export function emptyOperation(kind: FlowKind, date: string): OperationFormValue {
  return { kind, categoryId: '', amountText: '', date, sourceId: null, personId: null, comment: '' };
}

export function operationToForm(operation: Operation): OperationFormValue {
  return {
    kind: operation.kind,
    categoryId: operation.categoryId,
    amountText: decimal(String(operation.amountKopeks / 100)),
    date: operation.date,
    sourceId: operation.sourceId,
    personId: operation.personId,
    comment: operation.comment,
  };
}

export function OperationForm({
  value,
  onChange,
  categories,
  sources,
  persons,
  onSubmit,
  onSubmitAndPost,
  busy,
  error,
  submitLabel = tr("Сохранить"),
}: {
  value: OperationFormValue;
  onChange: (next: OperationFormValue) => void;
  categories: Category[];
  sources: IncomeSource[];
  persons: Person[];
  onSubmit: (input: OperationInput) => void;
  onSubmitAndPost: (input: OperationInput) => void;
  busy: boolean;
  error: string | null;
  submitLabel?: string;
}) {
  const [calendarOpen, setCalendarOpen] = useState(false);

  const amountKopeks = kopeksFromInput(value.amountText);
  const level = amountKopeks && amountKopeks > 0 ? weightLevel(amountKopeks) : null;

  const kindCategories = useMemo(
    () => categories.filter((c) => c.kind === value.kind && !c.archived),
    [categories, value.kind],
  );

  const set = <K extends keyof OperationFormValue>(key: K, v: OperationFormValue[K]) =>
    onChange({ ...value, [key]: v });

  const valid = value.categoryId !== '' && amountKopeks !== null && amountKopeks > 0;

  function build(post: boolean): OperationInput {
    return {
      kind: value.kind,
      categoryId: value.categoryId,
      amountKopeks: amountKopeks!,
      date: value.date,
      // Источник — только у дохода, человек — только у расхода. База
      // отбивает и обратное, но незачем гонять заведомо неверный запрос.
      sourceId: value.kind === 'income' ? value.sourceId : null,
      personId: value.kind === 'expense' ? value.personId : null,
      comment: value.comment,
      post,
    };
  }

  return (
    <div className="opform">
      {error && <p className="error">{error}</p>}

      <label className="field">
        <span>{tr("Сумма, рублей")}</span>
        <div className="opform__amount">
          <input
            inputMode="decimal"
            value={value.amountText}
            onChange={(e) => set('amountText', e.target.value)}
            placeholder="0"
            autoFocus
          />
          <span className="opform__rub" aria-hidden="true">₽</span>
        </div>
      </label>

      <input
        className="opform__slider"
        type="range"
        min={0}
        max={100}
        value={kopeksToSlider(amountKopeks ?? 0)}
        onChange={(e) => {
          const kopeks = sliderToKopeks(Number(e.target.value));
          set('amountText', decimal(String(kopeks / 100)));
        }}
        aria-label={tr("Сумма ползунком")}
      />

      {level && (
        <p className="opform__tier">
          <span aria-hidden="true">{level.emoji}</span> {level.title} — {level.animal}
        </p>
      )}

      <div className="field">
        <span>{tr("Категория")}</span>
        <div className="opform__chips">
          {kindCategories.map((c) => (
            <CategoryChoice key={c.id} category={c} selected={value.categoryId === c.id}
              onSelect={() => set('categoryId', c.id)} />
          ))}
          {kindCategories.length === 0 && (
            <p className="opform__empty">
              {tr("Категорий")} {value.kind === 'expense' ? tr("расходов") : tr("доходов")} {tr("ещё нет. Заведите их в классификаторе.")}
            </p>
          )}
        </div>
      </div>

      <div className="field">
        <span>{tr("Дата проведения")}</span>
        <button type="button" className="opform__date" onClick={() => setCalendarOpen((v) => !v)}>
          {value.date}
        </button>
        {calendarOpen && (
          <MiniCalendar
            value={value.date}
            onPick={(d) => {
              set('date', d);
              setCalendarOpen(false);
            }}
          />
        )}
      </div>

      {value.kind === 'income' ? (
        <label className="field">
          <span>{tr("Источник")}</span>
          <select
            value={value.sourceId ?? ''}
            onChange={(e) => set('sourceId', e.target.value || null)}
          >
            <option value="">{tr("Не указан")}</option>
            {sources
              .filter((s) => !s.archived)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
      ) : (
        <label className="field">
          <span>{tr("На кого потрачено")}</span>
          <select
            value={value.personId ?? ''}
            onChange={(e) => set('personId', e.target.value || null)}
          >
            <option value="">{tr("Не указан")}</option>
            {persons
              .filter((p) => !p.archived)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
      )}

      <label className="field">
        <span>{tr("Комментарий")}</span>
        {/* Десять строк — прямое требование ТЗ (41:11) */}
        <textarea
          rows={10}
          value={value.comment}
          onChange={(e) => set('comment', e.target.value)}
          placeholder={tr("Что это было и почему")}
        />
      </label>

      {amountKopeks !== null && amountKopeks > 0 && (
        <p className="opform__preview">
          {value.kind === 'expense' ? tr("Расход") : tr("Доход")} {tr("на")} {formatRub(amountKopeks, true)} ₽
        </p>
      )}

      <div className="opform__buttons">
        <button
          type="button"
          className="btn btn--ghost"
          disabled={!valid || busy}
          onClick={() => onSubmit(build(false))}
        >
          {submitLabel}
        </button>
        <button
          type="button"
          className="btn btn--primary"
          disabled={!valid || busy}
          onClick={() => onSubmitAndPost(build(true))}
        >
          {tr("Сохранить и провести")}
        </button>
      </div>
    </div>
  );
}
