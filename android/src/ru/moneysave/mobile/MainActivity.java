package ru.moneysave.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.URL;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String USB = "http://127.0.0.1:8082";
    private static final String SITE = ServerAddress.CURRENT;
    private static final int INK = Color.rgb(18, 32, 76);
    private static final int BACKGROUND = Color.rgb(242, 245, 252);
    private SharedPreferences preferences;
    private LinearLayout root;
    private Button updateButton;
    private int versionCode;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean checkingUpdate;
    private String updateVersion;

    boolean english() {
        return "en".equals(preferences.getString("language", "ru"));
    }

    String text(String ru, String en) { return english() ? en : ru; }

    void setLanguage(String language) {
        if (!"en".equals(language) && !"ru".equals(language)) return;
        preferences.edit().putString("language", language).apply();
        if (updateVersion != null) setUpdateLabel();
    }

    private void setUpdateLabel() {
        updateButton.setText(text("Обновить приложение до ", "Update app to ") + updateVersion);
    }
    private final Runnable checkRelease = new Runnable() {
        @Override public void run() {
            if (!checkingUpdate) {
                checkingUpdate = true;
                new Thread(() -> {
                    String newer = availableRelease();
                    mainHandler.post(() -> {
                        checkingUpdate = false;
                        if (isDestroyed() || isFinishing() || newer == null) return;
                        updateVersion = newer;
                        setUpdateLabel();
                        updateButton.setVisibility(View.VISIBLE);
                        updateButton.setOnClickListener(v -> openUpdate(newer));
                    });
                }, "money-save-version").start();
            }
            mainHandler.postDelayed(this, 30 * 60_000L);
        }
    };
    private WebView web;
    private BankChannel banks;
    private ValueCallback<Uri[]> pendingPhoto;
    private static final int PICK_PHOTO = 201;
    private String origin;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        preferences = getSharedPreferences("connection", MODE_PRIVATE);
        getWindow().setStatusBarColor(BACKGROUND);
        getWindow().setNavigationBarColor(BACKGROUND);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
            | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BACKGROUND);
        try {
            versionCode = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
        LinearLayout screen = new LinearLayout(this);
        screen.setOrientation(LinearLayout.VERTICAL);
        // Системные отступы относятся и к кнопке обновления, и к содержимому.
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            screen.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        updateButton = new Button(this);
        updateButton.setAllCaps(false);
        updateButton.setVisibility(View.GONE);
        screen.addView(updateButton);
        screen.addView(root, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(screen);
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        origin = ServerAddress.migrate(preferences.getString("origin", SITE));
        if (origin.isEmpty() || "ru.moneysave.mobile.CONNECTION".equals(getIntent().getAction())) {
            showConnection("");
        } else {
            openBudget(origin, state);
        }
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    private String availableRelease() {
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) new URL(SITE + "/downloads/android.json").openConnection();
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            if (connection.getResponseCode() != 200) return null;
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), "UTF-8"))) {
                StringBuilder body = new StringBuilder();
                char[] buffer = new char[512];
                int n;
                while ((n = reader.read(buffer)) != -1) {
                    if (body.length() + n > 4096) return null;
                    body.append(buffer, 0, n);
                }
                JSONObject release = new JSONObject(body.toString());
                String name = release.getString("versionName");
                return release.getInt("versionCode") > versionCode && name.matches("[0-9]+\\.[0-9]+\\.[0-9]+") ? name : null;
            }
        } catch (Exception ignored) { return null; }
        finally { if (connection != null) connection.disconnect(); }
    }

    private void openUpdate(String version) {
        Uri url = Uri.parse(SITE + "/downloads/MasterMoney-" + version + ".apk");
        try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
        catch (ActivityNotFoundException e) {
            Toast.makeText(this, text("Для загрузки обновления нужен браузер", "A browser is required to download updates."), Toast.LENGTH_LONG).show();
        }
    }

    @Override protected void onResume() {
        super.onResume();
        if (banks != null) banks.refresh();
        mainHandler.post(checkRelease);
    }

    @Override protected void onPause() {
        mainHandler.removeCallbacks(checkRelease);
        if (web != null) persistSession();
        super.onPause();
    }

    // WebView может отложить запись обновлённой сессии до завершения процесса при установке APK.
    // Просим браузер сохранить его хранилище целиком, не извлекая значения HttpOnly.
    static void persistSession() {
        CookieManager cookies = CookieManager.getInstance();
        BankStore.worker.execute(cookies::flush);
    }

    private TextView label(String text, int size, boolean bold) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(INK);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        view.setPadding(0, dp(8), 0, dp(8));
        return view;
    }

    private Button button(String caption, View.OnClickListener action) {
        Button button = new Button(this);
        button.setAllCaps(false);
        button.setText(caption);
        button.setOnClickListener(action);
        return button;
    }

    private void showConnection(String error) {
        clearPage();
        ScrollView scroll = new ScrollView(this);
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(dp(24), dp(24), dp(24), dp(16));
        form.setFocusableInTouchMode(true);
        scroll.addView(form);
        root.addView(scroll);
        TextView brand = label(getString(getApplicationInfo().labelRes), 26, true);
        android.graphics.drawable.Drawable mark = getApplicationInfo().loadIcon(getPackageManager());
        mark.setBounds(0, 0, dp(42), dp(42));
        brand.setCompoundDrawablesRelative(mark, null, null, null);
        brand.setCompoundDrawablePadding(dp(10));
        form.addView(brand);
        form.addView(label(error.isEmpty() ? text("Подключение к бюджету", "Connect to your budget") : error, 17, false));
        EditText address = new EditText(this);
        address.setSingleLine(true);
        address.setId(View.generateViewId());
        address.setHint("https://");
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        if (!USB.equals(origin)) address.setText(origin);
        TextView title = label(text("Адрес сайта", "Website address"), 15, true);
        title.setLabelFor(address.getId());
        form.addView(title);
        form.addView(address);
        form.addView(button(text("Открыть бюджет", "Open budget"), v -> {
            String server = siteOrigin(address.getText().toString().trim());
            if (server == null) address.setError(text("Введите HTTPS-адрес сайта MasterMoney", "Enter the HTTPS address of your MasterMoney website."));
            else openBudget(server, null);
        }));
        form.addView(label(text("Проверка с компьютером", "Test with a computer"), 15, true));
        form.addView(label(text("Подключите телефон кабелем и запустите на компьютере скрипт подключения по USB.", "Connect your phone with a cable and run the USB connection script on your computer."), 15, false));
        form.addView(button(text("Подключиться по USB", "Connect via USB"), v -> openBudget(USB, null)));
    }

    private static String siteOrigin(String value) {
        try {
            URI uri = new URI(value.contains("://") ? value : "https://" + value);
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                || uri.getRawUserInfo() != null || uri.getPort() > 65535 || uri.getPort() == 0) return null;
            return "https://" + uri.getHost().toLowerCase(Locale.ROOT)
                + (uri.getPort() <= 0 || uri.getPort() == 443 ? "" : ":" + uri.getPort());
        } catch (Exception ignored) { return null; }
    }

    private boolean sameOrigin(Uri uri) {
        if (USB.equals(origin)) return "http".equals(uri.getScheme())
            && "127.0.0.1:8082".equals(uri.getEncodedAuthority());
        return "https".equalsIgnoreCase(uri.getScheme()) && origin.equals(siteOrigin(uri.toString()));
    }

    private void openBudget(String server, Bundle state) {
        clearPage();
        if (!server.equals(origin)) BankStore.worker.execute(() -> BankStore.clear(getApplicationContext()));
        origin = server;
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " MoneySaveAndroid/" + versionCode);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingPhoto != null || view != web || view.getUrl() == null || !sameOrigin(Uri.parse(view.getUrl()))) {
                    callback.onReceiveValue(null);
                    return true;
                }
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.setType("image/*");
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pendingPhoto = callback;
                try { startActivityForResult(pick, PICK_PHOTO); }
                catch (ActivityNotFoundException e) {
                    finishPhoto(null);
                    Toast.makeText(MainActivity.this, text("Не удалось открыть выбор фотографии", "Could not open the photo picker."), Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                if (view == web) disconnectBanks();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request.isForMainFrame() && request.hasGesture()
                    && "moneysave://connection".equals(request.getUrl().toString())) {
                    view.post(() -> { if (web == view) showConnection(""); });
                    return true;
                }
                return !sameOrigin(request.getUrl());
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showFailure(view);
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) showFailure(view);
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (web == view && sameOrigin(Uri.parse(url))) {
                    preferences.edit().putString("origin", server).apply();
                    if ((SITE.equals(server) || USB.equals(server)) && url.equals(view.getUrl())) {
                        disconnectBanks();
                        banks = new BankChannel(MainActivity.this,view,server);
                    }
                }
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(-1, -1));
        if (state == null || !server.equals(state.getString("origin")) || web.restoreState(state) == null) {
            web.loadUrl(server + "/mobile/");
        }
    }

    private void showFailure(WebView failed) {
        failed.post(() -> {
            if (web == failed) showConnection(USB.equals(origin)
                ? text("Компьютер недоступен. Проверьте кабель, USB-подключение и запуск MasterMoney.", "Cannot reach your computer. Check the USB connection and make sure MasterMoney is running.")
                : text("Сайт недоступен. Проверьте интернет и адрес сервера.", "Website unavailable. Check your connection and the server address."));
        });
    }

    private void finishPhoto(Uri uri) {
        ValueCallback<Uri[]> callback = pendingPhoto;
        pendingPhoto = null;
        if (callback != null) callback.onReceiveValue(uri == null ? null : new Uri[]{uri});
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_PHOTO) {
            Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            finishPhoto(uri != null && "content".equals(uri.getScheme()) ? uri : null);
        }
    }

    private void disconnectBanks() {
        if (banks != null) banks.close();
        banks = null;
    }

    private void clearPage() {
        disconnectBanks();
        finishPhoto(null);
        root.removeAllViews();
        if (web != null) {
            web.stopLoading();
            web.destroy();
            web = null;
        }
    }

    private void handleBack() {
        if (web != null && web.canGoBack()) web.goBack();
        else finish();
    }

    @Override public void onBackPressed() { handleBack(); }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (web != null) {
            state.putString("origin", origin);
            web.saveState(state);
        }
    }

    @Override protected void onDestroy() {
        clearPage();
        super.onDestroy();
    }
}
