<template>
  <BTooltip :title="tooltip" :always="compact" :disabled="table && tone !== 'failed'">
    <BButton
      type="text"
      size="small"
      :icon-only="compact"
      class="bookmark-capability"
      :class="[`bookmark-capability--${tone}`, { 'bookmark-capability--compact': compact, 'bookmark-capability--table': table }]"
      :aria-label="tooltip"
      @click.stop="emit('click', $event)"
      @keydown.enter.prevent.stop="emit('click', $event)"
      @keydown.space.prevent.stop="emit('click', $event)"
    >
      <span class="bookmark-capability__icon" aria-hidden="true">
        <SvgIcon
          :src="glyph"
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
  import { hasArchiveBadge } from '@/composables/useBookmarkArchives';
  import type { BookmarkInterface } from '@/config/bookmarkCfg';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';

  const props = defineProps<{ bookmark: BookmarkInterface; compact?: boolean; table?: boolean }>();
  const { t, te } = useI18n();
  const tone = computed(() => {
    if (props.table && !hasArchiveBadge(props.bookmark)) return 'missing';
    const status = props.bookmark.archiveStatus;
    if (status === 'failed') return 'failed';
    return status && status !== 'succeeded' ? 'pending' : 'snapshot';
  });
  const glyph = computed(() => {
    if (tone.value === 'missing') return icon.common.plus;
    if (tone.value === 'pending') return props.table ? icon.common.time : icon.message.info;
    if (tone.value === 'failed') return props.table && props.bookmark.hasSnapshot ? icon.noteDetail.history : icon.message.warning;
    return icon.bookmarkManage.snapshot;
  });
  const label = computed(() => {
    if (tone.value === 'missing') return t('bookmarkMg.addArchive');
    if (props.table && tone.value === 'failed' && props.bookmark.hasSnapshot) return t('bookmarkMg.updateFailedShort');
    if (tone.value === 'failed') return t(props.bookmark.hasSnapshot ? 'bookmarkMg.badgeUpdateFailed' : 'bookmarkMg.badgeArchiveFailed');
    if (tone.value === 'pending') return t('bookmarkMg.reading');
    return t(props.bookmark.hasSummary ? 'bookmarkMg.readBoth' : 'bookmarkMg.readBody');
  });
  const tooltip = computed(() => {
    if (tone.value === 'missing') return label.value;
    if (tone.value === 'snapshot') return t(props.bookmark.hasSummary ? 'bookmarkMg.readBothHint' : 'bookmarkMg.readBody');
    if (tone.value === 'pending') return t(`bookmarkMg.archiveState_${props.bookmark.archiveStatus}`);
    const key = `bookmarkMg.archiveFailure.${props.bookmark.archiveReason}`;
    const status = props.bookmark.hasSnapshot ? t('bookmarkMg.badgeUpdateFailed') : label.value;
    return status + ' · ' + t(te(key) ? key : 'bookmarkMg.archiveFailureUnknown');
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
    &:not(.bookmark-capability--table):is(:active, :focus-visible) {
      color: var(--badge-color);
      background: var(--badge-bg);
    }
    @media (hover: hover) and (pointer: fine) {
      &:not(.bookmark-capability--table):not(:disabled):hover {
        color: var(--badge-color);
        background: var(--badge-bg);
        box-shadow: inset 0 0 0 1px currentColor;
      }
    }
  }

  .bookmark-capability--table.b_btn {
    &.bookmark-capability--missing, &.bookmark-capability--pending {
      --badge-color: var(--button-ghost-fg);
    }
    &.bookmark-capability--missing .bookmark-capability__icon {
      box-sizing: border-box;
      width: var(--ui-layout-14, 14px);
      height: var(--ui-layout-14, 14px);
      margin-inline: var(--ui-space-2, 2px);
      border: 1px solid currentColor;
      border-radius: 50%;
    }
    &:not(:disabled):is(:hover, :active, :focus-visible) {
      background: transparent;
      box-shadow: none;
      color: color-mix(in srgb, var(--badge-color) 65%, var(--text-color));
    }
    &:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: var(--ui-space-2, 2px);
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

  // 触屏保留 44px 点击区，只画出小块底色。
  @media (max-width: 767px), (hover: none) and (pointer: coarse) {
    .bookmark-capability--compact.b_btn {
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
      background: transparent;

      .bookmark-capability__icon {
        width: var(--ui-layout-30, 30px);
        height: var(--ui-layout-30, 30px);
        background: var(--badge-bg);
      }
    }
  }
</style>
