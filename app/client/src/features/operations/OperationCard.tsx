import { tr, formatRub, weightLevel } from '../../shared/i18n/index.ts';
import { useEffect, useRef, useState } from 'react';
import type { Category, Operation, Person } from '@msave/shared';
import { usePhoto } from '../../shared/api/photos.ts';
import { play } from '../../shared/sound/sounds.ts';

/**
 * Карточка операции со всей обвязкой из ТЗ (14:06–16:48).
 *
 * Скруглённые края, красная кайма у расхода и зелёная у дохода. При
 * проведении по кайме пробегает неоновая линия по часовой стрелке, в пустой
 * кружок печатью шлёпается животное по сумме, в конце на секунду вспыхивает
 * галочка. Отмена гонит линию против часовой и ставит крестик.
 *
 * Линия рисуется обводкой прямоугольника в SVG: анимация `stroke-dashoffset`
 * идёт на видеокарте и не дёргается, а обвести скруглённую рамку рамкой из
 * CSS с сохранением радиуса нечем.
 */
type Phase = 'idle' | 'posting' | 'cancelling';

export function OperationCard({
  operation,
  category,
  person,
  onPost,
  onEdit,
  onDelete,
}: {
  operation: Operation;
  category: Category | undefined;
  person: Person | undefined;
  onPost: (post: boolean) => Promise<void> | void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [stamped, setStamped] = useState(operation.status === 'posted');
  const [flash, setFlash] = useState<'ok' | 'cancel' | null>(null);
  const timers = useRef<number[]>([]);

  const isExpense = operation.kind === 'expense';
  const level = weightLevel(operation.amountKopeks);
  const photo = usePhoto(person?.photoId);

  // Таймеры анимации гасим при уходе карточки с экрана: иначе setState
  // прилетит в размонтированный компонент и уронит переход между экранами.
  useEffect(() => {
    const list = timers.current;
    return () => {
      for (const id of list) window.clearTimeout(id);
    };
  }, []);

  useEffect(() => {
    setStamped(operation.status === 'posted');
  }, [operation.status]);

  function later(fn: () => void, ms: number) {
    timers.current.push(window.setTimeout(fn, ms));
  }

  async function toggle() {
    if (phase !== 'idle') return;
    const post = operation.status !== 'posted';

    setPhase(post ? 'posting' : 'cancelling');
    play(post ? (isExpense ? 'expense' : 'income') : 'cancel');

    // Печать со зверем шлёпается в середине пробега линии, а не в конце:
    // так два движения складываются в одно действие, а не идут очередью.
    later(() => setStamped(post), 420);

    try {
      await onPost(post);
      later(() => {
        setFlash(post ? 'ok' : 'cancel');
        setPhase('idle');
        // Галочка держится ровно секунду, как в ТЗ
        later(() => setFlash(null), 1000);
      }, 900);
    } catch {
      // Сервер не принял — возвращаем карточку в прежний вид
      setPhase('idle');
      setStamped(operation.status === 'posted');
    }
  }

  const posted = operation.status === 'posted';

  return (
    <article
      className={[
        'opcard',
        isExpense ? 'opcard--expense' : 'opcard--income',
        posted ? 'opcard--posted' : 'opcard--draft',
        phase !== 'idle' ? `opcard--${phase}` : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Неоновая линия по кайме. viewBox в процентах, чтобы рамка тянулась
          за карточкой любой высоты. */}
      <svg className="opcard__trace" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <rect x="1" y="1" width="98" height="98" rx="6" vectorEffect="non-scaling-stroke" />
      </svg>

      <div className="opcard__stamp" aria-hidden="true">
        <span className={stamped ? 'opcard__animal opcard__animal--on' : 'opcard__animal'}>
          {level.emoji}
        </span>
        {flash && (
          <span className={`opcard__flash opcard__flash--${flash}`}>{flash === 'ok' ? '✓' : '✕'}</span>
        )}
      </div>

      <div className="opcard__main">
        <div className="opcard__row">
          <span className="opcard__amount">
            {isExpense ? '−' : '+'}
            {formatRub(operation.amountKopeks)} ₽
          </span>
          <span className="opcard__tier" title={`${level.title}: ${level.animal}`}>
            {level.title}
          </span>
        </div>

        <div className="opcard__row opcard__row--dim">
          {category && (
            <span className="opcard__chip" style={{ borderColor: category.color, color: category.color }}>
              {category.glyph && <span aria-hidden="true">{category.glyph} </span>}
              {category.name}
            </span>
          )}
          {person && (
            <span className="opcard__person">
              {photo ? (
                <img className="opcard__face" src={photo} alt="" />
              ) : (
                <span className="opcard__face opcard__face--empty" aria-hidden="true">
                  {person.name.slice(0, 1)}
                </span>
              )}
              {person.name}
            </span>
          )}
        </div>

        {operation.comment && <p className="opcard__comment">{operation.comment}</p>}
      </div>

      <div className="opcard__actions">
        <button
          type="button"
          className={posted ? 'btn btn--ghost' : 'btn btn--primary'}
          onClick={() => void toggle()}
          disabled={phase !== 'idle'}
        >
          {posted ? tr("Отменить") : tr("Провести")}
        </button>
        {onEdit && (
          <button type="button" className="btn btn--ghost" onClick={onEdit}>
            {tr("Править")}
          </button>
        )}
        {onDelete && (
          <button type="button" className="btn btn--danger" onClick={onDelete} title={tr("Удалить операцию")}>
            ✕
          </button>
        )}
      </div>
    </article>
  );
}
