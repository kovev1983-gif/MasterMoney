import { useEffect, useState } from 'react';
import type { ColorMode } from '@msave/shared';
import { useSession } from '../auth/AuthContext.tsx';
import presets from './presets.json';

export function themePreset(id: string | undefined) {
  return presets.find(p => p.id === id) ?? presets[0]!;
}

export function useNightMode(mode: ColorMode = 'light') {
  const [systemNight, setSystemNight] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const changed = () => setSystemNight(media.matches);
    changed();
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  return mode === 'dark' || (mode === 'system' && systemNight);
}

export function ThemeAppearance() {
  const { user } = useSession();
  const preset = themePreset(user?.settings.colorTheme);
  const night = useNightMode(user?.settings.colorMode);
  useEffect(() => {
    const root = document.documentElement;
    const palette = night ? preset.dark : preset.light;
    for (const [key, value] of Object.entries(palette)) root.style.setProperty(key, value);
    root.style.colorScheme = night ? 'dark' : 'light';
    root.dataset.mmTheme = preset.id;
    root.dataset.mmMode = night ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette['--bg']);
  }, [preset, night]);
  return null;
}
