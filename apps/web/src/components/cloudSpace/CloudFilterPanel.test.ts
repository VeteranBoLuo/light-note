import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN-core';
import { CLOUD_FILE_CATEGORY_ORDER as categories, type CloudFileCategory } from '@/constants/cloudFileCategory';
import CloudFilterPanel from './CloudFilterPanel.vue';

const cloud = vi.hoisted(() => ({ typeCheckValue: [] as CloudFileCategory[], pendingOnly: false }));
vi.mock('@/store', () => ({ cloudSpaceStore: () => cloud }));

let cleanup: () => void;
afterEach(() => cleanup());

function mountFilter(types: CloudFileCategory[] = [...categories], pending = false) {
  cloud.typeCheckValue = types;
  cloud.pendingOnly = pending;
  const apply = vi.fn();
  const host = document.createElement('div');
  const app = createApp({ render: () => h(CloudFilterPanel, { onApply: apply }) });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.mount(host);
  cleanup = () => app.unmount();
  const choice = (name: string) =>
    Array.from(host.querySelectorAll('button')).find((el) => el.textContent?.trim() === name)!;
  return { host, choice, apply };
}

it('不限时可直接选择单个类型，追加选择和待整理开关仅在应用时提交', async () => {
  const { host, choice, apply } = mountFilter();
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
  choice('PDF').click();
  await nextTick();
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
  expect(choice('PDF').getAttribute('aria-pressed')).toBe('true');
  choice('Word').click();
  host.querySelector<HTMLElement>('[role="switch"]')!.click();
  await nextTick();
  expect(cloud.typeCheckValue).toEqual(categories);
  expect(cloud.pendingOnly).toBe(false);
  choice('应用筛选').click();
  expect(cloud.typeCheckValue).toEqual(['pdf', 'word']);
  expect(cloud.pendingOnly).toBe(true);
  expect(apply).toHaveBeenCalledTimes(1);
});

it('取消最后一个类型时查询使用全部类型，保留独立的待整理条件', () => {
  const { choice } = mountFilter(['pdf'], true);
  choice('PDF').click();
  choice('应用筛选').click();
  expect(cloud.typeCheckValue).toEqual(categories);
  expect(cloud.pendingOnly).toBe(true);
});

it('重置不提前改变当前结果，应用后清除全部筛选', async () => {
  const { choice, host } = mountFilter(['word', 'pdf'], true);
  choice('重置').click();
  await nextTick();
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
  expect(host.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
  expect(cloud.typeCheckValue).toEqual(['word', 'pdf']);
  expect(cloud.pendingOnly).toBe(true);
  choice('应用筛选').click();
  expect(cloud.typeCheckValue).toEqual(categories);
  expect(cloud.pendingOnly).toBe(false);
});
