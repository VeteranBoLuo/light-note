<template>
  <span class="trash-tile" :class="[`is-${item.resourceType}`, { 'is-image': thumbnail, 'is-site': siteIcon }]">
    <img v-if="thumbnail" :src="thumbnail" alt="" loading="lazy" decoding="async" @error="failedUrl = thumbnail" />
    <BookmarkFavicon v-else-if="siteIcon" :src="siteIcon" :bookmark-id="item.id" :size="20" :tile-size="34" />
    <SvgIcon v-else :src="source" :size="item.resourceType === 'file' ? 22 : 20" aria-hidden="true" />
  </span>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { getFileIcon } from '@/utils/fileIcon';
  import type { TrashItem } from '@/utils/trashPresentation';
  /** 行首标识：图片用缩略图，书签用网站图标，其余用类型图标。 */
  const props = defineProps<{ item: TrashItem }>();
  const failedUrl = ref('');
  const thumbnail = computed(() => {
    const url = props.item.resourceType === 'file' ? props.item.imagePreview?.url || '' : '';
    return url === failedUrl.value ? '' : url;
  });
  const siteIcon = computed(() => (props.item.resourceType === 'bookmark' ? props.item.iconUrl || '' : ''));
  const source = computed(() => {
    const { resourceType: type, name, fileType } = props.item;
    if (type === 'file') return getFileIcon({ fileName: name, fileType });
    return type === 'todo' ? icon.todoWorkspace.checkSquare : icon.resource[type];
  });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .trash-tile {
    display: grid;
    flex: none;
    place-items: center;
    width: .ui-layout(36px) [];
    height: .ui-layout(36px) [];
    overflow: hidden;
    border-radius: 9px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .trash-tile.is-note {
    color: var(--workspace-note-text);
    background: var(--workspace-note-selected);
  }
  .trash-tile.is-file {
    color: var(--workspace-file-text);
    background: var(--workspace-file-selected);
  }
  .trash-tile.is-todo {
    color: var(--chip-todo-fg);
    background: var(--chip-todo-bg);
  }
  .trash-tile.is-site {
    box-sizing: border-box;
    border: 1px solid var(--workspace-border);
    background: var(--workspace-content);
  }
  .trash-tile.is-image {
    background: var(--workspace-canvas);
  }
  .trash-tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .trash-tile.is-site :deep(img) {
    object-fit: contain;
  }
  @media (max-width: 767px) {
    .trash-tile {
      width: .ui-layout(40px) [];
      height: .ui-layout(40px) [];
      border-radius: 10px;
    }
  }
</style>
