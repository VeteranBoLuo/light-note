<template>
  <div class="inv" :class="{ 'is-mobile': bookmark.isMobile, 'is-narrow': bookmark.isMobileDevice }">
    <header v-if="showHeading" class="inv-head">
      <h2>{{ t('growth.inventoryTitle') }}</h2>
      <MembershipEntry v-if="canOpenMembership && !bookmark.isMobile" :active="growth?.memberActive" />
    </header>
    <BTabs
      class="inv-tabs"
      :active-tab="activeTab"
      :options="tabOptions"
      variant="line"
      @update:active-tab="selectTab"
    />
    <section v-if="visitedTabs.has('overview')" v-show="activeTab === 'overview'" class="inv-overview">
      <div v-if="!inv && !inventoryError" class="inv-state"><BLoading inline loading /></div>
      <div v-if="inventoryError" class="inv-state" role="alert">
        {{ t('growth.inventoryLoadFailed') }}
        <BButton @click="loadInventory">{{ t('common.retry') }}</BButton>
      </div>
      <div v-if="inv" class="inv-assets" :aria-label="t('growth.inventoryAssetsTitle')">
        <article class="asset">
          <span class="asset-icon"><SvgIcon :src="icon.growth.coin" :size="22" /></span>
          <div class="asset-body">
            <span>{{ t('growth.assetPoints') }}</span>
            <strong>{{ (inv?.assets.points || 0).toLocaleString(locale) }}</strong>
          </div>
          <p>{{ t('growth.assetPointsHint') }}</p>
          <footer>
            <BButton type="text" class="asset-detail" @click="selectTab('points')">
              {{ t(bookmark.isMobileDevice ? 'growth.inventoryDetailShort' : 'growth.pointsLogTitle') }}
              <SvgIcon :src="icon.arrow_right" :size="14" aria-hidden="true" />
            </BButton>
            <BButton :disabled="readOnly" @click="goToExchange()">{{ t('growth.assetExchange') }}</BButton>
          </footer>
        </article>
        <article class="asset">
          <span class="asset-icon"><SvgIcon :src="icon.growth.ai" :size="22" /></span>
          <div class="asset-body">
            <span>{{ t('growth.assetAiBalance') }}</span>
            <strong :title="(inv?.assets.aiBonusTokens || 0).toLocaleString(locale) + ' tokens'">
              {{ fmtTokens(inv?.assets.aiBonusTokens || 0) }} <small>tokens</small>
            </strong>
          </div>
          <p>{{ t(permanentOnly ? 'aiQuotaOneTime.retained' : 'growth.assetAiHint') }}</p>
          <footer>
            <BButton type="text" class="asset-detail" @click="selectTab('ai')">
              {{ t(bookmark.isMobileDevice ? 'growth.inventoryDetailShort' : 'growth.inventoryAiUsage') }}
              <SvgIcon :src="icon.arrow_right" :size="14" aria-hidden="true" />
            </BButton>
            <BButton :disabled="readOnly" @click="openAcquire">{{ t('settings.ai.acquireQuota') }}</BButton>
          </footer>
        </article>
        <article class="asset asset-storage">
          <span class="asset-icon"><SvgIcon :src="icon.growth.storage" :size="22" /></span>
          <div class="asset-body">
            <span>{{ t('growth.assetStorage') }}</span>
            <strong>{{ fmtStorage(inv?.assets.storageBonusMb || 0) }}</strong>
          </div>
          <p>{{ t('growth.assetStorageHint') }}</p>
          <footer>
            <BButton :disabled="readOnly" @click="goToStore('storage')">{{ t('growth.assetBuyStorage') }}</BButton>
          </footer>
        </article>
      </div>
      <MembershipEntry
        v-if="canOpenMembership && (bookmark.isMobile || !showHeading)"
        class="inv-member-entry"
        :active="growth?.memberActive"
      />
      <section v-if="inv" class="inv-items-panel">
        <h3 class="inv-label">{{ t('growth.inventoryItemsTitle') }}</h3>
        <div class="inv-items">
          <div v-for="it in visibleItems" :key="it.id" class="inv-item">
            <span class="item-icon"><SvgIcon :src="itemIcon(it.id)" :size="26" /></span>
            <div class="item-main">
              <div class="item-name-row"
                ><strong>{{ it.id === 'makeup_card' ? t('growth.shopItems.makeup_card.name') : it.name }}</strong
                ><span :class="{ 'is-empty': it.qty < 1 }">{{
                  it.qty > 0 ? '×' + it.qty : t('growth.itemEmptyQty')
                }}</span></div
              >
              <p>{{ itemDescription(it) }}</p>
            </div>
            <BButton
              v-if="it.action === 'use'"
              :loading="usingId === it.id"
              :disabled="readOnly || it.qty < 1 || Boolean(usingId)"
              @click="onUse(it)"
              >{{ t('growth.itemUse') }}</BButton
            >
            <div v-else-if="it.action === 'makeup'" class="item-actions">
              <BButton type="text" :disabled="readOnly" @click="goToExchange('makeup_card')">
                {{ t('growth.assetExchange') }}
              </BButton>
              <BButton
                :disabled="readOnly || it.qty < 1 || !canMakeup"
                :title="
                  readOnly ? t('growth.adminContextActionUnavailable') : !canMakeup ? t('growth.itemMakeupHint') : ''
                "
                @click="onMakeup"
                >{{ t('growth.itemGoMakeup') }}</BButton
              >
            </div>
          </div>
        </div>
      </section>
      <LotteryRecords :key="accountKey" inventory :revision="historyRevision" />
    </section>
    <div v-if="loginRequired && activeTab !== 'overview'" class="inv-state">
      {{ t('personCenter.pointsLoginRequired') }}
      <BButton @click="bookmark.isShowLogin = true">{{ t('personCenter.loginRegister') }}</BButton>
    </div>
    <InventoryPointsDetails
      v-if="visitedTabs.has('points') && !loginRequired"
      v-show="activeTab === 'points'"
      :show-summary="showPointsSummary"
    />
    <InventoryAiUsage
      v-if="visitedTabs.has('ai') && !loginRequired"
      v-show="activeTab === 'ai'"
      :key="accountKey"
      :active="activeTab === 'ai'"
      :read-only="readOnly"
      :balance-revision="historyRevision"
      @acquire="openAcquire"
    />
    <EntitlementAcquireModal v-model:visible="acquireVisible" asset="ai" />
  </div>
</template>

<script setup lang="ts">
  import MembershipEntry from '@/view/membership/MembershipEntry.vue';
  import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import type { InventoryItem } from '@/composables/useGrowth.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { recordOperation } from '@/api/commonApi.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import LotteryRecords from './LotteryRecords.vue';
  import InventoryPointsDetails from './InventoryPointsDetails.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import type { InventoryTab } from '@/utils/inventoryNavigation';
  import { bookmarkStore, useUserStore } from '@/store';
  import EntitlementAcquireModal from '@/components/support/EntitlementAcquireModal.vue';
  import { formatAiTokens } from '@/utils/growthAssetChange';
  import { MAKEUP_WINDOW_DAYS } from '@lightnote/shared';

  const { t, locale } = useI18n();
  const router = useRouter();
  const InventoryAiUsage = defineAsyncComponent(() => import('./InventoryAiUsage.vue'));
  const props = withDefaults(defineProps<{ readOnly?: boolean; showPointsSummary?: boolean; showHeading?: boolean }>(), {
    readOnly: false,
    showPointsSummary: true,
    showHeading: true,
  });
  const emit = defineEmits<{ 'open-calendar': [] }>();
  const activeTab = defineModel<InventoryTab>('activeTab', { default: 'overview' });
  const readOnly = computed(() => props.readOnly);
  const { inventory: inv, inventoryError, growth, loadInventory, useItem } = useGrowth();
  const permanentOnly = computed(() => inv.value?.billingMode === 'permanent_only' || growth.value?.billingMode === 'permanent_only');
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const loginRequired = computed(() => !user.id || user.role === 'visitor');
  const canOpenMembership = computed(() => !loginRequired.value && !readOnly.value);
  const accountKey = computed(() => [user.id, user.role, user.adminContext?.id || ''].join(':'));
  const acquireVisible = ref(false);
  const visitedTabs = reactive(new Set<InventoryTab>());
  watch([activeTab, accountKey], ([tab, owner], previous) => {
    if (owner !== previous?.[1]) {
      visitedTabs.clear();
      acquireVisible.value = false;
    }
    if (visitedTabs.has(tab)) return;
    visitedTabs.add(tab);
    if (tab === 'overview') void loadInventory();
  }, { immediate: true });
  const tabOptions = computed(() => [
    { key: 'overview', label: t('growth.inventoryOverview') },
    { key: 'points', label: t('growth.pointsLogTitle') },
    { key: 'ai', label: t('growth.inventoryAiUsage') },
  ]);
  function selectTab(tab?: string) {
    if (tab === 'overview' || tab === 'points' || tab === 'ai') activeTab.value = tab;
  }

  const historyRevision = ref(0);
  const visibleItems = computed(() => (inv.value?.items || []).filter((item) => item.id !== 'ai_pack' || item.qty > 0));
  const canMakeup = computed(() => Boolean(growth.value?.makeupDays?.length));

  const usingId = ref<string | null>(null);

  function goToExchange(target?: string) {
    if (readOnly.value) return;
    void router.push({
      path: '/growth',
      query: { section: 'rewards', reward: 'shop' },
      hash: target ? `#shop-${target}` : '',
    });
  }

  function goToStore(category: 'ai' | 'storage') {
    if (readOnly.value) return;
    void router.push({ path: '/store', query: { category } });
  }

  function openAcquire() {
    if (readOnly.value) return;
    if (loginRequired.value) goToStore('ai');
    else acquireVisible.value = true;
  }

  function fmtStorage(mb: number) {
    if (mb >= 1024) return (mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1) + 'GB';
    return mb + 'MB';
  }
  const fmtTokens = (n: number) => formatAiTokens(n, locale.value);
  function itemIcon(itemId: string) {
    return itemId === 'ai_pack' ? icon.growth.ai : icon.growth.checkin;
  }
  function itemDescription(item: InventoryItem) {
    return item.id === 'ai_pack'
      ? t(permanentOnly.value ? 'aiQuotaOneTime.legacyPackDescription' : 'growth.legacyAiPackDesc')
      : item.id === 'makeup_card'
        ? t('growth.inventoryMakeupHint', { n: MAKEUP_WINDOW_DAYS })
        : item.desc;
  }

  async function onUse(it: InventoryItem) {
    if (readOnly.value || usingId.value) return;
    usingId.value = it.id;
    try {
      const res = await useItem(it.id);
      if (res?.status === 200 && res.data?.ok) {
        historyRevision.value++;
        if (it.id === 'ai_pack') message.success(t('growth.aiPackUseOk', { n: fmtTokens(res.data.amount || 0) }));
        else message.success(t('growth.itemUse'));
        recordOperation({ module: '成长', operation: '使用成长物品' });
      } else {
        message.info(t('growth.itemUseFail'));
      }
    } catch {
      message.info(t('growth.itemUseFail'));
    } finally {
      usingId.value = null;
    }
  }

  function onMakeup() {
    if (readOnly.value || !canMakeup.value) return;
    emit('open-calendar');
  }

</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .inv,
  .inv-overview {
    display: flex;
    flex-direction: column;
    gap: .ui-space(18px) [];
    color: var(--text-color);
    min-width: 0;
  }
  .inv-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
  }
  .inv-state[role='alert'] {
    background: var(--workspace-content);
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
  }
  .inv-head h2 {
    margin: 0;
    font-size: .ui-font(28px) [];
  }
  .inv-state {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: .ui-space(12px) [];
    padding: .ui-space(32px) [] 0;
    color: var(--desc-color);
  }
  .inv-member-entry {
    display: flex;
    justify-content: flex-start;
    min-height: var(--ui-control-44, 44px);
  }
  .inv-member-entry :deep(svg:last-child) {
    margin-inline-start: auto;
  }
  .inv-tabs {
    flex-shrink: 0;
    border-bottom-color: var(--workspace-divider);
    margin: 0;
  }
  .inv-tabs :deep(.tab.is-active) {
    color: var(--workspace-purple-text);
  }
  .inv-assets {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    background: var(--workspace-content);
  }
  .asset {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: .ui-space(8px) [] .ui-space(12px) [];
    padding: .ui-space(20px) [];
    min-width: 0;
  }
  .asset + .asset {
    border-inline-start: 1px solid var(--workspace-divider);
  }
  .asset-icon,
  .item-icon {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: .ui-control(36px) [];
    height: .ui-control(36px) [];
    border-radius: 9px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .asset-body {
    display: flex;
    flex-direction: column;
    gap: .ui-space(5px) [];
    min-width: 0;
  }
  .asset-body > span {
    font-size: .ui-font(13px) [];
  }
  .asset-body strong {
    font-size: .ui-font(26px) [];
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .asset-body small {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-weight: normal;
    white-space: nowrap;
  }
  .asset > p {
    grid-column: 1 / -1;
    margin: 0;
    font-size: .ui-font(12px) [];
    color: var(--desc-color);
    line-height: 1.6;
  }
  .asset footer {
    display: flex;
    grid-column: 1 / -1;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(5px) [];
    align-self: end;
  }
  .asset-storage footer {
    justify-content: flex-end;
  }
  .asset footer .b_btn {
    font-size: .ui-font(13px) [];
  }
  .asset-detail.b_btn {
    padding-inline: 0;
    color: var(--workspace-purple-text);
  }
  .inv-label {
    margin: 0 0 .ui-space(12px) [];
    font-size: .ui-font(17px) [];
  }
  .inv-items {
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    background: var(--workspace-content);
  }
  .inv-item {
    display: flex;
    align-items: center;
    gap: .ui-space(14px) [];
    padding: .ui-space(14px) [];
  }
  .inv-item + .inv-item {
    border-block-start: 1px solid var(--workspace-divider);
  }
  .item-icon {
    width: .ui-control(40px) [];
    height: .ui-control(40px) [];
    border-radius: 10px;
  }
  .item-main {
    flex: 1;
    min-width: 0;
  }
  .item-name-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(10px) [];
    font-size: .ui-font(14px) [];
  }
  .item-name-row > span {
    color: var(--primary-color);
    font-size: .ui-font(12px) [];
  }
  .item-name-row > span.is-empty {
    color: var(--desc-color);
  }
  .item-main p {
    margin: .ui-space(6px) [] 0 0;
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    line-height: 1.6;
  }
  .item-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(8px) [];
    margin-left: auto;
  }
  .item-actions > .b_btn,
  .inv-item > .b_btn {
    flex-shrink: 0;
  }
  .item-actions > .b_btn:not(.text_btn):not(:disabled),
  .inv-item > .b_btn:not(:disabled) {
    border: 1px solid var(--primary-color);
    color: var(--workspace-purple-text);
    background: transparent;
  }
  .is-narrow .inv-assets {
    grid-template-columns: 1fr;
  }
  .is-narrow .asset {
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    padding: .ui-space(12px) [];
    gap: .ui-space(8px) [];
  }
  .is-narrow .asset + .asset {
    border-inline-start: 0;
    border-block-start: 1px solid var(--workspace-divider);
  }
  .is-narrow .asset > p {
    display: none;
  }
  .is-narrow .asset-body strong {
    font-size: .ui-font(22px) [];
  }
  .is-narrow .asset footer {
    grid-column: 3;
    grid-row: 1;
    flex-direction: column;
    align-items: flex-end;
    align-self: center;
  }
  .is-mobile.inv,
  .is-mobile .inv-overview {
    gap: .ui-space(14px) [];
  }
  .is-mobile .inv-tabs :deep(.tab) {
    flex: 1;
    justify-content: center;
    min-width: 0;
    min-height: .ui-control(44px) [];
    text-align: center;
    white-space: normal;
  }
  .is-mobile .inv-tabs {
    gap: .ui-space(6px) [];
  }
  .is-mobile .inv-label {
    font-size: .ui-font(15px) [];
    margin-bottom: .ui-space(10px) [];
  }
  .is-mobile .inv-item {
    padding: .ui-space(10px) [];
    gap: .ui-space(8px) [];
    flex-wrap: wrap;
  }
  .is-mobile .item-main {
    flex-basis: 50%;
  }
  .is-mobile .inv-item > .b_btn {
    margin-left: auto;
  }
</style>
