<template>
  <div class="purchase-history">
    <div v-if="error" class="purchase-history__state" role="alert">
      <span>{{ t('entitlementStore.layout.recordsFailed') }}</span>
      <BButton type="text" @click="emit('retry')">{{ t('common.retry') }}</BButton>
    </div>
    <div v-else-if="!ready" class="purchase-history__state">
      <BLoading delayed inline loading :title="t('entitlementStore.layout.historyLoading')" />
    </div>
    <div v-else-if="!authenticated || (!orders.length && !pendingOrders.length)" class="purchase-history__state">
      <SvgIcon :src="icon.noteDetail.history" size="23" aria-hidden="true" />
      <strong>{{ t(authenticated ? 'entitlementStore.historyEmpty' : 'entitlementStore.layout.historyGuest') }}</strong>
    </div>
    <template v-else>
      <section v-for="section in sections" :key="section.key" class="purchase-history__section">
        <h3 v-if="section.heading">{{ section.heading }}</h3>
        <ul class="purchase-history__orders">
          <li
            v-for="{ order, benefit, kind, date } in section.rows"
            :key="'intentId' in order ? order.intentId : order.id"
            class="purchase-order"
          >
            <span class="purchase-order__icon" :class="kind" aria-hidden="true">
              <SvgIcon :src="orderIcons[kind]" size="21" />
            </span>
            <div class="purchase-order__main">
              <strong>{{ 'title' in order && order.title ? order.title : orderTitle(order) }}</strong>
              <div class="purchase-order__detail">
                <time :datetime="date || undefined">{{ formatDate(date) }}</time>
                <span v-if="order.paymentProvider">
                  · {{ t('entitlementStore.confirm.' + order.paymentProvider) }}</span
                >
                <span v-if="benefit" class="purchase-order__benefit">{{ benefit }}</span>
              </div>
            </div>
            <div class="purchase-order__end">
              <strong>¥{{ Number(order.amount).toFixed(2) }}</strong>
              <BButton v-if="'intentId' in order" type="soft" @click="emit('view-order', order.intentId)">
                {{ t('entitlementStore.layout.viewStatus') }}
              </BButton>
              <BChip v-else-if="order.closedStatus" tone="neutral">
                {{ t('entitlementStore.layout.' + order.closedStatus) }}
              </BChip>
              <BChip
                v-else
                :tone="
                  order.donationReceived || order.rewardStatus === 'credited'
                    ? 'success'
                    : order.rewardStatus === 'ineligible'
                      ? 'danger'
                      : 'pending'
                "
                >{{ orderStatus(order) }}</BChip
              >
            </div>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { SUPPORT_PACKAGE_CATALOG } from '@lightnote/shared';
  import type { AfdianSupportOrder, PendingCheckoutOrder } from '@/api/supportApi';
  import { formatStorePackageBenefit, getStorePackageTier } from '@/utils/storePackagePresentation';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = withDefaults(
    defineProps<{
      orders: AfdianSupportOrder[];
      pendingOrders?: PendingCheckoutOrder[];
      authenticated: boolean;
      ready: boolean;
      error: boolean;
    }>(),
    { pendingOrders: () => [] },
  );
  const emit = defineEmits<{ retry: []; 'view-order': [id: string] }>();
  const { t, locale } = useI18n();

  type Order = PendingCheckoutOrder | AfdianSupportOrder;
  const presentOrder = (order: Order) => ({
    order,
    benefit: formatBenefit(order),
    kind: orderKind(order),
    date: 'intentId' in order ? order.createdAt : order.recordedAt || order.confirmedAt,
  });
  const sections = computed(() =>
    [
      {
        key: 'pending',
        heading: t('entitlementStore.layout.pendingOrders'),
        rows: props.pendingOrders.map(presentOrder),
      },
      {
        key: 'history',
        heading: props.pendingOrders.length ? t('entitlementStore.layout.previousOrders') : '',
        rows: props.orders.map(presentOrder),
      },
    ].filter((section) => section.rows.length),
  );

  function formatBenefit(order: Order) {
    if ('intentId' in order) return formatStorePackageBenefit(order.benefit, locale.value, t);
    if (order.closedStatus) return '';
    const credited = order.rewardStatus === 'credited';
    return formatStorePackageBenefit(
      {
        aiTokens: credited ? order.grantedTokens : order.rewardTokens,
        storageMb: credited ? order.grantedStorageMb : order.rewardStorageMb,
      },
      locale.value,
      t,
    );
  }

  function orderTitle(order: Pick<AfdianSupportOrder, 'intentType' | 'skuId'>) {
    if (order.intentType === 'donation') return t('entitlementStore.sponsor.title');
    if (order.skuId === 'lifetime-member') return t('membership.title');
    const item = order.intentType === 'permanent' && SUPPORT_PACKAGE_CATALOG.find((sku) => sku.skuId === order.skuId);
    if (!item) return t('entitlementStore.layout.resourcePurchase');
    return (
      t('entitlementStore.tabs.' + item.category) +
      ' · ' +
      t('entitlementStore.tiers.' + getStorePackageTier(item.skuId))
    );
  }

  function formatDate(value?: string | null) {
    if (!value) return t('common.unknown');
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  const orderIcons = {
    donation: icon.support.heart,
    membership: icon.growth.crown,
    combo: icon.growth.reward,
    storage: icon.resource.cloud,
    ai: icon.organize.spark,
    other: icon.noteDetail.history,
  };
  function orderKind(order: Order) {
    if (order.intentType === 'donation') return 'donation';
    if (order.skuId === 'lifetime-member') return 'membership';
    const category = SUPPORT_PACKAGE_CATALOG.find((sku) => sku.skuId === order.skuId)?.category;
    if (category) return category;
    const space = 'intentId' in order ? order.benefit.storageMb : order.rewardStorageMb;
    const tokens = 'intentId' in order ? order.benefit.aiTokens : order.rewardTokens;
    if (space) return tokens ? 'combo' : 'storage';
    return tokens ? 'ai' : 'other';
  }

  function orderStatus(order: AfdianSupportOrder) {
    if (order.intentType === 'donation')
      return t(order.donationReceived ? 'entitlementStore.sponsor.received' : 'entitlementJourney.review');
    if (order.rewardStatus === 'credited') return t('entitlementStore.credited');
    if (['manual_review', 'reversal_review'].includes(order.rewardStatus || '')) return t('entitlementJourney.review');
    if (order.rewardStatus === 'ineligible') return t('entitlementJourney.failed');
    return t('entitlementStore.processing');
  }
</script>

<style scoped lang="less">
  .purchase-history h3 {
    margin: var(--ui-space-14, 14px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }
  .purchase-history__section + .purchase-history__section {
    border-top: 1px solid var(--surface-divider-color);
    margin-top: var(--ui-space-4, 4px);
  }
  .purchase-history__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-5, 5px);
    padding: var(--ui-space-16, 16px) var(--ui-space-8, 8px);
    min-height: var(--ui-layout-94, 94px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }
  .purchase-history__state strong {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }
  .purchase-history__orders {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .purchase-order {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-13, 13px);
    min-height: var(--ui-layout-74, 74px);
    box-sizing: border-box;
    padding: var(--ui-space-12, 12px) 0;
    border-top: 1px solid var(--surface-divider-color);
    font-size: var(--ui-font-14, 14px);
  }
  .purchase-order:first-child {
    border-top: 0;
  }
  .purchase-order__icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-36, 36px);
    aspect-ratio: 1;
    border-radius: 11px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    &.donation {
      color: var(--support-heart-color);
      background: var(--chip-danger-bg);
    }
    &.storage {
      color: var(--info-color);
      background: var(--chip-todo-bg);
    }
    &.combo,
    &.membership {
      color: var(--warning-color);
      background: var(--chip-pending-bg);
    }
  }
  .purchase-order__main,
  .purchase-order__end {
    display: grid;
    gap: var(--ui-space-3, 3px);
    min-width: 0;
  }
  .purchase-order__main strong {
    overflow-wrap: anywhere;
  }
  .purchase-order__detail {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .purchase-order__end {
    justify-items: end;
  }
  .purchase-order__end strong {
    font-size: var(--ui-font-16, 16px);
    line-height: 1.35;
    font-variant-numeric: tabular-nums;
  }
  .purchase-order__end .b-chip {
    border-radius: 6px;
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
  }
  .purchase-order__detail span:not(.purchase-order__benefit) {
    white-space: nowrap;
  }
  .purchase-order__benefit::before {
    content: ' · ';
  }
  @media (max-width: 767px) {
    .purchase-order {
      gap: var(--ui-space-9, 9px);
      min-height: var(--ui-layout-76, 76px);
    }
    .purchase-order__icon {
      width: var(--ui-layout-32, 32px);
    }
    .purchase-order__end .b_btn {
      min-height: var(--ui-control-34, 34px);
      font-size: var(--ui-font-13, 13px);
      padding-inline: var(--ui-space-10, 10px);
    }
    .purchase-order__benefit {
      display: block;
      &::before {
        content: none;
      }
    }
  }
  .purchase-history {
    container-type: inline-size;
  }
  @container (max-width: 18rem) {
    .purchase-order {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .purchase-order__icon {
      display: none;
    }
  }
</style>
