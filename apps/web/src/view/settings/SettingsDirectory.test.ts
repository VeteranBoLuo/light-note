import { createApp, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { describe, expect, it, vi } from 'vitest';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import SettingsDirectory from './SettingsDirectory.vue';
import { settingsEntries } from './settingsSearch';
import { visibleSettingsSections } from './settingsRegistry';

const desktop = {
  guest: false,
  mobile: false,
  desktop: true,
  push: true,
  manor: true,
  admin: false,
  root: false,
  android: false,
};

describe('设置目录搜索', () => {
  it('访客、手机与代管账号只提供当前可见的入口', () => {
    const visitor = settingsEntries({ ...desktop, guest: true, mobile: true, desktop: false, manor: false });
    expect(visitor.some((e) => e.focus === 'mobileBookmarkView')).toBe(true);
    expect(settingsEntries(desktop).some((e) => e.focus === 'mobileBookmarkView')).toBe(false);
    expect(visitor.some((e) => e.section === 'account' || e.section === 'export' || e.panel === 'browser')).toBe(false);
    for (const key of ['density', 'browser', 'quiet-hours', 'chat', 'install', 'daily-brief', 'manor', 'manorEntryDot', 'authorize']) {
      expect(visitor.some((e) => e.focus === key)).toBe(false);
    }
    expect(settingsEntries({ ...desktop, admin: true }).some((e) => e.focus === 'daily-brief')).toBe(false);
    expect(settingsEntries(desktop).some((e) => e.panel === 'contract')).toBe(false);
    expect(settingsEntries({ ...desktop, root: true }).some((e) => e.panel === 'contract')).toBe(true);
  });

  it.each([
    ['zh-CN', '显示范围', '标签显示范围'],
    ['en-US', 'password', 'password'],
  ])('按当前语言搜索，回车进入对应字段 %s', async (locale, query, specific) => {
    const i18n = createI18n({ legacy: false, locale, messages: { 'zh-CN': zh, 'en-US': en } });
    const entries = settingsEntries(desktop);
    for (const entry of entries) {
      for (const key of [entry.key, entry.group, entry.alias])
        if (key) expect(i18n.global.te(key, locale), key).toBe(true);
    }
    const sections = visibleSettingsSections({ isGuest: false }).map((s) => ({
      ...s,
      title: i18n.global.t(s.titleKey),
      icon: '',
    }));
    const onSelect = vi.fn();
    const app = createApp({ render: () => h(SettingsDirectory, { sections, entries, mobile: false, onSelect }) });
    app.use(i18n);
    app.directive('auto-scrollbar', {});
    const root = document.createElement('div');
    document.body.append(root);
    try {
      app.mount(root);
      const input = root.querySelector('input')!;
      async function search(value: string) {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await nextTick();
      }
      await search(query);
      expect(root.querySelectorAll('.result')).toHaveLength(locale === 'zh-CN' ? 3 : 2);
      await search(specific);
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(onSelect).toHaveBeenCalledWith(
        expect.objectContaining(
          locale === 'zh-CN' ? { section: 'general', focus: 'tag-scope' } : { section: 'account', focus: 'password' },
        ),
      );
      await nextTick();
      expect(input.value).toBe('');
      await search(locale === 'zh-CN' ? '界面密度' : 'interface density');
      expect(root.querySelector('.result')?.textContent).toContain(i18n.global.t('settings.uiScale'));
      const targets = [
        ['深色', 'Dark mode', { focus: 'theme' }],
        ['夜间', 'Night', { focus: 'theme' }],
        ['快捷键', 'shortcuts', { focus: 'shortcuts' }],
        ['登录密码', 'Login password', { focus: 'password' }],
        ['GitHub', 'GitHub', { focus: 'binding' }],
        ['插件', 'extension', { panel: 'browser' }],
        ['随手收', 'bookmarklet', { panel: 'browser' }],
        ['mcp', 'MCP', { section: 'agent' }],
        ['红点', 'entry dot', { focus: 'manorEntryDot' }],
      ] as const;
      for (const [cn, en, target] of targets) {
        await search(locale === 'zh-CN' ? cn : en);
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining(target));
        await nextTick();
        expect(input.value).toBe('');
      }
      await search('no match 123');
      expect(root.querySelector('[role=status]')).toBeTruthy();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await nextTick();
      expect(root.querySelectorAll('.directory-item')).toHaveLength(7);
    } finally {
      app.unmount();
      root.remove();
    }
  });
});
