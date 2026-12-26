import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { getManorAttention } from '@/api/growthApi.ts';
import { useGrowth } from '@/composables/useGrowth.ts';
import { useUserStore } from '@/store';
import { showManorEntry } from '@/utils/manorAccess';

/** 服务端只统计现在就能收的东西：每日任务水滴（已扣水桶余量）、成熟地块、满仓产出、工坊成品和等级礼物。 */
export interface ManorAttention {
  fresh: boolean;
  water: number;
  ripe: number;
  rewards: number;
  tankFull?: number;
  compostFull?: boolean;
  crafted?: boolean;
  /** 完成 1 / 2 / 3 项每日任务累计可领的水滴与每天上限，供每日任务卡说明规则。 */
  waterTiers: number[];
  dailyWater: number;
}

/** 路由切换时的复读间隔：完成任务后换个页面就能看到提醒，又不会每次跳转都请求。 */
const ROUTE_REFRESH_MS = 60 * 1000;

// 顶栏入口、手机顶栏和每日任务卡共用一份；记下所属账号，切换账号后旧值立即失效。
const state = ref<{ owner: string; value: ManorAttention | null } | null>(null);
let ownerId = '';
let generation = 0;
let inFlight: Promise<void> | null = null;
let loadedAt = 0;

/**
 * 静默刷新，不打扰用户：网络失败时保留旧值，服务端拒绝（如庄园关闭）时清空。
 * force 用于离开庄园等明确会改变结果的时机。
 */
export function refreshManorAttention(force = false): Promise<void> {
  const uid = useUserStore().id || '';
  if (uid !== ownerId) {
    ownerId = uid;
    generation += 1;
    state.value = null;
    inFlight = null;
    loadedAt = 0;
  }
  if (!uid) return Promise.resolve();
  if (inFlight && !force) return inFlight;
  // 写后刷新不能复用写前请求，否则迟到快照会重新点亮已领取的提醒。
  if (force) { generation += 1; inFlight = null; }
  if (!force && Date.now() - loadedAt < ROUTE_REFRESH_MS) return Promise.resolve();
  const sequence = generation;
  inFlight = getManorAttention()
    .then((res) => {
      if (sequence !== generation) return;
      state.value = { owner: uid, value: res?.status === 200 && res.data ? (res.data as ManorAttention) : null };
      loadedAt = Date.now();
    })
    .catch(() => undefined)
    .finally(() => {
      if (sequence === generation) inFlight = null;
    });
  return inFlight;
}

export function useManorAttention() {
  const { t, locale } = useI18n();
  const user = useUserStore();
  const { growth } = useGrowth();
  const attention = computed(() => (state.value && state.value.owner === user.id ? state.value.value : null));
  /** 顶栏与成长概览共用提醒，移动端二级页没有庄园顶栏入口。 */
  const entryVisible = computed(() => showManorEntry(growth.value, user.adminContext, locale.value));
  const visibleAttention = computed(() => entryVisible.value ? attention.value : null);
  /** 入口提醒的原因，按「新开放 → 水滴 → 收获 → 存满／成品 → 等级礼物」排列，空数组表示没有要提醒的。 */
  const reasons = computed(() => {
    if (user.preferences?.manorEntryDot === false) return [];
    const value = attention.value;
    if (!value) return [];
    if (value.fresh) return [t('manor.attention.fresh')];
    return [
      value.water > 0 ? t('manor.attention.water', { n: value.water }) : '',
      value.ripe > 0 ? t('manor.attention.ripe', { n: value.ripe }) : '',
      (value.tankFull || 0) > 0 ? t('manor.attention.tankFull') : '',
      value.compostFull ? t('manor.attention.compostFull') : '',
      value.crafted ? t('manor.attention.crafted') : '',
      value.rewards > 0 ? t('manor.attention.rewards') : '',
    ].filter(Boolean);
  });
  const entryLabel = computed(() => [t('manor.title'), ...reasons.value].join(' · '));
  return { attention, entryVisible, visibleAttention, reasons, entryLabel, refresh: refreshManorAttention };
}
