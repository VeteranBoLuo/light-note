package top.boluo66.lightnote;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.SafeBrowsingResponseCompat;
import androidx.webkit.WebResourceErrorCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewClientCompat;
import androidx.webkit.WebViewFeature;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final long FILE_CHOOSER_LAUNCH_DELAY_MS = 64;
    private static final long FILE_CHOOSER_READY_FALLBACK_MS = 3_000;
    private static final long LAUNCH_TIMEOUT_MS = 10_000;
    private static final long WEB_APP_READY_FALLBACK_MS = 1_500;
    private static final long BACK_TO_DESKTOP_CONFIRM_WINDOW_MS = 2_000;
    private static final String LEGACY_NOTIFICATION_CLEANUP_KEY = "native_notifications_removed_v1";
    private static final String[] LEGACY_NOTIFICATION_CHANNELS = {
        "light_note_general_badge_v1",
        "light_note_general_no_badge_v1",
        "light_note_chat_targeted_v1"
    };
    private static final String THEME_OBSERVER_SCRIPT =
        "(function(){"
            + "try{"
            + "var root=document.documentElement;"
            + "var read=function(){"
            + "return root.getAttribute('data-theme')==='night'?'night':'day';"
            + "};"
            + "var send=function(){"
            + "var theme=read();"
            + "if(window.LightNoteAndroid"
            + "&&typeof window.LightNoteAndroid.postMessage==='function'){"
            + "window.LightNoteAndroid.postMessage(JSON.stringify({"
            + "type:'theme.changed',theme:theme"
            + "}));"
            + "}"
            + "return theme;"
            + "};"
            + "if(window.__lightNoteAndroidThemeObserver){"
            + "window.__lightNoteAndroidThemeObserver.disconnect();"
            + "}"
            + "window.__lightNoteAndroidThemeObserver=new MutationObserver(send);"
            + "window.__lightNoteAndroidThemeObserver.observe(root,{"
            + "attributes:true,attributeFilter:['data-theme']"
            + "});"
            + "return send();"
            + "}catch(error){return '';}"
            + "})();";

    private WebView webView;
    private WindowInsetsSupport.ImeInsetsAnimation keyboardInsets;
    private PrewarmNetworkSupport prewarmNetworkSupport;
    private LinearLayout errorView;
    private TextView errorTitleView;
    private TextView errorMessageView;
    private Button errorActionButton;
    private FrameLayout rootView;
    private View statusBarBackground;
    private FrameLayout launchOverlay;
    private FrameLayout fileChooserOverlay;
    private LinearLayout backToDesktopHint;
    private IncomingShareProgressView incomingShareProgress;
    private final IncomingShareStore.ProgressListener shareProgressListener = this::onIncomingShareProgress;
    private TextView backHintTitleView;
    private ProgressBar fileChooserProgressView;
    private TextView fileChooserStatusView;
    private ValueCallback<Uri[]> fileCallback;
    private Uri cameraOutputUri;
    private Runnable pendingFileChooserLaunch;
    private boolean launchOverlayHidden;
    private boolean unsupportedWebView;
    private boolean resolvedNightTheme;
    private NativeNotificationSync nativeNotificationSync;
    private boolean backNavigationPending;
    private long lastRootBackPressedAt;
    private int backHintAnimationGeneration;
    private OnBackInvokedCallback backInvokedCallback;
    private final Runnable launchTimeout = this::hideLaunchOverlay;
    private final Runnable webAppReadyFallback = this::hideLaunchOverlay;
    private final Runnable fileChooserReadyFallback = this::hideFileChooserOverlay;
    private final Runnable hideBackToDesktopHintTask = this::hideBackToDesktopHint;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        clearLegacyNotificationArtifacts();
        if (!PrivacyConsentStore.isAccepted(this)) {
            Intent consent = new Intent(this, PrivacyConsentActivity.class);
            // 首次使用或政策版本更新后从「分享」进来：同意前不读取内容，只把分享请求转交给同意页，
            // 同意后再原样交回主界面，用户不需要重新分享一次。
            if (savedInstanceState == null) IncomingShareStore.forward(getIntent(), consent);
            startActivity(consent);
            finish();
            return;
        }
        nativeNotificationSync = new NativeNotificationSync(this);
        nativeNotificationSync.open(getIntent());
        disableSystemSplashExitAnimation();
        registerSystemBackCallback();
        resolvedNightTheme = WindowInsetsSupport.isNightMode(this);
        setContentView(createContentView());
        if (WebViewSupport.isUnsupportedWebView(webView)) {
            showUnsupportedWebView();
            return;
        }
        configureWebView();
        IncomingShareStore.addProgressListener(shareProgressListener);
        launchOverlay.postDelayed(launchTimeout, LAUNCH_TIMEOUT_MS);

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(notificationSmokeTarget(getIntent()));
        }
        if (savedInstanceState == null) {
            openNotificationSmoke(getIntent());
            acceptIncomingShare(getIntent());
        }
    }

    /**
     * 接收其他应用分享进来的内容。复制完成后通知网页，由网页的「快速添加」预填并等待用户确认；
     * 网页未就绪时不需要补发，网页启动后会主动查询待处理的分享。
     */
    private void acceptIncomingShare(Intent intent) {
        IncomingShareStore.AcceptResult result =
            IncomingShareStore.accept(this, intent);
        if (result == IncomingShareStore.AcceptResult.EMPTY) {
            Toast.makeText(this, R.string.share_nothing_to_save, Toast.LENGTH_LONG).show();
        }
    }

    private void onIncomingShareProgress(IncomingShareStore.Progress progress) {
        if (isFinishing() || isDestroyed()) return;
        incomingShareProgress.showProgress(progress);
        if (progress.result == IncomingShareStore.PrepareResult.UNREADABLE) {
            Toast.makeText(this, R.string.share_unreadable, Toast.LENGTH_LONG).show();
        } else if (progress.result == IncomingShareStore.PrepareResult.QUEUE_FULL) {
            Toast.makeText(this, R.string.share_queue_full, Toast.LENGTH_LONG).show();
        }
        // 连续分享只派发最后一次接收进度。即使最后一批失败，也要让网页取走前面的批次。
        if (progress.result != null && webView != null) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('light-note:native-share'))", null);
        }
    }

    private void reportIncomingShare(String token, JSONObject payload) {
        if (webView == null || isFinishing() || isDestroyed()) return;
        if (!WebViewSupport.isTrustedWebOrigin(webView.getUrl())) return;
        try {
            payload.put("token", token == null ? "" : token);
        } catch (JSONException error) {
            return;
        }
        webView.evaluateJavascript(
            "window.__lightNoteAndroidShareResult&&window.__lightNoteAndroidShareResult("
                + payload
                + ");",
            null
        );
    }

    /**
     * 2026-08 的 WebView 驱动系统提醒试验已经下线。升级安装不会自动删除旧 channel 和活动通知，
     * 因此新壳首次启动时做一次迁移清理；系统 DownloadManager 的下载通知属于系统下载服务，不受影响。
     */
    private void clearLegacyNotificationArtifacts() {
        if (getSharedPreferences("light_note_migrations", MODE_PRIVATE)
            .getBoolean(LEGACY_NOTIFICATION_CLEANUP_KEY, false)) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.cancelAll();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                for (String channelId : LEGACY_NOTIFICATION_CHANNELS) {
                    manager.deleteNotificationChannel(channelId);
                }
            }
        }
        getSharedPreferences("light_note_migrations", MODE_PRIVATE)
            .edit()
            .putBoolean(LEGACY_NOTIFICATION_CLEANUP_KEY, true)
            .apply();
    }

    private void disableSystemSplashExitAnimation() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return;
        }
        // Activity 首帧已经由同背景、同标识的原生等待层完整覆盖；系统层直接移除，
        // 避免 Android 12+ 默认退出动画与等待层后续淡出叠加成一次亮度闪烁。
        getSplashScreen().setOnExitAnimationListener(splashScreenView -> splashScreenView.remove());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // singleTask 从桌面恢复时只更新启动 Intent，保留现有 WebView、路由和滚动状态。
        setIntent(intent);
        if (nativeNotificationSync != null && intent.hasExtra("native_notification_owner")) {
            nativeNotificationSync.open(intent);
            if (webView != null) webView.evaluateJavascript("window.dispatchEvent(new Event('light-note:native-notification-open'))", null);
        }
        if (BuildConfig.NOTIFICATION_SMOKE && intent.getBooleanExtra("light_note_notification_smoke", false)
            && webView != null && PrivacyConsentStore.isAccepted(this)) {
            // Diagnostic APK only. Production notification navigation will use the trusted bridge.
            webView.loadUrl(notificationSmokeTarget(intent));
        }
        if (BuildConfig.HUAWEI_PUSH_PROBE && intent.getBooleanExtra("huawei_probe_center", false)
            && webView != null && PrivacyConsentStore.isAccepted(this)) webView.loadUrl(notificationSmokeTarget(intent));
        if (Intent.ACTION_MAIN.equals(intent.getAction())) openNotificationSmoke(intent);
        acceptIncomingShare(intent);
    }

    private void openNotificationSmoke(Intent intent) {
        if (BuildConfig.HUAWEI_PUSH_PROBE && PrivacyConsentStore.isAccepted(this)
            && (intent == null || !intent.getBooleanExtra("huawei_probe_center", false))) {
            startActivity(new Intent().setClassName(this, "top.boluo66.lightnote.HuaweiPushProbeActivity"));
        }
        if (BuildConfig.NOTIFICATION_SMOKE && PrivacyConsentStore.isAccepted(this)
            && (intent == null || !intent.getBooleanExtra("light_note_notification_smoke", false))) {
            startActivity(new Intent().setClassName(this, "top.boluo66.lightnote.NotificationSmokeActivity"));
        }
    }

    private String notificationSmokeTarget(Intent intent) {
        if (intent != null && ((BuildConfig.NOTIFICATION_SMOKE && intent.getBooleanExtra("light_note_notification_smoke", false))
            || (BuildConfig.HUAWEI_PUSH_PROBE && intent.getBooleanExtra("huawei_probe_center", false)))) {
            return Uri.parse(WebViewSupport.HOME_URL).buildUpon().path("/notifications").clearQuery().fragment(null).build().toString();
        }
        return WebViewSupport.HOME_URL;
    }

    /**
     * 系统深浅色切换时把新状态推给网页。
     *
     * Manifest 声明了 configChanges 含 uiMode，所以这里不会重建 Activity —— WebView 的 UA
     * 停留在启动那一刻的快照上，网页无从得知系统已经切换，必须主动通知。
     * 网页只在用户选了「跟随系统」时才据此换肤，手动指定深色/浅色的用户不受影响。
     *
     * 深浅色必须取自回调参数 newConfig：这一刻 getResources().getConfiguration() 可能还是
     * 旧配置，用它读出来的是切换「前」的主题，推过去等于让网页换回原样 —— 真机上就表现为
     * 运行中切换毫无反应、非得重启 App 才生效。
     */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        pushSystemThemeToWeb(
            (newConfig.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        );
    }

    /**
     * 回到前台时补一次系统主题。
     * 覆盖「切到系统设置里改主题再回来」这条路径 —— 部分 ROM 此时未必回调 onConfigurationChanged。
     */
    @Override
    protected void onResume() {
        super.onResume();
        if (nativeNotificationSync != null) nativeNotificationSync.resume();
        pushSystemThemeToWeb(WindowInsetsSupport.isSystemNightMode());
        refreshNativeNotificationStatus();
        // 只在前台登记：退到后台还弹对话框是打扰，那时也不该由我们发起 startActivity
        WebViewSupport.setDownloadOpenPrompt(this::promptOpenCalendarFile);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(requestCode, permissions, grants);
        if (nativeNotificationSync != null) nativeNotificationSync.permissionResult(requestCode, grants);
        if (requestCode == NativeNotificationSync.NOTIFICATION_PERMISSION_REQUEST) refreshNativeNotificationStatus();
    }

    private void refreshNativeNotificationStatus() {
        if (webView != null && BuildConfig.NOTIFICATION_SYNC) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('light-note:native-notification-resume'))", null);
        }
    }

    @Override
    protected void onPause() {
        WebViewSupport.flushCookies();
        super.onPause();
        WebViewSupport.setDownloadOpenPrompt(null);
    }

    /**
     * 日历文件下载完成后就地问一句「要不要现在导入」。
     *
     * 不问自动打开会更少一步，但那等于用户点了「导出文件」却被甩进另一个应用，太突兀；
     * 弹一次确认既省掉「去文件管理里找 → 选用日历打开」这两步，又保留了用户的选择权。
     */
    private void promptOpenCalendarFile(long downloadId, String fileName) {
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            new AlertDialog.Builder(this)
                .setTitle(R.string.calendar_import_title)
                .setMessage(getString(R.string.calendar_import_message, fileName))
                .setNegativeButton(R.string.calendar_import_later, null)
                .setPositiveButton(R.string.calendar_import_confirm, (dialog, which) -> {
                    if (!WebViewSupport.openDownloadedFile(this, downloadId, "text/calendar")) {
                        // 没有能打开 .ics 的应用：文件仍在「下载」目录，别让用户以为白下了
                        Toast.makeText(this, R.string.calendar_import_unavailable, Toast.LENGTH_LONG).show();
                    }
                })
                .show();
        });
    }

    /**
     * 重新获得窗口焦点时补一次系统主题。
     *
     * 这条覆盖的是最常见的操作：下拉通知栏点深色开关。那时 App 并没有退到后台，
     * onResume 不会触发；而通知栏收起、焦点回到 App 时这里一定会走。
     *
     * 取值用 isSystemNightMode()（系统级配置）而不是 isNightMode(this)：Activity 的
     * Resources 副本更新滞后，读它会拿到切换前的值 —— 那正是「只有第一次切换生效」的来源。
     */
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            pushSystemThemeToWeb(WindowInsetsSupport.isSystemNightMode());
        }
    }

    /**
     * 把系统深浅色推给网页。
     *
     * 刻意不做「与上次相同就跳过」的去重：真机上正是它导致「只有第一次切换生效」——
     * 某次回调读到滞后的配置、把记录值写成了错的，此后真正的切换全被当成重复而吞掉。
     * 推送本身只是一句 evaluateJavascript，网页那边 applyDocumentTheme 幂等，
     * 多推几次的代价远小于漏推一次；三条路径里只要有一条读到正确值，界面就能收敛到对。
     *
     * 三个调用点都保留：各 ROM 对 onConfigurationChanged / onResume / onWindowFocusChanged
     * 的回调时机差异很大，鸿蒙兼容层上尤其不可预期。
     */
    private void pushSystemThemeToWeb(boolean nightMode) {
        if (webView == null || isFinishing() || isDestroyed()) {
            return;
        }
        WebViewSupport.notifySystemThemeChanged(webView, nightMode);
    }

    private void registerSystemBackCallback() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return;
        }
        backInvokedCallback = this::handleBackNavigation;
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            OnBackInvokedDispatcher.PRIORITY_DEFAULT,
            backInvokedCallback
        );
    }

    private View createContentView() {
        rootView = new FrameLayout(this);
        rootView.setBackgroundColor(getColor(R.color.splash_background));

        FrameLayout content = new FrameLayout(this);
        content.setBackgroundColor(getColor(R.color.page_background));
        rootView.addView(content, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        webView = new WebView(this);
        content.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        errorView = new LinearLayout(this);
        errorView.setOrientation(LinearLayout.VERTICAL);
        errorView.setGravity(Gravity.CENTER);
        errorView.setPadding(dp(32), dp(32), dp(32), dp(32));
        errorView.setBackgroundColor(getColor(R.color.page_background));

        errorTitleView = new TextView(this);
        errorTitleView.setText(R.string.network_error_title);
        errorTitleView.setTextColor(getColor(R.color.text_primary));
        errorTitleView.setTextSize(20);
        errorTitleView.setGravity(Gravity.CENTER);
        errorView.addView(errorTitleView);

        errorMessageView = new TextView(this);
        errorMessageView.setText(R.string.network_error_message);
        errorMessageView.setTextColor(getColor(R.color.text_primary));
        errorMessageView.setTextSize(14);
        errorMessageView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams messageParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        messageParams.topMargin = dp(10);
        errorView.addView(errorMessageView, messageParams);

        errorActionButton = new Button(this);
        errorActionButton.setText(R.string.retry);
        errorActionButton.setOnClickListener(view -> {
            if (unsupportedWebView) {
                finish();
                return;
            }
            errorView.setVisibility(View.GONE);
            webView.reload();
        });
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        retryParams.topMargin = dp(20);
        errorView.addView(errorActionButton, retryParams);

        errorView.setVisibility(View.GONE);
        content.addView(errorView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        statusBarBackground = new View(this);
        statusBarBackground.setBackgroundColor(getColor(R.color.page_background));
        FrameLayout.LayoutParams statusBarParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0
        );
        statusBarParams.gravity = Gravity.TOP;
        rootView.addView(statusBarBackground, statusBarParams);

        launchOverlay = createLaunchOverlay();
        rootView.addView(launchOverlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        fileChooserOverlay = createFileChooserOverlay();
        fileChooserOverlay.setVisibility(View.GONE);
        rootView.addView(fileChooserOverlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        backToDesktopHint = createBackToDesktopHint();
        rootView.addView(backToDesktopHint, createBackToDesktopHintLayoutParams());
        applyBackToDesktopHintInsets();
        incomingShareProgress = new IncomingShareProgressView(this);
        incomingShareProgress.applyTheme(resolvedNightTheme);
        rootView.addView(incomingShareProgress);
        keyboardInsets = WindowInsetsSupport.apply(
            this,
            rootView,
            content,
            statusBarBackground
        );
        return rootView;
    }

    private LinearLayout createBackToDesktopHint() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setGravity(Gravity.CENTER_VERTICAL);
        card.setPadding(dp(18), dp(10), dp(18), dp(10));
        card.setElevation(0f);
        card.setVisibility(View.GONE);
        card.setAlpha(0f);
        card.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);

        backHintTitleView = new TextView(this);
        backHintTitleView.setText(R.string.back_to_desktop_hint_title);
        backHintTitleView.setTextSize(14);
        backHintTitleView.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        backHintTitleView.setIncludeFontPadding(false);
        backHintTitleView.setGravity(Gravity.CENTER);
        backHintTitleView.setTranslationY(-dp(1));
        backHintTitleView.setMaxLines(1);
        card.addView(backHintTitleView, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        applyBackToDesktopHintTheme(card);
        return card;
    }

    private FrameLayout.LayoutParams createBackToDesktopHintLayoutParams() {
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        params.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        params.leftMargin = dp(14);
        params.rightMargin = dp(14);
        params.bottomMargin = dp(86);
        return params;
    }

    private void applyBackToDesktopHintInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(backToDesktopHint, (view, windowInsets) -> {
            Insets safeArea = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
            );
            ViewGroup.LayoutParams rawParams = view.getLayoutParams();
            if (rawParams instanceof FrameLayout.LayoutParams) {
                FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) rawParams;
                params.leftMargin = safeArea.left + dp(14);
                params.rightMargin = safeArea.right + dp(14);
                params.bottomMargin = safeArea.bottom + dp(86);
                view.setLayoutParams(params);
            }
            return windowInsets;
        });
    }

    private GradientDrawable roundedBackground(int color, int radiusDp) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(color);
        background.setCornerRadius(dp(radiusDp));
        return background;
    }

    private void applyBackToDesktopHintTheme() {
        applyBackToDesktopHintTheme(backToDesktopHint);
    }

    private void applyBackToDesktopHintTheme(LinearLayout card) {
        if (card == null) return;
        int titleColor = getColor(
            resolvedNightTheme ? R.color.back_hint_title_night : R.color.back_hint_title_day
        );
        if (resolvedNightTheme) {
            card.setPadding(dp(18), dp(10), dp(18), dp(10));
            card.setLayerType(View.LAYER_TYPE_NONE, null);
            card.setElevation(dp(2));
            card.setBackground(roundedBackground(getColor(R.color.back_hint_background_night), 999));
        } else {
            // 使用单层模糊投影并向下轻移，避免默认 elevation 的黑色底边和同心光圈。
            card.setPadding(dp(26), dp(18), dp(26), dp(20));
            card.setElevation(0f);
            card.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
            card.setBackground(new SoftPillDrawable());
        }
        if (backHintTitleView != null) backHintTitleView.setTextColor(titleColor);
    }

    private final class SoftPillDrawable extends Drawable {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF pillBounds = new RectF();
        private int drawableAlpha = 255;

        @Override
        public void draw(Canvas canvas) {
            pillBounds.set(
                getBounds().left + dp(9),
                getBounds().top + dp(6),
                getBounds().right - dp(9),
                getBounds().bottom - dp(11)
            );
            paint.setColor(getColor(R.color.back_hint_background_day));
            paint.setAlpha(drawableAlpha);
            paint.setShadowLayer(dp(9), 0f, dp(3), 0x28707580);
            float radius = pillBounds.height() / 2f;
            canvas.drawRoundRect(pillBounds, radius, radius, paint);
            paint.clearShadowLayer();
        }

        @Override
        public void setAlpha(int alpha) {
            drawableAlpha = alpha;
            invalidateSelf();
        }

        @Override
        public void setColorFilter(ColorFilter colorFilter) {
            paint.setColorFilter(colorFilter);
            invalidateSelf();
        }

        @Override
        public int getOpacity() {
            return PixelFormat.TRANSLUCENT;
        }
    }

    private void showBackToDesktopHint() {
        if (backToDesktopHint == null || rootView == null) return;
        rootView.removeCallbacks(hideBackToDesktopHintTask);
        backHintAnimationGeneration++;
        backToDesktopHint.animate().cancel();
        applyBackToDesktopHintTheme();
        backToDesktopHint.bringToFront();
        backToDesktopHint.setVisibility(View.VISIBLE);
        backToDesktopHint.setAlpha(0f);
        backToDesktopHint.setTranslationY(dp(14));
        backToDesktopHint.animate()
            .alpha(1f)
            .translationY(0f)
            .setDuration(190)
            .start();
        backToDesktopHint.announceForAccessibility(
            getString(R.string.back_to_desktop_hint_accessibility)
        );
        rootView.postDelayed(hideBackToDesktopHintTask, BACK_TO_DESKTOP_CONFIRM_WINDOW_MS);
    }

    private void hideBackToDesktopHint() {
        if (backToDesktopHint == null || backToDesktopHint.getVisibility() != View.VISIBLE) return;
        int animationGeneration = ++backHintAnimationGeneration;
        backToDesktopHint.animate().cancel();
        backToDesktopHint.animate()
            .alpha(0f)
            .translationY(dp(8))
            .setDuration(150)
            .withEndAction(() -> {
                if (animationGeneration != backHintAnimationGeneration) return;
                backToDesktopHint.setVisibility(View.GONE);
                backToDesktopHint.setTranslationY(0f);
            })
            .start();
    }

    private void hideBackToDesktopHintImmediately() {
        if (rootView != null) rootView.removeCallbacks(hideBackToDesktopHintTask);
        if (backToDesktopHint == null) return;
        backHintAnimationGeneration++;
        backToDesktopHint.animate().cancel();
        backToDesktopHint.setVisibility(View.GONE);
        backToDesktopHint.setAlpha(0f);
        backToDesktopHint.setTranslationY(0f);
    }

    private FrameLayout createLaunchOverlay() {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(getColor(R.color.splash_background));
        overlay.setClickable(true);
        overlay.setImportantForAccessibility(
            View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        );

        // 系统启动页和应用等待页共用同一份“图标 + 轻笺”成品资源及尺寸，
        // WebView 就绪前画面保持静止，切换阶段不会再发生位移或缩放。
        ImageView brand = new ImageView(this);
        brand.setImageResource(R.drawable.ic_splash_mark);
        brand.setScaleType(ImageView.ScaleType.FIT_CENTER);

        FrameLayout.LayoutParams brandParams = new FrameLayout.LayoutParams(
            dp(288),
            dp(288)
        );
        brandParams.gravity = Gravity.CENTER;
        overlay.addView(brand, brandParams);
        return overlay;
    }

    private FrameLayout createFileChooserOverlay() {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(getFileChooserBackgroundColor());
        overlay.setClickable(true);

        LinearLayout center = new LinearLayout(this);
        center.setOrientation(LinearLayout.VERTICAL);
        center.setGravity(Gravity.CENTER);
        center.setPadding(dp(28), dp(28), dp(28), dp(28));

        fileChooserProgressView = new ProgressBar(this);
        fileChooserProgressView.setIndeterminateTintList(
            getColorStateList(R.color.brand_primary)
        );
        LinearLayout.LayoutParams loadingParams =
            new LinearLayout.LayoutParams(dp(36), dp(36));
        loadingParams.gravity = Gravity.CENTER_HORIZONTAL;
        center.addView(fileChooserProgressView, loadingParams);

        fileChooserStatusView = new TextView(this);
        fileChooserStatusView.setText(R.string.file_chooser_opening);
        fileChooserStatusView.setTextColor(getFileChooserTextColor());
        fileChooserStatusView.setTextSize(15);
        fileChooserStatusView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams textParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        textParams.topMargin = dp(18);
        center.addView(fileChooserStatusView, textParams);

        FrameLayout.LayoutParams centerParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        centerParams.gravity = Gravity.CENTER;
        overlay.addView(center, centerParams);
        return overlay;
    }

    private void configureWebView() {
        WebViewSupport.configure(webView, true);
        // 主壳装的是轻笺自己的界面,不该像网页那样被整页缩放(内嵌浏览器不加这条)
        WebViewSupport.disablePageZoom(webView);
        configureTrustedWebMessages();
        webView.setWebViewClient(new WebViewClientCompat() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return routeMainUrl(request.getUrl().toString());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return routeMainUrl(url);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                // 分享文件只在本机私有缓存里，由同域固定路径流式交给网页；其他请求照常走网络。
                return IncomingShareStore.serve(MainActivity.this, request);
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                keyboardInsets.setChatClient(null, false, false);
                if (nativeNotificationSync != null) nativeNotificationSync.pageChanged();
                errorView.setVisibility(View.GONE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                syncWebTheme(view, url);
                scheduleLaunchFallback();
            }

            @Override
            public void onReceivedError(
                WebView view,
                WebResourceRequest request,
                WebResourceErrorCompat error
            ) {
                if (request.isForMainFrame()) {
                    showLoadError();
                }
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, android.net.http.SslError error) {
                handler.cancel();
                showLoadError();
                Toast.makeText(MainActivity.this, R.string.ssl_error, Toast.LENGTH_LONG).show();
            }

            @Override
            public void onSafeBrowsingHit(
                WebView view,
                WebResourceRequest request,
                int threatType,
                SafeBrowsingResponseCompat response
            ) {
                if (!WebViewSupport.backToSafety(MainActivity.this, response)) {
                    super.onSafeBrowsingHit(view, request, threatType, response);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> callback,
                FileChooserParams params
            ) {
                return openFileChooser(callback, params);
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                WebView popup = new WebView(MainActivity.this);
                WebViewSupport.configure(popup, false);
                popup.setWebViewClient(new WebViewClientCompat() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView popupView, WebResourceRequest request) {
                        openPopupUrl(request.getUrl().toString());
                        popupView.destroy();
                        return true;
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView popupView, String url) {
                        openPopupUrl(url);
                        popupView.destroy();
                        return true;
                    }

                    @Override
                    public void onSafeBrowsingHit(
                        WebView popupView,
                        WebResourceRequest request,
                        int threatType,
                        SafeBrowsingResponseCompat response
                    ) {
                        if (!WebViewSupport.backToSafety(MainActivity.this, response)) {
                            super.onSafeBrowsingHit(
                                popupView,
                                request,
                                threatType,
                                response
                            );
                        }
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popup);
                resultMsg.sendToTarget();
                return true;
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) ->
            WebViewSupport.download(
                this,
                url,
                userAgent,
                contentDisposition,
                mimeType,
                null,
                this::reportDownloadProgress
            )
        );
    }

    /** 把图片保存结果回给网页，让它据此提示成功/失败（网页那边有超时，收不到就按不支持处理）。 */
    private void reportImageSaveResult(String token, WebViewSupport.ImageSaveOutcome outcome) {
        runOnUiThread(() -> {
            if (webView == null || isFinishing() || isDestroyed()) {
                return;
            }
            JSONObject payload = new JSONObject();
            try {
                payload.put("token", token == null ? "" : token);
                payload.put("ok", outcome == WebViewSupport.ImageSaveOutcome.OK);
                if (outcome == WebViewSupport.ImageSaveOutcome.UNSUPPORTED) {
                    payload.put("reason", "unsupported");
                } else if (outcome == WebViewSupport.ImageSaveOutcome.FAILED) {
                    payload.put("reason", "failed");
                }
            } catch (JSONException error) {
                return;
            }
            webView.evaluateJavascript(
                "window.__lightNoteAndroidImageSaveResult&&window.__lightNoteAndroidImageSaveResult("
                    + payload
                    + ");",
                null
            );
        });
    }

    /** 网页传来的 downloadId 是字符串（进度回传里就是字符串形态），非法值当查不到处理。 */
    private static long parseDownloadId(String value) {
        try {
            return Long.parseLong(String.valueOf(value).trim());
        } catch (NumberFormatException error) {
            return -1L;
        }
    }

    /**
     * 把安装结果回给网页。
     * 网页那边有超时，旧版 App 不认识 apk.install、什么都不回，超时即按「不支持」降级成手动安装引导。
     * need_permission 单独给出去：那种情况已经顺手跳了设置页，网页要提示用户开完权限再点一次。
     */
    private void reportApkInstallResult(String token, WebViewSupport.ApkInstallOutcome outcome) {
        runOnUiThread(() -> {
            if (webView == null || isFinishing() || isDestroyed()) {
                return;
            }
            JSONObject payload = new JSONObject();
            try {
                payload.put("token", token == null ? "" : token);
                payload.put("ok", outcome == WebViewSupport.ApkInstallOutcome.OK);
                if (outcome == WebViewSupport.ApkInstallOutcome.NEED_PERMISSION) {
                    payload.put("reason", "need_permission");
                } else if (outcome == WebViewSupport.ApkInstallOutcome.NOT_FOUND) {
                    payload.put("reason", "not_found");
                } else if (outcome == WebViewSupport.ApkInstallOutcome.FAILED) {
                    payload.put("reason", "failed");
                }
            } catch (JSONException error) {
                return;
            }
            webView.evaluateJavascript(
                "window.__lightNoteAndroidApkInstallResult&&window.__lightNoteAndroidApkInstallResult("
                    + payload
                    + ");",
                null
            );
        });
    }

    /**
     * 把「有没有成功打开系统日历」回给网页。
     *
     * 网页那边有超时：旧版 App 收到 calendar.insert 会当成未知类型直接忽略、什么都不回，
     * 等不到回复就按不支持处理并回落到 .ics，所以这里不需要版本号协商。
     */
    private void reportCalendarInsertResult(String token, boolean ok) {
        if (webView == null || isFinishing() || isDestroyed()) {
            return;
        }
        JSONObject payload = new JSONObject();
        try {
            payload.put("token", token == null ? "" : token);
            payload.put("ok", ok);
            if (!ok) {
                /*
                 * 这里一定是 failed 而不是 unsupported：能走到这个方法就说明 App 支持这条通道，
                 * 失败只可能是设备上没有能接 ACTION_INSERT 的日历应用 —— 鸿蒙 + 卓易通这类
                 * 兼容层容器里很可能就没有。网页据此提示「改用导出日历文件」，
                 * 而不是笼统说「App 版本太旧」：旧版是压根不回复，由网页超时收口成 unsupported。
                 */
                payload.put("reason", "failed");
            }
        } catch (JSONException error) {
            return;
        }
        webView.evaluateJavascript(
            "window.__lightNoteAndroidCalendarResult&&window.__lightNoteAndroidCalendarResult("
                + payload
                + ");",
            null
        );
    }

    /**
     * 把原生下载进度推给网页。
     *
     * @return false 表示 WebView 已不可用，让轮询自己停下来（否则会一直转到超时）。
     */
    private boolean reportDownloadProgress(String payloadJson) {
        if (webView == null || isFinishing() || isDestroyed()) {
            return false;
        }
        // payloadJson 由 JSONObject.toString() 生成，已转义，可直接作为 JS 对象字面量传入
        webView.evaluateJavascript(
            "window.__lightNoteAndroidDownloadProgress&&window.__lightNoteAndroidDownloadProgress("
                + payloadJson
                + ");",
            null
        );
        return true;
    }

    /** 告诉网页 DownloadManager 是否真正完成入队，不能把 postMessage 成功误当成下载已开始。 */
    private void reportDownloadEnqueueResult(String token, long downloadId) {
        if (token == null || token.isEmpty() || webView == null || isFinishing() || isDestroyed()) {
            return;
        }
        JSONObject payload = new JSONObject();
        try {
            payload.put("token", token);
            payload.put("ok", downloadId >= 0L);
            if (downloadId >= 0L) {
                payload.put("downloadId", String.valueOf(downloadId));
            }
        } catch (JSONException error) {
            return;
        }
        webView.evaluateJavascript(
            "window.__lightNoteAndroidDownloadEnqueueResult&&window.__lightNoteAndroidDownloadEnqueueResult("
                + payload
                + ");",
            null
        );
    }

    private void configureTrustedWebMessages() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            return;
        }
        WebViewCompat.addWebMessageListener(
            webView,
            "LightNoteAndroid",
            WebViewSupport.trustedWebMessageOrigins(),
            (view, message, sourceOrigin, isMainFrame, replyProxy) -> {
                if (!isMainFrame) {
                    return;
                }
                handleTrustedWebMessage(view, message, replyProxy);
            }
        );
    }

    private void handleTrustedWebMessage(WebView sourceView, WebMessageCompat message, JavaScriptReplyProxy replyProxy) {
        try {
            JSONObject payload = new JSONObject(message.getData());
            String messageType = payload.optString("type");
            if ("chat.ime.subscribe".equals(messageType) || "chat.ime.unsubscribe".equals(messageType)) {
                boolean subscribe = "chat.ime.subscribe".equals(messageType);
                keyboardInsets.setChatClient(subscribe ? replyProxy : null, subscribe && payload.optBoolean("samples"),
                    subscribe && payload.optBoolean("trace"));
            } else if ("network.prewarm.subscribe".equals(messageType) || "network.prewarm.unsubscribe".equals(messageType)) {
                runOnUiThread(() -> {
                    if (prewarmNetworkSupport != null) prewarmNetworkSupport.close();
                    prewarmNetworkSupport = "network.prewarm.subscribe".equals(messageType)
                        ? new PrewarmNetworkSupport(this, sourceView) : null;
                });
            } else if ("nativeNotifications".equals(messageType)) {
                runOnUiThread(() -> {
                    JSONObject reply;
                    try {
                        reply = nativeNotificationSync.handle(payload);
                    } catch (Exception error) {
                        reply = new JSONObject();
                        try { reply.put("token", payload.optString("token")).put("ok", false); } catch (Exception ignored) {}
                    }
                    sourceView.evaluateJavascript("window.__lightNoteNativeNotificationResult?.(" + reply.toString() + ")", null);
                });
            } else if ("download".equals(messageType)) {
                String token = payload.optString("token");
                String url = payload.optString("url");
                String fileName = payload.optString("fileName");
                runOnUiThread(() -> {
                    long downloadId = WebViewSupport.download(
                        MainActivity.this,
                        url,
                        sourceView.getSettings().getUserAgentString(),
                        null,
                        null,
                        fileName,
                        MainActivity.this::reportDownloadProgress
                    );
                    reportDownloadEnqueueResult(token, downloadId);
                });
            } else if ("image.save".equals(messageType)) {
                // 头像等 data:base64 图片走不了 DownloadManager，交给原生写进相册
                String token = payload.optString("token");
                String dataUrl = payload.optString("dataUrl");
                String fileName = payload.optString("fileName");
                WebViewSupport.saveImageAsync(
                    MainActivity.this,
                    dataUrl,
                    fileName,
                    ok -> reportImageSaveResult(token, ok)
                );
            } else if ("apk.install".equals(messageType)) {
                // 应用内更新：把刚下载好的安装包交给系统安装器，省掉用户自己去文件管理里翻
                String token = payload.optString("token");
                long downloadId = parseDownloadId(payload.optString("downloadId"));
                runOnUiThread(() -> {
                    WebViewSupport.ApkInstallOutcome outcome =
                        WebViewSupport.installDownloadedApk(MainActivity.this, downloadId);
                    // 未授权「安装未知应用」时顺手把用户送到那一页，否则他不知道该去哪开
                    if (outcome == WebViewSupport.ApkInstallOutcome.NEED_PERMISSION) {
                        WebViewSupport.openUnknownAppSourcesSettings(MainActivity.this);
                    }
                    reportApkInstallResult(token, outcome);
                });
            } else if ("calendar.insert".equals(messageType)) {
                // 待办直接进系统日历,不用先落一个 .ics 文件再让用户自己点开导入
                String token = payload.optString("token");
                String title = payload.optString("title");
                String description = payload.optString("description");
                String location = payload.optString("location");
                long beginTime = payload.optLong("beginTime", 0L);
                long endTime = payload.optLong("endTime", 0L);
                runOnUiThread(() ->
                    reportCalendarInsertResult(
                        token,
                        WebViewSupport.insertCalendarEvent(
                            MainActivity.this,
                            title,
                            description,
                            location,
                            beginTime,
                            endTime
                        )
                    )
                );
            } else if ("privacyConsent.withdraw".equals(messageType)) {
                runOnUiThread(this::restartForPrivacyConsent);
            } else if ("legal.open".equals(messageType)) {
                String document = payload.optString("document");
                if (LegalDocuments.PRIVACY_POLICY_FILE.equals(document)) {
                    runOnUiThread(() ->
                        LegalDocumentActivity.open(
                            MainActivity.this,
                            document,
                            R.string.privacy_policy
                        )
                    );
                } else if (LegalDocuments.USER_AGREEMENT_FILE.equals(document)) {
                    runOnUiThread(() ->
                        LegalDocumentActivity.open(
                            MainActivity.this,
                            document,
                            R.string.user_agreement
                        )
                    );
                }
            } else if ("share.peek".equals(messageType)) {
                String token = payload.optString("token");
                JSONArray excludeIds = payload.optJSONArray("excludeIds");
                IncomingShareStore.peekAsync(this, excludeIds, result -> reportIncomingShare(token, result));
            } else if ("share.complete".equals(messageType)) {
                IncomingShareStore.complete(this, payload.optString("shareId"));
            } else if ("share.finish".equals(messageType)) {
                // 「完成」只把任务移到后台：从别的应用分享进来时，用户会回到原来的应用。
                runOnUiThread(this::stopUploadsAndMoveTaskToBackground);
            } else if ("app.ready".equals(messageType)) {
                runOnUiThread(this::hideLaunchOverlay);
            } else if ("auth.session.persist".equals(messageType)) {
                runOnUiThread(WebViewSupport::flushCookies);
            } else if ("theme.changed".equals(messageType)) {
                String theme = payload.optString("theme");
                runOnUiThread(() -> applyWebTheme(theme));
            }
        } catch (JSONException error) {
            // 受信页面发来的未知/损坏消息不执行任何原生操作。
        }
    }

    private void restartForPrivacyConsent() {
        if (nativeNotificationSync != null) nativeNotificationSync.clear();
        PrivacyConsentStore.clear(this);
        Intent intent = new Intent(this, PrivacyConsentActivity.class);
        intent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK
        );
        startActivity(intent);
        finish();
    }

    private void syncWebTheme(WebView sourceView, String url) {
        if (!WebViewSupport.isLightNoteUrl(url)) {
            return;
        }
        sourceView.evaluateJavascript(THEME_OBSERVER_SCRIPT, result -> {
            if ("\"night\"".equals(result)) {
                applyWebTheme("night");
            } else if ("\"day\"".equals(result)) {
                applyWebTheme("day");
            }
        });
    }

    private void applyWebTheme(String theme) {
        if (!"day".equals(theme) && !"night".equals(theme)) {
            return;
        }
        resolvedNightTheme = "night".equals(theme);
        applyFileChooserOverlayTheme();
        applyBackToDesktopHintTheme();
        if (incomingShareProgress != null) incomingShareProgress.applyTheme(resolvedNightTheme);
        if (launchOverlayHidden) {
            applyResolvedWebTheme();
        }
    }

    private void applyResolvedWebTheme() {
        int backgroundColor = getColor(
            resolvedNightTheme
                ? R.color.system_bar_night
                : R.color.system_bar_day
        );
        if (rootView != null) {
            rootView.setBackgroundColor(backgroundColor);
        }
        if (webView != null) {
            webView.setBackgroundColor(backgroundColor);
        }
        if (statusBarBackground != null && rootView != null) {
            WindowInsetsSupport.applySystemBarTheme(
                this,
                rootView,
                statusBarBackground,
                resolvedNightTheme
            );
        }
    }

    private boolean routeMainUrl(String url) {
        if (WebViewSupport.isLightNoteUrl(url) || WebViewSupport.isGitHubUrl(url)) {
            return false;
        }
        if (WebViewSupport.isHttpUrl(url)) {
            WebViewSupport.openInAppBrowser(this, url);
            return true;
        }
        return WebViewSupport.openSystemIntent(this, url);
    }

    private void openPopupUrl(String url) {
        if (CheckoutLink.isPaymentPage(url)) {
            WebViewSupport.openExternalWebUrl(this, url);
        } else if (WebViewSupport.isLightNoteUrl(url)) {
            webView.loadUrl(url);
        } else if (WebViewSupport.isHttpUrl(url)) {
            WebViewSupport.openInAppBrowser(this, url);
        } else {
            WebViewSupport.openSystemIntent(this, url);
        }
    }

    private boolean openFileChooser(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        cancelPendingFileChooserLaunch();
        if (fileCallback != null) {
            fileCallback.onReceiveValue(null);
        }
        fileCallback = callback;
        showFileChooserOverlay(R.string.file_chooser_opening);

        Intent fileIntent;
        try {
            fileIntent = params.createIntent();
        } catch (Exception error) {
            fileIntent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            fileIntent.addCategory(Intent.CATEGORY_OPENABLE);
            fileIntent.setType("*/*");
        }
        fileIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);

        Intent chooser = Intent.createChooser(fileIntent, getString(R.string.app_name));
        List<Intent> alternatives = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && acceptsImages(params.getAcceptTypes())) {
            Intent photos = new Intent(MediaStore.ACTION_PICK_IMAGES);
            if (params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                photos.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX,
                    Math.min(FileChooserSelection.MAX_FILES, MediaStore.getPickImagesMaxLimit()));
            }
            // 精确类型约束仍由原请求决定；文件选择器继续保留，不能只允许选照片。
            if (acceptsOnlyImages(params.getAcceptTypes())) photos.setType("image/*");
            if ((acceptsOnlyImages(params.getAcceptTypes()) || acceptsAllFiles(params.getAcceptTypes()))
                && photos.resolveActivity(getPackageManager()) != null) {
                alternatives.add(photos);
            }
        }
        Intent cameraIntent = createCameraIntent();
        if (cameraIntent != null && acceptsImages(params.getAcceptTypes())) {
            alternatives.add(cameraIntent);
        }
        if (!alternatives.isEmpty()) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, alternatives.toArray(new Intent[0]));

        pendingFileChooserLaunch = () -> {
            pendingFileChooserLaunch = null;
            if (fileCallback != callback || isFinishing() || isDestroyed()) {
                return;
            }
            try {
                startActivityForResult(chooser, FILE_CHOOSER_REQUEST);
            } catch (Exception error) {
                callback.onReceiveValue(null);
                if (fileCallback == callback) {
                    fileCallback = null;
                }
                cameraOutputUri = null;
                hideFileChooserOverlay();
                Toast.makeText(this, R.string.cannot_open_link, Toast.LENGTH_SHORT).show();
            }
        };
        rootView.postDelayed(pendingFileChooserLaunch, FILE_CHOOSER_LAUNCH_DELAY_MS);
        return true;
    }

    private Intent createCameraIntent() {
        Intent cameraIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (cameraIntent.resolveActivity(getPackageManager()) == null) {
            return null;
        }
        try {
            File directory = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            if (directory == null) {
                return null;
            }
            File image = File.createTempFile("light-note-", ".jpg", directory);
            cameraOutputUri = FileProvider.getUriForFile(
                this,
                BuildConfig.APPLICATION_ID + ".files",
                image
            );
            cameraIntent.putExtra(MediaStore.EXTRA_OUTPUT, cameraOutputUri);
            cameraIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            return cameraIntent;
        } catch (IOException error) {
            cameraOutputUri = null;
            return null;
        }
    }

    private boolean acceptsImages(String[] acceptTypes) {
        if (acceptTypes == null || acceptTypes.length == 0) {
            return true;
        }
        for (String type : acceptTypes) {
            if (WebViewSupport.isBlank(type) || "*/*".equals(type) || type.startsWith("image/")) {
                return true;
            }
        }
        return false;
    }

    private boolean acceptsOnlyImages(String[] types) {
        if (types == null || types.length == 0) return false;
        for (String type : types) if (!"image/*".equals(type)) return false;
        return true;
    }

    private boolean acceptsAllFiles(String[] types) {
        if (types == null || types.length == 0) return true;
        for (String type : types) if (WebViewSupport.isBlank(type) || "*/*".equals(type)) return true;
        return false;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_CHOOSER_REQUEST) {
            return;
        }
        cancelPendingFileChooserLaunch();
        if (fileCallback == null) {
            hideFileChooserOverlay();
            return;
        }
        showFileChooserOverlay(
            resultCode == RESULT_OK
                ? R.string.file_chooser_processing
                : R.string.file_chooser_returning
        );

        Uri[] result = null;
        if (resultCode == RESULT_OK) {
            if (data == null || (data.getData() == null && data.getClipData() == null)) {
                if (cameraOutputUri != null) {
                    result = new Uri[]{cameraOutputUri};
                }
            } else if (data.getClipData() != null) {
                ClipData clipData = data.getClipData();
                List<Uri> selected = FileChooserSelection.collect(clipData.getItemCount(), index -> clipData.getItemAt(index).getUri());
                if (selected == null) {
                    // 兼容选择器可能忽略选择上限。先取消整批，绝不交给 Chromium 枚举数千个 URI。
                    ValueCallback<Uri[]> callback = fileCallback;
                    fileCallback = null;
                    cameraOutputUri = null;
                    hideFileChooserOverlay();
                    callback.onReceiveValue(null);
                    Toast.makeText(this, getString(R.string.file_chooser_too_many, FileChooserSelection.MAX_FILES), Toast.LENGTH_LONG).show();
                    return;
                }
                result = selected.toArray(new Uri[0]);
            } else if (data.getData() != null) {
                result = new Uri[]{data.getData()};
            }
        }

        ValueCallback<Uri[]> callback = fileCallback;
        fileCallback = null;
        cameraOutputUri = null;
        callback.onReceiveValue(result);
        hideFileChooserOverlayWhenWebViewReady();
    }

    private void showFileChooserOverlay(int statusTextResource) {
        if (fileChooserOverlay == null) {
            return;
        }
        applyFileChooserOverlayTheme();
        WindowInsetsSupport.applySystemBarTheme(
            this,
            rootView,
            statusBarBackground,
            resolvedNightTheme
        );
        fileChooserOverlay.removeCallbacks(fileChooserReadyFallback);
        fileChooserOverlay.animate().cancel();
        fileChooserOverlay.setAlpha(1f);
        fileChooserOverlay.setVisibility(View.VISIBLE);
        fileChooserOverlay.bringToFront();
        fileChooserStatusView.setText(statusTextResource);
    }

    private void hideFileChooserOverlayWhenWebViewReady() {
        if (fileChooserOverlay == null || webView == null) {
            hideFileChooserOverlay();
            return;
        }
        fileChooserOverlay.removeCallbacks(fileChooserReadyFallback);
        fileChooserOverlay.postDelayed(
            fileChooserReadyFallback,
            FILE_CHOOSER_READY_FALLBACK_MS
        );
        webView.postVisualStateCallback(
            System.nanoTime(),
            new WebView.VisualStateCallback() {
                @Override
                public void onComplete(long requestId) {
                    fileChooserOverlay.postDelayed(
                        MainActivity.this::hideFileChooserOverlay,
                        220
                    );
                }
            }
        );
    }

    private void hideFileChooserOverlay() {
        if (
            fileChooserOverlay == null
                || fileChooserOverlay.getVisibility() != View.VISIBLE
        ) {
            return;
        }
        fileChooserOverlay.removeCallbacks(fileChooserReadyFallback);
        fileChooserOverlay.animate()
            .alpha(0f)
            .setDuration(140)
            .withEndAction(() -> {
                fileChooserOverlay.setVisibility(View.GONE);
                fileChooserOverlay.setAlpha(1f);
                applyResolvedWebTheme();
            })
            .start();
    }

    private int getFileChooserBackgroundColor() {
        return getColor(
            resolvedNightTheme
                ? R.color.file_chooser_background_night
                : R.color.file_chooser_background_day
        );
    }

    private int getFileChooserTextColor() {
        return getColor(
            resolvedNightTheme
                ? R.color.file_chooser_text_night
                : R.color.file_chooser_text_day
        );
    }

    private void applyFileChooserOverlayTheme() {
        if (fileChooserOverlay != null) {
            fileChooserOverlay.setBackgroundColor(getFileChooserBackgroundColor());
        }
        if (fileChooserStatusView != null) {
            fileChooserStatusView.setTextColor(getFileChooserTextColor());
        }
        if (fileChooserProgressView != null) {
            fileChooserProgressView.setIndeterminateTintList(
                getColorStateList(R.color.brand_primary)
            );
        }
    }

    private void cancelPendingFileChooserLaunch() {
        if (rootView != null && pendingFileChooserLaunch != null) {
            rootView.removeCallbacks(pendingFileChooserLaunch);
        }
        pendingFileChooserLaunch = null;
    }

    private void showLoadError() {
        unsupportedWebView = false;
        errorTitleView.setText(R.string.network_error_title);
        errorMessageView.setText(R.string.network_error_message);
        errorActionButton.setText(R.string.retry);
        hideLaunchOverlay();
        errorView.setVisibility(View.VISIBLE);
    }

    private void showUnsupportedWebView() {
        unsupportedWebView = true;
        errorTitleView.setText(R.string.webview_too_old_title);
        errorMessageView.setText(R.string.webview_too_old_message);
        errorActionButton.setText(R.string.close_app);
        hideLaunchOverlay();
        errorView.setVisibility(View.VISIBLE);
    }

    private void hideLaunchOverlay() {
        if (
            launchOverlayHidden
                || launchOverlay == null
                || launchOverlay.getVisibility() != View.VISIBLE
        ) {
            return;
        }
        launchOverlayHidden = true;
        launchOverlay.removeCallbacks(launchTimeout);
        launchOverlay.removeCallbacks(webAppReadyFallback);
        launchOverlay.animate()
            .alpha(0f)
            .setDuration(180)
            .withEndAction(() -> {
                launchOverlay.setVisibility(View.GONE);
                launchOverlay.setAlpha(1f);
                applyResolvedWebTheme();
            })
            .start();
    }

    private void scheduleLaunchFallback() {
        if (
            launchOverlayHidden
                || launchOverlay == null
                || launchOverlay.getVisibility() != View.VISIBLE
        ) {
            return;
        }
        // 兼容尚未包含 app.ready 通知的旧网页缓存和旧部署版本。
        // 新网页会在首个路由页面完成绘制后立即通过受信通道撤掉封面。
        launchOverlay.removeCallbacks(webAppReadyFallback);
        launchOverlay.postDelayed(
            webAppReadyFallback,
            WEB_APP_READY_FALLBACK_MS
        );
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    public void onBackPressed() {
        handleBackNavigation();
    }

    private void handleBackNavigation() {
        if (backNavigationPending) {
            return;
        }
        if (unsupportedWebView) {
            finish();
        } else if (errorView.getVisibility() == View.VISIBLE) {
            errorView.setVisibility(View.GONE);
            webView.loadUrl(WebViewSupport.HOME_URL);
        } else {
            backNavigationPending = true;
            webView.evaluateJavascript(
                "(function(){try{if(!(document.activeElement||document).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})))return 'handled';if(Boolean(window.history.state&&window.history.state.__lnMobileOverlayId))return 'overlay';if(!window.dispatchEvent(new Event('light-note-system-back',{cancelable:true})))return 'handled';return document.documentElement.dataset.lightNotePrimaryRoot==='true'?'root':'page';}catch(error){return 'page';}})();",
                state -> {
                    backNavigationPending = false;
                    if ("\"handled\"".equals(state)) {
                        lastRootBackPressedAt = 0L;
                        hideBackToDesktopHintImmediately();
                    } else if ("\"root\"".equals(state)) {
                        confirmMoveTaskToBackground();
                    } else if (webView.canGoBack()) {
                        lastRootBackPressedAt = 0L;
                        hideBackToDesktopHintImmediately();
                        webView.goBack();
                    } else {
                        confirmMoveTaskToBackground();
                    }
                }
            );
        }
    }

    private void confirmMoveTaskToBackground() {
        long now = SystemClock.elapsedRealtime();
        if (lastRootBackPressedAt > 0L
            && now - lastRootBackPressedAt <= BACK_TO_DESKTOP_CONFIRM_WINDOW_MS) {
            lastRootBackPressedAt = 0L;
            hideBackToDesktopHintImmediately();
            stopUploadsAndMoveTaskToBackground();
            return;
        }
        lastRootBackPressedAt = now;
        showBackToDesktopHint();
    }

    /** 显式退出停止当前原件队列；桌面入口仍可恢复其他页面状态，不启动后台上传服务。 */
    private void stopUploadsAndMoveTaskToBackground() {
        if (webView == null) {
            moveTaskToBack(true);
            return;
        }
        boolean[] moved = {false};
        Runnable move = () -> {
            if (moved[0]) return;
            moved[0] = true;
            moveTaskToBack(true);
        };
        // 先让网页同步 abort，再移到后台；WebView 失去响应时仍允许用户退出。
        webView.evaluateJavascript("window.dispatchEvent(new Event('light-note:app-exit'))", ignored -> move.run());
        webView.postDelayed(move, 500L);
    }

    @Override
    protected void onDestroy() {
        if (keyboardInsets != null) keyboardInsets.setChatClient(null, false, false);
        if (nativeNotificationSync != null) nativeNotificationSync.close();
        if (prewarmNetworkSupport != null) prewarmNetworkSupport.close();
        IncomingShareStore.removeProgressListener(shareProgressListener);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backInvokedCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backInvokedCallback);
            backInvokedCallback = null;
        }
        cancelPendingFileChooserLaunch();
        if (launchOverlay != null) {
            launchOverlay.removeCallbacks(launchTimeout);
            launchOverlay.removeCallbacks(webAppReadyFallback);
        }
        if (fileChooserOverlay != null) {
            fileChooserOverlay.removeCallbacks(fileChooserReadyFallback);
        }
        if (fileCallback != null) {
            fileCallback.onReceiveValue(null);
            fileCallback = null;
        }
        if (webView != null) {
            WebViewSupport.flushCookies();
            webView.stopLoading();
            webView.destroy();
        }
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
