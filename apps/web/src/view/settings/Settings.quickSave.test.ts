import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createI18n } from 'vue-i18n';
import { BROWSER_EXTENSION_LANDING_PATH } from '@/config/browserExtension';
import icon from '@/config/icon';
import zhCN from '@/i18n/locales/zh-CN-core';
import SettingsBrowserCapture from './components/SettingsBrowserCapture.vue';

vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));

const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'components/SettingsBrowserCapture.vue'), 'utf8');
const zhLocaleSource = readFileSync(resolve(process.cwd(), 'src/i18n/locales/zh-CN-core.ts'), 'utf8');
const enLocaleSource = readFileSync(resolve(process.cwd(), 'src/i18n/locales/en-US-core.ts'), 'utf8');

describe('设置页浏览器收集入口', () => {
  it('插件卡片仅保留一个新标签页介绍入口，书签栏收藏独立展示', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const host = document.createElement('div');
    const app = createApp(SettingsBrowserCapture);
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
    try {
      app.mount(host);
      const buttons = host.querySelectorAll<HTMLButtonElement>('article:first-child button');
      expect(buttons).toHaveLength(1);
      expect(buttons[0].textContent).toContain('查看插件介绍');
      expect(icon.noteTree.openPage).toBeTruthy();
      expect(icon.noteTree.openPage).not.toBe(icon.nullImg);
      expect(host.querySelector('article:last-child a[draggable="true"]')).not.toBeNull();
      buttons[0].click();
      expect(open).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledWith(BROWSER_EXTENSION_LANDING_PATH, '_blank', 'noopener,noreferrer');
    } finally {
      app.unmount();
      open.mockRestore();
    }
  });

  it('书签名称只包含本地化标题，不把装饰图标拖进浏览器书签栏', () => {
    const anchor = source.match(/<a\s+ref="bmRef"[\s\S]*?<\/a>/u)?.[0];

    expect(anchor).toBeTruthy();
    expect(anchor).toContain(`v-text="t('settings.quickSaveBtn')"`);
    expect(anchor).not.toMatch(/[\p{Extended_Pictographic}\uFE0F]/u);
    expect(anchor).not.toContain('<SvgIcon');
    expect(zhLocaleSource).toContain("quickSaveBtn: '轻笺收藏'");
    expect(enLocaleSource).toContain("quickSaveBtn: 'Save to LightNote'");
  });

  it('仍保留 javascript bookmarklet，避免为 favicon 改成普通网址后丢失当前页面上下文', () => {
    expect(source).toContain('javascript:(function(){');
    expect(source).toContain("window.getSelection?window.getSelection():'')");
    expect(source).toContain("window.open(o+'/quick-save?u='+u+'&t='+t+'&d='+s");
  });
});
