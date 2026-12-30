<template>
  <BButton v-if="!hideTrigger && intentId && !visible" size="small" @click="visible = true">{{
    t('autumn.viewOrder')
  }}</BButton>
  <BModal
    v-model:visible="visible"
    :title="dialogTitle"
    :width="isAlipayPendingDesktop ? 'var(--ui-layout-380, 380px)' : 'var(--ui-layout-420, 420px)'"
    :show-footer="false"
  >
    <template #title>
      <span class="purchase-progress__payment-title" role="status">
        <SvgIcon v-if="isAlipayPendingDesktop" :src="icon.payment.alipay" size="22" aria-hidden="true" />
        <SvgIcon
          v-else-if="status?.status === 'credited'"
          :src="icon.message.success"
          size="22"
          color="var(--message-success-color)"
          aria-hidden="true"
        />
        {{ dialogTitle }}
      </span>
    </template>
    <div class="purchase-progress">
      <BLoading
        v-if="creating || (querying && !status)"
        inline
        loading
        :title="creating ? t('autumn.creating') : t('common.loading')"
      />
      <template v-else>
        <p v-if="!status && (error || pendingLimit)">{{
          t('autumn.account', { name: user.alias || user.userName })
        }}</p>
        <template v-if="status && !showAlipayQr">
          <div class="purchase-progress__summary">
            <strong v-if="benefit && status.status !== 'cancelled' && status.status !== 'expired'">
              <small v-if="status.status !== 'credited'">{{ t('autumn.quote') }}</small>
              {{ benefit }}
            </strong>
            <strong v-if="isDonation && status.status === 'credited'">{{ t('entitlementStore.sponsor.received') }}</strong>
            <p v-if="!isDonation">{{ [packageName, t(`entitlementStore.confirm.${paymentProvider}`)].filter(Boolean).join(' · ') }}</p>
          </div>
          <dl class="purchase-progress__details">
            <div
              ><dt>{{ t(isDonation ? 'entitlementStore.confirm.provider' : 'entitlementStore.confirm.account') }}</dt
              ><dd>{{ isDonation ? t(`entitlementStore.confirm.${paymentProvider}`) : user.alias || user.userName }}</dd></div
            >
            <div
              ><dt>{{ t(isDonation ? 'entitlementStore.sponsor.amount' : 'autumn.orderAmount') }}</dt
              ><dd>¥{{ status.amount.toFixed(2) }}</dd></div
            >
          </dl>
        </template>
        <div v-if="showAlipayQr && status" class="purchase-progress__qr">
          <strong class="purchase-progress__qr-amount">¥{{ status.amount.toFixed(2) }}</strong>
          <p>{{ [packageName, benefit].filter(Boolean).join(' · ') }}</p>
          <div class="purchase-progress__qr-frame">
            <iframe
              :src="paymentUrl"
              :title="t('entitlementStore.layout.alipayQrTitle')"
              sandbox="allow-same-origin allow-scripts allow-forms"
              referrerpolicy="no-referrer"
            />
          </div>
          <strong class="purchase-progress__scan-guidance">{{ t('entitlementStore.layout.alipayScanHint') }}</strong>
          <p class="purchase-progress__scan-details" role="status">
            <span>{{ t('entitlementStore.layout.pendingOrders') }}</span>
            <span v-if="expiresAt">{{ t('entitlementStore.layout.paymentExpires', { time: expiresAt }) }}</span>
            <span v-if="!isDonation">{{ t('entitlementStore.confirm.account') }} {{ user.alias || user.userName }}</span>
          </p>
        </div>
        <p v-if="expiresAt && !showAlipayQr">{{ t('entitlementStore.layout.paymentExpires', { time: expiresAt }) }}</p>
        <p v-if="pendingLimit" role="alert">{{ t('entitlementStore.layout.pendingLimit', { limit: pendingLimit }) }}</p>
        <p v-else-if="error" role="alert">{{ t(intentId ? 'autumn.queryError' : 'autumn.createFailed') }}</p>
        <p v-if="cancelError && status?.status !== 'cancelled'" role="alert">
          {{ t('entitlementStore.layout.cancelOrderFailed') }}
        </p>
        <p v-else-if="resumeError && status?.status === 'pending'" role="alert">
          {{ t('entitlementStore.layout.resumeFailed') }}
        </p>
        <p v-if="showAfdianPayment">{{ t('entitlementStore.layout.paymentInstructions') }}</p>
        <p v-if="showWapPayment || showAfdianPayment">{{ t('entitlementStore.layout.returnAfterPayment') }}</p>
        <p v-if="paymentProvider === 'alipay' && !alipayDesktop && !alipayWap && status?.status === 'pending'">
          {{ t('entitlementStore.layout.alipayDesktopHint') }}
        </p>
        <p v-if="status?.status === 'review'">{{ t('entitlementStore.layout.paymentReview') }}</p>
        <p v-if="status?.status === 'cancelled'">{{ t('entitlementStore.layout.orderCancelledHint') }}</p>
        <p v-else-if="!showAlipayQr && !showWapPayment && !showAfdianPayment && (status?.status === 'pending' || status?.status === 'processing')">
          {{ t(isDonation ? 'entitlementStore.sponsor.pending' : 'autumn.paymentHint') }}
        </p>
        <div
          class="purchase-progress__actions"
          :class="{ 'is-scan': showAlipayQr, 'is-credited': status?.status === 'credited' }"
        >
          <BButton v-if="pendingLimit" type="primary" @click="openRecords">
            {{ t('entitlementStore.layout.historyAction') }}
          </BButton>
          <BButton
            v-if="showWapPayment"
            type="primary"
            :disabled="cancelling"
            @click="openAlipayWapCheckout(paymentUrl, intentId)"
          >{{ t('entitlementStore.layout.alipayWapAction') }}</BButton>
          <BButton
            v-if="showAfdianPayment"
            type="primary"
            :disabled="cancelling"
            @click="openAfdianPackageCheckout(paymentUrl)"
            >{{ t(fromRecords ? 'entitlementStore.layout.continuePayment' : 'autumn.pay') }}</BButton
          >
          <BButton
            v-if="intentId && (status?.status !== 'credited' || error)"
            class="purchase-progress__refresh"
            :disabled="cancelling"
            :loading="querying"
            @click="retry"
            >{{ t(showAlipayQr ? 'entitlementStore.layout.refreshAlipayQr' : 'common.refresh') }}</BButton
          >
          <BButton v-if="status?.status === 'pending'" type="text" :loading="cancelling" @click="confirmCancellation">
            {{ t('entitlementStore.layout.cancelOrder') }}
          </BButton>
          <BButton
            v-if="fromRecords || status?.status === 'credited'"
            type="text"
            :disabled="cancelling"
            @click="openRecords"
          >
            {{ t(fromRecords ? 'entitlementStore.layout.backToRecords' : 'entitlementStore.layout.historyAction') }}
          </BButton>
          <BButton v-if="status?.status === 'credited'" type="primary" @click="visible = false">{{
            t('autumn.finish')
          }}</BButton>
        </div>
      </template>
    </div>
  </BModal>
</template>
<script setup lang="ts">
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import {
    CheckoutPendingLimitError,
    cancelCheckoutIntent,
    createCheckoutIntent,
    createDonationCheckout,
    queryCheckoutIntent,
    resumeCheckoutIntent,
    syncAlipayCheckoutIntent,
    type CheckoutPaymentProvider,
    type CheckoutStatus,
  } from '@/api/supportApi';
  import {
    normalizeAfdianPackageCheckoutUrl,
    normalizeAlipayQrCheckoutUrl,
    normalizeAlipayWapCheckoutUrl,
    openAlipayWapCheckout,
    openAfdianPackageCheckout,
  } from '@/config/support';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { formatStorePackageBenefit, getStorePackageTier } from '@/utils/storePackagePresentation';
  const props = defineProps<{ hideTrigger?: boolean; alipayDesktop?: boolean; alipayWap?: boolean }>();
  const emit = defineEmits<{ credited: []; cancelled: []; 'view-orders': [] }>();
  const { t, locale } = useI18n();
  const user = useUserStore();
  const visible = ref(false),
    creating = ref(false),
    querying = ref(false),
    cancelling = ref(false),
    cancelError = ref(false),
    error = ref(false);
  const savedKey = 'lightnote:checkout-status:v1';
  function readSaved() {
    if (props.hideTrigger) return '';
    try {
      const value = JSON.parse(sessionStorage.getItem(savedKey) || 'null');
      return value?.owner === user.id && value?.expires > Date.now() && typeof value?.id === 'string' ? value.id : '';
    } catch {
      return '';
    }
  }
  const intentId = ref(readSaved()),
    paymentUrl = ref(''),
    paymentProvider = ref<CheckoutPaymentProvider>('afdian'),
    status = ref<CheckoutStatus | null>(null),
    fromRecords = ref(false),
    resumeError = ref(false),
    pendingLimit = ref<number | null>(null);
  const showAfdianPayment = computed(
    () =>
      paymentProvider.value === 'afdian' &&
      Boolean(paymentUrl.value) &&
      (!status.value || status.value.status === 'pending'),
  );
  const alipayMode = computed(() => props.alipayDesktop ? 'pc' : props.alipayWap ? 'wap' : null);
  const showWapPayment = computed(() =>
    alipayMode.value === 'wap' && paymentProvider.value === 'alipay' &&
    status.value?.status === 'pending' && Boolean(paymentUrl.value),
  );
  const isAlipayPendingDesktop = computed(
    () => props.alipayDesktop && paymentProvider.value === 'alipay' && status.value?.status === 'pending',
  );
  const showAlipayQr = computed(
    () => visible.value && isAlipayPendingDesktop.value && !cancelling.value && Boolean(paymentUrl.value),
  );
  const isDonation = computed(() => status.value?.intentType === 'donation');
  const dialogTitle = computed(() => {
    if (status.value?.skuId === 'lifetime-member' && status.value.status === 'credited') return t('membership.purchaseSuccess');
    if (isDonation.value && status.value?.status === 'credited') return t('entitlementStore.sponsor.thanks');
    if (isDonation.value && isAlipayPendingDesktop.value) return t('entitlementStore.sponsor.scanTitle');
    if (isAlipayPendingDesktop.value) return t('entitlementStore.layout.alipayScanAction');
    return status.value ? t(`autumn.${status.value.status}`) : t('autumn.checkoutTitle');
  });
  const packageName = computed(() => {
    if (isDonation.value) return t('entitlementStore.sponsor.title');
    if (status.value?.skuId === 'lifetime-member') return t('membership.title');
    const tier = getStorePackageTier(status.value?.skuId);
    return tier ? t(`entitlementStore.tiers.${tier}`) : '';
  });
  const benefit = computed(() =>
    status.value && !isDonation.value ? formatStorePackageBenefit(status.value.benefit, locale.value, t) : '',
  );
  const expiresAt = computed(() => {
    if (status.value?.status !== 'pending') return '';
    const date = new Date(status.value.expiresAt);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const sameDay = now.toDateString() === date.toDateString();
    return new Intl.DateTimeFormat(
      locale.value,
      showAlipayQr.value && sameDay ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' },
    ).format(date);
  });
  let generation = 0,
    notified = '',
    attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function stop() {
    clearTimeout(timer);
    timer = undefined;
  }
  function normalizePaymentUrl(url: string, id: string) {
    if (paymentProvider.value === 'afdian') return normalizeAfdianPackageCheckoutUrl(url);
    if (alipayMode.value === 'pc') return normalizeAlipayQrCheckoutUrl(url);
    return alipayMode.value === 'wap' ? normalizeAlipayWapCheckoutUrl(url, id) : '';
  }
  // 设备切换或目录迟到时，仅重新签发本人原订单的对应入口。
  watch(alipayMode, () => {
    if (paymentProvider.value !== 'alipay') return;
    paymentUrl.value = '';
    resumeError.value = false;
    if (!intentId.value || !visible.value || cancelling.value || creating.value) return;
    ++generation;
    querying.value = false;
    void refresh();
  });
  async function refresh() {
    if (!intentId.value || querying.value || cancelling.value || document.hidden || !visible.value) return;
    const id = intentId.value,
      owner = user.id,
      gen = generation;
    querying.value = true;
    error.value = false;
    stop();
    try {
      let result = await queryCheckoutIntent(id);
      if (owner !== user.id || gen !== generation) return;
      paymentProvider.value = result.paymentProvider ?? 'afdian';
      if (paymentProvider.value === 'alipay' && result.status !== 'credited') {
        try {
          result = await syncAlipayCheckoutIntent(id);
        } catch {
          if (owner === user.id && gen === generation) error.value = true;
        }
      }
      if (owner !== user.id || gen !== generation) return;
      const wasPending = status.value?.status === 'pending';
      status.value = result;
      if (wasPending && result.status === 'cancelled') emit('cancelled');
      if (result.status !== 'pending') {
        paymentUrl.value = '';
      } else if (
        !paymentUrl.value &&
        !resumeError.value &&
        visible.value &&
        (paymentProvider.value !== 'alipay' || alipayMode.value)
      ) {
        try {
          const destination = paymentProvider.value === 'alipay' && alipayMode.value === 'wap'
            ? await resumeCheckoutIntent(id, 'wap')
            : await resumeCheckoutIntent(id);
          if (owner !== user.id || gen !== generation) return;
          const url = normalizePaymentUrl(destination, id);
          paymentUrl.value = url;
          resumeError.value = !url;
        } catch {
          if (owner === user.id && gen === generation) resumeError.value = true;
        }
      }
      if (result.status === 'credited' && notified !== id) {
        notified = id;
        emit('credited');
      }
    } catch {
      if (gen === generation) error.value = true;
    } finally {
      if (gen === generation) {
        querying.value = false;
        if (
          visible.value &&
          !document.hidden &&
          (!status.value || ['pending', 'processing'].includes(status.value.status))
        ) {
          const initialPolling = ++attempts < 12;
          if (initialPolling || showAlipayQr.value) timer = setTimeout(refresh, initialPolling ? 5000 : 15000);
        }
      }
    }
  }
  function resetOrder(id = '') {
    stop();
    ++generation;
    intentId.value = id;
    paymentUrl.value = '';
    paymentProvider.value = 'afdian';
    status.value = null;
    error.value = false;
    resumeError.value = false;
    cancelError.value = false;
    pendingLimit.value = null;
    creating.value = false;
    querying.value = false;
    cancelling.value = false;
    attempts = 0;
  }
  function retry() {
    if (querying.value || cancelling.value) return;
    resumeError.value = false;
    cancelError.value = false;
    attempts = 0;
    if (paymentProvider.value === 'alipay') paymentUrl.value = '';
    return refresh();
  }
  function confirmCancellation() {
    const order = status.value;
    if (order?.status !== 'pending' || cancelling.value) return;
    const owner = user.id;
    const gen = generation;
    const isCurrent = () => owner === user.id && gen === generation && intentId.value === order.intentId;
    void closeCurrentMobileOverlayThen(
      () => {
        visible.value = false;
      },
      () => {
        if (!isCurrent()) return;
        Alert.alert({
          title: t('entitlementStore.layout.cancelOrder'),
          content: t(
            order.paymentProvider === 'alipay'
              ? 'entitlementStore.layout.alipayCancelConfirm'
              : 'entitlementStore.layout.cancelOrderConfirm',
            { amount: order.amount },
          ),
          okText: t('entitlementStore.layout.confirmCancelOrder'),
          okType: 'danger',
          cancelText: t('entitlementStore.layout.keepOrder'),
          onCancel: () => {
            if (isCurrent()) visible.value = true;
          },
          onOk: () => {
            if (isCurrent()) void cancelOrder(order);
          },
        });
      },
    );
  }
  async function cancelOrder(order: CheckoutStatus) {
    const gen = ++generation;
    const owner = user.id;
    stop();
    querying.value = false;
    cancelling.value = true;
    cancelError.value = false;
    error.value = false;
    visible.value = true;
    try {
      await cancelCheckoutIntent(order.intentId);
      if (gen !== generation || owner !== user.id) return;
      status.value = { ...order, status: 'cancelled' };
      paymentUrl.value = '';
      emit('cancelled');
    } catch {
      if (gen === generation && owner === user.id) cancelError.value = true;
    } finally {
      if (gen === generation && owner === user.id) {
        cancelling.value = false;
        if (cancelError.value) void refresh();
      }
    }
  }
  function start(skuId: string, version: string, flowId?: string, provider: CheckoutPaymentProvider = 'afdian') {
    if (provider === 'afdian') return startCheckout(provider, () => createCheckoutIntent(skuId, version, flowId));
    if (!alipayMode.value) return;
    return startCheckout(provider, () =>
      alipayMode.value === 'wap'
        ? createCheckoutIntent(skuId, version, flowId, provider, 'wap')
        : createCheckoutIntent(skuId, version, flowId, provider),
    );
  }
  function startDonation(amount: number) {
    if (!alipayMode.value) return;
    return startCheckout('alipay', () =>
      alipayMode.value === 'wap' ? createDonationCheckout(amount, 'wap') : createDonationCheckout(amount),
    );
  }
  async function startCheckout(provider: CheckoutPaymentProvider, create: () => ReturnType<typeof createCheckoutIntent>) {
    if (creating.value) return;
    resetOrder();
    paymentProvider.value = provider;
    fromRecords.value = false;
    const gen = generation,
      mode = alipayMode.value,
      owner = user.id;
    visible.value = true;
    creating.value = true;
    try {
      const result = await create();
      if (gen !== generation || owner !== user.id) return;
      if (provider === 'alipay' && mode !== alipayMode.value) {
        // 下单期间旋转屏幕，保留新订单，按当前设备续付。
        intentId.value = result.intentId;
        void refresh();
        return;
      }
      const fixedProductUrl = normalizePaymentUrl(result.url, result.intentId);
      if (!fixedProductUrl) {
        error.value = true;
        return;
      }
      intentId.value = result.intentId;
      paymentUrl.value = fixedProductUrl;
      if (!props.hideTrigger) {
        try {
          sessionStorage.setItem(
            savedKey,
            JSON.stringify({ owner, id: result.intentId, expires: Date.now() + 86400000 }),
          );
        } catch {
          /* current-page query remains available */
        }
      }
      void refresh();
    } catch (cause) {
      if (gen !== generation) return;
      if (cause instanceof CheckoutPendingLimitError) pendingLimit.value = cause.limit;
      else error.value = true;
    } finally {
      if (gen === generation) creating.value = false;
    }
  }
  useForegroundRefresh({
    refresh: async () => {
      attempts = 0;
      await refresh();
    },
    trailingWake: true,
    staleMs: 1000,
    canRefresh: () => visible.value && Boolean(intentId.value) && !creating.value,
  });
  function foreground() {
    if (document.hidden) stop();
  }
  document.addEventListener('visibilitychange', foreground);
  watch(visible, (value) => {
    if (value) {
      attempts = 0;
      resumeError.value = false;
      void refresh();
    } else stop();
  });
  watch(
    () => user.id,
    () => {
      try {
        sessionStorage.removeItem(savedKey);
      } catch {
        /* optional storage */
      }
      visible.value = false;
      resetOrder();
    },
  );
  onBeforeUnmount(() => {
    ++generation;
    stop();
    document.removeEventListener('visibilitychange', foreground);
  });
  function showOrder(id: string) {
    resetOrder(id);
    fromRecords.value = true;
    visible.value = true;
    void refresh();
  }
  function openRecords() {
    void closeCurrentMobileOverlayThen(
      () => {
        visible.value = false;
      },
      () => {
        emit('view-orders');
      },
    );
  }
  defineExpose({ start, startDonation, showOrder });
</script>
<style scoped>
  .purchase-progress {
    display: grid;
    gap: var(--ui-space-14, 14px);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.7;
    overflow-wrap: anywhere;
  }
  .purchase-progress p {
    margin: 0;
    color: var(--desc-color);
  }
  .purchase-progress__summary {
    display: grid;
    gap: var(--ui-space-4, 4px);
  }
  .purchase-progress__summary strong {
    font-size: var(--ui-font-22, 22px);
    line-height: 1.35;
  }
  .purchase-progress__summary small {
    display: block;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    font-weight: 500;
  }
  .purchase-progress__details {
    display: grid;
    gap: var(--ui-space-6, 6px);
    margin: 0;
    padding-block: var(--ui-space-12, 12px);
    border-block: 1px solid var(--surface-border-color);
  }
  .purchase-progress__details div {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }
  .purchase-progress__details dt {
    color: var(--desc-color);
    flex-shrink: 0;
  }
  .purchase-progress__details dd {
    margin: 0;
    text-align: end;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }
  .purchase-progress__actions.is-credited {
    justify-content: space-between;
    align-items: center;
  }
  .purchase-progress__qr {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-8, 8px);
    text-align: center;
  }
  .purchase-progress__qr-amount {
    font-size: var(--ui-font-32, 32px);
    line-height: 1.15;
  }
  .purchase-progress__qr-frame {
    padding: var(--ui-space-12, 12px);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    background: #fff;
  }
  .purchase-progress__qr-frame iframe {
    display: block;
    /* ui-density-fixed: 支付宝固定输出 200px 的二维码，二维码外的留白由容器按密度调整。 */
    inline-size: 200px;
    aspect-ratio: 1;
    border: 0;
  }
  .purchase-progress__payment-title {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .purchase-progress__payment-title :deep(img) {
    flex: 0 0 auto;
    border-radius: 4px;
  }
  .purchase-progress__scan-guidance {
    font-weight: 650;
  }
  .purchase-progress .purchase-progress__scan-details {
    font-size: var(--ui-font-12, 12px);
  }
  .purchase-progress__scan-details span + span::before {
    content: ' · ';
  }
  .purchase-progress__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
  }
  .purchase-progress__actions.is-scan {
    align-items: center;
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-border-color);
  }
  .purchase-progress__actions.is-scan .purchase-progress__refresh {
    order: 1;
    margin-inline-start: auto;
  }
</style>
