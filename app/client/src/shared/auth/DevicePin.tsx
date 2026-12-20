import { tr } from '../i18n/index.ts';
import { Brand } from '../../widgets/AppShell/Brand.tsx';
import { useState } from 'react';
import { ApiRequestError } from '../api/client.ts';

export function PinField({ label, value, onChange, autoFocus = false }: {
  label: string;
  value: string;
  onChange: (pin: string) => void;
  autoFocus?: boolean;
}) {
  return <label className="field pin-field">
    <span>{label}</span>
    <input type="password" inputMode="numeric" pattern="[0-9]{4}" required maxLength={4}
      autoComplete="off" autoFocus={autoFocus} value={value}
      onChange={event => onChange(event.target.value.replace(/\D/g, ''))} />
  </label>;
}

export function PinGate({ unlock, signOut }: {
  unlock: (pin: string) => Promise<void>;
  signOut: () => Promise<void>;
}) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setPin('');
      setError(e instanceof ApiRequestError ? e.message : tr("Проверьте соединение и повторите попытку."));
    } finally {
      setBusy(false);
    }
  }

  return <main className="gate">
    <form className="gate__card pin-gate" onSubmit={event => {
      event.preventDefault();
      void submit(() => unlock(pin));
    }}>
      <h1 className="gate__title"><Brand className="mm-logo" /></h1>
      <PinField label={tr("Введите PIN-код")} value={pin} onChange={setPin} autoFocus />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="submit" disabled={busy || pin.length !== 4}>{tr("Открыть")}</button>
      <button className="pin-link" type="button" disabled={busy} onClick={() => void submit(signOut)}>
        {tr("Войти по паролю")}
      </button>
    </form>
  </main>;
}
