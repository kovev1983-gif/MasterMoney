import { tr } from '../../shared/i18n/index.ts';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { FlowKind } from '@msave/shared';

/**
 * Связь страниц с шапкой.
 *
 * Показатели месяца и счётчик непроведённых считает страница календаря —
 * она и так тянет эти цифры. Дублировать запрос в шапке значило бы иметь
 * два источника одних и тех же чисел, которые рано или поздно разойдутся.
 *
 * Две главные кнопки живут в шапке, а открывают панель дня, которая
 * принадлежит календарю. Обработчик регистрирует сама страница; на других
 * разделах кнопки просто уводят на календарь.
 */
export interface HeaderStat {
  label: string;
  value: string;
  bad?: boolean;
}

interface ShellValue {
  stats: HeaderStat[];
  drafts: number;
  setHeaderStats: (stats: HeaderStat[]) => void;
  setDrafts: (count: number) => void;
  quickAdd: ((kind: FlowKind) => void) | null;
  setQuickAdd: (fn: ((kind: FlowKind) => void) | null) => void;
  draftsPanelOpen: boolean;
  setDraftsPanelOpen: (open: boolean) => void;
}

const ShellContext = createContext<ShellValue | null>(null);

export function ShellProvider({ children }: { children: ReactNode }) {
  const [stats, setStats] = useState<HeaderStat[]>([]);
  const [drafts, setDraftsCount] = useState(0);
  const [quickAdd, setQuickAddFn] = useState<((kind: FlowKind) => void) | null>(null);
  const [draftsPanelOpen, setDraftsPanelOpen] = useState(false);

  // Функция в состоянии React хранится через обёртку: setState принимает
  // функцию как «вычисли новое значение», и без обёртки она бы вызвалась.
  const setQuickAdd = useCallback((fn: ((kind: FlowKind) => void) | null) => {
    setQuickAddFn(() => fn);
  }, []);

  const value = useMemo<ShellValue>(
    () => ({
      stats,
      drafts,
      setHeaderStats: setStats,
      setDrafts: setDraftsCount,
      quickAdd,
      setQuickAdd,
      draftsPanelOpen,
      setDraftsPanelOpen,
    }),
    [stats, drafts, quickAdd, setQuickAdd, draftsPanelOpen],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellValue {
  const value = useContext(ShellContext);
  if (!value) throw new Error(tr("useShell вызван вне ShellProvider"));
  return value;
}
