import { tr, formatRub } from '../../shared/i18n/index.ts';
import { useCallback, useEffect, useState } from 'react';
import type { Category, Operation, Person } from '@msave/shared';
import { SlideOver } from '../../widgets/SlideOver/SlideOver.tsx';
import { OperationCard } from './OperationCard.tsx';
import { classifierApi, operationsApi } from '../../shared/api/money.ts';
import { useShell } from '../../widgets/AppShell/ShellContext.tsx';

/**
 * Разбор непроведённых за все дни (ТЗ 17:05): «при нажатии на них у нас
 * возникает фильтрация, мы по всем дням можем, выезжает опять панель справа,
 * мы можем эти расходы провести».
 */
export function DraftsPanel({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const shell = useShell();
  const [operations, setOperations] = useState<Operation[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);

  const load = useCallback(async () => {
    const [ops, cats, ppl] = await Promise.all([
      operationsApi.list({ status: 'draft' }),
      classifierApi.categories(),
      classifierApi.persons(),
    ]);
    setOperations(ops.operations);
    setCategories(cats.categories);
    setPersons(ppl.persons);
    shell.setDrafts(ops.operations.length);
  }, [shell]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  // Дни идут сверху вниз, свежие первыми: разбирают обычно вчерашнее
  const byDate = new Map<string, Operation[]>();
  for (const o of operations) {
    const list = byDate.get(o.date) ?? [];
    list.push(o);
    byDate.set(o.date, list);
  }
  const dates = [...byDate.keys()].sort().reverse();

  const total = operations.reduce(
    (s, o) => s + (o.kind === 'expense' ? o.amountKopeks : -o.amountKopeks),
    0,
  );

  async function postAll() {
    for (const date of dates) await operationsApi.bulkPost(date, true);
    await load();
    onChanged();
  }

  return (
    <SlideOver
      open={open}
      title={tr("Непроведённые операции")}
      subtitle={
        operations.length
          ? tr("{0} шт., расходов на {1} ₽", operations.length, formatRub(Math.max(0, total)))
          : tr("Все операции проведены")
      }
      onClose={onClose}
      footer={
        operations.length > 0 ? (
          <button type="button" className="btn btn--primary" onClick={() => void postAll()}>
            {tr("Провести все за все дни")}
          </button>
        ) : undefined
      }
    >
      {dates.length === 0 && <p className="opform__empty">{tr("Черновиков нет.")}</p>}

      {dates.map((date) => (
        <section key={date} className="daypanel__list">
          <h3>{date}</h3>
          {byDate.get(date)!.map((o) => (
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
              onDelete={async () => {
                await operationsApi.remove(o.id);
                await load();
                onChanged();
              }}
            />
          ))}
        </section>
      ))}
    </SlideOver>
  );
}
