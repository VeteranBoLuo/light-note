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
      :class="{ 'member-layout--wide': device.isDesktop, 'is-active': center?.active, 'has-buy-bar': buyBar }"
    >
      <template v-if="center?.active">
        <BCard class="member-stage" padding="0" radius="var(--ui-space-18, 18px)">
          <ProfileBackgroundArt background-id="background_member_sail" class="stage-art" aria-hidden="true" />
          <section class="stage-who" :aria-label="t('membership.title')">
            <AvatarFramePreview
              :src="user.headPicture || icon.communityChat.defaultAvatar"
              :size="dimension(device.isMobile ? 50 : 92, 'layout')"
              :frame-id="equippedFrame"
              pause-when-offscreen
            />
            <div class="stage-copy">
              <p class="stage-kicker"
                ><SvgIcon :src="icon.growth.crown" :size="device.isMobile ? 16 : 20" aria-hidden="true" />{{
                  t('membership.title')
                }}</p
              >
              <h2 :title="name">{{ name }}</h2>
              <p v-if="memberSince" class="stage-since">{{ memberSince }}</p>
              <div class="dress">
                <BButton
                  size="small"
                  class="manage"
                  :class="{ 'has-unused': unusedDress }"
                  trailing-chevron
                  @click="openAppearance"
                  >{{ t('membership.manage') }}</BButton
                >
                <span v-if="unusedDress" class="dress-hint">{{ t('membership.dressUnused', { n: unusedDress }) }}</span>
              </div>
            </div>
          </section>
          <section
            class="gifts"
            :class="{ 'has-receipt': receipt, 'is-done': giftClaimed && !receipt }"
            :aria-label="t('membership.claimTitle')"
          >
            <GrowthClaimReceipt v-if="receipt" class="gift-receipt" :receipt="receipt" block @dismiss="clearReceipt" />
            <template v-else>
              <h2>{{ t('membership.claimTitle') }}</h2>
              <div class="gift ai-gift">
                <SvgIcon :src="icon.growth.ai" :size="device.isMobile ? 19 : 26" aria-hidden="true" />
                <div>
                  <i18n-t keypath="membership.aiReward" tag="strong" scope="global">
                    <template #amount
                      ><b>{{ dailyAmount }}</b></template
                    >
                  </i18n-t>
                  <small v-if="center.aiClaimed && !giftClaimed" class="is-claimed">
                    <SvgIcon :src="icon.organize.check" size="14" aria-hidden="true" />{{ t('membership.claimed') }}
                  </small>
                  <small v-else>{{ t(device.isMobile ? 'membership.aiHintShort' : 'membership.aiHint') }}</small>
                </div>
              </div>
              <div class="gift manor-gift">
                <SvgIcon :src="icon.growth.tenure" :size="device.isMobile ? 19 : 26" aria-hidden="true" />
                <div>
                  <strong>{{ t('membership.manorSupply') }}</strong>
                  <small v-if="manor && !manor.state.adopted">
                    {{ t('membership.adoptHint') }}
                    <RouterLink to="/knowledge-manor">
                      {{ t('membership.adopt') }}<SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true" />
                    </RouterLink>
                  </small>
                  <small v-else-if="!manor && !loadingBenefits">
                    {{ t('membership.manorUnread') }}
                    <BButton type="text" @click="loadManor">{{ t('common.retry') }}</BButton>
                  </small>
                  <small v-else-if="!manor || supplies.collectible || giftClaimed">{{
                    t('membership.dailySupply', dailySupplies)
                  }}</small>
                  <small v-else-if="supplies.remaining">{{
                    t('membership.waterRemainder', { count: supplies.water })
                  }}</small>
                  <small v-else class="is-claimed">
                    <SvgIcon :src="icon.organize.check" size="14" aria-hidden="true" />{{ t('membership.claimed') }}
                  </small>
                </div>
              </div>
            </template>
            <BButton
              v-if="claiming || !center.aiClaimed || supplies.collectible"
              type="primary"
              class="claim"
              :loading="claiming"
              :disabled="busy || loadingBenefits"
              @click="claim"
            >
              {{ t(claimsBoth ? 'membership.claimAll' : 'membership.claim') }}
            </BButton>
            <span v-else-if="giftClaimed && !receipt" class="gift-done">
              <SvgIcon :src="icon.organize.check" size="18" aria-hidden="true" />{{ t('membership.claimedAll') }}
            </span>
          </section>
        </BCard>
        <BCard class="member-wide" as="section" :padding="device.isMobile ? '16px' : '20px 26px'" aria-labelledby="member-uses-title">
          <header class="panel-heading">
            <h2 id="member-uses-title">{{ t('membership.usedTitle') }}</h2>
            <RouterLink v-if="guideTarget" class="member-link" :to="guideTarget">
              {{ t('aiGuide.heading') }} <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
            </RouterLink>
          </header>
          <ul class="uses">
            <li
              v-for="row in toolRows"
              :key="row.key"
              :class="{ exhausted: row.remaining === 0 }"
              :style="{ '--left': `${(100 * (row.remaining ?? 0)) / row.limit}%` }"
            >
              <span class="ring"><SvgIcon :src="row.icon" size="20" aria-hidden="true" /></span>
              <div>
                <strong>{{ t(row.label) }}</strong>
                <small>{{ t(row.key === 'bookmark' ? 'membership.bookmarkShared' : `membership.${row.key}Rule`) }}</small>
              </div>
              <span class="left">
                <span v-if="row.remaining === 0">{{ t('membership.exhausted') }}</span>
                <b>{{ row.remaining ?? '—' }}</b> / {{ row.limit }}
              </span>
            </li>
          </ul>
        </BCard>
        <MemberServices :key="user.id" :claimed="center.aiClaimed" @bookmark-remaining="bookmarkRemaining = $event" />
        <BCard
          as="section"
          class="member-perks"
          :padding="device.isMobile ? '16px' : '18px 28px 20px'"
          radius="var(--ui-space-18, 18px)"
          aria-labelledby="member-perks-title"
        >
          <header class="panel-heading">
            <h2 id="member-perks-title">{{ t('membership.perks') }}</h2>
            <p>{{ t('membership.morePerksComing') }}</p>
            <RouterLink class="member-link" :to="inventoryRoute('overview')">
              {{ t('membership.viewBag') }} <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
            </RouterLink>
          </header>
          <dl>
            <div v-for="perk in perks" :key="perk.label">
              <dt>{{ perk.label }}</dt>
              <i18n-t :keypath="`membership.${perk.unit}`" tag="dd" scope="global">
                <template #n
                  ><b>{{ perk.n }}</b></template
                >
              </i18n-t>
            </div>
          </dl>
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
              <p class="offer-pitch">{{ t("membership.autoPitch") }}</p>
              <p class="offer-price">
                <strong v-if="price">{{ price }}</strong>
                <span>{{ t('membership.terms') }}</span>
              </p>
              <div class="offer-actions">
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
                <BButton type="text" class="jump" @click="track('membership_details');comparison?.showBenefits()">
                  {{ t('membership.viewAll') }}
                  <SvgIcon class="jump-arrow" :src="icon.arrow_right" size="16" aria-hidden="true" />
                </BButton>
              </div>
            </div>
          </section>
          <ul class="offer-highlights" :aria-label="t('membership.highlights')">
            <li v-for="item in highlights" :key="item.title">
              <span class="reward-icon"
                ><SvgIcon :src="item.icon" :size="device.isMobile ? 19 : 24" aria-hidden="true"
              /></span>
              <div>
                <i18n-t :keypath="item.title" tag="strong" scope="global">
                  <template #n
                    ><b>{{ item.value }}</b></template
                  >
                </i18n-t>
                <small>{{ item.hint }}</small>
              </div>
            </li>
          </ul>
        </BCard>
        <MembershipShowcase :key="user.id" :personal="!!center && !preview" :avatar="user.headPicture" />
        <MembershipBenefitsComparison ref="comparison" class="member-wide" :guide="guideTarget">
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
        :alipay-wap="center.alipayWapAvailable"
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
        :alipay-wap="!desktop"
        :can-confirm="canBuy"
        @confirm="pay"
      />
    </template>
  </CommercePageShell>
</template>
<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const memberEntry = createRecentPageRead<MembershipCenterData>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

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
  import ProfileBackgroundArt from '@/components/growth/ProfileBackgroundArt.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useAiQuotaStatus } from '@/composables/useAiQuotaStatus';
  import { useGrowth } from '@/composables/useGrowth';
  import { refreshManorAttention } from '@/composables/useManorAttention';
  import { manorModel, type ManorSnapshot } from '@lightnote/shared/manor';
  import { dailySupplies, memberSupplies } from './memberSupplies';
  import type { CheckoutPaymentProvider } from '@/api/supportApi';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { parseServerTime } from '@/utils/publicResourceTime';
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
  import MemberServices from './MemberServices.vue';
  import { recordEntitlementEvent, type EntitlementEvent } from '@/api/entitlementEvents';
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
  const claiming = ref(false);
  const busy = ref(false);
  const checkout = ref(false);
  const appearance = ref(false);
  // 弹窗里勾选的装扮，保存前只影响预览。
  const wearing = reactive({ frame: false, background: false, bubble: false });
  const desktop = computed(() => !device.isMobile && !device.isMobileDevice && !device.isTablet);
  const providers = computed(
    () => center.value?.providers.filter((p) => p === 'afdian' || (p === 'alipay' && (desktop.value || center.value?.alipayWapAvailable))) ?? [],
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
  let flowId = '';
  function track(event:EntitlementEvent) {
    if(preview.value || !center.value || center.value.active || user.adminContext || !user.id)return;
    if (!globalThis.crypto?.randomUUID) return;
    flowId ||= crypto.randomUUID();
    const origin=router.currentRoute.value.query?.from;
    const source=typeof origin==='string'&&['organize','bookmark','tags','archive','store'].includes(origin)?origin:'membership';
    recordEntitlementEvent(event,{flowId,source,skuId:center.value.skuId});
  }
  function startOffer() {
    track('membership_start');
    if (preview.value) device.openAuthModal('登录', 'preview_guide', router.currentRoute.value.fullPath);
    else checkout.value = true;
  }
  const price = computed(() => (center.value ? `¥${center.value.amount.toFixed(2)}` : ''));
  // 手机上首屏的开通按钮滚出视野后，底部接上购买条；登录和不能付款时没有。
  const buyBar = computed(
    () => device.isMobile && center.value?.active === false && offerAction.value === 'membership.activate',
  );
  const comparison = ref<InstanceType<typeof MembershipBenefitsComparison>>();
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
  const memberSince = computed(() => {
    const at = center.value?.activatedAt;
    if (!at) return '';
    const date = new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(parseServerTime(at));
    return t('membership.activeSince', { date });
  });
  const toolIcons = { bookmark: icon.resource.bookmark, workshop: icon.toolbox.home, resource: icon.ai.organize };
  // 自动整理会在页面停留期间用掉次数。复用看板的刷新结果，重新读取会员信息时以新快照为准。
  const bookmarkRemaining = ref<number>();
  watch(center, () => {
    bookmarkRemaining.value = undefined;
  });
  const toolRows = computed(() =>
    (['bookmark', 'resource', 'workshop'] as const).map((key) => ({
      key,
      label: 'membership.' + key,
      limit: memberToolLimits[key],
      remaining: key === 'bookmark' ? (bookmarkRemaining.value ?? center.value?.remaining?.bookmark) : center.value?.remaining?.[key],
      icon: toolIcons[key],
    })),
  );
  // unit 是带数字的文案 key，数字单独放大。
  const perks = computed(() => [
    { n: memberStorage, unit: 'perkMb', label: t('membership.perkStorage') },
    { n: 100, unit: 'noteVersions', label: t('membership.noteHistory') },
    { n: 180, unit: 'perkDays', label: t('membership.perkTrash') },
    {
      n: `+${manorModel.dailyCastLimit({ memberActive: true }) - manorModel.RULES.dailyFree}`,
      unit: 'perkTimes',
      label: t('membership.perkFishing'),
    },
    { n: '+1', unit: 'perkTimes', label: t('growth.dailySurprise') },
    { n: 1, unit: 'perkCards', label: t('membership.perkCard') },
  ]);
  const highlights = computed(() => [
    {icon:icon.bookmarkManage.healthCheck,title:'membership.serviceHighlight',value:'',hint:t('membership.serviceHint')},
    {icon:icon.growth.ai,title:'membership.aiHighlight',value:dailyAmount.value,hint:t('membership.aiHighlightHint')},
    {
      icon: icon.growth.storage,
      title: 'membership.storageHighlight',
      value: memberStorage,
      hint: t('membership.storageHighlightHint'),
    },
    {
      icon: icon.ai.organize,
      title: 'membership.freeHighlight',
      value: Object.values(memberToolLimits).reduce((sum, limit) => sum + limit, 0),
      hint: t('membership.freeHighlightHint', memberToolLimits),
    },
  ]);
  const supplies = computed(() => memberSupplies(manor.value?.state));
  // 庄园还在读取时先按两项都能领显示，读到以后按钮文字不会再跳一次。
  const claimsBoth = computed(
    () => !center.value?.aiClaimed && (supplies.value.collectible || (!manor.value && loadingBenefits.value)),
  );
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
  // 装扮状态读到以后才计数，没读到不算没用上。
  const unusedDress = computed(() =>
    growth.value ? (Object.keys(dress) as Dress[]).filter((kind) => !isWorn(kind)).length : 0,
  );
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
  function reload() {
    return readMembership(false);
  }
  async function readMembership(entry: boolean) {
    const seq = ++generation;
    error.value = '';
    if (preview.value) return false;
    loadingBenefits.value = true;
    try {
      const key = resourceEntryKey(user);
      if (entry) center.value = memberEntry.peek(key) ?? null;
      const data = await memberEntry.read(key, getMembershipCenter, !entry);
      if (seq !== generation) return false;
      center.value = data;
      if(!flowId) track('membership_view');
    } catch {
      if (seq === generation) {
        if (entry) center.value = null;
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
      flowId = '';
      loadingBenefits.value = false;
      center.value = null;
      manor.value = null;
      checkout.value = false;
      appearance.value = false;
      if (!preview.value) void reloadGrowth();
      void readMembership(true);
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
  // 只有一个领取入口：还没到账的都一起领，已到账的跳过。
  async function claim() {
    if (busy.value || loadingBenefits.value || !center.value?.active || user.adminContext) return;
    const owner = user.id;
    const current = () => user.id === owner && !user.adminContext;
    busy.value = true;
    claiming.value = true;
    const day = center.value.dayKey;
    const received: ClaimRewardItem[] = [];
    let pendingWater = 0;
    let failed = false;
    try {
      if (!center.value.aiClaimed) {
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
      if (manor.value && supplies.value.collectible) {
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
      claiming.value = false;
      busy.value = false;
    }
    if (!current() || !center.value?.active || center.value.dayKey !== day) return;
    if (!received.length && !failed) {
      clearReceipt();
      return;
    }
    const summary = !failed ? 'received' : received.length ? 'partiallyReceived' : 'unconfirmed';
    showReceipt({
      single: true,
      sources: '',
      summary: t('membership.' + summary),
      rewards: received,
      warning: failed ? t('membership.claimFailed') : undefined,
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
          progress.value?.start(c.skuId, c.catalogVersion, flowId || undefined, provider);
      },
    );
  }
  async function saveAppearance() {
    const c = center.value;
    if (!c?.active || busy.value || loadingBenefits.value || user.adminContext) return;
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
    min-height: var(--ui-control-36, 36px);
    margin-block: calc(-1 * var(--ui-space-6, 6px));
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
    margin-bottom: var(--ui-space-18, 18px);
  }
  .membership-page :deep(.commerce-page__content) {
    /* ui-density-fixed: 会员中心版心随视口收窄，宽松档也不放大双区布局。 */
    max-width: 1120px;
    padding-top: var(--ui-space-21, 21px);
  }
  .member-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-14, 14px);
  }
  .member-layout--wide {
    grid-template-columns: minmax(0, 1.48fr) minmax(0, 1fr);
    gap: var(--ui-space-18, 18px);
  }
  .member-layout.is-active {
    overflow-anchor: none;
    row-gap: var(--ui-space-16, 16px);
  }
  @media (min-width: 1024px) {
    .member-layout.is-active {
      grid-template-columns: minmax(0, 1.22fr) minmax(0, 1fr);
    }
  }
  /* 服务概览和执行记录的高度不同，首屏等待期间不让常享权益抢占它们的位置。 */
  .auto-check[aria-busy='true'] + .member-perks {
    display: none;
  }
  .member-pass,
  .member-stage,
  .member-perks,
  .member-wide {
    grid-column: 1 / -1;
  }
  .hero-meta {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
  }
  .hero-buy.b_btn,
  .claim.b_btn {
    min-height: var(--ui-control-40, 40px);
    padding-inline: var(--ui-space-22, 22px);
    gap: var(--ui-space-6, 6px);
    background: #f2d9a9;
    color: #371f22;
    border: 1px solid #f6d9a7;
    font-weight: 600;
  }
  .hero-buy.b_btn:hover:not(:disabled),
  .claim.b_btn:hover:not(:disabled) {
    background: #fde9be;
  }
  .hero-buy:focus-visible,
  .claim:focus-visible {
    outline: 2px solid #f6d9a7;
    outline-offset: 2px;
  }
  .membership-page {
    --pass-gold: #885429;
    --highlight-title: #57394b;
    --highlight-hint: #645e6e;
    --pass-border: #ecddc9;
    --pass-paper: linear-gradient(115deg, #fff9f0, #fffdfb);
    --pass-gold-bg: #fae8c9;
    --pass-ring: #d29a4a;
    // 对比表会员列、常享权益和手机购买条共用的深色会员配色。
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
    --highlight-title: #ffe2bd;
    --highlight-hint: #c7c1cc;
    --pass-border: #614750;
    --pass-paper: linear-gradient(115deg, #3b3036, #302932);
    --pass-gold-bg: #4a3a35;
    --pass-ring: #e6b878;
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
    min-height: var(--ui-layout-224, 224px);
    display: grid;
    box-sizing: border-box;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--ui-space-16, 16px) var(--ui-space-24, 24px);
    padding: var(--ui-space-21, 21px) var(--ui-space-36, 36px);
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
    h2 {
      margin: 0;
      font:
        700 var(--ui-font-32, 32px)/1.2 'Songti SC',
        'Noto Serif SC',
        Georgia,
        serif;
    }
  }
  // 已开通：整幅画面做底，今日福利停在画里的水面上，两种主题用同一套深色。
  .member-stage {
    --b-card-border-color: var(--vip-edge);
    --b-card-background: #27162f;
    --b-card-shadow: none;
    --stage-image: var(--ui-layout-228, 228px);
    position: relative;
    isolation: isolate;
    overflow: hidden;
    color: #fff9eb;

    // 画面下缘融进底色，福利条两侧不露出图片边界。
    &::after {
      position: absolute;
      z-index: -1;
      inset: calc(var(--stage-image) - var(--ui-layout-50, 50px)) 0 auto;
      height: var(--ui-layout-60, 60px);
      background: linear-gradient(transparent, #27162f);
      content: '';
    }
    .stage-art {
      --sail-position: right center;
      position: absolute;
      z-index: -1;
      inset: 0 0 auto auto;
      width: auto;
      height: var(--stage-image);
      max-width: none;
      aspect-ratio: 3;
      mask-image: linear-gradient(90deg, transparent, #000 42%);
    }
  }
  .stage-who {
    display: flex;
    align-items: center;
    gap: var(--ui-space-26, 26px);
    box-sizing: border-box;
    min-height: var(--ui-layout-200, 200px);
    padding: var(--ui-space-14, 14px) var(--ui-space-36, 36px) var(--ui-space-14, 14px) var(--ui-space-30, 30px);
  }
  .stage-copy {
    min-width: 0;
    max-width: var(--ui-layout-470, 470px);

    h2 {
      overflow: hidden;
      margin: var(--ui-space-3, 3px) 0 0;
      color: #fff4e1;
      font:
        700 var(--ui-font-31, 31px)/1.25 'Songti SC',
        'Noto Serif SC',
        Georgia,
        serif;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
  .stage-kicker {
    display: flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    margin: 0;
    color: #ffe2ac;
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
    line-height: 1.5;

    > :first-child {
      flex: none;
    }
  }
  .stage-since {
    margin: var(--ui-space-4, 4px) 0 0;
    color: #e9d3c4;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    text-shadow: 0 1px 4px #240d22;
  }
  .dress {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-10, 10px);
    color: #f1d8b3;
    font-size: var(--ui-font-13, 13px);
    text-shadow: 0 1px 4px #240d22;

    .manage.b_btn {
      position: relative;
      min-height: var(--ui-control-32, 32px);
      border: 1px solid #f6daaf66;
      background: #402b42db;
      color: #fff3da;

      &:hover {
        background: #563b52;
      }
    }
  }
  .gifts {
    --gift-pad: var(--ui-space-26, 26px);
    // 福利条始终是深色，回执里的状态色也换成深色底能看清的一组。
    --success-color: #b9e3c4;
    --warning-color: #ffd08a;
    --desc-color: #d9c3bd;
    --claim-chip-bg: #1f1129;
    --claim-chip-border: rgb(255 224 170 / 30%);
    --claim-chip-text: #ffe9c6;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) minmax(0, 1.1fr) auto;
    align-items: center;
    gap: 0 var(--gift-pad);
    box-sizing: border-box;
    min-height: var(--ui-layout-76, 76px);
    margin: 0 var(--ui-space-16, 16px) var(--ui-space-16, 16px);
    padding: var(--ui-space-12, 12px) var(--ui-space-18, 18px) var(--ui-space-12, 12px) var(--ui-space-24, 24px);
    border: 1px solid #a98457;
    border-radius: var(--ui-space-14, 14px);
    background: linear-gradient(100deg, #3b2445, #2a1733 60%, #34203d);
    box-shadow: 0 10px 24px rgb(20 6 26 / 34%);

    h2 {
      margin: 0;
      color: #ffe2ac;
      font-size: var(--ui-font-17, 17px);
      line-height: 1.4;
      white-space: nowrap;
    }
    .claim.b_btn {
      min-width: var(--ui-layout-116, 116px);
      font-size: var(--ui-font-15, 15px);

      &:disabled {
        background: #f2d9a9;
        color: #371f22;
        opacity: 0.6;
      }
    }
  }
  .gift {
    display: flex;
    align-items: center;
    gap: var(--ui-space-13, 13px);
    min-width: 0;
    padding-inline-start: var(--gift-pad);
    border-inline-start: 1px solid rgb(255 224 170 / 18%);

    > :first-child {
      flex: none;
      color: #ffdc97;
    }
    > div {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    strong {
      display: block;
      color: #fff4e1;
      font-size: var(--ui-font-16, 16px);
      line-height: 1.45;
    }
    b {
      color: #ffdc97;
      font-size: var(--ui-font-20, 20px);
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
    }
    small {
      display: block;
      color: #d9c3bd;
      font-size: var(--ui-font-13, 13px);
      line-height: 1.55;
    }
    .is-claimed {
      display: flex;
      align-items: center;
      gap: var(--ui-space-5, 5px);
      color: var(--success-color);
    }
    // 行内操作只放大可点范围，不撑高福利条。
    a,
    .b_btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: var(--ui-space-3, 3px);
      height: auto;
      min-height: 0;
      padding: 0;
      background: none;
      color: #ffdc97;
      font-size: inherit;
      font-weight: 600;
      line-height: inherit;
      text-decoration: none;
      white-space: nowrap;

      &::after {
        position: absolute;
        inset: calc(-1 * var(--ui-space-12, 12px)) calc(-1 * var(--ui-space-6, 6px));
        content: '';
      }
      &:hover {
        color: #fff4e1;
      }
    }
  }
  .gift-done {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    padding-inline-end: var(--ui-space-8, 8px);
    color: #ffdc97;
    font-weight: 600;
    white-space: nowrap;
  }
  .gifts.has-receipt {
    display: flex;

    // 桌面把到账明细排在标题同一行，福利条高度不变。
    .gift-receipt {
      flex: 1;
      grid-template-columns: auto auto minmax(0, 1fr) auto;
      align-items: center;
      column-gap: var(--ui-space-10, 10px);

      :deep(.claim-receipt__icon) {
        margin: 0;
      }
      :deep(.claim-receipt__summary) {
        font-size: var(--ui-font-16, 16px);
      }
      :deep(.claim-receipt__rewards) {
        grid-area: 1 / 3;
        margin-inline-start: var(--ui-space-10, 10px);
      }
      :deep(.claim-receipt__close) {
        grid-area: 1 / 4;
        margin-block: 0;
        color: #d9c3bd;
      }
      :deep(.claim-receipt__reward .reward-icon) {
        color: inherit;
      }
    }
  }
  // 未开通时沿用会员卡，主视觉换成价格、装扮和四项核心权益。
  .member-offer {
    .identity h2 {
      color: #fff4e1;
      font-size: var(--ui-font-34, 34px);
      letter-spacing: 0.04em;
    }
    .hero-meta {
      color: #f1d8b3;
      line-height: 1.6;
    }
  }
  .offer-pitch{margin:var(--ui-space-8,8px) 0 0;font-size:var(--ui-font-14,14px);line-height:1.6}
  @media(min-width:1024px){.member-layout .uses{grid-template-columns:repeat(3,minmax(0,1fr))}}
  .offer-price {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
    margin: var(--ui-space-10, 10px) 0 var(--ui-space-17, 17px);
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
  .offer-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-4, 4px) var(--ui-space-22, 22px);
  }
  .jump.b_btn {
    min-height: var(--ui-control-44, 44px);
    gap: var(--ui-space-6, 6px);
    padding: 0;
    color: #ffebca;
    font-size: var(--ui-font-14, 14px);
    font-weight: 500;
    &:hover,
    &:focus-visible {
      color: #fff;
      background: transparent;
    }
    &:focus-visible {
      outline: 2px solid #f6d9a7;
      outline-offset: 2px;
    }
  }
  .jump-arrow {
    transform: rotate(90deg);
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
    grid-template-columns: 1fr 1.04fr 1fr 1.14fr;
    margin: 0;
    padding: var(--ui-space-18, 18px) var(--ui-space-30, 30px);
    list-style: none;

    li {
      display: flex;
      align-items: center;
      gap: var(--ui-space-13, 13px);
      min-width: 0;
      & + li {
        padding-left: var(--ui-space-26, 26px);
        border-left: 1px solid var(--pass-border);
      }
    }
    div {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    strong {
      display: block;
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
      line-height: 1.35;
      color: var(--highlight-title);
    }
    b {
      font-size: var(--ui-font-23, 23px);
      margin-inline-end: var(--ui-space-4, 4px);
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.015em;
      line-height: 1.2;
    }
    small {
      display: block;
      color: var(--highlight-hint);
      margin-top: var(--ui-space-3, 3px);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.4;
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
      text-shadow: 0 1px 4px #240d22;
      max-width: var(--ui-layout-236, 236px);
    }
    .offer-highlights {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      row-gap: var(--ui-space-16, 16px);
      li:nth-child(odd) {
        padding-left: 0;
        border: 0;
      }
    }
  }
  .panel-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);

    h2 {
      margin: 0;
      font-size: var(--ui-font-18, 18px);
      line-height: 1.4;
    }
  }
  .reward-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    border-radius: var(--ui-space-14, 14px);
    color: var(--pass-gold);
    background: var(--pass-gold-bg);
  }
  .uses {
    display: grid;
    gap: var(--ui-space-22, 22px);
    margin: var(--ui-space-21, 21px) 0 0;
    padding: 0;
    list-style: none;

    li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--ui-space-14, 14px);
    }
    strong,
    small {
      display: block;
      line-height: 1.5;
    }
    strong {
      font-size: var(--ui-font-15, 15px);
    }
    small {
      color: var(--sub-text-color);
      font-size: var(--ui-font-12, 12px);
    }
  }
  // 图标外的一圈是今天还剩的比例。
  .ring {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--ui-layout-46, 46px);
    height: var(--ui-layout-46, 46px);
    color: var(--pass-gold);

    &::before {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      background: conic-gradient(var(--pass-ring) var(--left), var(--pass-gold-bg) 0);
      /* ui-density-fixed: 圆环线宽不随界面密度变化 */
      -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3.5px));
      mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3.5px));
      content: '';
    }
  }
  .left {
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;

    span {
      margin-inline-end: var(--ui-space-6, 6px);
    }
    b {
      color: var(--text-color);
      font-size: var(--ui-font-24, 24px);
      line-height: 1.2;
    }
  }
  .exhausted .ring,
  .exhausted .left b {
    color: var(--sub-text-color);
  }
  // 和未开通页对比表的会员列同一套深色金字。
  .member-perks {
    --b-card-border-color: var(--vip-edge);
    --b-card-background: linear-gradient(100deg, var(--vip-top), var(--vip-bottom) 88%);
    --b-card-shadow: none;
    color: var(--vip-text);

    .panel-heading {
      flex-wrap: wrap;
      justify-content: flex-start;
      gap: var(--ui-space-4, 4px) var(--ui-space-14, 14px);
    }
    h2 {
      color: #ffe2ac;
    }
    p {
      margin: 0;
      color: #cbb9c9;
      font-size: var(--ui-font-12, 12px);
      line-height: 1.6;
    }
    .member-link {
      margin-inline-start: auto;
      color: #ffe2ac;

      &:hover,
      &:focus-visible {
        color: #fff4e1;
      }
    }
    dl {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      margin: var(--ui-space-14, 14px) 0 0;

      > div {
        display: flex;
        flex-direction: column-reverse;
        justify-content: flex-end;
        min-width: 0;
        padding-inline: var(--ui-space-20, 20px) var(--ui-space-12, 12px);
        border-inline-start: 1px solid var(--vip-line);
      }
      > :first-child {
        padding-inline-start: 0;
        border: 0;
      }
    }
    dt,
    dd {
      margin: 0;
      font-size: var(--ui-font-13, 13px);
      line-height: 1.55;
    }
    dt {
      margin-top: var(--ui-space-3, 3px);
      text-wrap: balance;
    }
    dd {
      white-space: nowrap;
    }
    b {
      color: var(--vip-number);
      font-size: var(--ui-font-27, 27px);
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.01em;
      line-height: 1.25;
    }
  }
  .table-price {
    display: block;
    margin-top: var(--ui-space-7, 7px);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }
  @media (max-width: 1023px) {
    // 窄窗口里这句话会压到山和月亮，只留按钮角上的小圆点。
    .dress-hint {
      display: none;
    }
    .has-unused::after {
      position: absolute;
      top: calc(-1 * var(--ui-space-4, 4px));
      right: calc(-1 * var(--ui-space-4, 4px));
      width: var(--ui-space-9, 9px);
      height: var(--ui-space-9, 9px);
      box-sizing: border-box;
      border: 2px solid #27162f;
      border-radius: 50%;
      background: #ffc85e;
      content: '';
    }
    .gifts {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr) auto;
      row-gap: var(--ui-space-10, 10px);

      h2 {
        grid-column: 1 / -1;
      }
      .ai-gift {
        padding: 0;
        border: 0;
      }
    }
    .member-perks dl {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      row-gap: var(--ui-space-18, 18px);

      > :nth-child(3n + 1) {
        padding-inline-start: 0;
        border: 0;
      }
    }
  }
  .is-mobile {
    &.membership-page :deep(.commerce-page__content) {
      padding-top: var(--ui-space-12, 12px);
    }
    .member-layout {
      gap: var(--ui-space-12, 12px);
    }
    .member-link {
      min-height: var(--ui-control-44, 44px);
      margin-block: calc(-1 * var(--ui-space-10, 10px));
    }
    .uses {
      gap: var(--ui-space-14, 14px);
      margin-top: var(--ui-space-16, 16px);
    }
    .member-stage {
      --stage-image: var(--ui-layout-164, 164px);

      .stage-art {
        right: calc(-1 * var(--ui-space-24, 24px));
        mask-image: linear-gradient(90deg, transparent 22%, #000 66%);
      }
      .stage-art :deep(.profile-background-art__boat) {
        left: 73%;
        width: 13%;
      }
    }
    .stage-who {
      gap: var(--ui-space-14, 14px);
      min-height: var(--ui-layout-152, 152px);
      padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px) var(--ui-space-12, 12px) var(--ui-space-10, 10px);
    }
    // 文字停在月亮左边，长标题自己换行。
    .stage-copy > :not(.dress) {
      max-width: var(--ui-layout-150, 150px);
    }
    .stage-copy h2 {
      font-size: var(--ui-font-22, 22px);
    }
    .stage-kicker {
      gap: var(--ui-space-5, 5px);
      font-size: var(--ui-font-13, 13px);
    }
    .stage-since {
      margin-top: var(--ui-space-3, 3px);
      font-size: var(--ui-font-12, 12px);
    }
    .dress {
      margin-top: var(--ui-space-7, 7px);
      .manage.b_btn::before {
        position: absolute;
        inset: calc(-1 * var(--ui-space-6, 6px)) 0;
        content: '';
      }
    }
    .gifts {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--ui-space-9, 9px) var(--ui-space-8, 8px);
      min-height: 0;
      margin: 0 var(--ui-space-10, 10px) var(--ui-space-10, 10px);
      padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px) var(--ui-space-14, 14px);
      h2 {
        grid-column: 1;
        grid-row: 1;
        font-size: var(--ui-font-16, 16px);
        white-space: normal;
      }
      .claim.b_btn {
        grid-area: 1 / 2;
        min-width: var(--ui-layout-104, 104px);
        min-height: var(--ui-control-44, 44px);
        font-size: var(--ui-font-14, 14px);
      }
    }
    .gift {
      grid-column: 1/-1;
      gap: var(--ui-space-9, 9px);
      padding: 0;
      border: 0;
      > div:last-child {
        display: flex;
        flex: 1;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: var(--ui-space-3, 3px) var(--ui-space-6, 6px);
      }
      strong {
        font-size: var(--ui-font-14, 14px);
      }
      b {
        font-size: var(--ui-font-17, 17px);
      }
      small {
        font-size: var(--ui-font-12, 12px);
      }
    }
    // 领完后收成一行，把位置让给下面的内容。
    .gifts.is-done {
      padding-block: var(--ui-space-11, 11px);
      .gift {
        display: none;
      }
    }
    .gifts.has-receipt {
      flex-direction: column;
      align-items: stretch;

      .gift-receipt {
        flex: none;
        grid-template-columns: auto minmax(0, 1fr) auto;

        :deep(.claim-receipt__rewards) {
          grid-area: auto / 1 / auto / -1;
          display: grid;
          grid-template-columns: repeat(2, max-content);
          margin: 0;
        }
        :deep(.claim-receipt__close) {
          grid-area: 1 / 3;
          margin-block: calc(-1 * var(--ui-space-12, 12px));
        }
      }
    }
    .member-perks {
      p {
        order: 3;
        flex-basis: 100%;
        font-size: var(--ui-font-12, 12px);
      }
      dl > div {
        padding-inline: var(--ui-space-12, 12px) var(--ui-space-6, 6px);
      }
      dl > :nth-child(3n + 1) {
        padding-inline-start: 0;
      }
      dt {
        font-size: var(--ui-font-12, 12px);
      }
      b {
        font-size: var(--ui-font-22, 22px);
      }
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
      gap: var(--ui-space-10, 10px);
      min-height: 0;
      padding: var(--ui-space-18, 18px) var(--ui-space-18, 18px) 26%;
      text-shadow: 0 1px 4px #240d22;
    }
    .identity .pass-art {
      inset: auto 0 0;
      width: 100%;
      height: auto;
      mask-image: linear-gradient(180deg, transparent, #000 38%);
    }
    .identity .pass-art :deep(.profile-background-art__boat) {
      left: 65%;
      width: 14%;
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
      margin-block: var(--ui-space-8, 8px) var(--ui-space-9, 9px);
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
    .offer-actions {
      column-gap: var(--ui-space-19, 19px);
    }
    .jump.b_btn {
      font-size: var(--ui-font-13, 13px);
      gap: var(--ui-space-3, 3px);
    }
    .offer-highlights {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
      gap: var(--ui-space-13, 13px) var(--ui-space-6, 6px);
      padding: var(--ui-space-14, 14px) var(--ui-space-12, 12px);
      li {
        gap: var(--ui-space-8, 8px);
      }
      li + li {
        padding-left: 0;
        border: 0;
      }
      strong {
        font-size: var(--ui-font-13, 13px);
      }
      b {
        font-size: var(--ui-font-18, 18px);
        margin-inline-end: var(--ui-space-3, 3px);
      }
      small {
        font-size: var(--ui-font-12, 12px);
        line-height: 1.45;
        margin-top: var(--ui-space-2, 2px);
        letter-spacing: -0.01em;
      }
    }
    .reward-icon {
      width: var(--ui-layout-30, 30px);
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
  @media (max-width: 379px) {
    .is-mobile .member-stage .stage-art {
      right: calc(-1 * var(--ui-layout-58, 58px));
    }
    .is-mobile .stage-copy > :not(.dress) {
      max-width: var(--ui-layout-128, 128px);
    }
  }
  @media (max-width: 370px) {
    .is-mobile .gift > div:last-child {
      display: block;
    }
    .is-mobile .member-offer {
      .identity {
        padding-bottom: 30%;
      }
      .offer-actions {
        column-gap: var(--ui-space-12, 12px);
      }
      .hero-buy.b_btn {
        padding-inline: var(--ui-space-15, 15px);
      }
      .offer-highlights {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.16fr);
        gap: var(--ui-space-11, 11px) var(--ui-space-6, 6px);
        padding: var(--ui-space-13, 13px) var(--ui-space-11, 11px);
        b {
          font-size: var(--ui-font-17, 17px);
        }
      }
      .reward-icon {
        display: none;
      }
    }
  }
  @media (max-width: 374px) {
    .is-mobile .member-perks dl {
      grid-template-columns: repeat(2, minmax(0, 1fr));

      > :nth-child(n) {
        padding-inline-start: var(--ui-space-12, 12px);
        border-inline-start: 1px solid var(--vip-line);
      }
      > :nth-child(2n + 1) {
        padding-inline-start: 0;
        border: 0;
      }
    }
  }
</style>
