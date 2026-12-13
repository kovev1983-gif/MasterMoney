import { tr } from '../../shared/i18n/index.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { meApi } from '../../shared/api/client.ts';
import { useSession } from '../../shared/auth/AuthContext.tsx';
import { Icon } from '../../widgets/AppShell/Icon.tsx';

export const mobileTabs = [
  {id:'entry', path:'/mobile/', get label() { return tr("Запись"); }, icon:'add'},
  {id:'expenses', path:'/mobile/expenses', get label() { return tr("Реестр"); }, icon:'ledger'},
  {id:'dashboard', path:'/mobile/dashboard', get label() { return tr("Дашборд"); }, icon:'report'},
  {id:'budgets', path:'/mobile/budgets', get label() { return tr("Бюджет"); }, icon:'budget'},
  {id:'ask', path:'/mobile/ask', get label() { return tr("Спросить"); }, icon:'assistant'},
] as const;

export function MobileTabsSettings() {
  const {user,setUser} = useSession();
  const [pending,setPending] = useState<string[]|null>(null);
  const hidden = pending ?? user?.settings.hiddenMobileTabs ?? [];
  const [error,setError] = useState('');
  async function toggle(id:string) {
    if (pending) return;
    const next = hidden.includes(id) ? hidden.filter(t => t !== id) : [...hidden,id];
    setPending(next); setError('');
    try {
      setUser((await meApi.patch({settings:{hiddenMobileTabs:next}})).user);
    } catch { setError(tr("Не удалось сохранить нижнюю панель")); }
    finally { setPending(null); }
  }
  return <><div className="settings-group">{mobileTabs.map(tab => <div className="settings-row" key={tab.id}>
    <Link to={tab.path} className="tab-settings-link"><Icon name={tab.icon}/>{tab.label}</Link>
    <input type="checkbox" role="switch" className="tab-switch" aria-label={tab.label} checked={!hidden.includes(tab.id)}
      disabled={pending !== null} onChange={() => void toggle(tab.id)} />
  </div>)}</div>{error && <p role="alert">{error}</p>}</>;
}
