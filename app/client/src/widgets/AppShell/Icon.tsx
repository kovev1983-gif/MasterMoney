/**
 * Линейные значки разделов. Нарисованы здесь, а не взяты эмодзи: на референсе
 * заказчика бар белый и значки в нём тонкие одноцветные, а эмодзи тащат свою
 * палитру, спорят с оформлением и выглядят по-разному в разных системах.
 *
 * Все значки в сетке 24 на 24, рисуются обводкой цветом текста, поэтому
 * подсветка активного раздела делается одним `color`.
 */
export type IconName =
  | 'bank'
  | 'lock'
  | 'phone'
  | 'add'
  | 'calendar'
  | 'classifier'
  | 'budget'
  | 'ledger'
  | 'pencil'
  | 'trash'
  | 'settings'
  | 'report'
  | 'news'
  | 'assistant'
  | 'profile';

const PATHS: Record<IconName, JSX.Element> = {
  bank: <path d="M2 9 12 3l10 6H2ZM5 12v6m5-6v6m4-6v6m5-6v6M3 21h18" />,
  lock: <><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" /></>,
  pencil: <path d="m4 16-.8 4.8L8 20 19.6 8.4a2.5 2.5 0 0 0-3.5-3.5zM14.6 6.4l3.5 3.5" />,
  trash: <path d="M4 6h16M9 6V3h6v3M6 6l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7" />,
  ledger: <><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M8 8h1m3 0h4m-8 4h1m3 0h4m-8 4h1m3 0h4" /></>,
  phone: <><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M11 18h2" /></>,
  add: <><rect x="3" y="3" width="18" height="18" rx="5" /><path d="M8 12h8m-4-4v8" /></>,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  classifier: (
    <>
      <rect x="3" y="4" width="7" height="7" rx="2" />
      <rect x="14" y="4" width="7" height="7" rx="2" />
      <rect x="3" y="15" width="7" height="6" rx="2" />
      <rect x="14" y="15" width="7" height="6" rx="2" />
    </>
  ),
  budget: (
    <>
      <path d="M3 8h13a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" />
      <path d="M3 8V7a3 3 0 0 1 3-3h9M17 14h.01" />
    </>
  ),
  settings: (
    <>
      <path d="M3 7h3m5 0h10M3 17h10m5 0h3" />
      <circle cx="8.5" cy="7" r="2.5" />
      <circle cx="15.5" cy="17" r="2.5" />
    </>
  ),
  report: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
  news: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M7 9h6M7 13h10M7 16h7" />
    </>
  ),
  assistant: (
    <>
      <path d="M12 3l1.9 4.9L19 9.8l-4.2 3.3L15.5 18 12 15.4 8.5 18l.7-4.9L5 9.8l5.1-1.9z" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M5 20c0-3.3 3.1-5.5 7-5.5s7 2.2 7 5.5" />
    </>
  ),
};

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="21"
      height="21"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
