<template>
  <BTooltip :title="tooltip" :always="compact">
    <BButton
      type="text"
      size="small"
      :icon-only="compact"
      class="bookmark-capability"
      :class="[`bookmark-capability--${tone}`, { 'bookmark-capability--compact': compact }]"
      :aria-label="tooltip"
      @click.stop="emit('click', $event)"
      @keydown.enter.prevent.stop="emit('click', $event)"
      @keydown.space.prevent.stop="emit('click', $event)"
    >
      <span class="bookmark-capability__icon" aria-hidden="true">
        <SvgIcon
          :src="tone === 'failed' ? icon.message.warning : tone === 'pending' ? icon.message.info : bookmark.hasSummary ? icon.ai.summary : icon.bookmarkManage.snapshot"
          :size="compact ? 18 : 14"
        />
      </span>
      <span v-if="!compact" class="bookmark-capability__label">{{ label }}</span>
    </BButton>
  </BTooltip>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { BookmarkInterface } from '@/config/bookmarkCfg';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  const props = defineProps<{ bookmark: BookmarkInterface; compact?: boolean }>();
  const { t, te } = useI18n();
  const tone = computed(() => {
    const status = props.bookmark.archiveStatus;
    if (status === 'failed') return 'failed';
    return status && status !== 'succeeded' ? 'pending' : 'snapshot';
  });
  const label = computed(() => {
    if (tone.value === 'failed') return t(props.bookmark.hasSnapshot ? 'bookmarkMg.badgeUpdateFailed' : 'bookmarkMg.badgeArchiveFailed');
    if (tone.value === 'pending') return t('bookmarkMg.reading');
    return t(props.bookmark.hasSummary ? 'bookmarkMg.readBoth' : 'bookmarkMg.readBody');
  });
  const tooltip = computed(() => {
    if (tone.value === 'snapshot') return t(props.bookmark.hasSummary ? 'bookmarkMg.readBothHint' : 'bookmarkMg.readBody');
    if (tone.value === 'pending') return t(`bookmarkMg.archiveState_${props.bookmark.archiveStatus}`);
    const key = `bookmarkMg.archiveFailure.${props.bookmark.archiveReason}`;
    return label.value + ' · ' + t(te(key) ? key : 'bookmarkMg.archiveFailureUnknown');
  });

  const emit = defineEmits<{ click: [event: MouseEvent | KeyboardEvent] }>();
</script>

<style scoped lang="less">
  .bookmark-capability.b_btn {
    --badge-color: var(--workspace-purple-text);
    --badge-bg: var(--workspace-purple-selected);
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    min-height: var(--ui-control-24, 24px);
    padding: 0;
    border: 0;
    border-radius: 6px;
    color: var(--badge-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    &.bookmark-capability--failed {
      --badge-color: var(--chip-danger-fg);
      --badge-bg: var(--chip-danger-bg);
    }
    &.bookmark-capability--pending {
      --badge-color: var(--chip-pending-fg);
      --badge-bg: var(--chip-pending-bg);
    }
    &:is(:active, :focus-visible) {
      color: var(--badge-color);
      background: var(--badge-bg);
    }
    @media (hover: hover) and (pointer: fine) {
      &:not(:disabled):hover {
        color: var(--badge-color);
        background: var(--badge-bg);
        box-shadow: inset 0 0 0 1px currentColor;
      }
    }
  }

  .bookmark-capability--compact.b_btn {
    background: var(--badge-bg);
    width: var(--ui-control-25, 25px);
    min-width: var(--ui-control-25, 25px);
    height: var(--ui-control-25, 25px);
    min-height: var(--ui-control-25, 25px);
    justify-content: center;
    padding: 0;
    border-radius: 8px;
  }

  .bookmark-capability__icon {
    display: inline-flex;
    width: var(--ui-layout-17, 17px);
    height: var(--ui-layout-17, 17px);
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: transparent;
    flex: none;
  }

  .bookmark-capability--compact .bookmark-capability__icon {
    width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
    background: transparent;
  }

  .bookmark-capability__label {
    letter-spacing: 0.01em;
  }

  html.light-note-mobile-rendering .bookmark-capability {
    min-height: var(--ui-control-44, 44px);
  }
</style>
