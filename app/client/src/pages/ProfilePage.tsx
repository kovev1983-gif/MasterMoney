import { LanguagePicker } from '../shared/i18n/LanguagePicker.tsx';
import { tr } from '../shared/i18n/index.ts';
import { useEffect, useState } from 'react';
import type { Gender } from '@msave/shared';
import { meApi } from '../shared/api/client.ts';
import { photosApi } from '../shared/api/money.ts';
import { fileToDataUrl, usePhoto } from '../shared/api/photos.ts';
import { useSession } from '../shared/auth/AuthContext.tsx';
import { Appearance } from './Appearance.tsx';
import { BankSettings } from './mobile/BankSettings.tsx';
import { ExpenseEntrySettings } from '../features/operations/ExpenseEntrySettings.tsx';
import { MobileTabsSettings } from './mobile/MobileTabs.tsx';
import { setSoundEnabled, soundEnabled } from '../shared/sound/sounds.ts';

/**
 * Личный кабинет (ТЗ 35:43, 36:28): фотография владельца, пол, фотография
 * ассистента, смена пароля и состояние ключа нейросети.
 *
 * Пол здесь не украшение: от него зависит, зовут ассистента «Жена» или «Муж»
 * и какой набор фраз он берёт.
 */
export function ProfilePage() {
  const { user, setUser, signOut } = useSession();
  const [ai, setAi] = useState<{ configured: boolean; model: string } | null>(null);
  // Пока ответ сервера не пришёл, считаем вход включённым: мелькнувшая и
  // исчезнувшая кнопка «Выйти» лучше, чем кнопка, которой нет, когда она нужна.
  const [passwordLogin, setPasswordLogin] = useState(true);
  const [sound, setSound] = useState(soundEnabled);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const photo = usePhoto(user?.photoId);
  const assistantPhoto = usePhoto(user?.assistantPhotoId);

  const [passwords, setPasswords] = useState({ current: '', next: '', repeat: '' });

  useEffect(() => {
    void meApi
      .get()
      .then((d) => {
        setAi(d.ai);
        setPasswordLogin(d.auth.passwordLogin);
      })
      .catch(() => setAi(null));
  }, []);

  function flash(text: string) {
    setSaved(text);
    window.setTimeout(() => setSaved(null), 2500);
  }

  async function patch(body: Record<string, unknown>, message: string) {
    setError(null);
    try {
      const { user: next } = await meApi.patch(body);
      setUser(next);
      flash(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось сохранить"));
    }
  }

  async function uploadPhoto(file: File, field: 'photoId' | 'assistantPhotoId') {
    setError(null);
    try {
      const { photoId } = await photosApi.upload(await fileToDataUrl(file));
      await patch({ [field]: photoId }, tr("Фотография сохранена"));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Не удалось загрузить фотографию"));
    }
  }

  const assistantName = user?.gender === 'female' ? tr("Муж") : tr("Жена");

  return (
    <div className="profile">
      {error && <p className="error">{error}</p>}
      {saved && <p className="profile__saved">{saved}</p>}
      <section className="profile__block">
        <h2>{tr('Язык приложения')}</h2>
        <LanguagePicker />
      </section>

      <section className="profile__block">
        <h2>{tr("Кто вы")}</h2>

        <div className="profile__row">
          <label className="profile__photo" title={tr("Загрузить фотографию")}>
            {photo ? <img src={photo} alt="" /> : <span aria-hidden="true">👤</span>}
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadPhoto(file, 'photoId');
              }}
            />
          </label>

          <div className="profile__fields">
            <label className="field">
              <span>{tr("Имя")}</span>
              <input
                defaultValue={user?.name ?? ''}
                onBlur={(e) => {
                  if (e.target.value.trim() && e.target.value !== user?.name) {
                    void patch({ name: e.target.value.trim() }, tr("Имя сохранено"));
                  }
                }}
              />
            </label>

            <label className="field">
              <span>{tr("Почта")}</span>
              <input
                type="email"
                defaultValue={user?.email ?? ''}
                onBlur={(e) => {
                  if (e.target.value.trim() && e.target.value !== user?.email) {
                    void patch({ email: e.target.value.trim() }, tr("Почта сохранена"));
                  }
                }}
              />
            </label>

            <div className="field">
              <span>{tr("Пол")}</span>
              <div className="segmented">
                {(['male', 'female'] as Gender[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={user?.gender === g ? 'segmented__on' : ''}
                    onClick={() => void patch({ gender: g }, tr("Пол сохранён"))}
                  >
                    {g === 'male' ? tr("Мужчина") : tr("Женщина")}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="profile__block">
        <h2>{tr("Ассистент")}</h2>
        <p className="profile__hint">
          {tr("Ассистента зовут «")}{assistantName}{tr("»: имя зеркально вашему полу. Фотографию можно поставить свою — например, жены.")}
        </p>
        <label className="profile__photo" title={tr("Фотография ассистента")}>
          {assistantPhoto ? (
            <img src={assistantPhoto} alt="" />
          ) : (
            <span aria-hidden="true">{user?.gender !== 'female' ? '👩' : '👨'}</span>
          )}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadPhoto(file, 'assistantPhotoId');
            }}
          />
        </label>
        <p className="profile__hint">
          <a className="btn btn--ghost" href="https://master-team-pro.com/#my-model" target="_blank" rel="noopener noreferrer">{tr("Моя модель ↗")}</a> {tr("Настройки личного чата MasterAI. Данные бюджета не передаются.")}<br />
          {tr("Нейросеть:")} {ai === null ? tr("проверяем…") : ai.configured ? tr("ключ задан, модель {0}", ai.model) : tr("ключ не задан")}
        </p>
      </section>

      <section className="profile__block">
        <h2>{tr("Оформление")}</h2><Appearance />
      </section>
      <section className="profile__block"><h2>{tr("Нижняя панель телефона")}</h2><MobileTabsSettings /></section>
      <section className="profile__block"><h2>{tr("Ввод расходов")}</h2><ExpenseEntrySettings /></section>
      <section className="profile__block"><h2>{tr("Банки")}</h2><BankSettings /></section>
      <section className="profile__block">
        <h2>{tr("Звуки")}</h2>
        <label className="report__toggle">
          <input
            type="checkbox"
            checked={sound}
            onChange={(e) => {
              setSound(e.target.checked);
              setSoundEnabled(e.target.checked);
              void patch({ settings: { sounds: e.target.checked } }, tr("Настройка сохранена"));
            }}
          />
          {tr("Звук при проведении и отмене операции")}
        </label>
      </section>

      {!passwordLogin && (
        <section className="profile__block">
          <h2>{tr("Вход")}</h2>
          <p className="profile__hint">
            {tr("Вход по паролю выключен до выката на сервер: программа открывается сразу. Смена пароля и выход вернутся вместе с ним.")}
          </p>
        </section>
      )}

      {passwordLogin && (
        <section className="profile__block">
          <h2>{tr("Смена пароля")}</h2>
          <label className="field">
            <span>{tr("Текущий пароль")}</span>
            <input
              type="password"
              value={passwords.current}
              onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
              autoComplete="current-password"
            />
          </label>
          <label className="field">
            <span>{tr("Новый пароль")}</span>
            <input
              type="password"
              value={passwords.next}
              onChange={(e) => setPasswords({ ...passwords, next: e.target.value })}
              autoComplete="new-password"
            />
          </label>
          <label className="field">
            <span>{tr("Новый пароль ещё раз")}</span>
            <input
              type="password"
              value={passwords.repeat}
              onChange={(e) => setPasswords({ ...passwords, repeat: e.target.value })}
              autoComplete="new-password"
            />
          </label>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!passwords.current || passwords.next.length < 8 || passwords.next !== passwords.repeat}
            onClick={async () => {
              setError(null);
              try {
                await meApi.changePassword(passwords.current, passwords.next, passwords.repeat);
                setPasswords({ current: '', next: '', repeat: '' });
                // Смена пароля отзывает все сессии, включая текущую:
                // человека надо честно отправить на вход, а не оставлять
                // с токеном, который сервер уже не примет.
                await signOut();
              } catch (e) {
                setError(e instanceof Error ? e.message : tr("Не удалось сменить пароль"));
              }
            }}
          >
            {tr("Сменить пароль и войти заново")}
          </button>
        </section>
      )}

      {passwordLogin && (
        <section className="profile__block">
          <button type="button" className="btn btn--ghost" onClick={() => void signOut().catch(() => setError(tr("Не удалось выйти. Проверьте соединение.")))}>
            {tr("Выйти")}
          </button>
        </section>
      )}
    </div>
  );
}
