import { checkinReceipt, type CheckinReceipt } from '@/utils/actionReceipts';
import { useUserStore } from '@/store';
import { ref, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { recordOperation } from '@/api/commonApi.ts';
import { useGrowth, type Growth } from '@/composables/useGrowth.ts';

export interface LevelUpCelebration {
  level: number;
  name: string;
  aiGiftTokens?: number;
  giftPending?: boolean;
}

/**
 * 成长页签到与升级提示：签到反馈、连签里程碑庆祝和“进入概览即视为看过升级通知”只在这里实现一次。
 * 页面只负责渲染 LevelUpOverlay 与按钮状态。
 */
export function useGrowthCheckin(options: { readOnly: Ref<boolean>; onChanged?: () => void; onReceipt: (result: CheckinReceipt) => void }) {
  const { t } = useI18n();
  const { growth, preferences, doCheckin, markRead } = useGrowth();
  const user = useUserStore();
  const checking = ref(false);
  const checkinFailed = ref(false);
  watch([() => user.id, options.readOnly, () => growth.value?.today, () => growth.value?.checkedInToday], () => {
    checkinFailed.value = false;
  });
  const levelUp = ref<LevelUpCelebration | null>(null);

  // 永久额度模式下，升级庆祝同时说明本级 AI 赠礼是否已到账（待复核或待到账时不报金额）。
  function celebration(snapshot: Growth): LevelUpCelebration {
    return {
      level: snapshot.level,
      name: snapshot.name,
      aiGiftTokens: snapshot.aiLevelGiftStatus === 'up_to_date' ? snapshot.aiLevelGift?.tokens || 0 : 0,
      giftPending: ['held', 'missing'].includes(snapshot.aiLevelGiftStatus || ''),
    };
  }

  async function checkin() {
    if (options.readOnly.value || checking.value || growth.value?.checkedInToday) return;
    const owner = user.id;
    checkinFailed.value = false;
    checking.value = true;
    const markFailed = () => {
      // 游客由请求拦截统一引导注册。
      if (owner === user.id && user.role !== 'visitor' && !options.readOnly.value) checkinFailed.value = true;
    };
    try {
      const res = await doCheckin();
      if (owner !== user.id || options.readOnly.value) return;
      if (res?.status !== 200 || !res.data?.ok) return markFailed();
      if (res.data.already) {
        message.info(t('growth.alreadyChecked'));
      } else {
        const celebrate = preferences.value?.celebrationEnabled !== false;
        options.onReceipt(checkinReceipt(t, res.data, !celebrate));
        recordOperation({ module: '成长', operation: '每日签到成功' });
        if (res.data.leveledUp && res.data.growth) {
          if (celebrate) levelUp.value = celebration(res.data.growth as Growth);
          void markRead(); // 签到当场已看到升级反馈，避免刷新后重复弹出
          recordOperation({ module: '成长', operation: '成长等级提升' });
        }
        if (res.data.milestone) {
          recordOperation({ module: '成长', operation: '连签里程碑达成' });
        }
      }
      // 共享读模型由 doCheckin 统一同步；页面仅补充热力图等专属区域。
      options.onChanged?.();
    } catch (error) {
      markFailed();
      console.error('签到失败:', error);
    } finally {
      checking.value = false;
    }
  }

  /** 打开概览时提示未读升级并清除红点；每次挂载最多提示一次。 */
  let announced = false;
  function announceUnreadLevelUp() {
    if (announced || !growth.value?.hasUnreadLevelUp) return;
    announced = true;
    if (preferences.value?.celebrationEnabled !== false) levelUp.value = celebration(growth.value);
    else message.info(t('growth.leveledUp', { lv: growth.value.level, name: growth.value.name }));
    void markRead();
  }

  return { checking, checkinFailed, levelUp, checkin, announceUnreadLevelUp };
}
