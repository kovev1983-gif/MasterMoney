import { tr } from '../../shared/i18n/index.ts';
import { useEffect } from 'react';
import type { ReactNode } from 'react';

/**
 * Панель, выезжающая справа (ТЗ 10:45).
 *
 * Отсюда работают все три сценария: регистрация операции, установка бюджета
 * и разбор непроведённых. Панель одна, чтобы поведение — закрытие по Escape,
 * блокировка прокрутки страницы, ширина на телефоне — не расходилось между
 * ними.
 */
export function SlideOver({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    // Страница под панелью не должна прокручиваться: иначе на телефоне
    // палец уводит фон вместо содержимого панели.
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="slide" role="dialog" aria-modal="true" aria-label={title}>
      <div className="slide__shade" onClick={onClose} />
      <aside className="slide__panel">
        <header className="slide__head">
          <div>
            <h2 className="slide__title">{title}</h2>
            {subtitle && <p className="slide__subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="slide__close" onClick={onClose} aria-label={tr("Закрыть")}>
            ✕
          </button>
        </header>

        <div className="slide__body">{children}</div>

        {footer && <footer className="slide__foot">{footer}</footer>}
      </aside>
    </div>
  );
}
