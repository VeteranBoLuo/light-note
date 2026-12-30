package top.boluo66.lightnote;

import java.net.URI;
import java.net.URISyntaxException;

/** Only hand off payment pages opened by the main WebView. Never dispatch arbitrary app schemes. */
final class CheckoutLink {
    private CheckoutLink() {}

    static boolean isPaymentPage(String url) {
        if (url == null) return false;
        try {
            URI uri = new URI(url);
            if (!"https".equals(uri.getScheme()) || uri.getRawFragment() != null
                    || uri.getRawUserInfo() != null || uri.getPort() != -1 || uri.getHost() == null) return false;
            String host = uri.getHost();
            String query = "&" + uri.getRawQuery() + "&";
            if ("openapi.alipay.com".equals(host) || "openapi-sandbox.dl.alipaydev.com".equals(host)) {
                return "/gateway.do".equals(uri.getRawPath()) && query.contains("&method=alipay.trade.wap.pay&");
            }
            return ("ifdian.net".equals(host) || "www.ifdian.net".equals(host) || "afdian.com".equals(host))
                && "/order/create".equals(uri.getRawPath())
                && (query.contains("&custom_order_id=") || query.contains("&custom_price="));
        } catch (URISyntaxException ignored) {
            return false;
        }
    }
}
