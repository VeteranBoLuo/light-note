import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import icon from '@/config/icon';
import zhCN from '@/i18n/locales/zh-CN';
import enUS from '@/i18n/locales/en-US';
import {
  DESKTOP_PERSON_CENTER_GUEST_ENTRIES,
  DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES,
  MOBILE_PERSON_CENTER_COMMUNICATION_ENTRIES,
  MOBILE_PERSON_CENTER_MANAGEMENT_ENTRIES,
  MOBILE_PERSON_CENTER_QUICK_ENTRIES,
  PERSON_CENTER_ENTRIES,
} from '@/config/personCenterEntries';

const source = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

const desktopSource = source('src/view/personCenter/PersonCenter.vue').replace(/var\(--ui-[\w-]+, ([\d.]+px)\)/g, '$1');
const mobileSource = source('src/view/personCenter/PersonCenterMobile.vue');

describe('personal center menu contract', () => {
  it('keeps the desktop hierarchy deliberate and separates secondary actions', () => {
    expect(DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES.map((entry) => entry.name)).toEqual([
      'membership',
      'growth',
      'entitlementStore',
      'settings',
      'coBuild',
      'feedback',
      'help',
      'updateLogs',
    ]);
    expect(PERSON_CENTER_ENTRIES.trash.tone).toBe('neutral');
  });

  it('桌面游客首行从成长中心开始，回收站排在设置后，第二行与登录用户一致', () => {
    expect(DESKTOP_PERSON_CENTER_GUEST_ENTRIES.slice(0, 4).map((entry) => entry.name)).toEqual([
      'growth',
      'entitlementStore',
      'settings',
      'trash',
    ]);
    expect(DESKTOP_PERSON_CENTER_GUEST_ENTRIES.slice(4)).toEqual(DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES.slice(4));
  });

  it('桌面快捷入口在两种语言下都有名称，并沿用共享目录的目标和图标', () => {
    for (const entry of [...DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES, ...DESKTOP_PERSON_CENTER_GUEST_ENTRIES]) {
      const original = PERSON_CENTER_ENTRIES[entry.name];
      expect(entry.path).toBe(original.path);
      expect(entry.icon).toBe(original.icon);
      for (const messages of [zhCN, enUS]) {
        const label = entry.labelKey
          .split('.')
          .reduce<unknown>((group, key) => (group as Record<string, unknown>)?.[key], messages);
        expect(label).toEqual(expect.stringMatching(/\S/));
      }
    }
  });

  it('手机常用入口包含会员中心和整理中心，回收站放在管理工具', () => {
    expect(MOBILE_PERSON_CENTER_QUICK_ENTRIES.map((entry) => entry.name)).toEqual([
      'membership',
      'entitlementStore',
      'resourceCenter',
      'organize',
    ]);
    expect(PERSON_CENTER_ENTRIES.membership.path).toBe('/membership');
    expect(PERSON_CENTER_ENTRIES.membership.icon).toBe(icon.growth.crown);
    expect(PERSON_CENTER_ENTRIES.organize.path).toBe('/organize');
    expect(PERSON_CENTER_ENTRIES.organize.icon).toBe(icon.ai.organize);
    expect(MOBILE_PERSON_CENTER_MANAGEMENT_ENTRIES.map((entry) => entry.name)).toEqual(['trash']);
    expect(PERSON_CENTER_ENTRIES.trash.mobilePath).toBe('/ptrash');
    expect(PERSON_CENTER_ENTRIES.communityProfile.path).toBe('/community/profile');
    expect(MOBILE_PERSON_CENTER_COMMUNICATION_ENTRIES.map((entry) => entry.name)).toEqual([
      'coBuild',
      'feedback',
      'help',
      'updateLogs',
    ]);
    expect(mobileSource).toContain('goToProfileModule(entry.mobilePath || entry.path)');
  });

  it('uses real shared icons and a unified optical canvas for the redesigned desktop entries', () => {
    for (const entry of Object.values(PERSON_CENTER_ENTRIES)) {
      expect(entry.icon).toBeTruthy();
      expect(entry.icon).not.toBe(icon.nullImg);
    }

    for (const glyph of [
      icon.pwa.desktop,
      icon.navigation.sun,
      icon.navigation.moon,
      icon.language,
      icon.pwa.check,
      icon.arrow_right,
      icon.card_edit,
    ]) {
      expect(glyph).toBeTruthy();
      expect(glyph).not.toBe(icon.nullImg);
    }
    for (const svg of Object.values(icon.userCenter.menu)) {
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('currentColor');
    }
  });

  it('keeps visitor, signed-in and unread-growth states explicit', () => {
    expect(desktopSource).toContain("user.role === 'visitor' ? icon.navigation.user : icon.userCenter.menu.logout");
    expect(desktopSource).toContain(
      "user.role === 'visitor' ? t('personCenter.loginRegister') : t('personCenter.logout')",
    );
    expect(desktopSource).toContain("menuItem.name === 'growth' && growthInfo?.hasUnreadLevelUp");
  });
});
