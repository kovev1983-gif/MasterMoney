import { tr } from '../../shared/i18n/index.ts';
import { useRef } from 'react';

const url = 'https://yoomoney.ru/fundraise/1M4QD2RR724.261213';

export function SupportWallet({ mobile = false }: { mobile?: boolean }) {
  const title = tr("Поддержать проект · ЮMoney · ₽");
  const fallback = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <a className={mobile ? 'brand-settings' : 'mobile-entry'} href={url}
        aria-label={title} title={title} target="_blank" rel="noopener noreferrer"
        style={{ flexShrink: 0 }} onClick={event => {
          if (!navigator.userAgent.includes('MoneySaveAndroid/')) return;
          // The installed Android WebView blocks external navigation.
          event.preventDefault();
          fallback.current?.showModal();
          field.current?.select();
        }}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M19 8V5a2 2 0 0 0-2.4-2L5 5.5a3 3 0 0 0-2 3V18a3 3 0 0 0 3 3h13a2 2 0 0 0 2-2v-2M3 8h16a2 2 0 0 1 2 2v2"/><path d="M22 12h-5a2.5 2.5 0 0 0 0 5h5z"/><path d="M17.5 14.5h.1"/></svg>
      </a>
      <dialog aria-label={title} ref={fallback} style={{ maxWidth: '90vw', margin: 'auto', padding: 16, border: 0, borderRadius: 16, background: 'var(--surface)', color: 'inherit' }}>
        <strong>{title}</strong>
        <p>{tr("Скопируйте ссылку и откройте сбор в браузере.")}</p>
        <input ref={field} readOnly aria-label={tr("Ссылка на сбор")} value={url} onClick={e => e.currentTarget.select()} style={{ width: '100%' }} />
        <button type="button" className="btn btn--ghost" onClick={async () => {
          try { await navigator.clipboard.writeText(url); fallback.current?.close(); }
          catch { field.current?.select(); }
        }}>{tr("Скопировать")}</button>
        <button type="button" className="btn btn--ghost" onClick={() => fallback.current?.close()}>{tr("Закрыть")}</button>
      </dialog>
    </>
  );
}
