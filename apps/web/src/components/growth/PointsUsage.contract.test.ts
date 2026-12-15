import { readFileSync as rawReadFileSync } from 'node:fs';
import { standardDensitySource } from '@/test/standardDensitySource';

const readFileSync = (path: string, encoding: 'utf8') => standardDensitySource(rawReadFileSync(path, encoding));
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import icon from '@/config/icon';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN-core';
import en from '@/i18n/locales/en-US-core';
import { toolboxJobErrorMessage } from '@/utils/toolboxErrorPresentation';
import type { ToolboxJob } from '@/api/toolbox';

const readSource = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('积分资产入口与明细页契约', () => {
  const balanceSource = readSource('src/components/growth/PointsBalanceSummary.vue');
  const ledgerSource = readSource('src/components/growth/PointsLedger.vue');
  const desktopProfileSource = readSource('src/view/personCenter/PersonCenter.vue');
  const mobileProfileSource = readSource('src/view/personCenter/PersonCenterMobile.vue');
  const usagePageSource = readSource('src/components/growth/InventoryPointsDetails.vue');

  it('桌面和移动个人中心都把积分与 AI 额度并列为可进入的资产卡', () => {
    for (const profileSource of [desktopProfileSource, mobileProfileSource]) {
      expect(profileSource).toContain('<PointsBalanceSummary');
      expect(profileSource).toContain('<AiQuotaSummary');
      expect(profileSource).toContain('@open-details="goPointsDetails"');
    }
    expect(desktopProfileSource).toContain("navigateFromProfile(inventoryRoute('points'))");
    expect(mobileProfileSource).toContain("router.push(inventoryRoute('points'))");
    expect(desktopProfileSource).toContain('class="profile-asset-grid"');
    expect(mobileProfileSource).toContain('class="profile-card__assets"');
    expect(desktopProfileSource).toMatch(/\.profile-asset-grid\s*\{[\s\S]*?repeat\(2, minmax\(0, 1fr\)\)/);
    expect(mobileProfileSource).toMatch(/\.profile-card__assets\s*\{[\s\S]*?repeat\(2, minmax\(0, 1fr\)\)/);
    expect(desktopProfileSource).toContain(':loading="growthLoading"');
    expect(mobileProfileSource).toContain(':loading="growthLoading"');
  });

  it('积分摘要复用 BButton 和统一图标，并显式覆盖加载、不可用与详情跳转', () => {
    expect(icon.growth.coin).toBeTruthy();
    expect(icon.growth.coin).not.toBe(icon.nullImg);
    expect(balanceSource).toContain('<BButton');
    expect(balanceSource).toContain('icon.growth.coin');
    expect(balanceSource).toContain("t('personCenter.pointsLoading')");
    expect(balanceSource).toContain("t('personCenter.pointsUnavailable')");
    expect(balanceSource).toContain("'is-unavailable': unavailable");
    expect(balanceSource).toContain(':aria-busy="loading"');
    expect(balanceSource).toContain("'open-details': []");
    expect(balanceSource).toContain('min-height: 68px');
    expect(balanceSource).toContain(
      "t(loginRequired ? 'personCenter.pointsLoginRequired' : 'personCenter.pointsDetailHint')",
    );
    expect(balanceSource).not.toContain('<BProgress');
    expect(balanceSource).not.toContain('text-overflow: ellipsis');
    expect(balanceSource).not.toContain('<button');
  });

  it('背包积分明细复用现有摘要与账本', () => {
    expect(usagePageSource).toContain('<PointsSummary');
    expect(usagePageSource).toContain('<PointsLedger :key="accountKey" settings-layout');
    expect(usagePageSource).toContain("t('growth.pointsUsageSettlementHint')");
    expect(usagePageSource).toContain('compact class="inventory-points-summary"');
  });

  it.each([
    ['zh-CN', zh, '积分', 'AI 额度'],
    ['en-US', en, 'points', 'AI credits'],
  ] as const)('工坊按实际计费方式说明退款，不把积分和 AI 额度混为一笔（%s）', (locale, messages, points, quota) => {
    const { t } = createI18n({ legacy: false, locale, messages: { [locale]: messages } }).global;
    const failure = (medium: ToolboxJob['billing']['medium']) => {
      const refunded = medium === 'points' ? 10 : 0;
      return toolboxJobErrorMessage({
        status: 'failed',
        error: null,
        billing: { medium, status: 'released', actualPoints: 0, quotedPoints: refunded, refundedPoints: refunded },
      }, t);
    };
    expect(failure('points')).toContain(points);
    expect(failure('points')).not.toContain(quota);
    expect(failure('ai_quota')).toContain(quota);
    expect(failure('ai_quota')).not.toContain(points);
    expect(failure('free')).toBe(t('toolbox.task.processingFailed'));
    expect(messages.growth.pointsUsageSettlementHint).toContain(points);
    expect(messages.toolbox.task.aiQuotaBillingDescription).toContain(quota);
  });

  it('积分流水优先读取接口当前的 camelCase 时间字段，并兼容历史 snake_case', () => {
    expect(ledgerSource).toContain("row.createTime || row.create_time || ''");
    expect(ledgerSource).toContain('createTime?: string;');
    expect(ledgerSource).toContain('create_time?: string;');
  });
});
