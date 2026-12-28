<template>
  <CommercePageShell class="membership-page" :title="t('membership.center')" :page-icon="icon.support.store">
    <template #actions>
      <BButton type="text" :leading-icon="icon.arrow_left" @click="goBack">{{ t('common.back') }}</BButton>
    </template>
    <BLoading delayed v-if="!preview && !center && !error" inline loading :title="t('membership.loading')" />
    <div v-if="error" class="member-error" role="alert">
      {{ error }} <BButton type="text" @click="reload">{{ t('common.retry') }}</BButton>
    </div>
    <div
      v-if="preview || center"
      class="member-layout"
      :class="{ 'member-layout--wide': device.isDesktop, 'has-buy-bar': buyBar }"
    >
      <template v-if="center?.active">
        <BCard class="member-pass" padding="0" radius="var(--ui-space-18, 18px)">
          <section class="identity" :aria-label="t('membership.title')">
            <ProfileBackgroundArt background-id="background_member_sail" class="pass-art" aria-hidden="true" />
            <AvatarFramePreview
              class="portrait"
              :src="user.headPicture || icon.communityChat.defaultAvatar"
              :size="dimension(device.isMobile ? 40 : 72, 'layout')"
              :frame-id="equippedFrame"
              pause-when-offscreen
            />
            <div class="identity-copy">
              <p class="member-kicker"
                ><SvgIcon :src="icon.growth.crown" size="20" aria-hidden="true" />{{ t('membership.title') }}</p
              >
              <h2 :title="name">{{ name }}</h2>
              <p class="hero-meta">{{ t('membership.activeStatus') }}</p>
            </div>
            <div class="dress">
              <BButton size="small" class="manage" trailing-chevron @click="openAppearance">{{
                t('membership.manage')
              }}</BButton>
              <span>{{ t('membership.appearance') }}</span>
            </div>
          </section>
          <section class="rewards" :class="{ 'has-actions': canClaimAll }" aria-labelledby="member-claims-title">
            <header class="panel-heading">
              <h2 id="member-claims-title">{{ t('membership.claimTitle') }}</h2>
              <span v-if="giftClaimed && !receipt" class="gift-claimed">
                <SvgIcon :src="icon.organize.check" size="18" aria-hidden="true" />{{ t('membership.claimedAll') }}
              </span>
              <small v-else-if="device.isDesktop">{{ t('membership.dailyRefresh') }}</small>
            </header>
            <div class="panel-row ai-reward">
              <span class="reward-icon"><SvgIcon :src="icon.growth.ai" size="24" aria-hidden="true" /></span>
              <div class="reward-copy">
                <strong>{{ t('membership.aiReward', { amount: dailyAmount }) }}</strong>
                <small>{{ t('membership.aiHint') }}</small>
              </div>
              <span v-if="center.aiClaimed && !giftClaimed" class="claim-state">{{ t('membership.claimed') }}</span>
              <BButton
                v-else-if="!center.aiClaimed"
                type="text"
                class="claim-one"
                size="small"
                :loading="claiming === 'ai'"
                :disabled="busy || !!user.adminContext"
                @click="claim('ai')"
              >
                {{ t('membership.claim') }}
              </BButton>
            </div>
            <div class="panel-row manor-reward">
              <span class="reward-icon"><SvgIcon :src="icon.growth.tenure" size="24" aria-hidden="true" /></span>
              <div class="reward-copy">
                <strong>{{ t('membership.manorSupply') }}</strong>
                <small>{{ t('membership.dailySupply', dailySupplies) }}</small>
                <small v-if="manor && !manor.state.adopted">{{ t('membership.adoptHint') }}</small>
                <small v-else-if="manor && supplies.full && supplies.water && !receipt?.pendingWater">{{
                  t('membership.waterRemainder', { count: supplies.water })
                }}</small>
              </div>
              <span v-if="manor?.state.adopted && !supplies.remaining && !giftClaimed" class="claim-state">
                {{ t('membership.claimed') }}
              </span>
              <BButton
                v-if="supplies.collectible"
                class="claim-one"
                type="text"
                size="small"
                :loading="claiming === 'supplies'"
                :disabled="busy || !!user.adminContext"
                @click="claim('supplies')"
              >
                {{ t('membership.claim') }}
              </BButton>
              <BButton
                v-else-if="manor && !manor.state.adopted"
                type="text"
                class="claim-one"
                size="small"
                @click="router.push('/knowledge-manor')"
                >{{ t('membership.adopt') }}</BButton
              >
              <BButton
                v-else-if="!manor"
                type="text"
                class="claim-one"
                size="small"
                :loading="loadingBenefits"
                :disabled="busy || loadingBenefits"
                :aria-label="t(loadingBenefits ? 'membership.loading' : 'membership.loadManor')"
                @click="loadManor"
              >
                <template v-if="!loadingBenefits">{{
                  t(device.isMobile ? 'common.retry' : 'membership.loadManor')
                }}</template>
              </BButton>
            </div>
            <div v-if="canClaimAll" class="panel-actions">
              <BButton
                type="primary"
                class="claim-all"
                :loading="claiming === 'all'"
                :disabled="busy || !!user.adminContext"
                @click="claim('all')"
              >
                {{ t('membership.claimAll') }}
              </BButton>
            </div>
            <GrowthClaimReceipt
              v-if="receipt"
              class="member-receipt"
              :class="{ 'has-many-rewards': receipt.rewards.length >= 4 }"
              :receipt="receipt"
              block
              @dismiss="clearReceipt"
            />
          </section>
        </BCard>
        <MembershipAutoCheck />
        <BCard as="section" class="member-panel" :padding="panelPadding" aria-labelledby="member-uses-title">
          <header class="panel-heading">
            <h2 id="member-uses-title">{{ t('membership.usedTitle') }}</h2>
            <RouterLink v-if="guideTarget" class="member-link" :to="guideTarget">
              {{ t('aiGuide.heading') }} <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
            </RouterLink>
          </header>
          <div class="tools">
            <div v-for="row in toolRows" :key="row.key" class="tool" :class="{ exhausted: row.remaining === 0 }">
              <div class="tool-row">
                <SvgIcon :src="row.icon" size="20" aria-hidden="true" />
                <span>{{ t(row.label) }}</span>
                <div class="remaining">
                  <small v-if="row.remaining === 0">{{ t('membership.exhausted') }}</small>
                  <strong>{{ row.remaining ?? '—' }}</strong>
                  <small>/ {{ row.limit }}</small>
                </div>
              </div>
              <BProgress
                v-if="row.remaining != null"
                size="small"
                :percent="(100 * row.remaining) / row.limit"
                :aria-label="t(row.label)"
                :title="t('membership.freeToolUses', { remaining: row.remaining, total: row.limit })"
              />
              <small class="tool-rule">{{ t(`membership.${row.key}Rule`) }}</small>
            </div>
          </div>
        </BCard>
        <BCard
          as="section"
          class="member-panel member-wide"
          :padding="panelPadding"
          aria-labelledby="member-perks-title"
        >
          <header class="panel-heading">
            <h2 id="member-perks-title">{{ t('membership.perks') }}</h2>
            <RouterLink class="member-link" :to="inventoryRoute('overview')">
              {{ t('membership.viewBag') }} <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
            </RouterLink>
          </header>
          <dl class="perks">
            <div v-for="item in perks" :key="item.title">
              <SvgIcon v-if="!device.isMobile" class="perk-icon" :src="item.icon" size="24" aria-hidden="true" />
              <dt>{{ item.title }}</dt>
              <dd v-for="detail in item.details" :key="detail">{{ detail }}</dd>
            </div>
          </dl>
          <p class="more-perks">
            <SvgIcon :src="icon.organize.spark" size="16" aria-hidden="true" />{{ t('membership.morePerksComing') }}
          </p>
        </BCard>
      </template>
      <template v-else>
        <BCard class="member-pass member-offer" padding="0" radius="var(--ui-space-18, 18px)">
          <section class="identity" :aria-label="t('membership.title')">
            <ProfileBackgroundArt background-id="background_member_sail" class="pass-art" aria-hidden="true" />
            <figure class="offer-look">
              <AvatarFramePreview
                :src="user.headPicture || icon.communityChat.defaultAvatar"
                :size="dimension(device.isMobile ? 46 : 84, 'layout')"
                frame-id="frame_member_sail"
                pause-when-offscreen
              />
              <figcaption>{{ t('membership.appearance') }}<small>{{ t('membership.included') }}</small></figcaption>
            </figure>
            <div class="offer-copy">
              <h2>{{ t('membership.title') }}</h2>
              <p class="offer-price">
                <strong v-if="price">{{ price }}</strong>
                <span>{{ t('membership.terms') }}</span>
              </p>
              <p v-if="user.adminContext" class="hero-meta">{{ t('entitlementStore.layout.managedAccess') }}</p>
              <BButton
                v-else-if="offerAction"
                ref="heroBuy"
                class="hero-buy"
                type="primary"
                :disabled="!preview && !canBuy"
                @click="startOffer"
              >
                {{ t(offerAction) }} <SvgIcon :src="icon.arrow_right" size="16" aria-hidden="true" />
              </BButton>
              <p v-else-if="!error" class="hero-meta" role="status">
                {{
                  t(
                    center?.providers.includes('alipay')
                      ? 'entitlementStore.layout.desktopPayment'
                      : 'entitlementStore.layout.noPayment',
                  )
                }}
              </p>
            </div>
          </section>
          <ul class="offer-highlights" :aria-label="t('membership.highlights')">
            <li v-for="item in highlights" :key="item.title">
              <span class="reward-icon"><SvgIcon :src="item.icon" size="24" aria-hidden="true" /></span>
              <div>
                <strong>{{ item.title }}</strong>
                <small>{{ item.hint }}</small>
              </div>
            </li>
          </ul>
        </BCard>
        <MembershipShowcase :avatar="user.headPicture" />
        <MembershipBenefitsComparison class="member-wide" :guide="guideTarget">
          <template v-if="offerAction && !device.isMobile" #action>
            <BButton class="hero-buy" type="primary" block :disabled="!preview && !canBuy" @click="startOffer">
              {{ t(offerAction) }} <SvgIcon :src="icon.arrow_right" size="16" aria-hidden="true" />
            </BButton>
            <small v-if="center" class="table-price">{{ price }} · {{ t('membership.lifetime') }}</small>
          </template>
        </MembershipBenefitsComparison>
      </template>
      <EntitlementPurchaseProgress
        v-if="center"
        ref="progress"
        hide-trigger
        :alipay-desktop="desktop"
        @credited="reload"
        @view-orders="router.push('/store?records=purchase')"
      />
    </div>
    <template #overlays>
      <div v-if="buyBar" class="buy-bar" :class="{ 'is-shown': !heroBuyVisible }">
        <div>
          <strong>{{ price }}</strong>
          <small>{{ t('membership.terms') }}</small>
        </div>
        <BButton class="hero-buy" type="primary" :disabled="!canBuy" @click="startOffer">
          {{ t('membership.activate') }}
        </BButton>
      </div>
      <BModal
        v-if="center?.active"
        v-model:visible="appearance"
        :title="t('membership.appearance')"
        :show-footer="false"
        :close-disabled="busy"
        width="var(--ui-layout-560, 560px)"
      >
        <MembershipAppearanceScene
          :avatar="user.headPicture"
          :name="name"
          :frame-id="previewed('frame')"
          :background-id="previewed('background')"
        />
        <MembershipChatPreview class="appearance-chat" :bubble-id="previewed('bubble')" />
        <div class="appearance-actions">
          <div class="appearance-picks" role="group" :aria-label="t('membership.manage')">
            <BCheckbox v-model="wearing.frame" :label="t('membership.dressFrame')" :disabled="busy" />
            <BCheckbox v-model="wearing.background" :label="t('membership.dressBackground')" :disabled="busy" />
            <BCheckbox v-model="wearing.bubble" :label="t('membership.dressBubble')" :disabled="busy" />
          </div>
          <BButton type="primary" :loading="busy" @click="saveAppearance">
            {{ t('membership.saveAppearance') }}
          </BButton>
        </div>
      </BModal>
      <EntitlementCheckoutModal
        v-if="center"
        v-model:visible="checkout"
        :item="{ skuId: center.skuId, firstPurchaseScope: 'none', amount: center.amount }"
        :package-name="t('membership.title')"
        :account-name="name"
        :expected-benefit="{ aiTokens: 0, storageMb: memberStorage }"
        :providers="providers"
        :can-confirm="canBuy"
        @confirm="pay"
      />
    </template>
  </CommercePageShell>
</template>
<script setup lang="ts">
  import GrowthClaimReceipt from '@/components/growth/GrowthClaimReceipt.vue';
  import { useTransientClaimReceipt } from '@/composables/useGrowthClaimFeedback';
  import type { ClaimRewardItem } from '@/utils/growthClaimFeedback';
  import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue';
  import { MEMBER_CHAT_BUBBLE_ID, type ChatBubbleId } from '@lightnote/shared';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore, useUserStore } from '@/store';
  import {
    claimDailyMemberAi,
    getMembershipCenter,
    type MembershipCenterData,
  } from '@/api/membershipApi';
  import { inventoryRoute } from '@/utils/inventoryNavigation';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { randomRequestId } from '@/utils/randomRequestId';
  import { memberDailyTokens, memberStorage, memberToolLimits } from './membershipBenefits';
  import { getManor, runManorCommand } from '@/api/manorApi';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import ProfileBackgroundArt from '@/components/growth/ProfileBackgroundArt.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useAiQuotaStatus } from '@/composables/useAiQuotaStatus';
  import { useGrowth } from '@/composables/useGrowth';
  import { refreshManorAttention } from '@/composables/useManorAttention';
  import type { ManorSnapshot } from '@lightnote/shared/manor';
  import { dailySupplies, memberSupplies } from './memberSupplies';
  import type { CheckoutPaymentProvider } from '@/api/supportApi';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import CommercePageShell from '@/components/support/CommercePageShell.vue';
  import EntitlementPurchaseProgress from '@/components/support/EntitlementPurchaseProgress.vue';
  import EntitlementCheckoutModal from '@/view/entitlementStore/EntitlementCheckoutModal.vue';
  import MembershipAppearanceScene from './MembershipAppearanceScene.vue';
  import MembershipAutoCheck from './MembershipAutoCheck.vue';
  import MembershipChatPreview from './MembershipChatPreview.vue';
  import MembershipShowcase from './MembershipShowcase.vue';
  import { useGuideArticles } from '@/components/personCenter/help/guideArticles';
  import MembershipBenefitsComparison from './MembershipBenefitsComparison.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import icon from '@/config/icon';
  const { t, locale } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const device = bookmarkStore();

  const preview = computed(() => !user.id || user.role === 'visitor' || !!user.adminContext);
  const { guides } = useGuideArticles();
  const guideTarget = computed(() =>
    !preview.value && guides.value.length ? { name: 'help', query: { section: t('aiGuide.heading') } } : null,
  );
  const center = ref<MembershipCenterData | null>(null);
  const manor = ref<ManorSnapshot | null>(null);
  const loadingBenefits = ref(false);
  const progress = ref<InstanceType<typeof EntitlementPurchaseProgress>>();
  const error = ref('');
  const { dimension } = useUiDensity();
  const { load: reloadQuota } = useAiQuotaStatus({ autoLoad: false });
  const { growth, load: reloadGrowth, equipFrame, equipBackground, equipChatBubble } = useGrowth();
  // 初次加载可用会员快照，已加载的装扮以导航和个人资料共享的状态为准，null 表示已摘下。
  const equippedFrame = computed(() =>
    growth.value?.equippedFrame === undefined ? center.value?.frame : growth.value.equippedFrame,
  );
  const equippedBackground = computed(() =>
    growth.value?.equippedBackground === undefined ? center.value?.background : growth.value.equippedBackground,
  );
  type Claim = 'ai' | 'supplies' | 'all';
  const claiming = ref<Claim | null>(null);
  const busy = ref(false);
  const checkout = ref(false);
  const appearance = ref(false);
  // 弹窗里勾选的装扮，保存前只影响预览。
  const wearing = reactive({ frame: false, background: false, bubble: false });
  const desktop = computed(() => !device.isMobile && !device.isMobileDevice && !device.isTablet);
  const providers = computed(
    () => center.value?.providers.filter((p) => p === 'afdian' || (p === 'alipay' && desktop.value)) ?? [],
  );
  const canBuy = computed(
    () =>
      !preview.value &&
      !loadingBenefits.value &&
      !error.value &&
      center.value?.active === false &&
      providers.value.length > 0,
  );
  // 主视觉和对比表末尾共用同一个操作；代管、读取失败或当前设备不能付款时没有。
  const offerAction = computed(() => {
    if (user.adminContext || error.value) return null;
    if (preview.value) return 'membership.signIn';
    return providers.value.length ? 'membership.activate' : null;
  });
  function startOffer() {
    if (preview.value) device.openAuthModal('登录', 'preview_guide', router.currentRoute.value.fullPath);
    else checkout.value = true;
  }
  const price = computed(() => (center.value ? `¥${center.value.amount.toFixed(2)}` : ''));
  // 手机上首屏的开通按钮滚出视野后，底部接上购买条；登录和不能付款时没有。
  const buyBar = computed(
    () => device.isMobile && center.value?.active === false && offerAction.value === 'membership.activate',
  );
  const heroBuy = ref<InstanceType<typeof BButton>>();
  const heroBuyVisible = ref(true);
  watch(
    heroBuy,
    (button, _, onCleanup) => {
      heroBuyVisible.value = true;
      if (!button?.$el || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(([entry]) => {
        heroBuyVisible.value = entry.isIntersecting;
      });
      observer.observe(button.$el);
      onCleanup(() => observer.disconnect());
    },
    { flush: 'post' },
  );
  watch(providers, (available) => {
    if (!available.length || center.value?.active) checkout.value = false;
  });
  const name = computed(() => user.alias || user.userName || t('membership.account'));
  const dailyAmount = computed(() => memberDailyTokens.toLocaleString(locale.value));
  const spaceAmount = memberStorage + ' MB';
  const toolIcons = { bookmark: icon.resource.bookmark, workshop: icon.toolbox.home, resource: icon.ai.organize };
  const panelPadding = computed(() => (device.isMobile ? '16px' : '22px 26px 28px'));
  const toolRows = computed(() =>
    (['bookmark', 'resource', 'workshop'] as const).map((key) => ({
      key,
      label: 'membership.' + key,
      limit: memberToolLimits[key],
      remaining: center.value?.remaining?.[key],
      icon: toolIcons[key],
    })),
  );
  const perks = computed(() => [
    {
      icon: icon.growth.storage,
      title: t('membership.storageGranted', { amount: spaceAmount }),
      details: [t('membership.granted')],
    },
    { icon: icon.growth.checkin, title: t('membership.monthCard'), details: [t('membership.monthly')] },
    {
      icon: icon.resource.note,
      title: t('membership.protection'),
      details: [t('membership.versions'), t('membership.retention')],
    },
    { icon: icon.growth.reward, title: t('membership.extras'), details: [t('membership.extraUses')] },
  ]);
  const highlights = computed(() => [
    {
      icon: icon.growth.ai,
      title: t('membership.aiHighlight', { n: dailyAmount.value }),
      hint: t('membership.aiHighlightHint'),
    },
    {
      icon: icon.bookmarkManage.healthCheck,
      title: t('membership.autoCheck'),
      hint: t('membership.autoCheckEveryWeek'),
    },
    {
      icon: icon.growth.storage,
      title: t('membership.storageHighlight', { n: memberStorage }),
      hint: t('membership.storageHighlightHint'),
    },
    {
      icon: icon.ai.organize,
      title: t('membership.freeHighlight', {
        n: Object.values(memberToolLimits).reduce((sum, limit) => sum + limit, 0),
      }),
      hint: t('membership.freeHighlightHint'),
    },
  ]);
  const supplies = computed(() => memberSupplies(manor.value?.state));
  const canClaimAll = computed(() => center.value?.aiClaimed === false && supplies.value.collectible);
  const giftClaimed = computed(() =>
    Boolean(center.value?.aiClaimed && manor.value?.state.adopted && !supplies.value.remaining),
  );
  // 三件会员装扮：当前使用的、会员专属的，以及换上或摘下的接口。
  const dress = {
    frame: {
      current: equippedFrame,
      sail: 'frame_member_sail',
      equip: (on: boolean) => equipFrame(on ? 'frame_member_sail' : null),
    },
    background: {
      current: equippedBackground,
      sail: 'background_member_sail',
      equip: (on: boolean) => equipBackground(on ? 'background_member_sail' : null),
    },
    bubble: {
      current: computed(() => growth.value?.equippedChatBubble),
      sail: MEMBER_CHAT_BUBBLE_ID,
      equip: (on: boolean) => equipChatBubble(on ? MEMBER_CHAT_BUBBLE_ID : null),
    },
  };
  type Dress = keyof typeof dress;
  const isWorn = (kind: Dress) => dress[kind].current.value === dress[kind].sail;
  // 没勾选时，原本用着别的装扮就继续显示那一件，保存也不会动它。
  function previewed<K extends Dress>(kind: K) {
    const { current, sail } = dress[kind];
    const id = wearing[kind] ? sail : isWorn(kind) ? null : (current.value ?? null);
    return id as K extends 'bubble' ? ChatBubbleId : string | null;
  }
  async function openAppearance() {
    const owner = user.id;
    await reloadGrowth();
    if (user.id !== owner || !center.value?.active) return;
    for (const kind of Object.keys(dress) as Dress[]) wearing[kind] = isWorn(kind);
    appearance.value = true;
  }
  const { receipt, show: showReceipt, clear: clearReceipt } = useTransientClaimReceipt();
  watch([() => center.value?.dayKey, () => center.value?.active], clearReceipt);
  let generation = 0;
  async function reload() {
    const seq = ++generation;
    error.value = '';
    if (preview.value) return false;
    loadingBenefits.value = true;
    try {
      const data = await getMembershipCenter();
      if (seq !== generation) return false;
      center.value = data;
    } catch {
      if (seq === generation) {
        checkout.value = false;
        error.value = t('membership.loadFailed');
        loadingBenefits.value = false;
      }
      return false;
    }
    if (center.value?.active) return loadManor();
    loadingBenefits.value = false;
    manor.value = null;
    return false;
  }
  async function loadManor() {
    const seq = generation;
    loadingBenefits.value = true;
    try {
      const data = await getManor();
      if (seq !== generation) return false;
      manor.value = data;
      return true;
    } catch {
      if (seq === generation) manor.value = null;
      return false;
    } finally {
      if (seq === generation) loadingBenefits.value = false;
    }
  }
  watch(
    [() => user.id, () => user.role, () => user.adminContext],
    () => {
      clearReceipt();
      loadingBenefits.value = false;
      center.value = null;
      manor.value = null;
      checkout.value = false;
      appearance.value = false;
      void reload();
    },
    { immediate: true },
  );
  function goBack() {
    returnToPreviousPage(router, device.isMobile ? '/personCenter' : '/home');
  }
  useMobileTopBar(['membership'], {
    title: () => t('membership.center'),
    onBack: goBack,
    showNotification: false,
  });
  function onVisible() {
    if (!document.hidden) void reload();
  }
  let dayTimer: ReturnType<typeof setInterval>;
  onMounted(() => {
    document.addEventListener('visibilitychange', onVisible);
    dayTimer = setInterval(() => {
      const c = center.value;
      if (document.hidden || !c?.active || !c.timezone) return;
      const day = new Intl.DateTimeFormat('sv-SE', { timeZone: c.timezone }).format(new Date()).replaceAll('-', '');
      if (day !== c.dayKey) void reload();
    }, 60_000);
  });
  onBeforeUnmount(() => {
    generation++;
    clearInterval(dayTimer);
    document.removeEventListener('visibilitychange', onVisible);
  });
  async function claim(kind: Claim) {
    if (busy.value || !center.value?.active || user.adminContext) return;
    const owner = user.id;
    const current = () => user.id === owner && !user.adminContext;
    busy.value = true;
    claiming.value = kind;
    const day = center.value.dayKey;
    const received: ClaimRewardItem[] = [];
    let pendingWater = 0;
    let failed = false;
    let checkingSupplies = kind === 'supplies';
    try {
      if (kind !== 'supplies' && !center.value.aiClaimed) {
        const result = await claimDailyMemberAi();
        if (!current()) return;
        void reloadQuota({ force: true });
        void reloadGrowth(true);
        // 跨天后不继续用上一日的操作领取新一天的庄园补给。
        if (center.value?.dayKey !== day || result.dayKey !== day) return;
        if (result.awarded > 0) {
          received.push({
            kind: 'ai',
            value: result.awarded,
            label: t('membership.aiReceived', { amount: result.awarded.toLocaleString(locale.value) }),
          });
        }
        center.value.aiClaimed = true;
      }
      if (kind !== 'ai' && manor.value && supplies.value.collectible) {
        checkingSupplies = true;
        const snapshot = await runManorCommand({
          action: 'claimMemberSupply',
          args: ['all'],
          version: manor.value.version,
          revision: manor.value.revision,
          requestId: randomRequestId(),
        });
        if (!current()) return;
        const supply = snapshot.result as { water?: number; seed?: number; fertilizer?: number; pendingWater?: number } | null;
        for (const [kind, key] of [['water', 'supplyWater'], ['fertilizer', 'supplyFertilizer'], ['seed', 'supplySeed']] as const) {
          const value = supply?.[kind];
          if (value && value > 0) received.push({ kind, value, label: t('common.' + key, { n: value }) });
        }
        pendingWater = supply?.pendingWater ?? 0;
        void refreshManorAttention(true);
      }
    } catch {
      failed = true;
    } finally {
      if (current()) await reload();
      claiming.value = null;
      busy.value = false;
    }
    if (!current() || !center.value?.active || center.value.dayKey !== day) return;
    if (!received.length && !failed) {
      clearReceipt();
      return;
    }
    const warning = failed
      ? t(checkingSupplies ? 'membership.suppliesUnconfirmed' : kind === 'ai' ? 'membership.aiUnconfirmed' : 'membership.claimFailed')
      : undefined;
    showReceipt({
      single: true,
      sources: '',
      summary: failed
        ? t(received.length ? 'membership.partiallyReceived' : 'membership.unconfirmed')
        : t(giftClaimed.value ? 'membership.claimedAll' : 'membership.received'),
      rewards: received,
      warning,
      pendingWater,
    });
  }
  function pay(provider: CheckoutPaymentProvider) {
    const c = center.value;
    if (!c || !canBuy.value || !providers.value.includes(provider)) return;
    const owner = user.id;
    void closeCurrentMobileOverlayThen(
      () => {
        checkout.value = false;
      },
      () => {
        if (user.id === owner && center.value === c && canBuy.value && providers.value.includes(provider))
          progress.value?.start(c.skuId, c.catalogVersion, undefined, provider);
      },
    );
  }
  async function saveAppearance() {
    const c = center.value;
    if (!c?.active || busy.value || user.adminContext) return;
    busy.value = true;
    const owner = user.id;
    const current = () => owner === user.id && !user.adminContext && center.value?.active;
    try {
      for (const kind of Object.keys(dress) as Dress[]) {
        if (wearing[kind] === isWorn(kind)) continue;
        const res = await dress[kind].equip(wearing[kind]);
        if (!current() || !center.value) return;
        if (res?.status !== 200 || !res.data?.ok) throw Error();
        if (kind !== 'bubble') center.value[kind] = res.data.equipped;
      }
      appearance.value = false;
      message.success(t('membership.appearanceSaved'));
    } catch {
      if (current()) message.error(t('membership.appearanceFailed'));
    } finally {
      busy.value = false;
    }
  }
</script>

<style scoped lang="less">
  .member-link {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    color: var(--workspace-purple-text);
    font-weight: 600;
    text-decoration: none;
  }
  .member-link:hover,
  .member-link:focus-visible {
    color: var(--primary-color);
  }
  .member-error {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-24, 24px);
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    background: var(--workspace-content);
    color: var(--error-color);
  }
  .membership-page:not(.is-mobile) :deep(.commerce-page__heading) {
    margin-bottom: var(--ui-space-24, 24px);
  }
  .membership-page :deep(.commerce-page__content) {
    /* ui-density-fixed: 会员中心版心随视口收窄，宽松档也不放大双区布局。 */
    max-width: 1120px;
  }
  .member-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-14, 14px);
  }
  .member-layout--wide {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-18, 18px);
  }
  .member-pass,
  .member-wide {
    grid-column: 1 / -1;
  }
  .member-kicker,
  .hero-meta {
    margin: 0;
    color: #f1d8b3;
    font-size: var(--ui-font-13, 13px);
  }
  .member-kicker {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-10, 10px);
  }
  .hero-meta {
    display: block;
    margin-top: var(--ui-space-10, 10px);
  }
  .hero-buy.b_btn {
    min-height: var(--ui-control-40, 40px);
    padding-inline: var(--ui-space-22, 22px);
    gap: var(--ui-space-6, 6px);
    background: #f2d9a9;
    color: #371f22;
    border: 1px solid #f6d9a7;
    font-weight: 600;
  }
  .hero-buy.b_btn:hover:not(:disabled) {
    background: #fde9be;
  }
  .hero-buy:focus-visible {
    outline: 2px solid #f6d9a7;
    outline-offset: 2px;
  }
  .membership-page {
    --pass-gold: #885429;
    --pass-border: #ecddc9;
    --pass-paper: linear-gradient(115deg, #fff9f0, #fffdfb);
    --pass-gold-bg: #fae8c9;
    --pass-action: #40283e;
    --pass-action-text: #ffe5b5;
    // 对比表会员列和手机购买条共用的深色会员配色。
    --vip-top: #33203f;
    --vip-bottom: #1f1129;
    --vip-edge: #b78f5a;
    --vip-line: rgb(255 224 170 / 13%);
    --vip-text: #eddcc6;
    --vip-number: #ffdc97;
    --vip-shadow: 0 26px 30px -24px rgb(38 18 46 / 62%), 0 1px 6px rgb(38 18 46 / 14%);
  }
  html[data-theme='night'] .membership-page {
    --pass-gold: #f3cc98;
    --pass-border: #614750;
    --pass-paper: linear-gradient(115deg, #3b3036, #302932);
    --pass-gold-bg: #4a3a35;
    --pass-action: #f5d5a6;
    --pass-action-text: #40283e;
    --vip-top: #45294f;
    --vip-bottom: #2b1735;
    --vip-edge: #a07c50;
    --vip-shadow: 0 26px 30px -24px rgb(0 0 0 / 72%), 0 1px 6px rgb(0 0 0 / 26%);
  }
  .member-pass {
    --b-card-border-color: var(--pass-border);
    --b-card-background: var(--pass-paper);
    overflow: hidden;
  }
  .identity {
    position: relative;
    isolation: isolate;
    background: #27162f;
    color: #fff9eb;
    min-height: var(--ui-layout-220, 220px);
    display: grid;
    box-sizing: border-box;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--ui-space-16, 16px) var(--ui-space-24, 24px);
    padding: var(--ui-space-24, 24px) var(--ui-space-36, 36px);
    align-content: center;
    align-items: center;
    .pass-art {
      inset: 0 0 0 auto;
      width: auto;
      height: 100%;
      max-width: 100%;
      aspect-ratio: 3;
      z-index: -1;
      --sail-position: right center;
      mask-image: linear-gradient(90deg, transparent, #000 46%);
    }
    .portrait {
      grid-row: 1 / 3;
    }
    .identity-copy {
      min-width: 0;
      max-width: 55%;
    }
    h2 {
      margin: 0;
      font:
        700 var(--ui-font-32, 32px)/1.2 'Songti SC',
        'Noto Serif SC',
        Georgia,
        serif;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .member-kicker {
      color: #ffe2ac;
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
    }
    .hero-meta {
      color: #f3e6eb;
    }
  }
  .dress {
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    color: #ffe2ac;
    font-size: var(--ui-font-13, 13px);
    text-shadow: 0 1px 4px #240d22;
    .manage.b_btn {
      color: #fff3da;
      background: #402b42db;
      border: 1px solid #f6daaf66;
      min-height: var(--ui-control-32, 32px);
      &:hover {
        background: #563b52;
      }
    }
  }
  // 未开通时沿用会员卡，主视觉换成价格、装扮和四项核心权益。
  .member-offer {
    .identity {
      min-height: var(--ui-layout-240, 240px);
    }
    .identity h2 {
      overflow: visible;
      color: #fff4e1;
      font-size: var(--ui-font-34, 34px);
      letter-spacing: 0.04em;
      white-space: normal;
    }
    .hero-meta {
      margin: 0;
      color: #f1d8b3;
      line-height: 1.6;
    }
  }
  .offer-price {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
    margin: var(--ui-space-12, 12px) 0 var(--ui-space-18, 18px);
    color: #f1d8b3;
    font-size: var(--ui-font-14, 14px);
    text-shadow: 0 1px 4px #240d22;

    strong {
      color: #ffe2ac;
      font-size: var(--ui-font-34, 34px);
      font-weight: 700;
      line-height: 1.1;
      letter-spacing: -0.01em;
    }
  }
  .offer-look {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin: 0;

    figcaption {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      margin-top: var(--ui-space-2, 2px);
      color: #ffe2ac;
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
      white-space: nowrap;
      text-shadow: 0 1px 4px #240d22;
    }
    small {
      padding: var(--ui-space-1, 1px) var(--ui-space-7, 7px);
      border: 1px solid #8f6865;
      border-radius: 99px;
      background: #3d2436;
      font-size: var(--ui-font-11, 11px);
      font-weight: 500;
    }
  }
  .offer-highlights {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ui-space-16, 16px);
    margin: 0;
    padding: var(--ui-space-20, 20px) var(--ui-space-28, 28px);
    list-style: none;

    li {
      display: flex;
      align-items: center;
      gap: var(--ui-space-12, 12px);
      min-width: 0;
    }
    div {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    strong {
      display: block;
      font-size: var(--ui-font-15, 15px);
      line-height: 1.5;
    }
    small {
      display: block;
      color: var(--sub-text-color);
      font-size: var(--ui-font-12, 12px);
      line-height: 1.6;
    }
  }
  // 窄窗口右侧的船和月亮离文字更近：长标题先换行，再窄时价格说明也换行，四项亮点两两一行。
  @media (max-width: 1099px) {
    .offer-copy {
      max-width: var(--ui-layout-340, 340px);
    }
  }
  @media (max-width: 899px) {
    .offer-copy {
      max-width: var(--ui-layout-236, 236px);
    }
    .offer-highlights {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .panel-heading,
  .panel-row,
  .tool-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .panel-heading {
    justify-content: space-between;
    h2 {
      margin: 0;
      font-size: var(--ui-font-18, 18px);
      line-height: 1.4;
    }
  }
  .rewards {
    display: grid;
    align-items: center;
    grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
    gap: var(--ui-space-22, 22px) var(--ui-space-32, 32px);
    padding: var(--ui-space-24, 24px) var(--ui-space-26, 26px) var(--ui-space-30, 30px);
    .panel-heading,
    .member-receipt {
      grid-column: 1 / -1;
    }
  }
  .member-receipt {
    --claim-chip-bg: var(--card-background);
    --claim-chip-border: var(--pass-border);
    --claim-chip-text: var(--pass-gold);
    padding-top: var(--ui-space-14, 14px);
    border-top: 1px solid var(--pass-border);
  }
  .claim-state {
    flex: none;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .panel-row {
    min-width: 0;
  }
  .member-layout--wide .rewards:not(.has-actions) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ai-reward {
    border-inline-end: 1px solid var(--pass-border);
    padding-inline-end: var(--ui-space-22, 22px);
  }
  .reward-copy {
    display: grid;
    gap: var(--ui-space-4, 4px);
    flex: 1;
    overflow-wrap: anywhere;
    strong {
      font-size: var(--ui-font-16, 16px);
    }
  }
  .reward-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    border-radius: var(--ui-space-14, 14px);
    color: #946324;
    background: #fae8c9;
  }
  .manor-reward .reward-icon {
    color: #277362;
    background: #e5f5ef;
  }
  .claim-one.b_btn {
    flex-shrink: 0;
    padding-inline: var(--ui-space-4, 4px);
    color: var(--pass-gold);
    font-weight: 600;
    &:not(:disabled):hover {
      background: var(--surface-divider-color);
      color: var(--pass-gold);
    }
  }
  .panel-actions {
    justify-self: end;
    .claim-all.b_btn {
      min-width: var(--ui-layout-120, 120px);
      min-height: var(--ui-control-38, 38px);
      background: var(--pass-action);
      color: var(--pass-action-text);
      font-weight: 600;
      border-radius: var(--ui-space-10, 10px);
      &:not(:disabled):hover {
        filter: brightness(1.17);
      }
    }
  }
  .gift-claimed {
    display: inline-flex;
    align-items: center;
    color: var(--success-color);
    font-weight: 600;
  }
  .panel-heading small,
  .reward-copy small,
  .remaining small,
  .perks dd {
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
  }
  .tool-rule {
    display: block;
    margin-top: var(--ui-space-6, 6px);
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
  }
  .tools,
  .perks {
    display: grid;
    gap: var(--ui-space-16, 16px);
    margin: var(--ui-space-20, 20px) 0 0;
  }
  .tool-row {
    font-size: var(--ui-font-15, 15px);
    margin-bottom: var(--ui-space-6, 6px);
    > :first-child {
      color: var(--workspace-purple-text);
      flex-shrink: 0;
    }
  }
  .remaining {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-5, 5px);
    margin-inline-start: auto;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    strong {
      color: var(--workspace-purple-text);
      font-size: var(--ui-font-20, 20px);
    }
  }
  .exhausted .remaining strong {
    color: var(--sub-text-color);
  }
  .perks {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ui-space-14, 14px);
    > div {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-content: start;
      column-gap: var(--ui-space-12, 12px);
      row-gap: var(--ui-space-3, 3px);
      > .perk-icon {
        grid-row: 1 / 4;
        align-self: center;
        color: var(--pass-gold);
      }
    }
    > div + div {
      border-inline-start: 1px solid var(--surface-divider-color);
      padding-inline-start: var(--ui-space-20, 20px);
    }
    dt {
      font-weight: 600;
      font-size: var(--ui-font-15, 15px);
    }
    dd {
      margin: 0;
      grid-column: 2;
    }
  }
  .more-perks {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: var(--ui-space-22, 22px) 0 0;
    padding-top: var(--ui-space-16, 16px);
    border-top: 1px solid var(--surface-divider-color);
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
    word-break: keep-all;
    overflow-wrap: anywhere;

    > :first-child {
      flex: none;
      color: var(--pass-gold);
    }
  }
  .table-price {
    display: block;
    margin-top: var(--ui-space-7, 7px);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }
  .is-tablet,
  .is-mobile {
    .rewards {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--ui-space-16, 16px);
      .panel-heading {
        min-height: var(--ui-control-36, 36px);
      }
      &.has-actions .panel-heading {
        grid-column: 1;
      }
    }
    .panel-actions {
      grid-row: 1;
      grid-column: 2;
    }
    .panel-row {
      grid-column: 1 / -1;
    }
    .ai-reward {
      padding: 0;
      border: none;
    }
    .perks {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .perks > div + div {
      padding: 0;
      border: none;
    }
    .claim-one.b_btn,
    .panel-actions .claim-all.b_btn,
    .dress .manage.b_btn {
      min-height: var(--ui-control-36, 36px);
    }
  }
  .is-mobile {
    .identity {
      min-height: var(--ui-layout-168, 168px);
      padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
      gap: var(--ui-space-10, 10px);
      text-shadow: 0 1px 4px #240d22;
      .portrait {
        grid-row: 1;
      }
      .identity-copy {
        max-width: 63%;
        overflow-wrap: anywhere;
      }
      h2 {
        font-size: var(--ui-font-24, 24px);
      }
      .member-kicker,
      .hero-meta {
        font-size: var(--ui-font-12, 12px);
      }
      .member-kicker {
        margin-bottom: var(--ui-space-5, 5px);
        gap: var(--ui-space-4, 4px);
      }
      .hero-meta {
        margin-top: var(--ui-space-5, 5px);
      }
      .dress {
        grid-column: 1 / -1;
        gap: var(--ui-space-8, 8px);
        font-size: var(--ui-font-12, 12px);
      }
      .pass-art {
        width: 100%;
        right: clamp(calc(-1 * var(--ui-space-40, 40px)), calc(55% - var(--ui-layout-200, 200px)), 0px);
        mask-image: linear-gradient(90deg, transparent, #0004 51%, #000 70%);
      }
      .pass-art :deep(.profile-background-art__boat) {
        left: 65%;
        width: 14%;
      }
    }
    .rewards {
      padding: var(--ui-space-16, 16px);
      gap: var(--ui-space-18, 18px) var(--ui-space-6, 6px);
    }
    .gift-claimed {
      font-size: var(--ui-font-13, 13px);
    }
    .claim-one.b_btn {
      white-space: normal;
      max-width: 27%;
    }
    .panel-actions .claim-all.b_btn {
      min-width: var(--ui-layout-100, 100px);
    }
    .member-receipt.has-many-rewards :deep(.claim-receipt__rewards) {
      display: grid;
      grid-template-columns: repeat(2, max-content);
    }
    .reward-copy small {
      text-wrap: balance;
    }
    .reward-copy strong {
      font-size: var(--ui-font-15, 15px);
    }
    .perks > div {
      display: block;
    }
    .perks dt {
      font-size: var(--ui-font-14, 14px);
    }
    .perks dd,
    .reward-copy small {
      font-size: var(--ui-font-12, 12px);
    }
    .perks dd {
      text-wrap: pretty;
      margin-top: var(--ui-space-4, 4px);
    }
  }
  .appearance-chat {
    margin-top: var(--ui-space-10, 10px);
  }
  .appearance-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-14, 14px);
  }
  .appearance-picks {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) var(--ui-space-14, 14px);
  }

  html.light-note-mobile-rendering {
    .appearance-picks :deep(.b-checkbox),
    .appearance-actions :deep(.b_btn) {
      min-height: var(--ui-control-44, 44px);
    }
  }
  // 弹窗挂在页面外层，手机布局按视口宽度判断。
  @media (max-width: 767px) {
    .appearance-picks {
      flex: 1 0 100%;
      justify-content: space-between;
    }
    .appearance-actions > .b_btn {
      flex: 1 0 100%;
    }
  }
  // 手机上价格和付款说明在上，下方留给完整画面和头像框。
  .is-mobile .member-offer {
    .identity {
      grid-template-columns: minmax(0, 1fr);
      min-height: 0;
      padding: var(--ui-space-20, 20px) var(--ui-space-18, 18px) 28%;
    }
    .identity .pass-art {
      inset: auto 0 0;
      width: 100%;
      height: auto;
      mask-image: linear-gradient(180deg, transparent, #000 38%);
    }
    .identity h2 {
      font-size: var(--ui-font-26, 26px);
    }
    .hero-meta {
      font-size: var(--ui-font-13, 13px);
    }
    .hero-buy.b_btn {
      min-height: var(--ui-control-44, 44px);
    }
    .offer-copy {
      max-width: none;
    }
    .offer-price {
      margin-block: var(--ui-space-8, 8px);
    }
    .offer-price strong {
      font-size: var(--ui-font-28, 28px);
    }
    .offer-look {
      position: absolute;
      bottom: 3%;
      left: var(--ui-space-14, 14px);
      flex-direction: row;
      gap: var(--ui-space-4, 4px);
    }
    .offer-look figcaption {
      flex-direction: column;
      align-items: flex-start;
      gap: var(--ui-space-2, 2px);
      font-size: var(--ui-font-13, 13px);
    }
    .offer-highlights {
      gap: var(--ui-space-16, 16px) var(--ui-space-10, 10px);
      padding: var(--ui-space-16, 16px) var(--ui-space-14, 14px);
    }
    .offer-highlights li {
      align-items: flex-start;
      gap: var(--ui-space-8, 8px);
    }
    .offer-highlights strong {
      font-size: var(--ui-font-14, 14px);
    }
    .reward-icon {
      width: var(--ui-layout-32, 32px);
      height: var(--ui-layout-32, 32px);
      border-radius: var(--ui-space-10, 10px);
    }
  }
  .buy-bar {
    position: fixed;
    z-index: 100;
    inset-inline: var(--ui-space-12, 12px);
    bottom: calc(var(--ui-space-12, 12px) + env(safe-area-inset-bottom, 0px));
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-10, 10px) var(--ui-space-10, 10px) var(--ui-space-18, 18px);
    border: 1px solid var(--vip-edge);
    border-radius: var(--ui-space-16, 16px);
    background: linear-gradient(100deg, var(--vip-bottom), var(--vip-top));
    box-shadow: var(--vip-shadow);
    color: var(--vip-text);
    transform: translateY(calc(100% + var(--ui-space-40, 40px)));
    visibility: hidden;
    transition:
      transform 0.24s ease,
      visibility 0.24s;

    &.is-shown {
      transform: none;
      visibility: visible;
    }
    strong {
      display: block;
      color: var(--vip-number);
      font-size: var(--ui-font-20, 20px);
      line-height: 1.25;
    }
    small {
      display: block;
      font-size: var(--ui-font-11, 11px);
      line-height: 1.5;
    }
    .hero-buy.b_btn {
      flex: none;
      min-width: var(--ui-layout-104, 104px);
      min-height: var(--ui-control-44, 44px);
    }
    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }
  // 购买条盖住的高度留在页面末尾，最后一行能完整滚出来。
  .has-buy-bar {
    padding-bottom: calc(var(--ui-space-84, 84px) + env(safe-area-inset-bottom, 0px));
  }
  @media (max-width: 340px) {
    .is-mobile .member-offer {
      .identity {
        padding-bottom: 32%;
      }
      .offer-highlights strong {
        font-size: var(--ui-font-13, 13px);
      }
      .reward-icon {
        width: var(--ui-layout-22, 22px);
        height: var(--ui-layout-22, 22px);
        background: none;
      }
    }
  }
</style>
