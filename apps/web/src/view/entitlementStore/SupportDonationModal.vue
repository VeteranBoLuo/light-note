<template>
  <BModal
    v-model:visible="visible"
    :title="t('entitlementStore.sponsor.title')"
    :width="store ? 'var(--ui-layout-430, 430px)' : 'var(--ui-layout-420, 420px)'"
    :show-footer="false"
  >
    <template v-if="!store" #title>
      <span class="sponsor-heading"><img src="/icon-192.png" alt="" />{{ t('entitlementStore.sponsor.title') }}</span>
    </template>
    <div class="sponsor-form" :class="{ 'is-store': store }">
      <p>{{ t('entitlementStore.sponsor.intro') }}</p>
      <section>
        <label for="store-donation-amount">{{ t('entitlementStore.sponsor.amount') }}</label>
        <BInput
          id="store-donation-amount"
          v-model:value="raw"
          inputmode="decimal"
          :maxlength="12"
          height="44px"
          :aria-invalid="raw !== '' && amount === null"
          aria-describedby="store-donation-range"
          placeholder="1.00"
          ><template #prefix>¥</template></BInput
        >
        <div class="sponsor-presets">
          <BButton
            v-for="preset in presets"
            :key="preset"
            :size="store ? 'default' : 'small'"
            block
            :aria-pressed="amount === preset"
            :type="amount === preset ? (store ? 'soft' : 'primary') : undefined"
            @click="raw = preset.toFixed(2)"
            >¥{{ preset }}</BButton
          >
        </div>
        <p id="store-donation-range" aria-live="polite" :class="{ 'sponsor-error': raw !== '' && amount === null }">
          {{
            t(raw !== '' && amount === null ? 'entitlementStore.sponsor.invalid' : 'entitlementStore.sponsor.range', {
              max: SUPPORT_PAYMENT_MAX_CNY,
            })
          }}
        </p>
      </section>
      <section>
        <h3>{{ t('entitlementStore.confirm.provider') }}</h3>
        <BRadio
          v-model:value="provider"
          variant="card"
          :options="options"
          :aria-label="t('entitlementStore.confirm.provider')"
        >
          <template #prefix="{ value }">
            <SvgIcon
              v-if="value === 'alipay' || value === 'afdian'"
              :src="icon.payment[value]"
              size="26"
              aria-hidden="true"
            />
          </template>
        </BRadio>
      </section>
      <div class="sponsor-actions">
        <BButton v-if="store" type="text" @click="visible = false">{{ t('entitlementStore.confirm.cancel') }}</BButton>
        <BButton
          type="primary"
          block
          :disabled="amount === null || (provider === 'alipay' && !alipayAvailable)"
          @click="submit"
        >
          {{ t(actionKey) }}<template v-if="amount !== null"> · ¥{{ amount.toFixed(2) }}</template>
        </BButton>
      </div>
    </div>
  </BModal>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { parseDonationAmount, SUPPORT_PAYMENT_MAX_CNY } from '@lightnote/shared';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { openAfdianDonation } from '@/config/support';
  import type { CheckoutPaymentProvider } from '@/api/supportApi';
  import { useUserStore } from '@/store';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  const props = defineProps<{ desktop: boolean; alipayAvailable: boolean; store?: boolean }>();
  const visible = defineModel<boolean>('visible', { required: true });
  const emit = defineEmits<{ alipay: [amount: number] }>();
  const user = useUserStore();
  const { t } = useI18n();
  const raw = ref('1.00');
  const presets = [1, 6, 18, SUPPORT_PAYMENT_MAX_CNY];
  const amount = computed(() => parseDonationAmount(raw.value));
  const chosenProvider = ref<CheckoutPaymentProvider | null>(null);
  const provider = computed<CheckoutPaymentProvider>({
    get: () => (props.alipayAvailable && chosenProvider.value !== 'afdian' ? 'alipay' : 'afdian'),
    set: (value) => {
      chosenProvider.value = value;
    },
  });
  const actionKey = computed(() => {
    if (provider.value === 'afdian') return 'entitlementStore.sponsor.payAfdian';
    if (props.store) return 'entitlementStore.sponsor.confirm';
    return props.desktop ? 'entitlementStore.sponsor.payAlipay' : 'entitlementStore.layout.createOrder';
  });
  const options = computed(() => [
    {
      value: 'alipay',
      label: t('entitlementStore.confirm.alipay'),
      disabled: !props.alipayAvailable,
      description: t(
        props.alipayAvailable
          ? props.desktop
            ? 'entitlementStore.sponsor.inline'
            : 'entitlementStore.layout.alipayWapAction'
          : props.desktop
            ? 'entitlementStore.sponsor.unavailable'
            : 'entitlementStore.sponsor.desktop',
      ),
    },
    {
      value: 'afdian',
      label: t('entitlementStore.confirm.afdian'),
      description: t('entitlementStore.sponsor.external'),
    },
  ]);
  watch(visible, (open) => {
    if (open) {
      raw.value = '1.00';
      chosenProvider.value = null;
    }
  });
  function submit() {
    const donationAmount = amount.value;
    if (!visible.value || donationAmount === null) return;
    if (provider.value === 'afdian') {
      if (openAfdianDonation(donationAmount)) visible.value = false;
    } else if (props.alipayAvailable) {
      const owner = user.id;
      void closeCurrentMobileOverlayThen(
        () => {
          visible.value = false;
        },
        () => {
          if (owner === user.id && props.alipayAvailable) emit('alipay', donationAmount);
        },
      );
    }
  }
</script>
<style scoped lang="less">
  .sponsor-heading {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .sponsor-heading img {
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
  }
  .sponsor-form {
    display: grid;
    gap: var(--ui-space-18, 18px);
  }
  .sponsor-form section {
    display: grid;
    gap: var(--ui-space-8, 8px);
  }
  .sponsor-form h3,
  .sponsor-form label {
    margin: 0;
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
  }
  .sponsor-form p {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }
  .sponsor-form .sponsor-error {
    color: var(--message-error-color);
  }
  .sponsor-form :deep(.b-input) {
    font-size: var(--ui-font-20, 20px);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .sponsor-presets {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }
  .sponsor-form :deep(.b-radio-options.is-card) {
    grid-template-columns: minmax(0, 1fr);
  }
  .sponsor-form :deep(.is-card .b-radio-option__body) {
    text-align: start;
  }
  .is-store .sponsor-presets .b_btn {
    height: var(--ui-control-34, 34px);
  }
  .is-store .sponsor-presets [aria-pressed='true'] {
    box-shadow: inset 0 0 0 1px var(--workspace-purple-stat);
  }
  .is-store .sponsor-actions {
    display: flex;
    gap: var(--ui-space-14, 14px);
    .b_btn {
      min-height: var(--ui-control-44, 44px);
      height: auto;
      white-space: normal;
    }
    .b_btn:last-child {
      flex: 1;
      min-width: 0;
      border-radius: 11px;
      font-size: var(--ui-font-15, 15px);
    }
  }
</style>
