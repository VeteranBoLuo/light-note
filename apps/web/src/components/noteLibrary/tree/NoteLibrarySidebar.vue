<template>
  <nav class="note-library-sidebar" :aria-label="t('note.libraryNavigation')">
    <div v-if="tabs.length > 1" class="note-library-sidebar__head">
      <BTabs v-model:active-tab="activeTab" :options="tabs" variant="segment">
        <template #label="{ tab }">
          <BTooltip v-if="tab.disabled" class="note-sidebar-tab" :title="t('note.openForOutline')" always>
            <SvgIcon :src="icon.account.lock" size="15" aria-hidden="true" />
            {{ tab.label }}
          </BTooltip>
          <span v-else class="note-sidebar-tab">
            <SvgIcon
              :src="tab.key === 'directory' ? icon.resource.note : icon.noteDetail.toolbar.bulletList"
              size="15"
              aria-hidden="true"
            />
            {{ tab.label }}
          </span>
        </template>
      </BTabs>
      <BTooltip v-if="collapsible" :title="t('note.collapsePageSidebar')" :shortcut="sidebarShortcut">
        <BButton
          class="note-library-sidebar__collapse"
          :aria-label="t('note.collapsePageSidebar')"
          @click="emit('collapse')"
        >
          <SvgIcon :src="icon.noteTree.panelLeftClose" size="16" aria-hidden="true" />
        </BButton>
      </BTooltip>
    </div>

    <div v-if="directoryEnabled" v-show="activeTab === 'directory'" class="note-directory-panel">
      <div class="note-library-sidebar__search-row">
        <BInput
          v-model:value="directorySearch"
          class="note-tree-search"
          :placeholder="t('note.searchAllPages')"
          :maxlength="120"
          clearable
        >
          <template #prefix>
            <SvgIcon :src="icon.navigation.search" size="14" aria-hidden="true" />
          </template>
        </BInput>
        <span v-if="searchActive && !searchLoading && !treeError" class="note-tree-search-count">
          {{ searchMatchCount }}
        </span>
      </div>
      <BButton
        class="note-tree-root"
        :class="{
          'is-browse-scope': surface === 'library' && activePageId === null && browseParentId === null,
          'is-drop-candidate': dropTargetKey === NOTE_TREE_ROOT_KEY && dropTargetPosition === 'root-start',
          'is-drop-target':
            dropTargetKey === NOTE_TREE_ROOT_KEY && dropTargetPosition === 'root-start' && dropTargetActive,
          'is-drop-root-start': dropTargetKey === NOTE_TREE_ROOT_KEY && dropTargetPosition === 'root-start',
        }"
        :data-note-drop-parent="NOTE_TREE_ROOT_KEY"
        :data-note-drop-title="t('note.knowledgeRoot')"
        @click="surface === 'detail' ? emit('goLibrary') : emit('select', null)"
      >
        <SvgIcon :src="icon.noteTree.root" size="17" aria-hidden="true" />
        <span>{{ t(surface === 'library' ? 'note.allNote' : 'note.knowledgeRoot') }}</span>
      </BButton>

      <div
        v-if="loadingKeys.has(NOTE_TREE_ROOT_KEY) && !rootItems.length"
        v-show="treeHint"
        class="note-tree-loading"
        role="status"
        :aria-label="treeHint"
      >
        <div v-for="n in 8" :key="`tree-skeleton-${n}`" class="note-tree-skeleton-row">
          <span class="note-tree-skeleton-icon" aria-hidden="true"></span>
          <span class="note-tree-skeleton-line" aria-hidden="true"></span>
        </div>
      </div>
      <ul v-else ref="treeScrollRef" v-auto-scrollbar class="note-tree-scroll" :inert="searchLoading || undefined">
        <NoteTreeRow
          v-for="node in rootItems"
          :key="node.id"
          :node="node"
          :depth="0"
          :active-page-id="activePageId"
          :browse-parent-id="browseParentId"
          :children-by-parent="childrenByParent"
          :expanded-ids="expandedIds"
          :loading-keys="loadingKeys"
          :motion-expansion-ids="motionExpansionIds"
          :write-enabled="writeEnabled"
          :drag-enabled="dragEnabled"
          :search-mode="searchActive"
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
          @drag-start="(node, event) => emit('dragStart', node, event)"
          @drag-end="emit('dragEnd')"
        />
      </ul>
      <p v-if="searchActive && !searchLoading && searchMatchCount === 0 && !treeError" class="note-tree-empty">
        {{ t('note.treeSearchEmpty') }}
      </p>
      <p v-if="treeError && !searchLoading" class="note-tree-error">{{ t('note.treeLoadFailed') }}</p>
    </div>

    <div v-if="activeTab === 'outline'" class="note-sidebar-outline">
      <slot name="outline" />
    </div>
  </nav>
</template>

<script lang="ts" setup>
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import type { RangeSelectionController } from '@/composables/useRangeSelection';
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import NoteTreeRow from '@/components/noteLibrary/tree/NoteTreeRow.vue';
  import { NOTE_TREE_ROOT_KEY } from '@/composables/useNoteTree';
  import icon from '@/config/icon';
  import type { NoteTreeItem } from '@/types/noteTree';
  import type { NoteTreeDropPosition } from '@/utils/noteTreeDrop';
  import { scrollNearestIntoContainer } from '@/utils/scrolling';
  import { getWorkspacePanelShortcutLabel } from '@/config/keyboardShortcuts';

  const props = withDefaults(
    defineProps<{
      currentParentId?: string | null;
      activePageId?: string | null;
      treeScrollTop?: number;
      browseParentId?: string | null;
      surface?: 'library' | 'detail';
      childrenByParent?: Record<string, NoteTreeItem[]>;
      expandedIds?: Set<string>;
      initializing?: boolean;
      loadingKeys?: Set<string>;
      motionExpansionIds?: Set<string>;
      treeError?: string;
      searchValue?: string;
      directoryEnabled?: boolean;
      outlineEnabled?: boolean;
      writeEnabled?: boolean;
      dragEnabled?: boolean;
      searchActive?: boolean;
      searchLoading?: boolean;
      searchMatchCount?: number;
      dropTargetKey?: string;
      dropTargetActive?: boolean;
      dropTargetPosition?: NoteTreeDropPosition | '';
      menuDisabled?: boolean;
      rangeSelection?: RangeSelectionController;
      batchMode?: boolean;
      selectedIds?: Set<string>;
      selectionDisabled?: boolean;
      /** 由工作区外壳提供收起动作时，在标题行显示收起按钮。 */
      collapsible?: boolean;
    }>(),
    {
      treeError: '',
      childrenByParent: () => ({}),
      expandedIds: () => new Set<string>(),
      loadingKeys: () => new Set<string>(),
      searchValue: '',
      directoryEnabled: true,
      outlineEnabled: false,
      writeEnabled: true,
      dragEnabled: true,
      searchActive: false,
      searchLoading: false,
      searchMatchCount: 0,
      dropTargetKey: '',
      dropTargetActive: false,
      dropTargetPosition: '',
      menuDisabled: false,
      batchMode: false,
      selectedIds: () => new Set<string>(),
      selectionDisabled: false,
      currentParentId: null,
      activePageId: null,
      treeScrollTop: 0,
      browseParentId: null,
      surface: 'library',
      collapsible: false,
    },
  );

  const emit = defineEmits<{
    selectNote: [node: NoteTreeItem, checked: boolean];
    toggle: [node: NoteTreeItem];
    select: [id: string | null];
    open: [id: string];
    browseChildren: [id: string];
    goLibrary: [];
    create: [node: NoteTreeItem];
    attach: [node: NoteTreeItem];
    toggleTop: [node: NoteTreeItem];
    move: [node: NoteTreeItem];
    rename: [node: NoteTreeItem];
    share: [node: NoteTreeItem];
    import: [node: NoteTreeItem];
    export: [node: NoteTreeItem];
    delete: [node: NoteTreeItem];
    search: [value: string];
    dragStart: [node: NoteTreeItem, event: DragEvent];
    dragEnd: [];
    collapse: [];
  }>();
  const { t } = useI18n();
  const sidebarShortcut = getWorkspacePanelShortcutLabel('sidebar');
  const activeTab = defineModel<'directory' | 'outline'>('mode', { default: 'directory' });
  const tabs = computed(() => [
    ...(props.directoryEnabled ? [{ key: 'directory', label: t('note.pagesTab'), disabled: false }] : []),
    { key: 'outline', label: t('note.outlineTab'), disabled: props.surface !== 'detail' && !props.outlineEnabled },
  ]);
  const rootItems = computed(() => props.childrenByParent[NOTE_TREE_ROOT_KEY] || []);
  const treeHint = useLoadingHint(() => !props.initializing && props.loadingKeys.has(NOTE_TREE_ROOT_KEY) && !rootItems.value.length);
  const treeScrollRef = ref<HTMLElement | null>(null);
  const pendingActiveRevealId = ref<string | null>(null);
  let activeRevealAttemptId = 0;
  let restoredTreeScrollElement: HTMLElement | null = null;
  const directorySearch = computed({
    get: () => props.searchValue,
    set: (value: string) => emit('search', value),
  });
  watch(
    tabs,
    (options) => {
      const available = options.filter((option) => !option.disabled);
      if (available.some((option) => option.key === activeTab.value)) return;
      const first = available[0]?.key;
      if (first === 'directory' || first === 'outline') activeTab.value = first;
    },
    { immediate: true },
  );
  watch(
    [treeScrollRef, activeTab],
    ([element, tab]) => {
      activeRevealAttemptId += 1;
      if (!element) {
        restoredTreeScrollElement = null;
        return;
      }
      // 大纲下的目录保留挂载，但隐藏时没有可用的滚动高度。
      if (tab !== 'directory') return;
      // 路由切换时先恢复用户原来的树滚动位置，再由当前页定位做最终校正。
      // 两段逻辑分开等待 nextTick 会形成竞态：后执行的旧位置恢复可能覆盖当前页定位。
      if (props.surface === 'detail' && restoredTreeScrollElement !== element) {
        restoredTreeScrollElement = element;
        element.scrollTop = Math.max(0, Number(props.treeScrollTop || 0));
      }
      if (pendingActiveRevealId.value) void revealPendingActiveRow();
    },
    { flush: 'post' },
  );

  async function revealPendingActiveRow() {
    const noteId = pendingActiveRevealId.value;
    if (
      !noteId ||
      props.activePageId !== noteId ||
      props.searchActive ||
      activeTab.value !== 'directory' ||
      props.loadingKeys.size > 0
    ) {
      return;
    }
    const attemptId = ++activeRevealAttemptId;
    await nextTick();
    if (
      attemptId !== activeRevealAttemptId ||
      pendingActiveRevealId.value !== noteId ||
      props.activePageId !== noteId ||
      props.searchActive ||
      activeTab.value !== 'directory' ||
      props.loadingKeys.size > 0
    ) {
      return;
    }
    const container = treeScrollRef.value;
    if (!container) return;
    const activeRow = [...container.querySelectorAll<HTMLElement>('.note-tree-row.is-active')].find(
      (row) => row.dataset.noteTreeNodeId === noteId,
    );
    if (!activeRow) return;
    scrollNearestIntoContainer(container, activeRow, 'auto');
    if (pendingActiveRevealId.value === noteId) pendingActiveRevealId.value = null;
  }

  watch(
    [() => props.activePageId, () => props.surface],
    ([noteId, surface]) => {
      activeRevealAttemptId += 1;
      pendingActiveRevealId.value =
        surface === 'library' || surface === 'detail' ? String(noteId || '').trim() || null : null;
      if (pendingActiveRevealId.value) void revealPendingActiveRow();
    },
    { immediate: true, flush: 'post' },
  );

  watch(
    [
      treeScrollRef,
      activeTab,
      () => props.childrenByParent,
      () => props.expandedIds,
      () => props.loadingKeys,
      () => props.searchActive,
    ],
    () => {
      if (pendingActiveRevealId.value) void revealPendingActiveRow();
    },
    { flush: 'post' },
  );
</script>

<style lang="less" scoped>
  @import (reference) "@/assets/css/workspace-surfaces.less";
  .note-library-sidebar {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }

  .note-library-sidebar__head,
  .note-library-sidebar__search-row {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    min-width: 0;
  }

  .note-library-sidebar__head :deep(.tab-container.is-segment),
  .note-library-sidebar__search-row .note-tree-search {
    flex: 1 1 auto;
    min-width: 0;
  }

  .note-library-sidebar__collapse.b_btn {
    flex: 0 0 auto;
    width: var(--ui-control-28, 28px);
    min-width: var(--ui-control-28, 28px);
    height: var(--ui-control-28, 28px);
    padding: 0;
    border: 0;
    border-radius: var(--ui-space-8, 8px);
    color: var(--desc-color);
    background: transparent;

    &:hover,
    &:focus-visible {
      color: var(--workspace-note-text, var(--resource-note-color));
      background: var(--workspace-hover, var(--surface-card-hover-bg));
    }
  }

  .note-library-sidebar__head :deep(.tab-container.is-segment) {
    gap: var(--ui-space-2, 2px);
    padding: var(--ui-space-3, 3px);
    border: 0;
    border-radius: 10px;
    background: var(--workspace-canvas);
  }

  .note-library-sidebar__head :deep(.is-segment .tab) {
    flex: 1;
    justify-content: center;
    min-height: var(--ui-control-28, 28px);
    padding: 0;
    line-height: 1.4;
    border: 1px solid transparent;
    border-radius: 7px;
  }
  .note-library-sidebar__head :deep(.tab:not([aria-disabled]):not(.is-active)) {
    color: var(--text-color);
    font-weight: 500;
    &:hover {
      color: var(--workspace-purple-text);
    }
  }
  .note-library-sidebar__head :deep(.tab.is-active) {
    background: var(--workspace-content);
    border-color: var(--workspace-border);
    color: var(--workspace-purple-text);
    box-shadow: 0 1px 3px rgba(27, 28, 62, 0.06);
  }
  .note-library-sidebar__head :deep(.tab:focus-visible) {
    outline: 2px solid var(--workspace-purple-text);
    outline-offset: -2px;
  }
  .note-library-sidebar__head :deep(.tab > span),
  .note-sidebar-tab {
    display: flex;
    align-self: stretch;
    width: 100%;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-5, 5px);
  }

  .note-directory-panel,
  .note-sidebar-outline {
    flex: 1;
    min-height: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    .note-directory-panel,
    .note-sidebar-outline {
      animation: note-sidebar-in 160ms ease-out;
    }
  }
  @keyframes note-sidebar-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .note-library-sidebar__head :deep(.tab) { transition: none; }
  }

  .note-directory-panel {
    display: flex;
    flex-direction: column;
  }

  .note-library-sidebar__search-row {
    margin-bottom: var(--ui-space-5, 5px);
  }

  .note-tree-search :deep(.b-input) {
    height: var(--ui-control-34, 34px);
    border-radius: 9px;
  }

  .note-tree-root {
    position: relative;
    width: 100%;
    height: var(--ui-control-36, 36px);
    flex: 0 0 auto;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: 0 var(--ui-space-9, 9px);
    border: 1px solid transparent;
    border-radius: 9px;
    color: var(--desc-color);
    background: transparent;

    &.is-browse-scope {
      color: var(--resource-note-color, #00a884);
      border-color: var(--resource-note-color, #00a884);
      background: color-mix(in srgb, var(--resource-note-color, #00a884) 10%, var(--workspace-panel-bg-color));
      font-weight: 650;
    }

    &.is-drop-candidate {
      color: var(--resource-note-color, #00a884);
      border-color: var(--resource-note-color, #00a884);
      font-weight: 650;
    }

    &.is-drop-target {
      background: color-mix(in srgb, var(--resource-note-color, #00a884) 14%, var(--workspace-panel-bg-color));
    }

    &.is-drop-root-start {
      margin-bottom: var(--ui-space-12, 12px);
      transform: translateY(-2px);
      transition:
        margin 180ms cubic-bezier(0.22, 0.61, 0.36, 1),
        transform 180ms cubic-bezier(0.22, 0.61, 0.36, 1);
    }

    &.is-drop-root-start::after {
      position: absolute;
      right: 7px;
      bottom: -9px;
      left: 7px;
      height: 4px;
      border-radius: 999px;
      background: var(--resource-note-color, #00a884);
      content: '';
      pointer-events: none;
    }
  }

  .note-tree-search-count {
    flex: 0 0 auto;
    color: var(--workspace-note-text);
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
  }

  .note-tree-scroll {
    flex: 1;
    min-height: 0;
    margin: var(--ui-space-4, 4px) 0 0;
    padding: 0 var(--ui-space-3, 3px) 0 0;
    overflow-y: auto;
    list-style: none;
  }

  .note-tree-loading {
    min-height: 0;
    flex: 1;
    padding: var(--ui-space-5, 5px) var(--ui-space-6, 6px) 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    overflow: hidden;
  }

  .note-tree-skeleton-row {
    position: relative;
    height: 32px;
    flex: 0 0 auto;
    padding: 0 var(--ui-space-8, 8px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    overflow: hidden;
    border-radius: 8px;
    background: var(--card-background);

    &::after {
      position: absolute;
      top: 0;
      left: -60%;
      width: 60%;
      height: 100%;
      background: linear-gradient(90deg, transparent, var(--skeleton-body-bg-color), transparent);
      animation: note-tree-skeleton-shine 2s infinite;
      content: '';
    }
  }

  .note-tree-skeleton-icon {
    width: 14px;
    height: 16px;
    flex: 0 0 auto;
    border-radius: 4px;
    background: var(--surface-border-color);
  }

  .note-tree-skeleton-line {
    width: 62%;
    height: 10px;
    border-radius: 999px;
    background: var(--surface-border-color);
  }

  .note-tree-skeleton-row:nth-child(3n + 2) {
    padding-left: var(--ui-space-25, 25px);

    .note-tree-skeleton-line {
      width: 54%;
    }
  }

  .note-tree-skeleton-row:nth-child(3n) .note-tree-skeleton-line {
    width: 72%;
  }

  @keyframes note-tree-skeleton-shine {
    0% {
      left: -60%;
    }

    100% {
      left: 120%;
    }
  }

  .note-tree-error {
    margin: var(--ui-space-6, 6px) var(--ui-space-4, 4px) 0;
    color: var(--danger-color, #dc2626);
    font-size: var(--ui-font-12, 12px);
  }

  .note-tree-empty {
    margin: var(--ui-space-12, 12px) var(--ui-space-6, 6px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }

  @media (prefers-reduced-motion: reduce) {
    .note-tree-skeleton-row::after {
      animation: none;
    }
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。

  .note-library-sidebar { .workspace-navigation-colors(note); }
  .note-tree-root:hover { .workspace-navigation-hover(); }
  .note-tree-root.is-browse-scope { .workspace-navigation-selected(); }
  .note-tree-root.is-browse-scope { border-color: var(--workspace-note-stat); }
</style>
