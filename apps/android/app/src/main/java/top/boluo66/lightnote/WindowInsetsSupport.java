package top.boluo66.lightnote;

import android.app.Activity;
import android.content.Context;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Color;
import android.os.Build;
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

import java.util.List;

final class WindowInsetsSupport {
    private WindowInsetsSupport() {
    }

    static void apply(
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

        ImeInsetsAnimation imeAnimation = new ImeInsetsAnimation(root, content, statusBarBackground);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            ViewCompat.setWindowInsetsAnimationCallback(root, imeAnimation);
        }
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, windowInsets) -> {
            if (imeAnimation.running == null) {
                applyContentInsets(content, statusBarBackground, windowInsets);
            }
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
    }

    private static final class ImeInsetsAnimation extends WindowInsetsAnimationCompat.Callback {
        private final View root;
        private final View content;
        private final View statusBarBackground;
        private WindowInsetsAnimationCompat running;

        ImeInsetsAnimation(View root, View content, View statusBarBackground) {
            super(DISPATCH_MODE_CONTINUE_ON_SUBTREE);
            this.root = root;
            this.content = content;
            this.statusBarBackground = statusBarBackground;
        }

        @Override
        public void onPrepare(@NonNull WindowInsetsAnimationCompat animation) {
            // 应用初次收到的 Insets 已是终点。先保留当前布局，随后由系统动画逐帧调整可视高度。
            if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) running = animation;
        }

        @NonNull
        @Override
        public WindowInsetsCompat onProgress(
            @NonNull WindowInsetsCompat insets,
            @NonNull List<WindowInsetsAnimationCompat> runningAnimations
        ) {
            if (running != null) applyContentInsets(content, statusBarBackground, insets);
            return withoutHandledIme(insets);
        }

        @Override
        public void onEnd(@NonNull WindowInsetsAnimationCompat animation) {
            if (running != animation) return;
            running = null;
            ViewCompat.requestApplyInsets(root);
        }
    }

    @NonNull
    private static WindowInsetsCompat withoutHandledIme(WindowInsetsCompat insets) {
        int ime = WindowInsetsCompat.Type.ime();
        if (!insets.isVisible(ime) && Insets.NONE.equals(insets.getInsets(ime))) return insets;
        // 原生已用键盘遮挡量调整 WebView 的边界。只清除已处理的 IME，系统栏仍照常传给子视图。
        return new WindowInsetsCompat.Builder(insets)
            .setInsets(ime, Insets.NONE)
            .setVisible(ime, false)
            .build();
    }

    private static void applyContentInsets(View content, View statusBarBackground, WindowInsetsCompat insets) {
        Insets safeArea = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        int keyboardBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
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
