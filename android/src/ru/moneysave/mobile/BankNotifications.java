package ru.moneysave.mobile;

import android.app.Notification;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/** Новые уведомления выбранных банков. История, СМС и действия уведомлений не запрашиваются. */
public final class BankNotifications extends NotificationListenerService {
    static volatile boolean connected;
    static volatile Runnable changed;

    private static void refresh() {
        Runnable callback = changed;
        if (callback != null) callback.run();
    }

    @Override public void onListenerConnected() {
        connected = true;
        refresh();
    }

    @Override public void onListenerDisconnected() {
        connected = false;
        refresh();
    }

    @Override public void onNotificationPosted(StatusBarNotification item) {
        if (item == null || !connected) return;
        final String bank = BankReceipt.source(item.getPackageName());
        if (bank == null || !BankStore.exists(this)) return;
        BankStore.worker.execute(() -> {
            try {
                BankStore store = new BankStore(this);
                if (!connected || !store.accepts(bank,item.getPostTime())) return;
                Notification n = item.getNotification();
                if (n == null || n.extras == null || (n.flags & (Notification.FLAG_GROUP_SUMMARY | Notification.FLAG_ONGOING_EVENT)) != 0) return;
                CharSequence title = n.extras.getCharSequence(Notification.EXTRA_TITLE,"");
                CharSequence text = n.extras.getCharSequence(Notification.EXTRA_TEXT,"");
                CharSequence big = n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT,"");
                if (big.length() > text.length()) text = big;
                if (title.length()+text.length()>1200) return;
                BankReceipt receipt = BankReceipt.parse(item.getPackageName(),title.toString(),text.toString());
                if (receipt != null && store.enqueue(receipt,item.getKey(),n.when>0 ? n.when : item.getPostTime(),item.getPostTime())) refresh();
            } catch (Exception ignored) {
                // Не записываем в журнал ни уведомление, ни текст ошибки, который может содержать данные банка.
            }
        });
    }
}
