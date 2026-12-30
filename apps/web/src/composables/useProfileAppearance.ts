import { computed, reactive } from 'vue';
import { useI18n } from 'vue-i18n';
import { MEMBER_CHAT_BUBBLE_ID, SUMMIT_CHAT_BUBBLE_ID, type ChatBubbleId } from '@lightnote/shared';
import { useUserStore } from '@/store';
import { useGrowth, type Achievement, type ShopItem } from '@/composables/useGrowth';
import { MEMBER_PROFILE_BACKGROUND_ID, profileBackground } from '@/config/profileBackgrounds';
import { frameVariant, sortFramesByRarity } from '@/config/growthFrames';

export type AppearanceSlot = 'frame' | 'background' | 'bubble';
export type ProfileEditorTab = 'avatar' | AppearanceSlot;
export type AppearanceRarity = NonNullable<ShopItem['rarity']>;
/**
 * 每件装扮只有一种状态，页面据此给出唯一的下一步：
 * owned 可直接使用；claimable 可领取；redeem 可兑换；shortfall 积分不够；level 等级不够；
 * achievement 成就未达成；member 会员专属；maintenance 兑换暂停。
 */
export type AppearanceAccess =
  'owned' | 'claimable' | 'redeem' | 'shortfall' | 'level' | 'achievement' | 'member' | 'maintenance';
export interface AppearanceOption {
  slot: AppearanceSlot;
  id: string | null;
  name: string;
  item: ShopItem | null;
  rarity: AppearanceRarity | null;
  achievement: Achievement | null;
}
/** used 已获得并使用；gained 已获得但没用上；changed 价格或目录已更新；stale 账号已切换。 */
export interface GainResult {
  status: 'used' | 'gained' | 'changed' | 'failed' | 'stale';
  message?: string;
}

const SLOTS: readonly AppearanceSlot[] = ['frame', 'background', 'bubble'];

/** 头像框、背景和聊天气泡的目录、试穿与获取。选中只是试穿，写入由调用方统一触发。 */
export function useProfileAppearance() {
  const { t, te } = useI18n();
  const user = useUserStore();
  const {
    growth,
    shop,
    shopLoading,
    shopError,
    dashboard,
    loadShop,
    loadDashboard,
    buyItem,
    equipFrame,
    equipBackground,
    equipChatBubble,
    claimAchievement,
  } = useGrowth();

  const equipped = computed<Record<AppearanceSlot, string | null>>(() => {
    // 游客共用同一个示例账号，不把它的佩戴状态当成访问者自己的。
    const source = !user.id || user.role === 'visitor' ? null : (shop.value ?? growth.value);
    const frame = source?.equippedFrame;
    const background = source?.equippedBackground;
    return {
      frame: frame && frameVariant(frame) ? frame : null,
      background: background && profileBackground(background) ? background : null,
      bubble: source?.equippedChatBubble ?? null,
    };
  });
  // 只记录用户动过的分类。没动过的始终跟随服务端的佩戴状态，目录晚到也不需要另行同步。
  const picked = reactive<Partial<Record<AppearanceSlot, string | null>>>({});
  const trial = computed<Record<AppearanceSlot, string | null>>(() => ({
    frame: picked.frame === undefined ? equipped.value.frame : picked.frame,
    background: picked.background === undefined ? equipped.value.background : picked.background,
    bubble: picked.bubble === undefined ? equipped.value.bubble : picked.bubble,
  }));

  // 兑换或领取成功后立即记下，后续刷新失败也不会让用户再付一次。
  const gainedIds = reactive(new Set<string>());

  const findAchievement = (match: (achievement: Achievement) => boolean) =>
    dashboard.value?.achievements.find(match) ?? null;

  function option(slot: AppearanceSlot, id: string | null, name: string, item: ShopItem | null = null) {
    return {
      slot,
      id,
      name,
      item,
      rarity: slot === 'frame' && item ? item.rarity || 'basic' : null,
      achievement: item?.achievementKey
        ? findAchievement((entry) => entry.key === item.achievementKey)
        : id === SUMMIT_CHAT_BUBBLE_ID
          ? findAchievement((entry) => entry.bubbleId === id)
          : null,
    } satisfies AppearanceOption;
  }

  const frameOptions = computed<AppearanceOption[]>(() => [
    option('frame', null, t('profileAppearance.noFrame')),
    ...sortFramesByRarity(
      (shop.value?.frames ?? shop.value?.items.filter((item) => item.effect === 'frame') ?? []).filter((item) =>
        frameVariant(item.id),
      ),
    ).map((item) => {
      const key = `growth.shopItems.${item.id}.name`;
      return option('frame', item.id, te(key) ? t(key) : item.name, item);
    }),
  ]);
  const backgroundOptions = computed<AppearanceOption[]>(() => {
    const items = shop.value?.items.filter((item) => item.effect === 'background' && profileBackground(item.id)) ?? [];
    const named = (id: string) =>
      option('background', id, t(`profileBackgrounds.${id}`), items.find((item) => item.id === id) ?? null);
    return [
      option('background', null, t('profileBackgrounds.default')),
      // 会员背景没有积分商品记录，未开通时也展示出来供试穿。
      named(MEMBER_PROFILE_BACKGROUND_ID),
      ...items
        .filter((item) => item.id !== MEMBER_PROFILE_BACKGROUND_ID)
        .sort((left, right) => Number(right.cost) - Number(left.cost))
        .map((item) => named(item.id)),
    ];
  });
  const bubbleOptions = computed<AppearanceOption[]>(() => [
    option('bubble', null, t('profileAppearance.bubble.default')),
    option('bubble', MEMBER_CHAT_BUBBLE_ID, t('membership.appearance')),
    option('bubble', SUMMIT_CHAT_BUBBLE_ID, t('growth.leaderboard.bubble')),
  ]);
  const options = computed<Record<AppearanceSlot, AppearanceOption[]>>(() => ({
    frame: frameOptions.value,
    background: backgroundOptions.value,
    bubble: bubbleOptions.value,
  }));
  const current = (slot: AppearanceSlot) =>
    options.value[slot].find((entry) => entry.id === trial.value[slot]) ?? options.value[slot][0];

  function access({ slot, id, item, achievement }: AppearanceOption): AppearanceAccess {
    if (!id || id === equipped.value[slot] || gainedIds.has(id)) return 'owned';
    const member = Boolean(shop.value?.memberActive);
    if (slot === 'bubble') {
      if (id === MEMBER_CHAT_BUBBLE_ID) return member ? 'owned' : 'member';
      if (shop.value?.summitOwned) return 'owned';
      return achievement?.claimable ? 'claimable' : 'achievement';
    }
    if (id === MEMBER_PROFILE_BACKGROUND_ID) return member && item?.owned ? 'owned' : 'member';
    if (!item) return 'maintenance';
    if (item.owned || (slot === 'frame' && (item.canEquip || shop.value?.rootFrameAccess))) return 'owned';
    if (item.acquisition === 'membership') return 'member';
    if (item.acquisition === 'achievement') return achievement?.claimable ? 'claimable' : 'achievement';
    if (item.minLevel && (shop.value?.level ?? 0) < item.minLevel) return 'level';
    if (!shop.value?.purchaseEnabled) return 'maintenance';
    return Number(item.cost || 0) > Number(shop.value.points || 0) ? 'shortfall' : 'redeem';
  }

  /** 成就进度，如 3/7；次数已够但等级不足时显示等级进度。 */
  function progress({ achievement }: AppearanceOption) {
    if (!achievement) return '';
    const { cur, target, minLevel = 0, currentLevel = 0 } = achievement;
    return minLevel && cur >= target && Number(currentLevel) < minLevel
      ? t('growth.frameAchievementLevelProgress', { cur: currentLevel || 0, target: minLevel })
      : `${Math.min(cur, target)}/${target}`;
  }
  /** 成就的达成条件，如「连续签到 7 天」。 */
  function condition({ item, achievement }: AppearanceOption) {
    const key = `growth.achDesc.${item?.achievementKey ?? achievement?.key}`;
    const text = te(key) ? t(key) : t('growth.frameAchievementOnly');
    return achievement?.minLevel
      ? t('growth.frameAchievementConditionWithLevel', { condition: text, level: achievement.minLevel })
      : text;
  }

  /** 已改动且可以直接保存的分类。未拥有的试穿不算修改，离开时也不拦截。 */
  const changed = computed(() =>
    SLOTS.filter((slot) => trial.value[slot] !== equipped.value[slot] && access(current(slot)) === 'owned'),
  );

  function pick(slot: AppearanceSlot, id: string | null) {
    picked[slot] = id === equipped.value[slot] ? undefined : id;
  }
  function reset(slots: readonly AppearanceSlot[] = SLOTS) {
    for (const slot of slots) picked[slot] = undefined;
  }

  const loadFailed = computed(() => Boolean(shopError.value && !shop.value));
  const load = (reason?: 'entry') => Promise.all([loadShop(reason), loadDashboard(reason)]);

  /** 使用当前试穿的装扮，成功后该分类回到「跟随服务端」。 */
  async function apply(slot: AppearanceSlot) {
    const id = trial.value[slot];
    try {
      const response =
        slot === 'frame'
          ? await equipFrame(id)
          : slot === 'background'
            ? await equipBackground(id)
            : await equipChatBubble(id as ChatBubbleId);
      if (response?.status === 200 && response.data?.ok) {
        if (picked[slot] === id) picked[slot] = undefined;
        return true;
      }
    } catch (error) {
      console.error('使用装扮失败:', error);
    }
    // 会员到期、成就资格变化等都会拒绝写入，重新读取后页面会给出对应的下一步。
    void loadShop();
    return false;
  }

  /** 兑换或领取当前试穿的装扮并立即使用。 */
  async function gain(slot: AppearanceSlot, quote?: { economyVersion: string; expectedCost: number }) {
    const target = current(slot);
    const owner = user.id;
    const finish = (status: GainResult['status'], message?: string): GainResult =>
      owner === user.id ? { status, message } : { status: 'stale' };
    try {
      const response = quote
        ? await buyItem(target.id!, quote)
        : target.achievement
          ? await claimAchievement(target.achievement.key)
          : null;
      if (response?.status === 409 && response.data?.refresh) return finish('changed');
      const owned = response?.data?.ok || (quote && response?.data?.reason === 'owned');
      if (response?.status !== 200 || !owned) return finish('failed', response?.data?.msg);
    } catch (error) {
      console.error('获取装扮失败:', error);
      return finish('failed');
    }
    if (owner !== user.id) return finish('stale');
    gainedIds.add(target.id!);
    return finish((await apply(slot)) ? 'used' : 'gained');
  }

  return {
    growth,
    shop,
    shopLoading,
    equipped,
    trial,
    options,
    current,
    access,
    progress,
    condition,
    changed,
    pick,
    reset,
    load,
    loadFailed,
    apply,
    gain,
  };
}
