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

  if (loading) return <div className="boot">Загружаем…</div>;
  if (user) return <Navigate to={destination} replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signIn(login, password);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gate">
      <form className="gate__card" onSubmit={submit}>
        <h1 className="gate__title"><img className="mm-logo" src="/app-icons/master-money.svg" alt="MasterMoney"/></h1>
        <p className="gate__hint">Планирование и учёт личных финансов</p>

        {error && <p className="error">{error}</p>}

        <label className="field">
          <span>Логин</span>
          <input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoFocus />
        </label>

        <label className="field">
          <span>Пароль</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>

        <button className="submit" type="submit" disabled={busy}>
          {busy ? 'Входим…' : 'Войти'}
        </button>

        {canRegister && (
          <Link className="gate__register" to="/register" state={location.state}>Зарегистрироваться</Link>
        )}
      </form>
    </div>
  );
}
