<template>
  <BookmarkFavicon
    v-if="item.kind === 'bookmarks'"
    :fallback-initial="item.title.replace(/[《「“【\s]/gu, '').slice(0, 1) || '·'"
    :size="20"
    :tile-size="22"
  />
  <SvgIcon v-else class="restore-icon" :class="`is-${format}`" :src="source" size="19" aria-hidden="true" />
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { normalizeNoteType } from '@lightnote/shared';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { getFileIcon } from '@/utils/fileIcon';
  import type { RestorePlan } from '@/utils/dataRestore/plan';

  /** 清单里每项的图标：笔记看格式，文件看类型，书签用标题首字。 */
  const props = defineProps<{ item: RestorePlan['extra'][number] }>();
  const NOTES: Record<string, string> = {
    markdown: icon.resource.noteMarkdown,
    html: icon.resource.noteHtml,
    drawing: icon.resource.noteDrawing,
  };
  const format = computed(() =>
    props.item.kind === 'notes' ? normalizeNoteType(props.item.format || 'html') : 'file',
  );
  const source = computed(() => NOTES[format.value] || getFileIcon({ fileName: props.item.title }));
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .restore-icon {
    flex: none;
    width: .ui-layout(22px) [];
    color: var(--workspace-note-stat);
  }
  .restore-icon.is-markdown {
    color: var(--note-format-markdown-color);
  }
  .restore-icon.is-drawing {
    color: var(--note-format-drawing-color);
  }
</style>
