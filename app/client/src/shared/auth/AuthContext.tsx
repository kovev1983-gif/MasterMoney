import { tr, applyLanguage, useLanguage } from '../i18n/index.ts';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { LoginResponse, User } from '@msave/shared';
import { ApiRequestError, authApi, setSession, setSessionLostHandler } from '../api/client.ts';
import { PinGate } from './DevicePin.tsx';
import { apkVersion, bankCommand, bankSession } from '../banks.ts';

interface SessionValue {
  user: User | null;
  /** Пока идёт восстановление сессии, экраны не рисуем: иначе мигает вход. */
  loading: boolean;
  signIn: (login: string, password: string) => Promise<void>;
  register: (input: {
    login: string;
    email: string;
    name: string;
    password: string;
    passwordRepeat: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  pinEnabled: boolean;
  locked: boolean;
  passwordless: boolean;
  changePin: (next: string | null, current?: string) => Promise<void>;
  setUser: (user: User) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const language = useLanguage();
  useEffect(() => {
    if (apkVersion >= 6) bankCommand('language', language);
  }, [language]);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [pinEnabled, setPinEnabled] = useState(false);
  const [passwordless, setPasswordless] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!loading && !unavailable) bankSession(user?.id ?? null, locked);
  }, [user?.id, locked, loading, unavailable]);

  const acceptSession = useCallback((data: LoginResponse) => {
    if (data.user.settings.language) applyLanguage(data.user.settings.language);
    setSession(data);
    setUser(data.user);
    setPasswordless(!!data.passwordless);
    setPinEnabled(!!data.pinProof);
    setLocked(false);
  }, []);

  const endSession = useCallback((requiresPin: boolean) => {
    setSession(null);
    setUser(null);
    setPinEnabled(requiresPin);
    setLocked(requiresPin);
  }, []);

  // Перезагрузка страницы стирает access-токен из памяти. Кука refresh
  // переживает её, поэтому на старте пробуем поднять сессию заново.
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setUnavailable(false);
    authApi
      .restore()
      .then((data) => {
        if (alive) acceptSession(data);
      })
      .catch((error) => {
        if (!alive) return;
        if (error instanceof ApiRequestError && (error.status === 401 || error.status === 423)) {
          endSession(error.status === 423);
        } else {
          setUnavailable(true);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [acceptSession, endSession, attempt]);

  useEffect(() => {
    if (!unavailable) return;
    const retry = () => setAttempt(n => n + 1);
    window.addEventListener('online', retry);
    const timer = window.setTimeout(retry, 5000);
    return () => {
      window.removeEventListener('online', retry);
      window.clearTimeout(timer);
    };
  }, [unavailable]);

  // Сессию отозвали на сервере — гасим её и здесь, не дожидаясь следующего клика.
  useEffect(() => {
    setSessionLostHandler(endSession);
    return () => setSessionLostHandler(null);
  }, [endSession]);

  useEffect(() => {
    if (!pinEnabled || locked) return;
    function lock() {
      if (!document.hidden) return;
      setSession(null);
      setLocked(true);
    }
    lock();
    document.addEventListener('visibilitychange', lock);
    return () => document.removeEventListener('visibilitychange', lock);
  }, [pinEnabled, locked]);

  const signIn = useCallback(async (login: string, password: string) => {
    acceptSession(await authApi.login(login, password));
  }, [acceptSession]);

  const register = useCallback(async (input: Parameters<typeof authApi.register>[0]) => {
    acceptSession(await authApi.register(input));
  }, [acceptSession]);

  const signOut = useCallback(async () => {
    await authApi.logout();
    endSession(false);
  }, [endSession]);

  const applyPinAction = useCallback(async (action: Promise<LoginResponse>) => {
    try {
      acceptSession(await action);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) endSession(false);
      if (error instanceof ApiRequestError && error.code === 'pin_required') endSession(true);
      throw error;
    }
  }, [acceptSession, endSession]);

  const changePin = useCallback((next: string | null, current?: string) =>
    applyPinAction(authApi.changePin(next, current)), [applyPinAction]);

  const value = useMemo<SessionValue>(
    () => ({ user, loading, signIn, register, signOut, setUser, pinEnabled, locked, passwordless, changePin }),
    [user, loading, signIn, register, signOut, pinEnabled, locked, passwordless, changePin],
  );

  if (unavailable) return <div className="gate">
    <div className="gate__card">
      <h1 className="gate__title">{tr("Нет связи с сервером")}</h1>
      <p role="status">{tr("Восстановим вход, как только появится связь.")}</p>
      <button className="submit" onClick={() => setAttempt(n => n + 1)}>{tr("Повторить")}</button>
    </div>
  </div>;

  return <SessionContext.Provider value={value}>
    {locked && <PinGate unlock={pin => applyPinAction(authApi.unlock(pin))} signOut={signOut} />}
    {/* При сворачивании сохраняем незавершённый ввод расхода за экраном блокировки. */}
    <div key={user?.id} style={{ display: locked ? 'none' : 'contents' }}>{(!locked || user) && children}</div>
  </SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error(tr("useSession вызван вне SessionProvider"));
  return value;
}
