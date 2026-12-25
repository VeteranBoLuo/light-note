import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import type { BookmarkHealthReason } from '@/api/organizeApi';
import en from '@/i18n/locales/en-US';
import zh from '@/i18n/locales/zh-CN';
import { useBookmarkHealthReason } from './useBookmarkHealthReason';

// 与服务端 util/linkHealth.js 的 describeHealth 保持一致
const REASONS: Record<BookmarkHealthReason, true> = {
  http_missing: true,
  page_missing: true,
  domain_missing: true,
  domain_unconfirmed: true,
  dns_error: true,
  timeout: true,
  connection: true,
  certificate: true,
  server_error: true,
  redirect: true,
  invalid_url: true,
  local: true,
  other: true,
};
let app: App;
function setup(locale: 'zh-CN' | 'en-US') {
  let reason!: ReturnType<typeof useBookmarkHealthReason>;
  app = createApp({
    setup() {
      reason = useBookmarkHealthReason();
      return () => null;
    },
  });
  app.use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zh, 'en-US': en } }));
  app.mount(document.createElement('div'));
  return reason;
}
afterEach(() => app.unmount());

describe('失效检查的原因说明', () => {
  it.each(['zh-CN', 'en-US'] as const)('%s 下每种原因都有各自的名称', (locale) => {
    const { reasonLabel } = setup(locale);
    const labels = Object.keys(REASONS).map((reason) => reasonLabel(reason as BookmarkHealthReason));
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.filter((label) => label.includes('organize.'))).toEqual([]);
  });

  it('网站给出状态码时一并显示，内部错误码不展示', () => {
    const { itemReasonLabel, reasonHint } = setup('zh-CN');
    expect(itemReasonLabel({ reason: 'server_error', observedCode: '521' })).toBe('网站暂时打不开（521）');
    expect(itemReasonLabel({ reason: 'timeout', observedCode: 'ECONNABORTED' })).toBe('连接超时');
    expect(reasonHint('http_missing')).toBe('');
    expect(reasonHint('domain_unconfirmed')).toContain('自动再查一次');
  });

  it('不认识的原因按没有明确结果显示', () => {
    const { itemReasonLabel, reasonHint } = setup('zh-CN');
    const unknown = 'brand_new' as BookmarkHealthReason;
    expect(itemReasonLabel({ reason: unknown, observedCode: null })).toBe('没有明确结果');
    expect(itemReasonLabel({ reason: null })).toBe('没有明确结果');
    expect(reasonHint(unknown)).toBe('');
  });
});
