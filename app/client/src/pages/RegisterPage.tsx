import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../shared/api/client.ts';
import { useSession } from '../shared/auth/AuthContext.tsx';

export function RegisterPage() {
  const { user, loading, register } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = (location.state as { from?: string } | null)?.from ??
    (/\bMoneySaveAndroid\//.test(navigator.userAgent) ? '/mobile/' : '/');

  const [form, setForm] = useState({
    login: '',
    email: '',
    name: '',
    password: '',
    passwordRepeat: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<boolean | null>(null);

  useEffect(() => {
    authApi
      .registrationState()
      .then((s) => setOpen(s.open))
      .catch(() => setOpen(false));
  }, []);

  if (loading || open === null) return <div className="boot">Загружаем…</div>;
  if (user) return <Navigate to={destination} replace />;
  if (!open) return <Navigate to="/login" replace state={location.state} />;

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await register(form);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось зарегистрироваться');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gate">
      <form className="gate__card" onSubmit={submit}>
        <img className="mm-logo" src="/app-icons/master-money.svg" alt="MasterMoney"/>
        <h1 className="gate__title">Регистрация</h1>
        <p className="gate__hint">Создайте личный бюджет для телефона и компьютера.</p>

        {error && <p className="error">{error}</p>}

        <label className="field">
          <span>Логин</span>
          <input value={form.login} onChange={set('login')} autoComplete="username" autoFocus />
        </label>

        <label className="field">
          <span>Как к вам обращаться</span>
          <input value={form.name} onChange={set('name')} autoComplete="name" />
        </label>

        <label className="field">
          <span>Почта</span>
          <input type="email" value={form.email} onChange={set('email')} autoComplete="email" />
        </label>

        <label className="field">
          <span>Пароль</span>
          <input
            type="password"
            value={form.password}
            onChange={set('password')}
            autoComplete="new-password"
          />
        </label>

        <label className="field">
          <span>Пароль ещё раз</span>
          <input
            type="password"
            value={form.passwordRepeat}
            onChange={set('passwordRepeat')}
            autoComplete="new-password"
          />
        </label>

        <button className="submit" type="submit" disabled={busy}>
          {busy ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
        </button>

        <p className="gate__switch">
          Уже есть учётная запись? <Link to="/login" state={location.state}>Войти</Link>
        </p>
      </form>
    </div>
  );
}
