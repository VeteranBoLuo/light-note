<template>
  <section v-if="products.length || shop?.equippedBackground" ref="section" class="background-shop">
    <slot name="heading" />
    <div class="background-shop__heading">
      <h3 v-if="!$slots.heading">{{ t('profileBackgrounds.title') }}</h3>
      <span>{{ t('profileBackgrounds.subtitle') }}</span>
    </div>
    <div class="background-shop__grid">
      <article
        v-for="item in backgrounds"
        :key="item.id"
        class="background-shop__item"
        :class="{ 'is-equipped': item.equipped }"
        :data-shop-item-id="item.product?.id"
        tabindex="-1"
      >
        <BButton
          class="background-shop__image"
          type="text"
          :disabled="busy"
          :aria-label="t('profileBackgrounds.preview') + ' ' + item.name"
          @click="preview(item)"
          @mouseenter="hovered = item.id"
          @mouseleave="hovered = ''"
        >
          <ProfileBackgroundArt
            :background-id="item.id"
            :thumbnail="!item.animated || hovered !== item.id || visible"
          />
          <span v-if="item.animated" class="motion-label">
            <SvgIcon :src="icon.ai.play" size="12" />{{ t('profileBackgrounds.animated') }}
          </span>
          <span v-if="item.owned && !item.equipped" class="expand"
            ><SvgIcon :src="icon.extensionDemo.enlarge" size="15"
          /></span>
        </BButton>
        <div class="background-shop__copy">
          <strong>{{ item.name }}</strong>
          <span class="background-shop__theme">{{ t(`profileBackgrounds.${item.id}Description`) }}</span>
          <div class="background-shop__actions">
            <span v-if="item.equipped" class="active-label"
              ><SvgIcon :src="icon.growth.claimedCheck" size="16" />{{ t('profileBackgrounds.using') }}</span
            >
            <span v-else-if="item.owned">{{
              t(item.product ? 'profileBackgrounds.owned' : 'profileBackgrounds.permanent')
            }}</span>
            <span v-else class="background-price">
              <img src="@/assets/growth/coin.svg" alt="" /><b>{{ format(item.product?.cost) }}</b
              >{{ t('growth.points') }}
              <small v-if="item.shortfall && !shop?.isVisitor">{{
                t('profileBackgrounds.shortfall', { n: format(item.shortfall) })
              }}</small>
            </span>
            <BButton
              v-if="item.owned && !item.equipped"
              type="soft"
              size="small"
              :disabled="readOnly || shop?.isVisitor || busy"
              @click="equip(item.product?.id ?? null)"
            >
              {{ t(item.product ? 'profileBackgrounds.apply' : 'profileBackgrounds.restore') }}
            </BButton>
            <BButton
              v-else
              size="small"
              :type="item.equipped ? 'secondary' : 'soft'"
              :disabled="busy"
              @click="preview(item)"
            >
              {{ t('profileBackgrounds.preview') }}
            </BButton>
          </div>
        </div>
      </article>
    </div>
    <ProfileBackgroundPreview
      v-if="selected && visible"
      v-model:visible="visible"
      :items="backgrounds"
      :selected="selected"
      :busy="busy"
      @select="preview"
    >
      <template #footer>
        <div class="background-info" aria-live="polite">
          <b v-if="selected.equipped" class="active-label"
            ><SvgIcon :src="icon.growth.claimedCheck" size="17" />{{ t('profileBackgrounds.using') }}</b
          >
          <b v-else-if="selected.owned">{{
            t(selected.product ? 'profileBackgrounds.owned' : 'profileBackgrounds.permanent')
          }}</b>
          <span v-else class="background-price">
            <img src="@/assets/growth/coin.svg" alt="" /><b>{{ format(selected.product?.cost) }}</b
            >{{ t('growth.points') }}
          </span>
          <small>{{ detail }}</small>
        </div>
        <BButton v-if="selected.equipped" @click="visible = false">{{ t('profileBackgrounds.done') }}</BButton>
        <BButton
          v-else-if="selected.owned"
          type="primary"
          :disabled="!!restriction"
          :loading="busy"
          @click="equip(selected.product?.id ?? null)"
        >
          {{ t(selected.product ? 'profileBackgrounds.use' : 'profileBackgrounds.restore') }}
        </BButton>
        <BButton
          v-else-if="selected.shortfall && !restriction && setGoal"
          :type="currentGoal === selected.id ? 'secondary' : 'primary'"
          :disabled="!canSetGoal"
          :loading="busy"
          @click="setTarget"
        >
          {{
            t(
              currentGoal === selected.id
                ? 'profileBackgrounds.cancelGoal'
                : currentGoal
                  ? 'profileBackgrounds.replaceGoal'
                  : 'profileBackgrounds.goal',
            )
          }}
        </BButton>
        <BButton v-else type="primary" :loading="busy" :disabled="!canRedeem" @click="redeem">
          {{ t('profileBackgrounds.redeem') }}
        </BButton>
      </template>
    </ProfileBackgroundPreview>
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { findVerticalScrollContainer, scrollIntoContainer } from '@/utils/scrolling';
  import { useGrowth, type ShopItem } from '@/composables/useGrowth';
  import { useUserStore } from '@/store';
  import { profileBackground } from '@/config/profileBackgrounds';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import ProfileBackgroundArt from './ProfileBackgroundArt.vue';
  import ProfileBackgroundPreview from './ProfileBackgroundPreview.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';

  const props = defineProps<{
    readOnly?: boolean;
    scrollTarget?: string;
    currentGoal?: string | null;
    availableGoals?: string[];
    setGoal?: (id: string) => Promise<boolean>;
  }>();
  const emit = defineEmits<{ purchased: [] }>();
  const { t, locale } = useI18n();
  const format = (n?: number | null) => Number(n || 0).toLocaleString(locale.value);
  const user = useUserStore();
  const { shop, buyItem, equipBackground } = useGrowth();
  const section = ref<HTMLElement | null>(null);
  const visible = ref(false);
  const hovered = ref('');
  const selectedId = ref('');
  const busy = ref(false);
  let disposed = false;
  let generation = 0;
  onBeforeUnmount(() => {
    disposed = true;
    generation++;
  });
  watch(
    () => user.id,
    () => {
      generation++;
      visible.value = false;
      selectedId.value = '';
      busy.value = false;
    },
  );
  const products = computed(
    () => shop.value?.items.filter((item) => item.effect === 'background' && profileBackground(item.id)) || [],
  );
  const backgrounds = computed(() => {
    const options: (ShopItem | null)[] = [...products.value, null];
    return options
      .map((product) => {
        const id = product?.id ?? 'default';
        return {
          id,
          product,
          name: t(`profileBackgrounds.${id}`),
          owned: product?.owned ?? true,
          equipped: product?.equipped ?? !shop.value?.equippedBackground,
          animated: !!profileBackground(id)?.animated,
          shortfall: Math.max(0, (product?.cost ?? 0) - (shop.value?.points ?? 0)),
        };
      })
      .sort((a, b) => Number(b.equipped) - Number(a.equipped));
  });
  const selected = computed(() => backgrounds.value.find((item) => item.id === selectedId.value));
  watch(selected, (item) => {
    if (!item) visible.value = false;
  });
  const restriction = computed(() => {
    if (props.readOnly) return t('growth.adminContextActionUnavailable');
    if (shop.value?.isVisitor) return t('growth.shopLoginRequired');
    if (!shop.value?.purchaseEnabled && !selected.value?.owned) return t('growth.shopMaintenanceShort');
    return '';
  });
  const canRedeem = computed(() => !restriction.value && selected.value?.product?.canBuy && !selected.value.owned);
  const canSetGoal = computed(() => !!props.setGoal && props.availableGoals?.includes(selectedId.value));
  const detail = computed(() => {
    const item = selected.value;
    if (!item) return '';
    if (item.equipped) return t('profileBackgrounds.applied');
    if (restriction.value) return restriction.value;
    if (item.owned) return t('profileBackgrounds.shared');
    if (item.product?.levelShortfall) return t('growth.shopLevelNeed', { n: item.product.minLevel });
    const balance = t('profileBackgrounds.balance', { n: format(shop.value?.points) });
    return item.shortfall
      ? balance + ' · ' + t('profileBackgrounds.shortfall', { n: format(item.shortfall) })
      : balance;
  });
  let opener: HTMLElement | null = null;
  watch(visible, async (open) => {
    if (open) return;
    await nextTick();
    if (!visible.value && opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  });
  function preview(item: { id: string }) {
    if (busy.value || !backgrounds.value.some((entry) => entry.id === item.id)) return;
    if (!visible.value && document.activeElement instanceof HTMLElement) opener = document.activeElement;
    hovered.value = '';
    selectedId.value = item.id;
    visible.value = true;
  }
  defineExpose({ preview });
  async function setTarget() {
    if (busy.value || restriction.value || !canSetGoal.value || !props.setGoal) return;
    const current = generation;
    busy.value = true;
    try {
      const saved = await props.setGoal(selectedId.value);
      if (current !== generation) return;
      if (saved) visible.value = false;
      else message.error(t('growth.pointsCenterGoalSaveFailed'));
    } finally {
      if (current === generation) busy.value = false;
    }
  }
  function redeem() {
    if (!canRedeem.value || !selected.value?.product || busy.value) return;
    const item = { ...selected.value.product };
    const ownerId = user.id;
    const version = shop.value?.economyVersion || '';
    const requestGeneration = generation;
    Alert.alert({
      title: t('growth.shopBuy'),
      content: t('profileBackgrounds.confirm', { n: item.cost, name: selected.value.name }),
      okText: t('growth.shopBuy'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        if (
          disposed ||
          requestGeneration !== generation ||
          ownerId !== user.id ||
          !canRedeem.value ||
          selectedId.value !== item.id ||
          !visible.value ||
          busy.value
        )
          return;
        busy.value = true;
        try {
          const res = await buyItem(item.id, { economyVersion: version, expectedCost: Number(item.cost) });
          if (disposed || requestGeneration !== generation || ownerId !== user.id) return;
          if (res?.status === 200 && res.data?.ok) {
            emit('purchased');
            message.success(t('profileBackgrounds.purchased'));
          } else if (res?.status === 200 && res.data?.reason === 'owned') {
            message.warning(t('profileBackgrounds.owned'));
          } else if (res?.status === 409 && res.data?.refresh) {
            message.warning(t('growth.economyCatalogChanged'));
            visible.value = false;
          } else message.error(res?.data?.msg || t('growth.operationFailed'));
        } catch {
          if (requestGeneration === generation) message.error(t('growth.operationFailed'));
        } finally {
          if (requestGeneration === generation) busy.value = false;
        }
      },
    });
  }
  async function equip(id: string | null) {
    if (props.readOnly || busy.value || !shop.value || shop.value.isVisitor) return;
    if (id && !products.value.some((item) => item.id === id && item.owned)) return;
    const requestGeneration = generation;
    busy.value = true;
    try {
      const res = await equipBackground(id);
      if (disposed || requestGeneration !== generation) return;
      if (res?.status === 200 && res.data?.ok) {
        visible.value = false;
        message.success(t(id ? 'profileBackgrounds.used' : 'profileBackgrounds.restored'));
      } else message.error(res?.data?.msg || t('growth.operationFailed'));
    } catch {
      if (requestGeneration === generation) message.error(t('growth.operationFailed'));
    } finally {
      if (requestGeneration === generation) busy.value = false;
    }
  }
  watch(
    [() => props.scrollTarget, () => products.value.length],
    async () => {
      if (props.scrollTarget !== 'background') return;
      await nextTick();
      if (props.scrollTarget !== 'background' || !section.value || disposed) return;
      const container = findVerticalScrollContainer(section.value, document.documentElement);
      if (container) {
        const tabs = container.querySelector<HTMLElement>('.growth-section-tabs');
        const offset = tabs
          ? tabs.getBoundingClientRect().height + (parseFloat(getComputedStyle(container).paddingTop) || 0)
          : 0;
        const segment = container.querySelector<HTMLElement>('.growth-page--mobile .growth-reward-tabs');
        const inset = segment
          ? segment.getBoundingClientRect().height + (parseFloat(getComputedStyle(segment).top) || 0)
          : offset;
        scrollIntoContainer(container, section.value, inset, 'auto');
      }
    },
    { immediate: true },
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .background-shop__heading {
    display: flex;
    gap: .ui-space(4px) [] .ui-space(14px) [];
    flex-wrap: wrap;
    align-items: center;
    margin: 0 0 .ui-space(12px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    line-height: 1.6;
    h3 {
      color: var(--text-color);
      font-size: .ui-font(16px) [];
      margin: 0;
    }
  }
  .background-shop__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: .ui-space(12px) [] .ui-space(14px) [];
    @media (min-width: 1360px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    @media (max-width: 767px) {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .background-shop__item {
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--card-background);
    &.is-equipped {
      border-color: var(--primary-color);
      box-shadow: inset 0 0 0 1px var(--primary-color);
    }
  }
  .background-shop__image.b_btn {
    position: relative;
    width: 100%;
    height: auto;
    aspect-ratio: 3.2;
    padding: 0;
    border-radius: 0;
    overflow: hidden;
    &:focus-visible {
      outline-offset: -3px;
    }
    :deep(.profile-background-art) {
      position: absolute;
      aspect-ratio: auto;
    }
    .motion-label,
    .expand {
      position: absolute;
      display: flex;
      align-items: center;
      top: .ui-space(10px) [];
      border-radius: 7px;
      background: rgba(19, 19, 39, 0.57);
      color: white;
    }
    .motion-label {
      left: .ui-space(10px) [];
      font-size: .ui-font(11px) [];
      line-height: 1.4;
      padding: .ui-space(4px) [] .ui-space(8px) [];
      gap: .ui-space(3px) [];
    }
    .expand {
      right: .ui-space(10px) [];
      padding: .ui-space(6px) [];
    }
  }
  .background-shop__copy {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: .ui-space(4px) [];
    padding: .ui-space(8px) [] .ui-space(15px) [];
    font-size: .ui-font(14px) [];
    line-height: 1.4;
  }
  .background-shop__theme {
    font-size: .ui-font(12px) [];
    color: var(--desc-color);
    line-height: 1.5;
  }
  .background-shop__actions,
  .active-label,
  .background-price {
    display: flex;
    align-items: center;
    gap: .ui-space(4px) [];
  }
  .background-shop__actions {
    justify-content: space-between;
    font-size: .ui-font(13px) [];
    color: var(--desc-color);
    .b_btn {
      flex: none;
      min-width: .ui-layout(68px) [];
      height: .ui-control(30px) [];
      font-size: .ui-font(13px) [];
    }
  }
  .active-label {
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .background-price {
    flex-wrap: wrap;
    font-size: .ui-font(12px) [];
    color: var(--desc-color);
    img {
      width: .ui-layout(16px) [];
    }
    b {
      font-size: .ui-font(16px) [];
      font-variant-numeric: tabular-nums;
      color: var(--text-color);
    }
    small {
      margin-inline-start: .ui-space(10px) [];
      font-size: inherit;
    }
  }
  .background-info {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: .ui-space(4px) [];
    min-width: 0;
    height: .ui-layout(44px) [];
    font-size: .ui-font(14px) [];
    line-height: 1.35;
    .background-price b {
      font-size: .ui-font(18px) [];
    }
    small {
      font-size: .ui-font(12px) [];
      color: var(--desc-color);
    }
  }
  @media (max-width: 767px) {
    .background-shop__heading {
      margin-top: .ui-space(4px) [];
    }
    .background-shop__image.b_btn {
      aspect-ratio: 3;
    }
    .background-shop__copy {
      gap: .ui-space(6px) [];
      padding-block: .ui-space(10px) [];
      font-size: .ui-font(16px) [];
    }
    .background-shop__actions .b_btn {
      height: .ui-control(38px) [];
      min-width: .ui-layout(76px) [];
    }
    .background-info {
      height: .ui-layout(58px) [];
    }
  }
  @media (max-width: 355px) {
    .background-shop__copy {
      padding-inline: .ui-space(10px) [];
    }
    .background-price small {
      margin: 0;
    }
  }
</style>
