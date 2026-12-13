import { tr, formatRub } from '../../shared/i18n/index.ts';
import { useCallback, useEffect, useState } from 'react';
import type { Category, FlowKind, IncomeSource, Operation, Person } from '@msave/shared';
import { SlideOver } from '../../widgets/SlideOver/SlideOver.tsx';
import { OperationCard } from './OperationCard.tsx';
import {
  OperationForm,
  emptyOperation,
  operationToForm,
  type OperationFormValue,
} from './OperationForm.tsx';
import { aiApi, operationsApi, today as todayStr, type OperationInput } from '../../shared/api/money.ts';
import { AssistantBubble } from '../assistant/AssistantBubble.tsx';
import type { AssistantReaction } from '@msave/shared';

/**
 * Панель конкретного дня (ТЗ 10:45, 23:44).
 *
 * Базово открывается на расход, стрелки влево-вправо переключают на доход:
 * «в основном расходы регистрируем, но там можно переключить» (24:20).
 * Здесь же кнопки «провести всё» и «отменить всё» за день.
 */
export function DayPanel({
  date,
  kind,
  onKindChange,
  onClose,
  categories,
  sources,
  persons,
  dayPlanKopeks,
  onChanged,
}: {
  date: string | null;
  kind: FlowKind;
  onKindChange: (kind: FlowKind) => void;
  onClose: () => void;
  categories: Category[];
  sources: IncomeSource[];
  persons: Person[];
  /** Дневная доля бюджета расходов. Ноль означает, что бюджета нет. */
  dayPlanKopeks: number;
  onChanged: () => void;
}) {
  const [operations, setOperations] = useState<Operation[]>([]);
  const [form, setForm] = useState<OperationFormValue>(() => emptyOperation(kind, date ?? todayStr()));
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reaction, setReaction] = useState<AssistantReaction | null>(null);

  const load = useCallback(async () => {
    if (!date) return;
    const data = await operationsApi.list({ from: date, to: date });
    setOperations(data.operations);
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!date) return;
    setForm(emptyOperation(kind, date));
    setEditing(null);
  }, [date, kind]);

  // Стрелки влево-вправо переключают расход и доход, как просит ТЗ
  useEffect(() => {
    if (!date) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        onKindChange(kind === 'expense' ? 'income' : 'expense');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [date, kind, onKindChange]);

  async function save(input: OperationInput) {
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await operationsApi.update(editing, {
          categoryId: input.categoryId,
          amountKopeks: input.amountKopeks,
          date: input.date,
          sourceId: input.sourceId,
          personId: input.personId,
          comment: input.comment,
        });
        if (input.post) await operationsApi.setPosted(editing, true);
      } else {
        await operationsApi.create(input);
      }
      setForm(emptyOperation(kind, date!));
      setEditing(null);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось сохранить"));
    } finally {
      setBusy(false);
    }
  }

  async function bulk(post: boolean) {
    if (!date) return;
    await operationsApi.bulkPost(date, post);
    await load();
    onChanged();
    if (post) await askReaction(await spentAfterReload());
  }

  /**
   * Реакция ассистента (ТЗ 37:20, 38:22).
   *
   * Ругань — когда расход за день больше чем вдвое превысил дневную долю
   * бюджета, то есть «превышаем более чем на 100 %». Похвала — когда день
   * закрыт, уложившись в долю. Между этими случаями ассистент молчит:
   * дёргать человека на каждое небольшое отклонение значит приучить его
   * не читать эти фразы вовсе.
   *
   * Без установленного бюджета сравнивать не с чем, и реакции нет.
   */
  async function askReaction(spentToday: number) {
    if (dayPlanKopeks <= 0) return;

    const tone: 'scold' | 'praise' | null =
      spentToday > dayPlanKopeks * 2 ? 'scold' : spentToday <= dayPlanKopeks ? 'praise' : null;
    if (!tone) return;

    try {
      const data = await aiApi.reaction(tone);
      setReaction(data.reaction);
      window.setTimeout(() => setReaction(null), 7000);
    } catch {
      // Фразы — украшение. Если их нет, программа работает как работала.
    }
  }

  /** Сколько за день уже проведено расходов, по свежему списку с сервера. */
  async function spentAfterReload(): Promise<number> {
    if (!date) return 0;
    const fresh = await operationsApi.list({ from: date, to: date, status: 'posted', kind: 'expense' });
    return fresh.operations.reduce((s, o) => s + o.amountKopeks, 0);
  }

  const drafts = operations.filter((o) => o.status === 'draft');
  const posted = operations.filter((o) => o.status === 'posted');
  const dayTotal = posted
    .filter((o) => o.kind === kind)
    .reduce((s, o) => s + o.amountKopeks, 0);

  return (
    <SlideOver
      open={date !== null}
      title={date ?? ''}
      subtitle={tr("{0} за день: {1} ₽", kind === 'expense' ? tr("Расходы") : tr("Доходы"), formatRub(dayTotal))}
      onClose={onClose}
      footer={
        operations.length > 0 ? (
          <div className="daypanel__bulk">
            <button type="button" className="btn btn--ghost" onClick={() => void bulk(false)}>
              {tr("Отменить всё")}
            </button>
            <button type="button" className="btn btn--primary" onClick={() => void bulk(true)}>
              {tr("Провести всё")}
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="daypanel__switch">
        <button
          type="button"
          aria-label={tr("Переключить на расход")}
          onClick={() => onKindChange('expense')}
          className={kind === 'expense' ? 'daypanel__arrow daypanel__arrow--on' : 'daypanel__arrow'}
        >
          {tr("‹ Расход")}
        </button>
        <button
          type="button"
          aria-label={tr("Переключить на доход")}
          onClick={() => onKindChange('income')}
          className={kind === 'income' ? 'daypanel__arrow daypanel__arrow--on' : 'daypanel__arrow'}
        >
          {tr("Доход ›")}
        </button>
      </div>

      {reaction && <AssistantBubble reaction={reaction} onClose={() => setReaction(null)} />}

      <OperationForm
        value={form}
        onChange={setForm}
        categories={categories}
        sources={sources}
        persons={persons}
        onSubmit={(input) => void save(input)}
        onSubmitAndPost={(input) => void save(input)}
        busy={busy}
        error={error}
        submitLabel={editing ? tr("Сохранить правку") : tr("Сохранить черновиком")}
      />

      {drafts.length > 0 && (
        <section className="daypanel__list">
          <h3>{tr("Непроведённые")}</h3>
          {drafts.map((o) => (
            <OperationCard
              key={o.id}
              operation={o}
              category={categories.find((c) => c.id === o.categoryId)}
              person={persons.find((p) => p.id === o.personId)}
              onPost={async (post) => {
                await operationsApi.setPosted(o.id, post);
                await load();
                onChanged();
                if (post) await askReaction(await spentAfterReload());
              }}
              onEdit={() => {
                setEditing(o.id);
                setForm(operationToForm(o));
              }}
              onDelete={async () => {
                await operationsApi.remove(o.id);
                await load();
                onChanged();
              }}
            />
          ))}
        </section>
      )}

      {posted.length > 0 && (
        <section className="daypanel__list">
          <h3>{tr("Проведённые")}</h3>
          {posted.map((o) => (
            <OperationCard
              key={o.id}
              operation={o}
              category={categories.find((c) => c.id === o.categoryId)}
              person={persons.find((p) => p.id === o.personId)}
              onPost={async (post) => {
                await operationsApi.setPosted(o.id, post);
                await load();
                onChanged();
              }}
              onEdit={() => {
                setEditing(o.id);
                setForm(operationToForm(o));
              }}
              onDelete={async () => {
                await operationsApi.remove(o.id);
                await load();
                onChanged();
              }}
            />
          ))}
        </section>
      )}
    </SlideOver>
  );
}
