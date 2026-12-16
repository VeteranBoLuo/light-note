<template>
  <ResourcePageShell
    class="note-library-shell"
    :title="$t('note.title')"
    :compact-header="!bookmark.isMobile"
    accent="note"
    layout="workspace"
    compact-mobile-heading
    :title-actionable="!bookmark.isMobile"
    @title-click="handleNoteLibraryTitleClick"
  >
    <template #feedback><InlineReceipt v-model="selection.store.receipt" /></template>
    <template #title-prefix>
      <SvgIcon class="note-library-emblem" :src="icon.noteTree.libraryEmblem" size="40" aria-hidden="true" />
    </template>
    <template #meta>
      <span class="note-count-chip">{{ $t('note.visibleCount', { total: noteTotal }) }}</span>
    </template>

    <template #actions>
      <div v-if="bookmark.isMobile" class="note-mobile-actions">
        <BButton
          v-if="!noteTreeFeaturesReady || noteTreeMobileEnabled"
          class="note-mobile-directory"
          :class="{ 'is-loading': !noteTreeFeaturesReady }"
          :disabled="!noteTreeFeaturesReady"
          :title="mobileScopeLabel"
          @click="openMobileDirectory"
        >
          <SvgIcon :src="currentParentId ? icon.resource.note : icon.noteTree.root" size="16" aria-hidden="true" />
          <span>{{ mobileScopeLabel }}</span>
          <SvgIcon :src="icon.noteTree.chevron" size="12" aria-hidden="true" />
        </BButton>
        <TagFilterSelector compact :all-tags="visibleNoteTags" />
        <ViewModeToggle compact />
      </div>
      <template v-else>
        <div class="note-search" v-click-log="OPERATION_LOG_MAP.noteLibrary.searchNote">
          <BInput :value="searchValue" @update:value="searchLibrary" :placeholder="$t('note.searchBody')" clearable>
            <template #prefix>
              <SvgIcon :src="icon.navigation.search" size="16" />
            </template>
          </BInput>
        </div>
        <TagFilterSelector :all-tags="visibleNoteTags" :show-counts="!currentParentId && !searchValue" />
        <ViewModeToggle @choose="exitReading" />
        <BBatchToggle
          class="note-batch-toggle"
          :title="$t(batchMode ? 'common.exitBatch' : 'common.batchActions')"
          :active="batchMode"
          @click="toggleBatchMode"
        />
        <BActionMenu :items="transferMenuItems" :triggers="['click']" @select="handleTransferMenu">
          <template #default="{ open }">
            <BButton type="ghost" icon-only class="note-action-button note-more-button"
              :aria-expanded="open" aria-haspopup="menu" :aria-label="$t('noteTransfer.more')" :title="$t('noteTransfer.more')">
              <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
            </BButton>
          </template>
        </BActionMenu>
        <BButton
          v-if="noteTreeReadEnabled"
          :type="desktopPreviewOpen ? 'secondary' : 'primary'"
          class="note-action-button note-create-button note-root-create-button"
          @click="showRootNotePicker"
          v-click-log="OPERATION_LOG_MAP.noteLibrary.addNote"
        >
          <SvgIcon :src="icon.common.add" size="16" />
          {{ $t('note.newNote') }}
        </BButton>
        <BButton
          v-if="!noteTreeReadEnabled && (!currentParentId || noteTreeWriteEnabled)"
          :type="desktopPreviewOpen ? 'secondary' : 'primary'"
          class="note-action-button note-create-button"
          @click="showNewNotePicker"
          v-click-log="OPERATION_LOG_MAP.noteLibrary.addNote"
        >
          <SvgIcon :src="icon.common.add" size="16" />
          {{ currentParentId ? $t('note.newChildPage') : $t('note.newNote') }}
        </BButton>
      </template>
    </template>

    <NoteWorkspaceShell
      ref="noteWorkspaceRef"
      class="note-workspace"
      :class="{ 'note-workspace--batch': batchMode }"
      :mobile="bookmark.isMobile"
      :has-sidebar="showNoteWorkspaceSidebar"
      :has-ai="false"
      panel-shortcuts
      :sidebar-width="noteWorkspaceSidebarWidth"
      v-model:sidebar-open="noteSidebarExpanded"
      :sidebar-overlay-open="librarySidebarOverlayOpen"
      @update:sidebar-overlay-open="setLibrarySidebarOverlayOpen"
      @update:sidebar-width="noteWorkspace.setSidebarWidth($event)"
      @layout-change="handleLibraryLayoutChange"
      @scroll.capture.passive="onNoteScroll"
      @touchstart.passive="pullRefresh.onTouchStart"
      @touchmove="pullRefresh.onTouchMove"
      @touchend.passive="pullRefresh.onTouchEnd"
      @touchcancel.passive="pullRefresh.onTouchCancel"
    >
      <template #sidebar="{ collapse }">
        <aside
          class="note-sidebar-panel"
          @pointerenter="setDragPreviewCompact(true)"
          @pointerleave="setDragPreviewCompact(false)"
        >
          <NoteWorkspaceSidebar
            collapsible
            :range-selection="rangeSelection"
            v-model:mode="librarySidebarMode"
            :current-parent-id="currentParentId"
            :active-page-id="previewNoteId"
            :browse-parent-id="currentParentId"
            surface="library"
            :children-by-parent="sidebarTreeChildrenByParent"
            :expanded-ids="sidebarTreeExpandedIds"
            :loading-keys="sidebarTreeLoadingKeys"
            :initializing="!noteTreeFeaturesReady || treeInputPending"
            :motion-expansion-ids="treeMotionExpansionIds"
            :tree-error="sidebarTreeError"
            :search-value="treeSearchValue"
            :directory-enabled="!noteTreeFeaturesReady || noteTreeReadEnabled"
            :outline-enabled="hasLibraryNoteContext"
            :write-enabled="noteTreeWriteEnabled"
            :drag-enabled="treeDragEnabled && !treeMovePending"
            :search-active="treeSearchActive"
            :search-loading="treeSearchLoading || treeInputPending"
            :search-match-count="treeSearchMatchCount"
            :drop-target-key="dragDropTarget?.key || ''"
            :drop-target-active="dragDropTargetActive"
            :drop-target-position="dragDropTarget?.position || ''"
            :menu-disabled="noteDragging"
            :batch-mode="batchMode"
            :selected-ids="selectedNoteIds"
            :selection-disabled="selection.busy.value || loading || refreshing || treeSearchLoading"
            @select-note="(node, checked) => selection.toggle(node, checked)"
            @toggle="toggleTreeNode"
            @select="selectDirectory"
            @open="openLibraryNote"
            @browse-children="selectDirectory"
            @create="showNewChildPicker"
            @attach="openAttachPages"
            @toggle-top="toggleTreeNoteTop"
            @move="openMoveNote"
            @rename="openRenameNote"
            @share="openNoteShare"
            @import="transferDialog?.openImport($event.id)"
            @export="transferDialog?.openExport($event)"
            @delete="deleteSingleNote"
            @search="treeSearchValue = $event"
            @drag-start="onTreeDragStart"
            @drag-end="onTreeDragEnd"
            @collapse="collapse"
          >
            <template #outline>
              <NoteOutlineList
                :headings="previewOutline"
                :active-index="previewActiveOutlineIndex"
                @select="selectPreviewOutline"
              />
            </template>
          </NoteWorkspaceSidebar>
        </aside>
      </template>

      <div class="note-main-panel" :aria-busy="loading || refreshing || loadingMore">
        <NoteReadonlyPreview
          v-if="desktopPreviewOpen && previewNoteId"
          :key="noteCacheScope"
          :note-id="previewNoteId"
          reading-selection
          :batch-mode="batchMode"
          :selected="selectedNoteIds.has(previewNoteId)"
          :selection-disabled="selection.busy.value || loading || refreshing"
          @select-note="selectPreviewNote"
          :seed="previewNoteSeed"
          :breadcrumb="previewBreadcrumb"
          :child-count="previewChildCount"
          :menu-options="previewMenuOptions"
          :outline-target="previewOutlineTarget"
          :return-label="previewReturnLabel"
          :return-icon-only="previewReturnIconOnly"
          @close-preview="exitReading"
          @open-page="openBreadcrumbPage"
          @edit="openDirectoryPage(previewNoteId)"
          @browse-children="selectDirectory(previewNoteId)"
          @breadcrumb-resolved="handlePreviewBreadcrumbResolved"
          @detail-resolved="handlePreviewDetailResolved"
          @unavailable="handlePreviewUnavailable"
          @pending-state="syncPreviewNotePendingState"
          @outline-change="previewOutline = $event"
          @outline-active-change="previewActiveOutlineId = $event"
        />
        <header v-else-if="showDesktopDirectoryHeader" class="note-directory-header">
          <nav class="note-directory-breadcrumbs" :aria-label="$t('note.currentDirectory')">
            <BButton
              class="note-directory-crumb"
              :class="{
                'is-current': currentParentId === null,
                'is-drop-candidate': dragDropTarget?.key === NOTE_TREE_ROOT_KEY,
                'is-drop-target': dragDropTarget?.key === NOTE_TREE_ROOT_KEY && dragDropTargetActive,
                'is-drop-root-start':
                  dragDropTarget?.key === NOTE_TREE_ROOT_KEY && dragDropTarget?.position === 'root-start',
              }"
              :data-note-drop-parent="NOTE_TREE_ROOT_KEY"
              :data-note-drop-title="$t('note.knowledgeRoot')"
              @click="selectDirectory(null)"
            >
              {{ $t('note.knowledgeRoot') }}
            </BButton>
            <template v-for="item in currentBreadcrumb" :key="item.id">
              <span class="note-directory-separator" aria-hidden="true">/</span>
              <BButton
                class="note-directory-crumb"
                :class="{
                  'is-current': item.id === currentParentId,
                  'is-drop-candidate': dragDropTarget?.key === item.id && dragDropTarget?.position === 'inside',
                  'is-drop-target':
                    dragDropTarget?.key === item.id && dragDropTarget?.position === 'inside' && dragDropTargetActive,
                }"
                :data-note-drop-parent="item.id"
                :data-note-drop-title="item.title || $t('note.untitled')"
                @click="openBreadcrumbPage(item)"
              >
                {{ item.title || $t('note.untitled') }}
              </BButton>
            </template>
          </nav>
          <div class="note-directory-title-row">
            <div class="note-directory-title-copy">
              <h2>{{ currentDirectoryTitle || $t('note.knowledgeRoot') }}</h2>
              <span v-if="hasActiveFilter">{{ $t('note.visibleCount', { total: noteTotal }) }}</span>
              <span v-else>{{ $t('note.directoryOrderHint', { count: noteTotal }) }}</span>
            </div>
            <div class="note-directory-actions">
              <BButton
                v-if="currentParentId"
                class="note-open-directory-page"
                :loading="openingPageBodyId === currentParentId"
                @click="openPageBody(currentParentId)"
              >
                <SvgIcon :src="icon.noteTree.openPage" size="15" aria-hidden="true" />
                {{ $t('note.openPageBody') }}
              </BButton>
              <BButton
                v-if="currentParentId && noteTreeWriteEnabled"
                type="primary"
                class="note-new-child-page"
                @click="showNewNotePicker"
              >
                <SvgIcon :src="icon.common.add" size="15" aria-hidden="true" />
                {{ currentParentId ? $t('note.newChildPage') : $t('note.newNote') }}
              </BButton>
              <BDropdown
                v-if="currentDirectoryNode"
                :trigger="'click'"
                :align="'right'"
                :menu-options="currentDirectoryMenuOptions"
              >
                <BButton class="note-directory-more" :aria-label="$t('common.more')">
                  <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
                </BButton>
              </BDropdown>
            </div>
          </div>
        </header>
        <BButton
          v-if="bookmark.isMobile && currentParentId"
          class="note-mobile-current-page-card"
          :loading="openingPageBodyId === currentParentId"
          @click="openPageBody(currentParentId)"
        >
          <span class="note-mobile-current-page-icon">
            <SvgIcon :src="icon.resource.note" size="18" aria-hidden="true" />
          </span>
          <span class="note-mobile-current-page-copy">
            <span class="note-mobile-current-page-label">{{ $t('note.currentPageShort') }}</span>
            <strong>{{ currentDirectoryTitle || $t('note.untitled') }}</strong>
          </span>
          <span class="note-mobile-current-page-action">{{ $t('note.openPageBody') }}</span>
          <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
        </BButton>
        <BLoading
          v-if="!desktopPreviewOpen && listHint && (visibleDragNoteList.length || listHint === t('common.stillLoading'))"
          class="both-center is-refreshing"
          loading
          :title="listHint"
        />
        <div
          v-if="!desktopPreviewOpen && loading && !visibleDragNoteList.length && currentViewMode === 'card'"
          v-show="listHint"
          class="note-library-body note-card-skeleton-wrap"
          data-mobile-resource-scroll
        >
          <div v-for="n in bookmark.isMobile ? 4 : 30" :key="`card-skeleton-${n}`" class="note-card-skeleton">
            <div class="skeleton-line long"></div>
            <div class="skeleton-line"></div>
            <div class="skeleton-line short"></div>
            <div class="skeleton-tags">
              <div class="skeleton-chip"></div>
              <div class="skeleton-chip"></div>
            </div>
          </div>
        </div>
        <VueDraggable
          v-else-if="!desktopPreviewOpen && currentViewMode === 'card' && visibleDragNoteList.length"
          v-auto-scrollbar
          v-range-selection-scroll="rangeSelection"
          :disabled="!canDragNote" :inert="loading || undefined"
          :sort="false"
          :animation="200"
          v-model="visibleDragNoteList"
          class="note-library-body"
          data-mobile-resource-scroll
          @start="onStart"
          @move="onDragMove"
          @end="onEnd"
          ghost-class="note-card-drag-ghost"
          chosen-class="note-card-drag-chosen"
          drag-class="note-card-dragging"
          :scroll-sensitivity="50"
          :forceFallback="true"
          :fallback-on-body="true"
          :touchStartThreshold="10"
          :delay="0"
          :fallback-tolerance="4"
        >
          <RightMenu
            v-for="(note, index) in visibleDragNoteList"
            v-range-select="{ controller: rangeSelection, key: String(note.id), group: 'list' }"
            :key="note.id"
            :data-note-sort-id="String(note.id)"
            :data-note-drop-parent="String(note.id)"
            :data-note-drop-title="note.title || $t('note.untitled')"
            :class="{
              'note-sort-item': true,
              'note-cover-item': index === coverIndex,
              'note-drop-candidate': dragDropTarget?.key === String(note.id) && dragDropTarget?.position === 'inside',
              'note-drop-target':
                dragDropTarget?.key === String(note.id) &&
                dragDropTarget?.position === 'inside' &&
                dragDropTargetActive,
            }"
            :menu="menuForNote(note)"
            @select="handleNoteMenuSelect($event, note)"
          >
            <note-card
              data-range-select="primary"
              :note="note"
              :selected="selection.ids.value.includes(String(note.id))"
              :selection-disabled="selection.busy.value || loading || refreshing"
              @update:selected="(checked) => selection.toggle(note, checked)"
              :batch-mode="batchMode"
              :tree-read-enabled="noteTreeReadEnabled"
              :tree-write-enabled="noteTreeWriteEnabled"
              @open="openLibraryNote(note)"
              @open-parent="openLibraryNote"
              @nodeTypeChange="handleNodeTypeChange"
              @action="handleNoteCardAction($event, note)"
            />
          </RightMenu>
        </VueDraggable>
        <div
          v-if="!desktopPreviewOpen && currentViewMode === 'list' && (loading || visibleDragNoteList.length)"
          class="note-library-body-list"
        >
          <div v-if="loading && !visibleDragNoteList.length" v-show="listHint" class="note-list note-list-skeleton-wrap" data-mobile-resource-scroll>
            <!--
              骨架高度要贴住真实行高,否则数据落地时列表会跳。
              桌面:标题 + 摘要两行(标签与摘要同占一行,不额外占高)。
              手机:标题、摘要、chip 行是纵向堆叠的三段(实测整项 109px),
              少了 chip 那段骨架就会比真实项矮约 40px。
            -->
            <div v-for="n in 12" :key="`list-skeleton-${n}`" class="note-list-skeleton-item">
              <div class="skeleton-line long"></div>
              <div class="skeleton-line short"></div>
              <template v-if="bookmark.isMobile">
                <div class="skeleton-line medium"></div>
                <div class="skeleton-list-chips">
                  <div class="skeleton-chip"></div>
                  <div class="skeleton-chip"></div>
                </div>
              </template>
            </div>
          </div>
          <VueDraggable
            v-else
            v-auto-scrollbar
            v-range-selection-scroll="rangeSelection"
            :disabled="!canDragNote" :inert="loading || undefined"
            :sort="false"
            :animation="200"
            ref="el"
            v-model="visibleDragNoteList"
            class="note-list"
            data-mobile-resource-scroll
            @start="onStart"
            @move="onDragMove"
            @end="onEnd"
            :scroll-sensitivity="50"
            :forceFallback="true"
            :fallback-on-body="true"
            :touchStartThreshold="10"
            :delay="0"
            :fallback-tolerance="4"
          >
            <RightMenu
              v-for="note in visibleDragNoteList"
            v-range-select="{ controller: rangeSelection, key: String(note.id), group: 'list' }"
              :key="note.id"
              :data-note-sort-id="String(note.id)"
              :data-note-drop-parent="String(note.id)"
              :data-note-drop-title="note.title || $t('note.untitled')"
              :class="{
                'note-sort-item': true,
                'note-drop-candidate': dragDropTarget?.key === String(note.id) && dragDropTarget?.position === 'inside',
                'note-drop-target':
                  dragDropTarget?.key === String(note.id) &&
                  dragDropTarget?.position === 'inside' &&
                  dragDropTargetActive,
              }"
              :menu="menuForNote(note)"
              @select="handleNoteMenuSelect($event, note)"
            >
              <note-list-item
                data-range-select="primary"
                :note="note"
                :selected="selection.ids.value.includes(String(note.id))"
                :selection-disabled="selection.busy.value || loading || refreshing"
                @update:selected="(checked) => selection.toggle(note, checked)"
                :batch-mode="batchMode"
                :tree-read-enabled="noteTreeReadEnabled"
                :tree-write-enabled="noteTreeWriteEnabled"
                @open="openLibraryNote(note)"
                @open-parent="openLibraryNote"
                @nodeTypeChange="handleNodeTypeChange"
                @action="handleNoteCardAction($event, note)"
              />
            </RightMenu>
          </VueDraggable>
        </div>
        <div v-if="!desktopPreviewOpen && moreHint" class="note-load-more">
          <BLoading inline loading :title="moreHint" />
        </div>
        <div v-if="!desktopPreviewOpen && !loading && !visibleDragNoteList.length" class="note-empty-state">
          <span class="note-empty-icon"><SvgIcon :src="icon.resource.note" size="28" /></span>
          <!-- 区分「搜索/标签筛选无命中」与「新用户没笔记」 -->
          <template v-if="listError">
            <strong role="alert">{{ t('note.loadFailed') }}</strong>
            <BButton @click="reloadNotes()">{{ t('common.retry') }}</BButton>
          </template>
          <template v-else-if="hasActiveFilter">
            <strong>{{ $t(pendingOnly ? 'inbox.pendingFilterEmpty' : 'note.noFilterMatch') }}</strong>
            <BButton type="primary" class="note-create-button" @click="clearFilters">
              {{ $t('note.clearFilter') }}
            </BButton>
          </template>
          <template v-else-if="currentParentId">
            <strong>{{ $t('note.noSubpagesForCurrent') }}</strong>
            <p>{{ $t('note.noSubpagesHint', { title: currentDirectoryTitle || $t('note.untitled') }) }}</p>
            <div v-if="noteTreeWriteEnabled" class="note-empty-actions">
              <BButton type="primary" class="note-create-button" @click="showNewNotePicker">
                {{ $t('note.newChildPage') }}
              </BButton>
              <BButton
                v-if="currentDirectoryNode"
                class="note-attach-button"
                @click="openAttachPages(currentDirectoryNode)"
              >
                <SvgIcon :src="icon.noteTree.move" size="15" aria-hidden="true" />
                {{ $t('note.addExistingPages') }}
              </BButton>
            </div>
          </template>
          <template v-else>
            <strong>{{ $t('note.empty') }}</strong>
            <p>{{ $t('note.emptyHint') }}</p>
            <BButton type="primary" class="note-create-button" @click="showNewNotePicker">
              {{ $t('note.newNote') }}
            </BButton>
          </template>
        </div>
        <NoteTreeDropFeedback
          :visible="!desktopPreviewOpen && noteDragging && Boolean(dragDropTarget)"
          :ready="dragDropTargetActive"
          :text="dragDropHint"
        />
      </div>
    </NoteWorkspaceShell>

    <!-- 新建笔记类型选择 -->
    <NewNotePickerModal
      v-if="showTypePicker"
      :visible="showTypePicker"
      @update:visible="updateNoteCreatePickerVisible"
      :builtin-templates="orderedBuiltinTemplates"
      :my-templates="orderedMyTemplates"
      :my-templates-state="myTemplatesState"
      @select-blank="handleMobileBlankSelection"
      @select-builtin="handleMobileBuiltinSelection"
      @select-mine="handleMobileTemplateSelection"
      @manage="openTemplateManager"
      @retry="loadMyTemplates"
    />
    <NoteBatchExportDialog
      v-if="batchExportModalVisible"
      v-model:visible="batchExportModalVisible"
      v-model:settings="batchExportSettings"
      :notes="batchExportNotes"
      :busy="batchExporting"
      :error="batchExportError"
      :completed="batchExportCompleted"
      @export="exportSelectedNotes"
    />
    <ActionCardModal
      v-if="singleNoteExportModalVisible"
      v-model:visible="singleNoteExportModalVisible"
      mask-closable
      :title="$t('noteDetail.exportNote')"
      width="min(var(--ui-layout-680, 680px), 88vw)"
      :sections="singleNoteExportSections"
      :note="$t('noteDetail.exportNoteDesc')"
    />

    <ResourceBatchActionBar
      :range-selection="rangeSelection"
      :show-mobile-project="false"
      selection-module="notes"
      :selection-visible-count="selection.visibleSelected.value"
      :open="batchMode"
      :mobile="bookmark.isMobile"
      :summary="batchActionSummary"
      :aria-label="$t('resourceOutcome.batch.ariaLabel')"
      :clear-label="$t('resourceOutcome.batch.clear')"
      :show-clear="selectedVisibleCount > 0"
      :show-mobile-primary="false"
      :primary-label="$t('materialReview.title')"
      :more-label="$t('common.more')"
      :primary-disabled="!selectedVisibleCount"
      :primary-disabled-reason="!selectedVisibleCount ? $t('resourceOutcome.batch.selectFirst') : ''"
      @clear="clearSelectedNotes"
      @more="mobileBatchActionsOpen = true"
      @primary="openSelectedOutcomeDrawer"
    >
      <template #leading>
        <BTooltip
          v-if="desktopPreviewOpen"
          class="batch-action-preview-help"
          role="img"
          :aria-label="$t('note.batchPreviewSelectionHint')"
          :title="$t('note.batchPreviewSelectionHint')"
          always
        >
          <SvgIcon :src="icon.ai.materials" size="18" aria-hidden="true" />
        </BTooltip>
        <BTooltip
          v-else
          :title="$t(allVisibleChecked ? 'note.unselectAllCurrentHint' : 'note.selectAllCurrentHint')"
          :disabled="bookmark.isMobile"
          always
        >
          <span class="batch-action-select-all" @click.stop>
            <BCheckbox
              controlled
              :checked="allVisibleChecked"
              :indeterminate="someVisibleChecked"
              :disabled="!batchSelectionCandidates.length || selection.busy.value || loading || refreshing || rangeSelection.selecting"
              :aria-label="$t(allVisibleChecked ? 'note.unselectAllCurrent' : 'note.selectAllCurrent')"
              @change="setAllVisibleChecked"
            />
          </span>
        </BTooltip>
      </template>
      <template #mobile-actions>
        <BButton
          class="batch-action-delete"
          :disabled="!selectedVisibleCount || selection.busy.value || rangeSelection.selecting"
          @click="batchDeleteNote"
        >
          <SvgIcon :src="icon.noteDetail.delete" size="16" aria-hidden="true" />
          {{ $t('common.delete') }}
        </BButton>
      </template>
      <template #actions>
        <BButton :disabled="!selectedVisibleCount || selection.busy.value" @click="openBatchTags">
          <SvgIcon :src="icon.resource.tag" size="16" aria-hidden="true" />
          {{ $t('resourceCenter.batch.manageTags') }}
        </BButton>
        <BButton :disabled="!selectedVisibleCount" @click="openSelectedAiOrganize">
          <SvgIcon :src="icon.ai.organize" size="16" aria-hidden="true" />
          {{ $t('bookmarkMg.aiOrganizeBtn') }}
        </BButton>
        <BDropdown trigger="click" align="right" :menu-options="desktopBatchMoreOptions">
          <BButton :disabled="!selectedVisibleCount || batchExporting" :aria-label="$t('common.more')">
            <SvgIcon :src="icon.common.more" size="16" aria-hidden="true" />
            {{ $t('common.more') }}
          </BButton>
        </BDropdown>
        <BButton class="batch-action-delete" :disabled="!selectedVisibleCount" @click="batchDeleteNote">
          <SvgIcon :src="icon.noteDetail.delete" size="16" aria-hidden="true" />
          {{ $t('note.deleteSelected') }}
        </BButton>
      </template>
    </ResourceBatchActionBar>
    <ResourceOutcomeDrawer
      v-model:open="outcomeDrawerOpen"
      :resources="outcomeResources"
      :quick-actions="noteOutcomeQuickActions"
      surface="note_library"
    />
    <NoteTagConfig
      v-if="tagConfigVisible && activeTagNote"
      v-model:visible="tagConfigVisible"
      :note="activeTagNote"
      @saveTag="handleNoteTagsSaved"
    />
    <NoteMoveModal
      v-if="noteTreeWriteEnabled && (activeMoveNote || activeMoveNotes.length)"
      v-model:visible="moveNoteVisible"
      :note="activeMoveNote"
      :notes="activeMoveNotes"
      :selection-operation="moveSelectionOperation"
      @moved="handleNoteMoved"
    />
    <NoteAttachPagesModal
      v-if="noteTreeWriteEnabled && activeAttachTarget"
      v-model:visible="attachPagesVisible"
      :target-note="activeAttachTarget"
      @attached="handlePagesAttached"
    />
    <NoteRenameModal
      v-if="activeRenameNote"
      v-model:visible="renameNoteVisible"
      :note="activeRenameNote"
      @renamed="handleNoteRenamed"
    />
    <NoteShareModal
      v-if="activeShareNote"
      v-model:visible="shareNoteVisible"
      :note="activeShareNote"
      @close="activeShareNote = null"
    />
    <NoteDirectoryDrawer
      v-if="bookmark.isMobile && mobileDirectoryMounted"
      v-model:open="mobileDirectoryOpen"
      :current-parent-id="currentParentId"
      :directory-enabled="noteTreeMobileEnabled"
      :write-enabled="noteTreeWriteEnabled"
      @select="selectDirectory"
      @open-page="openPageBody($event.id)"
      @create="showNewChildPicker"
      @attach="openAttachPages"
      @toggle-top="toggleTreeNoteTop"
      @move="openMoveNote"
      @share="openNoteShare"
            @import="transferDialog?.openImport($event.id)"
            @export="transferDialog?.openExport($event)"
      @delete="deleteSingleNote"
    />
    <MobilePageActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobileNoteActionsOpen"
      :object-title="String(activeMobileNote?.title || t('note.untitled'))"
      :actions="mobileNoteActions"
      @action="handleMobileNoteAction"
    />
    <MobilePageActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobilePageActionsOpen"
      :title="t('note.mobileActionsTitle')"
      :actions="mobilePageActions"
      @action="handleMobilePageAction"
    />
    <ResourceBatchActionsDrawer
      v-if="bookmark.isMobile"
      selection-module="notes"
      v-model:open="mobileBatchActionsOpen"
      :title="t('note.selectedCount', { count: selectedVisibleCount })"
      :actions="mobileBatchActions"
      @action="handleMobileBatchAction"
    />
    <NoteTransferDialog ref="transferDialog" @changed="refreshAfterImport" />
  </ResourcePageShell>
</template>

<script lang="ts" setup>
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import { vRangeSelect, vRangeSelectionScroll } from '@/directives/rangeSelection';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import NoteTransferDialog from '@/components/noteLibrary/transfer/NoteTransferDialog.vue';
  import { useProjectResourceAction } from '@/composables/useProjectResourceAction';
  const transferMenuItems = computed(() => [
    ...(user.adminContext?.mode === 'readonly' ? [] : [{ key: 'import', label: t('noteTransfer.import'), icon: icon.file_upload }]),
    { key: 'divider', divider: true },
    { key: 'templates', label: t('note.templateManager.title'), icon: icon.noteDetail.template },
  ]);
  function refreshAfterImport() { noteLibraryCache.markListsStale(noteCacheScope.value); void Promise.all([reloadNotes(true), refreshTree()]); }
  function handleTransferMenu(key: string) {
    if (key === 'import') { if (!blockGuestWrite('import-notes')) transferDialog.value?.openImport(currentParentId.value); }
    else if (key === 'templates') void openTemplateManager();
  }
  const transferDialog = ref<InstanceType<typeof NoteTransferDialog> | null>(null);
  useFeatureIntent('note-import', () => handleTransferMenu('import'));
  const { canJoinProject, joinProject } = useProjectResourceAction();
  import { MAX_NOTE_BATCH_ACTION_ITEMS } from '@lightnote/shared/resource-selection';
  import icon from '@/config/icon.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useRouter } from 'vue-router';
  import { useNoteLibraryNavigation } from '@/composables/useNoteLibraryNavigation';
  import { useResourceSelection } from '@/composables/useResourceSelection';
  import { useFeatureIntent } from '@/composables/useFeatureShortcuts';
  import type { SelectionOperation } from '@/store/resourceSelection';
  import { runOrderedBatch } from '@/utils/orderedBatch';
  import { apiBasePost } from '@/http/request.ts';
  import { computed, defineAsyncComponent, nextTick, onActivated, onBeforeUnmount, ref, watch } from 'vue';
  import { storeToRefs } from 'pinia';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore, inboxStore, useNoteLibraryCacheStore, useNoteWorkspaceStore, useUserStore } from '@/store';
  import { VueDraggable } from 'vue-draggable-plus';
  import NoteWorkspaceShell from '@/components/noteLibrary/workspace/NoteWorkspaceShell.vue';
  import NoteWorkspaceSidebar from '@/components/noteLibrary/workspace/NoteWorkspaceSidebar.vue';
  import NoteTreeDropFeedback from '@/components/noteLibrary/tree/NoteTreeDropFeedback.vue';
  import { useAndroidPullRefresh } from '@/composables/useAndroidPullRefresh';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import NoteCard from '@/components/noteLibrary/library/NoteCard.vue';
  import { hasNoteImage } from '@/components/noteLibrary/library/notePreview';
  import NoteListItem from '@/components/noteLibrary/library/NoteListItem.vue';
  import TagFilterSelector from '@/components/noteLibrary/library/TagFilterSelector.vue';
  import NoteOutlineList from '@/components/noteLibrary/detail/NoteOutlineList.vue';
  import { preloadNoteEditorRuntime } from '@/components/noteLibrary/detail/editorRuntimeLoader';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BDropdown from '@/components/base/BasicComponents/BDropdown.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
  import ViewModeToggle from '@/components/base/ViewModeToggle.vue';
  import { DEFAULT_NOTE_VIEW_MODE, getNoteParentOpenMode, shouldOpenNoteDirectly } from '@/utils/preferences.ts';
  import { collectVisibleNoteTreeItems, hasMeaningfulNoteContent, shouldBrowseNoteChildrenOnOpen } from '@/utils/noteTree';
  import type { NoteWorkspaceLayoutState } from '@/utils/noteWorkspaceLayout';
  import { recordOperation } from '@/api/commonApi.ts';
  import {
    collapseNoteDeletePreviews,
    DISABLED_NOTE_TREE_FEATURES,
    fetchNoteDeletePreview,
    fetchNoteTreeFeatures,
    type NoteDeletePreview,
    type NoteTreeFeatures,
    type NoteTreeMoveResult,
  } from '@/api/noteTree';
  import { recordNoteTreeProductEvent } from '@/api/noteTreeTelemetry';
  import {
    buildNoteDetailRequestScope,
    invalidateNoteDetailPrefetch,
    prefetchNoteDetail,
  } from '@/api/noteDetailPrefetch';
  import { BUILTIN_NOTE_TEMPLATES, sortBuiltinNoteTemplates } from '@/config/noteTemplates.ts';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import RightMenu from '@/components/base/RightMenu.vue';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import { useInboxEnqueue } from '@/composables/useInboxEnqueue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useMobileNavigationState } from '@/composables/useMobileNavigationState';
  import ResourceBatchActionsDrawer from '@/components/resourceActions/ResourceBatchActionsDrawer.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { createMobileResourceHubActions, mobileCreateAction, mobileResourceHubPath } from '@/utils/mobileResourceHubActions';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import ResourceOutcomeDrawer, {
    type ResourceOutcomeQuickAction,
    type ResourceOutcomeResource,
  } from '@/components/resourceActions/ResourceOutcomeDrawer.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { NOTE_TREE_ROOT_KEY, useNoteTree } from '@/composables/useNoteTree';
  import { useNoteTreeDragDrop } from '@/composables/useNoteTreeDragDrop';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { resolveGrowthNoteCreateReturnPath } from '@/utils/noteDetailNavigation';
  import { deliverGeneratedFile } from '@/utils/fileDelivery';
  import { isLightNoteAndroidApp } from '@/utils/androidBridge';
  import { prefetchResolvedRoute } from '@/utils/routePrefetch';
  import { deliverExportViaAndroidBridge } from '@/utils/androidFileExport';
  import {
    createNoteExportSettings,
    noteExportFormat,
    orderNotesForMergedExport,
    type BatchExportNote,
    type NoteBatchExportMode,
  } from '@/utils/noteBatchExport';
  import {
    RESOURCE_LIST_PAGE_SIZE,
    isNearResourceScrollEnd,
    mergeResourcePage,
    mergeResourceRefreshedHead,
  } from '@/utils/resourcePagination';
  import { confirmNoteCreateShareExposure } from '@/utils/noteShareExposure';
  import AsyncFeatureLoadingOverlay from '@/components/base/AsyncFeatureLoadingOverlay.vue';
  import {
    NOTE_LIBRARY_FEATURES_FRESH_MS,
    NOTE_LIBRARY_LIST_FRESH_MS,
    NOTE_LIBRARY_TAGS_FRESH_MS,
    buildNoteLibraryListCacheKey,
    type NoteLibraryReturnScrollSnapshot,
  } from '@/store/noteLibraryCache';

  const createDeferredLibraryFeature = (loader: () => Promise<any>) =>
    defineAsyncComponent({
      loader,
      loadingComponent: AsyncFeatureLoadingOverlay,
      delay: 180,
      suspensible: false,
    });
  const NoteDirectoryDrawer = createDeferredLibraryFeature(
    () => import('@/components/noteLibrary/tree/NoteDirectoryDrawer.vue'),
  );
  const NoteAttachPagesModal = createDeferredLibraryFeature(
    () => import('@/components/noteLibrary/tree/NoteAttachPagesModal.vue'),
  );
  const NoteMoveModal = createDeferredLibraryFeature(() => import('@/components/noteLibrary/tree/NoteMoveModal.vue'));
  const NoteRenameModal = createDeferredLibraryFeature(
    () => import('@/components/noteLibrary/tree/NoteRenameModal.vue'),
  );
  const NoteShareModal = createDeferredLibraryFeature(
    () => import('@/components/noteLibrary/share/NoteShareModal.vue'),
  );
  const NoteBatchExportDialog = createDeferredLibraryFeature(
    () => import('@/components/noteLibrary/NoteBatchExportDialog.vue'),
  );
  const ActionCardModal = createDeferredLibraryFeature(() => import('@/components/base/ActionCardModal.vue'));
  const NewNotePickerModal = createDeferredLibraryFeature(
    () => import('@/components/noteLibrary/library/NewNotePickerModal.vue'),
  );
  const NoteReadonlyPreview = createDeferredLibraryFeature(
    () => import('@/components/noteLibrary/library/NoteReadonlyPreview.vue'),
  );
  const NoteTagConfig = defineAsyncComponent(() => import('@/components/noteLibrary/detail/NoteTagConfig.vue'));

  const { t, locale } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const noteWorkspace = useNoteWorkspaceStore();
  const noteLibraryCache = useNoteLibraryCacheStore();
  const noteCacheScope = computed(() => buildNoteDetailRequestScope(user));
  const {
    detailTab,
    libraryRootEntryRequestToken,
    sidebarPreferredOpen: noteSidebarExpanded,
    sidebarWidth: noteWorkspaceSidebarWidth,
  } = storeToRefs(noteWorkspace);
  const { previewNoteId, openPreview, closePreview } = useNoteLibraryNavigation(
    router,
    computed(() => bookmark.isMobile),
  );
  const desktopPreviewOpen = computed(() => !bookmark.isMobile && Boolean(previewNoteId.value));
  const librarySidebarOverlayOpen = ref(false);
  const libraryWorkspaceMode = ref<NoteWorkspaceLayoutState['mode'] | null>(null);

  function setLibrarySidebarOverlayOpen(value: boolean) {
    librarySidebarOverlayOpen.value = value;
  }

  function handleLibraryLayoutChange(layout: NoteWorkspaceLayoutState) {
    if (libraryWorkspaceMode.value && libraryWorkspaceMode.value !== layout.mode) {
      librarySidebarOverlayOpen.value = false;
    }
    libraryWorkspaceMode.value = layout.mode;
  }
  const initialFeatureSnapshot = noteLibraryCache.readFeatures(noteCacheScope.value);
  const noteTreeFeatures = ref<NoteTreeFeatures>({
    ...(initialFeatureSnapshot?.features || DISABLED_NOTE_TREE_FEATURES),
  });
  const noteTreeFeaturesReady = ref(Boolean(initialFeatureSnapshot));
  const noteTreeReadEnabled = computed(() => noteTreeFeatures.value.note_tree_read);
  const noteTreeWriteEnabled = computed(() => noteTreeFeatures.value.note_tree_write);
  const noteTreeMobileEnabled = computed(() => noteTreeReadEnabled.value && noteTreeFeatures.value.note_tree_mobile);
  const noteTreeSubtreeTrashEnabled = computed(
    () => noteTreeWriteEnabled.value && noteTreeFeatures.value.note_tree_subtree_trash,
  );

  const showDesktopDirectoryHeader = computed(
    () => !bookmark.isMobile && Boolean(currentParentId.value) && (!noteTreeFeaturesReady.value || noteTreeReadEnabled.value),
  );
  // Store 在 setup 时已从 localStorage 同步恢复展开偏好；展开用户先占住最终侧栏宽度，折叠用户维持单栏。
  const showNoteWorkspaceSidebar = computed(
    () =>
      noteTreeReadEnabled.value ||
      (!bookmark.isMobile && desktopPreviewOpen.value) ||
      (!bookmark.isMobile && !noteTreeFeaturesReady.value && noteSidebarExpanded.value),
  );
  const isMediumNoteLayout = computed(() => bookmark.isTablet);
  const showNoteSidebar = computed(
    () => !bookmark.isMobile && (!isMediumNoteLayout.value || noteSidebarExpanded.value),
  );

  const { resetCurrentResourceScroll } = useMobileNavigationState();
  const { addResourcesToInbox, removeResourcesFromInbox } = useInboxEnqueue();
  const {
    childrenByParent,
    currentBreadcrumb,
    currentDirectoryTitle,
    currentParentId,
    expandedIds,
    loadingKeys: treeLoadingKeys,
    loadBreadcrumb,
    loadChildren: loadTreeChildren,
    treeError,
    treeSearchChildrenByParent,
    treeSearchError,
    treeSearchExpandedIds,
    treeSearchKeyword,
    treeSearchLoading,
    treeSearchMatchCount,
    openDirectoryPage: openTreeDirectoryPage,
    refreshTree,
    searchTree,
    selectDirectory: selectTreeDirectory,
    toggleExpanded: toggleTreeNodeBase,
  } = useNoteTree({ enabled: noteTreeReadEnabled, loadTree: false });

  let revalidateDirectoryOnEntry = router.currentRoute.value.meta.revalidateNoteLibraryTree === true;
  watch(
    [noteTreeReadEnabled, noteCacheScope, () => router.currentRoute.value.name, () => bookmark.isMobile],
    ([enabled, , routeName, isMobile], _, onCleanup) => {
      if (!enabled || routeName !== 'noteLibrary') return;
      // 移动抽屉打开时会独立读取当前层，回库不重复校验隐藏的目录。
      if (!revalidateDirectoryOnEntry || isMobile) {
        void loadTreeChildren();
        return;
      }
      revalidateDirectoryOnEntry = false;
      const request = new AbortController();
      onCleanup(() => request.abort());
      void noteWorkspace.revalidateTree(request.signal);
    },
    { immediate: true },
  );
  async function loadNoteTreeFeatureSnapshot() {
    const requestScope = noteCacheScope.value;
    let next = { ...DISABLED_NOTE_TREE_FEATURES } as NoteTreeFeatures;
    try {
      next = await fetchNoteTreeFeatures();
    } catch {
      // 前端先于后端发布、网络异常或灰度接口不可用时失败关闭；普通平铺笔记库仍可使用。
    }
    if (requestScope !== noteCacheScope.value) return;
    noteTreeFeatures.value = next;
    noteLibraryCache.writeFeatures(requestScope, next);
    if (!next.note_tree_read) {
      const query = { ...router.currentRoute.value.query };
      if (Object.prototype.hasOwnProperty.call(query, 'parent')) {
        delete query.parent;
        delete query._rt;
        await router.replace({ path: '/noteLibrary', query });
      }
    }
    noteTreeFeaturesReady.value = true;
  }

  if (!initialFeatureSnapshot || Date.now() - initialFeatureSnapshot.updatedAt > NOTE_LIBRARY_FEATURES_FRESH_MS) {
    void loadNoteTreeFeatureSnapshot();
  }
  watch(noteCacheScope, (scope, previousScope) => {
    if (!previousScope || scope === previousScope) return;
    const cached = noteLibraryCache.readFeatures(scope);
    noteTreeFeatures.value = { ...(cached?.features || DISABLED_NOTE_TREE_FEATURES) };
    noteTreeFeaturesReady.value = Boolean(cached);
    if (!cached || Date.now() - cached.updatedAt > NOTE_LIBRARY_FEATURES_FRESH_MS) {
      void loadNoteTreeFeatureSnapshot();
    }
  });
  const noteList = ref<any[]>([]);
  const visibleDragNoteList = ref<any[]>([]);
  // 在原顺序中选首张带图笔记，不挪动置顶项，也不修改拖拽和范围选择顺序。
  const coverIndex = computed(() => visibleDragNoteList.value.findIndex(hasNoteImage));
  const openingNoteId = ref('');
  // 首次列表请求要等待目录功能开关快照；默认进入加载态，避免请求启动前短暂误显空状态。
  const loading = ref(true);
  const loadingMore = ref(false);
  // 同范围的缓存可继续使用，跨范围保留列表位置但暂停旧结果交互。
  const refreshing = ref(false);
  const initialTagSnapshot = noteLibraryCache.readTags(noteCacheScope.value);
  const noteTotal = ref(0);
  const notePage = ref(0);
  const noteHasMore = ref(false);
  const treeMotionExpansionIds = ref<Set<string>>(new Set());
  const treeMotionCleanupTimers = new Map<string, number>();
  const searchValue = ref('');
  const treeSearchValue = ref('');
  const debouncedSearch = ref('');
  const searchPending = computed(() => searchValue.value.trim().toLowerCase() !== debouncedSearch.value);
  const listError = ref(false);
  const listHint = useLoadingHint(() => loading.value && !searchPending.value && noteTreeFeaturesReady.value);
  const moreHint = useLoadingHint(() => loadingMore.value);
  let appliedListKey = '';
  const searchTimer = ref<number | null>(null);
  const treeSearchTimer = ref<number | null>(null);
  const treeInputPending = computed(
    () => treeSearchTimer.value !== null && treeSearchValue.value.trim() !== treeSearchKeyword.value.trim(),
  );
  const treeSearchActive = computed(() => noteTreeReadEnabled.value && Boolean(treeSearchKeyword.value.trim()));
  const sidebarTreeChildrenByParent = computed(() =>
    treeSearchActive.value ? treeSearchChildrenByParent.value : childrenByParent.value,
  );
  const sidebarTreeExpandedIds = computed(() =>
    treeSearchActive.value ? treeSearchExpandedIds.value : expandedIds.value,
  );
  const sidebarTreeLoadingKeys = computed(() => {
    if (!noteTreeFeaturesReady.value && showNoteWorkspaceSidebar.value) {
      return new Set([NOTE_TREE_ROOT_KEY]);
    }
    if (treeSearchActive.value && treeSearchLoading.value) return new Set([NOTE_TREE_ROOT_KEY]);
    if (treeSearchActive.value) return new Set<string>();
    return treeLoadingKeys.value;
  });
  const sidebarTreeError = computed(() => (treeSearchActive.value ? treeSearchError.value : treeError.value));
  const treeDragEnabled = computed(() => !bookmark.isMobile && noteTreeWriteEnabled.value && !treeSearchActive.value);
  const {
    beginPointerDrag,
    completePointerDrag,
    dragDropHint,
    dragDropTarget,
    dragDropTargetActive,
    moveNoteIntoTarget,
    noteDragging,
    onTreeDragEnd,
    onTreeDragStart,
    resolveDropTargetAtPoint,
    scheduleDragDropTarget,
    takePointerDropSnapshot,
    treeMovePending,
  } = useNoteTreeDragDrop({
    enabled: treeDragEnabled,
    childrenByParent,
    visibleChildrenByParent: sidebarTreeChildrenByParent,
    t,
    getScrollElement: noteTreeScrollElement,
    getSourceParentId(sourceId) {
      const source = noteList.value.find((item) => String(item.id) === sourceId);
      if (!source) return undefined;
      return source.parentId ? String(source.parentId) : null;
    },
    canCommit: () => !blockGuestWrite('move-note'),
    async onMoveConfirmed({ sourceId, result }) {
      noteLibraryCache.invalidateMovedNoteLists(noteCacheScope.value, result);
      const shouldRefreshBreadcrumb = currentBreadcrumb.value.some((item) => item.id === sourceId);
      if (shouldRefreshBreadcrumb) noteWorkspace.invalidateBreadcrumbBranch(sourceId);
      await Promise.all([
        reloadNotes(),
        shouldRefreshBreadcrumb ? loadBreadcrumb(currentParentId.value) : Promise.resolve(),
      ]);
    },
    logLabel: 'note-library',
  });
  let noteRequestSeq = 0;
  const showTypePicker = ref(false);
  const growthNoteCreateReturnPath = ref('');
  let growthNoteCreateRequestVersion = 0;
  const createParentOverride = ref<string | null | undefined>(undefined);
  const tagConfigVisible = ref(false);
  const activeTagNote = ref<any | null>(null);
  const activeMoveNote = ref<any | null>(null);
  const activeMoveNotes = ref<any[]>([]);
  const moveSelectionOperation = ref<SelectionOperation | null>(null);
  const moveNoteVisible = ref(false);
  const activeAttachTarget = ref<{ id: string; title?: string } | null>(null);
  const attachPagesVisible = ref(false);
  const activeRenameNote = ref<{ id: string; title?: string; revision?: number } | null>(null);
  const renameNoteVisible = ref(false);
  const batchSelectionCandidates = computed(() => (desktopPreviewOpen.value ? [] : visibleDragNoteList.value));
  const selection = useResourceSelection(
    'notes',
    batchSelectionCandidates,
    'note',
    computed(() => loading.value || refreshing.value),
    () => {
      noteLibraryCache.markListsStale(noteCacheScope.value);
      return Promise.all([queryNotePage(1, false, true, true), getAllTags(true)]);
    },
  );
  const batchMode = selection.mode;
  const selectedNoteIds = computed(() => new Set(selection.ids.value));
  let exportOperation: SelectionOperation | null = null;
  const batchExportModalVisible = ref(false);
  const batchExporting = ref(false);
  const batchExportNotes = ref<BatchExportNote[]>([]);
  const batchExportSettings = ref(createNoteExportSettings());
  const batchExportError = ref('');
  const batchExportCompleted = ref(0);
  const singleNoteExportModalVisible = ref(false);
  const singleNoteExporting = ref(false);
  const activeExportNote = ref<any | null>(null);
  const batchInboxMutating = ref(false);
  const outcomeDrawerOpen = ref(false);
  const outcomeResources = ref<ResourceOutcomeResource[]>([]);
  watch([outcomeDrawerOpen, moveNoteVisible, batchExportModalVisible, batchExporting], (values) => {
    if (!values.some(Boolean)) selection.finish();
  });
  watch(selection.active, (active) => {
    if (!active) {
      outcomeDrawerOpen.value = false;
      moveNoteVisible.value = false;
      batchExportModalVisible.value = false;
      batchExporting.value = false;
      exportOperation = null;
    }
  });
  const mobilePageActionsOpen = ref(false);
  const mobileNoteActionsOpen = ref(false);
  const activeMobileNote = ref<any | null>(null);
  const mobileBatchActionsOpen = ref(false);
  const mobileDirectoryOpen = ref(false);
  // 首次打开仍然懒加载；之后保持实例挂载。抽屉关闭会先释放移动端 history 占位，
  // 若随 open=false 立即卸载，子组件稍后派发的目录 select 会被 Vue 丢弃。
  const mobileDirectoryMounted = ref(false);
  const previewNoteSeed = ref<Record<string, any> | null>(null);
  interface PreviewOutlineItem {
    id?: string;
    text: string;
    level: number;
  }
  interface PreviewBreadcrumbTarget {
    id: string;
    title: string;
  }
  interface PreviewBreadcrumbResolution {
    noteId: string;
    items: PreviewBreadcrumbTarget[];
  }
  interface PreviewDetailResolution {
    noteId: string;
    detail: Record<string, any>;
  }
  const previewOutline = ref<PreviewOutlineItem[]>([]);
  const previewActiveOutlineId = ref<string | null>(null);
  const previewOutlineTarget = ref<{ id: string; requestId: number } | null>(null);
  const openingPageBodyId = ref('');
  let previewOutlineRequestId = 0;
  let previewPendingLocallyChanged = false;
  let previewSeedScope = '';
  let pendingPreviewPathId = '';
  const previewBreadcrumb = computed(() =>
    previewNoteId.value ? noteWorkspace.breadcrumbByNote[previewNoteId.value] || [] : [],
  );
  const hasLibraryNoteContext = computed(() => desktopPreviewOpen.value || Boolean(currentParentId.value));
  // 从大纲后退到根目录后，再点笔记应留在当前可见的页面树。
  watch(
    () => router.currentRoute.value.path === '/noteLibrary' && !bookmark.isMobile && !hasLibraryNoteContext.value,
    (atLibraryRoot) => {
      if (atLibraryRoot) detailTab.value = 'pages';
    },
    { immediate: true },
  );
  const librarySidebarMode = computed<'directory' | 'outline'>({
    get: () => (hasLibraryNoteContext.value && detailTab.value === 'outline' ? 'outline' : 'directory'),
    set: (value) => {
      if (!hasLibraryNoteContext.value) return;
      detailTab.value = value === 'outline' ? 'outline' : 'pages';
      if (value === 'outline' && !desktopPreviewOpen.value && currentParentId.value) {
        openCurrentDirectoryOutline(currentParentId.value);
      }
    },
  });
  const previewActiveOutlineIndex = computed(() => {
    if (!previewActiveOutlineId.value) return null;
    const index = previewOutline.value.findIndex((heading) => heading.id === previewActiveOutlineId.value);
    return index >= 0 ? index : null;
  });

  function selectPreviewOutline(index: number) {
    const headingId = previewOutline.value[index]?.id;
    if (!headingId) return;
    previewActiveOutlineId.value = headingId;
    previewOutlineTarget.value = { id: headingId, requestId: ++previewOutlineRequestId };
  }
  const previewChildCount = computed(() => {
    const noteId = String(previewNoteId.value || '').trim();
    const loadedNode = noteId ? findLoadedTreeNode(noteId) : null;
    return Math.max(0, Number(previewNoteSeed.value?.childCount || 0), Number(loadedNode?.childCount || 0));
  });
  interface DesktopPreviewScrollSnapshot {
    top: number;
    left: number;
    viewMode: string;
    context: string;
  }
  const desktopPreviewScrollSnapshots = new Map<string, DesktopPreviewScrollSnapshot>();
  const MOBILE_RETURN_SCROLL_RETRY_DELAYS = [80, 240, 640] as const;
  const mobileReturnScrollRestoreTimers = new Set<number>();
  let mobileReturnScrollRestoreRequestId = 0;
  // 用户自存模板(元信息,不含正文);打开 picker 时异步刷新,不阻塞弹窗展示
  const myTemplates = ref<Array<{ id: string; name: string; description?: string; type: string }>>([]);
  const myTemplatesState = ref<'idle' | 'loading' | 'success' | 'error'>('idle');
  const templateUsage = ref<Record<string, number>>(readTemplateUsage());
  let templatesRequestSeq = 0; // 防旧响应覆盖新响应
  async function loadMyTemplates() {
    const seq = ++templatesRequestSeq;
    if (myTemplatesState.value !== 'success') myTemplatesState.value = 'loading';
    try {
      const res = await apiBasePost('/api/note/queryNoteTemplates');
      if (seq !== templatesRequestSeq) return;
      if (res.status === 200) {
        myTemplates.value = res.data ?? [];
        myTemplatesState.value = 'success';
      } else {
        myTemplatesState.value = 'error';
      }
    } catch {
      if (seq === templatesRequestSeq) myTemplatesState.value = 'error';
    }
  }
  async function gotoNewNote(query: Record<string, string>) {
    if (blockGuestWrite('add-note')) {
      showTypePicker.value = false;
      return;
    }
    const targetQuery = { ...query };
    if (growthNoteCreateReturnPath.value) targetQuery.from = growthNoteCreateReturnPath.value;
    const requestedParentId =
      createParentOverride.value === undefined ? currentParentId.value : createParentOverride.value;
    const parentId = noteTreeWriteEnabled.value ? requestedParentId : null;
    if (parentId) {
      targetQuery.parent = parentId;
      try {
        const exposureDecision = await confirmNoteCreateShareExposure(parentId);
        if (exposureDecision === false) return;
        if (exposureDecision === true) targetQuery.shareExposureAcknowledged = 'true';
      } catch {
        message.error(t('noteShare.manageFailed'));
        return;
      }
    }
    const usageKey = query.builtin ? `builtin:${query.builtin}` : query.templateId ? `mine:${query.templateId}` : '';
    if (usageKey) {
      templateUsage.value = { ...templateUsage.value, [usageKey]: Date.now() };
      localStorage.setItem('note-template-recent-usage', JSON.stringify(templateUsage.value));
    }
    try {
      growthNoteCreateReturnPath.value = '';
      await closeCurrentMobileOverlayThen(
        () => {
          showTypePicker.value = false;
        },
        () => router.push({ path: '/noteLibrary/add', query: targetQuery }),
      );
    } finally {
      createParentOverride.value = undefined;
    }
  }
  function readTemplateUsage() {
    try {
      const parsed = JSON.parse(localStorage.getItem('note-template-recent-usage') || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  const orderedBuiltinTemplates = computed(() => sortBuiltinNoteTemplates(BUILTIN_NOTE_TEMPLATES, templateUsage.value));
  const orderedMyTemplates = computed(() =>
    [...myTemplates.value].sort(
      (a, b) => Number(templateUsage.value[`mine:${b.id}`] || 0) - Number(templateUsage.value[`mine:${a.id}`] || 0),
    ),
  );
  function showNewNotePicker() {
    growthNoteCreateReturnPath.value = '';
    createParentOverride.value = noteTreeWriteEnabled.value ? currentParentId.value : null;
    showTypePicker.value = true;
    loadMyTemplates();
  }

  function showRootNotePicker() {
    createParentOverride.value = null;
    showTypePicker.value = true;
    loadMyTemplates();
  }

  function showNewChildPicker(note: any) {
    growthNoteCreateReturnPath.value = '';
    if (!noteTreeWriteEnabled.value || !note?.id) return;
    createParentOverride.value = String(note.id);
    showTypePicker.value = true;
    loadMyTemplates();
  }

  function updateNoteCreatePickerVisible(visible: boolean) {
    const returnPath = growthNoteCreateReturnPath.value;
    if (visible || !returnPath) {
      showTypePicker.value = visible;
      return;
    }
    growthNoteCreateReturnPath.value = '';
    void closeCurrentMobileOverlayThen(
      () => {
        showTypePicker.value = false;
      },
      () => router.replace(returnPath),
    );
  }

  async function openTemplateManager() {
    growthNoteCreateReturnPath.value = '';
    await closeCurrentMobileOverlayThen(
      () => {
        showTypePicker.value = false;
        mobilePageActionsOpen.value = false;
      },
      () => router.push('/noteLibrary/templates'),
    );
  }

  function openAttachPages(note: any) {
    if (!noteTreeWriteEnabled.value || blockGuestWrite('move-note')) return;
    const id = String(note?.id || '').trim();
    if (!id) return;
    activeAttachTarget.value = { id, title: String(note?.title || '') };
    attachPagesVisible.value = true;
  }

  function handleMobileBlankSelection(type: 'html' | 'markdown' | 'drawing') {
    gotoNewNote({ type });
  }

  function handleMobileBuiltinSelection(template: { key: string; type: 'html' | 'markdown' }) {
    gotoNewNote({ type: template.type, builtin: template.key });
  }

  function handleMobileTemplateSelection(template: { id: string; type: string }) {
    gotoNewNote({ type: template.type, templateId: template.id });
  }

  function syncNotePendingState(noteId: string | null, isPending: boolean) {
    const normalizedId = String(noteId || '').trim();
    if (!normalizedId) return;
    const pending = Boolean(isPending);
    noteList.value.forEach((item) => {
      if (String(item?.id || '') === normalizedId) item.isPending = pending;
    });
    if (String(previewNoteSeed.value?.id || '') === normalizedId) previewNoteSeed.value!.isPending = pending;
    if (String(activeMobileNote.value?.id || '') === normalizedId) activeMobileNote.value!.isPending = pending;
    noteLibraryCache.updateNotePendingState(noteCacheScope.value, normalizedId, pending);
  }

  function syncPreviewNotePendingState(isPending: boolean) {
    // 详情请求可能早于用户点击切换、却晚于写请求返回。发生过本地切换后忽略旧详情回包，
    // 下次打开会因预取已失效而重新读取服务端权威状态。
    if (previewPendingLocallyChanged) return;
    syncNotePendingState(previewNoteId.value, isPending);
  }

  const togglingInboxIds = new Set<string>();
  async function toggleNoteInbox(note: any) {
    const noteId = String(note?.id || '').trim();
    if (!noteId || togglingInboxIds.has(noteId)) return;
    togglingInboxIds.add(noteId);
    const wasPending = Boolean(note.isPending);
    const resource = [{ resourceType: 'note' as const, resourceId: noteId }];
    try {
      const ok = wasPending
        ? await removeResourcesFromInbox(resource, '笔记库')
        : await addResourcesToInbox(resource, '笔记库');
      if (!ok) return;
      if (previewNoteId.value === noteId) previewPendingLocallyChanged = true;
      syncNotePendingState(noteId, !wasPending);
      // 预览可能已经把旧状态写进详情预取；切换后失效，进入编辑页时读取服务端权威状态。
      invalidateNoteDetailPrefetch(user, noteId);
      if (pendingOnly.value && wasPending) {
        const before = noteList.value.length;
        noteList.value = noteList.value.filter((item) => String(item.id) !== noteId);
        noteTotal.value = Math.max(0, noteTotal.value - (before - noteList.value.length));
        await reloadNotes(true);
      }
    } finally {
      togglingInboxIds.delete(noteId);
    }
  }
  function menuForNote(note: any) {
    return [
      {
        key: 'toggleTop',
        label: note.isTop ? t('common.unpin') : t('common.pin'),
        icon: note.isTop ? icon.contextMenu.unpin : icon.contextMenu.pin,
      },
      { key: 'relateTags', label: t('note.relateTags'), icon: icon.manage_categoryBtn_tag },
      {
        key: 'toggleInbox',
        label: note.isPending ? t('inbox.removeExisting') : t('inbox.addExisting'),
        icon: icon.contextMenu.inbox,
      },
      ...(canJoinProject.value
        ? [{ key: 'joinProject', label: t('toolbox.project.join'), icon: icon.toolbox.research }]
        : []),
      { key: 'aiSummary', label: t('materialReview.title'), icon: icon.ai.summary },
      ...(noteTreeWriteEnabled.value
        ? [
            { key: 'createChild', label: t('note.newChildPage'), icon: icon.common.add },
            { key: 'attach', label: t('note.addExistingPages'), icon: icon.noteTree.move },
            { key: 'move', label: t('note.moveThisPage'), icon: icon.noteTree.move },
          ]
        : []),
      { key: 'share', label: t('noteShare.shareAction'), icon: icon.share },
      {
        key: 'export',
        label: t('noteDetail.export'),
        icon: icon.noteDetail.exportLine,
        disabled: singleNoteExporting.value,
      },
      { key: 'note-actions-divider', divider: true },
      { key: 'delete', label: t('common.delete'), icon: icon.table_delete, danger: true },
    ];
  }

  const previewMenuOptions = computed(() => {
    const note = previewNoteSeed.value;
    if (!note) return [];
    return menuForNote(note).map((item: any) =>
      item.divider
        ? item
        : {
            ...item,
            function: () => handleNoteMenuSelect(item.key, note),
          },
    );
  });

  const togglingTopIds = new Set<string>();

  async function toggleNoteTop(note: any) {
    if (blockGuestWrite('pin-note')) return;
    const noteId = String(note?.id || '');
    if (!noteId || togglingTopIds.has(noteId)) return;
    togglingTopIds.add(noteId);
    try {
      const res = await apiBasePost('/api/note/toggleNoteTop', { id: noteId });
      if (res.status !== 200) return;
      note.isTop = Boolean(res.data?.isTop);
      // 卡片、列表和左侧页面树共享同一排序语义。先同步已缓存树避免视觉停留在旧顺序，
      // 再并行读取服务端权威列表与目录，覆盖搜索树和尚未加载的展开分支。
      noteWorkspace.updateNoteMetadata(noteId, { isTop: note.isTop });
      await Promise.all([reloadNotes(), refreshTree()]);
      message.success(note.isTop ? t('common.pinned') : t('common.unpinned'));
      recordOperation({
        module: '笔记库',
        operation: `${note.isTop ? '置顶' : '取消置顶'}笔记【${note.title}】`,
      });
    } catch (error) {
      console.error('Error toggling note pin:', error);
    } finally {
      togglingTopIds.delete(noteId);
    }
  }

  function toggleTreeNoteTop(note: any) {
    return toggleNoteTop(note);
  }

  function openNoteTagConfig(note: any) {
    activeTagNote.value = note;
    tagConfigVisible.value = true;
  }

  function handleNoteTagsSaved(tags: any[]) {
    if (!activeTagNote.value) return;
    activeTagNote.value.tags = tags;
    void init();
  }

  function findLoadedTreeNode(noteId: string) {
    for (const store of [childrenByParent.value, treeSearchChildrenByParent.value]) {
      for (const nodes of Object.values(store)) {
        const match = nodes.find((node) => node.id === noteId);
        if (match) return match;
      }
    }
    return null;
  }

  function noteTreeSurface(): 'desktop' | 'mobile' {
    return bookmark.isMobile ? 'mobile' : 'desktop';
  }

  function noteTreeNodeMetrics(noteId: string | null) {
    if (!noteId) {
      return {
        depth: 0,
        childCount: (childrenByParent.value[NOTE_TREE_ROOT_KEY] || []).length,
      };
    }
    const node = findLoadedTreeNode(noteId);
    if (!node) return {};
    let depth = 1;
    let parentId = node.parentId;
    const visited = new Set([node.id]);
    while (parentId && depth <= 9) {
      if (visited.has(parentId)) break;
      visited.add(parentId);
      depth += 1;
      parentId = findLoadedTreeNode(parentId)?.parentId || null;
    }
    return { depth, childCount: Math.max(0, Number(node.childCount || 0)) };
  }

  async function selectDirectory(noteId: string | null) {
    detailTab.value = 'pages';
    void recordNoteTreeProductEvent('note_tree_branch_selected', {
      surface: noteTreeSurface(),
      ...noteTreeNodeMetrics(noteId),
      result: 'success',
    });
    if (noteId === null) return showAllNotes();
    return selectTreeDirectory(noteId);
  }

  function selectPreviewNote(checked: boolean) {
    const id = previewNoteId.value;
    if (!id) return;
    const note = String(previewNoteSeed.value?.id || '') === id
      ? previewNoteSeed.value
      : findNoteForWarmup(id);
    selection.toggle(note || { id }, checked);
  }

  function findNoteForWarmup(noteId: string) {
    return noteList.value.find((item) => String(item.id) === noteId) || findLoadedTreeNode(noteId);
  }

  function clearDesktopPreviewLocalState() {
    previewPendingLocallyChanged = false;
    previewOutline.value = [];
    previewActiveOutlineId.value = null;
    previewOutlineTarget.value = null;
    previewNoteSeed.value = null;
    previewSeedScope = '';
    pendingPreviewPathId = '';
  }

  function applyDesktopPreviewLocalState(noteId: string, source: Record<string, any>) {
    previewPendingLocallyChanged = false;
    previewOutline.value = [];
    previewActiveOutlineId.value = null;
    previewOutlineTarget.value = null;
    previewNoteSeed.value = { ...source, id: noteId };
    previewSeedScope = noteCacheScope.value;
    pendingPreviewPathId = '';
  }

  async function setDesktopPreviewPage(noteId: string, source: Record<string, any>) {
    const scope = noteCacheScope.value;
    const failure = await openPreview(noteId);
    if (!failure && scope === noteCacheScope.value && previewNoteId.value === noteId) {
      applyDesktopPreviewLocalState(noteId, source);
    }
  }

  function handlePreviewBreadcrumbResolved(payload: PreviewBreadcrumbResolution) {
    const noteId = String(payload?.noteId || '').trim();
    if (!noteId || noteId !== previewNoteId.value) return;
    if (!payload.items.length && !noteTreeReadEnabled.value) {
      pendingPreviewPathId = noteTreeFeaturesReady.value ? '' : noteId;
      return;
    }
    pendingPreviewPathId = '';
    void noteWorkspace.revealNotePath(noteId, payload.items);
  }

  function handlePreviewDetailResolved(payload: PreviewDetailResolution) {
    const noteId = String(payload?.noteId || '').trim();
    if (!noteId || noteId !== previewNoteId.value) return;
    const previousPending = previewNoteSeed.value?.isPending;
    const nextSeed: Record<string, any> = { ...(previewNoteSeed.value || {}), ...(payload.detail || {}), id: noteId };
    if (previewPendingLocallyChanged && previousPending !== undefined) nextSeed.isPending = previousPending;
    previewNoteSeed.value = nextSeed;
    previewSeedScope = noteCacheScope.value;
    noteWorkspace.updateNoteMetadata(noteId, {
      title: String(payload.detail?.title || ''),
      type: String(payload.detail?.type || 'html'),
      hasContent: hasMeaningfulNoteContent(payload.detail?.content || '', payload.detail?.type),
    });
  }

  function handlePreviewUnavailable(noteId: string) {
    if (String(noteId || '').trim() !== previewNoteId.value) return;
    void closePreview(true);
  }

  function openCurrentDirectoryOutline(noteId: string) {
    const normalizedId = String(noteId || '').trim();
    if (!normalizedId || bookmark.isMobile || desktopPreviewOpen.value) return;
    const source = findNoteForWarmup(normalizedId) || { id: normalizedId };
    prefetchNoteDetail(user, normalizedId);
    captureDesktopPreviewScroll();
    setDesktopPreviewPage(normalizedId, source);
  }

  function openBreadcrumbPage(page: PreviewBreadcrumbTarget) {
    const noteId = String(page?.id || '').trim();
    if (!noteId || noteId === previewNoteId.value) return;
    const source = { ...page, ...findNoteForWarmup(noteId), id: noteId };
    // Ancestors are known parents even when the path has no child count.
    // The current directory can be empty; retain its real metadata instead of inventing descendants.
    if (desktopPreviewOpen.value || noteId !== currentParentId.value) source.hasChildren = true;
    return openLibraryNote(source);
  }

  async function openDirectoryPage(noteId: string) {
    const normalizedId = String(noteId || '').trim();
    if (!normalizedId || openingNoteId.value) return;
    void recordNoteTreeProductEvent('note_tree_page_opened', {
      surface: noteTreeSurface(),
      ...noteTreeNodeMetrics(normalizedId),
      result: 'success',
    });
    if (!bookmark.isMobile) return openTreeDirectoryPage(normalizedId);

    openingNoteId.value = normalizedId;
    prefetchNoteDetail(user, normalizedId);
    // 详情预取先启动，随后只做一次同步滚动读数；不监听 scroll，也不阻塞路由导航。
    captureMobileReturnScroll();
    // 直接提交路由，让详情页真实顶栏先接管画面；编辑器运行时使用正文区域自己的骨架。
    // 这里不能再盖一层 fixed 整页骨架，否则路由或接口稍慢时会把真实详情布局全部遮住。
    void prefetchResolvedRoute(router, { name: 'noteDetail', params: { id: normalizedId } }).catch(() => {
      // 正式导航会复用或重试路由加载，并由详情页呈现错误状态。
    });
    const source = findNoteForWarmup(normalizedId);
    void preloadNoteEditorRuntime(source?.type).catch(() => {
      // 编辑器异步组件挂载时仍会重试。
    });
    try {
      return await openTreeDirectoryPage(normalizedId);
    } finally {
      openingNoteId.value = '';
    }
  }

  async function openPageBody(noteId: string) {
    const normalizedId = String(noteId || '').trim();
    if (!normalizedId || openingPageBodyId.value) return;
    openingPageBodyId.value = normalizedId;
    const source = findNoteForWarmup(normalizedId) || { id: normalizedId };
    try {
      const response = await prefetchNoteDetail(user, normalizedId);
      if (response?.status !== 200 || !response.data) return openDirectoryPage(normalizedId);

      const hasContent = hasMeaningfulNoteContent(response.data.content, response.data.type || source.type);
      source.hasContent = hasContent;
      noteWorkspace.updateNoteMetadata(normalizedId, {
        title: String(response.data.title || source.title || ''),
        type: String(response.data.type || source.type || 'html'),
        hasContent,
      });
      if (!hasContent || bookmark.isMobile) return openDirectoryPage(normalizedId);

      captureDesktopPreviewScroll();
      setDesktopPreviewPage(normalizedId, {
        ...source,
        ...response.data,
        childCount: Math.max(0, Number(source.childCount || 0)),
        hasContent,
      });
      void recordNoteTreeProductEvent('note_tree_page_opened', {
        surface: 'desktop',
        ...noteTreeNodeMetrics(normalizedId),
        result: 'success',
      });
    } catch {
      return openDirectoryPage(normalizedId);
    } finally {
      openingPageBodyId.value = '';
    }
  }

  function openLibraryNote(noteOrId: any) {
    const noteId = String(typeof noteOrId === 'string' ? noteOrId : noteOrId?.id || '').trim();
    if (!noteId) return;
    const source = (typeof noteOrId === 'object' && noteOrId) ||
      noteList.value.find((item) => String(item.id) === noteId) ||
      findLoadedTreeNode(noteId) || { id: noteId };
    const parentOpenMode = getNoteParentOpenMode(user.preferences, bookmark.isMobile);
    if (shouldBrowseNoteChildrenOnOpen(source, parentOpenMode, noteTreeReadEnabled.value)) {
      return selectDirectory(noteId);
    }
    // 父页面的显式“预览当前页面”偏好优先于“点击笔记直接编辑”，且不再依赖正文是否为空。
    if ((source.hasChildren === true || Math.max(0, Number(source.childCount) || 0) > 0) && parentOpenMode === 'preview') {
      prefetchNoteDetail(user, noteId);
      captureDesktopPreviewScroll();
      setDesktopPreviewPage(noteId, source);
      void recordNoteTreeProductEvent('note_tree_page_opened', {
        surface: 'desktop',
        ...noteTreeNodeMetrics(noteId),
        result: 'success',
      });
      return;
    }
    if (shouldOpenNoteDirectly(user.preferences, bookmark.isMobile)) {
      // 移动端的 openDirectoryPage 已经负责详情与当前编辑器预热；PC 直达编辑时在跳转前补齐同样的暖机。
      if (!bookmark.isMobile) {
        prefetchNoteDetail(user, noteId);
        void preloadNoteEditorRuntime(source?.type).catch(() => {
          // 编辑器异步组件挂载时仍会重试。
        });
      }
      return openDirectoryPage(noteId);
    }
    prefetchNoteDetail(user, noteId);
    captureDesktopPreviewScroll();
    setDesktopPreviewPage(noteId, source);
    void recordNoteTreeProductEvent('note_tree_page_opened', {
      surface: 'desktop',
      ...noteTreeNodeMetrics(noteId),
      result: 'success',
    });
  }

  watch(noteCacheScope, () => {
    noteRequestSeq++;
    appliedListKey = '';
    noteList.value = [];
    noteTotal.value = notePage.value = 0;
    loading.value = true;
    loadingMore.value = refreshing.value = noteHasMore.value = listError.value = false;
    desktopPreviewScrollSnapshots.clear();
    clearDesktopPreviewLocalState();
  }, { flush: 'sync' });

  watch(
    [previewNoteId, () => bookmark.isMobile, noteCacheScope],
    ([noteId, isMobile, scope]) => {
      const normalizedId = String(noteId || '').trim();
      if (!normalizedId) {
        if (previewNoteSeed.value) clearDesktopPreviewLocalState();
        return;
      }
      if (isMobile) {
        if (String(previewNoteSeed.value?.id || '') !== normalizedId || previewSeedScope !== scope) {
          clearDesktopPreviewLocalState();
        }
        return;
      }
      if (String(previewNoteSeed.value?.id || '') === normalizedId && previewSeedScope === scope) return;
      const source = findNoteForWarmup(normalizedId) || { id: normalizedId };
      prefetchNoteDetail(user, normalizedId);
      applyDesktopPreviewLocalState(normalizedId, source);
      const cachedBreadcrumb = noteWorkspace.breadcrumbByNote[normalizedId];
      if (noteTreeReadEnabled.value && cachedBreadcrumb?.length) {
        void noteWorkspace.revealNotePath(normalizedId, cachedBreadcrumb);
      }
    },
    { immediate: true },
  );

  watch([noteTreeFeaturesReady, noteTreeReadEnabled, previewNoteId], ([featuresReady, treeEnabled, noteId]) => {
    if (!featuresReady || !treeEnabled || !noteId || noteId !== pendingPreviewPathId || bookmark.isMobile) return;
    pendingPreviewPathId = '';
    void noteWorkspace.revealNotePath(noteId);
  });

  async function toggleTreeNode(node: any) {
    const nodeId = String(node?.id || '');
    const wasExpanded = expandedIds.value.has(nodeId);
    const previousTimer = treeMotionCleanupTimers.get(nodeId);
    if (previousTimer) window.clearTimeout(previousTimer);
    treeMotionExpansionIds.value = new Set([...treeMotionExpansionIds.value, nodeId]);
    try {
      await toggleTreeNodeBase(node);
      if (!wasExpanded && expandedIds.value.has(nodeId)) {
        void recordNoteTreeProductEvent('note_tree_node_expanded', {
          surface: noteTreeSurface(),
          ...noteTreeNodeMetrics(nodeId),
          result: 'success',
        });
      }
    } finally {
      const timer = window.setTimeout(() => {
        const next = new Set(treeMotionExpansionIds.value);
        next.delete(nodeId);
        treeMotionExpansionIds.value = next;
        treeMotionCleanupTimers.delete(nodeId);
      }, 260);
      treeMotionCleanupTimers.set(nodeId, timer);
    }
  }

  let desktopTreeOpenedRecorded = false;
  watch(
    [noteTreeReadEnabled, showNoteSidebar],
    ([enabled, visible]) => {
      if (!enabled || !visible || desktopTreeOpenedRecorded) return;
      desktopTreeOpenedRecorded = true;
      void recordNoteTreeProductEvent('note_tree_opened', {
        surface: 'desktop',
        depth: currentBreadcrumb.value.length,
        result: 'success',
      });
    },
    { immediate: true },
  );

  const currentDirectoryNode = computed(() => {
    const noteId = currentParentId.value;
    if (!noteId) return null;
    const loaded = findLoadedTreeNode(noteId);
    if (loaded) return loaded;
    const path = currentBreadcrumb.value;
    const current = path[path.length - 1];
    if (!current) return null;
    return {
      id: current.id,
      title: current.title,
      parentId: path.length > 1 ? path[path.length - 2].id : null,
    };
  });

  const currentDirectoryMenuOptions = computed(() => {
    const note = currentDirectoryNode.value;
    if (!note) return [];
    return [
      {
        label: t('note.renamePage'),
        icon: icon.cloudSpace.rename,
        function: () => openRenameNote(note),
      },
      ...(noteTreeWriteEnabled.value
        ? [
            {
              label: t('note.addExistingPages'),
              icon: icon.noteTree.move,
              function: () => openAttachPages(note),
            },
            {
              label: t('note.moveThisPage'),
              icon: icon.noteTree.move,
              function: () => openMoveNote(note),
            },
          ]
        : []),
      {
        label: t('noteShare.shareAction'),
        icon: icon.share,
        function: () => openNoteShare(note),
      },
      { key: 'current-directory-actions-divider', divider: true },
      {
        label: t('note.moveToTrash'),
        icon: icon.table_delete,
        danger: true,
        function: () => deleteSingleNote(note),
      },
    ];
  });

  function openRenameNote(note: any) {
    if (blockGuestWrite('rename-note')) return;
    const id = String(note?.id || '').trim();
    if (!id) return;
    activeRenameNote.value = {
      id,
      title: String(note?.title || ''),
      revision: Math.max(1, Number(note?.revision || 1)),
    };
    renameNoteVisible.value = true;
  }

  const shareNoteVisible = ref(false);
  const activeShareNote = ref<{ id: string; title?: string } | null>(null);
  function openNoteShare(note: any) {
    if (blockGuestWrite('share-note')) return;
    const id = String(note?.id || '').trim();
    if (!id) return;
    activeShareNote.value = { id, title: String(note?.title || '') };
    shareNoteVisible.value = true;
  }

  async function handleNoteRenamed(updated: { id: string; title: string; revision?: number }) {
    renameNoteVisible.value = false;
    recordOperation({ module: '笔记库', operation: `重命名笔记【${updated.title}】` });
    await Promise.all([refreshTree(), reloadNotes()]);
    activeRenameNote.value = null;
  }

  function isDeleteScopeConflict(response: any) {
    return response?.status === 409 && response?.data?.code === 'NOTE_TREE_DELETE_CONFLICT';
  }

  async function deleteSingleNote(note: any) {
    if (blockGuestWrite('delete-note')) return;
    if (!noteTreeSubtreeTrashEnabled.value) {
      Alert.alert({
        title: t('note.deleteOneTitle'),
        content: t('note.deleteOneConfirm', { title: note.title || t('note.untitled') }),
        footer: [
          { label: t('common.cancel'), function: () => undefined },
          {
            label: t('note.moveToTrash'),
            type: 'danger',
            async function() {
              const res = await apiBasePost('/api/note/delNote', { ids: [String(note.id)] });
              if (res.status === 409 && res.data?.code === 'NOTE_HAS_CHILDREN') {
                message.warning(res.msg || t('note.deleteScopeChanged'));
                return;
              }
              if (res.status !== 200) return;
              if (previewNoteId.value === String(note.id)) await closePreview(true);
              message.success(t('common.deleteSuccess'));
              recordOperation({ module: '笔记库', operation: `删除笔记成功【${note.title}】` });
              if (noteTreeReadEnabled.value) {
                void recordNoteTreeProductEvent('note_tree_subtree_deleted', {
                  surface: noteTreeSurface(),
                  ...noteTreeNodeMetrics(String(note.id)),
                  subtreeSize: 1,
                  result: 'success',
                });
              }
              await init();
            },
          },
        ],
      });
      return;
    }
    let preview: NoteDeletePreview;
    try {
      preview = await fetchNoteDeletePreview(note.id);
    } catch (error) {
      console.warn('[note-library] delete preview failed', error);
      message.error(t('note.deletePreviewFailed'));
      return;
    }
    Alert.alert({
      title: t('note.deleteOneTitle'),
      content: preview.descendantCount
        ? t('note.deleteSubtreeConfirm', {
            title: note.title || t('note.untitled'),
            descendants: preview.descendantCount,
          })
        : t('note.deleteOneConfirm', { title: note.title || t('note.untitled') }),
      footer: [
        { label: t('common.cancel'), function: () => undefined },
        {
          label:
            preview.totalCount > 1 ? t('note.moveItemsToTrash', { count: preview.totalCount }) : t('note.moveToTrash'),
          type: 'danger',
          async function() {
            const res = await apiBasePost('/api/note/deleteNoteSubtree', {
              id: preview.id,
              expectedDescendantCount: preview.descendantCount,
            });
            if (isDeleteScopeConflict(res)) {
              message.warning(t('note.deleteScopeChanged'));
              void deleteSingleNote(note);
              return;
            }
            if (res.status !== 200) return;
            if (previewNoteId.value === String(note.id)) await closePreview(true);
            message.success(t('common.deleteSuccess'));
            const deletedCount = Number(res.data?.deletedCount || preview.totalCount);
            recordOperation({ module: '笔记库', operation: `删除笔记成功【${note.title}，共${deletedCount}篇】` });
            void recordNoteTreeProductEvent('note_tree_subtree_deleted', {
              surface: noteTreeSurface(),
              ...noteTreeNodeMetrics(String(note.id)),
              subtreeSize: deletedCount,
              result: 'success',
            });
            if (currentParentId.value === String(note.id)) {
              const fallbackParentId = note.parentId
                ? String(note.parentId)
                : currentBreadcrumb.value.length > 1
                  ? currentBreadcrumb.value[currentBreadcrumb.value.length - 2].id
                  : null;
              // 删除后的回退只切换目录，保留当前筛选。
              detailTab.value = 'pages';
              await selectTreeDirectory(fallbackParentId);
            }
            await init();
          },
        },
      ],
    });
  }

  function openMoveNote(note: any) {
    if (!noteTreeWriteEnabled.value || blockGuestWrite('move-note')) return;
    moveSelectionOperation.value = null;
    activeMoveNotes.value = [];
    activeMoveNote.value = note;
    moveNoteVisible.value = true;
  }

  async function openBatchMove() {
    if (!noteTreeWriteEnabled.value || blockGuestWrite('move-note')) return;
    const op = await selection.prepare(undefined, MAX_NOTE_BATCH_ACTION_ITEMS);
    if (!op) return;
    const selected = op.items;
    mobileBatchActionsOpen.value = false;
    activeMoveNote.value = null;
    moveSelectionOperation.value = op;
    activeMoveNotes.value = [...selected];
    moveNoteVisible.value = true;
  }

  async function handleNoteMoved(result: NoteTreeMoveResult | null) {
    const operation = moveSelectionOperation.value;
    const wasBatchMove = activeMoveNotes.value.length > 0;
    moveNoteVisible.value = false;
    if (wasBatchMove) selection.finish();
    noteLibraryCache.invalidateMovedNoteLists(noteCacheScope.value, result);
    await Promise.all([refreshTree(), reloadNotes()]);
    if (operation && !selection.current(operation)) return;
    activeMoveNote.value = null;
    activeMoveNotes.value = [];
  }

  async function handlePagesAttached(result: NoteTreeMoveResult | null) {
    attachPagesVisible.value = false;
    noteLibraryCache.invalidateMovedNoteLists(noteCacheScope.value, result);
    await Promise.all([refreshTree(), reloadNotes()]);
    activeAttachTarget.value = null;
  }

  function handleNoteMenuSelect(action: string, note: any) {
    if (action === 'joinProject') {
      joinProject([{ type: 'note', id: String(note.id), title: note.title }]);
      return;
    }
    if (action === 'toggleTop') toggleNoteTop(note);
    else if (action === 'relateTags') openNoteTagConfig(note);
    else if (action === 'toggleInbox') toggleNoteInbox(note);
    else if (action === 'aiSummary') openNoteAi(note);
    else if (action === 'enterDirectory' && noteTreeReadEnabled.value) selectDirectory(String(note.id));
    else if (action === 'createChild') showNewChildPicker(note);
    else if (action === 'attach') openAttachPages(note);
    else if (action === 'move') openMoveNote(note);
    else if (action === 'share') openNoteShare(note);
    else if (action === 'export') openSingleNoteExport(note);
    else if (action === 'delete') deleteSingleNote(note);
  }

  function handleNoteCardAction(
    action:
      | 'more'
      | 'toggleTop'
      | 'relateTags'
      | 'toggleInbox'
      | 'aiSummary'
      | 'enterDirectory'
      | 'createChild'
      | 'attach'
      | 'move'
      | 'share'
      | 'export'
      | 'delete',
    note: any,
  ) {
    if (action === 'more') {
      activeMobileNote.value = note;
      mobileNoteActionsOpen.value = true;
      return;
    }
    handleNoteMenuSelect(action, note);
  }
  // 手机与桌面共用同一个 noteViewMode 偏好：设置里能配、笔记库顶部也能快切，与 PC 一致
  const currentViewMode = computed(() => user.preferences.noteViewMode || DEFAULT_NOTE_VIEW_MODE);
  const visibleTreeSelectionItems = computed(() =>
    librarySidebarMode.value === 'directory' &&
    !bookmark.isMobile &&
    noteTreeReadEnabled.value &&
    !treeSearchLoading.value
      ? collectVisibleNoteTreeItems(sidebarTreeChildrenByParent.value, sidebarTreeExpandedIds.value, NOTE_TREE_ROOT_KEY)
      : [],
  );
  const rangeSelection = useRangeSelection({
    active: batchMode,
    mobile: () => bookmark.isMobile,
    blocked: () => selection.busy.value || loading.value || refreshing.value || selection.store.reviewOpen,
    groups: () => [
      {
        id: 'list',
        keys: batchSelectionCandidates.value.map((note) => String(note.id)),
      },
      { id: 'tree', keys: visibleTreeSelectionItems.value.map((note) => String(note.id)) },
    ],
    scope: () =>
      JSON.stringify([
        currentParentId.value,
        debouncedSearch.value,
        currentViewMode.value,
        treeSearchValue.value,
        librarySidebarMode.value,
        desktopPreviewOpen.value,
        selection.store.session,
      ]),
    ...selection.rangeOptions(() => [...visibleTreeSelectionItems.value, ...batchSelectionCandidates.value]),
  });
  const noteWorkspaceRef = ref<InstanceType<typeof NoteWorkspaceShell> | HTMLElement | null>(null);

  function noteWorkspaceElement() {
    const target = noteWorkspaceRef.value as any;
    return (target?.$el || target) as HTMLElement | null;
  }

  function noteListScrollElement() {
    return noteWorkspaceElement()?.querySelector<HTMLElement>('.note-main-panel [data-mobile-resource-scroll]') ?? null;
  }

  function captureMobileReturnScroll() {
    if (!bookmark.isMobile) return;
    const element = noteListScrollElement();
    if (!element) return;
    noteLibraryCache.writeReturnScroll(currentListCacheKey.value, {
      top: element.scrollTop,
      left: element.scrollLeft,
      viewMode: currentViewMode.value,
      routeFullPath: router.currentRoute.value.fullPath,
      loadedPage: Math.max(1, notePage.value),
    });
  }

  function matchingMobileReturnScroll() {
    if (!bookmark.isMobile) return null;
    const snapshot = noteLibraryCache.readReturnScroll(currentListCacheKey.value);
    if (!snapshot) return null;
    if (snapshot.routeFullPath !== router.currentRoute.value.fullPath) return null;
    if (snapshot.viewMode !== currentViewMode.value) return null;
    return snapshot;
  }

  function restoreMobileReturnScroll(snapshot: NoteLibraryReturnScrollSnapshot) {
    if (snapshot.routeFullPath !== router.currentRoute.value.fullPath) return false;
    if (snapshot.viewMode !== currentViewMode.value) return false;
    const element = noteListScrollElement();
    if (!element) return false;

    element.scrollLeft = snapshot.left;
    element.scrollTop = snapshot.top;

    // 列表尾页尚未恢复时，浏览器会把 scrollTop 截到当前最大值；等待缓存/软刷新落地后再试。
    const maxTop = Math.max(0, element.scrollHeight - element.clientHeight);
    if (snapshot.top > 1 && maxTop + 1 < snapshot.top) return false;
    return Math.abs(element.scrollTop - snapshot.top) <= 2;
  }

  function cancelMobileReturnScrollRestore() {
    mobileReturnScrollRestoreRequestId += 1;
    mobileReturnScrollRestoreTimers.forEach((timer) => window.clearTimeout(timer));
    mobileReturnScrollRestoreTimers.clear();
  }

  function scheduleMobileReturnScrollRestore(snapshot: NoteLibraryReturnScrollSnapshot, consumeOnSuccess: boolean) {
    cancelMobileReturnScrollRestore();
    const requestId = mobileReturnScrollRestoreRequestId;
    const cacheKey = currentListCacheKey.value;

    const attempt = (retryIndex: number) => {
      if (requestId !== mobileReturnScrollRestoreRequestId) return;
      const current = matchingMobileReturnScroll();
      if (!current || current.updatedAt !== snapshot.updatedAt) return;
      const restored = restoreMobileReturnScroll(current);
      if (restored || retryIndex >= MOBILE_RETURN_SCROLL_RETRY_DELAYS.length) {
        if (consumeOnSuccess) noteLibraryCache.clearReturnScroll(cacheKey);
        return;
      }
      const timer = window.setTimeout(() => {
        mobileReturnScrollRestoreTimers.delete(timer);
        attempt(retryIndex + 1);
      }, MOBILE_RETURN_SCROLL_RETRY_DELAYS[retryIndex]);
      mobileReturnScrollRestoreTimers.add(timer);
    };

    nextTick(() => {
      window.requestAnimationFrame(() => attempt(0));
    });
  }

  function scheduleMobileListScrollReset() {
    nextTick(() => {
      window.requestAnimationFrame(resetCurrentResourceScroll);
    });
  }

  function captureDesktopPreviewScroll() {
    if (desktopPreviewOpen.value) return;
    const element = noteListScrollElement();
    if (!element) return;
    const context = currentListCacheKey.value;
    desktopPreviewScrollSnapshots.delete(context);
    desktopPreviewScrollSnapshots.set(context, {
      top: element.scrollTop,
      left: element.scrollLeft,
      viewMode: currentViewMode.value,
      context,
    });
    if (desktopPreviewScrollSnapshots.size > 20) {
      desktopPreviewScrollSnapshots.delete(desktopPreviewScrollSnapshots.keys().next().value!);
    }
  }

  async function restoreDesktopPreviewScroll(snapshot: DesktopPreviewScrollSnapshot) {
    await nextTick();
    window.requestAnimationFrame(() => {
      if (
        router.currentRoute.value.path !== '/noteLibrary' || desktopPreviewOpen.value ||
        snapshot.context !== currentListCacheKey.value || snapshot.viewMode !== currentViewMode.value
      ) return;
      const element = noteListScrollElement();
      if (!element) return;
      element.scrollTop = snapshot.top;
      element.scrollLeft = snapshot.left;
    });
  }

  /*
   * 下拉刷新。走 reloadNotes(true) 的软刷新路径:保留旧列表、不进骨架屏,
   * 并由 MobileAppShell 的跟手胶囊提示刷新状态，不清空已有数据。
   * 当前标签(URL query 驱动)、视图、搜索词、路由、排序都不受影响。
   *
   * 骨架屏容器和卡片列表是两个轮换出现的 DOM 节点(都带 data-mobile-resource-scroll),
   * 所以容器要动态取当前存在的那个,不能绑死一个 ref。
   */
  const pullRefresh = useAndroidPullRefresh({
    enabled: computed(() => !batchMode.value),
    externalBusy: computed(() => loading.value || refreshing.value || loadingMore.value || noteDragging.value),
    getScrollContainer: () =>
      noteWorkspaceElement()?.querySelector<HTMLElement>('[data-mobile-resource-scroll]') ?? null,
    onRefresh: () => Promise.all([reloadNotes(true), getAllTags(true), refreshTree()]),
  });
  /*
   * 从后台切回来时补一次数据。走的是同一条软刷新路径,区别只在触发方式:
   * 这里没有手势，因此保持完全静默，继续展示旧数据直到新数据替换。
   */
  useForegroundRefresh({
    refresh: () => Promise.all([reloadNotes(true), getAllTags(true), refreshTree()]),
    canRefresh: () =>
      !batchMode.value && !loading.value && !refreshing.value && !loadingMore.value && !noteDragging.value,
  });
  const allTags = ref<any[]>(initialTagSnapshot?.items || []);
  const mobileScopeLabel = computed(() => currentDirectoryTitle.value || t('note.knowledgeRoot'));

  async function init() {
    await Promise.all([reloadNotes(), getAllTags(true), refreshTree()]);
  }

  function getActiveNoteTagId() {
    const rawTag = router.currentRoute.value.query.tag;
    if (Array.isArray(rawTag)) return String(rawTag[0] || '') || undefined;
    if (rawTag === undefined || rawTag === null) return undefined;
    return String(rawTag);
  }

  const pendingOnly = computed(() => router.currentRoute.value.query.pending === '1');

  const currentListCacheKey = computed(() =>
    buildNoteLibraryListCacheKey(noteCacheScope.value, {
      parentId: noteTreeReadEnabled.value ? currentParentId.value : null,
      tagId: getActiveNoteTagId(),
      keyword: debouncedSearch.value,
      pendingOnly: pendingOnly.value,
    }),
  );

  watch([previewNoteId, currentListCacheKey, loading, () => router.currentRoute.value.path], () => {
    if (bookmark.isMobile || loading.value || previewNoteId.value || router.currentRoute.value.path !== '/noteLibrary') return;
    const snapshot = desktopPreviewScrollSnapshots.get(currentListCacheKey.value);
    if (snapshot) void restoreDesktopPreviewScroll(snapshot);
  }, { flush: 'post' });

  function restoreListSnapshot(snapshot: ReturnType<typeof noteLibraryCache.readList>) {
    if (!snapshot) return false;
    // 切换范围时若上一个请求还在途中，先让它失效，避免旧响应覆盖快照。
    noteRequestSeq += 1;
    appliedListKey = currentListCacheKey.value;
    listError.value = false;
    noteList.value = snapshot.items;
    noteTotal.value = snapshot.total;
    notePage.value = snapshot.page;
    noteHasMore.value = snapshot.hasMore;
    loading.value = false;
    loadingMore.value = false;
    refreshing.value = false;
    return true;
  }

  async function queryNotePage(targetPage: number, append = false, soft = false, preserveLoaded = false) {
    if (searchPending.value) return false;
    soft = soft && appliedListKey === currentListCacheKey.value && !listError.value;
    const loadedPages = preserveLoaded ? Math.max(1, notePage.value) : 1;
    const requestSeq = append ? noteRequestSeq : ++noteRequestSeq;
    const requestCacheKey = currentListCacheKey.value;
    const returnScrollSnapshot =
      !preserveLoaded && !append && soft && targetPage === 1 ? matchingMobileReturnScroll() : null;
    const preservedItems = returnScrollSnapshot ? [...noteList.value] : [];
    const preservedPage = returnScrollSnapshot
      ? Math.max(notePage.value, returnScrollSnapshot.loadedPage)
      : notePage.value;
    const preservedHasMore = noteHasMore.value;
    if (append) loadingMore.value = true;
    else {
      listError.value = false;
      refreshing.value = soft;
      loading.value = !soft;
      loadingMore.value = false;
      if (!soft && !returnScrollSnapshot && !preserveLoaded) {
        notePage.value = 0;
        noteHasMore.value = false;
      }
    }

    try {
      const requestPage = (page: number) =>
        apiBasePost(
          '/api/note/queryNoteList',
          {
            page,
            pageSize: RESOURCE_LIST_PAGE_SIZE,
            // v2 让服务端返回已生成的摘要和可选的首图或表格预览，并省略正文前缀。
            // 旧服务端会忽略该字段，客户端仍保留 content 解析兜底，支持滚动发布。
            previewVersion: 2,
            ...(noteTreeReadEnabled.value ? { parentId: currentParentId.value } : {}),
            keyword: debouncedSearch.value,
            pendingOnly: pendingOnly.value,
            tagId: getActiveNoteTagId(),
          },
          // 列表有本地骨架/软刷新状态，不再同时点亮全局顶部请求条。
          { feedback: false, activity: append ? 'incremental' : 'foreground' },
        );
      const res = await requestPage(targetPage);
      if (preserveLoaded && res.status === 200 && Array.isArray(res.data?.items)) {
        const refreshedItems = [...res.data.items];
        for (let page = 2; page <= loadedPages && res.data.hasMore; page++) {
          if (requestSeq !== noteRequestSeq) return false;
          const next = await requestPage(page);
          if (requestSeq !== noteRequestSeq) return false;
          if (next.status !== 200 || !Array.isArray(next.data?.items)) return false;
          refreshedItems.push(...next.data.items);
          res.data = { ...next.data, items: refreshedItems };
        }
      }
      if (requestSeq !== noteRequestSeq) return false;
      if (res.status !== 200 || !Array.isArray(res.data?.items)) throw new Error('Invalid note list response');
      appliedListKey = requestCacheKey;
      const pageItems = res.data.items;
      noteTotal.value = Number(res.data?.total || 0);
      const preserveLoadedTail =
        Boolean(returnScrollSnapshot) && preservedPage > 1 && preservedItems.length > RESOURCE_LIST_PAGE_SIZE;
      if (append) {
        noteList.value = mergeResourcePage(noteList.value, pageItems);
        notePage.value = Number(res.data?.page || targetPage);
        noteHasMore.value = Boolean(res.data?.hasMore);
      } else if (preserveLoadedTail) {
        noteList.value = mergeResourceRefreshedHead(preservedItems, pageItems);
        notePage.value = Math.max(Number(res.data?.page || targetPage), preservedPage);
        noteHasMore.value = noteTotal.value > noteList.value.length || (noteTotal.value === 0 && preservedHasMore);
      } else {
        noteList.value = pageItems;
        notePage.value = Number(res.data?.page || targetPage);
        noteHasMore.value = Boolean(res.data?.hasMore);
      }
      noteLibraryCache.writeList(requestCacheKey, {
        items: noteList.value,
        total: noteTotal.value,
        page: notePage.value,
        hasMore: noteHasMore.value,
      });
      return true;
    } catch (error) {
      if (requestSeq !== noteRequestSeq) return false;
      console.error('加载笔记列表失败:', error);
      if (append || soft) message.error(t('note.loadFailed'));
      else {
        noteList.value = [];
        noteTotal.value = 0;
        listError.value = true;
      }
      return false;
    } finally {
      if (requestSeq === noteRequestSeq) {
        loading.value = false;
        loadingMore.value = false;
        refreshing.value = false;
        if (returnScrollSnapshot) scheduleMobileReturnScrollRestore(returnScrollSnapshot, true);
      }
    }
  }

  function reloadNotes(soft = false) {
    return queryNotePage(1, false, soft);
  }

  function loadMoreNotes() {
    if (noteDragging.value || loading.value || refreshing.value || loadingMore.value || !noteHasMore.value) return Promise.resolve(false);
    return queryNotePage(notePage.value + 1, true);
  }

  function onNoteScroll(event: Event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    // 左侧标签目录也在这个捕获范围内,只认笔记列表自身的滚动容器,
    // 否则标签列表滚到底会被当成"笔记列表触底"而误加载下一页
    if (!target.hasAttribute('data-mobile-resource-scroll')) return;
    if (isNearResourceScrollEnd(target)) {
      void loadMoreNotes();
    }
  }

  async function getAllTags(force = false) {
    const requestScope = noteCacheScope.value;
    const cached = noteLibraryCache.readTags(requestScope);
    if (cached) {
      allTags.value = cached.items;
      if (!force && Date.now() - cached.updatedAt <= NOTE_LIBRARY_TAGS_FRESH_MS) return;
    }
    try {
      const res = await apiBasePost('/api/note/queryNoteTagList', { userId: user.id }, { feedback: false });
      if (requestScope !== noteCacheScope.value) return;
      if (res.status === 200) {
        // 兼容旧后端:老版本直接返回标签数组,新版本返回带汇总计数的对象
        const payload: any = res.data;
        const isLegacyArray = Array.isArray(payload);
        allTags.value = isLegacyArray ? payload : Array.isArray(payload?.items) ? payload.items : [];
        noteLibraryCache.writeTags(requestScope, {
          items: allTags.value,
          untaggedCount: isLegacyArray ? null : toFiniteCount(payload?.untaggedCount),
          totalCount: isLegacyArray ? null : toFiniteCount(payload?.totalCount),
        });
      }
    } catch (error) {
      console.warn('fetchNoteTags fallback', error);
    }
  }

  function toFiniteCount(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  // 目录范围本身不是筛选条件；搜索、标签与待整理用于区分筛选空态。
  const hasActiveFilter = computed(
    () => pendingOnly.value || Boolean(debouncedSearch.value.trim()) || router.currentRoute.value.query.tag != null,
  );
  const previewReturnLabel = computed(() => {
    if (debouncedSearch.value.trim()) return t('note.searchMatches');
    if (hasActiveFilter.value) return t('note.filterMatches');
    return currentParentId.value ? currentDirectoryTitle.value || t('note.childList') : t('note.allNote');
  });
  const previewReturnIconOnly = computed(() => {
    const directoryId = currentParentId.value;
    if (!directoryId || hasActiveFilter.value) return false;
    return directoryId === previewNoteId.value || previewBreadcrumb.value.some((item) => item.id === directoryId);
  });

  function exitReading() {
    if (desktopPreviewOpen.value) void closePreview();
  }

  function searchLibrary(value: string) {
    searchValue.value = value;
    exitReading();
  }

  function clearFilters() {
    searchValue.value = '';
    debouncedSearch.value = '';
    if (router.currentRoute.value.query.tag != null || pendingOnly.value) {
      const query = { ...router.currentRoute.value.query };
      delete query.tag;
      delete query.pending;
      delete query._rt;
      router.replace({ path: '/noteLibrary', query });
    }
  }
  const canDragNote = computed(
    () =>
      !batchMode.value &&
      !bookmark.isMobile &&
      (!noteTreeReadEnabled.value || noteTreeWriteEnabled.value) &&
      !loading.value &&
      !loadingMore.value &&
      !treeMovePending.value &&
      !debouncedSearch.value &&
      !pendingOnly.value &&
      router.currentRoute.value.query.tag == null &&
      visibleDragNoteList.value.length > (noteTreeReadEnabled.value ? 0 : 1) &&
      !selection.items.value.length,
  );
  watch(
    () => searchValue.value,
    (val) => {
      if (searchTimer.value) clearTimeout(searchTimer.value);
      searchTimer.value = window.setTimeout(() => {
        debouncedSearch.value = val.trim().toLowerCase();
        searchTimer.value = null;
      }, 200);
    },
    { immediate: true },
  );

  watch(
    [noteTreeReadEnabled, treeSearchValue],
    ([enabled, keyword]) => {
      if (treeSearchTimer.value) window.clearTimeout(treeSearchTimer.value);
      treeSearchTimer.value = window.setTimeout(() => {
        void searchTree(enabled ? keyword : '');
        treeSearchTimer.value = null;
      }, 180);
    },
    { immediate: true },
  );

  let returningToAllNotes = false;
  watch(
    [
      noteTreeFeaturesReady,
      debouncedSearch,
      () => router.currentRoute.value.query.tag,
      () => router.currentRoute.value.query._rt,
      currentParentId,
      pendingOnly,
      searchPending,
      noteCacheScope,
    ],
    ([featuresReady, search, , refreshToken], previous) => {
      if (searchPending.value) {
        // 输入即作废旧请求，防抖结束后再开始计算提示时间。
        noteRequestSeq++;
        loading.value = true;
        loadingMore.value = refreshing.value = listError.value = false;
        return;
      }
      // 回库时路由先落地，等旧关键词清空后再查询，避免短暂显示根目录的搜索结果。
      if (!featuresReady || (returningToAllNotes && search)) return;
      const forceRefresh = Array.isArray(previous) && refreshToken !== previous[3];
      const cached = noteLibraryCache.readList(currentListCacheKey.value);
      const returnScrollSnapshot = matchingMobileReturnScroll();
      if (cached) {
        restoreListSnapshot(cached);
        if (!forceRefresh && Date.now() - cached.updatedAt <= NOTE_LIBRARY_LIST_FRESH_MS) {
          if (returnScrollSnapshot) scheduleMobileReturnScrollRestore(returnScrollSnapshot, true);
          else if (bookmark.isMobile) scheduleMobileListScrollReset();
          return;
        }
      }
      void reloadNotes(Boolean(cached));
      if (bookmark.isMobile) {
        if (returnScrollSnapshot) scheduleMobileReturnScrollRestore(returnScrollSnapshot, false);
        else scheduleMobileListScrollReset();
      }
    },
    { immediate: true },
  );
  const inbox = inboxStore();
  watch(() => inbox.captureRevision, () => {
    if (inbox.lastCapturedType === 'note' && router.currentRoute.value.path === '/noteLibrary') {
      void Promise.all([reloadNotes(true), refreshTree()]);
    }
  });
  void getAllTags();
  watch(noteCacheScope, () => {
    void getAllTags();
  });

  function applyNoteSearchImmediately() {
    if (searchTimer.value) window.clearTimeout(searchTimer.value);
    searchTimer.value = null;
    debouncedSearch.value = searchValue.value.trim().toLowerCase();
  }

  useMobileTopBar(['noteLibrary'], {
    onBack: exitBatch,
    canGoBack: () => batchMode.value,
    onTitleClick: handleNoteLibraryTitleClick,
    searchSourceType: 'note',
    onAuxiliaryAction: () => {
      if (batchMode.value) {
        exitBatch();
        return;
      }
      mobilePageActionsOpen.value = true;
    },
    auxiliaryActionLabel: () => t(batchMode.value ? 'note.exitBatch' : 'common.more'),
    auxiliaryActionIcon: () => (batchMode.value ? icon.common.close : icon.common.more),
  });

  function clearLibrarySearch() {
    if (searchTimer.value) window.clearTimeout(searchTimer.value);
    if (treeSearchTimer.value) window.clearTimeout(treeSearchTimer.value);
    searchTimer.value = null;
    treeSearchTimer.value = null;
    searchValue.value = '';
    treeSearchValue.value = '';
    debouncedSearch.value = '';
  }

  function clearNoteLibraryRootViewState() {
    desktopPreviewScrollSnapshots.clear();
    clearLibrarySearch();
    clearDesktopPreviewLocalState();
    exitBatch();
    noteWorkspace.resetLibraryRootState();
  }

  async function resetNoteLibrary() {
    const alreadyReset =
      !debouncedSearch.value &&
      !pendingOnly.value &&
      router.currentRoute.value.query.tag == null &&
      currentParentId.value === null;
    clearNoteLibraryRootViewState();
    await router.replace('/noteLibrary');
    if (alreadyReset) await reloadNotes();
    await getAllTags();
  }

  let handledLibraryRootEntryRequestToken: number | null = null;
  function applyPendingLibraryRootEntryRequest() {
    const requestToken = libraryRootEntryRequestToken.value;
    if (
      requestToken === null ||
      requestToken === handledLibraryRootEntryRequestToken ||
      router.currentRoute.value.path !== '/noteLibrary'
    ) {
      return;
    }
    handledLibraryRootEntryRequestToken = requestToken;
    clearNoteLibraryRootViewState();
    if (!bookmark.isMobile) void resetNoteLibrary();
  }

  watch([libraryRootEntryRequestToken, () => router.currentRoute.value.path], applyPendingLibraryRootEntryRequest, {
    immediate: true,
    flush: 'sync',
  });
  onActivated(applyPendingLibraryRootEntryRequest);

  function handleNoteLibraryTitleClick() {
    return selectDirectory(null);
  }

  async function showAllNotes() {
    if (returningToAllNotes) return;
    returningToAllNotes = true;
    try {
      const query = { ...router.currentRoute.value.query };
      const scopeKeys = ['parent', 'preview', 'from', 'tag', 'pending', '_rt'];
      if (scopeKeys.some((key) => key in query)) {
        for (const key of scopeKeys) delete query[key];
        const failure = await router.push({ path: '/noteLibrary', query });
        if (failure) return;
      }
      clearLibrarySearch();
      if (treeSearchActive.value) noteWorkspace.clearTreeSearch();
    } finally {
      returningToAllNotes = false;
    }
  }

  onBeforeUnmount(() => {
    growthNoteCreateRequestVersion++;
    cancelMobileReturnScrollRestore();
    if (searchTimer.value) window.clearTimeout(searchTimer.value);
    if (treeSearchTimer.value) window.clearTimeout(treeSearchTimer.value);
    treeMotionCleanupTimers.forEach((timer) => window.clearTimeout(timer));
    treeMotionCleanupTimers.clear();
    desktopPreviewScrollSnapshots.clear();
    noteRequestSeq += 1;
    clearNoteDetailWarmup();
  });

  const viewNoteList = computed(() => noteList.value);

  watch(
    viewNoteList,
    (val) => {
      visibleDragNoteList.value = [...val];
    },
    { immediate: true },
  );

  let noteDetailRouteWarmupTimer: number | null = null;
  let noteDetailWarmupSignature = '';

  function clearNoteDetailWarmup() {
    if (noteDetailRouteWarmupTimer !== null) window.clearTimeout(noteDetailRouteWarmupTimer);
    noteDetailRouteWarmupTimer = null;
  }

  function scheduleNoteDetailWarmup(notes: any[]) {
    if (!bookmark.isMobile || !notes.length) return;
    const candidate = notes.find((item) => String(item?.type || '').toLowerCase() === 'html') || notes[0];
    const signature = `${String(candidate?.id || '')}:${String(candidate?.type || 'html')}`;
    if (!candidate?.id || signature === noteDetailWarmupSignature) return;
    noteDetailWarmupSignature = signature;
    clearNoteDetailWarmup();
    noteDetailRouteWarmupTimer = window.setTimeout(() => {
      noteDetailRouteWarmupTimer = null;
      void prefetchResolvedRoute(router, { name: 'noteDetail', params: { id: candidate.id } }).catch(() => {
        // 弱网预热失败不打扰当前列表，用户点击时按正常导航链路重试。
      });
    }, 320);
  }

  watch(
    () => [bookmark.isMobile, visibleDragNoteList.value] as const,
    ([mobile, notes]) => {
      if (!mobile) {
        clearNoteDetailWarmup();
        return;
      }
      scheduleNoteDetailWarmup(notes);
    },
    { immediate: true, flush: 'post' },
  );

  const visibleNoteTags = computed(() => {
    return allTags.value.filter((tag) => Number(tag.noteCount || 0) > 0);
  });

  const selectedVisibleCount = computed(() => selection.items.value.length);
  const mobilePageActions = computed<MobilePageActionItem[]>(() => [
    ...(user.adminContext?.mode === 'readonly'
      ? []
      : [mobileCreateAction(t, 'note', currentParentId.value && noteTreeWriteEnabled.value ? t('note.newChildPage') : undefined)]),
    ...(user.adminContext?.mode === 'readonly' ? [] : [{ key: 'import', label: t('noteTransfer.import'), icon: icon.file_upload }]),
    {
      key: 'templates',
      label: t('note.templateManager.title'),
      icon: icon.noteDetail.template,
    },
    {
      key: 'batch',
      label: t(batchMode.value ? 'common.exitBatch' : 'common.batchActions'),
      icon: icon.filterPanel.check,
    },
    ...createMobileResourceHubActions(t),
  ]);
  const mobileNoteActions = computed<MobilePageActionItem[]>(() => {
    if (!activeMobileNote.value) return [];
    let dividerBefore = false;
    return menuForNote(activeMobileNote.value).flatMap((item: any) => {
      if (item.divider) {
        dividerBefore = true;
        return [];
      }
      const action: MobilePageActionItem = {
        key: item.key,
        label: item.label,
        icon: item.icon,
        disabled: Boolean(item.disabled),
        danger: Boolean(item.danger),
        dividerBefore,
      };
      dividerBefore = false;
      return [action];
    });
  });
  const mobileBatchActions = computed<MobilePageActionItem[]>(() => [
    {
      key: 'outcome',
      label: t('materialReview.title'),
      icon: icon.common.magicWand,
      disabled: selectedVisibleCount.value < 1,
    },
    {
      key: 'inbox',
      label: t('inbox.addExisting'),
      icon: icon.contextMenu.inbox,
      disabled: selectedVisibleCount.value < 1 || batchInboxMutating.value,
    },
    {
      key: 'smartOrganize',
      label: t('bookmarkMg.aiOrganizeBtn'),
      icon: icon.ai.organize,
      disabled: selectedVisibleCount.value < 1,
    },
    {
      key: 'manageTags',
      label: t('resourceCenter.manageResourceTags'),
      icon: icon.resource.tag,
      disabled: selectedVisibleCount.value < 1,
    },
    ...(noteTreeWriteEnabled.value
      ? [
          {
            key: 'move',
            label: t('note.movePages'),
            icon: icon.noteTree.move,
            disabled: selectedVisibleCount.value < 1,
          },
        ]
      : []),
    {
      key: 'export',
      label: t('note.batchExport'),
      icon: icon.cloudSpace.download,
      disabled: selectedVisibleCount.value < 1 || batchExporting.value,
    },
    {
      key: 'clear',
      label: t('resourceOutcome.batch.clear'),
      icon: icon.common.close,
      disabled: selectedVisibleCount.value < 1,
    },
    {
      key: 'delete',
      label: t('note.deleteSelected'),
      icon: icon.noteDetail.delete,
      danger: true,
      disabled: selectedVisibleCount.value < 1,
    },
  ]);
  const desktopBatchMoreOptions = computed(() => [
    ...(noteTreeWriteEnabled.value
      ? [
          {
            key: 'move',
            label: t('note.movePages'),
            icon: icon.noteTree.move,
            function: openBatchMove,
          },
        ]
      : []),
    {
      key: 'inbox',
      label: t('inbox.addExisting'),
      icon: icon.contextMenu.inbox,
      disabled: batchInboxMutating.value,
      function: addSelectedNotesToInbox,
    },
    {
      key: 'export',
      label: t('note.batchExport'),
      icon: icon.cloudSpace.download,
      function: openBatchExportModal,
    },
  ]);

  const batchActionSummary = computed(() =>
    selectedVisibleCount.value
      ? t('note.selectedCount', { count: selectedVisibleCount.value })
      : t('resourceOutcome.batch.selectResources'),
  );
  const noteOutcomeQuickActions = computed<ResourceOutcomeQuickAction[]>(() => [
    {
      id: 'summarize',
      label: t('ai.entry.summarizeSelected'),
      description: t('resourceOutcome.quickSummaryDescription'),
      skillId: 'note.batch_summarize',
      input: { instruction: t('ai.entry.summarizeSelectedInstruction') },
      minItems: 1,
      maxItems: 20,
      supportedTypes: ['note'],
      requireReadable: true,
      icon: icon.ai.materials,
      generatedNoteTitle: t('resourceOutcome.quickGeneratedNoteTitle'),
    },
    {
      id: 'compare',
      label: t('ai.entry.compareSelected'),
      description: t('resourceOutcome.quickCompareDescription'),
      skillId: 'note.batch_compare',
      input: { instruction: t('ai.entry.compareSelectedInstruction') },
      minItems: 2,
      maxItems: 10,
      supportedTypes: ['note'],
      requireReadable: true,
      icon: icon.toolbox.comparison,
      generatedNoteTitle: t('resourceOutcome.quickGeneratedNoteTitle'),
    },
  ]);

  function openNoteAi(note: any) {
    if (!String(note?.id || '').trim()) return;
    mobileNoteActionsOpen.value = false;
    outcomeResources.value = [
      { type: 'note', id: String(note.id), title: note.title || t('note.untitled'), quickReadable: true },
    ];
    outcomeDrawerOpen.value = true;
  }
  async function openSelectedAiOrganize() {
    if (blockGuestWrite('ai-organize')) return;
    mobileBatchActionsOpen.value = false;
    await selection.openOrganize();
  }
  const allVisibleChecked = selection.allVisible;
  const someVisibleChecked = selection.someVisible;
  function setAllVisibleChecked(nextChecked: boolean) {
    selection.selectVisible(nextChecked);
  }
  function clearSelectedNotes() {
    selection.clear();
  }
  function exitBatch() {
    mobileBatchActionsOpen.value = false;
    outcomeDrawerOpen.value = false;
    batchMode.value = false;
  }
  function enterBatch() {
    batchMode.value = true;
  }

  function toggleBatchMode() {
    if (batchMode.value) exitBatch();
    else enterBatch();
  }

  function handleMobilePageAction(action: MobilePageActionItem) {
    if (action.key === 'create') return showNewNotePicker();
    if (action.key === 'import') {
      void closeCurrentMobileOverlayThen(() => { mobilePageActionsOpen.value = false; }, () => handleTransferMenu(action.key));
      return;
    }
    const hubPath = mobileResourceHubPath(action.key);
    if (hubPath) {
      void router.push(hubPath);
    } else if (action.key === 'templates') {
      void openTemplateManager();
    } else if (action.key === 'batch') {
      if (batchMode.value) exitBatch();
      else enterBatch();
    }
  }

  function handleMobileNoteAction(action: MobilePageActionItem) {
    const target = activeMobileNote.value;
    activeMobileNote.value = null;
    if (!target) return;
    handleNoteMenuSelect(action.key, target);
  }

  function openMobileDirectory() {
    if (!noteTreeMobileEnabled.value) return;
    mobileDirectoryMounted.value = true;
    mobileDirectoryOpen.value = true;
    const metrics = noteTreeNodeMetrics(currentParentId.value);
    void recordNoteTreeProductEvent('note_tree_opened', {
      surface: 'mobile',
      ...metrics,
      result: 'success',
    });
    void recordNoteTreeProductEvent('note_tree_mobile_sheet_opened', {
      surface: 'mobile',
      ...metrics,
      result: 'success',
    });
  }

  watch(
    [() => router.currentRoute.value.fullPath, noteCacheScope],
    async (_value, previous) => {
      const route = router.currentRoute.value;
      if (
        growthNoteCreateReturnPath.value &&
        (route.path !== '/noteLibrary' || previous?.[1] !== noteCacheScope.value)
      ) {
        growthNoteCreateReturnPath.value = '';
        showTypePicker.value = false;
      }
      if (route.path !== '/noteLibrary' || route.query.create !== 'growth-task') return;
      const requestVersion = ++growthNoteCreateRequestVersion;
      const scope = noteCacheScope.value;
      const returnPath = resolveGrowthNoteCreateReturnPath(route.query.from);
      const query = { ...route.query };
      delete query.create;
      delete query.from;
      const target = { path: route.path, query, hash: route.hash };
      const targetPath = router.resolve(target).fullPath;
      // 先消费一次性入口；刷新、返回和组件重新挂载都不会重开选择器。
      await router.replace(target);
      if (
        requestVersion !== growthNoteCreateRequestVersion ||
        scope !== noteCacheScope.value ||
        router.currentRoute.value.fullPath !== targetPath ||
        !returnPath ||
        blockGuestWrite('add-note')
      ) return;
      growthNoteCreateReturnPath.value = returnPath;
      showRootNotePicker();
    },
    { immediate: true, flush: 'post' },
  );

  let consumingDirectoryOpenRequest = false;
  watch(
    [() => router.currentRoute.value.query.openDirectory, noteTreeFeaturesReady, () => bookmark.isMobile],
    async ([request, featuresReady, isMobile]) => {
      if (request !== '1' || !featuresReady || !isMobile || consumingDirectoryOpenRequest) return;
      consumingDirectoryOpenRequest = true;
      try {
        // 先消费一次性参数，再打开会压入 history 占位的抽屉，避免 replace 与返回栈竞争。
        const query = { ...router.currentRoute.value.query };
        delete query.openDirectory;
        await router.replace({ path: '/noteLibrary', query });
        openMobileDirectory();
      } finally {
        consumingDirectoryOpenRequest = false;
      }
    },
    { immediate: true },
  );

  function handleMobileBatchAction(action: MobilePageActionItem) {
    if (action.key === 'outcome') openSelectedOutcomeDrawer();
    else if (action.key === 'inbox') void addSelectedNotesToInbox();
    else if (action.key === 'smartOrganize') openSelectedAiOrganize();
    else if (action.key === 'manageTags') openBatchTags();
    else if (action.key === 'move') openBatchMove();
    else if (action.key === 'export') openBatchExportModal();
    else if (action.key === 'clear') clearSelectedNotes();
    else if (action.key === 'delete') batchDeleteNote();
  }

  function getSelectedNotes() {
    return selection.items.value;
  }

  async function addSelectedNotesToInbox() {
    if (batchInboxMutating.value) return;
    const op = await selection.prepare();
    if (!op) return;
    const selectedIds = op.items.map((note) => String(note.id || '').trim()).filter(Boolean);
    if (!selectedIds.length) {
      message.warning(t('resourceOutcome.batch.selectFirst'));
      return;
    }

    batchInboxMutating.value = true;
    mobileBatchActionsOpen.value = false;
    try {
      const ok = await addResourcesToInbox(
        selectedIds.map((resourceId) => ({ resourceType: 'note' as const, resourceId })),
        '笔记库',
      );
      if (!ok || !selection.current(op)) return;
      selectedIds.forEach((noteId) => {
        if (previewNoteId.value === noteId) previewPendingLocallyChanged = true;
        syncNotePendingState(noteId, true);
        invalidateNoteDetailPrefetch(user, noteId);
      });
    } finally {
      selection.finish(op);
      batchInboxMutating.value = false;
    }
  }

  async function openSelectedOutcomeDrawer() {
    const op = await selection.prepare();
    if (!op) return;
    const selected = op.items;
    if (!selected.length) {
      message.warning(t('resourceOutcome.batch.selectFirst'));
      return;
    }
    outcomeResources.value = selected.map((note) => ({
      type: 'note',
      id: String(note.id),
      title: String(note.title || t('note.untitled')),
      quickReadable: true,
    }));
    mobileBatchActionsOpen.value = false;
    outcomeDrawerOpen.value = true;
    recordOperation({ module: '笔记库', operation: `用所选笔记生成与处理【${outcomeResources.value.length}篇】` });
  }

  function openBatchTags() {
    void selection.openTags('add');
  }

  async function openBatchExportModal() {
    if (batchExporting.value) return;
    const operation = await selection.prepare(undefined, MAX_NOTE_BATCH_ACTION_ITEMS);
    if (!operation || !selection.current(operation)) return;
    exportOperation = operation;
    const remaining = new Map(operation.items.map((item) => [String(item.id), item]));
    const sorted = [] as typeof operation.items;
    for (const note of viewNoteList.value) {
      const item = remaining.get(String(note.id));
      if (item) {
        sorted.push(item);
        remaining.delete(String(note.id));
      }
    }
    sorted.push(...remaining.values());
    batchExportNotes.value = sorted.map((item) => ({
      id: String(item.id),
      title: item.title,
      type: item.noteType || 'html',
    }));
    batchExportSettings.value = createNoteExportSettings(batchExportNotes.value);
    batchExportError.value = '';
    batchExportCompleted.value = 0;
    batchExportModalVisible.value = true;
    recordOperation({
      ...OPERATION_LOG_MAP.noteLibrary.openBatchExport,
      operation: `打开批量导出【${batchExportNotes.value.length}篇】`,
    });
  }

  function openSingleNoteExport(note: any) {
    const noteId = String(note?.id || '').trim();
    if (!noteId || singleNoteExporting.value) return;
    activeExportNote.value = { ...note, id: noteId };
    singleNoteExportModalVisible.value = true;
  }

  const singleNoteExportSections = computed(() => [
    {
      key: 'format',
      title: '',
      actions:
        activeExportNote.value?.type === 'drawing'
          ? [
              {
                key: 'original',
                label: t('note.drawingExportJson'),
                description: t('note.drawingExportJsonDesc'),
                onClick: () => void exportSingleNote('original'),
              },
            ]
          : [
              {
                key: 'pdf',
                label: t('noteDetail.exportAsPdf'),
                description: t('noteDetail.exportAsPdfDesc'),
                onClick: () => void exportSingleNote('pdf'),
              },
              {
                key: 'html',
                label: t('noteDetail.exportAsHtml'),
                description: t('noteDetail.exportAsHtmlDesc'),
                onClick: () => void exportSingleNote('html'),
              },
              {
                key: 'markdown',
                label: t('noteDetail.exportAsMd'),
                description: t('noteDetail.exportAsMdDesc'),
                onClick: () => void exportSingleNote('markdown'),
              },
            ],
    },
  ]);

  const singleNoteExportMimeTypes = {
    html: 'text/html',
    md: 'text/markdown',
    pdf: 'application/pdf',
    json: 'application/json',
  } as const;

  async function deliverSingleNoteExport(
    entry: { fileName: string; format: keyof typeof singleNoteExportMimeTypes; content: string | Blob },
    noteId: string,
  ) {
    const mimeType = singleNoteExportMimeTypes[entry.format];
    if (isLightNoteAndroidApp()) {
      const outcome = await deliverExportViaAndroidBridge({
        noteId,
        content: entry.content,
        fileName: entry.fileName,
        format: entry.format,
        mimeType,
      });
      if (outcome.ok === true) return true;
      message.warning(
        outcome.reason === 'too_large'
          ? outcome.message || t('noteDetail.exportTooLargeInApp')
          : outcome.message || t('noteDetail.exportUnavailableInApp'),
      );
      return false;
    }

    const result = await deliverGeneratedFile({
      content: entry.content,
      fileName: entry.fileName,
      mimeType,
      preferShare: bookmark.isMobile || bookmark.isTablet,
    });
    if (result === 'cancelled') return false;
    if (result === 'unavailable') {
      message.warning(t('noteDetail.exportUnavailableInApp'));
      return false;
    }
    message.success(t(result === 'shared' ? 'noteDetail.exportShared' : 'noteDetail.exportDownloaded'));
    return true;
  }

  async function exportSingleNote(mode: NoteBatchExportMode) {
    const target = activeExportNote.value;
    const noteId = String(target?.id || '').trim();
    if (!noteId || singleNoteExporting.value) return;
    singleNoteExportModalVisible.value = false;
    singleNoteExporting.value = true;
    const closePreparing = message.loading(t('noteDetail.exportPreparing'), 0);
    let preparingClosed = false;
    const stopPreparing = () => {
      if (preparingClosed) return;
      preparingClosed = true;
      closePreparing();
    };
    try {
      const response = await apiBasePost('/api/note/getNotesForExport', { ids: [noteId] }, { silent: true });
      const note = response.status === 200 && Array.isArray(response.data?.notes) ? response.data.notes[0] : null;
      if (!note) {
        message.error(response.msg || t('noteDetail.exportFailed'));
        return;
      }
      const { buildBatchNoteExportEntries } = await import('@/utils/noteBatchExport');
      const { entries } = await buildBatchNoteExportEntries([note], mode, {
        fallbackTitle: t('noteDetail.unnamedDoc'),
        lang: locale.value,
      });
      const entry = entries[0];
      if (!entry) {
        message.error(t('noteDetail.exportFailed'));
        return;
      }
      stopPreparing();
      const delivered = await deliverSingleNoteExport(entry, noteId);
      if (!delivered) return;
      recordOperation({
        module: '笔记库',
        operation: `导出笔记成功【${note.title || target.title || noteId}/${entry.format}】`,
      });
    } catch (error) {
      console.error('单篇笔记导出失败:', error);
      message.error(t('noteDetail.exportFailed'));
    } finally {
      stopPreparing();
      singleNoteExporting.value = false;
    }
  }

  async function deliverBatchExportFile(
    file: { content: string | Blob; fileName: string; format: 'zip' | 'html' | 'md' | 'pdf'; mimeType: string },
    noteId: string,
    operation: SelectionOperation,
  ) {
    if (isLightNoteAndroidApp()) {
      const outcome = await deliverExportViaAndroidBridge({
        noteId,
        ...file,
        isCurrent: () => selection.current(operation) && batchExportModalVisible.value,
      });
      if (!selection.current(operation)) return false;
      if (outcome.ok === true) {
        return true;
      }
      message.warning(
        outcome.reason === 'too_large'
          ? t('note.batchExportTooLargeInApp')
          : outcome.message || t('note.batchExportUnavailableInApp'),
      );
      return false;
    }

    const result = await deliverGeneratedFile({
      ...file,
      isCurrent: () => selection.current(operation) && batchExportModalVisible.value,
      preferShare: bookmark.isMobile || bookmark.isTablet,
    });
    if (!selection.current(operation)) return false;
    if (result === 'cancelled') return false;
    if (result === 'unavailable') {
      message.warning(t('note.batchExportUnavailableInApp'));
      return false;
    }
    return true;
  }

  async function exportSelectedNotes() {
    const op = exportOperation;
    if (!op || !selection.current(op) || batchExporting.value || !batchExportModalVisible.value) return;
    const settings = { ...batchExportSettings.value, orderedIds: [...batchExportSettings.value.orderedIds] };
    const snapshots = batchExportNotes.value.map((note) => ({ ...note }));
    if (settings.packaging === 'merged' && snapshots.some((note) => note.type === 'drawing')) return;
    const mode = noteExportFormat(settings);
    const selectedIds = snapshots.map((note) => note.id);
    const current = () => selection.current(op) && batchExportModalVisible.value && exportOperation === op;
    batchExporting.value = true;
    batchExportError.value = '';
    batchExportCompleted.value = 0;
    try {
      const response = await apiBasePost('/api/note/getNotesForExport', { ids: selectedIds }, { silent: true });
      if (!current()) return;
      if (response.status !== 200 || !Array.isArray(response.data?.notes)) throw new Error('NOTE_EXPORT_READ_FAILED');
      const notes = response.data.notes as BatchExportNote[];
      const { buildBatchNoteExportArchive, buildMergedNoteExport } = await import('@/utils/noteBatchExport');
      const options = {
        fallbackTitle: t('noteDetail.unnamedDoc'),
        lang: locale.value,
        onProgress: (completed: number) => {
          if (current()) batchExportCompleted.value = completed;
        },
      };
      let file: Parameters<typeof deliverBatchExportFile>[0];
      let count = notes.length;
      if (settings.packaging === 'merged') {
        const ordered = orderNotesForMergedExport(notes, snapshots, settings.orderedIds);
        const result = await buildMergedNoteExport(ordered, settings.mergedFormat, {
          ...options,
          title: settings.exportName.trim() || settings.defaultName,
          showDocumentTitle: settings.showDocumentTitle,
          keepNoteTitles: settings.keepNoteTitles,
          isCurrent: current,
        });
        if (!current()) return;
        if (!result.file) throw new Error('NOTE_EXPORT_MERGE_FAILED');
        file = result.file;
      } else {
        const archive = await buildBatchNoteExportArchive(notes, mode, options);
        if (!current()) return;
        if (!archive.blob || !archive.entries.length) throw new Error('NOTE_EXPORT_ARCHIVE_FAILED');
        count = archive.entries.length;
        file = {
          content: archive.blob,
          fileName: `lightnote-notes-${new Date().toISOString().slice(0, 10)}.zip`,
          format: 'zip',
          mimeType: 'application/zip',
        };
      }
      if (!current()) return;
      const delivered = await deliverBatchExportFile(file, selectedIds[0], op);
      if (!delivered || !current()) return;
      recordOperation({
        ...OPERATION_LOG_MAP.noteLibrary.exportBatch,
        operation: `批量导出笔记成功【${count}篇/${settings.packaging}/${mode}】`,
      });
      selection.store.receipt = count < selectedIds.length
        ? { tone: 'warning', text: t('note.batchExportPartial', { count, total: selectedIds.length }) }
        : { text: t('noteExportSettings.started', { count }) };
      batchExportModalVisible.value = false;
      selection.finish(op);
      exportOperation = null;
    } catch (error) {
      if (current())
        batchExportError.value = t(
          error instanceof Error && error.message === 'NOTE_EXPORT_SCOPE_CHANGED'
            ? 'noteExportSettings.changed'
            : settings.packaging === 'merged'
              ? 'noteExportSettings.failed'
              : 'note.batchExportFailed',
        );
    } finally {
      if (exportOperation === op || !exportOperation) batchExporting.value = false;
    }
  }

  async function batchDeleteNote() {
    if (blockGuestWrite('delete-note')) return;
    const op = await selection.prepare(undefined, MAX_NOTE_BATCH_ACTION_ITEMS);
    if (!op) return;
    const selectedNotes = op.items;
    let scope: ReturnType<typeof collapseNoteDeletePreviews> | null = null;
    if (noteTreeSubtreeTrashEnabled.value) {
      try {
        const results = await runOrderedBatch(selectedNotes, (note) => fetchNoteDeletePreview(note.id));
        if (!selection.current(op)) return;
        if (results.some((result) => result.status === 'rejected')) throw new Error('preview failed');
        scope = collapseNoteDeletePreviews(
          results.map((result) => (result as { status: 'fulfilled'; value: NoteDeletePreview }).value),
        );
      } catch {
        if (selection.current(op)) message.error(t('note.deletePreviewFailed'));
        selection.finish(op);
        return;
      }
    }
    const total = scope?.totalCount || selectedNotes.length;
    Alert.alert({
      title: t('common.defaultTitle'),
      content: t('note.deleteBatchTreeConfirm', { total }),
      okText: t('note.moveItemsToTrash', { count: total }),
      onCancel: () => selection.finish(op),
      async onOk() {
        if (!selection.current(op)) return;
        try {
          const res = scope
            ? await apiBasePost('/api/note/deleteNoteSubtree', {
                items: scope.items.map((item) => ({ id: item.id, expectedDescendantCount: item.descendantCount })),
              })
            : await apiBasePost('/api/note/delNote', { ids: selectedNotes.map((note) => note.id) });
          if (!selection.current(op)) return;
          if (isDeleteScopeConflict(res) || (res.status === 409 && res.data?.code === 'NOTE_HAS_CHILDREN')) {
            message.warning(t('note.deleteScopeChanged'));
            return;
          }
          if (res.status !== 200) return;
          const deletedCount = Number(res.data?.deletedCount ?? total);
          recordOperation({ module: '笔记库', operation: `批量删除笔记成功【${deletedCount}篇】` });
          if (noteTreeReadEnabled.value)
            void recordNoteTreeProductEvent('note_tree_subtree_deleted', {
              surface: noteTreeSurface(),
              subtreeSize: deletedCount,
              result: 'success',
            });
          message.success(t('common.deleteSuccess'));
          await selection.reconcile(op);
          if (selection.current(op)) await init();
        } catch {
          /* 请求层处理失败提示，选择保留。 */
        } finally {
          selection.finish(op);
        }
      },
    });
  }

  const handleNodeTypeChange = (tag) => {
    const query = { ...router.currentRoute.value.query };
    delete query.preview;
    delete query._rt;
    if (tag === null) delete query.tag;
    else query.tag = String(tag.id);
    router.push({ path: '/noteLibrary', query });
  };

  function noteTreeScrollElement() {
    return noteWorkspaceElement()?.querySelector<HTMLElement>('.note-tree-scroll') ?? null;
  }

  function noteDragPreview() {
    return document.querySelector<HTMLElement>('body > .note-sort-item.sortable-fallback');
  }

  function setDragPreviewCompact(compact: boolean) {
    if (noteDragging.value) noteDragPreview()?.classList.toggle('note-drag-compact', compact);
  }

  function onDragMove(_event: any, originalEvent?: PointerEvent) {
    if (originalEvent && typeof originalEvent.clientX === 'number') {
      const target = resolveDropTargetAtPoint(originalEvent.clientX, originalEvent.clientY);
      scheduleDragDropTarget(target);
    }
    // 右侧卡片/列表只承担“移入或移出目录”，同级前后排序统一留给左侧页面树。
    return false;
  }

  function onStart(event?: { item?: HTMLElement; oldIndex?: number }) {
    const indexedNote = Number.isInteger(Number(event?.oldIndex))
      ? visibleDragNoteList.value[Number(event?.oldIndex)]
      : null;
    const sourceId = String(event?.item?.getAttribute('data-note-sort-id') || indexedNote?.id || '').trim();
    const sourceNote = noteList.value.find((item) => String(item.id) === sourceId) || indexedNote;
    beginPointerDrag({ id: sourceId, isTop: Boolean(sourceNote?.isTop) });
    // Sortable 把抓取点写入副本的 transform-origin。目录内的标题卡沿用它，避免再监听鼠标移动。
    const preview = noteDragPreview();
    if (preview) {
      const [x, y] = getComputedStyle(preview).transformOrigin.split(' ');
      preview.style.setProperty('--note-grab-x', x);
      preview.style.setProperty('--note-grab-y', y);
      // 快速拖动时，指针可能在 Sortable 创建副本前就已进入目录。
      if (noteWorkspaceElement()?.querySelector('.note-sidebar-panel:hover')) preview.classList.add('note-drag-compact');
    }
  }

  async function onEnd() {
    // 卡片中央已经是明确的“作为父页面”落点，不要求用户额外停留后才能生效。
    const pointerDrop = takePointerDropSnapshot();
    const nestedTarget = pointerDrop.target;
    const nestedSourceId = pointerDrop.sourceId;
    const nestedSourceIsTop = pointerDrop.sourceIsTop;
    try {
      if (!nestedTarget || !nestedSourceId) {
        visibleDragNoteList.value = [...viewNoteList.value];
        return;
      }
      if (blockGuestWrite('move-note')) {
        visibleDragNoteList.value = [...viewNoteList.value]; // 拖拽库已就地改了 DOM 顺序,游客态复位视觉
        return;
      }
      visibleDragNoteList.value = [...viewNoteList.value];
      await moveNoteIntoTarget(nestedSourceId, nestedSourceIsTop, nestedTarget);
    } catch (error) {
      visibleDragNoteList.value = [...viewNoteList.value];
      console.error('Error moving note:', error);
      message.error(t('note.moveFailed'));
    } finally {
      completePointerDrag();
    }
  }
</script>

<style lang="less" scoped>
  .batch-action-preview-help {
    cursor: help;
  }
  @import (reference) "@/assets/css/workspace-surfaces.less";
  @media (min-width: 1200px) {
    .note-library-shell {
      background: var(--background-color);
    }
  }

  .note-library-wrapper {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .note-library-container {
    padding: var(--ui-space-20, 20px);
    width: 100%;
    height: 100%;
    border-top: 1px solid var(--notePage-topBody-border-color);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
  }

  .note-library-header {
    position: fixed;
    left: 0;
    top: 0;
    width: 100%;
    height: var(--ui-layout-60, 60px);
    padding: 0 var(--ui-space-20, 20px);
    box-sizing: border-box;
    display: flex;
    justify-content: space-between;
    align-items: center;

    .header-content {
      display: flex;
      align-items: center;
      gap: var(--ui-space-20, 20px);
    }
  }
  .note-library-body {
    height: calc(100% - var(--ui-layout-20, 20px));
    width: 100%;
    padding: var(--ui-space-20, 20px);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--note-card-min-width, 320px), 1fr));
    column-gap: var(--ui-space-24, 24px);
    row-gap: var(--ui-space-22, 22px);
    overflow: auto;
    box-sizing: border-box;
    align-content: start;
    transition: opacity 180ms ease;

    :deep(.note-card) {
      transition:
        box-shadow 0.2s ease,
        border-color 0.2s ease,
        opacity 0.2s ease !important;
    }

    /* 卡片外层为长列表启用了 content-visibility；Sortable 按下和克隆时若继续沿用，
       浏览器会把白色卡面合成到方形隔离层里。仅让活动项退出隔离，静止项仍保留虚拟化。 */
    :deep(.note-sort-item.note-card-drag-chosen),
    :deep(.note-sort-item.note-card-drag-ghost) {
      content-visibility: visible;
      contain-intrinsic-size: none;
    }

    /* Sortable 把状态类加在外层 RightMenu；阴影、描边和变形必须落到真正拥有圆角的卡片上。 */
    :deep(.note-card-drag-chosen > .note-card) {
      box-shadow:
        0 14px 34px rgba(97, 92, 237, 0.18),
        0 4px 12px rgba(0, 0, 0, 0.12);
      border-color: var(--primary-color);
    }

    :deep(.note-card-drag-ghost > .note-card) {
      opacity: 0.35;
      border: 1px dashed var(--primary-color);
      background: var(--category-item-ba-color);
      box-shadow: none;
    }
  }

  /* 拖动副本挂在 body，脱离工作区的裁剪和层叠上下文。 */
  :global(.note-card-dragging > .note-card) {
    border-color: var(--primary-color);
    opacity: 0.95;
    transform: rotate(1deg) scale(1.02);
    box-shadow:
      0 18px 40px rgba(97, 92, 237, 0.22),
      0 8px 20px rgba(0, 0, 0, 0.14);
  }

  :global(.note-sort-item.sortable-fallback) {
    /* 覆盖 Sortable 的内联层级，保持在目录上方、菜单和弹窗下方。 */
    z-index: 300 !important;
    content-visibility: visible;
    contain-intrinsic-size: none;
  }

  :global(.note-sort-item.sortable-fallback *) {
    pointer-events: none !important;
  }

  /* 进入目录时只显示标题，让出落点。状态随 Sortable 副本一起移除。 */
  :global(.note-sort-item.sortable-fallback.note-drag-compact) {
    opacity: 1 !important;
  }

  :global(.note-sort-item.sortable-fallback.note-drag-compact > *) {
    display: none;
  }

  :global(.note-sort-item.sortable-fallback.note-drag-compact::after) {
    content: attr(data-note-drop-title);
    position: absolute;
    left: calc(var(--note-grab-x) + var(--ui-space-16, 16px));
    top: calc(var(--note-grab-y) - var(--ui-space-24, 24px));
    transform: translateY(-100%);
    width: max-content;
    max-width: var(--ui-layout-190, 190px);
    padding: var(--ui-space-7, 7px) var(--ui-space-11, 11px);
    overflow: hidden;
    border: 1px solid var(--workspace-note-stat);
    border-radius: 9px;
    background: var(--workspace-content);
    color: var(--workspace-note-text);
    box-shadow: var(--surface-hover-shadow);
    font-size: var(--ui-font-12, 12px);
    font-weight: 650;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .note-card-skeleton-wrap {
    grid-template-columns: repeat(auto-fill, minmax(var(--note-card-min-width, 320px), 1fr));
  }

  .note-card-skeleton,
  .note-list-skeleton-item {
    position: relative;
    overflow: hidden;
    background: var(--card-background);
  }

  .note-card-skeleton,
  .note-list-skeleton-item {
    border-radius: 12px;
    padding: var(--ui-space-14, 14px);
    box-sizing: border-box;
  }

  .note-card-skeleton {
    height: var(--note-card-height);
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    box-shadow: none;
  }

  .skeleton-line {
    height: var(--ui-layout-12, 12px);
    border-radius: 6px;
    background: rgba(120, 120, 120, 0.18);
    margin-bottom: var(--ui-space-10, 10px);
  }

  .skeleton-line.long {
    width: 88%;
  }

  .skeleton-line.medium {
    width: 72%;
  }

  .skeleton-line.short {
    width: 56%;
  }

  .skeleton-tags {
    position: absolute;
    left: var(--ui-space-14, 14px);
    bottom: var(--ui-space-14, 14px);
    display: flex;
    gap: var(--ui-space-8, 8px);
  }

  /* 列表项的 chip 行是随内容流排的(卡片那版 .skeleton-tags 绝对定位贴底,列表不能照搬:
     列表项高度由内容撑开,绝对定位不占高,骨架照样矮) */
  .skeleton-list-chips {
    display: flex;
    gap: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-4, 4px);
  }

  .skeleton-chip {
    width: var(--ui-layout-52, 52px);
    height: var(--ui-layout-16, 16px);
    border-radius: 8px;
    background: rgba(120, 120, 120, 0.18);
  }

  .note-card-skeleton::after,
  .note-list-skeleton-item::after {
    content: '';
    position: absolute;
    top: 0;
    left: -60%;
    width: 60%;
    height: 100%;
    background: linear-gradient(90deg, transparent, var(--skeleton-body-bg-color), transparent);
    animation: note-skeleton-shine 2s infinite;
  }

  @keyframes note-skeleton-shine {
    0% {
      left: -60%;
    }
    100% {
      left: 120%;
    }
  }

  .note-library-body-list {
    display: flex;
    height: calc(100% - var(--ui-layout-20, 20px));
    width: 100%;
    padding: var(--ui-space-20, 20px);
    box-sizing: border-box;
    gap: var(--ui-space-20, 20px);
    transition: opacity 180ms ease;
    .note-list {
      flex: 1;
      overflow-y: auto;
      padding: 0 var(--ui-space-10, 10px);
    }

    .note-list-skeleton-wrap {
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-8, 8px);
      overflow-y: auto;
      padding: 0 var(--ui-space-10, 10px);
      flex: 1;
    }

    .note-list-skeleton-item {
      /* 桌面列表是稳定的「标题 + 摘要/标签」两行，骨架与真实项保持相同的紧凑高度。 */
      min-height: var(--ui-layout-70, 70px);
      padding: var(--ui-space-11, 11px) var(--ui-space-14, 14px);
      border: 1px solid var(--card-border-color);

      .skeleton-list-chips {
        margin-bottom: 0;
      }
    }
  }

  .back-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    height: var(--ui-control-30, 30px);
    width: var(--ui-control-30, 30px);
    cursor: pointer;
    border: 1px solid #e8eaf2;
  }
  .handle-btn-group {
    height: var(--ui-control-32, 32px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .deleteText {
    display: flex;
    align-items: center;
    cursor: pointer;
    font-size: var(--ui-font-14, 14px);
    color: #f54e4e;
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    border-radius: 6px;
    background: rgba(245, 78, 78, 0.1);
    transition: all 0.2s;
    &:hover {
      background: rgba(245, 78, 78, 0.2);
    }
  }
  .search-icon {
    overflow: hidden; // 防止因为padding变化导致动画开始时的错位问题
    height: var(--ui-control-32, 32px);
    width: var(--ui-control-32, 32px);
    border-radius: 16px;
    border-color: var(--card-border-color) !important;
    transition: all 0.3s;
    :deep(.b-input) {
      border-radius: 16px;
    }
  }
  .icon-input {
    :deep(.b-input) {
      padding: 0 !important;
      cursor: pointer;
    }
    :deep(.prefix-icon) {
      left: 8px;
    }
    :deep(.icon-base64) {
      transition: color 0.3s !important;
    }
    &:hover {
      :deep(.b-input) {
        border-color: var(--primary-color);
      }
      :deep(.icon-base64) {
        color: var(--primary-color) !important;
      }
    }
  }
  @media (max-width: 767px) {
    .note-library-container {
      min-width: 0;
      overflow-x: hidden;
    }

    .note-library-header {
      gap: var(--ui-space-10, 10px);
      padding: 0 var(--ui-space-12, 12px);

      .header-content {
        min-width: 0;
        gap: var(--ui-space-10, 10px);

        > div:last-child {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }

      .handle-btn-group {
        flex: 0 0 auto;
        gap: var(--ui-space-6, 6px);

        :deep(.noteType-select) {
          max-width: 112px;
          padding-inline: var(--ui-space-8, 8px);
        }
      }
    }

    .mobile-add-note-btn {
      padding-inline: var(--ui-space-10, 10px);
    }

    .note-library-body {
      margin-top: var(--ui-space-40, 40px);
      min-width: 0;
      max-width: 100%;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-14, 14px);
      padding: var(--ui-space-12, 12px);
    }

    .note-library-body > * {
      min-width: 0;
      max-width: 100%;
    }
  }

  .note-library-emblem {
    flex: none;
    margin-right: var(--ui-space-8, 8px);
  }

  .note-library-shell :deep(.resource-page-header.is-compact) {
    flex-wrap: wrap;
    row-gap: var(--ui-space-8, 8px);
  }

  .note-library-shell :deep(.resource-page-header.is-compact .resource-page-heading) {
    flex: 1 0 max-content;
    white-space: nowrap;
  }

  .note-library-shell :deep(.resource-page-header.is-compact .resource-page-actions) {
    flex: 1 0 min-content;
    flex-wrap: nowrap;
  }

  .note-library-shell :deep(.resource-page-header.is-compact h1) {
    font-size: var(--ui-font-26, 26px);
    flex: none;
  }

  .note-count-chip {
    height: var(--ui-layout-22, 22px);
    padding: 0 var(--ui-space-8, 8px);
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    color: var(--workspace-note-stat);
    background: color-mix(in srgb, var(--resource-note-color, #00a884) 10%, transparent);
    font-size: var(--ui-font-11, 11px);
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }

  .note-search {
    min-width: var(--ui-layout-112, 112px);
    width: min(var(--ui-layout-220, 220px), 18vw);
  }

  .note-search :deep(.b-input) {
    height: var(--ui-control-36, 36px);
    border-radius: 10px;
  }

  .note-action-button {
    height: var(--ui-control-36, 36px);
    gap: var(--ui-space-6, 6px);
    border-radius: 10px;
  }

  .note-mobile-actions {
    width: 100%;
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
  }

  .note-mobile-actions :deep(.noteType-select) {
    width: 44px;
    min-width: 0;
    justify-content: center;
    padding-inline: 0;
  }

  .note-mobile-actions :deep(.noteType-select.has-pending) {
    width: auto;
    padding-inline: var(--ui-space-6, 6px);
    flex-shrink: 0;
  }

  .note-mobile-directory {
    width: auto;
    max-width: 100%;
    min-width: 0;
    flex: 1 1 auto;
    height: 36px;
    padding: 0 var(--ui-space-9, 9px);
    gap: var(--ui-space-6, 6px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    color: var(--desc-color);
    background: var(--menu-body-bg-color);
    box-sizing: border-box;
    overflow: hidden;
  }

  .note-mobile-directory {
    justify-content: flex-start;

    span {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      color: var(--text-color);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    :deep(.icon-base64:last-child) {
      margin-left: auto;
    }
  }

  .note-mobile-current-page-card {
    width: 100%;
    min-width: 0;
    min-height: 62px;
    flex: 0 0 auto;
    padding: var(--ui-space-9, 9px) var(--ui-space-12, 12px);
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    border: 1px solid var(--resource-note-color, #00a884);
    border-radius: 11px;
    color: var(--text-color);
    background: var(--menu-body-bg-color);
    text-align: left;
  }

  .note-mobile-current-page-icon {
    width: 34px;
    height: 34px;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 9px;
    color: var(--resource-note-color, #00a884);
    background: var(--resource-note-soft-bg, #e9f8f4);
  }

  .note-mobile-current-page-copy {
    min-width: 0;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);

    strong {
      overflow: hidden;
      color: var(--text-color);
      font-size: 14px;
      line-height: 20px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .note-mobile-current-page-label,
  .note-mobile-current-page-action {
    color: var(--resource-note-color, #00a884);
    font-size: 11px;
  }

  .note-mobile-current-page-action {
    flex: 0 0 auto;
    font-weight: 650;
  }

  .note-library-shell :deep(.resource-page-header.is-compact) {
    padding-inline: var(--ui-space-24, 24px);
    border: 0;
  }

  .note-library-shell :deep(.resource-page-body) {
    box-sizing: border-box;
    padding: 0 var(--ui-space-24, 24px) var(--ui-space-20, 20px);
  }

  .note-action-button.note-create-button {
    border: 1px solid transparent;
    font-weight: 600;
    &.secondary_btn { border-color: var(--workspace-border); }
  }

  .note-batch-toggle:not(.is-active) {
    border-color: transparent;
    background: transparent;
  }

  .note-library-shell :deep(.view-mode-button.active) {
    color: var(--workspace-purple-text);
    box-shadow: inset 0 0 0 1px var(--workspace-border);
  }

  @media (max-width: 1024px) {
    .note-batch-toggle.b_btn {
      --batch-toggle-padding-x: 0;
      width: var(--ui-control-36, 36px);
    }

    .note-library-shell :deep(.b-batch-toggle__labels) {
      display: none;
    }
  }

  @media (max-width: 1150px) {
    .note-library-shell :deep(.view-mode-button .view-label) {
      display: none;
    }
  }

  @media (max-width: 767px) {
    .note-library-shell :deep(.resource-page-body) { padding: 0; }
  }

  .note-workspace {
    --note-card-height: var(--ui-card-260, 260px);
    --note-card-min-width: var(--ui-layout-320, 320px);
    @media (max-width: 767px) {
      --note-card-height: var(--ui-card-240, 240px);
    }
    --note-workspace-frame-color: color-mix(in srgb, var(--card-border-color) 72%, transparent);
    --note-workspace-divider-color: var(--note-workspace-frame-color);
    /* ui-density-fixed: 分隔线在侧栏内侧占 1px，把手中心内移半个线宽。 */
    --workspace-splitter-gap: -1px;

    width: 100%;
    height: 100%;
    min-height: 0;
    position: relative;
    overflow: hidden;
    border: 1px solid var(--note-workspace-frame-color);
    border-radius: 14px;
    box-shadow: 0 12px 30px -28px color-mix(in srgb, var(--text-color) 38%, transparent);
    container-type: inline-size;

    @supports (width: 1cqi) {
      // 以工作区宽度自适应:1470 左右保持可读卡宽,2560 左右自然落到 6 列。
      --note-card-min-width: clamp(var(--ui-layout-300, 300px), 17cqi, var(--ui-layout-460, 460px));
    }
  }

  .note-sidebar-panel {
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    box-sizing: border-box;
    padding: var(--ui-space-12, 12px);
    border-right: 0;
  }

  .note-main-panel {
    container: note-main / inline-size;
    width: 100%;
    height: 100%;
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .note-directory-header {
    flex: 0 0 auto;
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px) var(--ui-space-11, 11px);
    border-bottom: 1px solid color-mix(in srgb, var(--card-border-color) 72%, transparent);
  }

  .note-directory-breadcrumbs {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    overflow: hidden;
  }

  .note-directory-crumb {
    position: relative;
    min-width: 0;
    max-width: var(--ui-layout-180, 180px);
    height: var(--ui-layout-24, 24px);
    padding: 0 var(--ui-space-4, 4px);
    overflow: hidden;
    color: var(--desc-color);
    background: transparent !important;
    font-size: var(--ui-font-12, 12px);
    text-overflow: ellipsis;

    &.is-current {
      color: var(--resource-note-color, #00a884);
      font-weight: 650;
    }

    &.is-drop-candidate {
      border: 1px solid var(--resource-note-color, #00a884);
      color: var(--resource-note-color, #00a884);
      font-weight: 650;
    }

    &.is-drop-target {
      background: color-mix(in srgb, var(--resource-note-color, #00a884) 14%, var(--menu-body-bg-color)) !important;
    }

    &.is-drop-root-start::after {
      position: absolute;
      right: 3px;
      bottom: -2px;
      left: 3px;
      height: 2px;
      border-radius: 999px;
      background: var(--resource-note-color, #00a884);
      content: '';
      pointer-events: none;
    }
  }

  :deep(.note-drop-candidate .note-card),
  :deep(.note-drop-candidate .note-list-item) {
    border: 2px solid var(--resource-note-color, #00a884) !important;
  }

  :deep(.note-drop-target .note-card),
  :deep(.note-drop-target .note-list-item) {
    color: var(--resource-note-color, #00a884);
    background: color-mix(in srgb, var(--resource-note-color, #00a884) 12%, var(--menu-body-bg-color));
  }

  .note-sort-item {
    cursor: grab;

    &:active {
      cursor: grabbing;
    }
  }

  .note-directory-separator {
    flex: 0 0 auto;
    color: var(--muted-text-color, var(--desc-color));
    font-size: var(--ui-font-11, 11px);
  }

  .note-directory-title-row {
    min-width: 0;
    margin-top: var(--ui-space-5, 5px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .note-directory-title-copy {
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-9, 9px);

    h2 {
      min-width: 0;
      margin: 0;
      overflow: hidden;
      color: var(--text-color);
      font-size: var(--ui-font-18, 18px);
      font-weight: 720;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    span {
      flex: 0 0 auto;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }

  .note-open-directory-page {
    height: var(--ui-control-32, 32px);
    flex: 0 0 auto;
    gap: var(--ui-space-6, 6px);
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 9px;
    color: var(--resource-note-color, #00a884);
    background: var(--menu-body-bg-color);
  }

  .note-directory-actions {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .note-new-child-page {
    height: var(--ui-control-32, 32px);
    gap: var(--ui-space-6, 6px);
    border-radius: 9px;
  }

  @media (prefers-reduced-motion: reduce) {
    .note-workspace,
    .note-sidebar-panel,
    .note-library-body,
    .note-library-body-list {
      transition: none;
    }
  }

  .note-library-body {
    height: auto;
    flex: 1;
    min-height: 0;
    padding: var(--ui-space-14, 14px);
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--note-card-min-width)), 1fr));
    gap: var(--ui-space-14, 14px);
    scrollbar-gutter: stable;
  }

  @container note-main (min-width: 760px) {
    .note-library-body > .note-cover-item {
      grid-column: span 2;
    }
  }

  .note-library-body > * {
    min-width: 0;
    content-visibility: auto;
    contain-intrinsic-size: var(--note-card-height);
  }

  .note-library-body-list {
    width: 100%;
    height: auto;
    flex: 1;
    min-height: 0;
    padding: var(--ui-space-12, 12px);
    gap: 0;
  }

  .note-library-body-list .note-list,
  .note-library-body-list .note-list-skeleton-wrap {
    width: 100%;
    // 右侧留出与滚动条的呼吸位,列表项不贴着滑块
    padding: 0 var(--ui-space-8, 8px) 0 var(--ui-space-4, 4px);
    box-sizing: border-box;
    scrollbar-gutter: stable;
  }

  @media (min-width: 768px) {
    .note-library-body-list .note-list:not(.note-list-skeleton-wrap) {
      padding: 0;
      min-width: 0;
      .note-sort-item {
        background: var(--workspace-content);
        border: 1px solid var(--workspace-border);
        border-bottom: 0;
        &:first-child { border-radius: 12px 12px 0 0; }
        &:last-child { border-bottom: 1px solid var(--workspace-border); border-radius: 0 0 12px 12px; }
        &:only-child { border-radius: 12px; }
      }
    }
  }

  .note-workspace--batch .note-library-body,
  .note-workspace--batch .note-library-body-list .note-list,
  .note-workspace--batch .note-library-body-list .note-list-skeleton-wrap {
    padding-bottom: var(--ui-space-112, 112px);
    scroll-padding-bottom: 112px;
  }

  /*
   * 手机端去掉这两层的横向内边距。
   * 卡片视图的容器是 0 padding，列表这边两层各留一点，列表项被内缩到 315px，
   * 比工具栏和卡片(都是 351px)窄 36px，左右都对不齐。触控端也没有占位滚动条，
   * 不需要给滑块留呼吸位。上面两条是全局规则(不在媒体查询里)，所以必须单独覆盖，
   * 不能直接改它们——那会连桌面一起改。
   */
  @media (max-width: 767px) {
    /* padding 归零而不只是去掉左右：卡片视图的容器是 0 padding，列表这边留 12px 上边距
       会让首项离工具栏 22px，比卡片的 10px 明显远一截。首项与工具栏的间隔由外层负责。 */
    .note-library-body-list {
      padding: 0;
    }

    .note-library-body-list .note-list,
    .note-library-body-list .note-list-skeleton-wrap {
      padding: 0;
    }

    .note-workspace--batch .note-library-body,
    .note-workspace--batch .note-library-body-list .note-list,
    .note-workspace--batch .note-library-body-list .note-list-skeleton-wrap {
      padding-bottom: 164px;
      scroll-padding-bottom: 164px;
    }

    .note-library-body-list .note-list-skeleton-item {
      /* 手机端为标题、摘要和 chip 三段式布局，保留与真实项一致的高度。 */
      min-height: 108px;
    }
  }

  .note-empty-state {
    min-height: 0;
    flex: 1;
    padding: var(--ui-space-56, 56px) var(--ui-space-20, 20px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-9, 9px);
    text-align: center;
    color: var(--desc-color);
  }

  .note-load-more {
    position: absolute;
    left: 50%;
    bottom: var(--ui-space-12, 12px);
    z-index: 3;
    transform: translateX(-50%);
    min-height: var(--ui-layout-30, 30px);
    padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    box-sizing: border-box;
    border-radius: 999px;
    color: var(--desc-color);
    background: color-mix(in srgb, var(--menu-body-bg-color) 92%, transparent);
    box-shadow: 0 8px 24px -18px color-mix(in srgb, var(--text-color) 45%, transparent);
    pointer-events: none;
  }

  .note-empty-state strong {
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
  }

  .note-empty-state p {
    margin: 0 0 var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
  }

  .note-empty-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-8, 8px);
  }

  .note-attach-button {
    gap: var(--ui-space-6, 6px);
    color: var(--resource-note-color, #00a884);
    border-color: var(--resource-note-color, #00a884);
    background: var(--menu-body-bg-color);
  }

  .note-empty-icon {
    width: var(--ui-layout-52, 52px);
    height: var(--ui-layout-52, 52px);
    margin-bottom: var(--ui-space-2, 2px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 16px;
    color: var(--resource-note-color, #00a884);
    background: color-mix(in srgb, var(--resource-note-color, #00a884) 10%, transparent);
  }

  @media (max-width: 1200px) {
    .note-search {
      width: var(--ui-layout-180, 180px);
    }
  }

  @media (max-width: 767px) {
    .note-count-chip {
      display: none;
    }

    .note-workspace {
      border: 0;
      border-radius: 0;
      box-shadow: none;
    }

    .note-library-body {
      height: 100%;
      margin-top: 0;
      padding: 0;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-12, 12px);
      overflow-anchor: none;
    }

    /*
     * 移动端返回笔记库时不能继续使用卡片固有高度占位：弱网下异步路由和正文摘要较晚就绪，
     * 老 WebView 会先按 282px 占位再修正真实高度，并通过滚动锚点把首张卡片顶出视口。
     * 首批只有分页后的有限节点，移动端直接稳定绘制可避免返回后的随机错位。
     */
    .note-library-body > * {
      content-visibility: visible;
      contain-intrinsic-size: none;
    }

    .note-library-body-list .note-list,
    .note-library-body-list .note-list-skeleton-wrap {
      overflow-anchor: none;
    }

    .note-mobile-current-page-card {
      margin: var(--ui-space-6, 6px) 0;
    }

    .note-action-button {
      height: 34px;
    }
  }

  @media (min-width: 520px) and (max-width: 767px) {
    .note-library-body {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .note-workspace, .note-directory-header, .note-main-panel {
    .workspace-canvas-surface();
  }

  @media (max-width: 767px) {
    // 同时清除共享壳和内部面板的画布色，移动卡片流直接沿用页面底色。
    .note-workspace.note-workspace-shell,
    .note-directory-header,
    .note-main-panel {
      background: transparent;
    }
  }
</style>
