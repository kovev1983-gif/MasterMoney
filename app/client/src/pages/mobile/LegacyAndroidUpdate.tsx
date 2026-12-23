import { tr } from '../../shared/i18n/index.ts';
import { useEffect, useState } from 'react';

// В первом APK WebView не передаёт загрузки браузеру. Начиная со второго
// выпуска, кнопку обновления показывает само Android-приложение.
export function LegacyAndroidUpdate() {
  const [version, setVersion] = useState('');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  useEffect(() => {
    const abort = new AbortController();
    async function check() {
      if (document.hidden) return;
      try {
        const res = await fetch('/downloads/android.json', { cache: 'no-store', signal: abort.signal });
        if (!res.ok) return;
        const release = await res.json();
        if (Number.isInteger(release.versionCode) && release.versionCode > 1 &&
          typeof release.versionName === 'string' && /^\d+\.\d+\.\d+$/.test(release.versionName)) {
          setVersion(release.versionName);
        }
      } catch { /* Бюджет работает и без проверки версии. */ }
    }
    void check();
    document.addEventListener('visibilitychange', check);
    return () => { abort.abort(); document.removeEventListener('visibilitychange', check); };
  }, []);
  if (!version) return null;
  const url = 'https://master-money-save.com/downloads/MasterMoney-' + version + '.apk';
  async function update() {
    try { await navigator.clipboard.writeText(url); setCopyState('copied'); }
    catch { setCopyState('manual'); }
  }
  return <aside className="android-release" aria-label={tr("Обновление приложения")}>
    <strong>{tr("Доступна версия")} {version}</strong>
    <button type="button" onClick={update}>{tr("Обновить приложение")}</button>
    {copyState !== 'idle' && <div role="status">
      {copyState === 'copied' ? tr("Ссылка скопирована. Вставьте её в браузере телефона и откройте загруженный APK.")
        : tr("Скопируйте ссылку в браузер телефона и откройте загруженный APK.")}
      <input aria-label={tr("Ссылка на обновление")} value={url} readOnly onFocus={e => e.target.select()} />
    </div>}
  </aside>;
}
