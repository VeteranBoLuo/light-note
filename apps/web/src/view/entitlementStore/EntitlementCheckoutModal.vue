<template>
  <BModal
    v-model:visible="visible"
    :title="t('entitlementStore.confirm.title')"
    :show-footer="false"
    :width="isPackage ? 'var(--ui-layout-430, 430px)' : 'var(--ui-layout-420, 420px)'"
    initial-focus=".checkout-modal__confirm"
  >
    <div v-if="item" class="checkout-modal" :class="{ 'is-package': isPackage }">
      <template v-if="item.skuId === 'lifetime-member'">
        <div class="pay-intro">
          <header>
            <h3><SvgIcon :src="icon.growth.crown" size="20" aria-hidden="true" />{{ packageName }}</h3>
            <strong>{{ formatPrice(item.amount) }}</strong>
          </header>
          <p>{{ t('membership.terms') }}</p>
          <footer>
            {{ t('membership.checkoutBenefits', { amount: n(memberDailyTokens), storage: expectedBenefit.storageMb }) }}
            <br />{{ t('membership.checkoutIncludes') }}
          </footer>
        </div>
        <div class="pay-user"
          >{{ t('entitlementStore.confirm.account') }}<strong>{{ accountName }}</strong></div
        >
      </template>
      <div v-else class="checkout-modal__summary">
        <div class="checkout-modal__details">
          <h3>{{ packageName }}</h3>
          <p v-if="benefit"
            >{{ benefit }}<template v-if="!isCampaign"> · {{ t('entitlementStore.aiPermanentTitle') }}</template></p
          >
          <p v-if="baseBenefit">{{ t('entitlementStore.confirm.baseArrival') }} · {{ baseBenefit }}</p>
          <p v-if="!isPackage">{{ t('entitlementStore.confirm.account') }} · {{ accountName }}</p>
        </div>
        <strong class="checkout-modal__amount">{{ formatPrice(item.amount) }}</strong>
      </div>

      <div v-if="isPackage" class="pay-user">
        {{ t('entitlementStore.confirm.account') }}<strong>{{ accountName }}</strong>
      </div>
      <div v-if="providerOptions.length" class="checkout-modal__methods">
        <h4>{{ t('entitlementStore.confirm.provider') }}</h4>
        <BRadio
          v-if="providerOptions.length > 1"
          v-model:value="selectedProvider"
          variant="card"
          :options="providerOptions"
          :aria-label="t('entitlementStore.confirm.provider')"
        >
          <template #prefix="{ value }">
            <SvgIcon
              v-if="value === 'alipay' || value === 'afdian'"
              :src="icon.payment[value]"
              size="28"
              class="checkout-modal__brand"
              aria-hidden="true"
            />
          </template>
        </BRadio>
        <div v-else class="checkout-modal__single-method">
          <SvgIcon :src="icon.payment[provider]" size="28" class="checkout-modal__brand" aria-hidden="true" />
          <div>
            <strong>{{ providerOptions[0]?.label }}</strong>
            <p v-if="providerOptions[0]?.description" class="checkout-modal__notice">{{
              providerOptions[0].description
            }}</p>
          </div>
        </div>
        <p v-if="notice" class="checkout-modal__notice">{{ notice }}</p>
      </div>

      <div class="checkout-modal__actions">
        <BButton type="text" @click="visible = false">{{ t('entitlementStore.confirm.cancel') }}</BButton>
        <BButton class="checkout-modal__confirm" type="primary" :disabled="!canPay" @click="confirm">
          {{ t(actionKey) }}<template v-if="isPackage && canPay"> · {{ formatPrice(item.amount) }}</template>
        </BButton>
      </div>
    </div>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type {
    CheckoutPaymentProvider,
    SupportBenefit,
    SupportCampaignPackage,
    SupportPackage,
  } from '@/api/supportApi';
  import { memberDailyTokens } from '@/view/membership/membershipBenefits';
  import { formatStorePackageBenefit } from '@/utils/storePackagePresentation';

  type StoreItem =
    SupportPackage | SupportCampaignPackage | { skuId: 'lifetime-member'; amount: number; firstPurchaseScope: 'none' };

  const props = defineProps<{
    item: StoreItem | null;
    packageName: string;
    accountName: string;
    expectedBenefit: SupportBenefit;
    canConfirm: boolean;
    providers?: CheckoutPaymentProvider[];
    previewAfdian?: boolean;
    alipayWap?: boolean;
  }>();
  const emit = defineEmits<{ confirm: [provider: CheckoutPaymentProvider] }>();
  const visible = defineModel<boolean>('visible', { required: true });
  const { t, n, locale } = useI18n();
  const selectedProvider = ref<CheckoutPaymentProvider>('afdian');
  const providers = computed<CheckoutPaymentProvider[]>(() => props.providers ?? ['afdian']);
  const showAfdianPreview = computed(() => props.previewAfdian && !providers.value.includes('afdian'));
  const displayedProviders = computed<CheckoutPaymentProvider[]>(() =>
    showAfdianPreview.value ? [...providers.value, 'afdian'] : providers.value,
  );
  const provider = computed(() =>
    displayedProviders.value.includes(selectedProvider.value)
      ? selectedProvider.value
      : (providers.value[0] ?? 'afdian'),
  );
  const isPackage = computed(() => !!props.item && 'base' in props.item);
  function methodDescription(value: CheckoutPaymentProvider) {
    if (value === 'afdian' && showAfdianPreview.value) return t('entitlementStore.confirm.localPreview');
    if (!isPackage.value) return undefined;
    if (value === 'afdian') return t('entitlementStore.sponsor.external');
    return t(props.alipayWap ? 'entitlementStore.layout.alipayWapAction' : 'entitlementStore.sponsor.inline');
  }
  const providerOptions = computed(() =>
    displayedProviders.value.map((value) => ({
      value,
      label: t(`entitlementStore.confirm.${value}`),
      description: methodDescription(value),
    })),
  );
  const canPay = computed(() => props.canConfirm && providers.value.includes(provider.value));
  const actionKey = computed(() => {
    if (provider.value === 'alipay')
      return props.alipayWap ? 'entitlementStore.layout.createOrder' : 'entitlementStore.layout.alipayScanAction';
    return showAfdianPreview.value ? 'entitlementStore.confirm.previewUnavailable' : 'autumn.pay';
  });
  function confirm() {
    if (canPay.value) emit('confirm', provider.value);
  }
  watch(
    visible,
    (value) => {
      if (value) selectedProvider.value = providers.value[0] ?? 'afdian';
    },
    { immediate: true },
  );

  const isCampaign = computed(() => Boolean(props.item && 'campaignSkuId' in props.item));
  const benefit = computed(() => formatStorePackageBenefit(props.expectedBenefit, locale.value, t));
  const baseBenefit = computed(() => {
    const item = props.item;
    return item && 'firstPurchaseScope' in item && item.firstPurchaseScope !== 'none'
      ? formatStorePackageBenefit(item.base, locale.value, t)
      : '';
  });
  const notice = computed(() => {
    const item = props.item;
    if (!item) return '';
    if ('campaignSkuId' in item) return t('entitlementStore.confirm.campaignNotice');
    if (item.firstPurchaseScope !== 'none') {
      return t(
        item.firstPurchaseStatus === 'available'
          ? 'entitlementStore.confirm.availableNotice'
          : 'entitlementStore.confirm.usedNotice',
      );
    }
    return '';
  });

  function formatPrice(amount: number) {
    return `¥${amount.toFixed(2)}`;
  }
</script>

<style scoped>
  .checkout-modal {
    display: grid;
    gap: var(--ui-space-16, 16px);
  }
  .pay-intro {
    padding: var(--ui-space-16, 16px);
    border-radius: var(--ui-space-12, 12px);
    line-height: 1.5;
    background: linear-gradient(115deg, #37203e, #24132c);
    color: #fff6e7;
    font-size: var(--ui-font-13, 13px);
  }
  .pay-intro h3,
  .pay-intro header,
  .pay-user {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .pay-intro header,
  .pay-user {
    justify-content: space-between;
  }
  .pay-intro h3 {
    margin: 0;
    font-weight: 600;
    font-size: var(--ui-font-16, 16px);
  }
  .pay-intro h3 > :first-child {
    color: #ffdc97;
    flex: none;
  }
  .pay-intro strong {
    font-size: var(--ui-font-24, 24px);
    color: #ffe0a8;
    letter-spacing: -0.015em;
  }
  .pay-intro p {
    margin: 0 0 var(--ui-space-12, 12px);
    color: #f6ddbe;
  }
  .pay-intro footer {
    border-top: 1px solid #ffffff30;
    padding-top: var(--ui-space-10, 10px);
    line-height: 1.7;
    text-wrap: balance;
    color: #fff0d8;
  }
  .pay-user {
    font-size: var(--ui-font-14, 14px);
    color: var(--sub-text-color);
  }
  .pay-user strong {
    color: var(--text-color);
    overflow-wrap: anywhere;
    text-align: end;
    max-width: 65%;
  }
  .pay-intro ~ .checkout-modal__actions .b_btn {
    min-height: var(--ui-control-40, 40px);
  }
  .pay-intro ~ .checkout-modal__actions .checkout-modal__confirm {
    min-width: var(--ui-layout-148, 148px);
  }
  @media (max-width: 767px) {
    .pay-intro {
      padding: var(--ui-space-13, 13px);
    }
    .pay-intro strong {
      font-size: var(--ui-font-23, 23px);
    }
    .pay-intro ~ .checkout-modal__actions .b_btn {
      min-height: var(--ui-control-44, 44px);
    }
  }
  @media (max-width: 350px) {
    .pay-intro footer {
      font-size: var(--ui-font-12, 12px);
    }
  }
  .checkout-modal__summary {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding-bottom: var(--ui-space-16, 16px);
    border-bottom: 1px solid var(--surface-border-color);
  }
  .checkout-modal__details {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-4, 4px);
    overflow-wrap: anywhere;
  }
  .checkout-modal__details h3 {
    margin: 0;
    font-size: var(--ui-font-17, 17px);
    font-weight: 700;
    line-height: 1.4;
  }
  .checkout-modal__details p,
  .checkout-modal__notice {
    margin: 0;
    color: var(--text-color-secondary);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }
  .checkout-modal__amount {
    flex: 0 0 auto;
    font-size: var(--ui-font-28, 28px);
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
  }
  .checkout-modal__methods {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }
  .checkout-modal__methods h4 {
    margin: 0;
    font-size: var(--ui-font-14, 14px);
    font-weight: 650;
  }
  .checkout-modal__brand {
    display: block;
    flex: 0 0 auto;
    border-radius: 6px;
  }
  .checkout-modal__single-method {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    padding: var(--ui-space-10, 10px);
    font-size: var(--ui-font-14, 14px);
  }
  .checkout-modal__actions {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .checkout-modal__actions .b_btn {
    white-space: normal;
  }
  .is-package .checkout-modal__summary {
    padding-bottom: 0;
    border-bottom: 0;
  }
  .is-package .checkout-modal__details h3 {
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
  }
  .is-package .checkout-modal__amount {
    font-size: var(--ui-font-25, 25px);
  }
  .is-package .pay-user {
    border-bottom: 1px solid var(--surface-divider-color);
    padding-bottom: var(--ui-space-16, 16px);
    font-size: var(--ui-font-13, 13px);
  }
  .is-package :deep(.b-radio-options.is-card) {
    grid-template-columns: minmax(0, 1fr);
  }
  .is-package :deep(.b-radio-option__body) {
    text-align: start;
  }
  .is-package .checkout-modal__actions .b_btn {
    min-height: var(--ui-control-44, 44px);
    height: auto;
    padding-block: var(--ui-space-8, 8px);
  }
  .is-package .checkout-modal__confirm {
    flex: 1 1 auto;
    border-radius: 11px;
    font-size: var(--ui-font-15, 15px);
  }
</style>
