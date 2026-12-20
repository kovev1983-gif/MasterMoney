import { LanguagePicker } from '../shared/i18n/LanguagePicker.tsx';
import { Brand } from '../widgets/AppShell/Brand.tsx';
import { tr } from '../shared/i18n/index.ts';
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

  if (loading || open === null) return <div className="boot">{tr("Загружаем…")}</div>;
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
      setError(err instanceof Error ? err.message : tr("Не удалось зарегистрироваться"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gate">
      <form className="gate__card" onSubmit={submit}>
        <Brand className="mm-logo" />
        <h1 className="gate__title">{tr("Регистрация")}</h1>
        <p className="gate__hint">{tr("Создайте личный бюджет для телефона и компьютера.")}</p>
        <LanguagePicker guest />

        {error && <p className="error">{error}</p>}

        <label className="field">
          <span>{tr("Логин")}</span>
          <input value={form.login} onChange={set('login')} autoComplete="username" autoFocus />
        </label>

        <label className="field">
          <span>{tr("Как к вам обращаться")}</span>
          <input value={form.name} onChange={set('name')} autoComplete="name" />
        </label>

        <label className="field">
          <span>{tr("Почта")}</span>
          <input type="email" value={form.email} onChange={set('email')} autoComplete="email" />
        </label>

        <label className="field">
          <span>{tr("Пароль")}</span>
          <input
            type="password"
            value={form.password}
            onChange={set('password')}
            autoComplete="new-password"
          />
        </label>

        <label className="field">
          <span>{tr("Пароль ещё раз")}</span>
          <input
            type="password"
            value={form.passwordRepeat}
            onChange={set('passwordRepeat')}
            autoComplete="new-password"
          />
        </label>

        <button className="submit" type="submit" disabled={busy}>
          {busy ? tr("Создаём аккаунт…") : tr("Зарегистрироваться")}
        </button>

        <p className="gate__switch">
          {tr("Уже есть учётная запись?")} <Link to="/login" state={location.state}>{tr("Войти")}</Link>
        </p>
      </form>
    </div>
  );
}
