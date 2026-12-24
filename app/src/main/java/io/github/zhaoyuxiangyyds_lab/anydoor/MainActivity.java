package io.github.zhaoyuxiangyyds_lab.anydoor;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String TAG = "AnyDoor";
    private WebView web;
    private JsBridge bridge;
    private int insetTopPx;
    private int insetBottomPx;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyWindowStyle();
        beginInitialization();
    }

    private void beginInitialization() {
        boolean night = isNight();
        float d = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(night ? 0xFF15161C : 0xFFF4F5F8);
        int pad = (int) (32 * d);
        box.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("任意门");
        title.setTextSize(22);
        title.setTextColor(night ? 0xFFF1F2F6 : 0xFF1B1D23);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView loading = new TextView(this);
        loading.setText("正在加载设置；升级时会迁移收藏，请在提示时授予 Root…");
        loading.setTextSize(13.5f);
        loading.setTextColor(night ? 0xFF9AA0AE : 0xFF6B7280);
        loading.setGravity(Gravity.CENTER);
        loading.setPadding(0, (int) (10 * d), 0, 0);
        box.addView(loading);

        setContentView(box);
        new Thread(() -> {
            try {
                LegacyPrefsMigration.migrate(this);
                Config.ensureDefaults(this);
                if (!SpoofService.isRunning()) Config.commit(Config.config(this).edit().putBoolean(Keys.STARTED, false));
                if (!Config.pushToSystem(this)) Config.mirror();
                runOnUiThread(() -> { if (!isFinishing() && !isDestroyed()) initializeUi(); });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    new android.app.AlertDialog.Builder(this).setTitle("设置迁移未完成")
                            .setMessage(e.getMessage()).setPositiveButton("重试", (d1, w) -> beginInitialization())
                            .setNegativeButton("退出", (d1, w) -> finish()).setCancelable(false).show();
                });
            }
        }, "anydoor-init").start();
    }

    private void initializeUi() {
        applyWindowStyle();
        web = new WebView(this);
        setContentView(web);
        web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                    insetTopPx = bars.top;
                    insetBottomPx = bars.bottom;
                } else {
                    insetTopPx = insets.getSystemWindowInsetTop();
                    insetBottomPx = insets.getSystemWindowInsetBottom();
                }
                pushInsetsToWeb();
                return insets;
            }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setTextZoom(100);
        boolean debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debuggable);
        web.setBackgroundColor(isNight() ? 0xFF15161C : 0xFFF4F5F8);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        bridge = new JsBridge(this, web);
        web.addJavascriptInterface(bridge, "Native");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.d(TAG, "js: " + m.message() + " @" + m.lineNumber());
                bridge.log("JS " + m.messageLevel() + ": " + m.message() + " (" + m.lineNumber() + ")");
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pushInsetsToWeb();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Throwable ignored) {
                }
                return true;
            }
        });
        web.loadUrl("file:///android_asset/web/index.html");
        web.requestApplyInsets();
        requestPerms();
    }

    private void pushInsetsToWeb() {
        if (web == null) return;
        float d = Math.max(1f, getResources().getDisplayMetrics().density);
        float topDp = insetTopPx / d;
        float botDp = insetBottomPx / d;
        String js = String.format(java.util.Locale.US,
                "document.documentElement.style.setProperty('--sat','%.1fpx');"
                        + "document.documentElement.style.setProperty('--sab','%.1fpx');",
                topDp, botDp);
        web.post(() -> {
            if (web != null) web.evaluateJavascript(js, null);
        });
    }

    private void applyWindowStyle() {
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        boolean night = isNight();
        // Full edge-to-edge: both top status bar and bottom gesture pill ("小白条") are transparent.
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) {
            w.setNavigationBarContrastEnforced(false);
            w.setStatusBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        View d = w.getDecorView();
        int f = d.getSystemUiVisibility()
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        if (!night) {
            f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) f |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        } else {
            f &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) f &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        d.setSystemUiVisibility(f);
    }

    boolean isNight() {
        String t = Config.app(this).getString(Keys.THEME, "auto");
        if ("dark".equals(t)) return true;
        if ("light".equals(t)) return false;
        int m = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return m == Configuration.UI_MODE_NIGHT_YES;
    }

    void onThemeChanged() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                applyWindowStyle();
                if (web != null) web.setBackgroundColor(isNight() ? 0xFF15161C : 0xFFF4F5F8);
            }
        });
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyWindowStyle();
        if (web != null) {
            boolean night = isNight();
            web.setBackgroundColor(night ? 0xFF15161C : 0xFFF4F5F8);
            web.evaluateJavascript("window.onNativeThemeChange && window.onNativeThemeChange(" + night + ")", null);
            web.requestApplyInsets();
        }
    }

    private void requestPerms() {
        if (Build.VERSION.SDK_INT < 23) return;
        java.util.List<String> need = new java.util.ArrayList<>();
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            need.add(Manifest.permission.ACCESS_FINE_LOCATION);
            need.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            need.add("android.permission.POST_NOTIFICATIONS");
        }
        if (!need.isEmpty()) {
            requestPermissions(need.toArray(new String[0]), 1);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.onNativeResume && window.onNativeResume()", null);
    }

    @Override
    public void onBackPressed() {
        if (web == null) { finishBack(); return; }
        web.evaluateJavascript("(window.handleBack && window.handleBack()) ? 1 : 0", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                if (!"1".equals(v)) finishBack();
            }
        });
    }

    private void finishBack() {
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (bridge != null) bridge.destroy();
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
