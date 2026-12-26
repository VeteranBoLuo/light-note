import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const modal = read('src/components/growth/WeeklyReportModal.vue');
const poster = read('src/components/growth/WeeklyReportPoster.vue');
const insights = read('src/components/growth/WeeklyReportInsights.vue');
const draft = read('src/components/growth/WeeklyReportDraft.vue');
const itemList = read('src/components/growth/WeeklyReportItemList.vue');
const views = [modal, poster, insights, draft, itemList];
const zhSource = read('src/i18n/locales/zh-CN-core.ts');
const enSource = read('src/i18n/locales/en-US-core.ts');
const growthPage = read('src/view/growth/GrowthPage.vue');
const notificationBell = read('src/components/notification/NotificationBell.vue');
const posterExport = read('src/composables/usePosterExport.ts');

describe('成长周报改版', () => {
  it('只使用 B 组件与统一图标，不在模板内新增原生控件或静态 SVG', () => {
    for (const source of views) {
      const template = source.slice(0, source.indexOf('<script'));
      expect(template).not.toMatch(/<(?:button|input|select|textarea|svg)(?:\s|>)/i);
    }
  });

  it('周报卡是固定画布，预览只缩放，导出克隆同一画布', () => {
    expect(poster).toMatch(/width:\s*400px;[\s\S]*?height:\s*640px;/);
    expect(poster).toContain('ui-density-fixed: 周报卡为固定 400×640 导出画布');
    expect(poster).not.toContain('@media');
    expect(modal).toContain('transform: `scale(${posterScale.value})`');
    // 导出链路与年度报告共用 usePosterExport：克隆同一画布、去掉预览缩放后绘制。
    expect(modal).toContain('usePosterExport({');
    expect(modal).toContain('scale: EXPORT_SCALE');
    expect(posterExport).toContain('poster.cloneNode(true)');
    expect(posterExport).toContain('prepareMaskedIconsForCanvas(exportPoster, window)');
    expect(posterExport).toContain('exportHost.remove()');
  });

  it('对外分享的周报卡只含汇总，不读取资源和待办标题', () => {
    expect(poster).not.toMatch(/report\.(?:items|completedTodos|prev)/);
  });

  it('按本周/上周加载并丢弃过期响应，通知快照仍是上周时换成实时数据', () => {
    expect(modal).toContain('getWeeklyReport(period)');
    expect(modal).toContain('if (token !== generation) return;');
    expect(modal).toContain('activeKey.value = shownKey.value;');
    expect(modal).toContain('live.start === snapshot.start');
    expect(growthPage).toContain('<WeeklyReportModal v-model:visible="wrVisible" />');
    expect(notificationBell).toContain(':snapshot="wrData" initial-period="last"');
  });

  it('关键状态不依赖移动端会被回退的混色底', () => {
    for (const source of views) expect(source).not.toContain('color-mix');
  });

  it('组件用到的周报文案在中英文都存在', () => {
    const keys = new Set<string>();
    for (const source of views) {
      for (const match of source.matchAll(/growth\.(wr[A-Z]\w*)/g)) keys.add(match[1]);
      for (const match of source.matchAll(/'(wr[A-Z]\w*)'/g)) keys.add(match[1]);
    }
    for (const match of poster.matchAll(/title: '(wrMilestone\w+)'/g)) keys.add(`${match[1]}Desc`);
    for (const key of keys) {
      expect(zhSource, key).toContain(`    ${key}:`);
      expect(enSource, key).toContain(`    ${key}:`);
    }
  });
});
