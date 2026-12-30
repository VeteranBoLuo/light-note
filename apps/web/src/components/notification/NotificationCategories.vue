<template>
  <div
    ref="container"
    class="nt-categories"
    :class="{ 'is-compact': compact, 'is-mobile': mobile, 'is-en': locale.startsWith('en') }"
  >
    <BTabs
      class="nt-tabs"
      @scroll.passive="updateHiddenCounts"
      variant="pill"
      :aria-label="t('notification.categoryLabel')"
      :options="visibleTabs"
      :active-tab="activeTab"
      @select="emit('change', $event)"
    >
      <template #label="{ tab }">
        <span class="nt-tab-label" :data-label="tab.label">{{ tab.label }}</span>
        <span v-if="tab.key && tab.key !== 'all'" class="nt-count-slot">
          <span v-if="counts[tab.key]" class="nt-tab-badge">{{ cap(counts[tab.key]) }}</span>
        </span>
      </template>
    </BTabs>
    <BActionMenu
      v-if="compact || overflow"
      :items="moreItems"
      placement="bottom-right"
      :aria-label="t('notification.categoryLabel')"
      @select="emit('change', $event)"
    >
      <BButton type="ghost" class="nt-categories-more" :aria-label="moreLabel">
        <span v-if="hiddenUnread" class="nt-hidden-dot" aria-hidden="true"></span>
        {{ t('common.more') }}<SvgIcon :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
      </BButton>
    </BActionMenu>
    <template v-if="mobile">
      <BButton
        type="ghost"
        icon-only
        class="nt-expand"
        :aria-label="hiddenUnread ? t('notification.moreUnread') : t('notification.categoryLabel')"
        :class="{ 'has-hidden-unread': hiddenUnread }"
        :aria-expanded="expanded"
        @click="expanded = true"
      >
        <SvgIcon :src="icon.noteTree.chevron" size="18" aria-hidden="true" />
      </BButton>
      <MobilePageActionsDrawer
        v-model:open="expanded"
        :title="t('notification.categoryLabel')"
        :actions="[]"
        @action="emit('change', $event.key)"
      >
        <template #before-actions="{ runAction, pending }">
          <div class="nt-category-grid">
            <BButton
              v-for="tab in tabs"
              :key="tab.key"
              type="ghost"
              :aria-pressed="tab.key === activeTab"
              :disabled="pending"
              @click="runAction(tab)"
            >
              {{ tab.label }} <span v-if="tab.count">{{ cap(tab.count) }}</span>
            </BButton>
          </div>
        </template>
      </MobilePageActionsDrawer>
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import MobilePageActionsDrawer from '@/components/mobile/MobilePageActionsDrawer.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{
    tabs: { key: string; label: string; count: number }[];
    activeTab: string;
    compact: boolean;
    mobile: boolean;
  }>();
  const emit = defineEmits<{ change: [key: string] }>();
  const { t, locale } = useI18n();
  const expanded = ref(false);
  const container = ref<HTMLElement | null>(null);
  const overflow = ref(false);
  let observer: ResizeObserver | undefined;
  const offscreenUnread = ref(false);
  function updateHiddenCounts() {
    const tabs = container.value?.querySelector<HTMLElement>('.nt-tabs');
    if (!tabs || props.compact) return;
    const bounds = tabs.getBoundingClientRect();
    offscreenUnread.value = Array.from(tabs.querySelectorAll('.nt-tab-badge')).some((el) => {
      const badge = el.getBoundingClientRect();
      return badge.left < bounds.left || badge.right > bounds.right;
    });
  }
  function updateOverflow() {
    const el = container.value;
    const tabs = el?.querySelector<HTMLElement>('.nt-tabs');
    overflow.value = !!(el && tabs && !props.mobile && !props.compact && tabs.scrollWidth > el.clientWidth + 1);
    updateHiddenCounts();
  }
  onMounted(() => {
    if (typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(updateOverflow);
    if (container.value) observer.observe(container.value);
    const tabs = container.value?.querySelector<HTMLElement>('.nt-tabs');
    if (tabs) observer.observe(tabs);
    updateOverflow();
  });
  onBeforeUnmount(() => observer?.disconnect());
  const cap = (count: number) => (count > 99 ? '99+' : count);
  const counts = computed(() => Object.fromEntries(props.tabs.map((tab) => [tab.key, tab.count])));
  const visibleTabs = computed(() => {
    if (!props.compact) return props.tabs;
    const visible = props.tabs.slice(0, locale.value.startsWith('zh') ? 5 : 3);
    const active = props.tabs.find((tab) => tab.key === props.activeTab);
    if (active && !visible.includes(active)) visible[visible.length - 1] = active;
    return visible;
  });
  const hiddenUnread = computed(() =>
    props.compact ? props.tabs.some((tab) => tab.count > 0 && !visibleTabs.value.includes(tab)) : offscreenUnread.value,
  );
  const moreLabel = computed(() =>
    hiddenUnread.value ? t('common.more') + ' · ' + t('notification.moreUnread') : t('common.more'),
  );
  watch(counts, updateHiddenCounts, { flush: 'post' });
  const moreItems = computed(() =>
    props.tabs
      .filter((tab) => overflow.value || !visibleTabs.value.includes(tab))
      .map((tab) => ({
        key: tab.key,
        label: tab.count ? tab.label + ' · ' + cap(tab.count) : tab.label,
      })),
  );
  watch(
    [() => props.activeTab, () => props.compact, locale, () => props.mobile],
    () => {
      updateOverflow();
      container.value
        ?.querySelector<HTMLElement>('[aria-selected="true"]')
        ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    },
    { flush: 'post' },
  );
</script>
<style scoped lang="less">
  .nt-categories {
    display: flex;
    align-items: center;
    min-width: 0;
    flex: 1;
  }
  .nt-categories .nt-tabs {
    display: flex;
    align-items: center;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
    flex-wrap: nowrap;
    gap: var(--ui-space-2, 2px);
    &::-webkit-scrollbar {
      display: none;
    }
    :deep(.tab) {
      flex: none;
      padding: 0 var(--ui-space-6, 6px);
      line-height: 1.35;
      border-radius: var(--ui-space-8, 8px);
      border-color: transparent;
      transition:
        background-color 160ms ease-out,
        color 160ms ease-out;
      @media (prefers-reduced-motion: reduce) {
        transition: none;
      }
      @media (hover: none), (pointer: coarse) {
        &:not(.is-active):hover {
          background: transparent !important;
          color: var(--desc-color);
        }
      }
      &:first-child {
        padding-inline: var(--ui-space-11, 11px);
      }
      &.is-active {
        background: var(--button-soft-bg);
        color: var(--button-soft-fg);
        font-weight: 600;
        box-shadow: none;
      }
      &:focus-visible {
        outline: var(--ui-space-2, 2px) solid var(--primary-color);
        outline-offset: -var(--ui-space-2, 2px);
      }
      > span {
        display: flex;
        align-items: center;
      }
    }
  }
  .nt-tab-label {
    display: inline-grid;
    &::after {
      content: attr(data-label);
      font-weight: 600;
      height: 0;
      overflow: hidden;
      visibility: hidden;
    }
  }
  .nt-count-slot {
    display: inline-flex;
    width: var(--ui-space-25, 25px);
    padding-left: var(--ui-space-4, 4px);
    box-sizing: content-box;
  }
  .nt-tab-badge {
    font-size: var(--ui-font-10, 10px);
    line-height: var(--ui-space-16, 16px);
    min-width: var(--ui-space-16, 16px);
    padding: 0 var(--ui-space-3, 3px);
    box-sizing: border-box;
    text-align: center;
    font-weight: 600;
    color: var(--button-soft-fg);
    background: var(--button-soft-bg);
    border-radius: 999px;
    font-variant-numeric: tabular-nums;
  }
  .nt-tabs :deep(.is-active) .nt-tab-badge {
    color: white;
    background: var(--button-primary-bg);
  }
  .nt-categories.is-compact {
    .nt-tabs {
      flex: 1;
      justify-content: space-between;
      // 最后一项还要容纳从“更多”选中的最长分类，前面几个入口保持原位。
      :deep(.tab:last-child) {
        min-width: calc(4 * var(--ui-font-13, 13px) + var(--ui-space-44, 44px));
        justify-content: center;
        box-sizing: border-box;
      }
    }
  }
  .nt-categories.is-compact.is-en .nt-tabs :deep(.tab:last-child) {
    min-width: calc(8.5 * var(--ui-font-13, 13px) + var(--ui-space-44, 44px));
  }
  .nt-hidden-dot,
  .nt-expand.has-hidden-unread::after {
    content: '';
    position: absolute;
    top: var(--ui-space-7, 7px);
    right: var(--ui-space-20, 20px);
    width: var(--ui-space-6, 6px);
    height: var(--ui-space-6, 6px);
    background: var(--primary-color);
    border-radius: 50%;
  }

  .nt-categories .nt-categories-more {
    position: relative;
    padding: 0 var(--ui-space-6, 6px);
    gap: var(--ui-space-10, 10px);
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }
  .nt-categories.is-mobile {
    .nt-tabs {
      flex: 1;
    }
    .nt-tabs :deep(.tab) {
      position: relative;
      min-height: var(--ui-space-44, 44px);
      background: none;
      z-index: 0;
      &.is-active {
        border-color: transparent !important;
        background: transparent !important;
      }
      &.is-active:before {
        content: '';
        position: absolute;
        inset: var(--ui-space-5, 5px) 0;
        z-index: -1;
        border-radius: var(--ui-space-8, 8px);
        background: var(--button-soft-bg);
      }
    }
    .nt-expand {
      position: relative;
      min-height: var(--ui-space-44, 44px);
      min-width: var(--ui-space-44, 44px);
      color: var(--desc-color);
    }
    .nt-expand.has-hidden-unread::after {
      top: var(--ui-space-10, 10px);
      right: var(--ui-space-9, 9px);
    }
    .nt-expand::before {
      content: '';
      height: var(--ui-space-16, 16px);
      position: absolute;
      left: 0;
      border-left: 1px solid var(--surface-border-color);
    }
  }
  .nt-categories:is(.is-compact, .is-mobile) .nt-tabs :deep(.tab) {
    font-size: var(--ui-font-13, 13px);
    padding-inline: var(--ui-space-6, 6px);
    &:first-child {
      padding-inline: var(--ui-space-10, 10px);
    }
  }
  @media not all and (min-width: 1800px) {
    // 小弹窗保留完整的 99+ 角标和“更多”入口，只收紧分类间距。
    .nt-categories.is-compact:not(.is-en) .nt-tabs {
      gap: 0;
      :deep(.tab) {
        padding-inline: var(--ui-space-3, 3px);
        &:first-child {
          padding-inline: var(--ui-space-8, 8px);
        }
      }
    }
  }
  @media not all and (min-width: 1400px) {
    .nt-categories.is-compact {
      &:not(.is-en) .nt-tabs {
        .nt-count-slot {
          padding-left: var(--ui-space-2, 2px);
        }
        :deep(.tab:last-child) {
          min-width: calc(4 * var(--ui-font-13, 13px) + var(--ui-space-38, 38px));
        }
      }
      .nt-categories-more {
        padding-inline: var(--ui-space-2, 2px);
        gap: var(--ui-space-8, 8px);
      }
      .nt-hidden-dot {
        right: var(--ui-space-16, 16px);
      }
    }
  }
  .nt-category-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-9, 9px);
    padding-bottom: var(--ui-space-10, 10px);
    .b_btn {
      width: 100%;
      gap: var(--ui-space-4, 4px);
      min-height: var(--ui-space-44, 44px);
      height: auto;
      line-height: 1.3;
      white-space: normal;
      overflow-wrap: anywhere;
      padding: var(--ui-space-6, 6px) var(--ui-space-4, 4px);
      background: var(--hover-background);
      font-size: var(--ui-font-13, 13px);
      &[aria-pressed='true'] {
        background: var(--button-soft-bg);
        border-color: var(--workspace-purple-text);
        color: var(--button-soft-fg);
      }
      span {
        color: var(--button-soft-fg);
        font-weight: 600;
      }
    }
  }
</style>
