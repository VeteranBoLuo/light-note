<template>
  <span aria-hidden="true" class="search-art" :class="[item.type, cover, { badge, local }]">
    <ManagedImagePreview
      v-if="!badge && item.type === 'file' && item.origin !== 'public' && item.category === 'image' && item.id"
      :key="item.id + ':' + item.updatedAtMs"
      :revisit-key="previewRevisitKey(item.id, item.updatedAtMs)"
      class="file-cover"
      :source="{ sourceType: 'cloud_file', sourceId: item.id }"
      :initial="item.raw?.imagePreview"
      alt=""
    >
      <template #fallback
        ><strong>{{ extension || getSearchTypeLabel(t, 'file') }}</strong></template
      >
    </ManagedImagePreview>
    <BookmarkFavicon
      v-else-if="item.type === 'bookmark' && item.origin !== 'public' && item.iconUrl && (badge || !local)"
      :src="item.iconUrl"
      :bookmark-id="item.id"
      :tile-size="badge ? 24 : 34"
      :size="badge ? 19 : 26"
    />
    <SvgIcon v-else-if="badge || (item.type === 'file' && !extension)" :src="getSearchTypeIcon(item.type)" size="16" />
    <strong v-else-if="!badge && item.type === 'file' && extension">{{ extension }}</strong>
    <strong v-if="!badge && item.type === 'bookmark' && !local">{{ item.domain || item.title }}</strong>
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { fileExtensionLabel } from '@/constants/cloudFileCategory';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import type { DisplaySearchItem } from './searchUtils';
  import { previewRevisitKey } from '@/components/imagePreview/previewRevisit';
  import ManagedImagePreview from '@/components/imagePreview/ManagedImagePreview.vue';
  import { useI18n } from 'vue-i18n';
  import { getSearchTypeLabel, getSearchTypeIcon } from './searchMeta';

  const props = defineProps<{ item: DisplaySearchItem; badge?: boolean }>();
  const local = computed(() => ['localhost', '127.0.0.1', location.hostname].includes(props.item.domain));
  const { t } = useI18n();
  const cover = computed(() => {
    if (props.badge || props.item.type !== 'note') return '';
    // 搜索接口没有笔记封面。用同一结果集的原始顺序分配本地插画，列表与预览保持一致。
    return ['coast', 'mountains', 'sky', 'fountain'][props.item.originalIndex % 4];
  });
  const extension = computed(() => fileExtensionLabel(props.item.title, props.item.raw?.ext || props.item.raw?.suffix));
</script>

<style scoped lang="less">
  .search-art {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    overflow: hidden;
    gap: var(--ui-space-4, 4px);
    flex: none;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border-radius: 10px;
    font-size: var(--ui-font-15, 15px);
    strong {
      max-width: 86%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 1.4;
      letter-spacing: 0.02em;
    }
    &.file {
      color: var(--workspace-file-text);
      background: var(--workspace-file-selected);
    }
    &.note {
      color: var(--workspace-note-text);
      background: var(--workspace-note-selected);
    }
    &.todo {
      color: var(--chip-todo-fg);
      background: var(--chip-todo-bg);
    }
    &.badge {
      width: var(--ui-layout-24, 24px);
      height: var(--ui-layout-24, 24px);
      border-radius: 6px;
    }
    &.note:not(.badge) {
      background: var(--workspace-note-selected) url('@/assets/profile-backgrounds/coast-thumb.webp') center 55% / cover;
      &.mountains {
        background-image: url('@/assets/profile-backgrounds/mountains-thumb.webp');
      }
      &.sky {
        background-image: url('@/assets/profile-backgrounds/sky-thumb.webp');
      }
      &.fountain {
        background-image: url('@/assets/profile-backgrounds/fountain-thumb.webp');
      }
    }
    &.bookmark:not(.badge) {
      background: linear-gradient(135deg, var(--workspace-purple-selected), var(--workspace-tag-selected));
      &.local {
        background: white url('@/assets/workshop/book.webp') center/contain no-repeat;
      }

      &:not(.local) {
        background:
          radial-gradient(ellipse at 104% 120%, var(--workspace-tag-selected) 0 36%, transparent 36.5%),
          linear-gradient(55deg, var(--workspace-note-selected) 24%, var(--workspace-purple-selected) 24.5%);
        .bookmark-favicon {
          background: var(--workspace-content);
        }
      }
    }
    &.file:not(.badge) {
      background:
        linear-gradient(40deg, transparent 55%, #ffffff20 55% 68%, transparent 68% 74%, #ffffff20 74%),
        linear-gradient(115deg, var(--primary-color), var(--resource-bookmark-color));
      color: var(--primary-btn-color, white);
      font-size: var(--ui-font-22, 22px);
    }
    .file-cover {
      width: 100%;
      height: 100%;
      &[data-preview-state='queued'],
      &[data-preview-state='processing'],
      &[data-preview-state='ready'] {
        background: var(--workspace-hover);
        strong {
          display: none;
        }
      }
    }
  }
  [data-theme='night'] .search-art.bookmark.local:not(.badge) {
    background: var(--workspace-content) url('@/assets/workshop/book-night.webp') center/contain no-repeat;
  }
</style>
