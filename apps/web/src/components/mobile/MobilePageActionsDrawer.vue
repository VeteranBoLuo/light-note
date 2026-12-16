<template>
  <BDrawer
    :open="open"
    :title="sheetTitle"
    placement="bottom"
    height="auto"
    :show-handle="plain"
    body-padding="10px 16px max(18px, env(safe-area-inset-bottom))"
    @close="emit('update:open', false)"
    @after-close="handleAfterClose"
  >
    <template v-if="objectIcon" #header-leading>
      <SvgIcon class="mobile-page-actions__object-icon" :src="objectIcon" size="24" aria-hidden="true" />
    </template>
    <div
      ref="actionsRef"
      class="mobile-page-actions"
      :class="{ 'is-compact': compact, 'is-plain': plain }"
      role="menu"
      :aria-label="sheetTitle"
    >
      <slot name="before-actions" :run-action="runAction" :pending="actionHandoffPending" />
      <template v-for="action in actions" :key="action.key">
        <span v-if="action.groupLabel" class="mobile-page-actions__group">{{ action.groupLabel }}</span>
        <BButton
          class="mobile-page-actions__item"
          :class="{
            'is-create': action.primary,
            'is-danger': action.danger,
            'is-selected': action.selected,
            'has-divider': action.dividerBefore,
            'has-description': Boolean(action.description),
          }"
          :type="action.danger ? 'danger' : undefined"
          :disabled="action.disabled || actionHandoffPending"
          :loading="action.loading"
          role="menuitem"
          :aria-haspopup="action.menuNavigation === 'forward' ? 'menu' : undefined"
          @click="runAction(action)"
        >
          <span class="mobile-page-actions__icon" aria-hidden="true">
            <SvgIcon v-if="action.icon" :src="action.icon" :color="action.iconColor" size="20" />
          </span>
          <span class="mobile-page-actions__copy">
            <strong>{{ action.label }}</strong>
            <small v-if="action.description">{{ action.description }}</small>
          </span>
          <SvgIcon
            v-if="action.primary || action.menuNavigation === 'forward'"
            :src="icon.arrow_right"
            size="18"
            aria-hidden="true"
          />
          <SvgIcon v-else-if="action.selected" :src="icon.filterPanel.check" size="18" aria-hidden="true" />
        </BButton>
      </template>
      <slot name="after-actions" :run-action="runAction" :pending="actionHandoffPending" />
    </div>
  </BDrawer>
</template>

<script lang="ts">
  export interface MobilePageActionItem {
    key: string;
    label: string;
    icon?: string;
    iconColor?: string;
    primary?: boolean;
    groupLabel?: string;
    danger?: boolean;
    description?: string;
    dividerBefore?: boolean;
    selected?: boolean;
    disabled?: boolean;
    loading?: boolean;
    menuNavigation?: 'forward' | 'back';
  }
</script>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  const props = withDefaults(
    defineProps<{
      open: boolean;
      title?: string;
      objectTitle?: string;
      objectIcon?: string;
      plain?: boolean;
      compact?: boolean;
      actions: MobilePageActionItem[];
    }>(),
    { title: '', objectTitle: '', compact: false },
  );
  const sheetTitle = computed(() => props.objectTitle || props.title);
  const emit = defineEmits<{
    'update:open': [open: boolean];
    action: [action: MobilePageActionItem];
  }>();
  const actionHandoffPending = ref(false);
  const actionsRef = ref<HTMLElement | null>(null);
  let resolveVisualClose: (() => void) | null = null;

  function waitForVisualClose() {
    return new Promise<void>((resolve) => {
      resolveVisualClose = resolve;
    });
  }

  function handleAfterClose() {
    resolveVisualClose?.();
    resolveVisualClose = null;
  }

  async function runAction(action: MobilePageActionItem) {
    if (action.disabled || action.loading || actionHandoffPending.value) return;
    if (action.menuNavigation) {
      emit('action', action);
      await nextTick();
      actionsRef.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
      return;
    }
    actionHandoffPending.value = true;
    const visuallyClosed = waitForVisualClose();
    try {
      // 抽屉与下一层弹框都使用移动端 history 占位。若同一轮先关抽屉再开弹框，
      // 抽屉异步触发的 history.back() 可能把刚注册的弹框一起弹掉，表现为弹框偶发闪退。
      // 路由切换还必须等抽屉 Teleport 子树完成退场，否则 Vue 会在切页卸载时与退场渲染竞争。
      await closeCurrentMobileOverlayThen(
        () => emit('update:open', false),
        async () => {
          await visuallyClosed;
          emit('action', action);
        },
      );
    } finally {
      actionHandoffPending.value = false;
    }
  }

  onBeforeUnmount(handleAfterClose);
</script>

<style scoped lang="less">
  @import './mobilePageActions.less';

  .mobile-page-actions__object-icon {
    flex: none;
    margin-right: var(--ui-space-8, 8px);
  }
  .mobile-page-actions__object-icon + :deep(.b-drawer-title) {
    flex: 1;
  }
  .mobile-page-actions.is-plain {
    gap: 0;
    .mobile-page-actions__item {
      --mobile-action-bg: transparent;
      padding-inline: var(--ui-space-4, 4px);
      border-color: transparent;
      &:active {
        --mobile-action-bg: var(--workspace-hover);
      }
    }
  }
</style>
