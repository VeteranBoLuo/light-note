<template>
  <Teleport to="body">
    <!-- 移动端与复选框、列表留白同帧退出，避免工具栏离场期间底层布局先恢复。 -->
    <Transition name="resource-batch-action-bar" :css="!mobile">
      <MobileStickyActionBar
        ref="mobileBarRef"
        v-if="open && mobile"
        class="resource-batch-action-bar--mobile"
        :class="{
          'has-selection-session': !!selectionModule,
          'has-project-action': (showMobileProject && canAddProject) || !!$slots['mobile-actions'] || !!rangeSelection,
        }"
        :above-navigation="aboveNavigation"
        :aria-busy="selectionStore?.busy || undefined"
      >
        <div class="resource-batch-action-bar__selection">
          <span v-if="$slots.leading" class="resource-batch-action-bar__leading">
            <slot name="leading" />
          </span>
          <BButton
            v-if="selectionModule"
            class="resource-batch-action-bar__copy resource-batch-action-bar__review"
            :disabled="rangeSelection?.selecting"
            @click="selectionStore.reviewOpen = true"
          >
            <strong>{{ summary }}</strong>
            <small
              v-if="selectionScopeDetail"
              :class="{
                'is-selection-hint':
                  !!rangeSelection?.selecting || (selectionHint && selectionScopeDetail === selectionHint),
              }"
              role="status"
              aria-live="polite"
              >{{ selectionScopeDetail }}</small
            >
          </BButton>
          <div v-else class="resource-batch-action-bar__copy" role="status" aria-live="polite">
            <strong>{{ summary }}</strong>
            <small v-if="rangeHint || detail" :class="{ 'is-selection-hint': !!rangeHint }">{{
              rangeHint || detail
            }}</small>
          </div>
        </div>
        <BButton
          v-if="showMobileProject && canAddProject"
          :disabled="!!selectionStore?.busy || rangeSelection?.selecting"
          @click="addToProject"
          >{{ translate('toolbox.project.join') }}</BButton
        >
        <RangeSelectionToggle v-if="rangeSelection" :controller="rangeSelection" />
        <slot name="mobile-actions" />
        <BButton
          v-if="showMore"
          class="resource-batch-action-bar__mobile-more"
          :disabled="moreDisabled || !!selectionStore?.busy || rangeSelection?.selecting"
          @click="emit('more')"
        >
          <SvgIcon :src="icon.common.more" size="17" aria-hidden="true" />
          <span>{{ moreLabel }}</span>
        </BButton>
        <BTooltip
          v-if="showPrimary && showMobilePrimary"
          :title="primaryDisabledReason"
          :disabled="!primaryDisabledReason"
        >
          <span class="resource-batch-action-bar__tooltip-anchor">
            <BButton
              class="resource-batch-action-bar__primary"
              type="primary"
              :disabled="primaryDisabled || !!selectionStore?.busy || rangeSelection?.selecting"
              :loading="primaryLoading"
              @click="emit('primary')"
            >
              <SvgIcon :src="primaryIcon || icon.common.magicWand" size="17" aria-hidden="true" />
              <span>{{ primaryLabel }}</span>
            </BButton>
          </span>
        </BTooltip>
      </MobileStickyActionBar>

      <div
        v-else-if="open"
        class="resource-batch-action-bar"
        :style="center ? { left: center } : undefined"
        role="toolbar"
        :aria-label="ariaLabel"
        :aria-busy="selectionStore?.busy || undefined"
      >
        <RangeSelectionHint v-if="rangeSelection" :controller="rangeSelection" />
        <div class="resource-batch-action-bar__selection">
          <span class="resource-batch-action-bar__leading" :aria-hidden="$slots.leading ? undefined : 'true'">
            <slot name="leading">
              <SvgIcon :src="icon.ai.materials" size="18" />
            </slot>
          </span>
          <BButton
            v-if="selectionModule"
            class="resource-batch-action-bar__copy resource-batch-action-bar__review"
            @click="selectionStore.reviewOpen = true"
          >
            <strong>{{ summary }}</strong>
            <small v-if="selectionScopeDetail" role="status" aria-live="polite">{{ selectionScopeDetail }}</small>
          </BButton>
          <div v-else class="resource-batch-action-bar__copy" role="status" aria-live="polite">
            <strong>{{ summary }}</strong>
            <small v-if="detail">{{ detail }}</small>
          </div>
        </div>
        <div
          class="resource-batch-action-bar__actions"
          :inert="selectionStore?.busy || undefined"
          :aria-disabled="selectionStore?.busy || undefined"
        >
          <BButton v-if="canAddProject" @click="addToProject">{{ translate('toolbox.project.join') }}</BButton>
          <slot name="actions" />
        </div>
        <BButton
          v-if="showClear"
          class="resource-batch-action-bar__clear"
          :disabled="!!selectionStore?.busy"
          @click="
            rangeSelection?.reset();
            emit('clear');
          "
        >
          {{ clearLabel }}
        </BButton>
        <BTooltip v-if="showPrimary" :title="primaryDisabledReason" :disabled="!primaryDisabledReason">
          <span class="resource-batch-action-bar__tooltip-anchor">
            <BButton
              class="resource-batch-action-bar__primary"
              type="primary"
              :disabled="primaryDisabled || !!selectionStore?.busy"
              :loading="primaryLoading"
              @click="emit('primary')"
            >
              <SvgIcon :src="primaryIcon || icon.common.magicWand" size="17" aria-hidden="true" />
              <span>{{ primaryLabel }}</span>
            </BButton>
          </span>
        </BTooltip>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
  import { useProjectResourceAction } from '@/composables/useProjectResourceAction';
  import { computed, onBeforeUnmount, ref, watch, type ComponentPublicInstance } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useResourceSelectionStore, type SelectionModule } from '@/store/resourceSelection';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobileStickyActionBar from '@/components/mobile/MobileStickyActionBar.vue';
  import icon from '@/config/icon';
  import RangeSelectionToggle from './RangeSelectionToggle.vue';
  import RangeSelectionHint from './RangeSelectionHint.vue';
  import type { RangeSelectionController } from '@/composables/useRangeSelection';

  const props = withDefaults(
    defineProps<{
      open: boolean;
      selectionModule?: SelectionModule;
      selectionVisibleCount?: number;
      mobile?: boolean;
      summary: string;
      detail?: string;
      selectionHint?: string;
      rangeSelection?: RangeSelectionController;
      ariaLabel?: string;
      clearLabel: string;
      primaryLabel: string;
      moreLabel: string;
      moreDisabled?: boolean;
      showClear?: boolean;
      showMore?: boolean;
      showPrimary?: boolean;
      showMobilePrimary?: boolean;
      showMobileProject?: boolean;
      primaryIcon?: string;
      primaryDisabled?: boolean;
      primaryDisabledReason?: string;
      primaryLoading?: boolean;
      aboveNavigation?: boolean;
      /** 桌面批量栏的水平中心，默认居中于窗口；左右分栏的页面可居中到内容区。 */
      center?: string;
    }>(),
    {
      mobile: false,
      selectionVisibleCount: 0,
      detail: '',
      selectionHint: '',
      ariaLabel: '',
      showClear: true,
      showMore: true,
      moreDisabled: false,
      showPrimary: true,
      showMobilePrimary: true,
      showMobileProject: true,
      primaryIcon: '',
      primaryDisabled: false,
      primaryDisabledReason: '',
      primaryLoading: false,
      aboveNavigation: true,
    },
  );

  const selectionStore = props.selectionModule ? useResourceSelectionStore() : null;
  const translate = useI18n().t;
  const rangeHint = computed(() => (props.rangeSelection?.hintKey ? translate(props.rangeSelection.hintKey) : ''));
  // busy 也包含已打开的移动/标签操作层，只锁选择，不改变底栏尺寸或启动无关主动作的加载态。
  const selectionScopeDetail = computed(() =>
    selectionStore?.pendingReconcile
      ? translate('resourceSelection.pending')
      : selectionStore?.query
        ? translate('resourceSelection.allMatching')
        : props.selectionHint || rangeHint.value,
  );
  const mobileBarRef = ref<ComponentPublicInstance | null>(null);
  let barObserver: ResizeObserver | undefined;
  const measureBar = () => {
    const element = mobileBarRef.value?.$el;
    props.rangeSelection?.setInset(
      element instanceof HTMLElement ? window.innerHeight - element.getBoundingClientRect().top : 0,
    );
  };
  watch(
    () => [props.open, props.mobile, props.rangeSelection, props.aboveNavigation, mobileBarRef.value],
    () => {
      barObserver?.disconnect();
      measureBar();
      const element = mobileBarRef.value?.$el;
      if (props.rangeSelection && element instanceof HTMLElement && typeof ResizeObserver !== 'undefined') {
        barObserver = new ResizeObserver(measureBar);
        barObserver.observe(element);
      }
    },
    { flush: 'post' },
  );
  window.addEventListener('resize', measureBar);
  onBeforeUnmount(() => {
    barObserver?.disconnect();
    window.removeEventListener('resize', measureBar);
  });

  const { canJoinProject, joinProject } = useProjectResourceAction();
  const canAddProject = computed(
    () =>
      canJoinProject.value &&
      selectionStore?.module === props.selectionModule &&
      !selectionStore?.query &&
      !!selectionStore?.items.length,
  );
  function addToProject() {
    if (canAddProject.value && !selectionStore?.busy) joinProject(selectionStore!.items, 'resource_batch');
  }

  const emit = defineEmits<{
    clear: [];
    more: [];
    primary: [];
  }>();
</script>

<style scoped lang="less">
  .resource-batch-action-bar__review {
    text-align: left;
    height: auto;
    align-items: flex-start;
    flex-direction: column;
    background: transparent;
  }
  .resource-batch-action-bar__review.b_btn {
    min-height: var(--ui-control-32, 32px);
    padding: var(--ui-space-6, 6px) var(--ui-space-16, 16px);
    border-radius: 8px;
  }
  .resource-batch-action-bar {
    position: fixed;
    z-index: 180;
    right: 24px;
    bottom: max(24px, env(safe-area-inset-bottom));
    left: 50%;
    width: max-content;
    max-width: calc(100vw - 48px);
    min-height: var(--ui-control-50, 50px);
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-5, 5px) var(--ui-space-7, 7px) var(--ui-space-5, 5px) var(--ui-space-9, 9px);
    border: 1px solid var(--surface-border-color);
    border-radius: 15px;
    background: var(--card-background);
    box-shadow: var(--surface-raised-shadow);
    color: var(--text-color);
    transform: translateX(-50%);
  }

  .resource-batch-action-bar__selection {
    min-width: var(--ui-layout-176, 176px);
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .resource-batch-action-bar__leading {
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    flex: 0 0 var(--ui-layout-28, 28px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--surface-border-color);
    border-radius: 9px;
    background: var(--workspace-panel-bg-color);
    color: var(--primary-color);
  }

  .resource-batch-action-bar__copy {
    min-width: 0;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    line-height: 1.35;
  }

  .resource-batch-action-bar__copy strong,
  .resource-batch-action-bar__copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-batch-action-bar__copy strong {
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
  }

  .resource-batch-action-bar__copy small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .resource-batch-action-bar__actions {
    min-width: 0;
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }

  .resource-batch-action-bar__actions > :deep(*),
  .resource-batch-action-bar__clear,
  .resource-batch-action-bar > :deep(.b-tooltip-wrap) {
    flex-shrink: 0;
  }

  .resource-batch-action-bar__actions :deep(.b_btn),
  .resource-batch-action-bar__clear,
  .resource-batch-action-bar__primary {
    min-height: var(--ui-control-32, 32px);
    border-radius: 8px;
    white-space: nowrap;
  }

  .resource-batch-action-bar__actions :deep(.batch-action-delete.b_btn:is(:enabled, .loading)),
  .resource-batch-action-bar--mobile :deep(.batch-action-delete.b_btn:is(:enabled, .loading)) {
    color: var(--danger-color);
  }

  .resource-batch-action-bar__clear {
    background: var(--workspace-panel-bg-color);
  }

  .resource-batch-action-bar__primary {
    min-width: var(--ui-layout-116, 116px);
    gap: var(--ui-space-7, 7px);
  }

  .resource-batch-action-bar__primary,
  .resource-batch-action-bar__actions :deep(.b_btn),
  .resource-batch-action-bar--mobile :deep(.b_btn) {
    font-weight: 700;
  }

  .resource-batch-action-bar__tooltip-anchor {
    display: inline-flex;
  }

  .resource-batch-action-bar__tooltip-anchor > :deep(.b_btn) {
    width: 100%;
  }

  .resource-batch-action-bar--mobile.resource-batch-action-bar--mobile {
    gap: var(--ui-space-7, 7px);
  }

  .resource-batch-action-bar--mobile.has-project-action {
    flex-wrap: wrap;
  }
  .resource-batch-action-bar--mobile.has-project-action .resource-batch-action-bar__selection {
    flex: 1 0 100%;
  }
  .resource-batch-action-bar--mobile.has-project-action :deep(.b_btn) {
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .resource-batch-action-bar--mobile .resource-batch-action-bar__selection {
    min-width: 0;
    gap: var(--ui-space-4, 4px);
  }

  .resource-batch-action-bar--mobile .resource-batch-action-bar__leading {
    width: 44px;
    height: 44px;
    flex-basis: 44px;
    border: 0;
    background: transparent;
  }

  .resource-batch-action-bar--mobile .resource-batch-action-bar__leading :deep(.b-checkbox) {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    justify-content: center;
    padding: 0;
  }

  .resource-batch-action-bar--mobile .resource-batch-action-bar__copy {
    max-width: none;
  }

  .resource-batch-action-bar--mobile .resource-batch-action-bar__copy strong {
    font-size: var(--ui-font-13, 13px);
  }

  .resource-batch-action-bar--mobile .resource-batch-action-bar__copy small {
    display: none;
  }

  .resource-batch-action-bar--mobile.has-selection-session .resource-batch-action-bar__copy small {
    display: block;
    white-space: normal;
    font-size: var(--ui-font-10, 10px);
  }

  .resource-batch-action-bar--mobile .resource-batch-action-bar__copy small.is-selection-hint {
    display: block;
    white-space: normal;
    font-size: var(--ui-font-12, 12px);
  }

  .resource-batch-action-bar--mobile :deep(.b-tooltip-wrap) {
    min-width: 0;
    display: flex;
    flex: 1.25 1 0;
  }

  .resource-batch-action-bar--mobile .resource-batch-action-bar__tooltip-anchor {
    width: 100%;
  }

  .resource-batch-action-bar--mobile :deep(.batch-action-delete.b_btn) {
    gap: var(--ui-space-5, 5px);
  }
  .resource-batch-action-bar--mobile.has-project-action > :deep(.b_btn) {
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    line-height: 1.35;
  }
  .resource-batch-action-bar--mobile .resource-batch-action-bar__mobile-more {
    min-width: 96px;
    flex: 0 0 96px;
    gap: var(--ui-space-5, 5px);
  }

  .resource-batch-action-bar--mobile.has-project-action .resource-batch-action-bar__mobile-more {
    min-width: 0;
    flex: 1 1 0;
  }

  .resource-batch-action-bar--mobile .resource-batch-action-bar__primary {
    min-width: 0;
    gap: var(--ui-space-5, 5px);
  }

  .resource-batch-action-bar-enter-active,
  .resource-batch-action-bar-leave-active {
    transition:
      opacity 0.18s ease,
      transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .resource-batch-action-bar-enter-from,
  .resource-batch-action-bar-leave-to {
    opacity: 0;
    transform: translate(-50%, 16px);
  }

  .resource-batch-action-bar--mobile.resource-batch-action-bar-enter-from,
  .resource-batch-action-bar--mobile.resource-batch-action-bar-leave-to {
    transform: translateY(16px);
  }

  @media (max-width: 900px) and (min-width: 768px) {
    .resource-batch-action-bar {
      width: calc(100vw - 32px);
      gap: var(--ui-space-8, 8px);
    }

    .resource-batch-action-bar__selection {
      min-width: 150px;
    }

    .resource-batch-action-bar__primary {
      min-width: 128px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .resource-batch-action-bar-enter-active,
    .resource-batch-action-bar-leave-active {
      transition-duration: 0.01ms;
    }
  }

  :global(html.light-note-mobile-rendering .resource-batch-action-bar--mobile) {
    border-color: var(--surface-border-color);
    background: var(--card-background);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  }
</style>
