import { describe, expect, it, vi } from 'vitest';
import { normalizeAfdianPackageCheckoutUrl, openAfdianDonation, openAfdianPackageCheckout } from './support';

const PLAN = 'a'.repeat(32);
const SKU = 'b'.repeat(32);
const TOKEN = 'c'.repeat(43);
const LINE = { sku_id: SKU, count: 1 };
const BASE = 'https://ifdian.net/order/create';

function checkout(overrides: Record<string, string> = {}) {
  return (
    BASE +
    '?' +
    new URLSearchParams({
      product_type: '1',
      plan_id: PLAN,
      sku: JSON.stringify([LINE]),
      custom_order_id: TOKEN,
      ...overrides,
    })
  );
}

describe('爱发电固定商品入口', () => {
  it('在官方地址打开绑定了归属凭证的单件商品', () => {
    const opener = vi.fn();
    const url = checkout();
    expect(normalizeAfdianPackageCheckoutUrl(url)).toBe(url);
    expect(openAfdianPackageCheckout(url, opener)).toBe(true);
    expect(opener).toHaveBeenCalledWith(url, '_blank', 'noopener,noreferrer');
  });

  it.each([
    'https://afdian.com/a/lightnote',
    BASE + '?user_id=' + PLAN + '&custom_price=50&custom_order_id=' + TOKEN,
    checkout({ product_type: '0' }),
    checkout({ custom_order_id: '' }),
    checkout({ sku: JSON.stringify([{ ...LINE, count: 2 }]) }),
    checkout({ sku: JSON.stringify([LINE, LINE]) }),
    checkout({ sku: JSON.stringify([{ ...LINE, sku_id: 'invalid' }]) }),
    checkout({ custom_price: '50' }),
    checkout() + '&plan_id=' + PLAN,
    checkout().replace('ifdian.net', 'ifdian.net.example.com'),
    checkout().replace('https:', 'http:'),
  ])('拒绝不符合固定单件结算的地址 %#', (url) => {
    const opener = vi.fn();
    expect(openAfdianPackageCheckout(url, opener)).toBe(false);
    expect(opener).not.toHaveBeenCalled();
  });
});

describe('爱发电自愿赞助', () => {
  it.each([1, 1.37, 6, 18, 50])('将 %s 元带入创作者自选发电页', (amount) => {
    const open = vi.fn();
    expect(openAfdianDonation(amount, open)).toBe(true);
    const url = new URL(open.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://afdian.com/order/create');
    expect([...url.searchParams.keys()].sort()).toEqual(['custom_price', 'user_id']);
    expect(url.searchParams.get('custom_price')).toBe(String(amount));
    expect(url.searchParams.get('user_id')).toMatch(/^[a-f0-9]{32}$/);
  });

  it.each([0, 0.99, 1.001, 50.01, Infinity, NaN])('拒绝无效金额 %s', (amount) => {
    const open = vi.fn();
    expect(openAfdianDonation(amount, open)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});
