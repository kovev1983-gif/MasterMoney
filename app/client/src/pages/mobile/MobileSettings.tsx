import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { aiApi } from '../../shared/api/money.ts';
import { Icon, type IconName } from '../../widgets/AppShell/Icon.tsx';
import { ClassifierPage } from '../ClassifierPage.tsx';
import { MobileTabsSettings } from './MobileTabs.tsx';
import { Appearance } from '../Appearance.tsx';
import { ExpenseEntrySettings } from '../../features/operations/ExpenseEntrySettings.tsx';
import { DeviceSettings } from './DeviceSettings.tsx';
import { BankSettings } from './BankSettings.tsx';

const sections = [
  { id: 'security', label: 'Вход в приложение', icon: 'lock' },
  { id: 'entry', label: 'Ввод расходов', icon: 'add' },
  { id: 'banks', label: 'Банки', icon: 'bank' },
  { id: 'persons', label: 'Люди', icon: 'profile' },
  { id: 'expense', label: 'Категории расходов', icon: 'classifier' },
  { id: 'income', label: 'Категории доходов', icon: 'classifier' },
  { id: 'sources', label: 'Источники дохода', icon: 'budget' },
  { id: 'model', label: 'Модель DeepSeek', icon: 'assistant' },
  { id: 'tabs', label: 'Нижняя панель', icon: 'ledger' },
  { id: 'appearance', label: 'Фон приложения', icon: 'settings' },
] as const;

export function MobileSettings() {
  const [params] = useSearchParams();
  const current = sections.find(item => item.id === params.get('section'));
  if (current) return <div className="mobile-settings">
    <Link className="settings-back" to="/mobile/settings">← Все настройки</Link>
    <h2>{current.label}</h2>
    {current.id === 'banks' ? <BankSettings /> : current.id === 'security' ? <DeviceSettings /> : current.id === 'entry' ? <ExpenseEntrySettings /> : current.id === 'model' ? <ModelSettings /> : current.id === 'tabs' ? <MobileTabsSettings /> : current.id === 'appearance' ? <Appearance /> :
      <ClassifierPage key={current.id} initialTab={current.id} singleSection />}
  </div>;
  function row(id: string, label: string, icon: IconName) {
    return <Link className="settings-row" key={id} to={'/mobile/settings?section=' + id}>
      <span className="settings-icon"><Icon name={icon} /></span><strong>{label}</strong><span aria-hidden="true">›</span>
    </Link>;
  }
  const groups = [{title:'Безопасность',ids:['security']},{title:'Операции',ids:['entry','banks']},{title:'Справочники',ids:['persons','expense','income','sources']},
    {title:'Искусственный интеллект',ids:['model']},{title:'Оформление',ids:['appearance','tabs']}];
  return <div className="mobile-settings">{groups.map(({title,ids}) =>
    <section key={title}><h2 className="settings-caption">{title}</h2><div className="settings-group">
      {sections.filter(s => ids.includes(s.id)).map(s => row(s.id, s.label, s.icon))}
    </div></section>)}</div>;
}

function ModelSettings() {
  const [config, setConfig] = useState<Awaited<ReturnType<typeof aiApi.status>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { aiApi.status().then(setConfig).catch(() => setError('Не удалось загрузить модели')); }, []);
  async function select(model: string) {
    if (!config || busy) return;
    setBusy(true); setError('');
    try { const saved = await aiApi.setModel(model); setConfig({ ...config, model: saved.model }); }
    catch { setError('Не удалось сохранить модель'); }
    finally { setBusy(false); }
  }
  return <><a className="settings-row" href="https://master-team-pro.com/#my-model" target="_blank" rel="noopener noreferrer"><strong>Моя модель · MasterAI</strong><span aria-hidden="true">↗</span></a>
  <div className="settings-group" role="group" aria-label="Модель для чата">
    {config?.models.map(model => <button key={model} type="button" className="settings-row" aria-pressed={model === config.model}
      disabled={busy} onClick={() => void select(model)}><strong>{model}</strong><span aria-hidden="true">{model === config.model ? '✓' : '○'}</span></button>)}
  </div>{!config && !error && <p>Загрузка…</p>}{error && <p role="alert">{error}</p>}</>;
}
