import { tr } from '../../shared/i18n/index.ts';
import { useState } from 'react';
import { useSession } from '../../shared/auth/AuthContext.tsx';
import { PinField } from '../../shared/auth/DevicePin.tsx';
import { ApiRequestError } from '../../shared/api/client.ts';

export function DeviceSettings() {
  const { pinEnabled, passwordless, changePin, signOut, user } = useSession();
  const [editing, setEditing] = useState(false);
  const [pin, setPin] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function reset() {
    setPin('');
    setRepeat('');
    setError('');
    setEditing(false);
  }

  async function save() {
    if (busy) return;
    if (!pinEnabled && pin !== repeat) {
      setError(tr("PIN-коды не совпадают"));
      setRepeat('');
      return;
    }
    setBusy(true);
    try {
      if (pinEnabled) await changePin(null, pin);
      else await changePin(pin);
      reset();
    } catch (e) {
      setPin('');
      setRepeat('');
      setError(e instanceof ApiRequestError ? e.message : tr("Не удалось сохранить. Проверьте соединение."));
    } finally {
      setBusy(false);
    }
  }

  if (passwordless) return <p>{tr("На этом сервере включён автоматический вход без пароля.")}</p>;

  return <>
    <div className="settings-group">
      <button type="button" role="switch" aria-checked={pinEnabled} aria-label={tr("Запрашивать PIN-код")}
        className="settings-row" disabled={busy} onClick={() => editing ? reset() : setEditing(true)}>
        <strong>{tr("Запрашивать PIN-код")}</strong>
        <span className="pin-switch" aria-hidden="true" />
      </button>
      {editing && <form className="pin-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        <PinField label={pinEnabled ? tr("Текущий PIN-код") : tr("Новый PIN-код из 4 цифр")} value={pin} onChange={setPin} autoFocus />
        {!pinEnabled && <PinField label={tr("Повторите PIN-код")} value={repeat} onChange={setRepeat} />}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="submit" disabled={busy || pin.length !== 4 || (!pinEnabled && repeat.length !== 4)}>
          {pinEnabled ? tr("Отключить PIN-код") : tr("Включить PIN-код")}
        </button>
        <button type="button" className="pin-link" disabled={busy} onClick={reset}>{tr("Отмена")}</button>
      </form>}
    </div>
    <p className="pin-note" role="status">{pinEnabled
      ? tr("На этом устройстве PIN-код нужен при запуске и после сворачивания приложения.")
      : tr("На этом устройстве приложение открывается сразу, без PIN-кода.")}</p>
    {!editing && <>
      <button type="button" className="pin-link" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await signOut(); }
        catch { setError(tr("Не удалось выйти. Проверьте соединение.")); }
        finally { setBusy(false); }
      }}>{tr("Выйти из аккаунта")} {user?.login}</button>
      {error && <p role="alert" className="error">{error}</p>}
    </>}
  </>;
}
