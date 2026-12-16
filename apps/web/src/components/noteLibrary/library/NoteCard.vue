<template>
  <div
    @click="handleCardClick"
    @keydown.enter.self="handleCardClick"
    @pointerdown="prefetchNoteRoute"
    @focus="prefetchNoteRoute"
    class="note-card"
    :class="{
      'is-selected': selected,
      'is-batch-mode': batchMode,
      'is-text-preview': !isDrawingNote && !hasPreviewImage && !note.previewTable,
    }"
    role="button"
    tabindex="0"
    v-click-log="{ module: '笔记库', operation: `打开笔记【${note.title}】` }"
  >
    <div class="note-title-row">
      <NoteFormatBadge :type="note.type" expanded />
      <PinBadge v-if="note.isTop" />
      <InboxPendingBadge v-if="note.isPending" />
    </div>
    <div class="note-title" :title="note.title">{{ note.title || $t('note.untitled') }}</div>
    <NoteParentLink
      v-if="parentPathText && parentTargetId"
      class="note-parent-path"
      :path-text="parentPathText"
      :path="note.path"
      :parent-id="parentTargetId"
      @activate="handleParentActivate"
    />
    <div class="note-preview-body" :class="{ 'has-image': hasPreviewImage }">
      <DrawingNoteThumbnail
        v-if="isDrawingNote"
        :note-id="String(note.id || '')"
        :revision="Number(note.revision || 0)"
        :content="drawingPreviewContent"
      />
      <template v-else-if="hasPreviewImage">
        <div v-if="previewTextBeforeImage" class="note-content note-content--segment">
          {{ previewTextBeforeImage }}
        </div>
        <div class="note-preview-media">
          <ManagedImagePreview
            class="note-preview-image is-loaded"
            :source="{ sourceType: 'note', sourceId: String(note.id) }"
            :initial="note.imagePreview"
          />
        </div>
        <div v-if="previewTextAfterImage" class="note-content note-content--segment">
          {{ previewTextAfterImage }}
        </div>
      </template>
      <NoteCardTablePreview v-else-if="note.previewTable" :preview="note.previewTable" />
      <div v-else class="note-content">{{ summary }}</div>
    </div>
    <div class="note-footer">
      <div class="note-footer-chips">
        <div class="note-tags" v-if="note.tags && note.tags.length">
          <ResourceTagChip
            :key="tag.id || tag.name"
            v-for="tag in visibleTags"
            :tag="tag"
            show-detail-corner
            max-width="var(--ui-layout-96, 96px)"
            @click.stop="handleTagClick(tag)"
            @detail="handleTagDetail(tag)"
            v-click-log="{ module: '笔记库', operation: `筛选标签【${tag.name}】` }"
          />
          <BChip
            v-if="hiddenTagCount > 0"
            class="tag-more"
            tone="neutral"
            size="small"
            :title="hiddenTagsLabel"
            @click.stop="handlePassiveChipClick"
          >
            +{{ hiddenTagCount }}
          </BChip>
        </div>
        <div v-else class="note-tags note-tags--empty"></div>
        <BButton v-if="childCount" class="note-child-count" @click.stop="handleChildPagesClick">
          <span>{{ $t('note.childPages', { count: childCount }) }}</span>
          <SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true" />
        </BButton>
      </div>
      <div class="note-time" :title="note.updateTime || note.createTime">{{ cardTime }}</div>
    </div>
    <div v-if="batchMode" class="note-select-control">
      <b-checkbox
        :checked="selected"
        :disabled="selectionDisabled"
        @update:checked="(value) => emit('update:selected', value)"
        @click.stop
      />
    </div>
    <div v-else-if="bookmark.isMobile" class="note-mobile-actions" @click.stop>
      <BButton class="note-more-button" :aria-label="$t('common.more')" @click="emit('action', 'more')">
        <span class="note-more-button__visual">
          <SvgIcon :src="icon.common.more" size="18" />
        </span>
      </BButton>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, defineAsyncComponent, ref, watch } from 'vue';
  import router from '@/router';
  import { hasNoteImage, useNotePreviewTime } from './notePreview';
  import { bookmarkStore, useUserStore } from '@/store';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import InboxPendingBadge from '@/components/inbox/InboxPendingBadge.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import PinBadge from '@/components/base/PinBadge.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import NoteFormatBadge from '@/components/noteLibrary/library/NoteFormatBadge.vue';
  import NoteCardTablePreview from '@/components/noteLibrary/library/NoteCardTablePreview.vue';
  import NoteParentLink from '@/components/noteLibrary/library/NoteParentLink.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import { useNoteCardPreview } from '@/composables/useNoteSummary';
  import ManagedImagePreview from '@/components/imagePreview/ManagedImagePreview.vue';
  import { getNoteParentPathText, getNoteParentTargetId } from '@/utils/noteTree';
  import { prefetchResolvedRoute } from '@/utils/routePrefetch';
  import { prefetchNoteDetail } from '@/api/noteDetailPrefetch';
  const DrawingNoteThumbnail = defineAsyncComponent(
    () => import('@/components/noteLibrary/drawing/DrawingNoteThumbnail.vue'),
  );
  const props = withDefaults(
    defineProps<{
      note: any;
      selected?: boolean;
      selectionDisabled?: boolean;
      batchMode?: boolean;
      treeReadEnabled?: boolean;
      treeWriteEnabled?: boolean;
    }>(),
    {
      batchMode: false,
      treeReadEnabled: true,
      treeWriteEnabled: true,
    },
  );

  // 正文与首图顺序共用一次安全解析；图片仍只加载服务端生成的压缩缩略图。
  const {
    summary,
    beforeImage: previewTextBeforeImage,
    afterImage: previewTextAfterImage,
  } = useNoteCardPreview(() => props.note, { maxLength: 300 });

  const cardTime = useNotePreviewTime(() => props.note.updateTime || props.note.createTime);
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const emit = defineEmits<{
    'update:selected': [value: boolean];
    open: [];
    openParent: [noteId: string];
    nodeTypeChange: [tag: any];
    action: [
      action:
        | 'more'
        | 'toggleTop'
        | 'relateTags'
        | 'toggleInbox'
        | 'enterDirectory'
        | 'createChild'
        | 'attach'
        | 'move'
        | 'delete',
    ];
  }>();
  const childCount = computed(() => (props.treeReadEnabled ? Math.max(0, Number(props.note?.childCount || 0)) : 0));
  const isDrawingNote = computed(() => props.note?.type === 'drawing');
  const drawingPreviewContent = computed(() => String(props.note?.content || props.note?.previewSummary || '').trim());
  const parentPathText = computed(() => getNoteParentPathText(props.note || {}));
  const parentTargetId = computed(() => getNoteParentTargetId(props.note || {}));
  const hasPreviewImage = computed(() => hasNoteImage(props.note));

  const MAX_VISIBLE_TAGS = 3;
  const visibleTags = computed(() => (props.note.tags || []).slice(0, MAX_VISIBLE_TAGS));
  const hiddenTagCount = computed(() => Math.max(0, (props.note.tags || []).length - MAX_VISIBLE_TAGS));
  const hiddenTagsLabel = computed(() =>
    (props.note.tags || [])
      .slice(MAX_VISIBLE_TAGS)
      .map((t: any) => t.name)
      .join('、'),
  );

  function toggleBatchSelection() {
    if (!props.selectionDisabled) emit('update:selected', !props.selected);
  }

  function handleParentActivate(noteId: string) {
    if (props.batchMode) {
      toggleBatchSelection();
      return;
    }
    emit('openParent', noteId);
  }

  function handleTagClick(tag: any) {
    if (props.batchMode) {
      toggleBatchSelection();
      return;
    }
    emit('nodeTypeChange', tag);
  }

  function handleTagDetail(tag: any) {
    if (props.batchMode) {
      toggleBatchSelection();
      return;
    }
    if (!tag?.id) return;
    router.push(`/tag/${tag.id}`);
  }

  function handlePassiveChipClick() {
    if (props.batchMode) toggleBatchSelection();
  }

  function handleChildPagesClick() {
    if (props.batchMode) {
      toggleBatchSelection();
      return;
    }
    emit('action', 'enterDirectory');
  }

  function handleCardClick() {
    if (props.batchMode) {
      toggleBatchSelection();
      return;
    }
    emit('open');
  }

  function prefetchNoteRoute() {
    if (props.batchMode || !props.note?.id) return;
    prefetchNoteDetail(user, String(props.note.id));
    if (!bookmark.isMobile) return;
    void prefetchResolvedRoute(router, { name: 'noteDetail', params: { id: props.note.id } }).catch(() => {
      // 正式点击仍会重试并显示全局导航反馈。
    });
  }
</script>

<style lang="less" scoped>
  .note-card {
    --note-card-bg: var(--workspace-content);
    display: flex;
    flex-direction: column;
    height: var(--note-card-height, var(--ui-card-260, 260px));
    position: relative;
    border-radius: 12px;
    border: 1px solid var(--workspace-border);
    padding: var(--ui-space-16, 16px);
    box-sizing: border-box;
    cursor: pointer;
    background: var(--note-card-bg);
    overflow: hidden;
    transition:
      box-shadow 0.2s ease,
      border-color 0.2s ease,
      background 0.2s ease;

    &:hover,
    &:focus-visible {
      box-shadow: var(--surface-hover-shadow);
      border-color: color-mix(in srgb, var(--resource-note-color, #00a884) 34%, var(--workspace-border));
    }

    @media (hover: none) and (pointer: coarse) {
      &:active {
        border-color: var(--resource-note-color, #00a884);
        background: var(--surface-hover-bg, var(--primary-btn-h-bg-color));
      }
    }

    &.is-batch-mode {
      .note-select-control {
        opacity: 1;
        visibility: visible;
        pointer-events: auto;
      }
    }

    &.is-selected {
      --note-card-bg: color-mix(in srgb, var(--resource-note-color, #00a884) 4%, var(--card-background));
      border-color: color-mix(in srgb, var(--resource-note-color, #00a884) 62%, var(--workspace-border));
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--resource-note-color, #00a884) 18%, transparent);
    }

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--resource-note-color, #00a884) 56%, transparent);
      outline-offset: 2px;
    }
  }

  .note-title-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding-right: var(--ui-space-28, 28px);
    min-width: 0;
  }

  .note-title {
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
    line-height: var(--ui-layout-24, 24px);
    color: var(--text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: none;
    margin-top: var(--ui-space-9, 9px);
    min-width: 0;
    max-width: 100%;
  }

  .note-preview-body {
    display: block;
    flex: 1 1 auto;
    min-height: 0;
    margin-top: var(--ui-space-10, 10px);
    overflow: hidden;
  }

  .note-content {
    position: relative;
    box-sizing: border-box;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.58;
    min-height: 0;
    overflow: hidden;
    max-height: 100%;
    // 摘要是纯文本,块级换行靠 pre-line 还原;长英文/URL 不许撑破卡片
    white-space: pre-line;
    word-break: break-word;
    overflow-wrap: break-word;

    // 底部渐变淡出，避免硬截断
    &::after {
      content: '';
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: var(--ui-layout-42, 42px);
      background: linear-gradient(to bottom, transparent, var(--note-card-bg));
      pointer-events: none;
    }

    &--segment {
      overflow: visible;
      max-height: none;

      &::after {
        display: none;
      }
    }
  }

  .note-preview-body:not(.has-image) .note-content {
    height: 100%;
  }

  .note-preview-body.has-image {
    display: flex;
    flex-direction: column;

    .note-content--segment {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      flex: 0 0 auto;
    }

    // 有图前摘要时优先保留图片空间；首图开篇时仍显示图后的摘要。
    .note-content + .note-preview-media + .note-content {
      display: none;
    }
  }

  .note-preview-media {
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    height: var(--ui-layout-112, 112px);
    overflow: hidden;
    border: 1px solid var(--workspace-border);
    border-radius: 9px;
    background: var(--surface-panel-bg);
    box-sizing: border-box;
  }

  .note-content + .note-preview-media,
  .note-preview-media + .note-content {
    margin-top: var(--ui-space-8, 8px);
  }

  .note-preview-image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transition: opacity 0.18s ease;

    &.is-loaded {
      opacity: 1;
    }
  }

  .note-parent-path {
    flex: 0 0 auto;
    margin-top: var(--ui-space-8, 8px);
    width: fit-content;
    max-width: 100%;
  }

  .note-footer {
    flex: 0 0 auto;
    margin-top: auto;
    padding-top: var(--ui-space-12, 12px);
    min-height: var(--ui-layout-26, 26px);
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-6, 6px);
    align-items: end;
  }

  .note-tags {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    gap: var(--ui-space-6, 6px);
    flex-wrap: nowrap;
    width: auto;
    // padding-top 是给 hover 时上溢的角标留的(本行 overflow: hidden),
    // 原来用等量负 margin 抵消掉了,标签因此贴着正文;去掉负值让标签落到正文与日期中间。
    padding: var(--ui-space-7, 7px) var(--ui-space-7, 7px) 0 0;
    box-sizing: border-box;
    min-height: var(--ui-layout-24, 24px);
    overflow: hidden;
    align-items: center;
    margin: 0;

    &--empty {
      padding-top: 0;
      margin-top: 0;
      visibility: hidden;
    }
  }

  .note-time {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    white-space: nowrap;
    line-height: var(--ui-layout-18, 18px);
    text-align: right;
    align-self: flex-end;
  }

  .note-footer-chips {
    min-width: 0;
    display: flex;
    align-items: flex-end;
    gap: var(--ui-space-8, 8px);
  }

  .note-child-count {
    flex: 0 0 auto;
    margin-bottom: 0;
    min-width: 0;
    height: var(--ui-control-24, 24px);
    padding: 0 var(--ui-space-6, 6px);
    gap: var(--ui-space-3, 3px);
    border: 1px solid var(--workspace-border);
    border-radius: 7px;
    color: var(--resource-note-color, #00a884);
    background: transparent;
    font-size: var(--ui-font-11, 11px);
  }

  .note-select-control {
    --primary-color: var(--resource-note-color, #00a884);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    position: absolute;
    right: var(--ui-space-14, 14px);
    z-index: 2;
    transition:
      opacity 0.16s ease,
      visibility 0.16s ease;
  }

  .note-mobile-actions {
    position: absolute;
    top: 6px;
    right: 12px;
    z-index: 3;
  }

  .note-mobile-actions > .note-more-button {
    width: 30px;
    min-width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 8px;
    color: var(--desc-color);
    background: transparent;
  }

  .note-more-button__visual {
    width: 30px;
    height: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    background: var(--primary-btn-bg-color);
    transition: background-color 0.2s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .note-mobile-actions > .note-more-button:hover .note-more-button__visual {
      background: var(--primary-btn-h-bg-color);
    }
  }

  @media (max-width: 1023px) {
    /* 44px 只承担触控热区，可见灰块仍保持 30px。 */
    .note-mobile-actions > .note-more-button {
      width: 44px;
      min-width: 44px;
      height: 44px;
    }
    .note-card {
      border-color: var(--workspace-border) !important;
      box-shadow: none;
      min-width: 0;
      overflow: hidden;

      &:hover {
        transform: none;
        box-shadow: none;
      }
    }

    .note-title-row {
      padding-right: 44px;
    }

    .note-content {
      word-break: break-word;
      overflow-wrap: break-word;
    }

    .note-content::after {
      display: none;
    }
  }

  @media (max-width: 767px) {
    .note-card {
      width: 100%;
      max-width: 100%;
    }

    .note-content {
      min-width: 0;
    }

    .note-card.is-text-preview {
      height: auto;

      .note-preview-body .note-content {
        height: auto;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 4;
      }
    }
  }

  @container note-main (min-width: 760px) {
    .note-cover-item .note-card {
      padding-inline: var(--ui-space-20, 20px) 48%;
      padding-block: var(--ui-space-24, 24px);
      .note-preview-media {
        position: absolute;
        inset: 0 0 0 auto;
        width: 48%;
        height: 100%;
        margin: 0;
        border: none;
        border-radius: 0;
        mask-image: linear-gradient(to right, transparent, black 24%);
      }
      .note-preview-body.has-image .note-content--segment { -webkit-line-clamp: 4; }
      .note-title { font-size: var(--ui-font-18, 18px); }
      .note-select-control { background: var(--note-card-bg); border-radius: 5px; }
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .note-preview-image {
      transition: none;
    }
  }
</style>
