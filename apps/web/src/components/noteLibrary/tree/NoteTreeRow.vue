<template>
  <li
    class="note-tree-node"
    :class="{ 'is-drop-before': showDropBefore, 'is-drop-after': showDropAfter }"
    :style="rowStyle"
    :data-note-drop-parent="showEdgeDrop ? node.id : undefined"
    :data-note-drop-title="showEdgeDrop ? node.title || t('note.untitled') : undefined"
    :data-note-tree-node-id="showEdgeDrop ? node.id : undefined"
    :data-note-tree-parent-id="showEdgeDrop ? node.parentId || NOTE_TREE_ROOT_KEY : undefined"
    :data-note-tree-pinned="showEdgeDrop ? (node.isTop ? '1' : '0') : undefined"
    :data-note-tree-drop-position="showDropBefore ? 'before' : showDropAfter ? 'after' : undefined"
  >
    <BActionMenu
      class="note-tree-action-menu"
      :items="actionMenuItems"
      :triggers="actionMenuTriggers"
      placement="right-start"
      :disabled="menuDisabled"
      :aria-label="t('common.more')"
      @select="handleActionMenuSelect"
    >
      <div
        v-range-select="{ controller: rangeSelection, key: String(node.id), group: 'tree' }"
        class="note-tree-row"
        :class="{
          'is-active': active,
          'is-referenced': referenced && !active,
          'is-batch': batchMode,
          'is-browse-scope': browsing,
          'is-search-match': node.matched,
          'has-invalid-parent': node.invalidParent,
          'is-drop-candidate': dropTargetKey === node.id && dropTargetPosition === 'inside',
          'is-drop-target': dropTargetKey === node.id && dropTargetPosition === 'inside' && dropTargetActive,
          'is-drop-before': dropTargetKey === node.id && dropTargetPosition === 'before',
          'is-drop-after': dropTargetKey === node.id && dropTargetPosition === 'after',
        }"
        :style="rowStyle"
        :draggable="writeEnabled && dragEnabled && !searchMode && !batchMode"
        :title="writeEnabled && dragEnabled && !searchMode && !batchMode ? t('note.dragPageHint') : undefined"
        :data-note-drop-parent="node.id"
        :data-note-drop-title="node.title || t('note.untitled')"
        :data-note-tree-node-id="node.id"
        :data-note-tree-parent-id="node.parentId || NOTE_TREE_ROOT_KEY"
        :data-note-tree-pinned="node.isTop ? '1' : '0'"
        @click="openRow"
        @dragstart.stop="emit('dragStart', node, $event)"
        @dragend.stop="emit('dragEnd')"
      >
        <DirectoryGuides :columns="guides" :selected="active || browsing" />
        <BButton
          class="note-tree-toggle"
          :class="{ 'is-expanded': expanded, 'is-loading': loading }"
          :disabled="!canToggle"
          :aria-busy="loading || undefined"
          :aria-label="expanded ? t('note.treeCollapse') : t('note.treeExpand')"
          :aria-expanded="node.hasChildren ? expanded : undefined"
          @click.stop="emit('toggle', node)"
        >
          <SvgIcon v-if="node.hasChildren" :src="icon.noteTree.chevron" size="12" aria-hidden="true" />
          <span v-else class="note-tree-toggle-placeholder" aria-hidden="true"></span>
        </BButton>

        <BCheckbox
          v-if="batchMode"
          class="note-tree-checkbox"
          controlled
          :checked="selectedIds.has(node.id)"
          :disabled="selectionDisabled"
          :aria-label="t('note.selectPageNamed', { title: node.title || t('note.untitled') })"
          @click.stop
          @change="emit('selectNote', node, $event)"
        />

        <BButton class="note-tree-title" :aria-expanded="node.hasChildren ? expanded : undefined">
          <SvgIcon
            :src="referenced && !active ? icon.noteTree.reference : pageIcon"
            size="16"
            class="note-tree-page-icon"
            aria-hidden="true"
          />
          <span class="note-tree-title-text">{{ node.title || t('note.untitled') }}</span>
          <span v-if="referenced && !active" class="note-tree-sr-only">{{ t('note.reference.referencing') }}</span>
          <span v-if="node.isTop" class="note-tree-pin" :aria-label="t('common.pinned')">
            <SvgIcon :src="icon.contextMenu.pin" size="12" aria-hidden="true" />
          </span>
          <span v-if="node.childCount" class="note-tree-count">{{ node.childCount }}</span>
        </BButton>

        <div class="note-tree-actions">
          <BTooltip v-if="writeEnabled" :title="t('note.newChildPage')">
            <BButton class="note-tree-action" :aria-label="t('note.newChildPage')" @click.stop="emit('create', node)">
              <SvgIcon :src="icon.common.add" size="14" aria-hidden="true" />
            </BButton>
          </BTooltip>
        </div>
      </div>
    </BActionMenu>

    <Transition name="note-tree-children" :css="animateChildren">
      <div v-if="expanded && children.length" class="note-tree-children-motion">
        <ul class="note-tree-children">
          <NoteTreeRow
            v-for="(child, index) in children"
            :key="child.id"
            :node="child"
            :depth="depth + 1"
            :guides="[...(guides || []), index < children.length - 1]"
            :active-page-id="activePageId"
            :browse-parent-id="browseParentId"
            :children-by-parent="childrenByParent"
            :expanded-ids="expandedIds"
            :loading-keys="loadingKeys"
            :motion-expansion-ids="motionExpansionIds"
            :write-enabled="writeEnabled"
            :drag-enabled="dragEnabled"
            :search-mode="searchMode"
            :drop-target-key="dropTargetKey"
            :drop-target-active="dropTargetActive"
            :drop-target-position="dropTargetPosition"
            :menu-disabled="menuDisabled"
            :range-selection="rangeSelection"
            :batch-mode="batchMode"
            :selected-ids="selectedIds"
            :selection-disabled="selectionDisabled"
            @select-note="(node, checked) => emit('selectNote', node, checked)"
            @toggle="emit('toggle', $event)"
            @open="emit('open', $event)"
            @browse-children="emit('browseChildren', $event)"
            @create="emit('create', $event)"
            @attach="emit('attach', $event)"
            @toggle-top="emit('toggleTop', $event)"
            @move="emit('move', $event)"
            @rename="emit('rename', $event)"
            @share="emit('share', $event)"
            @import="emit('import', $event)"
            @export="emit('export', $event)"
            @delete="emit('delete', $event)"
            @drag-start="(childNode, event) => emit('dragStart', childNode, event)"
            @drag-end="emit('dragEnd')"
          />
        </ul>
      </div>
    </Transition>
  </li>
</template>

<script lang="ts" setup>
  import DirectoryGuides from '@/components/workspace/DirectoryGuides.vue';
  import { activateDirectoryRow } from '@/utils/activateDirectoryRow';
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import { vRangeSelect } from '@/directives/rangeSelection';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import { computed, inject } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import type { BActionMenuItem, BActionMenuTrigger } from '@/components/base/BasicComponents/actionMenu';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { NOTE_TREE_ROOT_KEY } from '@/composables/useNoteTree';
  import type { NoteTreeItem } from '@/types/noteTree';
  import type { NoteTreeDropPosition } from '@/utils/noteTreeDrop';
  import { getNoteTreePageColor, getNoteTreePageIcon } from '@/utils/noteTreePresentation';
  import { NOTE_TREE_REFERENCE_CONTEXT } from './noteTreeReference';

  const props = withDefaults(
    defineProps<{
      node: NoteTreeItem;
      depth: number;
      guides?: boolean[];
      activePageId?: string | null;
      browseParentId?: string | null;
      childrenByParent: Record<string, NoteTreeItem[]>;
      expandedIds: Set<string>;
      loadingKeys: Set<string>;
      motionExpansionIds?: Set<string>;
      writeEnabled?: boolean;
      dragEnabled?: boolean;
      searchMode?: boolean;
      dropTargetKey?: string;
      dropTargetActive?: boolean;
      dropTargetPosition?: NoteTreeDropPosition | '';
      menuDisabled?: boolean;
      rangeSelection?: RangeSelectionController;
      batchMode?: boolean;
      selectedIds?: Set<string>;
      selectionDisabled?: boolean;
    }>(),
    {
      writeEnabled: true,
      dragEnabled: true,
      searchMode: false,
      dropTargetKey: '',
      dropTargetActive: false,
      dropTargetPosition: '',
      menuDisabled: false,
      batchMode: false,
      selectedIds: () => new Set<string>(),
      selectionDisabled: false,
      activePageId: null,
      browseParentId: null,
    },
  );

  const emit = defineEmits<{
    selectNote: [node: NoteTreeItem, checked: boolean];
    toggle: [node: NoteTreeItem];
    open: [id: string];
    browseChildren: [id: string];
    create: [node: NoteTreeItem];
    attach: [node: NoteTreeItem];
    toggleTop: [node: NoteTreeItem];
    move: [node: NoteTreeItem];
    rename: [node: NoteTreeItem];
    share: [node: NoteTreeItem];
    import: [node: NoteTreeItem];
    export: [node: NoteTreeItem];
    delete: [node: NoteTreeItem];
    dragStart: [node: NoteTreeItem, event: DragEvent];
    dragEnd: [];
  }>();
  const { t } = useI18n();
  const active = computed(() => props.activePageId === props.node.id);
  const referenceContext = inject(NOTE_TREE_REFERENCE_CONTEXT, null);
  const referenced = computed(() => Boolean(referenceContext && referenceContext.referencedNoteId.value === props.node.id));
  const pageIcon = computed(() => getNoteTreePageIcon(props.node.type));
  const browsing = computed(() => !props.activePageId && props.browseParentId === props.node.id);
  const expanded = computed(() => props.expandedIds.has(props.node.id));
  const loading = computed(() => props.loadingKeys.has(props.node.id));
  const canToggle = computed(() => props.node.hasChildren && !loading.value && !props.searchMode);

  function openRow() {
    activateDirectoryRow(
      props.node.hasChildren && !props.searchMode,
      expanded.value,
      active.value || browsing.value,
      () => { if (!loading.value) emit('toggle', props.node); },
      () => emit('open', props.node.id),
    );
  }

  // 未传集合时保持详情页等既有调用方的动画；笔记库传入集合后，只允许用户手动操作的节点过渡。
  const animateChildren = computed(() => !props.motionExpansionIds || props.motionExpansionIds.has(props.node.id));
  const children = computed(() => props.childrenByParent[props.node.id || NOTE_TREE_ROOT_KEY] || []);
  const rowStyle = computed(() => ({
    '--note-tree-depth': String(props.depth),
    '--note-page-format-color': getNoteTreePageColor(props.node.type),
  }));
  const showDropBefore = computed(() => props.dropTargetKey === props.node.id && props.dropTargetPosition === 'before');
  const showDropAfter = computed(() => props.dropTargetKey === props.node.id && props.dropTargetPosition === 'after');
  const showEdgeDrop = computed(() => showDropBefore.value || showDropAfter.value);
  const actionMenuTriggers: BActionMenuTrigger[] = ['hover', 'contextmenu'];
  // 编辑页额外提供参考与新窗口打开；当前正在编辑的那篇不能参考自己。
  const referenceMenuItems = computed<BActionMenuItem[]>(() => {
    if (!referenceContext) return [];
    const isCurrent = referenceContext.currentNoteId.value === props.node.id;
    return [
      ...(isCurrent
        ? []
        : [
            {
              key: 'reference',
              label: referenced.value ? t('note.reference.cancel') : t('note.reference.referenceThisNote'),
              icon: icon.noteTree.reference,
            },
          ]),
      { key: 'open-window', label: t('note.reference.openInNewWindow'), icon: icon.noteTree.openPage },
      { key: 'note-tree-reference-divider', divider: true },
    ];
  });
  const actionMenuItems = computed<BActionMenuItem[]>(() => [
    ...referenceMenuItems.value,
    ...(props.node.hasChildren
      ? [
          {
            key: 'browse-children',
            label: t('note.browseChildPages'),
            icon: icon.noteTree.chevron,
          },
        ]
      : []),
    ...(props.writeEnabled
      ? [
          {
            key: 'toggle-top',
            label: props.node.isTop ? t('common.unpin') : t('common.pin'),
            icon: props.node.isTop ? icon.contextMenu.unpin : icon.contextMenu.pin,
          },
          {
            key: 'create',
            label: t('note.newChildPage'),
            icon: icon.common.add,
          },
          {
            key: 'import',
            label: t('noteTransfer.importHere'),
            icon: icon.file_upload,
          },
          {
            key: 'attach',
            label: t('note.addExistingPages'),
            icon: icon.noteTree.move,
          },
        ]
      : []),
    ...(props.writeEnabled
      ? [
          {
            key: 'rename',
            label: t('note.renamePage'),
            icon: icon.cloudSpace.rename,
          },
          {
            key: 'move',
            label: t('note.moveThisPage'),
            icon: icon.noteTree.move,
          },
        ]
      : []),
    ...(props.writeEnabled
      ? [
          {
            key: 'share',
            label: t('noteShare.shareAction'),
            icon: icon.share,
          },
        ]
      : []),
    { key: 'export', label: t('noteTransfer.export'), icon: icon.noteDetail.exportLine },
    ...(props.writeEnabled
      ? [
          {
            key: 'note-tree-actions-divider',
            divider: true,
          },
          {
            key: 'delete',
            label: t('note.moveToTrash'),
            icon: icon.table_delete,
            danger: true,
          },
        ]
      : []),
  ]);

  function handleActionMenuSelect(action: string) {
    const actions: Record<string, () => void> = {
      'browse-children': () => emit('browseChildren', props.node.id),
      create: () => emit('create', props.node),
      attach: () => emit('attach', props.node),
      'toggle-top': () => emit('toggleTop', props.node),
      rename: () => emit('rename', props.node),
      move: () => emit('move', props.node),
      share: () => emit('share', props.node),
      import: () => emit('import', props.node),
      export: () => emit('export', props.node),
      delete: () => emit('delete', props.node),
      reference: () => {
        if (referenced.value) referenceContext?.cancelReference();
        else referenceContext?.reference(props.node.id, props.node.title || '');
      },
      'open-window': () => referenceContext?.openInNewWindow(props.node.id),
    };
    actions[action]?.();
  }
</script>

<style lang="less" scoped>
  @import (reference) "@/assets/css/workspace-surfaces.less";
  .note-tree-node,
  .note-tree-children {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .note-tree-node {
    position: relative;
    transition: padding 180ms cubic-bezier(0.22, 0.61, 0.36, 1);
    --guide-selected-start: initial;

    &:first-child { --guide-selected-start: 0px; }

    &.is-drop-before {
      padding-top: var(--ui-space-14, 14px);
    }

    &.is-drop-after {
      padding-bottom: var(--ui-space-14, 14px);
    }

    &.is-drop-before::before,
    &.is-drop-after::after {
      position: absolute;
      z-index: 2;
      right: 5px;
      left: calc(var(--note-tree-depth) * var(--ui-space-14, 14px) + var(--ui-space-7, 7px));
      height: 4px;
      border-radius: 999px;
      background: var(--resource-note-color, #00a884);
      content: '';
      pointer-events: none;
    }

    &.is-drop-before::before {
      top: 5px;
    }

    &.is-drop-after::after {
      bottom: 5px;
    }
  }

  .note-tree-children-motion {
    display: grid;
    grid-template-rows: 1fr;
    opacity: 1;
    transform: translateY(0);
    transform-origin: top;
    transition:
      grid-template-rows 210ms cubic-bezier(0.22, 0.61, 0.36, 1),
      opacity 150ms ease,
      transform 210ms cubic-bezier(0.22, 0.61, 0.36, 1);
  }

  .note-tree-children {
    min-height: 0;
    overflow: hidden;
  }

  .note-tree-children-enter-from,
  .note-tree-children-leave-to {
    grid-template-rows: 0fr;
    opacity: 0;
    transform: translateY(-4px);
  }

  .note-tree-children-leave-active {
    pointer-events: none;
  }

  .note-tree-action-menu {
    display: block;
    width: 100%;
    min-width: 0;
  }

  .note-tree-row {
    position: relative;
    min-width: 0;
    height: var(--ui-control-34, 34px);
    // 只在行首留间距，避免子树卸载时相邻外边距合并，导致下一行跳动。
    margin-block-start: var(--ui-space-2, 2px);
    --guide-step: var(--ui-space-14, 14px);
    --guide-origin: calc(var(--ui-layout-22, 22px) / 2);
    --guide-gap: var(--ui-space-2, 2px);
    --guide-tail: var(--ui-space-2, 2px);
    --guide-accent: var(--workspace-note-text);
    padding-left: calc(var(--note-tree-depth) * var(--guide-step));
    display: grid;
    grid-template-columns: var(--ui-layout-22, 22px) minmax(0, 1fr);
    align-items: center;
    border: 1px solid transparent;
    border-radius: 9px;
    color: var(--desc-color);
    box-sizing: border-box;
    transition:
      color 160ms ease,
      border-color 160ms ease,
      background 160ms ease;

    &[draggable='true'] {
      cursor: grab;

      &:active {
        cursor: grabbing;
      }
    }

    &:hover {
      color: var(--note-page-format-color);
      background: color-mix(in srgb, var(--note-page-format-color) 7%, transparent);
    }

    &.is-active {
      color: var(--note-page-format-color);
      border-color: transparent;
      background: color-mix(in srgb, var(--note-page-format-color) 11%, var(--workspace-panel-bg-color));
      font-weight: 650;
    }

    &.is-browse-scope {
      color: var(--note-page-format-color);
      border-color: var(--note-page-format-color);
      background: var(--workspace-panel-bg-color);
      font-weight: 600;
    }

    &.is-search-match:not(.is-active) {
      border-inline-start-color: var(--note-page-format-color);
      color: var(--note-page-format-color);
      font-weight: 700;
    }

    &.has-invalid-parent {
      border-style: dashed;
    }

    &.is-drop-candidate {
      color: var(--resource-note-color, #00a884);
      border-color: var(--resource-note-color, #00a884);
      font-weight: 650;
    }

    &.is-drop-target {
      background: color-mix(in srgb, var(--resource-note-color, #00a884) 14%, var(--workspace-panel-bg-color));
    }

    &.is-drop-before,
    &.is-drop-after {
      color: var(--resource-note-color, #00a884);
      border-color: var(--resource-note-color, #00a884);
    }
  }

  .note-tree-row.is-batch {
    grid-template-columns: var(--ui-layout-22, 22px) var(--ui-layout-28, 28px) minmax(0, 1fr);
  }

  .note-tree-checkbox {
    height: var(--ui-control-30, 30px);
    padding: 0 var(--ui-space-6, 6px);
    box-sizing: border-box;
  }

  .note-tree-toggle,
  .note-tree-title,
  .note-tree-action {
    min-width: 0;
    height: var(--ui-control-30, 30px);
    padding: 0;
    border: 0;
    color: inherit;
    background: transparent !important;
  }

  .note-tree-toggle {
    width: var(--ui-layout-22, 22px);
    transition: transform 160ms ease;

    :deep(.icon-base64) {
      transform: rotate(-90deg);
      transition: transform 160ms ease;
    }

    &.is-expanded :deep(.icon-base64) {
      transform: rotate(0deg);
    }

    &.is-loading :deep(.icon-base64) {
      animation: note-tree-pulse 700ms ease-in-out 200ms infinite alternate;
    }
  }

  .note-tree-toggle-placeholder {
    width: var(--ui-layout-12, 12px);
    height: var(--ui-layout-12, 12px);
  }

  .note-tree-title {
    width: 100%;
    justify-content: flex-start;
    gap: var(--ui-space-6, 6px);
    padding-right: var(--ui-space-28, 28px);
    overflow: hidden;
    text-align: left;
  }

  .note-tree-page-icon {
    flex: 0 0 auto;
    color: var(--note-page-format-color);
  }

  .note-tree-title-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .note-tree-pin {
    flex: 0 0 auto;
    height: var(--ui-layout-18, 18px);
    display: inline-flex;
    align-items: center;
    color: var(--primary-color);
  }

  .note-tree-count {
    margin-left: auto;
    color: var(--muted-text-color, var(--desc-color));
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
  }

  .note-tree-actions {
    position: absolute;
    right: 2px;
    top: 1px;
    height: var(--ui-control-30, 30px);
    display: flex;
    align-items: center;
    opacity: 0;
  }

  .note-tree-action {
    width: var(--ui-layout-23, 23px);
  }

  .note-tree-row:hover .note-tree-actions,
  .note-tree-row:focus-within .note-tree-actions,
  .note-tree-row.is-active .note-tree-actions {
    opacity: 1;
  }

  @keyframes note-tree-pulse {
    from {
      opacity: 0.35;
    }
    to {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .note-tree-children-motion,
    .note-tree-toggle :deep(.icon-base64) {
      transition: none;
    }
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。

  .note-tree-row { .workspace-navigation-colors(note); }
  .note-tree-row:hover { .workspace-navigation-hover(); }
  .note-tree-row.is-active, .note-tree-row.is-browse-scope {
    .workspace-navigation-selected();
    border-color: var(--workspace-note-stat);

    .note-tree-count { color: var(--workspace-note-stat); }
  }

  // 正在参考：淡紫底 + 左侧实色竖条 + 参考图标，与当前编辑项（笔记绿）区分，不额外占宽度。
  .note-tree-row.is-referenced,
  .note-tree-row.is-referenced:hover {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    box-shadow: inset 3px 0 0 var(--workspace-purple-text);
    font-weight: 600;

    .note-tree-page-icon {
      color: var(--workspace-purple-text);
    }
  }

  .note-tree-sr-only {
    position: absolute;
    /* ui-density-fixed: 读屏专用文本的视觉隐藏几何 */
    width: 1px;
    /* ui-density-fixed: 读屏专用文本的视觉隐藏几何 */
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
