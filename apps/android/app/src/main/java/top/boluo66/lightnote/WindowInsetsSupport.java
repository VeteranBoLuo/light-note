package top.boluo66.lightnote;

import android.animation.TimeInterpolator;
import android.app.Activity;
import android.content.Context;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.Window;
import android.view.WindowManager;

import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsAnimationCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.JavaScriptReplyProxy;

import java.util.Arrays;
import java.util.List;

final class WindowInsetsSupport {
    private WindowInsetsSupport() {
    }

    static ImeInsetsAnimation apply(
        Activity activity,
        View root,
        View content,
        View statusBarBackground
    ) {
        Window window = activity.getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        ImeInsetsAnimation imeAnimation = new ImeInsetsAnimation(window, root, content, statusBarBackground);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            ViewCompat.setWindowInsetsAnimationCallback(root, imeAnimation);
        }
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, windowInsets) -> {
            imeAnimation.applyInsets(windowInsets);
            return withoutHandledIme(windowInsets);
        });
        root.post(() -> {
            applySystemBarTheme(
                activity,
                root,
                statusBarBackground,
                isNightMode(activity)
            );
            ViewCompat.requestApplyInsets(root);
        });
        return imeAnimation;
    }

    static final class ImeInsetsAnimation extends WindowInsetsAnimationCompat.Callback {
        private final Window window;
        private final View root;
        private final View content;
        private final View statusBarBackground;
        private WindowInsetsAnimationCompat running;
        private WindowInsetsCompat targetInsets;
        private JavaScriptReplyProxy chat;
        private int currentBottom;
        private int rawImeBottom;
        private int startRawBottom;
        private boolean usingSystemCurve;
        private boolean samples;
        private ColorDrawable traceMarker;
        private int traceOpenInset;
        private boolean traceLit;

        // 原生窗口独立绘制，方便录屏区分系统回调与 WebView 提交的画面。
        private void markTrace(boolean lit) {
            if (traceMarker == null || (traceLit == lit && !traceMarker.getBounds().isEmpty())) return;
            traceLit = lit;
            float density = root.getResources().getDisplayMetrics().density;
            int left = Math.round(12 * density);
            int bottom = statusBarBackground.getHeight();
            traceMarker.setBounds(left, Math.max(0, bottom - Math.round(5 * density)),
                left + Math.round(36 * density), bottom);
            traceMarker.setColor(lit ? Color.rgb(0, 188, 134) : Color.GRAY);
        }
        private float animationScale;
        private long lastDuration;
        private long lastSampleTime;
        private int lastRest = -1;
        private final Rect displayFrame = new Rect();
        private final ChatImeVisibleFrame visibleFrame = new ChatImeVisibleFrame();
        private final ViewTreeObserver.OnGlobalLayoutListener frameListener = this::onVisibleFrameChanged;

        ImeInsetsAnimation(Window window, View root, View content, View statusBarBackground) {
            super(DISPATCH_MODE_CONTINUE_ON_SUBTREE);
            this.window = window;
            this.root = root;
            this.content = content;
            this.statusBarBackground = statusBarBackground;
        }

        void setChatClient(JavaScriptReplyProxy client, boolean wantsSamples, boolean trace) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || (chat == client && samples == wantsSamples && (traceMarker != null) == trace)) return;
            if (samples) root.getViewTreeObserver().removeOnGlobalLayoutListener(frameListener);
            if (traceMarker != null) statusBarBackground.getOverlay().remove(traceMarker);
            traceMarker = client != null && trace ? new ColorDrawable() : null;
            traceOpenInset = 0;
            if (traceMarker != null) {
                statusBarBackground.getOverlay().add(traceMarker);
                markTrace(false);
            }
            chat = client;
            samples = client != null && wantsSamples;
            usingSystemCurve = false;
            lastDuration = 0;
            lastRest = -1;
            visibleFrame.closed(0, 0, 0);
            if (client != null) {
                animationScale = Settings.Global.getFloat(root.getContext().getContentResolver(),
                    Settings.Global.ANIMATOR_DURATION_SCALE, 1f);
                lastDuration = Math.round(root.getResources().getInteger(android.R.integer.config_shortAnimTime) * animationScale);
                if (samples) {
                    root.getViewTreeObserver().addOnGlobalLayoutListener(frameListener);
                    rememberVisibleFrame();
                }
            }
            int mode = client == null ? WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                : WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
            window.setSoftInputMode((window.getAttributes().softInputMode
                & ~WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST) | mode);
            if (targetInsets != null) {
                applyContentInsets(content, statusBarBackground, targetInsets, client == null);
            }
            if (client != null) sendPosition(currentBottom, false);
            ViewCompat.requestApplyInsets(root);
        }

        private void applyInsets(WindowInsetsCompat insets) {
            targetInsets = insets;
            if (chat != null || running == null) {
                applyContentInsets(content, statusBarBackground, insets, chat == null);
            }
            if (running == null) {
                rawImeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                currentBottom = keyboardOverlap(insets);
                if (chat != null) {
                    if (samples && currentBottom > 0 && !insets.isVisible(WindowInsetsCompat.Type.ime())) {
                        // 窗口已确认要隐藏 IME，个别宿主此时仍返回旧高度。
                        sendSample(0, "target");
                        return;
                    }
                    if (samples && (lastRest != currentBottom || !visibleFrame.calibrated())) rememberVisibleFrame();
                    sendPosition(currentBottom, false);
                }
            } else {
                startChatCurve(targetImeBottom(insets));
            }
        }

        private int targetImeBottom(WindowInsetsCompat insets) {
            return insets.isVisible(WindowInsetsCompat.Type.ime())
                ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
        }

        private void rememberVisibleFrame() {
            root.getWindowVisibleDisplayFrame(displayFrame);
            if (currentBottom == 0) {
                visibleFrame.closed(root.getWidth(), root.getHeight(), displayFrame.bottom);
            } else if (targetInsets != null) {
                int systemBottom = targetInsets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()).bottom;
                visibleFrame.opened(root.getWidth(), root.getHeight(), displayFrame.bottom, currentBottom, systemBottom + 1);
            }
        }

        private void onVisibleFrameChanged() {
            if (!samples || currentBottom == 0 || animationScale <= 0) return;
            if (!visibleFrame.calibrated()) {
                if (running == null) rememberVisibleFrame();
                return;
            }
            if (running != null && lastSampleTime != 0 && SystemClock.uptimeMillis() - lastSampleTime < 64) return;
            root.getWindowVisibleDisplayFrame(displayFrame);
            int inset = visibleFrame.changedInset(root.getWidth(), root.getHeight(), displayFrame.bottom);
            if (inset < 0) return;
            sendSample(inset, "window");
            if (running == null && inset == currentBottom) {
                lastRest = -1;
                sendPosition(currentBottom, false);
            }
        }

        private void sendSample(int inset, String source) {
            if (traceOpenInset > inset) markTrace(true);
            chat.postMessage("{\"type\":\"chat.ime\",\"phase\":\"sample\",\"bottom\":" + inset
                + ",\"source\":\"" + source + "\",\"at\":" + System.currentTimeMillis() + ",\"duration\":" + lastDuration + "}");
        }

        private int keyboardOverlap(WindowInsetsCompat insets) {
            int safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()).bottom;
            return Math.max(0, insets.getInsets(WindowInsetsCompat.Type.ime()).bottom - safe);
        }

        private void sendPosition(int bottom, boolean moving) {
            if (samples && !moving && bottom == lastRest) return;
            if (traceMarker != null) {
                if (bottom < traceOpenInset) markTrace(true);
                if (!moving && bottom > 0) {
                    traceOpenInset = bottom;
                    markTrace(false);
                }
            }
            lastRest = moving ? -1 : bottom;
            chat.postMessage("{\"type\":\"chat.ime\",\"phase\":\"" + (moving ? "move" : "rest")
                + "\",\"bottom\":" + bottom + ",\"at\":" + System.currentTimeMillis() + ",\"duration\":" + lastDuration + "}");
        }

        @Override
        public void onPrepare(@NonNull WindowInsetsAnimationCompat animation) {
            if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) == 0) return;
            beginAnimation(animation);
        }

        private void beginAnimation(WindowInsetsAnimationCompat animation) {
            if (traceOpenInset > 0 && currentBottom == traceOpenInset) markTrace(true);
            running = animation;
            startRawBottom = rawImeBottom;
            usingSystemCurve = false;
            lastSampleTime = 0;
            lastRest = -1;
            lastDuration = Math.max(0, Math.round(animation.getDurationMillis() * animationScale));
            // 网页先保住当前画面并准备图层，等系统给出终点才开始位移。
            if (chat != null) chat.postMessage("{\"type\":\"chat.ime\",\"phase\":\"prepare\",\"bottom\":" + currentBottom
                + ",\"at\":" + System.currentTimeMillis() + "}");
        }

        @NonNull
        @Override
        public WindowInsetsAnimationCompat.BoundsCompat onStart(@NonNull WindowInsetsAnimationCompat animation,
            @NonNull WindowInsetsAnimationCompat.BoundsCompat bounds) {
            if (animation == running && targetInsets != null) {
                int target = targetImeBottom(targetInsets);
                // 有些宿主在 onStart 仍返回旧 Insets，但 bounds 已经给出了本次的另一端。
                if (target == startRawBottom && animation.getTypeMask() == WindowInsetsCompat.Type.ime()) {
                    int lower = bounds.getLowerBound().bottom;
                    int upper = bounds.getUpperBound().bottom;
                    if (startRawBottom == upper) target = lower;
                    else if (startRawBottom == lower) target = upper;
                }
                startChatCurve(target);
            }
            return bounds;
        }

        private void startChatCurve(int endRawBottom) {
            if (chat == null || running == null || usingSystemCurve || targetInsets == null) return;
            TimeInterpolator curve = running.getInterpolator();
            if (startRawBottom == endRawBottom || curve == null || running.getDurationMillis() <= 0) return;
            long duration = lastDuration;
            if (duration <= 0) return;
            int safeBottom = targetInsets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()).bottom;
            // 系统在布局回调中就给出了终点。提前交给网页合成器，省去额外一次原生绘制等待。
            int[] heights = new int[21];
            for (int i = 0; i < heights.length; i++) {
                float fraction = curve.getInterpolation((float) i / (heights.length - 1));
                int rawBottom = startRawBottom + Math.round((endRawBottom - startRawBottom) * fraction);
                heights[i] = Math.max(0, rawBottom - safeBottom);
            }
            usingSystemCurve = true;
            long sentAt = System.currentTimeMillis();
            long at = sentAt - Math.round(duration * running.getFraction());
            chat.postMessage("{\"type\":\"chat.ime\",\"phase\":\"start\",\"bottom\":" + heights[heights.length - 1]
                + ",\"duration\":" + duration + ",\"at\":" + at + ",\"sentAt\":" + sentAt
                + ",\"heights\":" + Arrays.toString(heights) + "}");
        }

        @NonNull
        @Override
        public WindowInsetsCompat onProgress(
            @NonNull WindowInsetsCompat insets,
            @NonNull List<WindowInsetsAnimationCompat> runningAnimations
        ) {
            if (samples && running == null) {
                // 兼容仅派发 progress / end 的宿主，不丢掉第一帧真实位移。
                for (WindowInsetsAnimationCompat animation : runningAnimations) {
                    if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) {
                        beginAnimation(animation);
                        break;
                    }
                }
            }
            if (running != null) {
                rawImeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                int next = keyboardOverlap(insets);
                if (chat == null) applyContentInsets(content, statusBarBackground, insets, true);
                else if (!usingSystemCurve && currentBottom != next) sendPosition(next, true);
                else if (samples && usingSystemCurve && currentBottom != next) {
                    // 首个真实位置立即发送，其后只稀疏校时；网页合成器负责两次回调间的帧。
                    long now = SystemClock.uptimeMillis();
                    if (lastSampleTime == 0 || now - lastSampleTime >= 48) {
                        lastSampleTime = now;
                        sendSample(next, "insets");
                    }
                }
                currentBottom = next;
            }
            return withoutHandledIme(insets);
        }

        @Override
        public void onEnd(@NonNull WindowInsetsAnimationCompat animation) {
            if (running != animation) return;
            running = null;
            usingSystemCurve = false;
            ViewCompat.requestApplyInsets(root);
        }
    }

    @NonNull
    private static WindowInsetsCompat withoutHandledIme(WindowInsetsCompat insets) {
        int ime = WindowInsetsCompat.Type.ime();
        if (!insets.isVisible(ime) && Insets.NONE.equals(insets.getInsets(ime))) return insets;
        // IME 已交给聊天合成层或在这里完成布局避让，子视图继续接收系统栏。
        return new WindowInsetsCompat.Builder(insets)
            .setInsets(ime, Insets.NONE)
            .setVisible(ime, false)
            .build();
    }

    private static void applyContentInsets(View content, View statusBarBackground, WindowInsetsCompat insets,
        boolean resizeForIme) {
        Insets safeArea = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        int keyboardBottom = resizeForIme ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
        updateMargins(content, safeArea.left, safeArea.top, safeArea.right, Math.max(safeArea.bottom, keyboardBottom));
        updateStatusBarHeight(statusBarBackground, safeArea.top);
    }

    /**
     * 系统是否处于深色模式。
     *
     * 参数放宽到 Context（Activity 本身就是 Context，既有调用不受影响）：WebViewSupport.configure
     * 只拿得到 webView.getContext()，也需要这个判断去给 UA 打系统主题标记。
     *
     * 这是判断系统深色唯一可靠的来源 —— 框架层的 uiMode，不经过 WebView。WebView 的
     * `prefers-color-scheme` 只反映宿主主题的 isLightTheme，且在旧 API 下会被 setForceDark 钉死，
     * 都不能用来判断系统开关。
     */
    static boolean isNightMode(Context context) {
        int nightMode = context.getResources().getConfiguration().uiMode
            & Configuration.UI_MODE_NIGHT_MASK;
        return nightMode == Configuration.UI_MODE_NIGHT_YES;
    }

    /**
     * 系统当前是否深色，读全局系统资源而不是某个 Context 的。
     *
     * Activity / Application 的 Resources 持有各自的配置副本，更新时机滞后于系统：在
     * onResume、onWindowFocusChanged 这类时刻用 isNightMode(this) 可能仍读到切换「前」的值，
     * 而某些 ROM 干脆不回调 onConfigurationChanged，那份副本会一直不刷新。
     * Resources.getSystem() 拿的是系统级配置，不受这些副本影响。
     *
     * 本应用没有用 UiModeManager 覆盖过 uiMode，所以系统级值就是我们要的「系统深色开关」。
     */
    static boolean isSystemNightMode() {
        int nightMode = Resources.getSystem().getConfiguration().uiMode
            & Configuration.UI_MODE_NIGHT_MASK;
        return nightMode == Configuration.UI_MODE_NIGHT_YES;
    }

    static void applySystemBarTheme(
        Activity activity,
        View root,
        View statusBarBackground,
        boolean isNight
    ) {
        int backgroundColor = activity.getColor(
            isNight ? R.color.system_bar_night : R.color.system_bar_day
        );
        statusBarBackground.setBackgroundColor(backgroundColor);

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(activity.getWindow(), root);
        controller.setAppearanceLightStatusBars(!isNight);
        controller.setAppearanceLightNavigationBars(!isNight);
    }

    private static void updateMargins(
        View view,
        int left,
        int top,
        int right,
        int bottom
    ) {
        ViewGroup.LayoutParams rawParams = view.getLayoutParams();
        if (!(rawParams instanceof ViewGroup.MarginLayoutParams)) {
            return;
        }
        ViewGroup.MarginLayoutParams params = (ViewGroup.MarginLayoutParams) rawParams;
        if (
            params.leftMargin == left
                && params.topMargin == top
                && params.rightMargin == right
                && params.bottomMargin == bottom
        ) {
            return;
        }
        params.setMargins(left, top, right, bottom);
        view.setLayoutParams(params);
    }

    private static void updateStatusBarHeight(View statusBarBackground, int height) {
        ViewGroup.LayoutParams params = statusBarBackground.getLayoutParams();
        if (params.height == height) {
            return;
        }
        params.height = height;
        statusBarBackground.setLayoutParams(params);
    }
}
