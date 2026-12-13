import { useState } from 'react';
import { useSession } from '../auth/AuthContext.tsx';
import { meApi } from '../api/client.ts';
import { applyLanguage, tr, useLanguage, type Language } from './index.ts';
import './language.css';

export function LanguagePicker({ guest = false }: { guest?: boolean }) {
  const { user, setUser } = useSession();
  const language = useLanguage();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function choose(next: Language) {
    if (saving || (next === language && (guest || user?.settings.language === next))) return;
    if (guest) { applyLanguage(next); return; }
    if (!user) return;
    setFailed(false);
    setSaving(true);
    try {
      const saved = await meApi.patch({ settings: { language: next } });
      if (saved.user.id !== user.id || saved.user.settings.language !== next) throw new Error();
      setUser(saved.user);
      applyLanguage(next);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return <div className={guest ? 'mm-language is-guest' : 'mm-language'}>
    <div role="group" aria-label={tr('Язык приложения')} aria-busy={saving}>
      {(['ru','en'] as const).map(code =>
        <button key={code} lang={code} type="button" aria-pressed={language === code}
          disabled={saving} onClick={() => void choose(code)}>
          {code === 'ru' ? 'Русский' : 'English'}
        </button>)}
    </div>
    {failed && <p role="alert">{tr('Не удалось сохранить язык. Попробуйте ещё раз.')}</p>}
  </div>;
}
