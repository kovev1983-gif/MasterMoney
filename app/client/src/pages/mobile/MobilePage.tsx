import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, useParams } from 'react-router-dom';
import { today } from '../../shared/api/money.ts';
import { Icon } from '../../widgets/AppShell/Icon.tsx';
import { ExpenseEntry } from './ExpenseEntry.tsx';
import { MobileDashboard } from './MobileDashboard.tsx';
import { AssistantPage } from '../AssistantPage.tsx';
import { BudgetsPage } from '../BudgetsPage.tsx';
import { MobileSettings } from './MobileSettings.tsx';
import { ExpenseRegister } from '../ExpenseRegister.tsx';
import { useSession } from '../../shared/auth/AuthContext.tsx';
import { useBanks } from '../../shared/banks.ts';
import { useWallpaper } from '../Appearance.tsx';
import { mobileTabs } from './MobileTabs.tsx';
import type { Operation } from '@msave/shared';
import { installedThisVisit, requestShortcut } from './installShortcut.ts';
import './mobile.css';

export function MobilePage() {
  const { screen } = useParams();
  const dashboard = screen === 'dashboard';
  const titles: Record<string, string> = { dashboard: 'Дашборд', ask: 'Спросить', settings: 'Настройки', budgets: 'Лимиты и цели', expenses:'Реестр расходов' };
  const {user, locked} = useSession();
  const bankCount = useBanks()?.pending.length ?? 0;
  const tabs = mobileTabs.filter(t => !user?.settings.hiddenMobileTabs?.includes(t.id));
  const background = useWallpaper();
  const androidApp = /\bMoneySaveAndroid\/\d+/.test(navigator.userAgent);
  const [date, setDate] = useState(today);
  const [revision, setRevision] = useState(0);
  const [corrected,setCorrected] = useState<Operation|null>(null);
  const [installHelp, setInstallHelp] = useState(false);
  const [installed, setInstalled] = useState(installedThisVisit);
  const [prompting, setPrompting] = useState(false);

  useEffect(() => {
    const onInstalled = () => {
      setInstalled(true);
      setInstallHelp(false);
    };
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, []);

  async function addShortcut() {
    if (installHelp) {
      setInstallHelp(false);
      return;
    }
    setPrompting(true);
    const result = await requestShortcut();
    setInstallHelp(result === 'manual');
    if (result === 'accepted') setInstalled(true);
    setPrompting(false);
  }

  useEffect(() => {
    if (locked) return;
    function refresh() {
      if (document.visibilityState !== 'visible') return;
      setDate(today());
      setRevision(n => n + 1);
    }
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(refresh, midnight.getTime() - Date.now() + 50);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [date, locked]);

  if (screen && !Object.hasOwn(titles, screen)) return <Navigate to="/mobile/" replace />;
  return (
    <div style={background} className={'pocket wallpaper' + (screen === 'ask' ? ' pocket-chat' : '')}>
      <header className="pocket-brand">
        <img className="pocket-wordmark" src="/app-icons/master-money.svg" alt="MasterMoney"/>
        <NavLink className="brand-settings" to="/mobile/settings" aria-label="Настройки" title="Настройки"><Icon name="settings" /></NavLink>
        {!androidApp && !installed && <button type="button" className="pocket-install" aria-expanded={installHelp}
          aria-label="На экран Домой" title="На экран Домой" disabled={prompting} onClick={addShortcut}><Icon name="phone" /><span>На экран Домой</span></button>}
      </header>
      {installHelp && <aside className="pocket-help">
        <strong>Добавить ярлык</strong>
        {dashboard && <p>Чтобы ярлык открывал форму расхода, сначала перейдите на <Link to="/mobile/">экран записи</Link>.</p>}
        <p>На iPhone нажмите в Safari «Поделиться» → «На экран Домой», выберите «Открыть как веб-приложение» и нажмите «Добавить».</p>
        <p>На Android откройте меню Chrome → «Добавить на главный экран».</p>
      </aside>}
      <main className="pocket-content" aria-label={screen ? titles[screen] : 'Запись'}>
        {screen === 'settings' && <h1 className="pocket-settings-title">Настройки</h1>}
        <div hidden={!!screen}>
          {bankCount > 0 && <Link className="bank-link" to="/mobile/settings?section=banks">
            <Icon name="bank"/> Операции на проверку <b>{bankCount}</b><span aria-hidden="true">›</span>
          </Link>}
          <ExpenseEntry today={date} active={!screen} corrected={corrected} revision={revision} onSaved={() => setRevision(n => n + 1)} />
        </div>
        {dashboard && <MobileDashboard date={date} revision={revision} />}
        {screen === 'settings' && <MobileSettings />}
        {screen === 'expenses' && <ExpenseRegister onSaved={op => {setCorrected(op);setRevision(n => n + 1);}} />}
        {screen === 'budgets' && <BudgetsPage mobile />}
        {screen === 'ask' && <AssistantPage mobile />}
      </main>
      {tabs.length > 0 && <nav className="pocket-nav" aria-label="Мобильные разделы" style={{gridTemplateColumns:'repeat('+tabs.length+', minmax(0,1fr))'}}>
        {tabs.map(t => <NavLink key={t.id} to={t.path} end><Icon name={t.icon} />{t.label}</NavLink>)}
      </nav>}
    </div>
  );
}
