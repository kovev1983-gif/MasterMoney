import { tr } from '../i18n/index.ts';
import { useEffect, useState } from 'react';
import { getAccessToken } from './client.ts';

/**
 * Показ фотографии, закрытой авторизацией.
 *
 * Адрес нельзя просто подставить в `img src`: сервер требует заголовок
 * Authorization, а тег его не отправляет. Поэтому картинка забирается обычным
 * запросом и показывается через blob.
 *
 * Кэш общий на всё приложение: одно и то же лицо встречается на карточке
 * операции, в списке людей и в шапке, и без кэша каждая из них тянула бы
 * одни и те же байты заново.
 */
const cache = new Map<string, string>();

async function load(photoId: string): Promise<string | null> {
  const cached = cache.get(photoId);
  if (cached) return cached;

  const token = getAccessToken();
  const res = await fetch(`/api/photos/${photoId}`, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) return null;

  const url = URL.createObjectURL(await res.blob());
  cache.set(photoId, url);
  return url;
}

export function usePhoto(photoId: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() =>
    photoId ? (cache.get(photoId) ?? null) : null,
  );

  useEffect(() => {
    if (!photoId) {
      setUrl(null);
      return;
    }
    let alive = true;
    void load(photoId).then((u) => {
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [photoId]);

  return url;
}

/**
 * Файл с диска в строку `data:`.
 *
 * Картинка попутно ужимается до 512 пикселей по большей стороне. Без этого
 * снимок с телефона на восемь мегабайт упирался бы в ограничение сервера,
 * и человек получал бы отказ вместо фотографии.
 */
export function fileToDataUrl(file: File, max = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(tr("Не удалось прочитать файл")));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(tr("Это не картинка")));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error(tr("Браузер не дал холст")));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let data = canvas.toDataURL('image/jpeg', 0.85);
        if (data.length > 540000) data = canvas.toDataURL('image/jpeg', 0.55);
        resolve(data);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
