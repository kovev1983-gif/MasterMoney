import { tr } from '../../shared/i18n/index.ts';
import { SupportWallet } from './SupportWallet.tsx';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { SECTIONS } from './sections.ts';
import { Icon } from './Icon.tsx';
import { ShellProvider, useShell } from './ShellContext.tsx';
import { DraftsPanel } from '../../features/operations/DraftsPanel.tsx';
import { useWallpaper } from '../../pages/Appearance.tsx';

/**
 * Оболочка: слева бар с символами разделов, сверху плашка с названием
 * текущей страницы, показателями месяца, счётчиком непроведённых и двумя
 * главными кнопками. На узком экране бар переезжает вниз лентой.
 */
export function AppShell() {
  return (
    <ShellProvider>
      <ShellBody />
    </ShellProvider>
  );
}

function ShellBody() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const shell = useShell();
  const background = useWallpaper();

  const current = SECTIONS.find((s) => s.path === pathname) ?? SECTIONS[0]!;

  function quickAdd(kind: 'expense' | 'income') {
    // Панель дня принадлежит календарю. С другого раздела сначала уводим
    // туда, иначе кнопка молча не сработала бы.
    if (shell.quickAdd) shell.quickAdd(kind);
    else navigate('/');
  }

  return (
    <div className="shell">
      <nav className="bar" aria-label={tr("Разделы")}>
        <img className="bar__mark" src="/app-icons/master.svg" alt="MasterMoney"/>
        {SECTIONS.map((section) => (
          <NavLink
            key={section.path}
            to={section.path}
            title={section.title}
            aria-label={section.title}
            className={({ isActive }) => `bar__link${isActive ? ' bar__link--active' : ''}`}
            end={section.path === '/'}
          >
            <Icon name={section.icon} />
          </NavLink>
        ))}
        <div className="bar__spacer" />
      </nav>

      <div className="main">
        <header className="header">
          <img className="mm-desktop-brand" src="/app-icons/master-money.svg" alt="MasterMoney"/>
          <h1 className="header__title">{current.title}</h1>

          <div className="header__stats">
            {shell.stats.length === 0 ? (
              <div className="stat">
                <span className="stat__label">{tr("Показатели месяца")}</span>
                <span className="stat__value">—</span>
              </div>
            ) : (
              shell.stats.map((s) => (
                <div key={s.label} className={`stat${s.bad ? ' stat--bad' : ''}`}>
                  <span className="stat__label">{s.label}</span>
                  <span className="stat__value">{s.value}</span>
                </div>
              ))
            )}
          </div>

          {/* Счётчик непроведённых: по нажатию открывается их разбор
              за все дни (ТЗ 16:54). */}
          {shell.drafts > 0 && (
            <button
              type="button"
              className="drafts"
              onClick={() => shell.setDraftsPanelOpen(true)}
              title={tr("Непроведённые операции")}
            >
              <span className="drafts__count">{shell.drafts}</span>
              <span className="drafts__label">{tr("непроведённых")}</span>
            </button>
          )}

          <div className="header__actions">
            <SupportWallet />
            <NavLink to="/mobile/" className="mobile-entry" aria-label={tr("Мобильная версия")} title={tr("Мобильная версия")}>
              <Icon name="phone" />
            </NavLink>
            <button
              type="button"
              className="round round--expense"
              title={tr("Записать расход")}
              onClick={() => quickAdd('expense')}
            >
              −
            </button>
            <button
              type="button"
              className="round round--income"
              title={tr("Записать доход")}
              onClick={() => quickAdd('income')}
            >
              +
            </button>
          </div>
        </header>

        <main className="page wallpaper" style={background}>
          <Outlet />
        </main>
      </div>

      <DraftsPanel
        open={shell.draftsPanelOpen}
        onClose={() => shell.setDraftsPanelOpen(false)}
        onChanged={() => undefined}
      />
    </div>
  );
}
