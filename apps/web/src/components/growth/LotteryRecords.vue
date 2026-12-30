<template>
  <section
    class="lr"
    :class="{ 'is-mobile': bookmark.isMobile, 'is-inventory': inventory, 'is-lottery': !inventory, 'is-empty': noDraws }"
  >
    <template v-if="noDraws">
      <img src="@/assets/growth/parcel.svg" alt="" />
      <div>
        <strong>{{ t('growth.lotteryHistoryEmpty') }}</strong>
        <p>{{ t('growth.lotteryHistoryEmptyHint') }}</p>
      </div>
    </template>
    <header v-else class="lr-head">
      <h3>{{ t(inventory ? 'growth.inventoryRecent' : 'growth.lotteryRecent') }}</h3>
      <BButton type="text" tone="muted" @click="openRecords()"
        >{{ t(bookmark.isMobile ? 'growth.mobileGrowth.records' : inventory ? 'growth.inventoryHistoryTitle' : 'growth.lotteryAllRecords') }} <SvgIcon :src="icon.arrow_right" :size="15"
      /></BButton>
    </header>
    <div v-if="recentLoading && !recent.length" class="lr-state"><BLoading delayed inline loading /></div>
    <div v-else-if="recentError && !recent.length" class="lr-state" role="alert">
      {{ historyText('Failed') }} <BButton @click="loadRecent">{{ t('common.retry') }}</BButton>
    </div>
    <p v-else-if="inventory && !recent.length" class="lr-state">{{ historyText('Empty') }}</p>
    <template v-else-if="inventory">
      <div v-if="!bookmark.isMobile" class="lr-row lr-columns" aria-hidden="true">
        <span>{{ t('growth.lotteryHistoryReward') }}</span
        ><span>{{ t('growth.inventoryHistorySource') }}</span>
        <span>{{ t('growth.lotteryHistoryTime') }}</span
        ><span>{{ t('growth.lotteryHistoryStatus') }}</span>
      </div>
      <div v-for="row in recent" :key="row.id" class="lr-row">
        <span v-if="bookmark.isMobile" class="lr-symbol">
          <SvgIcon :src="row.results.length === 1 ? prizeIcon(row.results[0]) : icon.growth.reward" :size="18" />
        </span>
        <div class="lr-reward" :title="recordStatus(row)">
          <span v-if="!bookmark.isMobile" class="lr-icon" :class="{ 'is-ai': row.results[0]?.kind === 'ai_pack' }">
            <SvgIcon :src="row.results.length === 1 ? prizeIcon(row.results[0]) : icon.growth.reward" :size="16" />
          </span>
          <strong v-if="row.results.length === 1">{{ label(row.results[0]) }}</strong>
          <BButton v-else type="text" @click="openRecords(row.id)">{{
            t('growth.lotteryRewardCount', { n: row.results.length })
          }}</BButton>
        </div>
        <div class="lr-meta">
          <span class="lr-mode">{{ recordTitle(row) }}</span>
          <time :datetime="row.createdAt">{{ time(row.createdAt, bookmark.isMobile) }}</time>
        </div>
        <span v-if="!bookmark.isMobile" class="lr-delivered"><SvgIcon :src="icon.growth.action" :size="16" />{{ recordStatus(row) }}</span>
      </div>
    </template>
    <ul v-else-if="recentDraws.length" class="lr-draws">
      <li v-for="row in recentDraws" :key="row.id" :class="`is-${row.top.kind}`">
        <img :src="prizeArt(row.top)" alt="" />
        <div>
          <strong>{{ row.title }}</strong>
          <span>{{ row.meta }}</span>
        </div>
        <BButton
          v-if="row.count > 1"
          type="text"
          :aria-label="t('growth.lotteryExpandRewards', { n: row.count })"
          @click="openRecords(row.id)"
        >
          <SvgIcon :src="icon.arrow_right" :size="15" />
        </BButton>
      </li>
    </ul>
    <div v-if="recentError && recent.length" class="lr-state" role="alert">
      {{ historyText('Failed') }} <BButton @click="loadRecent">{{ t('common.retry') }}</BButton>
    </div>

    <BDrawer
      :open="opened"
      :title="historyText('Title')"
      width="var(--ui-layout-560, 560px)"
      mobile-full-screen
      :mobile-page-header="bookmark.isMobile"
      @close="opened = false"
    >
      <div class="lr-drawer" :class="{ 'is-inventory': inventory }">
        <BTabs v-model:active-tab="mode" :options="modeOptions" variant="pill" />
        <p class="lr-note">{{ historyText('Hint') }}</p>
        <div ref="listRef" class="lr-list" v-auto-scrollbar @scroll.passive="loadNearEnd">
          <div v-if="listLoading && !rows.length" class="lr-state"><BLoading delayed inline loading /></div>
          <p v-else-if="!listError && !rows.length" class="lr-state">{{ historyText('Empty') }}</p>
          <article v-for="row in rows" :key="row.id" class="lr-receipt">
            <header>
              <div
                ><strong>{{ recordTitle(row) }}</strong
                ><time :datetime="row.createdAt">{{ time(row.createdAt) }}</time></div
              >
              <div class="lr-receipt-status"
                ><span v-if="!inventory">{{
                  row.cost
                    ? t('growth.lotteryHistoryCost', { n: row.cost.toLocaleString(locale) })
                    : t('growth.lotteryHistoryFree')
                }}</span>
                <span class="lr-delivered"
                  ><SvgIcon :src="icon.growth.action" :size="15" />{{ recordStatus(row) }}</span
                ></div
              >
            </header>
            <div v-if="row.results.length === 1" class="lr-reward lr-receipt-reward">
              <SvgIcon :src="prizeIcon(row.results[0])" :size="20" /><strong>{{ label(row.results[0]) }}</strong>
              <span v-if="row.results[0].guaranteed" class="lr-pity">{{ t('growth.lotteryPityHitBadge') }}</span>
            </div>
            <template v-else>
              <p class="lr-summary">{{ summary(row) }}</p>
              <BButton
                type="text"
                class="lr-expand"
                :aria-expanded="expanded.has(row.id)"
                :aria-controls="`draw-${row.id}`"
                @click="toggle(row.id)"
              >
                {{
                  t(expanded.has(row.id) ? 'growth.lotteryCollapseRewards' : 'growth.lotteryExpandRewards', {
                    n: row.results.length,
                  })
                }}
                <SvgIcon :src="icon.noteTree.chevron" :size="14" :class="{ 'is-open': expanded.has(row.id) }" />
              </BButton>
              <ol v-if="expanded.has(row.id)" :id="`draw-${row.id}`" class="lr-details">
                <li v-for="(prize, i) in row.results" :key="i"
                  ><span class="lr-index">{{ String(i + 1).padStart(2, '0') }}</span>
                  <SvgIcon :src="prizeIcon(prize)" :size="18" /><span>{{ label(prize) }}</span>
                  <span v-if="prize.guaranteed" class="lr-pity">{{ t('growth.lotteryPityHitBadge') }}</span>
                  <span v-if="prize.compensated" class="lr-pity">{{ t('growth.lotteryHistoryCompensated') }}</span>
                </li>
              </ol>
            </template>
          </article>
          <div v-if="listError" class="lr-state" role="alert"
            >{{ historyText('Failed') }} <BButton @click="loadPage(!rows.length)">{{ t('common.retry') }}</BButton></div
          >
          <div v-else-if="listLoading && rows.length" class="lr-state"><BLoading delayed inline loading /></div>
          <p v-else-if="rows.length && !hasMore" class="lr-end">{{ historyText('End') }}</p>
        </div>
      </div>
    </BDrawer>
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore, useUserStore } from '@/store';
  import { getLotteryHistory, getInventoryAcquisitions } from '@/api/growthApi';
  import { prizeArt, prizeIcon, prizeLabel, recordLabel, topPrize, type LotteryRecord } from '@/utils/lotteryPresentation';
  import type { AcquisitionKind, AcquisitionRecord } from '@/utils/inventoryAcquisitions';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = withDefaults(defineProps<{ inventory?: boolean; revision?: number }>(), {
    inventory: false,
    revision: 0,
  });
  const { t, locale } = useI18n();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  type HistoryRecord = LotteryRecord | AcquisitionRecord;
  const recent = ref<HistoryRecord[]>([]);
  const rows = ref<HistoryRecord[]>([]);
  const recentLoading = ref(false);
  const recentError = ref(false);
  const listLoading = ref(false);
  const listError = ref(false);
  const listRef = ref<HTMLElement | null>(null);
  const opened = ref(false);
  const mode = ref<AcquisitionKind | 'free' | 'paid'>('all');
  const cursor = ref<string | null>(null);
  const hasMore = ref(false);
  const expanded = ref(new Set<string>());
  let recentGeneration = 0;
  let listGeneration = 0;
  const owner = computed(() => [user.id, user.adminContext?.id, user.adminContext?.subjectUserId].join('|'));
  const modeOptions = computed(() =>
    props.inventory
      ? [
          { key: 'all', label: t('growth.pointsFilterAll') },
          { key: 'card', label: t('growth.inventoryFilterCard') },
          { key: 'ai_pack', label: t('growth.inventoryFilterAi') },
          { key: 'storage', label: t('growth.inventoryFilterStorage') },
          { key: 'points', label: t('growth.inventoryFilterPoints') },
        ]
      : [
          { key: 'all', label: t('growth.pointsFilterAll') },
          { key: 'free', label: t('growth.lotteryFreePoolTab') },
          { key: 'paid', label: t('growth.lotteryPaidPoolTab') },
        ],
  );
  const historyText = (suffix: string) =>
    t(`growth.${props.inventory ? 'inventoryHistory' : 'lotteryHistory'}${suffix}`);
  const recordTitle = (row: HistoryRecord) =>
    props.inventory
      ? t(`growth.inventorySources.${'source' in row ? row.source : 'other'}`)
      : recordLabel(row as LotteryRecord, t);
  function recordStatus(row: HistoryRecord) {
    const kind = row.results[0]?.kind;
    const key =
      props.inventory && row.results.every((prize) => prize.kind === kind)
        ? kind === 'card'
          ? 'inventoryStored'
          : kind === 'storage'
            ? 'inventoryApplied'
            : kind === 'ai_pack'
              ? 'lotteryCreditedBalance'
              : null
        : null;
    return t(`growth.${key || 'lotteryDelivered'}`);
  }
  const label = (prize: LotteryRecord['results'][number]) => prizeLabel(prize, t, locale.value);
  const time = (value: string, short = false) =>
    new Date(value).toLocaleString(locale.value, {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      year: short ? undefined : 'numeric',
    });
  const noDraws = computed(
    () => !props.inventory && !recentLoading.value && !recentError.value && !recent.value.length,
  );
  const recentDraws = computed(() =>
    (recent.value as LotteryRecord[])
      .filter((row) => row.results.length)
      .map((row) => {
        const top = topPrize(row.results);
        const count = row.results.length;
        const mode =
          row.mode === 'free' ? 'lotteryFreePoolTab' : count === 10 ? 'lotteryDrawTen' : 'lotteryDrawOne';
        return {
          id: row.id,
          top,
          count,
          title: count > 1 ? t('growth.lotteryTopOf', { reward: label(top), n: count }) : label(top),
          meta: [
            t(`growth.${mode}`),
            row.cost ? t('growth.lotteryCostLabel', { n: row.cost.toLocaleString(locale.value) }) : '',
            time(row.createdAt, true).replace(/ /g, '\u00a0'),
          ]
            .filter(Boolean)
            .join(' · '),
        };
      }),
  );
  function summary(row: HistoryRecord) {
    const grouped = new Map<string, LotteryRecord['results'][number]>();
    for (const prize of row.results) {
      const prior = grouped.get(prize.kind);
      grouped.set(prize.kind, { ...prize, amount: (prior?.amount || 0) + prize.amount });
    }
    return [...grouped.values()].map(label).join(' · ');
  }
  async function loadRecent() {
    const generation = ++recentGeneration;
    recentLoading.value = true;
    recentError.value = false;
    try {
      const response = await (props.inventory
        ? getInventoryAcquisitions({ limit: bookmark.isMobile ? 3 : 4 })
        : getLotteryHistory({ limit: 3 }));
      if (generation !== recentGeneration) return;
      if (response?.status !== 200 || !Array.isArray(response.data?.rows)) throw new Error('HISTORY_FAILED');
      recent.value = response.data.rows;
    } catch {
      if (generation === recentGeneration) recentError.value = true;
    } finally {
      if (generation === recentGeneration) recentLoading.value = false;
    }
  }
  async function loadPage(reset = false) {
    if (listLoading.value && !reset) return;
    const generation = ++listGeneration;
    listLoading.value = true;
    listError.value = false;
    try {
      const paging = { limit: 20, cursor: reset ? null : cursor.value };
      const response = await (props.inventory
        ? getInventoryAcquisitions({ ...paging, kind: mode.value as AcquisitionKind })
        : getLotteryHistory({ ...paging, mode: mode.value as 'all' | 'free' | 'paid' }));
      if (generation !== listGeneration) return;
      if (response?.status !== 200 || !Array.isArray(response.data?.rows)) throw new Error('HISTORY_FAILED');
      const data = response.data as { rows: HistoryRecord[]; hasMore: boolean; nextCursor: string | null };
      if (data.hasMore && (!data.rows.length || !data.nextCursor || data.nextCursor === paging.cursor))
        throw new Error('HISTORY_CURSOR_INVALID');
      rows.value = [
        ...new Map((reset ? data.rows : [...rows.value, ...data.rows]).map((row) => [row.id, row])).values(),
      ];
      hasMore.value = data.hasMore;
      cursor.value = data.nextCursor;
      if (reset && listRef.value) listRef.value.scrollTop = 0;
    } catch {
      if (generation === listGeneration) listError.value = true;
    } finally {
      if (generation === listGeneration) {
        listLoading.value = false;
        await nextTick();
        if (generation === listGeneration) loadNearEnd();
      }
    }
  }
  function openRecords(id?: string) {
    opened.value = true;
    if (mode.value !== 'all') mode.value = 'all';
    else void loadPage(true);
    expanded.value = new Set(id ? [id] : []);
  }
  function toggle(id: string) {
    const next = new Set(expanded.value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expanded.value = next;
  }
  function loadNearEnd() {
    const el = listRef.value;
    if (
      opened.value &&
      el &&
      el.clientHeight > 0 &&
      hasMore.value &&
      !listLoading.value &&
      !listError.value &&
      el.scrollHeight - el.scrollTop - el.clientHeight < 120
    )
      void loadPage();
  }
  watch(listRef, (el, _old, onCleanup) => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(loadNearEnd);
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });
  watch(
    mode,
    () => {
      rows.value = [];
      cursor.value = null;
      hasMore.value = false;
      expanded.value = new Set();
      if (opened.value) void loadPage(true);
    },
    { flush: 'sync' },
  );
  watch(
    owner,
    () => {
      ++listGeneration;
      cursor.value = null;
      hasMore.value = false;
      listLoading.value = false;
      listError.value = false;
      expanded.value = new Set();
      rows.value = [];
      recent.value = [];
      opened.value = false;
      void loadRecent();
    },
    { immediate: true },
  );
  watch(
    () => props.revision,
    () => {
      void loadRecent();
      if (opened.value) void loadPage(true);
    },
  );
  onBeforeUnmount(() => {
    ++recentGeneration;
    ++listGeneration;
  });
  defineExpose({ open: openRecords });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .lr {
    border: 1px solid var(--workspace-divider);
    border-radius: 14px;
    background: var(--workspace-content);
    padding: .ui-space(18px) [];
    color: var(--text-color);
  }
  .lr-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(12px) [];
    margin-bottom: .ui-space(12px) [];
  }
  .lr-head h3 {
    margin: 0;
    font-size: .ui-font(16px) [];
  }
  .lr-head .b_btn {
    gap: .ui-space(6px) [];
    flex-shrink: 0;
  }
  .lr-row {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1fr);
    align-items: center;
    gap: .ui-space(14px) [];
    padding: .ui-space(8px)[] .ui-space(12px)[];
    border-top: 1px solid var(--workspace-divider);
    font-size: .ui-font(13px) [];
  }
  .lr-row > * {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .lr-meta {
    display: contents;
  }
  .lr-meta > * {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .lr-columns {
    color: var(--desc-color);
    border-top: 0;
    padding-block: .ui-space(9px)[];
    border-radius: 8px;
    background: var(--surface-panel-bg);
    font-size: .ui-font(12px)[];
  }
  .lr-columns + .lr-row { border-top: 0; }
  .lr-meta time { color: var(--desc-color); font-variant-numeric: tabular-nums; }
  .lr-reward .lr-icon:first-child {
    display: grid;
    place-items: center;
    width: .ui-layout(28px)[];
    height: .ui-layout(28px)[];
    color: var(--warning-color);
    background: var(--chip-pending-bg);
    border-radius: 8px;
    &.is-ai { color: var(--workspace-purple-text); background: var(--workspace-purple-selected); }
  }
  .lr-reward {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
    min-width: 0;
  }
  .lr-reward > :first-child {
    flex-shrink: 0;
    color: var(--primary-color);
  }
  .lr-reward strong {
    font-weight: 600;
  }
  .lr-delivered {
    display: inline-flex;
    align-items: center;
    gap: .ui-space(5px) [];
    color: var(--success-color);
    font-size: .ui-font(12px) [];
  }
  .lr-delivered > :first-child {
    flex-shrink: 0;
  }
  .lr-note,
  .lr-end {
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    line-height: 1.6;
  }
  .lr-state {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .ui-space(10px) [];
    margin: 0;
    padding: .ui-space(24px) [] 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    flex-wrap: wrap;
  }
  .lr-drawer {
    min-width: 0;
    > .tab-container { flex-shrink: 0; flex-wrap: wrap; }
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: .ui-space(12px) [];
  }
  .lr-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .lr-receipt {
    padding: .ui-space(16px) [];
    margin-bottom: .ui-space(12px) [];
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    background: var(--workspace-content);
    font-size: .ui-font(14px) [];
  }
  .lr-receipt header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: .ui-space(12px) [];
  }
  .lr-receipt header > div {
    display: flex;
    flex-direction: column;
    gap: .ui-space(6px) [];
    min-width: 0;
  }
  .lr-receipt time {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  .lr-receipt-status {
    align-items: flex-end;
    text-align: right;
    flex-shrink: 0;
    max-width: 50%;
  }
  .lr-receipt-status .lr-delivered {
    max-width: 100%;
    text-align: left;
  }
  .lr-receipt-reward {
    margin-top: .ui-space(16px) [];
    flex-wrap: wrap;
  }
  .lr-summary {
    margin: .ui-space(14px) [] 0 .ui-space(6px) [];
    color: var(--desc-color);
    line-height: 1.7;
    font-size: .ui-font(13px) [];
  }
  .lr-expand {
    gap: .ui-space(6px) [];
    font-size: .ui-font(12px) [];
  }
  .lr-expand .is-open {
    transform: rotate(180deg);
  }
  .lr-details {
    list-style: none;
    margin: .ui-space(8px) [] 0 0;
    padding: 0;
  }
  .lr-details li {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    padding: .ui-space(8px) [] 0;
    font-size: .ui-font(13px) [];
    flex-wrap: wrap;
  }
  .lr-details li > :nth-child(2) {
    color: var(--primary-color);
    flex-shrink: 0;
  }
  .lr-index {
    color: var(--desc-color);
    width: .ui-layout(20px) [];
    font-variant-numeric: tabular-nums;
  }
  .lr-pity {
    border: 1px solid var(--primary-color);
    border-radius: 4px;
    color: var(--chip-pin-fg);
    padding: .ui-space(2px) [] .ui-space(4px) [];
    font-size: .ui-font(11px) [];
  }
  .lr-end {
    text-align: center;
    padding: .ui-space(12px) [] 0;
  }
  .is-mobile.lr {
    padding: .ui-space(14px) [];
  }
  .is-lottery.lr {
    border-radius: 18px;
    padding: .ui-space(14px) [] .ui-space(16px) [] .ui-space(16px) [];
  }
  .is-lottery .lr-head {
    margin-bottom: .ui-space(10px) [];
  }
  .is-empty.lr {
    display: flex;
    align-items: center;
    gap: .ui-space(14px) [];
    img {
      width: .ui-layout(44px) [];
      flex: none;
    }
    strong {
      font-size: .ui-font(14px) [];
    }
    p {
      margin: .ui-space(3px) [] 0 0;
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
    }
  }
  .lr-draws {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: .ui-space(12px) [];
    margin: 0;
    padding: 0;
    list-style: none;
    li {
      position: relative;
      display: flex;
      align-items: center;
      gap: .ui-space(12px) [];
      min-width: 0;
      padding: .ui-space(4px)[] .ui-space(12px)[];
      & + li { border-inline-start: 1px solid var(--workspace-divider); }
    }
    img {
      flex: none;
      width: .ui-layout(44px) [];
      height: .ui-layout(44px) [];
    }
    .is-points img {
      padding: .ui-space(4px) [];
      box-sizing: border-box;
    }
    div {
      flex: 1;
      min-width: 0;
    }
    strong,
    span {
      display: block;
      overflow-wrap: anywhere;
    }
    strong {
      font-size: .ui-font(14px) [];
      font-weight: 600;
    }
    span {
      margin-top: .ui-space(3px) [];
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
      font-variant-numeric: tabular-nums;
    }
    .b_btn {
      position: static;
      flex: none;
      height: auto;
      padding: 0;
      color: var(--desc-color);
      // 十连卡片整块可点，展开这一次的全部奖励。
      &::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: 14px;
      }
    }
  }
  @media (max-width: 1000px) {
    .lr-draws li + li { border-inline-start: 0; border-top: 1px solid var(--workspace-divider); padding-top: .ui-space(12px)[]; }
    .lr-draws {
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(8px) [];
    }
  }
  @import (reference) './mobile.less';
  .is-mobile.lr {
    .mobile-card();
    padding-block: .ui-space(8px)[];
    .lr-head { margin-bottom: .ui-space(4px)[]; }
    .lr-head .b_btn { .mobile-link(); }
    .lr-draws li, .lr-row { padding-inline: 0; }
    &.is-lottery { padding-bottom: .ui-space(16px)[]; }
  }
  .lr.is-inventory:not(.is-mobile, .is-empty) {
    padding: .ui-space(17px)[] .ui-space(24px)[] .ui-space(10px)[];
    border-radius: 18px;
    background: var(--surface-card-bg);
    border-color: var(--surface-divider-color);
    box-shadow: var(--surface-card-shadow);
    .lr-head { margin-bottom: .ui-space(7px)[]; }
    .lr-head h3 { font-size: .ui-font(17px)[]; }
    .lr-row { padding: .ui-space(11px)[] 0; }
    .lr-columns { padding-block: .ui-space(8px)[]; border-radius: 0; background: transparent; }
    .lr-columns + .lr-row { border-top: 1px solid var(--surface-divider-color); }
    .lr-meta, .lr-mode { color: var(--desc-color); }
  }
  .is-mobile.is-inventory {
    .lr-symbol {
      width: .ui-control(32px)[];
      height: .ui-control(32px)[];
      display: grid;
      place-items: center;
      border-radius: 10px;
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
    }
    .lr-row {
      grid-template-columns: auto minmax(0, 1fr) minmax(0, max-content);
      gap: .ui-space(10px)[];
      padding-block: .ui-space(8px)[];
    }
    .lr-head + .lr-row { border: 0; }
    .lr-meta { display: grid; grid-row: 1; grid-column: 2; gap: .ui-space(2px)[]; }
    .lr-mode { font-size: .ui-font(14px)[]; color: var(--text-color); }
    .lr-meta time { grid-row: auto; }
    .lr-reward { grid-column: 3; text-align: end; justify-content: end; max-width: 42vw; }
    .lr-reward strong { color: var(--text-color); font-size: .ui-font(14px)[]; font-weight: 600; }
  }
  .lr-drawer.is-inventory {
    .lr-receipt {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: .ui-space(8px) [] .ui-space(12px) [];
      border: none;
      border-bottom: 1px solid var(--workspace-divider);
      border-radius: 0;
      margin: 0;
      padding: .ui-space(18px) [] 0;
    }
    .lr-receipt header {
      display: contents;
    }
    .lr-receipt header > div:first-child {
      grid-column: 1;
      grid-row: 2;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: baseline;
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
      strong {
        font-weight: normal;
      }
    }
    .lr-receipt-status {
      grid-column: 2;
      grid-row: 2;
      align-self: center;
      max-width: .ui-layout(140px) [];
    }
    .lr-receipt-reward {
      grid-column: 1 / -1;
      grid-row: 1;
      margin: 0;
    }
  }
</style>
