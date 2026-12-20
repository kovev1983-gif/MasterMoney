import { LanguagePicker } from '../shared/i18n/LanguagePicker.tsx';
import { Brand } from '../widgets/AppShell/Brand.tsx';
import { tr } from '../shared/i18n/index.ts';
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../shared/api/client.ts';
import { useSession } from '../shared/auth/AuthContext.tsx';

export function LoginPage() {
  const { user, loading, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = (location.state as { from?: string } | null)?.from ??
    (/\bMoneySaveAndroid\//.test(navigator.userAgent) ? '/mobile/' : '/');

  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [canRegister, setCanRegister] = useState(false);

  useEffect(() => {
    authApi
      .registrationState()
      .then((s) => setCanRegister(s.open))
      .catch(() => setCanRegister(false));
  }, []);

  if (loading) return <div className="boot">{tr("Загружаем…")}</div>;
  if (user) return <Navigate to={destination} replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signIn(login, password);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Не удалось войти"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gate">
      <form className="gate__card" onSubmit={submit}>
        <h1 className="gate__title"><Brand className="mm-logo" /></h1>
        <p className="gate__hint">{tr("Планирование и учёт личных финансов")}</p>
        <LanguagePicker guest />

        {error && <p className="error">{error}</p>}

        <label className="field">
          <span>{tr("Логин")}</span>
          <input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoFocus />
        </label>

        <label className="field">
          <span>{tr("Пароль")}</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>

        <button className="submit" type="submit" disabled={busy}>
          {busy ? tr("Входим…") : tr("Войти")}
        </button>

        {canRegister && (
          <Link className="gate__register" to="/register" state={location.state}>{tr("Зарегистрироваться")}</Link>
        )}
      </form>
    </div>
  );
}
