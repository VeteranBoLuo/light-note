<template>
  <div
    class="note-list-item"
    :class="{ 'is-selected': selected, 'is-batch-mode': batchMode, 'is-mobile': bookmark.isMobile }"
    @click="handleItemClick"
    @keydown.enter.self="handleItemClick"
    @pointerdown="prefetchNoteRoute"
    @focus="prefetchNoteRoute"
    role="button"
    tabindex="0"
    v-click-log="{ module: '笔记库', operation: `打开笔记【${note.title}】` }"
  >
    <div v-if="!bookmark.isMobile && batchMode" class="note-select-column">
      <b-checkbox
        :checked="selected"
        :disabled="selectionDisabled"
        @update:checked="(value) => emit('update:selected', value)"
        @click.stop
      />
    </div>
    <div class="note-row-body">
      <SvgIcon
        v-if="!bookmark.isMobile"
        class="note-row-format"
        :class="{ 'is-markdown': isMarkdown, 'is-drawing': isDrawing }"
        :src="isDrawing ? icon.resource.noteDrawing : isMarkdown ? icon.resource.noteMarkdown : icon.resource.noteHtml"
        size="17"
        aria-hidden="true"
      />
      <div class="note-info">
        <div class="note-title-row">
          <div class="note-title" :title="note.title">{{ note.title || $t('note.untitled') }}</div>
          <!--
            手机上徽章下移到底部 chip 行。实测 375px 下「置顶 + 待整理」占掉约 120px，
            标题只剩 142px 且被截断；挪走后标题能拿到整行。
          -->
          <template v-if="!bookmark.isMobile">
            <BButton
              v-if="childCount"
              type="ghost"
              class="note-child-count note-title-children"
              @click.stop="handleChildPagesClick"
            >
              {{ $t('note.listChildPages', childCount) }}
              <SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true" />
            </BButton>
            <PinBadge v-if="note.isTop" />
            <InboxPendingBadge v-if="note.isPending" />
          </template>
          <!-- 手机时间跟随标题，避免被多行标签挤到下一行 -->
          <span v-if="bookmark.isMobile" class="note-time is-inline">{{ listTime }}</span>
        </div>
        <!--
          桌面:摘要与标签同占一行,有无标签行高都一致,30 行同屏时不会忽高忽低。
          手机:改为纵向堆叠(见 .is-mobile 样式)。实测同行时标签占 194px、
          摘要被压到 35px 完全读不出内容,而手机一屏只有 8 条,行高不齐不影响观感。
        -->
        <div class="note-meta-row">
          <NoteParentLink
            v-if="parentPathText && parentTargetId"
            class="note-parent-path"
            :path-text="parentPathText"
            :path="note.path"
            :parent-id="parentTargetId"
            @activate="handleParentActivate"
          />
          <div class="note-description" v-if="description">{{ description }}</div>
          <!--
            手机上这一块承担整个底行：徽章和标签凑一行(需要时换行)。
            它们同为 chip 形态，放在一个容器里既省一行高度，也比拆成两行整齐。
          -->
          <div class="note-tags" v-if="bookmark.isMobile || visibleTags.length">
            <template v-if="bookmark.isMobile">
              <PinBadge v-if="note.isTop" />
              <InboxPendingBadge v-if="note.isPending" />
              <!-- 手机的标题行只剩标题 + 时间 + ⋯，没有余量；格式标识跟徽章一起进 chip 行 -->
              <NoteFormatBadge :type="note.type" />
              <BButton v-if="childCount" class="note-child-count" @click.stop="handleChildPagesClick">
                {{ $t('note.childPages', { count: childCount }) }}
                <SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true" />
              </BButton>
            </template>
            <ResourceTagChip
              v-for="tag in visibleTags"
              :key="tag.id || tag.name"
              :tag="tag"
              show-detail-corner
              max-width="var(--ui-layout-120, 120px)"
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
        </div>
      </div>
      <div v-if="isDrawing || hasNoteImage(note)" class="note-row-media">
        <DrawingNoteThumbnail
          v-if="isDrawing"
          :note-id="String(note.id)"
          :revision="Number(note.revision || 0)"
          :content="String(note.content || note.previewSummary || '')"
        />
        <ManagedImagePreview v-else :source="{ sourceType: 'note', sourceId: String(note.id) }" :initial="note.imagePreview">
          <template #fallback>
            <SvgIcon :src="icon.toolbox.image" size="18" aria-hidden="true" />
          </template>
        </ManagedImagePreview>
      </div>
    </div>
    <!-- 桌面类型和时间靠右对齐，手机让位给操作入口 -->
    <div v-if="!bookmark.isMobile" class="note-row-end">
      <NoteFormatBadge :type="note.type" descriptive />
      <div class="note-time" :title="note.updateTime || note.createTime">{{ listTime }}</div>
    </div>
    <!--
      手机端的每条操作入口。桌面靠外层 RightMenu 的右键菜单，但 RightMenu 只绑
      contextmenu、没有长按，手机上置顶/关联标签/收件箱/删除全都够不到。
      这里复用卡片视图那套 emit('action') 契约，父组件的处理函数与渲染器无关。
    -->
    <div v-else class="note-mobile-actions" @click.stop>
      <b-checkbox
        v-if="batchMode"
        :checked="selected"
        :disabled="selectionDisabled"
        @update:checked="(value) => emit('update:selected', value)"
      />
      <BButton v-else class="note-more-button" :aria-label="$t('common.more')" @click="emit('action', 'more')">
        <SvgIcon :src="icon.common.more" size="18" />
      </BButton>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, defineAsyncComponent } from 'vue';
  import ManagedImagePreview from '@/components/imagePreview/ManagedImagePreview.vue';
  import { hasNoteImage, useNotePreviewTime } from './notePreview';
  import { normalizeNoteType } from '@/utils/noteResourceRefs';
  import router from '@/router';
  import { bookmarkStore, useUserStore } from '@/store';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import InboxPendingBadge from '@/components/inbox/InboxPendingBadge.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import PinBadge from '@/components/base/PinBadge.vue';
  import NoteFormatBadge from '@/components/noteLibrary/library/NoteFormatBadge.vue';
  import NoteParentLink from '@/components/noteLibrary/library/NoteParentLink.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { useNoteSummary } from '@/composables/useNoteSummary';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import { getNoteParentPathText, getNoteParentTargetId } from '@/utils/noteTree';
  import { prefetchResolvedRoute } from '@/utils/routePrefetch';
  import { prefetchNoteDetail } from '@/api/noteDetailPrefetch';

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
  const bookmark = bookmarkStore();
  const user = useUserStore();

  // 与 NoteCard 保持同一套标签折叠规则
  const MAX_VISIBLE_TAGS = 3;
  const tagList = computed<any[]>(() => (Array.isArray(props.note?.tags) ? props.note.tags : []));
  const visibleTags = computed(() => tagList.value.slice(0, MAX_VISIBLE_TAGS));
  const hiddenTagCount = computed(() => Math.max(0, tagList.value.length - MAX_VISIBLE_TAGS));
  const hiddenTagsLabel = computed(() =>
    tagList.value
      .slice(MAX_VISIBLE_TAGS)
      .map((t: any) => t.name)
      .join('、'),
  );

  // 摘要按纯文本插值渲染,不再走 v-html:
  // HTML 分支取的是 textContent,`&lt;img onerror=...&gt;` 会被解码成真实标签再被 v-html 执行。
  // 口径与卡片视图共用 noteSummaryText:只信 note.type,不再用 content.includes('<') 猜格式
  const description = useNoteSummary(() => props.note, { maxLength: 150, singleLine: true });

  const DrawingNoteThumbnail = defineAsyncComponent(() => import('@/components/noteLibrary/drawing/DrawingNoteThumbnail.vue'));
  const isDrawing = computed(() => props.note.type === 'drawing');
  const isMarkdown = computed(() => normalizeNoteType(props.note.type) === 'markdown');
  const listTime = useNotePreviewTime(() => props.note.updateTime || props.note.createTime);

  const emit = defineEmits<{
    'update:selected': [value: boolean];
    open: [];
    openParent: [noteId: string];
    nodeTypeChange: [tag: any];
    // 与 NoteCard 同一套契约:父组件的 handleNoteCardAction(action, note) 与渲染器无关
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
  const parentPathText = computed(() => getNoteParentPathText(props.note || {}));
  const parentTargetId = computed(() => getNoteParentTargetId(props.note || {}));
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

  function handleItemClick() {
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
  @import (reference) "@/assets/css/workspace-surfaces.less";
  .note-list-item {
    // 标题与右侧时间共用同一行高,时间不再靠写死的 line-height 去凑基线
    --note-row-line: var(--ui-layout-22, 22px);

    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--ui-space-12, 12px);
    align-items: flex-start;
    padding: var(--ui-space-11, 11px) var(--ui-space-14, 14px);
    margin-bottom: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    cursor: pointer;
    box-shadow: var(--surface-card-shadow);
    transition:
      box-shadow 0.2s ease,
      border-color 0.2s ease,
      background 0.2s ease;

    &:hover {
      box-shadow: var(--surface-hover-shadow);
      border-color: color-mix(in srgb, var(--resource-note-color, #00a884) 34%, var(--surface-border-color));
    }

    &.is-selected {
      background: color-mix(in srgb, var(--resource-note-color, #00a884) 4%, var(--card-background));
      border-color: color-mix(in srgb, var(--resource-note-color, #00a884) 62%, var(--surface-border-color));
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--resource-note-color, #00a884) 18%, transparent);
    }

    .note-row-body {
      display: flex;
      align-items: center;
      gap: var(--ui-space-12, 12px);
      min-width: 0;
    }
    .note-row-end {
      display: grid;
      grid-template-columns: var(--ui-layout-88, 88px) var(--ui-layout-100, 100px);
      justify-items: end;
      align-items: center;
      gap: var(--ui-space-12, 12px);
    }
    // 窄列表把类型和日期上下排，给标题、子页面和状态标记留出空间。
    .stack-row-end() {
      .note-row-end {
        grid-template-columns: var(--ui-layout-100, 100px);
        row-gap: var(--ui-space-3, 3px);
      }
    }

    @media (max-width: 860px) {
      .stack-row-end();
    }

    @container note-main (max-width: 820px) {
      .stack-row-end();
    }

    .note-row-end .note-time {
      align-self: center;
      text-align: right;
    }
    .note-row-media {
      width: var(--ui-layout-80, 80px);
      height: var(--ui-layout-54, 54px);
      flex: none;
      border-radius: 8px;
      overflow: hidden;
      color: var(--desc-color);
      background: var(--surface-panel-bg);
      > .drawing-note-thumbnail, > .managed-image-preview {
        width: 100%;
        height: 100%;
        min-height: 0;
        border-radius: inherit;
      }
      :deep(.drawing-note-thumbnail__placeholder span) { display: none; }
    }
    .note-row-format {
      flex: none;
      color: var(--workspace-note-text);
      &.is-markdown { color: var(--workspace-purple-text); }
      &.is-drawing { color: var(--danger-color); }
    }
    &:not(.is-mobile) {
      margin-bottom: 0;
      border-color: transparent;
      border-radius: inherit;
      box-shadow: none;
      align-items: center;
      .note-title { font-weight: 600; }
      .note-tags { max-width: 42%; overflow: hidden; }
      .note-meta-row:empty { display: none; }
      &:hover, &:focus-visible { background: var(--surface-hover-bg); }
      &.is-selected { background: var(--workspace-note-selected); border-color: var(--workspace-note-text); }
    }

    &.is-batch-mode:not(.is-mobile) {
      grid-template-columns: var(--ui-layout-26, 26px) minmax(0, 1fr) auto;
    }

    /*
     * 手机布局：三行 + 右侧操作列。
     *   标题 ————————————————————— [⋯]
     *   摘要
     *   [置顶][待整理][标签][标签]
     *
     * 桌面是「标题|摘要+标签|时间」的横向争抢，在 375px 下实测的结果是标题 142px、
     * 摘要 35px，两个都读不出内容。手机改成纵向让每种信息各拿整行宽度。
     */
    &.is-mobile {
      grid-template-columns: minmax(0, 1fr) 44px;
      column-gap: var(--ui-space-2, 2px);
      // 操作按钮对齐标题行，而不是整条居中：居中时它会掉到标题下方 36px，看着没有归属
      align-items: start;
      // 触控端不跟着桌面一起压扁
      padding: var(--ui-space-11, 11px) var(--ui-space-8, 8px) var(--ui-space-11, 11px) var(--ui-space-14, 14px);

      .note-row-body { gap: var(--ui-space-8, 8px); }
      .note-row-media { width: var(--ui-layout-60, 60px); height: var(--ui-layout-44, 44px); }
      // 下面这些覆盖必须写到 .note-info 里层。原规则是
      // `.note-list-item .note-info .note-description`(3 个 class)，
      // 只写 `&.is-mobile .note-description` 权重相同而源码在前，会被静默覆盖。
      .note-info {
        .note-title-row {
          margin-bottom: var(--ui-space-1, 1px);
        }

        // 摘要与 chip 行上下堆叠，各自拿满整行宽
        .note-meta-row {
          flex-direction: column;
          align-items: flex-start;
          gap: var(--ui-space-4, 4px);
          // 桌面靠 min-height 保证行高一致；手机没有摘要就该更矮，不留空行
          min-height: 0;
        }

        .note-description {
          width: 100%;
          // 摘要给两行：单行在 375px 下只能看约 18 个字，判断不出是哪篇笔记
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          white-space: normal;
          line-height: 19px;
        }

        .note-parent-path {
          max-width: 100%;
        }

        // 底行：徽章与标签按需折行
        .note-tags {
          order: 0;
          width: 100%;
          flex-wrap: wrap;
          row-gap: var(--ui-space-4, 4px);
        }

        .note-title-row .note-time.is-inline {
          flex: 0 0 auto;
          margin-left: auto;
          padding-left: var(--ui-space-8, 8px);
          line-height: var(--note-row-line);
        }
      }
    }

    // 44px 触控区：与卡片视图一致，窄屏下也保留可安全点击的菜单入口。
    .note-mobile-actions {
      --primary-color: var(--resource-note-color, #00a884);
      display: flex;
      align-items: center;
      justify-content: center;
      // 与标题行同高并居中于其中，视觉上「⋯」属于这条笔记的标题
      height: 44px;

      .note-more-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 44px;
        min-width: 44px;
        height: 44px;
        padding: 0;
        border: none;
        border-radius: 8px;
        background: none;
        color: var(--desc-color);
      }
    }

    .note-select-column {
      --primary-color: var(--resource-note-color, #00a884);
      width: var(--ui-layout-26, 26px);
      min-width: var(--ui-layout-26, 26px);
      height: var(--note-row-line);
      display: flex;
      align-items: center;
      justify-content: flex-start;
    }

    .note-info {
      flex: 1;
      min-width: 0;
      .note-title-row {
        display: flex;
        align-items: center;
        gap: var(--ui-space-8, 8px);
        min-width: 0;
        margin-bottom: var(--ui-space-3, 3px);
      }
      .note-title {
        font-size: var(--ui-font-15, 15px);
        font-weight: 500;
        color: var(--text-color);
        margin-bottom: 0;
        line-height: var(--note-row-line);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        flex: 0 1 auto;
        min-width: 0;
      }
      .note-meta-row {
        display: flex;
        align-items: center;
        gap: var(--ui-space-12, 12px);
        min-height: var(--ui-layout-20, 20px);
      }
      .note-parent-path {
        order: -2;
        // 长摘要只压缩末尾路径文字；父级入口的图标与标签始终完整保留。
        flex: 0 0 auto;
        min-width: 0;
        max-width: 46%;
      }
      .note-description {
        flex: 1 1 auto;
        min-width: 0;
        font-size: var(--ui-font-13, 13px);
        color: var(--desc-color);
        line-height: var(--ui-layout-20, 20px);
        // break-all 会把英文单词从中间劈开
        overflow-wrap: anywhere;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .note-tags {
        order: -1;
        flex: 0 0 auto;
        display: flex;
        gap: var(--ui-space-6, 6px);
        align-items: center;
      }
    }

    .note-child-count {
      height: var(--ui-control-24, 24px);
      padding: 0 var(--ui-space-6, 6px);
      gap: var(--ui-space-3, 3px);
      border: 1px solid var(--surface-border-color);
      border-radius: 7px;
      color: var(--resource-note-color, #00a884);
      background: transparent;
      font-size: var(--ui-font-11, 11px);
    }

    .note-child-count.note-title-children {
      flex: none;
      border: 0;
      margin-left: calc(-1 * var(--ui-space-4, 4px));
      padding-inline: var(--ui-space-5, 5px);
      gap: var(--ui-space-2, 2px);
      font-size: var(--ui-font-12, 12px);
      font-weight: 500;
      color: var(--workspace-note-text);
      &:hover,
      &:focus-visible {
        background: var(--workspace-note-selected);
        color: var(--workspace-note-text);
      }
    }
    .note-time {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      white-space: nowrap;
      align-self: flex-start;
      line-height: var(--note-row-line);
      font-variant-numeric: tabular-nums;
    }
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .note-list-item {
    .workspace-content-surface();
  }
</style>
