<template>
  <BCard
    v-if="'campaignSkuId' in item"
    as="article"
    class="package-card is-campaign"
    :class="{ 'is-mobile': bookmark.isMobile, 'is-storage': item.category === 'storage' }"
    :padding="bookmark.isMobile ? '14px 12px' : '20px'"
    radius="12px"
  >
    <div class="package-card__top">
      <span class="package-card__icon" aria-hidden="true"><SvgIcon :src="packageIcon" size="18" /></span>
      <h3>{{ item.title }}</h3>
    </div>
    <BChip class="package-card__tag" tone="pending">{{ item.campaignTitle }}</BChip>
    <div class="package-card__benefits"
      ><div class="package-card__benefit-row is-highlighted"
        ><span>{{ t('entitlementStore.campaigns.arrival') }}</span
        ><strong>{{ formatBenefit(item.benefit) }}</strong></div
      ></div
    >
    <div class="package-card__meta-list">
      <span>{{ t('entitlementStore.campaigns.endsAt', { time: formatDate(item.endsAt) }) }}</span>
      <span>{{
        item.remainingPurchases === null
          ? t('entitlementStore.campaigns.limit', { count: item.perUserLimit })
          : t('entitlementStore.campaigns.remaining', { count: item.remainingPurchases })
      }}</span>
    </div>

    <div class="package-card__footer">
      <div class="package-card__price"
        ><small>¥</small><strong>{{ item.amount }}</strong></div
      >
      <BButton
        class="package-card__action"
        :disabled="disabled"
        :aria-label="actionLabel + ' · ' + item.title"
        @click="emit('select', item)"
        >{{ actionLabel }}</BButton
      >
    </div>
  </BCard>
  <BButton
    v-else
    class="tier"
    :class="{ 'is-mobile': bookmark.isMobile }"
    :disabled="disabled"
    :aria-pressed="selected"
    @click="emit('select', item)"
  >
    <span class="tier-cover">
      <img :src="artwork[tierIndex]" alt="" />
      <span v-if="disabled" class="tier-unavailable">{{ actionLabel }}</span>
      <span v-else-if="selected" class="tier-check">
        <SvgIcon :src="icon.organize.check" size="16" aria-hidden="true" />
      </span>
    </span>
    <span class="tier-details">
      <span class="tier-name">{{ tierLabel }}</span>
      <template v-if="item.firstPurchaseScope !== 'none'">
        <span class="tier-note">{{ firstPurchaseLabel }}</span>
        <span v-if="item.firstPurchaseStatus !== 'used'" class="tier-legacy package-card__benefit-row--primary"
          >{{ expectedArrivalLabel }}<strong>{{ formatBenefit(item.firstPurchase) }}</strong></span
        >
        <span class="tier-legacy package-card__benefit-row--base"
          >{{ t('entitlementStore.baseArrival') }}<strong>{{ formatBenefit(item.base) }}</strong></span
        >
        <span class="tier-note">{{ firstPurchaseNote }}</span>
      </template>
      <span v-else class="tier-value"
        ><strong>{{ mainValue[0] }}</strong> {{ mainValue[1] }}</span
      >
      <span v-if="isFixedCombo" class="tier-note">
        {{ t('entitlementStore.layout.aiUnit') }} + {{ formatStoreStorage(item.base.storageMb) }}
      </span>
    </span>
    <span class="tier-footer">
      <span class="package-card__price"><small>¥</small>{{ item.amount }}</span>
      <span v-if="isFixedCombo && item.comboSavings" class="tier-saving">
        {{ t('entitlementStore.layout.saving', { amount: item.comboSavings }) }}
      </span>
    </span>
  </BButton>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { bookmarkStore } from '@/store';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import plane from '@/assets/store/plane.webp';
  import sail from '@/assets/store/sail.webp';
  import balloon from '@/assets/store/balloon.webp';
  import planet from '@/assets/store/planet.webp';
  import { formatStorePackageBenefit, formatStoreStorage } from '@/utils/storePackagePresentation';
  import type { SupportBenefit, SupportCampaignPackage, SupportPackage } from '@/api/supportApi';
  import { formatAiQuotaTokens } from '@/composables/useAiQuotaStatus';

  type StoreItem = SupportPackage | SupportCampaignPackage;

  const props = withDefaults(
    defineProps<{
      item: StoreItem;
      index?: number;
      selected?: boolean;
      previewMode?: boolean;
      actionLabel: string;
      disabled?: boolean;
    }>(),
    { index: 0, previewMode: false, disabled: false },
  );
  const emit = defineEmits<{ select: [item: StoreItem] }>();
  const { t, locale } = useI18n();
  const bookmark = bookmarkStore();

  const regularItem = computed(() => props.item as SupportPackage);
  const artwork = [plane, sail, balloon, planet];
  const tierIndex = computed(() => Math.min(props.index, artwork.length - 1));
  const tierLabel = computed(() =>
    t('entitlementStore.tiers.' + ['light', 'regular', 'frequent', 'heavy'][tierIndex.value]),
  );
  const isFixedCombo = computed(
    () => regularItem.value.category === 'combo' && regularItem.value.firstPurchaseScope === 'none',
  );
  const packageIcon = computed(() =>
    props.item.category === 'ai'
      ? icon.growth.ai
      : props.item.category === 'storage'
        ? icon.growth.storage
        : icon.growth.reward,
  );
  const mainValue = computed(() => {
    const base = regularItem.value.base;
    if (!base.aiTokens) return formatStoreStorage(base.storageMb).split(' ');
    const value = formatAiQuotaTokens(base.aiTokens, locale.value);
    const number = value.match(/^[\d.,]+/)?.[0] || value;
    return [number, value.slice(number.length)];
  });
  const firstPurchaseLabel = computed(() => {
    if (props.previewMode) return t('entitlementStore.previewFirstStatus');
    if (regularItem.value.firstPurchaseStatus === 'used') return t('entitlementStore.firstUsed');
    if (regularItem.value.firstPurchaseStatus === 'login_required') return t('entitlementStore.firstLogin');
    return t('entitlementStore.firstAvailable');
  });
  const expectedArrivalLabel = computed(() =>
    props.previewMode || regularItem.value.firstPurchaseStatus === 'login_required'
      ? t('entitlementStore.possibleFirstArrival')
      : t('entitlementStore.expectedArrival'),
  );
  const firstPurchaseNote = computed(() => {
    if (props.previewMode) return t('entitlementStore.previewNote');
    if (regularItem.value.firstPurchaseStatus === 'used') return t('entitlementStore.usedNote');
    if (regularItem.value.firstPurchaseStatus === 'login_required') return t('entitlementStore.loginNote');
    return t('entitlementStore.availableNote');
  });

  function formatBenefit(benefit: SupportBenefit) {
    return formatStorePackageBenefit(benefit, locale.value, t);
  }
  function formatDate(value?: string | null) {
    if (!value) return t('common.unknown');
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .tier.b_btn {
    width: 100%;
    height: auto;
    min-width: 0;
    flex-direction: column;
    align-items: stretch;
    overflow: hidden;
    padding: 0;
    white-space: normal;
    line-height: 1.4;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--card-background);
    color: var(--text-color);
    transition:
      border-color 160ms,
      background-color 160ms;
  }
  @media (hover: hover) and (pointer: fine) {
    .tier.b_btn:enabled[aria-pressed='false']:hover {
      border-color: var(--workspace-purple-stat);
      background: var(--surface-card-hover-bg);
    }
  }
  .tier[aria-pressed='true'] {
    border-color: var(--workspace-purple-stat);
    box-shadow:
      0 0 0 1px var(--workspace-purple-stat),
      var(--surface-card-shadow);
    background: linear-gradient(var(--card-background) 27%, var(--workspace-purple-selected));
    .tier-value,
    .package-card__price {
      color: var(--workspace-purple-text);
    }
  }
  .tier.b_btn:disabled {
    background: var(--surface-panel-bg);
    .tier-cover img {
      filter: saturate(0.32);
      opacity: 0.72;
    }
  }
  .tier-cover {
    position: relative;
    width: 100%;
    aspect-ratio: 1.54;
    background: var(--surface-panel-bg);
    img {
      position: absolute;
      inset: 0;
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 35%;
    }
  }
  .tier-check,
  .tier-unavailable {
    position: absolute;
    top: .ui-space(10px) [];
    right: .ui-space(10px) [];
    color: var(--image-viewer-text-color);
  }
  .tier-check {
    display: grid;
    place-items: center;
    padding: .ui-space(2px) [];
    border: 2px solid currentColor;
    border-radius: 50%;
    background: var(--button-primary-bg);
  }
  .tier-unavailable {
    left: .ui-space(10px) [];
    width: fit-content;
    max-width: calc(100% - var(--ui-space-20, 20px));
    margin-left: auto;
    box-sizing: border-box;
    padding: .ui-space(3px) [] .ui-space(8px) [];
    background: var(--image-viewer-mask-bg);
    border-radius: 7px;
    font-size: .ui-font(12px) [];
  }
  .tier-details {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    flex: auto;
    box-sizing: border-box;
    min-height: .ui-layout(104px) [];
    gap: .ui-space(4px) [];
    padding: .ui-space(7px) [];
    overflow-wrap: anywhere;
  }
  .tier-name {
    font-size: .ui-font(15px) [];
    font-weight: 550;
  }
  .tier-value {
    font-size: .ui-font(15px) [];
    font-weight: 500;
    line-height: 1.2;
    strong {
      font-size: .ui-font(35px) [];
      font-weight: 650;
      font-variant-numeric: tabular-nums;
    }
  }
  .tier-footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: center;
    gap: .ui-space(5px) [];
    min-height: .ui-control(53px) [];
    margin: 0 .ui-space(12px) [];
    border-top: 1px dashed var(--surface-border-color);
  }
  .tier .package-card__price {
    font-size: .ui-font(21px) [];
    font-weight: 600;
  }
  .tier-legacy,
  .tier-note,
  .tier-saving {
    font-size: .ui-font(12px) [];
    color: var(--desc-color);
  }
  .tier-legacy strong {
    display: block;
    color: var(--text-color);
  }
  .tier:enabled .tier-saving {
    color: var(--warning-color);
  }
  .tier.is-mobile {
    .tier-cover {
      aspect-ratio: 1.86;
    }
    .tier-details {
      min-height: .ui-layout(82px) [];
      gap: .ui-space(2px) [];
      padding: .ui-space(3px) [] .ui-space(5px) [];
    }
    .tier-name {
      font-size: .ui-font(14px) [];
    }
    .tier-value strong {
      font-size: .ui-font(28px) [];
      font-weight: 700;
    }
    .tier-footer {
      min-height: .ui-control(40px) [];
      margin: 0 .ui-space(7px) [];
    }
    .package-card__price {
      font-size: .ui-font(18px) [];
      font-weight: 700;
    }
    .tier-unavailable {
      font-size: .ui-font(11px) [];
    }
  }
  @media (max-height: 680px) {
    .tier-cover {
      aspect-ratio: 1.72;
    }
    .tier-footer {
      min-height: .ui-control(46px) [];
    }
  }
  @media (max-height: 745px) {
    .tier.is-mobile .tier-cover {
      aspect-ratio: 2.04;
    }
    .tier.is-mobile .tier-details {
      min-height: .ui-layout(80px) [];
    }
  }
  .package-card {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .package-card__top {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }

  .package-card__icon {
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    flex-shrink: 0;
    display: grid;
    place-items: center;
    border-radius: 8px;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }

  h3 {
    margin: 0;
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .package-card__tag {
    align-self: flex-start;
    max-width: 100%;
    margin-top: var(--ui-space-8, 8px);
  }

  .package-card__benefits {
    flex: 1;
    display: grid;
    align-content: center;
    gap: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-13, 13px);
    padding: var(--ui-space-12, 12px) 0;
    border-block: 1px solid var(--surface-divider-color);
  }

  .package-card__benefit-row {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-5, 5px);
    min-width: 0;
  }

  .package-card__benefit-row > span {
    font-size: var(--ui-font-11, 11px);
    color: var(--desc-color);
  }

  .package-card__benefit-row > strong {
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .package-card__benefit-row.is-highlighted > strong {
    color: var(--workspace-purple-text);
  }

  .is-storage .package-card__icon {
    color: var(--workspace-file-text);
    background: var(--workspace-file-selected);
  }

  .package-card__meta-list {
    color: var(--desc-color);
    margin-top: var(--ui-space-8, 8px);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.7;
    display: grid;
    gap: var(--ui-space-3, 3px);
  }

  .package-card__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    margin-top: auto;
    padding-top: var(--ui-space-11, 11px);
  }

  .package-card__price {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-2, 2px);
    line-height: 1.3;
    white-space: nowrap;
  }

  .package-card__price small {
    font-size: var(--ui-font-14, 14px);
  }

  .package-card__price strong {
    font-size: var(--ui-font-27, 27px);
    font-weight: 500;
  }

  .package-card__action.b_btn {
    height: auto;
    min-height: var(--ui-control-36, 36px);
    max-width: 100%;
    padding: var(--ui-space-7, 7px) var(--ui-space-14, 14px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.4;
    white-space: normal;
    border: 1px solid var(--surface-border-color);
    border-radius: 7px;
  }

  .package-card__action.default_btn {
    background: var(--card-background);
  }

  .is-mobile h3 {
    font-size: var(--ui-font-13, 13px);
  }

  .is-mobile .package-card__top {
    gap: var(--ui-space-7, 7px);
    flex-wrap: wrap;
  }

  .is-mobile .package-card__icon {
    width: var(--ui-layout-25, 25px);
    height: var(--ui-layout-25, 25px);
  }

  .is-mobile .package-card__benefits {
    margin-top: var(--ui-space-10, 10px);
    padding: var(--ui-space-10, 10px) 0;
  }

  .is-mobile .package-card__footer {
    gap: var(--ui-space-6, 6px);
  }

  .is-mobile .package-card__price strong {
    font-size: var(--ui-font-21, 21px);
  }

  .is-mobile .package-card__action.b_btn {
    min-height: var(--ui-control-32, 32px);
    padding: var(--ui-space-7, 7px) var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
  }
</style>
