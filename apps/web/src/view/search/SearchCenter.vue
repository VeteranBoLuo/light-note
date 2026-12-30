<template>
  <div class="search-center-route">
    <!-- 移动端独立顶栏常驻，切换首页和结果时保留输入焦点。 -->
    <ResourceCenterTopBar
      v-if="bookmark.isMobile"
      :keyword="queryState.keyword"
      input-id="mobile-search-page-input"
      :placeholder="t('resourceCenter.discover.mobilePlaceholder')"
      :return-home="!exploring"
      show-menu
      :selection-mode="batchMode"
      selection-variant="basic"
      :selected-count="selectedCount"
      :allow-sort="false"
      :allow-batch="false"
      search-actions
      :allow-publications="showPublicScope"
      @browse="browseAll"
      @organize="router.push('/organize')"
      @publish="openPublications"
      :create-label="t('inbox.quickCapture')"
      @update:keyword="onMobileSearchKeyword"
      @submit="submitSearch"
      @back="leaveSearchPage"
      @create="inbox.openQuickCapture()"
      @batch="toggleBatchMode"
      @filter="openFilters"
      @cancel-selection="exitBatchMode"
    >
      <template #search-suffix><SearchUsageHelp /></template>
    </ResourceCenterTopBar>

    <ResourcePageShell
      class="search-center-shell"
      :title="t('resourceCenter.title')"
      :subtitle="t('resourceCenter.subtitle')"
      compact-header
      :show-header="!bookmark.isMobile"
      title-actionable
      @title-click="resetSearchView"
      accent="neutral"
      layout="workspace"
    >
      <template #title-prefix>
        <SvgIcon class="resource-page-emblem" :src="icon.resource.centerEmblem" size="36" aria-hidden="true" />
      </template>
      <template #feedback><InlineReceipt v-model="selectionStore.receipt" /></template>
      <template #actions>
        <PublicationsEntry v-if="showPublicScope" @click="openPublications" />
      </template>
      <template v-if="!bookmark.isMobile" #meta>
        <ResourceCenterSectionNav @switching="saveSearchPosition" />
        <div v-if="!exploring" class="return-home">
          <BButton type="text" @click="resetSearchView">
            <SvgIcon :src="icon.toolbox.arrow" size="16" aria-hidden="true" />
            {{ t('resourceCenter.discover.back') }}
          </BButton>
        </div>
      </template>

      <div
        class="search-page"
        :class="{
          'search-page--mobile': bookmark.isMobile,
          'search-page--batch': batchMode,
        }"
      >
        <section class="search-layout" :class="{ exploring, 'without-preview': withoutPreview }" v-auto-scrollbar>
          <section class="search-header">
            <div v-if="exploring" class="explore-heading">
              <h2 class="explore-title">{{ t('resourceCenter.discover.title') }}</h2>
              <div class="explore-types" :lang="locale" role="group" :aria-label="t('resourceCenter.scopeTitle')">
                <BButton
                  v-for="type in SEARCH_CENTER_TYPE_LIST"
                  :key="type"
                  type="secondary"
                  :class="type"
                  @click="selectDesktopType(type)"
                >
                  <SvgIcon :src="type === 'file' ? icon.resource.cloud : getSearchTypeIcon(type)" size="16" aria-hidden="true" />
                  {{ getSearchTypeLabel(t, type) }}
                </BButton>
              </div>
            </div>
            <div v-else class="scope-row">
              <div class="scope-tabs" :aria-label="t('resourceCenter.scopeTitle')" role="group" @keydown="navigateScopes">
                <BButton
                  v-for="item in typeFilters"
                  :key="item.value"
                  class="scope-tab"
                  :class="[item.value, { active: isTypeFilterActive(item.value) }]"
                  :aria-pressed="isTypeFilterActive(item.value)"
                  @click="selectDesktopType(item.value)"
                >
                  <SvgIcon
                    v-if="!bookmark.isMobile"
                    :src="item.value === 'all' ? icon.navigation.portal : getSearchTypeIcon(item.value)"
                    size="16"
                    aria-hidden="true"
                  />
                  {{ item.label }} <small>{{ item.count }}</small>
                </BButton>
              </div>
              <template v-if="!bookmark.isMobile">
                <span class="total" role="status">{{
                  t('resourceCenter.totalCount', { count: filteredResultTotal })
                }}</span>
                <BCheckbox controlled :checked="queryState.untagged" @change="toggleUntagged">{{
                  t('resourceCenter.untagged')
                }}</BCheckbox>
              </template>
            </div>
            <div v-if="!bookmark.isMobile" class="search-band" @keydown.esc.stop="resetSearchView">
              <div class="search-header-input">
                <BInput
                  id="search-center-input"
                  v-model:value="queryState.keyword"
                  :placeholder="t('resourceCenter.discover.placeholder')"
                  height="44px"
                  @input="syncQueryDebounced"
                  @enter="submitSearch"
                >
                  <template #prefix>
                    <SvgIcon :src="icon.navigation.phone_search" size="17" aria-hidden="true" />
                  </template>
                  <template #suffix>
                    <BButton
                      v-if="queryState.keyword"
                      type="ghost"
                      icon-only
                      :aria-label="t('resourceCenter.clear')"
                      @mousedown.prevent
                      @click="clearKeyword"
                    >
                      <SvgIcon :src="icon.common.close" size="15" aria-hidden="true" />
                    </BButton>
                    <SearchUsageHelp v-else />
                  </template>
                </BInput>
                <BButton type="primary" class="submit-search" @mousedown.prevent @click="submitSearch">{{
                  t('resourceCenter.discover.search')
                }}</BButton>
              </div>
            </div>
            <div v-if="exploring && publicScope.included" class="home-scope">
              <PublicSearchScopeControl :hint="false" />
              <span>{{ t('publicResources.homeScope') }}</span>
            </div>
            <div v-if="exploring" class="popular-tags">
              <span v-if="popularTags.length">{{ t('resourceCenter.discover.tags') }}</span>
              <BButton v-for="tag in popularTags" :key="tag" class="popular-tag" @click="toggleTagFilter(tag)">
                <b aria-hidden="true">#</b><span>{{ tag }}</span>
              </BButton>
              <ResourceTagFilterPopover
                v-if="!bookmark.isMobile && tagOptions.length"
                compact
                :items="tagOptions"
                :selected="queryState.tags"
                :result-count="viewState.loading ? undefined : filteredResultTotal"
                discovery
                @visible="homePickerOpen = $event"
                @toggle="toggleTagFilter"
                @clear="clearTagFilters"
              />
              <BButton v-if="bookmark.isMobile && !popularTags.length" @click="openFilters">{{
                t('common.filter')
              }}</BButton>
            </div>
            <div v-else-if="!bookmark.isMobile" class="search-options">
              <PublicSearchScopeControl v-if="showPublicScope" :hint="false" :title="t('publicResources.scopeHint')" />
              <BButton
                type="text"
                class="reset-results"
                :class="{ 'reserve-slot': !hasActiveAdvancedFilters }"
                :disabled="!hasActiveAdvancedFilters"
                @click="clearAdvancedFilters"
              >
                {{ t('resourceCenter.clearFilters') }}
              </BButton>
              <div class="desktop-result-controls">
                <ResourceTagFilterPopover
                  v-if="tagOptions.length"
                  compact
                  :items="tagOptions"
                  :selected="queryState.tags"
                  @toggle="toggleTagFilter"
                  @clear="clearTagFilters"
                />
                <BSelect
                  class="filter-select"
                  variant="compact"
                  :leading-icon="icon.cloudSpace.sort"
                  :highlighted="queryState.sort !== defaultSortForKeyword(queryState.keyword)"
                  :aria-label="t('resourceCenter.sort.label')"
                  :options="sortOptions"
                  v-model:value="queryState.sort"
                  @change="applyQueryState('切换排序')"
                />
                <BSelect
                  class="filter-select"
                  variant="compact"
                  :leading-icon="icon.todoWorkspace.calendar"
                  :highlighted="queryState.date !== 'all'"
                  :aria-label="t('resourceCenter.date.label')"
                  :options="dateOptions"
                  v-model:value="queryState.date"
                  @change="applyQueryState('筛选时间范围')"
                />
                <BTabs
                  class="view-switch"
                  variant="segment"
                  :active-tab="queryState.view"
                  :options="[
                    { key: 'card', label: t('resourceCenter.discover.cards') },
                    { key: 'list', label: t('resourceCenter.discover.list') },
                  ]"
                  @change="setView(parseView($event))"
                >
                  <template #label="{ tab }">
                    <span class="view-switch-icon" :title="tab.label" :aria-label="tab.label">
                      <SvgIcon
                        :src="tab.key === 'card' ? icon.navigation.portal : icon.filterPanel.list"
                        size="15"
                        aria-hidden="true"
                      />
                      <span class="switch-title">{{ tab.label }}</span>
                    </span>
                  </template>
                </BTabs>
                <BTooltip :title="t('resourceCenter.refresh')">
                  <BButton
                    type="ghost"
                    icon-only
                    :disabled="viewState.loading"
                    :aria-busy="viewState.loading || undefined"
                    :aria-label="t('resourceCenter.refresh')"
                    @click="refreshData()"
                  >
                    <SvgIcon :src="icon.cloudSpace.preview.retry" size="16" aria-hidden="true" />
                  </BButton>
                </BTooltip>
                <BButton
                  v-if="manageInToolbar"
                  type="secondary"
                  class="manage-todos"
                  trailing-chevron
                  @click="manageTodos"
                >
                  {{ t('resourceCenter.todo.manage') }}
                </BButton>
                <BBatchToggle
                  v-else
                  size="small"
                  class="select-visible-btn"
                  :disabled="!batchMode && !selectableVisibleItems.length"
                  @click="toggleBatchMode"
                  :active="batchMode"
                />
              </div>
            </div>
            <div v-else class="result-toolbar">
              <span class="mobile-result-count" role="status">
                <span>{{ t('resourceCenter.discover.results', { count: filteredResultTotal }) }}</span>
                <span class="compact-total">{{ t('resourceCenter.count', { count: filteredResultTotal }) }}</span>
              </span>
              <BButton
                v-if="hasActiveAdvancedFilters"
                type="text"
                class="mobile-clear-filters"
                @click="clearAdvancedFilters"
                :aria-label="t('resourceCenter.clearFilters')"
              >
                {{ t('common.clear') }}
              </BButton>
              <BButton
                type="secondary"
                icon-only
                :aria-label="t(effectiveView === 'card' ? 'resourceCenter.view.list' : 'resourceCenter.view.card')"
                @click="setView(effectiveView === 'card' ? 'list' : 'card')"
              >
                <SvgIcon
                  :src="effectiveView === 'card' ? icon.filterPanel.list : icon.navigation.portal"
                  size="16"
                  aria-hidden="true"
                />
              </BButton>
              <BButton
                type="secondary"
                class="mobile-filter-btn"
                :class="{ active: mobileActiveFilterCount }"
                :aria-label="[t('common.filter'), mobileActiveFilterCount || ''].join(' ').trim()"
                @click="openFilters"
              >
                <SvgIcon :src="icon.cloudSpace.filter" size="15" aria-hidden="true" />
                <span class="filter-label">{{ t('common.filter') }}</span>
                <span v-if="mobileActiveFilterCount">{{ mobileActiveFilterCount }}</span>
              </BButton>
              <BButton v-if="manageInToolbar" type="secondary" class="manage-todos" trailing-chevron @click="manageTodos">
                {{ t('resourceCenter.todo.manage') }}
              </BButton>
              <BBatchToggle
                v-else
                size="small"
                :enter-label="t('resourceCenter.discover.batch')"
                :exit-label="t('resourceCenter.cancel')"
                :disabled="!batchMode && !selectableVisibleItems.length"
                @click="toggleBatchMode"
                :active="batchMode"
              />
            </div>
          </section>

          <SearchShelf
            v-if="exploring"
            :items="shelfItems"
            :visits="visits"
            :history-count="historyCount"
            @preview="previewShelfItem"
            @browse="browseAll"
          >
            <BLoading v-if="viewState.loading && !shelfItems.length" :loading="!!queryHint" inline :title="queryHint" />
            <div v-else-if="viewState.error && !homePickerOpen" class="result-error-state" role="alert">
              <p>{{ viewState.error.message }}</p
              ><BButton @click="refreshData()">{{ t('common.retry') }}</BButton>
            </div>
            <div v-else-if="!shelfItems.length" class="empty-state">
              <h3>{{ t('resourceCenter.discover.empty') }}</h3>
              <BButton type="primary" @click="inbox.openQuickCapture()">{{ t('inbox.quickCapture') }}</BButton>
            </div>
          </SearchShelf>
          <main v-else class="result-panel" :aria-busy="viewState.loading || viewState.loadingMore">
            <span v-if="shouldShowLoadingSkeleton && queryHint === t('common.stillLoading')" role="status">{{ queryHint }}</span>
            <BLoading v-if="queryHint && !shouldShowLoadingSkeleton" inline class="is-refreshing" loading :title="queryHint" />
            <p v-if="publicSearchFailed && !viewState.loading && !viewState.error" class="search-public-failure" role="status"
              >{{ t('publicResources.publicFailed') }}
              <BButton size="small" @click="refreshData()">{{ t('publicResources.retry') }}</BButton></p
            >
            <p v-if="publicScope.included" class="search-public-hint">{{ t('publicResources.privateFilters') }}</p>
            <div
              v-auto-scrollbar
              v-range-selection-scroll="rangeSelection"
              ref="resultScrollRef"
              class="result-scroll-area"
              :inert="viewState.loading || undefined"
              @touchstart.passive="pullRefresh.onTouchStart"
              @touchmove="pullRefresh.onTouchMove"
              @touchend.passive="pullRefresh.onTouchEnd"
              @touchcancel.passive="pullRefresh.onTouchCancel"
            >
              <TagMatchStrip v-if="!shouldShowLoadingSkeleton" :items="viewState.tagMatches" :keyword="resultKeyword" @open="openTagMatch" />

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
                  </div>
                </div>
              </div>

              <template v-else-if="visibleGroups.length">
                <div v-if="effectiveView==='list' && !bookmark.isMobile" class="columns">
                  <span>{{ t('resourceCenter.discover.name') }}</span><span>{{ t('resourceCenter.discover.format') }}</span>
                  <span>{{t('resourceCenter.tags')}}</span><span>{{ t('resourceCenter.dateLabel') }}</span>
                </div>
                <section v-for="group in visibleGroups" :key="group.type" class="result-group" :class="`is-${group.type}`">
                  <div
                    v-if="effectiveView === 'card' || (group.type === 'todo' && !manageInToolbar)"
                    class="group-header"
                  >
                    <SvgIcon :src="getSearchTypeIcon(group.type)" size="16" aria-hidden="true" />
                    <strong>{{ getSearchTypeLabel(t, group.type) }}</strong>
                    <span>{{ t('resourceCenter.count', { count: summaryTotals[group.type] }) }}</span>
                    <BButton
                      v-if="group.type === 'todo' && !manageInToolbar"
                      class="manage-todos"
                      type="text"
                      :size="bookmark.isMobile ? 'default' : 'small'"
                      trailing-chevron
                      @click="manageTodos"
                    >
                      {{ t(batchMode ? 'resourceCenter.todo.batchHint' : 'resourceCenter.todo.manage') }}
                    </BButton>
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
                    >
                      <SearchResultItem
                        :item="item"
                        :type-label="getSearchTypeLabel(t, item.type)"
                        :keyword="resultKeyword"
                        :inspected="!bookmark.isMobile && activeInspectedResourceKey === getItemSelectionKey(item)"
                        :selected="isItemSelected(item)"
                        :batch-mode="batchMode"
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

              <div v-else-if="!viewState.loading" class="empty-state">
                <img class="empty-art" src="@/assets/tagSpace/directory.webp" alt="" />
                <h3>{{ t('resourceCenter.emptyTitle') }}</h3>
                <p>{{ t(alternativeTypes.length ? 'resourceCenter.otherMatches' : 'resourceCenter.emptyDesc') }}</p>
                <template v-if="alternativeTypes.length">
                  <div class="alternative-types">
                    <BButton
                      v-for="(type, index) in alternativeTypes"
                      :key="type"
                      :type="index === 0 ? 'primary' : 'secondary'"
                      @click="selectDesktopType(type)"
                    >
                      {{ t('resourceCenter.viewMatches', { type: getSearchTypeLabel(t, type), count: summaryTotals[type] }) }}
                    </BButton>
                    <BButton type="secondary" @click="selectDesktopType('all')">{{ t('resourceCenter.searchAllTypes') }}</BButton>
                  </div>
                  <BButton type="text" @click="browseAll">{{ t('resourceCenter.clearAndBrowse') }}</BButton>
                </template>
                <div v-else-if="showSearchFeedback" class="empty-actions">
                  <BButton v-if="hasActiveAdvancedFilters" type="primary" @click="clearAdvancedFilters">
                    {{ t('resourceCenter.clearFilters') }}
                  </BButton>
                  <BButton type="secondary" @click="browseAll">{{ t('resourceCenter.discover.all') }}</BButton>
                </div>
                <div v-else class="empty-actions">
                  <BButton
                    type="secondary"
                    :leading-icon="icon.resource.bookmark"
                    class="empty-action-btn"
                    @click="router.push('/manage/editBookmark/add')"
                    v-click-log="{ module: '资源中心', operation: '空状态创建书签' }"
                  >
                    {{ t('resourceCenter.emptyActionBookmark') }}
                  </BButton>
                  <BButton
                    type="secondary"
                    :leading-icon="icon.resource.note"
                    class="empty-action-btn"
                    @click="router.push('/noteLibrary/add')"
                    v-click-log="{ module: '资源中心', operation: '空状态创建笔记' }"
                  >
                    {{ t('resourceCenter.emptyActionNote') }}
                  </BButton>
                  <BButton
                    type="secondary"
                    :leading-icon="icon.toolbox.upload"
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
                <BLoading v-if="viewState.loadingMore" inline :loading="!!appendHint" :title="appendHint" />
                <BButton v-else size="small" @click="loadMoreResults">{{ t('common.loadMore') }}</BButton>
              </div>
              <div v-if="appendError" role="alert"
                ><BButton @click="retryMoreResults">{{ t('common.retry') }}</BButton></div
              >
            </div>
          </main>

          <aside v-if="!bookmark.isMobile && !exploring && !withoutPreview" v-auto-scrollbar class="resource-inspector-pane" :inert="viewState.loading || undefined">
            <PublicResourceReader
              v-if="inspectedResource?.origin === 'public'"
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
              :todo-writable="todoWritable"
              :todo-pending="todoPending"
              @toggle-todo="handleTodoAction('toggle', $event)"
              @delete="deleteInspectedResource"
            />
          </aside>
        </section>
      </div>
    </ResourcePageShell>

    <BDrawer
      v-if="bookmark.isMobile"
      show-handle
      :open="mobileFilterVisible"
      :title="t('resourceCenter.mobileFiltersTitle')"
      placement="bottom"
      panel-class="resource-filter-drawer"
      body-padding="var(--ui-space-14, 14px) var(--ui-space-16, 16px) 0"
      @close="mobileFilterVisible = false"
    >
      <div class="mobile-filter-drawer">
        <PublicSearchScopeControl v-if="showPublicScope" />
        <div class="mobile-filter-section">
          <span class="mobile-filter-label">{{ t('resourceCenter.scopeTitle') }}</span>
          <div class="mobile-filter-types">
            <BButton
              v-for="item in typeFilters"
              :key="item.value"
              class="mobile-filter-type"
              :class="{ active: isTypeFilterActive(item.value) }"
              :aria-pressed="isTypeFilterActive(item.value)"
              @click="item.value === 'all' ? selectDesktopType('all') : toggleTypeFilter(item.value)"
            >
              <SvgIcon
                :src="item.value === 'all' ? icon.navigation.portal : getSearchTypeIcon(item.value)"
                size="16"
                aria-hidden="true"
              />
              {{ item.label }}<span class="filter-count">{{ item.count }}</span>
            </BButton>
          </div>
        </div>
        <div class="mobile-filter-section">
          <span class="mobile-filter-label">{{ t('resourceCenter.resourceState') }}</span>
          <BButton
            type="secondary"
            class="tagless-btn mobile-filter-toggle"
            :class="{ active: queryState.untagged }"
            :aria-pressed="queryState.untagged"
            @click="toggleUntagged"
          >
            {{ t('resourceCenter.untagged') }}
          </BButton>
        </div>

        <div v-if="tagOptions.length" class="mobile-filter-section">
          <div class="tag-heading">
            <span class="mobile-filter-label">{{ t('resourceCenter.tagFilter') }}</span>
            <BButton v-if="queryState.tags.length" type="text" @click="clearTagFilters">{{
              t('common.clear')
            }}</BButton>
          </div>
          <BInput v-model:value="tagSearch" height="44px" :placeholder="t('resourceCenter.tagSearchPlaceholder')" clearable>
            <template #prefix><SvgIcon :src="icon.navigation.search" size="16" aria-hidden="true" /></template>
          </BInput>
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
            >
              <template #label><SvgIcon v-if="!queryState.tags.includes(tag)" :src="icon.resource.tag" size="14" aria-hidden="true"/> {{ tag }}</template>
            </ResourceTagChip>
          </div>
          <span v-if="!filteredTagOptions.length" role="status">{{ t('resourceCenter.noTagMatches') }}</span>
        </div>
        <div class="mobile-filter-order">
          <BSelect
            variant="compact"
            :highlighted="queryState.sort !== defaultSortForKeyword(queryState.keyword)"
            :aria-label="t('resourceCenter.sort.label')"
            :leading-icon="icon.cloudSpace.sort"
            :options="sortOptions"
            v-model:value="queryState.sort"
            @change="applyQueryState('切换排序')"
          />
          <BSelect
            variant="compact"
            :highlighted="queryState.date !== 'all'"
            :aria-label="t('resourceCenter.date.label')"
            :leading-icon="icon.todoWorkspace.calendar"
            :options="dateOptions"
            v-model:value="queryState.date"
            @change="applyQueryState('筛选时间范围')"
          />
        </div>
        <div class="mobile-filter-footer">
          <BButton :disabled="!hasActiveAdvancedFilters" @click="clearAdvancedFilters">
            {{ t('resourceCenter.clearFilters') }}
          </BButton>
          <BButton type="primary" @click="mobileFilterVisible = false">{{
            t('resourceCenter.discover.apply', { count: filteredResultTotal })
          }}</BButton>
        </div>
      </div>
    </BDrawer>
    <BDrawer
      v-if="bookmark.isMobile || exploring"
      :open="mobileInspectorVisible"
      :title="t('resourceCenter.resourceDetails')"
      :placement="bookmark.isMobile ? 'bottom' : 'right'"
      width="var(--ui-layout-460, 460px)"
      show-handle
      :panel-class="
        bookmark.isMobile ? 'resource-inspector-drawer inspector-sheet' : 'resource-inspector-drawer inspector-side'
      "
      height="auto"
      body-padding="var(--ui-space-14, 14px) var(--ui-space-16, 16px) 0"
      @close="mobileInspectorVisible = false"
    >
      <PublicResourceReader
        v-if="inspectedResource?.origin === 'public'"
        class="drawer-public-reader"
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
        :todo-writable="todoWritable"
        :todo-pending="todoPending"
        @toggle-todo="handleTodoAction('toggle', $event)"
        @delete="deleteInspectedResource"
      />
    </BDrawer>

    <TodoUndoToast
      v-if="todoUndo"
      :action="todoUndo"
      :loading="!!todoPending"
      :mobile="bookmark.isMobile"
      :class="{ 'above-batch': batchMode }"
      :style="{ '--batch-inset': rangeSelection.inset + 'px' }"
      @undo="todoActions.undoLast"
      @dismiss="todoUndo = null"
    />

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
      :show-clear="selectedCount > 0 && !allMatchingActive"
      :show-mobile-primary="false"
      :primary-label="t('materialReview.title')"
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
          :disabled="selectionStore.busy || (!allMatchingActive && !batchResultTotal)"
          :inert="viewState.loading || undefined"
          :title="allMatchingActive ? undefined : t('resourceSelection.matchingScope')"
          @click="toggleSelectAllMatching()"
          >{{ matchingActionLabel }}</BButton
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
      :initial-result="explicitSearchAiResourceContext ? analysisResults.get(analysisKey) : undefined"
      @analysis="rememberAnalysis"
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

<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  import { fetchSearchDiscovery } from '@/api/search';

  type Discovery = Awaited<ReturnType<typeof fetchSearchDiscovery>>;
  const discoveryEntry = createRecentPageRead<Discovery>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

<script setup lang="ts">
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import SearchShelf from '@/components/searchCenter/SearchShelf.vue';
  import { personalDeskOwner, readDesk, useDeskChanges, type DeskVisit } from '@/utils/deskHistory';
  import SearchUsageHelp from '@/components/search/SearchUsageHelp.vue';
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import { vRangeSelect, vRangeSelectionScroll } from '@/directives/rangeSelection';
  import { usePublicResourceScope } from '@/store/publicResourceScope';
  import { useSearchResourcePublication } from '@/composables/useSearchResourcePublication';
  import { fetchCombinedSearch } from '@/api/publicResources';
  import { clearSearchPageResults, searchIdentityVersion } from '@/api/searchCache';
  import PublicSearchScopeControl from '@/components/publicResources/PublicSearchScopeControl.vue';
  import PublicResourceReader from '@/components/publicResources/PublicResourceReader.vue';
  import { useProjectResourceAction } from '@/composables/useProjectResourceAction';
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
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import RightMenu from '@/components/base/RightMenu.vue';
  import icon from '@/config/icon.ts';
  import { resourceActionMenu } from '@/utils/resourceActionMenu';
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
  import { useLoadingHint } from '@/composables/useLoadingHint';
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
  import { getSearchTypeIcon, getSearchNoteTypeLabel, getSearchTypeLabel, SEARCH_CENTER_TYPE_LIST } from '@/components/searchCenter/searchMeta.ts';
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
  import PublicationsEntry from '@/components/searchCenter/PublicationsEntry.vue';
  import organizeStore from '@/store/organize';
  import ResourceCenterSectionNav from '@/components/searchCenter/ResourceCenterSectionNav.vue';
  import ResourceCenterTopBar from '@/components/searchCenter/ResourceCenterTopBar.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import { isAiDocumentFileNameSupported } from '@lightnote/shared';
  import type { AiSkillResourceRef, AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { SEARCH_PAGE_SIZE, mergeResourcePage } from '@/utils/resourcePagination';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import TagMatchStrip from '@/components/searchCenter/TagMatchStrip.vue';
  import ResourceTagFilterPopover from '@/components/searchCenter/ResourceTagFilterPopover.vue';
  import TodoUndoToast from '@/components/todo/TodoUndoToast.vue';
  import { useSearchTodoActions } from '@/components/searchCenter/useSearchTodoActions';
  import ResourceInspectorPanel from '@/components/searchCenter/ResourceInspectorPanel.vue';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import {
    findVerticalScrollContainer,
    scrollNearestHorizontallyIntoContainer,
    scrollNearestIntoContainer,
  } from '@/utils/scrolling';
  import {
    captureSearchPosition,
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

  const { canJoinProject, joinProject } = useProjectResourceAction();
  const BookmarkSnapshotModal = defineAsyncComponent(
    () => import('@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue'),
  );
  const SearchResultItem = SearchResultItemComp;
  const route = useRoute();
  const router = useRouter();
  const user = useUserStore();
  const organizer = organizeStore();
  const publicScope = usePublicResourceScope();
  const showPublicScope = computed(() => publicScope.eligible && publicScope.caps.enabled);
  const publicSearchFailed = ref(false);
  const appendError = ref(false);
  const personalSummaryTotals = ref<Record<string, number>>({});
  let usingPersonalFallback = false;
  const searchReturnScope = computed(() => buildNoteDetailRequestScope(user));
  trackSearchReturnNavigation(router);
  const bookmark = bookmarkStore();
  const inbox = inboxStore();
  const { addResourcesToInbox } = useInboxEnqueue();
  const { t, locale } = useI18n();

  const SEARCH_VIEW_STORAGE_KEY = 'resource-center-view-mode';
  const SEARCH_QUERY_KEYS = ['q', 'type', 'sort', 'view', 'tags', 'date', 'untagged', 'public', 'browse'] as const;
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
  const browse = ref(false);
  const homePickerOpen = ref(false);
  const visits = ref<DeskVisit[]>([]);
  const historyCount = ref(0);
  const shelfItems = ref<DisplaySearchItem[]>([]);
  const popularTags = ref<string[]>([]);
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

  const refreshLoadedResults = () => loadData({ force: true, silent: true, preserveLoaded: true });
  const selectionSession = useResourceSelection(
    'search',
    computed(() => viewState.rawItems.filter((item) => item.origin !== 'public' && isTaggableResourceType(item.type))),
    undefined,
    computed(() => viewState.loading),
    refreshLoadedResults,
  );
  const selectedIds = selectionSession.ids;
  const outcomeDrawerOpen = ref(false);
  const outcomeResources = ref<ResourceOutcomeResource[]>([]);
  watch(outcomeDrawerOpen, (open) => {
    if (!open) {
      explicitSearchAiResourceContext.value=null;
      selectionSession.finish();
    }
  });
  const explicitSearchAiResourceContext = ref<{
    ref: AiSkillResourceRef;
    type: TaggableResourceType;
    title: string;
    updatedAt: number;
  } | null>(null);
  const analysisResults = new Map<string, AiSkillResponse>();
  watch(() => [user.id, user.adminContext], () => {
    closeSearchAi();
    analysisResults.clear();
  }, { flush: 'sync' });
  const analysisKey = computed(() => JSON.stringify([user.id, user.adminContext, explicitSearchAiResourceContext.value]));
  function rememberAnalysis(result: AiSkillResponse) {
    if (!explicitSearchAiResourceContext.value || !result.sources.length || result.skillId!=='search.summarize_selected') return;
    if (analysisResults.size >= 30) analysisResults.delete(analysisResults.keys().next().value!);
    analysisResults.set(analysisKey.value, result);
  }
  const allMatchingSummary = computed(() => selectionStore.query?.summary || null);
  const excludedSelectionIds = computed({
    get: () => (selectionStore.query?.excludedItems || []).map(getItemSelectionKey),
    set: (ids: string[]) => {
      if (selectionStore.query && !selectionStore.busy)
        selectionStore.query.excludedItems = ids.map(selectionItemFromKey).filter(Boolean);
    },
  });
  const selectionPreviewLoading = ref(false);

  const effectiveView = computed<ResourceView>(() => queryState.view);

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

  const fetchingResults = ref(false);
  const queryHint = useLoadingHint(() => fetchingResults.value && viewState.loading);
  const appendHint = useLoadingHint(() => viewState.loadingMore);
  const shouldShowLoadingSkeleton = computed(
    () => !!queryHint.value && !viewState.rawItems.length && !viewState.tagMatches.length,
  );
  // 请求期间沿用上次结果的分组和高亮词，避免新条件把旧列表提前过滤为空。
  const resultKeyword = ref('');
  const resultTypes = ref<SearchCenterType[]>([]);
  const mappedItems = computed(() => mapDisplayItems(viewState.rawItems, resultKeyword.value, t));
  const selectedTypes = computed<SearchCenterType[]>(() =>
    queryState.types.length ? queryState.types : [...SEARCH_CENTER_TYPE_LIST],
  );
  // 搜索结果始终按资源类型分组；每组内部沿用服务端返回的相关度/排序顺序，避免搜索后丢失分组标题。
  const visibleGroups = computed(() => buildVisibleGroups(mappedItems.value, resultTypes.value));

  const allVisibleItems = computed(() => visibleGroups.value.flatMap((group) => group.items));
  const inspectedResourceKey = ref('');
  const hasActiveAdvancedFilters = computed(() =>
    Boolean(
      queryState.tags.length ||
      queryState.date !== 'all' ||
      queryState.untagged ||
      queryState.types.length ||
      queryState.sort !== defaultSortForKeyword(queryState.keyword),
    ),
  );
  const showSearchFeedback = computed(() => Boolean(queryState.keyword.trim() || hasActiveAdvancedFilters.value));
  const showShelf = computed(() => !browse.value && !showSearchFeedback.value && !batchMode.value);
  const exploring = computed(() => showShelf.value || homePickerOpen.value);
  const inspectedResource = computed(() =>
    exploring.value
      ? shelfItems.value.find((item) => getItemSelectionKey(item) === inspectedResourceKey.value) || null
      : allVisibleItems.value.find((item) => getItemSelectionKey(item) === inspectedResourceKey.value) ||
        allVisibleItems.value[0] ||
        null,
  );
  const activeInspectedResourceKey = computed(() =>
    inspectedResource.value ? getItemSelectionKey(inspectedResource.value) : '',
  );
  watch(activeInspectedResourceKey, (key) => {
    const target = explicitSearchAiResourceContext.value;
    if (target && key !== getItemSelectionKey({ type: target.type, id: target.ref.id })) closeSearchAi();
  });
  const publication = useSearchResourcePublication(
    computed(() => {
      const item = inspectedResource.value;
      const inspectorVisible = bookmark.isMobile || exploring.value ? mobileInspectorVisible.value : !outcomeDrawerOpen.value;
      if (!inspectorVisible || !item || item.origin === 'public') return null;
      if (item.type !== 'bookmark' && (item.type !== 'note' || item.raw?.type === 'drawing')) return null;
      return { kind: item.type, sourceId: item.id, title: item.title };
    }),
  );
  const inspectedResourceIcon = computed(() => getSearchTypeIcon(inspectedResource.value?.type ?? 'bookmark'));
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
  const inspectedNoteTypeLabel = computed(() => getSearchNoteTypeLabel(t, inspectedResource.value?.raw?.type));
  // 标签是筛选条件与空间导航，不进入资源勾选、批量处理或右侧检查器。
  const selectableVisibleItems = computed(() =>
    allVisibleItems.value.filter((item) => item.origin !== 'public' && isTaggableResourceType(item.type)),
  );
  const batchTypes = computed(() => selectedTypes.value.filter(isTaggableResourceType));
  const batchResultTotal = computed(() =>
    batchTypes.value.reduce((sum, type) => sum + Number(personalSummaryTotals.value[type] || 0), 0),
  );
  // 按完整匹配数判断，首屏只加载出待办时仍可能有下一页资料。
  const todoOnly = computed(() =>
    !batchTypes.value.length ||
    (selectedTypes.value.includes('todo') && summaryTotals.value.todo > 0 &&
      batchTypes.value.every((type) => !summaryTotals.value[type])),
  );
  const manageInToolbar = computed(() => todoOnly.value && !batchMode.value);
  watch([todoOnly, () => selectedIds.value.length, () => selectionStore.query], () => {
    if (batchMode.value && todoOnly.value && !selectedIds.value.length && !selectionStore.query) exitBatchMode();
  });

  function manageTodos() {
    if (syncTimer.value) clearTimeout(syncTimer.value);
    void router.push({ path: '/inbox', query: { tab: 'todo', todoSearch: queryState.keyword.trim() } });
  }
  // 各分类的数量由同一份统计返回。切换分类或排序不改变统计范围，沿用已核实的数字。
  const countScope = computed(() => JSON.stringify([
    queryState.keyword.trim(), queryState.tags, queryState.date, queryState.untagged, publicScope.included,
  ]));
  const resolvedCountScope = ref('');
  function displayCount(count: number) {
    return viewState.error || resolvedCountScope.value !== countScope.value ? '—' : count;
  }
  const filteredResultTotal = computed(() =>
    displayCount(selectedTypes.value.reduce((sum, type) => sum + Number(summaryTotals.value[type] || 0), 0)),
  );
  const allMatchingActive = computed(() => allMatchingSummary.value?.mode === 'allMatching');
  const matchingActionLabel = computed(() =>
    t(allMatchingActive.value ? 'resourceSelection.cancelMatching' : 'resourceSelection.selectMatching'),
  );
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
      label: matchingActionLabel.value,
      description: allMatchingActive.value ? undefined : t('resourceSelection.matchingScope'),
      icon: icon.filterPanel.check,
      disabled: selectionStore.busy || viewState.loading || (!allMatchingActive.value && !batchResultTotal.value),
    },
    {
      key: 'outcome',
      label: t('materialReview.title'),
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
  ].filter((action) => !allMatchingActive.value || action.key !== 'clear'));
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
  const mobileActiveFilterCount = computed(
    () =>
      queryState.tags.length +
      Number(queryState.date !== 'all') +
      Number(queryState.untagged) +
      Number(queryState.types.length > 1) +
      Number(queryState.sort !== defaultSortForKeyword(queryState.keyword)),
  );



  const typeFilters = computed(() => [
    {
      value: 'all' as const,
      label: t('resourceCenter.types.all'),
      count: displayCount(SEARCH_CENTER_TYPE_LIST.reduce((sum, type) => sum + Number(summaryTotals.value[type] || 0), 0)),
    },
    ...SEARCH_CENTER_TYPE_LIST.map((type) => ({
      value: type,
      label: getSearchTypeLabel(t, type),
      count: displayCount(summaryTotals.value[type]),
    })),
  ]);

  const alternativeTypes = computed(() => {
    if (!queryState.types.length || batchMode.value || viewState.loading || viewState.error) return [];
    return SEARCH_CENTER_TYPE_LIST.filter((type) => !queryState.types.includes(type) && summaryTotals.value[type] > 0);
  });

  function menuForSearchItem(item: DisplaySearchItem) {
    const openItem = {
      key: 'open',
      label: t(item.type === 'todo' ? 'resourceCenter.todo.open' : 'resourceCenter.openResource'),
      icon: icon.noteTree.openPage,
    };
    if (item.origin === 'public' || item.type === 'todo') return [openItem];
    return resourceActionMenu(t, {
      openPage: openItem,
      locate: item.type === 'file',
      ask: { key: 'ai', label: t('resourceCenter.analyzeResourceMenu') },
      joinProject: canJoinProject.value,
      inbox: { key: 'addInbox' },
      archive: item.type === 'bookmark' && { key: 'readArchive' },
      trash: { key: 'delete' },
    });
  }

  function isTypeFilterActive(type: SearchCenterType | 'all') {
    return type === 'all' ? queryState.types.length === 0 : queryState.types.includes(type);
  }

  function toggleTypeFilter(type: SearchCenterType) {
    const selected = new Set(queryState.types);
    if (selected.has(type)) selected.delete(type);
    else selected.add(type);
    queryState.types = SEARCH_CENTER_TYPE_LIST.filter(item => selected.has(item));
    if (queryState.types.length === SEARCH_CENTER_TYPE_LIST.length) queryState.types = [];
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
      path: rawItem.path,
      category: rawItem.category,
      url: rawItem.url,
      route: rawItem.route,
      iconUrl: rawItem.iconUrl,
      tags: Array.isArray(rawItem.tags) ? rawItem.tags : [],
      titleMatch: rawItem.titleMatch,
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
      // 从带关键词或筛选的直达链接进入后，移除最后一个条件仍应停在结果页。
      browse.value = route.query.browse === '1' || showSearchFeedback.value;
    } finally {
      isRouteApplying.value = false;
    }
  }

  function buildQueryPayload() {
    const q = queryState.keyword.trim();
    return {
      ...(publicScope.included || route.query.public !== undefined ? { public: publicScope.included ? '1' : '0' } : {}),
      ...(browse.value && !showSearchFeedback.value ? { browse: '1' } : {}),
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
    const result = await fetchGlobalSearch(keyword, pageSize, force, { ...query, includeTodoTotal: true }, { activity: append ? 'incremental' : 'foreground' });
    return { ...result, publicSearchFailed: usingPersonalFallback };
  }

  function showDiscovery(shelf: Discovery, history: DeskVisit[]) {
    visits.value = history;
    popularTags.value = shelf.popularTags || [];
    historyCount.value = shelf.historyCount || 0;
    shelfItems.value = mapDisplayItems(normalizeSearchResultItems(shelf), '', t);
    viewState.tagOptions = shelf.tagOptions || [];
    viewState.rawItems = [];
    viewState.tagMatches = [];
    viewState.error = null;
  }

  // 下拉刷新只用顶部指示器。重置游标，失败时恢复分页并保留原结果。
  async function loadData({ force = false, append = false, silent = false, preserveLoaded = false, entry = false } = {}) {
    const saved = organizer.searchPosition;
    const sectionReturn = saved && saved.scope === searchReturnScope.value && saved.path === route.fullPath &&
      saved.view === effectiveView.value ? saved : null;
    const returnSnapshot = !append
      ? readSearchReturn(searchReturnScope.value, route.fullPath, effectiveView.value) ?? sectionReturn
      : null;
    const loadedCount = returnSnapshot?.loadedCount ?? (preserveLoaded ? viewState.rawItems.length : 0);
    if (silent && (viewState.loading || viewState.loadingMore)) return false;
    if (append && (exploring.value || viewState.loading || viewState.loadingMore || !viewState.hasMore)) return false;
    const loadingShelf = showShelf.value;
    const history = loadingShelf ? readDesk(personalDeskOwner(user)).opened : [];
    const opened = history.map((item) => item.key);
    const shelfKey = resourceEntryKey(user, locale.value, opened);
    const cached = entry && loadingShelf ? discoveryEntry.peek(shelfKey) : undefined;
    if (cached) showDiscovery(cached, history);
    const seq = append ? requestSeq : ++requestSeq;
    if (!append) {
      fetchingResults.value = !silent;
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
    }
    try {
      await publicScope.ensure();
      if (seq !== requestSeq) return false;
      if (loadingShelf) {
        const shelf = await discoveryEntry.read(
          shelfKey,
          () => fetchSearchDiscovery(opened, { silent: silent || Boolean(cached) }),
          !entry,
        );
        if (seq !== requestSeq) return false;
        showDiscovery(shelf, history);
        return true;
      }
      const requestedCountScope = countScope.value;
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
      if (!append) {
        resultKeyword.value = queryState.keyword;
        resultTypes.value = [...selectedTypes.value];
      }
      viewState.rawItems = append
        ? mergeResourcePage(viewState.rawItems, normalizedItems, (item) => getItemSelectionKey(item))
        : normalizedItems;
      viewState.nextCursor = res.nextCursor || null;
      viewState.hasMore = Boolean(res.hasMore);
      if (Array.isArray(res.tagOptions)) viewState.tagOptions = res.tagOptions;
      if (!append) viewState.tagMatches = queryState.keyword.trim() ? res.tagMatches || [] : [];
      if (res.typeTotals) {
        resolvedCountScope.value = requestedCountScope;
        personalSummaryTotals.value = { ...(res.personalTypeTotals || res.typeTotals) };
        summaryTotals.value = {
          bookmark: Number(res.typeTotals.bookmark || 0),
          note: Number(res.typeTotals.note || 0),
          file: Number(res.typeTotals.file || 0),
          tag: Number(res.typeTotals.tag || 0),
          todo: Number(res.typeTotals.todo || 0),
        };
      } else if (!append) {
        personalSummaryTotals.value = {};
        resolvedCountScope.value = '';
        summaryTotals.value = { bookmark: 0, note: 0, file: 0, tag: 0, todo: 0 };
      }

      if (returnSnapshot) {
        // The real result nodes must replace the loading skeleton before measuring anchors.
        viewState.loading = false;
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
          if (organizer.searchPosition === returnSnapshot) organizer.searchPosition = null;
          else consumeSearchReturn(returnSnapshot);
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
        if (loadingShelf) {
          shelfItems.value = [];
          popularTags.value = [];
        }
        viewState.rawItems = [];
        viewState.tagMatches = [];
        resolvedCountScope.value = '';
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
        fetchingResults.value = false;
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
    return loadData({ append: true });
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

  let queryInterrupted = false;
  function syncQueryNow() {
    if (syncTimer.value) clearTimeout(syncTimer.value);
    syncTimer.value = null;
    const query = buildQueryPayload();
    if (isSameSearchQuery(query)) {
      if (queryInterrupted) {
        queryInterrupted = false;
        void loadData();
      } else if (!fetchingResults.value) viewState.loading = false;
      return;
    }
    viewState.loading = true;
    router.replace({ path: '/search', query });
  }

  function reconcileImplicitSortForKeyword() {
    if (!normalizeQueryValue(route.query.sort)) {
      queryState.sort = defaultSortForKeyword(queryState.keyword);
    }
  }

  function syncQueryDebounced() {
    if (syncTimer.value) clearTimeout(syncTimer.value);
    // 防抖内不接收上一个关键词的结果。若退回原 URL，需要补取被中断的查询。
    if (fetchingResults.value) queryInterrupted = true;
    fetchingResults.value = false;
    requestSeq++;
    viewState.loadingMore = false;
    if (queryState.keyword.trim()) browse.value = true;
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

  function previewShelfItem(item: DisplaySearchItem) {
    inspectResource(item);
    mobileInspectorVisible.value = true;
  }
  function browseAll() {
    browse.value = true;
    if (showSearchFeedback.value) {
      queryState.keyword = '';
      clearAdvancedFilters();
    } else applyQueryState('查看全部资源');
  }
  function openFilters() {
    if (exploring.value) browseAll();
    tagSearch.value = '';
    mobileFilterVisible.value = true;
  }

  function submitSearch() {
    if (!queryState.keyword.trim()) browse.value = true;
    focusSearchInput();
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

  function navigateScopes(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const buttons = Array.from((event.currentTarget as HTMLElement).querySelectorAll('button'));
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const last = buttons.length - 1;
    const targets: Record<string, number> = {
      ArrowLeft: index ? index - 1 : last,
      ArrowRight: index === last ? 0 : index + 1,
      Home: 0,
      End: last,
    };
    const target = buttons[targets[event.key]];
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    scrollNearestHorizontallyIntoContainer(event.currentTarget as HTMLElement, target);
    target.click();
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
    browse.value = true;
    reconcileImplicitSortForKeyword();
    focusSearchInput();
    applyQueryState('清空搜索关键词');
  }

  function toggleUntagged() {
    queryState.untagged = !queryState.untagged;
    if (queryState.untagged) queryState.tags = [];
    applyQueryState('筛选无标签资源');
  }

  function toggleTagFilter(tag: string) {
    queryState.untagged = false;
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
    organizer.searchPosition = null;
    exitBatchMode();
    closeSearchAi();
    inspectedResourceKey.value = '';
    mobileInspectorVisible.value = false;
    mobileFilterVisible.value = false;
    browse.value = false;
    homePickerOpen.value = false;
    queryState.keyword = '';
    resetFilters();
    applyQueryState('返回查找首页');
    if (!bookmark.isMobile) focusSearchInput();
    void nextTick(() => {
      resultScrollRef.value?.scrollTo({ top: 0 });
      document.querySelector<HTMLElement>('.search-center-route .search-layout')?.scrollTo({ top: 0 });
    });
  }
  function clearAdvancedFilters() {
    browse.value = true;
    resetFilters();
    applyQueryState('清空筛选');
  }

  function resetFilters() {
    tagSearch.value = '';
    queryState.type = 'all';
    queryState.tags = [];
    queryState.date = 'all';
    queryState.untagged = false;
    queryState.types = [];
    queryState.sort = defaultSortForKeyword(queryState.keyword);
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
      await Promise.all([loadData({ force: true, silent }), publication.refresh()]);
    } catch (error) {
      if (silent) throw error;
    }
  }

  useDeskChanges(user, ({ opened }) => {
    if (!showShelf.value || JSON.stringify(opened) === JSON.stringify(visits.value)) return;
    // 只更新首页，保留当前筛选、分页和检查器。
    void loadData({ force: true, silent: true }).catch(() => {});
  });

  function openItem(item: DisplaySearchItem) {
    if (item.type === 'note') inspectedResourceKey.value = getItemSelectionKey(item);
    navigateToSearchResult(router, item, { noteReturnPath: route.fullPath });
  }

  const withoutPreview = computed(() => !exploring.value && !viewState.loading && !visibleGroups.value.length);

  function saveSearchPosition(path: string) {
    // 防抖尚未结束时，保存输入框里的最新条件，不把旧列表的定位套到新结果。
    if (viewState.loading) organizer.sectionPaths.resources = router.resolve({ path: '/search', query: buildQueryPayload() }).fullPath;
    organizer.searchPosition = exploring.value || viewState.loading ? null : captureSearchPosition({
      scope: searchReturnScope.value, path, view: effectiveView.value,
      loadedCount: viewState.rawItems.length, inspectedKey: activeInspectedResourceKey.value,
    }, resultScrollContainer());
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
    if (!batchMode.value && !selectableVisibleItems.value.length) return;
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
        title: t('resourceSelection.selectMatching'),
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
      closeSearchAi();
      if (selectionStore.query && key !== matchingQueryKey(selectionStore.query.query)) {
        selectionStore.query = null;
        selectionStore.busy = false;
        selectionStore.revision++;
        message.info(t('resourceSelection.queryChanged'));
      }
    },
  );

  function closeSearchAi() {
    if (explicitSearchAiResourceContext.value) outcomeDrawerOpen.value=false;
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
      updatedAt: item.updatedAtMs,
    };
    outcomeResources.value = [
      {
        type: item.type,
        id: String(item.id),
        title: item.title || t('inbox.untitled'),
        quickReadable: item.type !== 'file' || isAiDocumentFileNameSupported(item.title),
      },
    ];
    outcomeDrawerOpen.value = true;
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

  const todoActions = useSearchTodoActions(refreshLoadedResults);
  const { writable: todoWritable, pending: todoPending, undo: todoUndo } = todoActions;

  function handleTodoAction(action: 'toggle' | 'remove', item: DisplaySearchItem) {
    const snapshot = snapshotDisplaySearchItem(item);
    const key = getItemSelectionKey(snapshot);
    const path = route.fullPath;
    const scope = searchReturnScope.value;
    const identity = searchIdentityVersion();
    const stillInspecting = () =>
      path === route.fullPath && scope === searchReturnScope.value &&
      identity === searchIdentityVersion() && activeInspectedResourceKey.value === key;
    const apply = () => {
      if (!stillInspecting()) return;
      inspectedResourceKey.value = key;
      return action === 'remove' ? todoActions.remove(snapshot, stillInspecting) : todoActions.toggle(snapshot);
    };
    if (mobileInspectorVisible.value) void closeMobileInspectorThen(apply);
    else void apply();
  }

  function deleteInspectedResource(item: DisplaySearchItem) {
    if (item.type === 'todo') handleTodoAction('remove', item);
    else handleItemMenu('delete', item);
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
      title: t('inbox.deleteConfirmTitle'),
      content: t('resourceCenter.deleteConfirmTrash', { type: typeLabel, name }),
      keyboard: true,
      okType: 'danger',
      okText: t('inbox.deleteConfirmOk'),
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
      keyboard: true,
      okType: 'danger',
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
      if (publicScope.included) await refreshLoadedResults();
    },
    canRefresh: () => !viewState.loading && !viewState.loadingMore,
  });
  let dataTarget = '';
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
      if (route.path !== '/search') {
        dataTarget = '';
        return;
      }
      mobileInspectorVisible.value = false;
      const identityChanged = Boolean(
        previous?.[1] && (previous[1] !== searchReturnScope.value || previous[2] !== searchIdentityVersion()),
      );
      if (identityChanged) {
        requestSeq += 1;
        homePickerOpen.value = false;
        mobileFilterVisible.value = false;
        shelfItems.value = [];
        visits.value = [];
        popularTags.value = [];
        historyCount.value = 0;
        viewState.rawItems = [];
        viewState.tagOptions = [];
        viewState.tagMatches = [];
        viewState.nextCursor = null;
        viewState.hasMore = false;
        inspectedResourceKey.value = '';
        resolvedCountScope.value = '';
        summaryTotals.value = { bookmark: 0, note: 0, file: 0, tag: 0, todo: 0 };
        personalSummaryTotals.value = {};
      }
      const priorTarget = queryInterrupted ? null : dataTarget;
      queryInterrupted = false;
      applyRouteState(identityChanged);
      dataTarget = JSON.stringify([
        showShelf.value,
        queryState.keyword,
        queryState.types,
        queryState.sort,
        queryState.tags,
        queryState.date,
        queryState.untagged,
        publicScope.included,
      ]);
      if (
        identityChanged &&
        route.query.public !== undefined &&
        String(route.query.public) !== (publicScope.included ? '1' : '0')
      ) {
        dataTarget = '';
        void router.replace({ path: '/search', query: { ...route.query, public: publicScope.included ? '1' : '0' } });
        return;
      }
      if (!identityChanged && priorTarget === dataTarget && !isInitialRouteLoad) {
        if (!fetchingResults.value) viewState.loading = false;
        nextTick(() => {
          const root = resultScrollRef.value;
          const active = root?.querySelector<HTMLElement>('.result-item--inspected');
          if (root && active) scrollNearestIntoContainer(root, active);
        });
        return;
      }
      nextTick(() => {
        const scrollRoot = resultScrollContainer();
        scrollRoot?.scrollTo({ top: 0 });
      });
      // 模块级搜索缓存用于同页筛选/视图切换，不能跨页面进入继续充当资源事实源。
      // 每次 SearchCenter 重新挂载时强制请求一次，确保新增、编辑或删除后的资源立即可见。
      if (isInitialRouteLoad) clearSearchPageResults();
      const force = isInitialRouteLoad || identityChanged;
      const entry = isInitialRouteLoad;
      isInitialRouteLoad = false;
      void loadData({ force, entry });
    },
    { immediate: true },
  );

  watch(
    () => queryState.view,
    (val) => {
      localStorage.setItem(SEARCH_VIEW_STORAGE_KEY, val);
    },
  );

  watch(exploring, () => {
    mobileInspectorVisible.value = false;
    void setupResultLoadObserver();
  });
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

  // 结果页先回查找首页，首页再回来源页。
  function leaveSearchPage() {
    if (batchMode.value) exitBatchMode();
    else if (!exploring.value) resetSearchView();
    else returnToPreviousPage(router, '/home');
  }

  // 打开资源中心自动聚焦搜索框(移动端不主动聚焦,避免一进页面就弹出软键盘)。
  onMounted(() => {
    void setupResultLoadObserver();

    if (!bookmark.isMobile) focusSearchInput();
  });

  onBeforeUnmount(() => {
    if (syncTimer.value) clearTimeout(syncTimer.value);
    requestSeq += 1;
    resultLoadObserver?.disconnect();
  });
</script>

<style scoped lang="less">
  .search-public-hint {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .search-public-failure {
    font-size: var(--ui-font-12, 12px);
    color: var(--warning-color);
    padding: var(--ui-space-8, 8px) 0;
  }
  .return-home {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    margin-left: var(--ui-space-10, 10px);
    &::before {
      content: '';
      height: var(--ui-layout-18, 18px);
      border-left: 1px solid var(--workspace-border);
    }
    .b_btn {
      height: var(--ui-control-32, 32px);
      padding-inline: var(--ui-space-10, 10px);
      gap: var(--ui-space-5, 5px);
      color: var(--workspace-purple-text);
      font-size: var(--ui-font-13, 13px);
      &:hover {
        background: var(--workspace-purple-selected);
      }
      > :first-child {
        transform: rotate(180deg);
      }
    }
  }
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .search-center-route {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .search-center-route .search-center-shell {
    padding: 0;
    gap: 0;
    flex: 1;
    min-height: 0;
  }

  .search-center-shell :deep(.resource-page-body) {
    overflow: hidden;
  }

  .search-page {
    --search-card-bg: var(--workspace-content);
    --search-border-color: var(--workspace-border);
    --search-muted-bg: var(--workspace-canvas);
    height: 100%;
    min-height: 0;
    overflow: hidden;
    color: var(--workspace-text);
  }

  .search-layout {
    .workspace-open-surface();
    --list-columns: minmax(0, 2fr) minmax(0, 1.15fr) minmax(0, 1fr) var(--ui-layout-120, 120px);
    display: grid;
    grid-template-columns: minmax(0, 1fr) max(var(--ui-layout-280, 280px), 31vw);
    grid-template-rows: auto minmax(0, 1fr);
    column-gap: var(--ui-space-22, 22px);
    height: 100%;
    box-sizing: border-box;
    padding: 0 var(--workspace-gutter) var(--ui-space-20, 20px);
    overflow: hidden;
    &.exploring {
      display: block;
      overflow: hidden auto;
    }
  }
  .search-header {
    min-width: 0;
  }
  .exploring .search-header {
    padding: 0 var(--ui-space-18, 18px);
    border-radius: 20px;
    background:
      linear-gradient(90deg, var(--workspace-purple-selected) 5%, var(--workspace-canvas) 36%, transparent 77%),
      url('@/assets/profile-backgrounds/sky.webp') right 48% / auto 162% no-repeat,
      var(--workspace-canvas);
  }
  .explore-title,
  .scope-row {
    display: flex;
    box-sizing: border-box;
    height: var(--ui-layout-44, 44px);
    margin: 0;
  }
  .explore-heading {
    display: flex;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px) var(--ui-space-24, 24px);
    margin-bottom: var(--ui-space-9, 9px);
  }
  .explore-types, .alternative-types {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .explore-types .b_btn {
    --btn-padding: var(--ui-space-10, 10px);
    gap: var(--ui-space-5, 5px);
    font-size: var(--ui-font-13, 13px);
    background: var(--workspace-content);
    border-color: var(--workspace-border);
    &:hover { border-color: var(--workspace-purple-text); }
  }
  .alternative-types {
    justify-content: center;
    margin-top: var(--ui-space-14, 14px);
  }
  .explore-title {
    align-items: flex-end;
    font-size: var(--ui-font-24, 24px);
    line-height: 1.2;
  }
  .scope-row,
  .scope-tabs,
  .popular-tags,
  .search-options,
  .desktop-result-controls,
  .result-toolbar,
  .view-switch-icon,
  .group-header {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }
  .scope-row {
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    .total {
      margin-left: auto;
      min-width: var(--ui-layout-90, 90px);
      text-align: right;
      white-space: nowrap;
    }
    > :last-child {
      white-space: nowrap;
      flex: none;
    }
  }
  .scope-tabs {
    height: 100%;
    gap: clamp(var(--ui-space-8, 8px), 1vw, var(--ui-space-14, 14px));
    overflow: auto hidden;
    scrollbar-width: none;
    &::-webkit-scrollbar {
      display: none;
    }
  }
  .scope-tab.b_btn {
    position: relative;
    flex: none;
    height: 100%;
    background: transparent;
    color: var(--workspace-muted);
    font-weight: 600;
    font-size: var(--ui-font-14, 14px);
    padding: 0 var(--ui-space-4, 4px);
    gap: var(--ui-space-6, 6px);
    border: 0;
    small {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      height: var(--ui-layout-18, 18px);
      min-width: calc(4ch + var(--ui-space-6, 6px));
      padding-inline: var(--ui-space-3, 3px);
      font-weight: 600;
      line-height: 1;
      border-radius: 6px;
      font-size: var(--ui-font-12, 12px);
      color: var(--workspace-muted);
      font-variant-numeric: tabular-nums;
    }
    &.active,
    &:hover {
      color: var(--workspace-purple-text);
    }
    &.active small {
      color: inherit;
      background: var(--workspace-purple-selected);
    }
    &.active::after {
      content: '';
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: var(--ui-space-3, 3px);
      background: currentColor;
      border-radius: 3px;
    }
    &:focus-visible {
      outline-offset: -2px;
    }
  }
  .explore-types .note > :first-child,
  .scope-tab.note > :first-child:not(small),
  .is-note .group-header > :first-child {
    color: var(--resource-note-color);
  }
  .explore-types .file > :first-child,
  .scope-tab.file > :first-child:not(small),
  .is-file .group-header > :first-child {
    color: var(--resource-file-color);
  }
  .explore-types .todo > :first-child,
  .scope-tab.todo > :first-child:not(small),
  .is-todo .group-header > :first-child {
    color: var(--todo-accent-color);
  }
  .explore-types .bookmark > :first-child,
  .scope-tab.bookmark > :first-child:not(small),
  .is-bookmark .group-header > :first-child {
    color: var(--resource-bookmark-color);
  }
  .search-layout:not(.exploring) .search-band {
    position: relative;
    padding: var(--ui-space-9, 9px) var(--ui-space-18, 18px);
    border-radius: 0 16px 16px 16px;
    background-color: var(--workspace-purple-selected);
    background-image: linear-gradient(110deg, var(--workspace-purple-selected), var(--workspace-canvas) 58%,
      color-mix(in srgb, var(--workspace-tag-selected) 40%, var(--workspace-purple-selected)));
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
      background: radial-gradient(var(--workspace-purple-text) 1px, transparent 1px) 0 0 / var(--ui-space-12, 12px) var(--ui-space-12, 12px);
      mask-image: linear-gradient(90deg, transparent 48%, black);
      opacity: 0.18;
    }
  }
  .search-header-input {
    .workspace-content-surface();
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    height: var(--ui-control-48, 48px);
    box-sizing: border-box;
    padding: var(--ui-space-5, 5px);
    border: 1px solid var(--workspace-border);
    border-color: color-mix(in srgb, var(--workspace-purple-text) 25%, var(--workspace-border));
    border-radius: 13px;
    &:focus-within {
      border-color: var(--primary-color);
      box-shadow: 0 0 0 3px var(--workspace-purple-selected);
    }
    > .input-container {
      flex: 1;
      min-width: 0;
    }
    :deep(.b-input) {
      .workspace-bare-input();
      font-size: var(--ui-font-15, 15px);
      width: 100%;
    }
    :deep(.prefix-icon) {
      color: var(--workspace-purple-text);
    }
  }
  .submit-search.b_btn {
    width: var(--ui-layout-84, 84px);
    height: var(--ui-control-38, 38px);
    flex: none;
    border-radius: 11px;
    font-weight: 650;
  }
  .exploring .search-header-input {
    max-width: var(--ui-layout-650, 650px);
    border-color: var(--primary-color);
  }
  .popular-tags {
    padding: var(--ui-space-14, 14px) 0 var(--ui-space-16, 16px);
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-muted);
    gap: var(--ui-space-10, 10px);
    > span {
      white-space: nowrap;
    }
    .popular-tag {
      flex: 0 1 auto;
      min-width: 0;
      max-width: var(--ui-layout-144, 144px);
      height: var(--ui-control-30, 30px);
      gap: var(--ui-space-5, 5px);
      padding: 0 var(--ui-space-10, 10px);
      border-radius: 8px;
      font-size: var(--ui-font-13, 13px);
      color: var(--workspace-text);
      background: var(--workspace-content);
      b {
        font-size: var(--ui-font-16, 16px);
        font-weight: 500;
        color: var(--workspace-purple-text);
      }
      span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      &:hover {
        color: var(--workspace-purple-text);
        border-color: currentColor;
      }
    }
  }
  .search-options,
  .desktop-result-controls {
    flex-wrap: wrap;
  }
  .search-options {
    padding: var(--ui-space-6, 6px) 0 var(--ui-space-4, 4px);
    // 清空筛选按条件显隐，不能改变工具栏行数。
    .reserve-slot {
      visibility: hidden;
    }
    .public-search-scope,
    .reset-results {
      font-size: var(--ui-font-12, 12px);
    }
    .reset-results {
      padding: 0;
      height: var(--ui-control-32, 32px);
    }
  }
  .desktop-result-controls {
    margin-left: auto;
  }
  .filter-select {
    width: auto;
    min-width: var(--ui-layout-90, 90px);
    font-size: var(--ui-font-12, 12px);
  }
  .view-switch-icon {
    gap: var(--ui-space-4, 4px);
    padding: 0 var(--ui-space-7, 7px);
    height: var(--ui-control-28, 28px);
  }
  .desktop-result-controls .manage-todos {
    font-size: var(--ui-font-12, 12px);
    padding-inline: var(--ui-space-8, 8px);
  }
  .todo-undo-toast.above-batch {
    bottom: max(
      calc(var(--ui-layout-96, 96px) + env(safe-area-inset-bottom)),
      calc(var(--batch-inset) + var(--ui-space-10, 10px))
    );
  }
  .select-visible-btn {
    --batch-toggle-height: var(--ui-control-32, 32px);
  }
  .resource-inspector-pane {
    .workspace-content-surface();
    grid-column: 2;
    grid-row: 1/3;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    overflow: hidden auto;
    overscroll-behavior: contain;
    border: 1px solid var(--workspace-border);
    border-radius: 16px;
    padding: var(--ui-space-18, 18px) var(--ui-space-20, 20px);
  }
  .search-page--batch .resource-inspector-pane {
    padding-bottom: var(--ui-space-112, 112px);
  }
  .resource-result-entry {
    min-width: 0;
  }
  .result-panel {
    .workspace-open-surface();
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }
  .result-group {
    min-width: 0;
  }
  .group-header {
    padding: var(--ui-space-7, 7px) 0 var(--ui-space-6, 6px);
    font-size: var(--ui-font-14, 14px);
    > span {
      color: var(--workspace-muted);
      font-size: var(--ui-font-12, 12px);
    }
    .manage-todos {
      order: 1;
      padding-inline: 0;
    }
    &::after {
      content: '';
      height: 1px;
      flex: 1;
      background: var(--workspace-border);
    }
  }
  .result-grid,
  .result-skeleton {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-8, 8px);
  }
  .result-grid--list,
  .result-skeleton--list {
    gap: 0;
  }
  .columns {
    .workspace-content-surface();
    position: sticky;
    top: 0;
    z-index: 2;
    display: grid;
    grid-template-columns: var(--list-columns);
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    border: 1px solid var(--workspace-border);
    border-radius: 12px 12px 0 0;
  }
  @media (prefers-reduced-motion: no-preference) {
    .search-shelf,
    .result-panel {
      animation: search-reveal 160ms ease-out;
    }
  }
  @keyframes search-reveal {
    from {
      opacity: 0.55;
    }
    to {
      opacity: 1;
    }
  }
  @media (max-width: 1350px) {
    .switch-title {
      display: none;
    }
    .desktop-result-controls {
      gap: var(--ui-space-5, 5px);
    }
  }
  @media (max-width: 1199px) {
    .return-home {
      margin-left: 0;
      gap: var(--ui-space-4, 4px);

      .b_btn {
        padding-inline: var(--ui-space-4, 4px);
      }
    }
    .search-layout {
      column-gap: var(--ui-space-12, 12px);
      --list-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) var(--ui-layout-108, 108px);
    }
    .search-layout:not(.exploring) .search-band,
    .exploring .search-header {
      padding-inline: var(--ui-space-12, 12px);
    }
    .resource-inspector-pane {
      padding: var(--ui-space-12, 12px);
    }
    .scope-tabs {
      gap: var(--ui-space-8, 8px);
    }
    .scope-row .total {
      display: none;
    }
    .scope-row > :last-child {
      margin-left: auto;
    }
    .scope-tab.b_btn {
      gap: var(--ui-space-3, 3px);
      font-size: var(--ui-font-13, 13px);
    }
  }
  .search-page--mobile {
    .search-layout {
      display: flex;
      flex-direction: column;
      padding: 0;
    }
    .search-layout.exploring {
      display: block;
      padding: var(--ui-space-10, 10px) var(--ui-space-13, 13px);
      .workspace-canvas-surface();
    }
    .exploring .search-header {
      border-radius: 16px;
      overflow: hidden;
    }
    .search-header {
      padding: 0;
      flex: none;
      .workspace-content-surface();
    }
    .explore-heading {
      display: block;
      margin-bottom: 0;
    }
    .explore-types {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      &:lang(en) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      gap: var(--ui-space-5, 5px);
      padding: var(--ui-space-10, 10px) var(--ui-space-9, 9px) var(--ui-space-4, 4px);
      .b_btn {
        width: 100%;
        --btn-padding: var(--ui-space-2, 2px);
        gap: var(--ui-space-3, 3px);
        height: var(--ui-control-40, 40px);
        min-width: 0;
      }
    }
    .explore-title {
      height: var(--ui-layout-64, 64px);
      align-items: center;
      margin: 0;
      padding: 0 var(--ui-space-14, 14px);
      font-size: var(--ui-font-18, 18px);
      background:
        linear-gradient(90deg, var(--workspace-canvas) 22%, transparent 82%),
        url('@/assets/profile-backgrounds/sky.webp') 90% center/auto 119% no-repeat;
    }
    .popular-tags {
      overflow: auto hidden;
      gap: var(--ui-space-6, 6px);
      padding: var(--ui-space-5, 5px) var(--ui-space-10, 10px);
      font-size: var(--ui-font-12, 12px);
    }
    .popular-tags .popular-tag {
      flex: none;
      height: var(--ui-control-44, 44px);
      background: var(--workspace-canvas);
      font-size: var(--ui-font-12, 12px);
      padding: 0 var(--ui-space-6, 6px);
    }
    .scope-row {
      border-bottom: 1px solid var(--workspace-border);
      height: var(--ui-control-44, 44px);
    }
    .scope-tabs {
      width: 100%;
      box-sizing: border-box;
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(max-content, 1fr);
      gap: 0;
      padding-inline: var(--ui-space-4, 4px);
    }
    .scope-tab.b_btn {
      width: 100%;
      line-height: 1.4;
      padding: 0 var(--ui-space-1, 1px);
      gap: var(--ui-space-2, 2px);
      font-size: var(--ui-font-13, 13px);
    }
    .scope-tab.b_btn small {
      font-size: var(--ui-font-11, 11px);
      min-width: calc(4ch + var(--ui-space-4, 4px));
      padding-inline: var(--ui-space-2, 2px);
    }
    .result-toolbar {
      padding: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
      gap: var(--ui-space-6, 6px);
      font-weight: 600;
      font-size: var(--ui-font-13, 13px);
      border-bottom: 1px solid var(--workspace-border);
      --batch-toggle-height: var(--ui-control-44, 44px);
      > .b_btn {
        height: var(--ui-control-44, 44px);
        font-size: var(--ui-font-13, 13px);
        gap: var(--ui-space-4, 4px);
        padding-inline: var(--ui-space-9, 9px);
      }
      .mobile-result-count {
        margin-right: auto;
        .compact-total {
          display: none;
        }
        @media (max-width: 379px) {
          > :first-child {
            display: none;
          }
          .compact-total {
            display: inline;
            font-variant-numeric: tabular-nums;
          }
        }
      }
      .mobile-clear-filters {
        padding: 0;
        // 窄屏保留筛选抽屉内的清空操作，避免压缩批量按钮。
        @media (max-width: 379px) {
          display: none;
        }
      }
      @media (max-width: 379px) {
        .mobile-filter-btn {
          min-width: var(--ui-control-44, 44px);
          .filter-label {
            display: none;
          }
        }
      }
      .mobile-filter-btn.active {
        color: var(--workspace-purple-text);
        border-color: currentColor;
      }
    }
    .result-panel {
      flex: 1;
      padding: 0 var(--ui-space-12, 12px);
    }
    .result-grid--list {
      padding-top: var(--ui-space-6, 6px);
    }
    .result-group + .result-group .result-grid--list {
      padding-top: 0;
    }
  }

  .view-switch.is-segment {
    padding: var(--ui-space-2, 2px);
    border-radius: 9px;
    background: var(--workspace-hover);

    :deep(.tab) {
      padding: 0;
      border: 1px solid transparent;
      border-radius: 7px;
      color: var(--workspace-text);
      font-size: var(--ui-font-13, 13px);
    }

    :deep(.tab.is-active) {
      color: var(--workspace-purple-text);
      background: var(--workspace-content);
      border-color: var(--workspace-border);
      box-shadow: none;
      font-weight: 600;
    }

    :deep(.tab:focus-visible) {
      outline: 2px solid var(--workspace-purple-text);
      outline-offset: -2px;
    }
  }

  .search-public-hint,
  .search-public-failure {
    margin: 0;
    flex: none;
    line-height: 1.5;
  }

  .result-scroll-area {
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
    padding-bottom: var(--ui-space-20, 20px);
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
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

  .result-sk-card {
    min-height: var(--ui-layout-96, 96px);
    border-radius: 14px;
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

  @media (prefers-reduced-motion: reduce) {
    .result-sk-line, .result-sk-dot { animation: none; }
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
    min-height: 100%;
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

  .empty-state > .b_btn {
    margin-top: var(--ui-space-14, 14px);
  }

  .empty-state h3 {
    margin: var(--ui-space-16, 16px) 0 var(--ui-space-8, 8px);
    color: var(--text-color);
  }

  .empty-state p {
    margin: 0;
    max-width: var(--ui-layout-420, 420px);
    line-height: 1.6;
    font-size: var(--ui-font-14, 14px);
  }

  .empty-art {
    width: min(60%, var(--ui-layout-164, 164px));
    height: auto;
  }
  .search-layout.without-preview {
    grid-template-columns: minmax(0, 1fr);
  }
  .home-scope {
    display: flex;
    gap: var(--ui-space-8, 8px);
    align-items: center;
    flex-wrap: wrap;
    margin-top: var(--ui-space-10, 10px);
    font-size: var(--ui-font-12, 12px);
    color: var(--workspace-muted);
  }
  .empty-actions {
    margin-top: var(--ui-space-12, 12px);
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    justify-content: center;
  }

  .search-page--batch .result-scroll-area {
    padding-bottom: var(--ui-space-112, 112px);
    scroll-padding-bottom: var(--ui-space-112, 112px);
  }

  .search-page--mobile.search-page--batch .result-scroll-area {
    padding-bottom: var(--ui-space-164, 164px);
    scroll-padding-bottom: var(--ui-space-164, 164px);
  }

  .drawer-public-reader {
    padding-bottom: max(var(--ui-space-16, 16px), env(safe-area-inset-bottom));
  }

  :global(.resource-inspector-drawer.inspector-side) {
    height: 100%;
    max-height: none;
    box-sizing: border-box;
  }

  :global(.resource-inspector-drawer.inspector-sheet) {
    max-height: min(82vh, var(--ui-layout-720, 720px));
    max-height: min(82dvh, var(--ui-layout-720, 720px));
  }

  :global(.resource-filter-drawer .b-drawer-close),
  :global(.resource-inspector-drawer .b-drawer-close) {
    width: var(--ui-control-44, 44px);
    height: var(--ui-control-44, 44px);
  }

  .mobile-filter-drawer {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-16, 16px);
  }

  .mobile-filter-section {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }

  .tag-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: var(--ui-control-32, 32px);
  }
  .mobile-filter-tags .tag-chip {
    min-height: var(--ui-control-44, 44px);
    border-radius: 8px;
    &:not(.b-chip--selected) {
      background: var(--workspace-canvas);
      border-color: var(--workspace-border);
      color: var(--workspace-muted);
    }
    &.b-chip--selected {
      color: var(--workspace-tag-text);
      background: var(--workspace-tag-selected);
      border-color: currentColor;
    }
  }
  .mobile-filter-label {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 650;
  }

  .mobile-filter-order {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    :deep(.select-trigger) {
      min-height: var(--ui-control-44, 44px);
      border: 1px solid var(--workspace-border);
    }
    gap: var(--ui-space-8, 8px);
  }

  .mobile-filter-toggle {
    width: max-content;
    min-height: var(--ui-control-44, 44px);
  }

  .mobile-filter-tags {
    max-height: 30vh;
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
    height: var(--ui-control-44, 44px);
    padding: 0 var(--ui-space-10, 10px);
    gap: var(--ui-space-7, 7px);
    justify-content: flex-start;
    border: 1px solid var(--workspace-border);
    border-radius: 10px;
    color: var(--text-color);
    background: var(--workspace-content) !important;
    font-size: var(--ui-font-13, 13px);
  }

  .mobile-filter-toggle.active,
  .mobile-filter-type.active {
    border-color: var(--workspace-purple-text);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected) !important;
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
    padding: var(--ui-space-10, 10px) 0 max(var(--ui-space-16, 16px), env(safe-area-inset-bottom));
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
    background: var(--background-color);
  }

  .mobile-filter-footer :deep(.b_btn) {
    width: 100%;
    min-height: var(--ui-layout-40, 40px);
  }
</style>
