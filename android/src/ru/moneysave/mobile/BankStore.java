package ru.moneysave.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.ZoneId;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Настройки и очередь одного аккаунта на устройстве. Все обращения идут через worker. */
final class BankStore {
    static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final String KEY = "MasterMoney.BankInbox.1";
    private static final long AGE = 30L * 86400_000;
    private final SharedPreferences prefs;
    private final JSONObject data;
    private final JSONObject enabled;
    private final JSONArray pending;
    private final JSONArray seen;

    static boolean exists(Context context) {
        return storage(context).contains("vault");
    }

    private static SharedPreferences storage(Context context) {
        return context.getSharedPreferences("bank-inbox", Context.MODE_PRIVATE);
    }

    static void clear(Context context) {
        storage(context).edit().clear().commit();
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey)store.getKey(KEY,null);
        KeyGenerator generator = KeyGenerator.getInstance("AES","AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    static String hash(String s) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(digest,Base64.NO_WRAP | Base64.URL_SAFE | Base64.NO_PADDING);
    }

    BankStore(Context context) throws Exception {
        prefs = storage(context);
        String saved = prefs.getString("vault",null);
        if (saved == null) {
            data = new JSONObject().put("enabled",new JSONObject()).put("pending",new JSONArray()).put("seen",new JSONArray());
        } else {
            String[] parts = saved.split(":");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0],Base64.NO_WRAP)));
            data = new JSONObject(new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8));
        }
        enabled = data.getJSONObject("enabled");
        pending = data.getJSONArray("pending");
        seen = data.getJSONArray("seen");
        if (prune(pending,100) | prune(seen,400)) save();
    }

    private void save() throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key());
        byte[] bytes = cipher.doFinal(data.toString().getBytes(StandardCharsets.UTF_8));
        String value = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP)+":"+Base64.encodeToString(bytes,Base64.NO_WRAP);
        if (!prefs.edit().putString("vault",value).commit()) throw new IllegalStateException();
    }

    private boolean prune(JSONArray entries,int size) throws JSONException {
        int before = entries.length();
        for (int i=before-1; i>=0; --i) {
            if (entries.getJSONObject(i).getLong("at") < System.currentTimeMillis()-AGE) entries.remove(i);
        }
        while (entries.length()>size) entries.remove(0);
        return before!=entries.length();
    }

    boolean owns(String owner) {
        return owner.equals(data.optString("owner",""));
    }

    boolean accepts(String bank,long posted) {
        return enabled.has(bank) && posted >= enabled.optLong(bank) && posted >= System.currentTimeMillis()-AGE;
    }

    JSONObject status() throws JSONException {
        return new JSONObject().put("enabled",enabled.names()==null?new JSONArray():enabled.names())
            .put("modes",data.optJSONObject("modes")).put("pending",pending);
    }

    void mode(String bank,String mode) throws Exception {
        if (!enabled.has(bank)) return;
        if (!data.has("modes")) data.put("modes",new JSONObject());
        data.getJSONObject("modes").put(bank,mode);
        save();
    }

    void set(String owner,String bank,boolean on) throws Exception {
        if (!owns(owner) && data.has("owner")) return;
        data.put("owner",owner);
        if (on) {
            if (!enabled.has(bank)) enabled.put(bank,System.currentTimeMillis());
        } else {
            enabled.remove(bank);
            if (data.has("modes")) data.getJSONObject("modes").remove(bank);
            for (int i=pending.length()-1; i>=0; --i)
                if (bank.equals(pending.getJSONObject(i).getString("bank"))) pending.remove(i);
        }
        save();
    }

    void remove(String id) throws Exception {
        for (int i=pending.length()-1; i>=0; --i) {
            if (id.equals(pending.getJSONObject(i).getString("id"))) {
                pending.remove(i);
                save();
                return;
            }
        }
    }

    boolean enqueue(BankReceipt receipt,String key,long when,long posted) throws Exception {
        if (!accepts(receipt.bank,posted)) return false;
        String mode=data.has("modes") ? data.getJSONObject("modes").optString(receipt.bank,"both") : "both";
        if (!"both".equals(mode) && !receipt.kind.equals(mode)) return false;
        String id = hash(receipt.bank+"|"+key+"|"+when+"|"+receipt.kind+"|"+receipt.kopeks);
        for (int i=0; i<seen.length(); i++) if (id.equals(seen.getJSONObject(i).getString("id"))) return false;
        String date = Instant.ofEpochMilli(posted).atZone(ZoneId.systemDefault()).toLocalDate().toString();
        seen.put(new JSONObject().put("id",id).put("at",posted));
        pending.put(new JSONObject().put("id",id).put("at",posted).put("date",date)
            .put("bank",receipt.bank).put("kind",receipt.kind).put("amountKopeks",receipt.kopeks)
            .put("merchant",receipt.merchant).put("hint",receipt.hint));
        prune(pending,100);
        prune(seen,400);
        save();
        return true;
    }
}
