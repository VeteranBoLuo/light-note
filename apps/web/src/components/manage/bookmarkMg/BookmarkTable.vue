<template>
  <ResourcePageShell
    class="bookmark-page-shell"
    :class="{ 'bookmark-page-shell--embedded': embedded }"
    :show-header="!embedded"
    :title="embedded ? $t('navigation.bookmark') : $t('bookmarkMg.title')"
    :subtitle="$t('bookmarkMg.subtitle')"
    accent="bookmark"
    layout="workspace"
  >
    <template #feedback>
      <InlineReceipt v-if="!embedded || managementMode" v-model="selection.store.receipt" />
    </template>
    <template #actions>
      <BButton
        class="resource-action"
        type="secondary"
        :leading-icon="icon.bookmarkManage.importExport"
        :disabled="isImporting"
        @click="showImportExportModal"
        v-click-log="OPERATION_LOG_MAP.bookmarkMg.importExport"
      >
        {{ $t('bookmarkMg.importExport') }}
      </BButton>
      <BButton
        class="resource-action"
        type="secondary"
        :leading-icon="icon.bookmarkManage.healthCheck"
        @click="healthVisible = true"
        v-click-log="OPERATION_LOG_MAP.bookmarkMg.healthCheck"
      >
        {{ $t('bookmarkMg.healthCheck') }}
      </BButton>
      <BButton
        class="resource-action resource-action--primary"
        type="primary"
        @click="router.push({ path: `/manage/editBookmark/add` })"
        v-click-log="OPERATION_LOG_MAP.bookmarkMg.toAddBtn"
      >
        <SvgIcon :src="icon.common.add" color="currentColor" size="16" />
        {{ $t('navigation.newBookmark') }}
      </BButton>
      <BBatchToggle
        v-if="!bookmark.isMobile"
        class="card-selection-toggle"
        :active="selectionMode"
        :disabled="selection.busy.value"
        @click="toggleSelectionMode"
      />
    </template>
    <div
      class="bookmark-manage-page"
      :class="{
        'bookmark-manage-page--night': user.currentTheme === 'night',
        'bookmark-manage-page--batch': selectionMode,
        'bookmark-manage-page--embedded': embedded,
      }"
    >
      <BookmarkArchiveBatch ref="archiveBatch" :selection="selection" @refresh="refreshArchiveList" />
      <!-- 图标补全进度卡 -->
      <BCard v-if="iconBatchState" class="icon-batch-progress-card">
        <div class="icon-batch-progress-content">
          <div class="icon-batch-progress-summary">
            <div class="icon-batch-progress-title">
              {{
                $t('bookmarkMg.iconBatch.title', {
                  completed: iconBatchState.completed,
                  total: iconBatchState.total,
                })
              }}
            </div>
            <div class="icon-batch-progress-hint">
              {{
                iconBatchIsRetryWaiting
                  ? $t('bookmarkMg.iconBatch.waitingHint', { count: iconBatchState.retryWaiting })
                  : $t('bookmarkMg.iconBatch.backgroundHint')
              }}
            </div>
            <div
              class="icon-batch-progress-track"
              role="progressbar"
              :aria-label="$t('bookmarkMg.iconBatch.progressLabel')"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-valuenow="iconBatchProgressPercent"
            >
              <span
                class="icon-batch-progress-value"
                :class="{ 'icon-batch-progress-value--active': iconBatchIsActive }"
                :style="{ width: `${iconBatchProgressWidth}%` }"
              />
            </div>
          </div>
          <div class="icon-batch-progress-detail">
            <span v-if="iconBatchState.success > 0">
              {{ $t('bookmarkMg.iconBatch.success', { count: iconBatchState.success }) }}
            </span>
            <span v-if="iconBatchState.notFound > 0">
              {{ $t('bookmarkMg.iconBatch.notFound', { count: iconBatchState.notFound }) }}
            </span>
            <span v-if="iconBatchState.failed > 0">
              {{ $t('bookmarkMg.iconBatch.failed', { count: iconBatchState.failed }) }}
            </span>
            <span v-if="iconBatchState.retryWaiting > 0">
              {{ $t('bookmarkMg.iconBatch.retryWaiting', { count: iconBatchState.retryWaiting }) }}
            </span>
            <span v-if="iconBatchIsActive">
              {{ $t('bookmarkMg.iconBatch.processing') }}
            </span>
            <span v-else-if="iconBatchIsRetryWaiting">
              {{ $t('bookmarkMg.iconBatch.waitingBackground') }}
            </span>
            <span v-if="iconBatchState.status === 'completed'">
              {{ $t('bookmarkMg.iconBatch.completed') }}
            </span>
          </div>
          <div class="icon-batch-progress-actions">
            <BButton size="small" @click="dismissIconBatch()">{{ $t('bookmarkMg.iconBatch.hide') }}</BButton>
            <BButton
              v-if="iconBatchState.failed > 0 || iconBatchState.notFound > 0"
              size="small"
              @click="retryIconBatch(iconBatchState.batchId)"
            >
              {{ $t('bookmarkMg.iconBatch.retry') }}
            </BButton>
          </div>
        </div>
      </BCard>
      <!-- 内容区 -->
      <section class="content-layout">
        <BookmarkDirectoryPanel v-if="embedded" />
        <BCard v-else as="aside" variant="card" padding="12px" class="filter-panel bookmark-directory-panel">
          <div class="bookmark-directory-heading">
            <strong>{{ $t('bookmarkMg.directoryTitle') }}</strong>
            <span>{{ $t('bookmarkMg.directoryHint') }}</span>
          </div>

          <TagDirectoryRow
            :label="$t('bookmarkMg.filterAll')"
            :count="tableData.length"
            :icon-src="icon.resource.bookmark"
            tone="bookmark"
            :active="activeFilter === 'all'"
            @activate="setBookmarkFilter('all')"
          />

          <div class="bookmark-directory-section bookmark-directory-section--tags">
            <span class="bookmark-directory-section__label">{{ $t('tagSpace.directoryTopics') }}</span>
            <DirectoryRows v-slot="{ item: directoryTag, guides, expandable }" :branches="directoryTree.groups">
              <BActionMenu
                :items="bookmarkTagActionItems()"
                :triggers="tagMenuTriggers"
                placement="right-start"
                :disabled="!bookmark.isDesktop"
                :aria-label="$t('bookmarkMg.tagFilterActions', { name: directoryTag.name })"
                @select="(action, source) => handleBookmarkTagAction(action, directoryTag, source)"
              >
                <TagDirectoryBranch
                  :label="directoryTag.name"
                  :guides="guides"
                  :selected="activeFilter === directoryTag.id"
                  :depth="guides.length"
                  :hierarchical="hasHierarchy"
                  :expandable="expandable"
                  :expanded="expanded.has(directoryTag.id)"
                  @toggle="toggleBranch(directoryTag.id)"
                >
                  <TagDirectoryRow
                    :label="directoryTag.shortName || directoryTag.name"
                    :full-label="directoryTag.name"
                    :count="directoryTag.count"
                    :icon-src="directoryTag.iconUrl || icon.manage_categoryBtn_tag"
                    :active="activeFilter === directoryTag.id"
                    @activate="activateTag(directoryTag.id, setBookmarkFilter)"
                  />
                </TagDirectoryBranch>
              </BActionMenu>
            </DirectoryRows>
            <p v-if="!directoryTree.rows.length" class="bookmark-directory-empty">{{ $t('bookmarkMg.noTags') }}</p>
          </div>

          <div class="bookmark-directory-section bookmark-directory-section--other">
            <span class="bookmark-directory-section__label">{{ $t('bookmarkMg.directoryOther') }}</span>
            <TagDirectoryRow
              :label="$t('bookmarkMg.filterNoTag')"
              :count="untaggedBookmarkCount"
              :icon-src="icon.filterPanel.noTag"
              tone="muted"
              :active="activeFilter === 'noTag'"
              @activate="setBookmarkFilter('noTag')"
            />
          </div>
        </BCard>

        <div class="bookmark-results-column">
          <section v-if="!embedded" class="hero-stats-section" :aria-label="$t('bookmarkMg.statsLabel')">
            <div class="hero-stats">
              <BCard
                v-for="stat in stats"
                :key="stat.key"
                as="article"
                variant="raised"
                padding="10px 14px"
                class="stat-card"
                :class="`stat-card--${stat.key}`"
              >
                <div class="stat-label">{{ stat.label }}</div>
                <div class="stat-value">{{ stat.value }}</div>
                <div class="stat-desc">{{ stat.desc }}</div>
              </BCard>
            </div>
          </section>

          <BCard as="main" variant="panel" :padding="embedded ? '0' : '16px'" class="result-panel" :class="{ 'showing-table': viewMode === 'table' }" :aria-busy="loading || externalLoadingMore">
            <div class="result-toolbar">
              <div v-if="embedded" class="management-context" :inert="loading || undefined">
                <strong>{{ bookmark.resultScope?.tag?.name || t(bookmark.resultScope?.keyword ? 'bookmarkMg.matches' : 'home.allBookmarks') }}</strong>
                <span>{{ resultSubtitle }}</span>
                <BookmarkScopeControl v-if="bookmark.resultScope?.tag" :tag-id="bookmark.resultScope.tag.id" />
              </div>
              <div class="result-toolbar-left">
                <div class="view-toggle">
                  <BButton class="view-toggle-btn" :class="{ active: viewMode === 'card' }" @click="viewMode = 'card'">
                    <svg-icon :src="icon.filterPanel.list" size="14" />
                    <span>{{ $t('bookmarkMg.cardView') }}</span>
                  </BButton>
                  <BButton
                    class="view-toggle-btn"
                    :class="{ active: viewMode === 'table' }"
                    @click="viewMode = 'table'"
                  >
                    <svg-icon :src="icon.navigation.menu" size="14" />
                    <span>{{ $t('bookmarkMg.tableView') }}</span>
                  </BButton>
                </div>
                <BBatchToggle
                  v-if="bookmark.isMobile"
                  size="small"
                  :active="selectionMode"
                  @click="toggleSelectionMode"
                />
                <b-input v-if="!embedded"
                  v-model:value="tableSearchValue"
                  class="result-search"
                  :placeholder="$t('bookmarkMg.bookmarkSearch')"
                  clearable
                >
                  <template #prefix>
                    <svg-icon :src="icon.navigation.search" size="16" />
                  </template>
                </b-input>
                <BookmarkArchiveFilter v-if="!embedded" v-model="archiveFilter" />
              </div>
              <div v-if="!embedded" class="result-toolbar-right">
                <div class="result-subtitle">{{ resultSubtitle }}</div>
              </div>
            </div>

            <!-- 导入状态：与首次加载、列表和空状态互斥，避免多个动画叠加。 -->
            <div
              v-if="isImporting"
              class="result-status import-status"
              role="status"
              aria-live="polite"
              aria-busy="true"
            >
              <div class="result-status-icon result-status-icon--import">
                <SvgIcon :src="icon.bookmarkManage.importExport" color="currentColor" size="30" aria-hidden="true" />
              </div>
              <h3>{{ importStatusTitle }}</h3>
              <p>{{ importStatusDescription }}</p>
              <div class="import-progress-track" aria-hidden="true">
                <span class="import-progress-value" />
              </div>
              <div class="import-steps" aria-hidden="true">
                <div
                  v-for="(step, index) in importSteps"
                  :key="step"
                  class="import-step"
                  :class="{
                    'import-step--active': importStageIndex === index,
                    'import-step--done': importStageIndex > index,
                  }"
                >
                  <span class="import-step-dot">{{ index + 1 }}</span>
                  <span>{{ step }}</span>
                </div>
              </div>
            </div>

            <!-- 首次请求只展示结构骨架，不提前渲染空状态。 -->
            <div
              v-else-if="initialLoading"
              v-show="loadingHint"
              class="bookmark-skeleton"
              :aria-label="loadingHint"
              aria-busy="true"
            >
              <div v-if="viewMode === 'card'" class="bookmark-grid bookmark-skeleton-grid">
                <BCard
                  v-for="index in 6"
                  :key="`bookmark-card-skeleton-${index}`"
                  variant="card"
                  padding="14px"
                  class="bookmark-card bookmark-skeleton-card"
                >
                  <div class="skeleton-head">
                    <span class="skeleton-block skeleton-avatar"></span>
                    <span class="skeleton-lines">
                      <span class="skeleton-block skeleton-line skeleton-line--title"></span>
                      <span class="skeleton-block skeleton-line skeleton-line--url"></span>
                    </span>
                  </div>
                  <span class="skeleton-block skeleton-line skeleton-line--body"></span>
                  <div class="skeleton-chip-row">
                    <span class="skeleton-block skeleton-chip"></span>
                    <span class="skeleton-block skeleton-chip skeleton-chip--short"></span>
                  </div>
                </BCard>
              </div>
              <div v-else class="table-skeleton">
                <div v-for="index in 7" :key="`bookmark-row-skeleton-${index}`" class="table-skeleton-row">
                  <span class="skeleton-block table-skeleton-cell table-skeleton-cell--name"></span>
                  <span class="skeleton-block table-skeleton-cell"></span>
                  <span class="skeleton-block table-skeleton-cell table-skeleton-cell--tag"></span>
                  <span class="skeleton-block table-skeleton-cell table-skeleton-cell--action"></span>
                </div>
              </div>
            </div>

            <div v-else-if="showLoadError" class="result-status" role="alert">
              <div class="result-status-icon result-status-icon--error">
                <SvgIcon :src="icon.message.warning" color="currentColor" size="30" aria-hidden="true" />
              </div>
              <h3>{{ $t('bookmarkMg.loadErrorTitle') }}</h3>
              <p>{{ $t('bookmarkMg.loadErrorDesc') }}</p>
              <div class="result-status-actions">
                <BButton type="primary" @click="retryInitialLoad">{{ $t('bookmarkMg.retryLoad') }}</BButton>
              </div>
            </div>

            <!-- 卡片视图 -->
            <BookmarkVirtualGrid
              v-else-if="viewMode === 'card' && filteredBookmarks.length"
              :items="filteredBookmarks"
              :loading="loading || externalLoadingMore"
              :inert="externalLoading || undefined"
              :has-more="embedded && externalHasMore && !externalLoadMoreError"
              :paused="embedded && !managementMode"
              :loading-text="loadingHint"
              @load-more="emit('load-more')"
            >
              <template #default="{ item: bookmarkItem }">
                <BCard
                  v-range-select="{ controller: rangeSelection, key: String(bookmarkItem.id) }"
                  :key="bookmarkItem.id"
                  as="article"
                  variant="card"
                  padding="14px"
                  class="bookmark-card"
                  :class="{
                    'is-selected': selectedRows.includes(bookmarkItem.id),
                    'is-selection-mode': selectionMode,
                  }"
                  @click="handleBookmarkCardClick(bookmarkItem.id)"
                >
                  <BCheckbox
                    controlled
                    v-if="selectionMode"
                    class="bookmark-selection-checkbox"
                    :checked="selectedRows.includes(bookmarkItem.id)"
                    :disabled="selection.busy.value || loading"
                    :aria-label="bookmarkItem.name"
                    @click.stop
                    @keydown.stop
                    @change="toggleBookmarkSelection(bookmarkItem.id)"
                  />
                  <div class="bookmark-card__head">
                    <div class="bookmark-identity">
                      <BookmarkFavicon
                        :bookmark-id="bookmarkItem.id"
                        :src="bookmarkItem.iconUrl"
                        :size="22"
                        :tile-size="34"
                      />
                      <div class="bookmark-meta">
                        <div class="bookmark-name">{{ bookmarkItem.name }}</div>
                        <div class="bookmark-url" :title="bookmarkItem.url">
                          <a
                            data-range-select
                            :href="withProtocol(bookmarkItem.url)"
                            target="_blank"
                            rel="noopener noreferrer"
                            @click.stop="handleBookmarkUrlClick($event, bookmarkItem)"
                            @auxclick.middle.stop="handleBookmarkUrlClick($event, bookmarkItem)"
                            >{{ bookmarkItem.url }}</a
                          >
                        </div>
                      </div>
                    </div>
                  </div>

                  <div v-if="hasArchiveBadge(bookmarkItem)" class="bm-badges">
                    <BookmarkCapabilityBadge
                      :bookmark="bookmarkItem"
                      @click="handleBookmarkSnapshotClick(bookmarkItem)"
                      v-click-log="OPERATION_LOG_MAP.bookmarkMg.viewSnapshot"
                    />
                  </div>

                  <div v-if="bookmarkItem.description" class="bookmark-desc">
                    {{ bookmarkItem.description }}
                  </div>

                  <div class="section-block" :aria-label="$t('bookmarkMg.relatedTag')">
                    <div v-if="bookmarkItem.tagList?.length" class="chip-list">
                      <ResourceTagChip
                        v-for="t in bookmarkItem.tagList"
                        :key="t.id"
                        :tag="bookmark.tagsById.get(String(t.id)) || t"
                        interactive
                        max-width="var(--ui-layout-120, 120px)"
                        @click.stop="handleBookmarkTagClick(bookmarkItem.id, t.id)"
                      />
                    </div>
                    <div v-else class="empty-inline">{{ $t('bookmarkMg.noTags') }}</div>
                  </div>

                  <div v-if="!selectionMode" class="bookmark-card__footer bookmark-actions" @click.stop>
                    <BButton
                      class="bookmark-ai-action"
                      :aria-label="$t('bookmarkMg.aiUseBookmark')"
                      :title="$t('bookmarkMg.aiUseBookmark')"
                      @click="openBookmarksInAi([bookmarkItem])"
                    >
                      <SvgIcon :src="icon.ai.ask" color="currentColor" size="16" aria-hidden="true" />
                      <span>{{ $t('bookmarkMg.aiUseBookmark') }}</span>
                    </BButton>
                    <BActionButton
                      action="edit"
                      :label="$t('common.edit')"
                      :tooltip="$t('common.edit')"
                      @click="edit(bookmarkItem.id)"
                    />
                    <BActionButton
                      action="delete"
                      :label="$t('common.delete')"
                      :tooltip="$t('common.delete')"
                      @click="handleDeleteTag(bookmarkItem)"
                    />
                  </div>
                </BCard>
              </template>
            </BookmarkVirtualGrid>

            <!-- 表格视图 -->
            <BTable
              :range-selection="rangeSelection"
              @row-order-change="tableRangeKeys = $event"
              v-else-if="viewMode === 'table' && filteredBookmarks.length"
              :data="filteredBookmarks"
              virtual
              :loading="loading || externalLoadingMore"
              :inert="externalLoading || undefined"
              :show-loading-indicator="!!loadingHint"
              :loading-text="loadingHint"
              :has-more="embedded && managementMode && externalHasMore && !externalLoadMoreError"
              @load-more="emit('load-more')"
              :columns="tagColumns"
              class="bookmark-table-view"
              :selectable="selectionMode"
              :selectedRows="selectedRows"
              preserve-selection
              :selection-disabled="selection.busy.value"
              :rowKey="'id'"
              :row-clickable="selectionMode"
              @selectionChange="handleSelectionChange"
              @rowClick="(record) => toggleBookmarkSelection((record as BookmarkInterface).id)"
            >
              <template #bodyCell="{ column, text, record }">
                <template v-if="column.key === 'name'">
                  <div class="table-bookmark" :title="text">
                    <BookmarkFavicon
                      :bookmark-id="(record as BookmarkInterface).id"
                      :src="(record as BookmarkInterface).iconUrl"
                      :size="20"
                      :tile-size="28"
                    />
                    <span class="table-title">{{ text }}</span>
                    <SvgIcon v-if="(record as BookmarkInterface).isTop" :src="icon.contextMenu.pin" size="14" :aria-label="t('bookmarkMg.pinned')" />
                  </div>
                </template>
                <template v-else-if="column.key === 'archive'">
                  <BookmarkCapabilityBadge
                    v-if="hasArchiveBadge(record as BookmarkInterface)"
                    :bookmark="record as BookmarkInterface"
                    @click="handleBookmarkSnapshotClick(record as BookmarkInterface)"
                    v-click-log="OPERATION_LOG_MAP.bookmarkMg.viewSnapshot"
                  />
                  <span v-else class="result-subtitle">{{ t('bookmarkMg.archiveFilter.missing') }}</span>
                </template>
                <template v-else-if="column.key === 'tagList'">
                  <div class="flex-align-center-gap">
                    <ResourceTagChip
                      v-for="t in (record as BookmarkInterface).tagList"
                      :key="t.id"
                      :tag="bookmark.tagsById.get(String(t.id)) || t"
                      interactive
                      max-width="var(--ui-layout-120, 120px)"
                      @click.stop="handleBookmarkTagClick((record as BookmarkInterface).id, t.id)"
                    />
                  </div>
                </template>
                <template v-else-if="column.key === 'url'">
                  <div class="table-domain">
                    <a
                      :title="text"
                      :href="withProtocol(text)"
                      target="_blank"
                      rel="noopener noreferrer"
                      @click.stop="handleBookmarkUrlClick($event, record as BookmarkInterface)"
                      @auxclick.middle.stop="handleBookmarkUrlClick($event, record as BookmarkInterface)"
                      >{{ getBookmarkDisplayDomain(text) || text }}</a
                    >
                  </div>
                </template>
                <template v-else-if="column.key === 'operation'">
                  <BActionMenu
                    v-if="!selectionMode"
                    :items="rowActions(record as BookmarkInterface)"
                    :triggers="['click']" placement="bottom-right"
                    @select="handleRowAction($event, record as BookmarkInterface)"
                  >
                    <BButton type="ghost" icon-only size="small" :aria-label="t('bookmarkMg.cardActions')">
                      <SvgIcon :src="icon.common.more" size="16" />
                    </BButton>
                  </BActionMenu>
                </template>
              </template>
            </BTable>

            <!-- 已完成请求后的静态空状态。 -->
            <div v-else class="result-status empty-state">
              <div class="result-status-icon">
                <SvgIcon
                  :src="hasActiveFilters ? icon.navigation.search : icon.resource.bookmark"
                  color="currentColor"
                  size="30"
                  aria-hidden="true"
                />
              </div>
              <h3>
                {{ hasActiveFilters ? $t('bookmarkMg.emptyResultsTitle') : $t('bookmarkMg.emptyLibraryTitle') }}
              </h3>
              <p>
                {{ hasActiveFilters ? $t('bookmarkMg.emptyResultsDesc') : $t('bookmarkMg.emptyLibraryDesc') }}
              </p>
              <div class="result-status-actions">
                <BButton v-if="hasActiveFilters" type="primary" @click="clearFilters()">
                  {{ $t('bookmarkMg.clearFilters') }}
                </BButton>
                <template v-else>
                  <BButton type="primary" @click="showImportExportModal">
                    <SvgIcon
                      :src="icon.bookmarkManage.importExport"
                      color="currentColor"
                      size="16"
                      aria-hidden="true"
                    />
                    {{ $t('bookmarkMg.importBookmarks') }}
                  </BButton>
                  <BButton @click="router.push({ path: `/manage/editBookmark/add` })">
                    <SvgIcon :src="icon.common.add" color="currentColor" size="16" aria-hidden="true" />
                    {{ $t('navigation.newBookmark') }}
                  </BButton>
                </template>
              </div>
            </div>
            <div
              v-if="embedded && filteredBookmarks.length && externalLoadMoreError"
              class="bookmark-manage-load-more"
              aria-live="polite"
            >
              <BButton size="small" @click="emit('load-more')">{{ $t('bookmarkMg.retryLoad') }}</BButton>
            </div>
          </BCard>
        </div>
      </section>

      <div class="hidden-upload">
        <BUpload ref="importFileInput" accept=".xlsx" :multiple="false" raw-file @change="handleExcelFiles" />
        <BUpload ref="importHTMLFileInput" accept=".html,.htm" :multiple="false" raw-file @change="handleHtmlFiles" />
      </div>

      <ActionCardModal
        v-if="importExportModalVisible"
        v-model:visible="importExportModalVisible"
        :title="$t('bookmarkMg.importExport')"
        :sections="importExportSections"
        :note="$t('bookmarkMg.exportNote')"
      />
      <BookmarkImportPreview
        v-if="htmlPreviewOpen"
        v-model:visible="htmlPreviewOpen"
        :filename="htmlPreviewFile?.name || ''"
        :preview="htmlPreview"
        :loading="htmlPreviewLoading"
        :importing="isImporting"
        :error="htmlPreviewError"
        @replace="importHTMLFileInput?.open()"
        @confirm="confirmHTMLImport"
      />
      <LinkHealthModal v-model:visible="healthVisible" />
      <BookmarkSnapshotModal v-model:visible="snapVisible" :bookmark-id="snapBookmarkId" />
      <BookmarkAiDialog v-model:visible="bookmarkAiVisible" :bookmarks="bookmarkAiItems" />
      <ResourceBatchActionBar
        :range-selection="rangeSelection"
        selection-module="bookmarks"
        :selection-visible-count="selection.visibleSelected.value"
        :open="selectionMode && (!embedded || managementMode)"
        :summary="batchActionSummary"
        :aria-label="$t('resourceOutcome.batch.ariaLabel')"
        :clear-label="$t('resourceOutcome.batch.clear')"
        :show-clear="selectedRows.length > 0"
        :primary-label="$t('resourceOutcome.primaryAction')"
        :more-label="$t('common.more')"
        :primary-disabled="!selectedRows.length"
        :primary-disabled-reason="!selectedRows.length ? $t('resourceOutcome.batch.selectFirst') : ''"
        @clear="clearBookmarkSelection"
        @primary="openSelectedOutcomeDrawer"
      >
        <template #leading>
          <span class="batch-action-select-all" @click.stop>
            <BCheckbox
              controlled
              :checked="allVisibleBookmarksSelected"
              :indeterminate="someVisibleBookmarksSelected"
              :disabled="!selectableBookmarkIds.length || selection.busy.value || loading"
              :aria-label="
                $t(allVisibleBookmarksSelected ? 'bookmarkMg.batchDeselectAll' : 'bookmarkMg.batchSelectAll')
              "
              @change="toggleSelectAllVisibleBookmarks"
            />
          </span>
        </template>
        <template #actions>
          <BButton :disabled="!selectedRows.length || selection.busy.value" @click="selection.openTags('add')">
            <SvgIcon :src="icon.resource.tag" size="16" aria-hidden="true" />
            {{ $t('resourceCenter.batch.manageTags') }}
          </BButton>
          <BButton
            :disabled="!selectedRows.length || selection.busy.value || archiveBatch?.busy"
            @click="archiveBatch?.start()"
          >
            <SvgIcon :src="icon.bookmarkManage.snapshot" size="16" aria-hidden="true" />
            {{ $t('bookmarkMg.backfill.title') }}
          </BButton>
          <BPopover v-model:open="aiOrganizeGuideOpen" trigger="manual" placement="bottom-right">
            <BButton
              :class="{ 'is-feature-guide': aiOrganizeGuideOpen }"
              :disabled="!selectedRows.length"
              @click="openSelectedAiOrganize"
            >
              <SvgIcon :src="icon.ai.organize" size="16" aria-hidden="true" />
              {{ $t('bookmarkMg.aiOrganizeBtn') }}
            </BButton>
            <template #content>
              <div class="feature-guide-bubble" role="status">
                <p>{{ $t('featureShortcut.items.aiOrganize.hint') }}</p>
                <BButton type="primary" size="small" @click="closeAiOrganizeGuide">
                  {{ $t('featureShortcut.guideDismiss') }}
                </BButton>
              </div>
            </template>
          </BPopover>
          <BButton class="batch-action-delete" :disabled="!selectedRows.length" @click="handleBatchDelete">
            <SvgIcon :src="icon.table_delete" size="16" aria-hidden="true" />
            {{ $t('bookmarkMg.batchDelete') }}
          </BButton>
        </template>
      </ResourceBatchActionBar>
      <ResourceOutcomeDrawer
        v-model:open="outcomeDrawerOpen"
        :resources="outcomeResources"
        :quick-actions="bookmarkOutcomeQuickActions"
        surface="bookmark_manage"
      />
    </div>
  </ResourcePageShell>
</template>

<script lang="ts" setup>
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import { bookmarkImportReceipt } from '@/utils/actionReceipts';
  import DirectoryRows from '@/components/workspace/DirectoryRows.vue';
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import { vRangeSelect } from '@/directives/rangeSelection';
  import { useResourceSelection } from '@/composables/useResourceSelection';
  import { recordDeskVisit } from '@/utils/deskHistory';
  import { bookmarkStore, useUserStore } from '@/store';
  import { computed, defineAsyncComponent, nextTick, ref, onMounted, onUnmounted, watch } from 'vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { apiBasePost, apiQueryPost } from '@/http/request.ts';
  import { batchDeleteSearchResources, clearGlobalSearchCache } from '@/api/search.ts';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import { getBookmarkDisplayDomain } from '@/utils/bookmarkUrlDisplay';
  import router from '@/router';
  import { useRoute } from 'vue-router';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import BookmarkDirectoryPanel from '@/components/home/BookmarkDirectoryPanel.vue';
  import BookmarkScopeControl from '@/components/home/BookmarkScopeControl.vue';
  import icon from '@/config/icon.ts';
  import LinkHealthModal from '@/components/manage/bookmarkMg/LinkHealthModal.vue';
  import BookmarkSnapshotModal from '@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue';
  import BookmarkArchiveBatch from './BookmarkArchiveBatch.vue';
  import BookmarkArchiveFilter from './BookmarkArchiveFilter.vue';
  import { bookmarkTagDescendants, bookmarkTagTree } from '@/utils/bookmarkTagTree';
  import { type ArchiveFilter, archiveLabelKey, parseArchiveFilter, matchesArchiveFilter, hasArchiveBadge, useBookmarkArchives } from '@/composables/useBookmarkArchives';
  import BookmarkCapabilityBadge from '@/components/manage/bookmarkMg/BookmarkCapabilityBadge.vue';
  import BookmarkVirtualGrid from './BookmarkVirtualGrid.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import BActionButton from '@/components/base/BasicComponents/BActionButton.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type {
    BActionMenuItem,
    BActionMenuSource,
    BActionMenuTrigger,
  } from '@/components/base/BasicComponents/actionMenu';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';
  import { BookmarkInterface } from '@/config/bookmarkCfg.ts';
  import { recordOperation } from '@/api/commonApi.ts';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { useBookmarkManage } from '@/composables/useBookmarkManage.ts';
  import { refreshAfterBookmarkImport, useBookmarkIconBatchTracking } from '@/composables/useBookmarkIconBatch';
  import { exportExcelFile, readFirstExcelSheet } from '@/utils/excel';
  import { parseBookmarkExcelRows } from '@/utils/bookmarkExcelImport';
  import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
  import { resolveBookmarkUrlInput } from '@lightnote/shared';
  import { buildNetscapeBookmarkHtml, groupBookmarksForHtml } from '@/utils/bookmarkHtml';
  import BookmarkImportPreview, { type BookmarkImportDirectoryPreview } from './BookmarkImportPreview.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import { useTagDirectoryTree } from '@/composables/useTagDirectoryTree';
  import TagDirectoryBranch from '@/components/tagSpace/TagDirectoryBranch.vue';
  import TagDirectoryRow from '@/components/tagSpace/TagDirectoryRow.vue';
  import BookmarkAiDialog from '@/components/manage/bookmarkMg/BookmarkAiDialog.vue';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import { useFeatureIntent } from '@/composables/useFeatureShortcuts';
  import ResourceOutcomeDrawer, {
    type ResourceOutcomeQuickAction,
    type ResourceOutcomeResource,
  } from '@/components/resourceActions/ResourceOutcomeDrawer.vue';

  const ActionCardModal = defineAsyncComponent(() => import('@/components/base/ActionCardModal.vue'));

  const props = withDefaults(
    defineProps<{
      embedded?: boolean;
      externalBookmarks?: BookmarkInterface[];
      externalTotal?: number;
      externalLoading?: boolean;
      externalLoadingMore?: boolean;
      externalHasMore?: boolean;
      externalLoadError?: boolean;
      externalLoadMoreError?: boolean;
      managementMode?: boolean;
      reloadBookmarks?: (options?: { refreshIcons?: boolean }) => Promise<unknown>;
    }>(),
    {
      embedded: false,
      externalBookmarks: () => [],
      externalTotal: 0,
      externalLoading: false,
      externalLoadingMore: false,
      externalHasMore: false,
      externalLoadError: false,
      externalLoadMoreError: false,
      managementMode: false,
      reloadBookmarks: undefined,
    },
  );
  const emit = defineEmits<{
    'clear-filters': [];
    'load-more': [];
    'refresh-archives': [];
  }>();
  const embedded = computed(() => props.embedded);
  const managementMode = computed(() => props.managementMode);

  const user = useUserStore();
  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const route = useRoute();
  const internalManage = useBookmarkManage();
  const operationLoading = ref(false);
  const tableData = computed(() => (props.embedded ? props.externalBookmarks : internalManage.bookmarks.value));
  const archiveBatch = ref<InstanceType<typeof BookmarkArchiveBatch>>();
  const archiveFilter = defineModel<ArchiveFilter>('archiveFilter', { default: 'all' });
  if (!props.embedded) archiveFilter.value = parseArchiveFilter(route.query.archive);
  const refreshArchiveList = () => {
    if (props.embedded) emit('refresh-archives');
    else void internalManage.reloadBookmarks({ refreshIcons: false });
  };
  if (!props.embedded) useBookmarkArchives(tableData);
  const loading = computed({
    get: () => (props.embedded ? props.externalLoading || operationLoading.value : internalManage.loading.value),
    set: (value: boolean) => {
      if (props.embedded) operationLoading.value = value;
      else internalManage.loading.value = value;
    },
  });
  const loadingHint = useLoadingHint(
    () => (loading.value || props.externalLoadingMore) && !(props.embedded && bookmark.bookmarkSearchPending),
  );
  const initialLoading = computed(() =>
    props.embedded
      ? props.externalLoading && props.externalBookmarks.length === 0
      : internalManage.initialLoading.value,
  );
  const loadError = computed(() => (props.embedded ? props.externalLoadError : internalManage.loadError.value));
  async function init(options: { refreshIcons?: boolean } = {}) {
    if (props.embedded) return props.reloadBookmarks?.(options) ?? true;
    return internalManage.reloadBookmarks(options);
  }
  const iconBatchStorageKey = computed(() => `icon-batch-pending:${String(user?.id || 'anonymous')}`);
  const iconBatchTracker = useBookmarkIconBatchTracking({
    bookmarks: tableData,
    reloadBookmarks: init,
    storageKey: iconBatchStorageKey,
    requestStatus: (batchId, cursor) =>
      apiBasePost('/api/bookmark/getIconBatchStatus', { batchId, cursor }, { silent: true }),
    requestRetry: (batchId) =>
      apiBasePost('/api/bookmark/retryIconBatchFailures', { batchId, includeNotFound: true }, { silent: true }),
    notifyFallback: () => message.warning(t('bookmarkMg.iconBatch.fallback')),
    notifyRetryQueued: (count) => message.success(t('bookmarkMg.iconBatch.retryQueued', { count })),
    notifyRetryFailed: () => message.error(t('bookmarkMg.iconBatch.retryFailed')),
  });
  const iconBatchState = iconBatchTracker.state;
  const startIconBatchTracking = iconBatchTracker.start;
  const dismissIconBatch = iconBatchTracker.dismiss;
  const retryIconBatch = iconBatchTracker.retryFailures;
  const iconBatchProgressPercent = computed(() => {
    const total = Number(iconBatchState.value?.total || 0);
    if (total <= 0) return 0;
    return Math.min(100, Math.round((Number(iconBatchState.value?.completed || 0) / total) * 100));
  });
  const iconBatchIsActive = computed(
    () => Number(iconBatchState.value?.queued || 0) + Number(iconBatchState.value?.processing || 0) > 0,
  );
  const iconBatchIsRetryWaiting = computed(
    () => !iconBatchIsActive.value && Number(iconBatchState.value?.retryWaiting || 0) > 0,
  );
  const iconBatchProgressWidth = computed(() =>
    iconBatchIsActive.value ? Math.max(3, iconBatchProgressPercent.value) : iconBatchProgressPercent.value,
  );
  const selectionVisible = ref<any[]>([]);
  const selection = useResourceSelection('bookmarks', selectionVisible, 'bookmark', loading, () =>
    props.embedded && !props.managementMode ? true : init({ refreshIcons: false }),
  );
  const selectedRows = selection.ids;
  const bookmarkAiVisible = ref(false);
  const bookmarkAiItems = ref<BookmarkInterface[]>([]);
  const outcomeDrawerOpen = ref(false);
  const outcomeResources = ref<ResourceOutcomeResource[]>([]);
  const importExportModalVisible = ref(false);
  let exportSnapshot: Awaited<ReturnType<typeof selection.prepare>> = null;
  watch(importExportModalVisible, (open) => {
    if (!open && exportSnapshot) {
      selection.finish(exportSnapshot);
      exportSnapshot = null;
    }
  });
  const healthVisible = ref(false);
  watch(outcomeDrawerOpen, (outcome) => {
    if (!outcome) selection.finish();
  });
  watch(selection.active, (active) => {
    if (!active) {
      outcomeDrawerOpen.value = false;
      importExportModalVisible.value = false;
    }
  });
  // 列表角标点击 → 弹出网页正文存档 / AI 摘要(与编辑页快照同一弹框)
  const snapVisible = ref(false);
  const snapBookmarkId = ref('');
  const openSnap = (id: string) => {
    snapBookmarkId.value = id;
    snapVisible.value = true;
  };
  function routeSnapshotId() {
    const value = route.query.snapshot;
    return Array.isArray(value) ? String(value[0] || '') : String(value || '');
  }
  watch(
    () => route.query.snapshot,
    () => {
      if (!props.embedded) return;
      const bookmarkId = routeSnapshotId();
      snapBookmarkId.value = bookmarkId;
      snapVisible.value = Boolean(bookmarkId);
    },
    { immediate: true },
  );
  watch(snapVisible, (visible) => {
    if (visible || !props.embedded || !routeSnapshotId()) return;
    const query = { ...route.query };
    delete query.snapshot;
    void router.replace({ name: route.name || 'home', params: route.params, query });
  });
  const viewMode = ref<'card' | 'table'>(props.embedded ? 'table' : 'card');
  const selectionMode = computed({
    get: () => selection.mode.value,
    set: (value) => {
      selection.mode.value = value;
    },
  });
  const tableSearchValue = ref(props.embedded ? '' : String(route.query.q || ''));
  type ImportStage = 'idle' | 'reading' | 'importing' | 'refreshing';
  const importStage = ref<ImportStage>('idle');
  const importFileName = ref('');
  const isImporting = computed(() => importStage.value !== 'idle');
  const importStageIndex = computed(() => ['reading', 'importing', 'refreshing'].indexOf(importStage.value));
  const importSteps = computed(() => [
    t('bookmarkMg.importState.steps.reading'),
    t('bookmarkMg.importState.steps.importing'),
    t('bookmarkMg.importState.steps.refreshing'),
  ]);
  const importStatusTitle = computed(() => {
    const stage = importStage.value === 'idle' ? 'importing' : importStage.value;
    return t(`bookmarkMg.importState.${stage}.title`);
  });
  const importStatusDescription = computed(() => {
    const stage = importStage.value === 'idle' ? 'importing' : importStage.value;
    return t(`bookmarkMg.importState.${stage}.desc`, {
      file: importFileName.value || t('bookmarkMg.importState.unknownFile'),
    });
  });

  type FilterValue = 'all' | string;
  const activeFilter = ref<FilterValue>(props.embedded ? 'all' : String(route.query.tag || 'all'));
  const tagMenuTriggers: BActionMenuTrigger[] = ['hover', 'contextmenu'];
  defineExpose({ showImportExportModal: () => showImportExportModal(), checkHealth: () => { healthVisible.value = true; } });

  const handleSelectionChange = (selected: string[]) => {
    selectedRows.value = selected;
  };

  function toggleSelectionMode() {
    if (selectionMode.value) {
      clearBookmarkSelection();
      outcomeDrawerOpen.value = false;
    }
    selectionMode.value = !selectionMode.value;
  }

  // 功能直达「智能打标签」：进入多选并用气泡指出批量操作里的按钮；勾选内容或退出多选后自动收起。
  const AI_ORGANIZE_GUIDE_MS = 8000;
  const aiOrganizeGuideOpen = ref(false);
  let aiOrganizeGuideTimer = 0;
  function closeAiOrganizeGuide() {
    aiOrganizeGuideOpen.value = false;
    window.clearTimeout(aiOrganizeGuideTimer);
  }
  async function startAiOrganizeGuide() {
    if (!selectionMode.value) toggleSelectionMode();
    await nextTick();
    aiOrganizeGuideOpen.value = true;
    window.clearTimeout(aiOrganizeGuideTimer);
    aiOrganizeGuideTimer = window.setTimeout(closeAiOrganizeGuide, AI_ORGANIZE_GUIDE_MS);
  }
  watch(
    () => selectedRows.value.length > 0 || !selectionMode.value,
    (done) => {
      if (done) closeAiOrganizeGuide();
    },
  );
  onUnmounted(closeAiOrganizeGuide);
  // 首页内嵌的书签表不接功能直达，避免跳转前被即将卸载的实例抢先接住。
  if (!props.embedded) {
    useFeatureIntent('bookmark-import', () => showImportExportModal());
    useFeatureIntent('ai-organize', () => startAiOrganizeGuide());
  }

  function toggleBookmarkSelection(id: string) {
    const selected = new Set(selectedRows.value);
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    selectedRows.value = Array.from(selected);
  }

  function handleBookmarkCardClick(id: string) {
    if (!selectionMode.value) return;
    toggleBookmarkSelection(id);
  }

  function handleBookmarkUrlClick(event: MouseEvent, item: BookmarkInterface) {
    if (selectionMode.value) {
      event.preventDefault();
      if (event.button !== 1) toggleBookmarkSelection(item.id);
      return;
    }
    if (withProtocol(item.url)) {
      recordDeskVisit(user, 'bookmark', item.id);
      return;
    }
    event.preventDefault();
    message.warning(t('bookmarkUrl.invalid'));
  }

  function handleBookmarkSnapshotClick(item: BookmarkInterface) {
    if (selectionMode.value) {
      toggleBookmarkSelection(item.id);
      return;
    }
    openSnap(item.id);
  }

  function handleBookmarkTagClick(bookmarkId: string, tagId: string) {
    if (selectionMode.value) {
      toggleBookmarkSelection(bookmarkId);
      return;
    }
    void router.push(`/tag/${tagId}`);
  }

  function openBookmarksInAi(items: BookmarkInterface[]) {
    const available = items.filter((item) => String(item?.id || '').trim());
    if (!available.length) return;
    bookmarkAiItems.value = available.slice(0, 1);
    bookmarkAiVisible.value = true;
  }

  async function openSelectedAiOrganize() {
    await selection.openOrganize();
  }
  const showImportExportModal = async () => {
    if (isImporting.value) {
      message.info(t('bookmarkMg.importInProgress'));
      return;
    }
    if (selectedRows.value.length) {
      const operation = await selection.prepare();
      if (!operation || !selection.current(operation)) return;
      exportSnapshot = operation;
    }
    importExportModalVisible.value = true;
  };

  // ── 筛选逻辑 ──
  const allTags = computed(() => {
    if (props.embedded) return [];
    const tags = new Map(bookmark.tagList.map(tag => [String(tag.id), {
      id: String(tag.id), name: tag.name, shortName: tag.shortName,
      parentId: tag.parentId, iconUrl: tag.iconUrl, count: 0,
    }]));
    for (const item of tableData.value) {
      for (const tag of item.tagList || []) {
        const id = String(tag.id);
        let entry = tags.get(id);
        if (!entry) {
          entry = { id, name: tag.name, shortName: tag.shortName, parentId: tag.parentId, iconUrl: tag.iconUrl, count: 0 };
          tags.set(id, entry);
        }
        entry.iconUrl ||= tag.iconUrl;
        entry.count++;
      }
    }
    return [...tags.values()];
  });
  const { visibleTree: directoryTree, hasHierarchy, expanded, toggleBranch, activateTag } = useTagDirectoryTree({
    tags: () => allTags.value,
    keyword: () => '',
    activeId: () => activeFilter.value,
    include: tag => tag.count > 0,
  });
  const untaggedBookmarkCount = computed(() => tableData.value.filter((item) => !item.tagList?.length).length);

  const filteredByKeyword = computed(() => {
    if (props.embedded) return tableData.value;
    const keyword = tableSearchValue.value.trim().toLowerCase();
    if (!keyword) return tableData.value;
    return tableData.value.filter((item) =>
      [item.name, item.description, ...(item.tagList || []).map(tag => tag.name)]
        .some(field => field?.toLowerCase().includes(keyword)),
    );
  });

  const filteredBookmarks = computed(() => {
    if (props.embedded) return filteredByKeyword.value;
    const data = filteredByKeyword.value.filter(row => matchesArchiveFilter(row, archiveFilter.value));
    if (activeFilter.value === 'all') return data;
    if (activeFilter.value === 'noTag') return data.filter((item) => !item.tagList?.length);
    const tags = user.preferences.bookmarkIncludeDescendants
      ? bookmarkTagDescendants(bookmarkTagTree(bookmark.tagList).children, activeFilter.value)
      : new Set([activeFilter.value]);
    return data.filter((item) => item.tagList?.some(tag => tags.has(tag.id)));
  });
  const hasActiveFilters = computed(() =>
    archiveFilter.value !== 'all' ||
    (props.embedded ? bookmark.type !== 'all' : Boolean(tableSearchValue.value.trim()) || activeFilter.value !== 'all'),
  );
  const showLoadError = computed(() => loadError.value && tableData.value.length === 0);

  function clearFilters() {
    if (props.embedded) return emit('clear-filters');
    archiveFilter.value = 'all';
    tableSearchValue.value = '';
    activeFilter.value = 'all';
  }

  function setBookmarkFilter(filter: FilterValue) {
    activeFilter.value = filter;
  }

  function bookmarkTagActionItems(): BActionMenuItem[] {
    return [
      {
        key: 'filter',
        label: t('bookmarkMg.filterThisTag'),
        icon: icon.filterPanel.check,
      },
      {
        key: 'open',
        label: t('tagSpace.openTagSpace'),
        icon: icon.resource.tag,
      },
      { key: 'bookmark-tag-directory-divider', divider: true },
      {
        key: 'addBookmark',
        label: t('tagSpace.addBookmarkToTag'),
        icon: icon.manage_categoryBtn_bookmark,
        disabled: user.adminContext?.mode === 'readonly',
      },
    ];
  }

  function handleBookmarkTagAction(action: string, target: { id: string; name: string }, _source: BActionMenuSource) {
    if (action === 'filter') setBookmarkFilter(target.id);
    if (action === 'open') router.push(`/tag/${target.id}`);
    if (action === 'addBookmark' && !blockGuestWrite('create-bookmark')) {
      router.push(`/manage/editBookmark/add/${target.id}`);
    }
  }

  async function retryInitialLoad() {
    try {
      await init();
    } catch {
      // 请求层负责统一提示，页面保留可重试错误状态。
    }
  }
  watch(
    filteredBookmarks,
    (list) => {
      selectionVisible.value = list;
    },
    { immediate: true, flush: 'sync' },
  );
  const tableRangeKeys = ref<string[]>([]);
  const rangeSelection = useRangeSelection({
    active: selection.mode,
    mobile: false,
    blocked: () => loading.value || selection.busy.value || selection.store.reviewOpen,
    groups: () => [
      {
        id: 'default',
        keys: viewMode.value === 'table' ? tableRangeKeys.value : filteredBookmarks.value.map((item) => String(item.id)),
      },
    ],
    scope: () => JSON.stringify([route.fullPath, viewMode.value, selection.store.session]),
    ...selection.rangeOptions(),
  });
  const selectableBookmarkIds = computed(() =>
    filteredBookmarks.value.map((item) => String(item.id || '')).filter((id) => Boolean(id)),
  );
  const selectedBookmarkItems = computed(() =>
    selection.items.value.map((item) => ({ ...item, name: item.name || item.title, url: item.url || '' })),
  );
  const allVisibleBookmarksSelected = computed(
    () =>
      selectableBookmarkIds.value.length > 0 &&
      selectableBookmarkIds.value.every((id) => selectedRows.value.includes(id)),
  );
  const someVisibleBookmarksSelected = computed(() => {
    if (allVisibleBookmarksSelected.value) return false;
    return selectableBookmarkIds.value.some((id) => selectedRows.value.includes(id));
  });
  const batchActionSummary = computed(() =>
    selectedRows.value.length
      ? t('bookmarkMg.batchSelected', { count: selectedRows.value.length })
      : t('resourceOutcome.batch.selectResources'),
  );
  const bookmarkOutcomeQuickActions = computed<ResourceOutcomeQuickAction[]>(() => [
    {
      id: 'summarize',
      label: t('ai.entry.summarizeSelected'),
      description: t('resourceOutcome.quickSummaryDescription'),
      skillId: 'search.summarize_selected',
      input: { instruction: t('ai.entry.summarizeSelectedInstruction') },
      minItems: 1,
      maxItems: 10,
      supportedTypes: ['bookmark'],
      requireReadable: true,
      icon: icon.ai.materials,
      generatedNoteTitle: t('bookmarkMg.aiGeneratedNoteTitle'),
    },
    {
      id: 'compare',
      label: t('ai.entry.compareSelected'),
      description: t('resourceOutcome.quickCompareDescription'),
      skillId: 'search.compare_selected',
      input: { instruction: t('bookmarkMg.aiCompareInstruction') },
      minItems: 2,
      maxItems: 10,
      supportedTypes: ['bookmark'],
      requireReadable: true,
      icon: icon.toolbox.comparison,
      generatedNoteTitle: t('bookmarkMg.aiGeneratedNoteTitle'),
    },
  ]);

  const stats = computed(() => {
    const uniqueTagIds = new Set<string>();
    tableData.value.forEach((item) => {
      item.tagList?.forEach((t) => uniqueTagIds.add(t.id));
    });
    const withTags = tableData.value.filter((item) => (item.tagList?.length || 0) > 0).length;
    const valueOrPlaceholder = (value: number) => (initialLoading.value ? '—' : value);
    return [
      {
        key: 'bookmark',
        label: t('bookmarkMg.statTotal'),
        value: valueOrPlaceholder(tableData.value.length),
        desc: t('bookmarkMg.statTotalDesc'),
      },
      {
        key: 'tag',
        label: t('bookmarkMg.statTagTotal'),
        value: valueOrPlaceholder(uniqueTagIds.size),
        desc: t('bookmarkMg.statTagTotalDesc'),
      },
      {
        key: 'note',
        label: t('bookmarkMg.statWithTag'),
        value: valueOrPlaceholder(withTags),
        desc: t('bookmarkMg.statWithTagDesc'),
      },
      {
        key: 'file',
        label: t('bookmarkMg.statNoTag'),
        value: valueOrPlaceholder(tableData.value.length - withTags),
        desc: t('bookmarkMg.statNoTagDesc'),
      },
    ];
  });

  const resultSubtitle = computed(() => {
    if (isImporting.value) return importStatusTitle.value;
    if (initialLoading.value) return loadingHint.value;
    if (props.embedded) {
      return t('bookmarkMg.resultSubtitlePaged', {
        loaded: tableData.value.length,
        total: props.externalTotal,
      });
    }
    const keyword = tableSearchValue.value.trim();
    if (keyword) {
      return t('bookmarkMg.resultSubtitleKeyword', { keyword, count: filteredBookmarks.value.length });
    }
    return t('bookmarkMg.resultSubtitle', { count: filteredBookmarks.value.length });
  });

  function toggleSelectAllVisibleBookmarks(checked = !allVisibleBookmarksSelected.value) {
    const selected = new Set(selectedRows.value);
    if (!checked) {
      selectableBookmarkIds.value.forEach((id) => selected.delete(id));
    } else {
      selectableBookmarkIds.value.forEach((id) => selected.add(id));
    }
    selectedRows.value = Array.from(selected);
  }

  function clearBookmarkSelection() {
    selectedRows.value = [];
  }

  async function openSelectedOutcomeDrawer() {
    const op = await selection.prepare();
    if (!op) return;
    if (!selectedBookmarkItems.value.length) {
      message.warning(t('resourceOutcome.batch.selectFirst'));
      return;
    }
    outcomeResources.value = op.items.map((item) => ({
      type: 'bookmark',
      id: String(item.id),
      title: String(item.name || item.title || t('bookmarkMg.untitled')),
      quickReadable: true,
    }));
    bookmarkAiVisible.value = false;
    outcomeDrawerOpen.value = true;
    recordOperation({
      module: '书签管理',
      operation: `用所选书签生成与处理【${outcomeResources.value.length}个】`,
    });
  }

  // ── 导入导出配置 ──
  const importExportSections = computed(() => [
    {
      key: 'export',
      title: t('bookmarkMg.exportSection'),
      actions: [
        {
          key: 'exportExcel',
          label: t('bookmarkMg.exportExcel'),
          description: t('bookmarkMg.exportExcelDesc'),
          onClick: exportBookmark,
        },
        {
          key: 'exportHTML',
          label: t('bookmarkMg.exportHTML'),
          description: t('bookmarkMg.exportHTMLDesc'),
          onClick: exportBookmarksHTML,
        },
      ],
    },
    {
      key: 'import',
      title: t('bookmarkMg.importSection'),
      actions: [
        {
          key: 'importExcel',
          label: t('bookmarkMg.importExcel'),
          description: t('bookmarkMg.importExcelDesc'),
          onClick: handleImport,
        },
        {
          key: 'importHTML',
          label: t('bookmarkMg.importHTML'),
          description: t('bookmarkMg.importHTMLDesc'),
          onClick: handleImportHTML,
        },
      ],
    },
  ]);

  // ── 表格列 ──
  type BookmarkColumn = {
    title: string;
    key: string;
    minWidth?: string;
    width?: string | number;
    ellipsis?: boolean;
  };
  function rowActions(item: BookmarkInterface): BActionMenuItem[] {
    return [
      { key: 'snapshot', label: t('bookmarkMg.' + archiveLabelKey(item)), icon: item.hasSummary ? icon.ai.summary : icon.bookmarkManage.snapshot },
      { key: 'edit', label: t('common.edit'), icon: icon.table_edit },
      { key: 'ask', label: t('bookmarkMg.aiUseBookmark'), icon: icon.ai.ask },
      { key: 'divider', divider: true },
      { key: 'delete', label: t('common.delete'), icon: icon.table_delete, danger: true },
    ];
  }
  function handleRowAction(key: string, item: BookmarkInterface) {
    if (key === 'snapshot') handleBookmarkSnapshotClick(item);
    if (key === 'edit') edit(item.id);
    if (key === 'ask') openBookmarksInAi([item]);
    if (key === 'delete') handleDeleteTag(item);
  }
  const tagColumns = computed<BookmarkColumn[]>(() => [
    { title: t('navigation.bookmark'), key: 'name', minWidth: 'var(--ui-layout-160, 160px)' },
    { title: t('bookmarkMg.domain'), key: 'url', minWidth: 'var(--ui-layout-140, 140px)', ellipsis: true },
    { title: t('bookmarkMg.associatedTags'), key: 'tagList', minWidth: 'var(--ui-layout-160, 160px)' },
    { title: t('bookmarkMg.snapshotTitle'), key: 'archive', minWidth: 'var(--ui-layout-140, 140px)' },
    ...(selectionMode.value ? [] : [{ title: t('bookmarkMg.actionColumn'), key: 'operation', width: 'var(--ui-layout-76, 76px)' }]),
  ]);

  const edit = (id: string) => {
    router.push({ path: `/manage/editBookmark/${id}` });
  };

  function handleDeleteTag(bookmarkItem: BookmarkInterface) {
    if (!props.embedded) {
      internalManage.confirmDeleteBookmark(bookmarkItem);
      return;
    }
    if (blockGuestWrite('delete-bookmark')) return;
    Alert.alert({
      title: t('common.defaultTitle'),
      content: t('bookmarkMg.deleteConfirm', { name: bookmarkItem.name }),
      async onOk() {
        const response = await apiBasePost('/api/bookmark/delBookmark', { id: bookmarkItem.id });
        if (response.status !== 200) return;
        recordOperation({ module: '书签管理', operation: `删除书签成功【${bookmarkItem.name}】` });
        message.success(t('common.deleteSuccess'));
        clearGlobalSearchCache();
        await init();
      },
    });
  }

  // ── 批量删除 ──
  const handleBatchDelete = async () => {
    if (blockGuestWrite('delete-bookmark')) return;
    if (selectedRows.value.length === 0) {
      message.warning(t('bookmarkMg.batchDeleteNoSelection'));
      return;
    }
    const op = await selection.prepare();
    if (!op) return;
    const selectedIds = op.items.map((item) => item.id);
    Alert.alert({
      title: t('bookmarkMg.batchDeleteConfirmTitle'),
      content: t('bookmarkMg.batchDeleteConfirmContent', { count: selectedIds.length }),
      onCancel: () => selection.finish(op),
      async onOk() {
        if (!selection.current(op)) return;
        loading.value = true;
        try {
          // 统一走集合型删除接口，避免选中上百条书签时瞬间创建上百个单删请求和事务。
          const res = await batchDeleteSearchResources(selectedIds.map((id) => ({ id, type: 'bookmark' })));
          if (Number(res?.status) !== 200) {
            message.error(res?.msg || t('bookmarkMg.batchDeleteFailed'));
            return;
          }

          if (!selection.current(op)) return;
          await selection.reconcile(op);
          if (!selection.current(op)) return;
          const successCount = Number(res?.data?.affectedItemCount || 0);
          const skippedCount = Number(res?.data?.invalidItemCount || 0);
          if (successCount === 0) {
            selection.store.receipt = { text: t('bookmarkMg.batchDeleteNoChanges'), tone: 'info' };
            return;
          }

          recordOperation({
            module: '书签管理',
            operation:
              skippedCount > 0
                ? `批量删除书签部分成功【${successCount}成功/${skippedCount}跳过】`
                : `批量删除书签成功【${successCount}个】`,
          });
          selection.store.receipt = {
            tone: skippedCount > 0 ? 'warning' : 'success',
            text: skippedCount > 0
              ? t('bookmarkMg.batchDeletePartial', { count: successCount, skipped: skippedCount })
              : t('bookmarkMg.batchDeleteSuccess', { count: successCount }),
          };

          clearGlobalSearchCache();
          await init();
        } catch {
          message.error(t('bookmarkMg.batchDeleteFailed'));
        } finally {
          selection.finish(op);
          loading.value = false;
        }
      },
    });
  };

  // ── 导入导出 ──
  async function resolveBookmarksToExport() {
    if (exportSnapshot) {
      if (!selection.current(exportSnapshot)) return [];
      return exportSnapshot.items.map((item) => ({ ...item, name: item.name || item.title, url: item.url || '' }));
    }
    if (!props.embedded) return filteredBookmarks.value;

    const filters: Record<string, unknown> = { type: bookmark.type, archive: archiveFilter.value };
    if (bookmark.type === 'normal') {
      filters.tagId = bookmark.tagData?.id;
      filters.includeDescendants = user.preferences.bookmarkIncludeDescendants === true;
    }
    if (bookmark.bookmarkSearch) filters.value = bookmark.bookmarkSearch;

    const all: BookmarkInterface[] = [];
    let currentPage = 1;
    let hasMore = true;
    while (hasMore) {
      const response = await apiQueryPost('/api/bookmark/getBookmarkList', {
        currentPage,
        pageSize: 80,
        filters,
      });
      if (Number(response?.status) !== 200) throw new Error(t('bookmarkMg.exportLoadFailed'));
      const items = Array.isArray(response.data?.items) ? response.data.items : [];
      all.push(...items);
      hasMore = Boolean(response.data?.hasMore) && items.length > 0;
      currentPage += 1;
    }
    return all;
  }

  async function exportBookmark() {
    loading.value = true;
    try {
      const bookmarksToExport = await resolveBookmarksToExport();
      if (bookmarksToExport.length === 0) {
        message.warning(t('bookmarkMg.exportEmpty'));
        return;
      }
      const exportData = bookmarksToExport.map((item: BookmarkInterface) => ({
        书签名: item.name,
        网址: item.url,
        描述: item?.description,
        标签: (item.tagList || [])
          .map((tag) => String(tag?.name || '').trim())
          .filter(Boolean)
          .join(' | '),
      }));
      const maxLen = [
        Math.max(...exportData.map((item) => item.书签名.length)),
        Math.max(...exportData.map((item) => item.网址.length)),
        Math.max(...exportData.map((item) => item.描述?.length || 0)),
        Math.max(...exportData.map((item) => item.标签.length)),
      ];
      await exportExcelFile(
        exportData,
        [
          { header: '书签名', key: '书签名', width: Math.max(maxLen[0], 12) },
          { header: '网址', key: '网址', width: Math.max(maxLen[1], 20) },
          { header: '描述', key: '描述', width: 50 },
          { header: '标签', key: '标签', width: Math.min(Math.max(maxLen[3], 12), 40) },
        ],
        '书签集合.xlsx',
      );
      importExportModalVisible.value = false;
      message.success('Excel导出成功');
      recordOperation({
        ...OPERATION_LOG_MAP.bookmarkMg.exportToExcel,
        operation: `导出 Excel 书签成功【${bookmarksToExport.length}个】`,
      });
    } catch (error: any) {
      message.error(`Excel导出失败：${error.message || '未知错误'}`);
    } finally {
      loading.value = false;
    }
  }

  async function exportBookmarksHTML() {
    loading.value = true;
    try {
      const bookmarksToExport = await resolveBookmarksToExport();
      if (bookmarksToExport.length === 0) {
        message.warning(t('bookmarkMg.exportEmpty'));
        return;
      }
      const grouped = groupBookmarksForHtml(bookmarksToExport, bookmark.tagList);
      const html = buildNetscapeBookmarkHtml(grouped.folders, { rootBookmarks: grouped.rootBookmarks });
      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'bookmarks.html';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      importExportModalVisible.value = false;
      message.success('HTML书签导出成功');
      recordOperation({ module: '书签管理', operation: `导出 HTML 书签成功【${bookmarksToExport.length}个】` });
    } catch (error: any) {
      message.error(error?.message || t('bookmarkMg.exportLoadFailed'));
    } finally {
      loading.value = false;
    }
  }

  // 兜底展示层:新增/编辑书签时后端已统一补协议头,但存量数据可能是补全前存的裸域名;
  // <a :href> 遇到裸域名会当相对路径解析,拼出 https://boluo66.top/xxx.com 这种坏链接
  function withProtocol(url: string) {
    return resolveBookmarkUrlInput(url, { allowTextExtraction: false }).canonicalUrl;
  }

  type BUploadExpose = { open: () => void };
  const importFileInput = ref<BUploadExpose | null>(null);
  const handleImport = () => {
    if (blockGuestWrite('import-bookmark')) return;
    if (isImporting.value) {
      message.info(t('bookmarkMg.importInProgress'));
      return;
    }
    importFileInput.value?.open();
    importExportModalVisible.value = false;
  };

  const importHTMLFileInput = ref<BUploadExpose | null>(null);
  const handleImportHTML = () => {
    if (blockGuestWrite('import-bookmark')) return;
    if (isImporting.value) {
      message.info(t('bookmarkMg.importInProgress'));
      return;
    }
    importHTMLFileInput.value?.open();
    importExportModalVisible.value = false;
  };

  const handleExcelFiles = (files: File[]) => {
    const file = files?.[0];
    if (file) handleFileChange(file);
  };

  let importSession = 0;
  watch([() => user.id, () => user.adminContext, () => route.path], () => { importSession++; }, { flush: 'sync' });
  onUnmounted(() => { importSession++; });

  type ImportSummary = Parameters<typeof bookmarkImportReceipt>[1] & {
    iconBatch?: Parameters<typeof refreshAfterBookmarkImport>[0];
  };
  async function finishImport(data: ImportSummary | undefined, session: number) {
    importStage.value = 'refreshing';
    const result = bookmarkImportReceipt(t, data || {});
    try {
      await refreshAfterBookmarkImport(data?.iconBatch, startIconBatchTracking, async (options) => {
        if (await init(options) === false) throw new Error('BOOKMARK_REFRESH_FAILED');
      });
    } catch {
      // 导入已经提交，刷新失败不能引导用户再次导入。
      result.tone = 'warning';
      result.hint = [result.hint, t('common.refreshFailed')].filter(Boolean).join(' · ');
    }
    if (session === importSession) selection.store.receipt = result;
  }

  const handleFileChange = async (file: File) => {
    if (!file || isImporting.value) return;
    const session = ++importSession;
    selection.store.receipt = null;
    importFileName.value = file.name;
    importStage.value = 'reading';
    try {
      const jsonData = await readFirstExcelSheet(file);
      if (session !== importSession) return;
      // 兼容书签页导出与「数据与备份」里的书签表（含早期「标题」表头的备份）。
      const bookmarksToImport = parseBookmarkExcelRows(jsonData);
      if (!bookmarksToImport) {
        message.error(t('bookmarkMg.excelImportFormatInvalid'));
        return;
      }
      importStage.value = 'importing';
      const res = await apiBasePost(
        '/api/bookmark/importBookmarksExcel',
        { items: bookmarksToImport },
        { silent: true },
      );
      if (session !== importSession) return;
      if (Number(res?.status) !== 200) {
        message.error(res?.msg || t('bookmarkMg.excelImportFailed'));
        return;
      }

      const { parsedTotal, createdTags, createdBookmarks, updatedBookmarks, boundRelations } = res.data || {};
      if (Number(createdBookmarks || 0) > 0 || Number(updatedBookmarks || 0) > 0 || Number(boundRelations || 0) > 0) {
        clearGlobalSearchCache();
        recordOperation({
          module: '书签管理',
          operation: `导入 Excel 书签完成【解析${parsedTotal || 0}条/新增书签${createdBookmarks || 0}个/更新描述${updatedBookmarks || 0}个/新增标签${createdTags || 0}个/关联${boundRelations || 0}条】`,
        });
      }
      await finishImport(res.data, session);
    } catch (err: any) {
      if (session !== importSession) return;
      message.error(err?.message || t('bookmarkMg.excelImportFailed'));
    } finally {
      importStage.value = 'idle';
      importFileName.value = '';
    }
  };

  const htmlPreviewOpen = ref(false);
  const htmlPreviewFile = ref<File | null>(null);
  const htmlPreview = ref<BookmarkImportDirectoryPreview | null>(null);
  const htmlPreviewLoading = ref(false);
  const htmlPreviewError = ref('');
  let htmlPreviewGeneration = 0;
  watch(htmlPreviewOpen, (open) => {
    if (open) return;
    htmlPreviewGeneration++;
    htmlPreviewFile.value = null;
    htmlPreview.value = null;
    htmlPreviewLoading.value = false;
    htmlPreviewError.value = '';
  });

  const handleHtmlFiles = async (files: File[]) => {
    const file = files?.[0];
    if (!file || isImporting.value) return;
    const request = ++htmlPreviewGeneration;
    htmlPreviewOpen.value = true;
    htmlPreviewFile.value = file;
    htmlPreview.value = null;
    htmlPreviewError.value = '';
    htmlPreviewLoading.value = true;
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiBasePost('/api/bookmark/importBookmarksHtml?preview=true', formData, { silent: true });
      if (request !== htmlPreviewGeneration) return;
      if (res.status === 200) htmlPreview.value = res.data;
      else htmlPreviewError.value = res.msg || t('bookmarkHierarchy.previewFailed');
    } catch {
      if (request === htmlPreviewGeneration) htmlPreviewError.value = t('bookmarkHierarchy.previewFailed');
    } finally {
      if (request === htmlPreviewGeneration) htmlPreviewLoading.value = false;
    }
  };

  const confirmHTMLImport = async (foldersAsTags: boolean) => {
    const file = htmlPreviewFile.value;
    if (!file || !htmlPreview.value || htmlPreviewLoading.value || isImporting.value) return;
    const session = ++importSession;
    selection.store.receipt = null;
    importFileName.value = file.name;
    importStage.value = 'importing';
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('foldersAsTags', String(foldersAsTags));
      const res = await apiBasePost('/api/bookmark/importBookmarksHtml', formData, {
        silent: true,
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (session !== importSession) return;
      if (res.status === 200) {
        const { createdTags, createdBookmarks } = res.data || {};
        recordOperation({
          module: '书签管理',
          operation: `导入 HTML 书签成功【新增书签${createdBookmarks || 0}个/标签${createdTags || 0}个】`,
        });
        clearGlobalSearchCache();
        htmlPreviewOpen.value = false;
        await finishImport(res.data, session);
      } else {
        message.error(res.msg || t('bookmarkHierarchy.importFailed'));
      }
    } catch (err: any) {
      if (session === importSession) message.error(t('bookmarkHierarchy.importFailed'));
    } finally {
      importStage.value = 'idle';
      importFileName.value = '';
    }
  };

  onMounted(async () => {
    const pending = iconBatchTracker.readPendingBatch();
    if (props.embedded) {
      if (pending) await startIconBatchTracking(pending, 0);
      return;
    }
    const tagListRequest = bookmark.loadTagList(String(user.id || ''), { showLoading: false });
    if (pending) {
      try {
        await Promise.all([init({ refreshIcons: false }), tagListRequest]);
        await startIconBatchTracking(pending, 0);
      } catch {
        // 列表错误状态和批次追踪降级逻辑分别负责反馈。
      }
      return;
    }
    await Promise.all([retryInitialLoad(), tagListRequest]);
  });

  onUnmounted(() => {
    iconBatchTracker.stopForUnmount();
  });
</script>

<style lang="less" scoped>
  @color-mix-hover: 10%;
  @color-mix-active: 14%;
  @opacity-primary: 0.72;
  @opacity-secondary: 0.54;
  @radius-card: 16px;
  @radius-sm: 10px;

  .bookmark-manage-page {
    --bm-panel-bg: var(--workspace-panel-bg-color);
    --bm-card-bg: var(--card-background);
    --bm-muted-bg: var(--bl-input-noBorder-bg-color);

    height: 100%;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    color: var(--text-color);
  }

  @media (min-width: 1200px) {
    .bookmark-page-shell {
      background: var(--background-color);
    }
  }

  .bookmark-manage-page--night {
    --bm-panel-bg: var(--workspace-panel-bg-color);
    --bm-card-bg: var(--card-background);
    --bm-muted-bg: var(--bl-input-noBorder-bg-color);
  }

  .icon-batch-progress-card {
    margin-bottom: var(--ui-space-16, 16px);
    border-left: 3px solid var(--resource-bookmark-color);
  }

  .icon-batch-progress-content {
    display: grid;
    grid-template-columns: minmax(var(--ui-layout-220, 220px), 1fr) minmax(var(--ui-layout-240, 240px), auto) auto;
    align-items: center;
    gap: var(--ui-space-12, 12px) var(--ui-space-20, 20px);
  }

  .icon-batch-progress-title {
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 650;
  }

  .icon-batch-progress-hint {
    margin-top: var(--ui-space-4, 4px);
    color: var(--sub-text-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }

  .icon-batch-progress-track {
    position: relative;
    width: min(var(--ui-layout-360, 360px), 100%);
    height: 5px;
    margin-top: var(--ui-space-10, 10px);
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--resource-bookmark-color) 10%, var(--bm-muted-bg));
  }

  .icon-batch-progress-value {
    position: relative;
    display: block;
    height: 100%;
    overflow: hidden;
    border-radius: inherit;
    background: var(--resource-bookmark-color);
    transition: width 0.3s ease;
  }

  .icon-batch-progress-value--active::after {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, transparent, color-mix(in srgb, white 70%, transparent), transparent);
    content: '';
    transform: translateX(-100%);
    animation: bm-icon-progress-shimmer 1.4s ease-in-out infinite;
  }

  .icon-batch-progress-detail,
  .icon-batch-progress-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
  }

  .icon-batch-progress-detail {
    color: var(--sub-text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .icon-batch-progress-actions {
    justify-content: flex-end;
  }

  @media (max-width: 720px) {
    .icon-batch-progress-content {
      grid-template-columns: 1fr;
    }

    .icon-batch-progress-actions {
      justify-content: flex-start;
    }
  }

  :deep(.resource-page-actions .b_btn) {
    gap: var(--ui-space-6, 6px);
  }

  .bookmark-page-shell--embedded {
    padding: 0;
    gap: 0;
    .result-panel {
      --b-card-background: var(--workspace-open-canvas);
      display: flex;
      flex-direction: column;
      border: 0;
      box-shadow: none;
      border-radius: 0;
    }
    .result-toolbar {
      flex: none;
      position: sticky;
      top: 0;
      z-index: 2;
      border: 0;
      padding: 0 0 var(--ui-space-10, 10px);
      border-radius: 0;
      margin: 0;
      background: var(--surface-page-bg);
    }
    .management-context {
      min-width: 0;
      flex: 1;
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      strong { font-size: var(--ui-font-16, 16px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      span { font-size: var(--ui-font-12, 12px); color: var(--workspace-muted); }
    }
    .bookmark-virtual-grid {
      flex: 1 0 auto;
      border-radius: 14px;
      padding: var(--ui-space-12, 12px);
      background: var(--workspace-canvas);
    }
  }

  .result-panel.showing-table {
    display: flex;
    flex-direction: column;
    .result-toolbar { flex: none; }
    .bookmark-table-view { min-height: 0; flex: 1; height: auto; }
  }

  :deep(.resource-page-actions .resource-action) {
    height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-13, 13px);
    border-radius: 9px;
    line-height: var(--ui-control-36, 36px);
    transition:
      color 0.18s ease,
      border-color 0.18s ease,
      background 0.18s ease,
      box-shadow 0.18s ease;
  }

  :deep(.resource-page-actions .resource-action--ai) {
    color: var(--resource-bookmark-color);
    border-color: color-mix(in srgb, var(--resource-bookmark-color) 18%, var(--surface-border-color));
    background: color-mix(in srgb, var(--resource-bookmark-color) 8%, var(--card-background));

    &:hover {
      border-color: color-mix(in srgb, var(--resource-bookmark-color) 34%, var(--surface-border-color));
      background: color-mix(in srgb, var(--resource-bookmark-color) 12%, var(--card-background));
    }
  }

  :deep(.resource-page-actions .resource-action--primary) {
    min-width: var(--ui-layout-112, 112px);
    padding: 0 var(--ui-space-14, 14px);
    gap: var(--ui-space-7, 7px);
    border-radius: 10px;
    box-sizing: border-box;
    box-shadow: 0 8px 18px -12px color-mix(in srgb, var(--resource-bookmark-color) 72%, transparent);
  }

  .hidden-upload {
    display: none;
  }

  .hero-stats-section {
    flex: 0 0 auto;
  }

  .bookmark-results-column {
    --bookmark-card-min-width: var(--ui-layout-270, 270px);
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }

  .result-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--ui-space-14, 14px);
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--card-background);
  }

  .result-toolbar-left {
    display: flex;
    flex-wrap: wrap;
    max-width: 100%;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    flex-shrink: 0;
  }

  .result-toolbar-right {
    text-align: right;
    flex-shrink: 0;
  }

  .result-search {
    width: var(--ui-layout-200, 200px);
  }

  .view-toggle {
    display: flex;
    gap: var(--ui-space-4, 4px);
    background: var(--bm-muted-bg);
    border-radius: 8px;
    padding: var(--ui-space-3, 3px);
  }

  .view-toggle-btn {
    display: flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    border: 0;
    border-radius: 6px;
    padding: var(--ui-space-5, 5px) var(--ui-space-12, 12px);
    font-size: var(--ui-font-12, 12px);
    cursor: pointer;
    color: var(--desc-color);
    background: transparent;
    transition: all 0.18s ease;
    white-space: nowrap;
    width: auto;
    height: var(--ui-control-28, 28px);
    line-height: var(--ui-control-28, 28px);
    &.active {
      background: var(--bm-card-bg);
      color: var(--text-color);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    }
    &:hover:not(.active) {
      color: var(--text-color);
    }
  }

  // ── Stats ──
  .hero-stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ui-space-12, 12px);
  }

  .stat-card {
    --stat-accent: var(--resource-bookmark-color);
    --b-card-background: var(--card-background);
    --b-card-border-color: var(--surface-border-color);
    --b-card-shadow: var(--surface-card-shadow);

    border-radius: 12px;
    position: relative;
    overflow: hidden;
    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
    }
  }

  .stat-card--bookmark {
    --stat-accent: var(--resource-bookmark-color);
  }
  .stat-card--tag {
    --stat-accent: var(--resource-tag-color);
  }
  .stat-card--note {
    --stat-accent: var(--resource-note-color);
  }
  .stat-card--file {
    --stat-accent: var(--resource-file-color);
  }

  .stat-card::before {
    background: var(--stat-accent);
  }

  .stat-label {
    font-size: var(--ui-font-11, 11px);
    opacity: @opacity-secondary;
  }
  .stat-value {
    margin-top: var(--ui-space-4, 4px);
    font-size: var(--ui-font-22, 22px);
    font-weight: 700;
  }
  .stat-desc {
    margin-top: var(--ui-space-2, 2px);
    font-size: var(--ui-font-11, 11px);
    opacity: @opacity-secondary;
  }

  // ── Layout ──
  .content-layout {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    --workspace-splitter-gap: var(--ui-space-14, 14px);
    align-items: stretch;
    gap: var(--ui-space-14, 14px);
    margin-top: 0;
    flex: 1;
    min-height: 0;
  }

  .bookmark-manage-page--embedded .content-layout {
    margin-top: 0;
  }

  .bookmark-manage-load-more {
    min-height: var(--ui-layout-38, 38px);
    padding: var(--ui-space-12, 12px) 0 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .filter-panel,
  .result-panel {
    --b-card-border-color: var(--surface-border-color);

    border-radius: @radius-card;
    overflow-y: auto;
  }

  .filter-panel {
    --b-card-shadow: var(--surface-card-shadow);

    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .bookmark-directory-heading {
    padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
  }

  .bookmark-directory-heading strong {
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }

  .bookmark-directory-heading span {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
    line-height: 1.45;
  }

  .bookmark-directory-section {
    --directory-gap: var(--ui-space-2, 2px);
    --directory-accent: var(--workspace-purple-text);
    margin-top: var(--ui-space-15, 15px);
    display: flex;
    flex-direction: column;
    gap: var(--directory-gap);
  }

  .bookmark-directory-section :deep(.b-action-menu-anchor) {
    width: 100%;
  }

  .bookmark-directory-section__label {
    padding: 0 var(--ui-space-7, 7px) var(--ui-space-5, 5px);
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
    font-weight: 650;
  }

  .bookmark-directory-section--other {
    padding-top: var(--ui-space-11, 11px);
    border-top: 1px solid var(--surface-divider-color);
  }

  .bookmark-directory-empty {
    margin: var(--ui-space-2, 2px) var(--ui-space-7, 7px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }

  .result-panel {
    --b-card-background: var(--bm-panel-bg);

    min-height: 0;
    flex: 1 1 auto;
  }

  .bookmark-manage-page--batch .content-layout {
    padding-bottom: var(--ui-space-76, 76px);
    box-sizing: border-box;
  }
  .table-bookmark {
    display: flex;
    min-width: 0;
    width: 100%;
    gap: var(--ui-space-8, 8px);
    align-items: center;
    color: var(--workspace-purple-text);
    > :not(.table-title) { flex-shrink: 0; }
    .table-title { font-weight: 600; color: var(--workspace-text); }
  }
  .table-title, .table-domain {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--ui-font-14, 14px);
  }
  .table-domain a {
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-muted);
    text-decoration: none;
    &:hover, &:focus-visible { color: var(--workspace-purple-text); }
  }

  .result-panel :deep(.table-container) {
    border: 1px solid var(--surface-border-color);
    background: var(--card-background);
    box-shadow: var(--surface-card-shadow);
  }

  .result-subtitle {
    font-size: var(--ui-font-13, 13px);
    opacity: @opacity-secondary;
  }

  // ── 卡片视图 ──
  .bookmark-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--ui-layout-270, 270px)), 1fr));
    gap: var(--ui-space-12, 12px);
  }

  .bookmark-card {
    --b-card-background: linear-gradient(
      145deg,
      color-mix(in srgb, var(--resource-bookmark-color) 2.5%, var(--bm-card-bg)),
      var(--bm-card-bg) 52%
    );
    --b-card-border-color: var(--surface-border-color);
    --b-card-shadow: var(--surface-card-shadow);

    border-radius: 13px;
    transition:
      box-shadow 0.2s ease,
      border-color 0.2s ease;
    position: relative;
    overflow: hidden;
    min-height: var(--ui-card-188, 188px);
    display: flex;
    flex-direction: column;
    &:hover {
      box-shadow: var(--surface-hover-shadow);
      border-color: color-mix(in srgb, var(--resource-bookmark-color) 28%, var(--surface-border-color));
    }

    &.is-selected {
      border-color: var(--resource-bookmark-color);
      background: color-mix(in srgb, var(--resource-bookmark-color) 4%, var(--bm-card-bg));
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--resource-bookmark-color) 18%, transparent);
    }

    &.is-selection-mode {
      cursor: pointer;
    }
  }

  .bookmark-card__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .bookmark-card.is-selection-mode .bookmark-card__head {
    padding-right: var(--ui-space-34, 34px);
  }

  .bookmark-identity {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-11, 11px);
    min-width: 0;
    flex: 1;
  }

  .bookmark-selection-checkbox {
    position: absolute;
    z-index: 2;
    top: var(--ui-space-12, 12px);
    right: var(--ui-space-12, 12px);
    margin: 0;
    border-radius: 8px;
    background: var(--bm-card-bg);
    box-shadow: 0 1px 4px color-mix(in srgb, var(--text-color) 14%, transparent);
  }

  .bookmark-meta {
    min-width: 0;
    flex: 1;
  }
  .bookmark-name {
    font-size: var(--ui-font-15, 15px);
    font-weight: 650;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bookmark-url {
    margin-top: var(--ui-space-4, 4px);
    font-size: var(--ui-font-10_5, 10.5px);
    opacity: @opacity-secondary;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    a {
      color: inherit;
      text-decoration: none;
      &:hover {
        color: var(--resource-bookmark-color);
      }
    }
  }

  // ── 正文存档 / AI 摘要 角标 ──
  .bm-badges {
    display: flex;
    flex-wrap: nowrap;
    gap: var(--ui-space-6, 6px);
    margin-top: var(--ui-space-6, 6px);
  }

  .bookmark-desc {
    margin-top: var(--ui-space-12, 12px);
    font-size: var(--ui-font-12, 12px);
    opacity: @opacity-primary;
    line-height: var(--ui-layout-18, 18px);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .bookmark-actions {
    display: flex;
    gap: var(--ui-space-6, 6px);
    flex-shrink: 0;
  }

  .bookmark-card__footer {
    justify-content: flex-end;
    margin-top: 0;
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-divider-color);
  }

  .bookmark-ai-action {
    min-width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
    padding: 0 var(--ui-space-10, 10px);
    gap: var(--ui-space-5, 5px);
    border-color: transparent;
    color: var(--primary-color);
    background: transparent;
    box-shadow: none;
  }

  .bookmark-ai-action:hover,
  .bookmark-ai-action:focus-visible {
    border-color: transparent;
    color: var(--primary-color);
    background: transparent;
    box-shadow: none;
  }

  // ── 卡片内区块 ──
  .section-block {
    min-height: var(--ui-layout-26, 26px);
    margin-top: auto;
    padding: var(--ui-space-12, 12px) 0;
  }

  .chip-list {
    display: flex;
    flex-wrap: nowrap;
    gap: var(--ui-space-6, 6px);
    overflow: hidden;

    :deep(.resource-tag-chip) {
      flex-shrink: 1;
      min-width: min(20%, var(--ui-layout-40, 40px));
    }
  }

  .empty-inline {
    font-size: var(--ui-font-12, 12px);
    opacity: @opacity-secondary;
  }

  // ── 首次加载骨架 ──
  .bookmark-skeleton {
    min-height: var(--ui-layout-320, 320px);
  }

  .bookmark-skeleton-card {
    min-height: var(--ui-card-188, 188px);
    pointer-events: none;
  }

  .skeleton-head,
  .skeleton-lines {
    display: flex;
    align-items: center;
  }

  .skeleton-head {
    gap: var(--ui-space-12, 12px);
  }

  .skeleton-lines {
    min-width: 0;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-8, 8px);
  }

  .skeleton-block {
    display: block;
    background: color-mix(in srgb, var(--resource-bookmark-color) 9%, var(--bm-muted-bg));
    animation: bm-skeleton-pulse 1.2s ease-in-out infinite alternate;
  }

  .skeleton-avatar {
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    flex: 0 0 var(--ui-layout-34, 34px);
    border-radius: 10px;
  }

  .skeleton-line {
    height: var(--ui-layout-10, 10px);
    border-radius: 999px;
  }

  .skeleton-line--title {
    width: min(var(--ui-layout-180, 180px), 72%);
  }

  .skeleton-line--url {
    width: min(var(--ui-layout-260, 260px), 88%);
  }

  .skeleton-line--body {
    width: 64%;
    margin-top: var(--ui-space-22, 22px);
  }

  .skeleton-chip {
    width: var(--ui-layout-58, 58px);
    height: var(--ui-layout-24, 24px);
    border-radius: 999px;
  }

  .skeleton-chip--short {
    width: var(--ui-layout-44, 44px);
  }

  .skeleton-chip-row {
    min-height: var(--ui-layout-26, 26px);
    margin-top: auto;
    padding: var(--ui-space-12, 12px) 0;
    display: flex;
    gap: var(--ui-space-6, 6px);
    border-bottom: 1px solid var(--surface-divider-color);
  }

  .table-skeleton {
    display: grid;
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    overflow: hidden;
    background: var(--card-background);
  }

  .table-skeleton-row {
    display: grid;
    grid-template-columns: 1.2fr 1.5fr 1fr var(--ui-layout-76, 76px);
    align-items: center;
    gap: var(--ui-space-24, 24px);
    min-height: var(--ui-layout-54, 54px);
    padding: 0 var(--ui-space-18, 18px);
    border-bottom: 1px solid var(--surface-border-color);

    &:last-child {
      border-bottom: 0;
    }
  }

  .table-skeleton-cell {
    width: 100%;
    height: var(--ui-layout-10, 10px);
    border-radius: 999px;
  }

  .table-skeleton-cell--name {
    width: 78%;
  }

  .table-skeleton-cell--tag {
    width: 62%;
  }

  .table-skeleton-cell--action {
    width: var(--ui-layout-54, 54px);
    justify-self: end;
  }

  @keyframes bm-skeleton-pulse {
    from {
      opacity: 0.5;
    }
    to {
      opacity: 0.9;
    }
  }

  // ── 导入、错误和空状态 ──
  .result-status {
    display: flex;
    min-height: var(--ui-layout-320, 320px);
    box-sizing: border-box;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: var(--ui-space-36, 36px) var(--ui-space-24, 24px);
    border: 1px dashed var(--surface-border-color);
    border-radius: @radius-card;
    background: linear-gradient(135deg, transparent 0%, var(--bm-muted-bg) 100%);
    text-align: center;

    h3 {
      margin: var(--ui-space-16, 16px) 0 var(--ui-space-8, 8px);
      color: var(--text-color);
      font-size: var(--ui-font-18, 18px);
      font-weight: 650;
    }

    p {
      max-width: var(--ui-layout-520, 520px);
      margin: 0;
      color: var(--sub-text-color);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.7;
      overflow-wrap: anywhere;
    }
  }

  .result-status-icon {
    display: grid;
    width: var(--ui-layout-64, 64px);
    height: var(--ui-layout-64, 64px);
    place-items: center;
    border: 1px solid color-mix(in srgb, var(--resource-bookmark-color) 22%, var(--surface-border-color));
    border-radius: 18px;
    background: color-mix(in srgb, var(--resource-bookmark-color) 10%, var(--card-background));
    color: var(--resource-bookmark-color);
    box-shadow: 0 14px 32px -24px color-mix(in srgb, var(--resource-bookmark-color) 82%, transparent);
  }

  .result-status-icon--import {
    background: color-mix(in srgb, var(--primary-color) 10%, var(--card-background));
    border-color: color-mix(in srgb, var(--primary-color) 24%, var(--surface-border-color));
    color: var(--primary-color);
  }

  .result-status-icon--error {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 10%, var(--card-background));
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 24%, var(--surface-border-color));
    color: var(--warning-color, #f59e0b);
  }

  .result-status-actions {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-22, 22px);
  }

  .import-status {
    border-style: solid;
    border-color: color-mix(in srgb, var(--primary-color) 18%, var(--surface-border-color));
  }

  .import-status .result-status-icon {
    animation: bm-import-icon-breathe 1.5s ease-in-out infinite;
  }

  .import-progress-track {
    width: min(var(--ui-layout-420, 420px), 100%);
    height: 6px;
    margin-top: var(--ui-space-22, 22px);
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--primary-color) 10%, var(--bm-muted-bg));
  }

  .import-progress-value {
    display: block;
    width: 38%;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--primary-color) 60%, transparent),
      var(--primary-color),
      color-mix(in srgb, var(--resource-bookmark-color) 70%, var(--primary-color))
    );
    box-shadow: 0 0 12px color-mix(in srgb, var(--primary-color) 28%, transparent);
    animation: bm-import-progress 1.35s cubic-bezier(0.45, 0, 0.55, 1) infinite;
  }

  .import-steps {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px) var(--ui-space-18, 18px);
    margin-top: var(--ui-space-24, 24px);
  }

  .import-step {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    color: var(--sub-text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .import-step-dot {
    display: grid;
    width: var(--ui-layout-22, 22px);
    height: var(--ui-layout-22, 22px);
    place-items: center;
    border: 1px solid var(--surface-border-color);
    border-radius: 50%;
    background: var(--card-background);
    color: var(--sub-text-color);
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
  }

  .import-step--active {
    color: var(--primary-color);
    font-weight: 600;

    .import-step-dot {
      border-color: var(--primary-color);
      color: var(--primary-color);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-color) 10%, transparent);
      animation: bm-import-step-pulse 1.2s ease-in-out infinite;
    }
  }

  .import-step--done {
    color: var(--text-color);

    .import-step-dot {
      border-color: color-mix(in srgb, var(--resource-bookmark-color) 40%, var(--surface-border-color));
      background: color-mix(in srgb, var(--resource-bookmark-color) 12%, var(--card-background));
      color: var(--resource-bookmark-color);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .skeleton-block,
    .import-status .result-status-icon,
    .import-progress-value,
    .import-step--active .import-step-dot,
    .icon-batch-progress-value--active::after {
      animation: none;
    }

    .skeleton-block {
      opacity: 0.72;
    }

    .import-progress-value {
      width: 64%;
      transform: none;
    }
  }

  @keyframes bm-import-progress {
    from {
      transform: translateX(-110%);
    }
    to {
      transform: translateX(275%);
    }
  }

  @keyframes bm-import-icon-breathe {
    0%,
    100% {
      transform: translateY(0);
      box-shadow: 0 14px 32px -24px color-mix(in srgb, var(--primary-color) 82%, transparent);
    }
    50% {
      transform: translateY(-3px);
      box-shadow: 0 18px 38px -20px color-mix(in srgb, var(--primary-color) 92%, transparent);
    }
  }

  @keyframes bm-import-step-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-color) 10%, transparent);
    }
    50% {
      box-shadow: 0 0 0 6px color-mix(in srgb, var(--primary-color) 5%, transparent);
    }
  }

  @keyframes bm-icon-progress-shimmer {
    to {
      transform: translateX(100%);
    }
  }

  .empty-state .result-status-icon {
    width: var(--ui-layout-48, 48px);
    height: var(--ui-layout-48, 48px);
    border-radius: 14px;
  }

  // ── 表格保留样式 ──
  .edit-tag-operation {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  @media (max-width: 1280px) {
    .bookmark-results-column {
      --bookmark-card-min-width: var(--ui-layout-300, 300px);
    }
    .content-layout {
      --workspace-splitter-gap: var(--ui-space-10, 10px);
      gap: var(--workspace-splitter-gap);
    }
    .bookmark-grid {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--ui-layout-300, 300px)), 1fr));
    }
  }

  @media (max-width: 1000px) {
    .content-layout {
      grid-template-columns: 1fr;
    }

    .filter-panel {
      position: static;
      max-height: 220px;
    }

    .hero-stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  // 功能直达「智能打标签」：实色描边 + 外圈，按钮未勾选内容时仍处于禁用态，但位置要一眼可见。
  .is-feature-guide.b_btn,
  .is-feature-guide.b_btn.disabled {
    border: 1px solid var(--primary-color);
    color: var(--workspace-purple-text);
    // 未勾选时仍是禁用态，但引导期间不淡化，保证描边与外圈清晰可见。
    opacity: 1;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-color) 22%, transparent);
  }

  .feature-guide-bubble {
    max-width: var(--ui-layout-240, 240px);
    padding: var(--ui-space-12, 12px);
    display: grid;
    gap: var(--ui-space-10, 10px);
    justify-items: end;

    p {
      margin: 0;
      justify-self: stretch;
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.6;
    }
  }
</style>
