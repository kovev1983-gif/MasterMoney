import { useState } from 'react';
import { useSession } from '../../shared/auth/AuthContext.tsx';
import { meApi } from '../../shared/api/client.ts';

export function ExpenseEntrySettings() {
  const { user, setUser } = useSession();
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const iconsOnly = pending ?? (user?.settings.expenseCategoryIconsOnly === true);

  async function save(next: boolean) {
    setPending(next);
    setError('');
    try {
      const { user: saved } = await meApi.patch({ settings: { expenseCategoryIconsOnly: next } });
      setUser(saved);
    } catch {
      setError('Не удалось сохранить вид категорий. Попробуйте ещё раз.');
    } finally {
      setPending(null);
    }
  }

  return <><fieldset className="expense-choice-options" disabled={pending !== null}>
    <legend>Вид категорий при записи расхода</legend>
    <div className="settings-group">
      {['Значок и название', 'Только значок'].map((label, i) => (
        <label className="settings-row" key={label}>
          <strong>{label}</strong>
          <input type="radio" name="expense-category-display" checked={iconsOnly === (i === 1)}
            onChange={() => void save(i === 1)} />
        </label>
      ))}
    </div>
  </fieldset>{error && <p role="alert">{error}</p>}</>;
}
