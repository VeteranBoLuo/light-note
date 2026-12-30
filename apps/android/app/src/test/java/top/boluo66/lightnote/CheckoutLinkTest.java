package top.boluo66.lightnote;

import org.junit.Test;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class CheckoutLinkTest {
    @Test public void checkoutPagesOnly() {
        String wap = "/gateway.do?app_id=example&method=alipay.trade.wap.pay&sign=example";
        assertTrue(CheckoutLink.isPaymentPage("https://openapi.alipay.com" + wap));
        assertTrue(CheckoutLink.isPaymentPage("https://openapi-sandbox.dl.alipaydev.com" + wap));
        assertTrue(CheckoutLink.isPaymentPage("https://ifdian.net/order/create?custom_order_id=example"));
        assertTrue(CheckoutLink.isPaymentPage("https://afdian.com/order/create?custom_price=20"));
        assertFalse(CheckoutLink.isPaymentPage("https://openapi.alipay.com.evil.example" + wap));
        assertFalse(CheckoutLink.isPaymentPage("https://openapi.alipay.com" + wap.replace("wap", "page")));
        assertFalse(CheckoutLink.isPaymentPage("https://user@ifdian.net/order/create?custom_order_id=example"));
        assertFalse(CheckoutLink.isPaymentPage("http://afdian.com/order/create?custom_price=20"));
        assertFalse(CheckoutLink.isPaymentPage("https://afdian.com/profile"));
        assertFalse(CheckoutLink.isPaymentPage("alipays://platformapi/startapp"));
    }
}
