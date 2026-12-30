<template>
  <CommercePageShell
    class="store-page"
    :title="t('entitlementStore.pageTitle')"
    :subtitle="t('entitlementStore.layout.subtitle')"
  >
    <template #actions>
      <BButton v-if="!user.adminContext" type="secondary" class="store-history" @click="openOrderRecords()">
        <SvgIcon :src="icon.noteDetail.history" size="16" aria-hidden="true" />
        {{ t('entitlementStore.layout.historyAction') }}
      </BButton>
    </template>

    <div class="store-layout" :class="{ 'has-membership': personalAccess }">
      <BCard
        as="section"
        class="store-catalog"
        padding="0"
        radius="18px"
        :aria-label="t('entitlementStore.catalogTitle')"
      >
        <div class="store-section__heading">
          <BTabs
            v-if="catalog?.catalogEnabled"
            v-model:active-tab="activeCategory"
            class="store-tabs"
            variant="solid"
            :options="categoryTabs"
            :aria-label="t('entitlementStore.catalogTitle')"
          >
            <template #label="{ tab }">
              <span class="store-tab-label">
                <SvgIcon :src="categoryIcons[tab.key ?? 'ai']" size="18" aria-hidden="true" />
                {{ tab.label }}
              </span>
            </template>
          </BTabs>
          <div
            v-if="personalAccess && storeState.authenticated && !stateError"
            class="store-balance"
            aria-live="polite"
          >
            <template v-if="activeCategory !== 'storage'">
              <SvgIcon :src="icon.growth.ai" size="17" aria-hidden="true" />
              {{
                t(activeCategory === 'ai' ? 'entitlementStore.layout.available' : 'entitlementStore.layout.availableAi')
              }}
              <strong>{{ availableAi }}</strong>
            </template>
            <template v-if="activeCategory === 'storage'">
              <SvgIcon :src="icon.growth.storage" size="17" aria-hidden="true" />
              {{ t('cloudSpace.storageUsed') }}
              <strong>{{
                storageReady ? formatSpace(cloud.usedSpace) + ' / ' + formatSpace(cloud.maxSpace) : '—'
              }}</strong>
            </template>
            <template v-else-if="activeCategory === 'combo'">
              · {{ t('entitlementStore.layout.spaceLeft') }}
              <strong>{{
                storageReady ? formatSpace(getCloudStorageRemaining(cloud.usedSpace, cloud.maxSpace)) : '—'
              }}</strong>
            </template>
          </div>
        </div>
        <div v-if="catalog?.previewMode" class="store-notice store-notice--preview" role="status">
          <SvgIcon class="store-notice__icon" :src="icon.message.info" size="16" aria-hidden="true" />{{
            t('entitlementStore.localPreviewHint')
          }}
        </div>
        <BCard v-if="catalogLoading && !catalog" v-show="catalogHint" class="store-state" role="status">
          <BLoading inline loading :title="catalogHint" />
        </BCard>
        <BCard v-else-if="catalogError && !catalog" class="store-state" role="alert">
          <SvgIcon :src="icon.message.error" size="22" color="var(--error-color)" aria-hidden="true" />
          <span>{{ t('entitlementStore.loadFailed') }}</span>
          <BButton size="small" @click="loadCatalog">{{ t('common.retry') }}</BButton>
        </BCard>
        <BCard v-else-if="!catalog?.catalogEnabled" class="store-state">
          <SvgIcon :src="icon.support.store" size="22" aria-hidden="true" />
          <span>{{ t('entitlementStore.catalogUnavailable') }}</span>
        </BCard>
        <template v-else>
          <div class="package-panels">
            <div
              v-for="group in packageGroups"
              :key="group.key"
              class="package-grid"
              :class="{ 'single-package': group.items.length === 1 }"
              :aria-hidden="activeCategory !== group.key"
              :inert="activeCategory !== group.key || undefined"
              role="tabpanel"
              :aria-label="group.label"
            >
              <EntitlementPackageCard
                v-for="(item, index) in group.items"
                :key="item.skuId"
                :item="item"
                :index="index"
                :selected="chosenItem?.skuId === item.skuId && canCheckout(item)"
                :preview-mode="Boolean(catalog.previewMode)"
                :action-label="actionLabel(item)"
                :disabled="!canCheckout(item)"
                @select="chosenSkus[$event.category] = $event.skuId"
              />
            </div>
          </div>
          <div v-if="chosenItem" class="store-checkout">
            <div aria-live="polite" class="store-summary">
              <div v-for="item in summaryItems" :key="item.skuId" :aria-hidden="item !== chosenItem">
                <template v-if="canCheckout(item)">
                  {{ t('entitlementStore.layout.selectedTier') }}
                  <strong
                    >{{ packageName(item) }} · {{ formatStorePackageBenefit(expectedBenefit(item), locale, t) }}</strong
                  >
                  <p>
                    <SvgIcon :src="icon.settings.privacy" size="16" aria-hidden="true" />
                    {{ purchasePolicy(item.category) }}
                  </p>
                </template>
                <template v-else>{{ actionLabel(item, true) }}</template>
              </div>
            </div>
            <BButton
              v-if="checkoutBlock(chosenItem) === 'loginRequired'"
              class="store-buy"
              size="large"
              type="primary"
              @click="bookmark.openAuthModal('登录', 'preview_guide', route.fullPath)"
            >
              {{ t('entitlementStore.loginRequired') }}
            </BButton>
            <BButton
              v-else
              class="store-buy"
              size="large"
              type="primary"
              :disabled="!canCheckout(chosenItem)"
              @click="openCheckoutModal(chosenItem)"
            >
              {{ t('entitlementStore.layout.buy')
              }}<template v-if="canCheckout(chosenItem)"> · ¥{{ chosenItem.amount }}</template>
            </BButton>
          </div>
          <p v-else class="store-state">{{ t('entitlementStore.catalogUnavailable') }}</p>
          <div v-if="stateError" class="store-notice" role="alert">
            {{ t('entitlementStore.stateLoadFailed') }}
            <BButton type="text" @click="loadState">{{ t('common.retry') }}</BButton>
          </div>
          <div v-if="catalogError" class="store-notice store-notice--preview" role="alert">
            <span>{{ t('entitlementStore.loadFailed') }}</span
            ><BButton type="text" size="small" @click="loadCatalog">{{ t('common.retry') }}</BButton>
          </div>
        </template>
      </BCard>
      <div class="store-side">
        <MembershipEntry
          v-if="personalAccess"
          :active="membership?.active"
          :amount="membership?.amount"
          :ai-claimed="membership?.aiClaimed ?? null"
          :bookmark-left="membership?.remaining?.bookmark"
          showcase
        />
        <BCard
          as="section"
          class="store-support"
          radius="18px"
          padding="18px 22px"
          aria-labelledby="store-support-title"
        >
          <div>
            <h2 id="store-support-title">{{ t('entitlementStore.sponsor.title') }}</h2>
            <p>{{ t('entitlementStore.sponsor.cardDescription') }}</p>
            <BButton type="text" trailing-chevron @click="donationVisible = true">
              {{ t('entitlementStore.layout.supportAction') }}
            </BButton>
          </div>
          <img src="@/assets/store/heart.webp" alt="" />
        </BCard>
      </div>
    </div>
    <div class="store-follow-up"><CampaignEntry /></div>
    <EntitlementPurchaseProgress
      v-if="personalAccess"
      ref="purchaseProgress"
      hide-trigger
      :alipay-desktop="alipayDesktop"
      :alipay-wap="catalog?.alipayWapAvailable"
      @credited="refreshStore"
      @cancelled="refreshAfterCancellation"
      @view-orders="openOrderRecords"
    />
    <template #overlays>
      <SupportDonationModal
        v-model:visible="donationVisible"
        store
        :desktop="alipayDesktop"
        :alipay-available="donationAlipayAvailable"
        @alipay="purchaseProgress?.startDonation($event)"
      />
      <EntitlementOrderRecords
        v-model:visible="historyVisible"
        :authenticated="storeState.authenticated"
        :ready="stateReady"
        :state-error="stateError"
        :revision="historyRevision"
        @retry-state="loadState"
        @view-order="showOrder"
      />
      <EntitlementCheckoutModal
        v-model:visible="checkoutModalVisible"
        :item="selectedItem"
        :package-name="selectedPackageName"
        :account-name="accountName"
        :expected-benefit="selectedExpectedBenefit"
        :can-confirm="Boolean(selectedItem && canCheckout(selectedItem))"
        :providers="selectedItem ? checkoutProviders(selectedItem) : []"
        :preview-afdian="previewAfdian"
        :alipay-wap="!alipayDesktop"
        @confirm="confirmCheckout"
      />
    </template>
  </CommercePageShell>
</template>

<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const membershipEntry = createRecentPageRead<MembershipCenterData>();
  const catalogEntry = createRecentPageRead<SupportCatalog>(RESOURCE_ENTRY_MAX_AGE_MS);
  const accountEntry = createRecentPageRead<Awaited<ReturnType<typeof getEntitlementStoreState>>>();
</script>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import MembershipEntry from '@/view/membership/MembershipEntry.vue';
  import { getMembershipCenter, type MembershipCenterData } from '@/api/membershipApi';
  import CommercePageShell from '@/components/support/CommercePageShell.vue';
  import EntitlementOrderRecords from './EntitlementOrderRecords.vue';
  import CampaignEntry from '@/components/support/CampaignEntry.vue';
  import EntitlementPurchaseProgress from '@/components/support/EntitlementPurchaseProgress.vue';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { readEntitlementJourney } from '@/utils/entitlementJourney';
  import { recordEntitlementEvent } from '@/api/entitlementEvents';
  import { formatAiQuotaTokens, useAiQuotaStatus } from '@/composables/useAiQuotaStatus';
  import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import icon from '@/config/icon';

  import { getCloudStorageRemaining } from '@/components/cloudSpace/cloudStorageCapacity';
  import { bookmarkStore, cloudSpaceStore, useUserStore } from '@/store';
  import { recordOperation } from '@/api/commonApi';
  import {
    getEntitlementStoreCatalog,
    getEntitlementStoreState,
    type CheckoutPaymentProvider,
    type EntitlementStoreState,
    type SupportBenefit,
    type SupportCampaignPackage,
    type SupportCatalog,
    type SupportPackage,
    type SupportPackageCategory,
  } from '@/api/supportApi';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { formatStorePackageBenefit, formatStoreStorage, getStorePackageTier } from '@/utils/storePackagePresentation';
  import SupportDonationModal from './SupportDonationModal.vue';
  import EntitlementCheckoutModal from './EntitlementCheckoutModal.vue';
  import EntitlementPackageCard from './EntitlementPackageCard.vue';

  type StoreItem = SupportPackage | SupportCampaignPackage;
  const { t, locale } = useI18n();
  const router = useRouter();
  const route = useRoute();
  const bookmark = bookmarkStore();
  const alipayDesktop = computed(() => !bookmark.isMobile && !bookmark.isTablet && !bookmark.isMobileDevice);
  const user = useUserStore();
  const personalAccess = computed(() => Boolean(user.id && user.role !== 'visitor' && !user.adminContext));
  const membership = ref<MembershipCenterData | null>(null);
  let membershipGeneration = 0;
  async function loadMembership(entry: boolean) {
    const request = ++membershipGeneration;
    if (!personalAccess.value) return;
    try {
      const data = await membershipEntry.read(resourceEntryKey(user), getMembershipCenter, !entry);
      if (request === membershipGeneration) membership.value = data;
    } catch {
      // 领取与次数是当日状态，刷新失败后不能继续显示过期的值。
      if (request === membershipGeneration) membership.value = null;
    }
  }
  const emptyStoreState: EntitlementStoreState = {
    authenticated: false,
    orderSyncAvailable: false,
    orderCount: 0,
    totalAmount: '0.00',
    grantedTokens: 0,
    grantedStorageMb: 0,
    recentOrders: [],
  };
  const journey = ref(readEntitlementJourney(user.id));
  const { load: refreshQuota, status: quota } = useAiQuotaStatus({ autoLoad: false });
  const availableAi = computed(() => {
    const amount = quota.value?.availableRemaining ?? quota.value?.remaining;
    return amount == null ? '—' : formatAiQuotaTokens(amount, locale.value);
  });
  function purchasePolicy(category: SupportPackageCategory) {
    if (category !== 'storage' && quota.value?.billingMode !== 'daily_and_permanent') {
      return t('entitlementStore.layout.' + category + 'Permanent');
    }
    return t('entitlementStore.layout.policy.' + category);
  }
  const cloud = cloudSpaceStore();
  const storageReady = ref(false);
  const formatSpace = (mb: number) => formatStoreStorage(Math.round(mb * 100) / 100);

  const catalog = ref<SupportCatalog | null>(null);
  const catalogLoading = ref(true);
  const catalogHint = useLoadingHint(() => catalogLoading.value && !catalog.value, 'entitlementStore.loading');
  const catalogError = ref(false);
  const storeState = ref<EntitlementStoreState>({ ...emptyStoreState });
  const stateReady = ref(false);
  const stateLoading = ref(false);
  const stateError = ref(false);
  const donationVisible = ref(false);
  const alipaySupported = computed(() => alipayDesktop.value || catalog.value?.alipayWapAvailable);
  const donationAlipayAvailable = computed(() =>
    Boolean(
      alipaySupported.value &&
      personalAccess.value &&
      storeState.value.authenticated &&
      catalog.value?.donationAlipayAvailable,
    ),
  );
  const checkoutModalVisible = ref(false);
  const purchaseProgress = ref<InstanceType<typeof EntitlementPurchaseProgress> | null>(null);
  const selectedItem = ref<StoreItem | null>(null);
  const historyVisible = ref(false);
  const historyRevision = ref(0);
  const requestedCategory = String(route.query.category || '');
  const activeCategory = ref<SupportPackageCategory>(
    ['ai', 'storage', 'combo'].includes(requestedCategory) ? (requestedCategory as SupportPackageCategory) : 'ai',
  );

  const categoryIcons: Record<string, string> = {
    ai: icon.organize.spark,
    storage: icon.resource.cloud,
    combo: icon.growth.reward,
  };
  const categoryTabs = computed(() => [
    { key: 'ai', label: t('entitlementStore.tabs.ai') },
    { key: 'storage', label: t('entitlementStore.tabs.storage') },
    { key: 'combo', label: t('entitlementStore.tabs.combo') },
  ]);
  const packageGroups = computed(() =>
    categoryTabs.value.map(({ key, label }) => ({
      key,
      label,
      items: (catalog.value?.packages || [])
        .filter((item) => item.category === key)
        .sort((a, b) => Number(a.amount) - Number(b.amount)),
    })),
  );
  const accountName = computed(() => {
    if (!storeState.value.authenticated || !user.id) return t('entitlementStore.confirm.currentAccount');
    return user.alias || user.userName || t('entitlementStore.confirm.currentAccount');
  });
  const chosenSkus = ref<Partial<Record<SupportPackageCategory, string>>>({});
  // 与套餐面板一样，按各分类当前摘要的最大高度占位，避免长文案换行时购买区跳动。
  const summaryItems = computed(() =>
    packageGroups.value.flatMap(({ items }) => {
      const preferred = items.find((item) => item.skuId === chosenSkus.value[item.category]);
      const item = preferred && canCheckout(preferred) ? preferred : (items.find(canCheckout) ?? items[0]);
      return item ? [item] : [];
    }),
  );
  const chosenItem = computed(() => summaryItems.value.find((item) => item.category === activeCategory.value));
  function expectedBenefit(item: StoreItem | null): SupportBenefit {
    if (!item) return { aiTokens: 0, storageMb: 0 };
    if ('campaignSkuId' in item) return item.benefit;
    return item.firstPurchaseScope === 'none' || item.firstPurchaseStatus === 'used' ? item.base : item.firstPurchase;
  }
  const selectedExpectedBenefit = computed(() => expectedBenefit(selectedItem.value));
  function packageName(item: StoreItem) {
    if ('campaignSkuId' in item) return item.title;
    const siblings = packageGroups.value.find((group) => group.key === item.category)?.items || [];
    return t('entitlementStore.tiers.' + (getStorePackageTier(item.skuId, siblings) || 'light'));
  }
  const selectedPackageName = computed(() => (selectedItem.value ? packageName(selectedItem.value) : ''));

  function checkoutProviders(item: StoreItem): CheckoutPaymentProvider[] {
    const providers: CheckoutPaymentProvider[] = [];
    if (alipaySupported.value && 'alipayPcAvailable' in item && item.alipayPcAvailable) providers.push('alipay');
    if (catalog.value?.checkoutEnabled && item.checkoutAvailable === true) providers.push('afdian');
    return providers;
  }
  const previewAfdian = computed(() => {
    if (!alipayDesktop.value || !import.meta.env.DEV || import.meta.env.VITE_ENV !== 'local' || !selectedItem.value)
      return false;
    const providers = checkoutProviders(selectedItem.value);
    return providers.includes('alipay') && !providers.includes('afdian');
  });
  function checkoutBlock(item: StoreItem) {
    if (user.adminContext) return 'layout.managedAccess';
    if (!stateReady.value || stateLoading.value) return 'stateLoading';
    if (stateError.value) return 'stateUnavailable';
    if (catalogError.value) return 'layout.checkoutPaused';
    if (catalogLoading.value) return 'layout.catalogRefreshing';
    if (!personalAccess.value || !storeState.value.authenticated) return 'loginRequired';
    if ('limitReached' in item) {
      if (item.limitReached) return 'limitReached';
      if (item.hasActiveCheckout) return 'checkoutPending';
    }
    if (!checkoutProviders(item).length) {
      return 'alipayPcAvailable' in item && item.alipayPcAvailable ? 'layout.desktopPayment' : 'layout.noPayment';
    }
    if ('firstPurchaseStatus' in item && item.firstPurchaseStatus === 'login_required') return 'loginRequired';
    return '';
  }
  function canCheckout(item: StoreItem) {
    return !checkoutBlock(item);
  }
  function actionLabel(item: StoreItem, detail = false) {
    const reason = checkoutBlock(item);
    if (!detail && reason === 'layout.desktopPayment') return t('entitlementStore.layout.desktopOnly');
    if (!detail && (reason === 'layout.noPayment' || reason === 'layout.managedAccess'))
      return t('entitlementStore.layout.checkoutPaused');
    if (detail && reason === 'loginRequired') return t('entitlementStore.loginMessage');
    return t('entitlementStore.' + (reason || 'layout.buy'));
  }
  function unavailableMessage(item: StoreItem) {
    if (stateError.value) return t('entitlementStore.stateLoadFailed');
    if ('limitReached' in item && item.hasActiveCheckout) return t('entitlementStore.checkoutPendingMessage');
    return canCheckout(item) ? t('entitlementStore.unavailable') : actionLabel(item, true);
  }
  function openCheckoutModal(item: StoreItem) {
    if (!canCheckout(item)) return message.warning(unavailableMessage(item));
    recordEntitlementEvent('select_item', { ...journey.value, skuId: item.skuId });
    selectedItem.value = item;
    checkoutModalVisible.value = true;
  }
  function confirmCheckout(provider: CheckoutPaymentProvider) {
    const item = selectedItem.value;
    if (!item || !canCheckout(item) || !checkoutProviders(item).includes(provider)) {
      if (item) message.warning(unavailableMessage(item));
      return;
    }
    const skuId = 'campaignSkuId' in item ? item.campaignSkuId : item.skuId;
    const catalogVersion = 'catalogVersion' in item ? item.catalogVersion : String(catalog.value?.catalogVersion || '');
    const flowId = journey.value?.flowId;
    const confirmedGeneration = catalogGeneration;
    const owner = user.id;
    void closeCurrentMobileOverlayThen(
      () => {
        checkoutModalVisible.value = false;
      },
      () => {
        if (owner !== user.id || confirmedGeneration !== catalogGeneration) return;
        if (canCheckout(item) && checkoutProviders(item).includes(provider))
          return purchaseProgress.value?.start(skuId, catalogVersion, flowId, provider);
      },
    );
  }
  function goBack() {
    returnToPreviousPage(router, bookmark.isMobile ? '/personCenter' : '/home');
  }
  let historyTrigger: HTMLElement | null = null;
  function openOrderRecords() {
    if (user.adminContext) return message.warning(t('entitlementStore.layout.managedAccess'));
    if (!historyVisible.value && document.activeElement instanceof HTMLElement) {
      historyTrigger = document.activeElement;
    }
    historyVisible.value = true;
  }
  watch(
    historyVisible,
    (open) => {
      if (open) return;
      if (historyTrigger?.isConnected && document.activeElement === document.body) {
        historyTrigger.focus({ preventScroll: true });
      }
      historyTrigger = null;
    },
    { flush: 'post' },
  );
  function showOrder(intentId: string) {
    historyTrigger = null;
    const owner = user.id;
    void closeCurrentMobileOverlayThen(
      () => {
        historyVisible.value = false;
      },
      () => {
        if (owner === user.id) purchaseProgress.value?.showOrder(intentId);
      },
    );
  }
  async function consumeRecordsLink() {
    if (route.name !== 'entitlementStore') return;
    // 旧的历史赞助与爱发电关联回跳参数已停用，只清理地址，不再打开对应面板。
    const { records, afdian, paymentOrder, ...query } = route.query;
    if (records === undefined && afdian === undefined && paymentOrder === undefined) return;
    // 支付回跳仅使用订单 ID 查本人订单，第三方参数不进入弹窗历史。
    const result = await router.replace({ query: paymentOrder === undefined ? query : {} });
    if (result || route.name !== 'entitlementStore') return;
    if (typeof paymentOrder === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(paymentOrder)) {
      purchaseProgress.value?.showOrder(paymentOrder);
    } else if (records === 'purchase') openOrderRecords();
  }
  function syncSelectedItem(nextCatalog: SupportCatalog) {
    const current = selectedItem.value;
    if (!current) return;
    const nextItem =
      'campaignSkuId' in current
        ? nextCatalog.campaigns.find((item) => item.campaignSkuId === current.campaignSkuId)
        : nextCatalog.packages.find((item) => item.skuId === current.skuId);
    if (!nextItem) {
      checkoutModalVisible.value = false;
      return;
    }
    selectedItem.value = nextItem;
  }
  let catalogGeneration = 0,
    stateGeneration = 0;
  onBeforeUnmount(() => {
    ++membershipGeneration;
    ++catalogGeneration;
    ++stateGeneration;
  });
  async function loadCatalog(entry = false) {
    const gen = ++catalogGeneration;
    const owner = user.id;
    catalogLoading.value = true;
    catalogError.value = false;
    try {
      const key = resourceEntryKey(user);
      // 旧目录仅用于展示。购买仍须等当次目录与账号权益校验完成。
      if (entry) catalog.value = catalogEntry.peek(key) ?? null;
      const nextCatalog = await catalogEntry.read(key, () => getEntitlementStoreCatalog(), !entry);
      if (owner !== user.id || gen !== catalogGeneration) return;
      catalog.value = nextCatalog;
      syncSelectedItem(nextCatalog);
    } catch {
      if (owner !== user.id || gen !== catalogGeneration) return;
      catalogError.value = true;
    } finally {
      if (owner === user.id && gen === catalogGeneration) catalogLoading.value = false;
    }
  }
  async function loadState(entry = false) {
    const gen = ++stateGeneration;
    const owner = user.id;
    stateError.value = false;
    if (!personalAccess.value) {
      stateReady.value = true;
      stateLoading.value = false;
      return;
    }
    stateLoading.value = true;
    try {
      const nextState = await accountEntry.read(resourceEntryKey(user), () => getEntitlementStoreState(), !entry);
      if (owner !== user.id || gen !== stateGeneration) return;
      storeState.value = { ...emptyStoreState, ...nextState };
    } catch {
      if (owner !== user.id || gen !== stateGeneration) return;
      stateError.value = true;
    } finally {
      if (owner === user.id && gen === stateGeneration) {
        stateReady.value = true;
        stateLoading.value = false;
      }
    }
  }
  // 空间和组合共用一次读取。刷新购买状态后重新核验，不把云空间的初始兜底容量当作实际值。
  watch([storeState, () => activeCategory.value !== 'ai'], async ([state, needsSpace], [previous], onCleanup) => {
    if (state !== previous) storageReady.value = false;
    if (!state.authenticated || !personalAccess.value || !needsSpace || storageReady.value) return;
    let current = true;
    onCleanup(() => {
      current = false;
    });
    const loaded = await cloud.getUsedSpace(resourceEntryKey(user));
    if (current) storageReady.value = loaded;
  });
  function refreshStore() {
    return loadStore(false);
  }
  async function loadStore(entry: boolean) {
    void loadMembership(entry);
    await Promise.all([loadCatalog(entry), loadState(entry), refreshQuota({ force: true })]);
    historyRevision.value++;
  }
  function refreshAfterCancellation() {
    historyRevision.value++;
    void loadCatalog();
  }

  useMobileTopBar(['entitlementStore'], {
    title: () => t('entitlementStore.pageTitle'),
    onBack: goBack,
    showNotification: false,
    onAuxiliaryAction: () => openOrderRecords(),
    auxiliaryActionLabel: () => (user.adminContext ? '' : t('entitlementStore.layout.mobileOrders')),
  });
  const { markLoaded } = useForegroundRefresh({
    refresh: refreshStore,
    staleMs: 0,
    enabled: () => stateReady.value,
  });
  onMounted(() => {
    void consumeRecordsLink();
    void loadStore(true).then(markLoaded);
    void recordOperation({ module: '资源商店', operation: '查看资源商店' });
    recordEntitlementEvent('enter_store', journey.value || { source: 'store' });
  });
  watch([() => route.query.records, () => route.query.paymentOrder], consumeRecordsLink);
  watch(
    () => route.query.category,
    (value) => {
      const category = String(value || '');
      if (['ai', 'storage', 'combo'].includes(category)) activeCategory.value = category as SupportPackageCategory;
    },
  );
  watch([() => user.id, personalAccess], () => {
    membership.value = null;
    chosenSkus.value = {};
    historyTrigger = null;
    journey.value = readEntitlementJourney(user.id);
    donationVisible.value = false;
    checkoutModalVisible.value = false;
    historyVisible.value = false;
    storeState.value = { ...emptyStoreState };
    catalog.value = null;
    selectedItem.value = null;
    stateReady.value = false;
    void refreshStore();
  });
  watch(activeCategory, (category) => {
    if (route.query.category !== category) void router.replace({ query: { ...route.query, category } });
  });
  watch(checkoutModalVisible, (visible) => {
    if (!visible) selectedItem.value = null;
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .store-page:not(.is-mobile) :deep(.commerce-page__content) {
    padding-top: .ui-space(25px) [];
  }
  .store-page :deep(.commerce-page__heading) {
    margin-bottom: .ui-space(22px) [];
    h1 {
      font-size: .ui-font(29px) [];
      font-weight: 650;
    }
  }
  .store-history.b_btn {
    height: .ui-control(36px) [];
    border-radius: 10px;
  }
  .store-section__heading,
  .store-checkout,
  .store-support {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(12px) [];
  }
  .store-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: .ui-space(22px) [];
    --b-card-border-color: var(--surface-divider-color);
  }
  .store-layout.has-membership {
    grid-template-columns: minmax(0, 1fr) 29%;
  }
  .store-side {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: .ui-space(18px) [];
  }
  .store-layout:not(.has-membership) .store-side {
    width: min(100%, var(--ui-layout-420, 420px));
    justify-self: end;
  }
  .store-catalog {
    display: flex;
    flex-direction: column;
    padding: .ui-space(25px) [] .ui-space(26px) [];
  }
  .store-section__heading {
    flex-wrap: wrap;
    margin-bottom: .ui-space(24px) [];
  }
  .store-balance,
  .store-tab-label {
    display: flex;
    align-items: center;
    gap: .ui-space(7px) [];
  }
  .store-balance {
    justify-content: center;
    min-width: 0;
    row-gap: .ui-space(2px) [];
    flex-wrap: wrap;
    strong {
      font-size: .ui-font(15px) [];
      font-weight: 600;
      color: var(--text-color);
    }
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    > :first-child {
      color: var(--workspace-purple-text);
    }
  }
  .store-tabs.tab-container {
    --b-tabs-accent-color: var(--button-primary-bg);
    padding: 0;
    gap: .ui-space(7px) [];
    overflow: visible;
    background: transparent;
    border: none;
  }
  .store-tabs.tab-container :deep(.tab) {
    min-width: 0;
    font-size: .ui-font(15px) [];
    font-weight: 600;
  }
  .package-panels {
    display: grid;
    min-width: 0;
    flex: auto;
  }
  .package-grid {
    grid-area: 1/1;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    &.single-package {
      grid-template-columns: minmax(0, var(--ui-layout-240, 240px));
      justify-content: center;
    }
    grid-auto-rows: 1fr;
    gap: .ui-space(15px) [];
  }
  .package-grid[aria-hidden='true'],
  .store-summary > [aria-hidden='true'] {
    /* 隐藏分类仍参与网格测量，切换时各档套餐与结算区共用同一组高度。 */
    visibility: hidden;
  }
  .store-checkout {
    margin-top: .ui-space(24px) [];
    padding-top: .ui-space(22px) [];
    border-top: 1px solid var(--surface-divider-color);
  }
  .store-summary {
    display: grid;
    min-width: 0;
    > div {
      grid-area: 1/1;
    }
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
    overflow-wrap: anywhere;
    strong {
      margin-inline-start: .ui-space(6px) [];
      font-size: .ui-font(16px) [];
      font-weight: 600;
      color: var(--text-color);
    }
    p {
      display: flex;
      align-items: center;
      gap: .ui-space(5px) [];
      margin: .ui-space(5px) [] 0 0;
      > :first-child {
        color: var(--workspace-purple-text);
        flex: none;
      }
    }
  }
  .store-buy.b_btn {
    flex: none;
    padding-inline: .ui-space(26px) [];
    min-width: .ui-layout(160px) [];
    min-height: .ui-control(44px) [];
    border-radius: 11px;
    font-size: .ui-font(15px) [];
    font-variant-numeric: tabular-nums;
  }
  .store-support {
    --b-card-background: linear-gradient(112deg, var(--card-background) 45%, var(--button-danger-wash));
    h2 {
      margin: 0;
      font-size: .ui-font(17px) [];
      line-height: 1.4;
    }
    p {
      margin: .ui-space(5px) [] 0 .ui-space(8px) [];
      color: var(--sub-text-color);
      font-size: .ui-font(13px) [];
      line-height: 1.5;
      text-wrap: balance;
    }
    img {
      width: min(26%, var(--ui-layout-88, 88px));
    }
  }
  .store-follow-up {
    margin-top: .ui-space(12px) [];
  }
  .store-follow-up:empty {
    display: none;
  }
  .store-notice,
  .store-state {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    padding-block: .ui-space(12px) [];
    color: var(--desc-color);
  }
  .store-state {
    justify-content: center;
    min-height: .ui-layout(140px) [];
    text-align: center;
  }
  .is-tablet {
    .store-layout.has-membership {
      grid-template-columns: minmax(0, 1fr);
    }
    .store-side {
      display: grid;
      grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
    }
    .store-layout:not(.has-membership) .store-side {
      display: block;
    }
    .store-catalog {
      padding: .ui-space(20px) [];
    }
    .store-tabs.tab-container :deep(.tab) {
      padding-inline: .ui-space(10px) [];
    }
    .store-balance {
      gap: .ui-space(5px) [];
      strong {
        font-size: .ui-font(14px) [];
      }
    }
    .package-grid {
      gap: .ui-space(11px) [];
    }
  }
  .is-mobile {
    :deep(.mobile-top-bar) {
      box-shadow: none;
    }
    :deep(.mobile-top-bar__action--text) {
      color: var(--workspace-purple-text);
    }
    .store-layout.has-membership {
      grid-template-columns: minmax(0, 1fr);
    }
    .store-layout,
    .store-side {
      gap: .ui-space(16px) [];
    }
    .store-layout:not(.has-membership) .store-side {
      width: 100%;
    }
    .store-catalog {
      padding: 0;
      border: none;
      background: transparent;
      box-shadow: none;
    }
    .store-section__heading {
      margin-bottom: 0;
      gap: 0;
    }
    .store-tabs:last-child {
      margin-bottom: .ui-space(14px) [];
    }
    .store-balance {
      width: 100%;
      min-height: .ui-control(40px) [];
      gap: .ui-space(5px) [];
      strong {
        font-size: .ui-font(14px) [];
      }
    }
    .store-tabs.tab-container {
      width: 100%;
      gap: .ui-space(4px) [];
      :deep(.tab) {
        flex: auto;
        padding: 0;
        min-height: .ui-control(42px) [];
        font-size: .ui-font(14px) [];
        white-space: normal;
        text-align: center;
      }
    }
    :deep(.commerce-page__content) {
      padding-top: .ui-space(14px) [];
    }
    .store-tab-label {
      gap: .ui-space(4px) [];
    }
    .package-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: .ui-space(12px) [];
    }
    .store-checkout {
      align-items: stretch;
      flex-direction: column;
      margin-top: .ui-space(14px) [];
      padding: .ui-space(15px) [] .ui-space(16px) [];
      border: none;
      border-radius: 15px;
      background: var(--card-background);
    }
    .store-summary strong {
      font-size: .ui-font(15px) [];
    }
    .store-summary p {
      font-size: .ui-font(12px) [];
    }
    .store-buy {
      width: 100%;
    }
  }
  @media (max-height: 680px) {
    .store-page:not(.is-mobile) {
      :deep(.commerce-page__content) {
        padding-top: .ui-space(16px) [];
      }
      :deep(.commerce-page__heading) {
        margin-bottom: .ui-space(15px) [];
      }
      .store-catalog {
        padding-block: .ui-space(16px) [];
      }
      .store-section__heading {
        margin-bottom: .ui-space(15px) [];
      }
      .store-checkout {
        margin-top: .ui-space(16px) [];
        padding-top: .ui-space(14px) [];
      }
      .store-support {
        padding-block: .ui-space(11px) [];
      }
      .store-side {
        gap: .ui-space(14px) [];
      }
    }
  }
  @media (max-height: 745px) {
    .is-mobile {
      :deep(.commerce-page__content) {
        padding-top: .ui-space(8px) [];
      }
      .store-tabs.tab-container :deep(.tab) {
        min-height: .ui-control(40px) [];
      }
      .store-balance {
        min-height: .ui-control(34px) [];
      }
      .package-grid {
        gap: .ui-space(9px) [];
      }
      .store-checkout {
        padding: .ui-space(12px) [];
        gap: .ui-space(9px) [];
        margin-top: .ui-space(10px) [];
      }
    }
  }
</style>
