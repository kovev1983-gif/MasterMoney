/**
 * Записи, которыми обмениваются сервер и браузер.
 *
 * Деньги во всех этих типах — целые копейки. Строка `numeric` из базы
 * разбирается на сервере и наружу уже не выходит: у клиента не должно быть
 * ни одного места, где сумму можно случайно сложить как дробное число.
 */
import type { DateStr } from './dates.js';
import type { BudgetPeriodKind, FlowKind, Importance, OperationStatus } from './types.js';

export interface Symbol {
  id: string;
  glyph: string;
  title: string;
  keywords: string;
}

export interface Category {
  id: string;
  kind: FlowKind;
  /** Короткий код: EXP-01, INC-01. Не переиспользуется после удаления. */
  code: string;
  name: string;
  color: string;
  importance: Importance;
  symbolId: string | null;
  /** Символ подставлен сервером, чтобы клиент не искал его по справочнику. */
  glyph: string | null;
  archived: boolean;
  /** Сколько операций ссылается на категорию. Нужно для удаления с переносом. */
  operationsCount?: number;
}

export interface IncomeSource {
  id: string;
  name: string;
  archived: boolean;
}

export interface Person {
  isSelf: boolean;
  id: string;
  name: string;
  photoId: string | null;
  archived: boolean;
}

export interface Operation {
  id: string;
  kind: FlowKind;
  categoryId: string;
  amountKopeks: number;
  date: DateStr;
  sourceId: string | null;
  personId: string | null;
  comment: string;
  status: OperationStatus;
  postedAt: string | null;
  createdAt: string;
}

export interface BudgetRecord {
  proportional: boolean;
  id: string;
  kind: FlowKind;
  categoryId: string | null;
  periodKind: BudgetPeriodKind;
  amountKopeks: number;
  validFrom: DateStr;
  validTo: DateStr;
  comment: string;
}

export interface NewsItem {
  id: string;
  kind: 'summary' | 'warning' | 'achievement' | 'note';
  title: string;
  body: string;
  periodFrom: DateStr | null;
  periodTo: DateStr | null;
  figures: Record<string, number> | null;
  generated: boolean;
  publishedAt: string;
}

export interface AiConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

/** Реакция ассистента на закрытие дня или на перерасход (ТЗ 37:20). */
export interface AssistantReaction {
  tone: 'scold' | 'praise';
  /** Как зовут ассистента: зеркально полу владельца. */
  name: 'Жена' | 'Муж';
  text: string;
}
