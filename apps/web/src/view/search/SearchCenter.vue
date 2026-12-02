<template>
  <div class="search-center-route">
    <!-- 移动端资源中心是独立二级页；整理中心从资料模块入口进入。 -->
    <ResourceCenterTopBar
      v-if="bookmark.isMobile"
      :keyword="queryState.keyword"
      input-id="mobile-search-page-input"
      show-menu
      :selection-mode="batchMode"
      selection-variant="basic"
      :selected-count="selectedCount"
      :allow-sort="false"
      :allow-batch="batchTypes.length > 0"
      :create-label="t('inbox.quickCapture')"
      @update:keyword="onMobileSearchKeyword"
      @submit="submitSearch"
      @back="leaveSearchPage"
      @create="inbox.openQuickCapture()"
      @batch="toggleBatchMode"
      @filter="mobileFilterVisible = true"
      @cancel-selection="exitBatchMode"
    />

    <ResourcePageShell
      class="search-center-shell"
      :title="t('resourceCenter.title')"
      :subtitle="t('resourceCenter.subtitle')"
      title-actionable
      @title-click="resetSearchView"
      accent="neutral"
      layout="workspace"
      :class="{ 'search-center-shell--mobile': bookmark.isMobile }"
    >
      <template #actions>
        <BButton
          v-if="publicScope.eligible && publicScope.caps.enabled"
          class="publications-entry"
          @click="openPublications"
        >
          <SvgIcon class="publications-entry__icon" :src="icon.cloudSpace.preview.globe" size="16" aria-hidden="true" />
          <span>{{ t('publicResources.title') }}</span>
        </BButton>
      </template>
      <template v-if="!bookmark.isMobile" #meta>
        <ResourceCenterSectionNav />
      </template>

      <div
        class="search-page"
        :class="{
          'search-page--night': user.currentTheme === 'night',
          'search-page--mobile': bookmark.isMobile,
          'search-page--batch': batchMode,
        }"
      >
        <section class="search-layout">
          <aside v-if="!bookmark.isMobile" class="resource-scope-pane" :aria-label="t('resourceCenter.scopeTitle')">
            <section class="resource-scope-section">
              <BButton
                class="resource-scope-title"
                :aria-expanded="scopeTypesExpanded"
                :title="t(scopeTypesExpanded ? 'common.collapse' : 'common.expand')"
                @click="scopeTypesExpanded = !scopeTypesExpanded"
              >
                <span>{{ t('resourceCenter.scopeTitle') }}</span>
                <SvgIcon
                  class="resource-scope-chevron"
                  :class="{ 'is-expanded': scopeTypesExpanded }"
                  :src="icon.noteTree.chevron"
                  size="13"
                  aria-hidden="true"
                />
              </BButton>
              <div v-show="scopeTypesExpanded" class="resource-scope-list">
                <BButton
                  v-for="item in typeFilters"
                  :key="item.value"
                  class="resource-scope-item"
                  :class="{ active: isTypeFilterActive(item.value) }"
                  :aria-pressed="isTypeFilterActive(item.value)"
                  @click="selectDesktopType(item.value)"
                >
                  <span class="filter-dot" :class="`filter-dot--${item.value}`" aria-hidden="true"></span>
                  <span class="resource-scope-item__label">{{ item.label }}</span>
                  <span class="filter-count">{{ item.count }}</span>
                </BButton>
              </div>
            </section>
            <div class="resource-scope-divider"></div>
            <section class="resource-scope-section">
              <BButton
                class="resource-scope-title"
                :aria-expanded="scopeStateExpanded"
                :title="t(scopeStateExpanded ? 'common.collapse' : 'common.expand')"
                @click="scopeStateExpanded = !scopeStateExpanded"
              >
                <span>{{ t('resourceCenter.resourceState') }}</span>
                <SvgIcon
                  class="resource-scope-chevron"
                  :class="{ 'is-expanded': scopeStateExpanded }"
                  :src="icon.noteTree.chevron"
                  size="13"
                  aria-hidden="true"
                />
              </BButton>
              <div v-show="scopeStateExpanded" class="resource-scope-list">
                <BButton
                  class="resource-scope-item"
                  :class="{ active: queryState.untagged }"
                  :aria-pressed="queryState.untagged"
                  @click="toggleUntagged"
                >
                  <span class="filter-dot" aria-hidden="true"></span>
                  <span class="resource-scope-item__label">{{ t('resourceCenter.untagged') }}</span>
                </BButton>
              </div>
            </section>
            <div class="resource-scope-divider"></div>
            <section class="resource-scope-section resource-scope-section--tags">
              <BButton
                class="resource-scope-title"
                :aria-expanded="scopeTagsExpanded"
                :title="t(scopeTagsExpanded ? 'common.collapse' : 'common.expand')"
                @click="scopeTagsExpanded = !scopeTagsExpanded"
              >
                <span>{{ t('resourceCenter.tagFilter') }}</span>
                <span v-if="queryState.tags.length" class="resource-scope-title__count">{{
                  queryState.tags.length
                }}</span>
                <SvgIcon
                  class="resource-scope-chevron"
                  :class="{ 'is-expanded': scopeTagsExpanded }"
                  :src="icon.noteTree.chevron"
                  size="13"
                  aria-hidden="true"
                />
              </BButton>
              <div v-show="scopeTagsExpanded" class="resource-scope-tag-filter">
                <ResourceTagFilterPopover
                  v-if="tagOptions.length"
                  :items="tagOptions"
                  :selected="queryState.tags"
                  @toggle="toggleTagFilter"
                  @clear="clearTagFilters"
                />
                <span v-else class="resource-scope-empty-hint">{{ t('resourceCenter.noTagsAvailable') }}</span>
              </div>
            </section>
          </aside>

          <BCard
            v-if="!bookmark.isMobile"
            as="section"
            variant="raised"
            padding="16px 20px"
            class="search-header"
            :class="{ 'search-header--public': publicScope.eligible && publicScope.caps.enabled }"
          >
            <div class="search-header-input">
              <b-input
                id="search-center-input"
                v-model:value="queryState.keyword"
                :placeholder="t('resourceCenter.searchPlaceholder')"
                height="42px"
                @input="syncQueryDebounced"
                @enter="submitSearch"
              >
                <template #prefix>
                  <svg-icon :src="icon.navigation.search" size="18" />
                </template>
              </b-input>

              <div class="desktop-result-controls">
                <label class="select-wrap select-wrap--compact">
                  <span>{{ t('resourceCenter.sort.label') }}</span>
                  <BSelect
                    class="filter-select"
                    :options="sortOptions"
                    v-model:value="queryState.sort"
                    @change="applyQueryState('切换排序')"
                  />
                </label>
                <label class="select-wrap select-wrap--compact">
                  <span>{{ t('resourceCenter.date.label') }}</span>
                  <BSelect
                    class="filter-select"
                    :options="dateOptions"
                    v-model:value="queryState.date"
                    @change="applyQueryState('筛选时间范围')"
                  />
                </label>
                <div class="view-switch">
                  <BButton class="view-btn" :class="{ active: queryState.view === 'card' }" @click="setView('card')">
                    {{ t('resourceCenter.view.cardShort') }}
                  </BButton>
                  <BButton class="view-btn" :class="{ active: queryState.view === 'list' }" @click="setView('list')">
                    {{ t('resourceCenter.view.listShort') }}
                  </BButton>
                </div>
                <BButton class="tagless-btn" :class="{ active: queryState.untagged }" @click="toggleUntagged">
                  {{ t('resourceCenter.untagged') }}
                </BButton>
              </div>

              <BTooltip :title="t('resourceCenter.refresh')">
                <BButton
                  class="search-header-icon-btn refresh-btn"
                  :disabled="viewState.loading"
                  :aria-label="t('resourceCenter.refresh')"
                  @click="refreshData()"
                  v-click-log="{ module: '资源中心', operation: '刷新搜索结果' }"
                >
                  <span
                    class="refresh-icon"
                    :class="{ 'refresh-icon--spinning': viewState.loading }"
                    aria-hidden="true"
                  >
                    <SvgIcon :src="icon.cloudSpace.preview.retry" size="17" />
                  </span>
                </BButton>
              </BTooltip>
            </div>
            <PublicSearchScopeControl />
          </BCard>

          <!-- 移动端不放一排类型 Tab：用户搜索时先看最佳匹配，而不是先决定类型。
               类型收进底部筛选抽屉，这里只保留一行类型数量作为结果概览。 -->
          <BCard as="main" variant="card" padding="16px" class="result-panel">
            <PublicSearchScopeControl v-if="bookmark.isMobile" class="search-public-scope" />
            <p v-if="publicSearchFailed" class="search-public-failure" role="status"
              >{{ t('publicResources.publicFailed') }}
              <BButton size="small" @click="refreshData()">{{ t('publicResources.retry') }}</BButton></p
            >
            <p v-if="publicScope.included" class="search-public-hint">{{ t('publicResources.privateFilters') }}</p>
            <div class="result-toolbar result-toolbar--summary">
              <div class="result-heading">
                <template v-if="bookmark.isMobile">
                  <div class="result-title"
                    ><BButton class="mobile-result-title-reset" @click="resetSearchView">{{
                      t('resourceCenter.results')
                    }}</BButton></div
                  >
                  <div class="result-subtitle">{{ mobileResultSubtitle }}</div>
                </template>
                <div v-else class="desktop-result-heading">
                  <strong>{{ desktopTypeSummary.label }}</strong>
                  <span>{{ t('resourceCenter.count', { count: desktopTypeSummary.count }) }}</span>
                </div>
              </div>
              <div v-if="bookmark.isMobile" class="toolbar-actions toolbar-actions--mobile">
                <BButton
                  class="mobile-toolbar-btn mobile-toolbar-btn--icon"
                  :disabled="viewState.loading"
                  :aria-label="t('resourceCenter.refresh')"
                  :title="t('resourceCenter.refresh')"
                  @click="refreshData()"
                  v-click-log="{ module: '资源中心', operation: '刷新搜索结果' }"
                >
                  <span
                    class="refresh-icon"
                    :class="{ 'refresh-icon--spinning': viewState.loading }"
                    aria-hidden="true"
                  >
                    <SvgIcon :src="icon.cloudSpace.preview.retry" size="16" />
                  </span>
                </BButton>
                <BButton
                  class="mobile-toolbar-btn mobile-filter-btn"
                  :class="{ active: mobileActiveFilterCount > 0 }"
                  @click="mobileFilterVisible = true"
                  v-click-log="{ module: '资源中心', operation: '打开移动端筛选' }"
                >
                  <SvgIcon :src="icon.cloudSpace.filter" size="15" aria-hidden="true" />
                  <span>{{ t('common.filter') }}</span>
                  <span v-if="mobileActiveFilterCount" class="mobile-filter-count">{{ mobileActiveFilterCount }}</span>
                </BButton>
                <BButton
                  v-if="publicScope.eligible && publicScope.caps.enabled"
                  class="mobile-toolbar-btn"
                  @click="openPublications"
                >
                  <SvgIcon class="publications-entry__icon" :src="icon.cloudSpace.preview.globe" size="16" aria-hidden="true" />
                  {{ t('publicResources.title') }}
                </BButton>
              </div>
              <div v-else class="toolbar-actions">
                <BBatchToggle
                  v-if="batchTypes.length > 0"
                  size="small"
                  class="select-visible-btn"
                  :disabled="!batchMode && !selectableVisibleItems.length"
                  @click="toggleBatchMode"
                  :active="batchMode"
                />
                <BButton
                  size="small"
                  class="clear-btn"
                  :disabled="!queryState.keyword"
                  @click="clearKeyword"
                  v-click-log="{ module: '资源中心', operation: '清空搜索关键词' }"
                >
                  {{ t('resourceCenter.clear') }}
                </BButton>
                <BButton
                  size="small"
                  class="clear-btn"
                  :disabled="!hasActiveAdvancedFilters"
                  @click="clearAdvancedFilters"
                  v-click-log="{ module: '资源中心', operation: '清空筛选条件' }"
                >
                  {{ t('resourceCenter.clearFilters') }}
                </BButton>
              </div>
            </div>

            <AiSkillPanel
              v-if="bookmark.isMobile && searchAiVisible && explicitSearchAiResourceContext"
              class="search-ai-panel search-ai-panel--mobile"
              :title="t('ai.entry.searchSkillTitle')"
              :description="t('ai.entry.searchSkillDescription')"
              skill-id="search.summarize_selected"
              surface="search"
              :resource-refs="searchAiResourceRefs"
              :scope-label="searchAiScopeLabel"
              :initial-input="searchAiInitialInput"
              :actions="searchAiActions"
              :show-prompt="false"
              :show-grounding="false"
              :auto-run-action-id="searchAiAutoRunActionId"
              :icon-src="icon.ai.organize"
            />

            <div
              v-range-selection-scroll="rangeSelection"
              ref="resultScrollRef"
              class="result-scroll-area"
              @touchstart.passive="pullRefresh.onTouchStart"
              @touchmove="pullRefresh.onTouchMove"
              @touchend.passive="pullRefresh.onTouchEnd"
              @touchcancel.passive="pullRefresh.onTouchCancel"
            >
              <TagMatchStrip v-if="!shouldShowLoadingSkeleton" :items="viewState.tagMatches" @open="openTagMatch" />

              <div
                v-if="shouldShowLoadingSkeleton"
                class="result-skeleton"
                :class="{ 'result-skeleton--list': effectiveView === 'list' }"
              >
                <div v-for="n in 24" :key="n" class="result-sk-card">
                  <div class="result-sk-top">
                    <div class="result-sk-dot"></div>
                    <div class="result-sk-line result-sk-line--short"></div>
                  </div>
                  <div class="result-sk-line result-sk-line--title"></div>
                  <div class="result-sk-line result-sk-line--desc"></div>
                  <div class="result-sk-line result-sk-line--desc result-sk-line--desc2"></div>
                  <div class="result-sk-meta">
                    <div class="result-sk-line result-sk-line--meta1"></div>
                    <div class="result-sk-line result-sk-line--meta2"></div>
                  </div>
                </div>
              </div>

              <template v-else-if="visibleGroups.length">
                <section v-for="group in visibleGroups" :key="group.type" class="result-group">
                  <div class="group-header">
                    <span>{{ getSearchTypeLabel(t, group.type) }}</span>
                    <span>{{ t('resourceCenter.count', { count: summaryTotals[group.type] }) }}</span>
                  </div>
                  <div class="result-grid" :class="{ 'result-grid--list': effectiveView === 'list' }">
                    <RightMenu
                      :menu="menuForSearchItem(item)"
                      @select="handleItemMenu($event, item)"
                      v-for="item in group.items"
                      v-range-select="{ controller: !allMatchingActive && item.origin !== 'public' && isTaggableResourceType(item.type) ? rangeSelection : undefined, key: getItemSelectionKey(item), group: group.type }"
                      :key="getItemSelectionKey(item)"
                      class="resource-result-entry"
                      :data-search-resource-key="getItemSelectionKey(item)"
                      :class="{
                        'is-inspected': !bookmark.isMobile && activeInspectedResourceKey === getItemSelectionKey(item),
                      }"
                    >
                      <SearchResultItem
                        :item="item"
                        :type-label="getSearchTypeLabel(t, item.type)"
                        :keyword="queryState.keyword"
                        :selected="isItemSelected(item)"
                        :selectable="batchMode && item.origin !== 'public' && isTaggableResourceType(item.type)"
                        :view="effectiveView"
                        :compact="bookmark.isMobile"
                        @open="handleResultOpen(item)"
                        @locate="locateItem(item)"
                        @toggle-select="toggleSelect(item)"
                      />
                    </RightMenu>
                  </div>
                </section>
              </template>

              <div v-else-if="viewState.error" class="result-error-state" role="alert">
                <h3>{{ t('resourceCenter.loadErrorTitle') }}</h3>
                <p>{{ viewState.error.message || t('common.requestFailedDescription') }}</p>
                <p v-if="viewState.error.requestId" class="result-error-request-id">
                  {{ t('common.requestIdLabel') }}：{{ viewState.error.requestId }}
                </p>
                <BButton type="primary" @click="refreshData()">{{ t('common.retry') }}</BButton>
              </div>

              <div v-else class="empty-state">
                <div class="empty-orbit"></div>
                <h3>{{ t('resourceCenter.emptyTitle') }}</h3>
                <p>{{ t('resourceCenter.emptyDesc') }}</p>
                <div class="empty-actions">
                  <BButton
                    class="empty-action-btn"
                    @click="router.push('/manage/editBookmark/add')"
                    v-click-log="{ module: '资源中心', operation: '空状态创建书签' }"
                  >
                    {{ t('resourceCenter.emptyActionBookmark') }}
                  </BButton>
                  <BButton
                    class="empty-action-btn"
                    @click="router.push('/noteLibrary/add')"
                    v-click-log="{ module: '资源中心', operation: '空状态创建笔记' }"
                  >
                    {{ t('resourceCenter.emptyActionNote') }}
                  </BButton>
                  <BButton
                    class="empty-action-btn"
                    @click="router.push('/cloudSpace')"
                    v-click-log="{ module: '资源中心', operation: '空状态上传文件' }"
                  >
                    {{ t('resourceCenter.emptyActionFile') }}
                  </BButton>
                </div>
              </div>
              <div
                v-show="allVisibleItems.length && (viewState.hasMore || viewState.loadingMore)"
                ref="resultLoadSentinel"
                class="result-load-sentinel"
              >
                <BLoading v-if="viewState.loadingMore" inline loading :title="t('common.loading')" />
                <BButton v-else size="small" @click="loadMoreResults">{{ t('common.loadMore') }}</BButton>
              </div>
              <div v-if="appendError" role="alert"
                ><BButton @click="retryMoreResults">{{ t('common.retry') }}</BButton></div
              >
            </div>
          </BCard>

          <aside v-if="!bookmark.isMobile" class="resource-inspector-pane">
            <AiSkillPanel
              v-if="searchAiVisible && explicitSearchAiResourceContext"
              class="search-ai-panel"
              :title="t('ai.entry.searchSkillTitle')"
              :description="t('ai.entry.searchSkillDescription')"
              skill-id="search.summarize_selected"
              surface="search"
              :resource-refs="searchAiResourceRefs"
              :scope-label="searchAiScopeLabel"
              :initial-input="searchAiInitialInput"
              :actions="searchAiActions"
              :show-prompt="false"
              :show-grounding="false"
              :auto-run-action-id="searchAiAutoRunActionId"
              :icon-src="icon.ai.organize"
              presentation="sidebar"
            />
            <PublicResourceReader
              v-else-if="inspectedResource?.origin === 'public'"
              :key="inspectedResource.id"
              :resource-id="inspectedResource.id"
              embedded
            />
            <ResourceInspectorPanel
              v-else
              :resource="inspectedResource"
              :icon-src="inspectedResourceIcon"
              :type-label="inspectedResource ? getSearchTypeLabel(t, inspectedResource.type) : ''"
              :preview="inspectedResourcePreview"
              :note-type-label="inspectedNoteTypeLabel"
              :publication-action="publication.action.value"
              :publication-busy="publication.busy.value"
              presentation="sidebar"
              @publication-action="publication.activate"
              @open="openItem"
              @read-archive="openBookmarkArchive"
              @analyze="openResourceAi"
              @inbox="(item) => handleItemMenu('addInbox', item)"
              @manage-tags="openSingleTagWorkspace"
              @delete="(item) => handleItemMenu('delete', item)"
            />
          </aside>
        </section>
      </div>
    </ResourcePageShell>

    <BDrawer
      v-if="bookmark.isMobile"
      :open="mobileFilterVisible"
      :title="t('resourceCenter.mobileFiltersTitle')"
      placement="bottom"
      height="min(76dvh, 640px)"
      body-padding="14px 16px max(18px, env(safe-area-inset-bottom))"
      @close="mobileFilterVisible = false"
    >
      <div class="mobile-filter-drawer">
        <div class="mobile-filter-field mobile-filter-search">
          <label class="mobile-filter-label" for="mobile-filter-search-input">
            {{ t('resourceCenter.searchFieldLabel') }}
          </label>
          <BInput
            id="mobile-filter-search-input"
            v-model:value="queryState.keyword"
            :placeholder="t('resourceCenter.searchPlaceholder')"
            height="40px"
            clearable
            @input="syncQueryDebounced"
            @enter="submitSearch"
          >
            <template #prefix>
              <SvgIcon :src="icon.navigation.search" size="15" aria-hidden="true" />
            </template>
          </BInput>
        </div>

        <div class="mobile-filter-section">
          <span class="mobile-filter-label">{{ t('resourceCenter.typeFilter') }}</span>
          <div class="mobile-filter-types">
            <BButton
              v-for="type in SEARCH_CENTER_TYPE_LIST"
              :key="type"
              class="mobile-filter-type"
              :class="{ active: isTypeSelected(type) }"
              :aria-pressed="isTypeSelected(type)"
              @click="toggleTypeFilter(type)"
            >
              <span class="filter-dot" :class="`filter-dot--${type}`" aria-hidden="true"></span>
              <span>{{ getSearchTypeLabel(t, type) }}</span>
              <span class="filter-count">{{ summaryTotals[type] || 0 }}</span>
            </BButton>
          </div>
        </div>

        <div class="mobile-filter-field">
          <span class="mobile-filter-label">{{ t('resourceCenter.sort.label') }}</span>
          <BSelect
            class="mobile-filter-select"
            :options="sortOptions"
            v-model:value="queryState.sort"
            @change="applyQueryState('切换排序')"
          />
        </div>

        <div class="mobile-filter-field">
          <span class="mobile-filter-label">{{ t('resourceCenter.date.label') }}</span>
          <BSelect
            class="mobile-filter-select"
            :options="dateOptions"
            v-model:value="queryState.date"
            @change="applyQueryState('筛选时间范围')"
          />
        </div>

        <div class="mobile-filter-section">
          <span class="mobile-filter-label">{{ t('resourceCenter.resourceState') }}</span>
          <BButton
            class="tagless-btn mobile-filter-toggle"
            :class="{ active: queryState.untagged }"
            @click="toggleUntagged"
          >
            {{ t('resourceCenter.untagged') }}
          </BButton>
        </div>

        <div v-if="tagOptions.length" class="mobile-filter-section">
          <span class="mobile-filter-label">{{ t('resourceCenter.tagFilter') }}</span>
          <BInput v-model:value="tagSearch" :placeholder="t('resourceCenter.tagSearchPlaceholder')" clearable />
          <div class="mobile-filter-tags">
            <ResourceTagChip
              v-for="tag in filteredTagOptions"
              :key="tag"
              :tag="{ name: tag }"
              class="tag-chip"
              size="medium"
              interactive
              :selected="queryState.tags.includes(tag)"
              show-selected-indicator
              @click="toggleTagFilter(tag)"
            />
          </div>
        </div>

        <div class="mobile-filter-footer">
          <BButton :disabled="!hasActiveAdvancedFilters" @click="clearAdvancedFilters">
            {{ t('resourceCenter.clearFilters') }}
          </BButton>
          <BButton type="primary" @click="mobileFilterVisible = false">{{ t('common.confirm') }}</BButton>
        </div>
      </div>
    </BDrawer>
    <BDrawer
      v-if="bookmark.isMobile"
      :open="mobileInspectorVisible"
      :title="t('resourceCenter.resourceDetails')"
      placement="bottom"
      height="min(82dvh, 720px)"
      body-padding="14px 16px max(16px, env(safe-area-inset-bottom))"
      @close="mobileInspectorVisible = false"
    >
      <PublicResourceReader
        v-if="inspectedResource?.origin === 'public'"
        :resource-id="inspectedResource.id"
        embedded
      />
      <ResourceInspectorPanel
        v-else
        :resource="inspectedResource"
        :icon-src="inspectedResourceIcon"
        :type-label="inspectedResource ? getSearchTypeLabel(t, inspectedResource.type) : ''"
        :preview="inspectedResourcePreview"
        :note-type-label="inspectedNoteTypeLabel"
        :publication-action="publication.action.value"
        :publication-busy="publication.busy.value"
        presentation="drawer"
        @publication-action="publication.activate"
        @open="openInspectedMobileResource"
        @read-archive="openBookmarkArchive"
        @analyze="openInspectedMobileAi"
        @inbox="(item) => handleItemMenu('addInbox', item)"
        @manage-tags="openSingleTagWorkspace"
        @delete="(item) => handleItemMenu('delete', item)"
      />
    </BDrawer>

    <BookmarkSnapshotModal
      v-if="archiveBookmarkId"
      v-model:visible="archiveVisible"
      :bookmark-id="archiveBookmarkId"
      :original-url="archiveOriginalUrl"
      read-only
      @read="onArchiveRead"
    />

    <ResourceBatchActionBar
      :range-selection="rangeSelection"
      selection-module="search"
      :selection-visible-count="selectionSession.visibleSelected.value"
      :open="batchMode"
      :mobile="bookmark.isMobile"
      :summary="batchActionSummary"
      :detail="batchActionDetail"
      :aria-label="t('resourceOutcome.batch.ariaLabel')"
      :clear-label="t('resourceOutcome.batch.clear')"
      :show-clear="selectedCount > 0"
      :show-mobile-primary="false"
      :primary-label="t('resourceOutcome.primaryAction')"
      :more-label="t('common.more')"
      :primary-disabled="allMatchingActive || !selectedCount"
      :primary-disabled-reason="batchPrimaryDisabledReason"
      @clear="clearBatchSelection"
      @more="mobileBatchActionsOpen = true"
      @primary="openBatchOutcomeDrawer"
    >
      <template #leading>
        <span class="batch-action-select-all" @click.stop>
          <BCheckbox
            controlled
            :checked="batchSelectAllChecked"
            :indeterminate="batchSelectAllIndeterminate"
            :disabled="!selectableVisibleItems.length || selectionStore.busy || viewState.loading || rangeSelection.selecting"
            :aria-label="batchSelectAllLabel"
            @change="handleBatchSelectAllChange"
          />
        </span>
      </template>
      <template #actions>
        <BButton
          :disabled="selectionStore.busy || viewState.loading || !batchResultTotal"
          @click="toggleSelectAllMatching()"
          >{{ t('resourceSelection.allMatching') }}</BButton
        >
        <BButton :disabled="!selectedCount" @click="batchAddToInbox">
          <SvgIcon :src="icon.contextMenu.inbox" size="16" aria-hidden="true" />
          {{ t('inbox.addExisting') }}
        </BButton>
        <BButton :disabled="!selectedCount" @click="manageBatchTags">
          <SvgIcon :src="icon.resource.tag" size="16" aria-hidden="true" />
          {{ t('resourceCenter.manageResourceTags') }}
        </BButton>
        <BButton class="batch-action-delete" :disabled="!selectedCount" @click="batchDelete">
          <SvgIcon :src="icon.table_delete" size="16" aria-hidden="true" />
          {{ t('resourceCenter.batch.delete') }}
        </BButton>
      </template>
    </ResourceBatchActionBar>

    <ResourceOutcomeDrawer
      v-model:open="outcomeDrawerOpen"
      :resources="outcomeResources"
      :quick-actions="searchOutcomeQuickActions"
      surface="search"
    />

    <MobilePageActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobileBatchActionsOpen"
      :title="batchActionSummary"
      :actions="mobileBatchActions"
      @action="handleMobileBatchAction"
    />
  </div>
</template>

<script setup lang="ts">
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import { vRangeSelect, vRangeSelectionScroll } from '@/directives/rangeSelection';
  import { usePublicResourceScope } from '@/store/publicResourceScope';
  import { useSearchResourcePublication } from '@/composables/useSearchResourcePublication';
  import { fetchCombinedSearch } from '@/api/publicResources';
  import { searchIdentityVersion } from '@/api/searchCache';
  import PublicSearchScopeControl from '@/components/publicResources/PublicSearchScopeControl.vue';
  import PublicResourceReader from '@/components/publicResources/PublicResourceReader.vue';
  import { useProjectResourceAction } from '@/composables/useProjectResourceAction';
  const { canJoinProject, joinProject } = useProjectResourceAction();
  import { useResourceSelection } from '@/composables/useResourceSelection';
  import { useResourceSelectionStore } from '@/store/resourceSelection';
  import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { captureResourceOpen } from '@/utils/resourceReuseRuntime';
  import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
  import { locateSearchResult, navigateToSearchResult } from '@/utils/globalSearchNavigation';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { useAndroidPullRefresh } from '@/composables/useAndroidPullRefresh';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import RightMenu from '@/components/base/RightMenu.vue';
  import icon from '@/config/icon.ts';
  import {
    batchAddSearchResourcesToInbox,
    batchDeleteSearchResources,
    clearGlobalSearchCache,
    fetchGlobalSearch,
    previewSearchBatchSelection,
    type BatchResourceItem,
    type BatchSelection,
    type BatchSelectionSummary,
    type SearchCursor,
    type SearchResultItem,
    type TagMatchItem,
  } from '@/api/search.ts';
  import { bookmarkStore, inboxStore, useUserStore } from '@/store';
  import { updatePreference } from '@/utils/savePreference';
  import { useI18n } from 'vue-i18n';
  import { recordOperation } from '@/api/commonApi.ts';
  import SearchResultItemComp from '@/components/searchCenter/SearchResultItem.vue';
  import {
    buildVisibleGroups,
    collectTagOptions,
    mapDisplayItems,
    type DisplaySearchItem,
    type ResourceDate,
    type ResourceSort,
    type ResourceView,
  } from '@/components/searchCenter/searchUtils.ts';
  import { getSearchTypeLabel, SEARCH_CENTER_TYPE_LIST } from '@/components/searchCenter/searchMeta.ts';
  import {
    isTaggableResourceType,
    TAGGABLE_RESOURCE_TYPES,
    type SearchCenterType,
    type GlobalSearchType,
    type TaggableResourceType,
  } from '@/utils/globalSearchTypes';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import { apiBasePost } from '@/http/request.ts';
  import { useInboxEnqueue } from '@/composables/useInboxEnqueue';
  import ResourceCenterSectionNav from '@/components/searchCenter/ResourceCenterSectionNav.vue';
  import ResourceCenterTopBar from '@/components/searchCenter/ResourceCenterTopBar.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import { isAiDocumentFileNameSupported } from '@lightnote/shared';
  import type { AiSkillResourceRef } from '@lightnote/shared/ai-skill-protocol';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { SEARCH_PAGE_SIZE, mergeResourcePage } from '@/utils/resourcePagination';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import TagMatchStrip from '@/components/searchCenter/TagMatchStrip.vue';
  import ResourceTagFilterPopover from '@/components/searchCenter/ResourceTagFilterPopover.vue';
  import ResourceInspectorPanel from '@/components/searchCenter/ResourceInspectorPanel.vue';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { findVerticalScrollContainer } from '@/utils/scrolling';
  import {
    trackSearchReturnNavigation,
    resolveSearchReturnPath,
    rememberSearchReturn,
    readSearchReturn,
    restoreSearchReturnPosition,
    consumeSearchReturn,
  } from '@/utils/searchReturnNavigation';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import ResourceOutcomeDrawer, {
    type ResourceOutcomeQuickAction,
    type ResourceOutcomeResource,
  } from '@/components/resourceActions/ResourceOutcomeDrawer.vue';
  import { aiResourceCountBucket, recordAiProductEvent } from '@/api/aiTelemetry';

  const BookmarkSnapshotModal = defineAsyncComponent(
    () => import('@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue'),
  );
  const SearchResultItem = SearchResultItemComp;
  const route = useRoute();
  const router = useRouter();
  const user = useUserStore();
  const publicScope = usePublicResourceScope();
  const publicSearchFailed = ref(false);
  const appendError = ref(false);
  const personalSummaryTotals = ref<Record<string, number>>({});
  let usingPersonalFallback = false;
  const searchReturnScope = computed(() => buildNoteDetailRequestScope(user));
  trackSearchReturnNavigation(router);
  const bookmark = bookmarkStore();
  const inbox = inboxStore();
  const { addResourcesToInbox } = useInboxEnqueue();
  const { t } = useI18n();

  const SEARCH_VIEW_STORAGE_KEY = 'resource-center-view-mode';
  const SEARCH_QUERY_KEYS = ['q', 'type', 'sort', 'view', 'tags', 'date', 'untagged', 'public'] as const;
  const SKELETON_DELAY_MS = 140;
  const syncTimer = ref<number | null>(null);
  const isRouteApplying = ref(false);
  const mobileFilterVisible = ref(false);
  const mobileInspectorVisible = ref(false);
  const archiveVisible = ref(false);
  const archiveBookmarkId = ref('');
  const archiveOriginalUrl = ref('');
  let archiveCapture: ReturnType<typeof captureResourceOpen> | null = null;
  let archiveOpenGeneration = 0;
  const mobileBatchActionsOpen = ref(false);
  const selectionStore = useResourceSelectionStore();
  const batchMode = computed({
    get: () => selectionStore.module === 'search',
    set: (value) => (value ? selectionStore.start('search', buildNoteDetailRequestScope(user)) : selectionStore.end()),
  });
  const tagSearch = ref('');
  const showLoadingSkeleton = ref(false);
  const scopeTypesExpanded = ref(true);
  const scopeStateExpanded = ref(true);
  const scopeTagsExpanded = ref(true);
  let skeletonTimer: number | null = null;
  const resultScrollRef = ref<HTMLElement | null>(null);

  /*
   * 下拉刷新。走 refreshData({ silent: true }):保留旧结果、不进骨架屏。
   * 刷新保留搜索关键词、类型/标签/时间筛选、排序与 URL 查询参数 ——
   * 它们都在 queryState 里,refreshData 只重取数据,不碰查询条件。
   */
  const pullRefresh = useAndroidPullRefresh({
    enabled: computed(() => !batchMode.value),
    externalBusy: computed(() => viewState.loading || viewState.loadingMore),
    getScrollContainer: () => resultScrollRef.value,
    onRefresh: () => refreshData({ silent: true }),
  });
  /*
   * 从后台切回来时补一次数据。提示走顶部那条全局进度条(App.vue),
   * 不让刷新按钮跟着转 —— 静默刷新不是用户点的,转圈会让人以为自己碰到了按钮。
   *
   * 与手动刷新并发是安全的:loadData 用 requestSeq 作废先发请求。
   */
  useForegroundRefresh({
    refresh: () => refreshData({ silent: true }),
    enabled: computed(() => !publicScope.included),
    // 批量选择中刷新会让已勾选的项消失,等用户退出批量模式再说。
    canRefresh: () => !batchMode.value && !viewState.loading && !viewState.loadingMore,
  });
  const resultLoadSentinel = ref<HTMLElement | null>(null);
  let resultLoadObserver: IntersectionObserver | null = null;
  let requestSeq = 0;
  const summaryTotals = ref<Record<GlobalSearchType, number>>({
    bookmark: 0,
    note: 0,
    file: 0,
    tag: 0,
    todo: 0,
  });

  const queryState = reactive<{
    keyword: string;
    type: SearchCenterType | 'all';
    types: SearchCenterType[];
    sort: ResourceSort;
    view: ResourceView;
    tags: string[];
    date: ResourceDate;
    untagged: boolean;
  }>({
    keyword: '',
    type: 'all',
    types: [],
    sort: 'updated',
    view:
      (user.preferences.resourceView as ResourceView) ||
      (localStorage.getItem(SEARCH_VIEW_STORAGE_KEY) as ResourceView) ||
      'card',
    tags: [],
    date: 'all',
    untagged: false,
  });

  const viewState = reactive<{
    loading: boolean;
    loadingMore: boolean;
    rawItems: SearchResultItem[];
    nextCursor: SearchCursor | null;
    hasMore: boolean;
    tagOptions: string[];
    tagMatches: TagMatchItem[];
    error: { message: string; requestId: string } | null;
  }>({
    loading: false,
    loadingMore: false,
    rawItems: [],
    nextCursor: null,
    hasMore: false,
    tagOptions: [],
    tagMatches: [],
    error: null,
  });

  const selectionSession = useResourceSelection(
    'search',
    computed(() => viewState.rawItems.filter((item) => item.origin !== 'public' && isTaggableResourceType(item.type))),
    undefined,
    computed(() => viewState.loading),
    () => loadData(true, SKELETON_DELAY_MS, false, true, true),
  );
  const selectedIds = selectionSession.ids;
  const searchAiVisible = ref(false);
  const outcomeDrawerOpen = ref(false);
  const outcomeResources = ref<ResourceOutcomeResource[]>([]);
  watch(outcomeDrawerOpen, (open) => {
    if (!open) selectionSession.finish();
  });
  const explicitSearchAiResourceContext = ref<{
    ref: AiSkillResourceRef;
    type: TaggableResourceType;
    title: string;
  } | null>(null);
  const allMatchingSummary = computed(() => selectionStore.query?.summary || null);
  const excludedSelectionIds = computed({
    get: () => (selectionStore.query?.excludedItems || []).map(getItemSelectionKey),
    set: (ids: string[]) => {
      if (selectionStore.query && !selectionStore.busy)
        selectionStore.query.excludedItems = ids.map(selectionItemFromKey).filter(Boolean);
    },
  });
  const selectionPreviewLoading = ref(false);

  // 移动端强制卡片视图:列表视图会把卡片撑得很宽导致横向滚动,且移动端列表/卡片无实质差异
  const effectiveView = computed<ResourceView>(() => (bookmark.isMobile ? 'card' : queryState.view));

  const sortOptions = computed(() => [
    { value: 'relevance', label: t('resourceCenter.sort.relevance') },
    { value: 'updated', label: t('resourceCenter.sort.updated') },
    { value: 'name', label: t('resourceCenter.sort.name') },
  ]);
  const dateOptions = computed(() => [
    { value: 'all', label: t('resourceCenter.date.all') },
    { value: '7d', label: t('resourceCenter.date.day7') },
    { value: '30d', label: t('resourceCenter.date.day30') },
    { value: '365d', label: t('resourceCenter.date.day365') },
  ]);

  const mappedItems = computed(() => mapDisplayItems(viewState.rawItems, queryState.keyword));
  // 当前没有可复用结果时立即展示骨架屏，避免请求完成前短暂落入“没有匹配内容”空状态。
  // 已经存在结果时仍保留延迟骨架，减少快速刷新造成的整块闪烁。
  const shouldShowLoadingSkeleton = computed(
    () => viewState.loading && (!viewState.rawItems.length || showLoadingSkeleton.value),
  );

  // 搜索结果始终按资源类型分组；每组内部沿用服务端返回的相关度/排序顺序，避免搜索后丢失分组标题。
  const visibleGroups = computed(() => buildVisibleGroups(mappedItems.value, selectedTypes.value));

  const allVisibleItems = computed(() => visibleGroups.value.flatMap((group) => group.items));
  const inspectedResourceKey = ref('');
  const inspectedResource = computed(
    () =>
      allVisibleItems.value.find((item) => getItemSelectionKey(item) === inspectedResourceKey.value) ||
      allVisibleItems.value[0] ||
      null,
  );
  const activeInspectedResourceKey = computed(() =>
    inspectedResource.value ? getItemSelectionKey(inspectedResource.value) : '',
  );
  const publication = useSearchResourcePublication(
    computed(() => {
      const item = inspectedResource.value;
      const inspectorVisible = bookmark.isMobile ? mobileInspectorVisible.value : !searchAiVisible.value;
      if (!inspectorVisible || !item || item.origin === 'public') return null;
      if (item.type !== 'bookmark' && (item.type !== 'note' || item.raw?.type === 'drawing')) return null;
      return { kind: item.type, sourceId: item.id, title: item.title };
    }),
  );
  const RESOURCE_INSPECTOR_ICONS: Record<SearchCenterType, string> = {
    todo: icon.todoWorkspace.checkSquare,
    bookmark: icon.resource.bookmark,
    note: icon.resource.note,
    file: icon.resource.file,
  };
  const inspectedResourceIcon = computed(() => {
    const type = inspectedResource.value?.type;
    return type && type !== 'tag' ? RESOURCE_INSPECTOR_ICONS[type] : icon.resource.bookmark;
  });
  function compactInspectorText(value: unknown, format = '') {
    const source = String(value || '');
    if (!source) return '';
    let text = source;
    if (format === 'html') {
      try {
        text = new DOMParser().parseFromString(source, 'text/html').body.textContent || '';
      } catch {
        text = source.replace(/<[^>]+>/g, ' ');
      }
    } else if (format === 'markdown') {
      text = source
        .replace(/\x60{3}[\s\S]*?\x60{3}/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^[#>*+\-]\s+/gm, ' ');
    }
    return text.replace(/\s+/g, ' ').trim().slice(0, 1800);
  }
  const inspectedResourcePreview = computed(() => {
    const item = inspectedResource.value;
    if (!item) return '-';
    const noteFormat = String(item.raw?.type || '').toLowerCase();
    const source = item.type === 'note' && noteFormat !== 'drawing' ? item.raw?.content : '';
    return (
      compactInspectorText(source, noteFormat) ||
      compactInspectorText(item.description || item.snippet || item.matchReason) ||
      '-'
    );
  });
  const inspectedNoteTypeLabel = computed(() => {
    const format = String(inspectedResource.value?.raw?.type || 'html').toLowerCase();
    const key = format === 'drawing' ? 'drawing' : format === 'markdown' || format === 'md' ? 'markdown' : 'html';
    return t('resourceCenter.noteTypes.' + key);
  });
  // 标签是筛选条件与空间导航，不进入资源勾选、批量处理或右侧检查器。
  const selectableVisibleItems = computed(() =>
    allVisibleItems.value.filter((item) => item.origin !== 'public' && isTaggableResourceType(item.type)),
  );
  const selectedTypes = computed<SearchCenterType[]>(() =>
    queryState.types.length ? queryState.types : [...SEARCH_CENTER_TYPE_LIST],
  );
  const batchTypes = computed(() => selectedTypes.value.filter(isTaggableResourceType));
  const batchResultTotal = computed(() =>
    batchTypes.value.reduce((sum, type) => sum + Number(personalSummaryTotals.value[type] || 0), 0),
  );
  watch(batchTypes, (types) => {
    if (!types.length) exitBatchMode();
  });
  const filteredResultTotal = computed(() =>
    selectedTypes.value.reduce((sum, type) => sum + Number(summaryTotals.value[type] || 0), 0),
  );
  const allMatchingActive = computed(() => allMatchingSummary.value?.mode === 'allMatching');
  const rangeSelection = useRangeSelection({
    active: batchMode,
    mobile: () => bookmark.isMobile,
    blocked: () => selectionStore.busy || viewState.loading || allMatchingActive.value || selectionStore.reviewOpen,
    groups: () =>
      visibleGroups.value.map((group) => ({
        id: group.type,
        keys: group.items
          .filter((item) => item.origin !== 'public' && isTaggableResourceType(item.type))
          .map(getItemSelectionKey),
      })),
    scope: () => JSON.stringify([queryState, selectionStore.session]),
    ...selectionSession.rangeOptions(),
  });
  const selectedCount = computed(() =>
    allMatchingActive.value
      ? Math.max(0, Number(allMatchingSummary.value?.total || 0) - excludedSelectionIds.value.length)
      : selectedIds.value.length,
  );
  const batchSelectAllChecked = computed(() =>
    allMatchingActive.value
      ? selectableVisibleItems.value.length > 0 && selectableVisibleItems.value.every(isItemSelected)
      : selectionSession.allVisible.value,
  );
  const batchSelectAllIndeterminate = computed(() =>
    allMatchingActive.value
      ? selectableVisibleItems.value.some(isItemSelected) && !batchSelectAllChecked.value
      : selectionSession.someVisible.value,
  );
  const batchSelectAllLabel = computed(() =>
    t(batchSelectAllChecked.value ? 'resourceOutcome.batch.unselectAll' : 'resourceOutcome.batch.selectAll'),
  );
  const selectedExplicitItems = selectionSession.items;
  const batchActionSummary = computed(() => {
    if (allMatchingActive.value) {
      return t('resourceCenter.batch.allMatchingSelected', { count: selectedCount.value });
    }
    return selectedCount.value
      ? t('resourceCenter.batch.selectedCount', { count: selectedCount.value })
      : t('resourceOutcome.batch.selectResources');
  });
  const batchActionDetail = computed(() => {
    if (allMatchingActive.value) return t('resourceOutcome.batch.allMatchingDetail');
    const counts = selectedExplicitItems.value.reduce<Record<TaggableResourceType, number>>(
      (result, item) => {
        result[item.type] += 1;
        return result;
      },
      { bookmark: 0, note: 0, file: 0 },
    );
    return TAGGABLE_RESOURCE_TYPES.filter((type) => counts[type])
      .map((type) => t('resourceOutcome.typeCount', { type: getSearchTypeLabel(t, type), count: counts[type] }))
      .join(' · ');
  });
  const batchPrimaryDisabledReason = computed(() => {
    if (allMatchingActive.value) return t('resourceCenter.batch.aiExplicitOnly');
    if (!selectedCount.value) return t('resourceOutcome.batch.selectFirst');
    return '';
  });
  const mobileBatchActions = computed<MobilePageActionItem[]>(() => [
    {
      key: 'allMatching',
      label: t('resourceSelection.allMatching'),
      icon: icon.filterPanel.check,
      disabled: selectionStore.busy || viewState.loading || !batchResultTotal.value,
    },
    {
      key: 'outcome',
      label: t('resourceOutcome.primaryAction'),
      icon: icon.common.magicWand,
      disabled: allMatchingActive.value || selectedCount.value < 1,
      description: batchPrimaryDisabledReason.value || undefined,
    },
    {
      key: 'clear',
      label: t('resourceOutcome.batch.clear'),
      icon: icon.common.close,
      disabled: selectedCount.value < 1,
    },
    {
      key: 'inbox',
      label: t('inbox.addExisting'),
      icon: icon.contextMenu.inbox,
      disabled: selectedCount.value < 1,
    },
    {
      key: 'manageTags',
      label: t('resourceCenter.manageResourceTags'),
      icon: icon.resource.tag,
      disabled: selectedCount.value < 1,
    },
    {
      key: 'delete',
      label: t('resourceCenter.batch.delete'),
      icon: icon.table_delete,
      danger: true,
      dividerBefore: true,
      disabled: selectedCount.value < 1,
    },
  ]);
  const searchOutcomeQuickActions = computed<ResourceOutcomeQuickAction[]>(() => [
    {
      id: 'summarize',
      label: t('ai.entry.summarizeSelected'),
      description: t('resourceOutcome.quickSummaryDescription'),
      skillId: 'search.summarize_selected',
      input: { instruction: t('ai.entry.summarizeSelectedInstruction') },
      minItems: 1,
      maxItems: 10,
      supportedTypes: ['bookmark', 'note', 'file'],
      requireReadable: true,
      icon: icon.ai.materials,
      generatedNoteTitle: t('resourceOutcome.quickGeneratedNoteTitle'),
    },
    {
      id: 'compare',
      label: t('ai.entry.compareSelected'),
      description: t('resourceOutcome.quickCompareDescription'),
      skillId: 'search.compare_selected',
      input: { instruction: t('ai.entry.compareSelectedInstruction') },
      minItems: 2,
      maxItems: 10,
      supportedTypes: ['bookmark', 'note', 'file'],
      requireReadable: true,
      icon: icon.toolbox.comparison,
      generatedNoteTitle: t('resourceOutcome.quickGeneratedNoteTitle'),
    },
  ]);
  const tagOptions = computed(() => {
    const options = [
      ...new Set(viewState.tagOptions.length ? viewState.tagOptions : collectTagOptions(mappedItems.value)),
    ];
    const optionSet = new Set(options);
    // 浮层打开期间必须保持原有顺序；选中项跳到首位会让鼠标下方的目标瞬间换位。
    return [...options, ...queryState.tags.filter((tag) => !optionSet.has(tag))];
  });
  const filteredTagOptions = computed(() => {
    const keyword = tagSearch.value.trim().toLocaleLowerCase();
    return keyword ? tagOptions.value.filter((tag) => tag.toLocaleLowerCase().includes(keyword)) : tagOptions.value;
  });
  const selectedSearchAiResourceRefs = computed<AiSkillResourceRef[]>(() =>
    selectionSession.items.value.map((item) => ({
      type: item.type as AiSkillResourceRef['type'],
      id: String(item.id),
    })),
  );
  const searchAiResourceRefs = computed<AiSkillResourceRef[]>(() =>
    explicitSearchAiResourceContext.value
      ? [explicitSearchAiResourceContext.value.ref]
      : selectedSearchAiResourceRefs.value,
  );
  const searchAiInitialInput = computed<Record<string, unknown>>(() => ({}));
  const searchAiScopeLabel = computed(() => {
    const resource = explicitSearchAiResourceContext.value;
    if (resource) {
      return t('ai.entry.resourceScope', {
        type: getSearchTypeLabel(t, resource.type),
        title: resource.title || t('inbox.untitled'),
      });
    }
    return searchAiResourceRefs.value.length
      ? t('ai.entry.selectedScope', { count: searchAiResourceRefs.value.length })
      : '';
  });
  const searchAiInitialPrompt = computed(() => {
    const resource = explicitSearchAiResourceContext.value;
    if (!resource) return '';
    return t('ai.entry.analyzeResourcePrompt', {
      type: getSearchTypeLabel(t, resource.type),
      title: resource.title || t('inbox.untitled'),
    });
  });
  const searchAiAutoRunActionId = computed(() => {
    if (explicitSearchAiResourceContext.value) return 'analyze';
    return searchAiResourceRefs.value.length === 1 ? 'summarize' : '';
  });
  const searchAiActions = computed(() => {
    const actions: Array<{
      id: string;
      label: string;
      skillId: string;
      input: Record<string, unknown>;
    }> = [];
    if (explicitSearchAiResourceContext.value) {
      actions.push({
        id: 'analyze',
        label: t('ai.entry.analyzeAgain'),
        skillId: 'search.summarize_selected',
        input: { instruction: searchAiInitialPrompt.value },
      });
    } else if (searchAiResourceRefs.value.length) {
      actions.push({
        id: 'summarize',
        label: t('ai.entry.summarizeSelected'),
        skillId: 'search.summarize_selected',
        input: { instruction: t('ai.entry.summarizeSelectedInstruction') },
      });
    }
    if (!explicitSearchAiResourceContext.value && searchAiResourceRefs.value.length >= 2) {
      actions.push({
        id: 'compare',
        label: t('ai.entry.compareSelected'),
        skillId: 'search.compare_selected',
        input: { instruction: t('ai.entry.compareSelectedInstruction') },
      });
    }
    return actions;
  });
  const hasActiveAdvancedFilters = computed(
    () =>
      queryState.tags.length > 0 ||
      queryState.date !== 'all' ||
      queryState.untagged ||
      queryState.types.length > 0 ||
      queryState.sort !== defaultSortForKeyword(queryState.keyword),
  );
  const mobileActiveFilterCount = computed(
    () =>
      queryState.tags.length +
      Number(queryState.date !== 'all') +
      Number(queryState.untagged) +
      // 类型 Tab 已收进抽屉，类型条件计入「筛选 N」角标
      Number(queryState.types.length > 0) +
      Number(queryState.sort !== defaultSortForKeyword(queryState.keyword)),
  );

  const typeFilters = computed(() => [
    {
      value: 'all' as const,
      label: t('resourceCenter.types.allResults'),
      count: SEARCH_CENTER_TYPE_LIST.reduce((sum, type) => sum + Number(summaryTotals.value[type] || 0), 0),
    },
    ...SEARCH_CENTER_TYPE_LIST.map((type) => ({
      value: type,
      label: getSearchTypeLabel(t, type),
      count: summaryTotals.value[type],
    })),
  ]);

  const desktopTypeSummary = computed(() => {
    if (!queryState.types.length) {
      return {
        ...typeFilters.value[0],
        label: queryState.keyword.trim() ? t('resourceCenter.results') : t('resourceCenter.recentContent'),
      };
    }
    if (queryState.types.length === 1) {
      return typeFilters.value.find((item) => item.value === queryState.types[0]) || typeFilters.value[0];
    }
    return {
      value: 'all' as const,
      label: t('resourceCenter.types.selectedCount', { count: queryState.types.length }),
      count: filteredResultTotal.value,
    };
  });
  // 类型 Tab 移入抽屉后，这里承担「结果总数 + 各类型数量」的概览职责
  const mobileResultSubtitle = computed(() => {
    const total = t('resourceCenter.totalCount', { count: filteredResultTotal.value });
    const breakdown = selectedTypes.value
      .filter((type) => Number(summaryTotals.value[type] || 0) > 0)
      .map((type) => `${getSearchTypeLabel(t, type)} ${summaryTotals.value[type]}`)
      .join(' · ');
    return breakdown ? `${total} · ${breakdown}` : total;
  });
  function menuForSearchItem(item: DisplaySearchItem) {
    const openItem = {
      key: 'open',
      label: t(item.type === 'todo' ? 'resourceCenter.todo.open' : 'resourceCenter.openResource'),
      icon: icon.noteTree.openPage,
    };
    if (item.origin === 'public' || item.type === 'todo') return [openItem];
    const deleteItem = {
      key: 'delete',
      label: t('common.delete'),
      icon: icon.table_delete,
      danger: true,
    };
    return [
      openItem,
      ...(item.type === 'bookmark'
        ? [{ key: 'readArchive', label: t('resourceCenter.readArchive'), icon: icon.bookmarkManage.snapshot }]
        : []),
      ...(item.type === 'file'
        ? [{ key: 'locate', label: t('resourceCenter.locateFile'), icon: icon.toolbox.locate }]
        : []),
      { key: 'resource-open-divider', divider: true },
      ...(canJoinProject.value
        ? [{ key: 'joinProject', label: t('toolbox.project.join'), icon: icon.toolbox.research }]
        : []),
      { key: 'ai', label: t('resourceCenter.analyzeResourceMenu'), icon: icon.ai.organize },
      { key: 'addInbox', label: t('inbox.addExisting'), icon: icon.contextMenu.inbox },
      { key: 'resource-actions-divider', divider: true },
      deleteItem,
    ];
  }

  function isTypeFilterActive(type: SearchCenterType | 'all') {
    return type === 'all' ? queryState.types.length === 0 : queryState.types.includes(type);
  }

  // 抽屉里的类型是多选：空数组表示全选（与 URL 协议一致），
  // 取消最后一个会让结果永远为空，因此忽略这次点击而不是清空。
  function isTypeSelected(type: SearchCenterType) {
    return queryState.types.length === 0 || queryState.types.includes(type);
  }

  function toggleTypeFilter(type: SearchCenterType) {
    const selected = new Set(queryState.types.length ? queryState.types : SEARCH_CENTER_TYPE_LIST);
    if (selected.has(type)) selected.delete(type);
    else selected.add(type);
    const next = SEARCH_CENTER_TYPE_LIST.filter((item) => selected.has(item));
    if (!next.length) return;
    queryState.types = next.length === SEARCH_CENTER_TYPE_LIST.length ? [] : next;
    applyQueryState('筛选资源类型');
  }

  function parseTypes(value: unknown): SearchCenterType[] {
    const raw = Array.isArray(value) ? String(value[0] || '') : String(value || '');
    const types = [...new Set(raw.split(',').map((item) => item.trim()))].filter((item) =>
      SEARCH_CENTER_TYPE_LIST.includes(item as SearchCenterType),
    ) as SearchCenterType[];
    return types.length === SEARCH_CENTER_TYPE_LIST.length
      ? []
      : SEARCH_CENTER_TYPE_LIST.filter((type) => types.includes(type));
  }

  function defaultSortForKeyword(keyword: string): ResourceSort {
    return keyword.trim() ? 'relevance' : 'updated';
  }

  function parseSort(value: unknown, keyword: string): ResourceSort {
    // 浏览模式默认最近更新；输入关键词后默认相关度。URL 只记录用户显式偏离当前默认值的选择。
    const fallback = defaultSortForKeyword(keyword);
    const raw = String(value || fallback);
    return ['relevance', 'updated', 'name'].includes(raw) ? (raw as ResourceSort) : fallback;
  }

  function parseView(value: unknown): ResourceView {
    // URL 未带 view 时回退到用户偏好(设置页「资源中心视图」),再回退独立缓存,最后卡片——与 parseSort 对齐。
    // 此前漏了 user.preferences.resourceView:route 同步(line ~490 用 parseView 覆盖 queryState.view)时读不到设置值,
    // 刷新便退回陈旧的独立缓存 SEARCH_VIEW_STORAGE_KEY,表现为「设置改列表、刷新资源中心仍是卡片」。
    const fallback =
      (user.preferences.resourceView as ResourceView) ||
      (localStorage.getItem(SEARCH_VIEW_STORAGE_KEY) as ResourceView) ||
      'card';
    const raw = String(value || fallback);
    return raw === 'list' ? 'list' : 'card';
  }

  function parseDate(value: unknown): ResourceDate {
    const raw = String(value || 'all');
    return ['all', '7d', '30d', '365d'].includes(raw) ? (raw as ResourceDate) : 'all';
  }

  function parseTags(value: unknown): string[] {
    const raw = Array.isArray(value) ? String(value[0] || '') : String(value || '');
    if (!raw) return [];
    return raw
      .split(',')
      .map((tag) => {
        try {
          return decodeURIComponent(tag).trim();
        } catch (error) {
          return tag.trim();
        }
      })
      .filter(Boolean)
      .slice(0, 24);
  }

  function normalizeItemType(input: unknown): SearchCenterType | null {
    const raw = String(input || '').trim();
    if (SEARCH_CENTER_TYPE_LIST.includes(raw as SearchCenterType)) return raw as SearchCenterType;
    return null;
  }

  function normalizeSearchItem(rawItem: any): SearchResultItem | null {
    if (!rawItem || typeof rawItem !== 'object') return null;
    const type = normalizeItemType(rawItem.type || rawItem.resourceType || rawItem.itemType);
    const id = String(rawItem.id || rawItem.resourceId || '').trim();
    if (!type || !id) return null;
    return {
      id,
      type,
      origin: rawItem.origin === 'public' ? 'public' : 'personal',
      publicResource: rawItem.origin === 'public' ? rawItem.publicResource : undefined,
      title: String(rawItem.title || rawItem.name || rawItem.fileName || rawItem.label || '').trim(),
      description: String(rawItem.description || rawItem.desc || '').trim(),
      extra: rawItem.extra ? String(rawItem.extra) : '',
      category: rawItem.category,
      url: rawItem.url,
      route: rawItem.route,
      iconUrl: rawItem.iconUrl,
      tags: Array.isArray(rawItem.tags) ? rawItem.tags : [],
      matchReason: rawItem.matchReason ? String(rawItem.matchReason) : undefined,
      snippet: rawItem.snippet ? String(rawItem.snippet) : undefined,
      status: rawItem.status,
      priority: rawItem.priority,
      dueAt: rawItem.dueAt,
      completedAt: rawItem.completedAt,
      referenceCount: rawItem.referenceCount,
      raw: rawItem.raw || rawItem,
    };
  }

  function getItemSelectionKey(item: { id: string; type: GlobalSearchType; origin?: string }) {
    return item.origin === 'public' ? `public:${item.type}:${item.id}` : `${item.type}:${item.id}`;
  }

  function applyRouteState(resetPublic = false) {
    isRouteApplying.value = true;
    try {
      if (resetPublic) publicScope.restoreIncluded();
      else if (route.query.public !== undefined) publicScope.setIncluded(String(route.query.public) === '1');
      queryState.keyword = Array.isArray(route.query.q) ? String(route.query.q[0] || '') : String(route.query.q || '');
      queryState.types = parseTypes(route.query.type);
      queryState.type = queryState.types.length === 1 ? queryState.types[0] : 'all';
      queryState.sort = parseSort(
        Array.isArray(route.query.sort) ? route.query.sort[0] : route.query.sort,
        queryState.keyword,
      );
      queryState.view = parseView(Array.isArray(route.query.view) ? route.query.view[0] : route.query.view);
      queryState.tags = parseTags(route.query.tags);
      queryState.date = parseDate(Array.isArray(route.query.date) ? route.query.date[0] : route.query.date);
      const untaggedRaw = Array.isArray(route.query.untagged) ? route.query.untagged[0] : route.query.untagged;
      queryState.untagged = String(untaggedRaw || '0') === '1';
    } finally {
      isRouteApplying.value = false;
    }
  }

  function buildQueryPayload() {
    const q = queryState.keyword.trim();
    return {
      ...(publicScope.included || route.query.public !== undefined ? { public: publicScope.included ? '1' : '0' } : {}),
      ...(q ? { q } : {}),
      ...(queryState.types.length ? { type: queryState.types.join(',') } : {}),
      ...(queryState.sort !== defaultSortForKeyword(q) ? { sort: queryState.sort } : {}),
      ...(queryState.view !== 'card' ? { view: queryState.view } : {}),
      // vue-router 会负责查询参数编码；这里保留原值，避免中文标签被二次编码且刷新后失效。
      ...(queryState.tags.length ? { tags: queryState.tags.join(',') } : {}),
      ...(queryState.date !== 'all' ? { date: queryState.date } : {}),
      ...(queryState.untagged ? { untagged: '1' } : {}),
    };
  }

  function normalizeQueryValue(value: unknown): string {
    if (Array.isArray(value)) return String(value[0] || '');
    if (value === undefined || value === null) return '';
    return String(value);
  }

  function readCurrentSearchQuery() {
    const current: Record<string, string> = {};
    SEARCH_QUERY_KEYS.forEach((key) => {
      const value = normalizeQueryValue(route.query[key]);
      if (value) current[key] = value;
    });
    return current;
  }

  function isSameSearchQuery(nextQuery: Record<string, string>) {
    const current = readCurrentSearchQuery();
    const nextKeys = Object.keys(nextQuery).sort();
    const currentKeys = Object.keys(current).sort();
    if (nextKeys.length !== currentKeys.length) return false;
    return nextKeys.every((key, index) => key === currentKeys[index] && nextQuery[key] === current[key]);
  }

  function normalizeSearchResultItems(res: { items?: unknown[]; groups?: unknown[] }) {
    const directItems = Array.isArray(res.items) ? res.items : [];
    const groupItems = Array.isArray(res.groups) ? res.groups.flatMap((group: any) => group?.items || []) : [];
    const rawMergedItems = (directItems.length ? directItems : groupItems).map((item) => normalizeSearchItem(item));
    return (rawMergedItems.filter(Boolean) as SearchResultItem[]).filter(
      (item) => item.type !== 'tag' && SEARCH_CENTER_TYPE_LIST.includes(item.type),
    );
  }

  async function fetchSearchPage(
    keyword: string,
    pageSize: number,
    force: boolean,
    query: Parameters<typeof fetchGlobalSearch>[3],
    seq: number,
    append = false,
  ) {
    if (publicScope.included && publicScope.caps.enabled && !usingPersonalFallback) {
      try {
        return await fetchCombinedSearch(keyword, { ...query, pageSize }, undefined, { activity: append ? 'incremental' : 'foreground' });
      } catch (error) {
        if (seq !== requestSeq) throw error;
        publicSearchFailed.value = true;
        if (query?.cursor) {
          viewState.hasMore = false;
          throw error;
        }
        usingPersonalFallback = true;
      }
    }
    const result = await fetchGlobalSearch(keyword, pageSize, force, query, { activity: append ? 'incremental' : 'foreground' });
    return { ...result, publicSearchFailed: usingPersonalFallback };
  }

  /**
   * @param silent 下拉刷新用：不进 loading、不排骨架屏定时器，旧结果留在屏幕上，
   *   顶部指示器负责表达进度。游标仍要重置（刷新等于回到第一页），
   *   但 rawItems 不清空，请求失败时结果原样保留。
   */
  async function loadData(
    force = false,
    skeletonDelayMs = SKELETON_DELAY_MS,
    append = false,
    silent = false,
    preserveLoaded = false,
  ) {
    const returnSnapshot = !append
      ? readSearchReturn(searchReturnScope.value, route.fullPath, effectiveView.value)
      : null;
    const loadedCount = returnSnapshot?.loadedCount ?? (preserveLoaded ? viewState.rawItems.length : 0);
    if (append && (viewState.loading || viewState.loadingMore || !viewState.hasMore)) return false;
    const seq = append ? requestSeq : ++requestSeq;
    if (!append) {
      appendError.value = false;
      usingPersonalFallback = false;
      publicSearchFailed.value = false;
      if (silent && publicScope.included)
        viewState.rawItems = viewState.rawItems.filter((item) => item.origin !== 'public');
    }
    const previousPagination =
      silent && !append
        ? {
            nextCursor: viewState.nextCursor,
            hasMore: viewState.hasMore,
          }
        : null;
    let loadSucceeded = false;
    if (append) {
      appendError.value = false;
      viewState.loadingMore = true;
    } else if (silent) {
      viewState.loadingMore = false;
      viewState.nextCursor = null;
      viewState.hasMore = false;
    } else {
      viewState.loading = true;
      viewState.loadingMore = false;
      viewState.error = null;
      viewState.nextCursor = null;
      viewState.hasMore = false;
      showLoadingSkeleton.value = false;
      if (skeletonTimer !== null) window.clearTimeout(skeletonTimer);
      skeletonTimer = window.setTimeout(() => {
        if (seq === requestSeq && viewState.loading) showLoadingSkeleton.value = true;
      }, skeletonDelayMs);
    }
    try {
      await publicScope.ensure();
      if (seq !== requestSeq) return false;
      const res = await fetchSearchPage(
        queryState.keyword,
        SEARCH_PAGE_SIZE,
        force || Boolean(returnSnapshot),
        {
          type: queryState.types.length === 1 ? queryState.types[0] : 'all',
          types: selectedTypes.value,
          sort: queryState.sort,
          date: queryState.date,
          tags: queryState.tags,
          untagged: queryState.untagged,
          paginationMode: 'ordered',
          cursor: append ? viewState.nextCursor : null,
          includeMetadata: !append,
          separateTagMatches: true,
        },
        seq,
        append,
      );
      if (preserveLoaded || returnSnapshot) {
        const refreshedItems = normalizeSearchResultItems(res);
        while (res.hasMore && res.nextCursor && refreshedItems.length < loadedCount) {
          if (seq !== requestSeq) return false;
          const next = await fetchSearchPage(
            queryState.keyword,
            SEARCH_PAGE_SIZE,
            true,
            {
              type: queryState.types.length === 1 ? queryState.types[0] : 'all',
              types: selectedTypes.value,
              sort: queryState.sort,
              date: queryState.date,
              tags: queryState.tags,
              untagged: queryState.untagged,
              paginationMode: 'ordered',
              cursor: res.nextCursor,
              includeMetadata: false,
              separateTagMatches: true,
            },
            seq,
          );
          if (seq !== requestSeq) return false;
          refreshedItems.push(...normalizeSearchResultItems(next));
          const unchangedCursor = res.nextCursor === next.nextCursor;
          res.nextCursor = next.nextCursor;
          res.hasMore = next.hasMore;
          if (unchangedCursor) break;
        }
        res.items = refreshedItems;
      }
      if (seq !== requestSeq) return false;
      const normalizedItems = normalizeSearchResultItems(res);
      viewState.rawItems = append
        ? mergeResourcePage(viewState.rawItems, normalizedItems, (item) => getItemSelectionKey(item))
        : normalizedItems;
      viewState.nextCursor = res.nextCursor || null;
      viewState.hasMore = Boolean(res.hasMore);
      if (Array.isArray(res.tagOptions)) viewState.tagOptions = res.tagOptions;
      if (!append) viewState.tagMatches = queryState.keyword.trim() ? res.tagMatches || [] : [];
      if (res.typeTotals) personalSummaryTotals.value = { ...(res.personalTypeTotals || res.typeTotals) };
      if (res.typeTotals) {
        summaryTotals.value = {
          bookmark: Number(res.typeTotals.bookmark || 0),
          note: Number(res.typeTotals.note || 0),
          file: Number(res.typeTotals.file || 0),
          tag: Number(res.typeTotals.tag || 0),
          todo: Number(res.typeTotals.todo || 0),
        };
      }

      if (returnSnapshot) {
        // The real result nodes must replace the loading skeleton before measuring anchors.
        viewState.loading = false;
        showLoadingSkeleton.value = false;
        await nextTick();
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (
          seq !== requestSeq ||
          searchReturnScope.value !== returnSnapshot.scope ||
          route.fullPath !== returnSnapshot.path
        )
          return false;
        inspectedResourceKey.value = returnSnapshot.inspectedKey;
        const container = resultScrollContainer();
        if (container) {
          restoreSearchReturnPosition(container, returnSnapshot);
          consumeSearchReturn(returnSnapshot);
        }
      }

      loadSucceeded = true;
      return true;
    } catch (error) {
      if (seq !== requestSeq) return false;
      if (append) {
        viewState.hasMore = false;
        appendError.value = true;
      }
      const requestError = error as Error & { requestId?: string };
      // 静默刷新失败必须保留旧结果:下拉一下就把列表清成错误态,比不刷新更糟
      if (!append && !silent) {
        viewState.rawItems = [];
        viewState.tagMatches = [];
        summaryTotals.value = { bookmark: 0, note: 0, file: 0, tag: 0, todo: 0 };
        viewState.error = {
          message: requestError.message || t('common.requestFailedDescription'),
          requestId: String(requestError.requestId || ''),
        };
        // 请求层已经展示一次失败消息；这里保留可恢复的页内错误态，避免重复 Toast。
      }
      // 抛回给下拉刷新的调用方，由它统一提示；按钮刷新路径已在上面提示过
      if (silent) {
        if (publicScope.included) {
          // A mixed cursor must never be reused after falling back to the personal protocol.
          viewState.nextCursor = null;
          viewState.hasMore = false;
          appendError.value = false;
          summaryTotals.value = {
            bookmark: Number(personalSummaryTotals.value.bookmark || 0),
            note: Number(personalSummaryTotals.value.note || 0),
            file: Number(personalSummaryTotals.value.file || 0),
            tag: Number(personalSummaryTotals.value.tag || 0),
            todo: Number(personalSummaryTotals.value.todo || 0),
          };
        } else if (previousPagination) {
          viewState.nextCursor = previousPagination.nextCursor;
          viewState.hasMore = previousPagination.hasMore;
        }
        throw error;
      }
      return false;
    } finally {
      if (seq === requestSeq) {
        if (skeletonTimer !== null) window.clearTimeout(skeletonTimer);
        skeletonTimer = null;
        showLoadingSkeleton.value = false;
        viewState.loading = false;
        viewState.loadingMore = false;
        if (loadSucceeded) void setupResultLoadObserver();
      }
    }
  }

  function retryMoreResults() {
    viewState.hasMore = true;
    return loadMoreResults();
  }
  function loadMoreResults() {
    return loadData(false, 0, true);
  }

  async function setupResultLoadObserver() {
    resultLoadObserver?.disconnect();
    await nextTick();
    const sentinel = resultLoadSentinel.value;
    const root = resultScrollRef.value;
    if (!sentinel || !root) return;
    resultLoadObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMoreResults();
      },
      { root, rootMargin: '0px 0px 420px', threshold: 0 },
    );
    resultLoadObserver.observe(sentinel);
  }

  function syncQueryNow() {
    const query = buildQueryPayload();
    if (isSameSearchQuery(query)) {
      viewState.loading = false;
      return;
    }
    viewState.loading = true;
    router.replace({ path: '/search', query });
  }

  function reconcileImplicitSortForKeyword() {
    const routeKeyword = normalizeQueryValue(route.query.q);
    const routeHasExplicitSort = Boolean(normalizeQueryValue(route.query.sort));
    if (routeHasExplicitSort) return;
    if (queryState.sort === defaultSortForKeyword(routeKeyword)) {
      queryState.sort = defaultSortForKeyword(queryState.keyword);
    }
  }

  function syncQueryDebounced() {
    if (syncTimer.value) clearTimeout(syncTimer.value);
    reconcileImplicitSortForKeyword();
    viewState.loading = true;
    syncTimer.value = window.setTimeout(syncQueryNow, 250);
  }

  function openPublications() {
    recordOperation({ module: '公开管理', operation: '进入公开管理【资源中心】' });
    void router.push('/search/publications');
  }

  function applyQueryState(operation: string) {
    recordOperation({ module: '资源中心', operation });
    syncQueryNow();
  }

  function clearBatchSelection() {
    selectionSession.clear();
  }

  function submitSearch() {
    reconcileImplicitSortForKeyword();
    const q = queryState.keyword.trim();
    if (q) {
      recordOperation({ module: '资源中心', operation: '搜索资源' });
    }
    syncQueryNow();
  }

  function selectDesktopType(type: SearchCenterType | 'all') {
    if (isTypeFilterActive(type) && (type === 'all' || queryState.types.length === 1)) return;
    queryState.types = type === 'all' ? [] : [type];
    queryState.type = type;
    applyQueryState(`切换资源类型【${getSearchTypeLabel(t, type)}】`);
  }

  function openTagMatch(item: TagMatchItem) {
    recordOperation({ module: '资源中心', operation: '打开匹配标签' });
    void router.push(item.route || `/tag/${encodeURIComponent(item.id)}`);
  }

  function inspectResource(item: DisplaySearchItem) {
    inspectedResourceKey.value = getItemSelectionKey(item);
  }

  function handleResultOpen(item: DisplaySearchItem) {
    if (item.origin === 'public' && bookmark.isMobile) {
      openItem(item);
      return;
    }

    if (bookmark.isMobile) {
      inspectResource(item);
      closeSearchAi();
      mobileInspectorVisible.value = true;
      return;
    }
    inspectResource(item);
    closeSearchAi();
  }

  function setView(view: ResourceView) {
    if (queryState.view === view) return;
    queryState.view = view;
    localStorage.setItem(SEARCH_VIEW_STORAGE_KEY, view);
    updatePreference({ resourceView: view }).catch(() => {}); // 记忆到偏好:跨设备 + 设置页可改
    applyQueryState('切换视图');
  }

  function clearKeyword() {
    queryState.keyword = '';
    reconcileImplicitSortForKeyword();
    applyQueryState('清空搜索关键词');
  }

  function toggleUntagged() {
    queryState.untagged = !queryState.untagged;
    applyQueryState('筛选无标签资源');
  }

  function toggleTagFilter(tag: string) {
    if (queryState.tags.includes(tag)) {
      queryState.tags = queryState.tags.filter((item) => item !== tag);
    } else {
      queryState.tags = [...queryState.tags, tag];
    }
    applyQueryState('应用筛选');
  }

  function clearTagFilters() {
    if (!queryState.tags.length) return;
    queryState.tags = [];
    applyQueryState('清空标签筛选');
  }

  function resetSearchView() {
    exitBatchMode();
    closeSearchAi();
    inspectedResourceKey.value = '';
    mobileInspectorVisible.value = false;
    mobileFilterVisible.value = false;
    queryState.keyword = '';
    queryState.type = 'all';
    clearAdvancedFilters();
    void nextTick(() => {
      resultScrollRef.value?.scrollTo({ top: 0 });
      document.querySelector<HTMLElement>('.search-center-route .search-page')?.scrollTo({ top: 0 });
    });
  }
  function clearAdvancedFilters() {
    queryState.tags = [];
    queryState.date = 'all';
    queryState.untagged = false;
    queryState.types = [];
    queryState.sort = defaultSortForKeyword(queryState.keyword);
    applyQueryState('清空筛选');
  }

  /**
   * @param options.silent 下拉刷新用：保留旧结果、不进骨架屏。
   *   批量模式下手势本就被禁用，所以这里照旧清空选择不会影响下拉场景。
   *   失败时向上抛出，交给下拉刷新的统一失败提示，避免弹两条消息。
   */
  async function refreshData(options: { silent?: boolean } = {}) {
    const silent = Boolean(options.silent);
    clearGlobalSearchCache();
    if (!silent) viewState.loading = true;
    try {
      await nextTick();
      await Promise.all([loadData(true, SKELETON_DELAY_MS, false, silent), publication.refresh()]);
    } catch (error) {
      if (silent) throw error;
    }
  }

  function openItem(item: DisplaySearchItem) {
    if (item.type === 'note') inspectedResourceKey.value = getItemSelectionKey(item);
    navigateToSearchResult(router, item, { noteReturnPath: route.fullPath });
  }

  onBeforeRouteLeave((to) => {
    if (
      (to.path.startsWith('/noteLibrary/') || to.path.startsWith('/public-resources/')) &&
      resolveSearchReturnPath(to.query.from) === route.fullPath &&
      !viewState.loading
    ) {
      rememberSearchReturn(
        {
          scope: searchReturnScope.value,
          path: route.fullPath,
          view: effectiveView.value,
          loadedCount: viewState.rawItems.length,
          inspectedKey: activeInspectedResourceKey.value,
        },
        resultScrollContainer(),
      );
    }
  });

  function resultScrollContainer() {
    const fallback = resultScrollRef.value;
    const result = fallback?.querySelector<HTMLElement>('[data-search-resource-key]');
    return result ? findVerticalScrollContainer(result, fallback) : fallback;
  }

  function locateItem(item: DisplaySearchItem) {
    recordOperation({ module: '资源中心', operation: '定位文件搜索结果' });
    locateSearchResult(router, item);
  }

  function toggleSelect(item: DisplaySearchItem) {
    if (item.origin === 'public') return;
    if (!isTaggableResourceType(item.type)) return;
    if (!batchMode.value || selectionStore.busy || viewState.loading) return;
    const key = getItemSelectionKey(item);
    if (allMatchingActive.value) {
      if (excludedSelectionIds.value.includes(key)) {
        excludedSelectionIds.value = excludedSelectionIds.value.filter((entry) => entry !== key);
      } else {
        excludedSelectionIds.value = [...excludedSelectionIds.value, key];
      }
      return;
    }
    if (selectedIds.value.includes(key)) {
      selectedIds.value = selectedIds.value.filter((entry) => entry !== key);
    } else {
      selectedIds.value = [...selectedIds.value, key];
    }
  }

  function toggleBatchMode() {
    if (!batchTypes.value.length) return;
    batchMode.value = !batchMode.value;
    closeSearchAi();
    outcomeDrawerOpen.value = false;
    if (!batchMode.value) clearBatchSelection();
  }

  function exitBatchMode() {
    if (!batchMode.value) return;
    batchMode.value = false;
    mobileBatchActionsOpen.value = false;
    outcomeDrawerOpen.value = false;
    clearBatchSelection();
  }

  function handleMobileBatchAction(action: MobilePageActionItem) {
    if (action.key === 'allMatching') void toggleSelectAllMatching();
    else if (action.key === 'outcome') openBatchOutcomeDrawer();
    else if (action.key === 'clear') clearBatchSelection();
    else if (action.key === 'inbox') void batchAddToInbox();
    else if (action.key === 'manageTags') manageBatchTags();
    else if (action.key === 'delete') void batchDelete();
  }

  function selectionItemFromKey(key: string): BatchResourceItem | null {
    const separator = key.indexOf(':');
    if (separator <= 0) return null;
    const type = key.slice(0, separator);
    const id = key.slice(separator + 1);
    return isTaggableResourceType(type) && id ? { type, id } : null;
  }

  function buildAllMatchingSelection(): BatchSelection {
    return {
      mode: 'allMatching',
      query: {
        keyword: queryState.keyword.trim(),
        types: [...batchTypes.value],
        sort: queryState.sort,
        date: queryState.date,
        tags: [...queryState.tags],
        untagged: queryState.untagged,
      },
      excludedItems: excludedSelectionIds.value
        .map(selectionItemFromKey)
        .filter((item): item is BatchResourceItem => Boolean(item)),
    };
  }

  function isItemSelected(item: DisplaySearchItem) {
    if (item.origin === 'public') return false;
    if (!isTaggableResourceType(item.type)) return false;
    const key = getItemSelectionKey(item);
    return allMatchingActive.value ? !excludedSelectionIds.value.includes(key) : selectedIds.value.includes(key);
  }

  async function toggleSelectAllMatching() {
    if (!batchTypes.value.length) return;
    if (selectionStore.busy || viewState.loading) return;
    if (allMatchingActive.value) {
      clearBatchSelection();
      return;
    }
    const op = selectionStore.beginOperation();
    if (!op) return;
    const querySelection = buildAllMatchingSelection();
    const fingerprint = matchingQueryKey();
    const preview = async () => {
      if (!selectionStore.isCurrent(op) || fingerprint !== matchingQueryKey()) {
        selectionStore.finish(op);
        return;
      }
      selectionPreviewLoading.value = true;
      try {
        await selectionSession.replaceWithQuery(
          querySelection as Extract<BatchSelection, { mode: 'allMatching' }>,
          op,
          () => fingerprint === matchingQueryKey(),
        );
      } finally {
        if (selectionStore.isCurrent(op)) selectionPreviewLoading.value = false;
      }
    };
    if (op.items.length) {
      Alert.alert({
        title: t('resourceSelection.allMatching'),
        content: t('resourceSelection.replace', { count: op.items.length }),
        onOk: preview,
        onCancel: () => selectionStore.finish(op),
      });
    } else await preview();
  }

  function handleBatchSelectAllChange(checked: boolean) {
    if (selectionStore.busy || viewState.loading) return;
    if (allMatchingActive.value) {
      const visibleKeys = selectableVisibleItems.value.map(getItemSelectionKey);
      excludedSelectionIds.value = checked
        ? excludedSelectionIds.value.filter((key) => !visibleKeys.includes(key))
        : [...new Set([...excludedSelectionIds.value, ...visibleKeys])];
    } else selectionSession.selectVisible(checked);
  }
  function matchingQueryKey(
    query = buildAllMatchingSelection().mode === 'allMatching' ? (buildAllMatchingSelection() as any).query : {},
  ) {
    const { sort: _sort, ...matching } = query;
    return JSON.stringify({
      ...matching,
      types: [...(matching.types || [])].sort(),
      tags: [...(matching.tags || [])].sort(),
    });
  }
  watch(
    () => matchingQueryKey(),
    (key) => {
      if (selectionStore.query && key !== matchingQueryKey(selectionStore.query.query)) {
        selectionStore.query = null;
        selectionStore.busy = false;
        selectionStore.revision++;
        message.info(t('resourceSelection.queryChanged'));
      }
    },
  );

  function closeSearchAi() {
    searchAiVisible.value = false;
    explicitSearchAiResourceContext.value = null;
  }

  async function openBatchOutcomeDrawer() {
    if (allMatchingActive.value) {
      message.warning(t('resourceCenter.batch.aiExplicitOnly'));
      return;
    }
    const op = await selectionSession.prepare();
    if (!op) return;
    if (!selectedExplicitItems.value.length) {
      message.warning(
        t(selectedCount.value ? 'resourceOutcome.batch.selectionChanged' : 'resourceOutcome.batch.selectFirst'),
      );
      return;
    }
    outcomeResources.value = op.items.map((item) => ({
      type: item.type,
      id: String(item.id),
      title: String(item.title || t('inbox.untitled')),
      quickReadable: item.type !== 'file' || isAiDocumentFileNameSupported(item.title),
    }));
    closeSearchAi();
    outcomeDrawerOpen.value = true;
    recordOperation({ module: '资源中心', operation: `用所选资源生成与处理【${outcomeResources.value.length}项】` });
  }

  function openResourceAi(item: DisplaySearchItem) {
    if (item.origin === 'public') return;
    if (!isTaggableResourceType(item.type)) return;
    inspectResource(item);
    explicitSearchAiResourceContext.value = {
      ref: { type: item.type as AiSkillResourceRef['type'], id: String(item.id) },
      type: item.type,
      title: String(item.title || '').trim(),
    };
    searchAiVisible.value = true;
  }

  function snapshotDisplaySearchItem(item: DisplaySearchItem): DisplaySearchItem {
    return {
      ...item,
      tags: item.tags?.map((tag) => ({ ...tag })),
      tagNames: [...item.tagNames],
      raw: undefined,
    };
  }

  function closeMobileInspectorThen<T>(next: () => T | Promise<T>): Promise<T> {
    return closeCurrentMobileOverlayThen(() => {
      mobileInspectorVisible.value = false;
    }, next);
  }

  function openInspectedMobileResource(item: DisplaySearchItem) {
    const snapshot = snapshotDisplaySearchItem(item);
    void closeMobileInspectorThen(() => openItem(snapshot));
  }

  function openInspectedMobileAi(item: DisplaySearchItem) {
    const snapshot = snapshotDisplaySearchItem(item);
    void closeMobileInspectorThen(() => openResourceAi(snapshot));
  }

  async function openBookmarkArchive(item: DisplaySearchItem) {
    if (item.origin === 'public') return;
    if (item.type !== 'bookmark' || !String(item.id || '').trim()) return;
    const id = String(item.id);
    const generation = ++archiveOpenGeneration;
    const url = String(item.url || '');
    const scope = searchReturnScope.value;
    const path = route.fullPath;
    const capture = captureResourceOpen();
    const open = () => {
      if (generation !== archiveOpenGeneration || scope !== searchReturnScope.value || path !== route.fullPath) return;
      archiveBookmarkId.value = id;
      archiveOriginalUrl.value = url;
      archiveCapture = capture;
      archiveVisible.value = true;
    };
    if (mobileInspectorVisible.value) await closeMobileInspectorThen(open);
    else open();
  }

  function onArchiveRead(id: string) {
    if (archiveVisible.value && id === archiveBookmarkId.value) archiveCapture?.('bookmark', id);
  }

  function openSingleTagWorkspace(item: DisplaySearchItem) {
    if (item.origin === 'public') return;
    if (!isTaggableResourceType(item.type)) return;
    const selectedItem = { id: String(item.id), type: item.type as TaggableResourceType, title: item.title };
    void closeMobileInspectorThen(() => selectionSession.openTags('add', [selectedItem]));
  }

  function manageBatchTags() {
    if (!selectedCount.value) {
      message.warning(t('resourceCenter.batch.noSelection'));
      return;
    }
    recordOperation({ module: '资源中心', operation: '进入批量标签管理工作页' });
    void selectionSession.openTags('add');
  }

  function getSingleDeleteApi(type: TaggableResourceType) {
    if (type === 'bookmark') return '/api/bookmark/delBookmark';
    if (type === 'note') return '/api/note/delNote';
    return '/api/file/deleteFileById';
  }

  function handleItemMenu(action: string, item: DisplaySearchItem) {
    if (item.origin === 'public') {
      if (action === 'open') openItem(item);
      return;
    }
    if (action === 'readArchive') {
      void openBookmarkArchive(item);
      return;
    }
    if (action === 'joinProject') {
      joinProject([{ type: item.type as any, id: String(item.id), title: item.title }]);
      return;
    }
    if (action === 'open') {
      openItem(item);
      return;
    }
    if (action === 'locate') {
      locateItem(item);
      return;
    }
    if (action === 'addInbox' && isTaggableResourceType(item.type)) {
      addItemsToInbox([item]);
      return;
    }
    if (action === 'ai' && isTaggableResourceType(item.type)) {
      openResourceAi(item);
      return;
    }
    if (action !== 'delete') return;
    if (!isTaggableResourceType(item.type)) return;
    const resourceType = item.type;
    const typeLabel = getSearchTypeLabel(t, resourceType);
    const name = item.title || '-';
    Alert.alert({
      title: t('resourceCenter.batch.deleteConfirmTitle'),
      content: t('resourceCenter.deleteConfirmTrash', { type: typeLabel, name }),
      okText: t('resourceCenter.batch.deleteConfirmOk'),
      cancelText: t('resourceCenter.batch.deleteConfirmCancel'),
      async onOk() {
        try {
          const api = getSingleDeleteApi(resourceType);
          const res = await apiBasePost(api, { id: item.id });
          if (Number(res?.status) !== 200) {
            message.error(res?.msg || t('resourceCenter.batch.deleteFailed'));
            return;
          }
          recordOperation({ module: '资源中心', operation: `删除${typeLabel}成功【${name}】` });
          message.success(t('resourceCenter.batch.deleteSuccess', { count: 1 }));
          selectedIds.value = selectedIds.value.filter((id) => id !== getItemSelectionKey(item));
          mobileInspectorVisible.value = false;
          clearGlobalSearchCache();
          await refreshData();
        } catch (error) {
          message.error(t('resourceCenter.batch.deleteFailed'));
        }
      },
    });
  }

  async function addItemsToInbox(items: DisplaySearchItem[]) {
    const resources = items
      .filter((item) => item.origin !== 'public' && isTaggableResourceType(item.type))
      .map((item) => ({ resourceType: item.type as 'bookmark' | 'note' | 'file', resourceId: String(item.id) }));
    await addResourcesToInbox(resources, '资源中心');
  }

  async function batchAddToInbox() {
    if (!selectedCount.value) {
      message.warning(t('resourceCenter.batch.noSelection'));
      return;
    }
    try {
      const op = await selectionSession.prepare();
      if (!op) return;
      const res = await batchAddSearchResourcesToInbox(op.selection).finally(() => selectionSession.finish(op));
      if (!selectionSession.current(op)) return;
      if (Number(res?.status) !== 200) {
        message.error(res?.msg || t('inbox.addFailed'));
        return;
      }
      const changed = Number(res?.data?.added || 0) + Number(res?.data?.reopened || 0);
      message.success(changed > 0 ? t('inbox.addedCount', { count: changed }) : t('inbox.alreadyPending'));
      if (changed > 0) recordOperation({ module: '资源中心', operation: `批量加入待整理【${changed}项】` });
      await inbox.refreshCount();
    } catch {
      message.error(t('inbox.addFailed'));
    }
  }

  async function batchDelete() {
    if (!selectedCount.value) {
      message.warning(t('resourceCenter.batch.noSelection'));
      return;
    }
    const op = await selectionSession.prepare();
    if (!op) return;
    const selection = op.selection;
    const requestedCount = selectedCount.value;
    Alert.alert({
      title: t('resourceCenter.batch.deleteConfirmTitle'),
      content: t('resourceCenter.batch.deleteConfirmContent', { count: requestedCount }),
      okText: t('resourceCenter.batch.deleteConfirmOk'),
      cancelText: t('resourceCenter.batch.deleteConfirmCancel'),
      onCancel: () => selectionSession.finish(op),
      async onOk() {
        if (!selectionSession.current(op)) return;
        try {
          const res = await batchDeleteSearchResources(selection);
          if (Number(res?.status) !== 200) {
            message.error(res?.msg || t('resourceCenter.batch.deleteFailed'));
            return;
          }
          if (!selectionSession.current(op)) return;
          const affected = Number(res?.data?.affectedItemCount || 0);
          recordOperation({
            module: '资源中心',
            operation: `批量删除资源成功【选中${requestedCount}条，删除${affected}条】`,
          });
          message.success(t('resourceCenter.batch.deleteSuccess', { count: affected }));
          await selectionSession.reconcile(op);
          if (!selectionSession.current(op)) return;
          clearGlobalSearchCache();
          await refreshData();
        } catch (error) {
          message.error(t('resourceCenter.batch.deleteFailed'));
        } finally {
          selectionSession.finish(op);
        }
      },
    });
  }

  watch(
    () => publicScope.included,
    () => {
      if (isRouteApplying.value || route.path !== '/search') return;
      exitBatchMode();
      closeSearchAi();
      if (!publicScope.included) viewState.rawItems = viewState.rawItems.filter((item) => item.origin !== 'public');
      syncQueryNow();
    },
    { flush: 'sync' },
  );
  useForegroundRefresh({
    staleMs: 0,
    enabled: computed(() => publicScope.included),
    refresh: async () => {
      await publicScope.ensure(true);
      if (publicScope.included) await loadData(true, SKELETON_DELAY_MS, false, true, true);
    },
    canRefresh: () => !viewState.loading && !viewState.loadingMore,
  });
  let isInitialRouteLoad = true;
  watch(
    // 移动抽屉会用同 URL 的 history state 管理返回栈；可见 URL 变化只同步筛选，显式选择由模块会话维护。
    [() => route.fullPath, searchReturnScope, searchIdentityVersion],
    (_value, previous) => {
      archiveOpenGeneration++;
      archiveVisible.value = false;
      archiveBookmarkId.value = '';
      archiveOriginalUrl.value = '';
      archiveCapture = null;
      if (route.path !== '/search') return;
      mobileInspectorVisible.value = false;
      const identityChanged = Boolean(
        previous?.[1] && (previous[1] !== searchReturnScope.value || previous[2] !== searchIdentityVersion()),
      );
      if (identityChanged) {
        requestSeq += 1;
        viewState.rawItems = [];
        viewState.tagOptions = [];
        viewState.tagMatches = [];
        viewState.nextCursor = null;
        viewState.hasMore = false;
        inspectedResourceKey.value = '';
        summaryTotals.value = { bookmark: 0, note: 0, file: 0, tag: 0, todo: 0 };
        personalSummaryTotals.value = {};
      }
      applyRouteState(identityChanged);
      if (
        identityChanged &&
        route.query.public !== undefined &&
        String(route.query.public) !== (publicScope.included ? '1' : '0')
      ) {
        void router.replace({ path: '/search', query: { ...route.query, public: publicScope.included ? '1' : '0' } });
        return;
      }
      nextTick(() => {
        const scrollRoot = resultScrollContainer();
        scrollRoot?.scrollTo({ top: 0 });
      });
      // 模块级搜索缓存用于同页筛选/视图切换，不能跨页面进入继续充当资源事实源。
      // 每次 SearchCenter 重新挂载时强制请求一次，确保新增、编辑或删除后的资源立即可见。
      const force = isInitialRouteLoad || identityChanged;
      isInitialRouteLoad = false;
      void loadData(force);
    },
    { immediate: true },
  );

  watch(
    () => queryState.view,
    (val) => {
      localStorage.setItem(SEARCH_VIEW_STORAGE_KEY, val);
    },
  );

  watch(
    () => bookmark.isMobile,
    () => {
      void setupResultLoadObserver();
    },
  );

  watch(selectedCount, (count, previousCount) => {
    if (!batchMode.value || count < 1 || previousCount > 0 || allMatchingActive.value) return;
    const types = [...new Set(selectedExplicitItems.value.map((item) => item.type))];
    void recordAiProductEvent('ai_entry_impression', {
      surface: 'search',
      scopeMode: 'selected',
      resourceType: types.length > 1 ? 'mixed' : types[0] || 'none',
      resourceCountBucket: aiResourceCountBucket(count),
      selectedCount: count,
    });
  });

  function focusSearchInput() {
    nextTick(() => {
      const host = document.getElementById('search-center-input');
      const input = host && (host.tagName === 'INPUT' ? host : host.querySelector('input'));
      (input as HTMLInputElement | null)?.focus();
    });
  }

  function onMobileSearchKeyword(value: string | number | undefined) {
    queryState.keyword = String(value ?? '');
    syncQueryDebounced();
  }

  // 资源列表自带搜索顶栏。
  useMobileTopBar(['searchCenter'], {
    ownTopBar: true,
    onBack: leaveSearchPage,
    showNotification: false,
  });

  // 完整搜索页是二级页面：返回发起搜索的来源页，没有历史时回落资料首页
  function leaveSearchPage() {
    if (batchMode.value) exitBatchMode();
    else returnToPreviousPage(router, '/home');
  }

  // 打开资源中心自动聚焦搜索框(移动端不主动聚焦,避免一进页面就弹出软键盘)。
  onMounted(() => {
    void setupResultLoadObserver();
    // 移动端类型 Tab 已移入筛选抽屉，不再需要横向滚动定位；也不主动聚焦，避免一进页面就弹软键盘
    if (!bookmark.isMobile) focusSearchInput();
  });

  onBeforeUnmount(() => {
    if (syncTimer.value) clearTimeout(syncTimer.value);
    if (skeletonTimer !== null) window.clearTimeout(skeletonTimer);
    requestSeq += 1;
    resultLoadObserver?.disconnect();
  });
</script>

<style scoped lang="less">
  .publications-entry.b_btn {
    height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-12, 12px);
    gap: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    color: var(--text-color);
    background: transparent;
    font-weight: 500;
    transition: color 0.2s, background-color 0.2s, border-color 0.2s;
  }

  .publications-entry__icon {
    flex-shrink: 0;
    color: var(--workspace-purple-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .publications-entry.b_btn:hover {
      border-color: var(--workspace-purple-text);
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
  }

  .publications-entry.b_btn:active {
    border-color: var(--workspace-purple-text);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .search-header.search-header--public {
    flex-direction: column;
    align-items: stretch;
  }
  .search-header--public > .public-search-scope {
    width: 100%;
  }
  .search-public-scope {
    margin-bottom: var(--ui-space-12, 12px);
  }
  .search-public-hint {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    margin-bottom: var(--ui-space-8, 8px);
  }
  .search-public-failure {
    font-size: var(--ui-font-12, 12px);
    color: var(--warning-color);
    padding: var(--ui-space-8, 8px) 0;
  }
  .mobile-result-title-reset.b_btn {
    height: auto;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
  }
  .mobile-result-title-reset.b_btn:hover {
    color: var(--primary-color);
  }
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .search-center-route {
    width: 100%;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
  }

  /* 完整搜索页专用顶栏：占位与共享 MobileTopBar 一致（56px），
     其下的 ResourcePageShell 需要相应让出高度。 */

  .search-page {
    --search-hero-bg: var(--workspace-content);
    --search-panel-bg: var(--workspace-canvas);
    --search-card-bg: var(--workspace-content);
    --search-border-color: var(--workspace-border);
    --search-muted-bg: var(--workspace-canvas);

    height: 100%;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    scrollbar-gutter: stable;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
    padding: 0;
    box-sizing: border-box;
    color: var(--text-color);
  }

  .search-page--night {
    --search-hero-bg: var(--workspace-content);
    --search-panel-bg: var(--workspace-canvas);
    --search-card-bg: var(--workspace-content);
    --search-border-color: var(--workspace-border);
    --search-muted-bg: var(--workspace-canvas);
  }

  .search-header {
    --b-card-background: var(--search-hero-bg);
    --b-card-border-color: var(--search-border-color);
    --b-card-shadow: var(--surface-raised-shadow);

    position: relative;
    overflow: hidden;
    border-radius: 18px;
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-14, 14px);
    background:
      radial-gradient(
        circle at 97% -10%,
        color-mix(in srgb, var(--resource-bookmark-color) 7%, transparent),
        transparent 42%
      ),
      var(--search-hero-bg);
    border-color: var(--search-border-color);
    box-shadow: var(--surface-raised-shadow);
  }

  p {
    margin: 0;
    color: var(--desc-color);
    line-height: 1.7;
  }

  :deep(.b-input) {
    border-radius: 18px;
  }

  .refresh-btn,
  .clear-btn,
  .tagless-btn,
  .view-btn,
  .empty-action-btn {
    border: 0;
    cursor: pointer;
    color: inherit;
    font: inherit;
  }

  .refresh-btn {
    height: var(--ui-layout-46, 46px);
    border-radius: 16px;
    color: #fff;
    background: linear-gradient(
      135deg,
      var(--resource-bookmark-color),
      color-mix(in srgb, var(--resource-bookmark-color) 70%, #ffffff)
    );
    font-weight: 700;
  }

  .refresh-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 0;
    transform-origin: center;
  }

  .refresh-icon--spinning {
    animation: search-refresh-spin 0.7s linear infinite;
  }

  @keyframes search-refresh-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .search-header-input {
    display: grid;
    grid-template-columns: minmax(var(--ui-layout-220, 220px), 1fr) var(--ui-layout-110, 110px);
    gap: var(--ui-space-10, 10px);
    align-items: center;
  }

  .result-subtitle,
  .filter-count {
    color: var(--desc-color);
  }

  .desktop-result-heading {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-8, 8px);
    white-space: nowrap;
  }

  .desktop-result-heading span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .resource-scope-pane,
  .resource-inspector-pane {
    min-width: 0;
    box-sizing: border-box;
    border: 1px solid var(--search-border-color);
    border-radius: 16px;
    background: var(--search-card-bg);
  }

  .resource-scope-pane {
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px);
    overflow: hidden auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
  }

  .resource-scope-section,
  .resource-scope-list {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-4, 4px);
  }

  .resource-scope-title {
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-30, 30px);
    padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    background: transparent;
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
    line-height: 1.2;
    text-align: left;
  }

  .resource-scope-title:hover {
    color: var(--text-color);
    background: var(--search-muted-bg);
  }

  .resource-scope-chevron {
    flex: 0 0 auto;
    transform: rotate(-90deg);
    transition: transform 0.18s ease;
  }

  .resource-scope-chevron.is-expanded {
    transform: rotate(0deg);
  }

  .resource-scope-item {
    width: 100%;
    min-height: var(--ui-layout-40, 40px);
    display: grid;
    grid-template-columns: 8px minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    padding: 0 var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 11px;
    background: transparent;
    color: var(--text-color);
    text-align: left;
  }

  .resource-scope-item:hover,
  .resource-scope-item.active {
    border-color: color-mix(in srgb, var(--primary-color) 30%, var(--search-border-color));
    background: color-mix(in srgb, var(--primary-color) 8%, var(--search-card-bg));
    color: var(--primary-color);
  }

  .resource-scope-item__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-scope-divider {
    height: 1px;
    margin: var(--ui-space-8, 8px) var(--ui-space-6, 6px);
    background: var(--search-border-color);
  }

  .resource-scope-section--tags {
    min-height: 0;
  }

  .resource-scope-title__count {
    min-width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
    margin-left: auto;
    padding-inline: var(--ui-space-5, 5px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--primary-color);
    border-radius: 999px;
    color: var(--primary-color);
    background: var(--search-card-bg);
    font-size: var(--ui-font-10, 10px);
    line-height: 1;
  }

  .resource-scope-tag-filter {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-3, 3px) var(--ui-space-6, 6px) var(--ui-space-2, 2px);
  }

  .resource-scope-empty-hint {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .resource-scope-empty-hint {
    padding: var(--ui-space-4, 4px) var(--ui-space-2, 2px);
  }

  .resource-inspector-pane {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-14, 14px);
    overflow: hidden;
  }

  .search-ai-panel {
    width: 100%;
    min-height: 0;
    flex: 1 1 auto;
    box-sizing: border-box;
    border-color: var(--search-border-color);
    background: var(--search-card-bg);
  }

  .search-ai-panel--mobile {
    flex: 0 0 auto;
    margin: 0 0 var(--ui-space-12, 12px);
  }

  .resource-result-entry {
    border-radius: 14px;
  }

  .resource-result-entry.is-inspected :deep(.result-item) {
    border-color: var(--primary-color);
    background: var(--search-card-bg);
    box-shadow: none;
  }

  .resource-result-entry.is-inspected :deep(.result-item.result-item--selected) {
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--primary-color) 45%, transparent);
  }

  .search-layout {
    margin-top: var(--ui-space-20, 20px);
    display: grid;
    grid-template-columns: var(--ui-layout-210, 210px) minmax(0, 1fr);
    gap: var(--ui-space-20, 20px);
    align-items: start;
  }

  .result-panel {
    --b-card-border-color: var(--search-border-color);

    border-radius: 20px;
  }

  .filter-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #94a3b8;
  }

  .filter-dot--bookmark {
    background: var(--resource-bookmark-color);
  }

  .filter-dot--note {
    background: var(--resource-note-color);
  }

  .filter-dot--file {
    background: var(--resource-file-color);
  }

  .filter-dot--tag {
    background: var(--resource-tag-color);
  }

  .filter-dot--todo {
    background: var(--todo-accent-color);
  }

  .result-panel {
    --b-card-background: var(--search-card-bg);
    --b-card-shadow: var(--surface-card-shadow);

    min-height: var(--ui-layout-420, 420px);
  }

  .result-toolbar {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    align-items: center;
    padding-bottom: var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--search-border-color);
  }

  .result-title {
    font-size: var(--ui-font-20, 20px);
    font-weight: 800;
  }

  .toolbar-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .clear-btn {
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border-radius: 12px;
    background: var(--search-muted-bg);
  }

  .clear-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .select-wrap {
    display: flex;
    gap: var(--ui-space-8, 8px);
    align-items: center;
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }

  .filter-select {
    min-width: var(--ui-layout-140, 140px);
  }

  .view-switch {
    display: inline-flex;
    border: 1px solid var(--search-border-color);
    border-radius: 10px;
    overflow: hidden;
  }

  .view-btn {
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    background: transparent;
  }

  .view-btn.active {
    background: var(--primary-color);
    color: #fff;
  }

  .tagless-btn {
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    border-radius: 10px;
    background: var(--search-muted-bg);
  }

  .tagless-btn.active {
    background: color-mix(in srgb, var(--resource-file-color) 16%, transparent);
    color: var(--resource-file-color);
  }

  .tag-chip {
    min-height: var(--ui-layout-28, 28px);
  }

  .result-scroll-area {
    position: relative;
    margin-top: var(--ui-space-12, 12px);
    box-sizing: border-box;
    border-radius: 14px;
  }

  .result-load-sentinel {
    min-height: var(--ui-layout-32, 32px);
    padding: var(--ui-space-10, 10px) 0 var(--ui-space-2, 2px);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--desc-color);
  }

  .result-group {
    margin-top: var(--ui-space-16, 16px);
  }

  .group-header {
    display: flex;
    justify-content: space-between;
    color: var(--desc-color);
    font-weight: 700;
    font-size: var(--ui-font-13, 13px);
    margin-bottom: var(--ui-space-10, 10px);
  }

  .result-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--ui-layout-250, 250px), 1fr));
    gap: var(--ui-space-12, 12px);
  }

  .result-grid--list {
    /* minmax(0,1fr):裸 1fr 的最小值是 min-content,会被超长描述撑破 → 横向溢出、标签/时间被推出视口;
       minmax(0,1fr) 让单列最小可收缩到 0,列表行内 row-desc 的 flex-shrink 才生效,行宽收敛到容器内 */
    grid-template-columns: minmax(0, 1fr);
  }

  .result-skeleton {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--ui-layout-240, 240px), 1fr));
    gap: var(--ui-space-14, 14px);
    margin-top: var(--ui-space-18, 18px);
  }

  .result-skeleton--list {
    grid-template-columns: 1fr;
  }

  .result-sk-card {
    min-height: var(--ui-layout-168, 168px);
    border-radius: 16px;
    border: 1px solid var(--search-border-color);
    background: var(--search-card-bg);
    box-shadow: var(--surface-card-shadow);
    padding: var(--ui-space-14, 14px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
  }

  /* 列表骨架:紧凑横向行,与重构后的列表行一致(避免加载完从大卡跳变) */
  .result-skeleton--list .result-sk-card {
    min-height: 0;
    flex-direction: row;
    align-items: center;
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
    gap: var(--ui-space-12, 12px);
  }
  .result-skeleton--list .result-sk-top {
    margin-bottom: 0;
  }
  .result-skeleton--list .result-sk-line--title {
    width: var(--ui-layout-160, 160px);
  }
  .result-skeleton--list .result-sk-line--desc {
    flex: 1;
    width: auto;
  }
  .result-skeleton--list .result-sk-line--desc2,
  .result-skeleton--list .result-sk-meta {
    display: none;
  }

  .result-sk-top {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    margin-bottom: var(--ui-space-4, 4px);
  }

  .result-sk-dot {
    width: var(--ui-layout-22, 22px);
    height: var(--ui-layout-22, 22px);
    border-radius: 7px;
    background: color-mix(in srgb, var(--bl-input-noBorder-bg-color) 76%, var(--background-color));
    animation: sk-breathe 1.55s ease-in-out infinite alternate;
  }

  .result-sk-line {
    height: var(--ui-layout-12, 12px);
    border-radius: 999px;
    background: color-mix(in srgb, var(--bl-input-noBorder-bg-color) 76%, var(--background-color));
    animation: sk-breathe 1.55s ease-in-out infinite alternate;
  }

  .result-sk-line--short {
    width: var(--ui-layout-120, 120px);
  }

  .result-sk-line--title {
    height: var(--ui-layout-10, 10px);
    width: 100%;
  }

  .result-sk-line--desc {
    width: 92%;
  }

  .result-sk-line--desc2 {
    width: 86%;
  }

  .result-sk-meta {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    margin-top: auto;
  }

  .result-sk-line--meta1 {
    width: 46%;
    height: var(--ui-layout-11, 11px);
    border-radius: 999px;
  }

  .result-sk-line--meta2 {
    width: 58%;
    height: var(--ui-layout-11, 11px);
    border-radius: 999px;
  }

  @keyframes sk-breathe {
    0% {
      opacity: 0.78;
    }
    100% {
      opacity: 1;
    }
  }

  .empty-state {
    min-height: var(--ui-layout-300, 300px);
    display: grid;
    place-items: center;
    align-content: center;
    text-align: center;
    color: var(--desc-color);
  }

  .result-error-state {
    min-height: var(--ui-layout-260, 260px);
    padding: var(--ui-space-28, 28px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    border: 1px dashed color-mix(in srgb, var(--danger-color, #dc2626) 30%, var(--card-border-color));
    border-radius: 14px;
    text-align: center;
    background: color-mix(in srgb, var(--danger-color, #dc2626) 4%, var(--workspace-content));
  }

  .result-error-state h3,
  .result-error-state p {
    margin: 0;
  }

  .result-error-state p,
  .result-error-request-id {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .empty-state h3 {
    margin: var(--ui-space-16, 16px) 0 var(--ui-space-8, 8px);
    color: var(--text-color);
  }

  .empty-orbit {
    width: var(--ui-layout-76, 76px);
    height: var(--ui-layout-76, 76px);
    border-radius: 50%;
    border: 12px solid color-mix(in srgb, var(--resource-bookmark-color) 14%, transparent);
    border-top-color: var(--resource-bookmark-color);
  }

  .empty-actions {
    margin-top: var(--ui-space-12, 12px);
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    justify-content: center;
  }

  .empty-action-btn {
    min-height: var(--ui-layout-32, 32px);
    border-radius: 12px;
    padding: 0 var(--ui-space-12, 12px);
    background: var(--search-muted-bg);
  }

  /* 桌面端工作区：顶部承担定位与搜索，筛选保持可见，仅让结果列表滚动。 */
  @media (min-width: 768px) {
    .search-center-shell :deep(.resource-page-body) {
      min-height: 0;
      overflow: hidden;
    }

    .search-page {
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-8, 8px);
      height: 100%;
      overflow: hidden;
      padding: 0;
    }

    .search-header {
      grid-column: 2;
      grid-row: 1;
      min-height: var(--ui-layout-58, 58px);
      box-sizing: border-box;
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
      flex-direction: row;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      border-radius: 14px;
      box-shadow: var(--surface-raised-shadow);
    }

    .search-header-input {
      width: 100%;
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }

    :deep(.search-header-input .b-input) {
      min-width: var(--ui-layout-220, 220px);
      flex: 1 1 var(--ui-layout-320, 320px);
      border-radius: 12px;
    }

    .search-header-icon-btn {
      height: var(--ui-layout-42, 42px);
      border-radius: 11px;
      font-weight: 600;
    }

    .search-header-icon-btn {
      width: var(--ui-layout-42, 42px);
      min-width: var(--ui-layout-42, 42px);
      padding: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--text-color);
      background: var(--search-muted-bg);
    }

    .search-layout {
      flex: 1 1 auto;
      min-height: 0;
      margin-top: 0;
      grid-template-columns: clamp(var(--ui-layout-220, 220px), 14vw, var(--ui-layout-280, 280px)) minmax(0, 1fr) clamp(
          var(--ui-layout-350, 350px),
          20vw,
          var(--ui-layout-410, 410px)
        );
      grid-template-rows: auto minmax(0, 1fr);
      gap: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
      align-items: stretch;
      overflow: hidden;
    }

    .resource-scope-pane,
    .resource-inspector-pane {
      min-height: 0;
      height: 100%;
      grid-row: 1 / 3;
    }

    .resource-scope-pane {
      grid-column: 1;
    }

    .resource-inspector-pane {
      grid-column: 3;
    }

    .search-page--batch .resource-inspector-pane {
      padding-bottom: var(--ui-space-112, 112px);
    }

    .result-panel {
      grid-column: 2;
      grid-row: 2;
    }

    .result-panel {
      min-height: 0;
      padding: var(--ui-space-14, 14px);
      border-radius: 16px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .result-toolbar--summary {
      flex: 0 0 auto;
      min-height: var(--ui-layout-38, 38px);
      padding: 0 var(--ui-space-2, 2px) var(--ui-space-7, 7px);
      gap: var(--ui-space-8, 8px);
    }

    .result-heading {
      min-width: 0;
      display: flex;
      align-items: baseline;
      gap: var(--ui-space-10, 10px);
    }

    .result-title {
      flex: 0 0 auto;
      font-size: var(--ui-font-17, 17px);
    }

    .result-subtitle {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--ui-font-12, 12px);
    }

    .clear-btn {
      height: var(--ui-layout-32, 32px);
      min-height: var(--ui-layout-32, 32px);
      padding: 0 var(--ui-space-10, 10px);
      border-radius: 8px;
      background: transparent;
      font-size: var(--ui-font-14, 14px);
      line-height: 1;
      box-shadow: none;
    }

    .clear-btn:hover:not(:disabled) {
      background: var(--search-muted-bg);
    }

    .desktop-result-controls {
      min-width: max-content;
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      gap: var(--ui-space-7, 7px);
      overflow: visible;
    }

    .search-header .select-wrap > span,
    .search-header .tagless-btn {
      display: none;
    }

    .result-toolbar--summary > .toolbar-actions {
      flex: 0 0 auto;
      margin-left: auto;
      white-space: nowrap;
    }

    .select-wrap {
      flex: 0 0 auto;
    }

    .filter-select {
      width: var(--ui-layout-112, 112px);
      min-width: var(--ui-layout-112, 112px);
    }

    .view-switch {
      flex: 0 0 auto;
      height: var(--ui-layout-32, 32px);
      border-radius: 9px;
    }

    .view-btn,
    .tagless-btn {
      height: var(--ui-layout-30, 30px);
      min-height: var(--ui-layout-30, 30px);
      line-height: 1;
      padding: 0 var(--ui-space-10, 10px);
      border-radius: 8px;
      background: transparent;
      font-size: var(--ui-font-12, 12px);
    }

    .view-btn.active {
      border-radius: 8px;
    }

    .tagless-btn {
      background: color-mix(in srgb, var(--background-color) 70%, transparent);
    }

    .select-visible-btn {
      --batch-toggle-height: var(--ui-layout-32, 32px);
      --batch-toggle-font-size: 14px;
      --batch-toggle-radius: 8px;
      --batch-toggle-shadow: none;
    }

    .tag-chip {
      min-height: var(--ui-layout-26, 26px);
      height: var(--ui-layout-26, 26px);
      line-height: 1;
    }

    .result-scroll-area {
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden auto;
      margin-top: var(--ui-space-6, 6px);
      overscroll-behavior: contain;
      scrollbar-gutter: stable;
      mask-image: linear-gradient(to bottom, transparent 0, #000 8px, #000 calc(100% - 8px), transparent 100%);
    }

    .result-group:first-child,
    .result-skeleton {
      margin-top: var(--ui-space-4, 4px);
    }

    .result-group:last-child {
      margin-bottom: 0;
    }

    .result-grid {
      grid-template-columns: repeat(auto-fill, minmax(var(--ui-layout-280, 280px), 1fr));
    }

    .result-grid--list {
      grid-template-columns: minmax(0, 1fr);
    }

    .empty-state {
      min-height: 100%;
    }
  }

  @media (min-width: 768px) and (max-width: 1180px) {
    .select-visible-btn {
      margin-left: 0;
    }

    .result-toolbar--summary {
      flex-wrap: wrap;
    }

    .desktop-result-controls {
      width: 100%;
      min-width: 0;
      order: 3;
      flex-basis: 100%;
      flex-wrap: wrap;
    }

    .search-header-input {
      flex-wrap: wrap;
    }

    :deep(.search-header-input > .input-container) {
      flex: 1 1 calc(100% - var(--ui-layout-100, 100px));
      min-width: var(--ui-layout-220, 220px);
    }

    :deep(.search-header-input > .b-tooltip-wrap) {
      flex: 0 0 auto;
    }
  }

  @media (min-width: 768px) and (max-width: 1380px) {
    .search-layout {
      grid-template-columns: minmax(var(--ui-layout-176, 176px), var(--ui-layout-200, 200px)) minmax(0, 1fr) minmax(
          var(--ui-layout-270, 270px),
          var(--ui-layout-300, 300px)
        );
      gap: var(--ui-space-10, 10px);
    }

    .result-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (min-width: 768px) and (max-width: 980px) {
    .search-layout {
      grid-template-columns:
        minmax(var(--ui-layout-96, 96px), var(--ui-layout-120, 120px)) minmax(var(--ui-layout-240, 240px), 1fr)
        minmax(var(--ui-layout-210, 210px), 28vw);
      gap: var(--ui-space-8, 8px);
    }

    .resource-scope-pane {
      padding: var(--ui-space-9, 9px) var(--ui-space-6, 6px);
    }

    .resource-scope-item {
      grid-template-columns: 8px minmax(0, 1fr);
      gap: var(--ui-space-7, 7px);
      padding-inline: var(--ui-space-7, 7px);
    }

    .resource-scope-item .filter-count {
      display: none;
    }

    .resource-scope-title {
      padding-inline: var(--ui-space-6, 6px);
    }

    .resource-inspector-pane {
      padding: var(--ui-space-10, 10px);
    }
  }

  @media (min-width: 768px) and (max-width: 900px) {
    .desktop-result-controls {
      gap: var(--ui-space-5, 5px);
    }

    .desktop-result-controls .select-wrap > span {
      display: none;
    }

    .desktop-result-controls .filter-select {
      width: var(--ui-layout-104, 104px);
      min-width: var(--ui-layout-104, 104px);
    }

    .desktop-result-controls .view-btn,
    .desktop-result-controls .tagless-btn {
      padding-inline: var(--ui-space-8, 8px);
    }
  }

  @media (max-width: 767px) {
    .search-page {
      padding: 0;
      display: block;
      overflow-y: auto;
    }

    .search-header {
      padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
      border-radius: 16px;
    }

    .search-layout {
      grid-template-columns: 1fr;
    }

    .search-header-input {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .result-panel {
      overflow: visible;
    }

    .result-scroll-area {
      overflow: visible;
    }
  }

  @media (max-width: 767px) {
    .search-center-shell :deep(.resource-page-header) {
      display: none;
    }

    /* 页面自带 56px 顶栏后，正文容器不能再按整屏高度撑开 */
    .search-center-route {
      display: flex;
      flex-direction: column;
    }

    .search-center-route .search-center-shell {
      min-height: 0;
      flex: 1 1 auto;
    }

    .search-header {
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    }

    .search-header-input {
      grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr);
      gap: var(--ui-space-8, 8px);
    }

    .refresh-btn {
      width: 100%;
      min-width: 0;
      height: var(--ui-layout-38, 38px);
      padding-inline: var(--ui-space-10, 10px);
      border-radius: 11px;
    }

    .search-layout {
      margin-top: var(--ui-space-12, 12px);
      gap: var(--ui-space-12, 12px);
    }

    .result-panel {
      min-height: 0;
      padding: var(--ui-space-10, 10px);
      border-radius: 14px;
    }

    .result-toolbar--summary {
      min-height: 0;
      padding-bottom: var(--ui-space-8, 8px);
      align-items: center;
      flex-direction: row;
      gap: var(--ui-space-8, 8px);
    }

    .result-heading {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-2, 2px);
    }

    .result-title {
      white-space: nowrap;
      font-size: var(--ui-font-16, 16px);
      line-height: 1.2;
    }

    .result-subtitle {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--ui-font-12, 12px);
      line-height: 1.35;
    }

    .toolbar-actions {
      flex: 0 0 auto;
      width: auto;
      gap: var(--ui-space-4, 4px);
    }

    .toolbar-actions :deep(.b_btn) {
      flex: 0 0 auto;
      min-width: 0;
      height: var(--ui-layout-28, 28px);
      min-height: var(--ui-layout-28, 28px);
      padding: 0 var(--ui-space-8, 8px);
      border-radius: 8px;
      font-size: var(--ui-font-12, 12px);
    }

    .result-panel,
    .result-scroll-area,
    .result-group,
    .result-grid {
      min-width: 0;
      max-width: 100%;
    }

    .select-wrap {
      min-width: 0;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--ui-space-4, 4px);
      font-size: var(--ui-font-11, 11px);
    }

    .filter-select {
      width: 100%;
      min-width: 0;
    }

    :deep(.filter-select .select-trigger) {
      height: var(--ui-layout-32, 32px);
      min-height: var(--ui-layout-32, 32px);
      padding: 0 var(--ui-space-8, 8px);
      border-radius: 8px;
      font-size: var(--ui-font-12, 12px);
    }

    .tagless-btn {
      width: 100%;
      height: var(--ui-layout-32, 32px);
      min-height: var(--ui-layout-32, 32px);
      padding: 0 var(--ui-space-8, 8px);
      border-radius: 8px;
      font-size: var(--ui-font-12, 12px);
      white-space: nowrap;
    }

    .tag-chip {
      flex: 0 0 auto;
      height: var(--ui-layout-40, 40px);
      min-height: var(--ui-layout-40, 40px);
      padding: 0 var(--ui-space-12, 12px);
      line-height: 1;
    }

    .result-scroll-area {
      margin-top: var(--ui-space-8, 8px);
    }

    .result-grid,
    .result-grid--list {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /* 移动端使用独立的紧凑工作区：顶部仅保留视图与类型切换，筛选进入底部抽屉，结果占满余下高度。 */
  .search-center-shell--mobile :deep(.resource-page-header) {
    display: none;
  }

  .search-center-shell--mobile :deep(.resource-page-body) {
    overflow: hidden;
  }

  .search-page--mobile {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .search-page--mobile .search-layout {
    flex: 1 1 auto;
    min-height: 0;
    margin-top: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    overflow: hidden;
  }

  .search-page--mobile .filter-dot {
    width: 6px;
    height: 6px;
  }

  .search-page--mobile .filter-count {
    font-size: var(--ui-font-11, 11px);
  }

  .search-page--mobile .result-panel {
    --b-card-background: transparent;
    --b-card-shadow: none;

    flex: 1 1 auto;
    min-height: 0;
    padding: 0 !important;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }

  /* 类型 Tab 移入抽屉后，这一行要承载「总数 + 各类型数量」；
     与工具按钮挤在同一行会把统计截断，因此让统计独占一行。 */
  .search-page--mobile .result-toolbar--summary {
    flex: 0 0 auto;
    padding: var(--ui-space-4, 4px) 0 var(--ui-space-7, 7px);
    flex-direction: row;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }

  .search-page--mobile .result-heading {
    width: 100%;
    min-width: 0;
    flex: 1 1 100%;
    display: flex;
    align-items: baseline;
    flex-direction: row;
    gap: var(--ui-space-7, 7px);
  }

  .search-page--mobile .result-title {
    flex: 0 0 auto;
    font-size: var(--ui-font-16, 16px);
  }

  .search-page--mobile .result-subtitle {
    min-width: 0;
    overflow: hidden;
    font-size: var(--ui-font-11, 11px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .search-page--mobile .toolbar-actions--mobile {
    flex: 0 0 auto;
    gap: var(--ui-space-4, 4px);
  }

  .search-page--mobile .mobile-toolbar-btn {
    min-width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    min-height: var(--ui-layout-40, 40px);
    padding: 0 var(--ui-space-9, 9px);
    gap: var(--ui-space-4, 4px);
    border: 1px solid var(--search-border-color);
    border-radius: 10px;
    color: var(--desc-color);
    background: var(--search-card-bg);
    font-size: var(--ui-font-12, 12px);
    line-height: 1;
  }

  .search-page--mobile .mobile-toolbar-btn--icon {
    width: var(--ui-layout-40, 40px);
    padding: 0;
  }

  .search-page--mobile .mobile-toolbar-btn.active {
    border-color: color-mix(in srgb, var(--primary-color) 35%, var(--search-border-color));
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 9%, var(--search-card-bg));
  }

  .search-page--mobile .mobile-toolbar-btn:disabled {
    opacity: 0.48;
  }

  .mobile-filter-count {
    min-width: 16px;
    height: 16px;
    padding: 0 var(--ui-space-4, 4px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    background: var(--primary-color);
    color: #fff;
    font-size: var(--ui-font-10, 10px);
    font-weight: 700;
  }

  .search-page--mobile .result-scroll-area {
    flex: 1 1 auto;
    min-height: 0;
    margin-top: 0;
    padding: 0 var(--ui-space-2, 2px) var(--ui-space-12, 12px);
    overflow: hidden auto;
    border: 0;
    border-radius: 0;
    background: transparent;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }

  .search-page.search-page--batch .result-scroll-area {
    padding-bottom: var(--ui-space-112, 112px);
    scroll-padding-bottom: 112px;
  }

  .search-page--mobile.search-page--batch .result-scroll-area {
    padding-bottom: var(--ui-space-164, 164px);
    scroll-padding-bottom: 164px;
  }

  .search-page--mobile .result-group {
    margin-top: var(--ui-space-9, 9px);
  }

  .search-page--mobile .result-group:first-child,
  .search-page--mobile .result-skeleton {
    margin-top: var(--ui-space-7, 7px);
  }

  .search-page--mobile .group-header {
    margin-bottom: var(--ui-space-6, 6px);
    padding: 0 var(--ui-space-2, 2px);
    font-size: var(--ui-font-12, 12px);
  }

  .search-page--mobile .result-grid,
  .search-page--mobile .result-grid--list {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-8, 8px);
  }

  .search-page--mobile .result-skeleton {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-8, 8px);
  }

  .search-page--mobile .result-sk-card {
    min-height: var(--ui-layout-106, 106px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    gap: var(--ui-space-7, 7px);
    border-radius: 14px;
  }

  .search-page--mobile .result-sk-line--desc2,
  .search-page--mobile .result-sk-line--meta2 {
    display: none;
  }

  .search-page--mobile .result-sk-meta {
    min-height: 11px;
    margin-top: 0;
  }

  .search-page--mobile .empty-state {
    min-height: 100%;
  }

  .mobile-filter-drawer {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-16, 16px);
  }

  .mobile-filter-field,
  .mobile-filter-section {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }

  .mobile-filter-label {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 650;
  }

  .mobile-filter-select {
    width: 100%;
  }

  .mobile-filter-search {
    padding-bottom: var(--ui-space-2, 2px);
  }

  .mobile-filter-search :deep(.b-input) {
    border-radius: 10px;
    font-size: var(--ui-font-13, 13px);
  }

  .mobile-filter-toggle {
    width: max-content;
    min-height: var(--ui-layout-34, 34px);
  }

  .mobile-filter-tags {
    max-height: 30dvh;
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    overflow-y: auto;
  }

  /* 类型筛选：两列多选，取代原来占一整行的类型 Tab */
  .mobile-filter-types {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }

  .mobile-filter-type {
    width: 100%;
    min-width: 0;
    height: var(--ui-layout-38, 38px);
    padding: 0 var(--ui-space-10, 10px);
    gap: var(--ui-space-7, 7px);
    justify-content: flex-start;
    border: 1px solid var(--search-border-color);
    border-radius: 10px;
    color: var(--text-color);
    background: var(--workspace-content) !important;
    font-size: var(--ui-font-13, 13px);
  }

  .mobile-filter-type.active {
    border-color: color-mix(in srgb, var(--primary-color) 55%, transparent);
    background: color-mix(in srgb, var(--primary-color) 10%, var(--workspace-content)) !important;
  }

  .mobile-filter-type .filter-count {
    margin-left: auto;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .mobile-filter-footer {
    position: sticky;
    bottom: 0;
    margin-top: auto;
    padding-top: var(--ui-space-10, 10px);
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
    background: var(--background-color);
  }

  .mobile-filter-footer :deep(.b_btn) {
    width: 100%;
    min-height: var(--ui-layout-40, 40px);
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .resource-scope-pane,
  .result-panel,
  .result-scroll-area {
    .workspace-open-surface();
  }

  .resource-scope-pane {
    .workspace-navigation-colors();
  }
  .resource-scope-item:hover {
    .workspace-navigation-hover();
  }
  .resource-scope-item.active {
    .workspace-navigation-selected();
  }
</style>
