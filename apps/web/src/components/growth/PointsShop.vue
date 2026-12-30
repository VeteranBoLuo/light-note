<template>
  <div ref="shopRoot" class="ps" :class="{ 'is-mobile': bookmark.isMobile }">
    <div v-if="!shop && (shopLoading || !shopError)" class="ps-state"><BLoading delayed inline loading /></div>
    <div v-else-if="shopError && !shop" class="ps-state ps-state--error">
      <span>{{ t('growth.shopLoadFailed') }}</span>
      <BButton size="small" @click="loadShop">{{ t('common.retry') }}</BButton>
    </div>
    <template v-else>
      <div v-if="!embedded" class="ps-head">
        <h2>{{ t('growth.shopTitle') }}</h2>
        <BTabs v-if="shelves.length > 1" v-model:active-tab="shelf" class="ps-shelves" variant="pill" :options="shelves" />
        <RouterLink v-if="!bookmark.isMobile" class="ps-store-bridge__action" :title="t('growth.shopStoreDescription')" :to="storeDestination">
          {{ t('growth.shopStoreAction') }}
          <SvgIcon :src="icon.arrow_right" size="16" aria-hidden="true" />
        </RouterLink>
      </div>

      <nav v-if="hasShortcuts" ref="shortcuts" tabindex="-1" class="ps-shortcuts" :aria-label="t('growth.mobileGrowth.catalog')">
        <BButton v-for="entry in shelves" :key="entry.key" type="text" @click="scrollToShelf(entry.key)">
          <img v-if="entry.key === 'items'" src="@/assets/growth/parcel.svg" alt="" />
          <img v-else-if="entry.key === 'background'" class="ps-shortcuts__background" :src="profileBackground('background_mountains')?.thumbnail" alt="" />
          <img v-else :src="AVATAR_FRAME_ARTWORK.moonstone.src" alt="" />
          {{ entry.key === 'frame' ? t('growth.shopFramesShort') : entry.label }}
        </BButton>
      </nav>
      <section v-if="embedded && featured.length" class="ps-popular">
        <header class="ps-mobile-heading">
          <h2>{{ t('growth.mobileGrowth.popular') }}</h2>
          <BButton type="text" trailing-chevron @click="scrollToItem(consumables[0].id)">
            {{ t('growth.mobileGrowth.catalog') }}
          </BButton>
        </header>
        <div class="ps-popular__items">
          <BButton
            v-for="item in featured"
            :key="item.id"
            class="ps-shortcut"
            :class="{ 'ps-shortcut--card': item.effect === 'makeup_card' }"
            @click="scrollToItem(item.id)"
          >
            <img v-if="item.effect === 'makeup_card'" src="@/assets/growth/checkcard.svg" alt="" />
            <img v-else-if="itemAsset(item) === 'ai'" src="@/assets/growth/power.svg" alt="" />
            <img v-else src="@/assets/growth/storage.svg" alt="" />
            <strong>{{ itemName(item) }}</strong>
            <span class="ps-cost"><img src="@/assets/growth/coin.svg" alt="" />{{ t('growth.shopCost', { n: formatPoints(item.cost) }) }}</span>
          </BButton>
        </div>
      </section>
      <div v-if="embedded || bookmark.isMobile" class="ps-store-bridge">
        <span class="ps-store-bridge__icon" aria-hidden="true"><SvgIcon :src="icon.support.store" size="19" /></span>
        <div class="ps-store-bridge__copy">
          <strong>{{ t('growth.shopStoreTitle') }}</strong>
          <span>{{ t('growth.shopStoreDescription') }}</span>
        </div>
        <RouterLink class="ps-store-bridge__action" :to="storeDestination">
          {{ t('growth.shopStoreAction') }}
          <SvgIcon :src="icon.arrow_right" size="16" aria-hidden="true" />
        </RouterLink>
      </div>
      <div v-if="shop?.isVisitor" class="ps-visitor">{{ t('growth.shopVisitorTip') }}</div>
      <div v-else-if="shop && !shop.purchaseEnabled" class="ps-visitor">{{ t('growth.shopMaintenance') }}</div>

      <div v-if="!embedded || showGoalPanel" class="ps-summary" :class="{ 'ps-summary--solo': !showGoalPanel, 'ps-summary--background': !embedded && shelf === 'background' }">
        <div v-if="!embedded" class="ps-balance">
          <span><img src="@/assets/growth/coin.svg" alt="" />{{ t('growth.mobileGrowth.balance') }}</span>
          <strong>{{ formatPoints(shop?.points) }}</strong>
        </div>
        <PointsGoal
          ref="goalPanel"
          :key="`${user.id}:${user.adminContext?.id || ''}`"
          v-if="showGoalPanel"
          :read-only="readOnly"
          :refresh-key="goalRefreshKey"
          :catalog="goalCatalog"
          :balance="shop?.points"
          :level="shop?.level"
          :purchase-enabled="shop?.purchaseEnabled"
          :mobile="bookmark.isMobile"
          @redeem="scrollToGoalItem"
        />
      </div>

      <section v-if="embedded && featuredBackgrounds.length" class="ps-backgrounds">
        <header class="ps-mobile-heading">
          <h2>{{ t('profileBackgrounds.title') }}</h2>
          <BButton type="text" trailing-chevron @click="scrollToItem(featuredBackgrounds[0].id)">
            {{ t('growth.mobileGrowth.backgrounds') }}
          </BButton>
        </header>
        <div class="ps-popular__items">
          <BButton v-for="item in featuredBackgrounds" :key="item.id" class="ps-thumbnail" type="text"
            @click="backgroundPanel?.preview(item)">
            <img :src="profileBackground(item.id)?.thumbnail" alt="" />
            <span class="ps-caption">
              <strong>{{ t('profileBackgrounds.' + item.id) }}</strong>
              <span v-if="item.owned">{{ t(item.equipped ? 'profileBackgrounds.using' : 'profileBackgrounds.owned') }}</span>
              <span v-else class="ps-cost"><img src="@/assets/growth/coin.svg" alt="" />{{ t('growth.shopCost', { n: formatPoints(item.cost) }) }}</span>
            </span>
          </BButton>
        </div>
      </section>
      <!-- 实用道具 -->
      <div v-if="consumables.length && (embedded || shelf === 'items')" class="ps-shelf" data-shop-shelf="items" tabindex="-1">
        <ShopShelfTitle v-if="embedded || shelves.length === 1" :title="t('growth.shopSectionConsumable')"
          :can-return="hasShortcuts" @return="returnToCategories" />
      <div v-for="group in productGroups" :key="group.key" class="ps-grid" :class="{ 'ps-product-group': group.label }">
        <div v-if="group.label" class="ps-group-label" :class="'ps-group-label--' + group.key">
          <img :src="itemArt(group.items[0])" alt="" />
          <strong>{{ group.label }}</strong>
        </div>
        <div
          v-for="it in group.items"
          :key="it.id"
          class="ps-item ps-consumable-item"
          :class="{ 'is-card': it.effect === 'makeup_card' }"
          :data-shop-item-id="it.id"
          tabindex="-1"
        >
          <div v-if="!group.label" class="ps-item-icon">
            <img v-if="itemArt(it)" :src="itemArt(it)" alt="" />
            <SvgIcon v-else :src="itemIcon(it.id)" size="27" />
          </div>
          <div class="ps-item-body">
            <div class="ps-item-name">
              {{ itemName(it) }}
              <small v-if="it.effect === 'makeup_card'">{{ t('growth.shopCardInventory', { n: shop?.protectCards || 0 }) }}</small>
              <small v-if="it.purchaseCosts?.length" class="tier-count">
                <span class="tier-dots" aria-hidden="true">
                  <i v-for="(_, i) in it.purchaseCosts" :key="i" :class="{ filled: i < (it.purchaseCount || 0) }"></i>
                </span>
                {{ t('growth.guide.owned', { n: it.purchaseCount || 0, total: it.purchaseCosts.length }) }}
              </small>
            </div>
            <div class="ps-item-desc">{{ consumableDescription(it) }}</div>
            <div v-for="(cost, index) in it.purchaseCosts?.slice((it.purchaseCount || 0) + 1)" :key="index" class="ps-item-desc">
              {{ t('growth.shopNextTier', { step: (it.purchaseCount || 0) + index + 2, price: formatPoints(cost) }) }}
            </div>
          </div>
          <div class="ps-item-foot">
            <span v-if="it.cost != null" class="ps-item-cost" :aria-current="it.purchaseCosts && !isLimitReached(it) ? 'step' : undefined">
              <img src="@/assets/growth/coin.svg" alt="" />
              {{ formatPoints(it.cost) }}
              <small>{{ t('growth.points') }}</small>
              <small v-if="it.purchaseCosts">{{ t('growth.shopRedemptionStep', { n: (it.purchaseCount || 0) + 1 }) }}</small>
            </span>
            <small v-else-if="it.purchaseCosts && isLimitReached(it)">
              {{ t('growth.shopRedemptionGranted', { gb: (it.purchaseCount || 0) * Number(it.storageMb || 0) / 1024 }) }}
            </small>
            <BButton
              :type="canBuyNow(it) || buyingId === it.id ? 'primary' : 'text'"
              :disabled="!canBuyNow(it) || !!buyingId"
              :loading="buyingId === it.id"
              :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
              @click="askBuy(it)"
            >
              <SvgIcon v-if="isLimitReached(it)" :src="icon.filterPanel.check" size="14" />
              {{ consumableBtn(it) }}
            </BButton>
          </div>
          <InlineReceipt v-if="purchaseResult?.id === it.id" v-model="purchaseResult" class="ps-receipt" />
        </div>
      </div>

      </div>
      <!-- 个人背景与头像框装扮 -->
      <ProfileBackgroundShop v-if="embedded || shelf === 'background'" ref="backgroundPanel" data-shop-shelf="background"
        :current-goal="goalPanel?.currentGoal" :available-goals="goalPanel?.availableGoals" :set-goal="goalPanel?.setItemGoal"
        tabindex="-1" :read-only="readOnly" :scroll-target="scrollTarget" @purchased="goalRefreshKey++">
        <template v-if="hasShortcuts" #heading>
          <ShopShelfTitle :title="t('profileBackgrounds.title')"
            :can-return="hasShortcuts" @return="returnToCategories" />
        </template>
      </ProfileBackgroundShop>

      <div v-if="frames.length && (embedded || shelf === 'frame')" class="ps-shelf" data-shop-shelf="frame" tabindex="-1">
      <div class="ps-frame-toolbar">
        <ShopShelfTitle :title="t('growth.shopSectionFrame')"
          :can-return="hasShortcuts" @return="returnToCategories" />
        <BTabs
          v-model:active-tab="activeFrameFilter"
          class="ps-frame-filters"
          variant="pill"
          :options="frameFilterOptions"
        />
      </div>
      <InlineReceipt v-if="frameResult && !visibleFrames.some(item => item.id === frameResult?.id)" v-model="frameResult" />
      <div v-if="frames.length" class="ps-grid ps-frame-grid">
        <div
          v-for="it in visibleFrames"
          :key="it.id"
          class="ps-item ps-frame-item"
          :class="{ 'is-equipped': it.equipped }"
          :data-shop-item-id="it.id"
          tabindex="-1"
        >
          <AvatarFramePreview
            class="ps-frame-preview"
            :frame-id="it.id"
            :src="avatarSrc"
            :size="dimension(64, 'layout')"
            pause-when-offscreen
          />
          <div class="ps-item-body">
            <div class="ps-item-name">
              {{ itemName(it) }}
              <span v-if="frameVariant(it.id)" class="ps-frame-style">{{ frameStyleName(it.id) }}</span>
              <span v-if="it.rarity" class="ps-frame-rarity" :class="`ps-frame-rarity--${it.rarity}`">{{
                frameRarityName(it.rarity)
              }}</span>
              <span v-if="isAchievementFrame(it)" class="ps-frame-source">{{ t('growth.frameAchievementOnly') }}</span>
              <span v-if="it.equipped" class="ps-tag-equipped">{{ t('growth.shopEquipped') }}</span>
            </div>
            <div class="ps-item-desc">{{ itemDesc(it) }}</div>
            <div v-if="isAchievementFrame(it)" class="ps-achievement-requirement">
              <SvgIcon :src="icon.growth.reward" size="13" />
              {{ t('growth.frameAchievementRequirement', { condition: achievementRequirement(it) }) }}
            </div>
          </div>
          <InlineReceipt v-if="frameResult?.id === it.id" v-model="frameResult" />
          <div class="ps-item-foot">
            <span v-if="!it.owned && isAchievementFrame(it)" class="ps-achievement-progress">
              <SvgIcon :src="icon.growth.reward" size="13" /> {{ achievementProgress(it) }}
            </span>
            <span v-else-if="isAchievementFrame(it)" class="ps-item-cost ps-item-cost--owned">
              {{ t('growth.shopOwned') }}
            </span>
            <span v-else class="ps-purchase-meta">
              <span class="ps-item-cost"
                ><SvgIcon :src="icon.growth.coin" size="13" /> {{ formatPoints(it.cost) }}</span
              >
              <span v-if="it.owned" class="ps-item-owned">{{ t('growth.shopOwned') }}</span>
              <small v-else-if="unavailableLabel(it)" class="ps-item-unavailable">{{ unavailableLabel(it) }}</small>
            </span>
            <template v-if="canEquipFrame(it)">
              <BButton
                v-if="it.equipped"
                size="small"
                :disabled="readOnly || equippingId === it.id"
                :loading="equippingId === it.id"
                :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
                @click="doEquipFrame(null)"
              >
                {{ t('growth.shopUnequip') }}
              </BButton>
              <BButton
                v-else
                size="small"
                type="primary"
                :disabled="readOnly || equippingId === it.id"
                :loading="equippingId === it.id"
                :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
                @click="doEquipFrame(it.id)"
              >
                {{ t('growth.shopEquip') }}
              </BButton>
            </template>
            <BButton
              v-else-if="isAchievementFrame(it)"
              size="small"
              type="primary"
              :disabled="readOnly || !achievementFor(it)?.claimable || claimingId === it.id"
              :loading="claimingId === it.id"
              :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
              @click="doClaimFrame(it)"
            >
              {{ achievementButton(it) }}
            </BButton>
            <BButton
              v-else
              size="small"
              type="primary"
              :disabled="readOnly || !canBuyNow(it) || buyingId === it.id"
              :loading="buyingId === it.id"
              :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
              @click="askBuy(it)"
            >
              {{ titleBtn(it) }}
            </BButton>
          </div>
        </div>
      </div>

      </div>
      <div
        v-if="!shelves.length"
        class="ps-empty"
        >{{ t('growth.shopEmpty') }}</div
      >
    </template>
  </div>
</template>

<script setup lang="ts">
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import { readEntitlementJourney } from '@/utils/entitlementJourney';
  import { recordEntitlementEvent } from '@/api/entitlementEvents';
  import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { RouterLink } from 'vue-router';
  import { useGrowth, type ShopItem } from '@/composables/useGrowth.ts';
  import { bookmarkStore, useUserStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { MAKEUP_WINDOW_DAYS } from '@lightnote/shared';
  import { formatStorage } from '@/utils/growthOverview';
  import { formatAiTokens } from '@/utils/growthAssetChange';
  import ShopRedemptionQuote from './ShopRedemptionQuote.vue';
  import aiArt from '@/assets/growth/power.svg';
  import storageArt from '@/assets/growth/storage.svg';
  import cardArt from '@/assets/growth/checkcard.svg';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import ShopShelfTitle from './ShopShelfTitle.vue';
  import ProfileBackgroundShop from './ProfileBackgroundShop.vue';
  import PointsGoal from '@/components/growth/PointsGoal.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { recordOperation } from '@/api/commonApi.ts';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { frameVariant, sortFramesByRarity } from '@/config/growthFrames';
  import { AVATAR_FRAME_ARTWORK } from '@/config/avatarFrameArtwork';
  import { profileBackground } from '@/config/profileBackgrounds';
  import { findVerticalScrollContainer, scrollIntoContainer } from '@/utils/scrolling';

  const { t, te, locale } = useI18n();
  const { dimension } = useUiDensity();
  const props = withDefaults(defineProps<{ readOnly?: boolean; scrollTarget?: string; showGoal?: boolean; embedded?: boolean }>(), {
    readOnly: false,
    scrollTarget: '',
    showGoal: false,
  });
  const emit = defineEmits<{ backpack: [] }>();
  const purchaseResult = ref<(Receipt & { id: string }) | null>(null);
  const goalRefreshKey = ref(0);
  const readOnly = computed(() => props.readOnly);
  const { dashboard, shop, shopLoading, shopError, loadShop, buyItem, equipFrame, claimAchievement } = useGrowth();
  const goalCatalog = computed(() => [...(shop.value?.items || []), ...(shop.value?.frames || [])]);
  const showGoalPanel = computed(() => props.showGoal && !shop.value?.isVisitor);
  const user = useUserStore();
  const frameResult = ref<(Receipt & { id: string }) | null>(null);
  const bookmark = bookmarkStore();
  const journey = ref(readEntitlementJourney(user.id));
  watch(
    () => user.id,
    () => {
      frameResult.value = null;
      purchaseResult.value = null;
      journey.value = readEntitlementJourney(user.id);
    },
  );
  const avatarSrc = computed(() => user.headPicture || icon.navigation.user);
  const shopRoot = ref<HTMLElement | null>(null);

  const storeDestination = computed(() => ({
    path: '/store',
    query: { category: ['ai', 'storage'].includes(props.scrollTarget) ? props.scrollTarget : 'ai' },
  }));

  function formatPoints(value: number | null | undefined) {
    return Number(value || 0).toLocaleString(locale.value);
  }

  function itemIcon(itemId: string) {
    if (itemId.startsWith('ai_pack')) return icon.growth.ai;
    if (itemId.startsWith('storage_')) return icon.growth.storage;
    return icon.growth.reward;
  }

  function itemAsset(it: ShopItem) {
    if (it.id.startsWith('ai_pack')) return 'ai';
    if (it.id.startsWith('storage_')) return 'storage';
    return '';
  }

  function hasPurchaseLimit(it: ShopItem) {
    return Number(it.purchaseLimit || 0) > 0;
  }

  function isLimitReached(it: ShopItem) {
    return Boolean(
      it.limitReached ||
      it.unavailableReasons?.includes('purchase_limit') ||
      (hasPurchaseLimit(it) && Number(it.purchaseCount || 0) >= Number(it.purchaseLimit || 0)),
    );
  }

  function itemArt(it: ShopItem) {
    if (it.effect === 'makeup_card') return cardArt;
    if (it.effect === 'ai_pack') return aiArt;
    if (it.effect === 'storage') return storageArt;
    return undefined;
  }

  function consumableDescription(it: ShopItem) {
    if (it.effect === 'makeup_card') return t('growth.shopMakeupDescription', { n: MAKEUP_WINDOW_DAYS });
    if (it.purchaseCosts) return itemDesc(it);
    const limit = it.purchaseLimit ? t('growth.shopPurchaseLimit', { n: it.purchaseLimit }) : t('growth.shopRepeatable');
    if (it.effect === 'ai_pack' && it.bonusTokens) {
      return [t('growth.shopPermanentAi', { n: formatAiTokens(it.bonusTokens, locale.value) }), limit].join(' · ');
    }
    if (it.effect === 'storage') return [t('growth.shopPermanentStorage'), limit].join(' · ');
    return itemDesc(it);
  }

  function purchaseConfirmation(it: ShopItem, cost: number, balance: number) {
    if (it.type !== 'consumable') return t('growth.shopBuyConfirm', { n: cost, name: itemName(it) });
    const step = it.purchaseCosts ? ' · ' + t('growth.shopRedemptionStep', { n: (it.purchaseCount || 0) + 1 }) : '';
    return h(ShopRedemptionQuote, {
      art: itemArt(it),
      name: itemName(it) + step,
      description: it.effect === 'makeup_card'
        ? t('growth.shopMakeupPurchase', { n: shop.value?.protectCards || 0 }) : consumableDescription(it),
      costLabel: t('growth.shopPointsUsed'),
      cost: t('growth.shopCost', { n: formatPoints(cost) }),
      balanceLabel: t('growth.shopRemaining'),
      balance: formatPoints(balance),
      remaining: t('growth.shopCost', { n: formatPoints(balance - cost) }),
      notice: t('growth.shopIrreversible'),
    });
  }

  async function scrollToRequestedAsset() {
    const requested = props.scrollTarget;
    if (!requested) return;
    if (requested === 'background' || requested === 'frame') {
      if (shelves.value.some(option => option.key === requested)) shelf.value = requested;
      return;
    }
    const item = consumables.value.find((it) => it.id === requested || itemAsset(it) === requested);
    if (!item) return;
    shelf.value = 'items';
    await nextTick();
    if (props.scrollTarget !== requested) return;
    scrollToItem(item.id);
  }

  // 名称/描述优先取 i18n(双语),缺失键则回退后端返回的中文名(单一经济事实源仍在后端)
  function itemName(it: ShopItem) {
    const k = 'growth.shopItems.' + it.id + '.name';
    return te(k) ? t(k) : it.name;
  }
  function itemDesc(it: ShopItem) {
    if (it.purchaseCosts) return t('growth.shopRedemptionDescription', { gb: Number(it.storageMb || 0) / 1024 });
    const k = 'growth.shopItems.' + it.id + '.desc';
    return te(k) ? t(k) : it.desc;
  }

  function frameStyleName(frameId: string) {
    const key = `growth.frameStyles.${frameId}`;
    return te(key) ? t(key) : '';
  }

  // 限兑品保持原位，避免成交后连同回执一起跳到列表末尾。
  const consumables = computed(() =>
    shop.value?.items
      .filter((i) => i.type === 'consumable')
      .sort((a, b) => Number(a.effect === 'makeup_card') - Number(b.effect === 'makeup_card')) || [],
  );
  const productGroups = computed(() => {
    const items = consumables.value;
    if (props.embedded || bookmark.isMobile) return [{ key: 'items', label: '', items }];
    // 按商品效果归类，保留各档原有顺序与限兑状态。未识别的商品仍按独立卡片展示。
    const groups = [
      { key: 'ai_pack', label: t('growth.inventoryFilterAi') },
      { key: 'storage', label: t('growth.shopStoragePacks') },
      { key: 'makeup_card', label: t('growth.shopCheckinItems') },
    ];
    const others = items.filter(item => !groups.some(group => group.key === item.effect));
    return [
      ...groups.map(group => ({ ...group, items: items.filter(item => item.effect === group.key) })),
      { key: 'other', label: '', items: others },
    ].filter(group => group.items.length);
  });
  // 快捷入口只定位到真实的商品卡，兑换限制、价格确认和扣款仍走原有流程。
  const featured = computed(() => {
    const candidates = consumables.value.filter((item) => item.cost != null && !isLimitReached(item));
    const card = candidates.find((item) => item.effect === 'makeup_card');
    const packs = candidates.filter((item) => itemAsset(item) === 'ai' || itemAsset(item) === 'storage');
    return (card ? [card, ...packs] : packs).slice(0, 2);
  });
  const goalPanel = ref<InstanceType<typeof PointsGoal>>();
  const backgroundPanel = ref<InstanceType<typeof ProfileBackgroundShop>>();
  const featuredBackgrounds = computed(() => shop.value?.items
    .filter(item => item.effect === 'background' && item.cost != null && profileBackground(item.id))
    .slice(0, 2) ?? []);
  const frames = computed(() =>
    sortFramesByRarity(
      shop.value?.frames || shop.value?.items.filter((i) => i.type === 'cosmetic' && i.effect === 'frame') || [],
    ),
  );
  const shelves = computed(() => [
    { key: 'items', label: t('growth.shopSectionConsumable'), available: consumables.value.length },
    { key: 'background', label: t('profileBackgrounds.title'), available: shop.value?.equippedBackground || shop.value?.items.some(item => item.effect === 'background' && profileBackground(item.id)) },
    { key: 'frame', label: t('growth.shopSectionFrame'), available: frames.value.length },
  ].filter(option => option.available));
  const hasShortcuts = computed(() => props.embedded && shelves.value.length > 1);
  const shortcuts = ref<HTMLElement>();
  const shelf = ref('items');
  watch(shelves, options => {
    if (options.length && !options.some(option => option.key === shelf.value)) shelf.value = options[0].key;
  }, { immediate: true });
  type FrameFilter = 'all' | 'basic' | 'rare' | 'epic' | 'legendary';
  const activeFrameFilter = ref<FrameFilter>('all');
  const frameFilters: FrameFilter[] = ['all', 'basic', 'rare', 'epic', 'legendary'];
  const frameFilterOptions = computed(() =>
    frameFilters.map((filter) => ({
      key: filter,
      label: t(`growth.frameFilters.${filter}`),
      badge: filter === 'all' ? frames.value.length : frames.value.filter((it) => it.rarity === filter).length,
    })),
  );
  const visibleFrames = computed(() =>
    activeFrameFilter.value === 'all'
      ? frames.value
      : frames.value.filter((it) => it.rarity === activeFrameFilter.value),
  );

  async function scrollToGoalItem(itemId: string) {
    if (readOnly.value) return;
    const item = [...(shop.value?.items || []), ...frames.value].find((candidate) => candidate.id === itemId);
    if (!item) return;
    if (frames.value.some((frame) => frame.id === itemId)) {
      shelf.value = 'frame';
      activeFrameFilter.value = 'all';
    } else {
      shelf.value = item.effect === 'background' ? 'background' : 'items';
    }
    await nextTick();
    scrollToItem(itemId);
  }

  function scrollToItem(itemId: string) {
    const target = Array.from(shopRoot.value?.querySelectorAll<HTMLElement>('[data-shop-item-id]') || []).find(
      (element) => element.dataset.shopItemId === itemId,
    );
    if (target) scrollToTarget(target);
  }

  function returnToCategories() {
    if (!shortcuts.value) return;
    shortcuts.value.focus({ preventScroll: true });
    scrollToTarget(shortcuts.value);
  }

  function scrollToShelf(key: string) {
    const target = shopRoot.value?.querySelector<HTMLElement>(`[data-shop-shelf="${key}"]`);
    if (!target) return;
    target.focus({ preventScroll: true });
    scrollToTarget(target);
  }

  function scrollToTarget(target: HTMLElement) {
    const container = findVerticalScrollContainer(target, document.scrollingElement as HTMLElement | null);
    if (container) {
      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      const tabs = container.querySelector<HTMLElement>('.growth-section-tabs');
      const offset = tabs
        ? tabs.getBoundingClientRect().height +
          (parseFloat(getComputedStyle(container).paddingTop) || 0) +
          dimension(16, 'space')
        : dimension(16, 'space');
      const segment = props.embedded ? container.querySelector('.growth-reward-tabs') : null;
      const heading = props.embedded && target.hasAttribute('data-shop-item-id')
        ? target.closest('[data-shop-shelf]')?.querySelector('.ps-section-title')
        : null;
      const inset = (segment?.getBoundingClientRect().height ?? 0) + (heading?.getBoundingClientRect().height ?? 0);
      scrollIntoContainer(container, target, offset + inset, behavior);
    }
  }

  function frameRarityName(rarity: NonNullable<ShopItem['rarity']>) {
    return t(`growth.frameRarity.${rarity}`);
  }

  function isAchievementFrame(it: ShopItem) {
    return it.acquisition === 'achievement' && Boolean(it.achievementKey);
  }

  function canEquipFrame(it: ShopItem) {
    return it.type === 'cosmetic' && Boolean(it.canEquip || it.owned || shop.value?.rootFrameAccess);
  }

  function achievementFor(it: ShopItem) {
    return dashboard.value?.achievements.find((achievement) => achievement.key === it.achievementKey);
  }

  function achievementProgress(it: ShopItem) {
    const achievement = achievementFor(it);
    if (!achievement) return t('growth.frameAchievementLocked');
    if (achievement.claimable) return t('growth.frameAchievementReady');
    if (
      achievement.minLevel &&
      achievement.cur >= achievement.target &&
      Number(achievement.currentLevel || 0) < achievement.minLevel
    ) {
      return t('growth.frameAchievementLevelProgress', {
        cur: achievement.currentLevel || 0,
        target: achievement.minLevel,
      });
    }
    return t('growth.frameAchievementProgress', {
      cur: Math.min(achievement.cur, achievement.target),
      target: achievement.target,
    });
  }

  function achievementRequirement(it: ShopItem) {
    const key = it.achievementKey ? `growth.achDesc.${it.achievementKey}` : '';
    const condition = key && te(key) ? t(key) : achievementProgress(it);
    const minLevel = achievementFor(it)?.minLevel || 0;
    return minLevel ? t('growth.frameAchievementConditionWithLevel', { condition, level: minLevel }) : condition;
  }

  function achievementButton(it: ShopItem) {
    const achievement = achievementFor(it);
    if (achievement?.claimable) return t('growth.frameAchievementClaim');
    if (achievement?.claimed) return t('growth.achClaimed');
    return t('growth.frameAchievementLocked');
  }

  // 可兑换判定:全前端按 live shop.points/level/owned/上限 实时算,积分变动即时生效(不依赖服务端 canBuy 快照,免刷新)
  function canBuyNow(it: ShopItem) {
    if (readOnly.value) return false;
    const s = shop.value;
    if (!s || !s.purchaseEnabled || s.isVisitor || canEquipFrame(it) || it.acquisition === 'achievement') return false;
    if (isLimitReached(it) || it.cost == null) return false;
    if (it.minLevel && (s.level || 0) < it.minLevel) return false;
    return (s.points || 0) >= Number(it.cost || 0);
  }

  function unavailableLabel(it: ShopItem) {
    const s = shop.value;
    if (!s || it.owned || it.acquisition === 'achievement') return '';
    if (isLimitReached(it)) return '';
    if (!s.purchaseEnabled) return t('growth.shopMaintenance');
    if (s.isVisitor) return t('growth.shopLoginRequired');
    if (it.minLevel && (s.level || 0) < it.minLevel) {
      // 头像框按钮已显示所需等级，道具则由这里生成按钮文案。
      return it.type === 'cosmetic' ? '' : t('growth.shopLevelNeed', { n: it.minLevel });
    }
    const shortfall = Math.max(0, Number(it.cost || 0) - Number(s.points || 0));
    return shortfall > 0 ? t('growth.shopShortfall', { n: formatPoints(shortfall) }) : '';
  }

  function consumableBtn(it: ShopItem) {
    if (isLimitReached(it)) return t(it.purchaseCosts ? 'growth.shopRedemptionFinished' : 'growth.shopLimitRedeemed');
    if (readOnly.value) return t('growth.shopBuy');
    if (!shop.value?.purchaseEnabled) return t('growth.shopMaintenanceShort');
    return unavailableLabel(it) || t('growth.shopBuy');
  }

  // 称号按钮文案:未拥有且不可买 → 等级不足 / 积分不足
  function titleBtn(it: ShopItem) {
    if (canBuyNow(it)) return t('growth.shopBuy');
    if (shop.value && !shop.value.purchaseEnabled) return t('growth.shopMaintenanceShort');
    if (it.minLevel && (shop.value?.level || 0) < it.minLevel) return t('growth.shopLevelNeed', { n: it.minLevel });
    if ((shop.value?.points || 0) < Number(it.cost || 0)) return t('growth.shopInsufficient');
    return t('growth.shopBuy');
  }

  const buyingId = ref<string | null>(null);
  const equippingId = ref<string | null>(null);
  const claimingId = ref<string | null>(null);

  let disposed = false;
  onBeforeUnmount(() => {
    disposed = true;
  });

  function askBuy(it: ShopItem) {
    if (buyingId.value || !canBuyNow(it) || !shop.value || it.cost == null) return;
    recordEntitlementEvent('select_item', { ...journey.value, skuId: it.id });
    const ownerId = user.id;
    const quote = { economyVersion: shop.value.economyVersion, expectedCost: it.cost };
    const title = t(it.type === 'consumable' ? 'growth.shopConfirmTitle' : 'growth.shopBuy');
    Alert.alert({
      title,
      content: purchaseConfirmation(it, quote.expectedCost, shop.value.points),
      okText: title,
      cancelText: t('common.cancel'),
      onOk: () => {
        if (!disposed && ownerId === user.id) return confirmBuy(it, quote, ownerId);
      },
    });
  }

  // 只展示本次兑换回执确认的增量，旧回执缺少 effect 时不从商品或余额推算。
  function creditedEffect(effect?: { type: string; amountTokens?: number; amountMb?: number; amount?: number }) {
    if (effect?.type === 'ai_pack' && effect.amountTokens && effect.amountTokens > 0) {
      return t('growth.prizeAiAmount', { n: formatAiTokens(effect.amountTokens, locale.value) });
    }
    if (effect?.type === 'storage' && effect.amountMb && effect.amountMb > 0) {
      return t('growth.overview.rewardStorage', { size: formatStorage(effect.amountMb) });
    }
    if (effect?.type === 'makeup_card' && effect.amount && effect.amount > 0) {
      return t('growth.prizeCard', { n: effect.amount });
    }
    return '';
  }

  async function confirmBuy(it: ShopItem, quote: { economyVersion: string; expectedCost: number }, ownerId: string) {
    if (readOnly.value) return;
    if (buyingId.value) return;
    buyingId.value = it.id;
    try {
      const res = await buyItem(it.id, quote);
      if (disposed || ownerId !== user.id || readOnly.value) return;
      if (res?.status === 200 && res.data?.ok) {
        goalRefreshKey.value++;
        if (it.type === 'consumable') {
          purchaseResult.value = {
            id: it.id,
            text: [t('growth.shopBuyOk'), creditedEffect(res.data.effect)].filter(Boolean).join(' '),
            hint: t('growth.shopSpent', { price: formatPoints(res.data.cost ?? quote.expectedCost) }),
            action: { label: t('growth.shopBackpack'), run: () => emit('backpack') },
          };
        } else message.success(t('growth.shopBuyOk'));
        recordOperation({ module: '成长', operation: '兑换成长权益' });
      } else if (res?.status === 200 && res.data?.reason === 'purchase_limit') {
        message.warning(t('growth.shopLimitReached'));
      } else if (res?.status === 409 && res.data?.refresh) {
        message.warning(t('growth.economyCatalogChanged'));
      } else {
        message.error(res?.data?.msg || t('growth.shopInsufficient'));
      }
    } catch (err) {
      console.error('兑换失败:', err);
    } finally {
      buyingId.value = null;
    }
  }

  async function doClaimFrame(it: ShopItem) {
    if (readOnly.value || !it.achievementKey || !achievementFor(it)?.claimable) return;
    claimingId.value = it.id;
    try {
      const owner = user.id;
      const res = await claimAchievement(it.achievementKey);
      if (owner !== user.id || readOnly.value) return;
      if (res?.status === 200 && res.data?.ok) {
        frameResult.value = { id: it.id, text: t('growth.frameAchievementClaimOk', { name: itemName(it) }) };
        recordOperation({ module: '成长', operation: '领取成就头像框' });
      } else {
        message.error(res?.data?.msg || t('growth.operationFailed'));
      }
    } catch (err) {
      console.error('领取成就头像框失败:', err);
      message.error(t('growth.operationFailed'));
    } finally {
      claimingId.value = null;
    }
  }

  async function doEquipFrame(frameId: string | null) {
    if (readOnly.value) return;
    equippingId.value = frameId || 'unequip';
    try {
      const res = await equipFrame(frameId);
      if (res?.status === 200 && res.data?.ok) {
        if (frameId) {
          const it = frames.value.find((i) => i.id === frameId);
          message.success(t('growth.shopEquipOk', { name: it ? itemName(it) : '' }));
          recordOperation({ module: '成长', operation: '佩戴头像框' });
        } else {
          message.success(t('growth.shopUnequipOk'));
          recordOperation({ module: '成长', operation: '卸下头像框' });
        }
      } else {
        message.error(res?.data?.msg || t('growth.operationFailed'));
      }
    } catch (err) {
      console.error('佩戴头像框失败:', err);
    } finally {
      equippingId.value = null;
    }
  }

  onMounted(async () => {
    await loadShop('entry');
    await scrollToRequestedAsset();
  });

  watch(
    () => props.scrollTarget,
    () => void scrollToRequestedAsset(),
  );
</script>

<style scoped lang="less">
  @import (reference) './growthAssets.less';
  @import (reference) './growthSegments.less';
  .ps {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-14, 14px);
  }
  .ps-state {
    min-height: var(--ui-layout-180, 180px);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    color: var(--desc-color);
  }
  .ps-state--error {
    flex-direction: column;
  }
  .ps-head { .growth-asset-heading(); }
  .ps-summary { display: contents; }
  .ps:not(.is-mobile) .ps-summary {
    .growth-asset-card();
    display: grid;
    grid-template-columns: minmax(0, 32%) minmax(0, 1fr);
    overflow: hidden;
    &--solo { grid-template-columns: minmax(0, 1fr); }
    .points-goal { background: transparent; align-self: center; }
    @media (max-width: 959px) { grid-template-columns: minmax(0, 1fr); }
  }
  .ps-balance {
    .growth-balance-art();
    display: flex;
    justify-content: center;
    flex-direction: column;
    gap: .ui-space(4px)[];
    padding: .ui-space(19px)[] .ui-space(26px)[];
    span { display: flex; align-items: center; gap: .ui-space(7px)[]; font-size: .ui-font(14px)[]; font-weight: 550; }
    img { width: .ui-layout(23px)[]; }
    strong { font-size: .ui-font(35px)[]; line-height: 1.2; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  }
  .ps:not(.is-mobile) .ps-summary--background {
    .ps-balance {
      flex-direction: row;
      align-items: center;
      justify-content: flex-start;
      flex-wrap: wrap;
      gap: .ui-space(16px)[];
      padding: .ui-space(14px)[] .ui-space(22px)[];
      strong { font-size: .ui-font(30px)[]; }
    }
    .points-goal { padding-block: .ui-space(12px)[]; }
  }
  .ps-summary--solo .ps-balance { background-position-y: 25%; }
  @media (max-width: 959px) {
    .ps-balance { background-position-y: 20%; }
  }
  .ps-shortcuts {
    .growth-asset-card();
    order: -3;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    overflow: hidden;
    .b_btn {
      position: relative;
      display: grid;
      width: 100%;
      min-width: 0;
      justify-content: center;
      place-items: center;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: .ui-layout(54px)[] auto;
      gap: .ui-space(4px)[];
      padding: .ui-space(7px)[] .ui-space(4px)[] .ui-space(12px)[];
      height: auto;
      font-size: .ui-font(14px)[];
      white-space: normal;
      border-radius: 0;
      color: var(--text-color);
      &:active { background: var(--workspace-purple-selected); }
      &:focus-visible { outline-offset: -2px; }
      & + .b_btn::before {
        content: '';
        position: absolute;
        inset: .ui-space(22px)[] auto .ui-space(22px)[] 0;
        border-inline-start: 1px solid var(--surface-divider-color);
      }
    }
    img { width: .ui-layout(50px)[]; object-fit: contain; }
    img.ps-shortcuts__background {
      width: .ui-layout(64px)[];
      height: .ui-layout(40px)[];
      object-fit: cover;
      border-radius: 7px;
      transform: rotate(-6deg);
      box-shadow: 0 2px 8px rgba(48, 41, 75, .15);
    }
  }
  [data-shop-shelf]:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .ps-store-bridge {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--surface-panel-bg);
  }
  .ps-store-bridge__icon {
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    display: grid;
    place-items: center;
    color: var(--workspace-purple-text);
  }
  .ps-store-bridge__copy {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
  }
  .ps-store-bridge__copy strong {
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }
  .ps-store-bridge__copy span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .ps-store-bridge__action {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-6, 6px);
    min-height: var(--ui-control-32, 32px);
    padding: 0 var(--ui-space-4, 4px);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    border-radius: 6px;
    touch-action: manipulation;
  }
  .ps-store-bridge__action:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  .ps-store-bridge__action:active {
    background: var(--workspace-purple-selected);
  }
  @media (hover: hover) and (pointer: fine) {
    .ps-store-bridge__action:hover {
      background: var(--workspace-purple-selected);
    }
  }
  .ps-visitor {
    font-size: var(--ui-font-12_5, 12.5px);
    color: var(--primary-color);
  }
  .ps-shelf { display: contents; }
  .ps-section-title {
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    color: var(--text-color);
    margin-top: var(--ui-space-8, 8px);
  }
  .ps-frame-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    margin-top: var(--ui-space-4, 4px);
    flex-wrap: wrap;
  }
  .ps-frame-toolbar .ps-section-title {
    margin-top: 0;
  }
  .ps-frame-filters.tab-container {
    flex-wrap: wrap;
    :deep(.tab) {
      .growth-pill-tab();
      gap: .ui-space(4px)[];
      .tab-badge {
        background: transparent;
        color: inherit;
        font-weight: 500;
        font-size: .ui-font(12px)[];
        padding: 0;
        min-width: 0;
      }
    }
  }
  .ps-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-12, 12px);
  }
  @import (reference) './mobile.less';
  .ps-popular {
    .mobile-card();
    padding-top: .ui-space(8px)[];
    &__items {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: .ui-space(10px) [];
    }
    .ps-shortcut.b_btn {
      width: 100%;
      min-width: 0;
      height: auto;
      min-height: .ui-control(88px)[];
      padding: .ui-space(12px)[] .ui-space(8px)[];
      display: grid;
      grid-template-columns: .ui-layout(44px)[] minmax(0, 1fr);
      align-content: center;
      justify-items: start;
      text-align: start;
      gap: .ui-space(3px)[] .ui-space(8px)[];
      line-height: 1.4;
      border: 0;
      border-radius: 12px;
      background: color-mix(in srgb, var(--primary-color) 8%, var(--surface-card-bg));
      color: var(--workspace-purple-text);
      white-space: normal;
      overflow-wrap: anywhere;
      strong { font-size: .ui-font(14px) []; font-weight: 600; color: var(--text-color); }
      > img { grid-row: 1 / 3; width: 100%; }
      .ps-cost { font-size: .ui-font(12px)[]; font-weight: 450; }
      &:only-child { grid-column: 1 / -1; grid-template-columns: .ui-layout(44px)[] auto; justify-content: center; }
      @media (max-width: 364px) {
        grid-template-columns: .ui-layout(34px)[] minmax(0, 1fr);
        column-gap: .ui-space(4px)[];
        padding-inline: .ui-space(6px)[];
        strong { font-size: .ui-font(13px)[]; }
      }
      &.ps-shortcut--card {
        background: color-mix(in srgb, var(--warning-color) 9%, var(--surface-card-bg));
        color: var(--warning-color);
      }
    }
  }
  .ps-mobile-heading {
    display: flex;
    gap: .ui-space(6px)[];
    align-items: center;
    justify-content: space-between;
    margin-bottom: .ui-space(8px)[];
    h2 { .mobile-heading(); font-size: .ui-font(16px)[]; }
    .b_btn { .mobile-link(); }
  }
  .ps-cost {
    display: inline-flex;
    gap: .ui-space(3px)[];
    align-items: center;
    color: var(--warning-color);
    img { width: .ui-layout(16px)[]; }
  }
  .ps-backgrounds {
    .mobile-card();
    padding-top: .ui-space(8px)[];
    .ps-thumbnail.b_btn {
      padding: 0;
      height: auto;
      border: none;
      width: 100%;
      min-width: 0;
      flex-direction: column;
      justify-content: flex-start;
      white-space: normal;
      color: var(--text-color);
      > img { width: 100%; aspect-ratio: 2.15; object-fit: cover; border-radius: 10px; }
    }
    .ps-caption {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: .ui-space(3px)[];
      flex-wrap: wrap;
      width: 100%;
      font-size: .ui-font(12px)[];
      strong { font-size: .ui-font(13px)[]; font-weight: 500; }
    }
  }
  .ps.is-mobile {
    .ps-item-unavailable { white-space: normal; overflow-wrap: anywhere; }
    .ps-item-foot {
      flex-wrap: wrap;
      .b_btn { margin-inline-start: auto; }
    }
    .ps-purchase-meta { flex: 1 1 min-content; min-width: min(100%, var(--ui-layout-80, 80px)); }
    .ps-visitor { order: -4; }
    .ps-popular { order: -2; }
    .ps-popular, .ps-backgrounds, .points-goal { border: 1px solid var(--surface-divider-color); }
    .ps-mobile-heading .b_btn { color: var(--desc-color); }
    .points-goal, .ps-backgrounds { order: -1; }
    gap: var(--ui-space-12, 12px);

    .ps-store-bridge {
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    }
    .ps-store-bridge__action {
      grid-column: 2;
      justify-self: start;
    }
    .ps-grid { grid-template-columns: minmax(0, 1fr); }
    .ps-shelf {
      display: flex;
      flex-direction: column;
      gap: .ui-space(12px)[];
    }
    .ps-frame-toolbar { display: contents; }
    .ps-section-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .ui-space(8px)[];
      font-size: .ui-font(17px)[];
      margin: 0;
      position: sticky;
      top: calc(var(--growth-segment-bottom) + var(--ui-space-6, 6px));
      z-index: 1;
      background: var(--surface-panel-bg);
      box-shadow: 0 0 0 var(--ui-space-6, 6px) var(--surface-panel-bg);
    }
    .ps-frame-filters.tab-container {
      width: 100%;
      gap: .ui-space(2px)[];
      :deep(.tab) {
        flex: auto;
        justify-content: center;
        padding-inline: .ui-space(3px)[];
        min-height: .ui-control(38px)[];
        font-size: .ui-font(13px)[];
        gap: .ui-space(3px)[];
        .tab-badge { font-size: .ui-font(11px)[]; }
      }
    }
    .ps-frame-item {
      column-gap: .ui-space(12px)[];
      padding: .ui-space(14px)[] .ui-space(13px)[];
      .ps-item-foot .b_btn {
        min-height: .ui-control(40px)[];
        min-width: .ui-control(66px)[];
        font-size: .ui-font(14px)[];
      }
      .ps-item-cost { font-size: .ui-font(16px)[]; }
    }
  }
  .ps-item {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-14, 14px);
    border-radius: 14px;
    background: var(--background-color);
    border: 1px solid color-mix(in srgb, var(--card-border-color) 50%, transparent);
    transition:
      border-color 0.15s,
      transform 0.15s,
      box-shadow 0.15s;
  }
  .ps-consumable-item {
    display: grid;
    grid-template-areas: 'icon body' 'foot foot';
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: 1fr auto;
    padding: var(--ui-space-20, 20px);
    gap: var(--ui-space-14, 14px);
    border-color: var(--workspace-divider);
    background: var(--surface-card-bg);
    min-width: 0;
    min-height: var(--ui-layout-160, 160px);
    box-sizing: border-box;
    &:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
    .ps-item-icon {
      grid-area: icon;
      display: grid;
      place-items: center;
      width: var(--ui-layout-52, 52px);
      height: var(--ui-layout-52, 52px);
      color: var(--workspace-purple-text);
      img { width: 100%; height: 100%; }
    }
    .ps-item-body { grid-area: body; }
    .ps-item-name {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--ui-space-8, 8px);
      font-size: var(--ui-font-16, 16px);
      overflow-wrap: anywhere;
    }
    small, .ps-item-desc {
      color: var(--desc-color);
      font-weight: 400;
      font-size: var(--ui-font-13, 13px);
      overflow-wrap: anywhere;
    }
    .ps-item-desc + .ps-item-desc { margin-top: 0; }
    .ps-item-foot {
      grid-area: foot;
      min-height: var(--ui-control-34, 34px);
      flex-wrap: wrap;
    }
    .ps-item-cost {
      flex-wrap: wrap;
      font-size: var(--ui-font-16, 16px);
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      color: var(--text-color);
      gap: var(--ui-space-6, 6px);
      img { width: var(--ui-layout-16, 16px); }
    }
    .ps-item-foot .b_btn {
      font-size: var(--ui-font-13, 13px);
      margin-inline-start: auto;
      min-width: var(--ui-control-72, 72px);
      min-height: var(--ui-control-34, 34px);
    }
    .ps-item-foot .text_btn:disabled {
      background: transparent;
      font-weight: 500;
      padding-inline: 0;
      gap: var(--ui-space-6, 6px);
      color: var(--desc-color);
      opacity: 1;
      white-space: normal;
      height: auto;
      line-height: 1.5;
      justify-content: flex-end;
    }
    .ps-receipt { grid-column: 1 / -1; }
  }
  .tier-count, .tier-dots {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .tier-count { margin-inline-start: auto; }
  .tier-dots {
    gap: 0;
    i {
      width: var(--ui-layout-8, 8px);
      height: var(--ui-layout-8, 8px);
      background: var(--desc-color);
      opacity: .5;
      border-radius: 50%;
      &.filled { background: var(--primary-color); opacity: 1; }
    }
    i + i {
      position: relative;
      margin-inline-start: var(--ui-space-10, 10px);
      &::before {
        content: '';
        position: absolute;
        inset-inline-end: 100%;
        top: 50%;
        width: var(--ui-space-10, 10px);
        border-top: 1px solid var(--desc-color);
      }
    }
  }
  .ps:not(.is-mobile) {
    gap: var(--ui-space-18, 18px);
    .ps-product-group {
      .growth-asset-card();
      grid-template-columns: 15% repeat(auto-fit, minmax(25%, 1fr));
      gap: 0;
      overflow: hidden;
      .ps-group-label {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: .ui-space(14px)[];
        text-align: center;
        font-size: .ui-font(15px)[];
        gap: .ui-space(7px)[];
        --group-accent: var(--primary-color);
        background: linear-gradient(125deg, color-mix(in srgb, var(--group-accent) 10%, var(--surface-card-bg)), var(--surface-panel-bg));
        img { width: .ui-layout(62px)[]; }
        &--storage { --group-accent: var(--success-color); }
        &--makeup_card {
          --group-accent: var(--warning-color);
          img { width: .ui-layout(48px)[]; }
        }
      }
      .ps-consumable-item {
        position: relative;
        grid-template-areas: 'body' 'foot';
        grid-template-columns: minmax(0, 1fr);
        padding: .ui-space(20px)[] .ui-space(24px)[];
        border: 0;
        border-radius: 0;
        background: transparent;
        & + .ps-consumable-item::before {
          content: '';
          position: absolute;
          inset: .ui-space(22px)[] auto .ui-space(22px)[] 0;
          border-inline-start: 1px solid var(--surface-divider-color);
        }
        .ps-item-name { font-weight: 600; }
        .ps-item-foot { gap: .ui-space(6px)[]; }
        .ps-item-cost { font-size: .ui-font(17px)[]; gap: .ui-space(4px)[]; }
        small, .ps-item-foot .text_btn { font-size: .ui-font(12px)[]; }
        &:last-child:nth-child(2) {
          grid-column: 2 / -1;
          grid-template-areas: 'body foot';
          grid-template-columns: minmax(0, 1fr) auto;
          grid-template-rows: auto;
          align-items: center;
          min-height: .ui-layout(118px)[];
          .ps-item-foot { gap: .ui-space(32px)[]; }
        }
      }
      @media (max-width: 1160px) {
        .ps-consumable-item {
          padding-inline: .ui-space(16px)[];
          .ps-item-name { font-size: .ui-font(15px)[]; }
          .ps-item-cost { font-size: .ui-font(16px)[]; }
        }
      }
      @media (max-width: 959px) {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        .ps-group-label {
          grid-column: 1 / -1;
          flex-direction: row;
          justify-content: flex-start;
          padding: .ui-space(8px)[] .ui-space(16px)[];
          img { width: .ui-layout(36px)[]; }
        }
        .ps-consumable-item:last-child:nth-child(2) { grid-column: 1 / -1; }
      }
    }
  }
  .ps.is-mobile .ps-consumable-item {
    padding: var(--ui-space-16, 16px);
    gap: var(--ui-space-10, 10px);
    min-height: 0;
    .ps-item-icon { width: var(--ui-layout-40, 40px); height: var(--ui-layout-40, 40px); }
    .ps-item-name { font-size: var(--ui-font-15, 15px); }
    .ps-item-foot .b_btn { min-height: var(--ui-control-40, 40px); }
  }
  .ps-frame-item:hover {
    border-color: color-mix(in srgb, var(--primary-color) 40%, transparent);
    transform: translateY(-2px);
    box-shadow: 0 10px 24px -18px rgba(30, 35, 70, 0.5);
  }
  .ps-item.is-equipped {
    border-color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 6%, var(--background-color));
    box-shadow: inset 0 0 0 1px var(--primary-color);
  }
  .ps-item-icon {
    color: var(--primary-color);
  }
  .ps-frame-grid {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--ui-layout-300, 300px)), 1fr));
  }
  .ps-frame-item {
    display: grid;
    grid-template-areas:
      'preview body'
      'preview foot';
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    column-gap: var(--ui-space-15, 15px);
    row-gap: var(--ui-space-10, 10px);
    min-height: var(--ui-layout-112, 112px);
    padding: var(--ui-space-16, 16px);
    overflow: hidden;
  }
  .ps-frame-item:not(.is-equipped) {
    background: var(--surface-card-bg);
    border-color: var(--surface-divider-color);
    box-shadow: var(--surface-card-shadow);
    &:hover { border-color: var(--workspace-purple-text); }
  }
  .ps-frame-item .ps-item-foot .b_btn {
    border-radius: 9px;
    min-height: .ui-control(32px)[];
    min-width: .ui-control(60px)[];
    font-size: .ui-font(13px)[];
  }
  .ps-frame-preview {
    grid-area: preview;
  }
  .ps-frame-item .ps-item-body {
    grid-area: body;
    align-self: end;
  }
  .ps-frame-item .ps-item-foot {
    grid-area: foot;
    align-self: start;
  }
  .ps-item-body {
    flex: 1 1 auto;
    min-width: 0;
  }
  .ps-item-name {
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    flex-wrap: wrap;
  }
  .ps-frame-style {
    color: var(--desc-color);
    font-size: .ui-font(12px)[];
    font-weight: 400;
  }
  .ps-frame-rarity {
    padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
    border: 1px solid #cbd5e1;
    border-radius: 999px;
    color: #475569;
    background: #f8fafc;
    font-size: var(--ui-font-10, 10px);
    font-weight: 800;
    letter-spacing: 0.06em;
  }
  .ps-frame-rarity--rare {
    border-color: #7dd3fc;
    color: #075985;
    background: #e0f2fe;
  }
  .ps-frame-rarity--epic {
    border-color: #c4b5fd;
    color: #5b21b6;
    background: #ede9fe;
  }
  .ps-frame-rarity--legendary {
    border-color: #fde68a;
    color: #fff7ed;
    background: linear-gradient(135deg, #7c3aed, #92400e);
    box-shadow: 0 2px 8px -4px rgba(76, 29, 149, 0.92);
  }
  .ps-frame-source {
    padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
    border: 1px solid var(--primary-color);
    border-radius: 999px;
    color: var(--primary-color);
    background: var(--background-color);
    font-size: var(--ui-font-10, 10px);
    font-weight: 700;
  }
  .ps-tag-equipped {
    font-size: var(--ui-font-10_5, 10.5px);
    font-weight: 600;
    padding: var(--ui-space-1, 1px) var(--ui-space-7, 7px);
    border-radius: 999px;
    color: #fff;
    background: linear-gradient(135deg, var(--primary-color), #22d3ee);
  }
  .ps-item-desc {
    margin-top: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    line-height: 1.5;
  }
  .ps-achievement-requirement {
    display: flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    margin-top: var(--ui-space-5, 5px);
    color: var(--primary-color);
    font-size: var(--ui-font-11_5, 11.5px);
    font-weight: 600;
    line-height: 1.4;
  }
  .ps-item-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }
  .ps-item-cost {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-3, 3px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 700;
    color: var(--warning-color);
    font-variant-numeric: tabular-nums;
  }
  .ps-item-cost--owned {
    color: var(--desc-color);
    font-weight: 600;
  }
  .ps-purchase-meta {
    min-width: 0;
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    flex-wrap: wrap;
  }
  .ps-item-owned {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 700;
  }
  .ps-item-unavailable {
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
    font-weight: 500;
    white-space: nowrap;
  }
  .ps-achievement-progress {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    color: var(--primary-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
  }
  .ps-empty {
    text-align: center;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    padding: var(--ui-space-20, 20px) 0;
  }
</style>
