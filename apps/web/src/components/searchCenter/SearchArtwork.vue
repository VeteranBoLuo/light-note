<template>
  <span aria-hidden="true" class="search-art" :class="[item.type, { badge, local, alternate }]">
    <BookmarkFavicon
      v-if="item.type === 'bookmark' && item.origin !== 'public' && item.iconUrl && (badge || !local)"
      :src="item.iconUrl"
      :bookmark-id="item.id"
      :tile-size="badge ? 24 : 34"
      :size="badge ? 19 : 26"
    />
    <SvgIcon v-else-if="badge || (item.type === 'file' && !extension)" :src="getSearchTypeIcon(item.type)" size="16" />
    <strong v-if="!badge && item.type === 'bookmark' && !local">{{ item.domain || item.title }}</strong>
    <strong v-if="!badge && item.type === 'file' && extension">{{ extension }}</strong>
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { fileExtensionLabel } from '@/constants/cloudFileCategory';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import type { DisplaySearchItem } from './searchUtils';
  import { getSearchTypeIcon } from './searchMeta';

  const props = defineProps<{ item: DisplaySearchItem; badge?: boolean }>();
  const local = computed(() => ['localhost', '127.0.0.1', location.hostname].includes(props.item.domain));
  const alternate = computed(() => Array.from(props.item.id).reduce((n, c) => n + c.charCodeAt(0), 0) % 2 === 1);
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
      background: var(--workspace-note-selected) url('@/assets/profile-backgrounds/coast.webp') center 55% / cover;
      &.alternate {
        background-image: url('@/assets/profile-backgrounds/mountains.webp');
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
    &.todo:not(.badge) {
      background: var(--chip-todo-bg) url('@/assets/workshop/desk.webp') center/cover;
    }
  }
  [data-theme='night'] .search-art.bookmark.local:not(.badge) {
    background: var(--workspace-content) url('@/assets/workshop/book-night.webp') center/contain no-repeat;
  }
  [data-theme='night'] .search-art.todo:not(.badge) {
    background-image: url('@/assets/workshop/desk-night.webp');
  }
</style>
