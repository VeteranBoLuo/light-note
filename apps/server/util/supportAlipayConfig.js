export { SUPPORT_PAYMENT_MAX_CNY as ALIPAY_PC_MAX_AMOUNT } from '@lightnote/shared';

export function getSupportAlipayConfig(env = process.env) {
  const mode = env.SUPPORT_ALIPAY_MODE;
  const sandbox = mode === 'sandbox' && env.LIGHTNOTE_RUNTIME_ENV === 'local' && env.LIGHTNOTE_LOCAL_TEST === '1';
  const production = mode === 'production' && env.LIGHTNOTE_RUNTIME_ENV === 'production';
  if (!sandbox && !production) return null;

  const appId = env.SUPPORT_ALIPAY_APP_ID || '';
  const sellerId = env.SUPPORT_ALIPAY_SELLER_ID || '';
  const privateKeyPath = env.SUPPORT_ALIPAY_PRIVATE_KEY_PATH;
  const publicKeyPath = env.SUPPORT_ALIPAY_PUBLIC_KEY_PATH;
  if (!/^\d{16}$/.test(appId) || !/^\d{16}$/.test(sellerId) || !privateKeyPath || !publicKeyPath) return null;

  let site;
  try {
    site = new URL(env.SUPPORT_ALIPAY_SITE_ORIGIN || '');
  } catch {
    return null;
  }
  if (site.username || site.password || site.pathname !== '/' || site.search || site.hash) return null;
  if (sandbox && (!['localhost', '127.0.0.1'].includes(site.hostname) || site.protocol !== 'http:')) return null;
  if (production && (site.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)))
    return null;

  return {
    mode,
    appId,
    sellerId,
    privateKeyPath,
    publicKeyPath,
    siteOrigin: site.origin,
    gateway: sandbox ? 'https://openapi-sandbox.dl.alipaydev.com/gateway.do' : 'https://openapi.alipay.com/gateway.do',
    wapEnabled: env.SUPPORT_ALIPAY_WAP_ENABLED === 'true' || (sandbox && env.SUPPORT_ALIPAY_WAP_ENABLED == null),
    checkoutEnabled: sandbox || env.SUPPORT_ALIPAY_PRODUCTION_ENABLED === 'true',
    verificationUserId: production ? (env.SUPPORT_ALIPAY_VERIFICATION_USER_ID || '').trim() : '',
    notifyUrl: production ? new URL('/api/support/alipay/notify', site).href : '',
  };
}

export function canOpenAlipayCheckout(config, userId) {
  return Boolean(config && (config.checkoutEnabled || (userId && config.verificationUserId === userId)));
}
