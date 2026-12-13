package ru.moneysave.mobile;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.os.Bundle;
import org.json.JSONArray;

/** Отдельный тестовый пакет без доступа к уведомлениям и без доступа к реальному хранилищу. */
public final class BankStoreTest extends Instrumentation {
    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        start();
    }

    private static void check(boolean ok,String message) {
        if (!ok) throw new AssertionError(message);
    }

    @Override public void onStart() {
        Bundle result=new Bundle();
        try {
            Context ctx=getTargetContext();
            check("ru.moneysave.banktest".equals(ctx.getPackageName()),"QA package required");
            BankStore.clear(ctx);
            String owner=BankStore.hash("test");
            BankStore store=new BankStore(ctx);
            BankReceipt out=BankReceipt.parse("ru.sberbankmobile","Покупка","1 247,50 р. Пятёрочка. Баланс 2450 ₽");
            BankReceipt in=BankReceipt.parse("ru.sberbankmobile","Поступление","500 ₽");
            BankReceipt other=BankReceipt.parse("ru.vtb24.mobilebanking.android","Зарплата","65 000 ₽");
            check(out!=null && in!=null && other!=null,"parser");
            check(!store.accepts("sber",System.currentTimeMillis()),"initially disabled");
            store.set(owner,"sber",true);
            store.mode("sber","expense");
            store=new BankStore(ctx);
            long now=System.currentTimeMillis();
            check(store.owns(owner) && !store.owns("other"),"owner");
            check(!store.accepts("sber",now-86400000L),"prior notification");
            check(!store.enqueue(other,"a",now,now),"disabled bank");
            check(!store.enqueue(in,"b",now,now),"income filtered");
            check(store.enqueue(out,"c",now,now),"expense");
            store=new BankStore(ctx);
            check(!store.enqueue(out,"c",now,now+1000L),"duplicate");
            String blob=ctx.getSharedPreferences("bank-inbox",Context.MODE_PRIVATE).getString("vault","");
            check(blob.length()>40 && !blob.contains("sber") && !blob.contains("Пятёрочка") && !blob.contains("124750"),"vault");
            JSONArray items=store.status().getJSONArray("pending");
            check(items.length()==1 && items.getJSONObject(0).getLong("amountKopeks")==124750,"pending");
            check(!items.toString().contains("Баланс") && !items.toString().contains("2450 ₽"),"no raw");
            store.remove(items.getJSONObject(0).getString("id"));
            store=new BankStore(ctx);
            check(store.status().getJSONArray("pending").length()==0 && !store.enqueue(out,"c",now,now),"seen after removal");
            store.mode("sber","income");
            check(!store.enqueue(out,"d",now,now) && store.enqueue(in,"e",now,now),"income only");
            store.set(owner,"vtb",true);
            now=System.currentTimeMillis();
            check(store.enqueue(other,"f",now,now),"second bank");
            store.set(owner,"sber",false);
            items=new BankStore(ctx).status().getJSONArray("pending");
            check(items.length()==1 && "vtb".equals(items.getJSONObject(0).getString("bank")),"selective removal");
            BankStore.clear(ctx);
            check(!BankStore.exists(ctx),"logout");
            result.putString("result","BANK_STORE_OK");
            finish(Activity.RESULT_OK,result);
        } catch (Throwable failure) {
            result.putString("result",failure.toString());
            finish(Activity.RESULT_CANCELED,result);
        }
    }
}
