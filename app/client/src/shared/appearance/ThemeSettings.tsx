import { useState, type CSSProperties } from 'react';
import type { ColorTheme, ColorMode } from '@msave/shared';
import { useSession } from '../auth/AuthContext.tsx';
import { meApi } from '../api/client.ts';
import { tr, useLanguage } from '../i18n/index.ts';
import { useNightMode, themePreset } from './ThemeAppearance.tsx';
import presets from './presets.json';

export function ThemeSettings() {
  const { user, setUser } = useSession();
  const english = useLanguage() === 'en';
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const selected = themePreset(user?.settings.colorTheme).id;
  const mode = user?.settings.colorMode ?? 'light';
  const night = useNightMode(mode);
  async function choose(id: string, nextMode: ColorMode = mode) {
    if (busy) return;
    setBusy(true); setStatus('');
    try {
      const { user: saved } = await meApi.patch({ settings: {
        colorTheme: id as ColorTheme, colorMode: nextMode,
        ...(id !== selected ? { backgroundColor: null } : {}),
      } });
      setUser(saved); setStatus(tr("Тема сохранена"));
    } catch { setStatus(tr("Не удалось сохранить тему")); }
    finally { setBusy(false); }
  }
  return <fieldset className="theme-settings" disabled={busy}>
    <legend>{tr("Тема интерфейса")}</legend>
    <div className="theme-mode" role="group" aria-label={tr("Тема интерфейса")}>
      {(['light','dark','system'] as const).map(value => <button key={value} type="button"
        aria-pressed={mode === value} onClick={() => void choose(selected, value)}>
        {value === 'light' ? tr("Светлая") : value === 'dark' ? tr("Тёмная") : tr("Как на устройстве")}
      </button>)}
    </div>
    <p className="theme-caption">{tr("Премиальные темы")} · {tr("Палитры MasterGraph")}</p>
    <div className="theme-grid">
      {presets.map(preset => {
        const palette = night ? preset.dark : preset.light;
        return <button type="button" key={preset.id} className="theme-choice"
          aria-pressed={selected === preset.id} onClick={() => void choose(preset.id)}
          style={{ '--theme-paper': palette['--bg'], '--theme-card': palette['--surface'],
            '--theme-gradient': palette['--mm-blue'], '--theme-accent': palette['--mm-lime'],
            '--theme-ink': palette['--text'] } as CSSProperties}>
          <span className="theme-mini" aria-hidden="true"><i /><span><b /><b /><b /></span></span>
          <span className="theme-name">{english ? preset.en : preset.name}<span aria-hidden="true">{selected === preset.id ? '✓' : ''}</span></span>
        </button>;
      })}
    </div>
    {status && <p role="status">{status}</p>}
  </fieldset>;
}
