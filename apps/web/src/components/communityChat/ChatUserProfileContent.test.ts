import { createApp, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CommunityChatAuthorProfile } from '@/api/communityChatApi';
import zhCN from '@/i18n/locales/zh-CN';

const profileContentSource = readFileSync(
  resolve(process.cwd(), 'src/components/communityChat/ChatUserProfileContent.vue'),
  'utf8',
);

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { props: ['src', 'size'], template: '<span class="svg-icon-stub" />' },
}));
vi.mock('@/components/growth/AvatarFramePreview.vue', () => ({
  default: { props: ['frameId', 'src', 'size'], template: '<span class="avatar-frame-stub" />' },
}));
const { default: ChatUserProfileContent } = await import('./ChatUserProfileContent.vue');

function profile(overrides: Partial<CommunityChatAuthorProfile> = {}): CommunityChatAuthorProfile {
  return {
    name: '薄荷',
    role: 'member',
    avatar: '',
    frameId: 'frame_streak_seed',
    frameRarity: 'rare',
    level: 2,
    levelName: '书生',
    title: null,
    bio: '喜欢整理知识',
    communityTenureLabel: '加入轻笺约 2 个月',
    achievements: [{ key: 'level_1', group: 'level' }],
    achievementCount: 2,
    hasMoreAchievements: true,
    ...overrides,
  };
}

function findButton(host: HTMLElement, text: string) {
  return Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
    button.textContent?.includes(text),
  );
}

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function mountProfile(props: Record<string, unknown>) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(ChatUserProfileContent, props);
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: { 'zh-CN': zhCN },
    }),
  );
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

describe('ChatUserProfileContent', () => {
  it('佩戴头像框时按真实外径占位，未佩戴时继续使用普通头像盒', () => {
    const framedHost = mountProfile({ profile: profile({ frameId: 'frame_dragon' }) });
    expect(framedHost.querySelector('.chat-profile-content__avatar')?.classList.contains('is-framed')).toBe(true);
    cleanup?.();
    cleanup = undefined;

    const plainHost = mountProfile({ profile: profile({ frameId: null }) });
    expect(plainHost.querySelector('.chat-profile-content__avatar')?.classList.contains('is-framed')).toBe(false);
    expect(profileContentSource).toMatch(
      /\.chat-profile-content__avatar\.is-framed\s*\{[\s\S]*?width:\s*auto;[\s\S]*?height:\s*auto;[\s\S]*?flex:\s*0 0 auto;/,
    );
  });

  it('仅为炫彩与传说头像框展示稀有度胶囊', () => {
    const rareHost = mountProfile({ profile: profile({ frameRarity: 'rare' }) });
    expect(rareHost.querySelector('.chat-profile-content__rarity')).toBeNull();
    cleanup?.();
    cleanup = undefined;

    const epicHost = mountProfile({ profile: profile({ frameRarity: 'epic' }) });
    expect(epicHost.querySelector('.chat-profile-content__rarity')?.textContent).toBe(
      zhCN.communityChat.profile.rarity.epic,
    );
    cleanup?.();
    cleanup = undefined;

    const legendaryHost = mountProfile({ profile: profile({ frameRarity: 'legendary' }) });
    expect(legendaryHost.querySelector('.chat-profile-content__rarity')?.textContent).toBe(
      zhCN.communityChat.profile.rarity.legendary,
    );
  });

  it('自己的名片通过编辑动作交由弹框处理', () => {
    const onEdit = vi.fn();
    const onNavigate = vi.fn();
    const host = mountProfile({ profile: profile(), cardLayout: true, isOwn: true, authenticated: true, onEdit, onNavigate });
    findButton(host, zhCN.community.feed.editProfileShort)?.click();
    expect(onEdit).toHaveBeenCalledOnce();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('访客仅显示登录参与动作，公开资料不会暴露账号标识', () => {
    const onLogin = vi.fn();
    const host = mountProfile({ profile: profile(), authenticated: false, onLogin });

    expect(host.textContent).toContain(zhCN.communityChat.profile.visitorHint);
    findButton(host, zhCN.communityChat.guestLoginAction)?.click();
    expect(onLogin).toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain('user_id');
  });

  it('官方成员直接提供举报按钮，但不提供屏蔽动作', () => {
    const onReport = vi.fn();
    const host = mountProfile({
      profile: profile({ role: 'official' }),
      authenticated: true,
      onReport,
    });

    expect(host.textContent).toContain(zhCN.communityChat.report.action);
    expect(host.textContent).not.toContain(zhCN.communityChat.blocks.action);
    expect(host.textContent).not.toContain(zhCN.communityChat.replyAction);
    expect(host.textContent).not.toContain(zhCN.communityChat.mentionAction);
    findButton(host, zhCN.communityChat.report.action)?.click();
    expect(onReport).toHaveBeenCalledTimes(1);
  });

  it('查看其他成员名片时直接提供屏蔽和举报，不再提供回复、提及或更多菜单', () => {
    const onBlock = vi.fn();
    const onReport = vi.fn();
    const host = mountProfile({
      profile: profile(),
      authenticated: true,
      onBlock,
      onReport,
    });

    expect(host.textContent).toContain(zhCN.communityChat.blocks.action);
    expect(host.textContent).toContain(zhCN.communityChat.report.action);
    expect(host.textContent).not.toContain(zhCN.communityChat.replyAction);
    expect(host.textContent).not.toContain(zhCN.communityChat.mentionAction);
    expect(host.querySelector('.b-action-menu-anchor')).toBeNull();
    findButton(host, zhCN.communityChat.blocks.action)?.click();
    findButton(host, zhCN.communityChat.report.action)?.click();
    expect(onBlock).toHaveBeenCalledTimes(1);
    expect(onReport).toHaveBeenCalledTimes(1);
  });

  it('只有存在更多成就时才请求全部成就子视图', async () => {
    const onLoadAllAchievements = vi.fn();
    const host = mountProfile({ profile: profile(), onLoadAllAchievements });

    findButton(host, zhCN.communityChat.profile.viewAllAchievements.replace('{count}', '2'))?.click();
    await nextTick();

    expect(onLoadAllAchievements).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain(zhCN.communityChat.profile.allAchievements);
  });

  it('兼容旧接口全量成就，精选区域最多展示三项并保留查看全部入口', () => {
    const achievements = [
      { key: 'streak_1', group: 'checkin' },
      { key: 'streak_7', group: 'checkin' },
      { key: 'note_10', group: 'create' },
      { key: 'todo_20', group: 'action' },
    ];
    const host = mountProfile({
      profile: profile({ achievements, achievementCount: 4, hasMoreAchievements: false }),
    });

    expect(host.textContent).toContain(zhCN.growth.achName.streak_1);
    expect(host.textContent).toContain(zhCN.growth.achName.streak_7);
    expect(host.textContent).toContain(zhCN.growth.achName.note_10);
    expect(host.textContent).not.toContain(zhCN.growth.achName.todo_20);
    expect(host.textContent).toContain(zhCN.communityChat.profile.viewAllAchievements.replace('{count}', '4'));
  });

  it('公开主页展示双榜，并在同一弹窗内浏览全部成就和详情', async () => {
    const host = mountProfile({
      publicLayout: true,
      chatActions: false,
      communityActions: false,
      profile: profile({
        leaderboardHonors: [
          { board: 'week', rank: 2, range: { start: '2026-11-23', end: '2026-11-30' } },
          { board: 'month', rank: 10, range: { start: '2026-11-01', end: '2026-12-01' } },
        ],
      }),
      allAchievements: [{ key: 'level_1', group: 'level' }, { key: 'streak_1', group: 'checkin' }],
    });

    expect(host.textContent).toContain('上周第 2 名');
    expect(host.textContent).toContain('11 月 23–29 日');
    expect(host.textContent).toContain('上月第 10 名');
    expect(host.textContent).toContain('2026 年 11 月');
    findButton(host, '全部 2 项')?.click();
    await nextTick();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.textContent).toContain(zhCN.growth.achName.streak_1);
    findButton(dialog, zhCN.growth.achName.streak_1)?.click();
    await nextTick();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(dialog.textContent).toContain(zhCN.communityChat.profile.achievementDetailTitle);
    findButton(dialog, zhCN.communityChat.profile.backToAchievements)?.click();
    await nextTick();
    expect(dialog.textContent).toContain(zhCN.communityChat.profile.allAchievements);
    expect(host.textContent).toContain('上月第 10 名');
  });

  it('自己的公开名片直接展示，不增加重复预览入口', () => {
    const host = mountProfile({ profile: profile(), isOwn: true, authenticated: true });
    expect(host.textContent).toContain('薄荷');
    expect(findButton(host, zhCN.communityChat.profile.previewAction)).toBeUndefined();
    expect(host.textContent).not.toContain(zhCN.communityChat.profile.ownLoadFailed);
  });

  it('弹窗名片通过更多菜单屏蔽或举报，官方身份不提供屏蔽', async () => {
    const onBlock = vi.fn();
    const onReport = vi.fn();
    const host = mountProfile({ profile: profile(), cardLayout: true, authenticated: true, onBlock, onReport });
    expect(host.textContent).not.toContain(zhCN.communityChat.blocks.action);
    host.querySelector<HTMLButtonElement>(`button[aria-label="${zhCN.communityChat.profile.moreActions}"]`)?.click();
    await nextTick();
    findButton(document.body, zhCN.communityChat.blocks.action)?.click();
    await nextTick();
    expect(onBlock).toHaveBeenCalledTimes(1);
    host.querySelector<HTMLButtonElement>(`button[aria-label="${zhCN.communityChat.profile.moreActions}"]`)?.click();
    await nextTick();
    findButton(document.body, zhCN.communityChat.report.title)?.click();
    expect(onReport).toHaveBeenCalledTimes(1);

    cleanup?.();
    cleanup = undefined;
    const official = mountProfile({ profile: profile({ role: 'official' }), cardLayout: true, authenticated: true });
    official
      .querySelector<HTMLButtonElement>(`button[aria-label="${zhCN.communityChat.profile.moreActions}"]`)
      ?.click();
    await nextTick();
    expect(findButton(document.body, zhCN.communityChat.blocks.action)).toBeUndefined();
    expect(findButton(document.body, zhCN.communityChat.report.title)).toBeDefined();
  });

  it('弹窗名片可从全部成就返回简介', async () => {
    const onLoadAllAchievements = vi.fn();
    const host = mountProfile({ profile: profile(), cardLayout: true, onLoadAllAchievements });
    expect(host.textContent).not.toContain(zhCN.communityChat.profile.privacy);
    expect(findButton(host, '查看范围')).toBeUndefined();
    findButton(host, zhCN.communityChat.profile.allAchievementsLink.replace('{count}', '2'))?.click();
    await nextTick();
    expect(onLoadAllAchievements).toHaveBeenCalledTimes(1);
    findButton(host, zhCN.communityChat.profile.backToCard)?.click();
    await nextTick();
    expect(host.textContent).toContain('喜欢整理知识');
  });

  it.each([
    { types: [], displayed: [] },
    { types: ['week'], displayed: ['上周排名'] },
    { types: ['month'], displayed: ['上月排名'] },
    { types: ['week', 'month'], displayed: ['上周排名', '上月排名'] },
  ])('名片按已有周月结果展示榜单荣誉（$types）', ({ types, displayed }) => {
    const week = { board: 'week', rank: 2, range: { start: '2026-12-28', end: '2027-01-04' } } as const;
    const month = { board: 'month', rank: 8, range: { start: '2026-12-01', end: '2027-01-01' } } as const;
    const leaderboardHonors = [week, month].filter((honor) => types.includes(honor.board));
    const host = mountProfile({ cardLayout: true, profile: profile({ leaderboardHonors }) });
    const section = host.querySelector('section[aria-label="榜单荣誉"]');
    expect(Boolean(section)).toBe(displayed.length > 0);
    expect(Array.from(section?.querySelectorAll('li strong') ?? [], (element) => element.textContent)).toEqual(displayed);
    if (section) {
      expect(host.textContent?.indexOf('喜欢整理知识')).toBeLessThan(host.textContent!.indexOf('榜单荣誉'));
      expect(host.textContent?.indexOf('榜单荣誉')).toBeLessThan(host.textContent!.indexOf('精选成就'));
      for (const { rank } of leaderboardHonors) expect(section.textContent).toContain('第 ' + rank + ' 名');
    }
  });

  it('名片成就通过可聚焦按钮打开详情，保留名片内容', async () => {
    const host = mountProfile({
      cardLayout: true,
      profile: profile({ achievements: [{ key: 'streak_1', group: 'checkin' }], achievementCount: 1 }),
    });
    const achievement = host.querySelector<HTMLButtonElement>('button.chat-profile-content__achievement');
    expect(achievement?.getAttribute('aria-label')).toContain(zhCN.growth.achName.streak_1);
    achievement?.focus();
    expect(document.activeElement).toBe(achievement);
    achievement?.click();
    await nextTick();
    expect(document.body.querySelector('.chat-profile-content__achievement-detail')?.textContent).toContain(
      zhCN.growth.achName.streak_1,
    );
    expect(host.textContent).toContain(zhCN.communityChat.profile.featuredAchievements);
  });
});
