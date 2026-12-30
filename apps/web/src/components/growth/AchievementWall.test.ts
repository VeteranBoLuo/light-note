import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Achievement } from '@/composables/useGrowth';
import { ACHIEVEMENT_KEYS, achievementVisualFor } from '@/config/achievements';
import zh from '@/i18n/locales/zh-CN';
const api = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock('@/api/communityChatApi.ts', () => ({
  getCommunityChatOwnProfile: api.get,
  updateCommunityChatOwnProfile: api.update,
}));
vi.mock('@/api/commonApi.ts', () => ({ recordOperation: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: { info: vi.fn(), success: vi.fn() },
}));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: { props: ['visible'], template: '<div v-if="visible" role="dialog"><slot /></div>' },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));
vi.mock('./AchievementEmblem.vue', () => ({ default: { template: '<span />' } }));
vi.mock('./AvatarFramePreview.vue', () => ({
  default: {
    props: { frameId: String, animated: Boolean, pauseWhenOffscreen: Boolean },
    template:
      '<span class="frame-preview" :data-frame="frameId" :data-animated="animated" :data-offscreen="pauseWhenOffscreen" />',
  },
}));
import AchievementWall from './AchievementWall.vue';
import AchievementCollection from './AchievementCollection.vue';
let cleanup: () => void;
const profile = {
  bio: 'fixture',
  showCommunityTenure: true,
  featuredAchievementKeys: ['streak_1', 'streak_7', 'streak_30'],
  revision: 4,
};
beforeEach(() => {
  api.get.mockResolvedValue({ status: 200, data: profile });
  api.update.mockResolvedValue({
    status: 200,
    data: { ...profile, featuredAchievementKeys: ['streak_7', 'streak_30'] },
  });
});
afterEach(() => {
  cleanup?.();
  vi.clearAllMocks();
});
async function flush() {
  for (let i = 0; i < 6; i++) await nextTick();
}
function achievement(key: string, unlocked = true): Achievement {
  return {
    key,
    group: achievementVisualFor(key).group,
    target: 100,
    cur: unlocked ? 100 : 75,
    unlocked,
    claimed: unlocked,
    claimable: false,
    reward: 50,
  };
}
function mount(items: Achievement[], overrides: Record<string, unknown> = {}, collection = false) {
  const onClaim = vi.fn();
  const props = reactive({
    achievements: items,
    totalAchievements: items.length,
    unlockedCount: items.filter((a) => a.unlocked).length,
    onClaim,
    ...overrides,
  });
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup: () => () =>
      collection
        ? h(AchievementCollection, { ...props, mobile: true, milestones: [], currentStreak: 0, showHighlights: false })
        : h(AchievementWall, props),
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } }));
  app.directive('click-log', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, props, onClaim };
}
function click(host: HTMLElement, selector: string) {
  (host.querySelector(selector) as HTMLButtonElement).click();
}
describe('achievement collection behavior', () => {
  it('previews frame motion in the wall and detail while respecting the shared motion switch', async () => {
    const { host, props } = mount([{ ...achievement('public_resource_500'), frameId: 'frame_knowledge_lighthouse' }], {
      animated: true,
    });
    click(host, '.aw-badge__main');
    await flush();
    expect(host.querySelectorAll('.frame-preview')).toHaveLength(2);
    for (const frame of host.querySelectorAll('.frame-preview')) {
      expect(frame.getAttribute('data-animated')).toBe('true');
      expect(frame.getAttribute('data-offscreen')).toBe('true');
    }
    Object.assign(props, { animated: false });
    await flush();
    expect(
      [...host.querySelectorAll('.frame-preview')].every((frame) => frame.getAttribute('data-animated') === 'false'),
    ).toBe(true);
  });
  it('shows every achievement exactly once across eleven distinct families', () => {
    const { host } = mount(ACHIEVEMENT_KEYS.map((key) => achievement(key)));
    expect(host.querySelectorAll('.aw-badge')).toHaveLength(ACHIEVEMENT_KEYS.length);
    expect(host.querySelectorAll('.aw-group')).toHaveLength(11);
    const groups = [...host.querySelectorAll('.aw-group')];
    for (const [label, count] of [
      ['排行榜', 4],
      ['公开贡献', 5],
      ['书签收藏', 5],
      ['笔记创作', 6],
      ['云端文件', 6],
    ] as const) {
      const group = groups.find((g) => g.querySelector('.aw-group-title')?.textContent?.trim().startsWith(label));
      expect(group?.querySelectorAll('.aw-badge')).toHaveLength(count);
      expect(group?.querySelector('.aw-group-title span')?.textContent).toBe(`${count} / ${count}`);
    }
  });
  it('keeps tiers ascending and same-tier thresholds stable despite claim status, unlock time and progress', async () => {
    const keys = ['streak_365', 'checkin_100', 'streak_30', 'checkin_50', 'streak_100', 'streak_7', 'streak_1'];
    const items = keys.map((key, i) => ({
      ...achievement(key, i % 2 === 0),
      target: Number(key.split('_').at(-1)),
      claimable: key === 'checkin_100',
      unlocked: key === 'checkin_100' || i % 2 === 0,
      unlockedAt: `2026-10-${25 - i}T00:00:00Z`,
    }));
    const { host, props } = mount(items);
    const names = () => [...host.querySelectorAll('.aw-name')].map((e) => e.textContent);
    const expected = ['初见轻笺', '七日不辍', '勤学不倦', '卅日勤学', '百日筑基', '百日如一', '岁月长明'];
    expect(names()).toEqual(expected);
    props.achievements = [...items]
      .reverse()
      .map((a) => ({ ...a, claimable: false, claimed: true, unlocked: true, cur: a.target }));
    await flush();
    expect(names()).toEqual(expected);
  });
  it.each(['claimable', 'near', 'unlocked'] as const)('preserves tier order in the %s filter', async (filter) => {
    const items = ['level_15', 'level_5', 'level_10'].map((key) => ({
      ...achievement(key, filter !== 'near'),
      claimable: filter === 'claimable',
      target: Number(key.split('_').at(-1)),
      cur: Number(key.split('_').at(-1)) * 0.8,
    }));
    const { host } = mount(items);
    const index = { claimable: 2, near: 3, unlocked: 4 }[filter];
    click(host, `.aw-filters [role="tab"]:nth-child(${index})`);
    await flush();
    expect([...host.querySelectorAll('.aw-name')].map((e) => e.textContent)).toEqual([
      '登堂入室',
      '出类拔萃',
      '文坛巨擘',
    ]);
  });
  it('explains a locked badge with a full primary counter on mobile and in its detail', async () => {
    const badge = { ...achievement('join_30', false), cur: 40, target: 30, currentActiveDays: 3, minActiveDays: 7 };
    const { host, onClaim } = mount([badge], {}, true);
    expect(host.querySelector('.near-detail')?.textContent).toContain('活跃天数 3/7');
    expect(host.querySelector('.near-detail')?.textContent).toContain('还差 4 个活跃日');
    expect(host.querySelector('.near-detail [role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('43');
    click(host, '.near-detail');
    await flush();
    const drawer = document.querySelector('.b-drawer-panel--bottom')!;
    expect(drawer.querySelector('.awd-desc')?.textContent).toContain('加入轻笺满 30 天 · 活跃天数 3/7');
    expect(drawer.querySelector('.awd-num')?.textContent).toContain('还差 4 个活跃日');
    expect(drawer.querySelector('.awd-claim')).toBeNull();
    expect(onClaim).not.toHaveBeenCalled();
  });
  it('opens and focuses the mobile claimable filter without claiming a reward', async () => {
    const item = { ...achievement('streak_30'), claimed: false, claimable: true };
    const { host, onClaim } = mount([item, achievement('streak_1')], { claimableCount: 1 }, true);
    const target = host.querySelectorAll<HTMLElement>('.aw-filters [role="tab"]')[1];
    expect(target.textContent).toContain('待领取 1');
    target.focus();
    target.click();
    await flush();
    expect(document.activeElement).toBe(target);
    expect(target.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelectorAll('.aw-badge')).toHaveLength(1);
    expect(host.querySelector('.aw-claim')).not.toBeNull();
    expect(onClaim).not.toHaveBeenCalled();
  });
  it('packs unlocked badges across categories and omits redundant empty-state controls', async () => {
    const { host } = mount([achievement('streak_7'), achievement('level_5')]);
    click(host, '.aw-filters [role="tab"]:nth-child(4)');
    await flush();
    expect(host.querySelectorAll('.aw-grid')).toHaveLength(1);
    expect(host.querySelectorAll('.aw-badge')).toHaveLength(2);
    expect(host.querySelector('.aw-category')).not.toBeNull();
    click(host, '.aw-filters [role="tab"]:nth-child(3)');
    await flush();
    expect(host.querySelector('.aw-empty')?.textContent).toContain('60%');
    expect(host.querySelector('.aw-empty button, .aw-category')).toBeNull();
  });
  it('桌面待领取在同一行说明两种奖励，只有一次领取操作', async () => {
    const item = { ...achievement('streak_7'), claimed: false, claimable: true, frameId: 'frame_streak_seed' };
    const { host, onClaim } = mount([item]);
    click(host, '.aw-filters [role="tab"]:nth-child(2)');
    await flush();
    expect(host.querySelector('.aw-points')?.textContent).toContain('50 积分');
    expect(host.querySelector('.aw-frame-reward')?.textContent).toContain('头像框');
    expect(host.querySelectorAll('.aw-claim')).toHaveLength(1);
    click(host, '.aw-claim');
    expect(onClaim).toHaveBeenCalledExactlyOnceWith('streak_7');
  });
  it('updates a selected detail after claiming and gives an empty filter a way back', async () => {
    const item = { ...achievement('streak_30'), claimed: false, claimable: true };
    const { host, props, onClaim } = mount([item]);
    click(host, '.aw-filters [role="tab"]:nth-child(2)');
    await flush();
    click(host, '.aw-badge__main');
    await flush();
    click(host, '.awd-claim');
    expect(onClaim).toHaveBeenCalledWith('streak_30');
    props.achievements = [{ ...item, claimed: true, claimable: false }];
    await flush();
    expect(host.querySelector('.awd-claim')).toBeNull();
    expect(host.querySelector('.awd-status')?.textContent).toContain('已领取');
    expect(host.querySelector('.aw-empty')?.textContent).toContain('暂无待领取的奖励');
    expect(host.querySelector('.aw-empty button')).toBeNull();
    expect(host.querySelector('.aw-category')).toBeNull();
    click(host, '.aw-filters [role="tab"]');
    await flush();
    expect(host.querySelectorAll('.aw-badge')).toHaveLength(1);
  });
  it.each([{ readOnly: true }, { claimingKey: 'another' }])(
    'blocks claim writes while unavailable (%j)',
    async (override) => {
      const { host, onClaim } = mount([{ ...achievement('streak_30'), claimable: true, claimed: false }], override);
      click(host, '.aw-claim');
      click(host, '.aw-badge__main');
      await flush();
      click(host, '.awd-claim');
      expect(onClaim).not.toHaveBeenCalled();
      expect((host.querySelector('.awd-claim') as HTMLButtonElement).disabled).toBe(true);
      if (override.readOnly) {
        expect(host.querySelector('.awd-community')).toBeNull();
        expect(api.get).not.toHaveBeenCalled();
      }
      expect(host.querySelector('.awd-status')?.textContent).toContain('待领取');
    },
  );
  it('keeps locked details informational, without claim or community writes', async () => {
    const { host } = mount([achievement('streak_365', false)]);
    click(host, '.aw-badge__main');
    await flush();
    expect(host.querySelector('.awd-num')?.textContent).toContain('75 / 100');
    expect(host.querySelector('.awd-claim')).toBeNull();
    expect(host.querySelector('.awd-community')).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });
  it('loads existing featured state before offering removal and preserves profile fields', async () => {
    const { host } = mount([achievement('streak_1')]);
    click(host, '.aw-badge__main');
    await flush();
    expect(host.querySelector('.awd-community')?.getAttribute('aria-checked')).toBe('true');
    click(host, '.awd-community');
    await flush();
    expect(host.querySelector('.awd-community')?.getAttribute('aria-checked')).toBe('false');
    expect(api.update).toHaveBeenCalledWith({
      bio: 'fixture',
      showCommunityTenure: true,
      featuredAchievementKeys: ['streak_7', 'streak_30'],
      baseRevision: 4,
    });
  });
  it('retries a failed showcase read without assuming that a slot is free', async () => {
    api.get.mockRejectedValueOnce(new Error('offline'));
    const { host } = mount([achievement('streak_1')]);
    click(host, '.aw-badge__main');
    await flush();
    expect(host.querySelector('.awd-community')).toBeNull();
    click(host, '.awd-showcase button');
    await flush();
    expect(host.querySelector('.awd-community')?.getAttribute('aria-checked')).toBe('true');
    expect(api.update).not.toHaveBeenCalled();
  });
  it('shows both best streaks and the bubble while the achievement is locked', async () => {
    const { host } = mount([{ ...achievement('rank_streak', false), bestStreaks: { week: 3, month: 1 } }]);
    click(host, '.aw-badge__main');
    await flush();
    const bars = host.querySelectorAll('.awd [role="progressbar"]');
    expect(Array.from(bars, bar => bar.getAttribute('aria-valuenow'))).toEqual(['75', '50']);
    expect(host.querySelector('.awd-rewards')?.textContent).toContain('凌云之巅');
    expect(host.querySelector('.awd-status')?.textContent).toContain('未解锁');
  });
  it('disables adding a fourth featured achievement', async () => {
    const { host } = mount([achievement('level_15')]);
    click(host, '.aw-badge__main');
    await flush();
    expect(host.querySelector('.awd-community')?.getAttribute('aria-disabled')).toBe('true');
    expect(host.textContent).toContain('展示位已满');
    click(host, '.awd-community');
    expect(api.update).not.toHaveBeenCalled();
  });
});
