package top.boluo66.lightnote;

import static org.junit.Assert.*;
import org.junit.Test;

public class ChatImeVisibleFrameTest {
    @Test public void followsAnIndependentlyMovingFrameOnlyAfterBothRestingPositionsAgree() {
        ChatImeVisibleFrame frame = new ChatImeVisibleFrame();
        frame.closed(450, 960, 940);
        frame.opened(450, 960, 940, 350, 20);
        assertEquals(-1, frame.changedInset(450, 960, 915));
        frame.opened(450, 960, 580, 350, 20);
        assertEquals(175, frame.changedInset(450, 960, 760));
        assertEquals(-1, frame.changedInset(450, 960, 760));
        assertEquals(350, frame.changedInset(450, 960, 580));
        assertEquals(-1, frame.changedInset(450, 960, 540));
        assertEquals(0, frame.changedInset(450, 960, 940));
        assertEquals(-1, frame.changedInset(960, 450, 430));
        assertEquals(-1, frame.changedInset(450, 960, 810));
        frame.closed(960, 450, 430);
        assertEquals(-1, frame.changedInset(450, 960, 810));
    }

    @Test public void discardsCalibrationWhenKeyboardModeChangesButDisplayFrameDoesNotMatch() {
        ChatImeVisibleFrame frame = new ChatImeVisibleFrame();
        frame.closed(450, 960, 940);
        frame.opened(450, 960, 580, 350, 20);
        frame.opened(450, 960, 580, 190, 20);
        assertFalse(frame.calibrated());
        assertEquals(-1, frame.changedInset(450, 960, 760));
    }
}
