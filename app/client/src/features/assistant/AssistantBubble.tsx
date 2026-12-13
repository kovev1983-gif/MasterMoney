import { tr, systemText } from '../../shared/i18n/index.ts';
import type { AssistantReaction } from '@msave/shared';
import { useSession } from '../../shared/auth/AuthContext.tsx';
import { usePhoto } from '../../shared/api/photos.ts';

/**
 * Лицо ассистента с фразой (ТЗ 37:45): «быстро возникает лицо жены или мужа,
 * то есть ассистента, который говорит».
 *
 * Фраза приходит с сервера уже с подставленным именем. Фотографию задаёт
 * владелец в личном кабинете; пока её нет, показывается значок.
 */
export function AssistantBubble({
  reaction,
  onClose,
}: {
  reaction: AssistantReaction;
  onClose: () => void;
}) {
  const { user } = useSession();
  const photo = usePhoto(user?.assistantPhotoId);

  return (
    <div className={`bubble bubble--${reaction.tone}`} role="status">
      <div className="bubble__face">
        {photo ? (
          <img src={photo} alt="" className="bubble__photo" />
        ) : (
          <span className="bubble__photo bubble__photo--empty" aria-hidden="true">
            {reaction.name === 'Жена' ? '👩' : '👨'}
          </span>
        )}
      </div>
      <div className="bubble__text">
        <span className="bubble__name">{systemText(reaction.name)}</span>
        <p>{reaction.text}</p>
      </div>
      <button type="button" className="bubble__close" onClick={onClose} aria-label={tr("Закрыть")}>
        ✕
      </button>
    </div>
  );
}
