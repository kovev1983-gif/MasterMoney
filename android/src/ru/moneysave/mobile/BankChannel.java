package ru.moneysave.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import org.json.JSONObject;

/** Канал только для главного документа проверенного адреса MasterMoney. */
final class BankChannel {
    private final Activity activity;
    private final WebMessagePort port;
    private final String origin;
    private final Runnable listener = () -> refresh();
    private String user; // Меняется только в основном потоке.
    private volatile boolean closed;
    private AlertDialog dialog;

    BankChannel(Activity activity, WebView web, String origin) {
        this.activity = activity;
        this.origin = origin;
        WebMessagePort[] ports = web.createWebMessageChannel();
        port = ports[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort from, WebMessage message) {
                if (closed || message.getData()==null || message.getData().length()>512) return;
                try { receive(new JSONObject(message.getData())); } catch (Exception ignored) { /* неизвестное сообщение */ }
            }
        });
        BankNotifications.changed = listener;
        web.postWebMessage(new WebMessage("mastermoney.banks.v1",new WebMessagePort[]{ports[1]}),Uri.parse(origin));
    }

    void close() {
        closed = true;
        if (dialog!=null) dialog.dismiss();
        if (BankNotifications.changed==listener) BankNotifications.changed=null;
        port.close();
    }

    private boolean granted() {
        if (Build.VERSION.SDK_INT<27) return BankNotifications.connected;
        return activity.getSystemService(NotificationManager.class)
            .isNotificationListenerAccessGranted(new ComponentName(activity,BankNotifications.class));
    }

    private void access() {
        if (Build.VERSION.SDK_INT>=30) {
            try {
                activity.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                        new ComponentName(activity,BankNotifications.class).flattenToString()));
                return;
            } catch (ActivityNotFoundException | SecurityException ignored) { /* общие настройки */ }
        }
        try { activity.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); }
        catch (ActivityNotFoundException | SecurityException e) { send(user,"{\"error\":\"settings\"}"); }
    }

    private String name(String id) {
        switch (id) {
            case "sber": return "СберБанк";
            case "tbank": return "Т-Банк";
            case "alfa": return "Альфа-Банк";
            case "vtb": return "ВТБ";
            default: return null;
        }
    }

    private void receive(JSONObject message) {
        String action=message.optString("action");
        String id=message.optString("id");
        switch (action) {
            case "lock":
            case "logout":
                MainActivity.persistSession();
                user=null;
                if (dialog!=null) dialog.dismiss();
                if ("logout".equals(action)) BankStore.worker.execute(() -> BankStore.clear(activity));
                return;
            case "bind":
                if (!id.matches("[a-zA-Z0-9_-]{1,80}")) return;
                MainActivity.persistSession();
                user=id;
                apply("bind","");
                return;
        }
        if (user==null) return;
        switch (action) {
            case "status": refresh(); break;
            case "access": access(); break;
            case "enable":
                if (name(id)==null || !granted() || activity.isFinishing()) { refresh(); break; }
                if (dialog!=null && dialog.isShowing()) return;
                final String requestedBy=user;
                dialog = new AlertDialog.Builder(activity)
                    .setTitle("Включить «"+name(id)+"»?")
                    .setMessage("MasterMoney будет распознавать новые уведомления этого банка. Сумма, время и описание операции останутся на телефоне до вашей проверки. В бюджет попадут только подтверждённые записи.")
                    .setPositiveButton("Включить",(d,b) -> {
                        if (!closed && requestedBy.equals(user) && granted()) apply("enable",id);
                    }).setNegativeButton("Отмена",(d,b) -> refresh()).setOnCancelListener(d -> refresh()).show();
                break;
            case "disable": if (name(id)!=null) apply(action,id); break;
            case "income":
            case "expense":
            case "both": if (name(id)!=null) apply(action,id); break;
            case "remove": if (id.matches("[a-zA-Z0-9_-]{43}")) apply(action,id); break;
            case "reset":
                BankStore.worker.execute(() -> BankStore.clear(activity));
                refresh();
                break;
        }
    }

    void refresh() {
        activity.runOnUiThread(() -> {
            if (!closed && user!=null) apply("status","");
        });
    }

    private void send(String account,String payload) {
        activity.runOnUiThread(() -> {
            if (!closed && account!=null && account.equals(user)) port.postMessage(new WebMessage(payload));
        });
    }

    private void apply(String action,String id) {
        String account=user;
        BankStore.worker.execute(() -> {
            try {
                String owner=BankStore.hash(origin+"|"+account);
                BankStore store=new BankStore(activity);
                if (!store.owns(owner) && BankStore.exists(activity)) {
                    if (!"bind".equals(action)) return;
                    BankStore.clear(activity);
                    store=new BankStore(activity);
                }
                if ("enable".equals(action) && granted()) store.set(owner,id,true);
                if ("disable".equals(action)) store.set(owner,id,false);
                if ("both".equals(action) || "income".equals(action) || "expense".equals(action)) store.mode(id,action);
                if ("remove".equals(action)) store.remove(id);
                send(account,store.status().put("granted",granted())
                    .put("connected",BankNotifications.connected).put("account",account).toString());
            } catch (Exception e) {
                send(account,"{\"error\":\"storage\"}");
            }
        });
    }
}
