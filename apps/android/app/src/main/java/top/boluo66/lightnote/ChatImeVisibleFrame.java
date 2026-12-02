package top.boluo66.lightnote;

/** 部分宿主会先移动可见窗口边界，再派发 IME Insets。只使用同一尺寸窗口中校准过的边界。 */
final class ChatImeVisibleFrame {
    private int width;
    private int height;
    private int closedBottom;
    private int openBottom;
    private int openInset;
    private int lastInset;

    boolean calibrated() {
        return openInset > 0;
    }

    void closed(int width, int height, int bottom) {
        this.width = width;
        this.height = height;
        closedBottom = bottom;
        openInset = 0;
    }

    void opened(int width, int height, int bottom, int inset, int tolerance) {
        openInset = 0;
        if (this.width != width || this.height != height || inset <= 0) return;
        int travel = closedBottom - bottom;
        if (travel <= tolerance || Math.abs(travel - inset) > tolerance) return;
        openBottom = bottom;
        lastInset = openInset = inset;
    }

    int changedInset(int width, int height, int bottom) {
        if (this.width != width || this.height != height) {
            closed(0, 0, 0);
            return -1;
        }
        if (openInset == 0 || bottom < openBottom || bottom > closedBottom) return -1;
        int inset = Math.round((float) (closedBottom - bottom) / (closedBottom - openBottom) * openInset);
        if (lastInset == inset) return -1;
        lastInset = inset;
        return inset;
    }
}
