package top.boluo66.lightnote;

import android.animation.TimeInterpolator;
import android.app.Activity;
import android.content.Context;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Color;
import android.os.Build;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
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

        ImeInsetsAnimation(Window window, View root, View content, View statusBarBackground) {
            super(DISPATCH_MODE_CONTINUE_ON_SUBTREE);
            this.window = window;
            this.root = root;
            this.content = content;
            this.statusBarBackground = statusBarBackground;
        }

        void setChatClient(JavaScriptReplyProxy client) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || chat == client) return;
            chat = client;
            usingSystemCurve = false;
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
                if (chat != null) sendPosition(currentBottom, false);
            } else {
                startChatCurve(insets);
            }
        }

        private int keyboardOverlap(WindowInsetsCompat insets) {
            int safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()).bottom;
            return Math.max(0, insets.getInsets(WindowInsetsCompat.Type.ime()).bottom - safe);
        }

        private void sendPosition(int bottom, boolean moving) {
            chat.postMessage("{\"type\":\"chat.ime\",\"phase\":\"" + (moving ? "move" : "rest")
                + "\",\"bottom\":" + bottom + "}");
        }

        @Override
        public void onPrepare(@NonNull WindowInsetsAnimationCompat animation) {
            if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) == 0) return;
            running = animation;
            startRawBottom = rawImeBottom;
            usingSystemCurve = false;
            // 网页先保住当前画面并准备图层，等系统给出终点才开始位移。
            if (chat != null) chat.postMessage("{\"type\":\"chat.ime\",\"phase\":\"prepare\",\"bottom\":" + currentBottom + "}");
        }

        @NonNull
        @Override
        public WindowInsetsAnimationCompat.BoundsCompat onStart(@NonNull WindowInsetsAnimationCompat animation,
            @NonNull WindowInsetsAnimationCompat.BoundsCompat bounds) {
            if (animation == running && targetInsets != null) startChatCurve(targetInsets);
            return bounds;
        }

        private void startChatCurve(WindowInsetsCompat insets) {
            if (chat == null || running == null || usingSystemCurve) return;
            int endRawBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            TimeInterpolator curve = running.getInterpolator();
            if (startRawBottom == endRawBottom || curve == null || running.getDurationMillis() <= 0) return;
            float scale = Settings.Global.getFloat(root.getContext().getContentResolver(),
                Settings.Global.ANIMATOR_DURATION_SCALE, 1f);
            long duration = Math.round(running.getDurationMillis() * scale);
            if (duration <= 0) return;
            int safeBottom = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()).bottom;
            // 系统在布局回调中就给出了终点。提前交给网页合成器，省去额外一次原生绘制等待。
            int[] heights = new int[21];
            for (int i = 0; i < heights.length; i++) {
                float fraction = curve.getInterpolation((float) i / (heights.length - 1));
                int rawBottom = startRawBottom + Math.round((endRawBottom - startRawBottom) * fraction);
                heights[i] = Math.max(0, rawBottom - safeBottom);
            }
            usingSystemCurve = true;
            long at = System.currentTimeMillis() - Math.round(duration * running.getFraction());
            chat.postMessage("{\"type\":\"chat.ime\",\"phase\":\"start\",\"bottom\":" + heights[heights.length - 1]
                + ",\"duration\":" + duration + ",\"at\":" + at + ",\"heights\":" + Arrays.toString(heights) + "}");
        }

        @NonNull
        @Override
        public WindowInsetsCompat onProgress(
            @NonNull WindowInsetsCompat insets,
            @NonNull List<WindowInsetsAnimationCompat> runningAnimations
        ) {
            if (running != null) {
                rawImeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                int next = keyboardOverlap(insets);
                if (chat == null) applyContentInsets(content, statusBarBackground, insets, true);
                else if (!usingSystemCurve && currentBottom != next) sendPosition(next, true);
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
