import { AFDIAN_CHECKOUT_OPTIONS, parseDonationAmount } from '@lightnote/shared';

const AFDIAN_ORDER_HOSTS = new Set(['ifdian.net', 'www.ifdian.net']);
const AFDIAN_ORDER_PATH = '/order/create';
const AFDIAN_ID_PATTERN = /^[0-9a-f]{32}$/i;
const AFDIAN_PRODUCT_QUERY_KEYS = ['product_type', 'plan_id', 'sku', 'custom_order_id'];

export function normalizeAfdianPackageCheckoutUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';

  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      !AFDIAN_ORDER_HOSTS.has(url.hostname) ||
      url.pathname !== AFDIAN_ORDER_PATH
    )
      return '';

    const params = url.searchParams;
    if (
      Array.from(params).length !== AFDIAN_PRODUCT_QUERY_KEYS.length ||
      AFDIAN_PRODUCT_QUERY_KEYS.some((key) => params.getAll(key).length !== 1)
    )
      return '';

    const planId = params.get('plan_id') || '';
    const token = params.get('custom_order_id') || '';
    const raw = params.get('sku') || '';
    if (
      params.get('product_type') !== '1' ||
      !AFDIAN_ID_PATTERN.test(planId) ||
      !/^[A-Za-z0-9_-]{32,128}$/.test(token) ||
      raw.length > 128
    )
      return '';

    const lines = JSON.parse(raw);
    const item = Array.isArray(lines) && lines.length === 1 ? lines[0] : null;
    if (item?.count !== 1 || typeof item.sku_id !== 'string' || !AFDIAN_ID_PATTERN.test(item.sku_id)) return '';

    params.set('plan_id', planId.toLowerCase());
    params.set('sku', JSON.stringify([{ sku_id: item.sku_id.toLowerCase(), count: 1 }]));
    return url.toString();
  } catch {
    return '';
  }
}

type ExternalWindowOpener = (url: string, target: string, features: string) => unknown;

function openNewPage(url: string, openWindow?: ExternalWindowOpener): boolean {
  const opener =
    openWindow ||
    (typeof window !== 'undefined'
      ? (targetUrl: string, target: string, features: string) => window.open(targetUrl, target, features)
      : null);
  if (!opener) return false;
  opener(url, '_blank', 'noopener,noreferrer');
  return true;
}

export function openAfdianDonation(amount: number, opener?: ExternalWindowOpener): boolean {
  const price = parseDonationAmount(amount);
  const creator = AFDIAN_CHECKOUT_OPTIONS.find((option) => option.key === 'custom')?.creatorId;
  if (price === null || !creator) return false;
  const url = new URL('https://afdian.com/order/create');
  url.searchParams.set('user_id', creator);
  url.searchParams.set('custom_price', String(price));
  return openNewPage(url.href, opener);
}

/** 新版 Android 将支付页交给系统浏览器，保留原订单弹窗。 */
export function openAfdianPackageCheckout(value: unknown, openWindow?: ExternalWindowOpener): boolean {
  const url = normalizeAfdianPackageCheckoutUrl(value);
  return Boolean(url) && openNewPage(url, openWindow);
}

export function normalizeAlipayQrCheckoutUrl(value: unknown): string {
  return normalizeAlipayLink(value);
}

export function normalizeAlipayWapCheckoutUrl(value: unknown, intentId: string): string {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(intentId)) return '';
  return normalizeAlipayLink(value, intentId);
}

export function openAlipayWapCheckout(value: unknown, intentId: string): boolean {
  const url = normalizeAlipayWapCheckoutUrl(value, intentId);
  return Boolean(url) && openNewPage(url);
}

function normalizeAlipayLink(value: unknown, wapOrder?: string): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    const validGateway = ['https://openapi.alipay.com', 'https://openapi-sandbox.dl.alipaydev.com'].includes(
      url.origin,
    );
    if (!validGateway || url.username || url.password || url.hash || url.pathname !== '/gateway.do') return '';
    const params = url.searchParams;
    const method = wapOrder ? 'alipay.trade.wap.pay' : 'alipay.trade.page.pay';
    if (params.getAll('method').length !== 1 || params.get('method') !== method ||
        params.getAll('biz_content').length !== 1) return '';
    const details = JSON.parse(params.get('biz_content') || '');
    if (wapOrder) {
      const target = new URL(params.get('return_url') || '');
      const sandbox = url.hostname === 'openapi-sandbox.dl.alipaydev.com';
      const trusted = sandbox
        ? target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname)
        : target.protocol === 'https:' && target.origin === window.location.origin;
      if (!trusted || target.username || target.password || target.hash || target.pathname !== '/store' ||
          target.search !== '?paymentOrder=' + wapOrder || params.getAll('return_url').length !== 1 ||
          details?.quit_url !== target.href || details.product_code !== 'QUICK_WAP_WAY' ||
          details.out_trade_no !== 'LN_' + wapOrder.replaceAll('-', '') || !params.get('sign')) return '';
    } else if (params.has('return_url') || details?.qr_pay_mode !== '4') return '';
    return url.href;
  } catch {
    return '';
  }
}
