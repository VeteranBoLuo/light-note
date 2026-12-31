<template>
  <component
    :is="embedded ? 'div' : 'main'"
    class="inbox-page"
    :class="{
      'inbox-page--embedded': embedded,
      'has-resource-inspector': embedded && !isTodoFocused && bookmark.isDesktop,
      'inbox-page--todo-focused': isTodoFocused,
      'inbox-page--mobile-todo': isMobileTodoPrimary,
      'inbox-page--mobile-resources': isMobileResourceInbox,
      'inbox-page--resource-workspace': !embedded && !isTodoFocused && !bookmark.isMobile,
      'todo-sidebar-layout': isTodoFocused && !embedded && bookmark.isDesktop,
      'is-selection-mode': todoSelectionMode || resourceSelectionMode,
    }"
  >
    <!-- 待整理属于资源中心，顶栏与「全部资源」共用同一常驻搜索入口；
         待办是底部一级入口，继续使用共享顶栏（带 Logo）。 -->
    <ResourceCenterTopBar
      v-if="isMobileResourceInbox && !embedded"
      :keyword="inbox.keyword"
      input-id="mobile-inbox-page-input"
      show-menu
      :selection-disabled="resourceRangeSelection.selecting || hasPendingOperation"
      :selection-mode="resourceSelectionMode"
      :selected-count="selectedItems.length"
      :allow-batch="inbox.items.length > 0"
      :allow-sort="inbox.items.length > 0"
      :create-label="t('inbox.quickCapture')"
      @update:keyword="setMobileInboxKeyword"
      @submit="search"
      @back="leaveResourceInbox"
      @create="openCapture"
      @batch="enterResourceSelection"
      @sort="toggleMobileResourceSort"
      @filter="cycleMobileResourceFilter"
      @cancel-selection="leaveResourceSelection"
      @complete-selected="completeResources()"
      @delete-selected="confirmDelete(selectedItems, true)"
    />

    <header v-if="!bookmark.isMobile && !embedded" class="inbox-hero">
      <div class="inbox-hero__heading">
        <div class="inbox-hero__title-row">
          <span v-if="!isTodoFocused" class="inbox-hero__accent" aria-hidden="true"></span>
          <h1>
            <BButton class="workspace-title-reset" @click="resetTodoView">
              <SvgIcon v-if="isTodoFocused" :src="icon.todoWorkspace.emblem" size="36" aria-hidden="true" />
              {{ isTodoFocused ? t('inbox.todoPageTitle') : t('inbox.title') }}
            </BButton>
          </h1>
        </div>
        <p v-if="!isTodoFocused">{{ t('inbox.subtitle') }}</p>
      </div>
      <BTabs
        v-if="isTodoFocused"
        v-model:active-tab="todoView"
        class="todo-view-switch"
        :options="todoViewOptions"
        variant="segment"
        :aria-label="t('inbox.todoViewGroupLabel')"
      >
        <template #label="{ tab }"
          ><span class="todo-view-label"
            ><SvgIcon :src="viewIcons[tab.key]" size="17" aria-hidden="true" />{{ tab.label }}</span
          ></template
        >
      </BTabs>
      <ResourceCenterSectionNav v-if="!isTodoFocused" class="section-switcher section-switcher--hero" />
      <div
        v-if="isTodoFocused"
        class="inbox-hero__actions"
        :class="{ 'has-scope': !bookmark.isDesktop && !isUnscopedTodoView }"
      >
        <BButton
          v-if="!bookmark.isDesktop && !isUnscopedTodoView"
          class="todo-tablet-scope"
          :aria-label="`${t('todoWorkspace.chooseScope')} · ${todoScopeLabel}`"
          @click="scopeDrawerOpen = true"
        >
          <SvgIcon :src="icon.common.folderOutline" size="16" aria-hidden="true" />
          <span>{{ todoScopeLabel }}</span>
          <SvgIcon :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
        </BButton>
        <BInput
          v-model:value="inbox.keyword"
          variant="search"
          class="todo-hero-search"
          :placeholder="t('inbox.todoSearchPlaceholder')"
          :height="bookmark.isDesktop ? '36px' : '44px'"
          clearable
          @input="onTodoSearchInput"
          @enter="search"
        >
          <template #prefix><SvgIcon :src="icon.navigation.search" size="16" aria-hidden="true" /></template>
        </BInput>
        <BBatchToggle
          v-if="todoView === 'list'"
          :active="todoSelectionMode"
          :disabled="!todoSelectionMode && !todo.items.length && !pageLoading"
          @click="toggleTodoSelectionMode"
        />
        <BButton
          type="primary"
          :class="{ 'workspace-header-action': bookmark.isDesktop }"
          :leading-icon="bookmark.isDesktop ? icon.common.plus : undefined"
          @click="openTodoEditor()"
        >
          <SvgIcon v-if="!bookmark.isDesktop" :src="icon.common.plus" size="18" aria-hidden="true" />
          {{ t('inbox.createTodo') }}
        </BButton>
      </div>
    </header>

    <div class="inbox-workspace-body">
      <TodoWorkspaceSidebar
        v-if="showTodoSidebar"
        class="todo-side-panel"
        :todo-dragging="Boolean(draggedTodo)"
        @drop-todo="dropTodoOnList"
        @changed="
          dayOrigin = null;
          changeOrganizationScope();
        "
      />
      <div class="inbox-workspace-main">
        <template v-if="isTodoFocused && !embedded && !showTodoSidebar && !isUnscopedTodoView">
          <BDrawer
            :open="scopeDrawerOpen"
            :placement="bookmark.isDesktop ? 'right' : 'bottom'"
            :title="t('todoWorkspace.chooseScope')"
            height="auto"
            body-padding="10px 18px max(18px, env(safe-area-inset-bottom))"
            @close="scopeDrawerOpen = false"
          >
            <TodoWorkspaceSidebar
              picker
              @changed="
                dayOrigin = null;
                changeOrganizationScope();
              "
            />
          </BDrawer>
        </template>

        <div v-auto-scrollbar class="todo-overview-region">
          <header v-if="isMobileTodoPrimary" class="mobile-todo-heading">
            <div class="mobile-todo-heading__row">
              <h1
                ><BButton class="workspace-title-reset" @click="resetTodoView">{{
                  t('inbox.todoPageTitle')
                }}</BButton></h1
              >
              <div v-if="todoView === 'matrix'" ref="matrixHelpTarget"></div>
              <BButton
                v-if="!embedded && !showTodoSidebar && !isUnscopedTodoView"
                class="mobile-todo-heading__scope"
                :aria-label="`${t('todoWorkspace.chooseScope')} · ${todoScopeLabel}`"
                @click="scopeDrawerOpen = true"
              >
                <span>{{ todoScopeLabel }}</span>
                <SvgIcon :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
              </BButton>
            </div>
          </header>

          <!-- 移动端先选择视图，再选择该视图的完成状态。 -->
          <section v-if="isTodoFocused && bookmark.isMobile" class="todo-workspace-toolbar">
            <BTabs
              v-model:active-tab="todoView"
              class="todo-workspace-toolbar__views"
              :aria-label="t('inbox.todoViewGroupLabel')"
              :options="todoViewOptions"
              variant="pill"
            />
          </section>
          <TodoDayOverview
            v-if="isTodoFocused && !embedded && !isUnscopedTodoView"
            :ready="todo.overview.allTotal !== undefined && !todo.loadFailed"
            :failed="todo.loadFailed"
            :due="todo.overview.today"
            :today-overdue="todo.overview.todayOverdue"
            :mobile="isMobileTodoPrimary"
            :overdue="todo.overview.overdue"
            :disabled="hasPendingOperation || todoSelectionMode"
            :scope="todo.status === 'pending' ? todo.filters.scope : undefined"
            :expanded="dayOverviewOpen"
            @toggle="dayOverviewOpen = !dayOverviewOpen"
            @filter="filterDay"
          />
          <BDrawer
            v-if="isTodoFocused && isMobileTodoPrimary && !isUnscopedTodoView"
            :open="dayOverviewOpen"
            :title="t('todoWorkspace.allOverview')"
            placement="bottom"
            height="auto"
            body-padding="0 var(--ui-space-20, 20px) max(var(--ui-space-18, 18px), env(safe-area-inset-bottom))"
            @close="dayOverviewOpen = false"
          >
            <section class="todo-overview-sheet">
              <p>{{ t(todo.loadFailed ? 'todoWorkspace.loadFailed' : 'todoWorkspace.overviewScope') }}</p>
              <div v-for="card in workspaceSummaryCards" :key="card.key" :class="`is-${card.key}`">
                <SvgIcon :src="card.icon" size="19" aria-hidden="true" />
                <span>{{ card.label }}</span>
                <strong>{{
                  todo.loadFailed || todo.overview.allTotal === undefined
                    ? '—'
                    : t('todoWorkspace.dayCount', { count: card.count })
                }}</strong>
              </div>
            </section>
          </BDrawer>
          <section
            v-if="isTodoFocused && !isMobileTodoPrimary && showTodoOverview"
            class="todo-summary-grid"
            :aria-label="t('inbox.todoSummaryLabel')"
          >
            <article
              v-for="card in workspaceSummaryCards"
              :key="card.key"
              class="todo-summary-card"
              :class="`is-${card.key}`"
            >
              <span class="todo-summary-card__icon"><SvgIcon :src="card.icon" size="32" aria-hidden="true" /></span>
              <div
                ><span>{{ card.label }}</span
                ><strong>{{ todo.overview.allTotal === undefined ? '—' : card.count }}</strong
                ><small>{{
                  todo.overview.allTotal === undefined
                    ? t(todo.loadFailed ? 'todoWorkspace.loadFailed' : 'common.loading')
                    : card.hint
                }}</small></div
              >
            </article>
          </section>
        </div>

        <aside
          v-if="!embedded && !isTodoFocused && !bookmark.isMobile"
          class="resource-inbox-scope"
          :aria-label="t('inbox.pendingScopeTitle')"
        >
          <span class="resource-inbox-scope__title">{{ t('inbox.pendingScopeTitle') }}</span>
          <BButton
            v-for="item in filterOptions"
            :key="item.key"
            class="resource-inbox-scope__item"
            :class="{ active: inbox.filterType === item.key }"
            :aria-pressed="inbox.filterType === item.key"
            @click="changeInboxScope(item.key)"
          >
            <span class="resource-inbox-scope__dot" :class="`is-${item.key}`" aria-hidden="true"></span>
            <span class="resource-inbox-scope__label">{{ item.label }}</span>
            <span class="resource-inbox-scope__count">{{ item.badge }}</span>
          </BButton>
          <div class="resource-inbox-scope__divider"></div>
          <span class="resource-inbox-scope__title">{{ t('inbox.sortTitle') }}</span>
          <BButton
            v-for="item in sortOptions"
            :key="item.value"
            class="resource-inbox-scope__item resource-inbox-scope__item--sort"
            :class="{ active: inbox.sort === item.value }"
            :aria-pressed="inbox.sort === item.value"
            @click="changeInboxSort(item.value)"
          >
            <span class="resource-inbox-scope__dot" aria-hidden="true"></span>
            <span class="resource-inbox-scope__label">{{ item.label }}</span>
          </BButton>
        </aside>

        <section v-if="isTodoFocused && !isUnscopedTodoView && dayOrigin" class="todo-day-context">
          <strong>{{ todoScopeLabel }}</strong>
          <BButton type="text" size="small" :disabled="hasPendingOperation" @click="restoreDay">{{
            t(dayOrigin.view === 'agenda' ? 'todoWorkspace.backToAgenda' : 'todoWorkspace.backToList')
          }}</BButton>
        </section>
        <section v-if="isTodoFocused && todo.filters.scope === 'attention'" class="todo-attention-context">
          <div>
            <strong>{{ t('todoWorkspace.attention') }}</strong>
            <span>{{ t('todoWorkspace.attentionHint') }}</span>
          </div>
          <BButton type="text" @click="resetTodoView">{{ t('todoWorkspace.viewAll') }}</BButton>
        </section>

        <div
          class="todo-controls-row"
          :class="{
            'is-agenda': isTodoFocused && todoView === 'agenda' && !embedded,
            'is-desktop': isTodoFocused && !bookmark.isMobile && !embedded,
            'is-mobile': isTodoFocused && isMobileTodoPrimary,
          }"
        >
          <strong v-if="isTodoFocused && todoView === 'agenda' && !embedded" class="todo-timeline-title">
            {{ t('todoWorkspace.timeline') }}
          </strong>
          <div v-if="isTodoFocused && todoView === 'calendar' && !embedded" ref="calendarTools" class="calendar-tools"></div>
          <section
            v-if="!isTodoFocused || (embedded && !isMobileTodoPrimary) || showTodoStatusToolbar"
            class="inbox-toolbar"
            :class="{
              'inbox-toolbar--todo-primary': isMobileTodoPrimary,
              'inbox-toolbar--todo-desktop': isTodoFocused && !isMobileTodoPrimary,
            }"
          >
            <template v-if="isTodoFocused">
              <template v-if="isMobileTodoPrimary">
                <!-- 移动端待办不放第二个文本搜索框：查找待办统一走顶栏全局搜索，
               这里只保留状态、排序、视图等结构化筛选。 -->
                <BTabs
                  v-model:active-tab="todo.status"
                  class="todo-status-tabs"
                  :options="todoStatusTabOptions"
                  :aria-label="t('inbox.todoStatusGroupLabel')"
                  variant="pill"
                  @change="changeTodoStatus"
                />
                <BBatchToggle
                  v-if="embedded && todoView === 'list' && (todo.items.length || pageLoading)"
                  class="todo-workspace-toolbar__select"
                  size="small"
                  @click="toggleTodoSelectionMode"
                  :active="todoSelectionMode"
                />
              </template>
              <template v-else>
                <div class="inbox-toolbar__todo-tabs">
                  <BTabs
                    v-if="embedded"
                    v-model:active-tab="todoView"
                    class="inbox-toolbar__todo-views"
                    :options="todoViewOptions"
                    variant="pill"
                    :aria-label="t('inbox.todoViewGroupLabel')"
                  />
                  <BTabs
                    v-if="todoView === 'list' || todoView === 'matrix'"
                    v-model:active-tab="todo.status"
                    class="inbox-toolbar__todo-status todo-status-tabs"
                    :options="todoStatusTabOptions"
                    variant="pill"
                    :aria-label="t('inbox.todoStatusGroupLabel')"
                    @change="changeTodoStatus"
                  />
                </div>
                <div v-if="embedded" class="inbox-toolbar__right inbox-toolbar__right--todo">
                  <BInput
                    v-if="embedded"
                    variant="search"
                    class="todo-toolbar-control todo-toolbar-control--search"
                    v-model:value="inbox.keyword"
                    :placeholder="t('inbox.todoSearchPlaceholder')"
                    height="40px"
                    clearable
                    @enter="search"
                  />
                  <BBatchToggle
                    v-if="embedded && todoView === 'list' && (todo.items.length || pageLoading)"
                    class="todo-toolbar-control todo-toolbar-control--batch"
                    @click="toggleTodoSelectionMode"
                    :active="todoSelectionMode"
                  />
                </div>
              </template>
            </template>
            <template v-else>
              <BTabs
                v-if="bookmark.isMobile || embedded"
                v-model:active-tab="inbox.filterType"
                :options="filterOptions"
                variant="pill"
                @change="changeFilter"
              />
              <div class="inbox-toolbar__right inbox-toolbar__right--resources">
                <BInput
                  v-if="!bookmark.isMobile"
                  v-model:value="inbox.keyword"
                  variant="search"
                  :placeholder="t('inbox.searchPlaceholder')"
                  clearable
                  @enter="search"
                />
                <BSelect
                  v-if="bookmark.isMobile || embedded"
                  v-model:value="inbox.sort"
                  variant="compact"
                  :aria-label="t('inbox.sortTitle')"
                  :leading-icon="icon.cloudSpace.sort"
                  :highlighted="inbox.sort !== 'newest'"
                  :options="sortOptions"
                  @change="search"
                />
                <BBatchToggle
                  v-if="embedded && (inbox.items.length || pageLoading)"
                  class="inbox-resource-batch"
                  @click="toggleResourceSelectionMode"
                  :active="resourceSelectionMode"
                />
                <BButton v-if="!bookmark.isMobile" type="primary" class="inbox-resource-capture" @click="openCapture">
                  <SvgIcon :src="icon.common.plus" size="16" aria-hidden="true" />
                  {{ t('inbox.quickCapture') }}
                </BButton>
              </div>
            </template>
          </section>

          <div v-if="isTodoFocused" class="todo-workspace-filters">
            <Teleport v-if="todoView === 'matrix'" :to="matrixHelpTarget || 'body'" :disabled="!matrixHelpTarget">
              <BPopover trigger="click" placement="bottom-right">
                <BButton class="matrix-guide" type="text" size="small">
                  <SvgIcon :src="icon.drawingNote.help" size="16" aria-hidden="true" />
                  {{ t('todoWorkspace.matrixGuide') }}
                </BButton>
                <template #content><p class="matrix-guide-copy">{{ t('inbox.todoMatrixGuide') }}</p></template>
              </BPopover>
            </Teleport>
            <BButton
              v-if="isUnscopedTodoView && !bookmark.isMobile"
              class="todo-overview-toggle"
              :class="{ 'is-active': showTodoOverview }"
              :aria-label="t(showTodoOverview ? 'todoWorkspace.hideOverview' : 'todoWorkspace.showOverview')"
              :aria-expanded="showTodoOverview"
              @click="overviewOverride = !showTodoOverview"
              ><SvgIcon :src="icon.infrastructure.overview" size="16" aria-hidden="true" />
              <span>{{ t('todoWorkspace.overview') }}</span>
              <span class="todo-overview-toggle__arrow" :class="{ 'is-open': showTodoOverview }">
                <SvgIcon :src="icon.noteTree.chevron" size="14" aria-hidden="true" /> </span
            ></BButton>
            <TodoMobileFilter
              v-if="isMobileTodoPrimary"
              :key="todo.ownerId"
              :tags="workspaceTags"
              :filters="todo.filters"
              :priorities="workspacePriorityOptions"
              @apply="applyMobileFilters"
            />
            <ResourceTagFilterPopover
              v-else
              :items="workspaceTags.map((tag) => tag.name)"
              :selected="workspaceTags.filter((tag) => todo.filters.tagIds?.includes(tag.id)).map((tag) => tag.name)"
              @toggle="toggleWorkspaceTag"
              @clear="clearWorkspaceTags"
            />
            <div v-if="!isMobileTodoPrimary || showTodoSort" class="todo-filter-controls">
              <BSelect
                v-if="!isMobileTodoPrimary"
                variant="compact"
                :leading-icon="icon.todoWorkspace.star"
                :highlighted="todo.filters.priority != null && todo.filters.priority !== ''"
                :value="todo.filters.priority ?? ''"
                @update:value="todo.filters.priority = $event"
                :options="workspacePriorityOptions"
                :placeholder="t('todoWorkspace.anyPriority')"
                :aria-label="t('todoWorkspace.priority')"
                @change="changeOrganizationScope"
              />
              <BSelect
                v-if="showTodoSort"
                v-model:value="todo.sort"
                dropdown-width="content"
                variant="compact"
                :aria-label="
                  [t('inbox.sortTitle'), sortOptions.find((option) => option.value === todo.sort)?.label].join(' · ')
                "
                :leading-icon="icon.cloudSpace.sort"
                :highlighted="todo.sort !== 'smart'"
                class="todo-toolbar-control todo-toolbar-control--sort"
                :options="sortOptions"
                @change="search"
              />
            </div>
            <BButton
              v-if="canProcess && !bookmark.isMobile"
              class="todo-process"
              size="small"
              type="text"
              :loading="preparingRun"
              :disabled="preparingRun"
              @click="startRun()"
            >
              {{ t('todoWorkspace.process') }} <SvgIcon :src="icon.arrow_right" size="15" />
            </BButton>
          </div>
        </div>
        <TodoSubitemsHint
          v-if="isTodoFocused && (todoView === 'list' || todoView === 'agenda')"
          :has-subitems="todo.items.some((item) => item.checklist?.length > 0)"
        />
        <ResourceBatchActionBar
          :range-selection="todoRangeSelection"
          :open="isTodoFocused && todoView === 'list' && todoSelectionMode"
          :mobile="bookmark.isMobile"
          :summary="todoBatchSummary"
          :aria-label="t('inbox.todoBatchAriaLabel')"
          :clear-label="t('inbox.todoBatchClear')"
          :primary-label="t('inbox.completeSelected')"
          :more-label="t('common.more')"
          :show-clear="selectedTodoIds.length > 0"
          :show-more="bookmark.isMobile"
          :show-primary="!bookmark.isMobile && todo.status !== 'completed'"
          :show-mobile-primary="false"
          :primary-icon="icon.filterPanel.check"
          :primary-disabled="!selectedTodoIds.length"
          :primary-disabled-reason="!selectedTodoIds.length ? t('inbox.todoBatchSelectFirst') : ''"
          :primary-loading="todoBatchMutating"
          @clear="clearTodoSelection"
          @more="todoBatchActionsOpen = true"
          @primary="completeSelectedTodos"
        >
          <template #leading>
            <BCheckbox
              controlled
              :checked="allTodoItemsSelected"
              :indeterminate="someTodoItemsSelected"
              :disabled="
                !todo.items.length ||
                pageLoading ||
                todoResultsStale ||
                todo.refreshing ||
                todoBatchMutating ||
                todoRangeSelection.selecting
              "
              :aria-label="
                t(allTodoItemsSelected ? 'inbox.todoBatchUnselectAll' : 'inbox.selectAll', {
                  count: todo.items.length,
                })
              "
              @change="toggleSelectAllTodos"
            />
          </template>
          <template #actions>
            <BButton
              :disabled="!selectedTodoIds.length || todo.status === 'completed'"
              @click="
                openOrganization(
                  selectedTodoItems.filter((item) => selectedTodoIds.includes(item.id)),
                  'list',
                )
              "
              >{{ t('todoWorkspace.moveToList') }}</BButton
            >
            <BButton
              :disabled="!selectedTodoIds.length || todo.status === 'completed'"
              @click="
                openOrganization(
                  selectedTodoItems.filter((item) => selectedTodoIds.includes(item.id)),
                  'tags',
                )
              "
            >
              {{ t('todoWorkspace.modifyTags') }}
            </BButton>
            <BButton
              class="batch-action-delete"
              :loading="todoBatchMutating"
              :disabled="!selectedTodoIds.length"
              @click="confirmDeleteSelectedTodos"
            >
              <SvgIcon :src="icon.table_delete" size="16" aria-hidden="true" />
              <span>{{ t('todoWorkspace.batchDelete') }}</span>
            </BButton>
          </template>
        </ResourceBatchActionBar>

        <MobilePageActionsDrawer
          v-if="isMobileTodoPrimary && !embedded"
          v-model:open="todoPageActionsOpen"
          :title="t('common.more')"
          :actions="todoPageActions"
          @action="handleTodoPageAction"
        />

        <MobilePageActionsDrawer
          v-if="bookmark.isMobile && isTodoFocused"
          v-model:open="todoBatchActionsOpen"
          :title="todoBatchSummary"
          :actions="todoMobileBatchActions"
          @action="handleTodoMobileBatchAction"
        />

        <TodoUndoToast
          v-if="todoUndo"
          :action="todoUndo"
          :loading="todoUndoing"
          :mobile="bookmark.isMobile"
          @undo="undoTodoAction"
          @dismiss="clearTodoUndo"
        />

        <section
          v-if="
            inbox.filterType !== 'todo' &&
            inbox.items.length &&
            (!usesExplicitResourceSelection || resourceSelectionMode)
          "
          class="inbox-batch"
        >
          <RangeSelectionHint :controller="resourceRangeSelection" />
          <BCheckbox
            controlled
            :disabled="resourceRangeSelection.selecting || hasPendingOperation"
            :model-value="allItemsSelected"
            :indeterminate="someItemsSelected"
            @update:model-value="toggleSelectAll"
          >
            {{ t('inbox.selectLoaded', { count: inbox.items.length }) }}
          </BCheckbox>
          <div class="inbox-batch__actions">
            <span>{{ t('inbox.selectedCount', { count: selectedItems.length }) }}</span>
            <RangeSelectionToggle v-if="bookmark.isMobile" :controller="resourceRangeSelection" />
            <span v-if="resourceRangeSelection.hintKey" role="status" aria-live="polite">{{
              t(resourceRangeSelection.hintKey)
            }}</span>
            <BButton
              size="small"
              type="primary"
              :disabled="!selectedItems.length || hasPendingOperation || resourceRangeSelection.selecting"
              :loading="batchCompleting"
              @click="completeResources()"
            >
              {{ t('inbox.completeSelected') }}
            </BButton>
            <BButton
              size="small"
              type="danger"
              :disabled="!selectedItems.length || hasPendingOperation || resourceRangeSelection.selecting"
              :loading="batchDeleting"
              @click="confirmDelete(selectedItems, true)"
            >
              {{ t('inbox.deleteSelected') }}
            </BButton>
          </div>
        </section>

        <section v-if="pageLoadFailed && hasPageResult" class="inbox-error-banner">
          <span>{{ t('inbox.loadFailedDesc') }}</span>
          <BButton
            size="small"
            @click="!isTodoFocused && inbox.nextCursor ? inbox.refreshList({ append: true }) : refreshList()"
          >{{ t('inbox.retry') }}</BButton>
        </section>

        <section
          class="inbox-content"
          :class="{
            'has-top-fade': showTopFade && !isTodoFocused,
            'has-bottom-fade': showBottomFade && !isTodoFocused,
          }"
        >
          <div
            v-if="skeletonPhase !== 'hidden'"
            role="status"
            class="todo-loading-status"
            :class="{ 'is-slow': skeletonPhase === 'slow' }"
          >
            {{ t(skeletonPhase === 'slow' ? 'common.stillLoading' : 'todoWorkspace.loadingTasks') }}
          </div>
          <div
            ref="scrollContainer"
            :aria-busy="isTodoFocused ? todoPending : pageLoading"
            class="inbox-scroll"
            @scroll="handleInboxScroll"
            @touchstart.passive="pullRefresh.onTouchStart"
            @touchmove="pullRefresh.onTouchMove"
            @touchend.passive="pullRefresh.onTouchEnd"
            @touchcancel.passive="pullRefresh.onTouchCancel"
          >
            <BLoading
              :loading="isTodoFocused ? !!todoHint : pageLoading"
              :title="isTodoFocused ? todoHint : t('common.loading')"
              class="inbox-loading"
            >
              <div v-if="!pageLoading && pageLoadFailed && !hasPageResult" class="inbox-empty inbox-error">
                <div class="inbox-empty__icon">!</div>
                <h2>{{ t(isTodoFocused ? 'todoWorkspace.loadFailedTitle' : 'inbox.loadFailedTitle') }}</h2>
                <p>{{ t('inbox.loadFailedDesc') }}</p>
                <BButton type="primary" @click="refreshList()">{{ t('inbox.retry') }}</BButton>
              </div>
              <div
                v-else-if="
                  !pageLoading &&
                  actionItems.length === 0 &&
                  !(isTodoFocused && todoView === 'list' && (todo.groups.length || recentCompleted.length)) &&
                  !(isTodoFocused && todoView === 'calendar')
                "
                class="inbox-empty"
                :class="{ 'inbox-empty--filtered': !isInboxGloballyEmpty || inbox.filterType === 'todo' }"
              >
                <div class="inbox-empty__icon">{{ isInboxGloballyEmpty && !emptyFilteredTodos ? '✓' : '0' }}</div>
                <h2>{{ emptyStateTitle }}</h2>
                <p>{{ emptyStateDesc }}</p>
                <BButton type="primary" @click="handleEmptyStateAction">{{ emptyStateAction }}</BButton>
              </div>
              <TodoMatrixView
                v-else-if="isTodoFocused && todoView === 'matrix'"
                ref="matrixViewRef"
                :initial-quadrant="createOrigin?.quadrant"
                :inert="todoResultsStale || undefined"
                :items="todo.items"
                :query-key="JSON.stringify(todo.appliedQuery)"
                :status="todo.appliedQuery?.status"
                :priority="todo.appliedQuery?.priority"
                @create="openTodoEditor(null, undefined, $event)"
                :mobile="bookmark.isMobile"
                :loading="pageLoading || todoResultsStale"
                :skeleton="showTodoSkeleton"
                :disabled="hasPendingWrite || todoBatchMutating"
                :deleting-id="deletingTodoId"
                @preview="openTodoPreview"
                @toggle-complete="toggleTodo"
                @edit="openTodoEditor"
                @update-checklist="updateTodoChecklist"
                @delete="confirmDeleteTodo"
                @add-to-calendar="openTodoCalendar"
                @snooze="snoozeTodoItem"
                @reminder-pause="handleReminderPause"
                @update-priority="updateTodoPriority"
                @series-action="handleTodoSeriesAction"
              />
              <TodoScheduleView
                v-else-if="isTodoFocused && (todoView === 'agenda' || todoView === 'calendar')"
                :key="todo.ownerId"
                ref="scheduleViewRef"
                :initial-calendar="createOrigin?.calendar"
                :toolbar="calendarTools"
                :items="todo.items"
                :has-more="Boolean(todo.nextCursor)"
                :view="todoView"
                :busy="pageLoading"
                :skeleton="showTodoSkeleton"
                :inert="(todoResultsStale && (todoView !== 'calendar' || pageLoadFailed)) || undefined"
                :swipe-enabled="bookmark.isMobile"
                :readonly="user.adminContext?.mode === 'readonly'"
                :disabled="hasPendingWrite || todoBatchMutating"
                :deleting-id="deletingTodoId"
                @preview="openTodoPreview"
                @edit="openTodoEditor"
                @update-checklist="updateTodoChecklist"
                @delete="confirmDeleteTodo"
                @range-change="changeCalendarRange"
                @toggle-complete="toggleTodo"
                @create-day="openTodoEditor(null, undefined, { dueAt: $event + 'T23:59' })"
              >
                <template #agenda-detail="{ item }">
                  <TodoPreviewDrawer
                    @leave-for-resource="rememberTodoReturn"
                    inline
                    allow-complete
                    :item="item"
                    :disabled="hasPendingOperation || todoBatchMutating || user.adminContext?.mode === 'readonly'"
                    :reopening="updatingTodoId === item.id"
                    @complete="toggleTodo($event, true)"
                    @preview="openTodoPreview"
                    @edit="openTodoEditor"
                    @update-checklist="updateTodoChecklist"
                    @reminder-pause="handleReminderPause"
                  />
                </template>
              </TodoScheduleView>
              <div
                v-else-if="isTodoFocused"
                v-range-selection-scroll="todoRangeSelection"
                class="todo-group-list"
                :inert="todo.refreshing || todoResultsStale || undefined"
              >
                <template v-if="showTodoSkeleton">
                  <section v-for="n in 2" :key="n" aria-hidden="true" class="todo-group">
                    <header><i class="todo-skeleton-heading"></i></header>
                    <TodoSkeletonRows view="list" :rows="n === 1 ? 2 : 3" />
                  </section>
                </template>
                <small v-if="hasTodoSeries" class="todo-count-hint">{{ t('todoWorkspace.instanceCountHint') }}</small>
                <section
                  v-for="group in todoGroupLists"
                  :key="group.key"
                  class="todo-group"
                  :class="{ 'is-focus': group.key === 'focus' }"
                >
                  <header
                    :class="{ 'is-collapsed': collapsedGroups[group.key] }"
                    @click="collapsedGroups[group.key] = !collapsedGroups[group.key]"
                  >
                    <BButton
                      :aria-expanded="!collapsedGroups[group.key]"
                      @click.stop="collapsedGroups[group.key] = !collapsedGroups[group.key]"
                      ><SvgIcon
                        :src="
                          group.key === 'focus'
                            ? icon.todoWorkspace.quick
                            : group.key === 'completed'
                              ? icon.todoWorkspace.checkSquare
                              : icon.common.folderOutline
                        "
                        size="18"
                        :class="group.key === 'focus' ? 'group-focus-icon' : 'group-folder-icon'"
                      /><span
                        class="todo-group-chevron"
                        :class="{ 'is-open': !collapsedGroups[group.key] }"
                        aria-hidden="true"
                        ><SvgIcon :src="icon.noteTree.chevron" size="16"
                      /></span>
                      {{ group.label || t(`inbox.todoGroups.${group.key}`) }}</BButton
                    >
                    <span :title="t('todoWorkspace.groupSimpleCount', { count: group.instanceCount })">{{
                      group.instanceCount === group.nodeCount
                        ? group.nodeCount
                        : t('todoWorkspace.groupCount', { count: group.instanceCount, rows: group.nodeCount })
                    }}</span>
                    <div class="todo-group__columns">
                      <span>{{ t('todoWorkspace.time') }}</span>
                      <span>{{ t('todoWorkspace.nextReminder') }}</span>
                      <BButton
                        v-if="canProcess && group.nodeCount > 1"
                        class="todo-process"
                        type="text"
                        size="small"
                        :disabled="preparingRun"
                        @click.stop="startRun(group.key)"
                      >
                        {{ t('todoWorkspace.processGroup') }}<SvgIcon :src="icon.arrow_right" size="15" />
                      </BButton>
                    </div>
                  </header>
                  <BCollapse :open="!collapsedGroups[group.key]" keep-mounted>
                    <div class="todo-group__items">
                      <BVirtualList
                        :items="seriesRows(group)"
                        item-key="key"
                        dynamic-height
                        :item-height="72"
                        scroll-mode="ancestor"
                        :paused="!!collapsedGroups[group.key] || group.failed || todo.refreshing"
                        :loading="group.loading"
                        :show-loading-indicator="false"
                        :has-more="!group.loaded || !!group.nextCursor"
                        @load-more="todo.loadGroup(group.key)"
                      >
                        <template #default="{ item: node }">
                          <TodoSkeletonRows
                            v-if="node.kind === 'more' && !group.loaded && !group.failed && showGroupSkeleton"
                            view="list"
                            :rows="Math.min(group.nodeCount, 4)"
                          />
                          <div v-else-if="node.kind === 'more'" class="todo-page-tail" role="status">
                            <BButton v-if="group.failed" @click="todo.loadGroup(group.key, true)">{{
                              t('todoWorkspace.loadFailed')
                            }}</BButton>
                            <BLoading
                              v-else-if="group.loaded && group.loading && groupHint && !todoHint"
                              inline
                              loading
                              :title="groupHint"
                            />
                          </div>
                          <TodoSeriesGroup
                            v-else-if="node.kind === 'series'"
                            :range-selection="todoRangeSelection"
                            :range-group="group.key"
                            :series-id="node.seriesId"
                            :representative="node.representative"
                            :items="[node.representative]"
                            workspace
                            :instance-count="node.instanceCount"
                            :overdue-count="node.overdueCount"
                            :future-count="node.futureCount"
                            @view-series="viewSeries(node, group.key)"
                            @organize="openOrganization([$event])"
                            :list-drag-enabled="todoListDragEnabled"
                            @list-drag-start="startTodoListDrag"
                            @list-drag-end="clearTodoListDrag"
                            :selectable="todoSelectionMode"
                            :selected-ids="selectedTodoIds"
                            :disabled="hasPendingWrite || todoBatchMutating"
                            :deleting-id="deletingTodoId"
                            :swipe-enabled="bookmark.isMobile"
                            :open-swipe-id="openSwipeTodoId"
                            @swipe-start="beginTodoSwipe"
                            @update-swipe-open="(item, open) => updateTodoSwipe(item.id, open)"
                            @select="(item, selected) => toggleTodoSelected(item.id, selected)"
                            @toggle-complete="toggleTodo"
                            @update-checklist="updateTodoChecklist"
                            @preview="openTodoPreview"
                            @edit="openTodoEditor"
                            @delete="confirmDeleteTodo"
                            @add-to-calendar="openTodoCalendar"
                            @snooze="snoozeTodoItem"
                            @reminder-pause="handleReminderPause"
                            @update-priority="updateTodoPriority"
                            @series-action="handleTodoSeriesAction"
                          />
                          <TodoItem
                            workspace
                            v-else
                            :range-selection="todoRangeSelection"
                            :range-group="group.key"
                            :item="node.item"
                            :selectable="todoSelectionMode"
                            :selected="selectedTodoIds.includes(node.item.id)"
                            :disabled="hasPendingWrite || todoBatchMutating"
                            :deleting="deletingTodoId === node.item.id"
                            :swipe-enabled="bookmark.isMobile"
                            :swipe-open="openSwipeTodoId === node.item.id"
                            @swipe-start="beginTodoSwipe(node.item.id)"
                            @update:swipe-open="updateTodoSwipe(node.item.id, $event)"
                            @select="toggleTodoSelected(node.item.id, $event)"
                            @toggle-complete="toggleTodo(node.item, $event)"
                            @update-checklist="updateTodoChecklist(node.item, $event)"
                            @preview="openTodoPreview(node.item)"
                            @edit="openTodoEditor(node.item, $event)"
                            @organize="openOrganization([node.item])"
                            :list-drag-enabled="todoListDragEnabled"
                            @list-drag-start="startTodoListDrag(node.item, $event)"
                            @list-drag-end="clearTodoListDrag"
                            @delete="confirmDeleteTodo(node.item)"
                            @add-to-calendar="openTodoCalendar(node.item)"
                            @snooze="snoozeTodoItem(node.item, $event)"
                            @reminder-pause="handleReminderPause(node.item, $event)"
                            @update-priority="updateTodoPriority(node.item, $event)"
                            @series-action="handleTodoSeriesAction(node.item, $event)"
                          />
                        </template>
                      </BVirtualList>
                    </div>
                  </BCollapse>
                </section>

                <section v-if="recentCompleted.length" class="todo-group todo-recent">
                  <header :class="{ 'is-collapsed': !recentOpen }" @click="recentOpen = !recentOpen"
                    ><BButton :aria-expanded="recentOpen" @click.stop="recentOpen = !recentOpen"
                      ><span class="todo-group-chevron" :class="{ 'is-open': recentOpen }" aria-hidden="true"
                        ><SvgIcon :src="icon.noteTree.chevron" size="16" /></span
                      >{{ t('todoWorkspace.recentCompleted') }} {{ recentCompleted.length }}</BButton
                    ><small v-if="recentOpen">{{ t('todoWorkspace.recentCompletedHint') }}</small></header
                  >
                  <BCollapse :open="recentOpen">
                    <div class="todo-recent-items">
                      <BButton
                        v-for="item in recentCompleted"
                        :key="item.id"
                        class="todo-recent-item"
                        @click="openTodoPreview(item)"
                      >
                        <SvgIcon :src="icon.todoWorkspace.checkSquare" size="18" aria-hidden="true" />
                        <span>{{ item.title }}</span
                        ><small>{{ t('inbox.todoCompleted') }}</small>
                      </BButton>
                    </div>
                  </BCollapse>
                </section>
              </div>
              <div v-else class="inbox-list">
                <!-- 资源中心只展示资源；待办由独立工作区承载。 -->
                <template v-for="action in actionItems" :key="action.key">
                  <div
                    v-if="action.actionType === 'resource'"
                    v-range-select="{ controller: resourceRangeSelection, key: inbox.resourceKey(action.item) }"
                    class="resource-inbox-entry"
                    :class="{
                      'is-inspected':
                        (bookmark.isDesktop || resourceInspectorOpen) &&
                        !resourceSelectionMode &&
                        activeInspectedInboxKey === inbox.resourceKey(action.item),
                    }"
                  >
                    <InboxItem
                      :item="action.item"
                      :selectable="!usesExplicitResourceSelection || resourceSelectionMode"
                      :selected="selectedResourceKeys.has(action.key)"
                      :inspected="
                        (bookmark.isDesktop || resourceInspectorOpen) &&
                        activeInspectedInboxKey === inbox.resourceKey(action.item)
                      "
                      :completing="completingKey === inbox.resourceKey(action.item)"
                      :deleting="deletingKey === inbox.resourceKey(action.item)"
                      :disabled="hasPendingOperation"
                      :selection-mode="resourceSelectionMode"
                      :swipe-enabled="bookmark.isMobile"
                      :swipe-open="openSwipeResourceKey === inbox.resourceKey(action.item)"
                      @swipe-start="beginResourceSwipe(action.item)"
                      @update:swipe-open="updateResourceSwipe(action.item, $event)"
                      @select="toggleSelected(action.item, $event)"
                      @open="handleInboxItemOpen(action.item)"
                      @complete="completeResources(action.item)"
                      @delete="confirmDelete([action.item])"
                    />
                  </div>
                  <TodoItem
                    v-else
                    :item="action.item"
                    :disabled="hasPendingOperation"
                    :deleting="deletingTodoId === action.item.id"
                    :swipe-enabled="bookmark.isMobile"
                    :swipe-open="openSwipeTodoId === action.item.id"
                    @swipe-start="beginTodoSwipe(action.item.id)"
                    @update:swipe-open="updateTodoSwipe(action.item.id, $event)"
                    @toggle-complete="toggleTodo(action.item, $event)"
                    @update-checklist="updateTodoChecklist(action.item, $event)"
                    @preview="openTodoPreview(action.item)"
                    @edit="openTodoEditor(action.item)"
                    @delete="confirmDeleteTodo(action.item)"
                    @add-to-calendar="openTodoCalendar(action.item)"
                    @snooze="snoozeTodoItem(action.item, $event)"
                    @reminder-pause="handleReminderPause(action.item, $event)"
                    @update-priority="updateTodoPriority(action.item, $event)"
                    @series-action="handleTodoSeriesAction(action.item, $event)"
                  />
                </template>
              </div>
              <BButton
                v-if="!isTodoFocused && inbox.nextCursor"
                :loading="inbox.loadingMore"
                :disabled="hasPendingOperation || pageLoading"
                @click="inbox.refreshList({ append: true })"
              >{{ t('inbox.loadMoreResources') }}</BButton>
              <BButton
                v-if="isTodoFocused && todoView !== 'list' && todo.nextCursor"
                :inert="todoResultsStale || todo.refreshing || undefined"
                :loading="todo.loadingMore"
                @click="loadMoreTodos"
                >{{ t('todoWorkspace.more') }}</BButton
              >
            </BLoading>
          </div>
        </section>

        <component
          :is="bookmark.isDesktop ? 'aside' : BDrawer"
          v-if="!isTodoFocused"
          v-bind="
            bookmark.isDesktop
              ? { class: 'resource-inbox-inspector-host' }
              : {
                  open: resourceInspectorOpen,
                  title: t('inbox.currentPendingResource'),
                  width: 'var(--ui-layout-420, 420px)',
                  mobileFullScreen: true,
                  closeDisabled: hasPendingOperation,
                }
          "
          @close="resourceInspectorOpen = false"
        >
          <div class="resource-inbox-inspector" :class="{ 'resource-inbox-inspector--drawer': !bookmark.isDesktop }">
            <BButton v-if="inboxAiResource" @click="inboxAiResource = null">{{ t('common.back') }}</BButton>
            <AiSkillPanel
              v-if="inboxAiResource"
              class="resource-inbox-ai-panel"
              :title="t('ai.entry.searchSkillTitle')"
              :description="t('ai.entry.searchSkillDescription')"
              :skill-id="inboxAiSkillId"
              surface="inbox"
              :resource-refs="inboxAiResourceRefs"
              :scope-label="inboxAiScopeLabel"
              :initial-input="{}"
              :actions="inboxAiActions"
              :show-prompt="false"
              auto-run-action-id="analyze"
              :icon-src="icon.ai.summary"
              presentation="sidebar"
            />
            <template v-else-if="inspectedInboxItem">
              <div v-if="bookmark.isDesktop" class="resource-inbox-inspector__eyebrow">{{
                t('inbox.currentPendingResource')
              }}</div>
              <span class="resource-inbox-inspector__type">{{ t(`inbox.${inspectedInboxItem.resourceType}`) }}</span>
              <h2>{{ inspectedInboxItem.title || t('inbox.untitled') }}</h2>
              <p
                v-auto-scrollbar
                class="resource-inbox-inspector__summary"
                :class="{ 'is-scrollable': inspectedInboxItem.resourceType === 'note' }"
              >
                {{ inspectedInboxSummary }}
              </p>
              <dl class="resource-inbox-inspector__meta">
                <div>
                  <dt>{{ t('inbox.collectedAt') }}</dt>
                  <dd>{{ inspectedInboxItem.collectedAt || '-' }}</dd>
                </div>
                <div v-if="inspectedInboxItem.resourceType === 'bookmark' && inspectedInboxItem.detail">
                  <dt>{{ t('inbox.resourceLocation') }}</dt>
                  <dd>{{ inspectedInboxItem.detail }}</dd>
                </div>
              </dl>
              <div class="resource-inbox-inspector__actions">
                <BButton
                  block
                  type="soft"
                  :leading-icon="icon.ai.summary"
                  class="resource-inbox-inspector__action--ai"
                  :disabled="hasPendingOperation || resourceSelectionMode"
                  @click="openInboxResourceAi(inspectedInboxItem)"
                >
                  {{ t('resourceCenter.analyzeResource') }}
                </BButton>
                <BButton
                  block
                  type="primary"
                  :disabled="hasPendingOperation || resourceSelectionMode"
                  @click="openResource(inspectedInboxItem)"
                >
                  {{ t('inbox.organize') }}
                </BButton>
                <BButton
                  block
                  type="secondary"
                  :disabled="hasPendingOperation || resourceSelectionMode"
                  :loading="completingKey === inbox.resourceKey(inspectedInboxItem)"
                  @click="completeResources(inspectedInboxItem)"
                >
                  {{ t('inbox.complete') }}
                </BButton>
                <BButton
                  block
                  type="ghost"
                  tone="danger"
                  :disabled="hasPendingOperation || resourceSelectionMode"
                  :loading="deletingKey === inbox.resourceKey(inspectedInboxItem)"
                  @click="confirmDelete([inspectedInboxItem])"
                >
                  {{ t('inbox.deleteResource') }}
                </BButton>
              </div>
            </template>
            <div v-else class="resource-inbox-inspector__empty">
              <strong>{{ t('inbox.inspectorEmptyTitle') }}</strong>
              <p>{{ t('inbox.inspectorEmptyDesc') }}</p>
            </div>
          </div>
        </component>
      </div>
    </div>
    <TodoSeriesDrawer
      v-if="activeSeries"
      v-model:open="seriesDrawerOpen"
      :representative="
        todo.items.find((item) => item.id === activeSeries?.representative.id) || activeSeries.representative
      "
      :items="[]"
      :query="activeSeries.query"
      :disabled="hasPendingOperation || todoBatchMutating"
      :selectable="todoSelectionMode"
      :selected-ids="selectedTodoIds"
      :deleting-id="deletingTodoId"
      @select="selectSeriesItem"
      @toggle-complete="toggleTodo"
      @update-checklist="updateTodoChecklist"
      @preview="openTodoPreview"
      @edit="openTodoEditor"
      @delete="confirmDeleteSeriesOccurrence"
      @organize="openOrganization([$event])"
      @add-to-calendar="openTodoCalendar"
      @snooze="snoozeTodoItem"
      @reminder-pause="handleReminderPause"
      @update-priority="updateTodoPriority"
      @series-action="handleTodoSeriesAction"
    />
    <TodoPreviewDrawer
      @leave-for-resource="rememberTodoReturn"
      v-if="previewTodo"
      v-model:visible="todoPreviewVisible"
      :item="previewTodo"
      :focus-ref="previewTodoFocusRef"
      :disabled="preparingRun || hasPendingOperation || todoBatchMutating || user.adminContext?.mode === 'readonly'"
      :deleting="deletingTodoId === previewTodo.id"
      :reopening="updatingTodoId === previewTodo.id"
      allow-complete
      :progress="runProgress"
      @before-edit="editingFromPreview = true"
      @step="stepRun"
      @complete="toggleTodo($event, true)"
      @reopen="toggleTodo($event, false)"
      @edit="openTodoEditor"
      @delete="confirmDeleteTodo"
      @update-checklist="updateTodoChecklist"
      @reminder-pause="handleReminderPause"
      @closed="clearTodoPreview"
    />
    <BModal
      v-model:visible="organizationOpen"
      :title="
        t(
          organizationField === 'both'
            ? 'todoWorkspace.organization'
            : organizationField === 'list'
              ? 'todoWorkspace.moveToList'
              : 'todoWorkspace.modifyTags',
        )
      "
      width="var(--ui-layout-480, 480px)"
    >
      <div class="todo-organization-dialog">
        <BSelect
          variant="default"
          :aria-label="t('todoWorkspace.tags')"
          v-if="organizationField === 'tags'"
          v-model:value="organizationTagMode"
          :disabled="organizationSaving"
          :options="[
            { value: 'add', label: t('todoWorkspace.addTags') },
            { value: 'remove', label: t('todoWorkspace.removeTags') },
          ]"
        />
        <TodoOrganizationFields
          v-model:list-id="organizationDraft.listId"
          v-model:tag-ids="organizationDraft.tagIds"
          :draft-todo-ids="organizationItems.map(item => String(item.id))"
          :disabled="organizationSaving"
          :show-list="organizationField !== 'tags'"
          :show-tags="organizationField !== 'list'"
        />
        <BSelect
          variant="default"
          :aria-label="t('inbox.todoPlanEditScope')"
          v-if="
            organizationField === 'both' &&
            organizationItems.length === 1 &&
            organizationItems[0].seriesId &&
            organizationItems[0].planVersion === 2
          "
          v-model:value="organizationDraft.scope"
          :options="organizationScopes"
        />
      </div>
      <template #footer>
        <div class="todo-organization-dialog__footer">
          <BButton :disabled="organizationSaving" @click="organizationOpen = false">{{ t('common.cancel') }}</BButton>
          <BButton
            type="primary"
            :loading="organizationSaving"
            :disabled="organizationField === 'tags' && !organizationDraft.tagIds.length"
            @click="saveOrganization"
            >{{
              t(
                organizationField === 'both'
                  ? 'todoWorkspace.apply'
                  : organizationField === 'list'
                    ? 'todoWorkspace.moveToList'
                    : organizationTagMode === 'add'
                      ? 'todoWorkspace.addTags'
                      : 'todoWorkspace.removeTags',
              )
            }}</BButton
          >
        </div>
      </template>
    </BModal>
    <TodoEditorModal
      @leave-for-resource="leaveEditorForResource"
      v-model:visible="todoEditorVisible"
      :item="editingTodo"
      :initial-section="todoEditorSection"
      :initial-values="todoInitialValues"
      @saved="refreshList()"
      @after-close="finishTodoEdit"
    />
    <TodoCalendarModal
      v-model:visible="todoCalendarVisible"
      :item="calendarTodo"
      :exporting="exportingCalendar"
      :inserting="insertingCalendar"
      @confirm="exportTodoCalendar"
      @insert="addTodoToSystemCalendar"
    />
  </component>
</template>

<script setup lang="ts">
  import type { TodoEditorSection } from '@/components/todo/todoDraftNormalizer';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import { arrayRangeOptions, mergeRangeSelection, useRangeSelection } from '@/composables/useRangeSelection';
  import { vRangeSelect, vRangeSelectionScroll } from '@/directives/rangeSelection';
  import RangeSelectionToggle from '@/components/resourceActions/RangeSelectionToggle.vue';
  import RangeSelectionHint from '@/components/resourceActions/RangeSelectionHint.vue';
  import {
    canEnsureTodoCalendarRange,
    todoCalendarOwnerKey,
    isCalendarPermissionError,
  } from '@/utils/todoCalendarAccess';
  import { useTodoRun } from './useTodoRun';
  import TodoMobileFilter from '@/components/todo/TodoMobileFilter.vue';
  import TodoDayOverview from '@/components/todo/TodoDayOverview.vue';
  import TodoWorkspaceSidebar from '@/components/todo/TodoWorkspaceSidebar.vue';
  import TodoOrganizationFields from '@/components/todo/TodoOrganizationFields.vue';
  import ResourceTagFilterPopover from '@/components/searchCenter/ResourceTagFilterPopover.vue';
  import { fetchSelectableTags } from '@/api/tagSpace';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  import { getTodoWorkspace, organizeTodos } from '@/api/todoApi';
  import { closeCurrentMobileOverlayThen, RESERVED_MOBILE_OVERLAY } from '@/utils/mobileOverlayHistory';
  import { setResourceDragLabel } from '@/utils/resourceDragLabel';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue';
  import { useLoadingHint, useLoadingPhase } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';
  import { formatFileMeta } from '@/constants/cloudFileCategory';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import InboxItem from '@/components/inbox/InboxItem.vue';
  import TodoItem from '@/components/todo/TodoItem.vue';
  import TodoSubitemsHint from '@/components/todo/TodoSubitemsHint.vue';
  import TodoSeriesGroup from '@/components/todo/TodoSeriesGroup.vue';
  import TodoEditorModal from '@/components/todo/TodoEditorModal.vue';
  import { useTodoDeleteConfirmation } from '@/components/todo/useTodoDeleteConfirmation';
  import TodoUndoToast from '@/components/todo/TodoUndoToast.vue';
  import TodoPreviewDrawer from '@/components/todo/TodoPreviewDrawer.vue';
  import TodoCalendarModal from '@/components/todo/TodoCalendarModal.vue';
  import TodoSkeletonRows from '@/components/todo/TodoSkeletonRows.vue';
  import TodoMatrixView from '@/components/todo/TodoMatrixView.vue';
  import TodoScheduleView from '@/components/todo/TodoScheduleView.vue';
  import { buildIcsFileName, buildTodoCalendarEvent, buildTodoIcs, deliverIcsFile } from '@/utils/ics';
  import { deliverIcsViaAndroidBridge, insertAndroidCalendarEvent } from '@/utils/androidCalendar';
  import { hasAndroidBridge } from '@/utils/androidBridge';
  import { bookmarkStore, inboxStore, todoStore, useUserStore } from '@/store';
  import type { InboxItem as InboxItemType } from '@/api/inboxApi';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { isResourceAccessFailure, useResourceLoginPrompt } from '@/composables/useResourceLoginPrompt';
  import { recordOperation } from '@/api/commonApi';
  import { OPERATION_LOG_MAP } from '@/config/logMap';
  import { isMobileResourceInboxTab } from '@/config/mobileNavigation';
  import ResourceCenterSectionNav from '@/components/searchCenter/ResourceCenterSectionNav.vue';
  import ResourceCenterTopBar from '@/components/searchCenter/ResourceCenterTopBar.vue';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import type { AiSkillResourceRef } from '@lightnote/shared/ai-skill-protocol';
  import { isAiDocumentFileNameSupported } from '@lightnote/shared';
  import { getMobileResourceEntryPath } from '@/composables/useMobileNavigationState';
  import { batchDeleteSearchResources, clearGlobalSearchCache } from '@/api/search';
  import type {
    TodoChecklistItem,
    TodoFilterStatus,
    TodoCreateInitialValues,
    TodoItem as TodoItemType,
    TodoPriority,
    TodoSeriesAction,
    TodoReminderPauseAction,
    TodoSort,
  } from '@/api/todoApi';
  import {
    deleteTodoPlanV2,
    ensureTodoCalendarRangeV2,
    pauseTodoSeriesV2,
    resumeTodoSeriesV2,
    skipTodoInstanceV2,
    type TodoPlanScope,
  } from '@/api/todoApi';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useAndroidPullRefresh } from '@/composables/useAndroidPullRefresh';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { todoSnoozeAt, type TodoSnoozePreset } from '@/utils/todoPlanning';
  import type { TodoWorkspaceNode, TodoSeriesQuery, TodoWorkspaceQuery } from '@/api/todoApi';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import TodoSeriesDrawer from '@/components/todo/TodoSeriesDrawer.vue';
  import { updatePreference } from '@/utils/savePreference';
  import { generateUUID } from '@/utils/common';
  import icon from '@/config/icon';
  import { resolveFileAiSummaryPresentation } from '@/utils/fileAiSummary';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import {
    createMobileResourceHubActions,
    mobileCreateAction,
    mobileResourceHubPath,
  } from '@/utils/mobileResourceHubActions';

  const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false });
  const embedded = computed(() => props.embedded);

  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const router = useRouter();
  const route = useRoute();
  const reportResourceLogin = useResourceLoginPrompt();
  const inbox = inboxStore();
  const todo = todoStore();
  const workspaceSummaryCards = computed(() => [
    {
      key: 'overdue',
      icon: icon.todoWorkspace.clock,
      label: t('inbox.todoSummaryOverdue'),
      count: todo.overview.overdue || 0,
      hint: t('todoWorkspace.overdueHint', { count: todo.overview.overdue || 0 }),
    },
    {
      key: 'today',
      icon: icon.navigation.sun,
      label: t('todoWorkspace.dueToday'),
      count: todo.overview.today || 0,
      hint: t('todoWorkspace.todayHint', { count: todo.overview.today || 0 }),
    },
    {
      key: 'week',
      icon: icon.todoWorkspace.calendar,
      label: t('todoWorkspace.dueWeek'),
      count: todo.overview.week || 0,
      hint: t('todoWorkspace.weekHint', { count: todo.overview.week || 0 }),
    },
    {
      key: 'scheduled',
      icon: icon.todoWorkspace.checkSquare,
      label: t('todoWorkspace.scheduled'),
      count: todo.overview.scheduled || 0,
      hint: t('todoWorkspace.scheduledHint'),
    },
  ]);
  const user = useUserStore();
  const scopeDrawerOpen = ref(false);
  const workspaceTags = toRef(todo, 'workspaceTags');
  const collapsedGroups = ref<Record<string, boolean>>({});
  const recentCompleted = ref<TodoItemType[]>([]),
    recentOpen = ref(false);
  const organizationOpen = ref(false),
    organizationSaving = ref(false);
  const organizationField = ref<'both' | 'list' | 'tags'>('both');
  const organizationTagMode = ref<'add' | 'remove'>('add');
  const organizationItems = ref<TodoItemType[]>([]);
  const organizationDraft = ref<{ listId: string | null; tagIds: string[]; scope: TodoPlanScope }>({
    listId: null,
    tagIds: [],
    scope: 'current',
  });
  const organizationScopes = computed(() =>
    ['current', 'future', 'series'].map((value) => ({ value, label: t(`todoWorkspace.scope_${value}`) })),
  );
  const workspacePriorityOptions = computed(() => [
    { value: '' as const, label: t('todoWorkspace.anyPriority') },
    ...[0, 1, 2].map((value) => ({ value, label: t(`inbox.todoPriority${value}`) })),
  ]);
  const dayOverviewOpen = ref(false);
  function applyMobileFilters(filters: { priority: number | ''; tagIds: string[] }) {
    Object.assign(todo.filters, filters);
    void changeOrganizationScope();
  }
  function captureDayOrigin() {
    return {
      view: todoView.value,
      keyword: inbox.keyword,
      status: todo.status,
      sort: todo.sort,
      filters: { ...todo.filters, tagIds: [...(todo.filters.tagIds || [])] },
    };
  }
  const dayOrigin = ref<ReturnType<typeof captureDayOrigin> | null>(null);
  async function filterDay(scope: 'today' | 'overdue') {
    if (dayOrigin.value && scope === todo.filters.scope && todo.status === 'pending') return restoreDay();
    dayOrigin.value ??= captureDayOrigin();
    inbox.keyword = '';
    todo.status = 'pending';
    todo.sort = 'smart';
    todo.filters = { scope, tagIds: [] };
    if (todoView.value === 'agenda') todo.filters.presentation = 'agenda';
    await changeOrganizationScope();
  }
  async function restoreDay() {
    const origin = dayOrigin.value;
    if (!origin) return;
    dayOrigin.value = null;
    inbox.keyword = origin.keyword;
    todo.status = origin.status;
    todo.sort = origin.sort;
    todo.filters = origin.filters;
    if (origin.view !== todoView.value) {
      entryViewChange = true;
      todoView.value = origin.view;
      return;
    }
    await changeOrganizationScope();
  }
  async function resetTodoView() {
    if (hasPendingWrite.value || todoBatchMutating.value) return;
    const previousQuery = todo.workspaceQuery;
    inbox.keyword = '';
    todo.keyword = '';
    todo.status = 'pending';
    applyDefaultTodoSort();
    const { rangeStart, rangeEnd } = todo.filters;
    todo.filters = { scope: 'all', tagIds: [] };
    if (todoView.value === 'calendar') Object.assign(todo.filters, { presentation: 'calendar', rangeStart, rangeEnd });
    if (todoView.value === 'agenda' || todoView.value === 'matrix') todo.filters.presentation = todoView.value;
    savedTodoRange = null;
    collapsedGroups.value = {};
    todoSelectionMode.value = false;
    clearTodoSelection();
    todo.expandedSubitems = {};
    recentOpen.value = false;
    overviewOverride.value = null;
    dayOverviewOpen.value = false;
    dayOrigin.value = null;
    seriesDrawerOpen.value = false;
    todoBatchActionsOpen.value = false;
    openSwipeTodoId.value = '';
    scopeDrawerOpen.value = false;
    if (scrollContainer.value) scrollContainer.value.scrollTop = 0;
    void nextTick(updateScrollFade);
    // 需关注直达链接会临时显示列表，复位时恢复账号原有视图。
    const preferredView = normalizeTodoView(user.preferences.todoView);
    if (previousQuery.scope === 'attention' && preferredView !== todoView.value) {
      todoView.value = preferredView;
      return;
    }
    // 日历跨月由 range-change 唯一发起请求，避免先查旧月再查本月。
    const monthChanged = scheduleViewRef.value?.resetView();
    if (monthChanged && todoView.value === 'calendar') return;
    const queryChanged = !todo.matchesWorkspaceQuery(previousQuery);
    if (todo.workspaceCurrent && !todo.loadFailed && !todo.groups.some((group) => group.failed)) {
      // 快速点筛选后立即复位，已展示的就是目标结果。丢弃尚未完成的筛选请求即可。
      if (queryChanged) {
        pageRefreshGeneration++;
        preparingTodoQuery = false;
        todoPageLoading.value = false;
        if (todo.refreshing) todo.cancelWorkspaceRequest();
        todo.effectiveStatus = todo.appliedQuery?.status ?? todo.status;
      }
    } else if (queryChanged || (!preparingTodoQuery && !todo.refreshing)) {
      await refreshList(true, true);
    }
    matrixViewRef.value?.resetView();
  }
  async function changeOrganizationScope() {
    scopeDrawerOpen.value = false;
    await refreshList(true, true);
  }
  function toggleWorkspaceTag(name: string) {
    const tag = workspaceTags.value.find((tag) => tag.name === name);
    if (!tag) return;
    const ids = todo.filters.tagIds || [];
    if (ids.length >= 4 && !ids.includes(tag.id)) return message.info(t('todoWorkspace.tagLimit'));
    todo.filters.tagIds = ids.includes(tag.id) ? ids.filter((id) => id !== tag.id) : [...ids, tag.id];
    void changeOrganizationScope();
  }
  function clearWorkspaceTags() {
    todo.filters.tagIds = [];
    void changeOrganizationScope();
  }
  async function loadMoreTodos() {
    await todo.loadMore();
    syncTodoGroups();
  }
  function openOrganization(items: TodoItemType[], field: 'both' | 'list' | 'tags' = 'both') {
    if (items.some((item) => item.status === 'completed')) return;
    if (!items.length) return;
    organizationField.value = field;
    organizationTagMode.value = 'add';
    organizationItems.value = items;
    organizationDraft.value = {
      listId: items[0]?.listId || null,
      tagIds: field === 'tags' ? [] : items[0]?.tags?.map((tag) => tag.id) || [],
      scope: 'current',
    };
    organizationOpen.value = true;
  }
  async function saveOrganization() {
    const changes =
      organizationField.value === 'both'
        ? organizationDraft.value
        : organizationField.value === 'list'
          ? { listId: organizationDraft.value.listId }
          : { tagIds: organizationDraft.value.tagIds, tagMode: organizationTagMode.value };
    await writeOrganization({ ids: organizationItems.value.map((item) => item.id), ...changes }, () => {
      organizationOpen.value = false;
    });
  }
  async function writeOrganization(input: Parameters<typeof organizeTodos>[0], onSaved: () => void) {
    if (
      organizationSaving.value ||
      user.adminContext?.mode === 'readonly' ||
      blockGuestWrite('todo-update', t('inbox.guestPrompt'))
    )
      return;
    const owner = todoCalendarOwnerKey(user);
    organizationSaving.value = true;
    try {
      const res = await organizeTodos(input, { silent: true });
      if (owner !== todoCalendarOwnerKey(user)) return;
      if (res.status !== 200) throw new Error(res.msg || t('todoWorkspace.saveFailed'));
      onSaved();
      todo.organizationEpoch++;
      await refreshList(false, true);
    } catch (error) {
      if (owner === todoCalendarOwnerKey(user)) {
        message.error(error instanceof Error ? error.message : t('todoWorkspace.saveFailed'));
      }
    } finally {
      if (owner === todoCalendarOwnerKey(user)) organizationSaving.value = false;
    }
  }
  const completingKey = ref('');
  const deletingKey = ref('');
  const batchCompleting = ref(false);
  const batchDeleting = ref(false);
  const todoEditorVisible = ref(false);
  const editingFromPreview = ref(false);
  const editingTodo = ref<TodoItemType | null>(null);
  const todoPreviewVisible = ref(false);
  const previewTodoId = ref('');
  const previewTodoSeed = ref<TodoItemType | null>(null);
  const previewTodoFocusRef = ref('');
  const previewTodo = computed(
    () => todo.items.find((item) => item.id === previewTodoId.value) || previewTodoSeed.value,
  );
  const calendarTodo = ref<TodoItemType | null>(null);
  const todoCalendarVisible = ref(false);
  const exportingCalendar = ref(false);
  const insertingCalendar = ref(false);
  const updatingTodoId = ref('');
  const deletingTodoId = ref('');
  const openSwipeTodoId = ref('');
  const openSwipeResourceKey = ref('');
  const calendarTools = ref<HTMLElement | null>(null);
  const matrixHelpTarget = ref<HTMLElement | null>(null);
  const scheduleViewRef = ref<InstanceType<typeof TodoScheduleView> | null>(null);
  const matrixViewRef = ref<InstanceType<typeof TodoMatrixView> | null>(null);
  type TodoView = 'list' | 'agenda' | 'calendar' | 'matrix';
  const normalizeTodoView = (value: unknown): TodoView =>
    value === 'agenda' || value === 'calendar' || value === 'matrix' ? value : 'list';
  const todoViewUsesStatusFilter = (view: TodoView) => view === 'list' || view === 'matrix';
  const showTodoStatusToolbar = computed(() => todo.filters.scope !== 'attention' && todoViewUsesStatusFilter(todoView.value));
  const fromTodoSearch =
    !props.embedded && route.query.tab === 'todo' && !route.query.todoId && typeof route.query.todoSearch === 'string';
  const requestedTodoScope = computed(() => {
    if (props.embedded || route.query.todoId) return null;
    if (route.query.attention === '1') return 'attention';
    return route.query.tab === 'todo' && route.query.todoEntry === 'pending' ? 'all' : null;
  });
  function rememberTodoReturn(returnPath: string) {
    if (route.path !== '/inbox' || !returnPath.startsWith('/inbox?')) return;
    // 原浮层已退出。移动端预留它原来的位置，桌面端直接替换列表条目。
    const state = { todoReturn: { owner: todoCalendarOwnerKey(user), mobile: bookmark.isMobile, ...captureDayOrigin() } };
    if (bookmark.isMobile) router.options.history.push(returnPath, state);
    else router.options.history.replace(returnPath, state);
  }
  function readTodoReturn() {
    const saved = router.options.history.state.todoReturn as
      | (ReturnType<typeof captureDayOrigin> & { owner: string; mobile: boolean })
      | undefined;
    if (route.query.todoId && route.query.focusRef && saved?.owner === todoCalendarOwnerKey(user)) return saved;
  }
  function captureCreateOrigin() {
    return {
      ...captureDayOrigin(),
      owner: todoCalendarOwnerKey(user),
      calendar: scheduleViewRef.value?.calendarPosition,
      quadrant: matrixViewRef.value?.selectedQuadrantKey,
      scrollTop: scrollContainer.value?.scrollTop || 0,
      range: savedTodoRange,
      dayOrigin: dayOrigin.value,
    };
  }
  const savedOrigin = router.options.history.state.todoCreateOrigin as ReturnType<typeof captureCreateOrigin> | undefined;
  const createOrigin = ref(
    !props.embedded && savedOrigin?.owner === todoCalendarOwnerKey(user) ? savedOrigin : undefined,
  );
  const todoReturn = createOrigin.value ?? readTodoReturn();
  const todoView = ref<TodoView>(
    todoReturn?.view ?? (fromTodoSearch || requestedTodoScope.value ? 'list' : normalizeTodoView(user.preferences.todoView)),
  );
  const todoResultsStale = computed(() => !!todo.appliedQuery && !todo.workspaceCurrent);
  let entryViewChange = false;
  const viewportHeight = ref(window.innerHeight);
  const overviewOverride = ref<boolean | null>(null);
  const updateViewportHeight = () => {
    viewportHeight.value = window.innerHeight;
  };
  const showTodoOverview = computed(() =>
    isUnscopedTodoView.value
      ? !bookmark.isMobile && (overviewOverride.value ?? viewportHeight.value >= 820)
      : dayOverviewOpen.value,
  );
  const isUnscopedTodoView = computed(() => todoView.value === 'calendar' || todoView.value === 'matrix');
  let savedTodoRange: { scope?: string; listId?: string | null } | null = null;
  const showTodoSidebar = computed(
    () =>
      isTodoFocused.value &&
      !props.embedded &&
      bookmark.isDesktop &&
      (todoView.value === 'list' || todoView.value === 'agenda'),
  );
  function scopeLabel({ listId, scope }: TodoWorkspaceQuery) {
    if (listId === null) return t('todoWorkspace.unassigned');
    if (listId) return todo.lists.find((list) => list.id === listId)?.name || t('todoWorkspace.chooseScope');
    return t(`todoWorkspace.${scope || 'all'}`);
  }
  const todoScopeLabel = computed(() => scopeLabel(todo.filters));
  const todoSelectionMode = ref(false);
  const todoListDragEnabled = computed(
    () =>
      showTodoSidebar.value &&
      todoView.value === 'list' &&
      !todoSelectionMode.value &&
      todo.status !== 'completed' &&
      Boolean(user.id) &&
      user.role !== 'visitor' &&
      !user.visitorWorkspace &&
      user.adminContext?.mode !== 'readonly',
  );
  const draggedTodo = ref<{ id: string; listId: string | null }>();
  const todoDragType = 'application/x-lightnote-todo';
  function startTodoListDrag(item: TodoItemType, event: DragEvent) {
    const transfer = event.dataTransfer;
    if (
      !transfer ||
      !todoListDragEnabled.value ||
      hasPendingOperation.value ||
      todoBatchMutating.value ||
      item.status !== 'pending'
    ) {
      event.preventDefault();
      return;
    }
    transfer.effectAllowed = 'move';
    transfer.setData(todoDragType, item.id);
    setResourceDragLabel(transfer, item.title, 'todo', t('todoWorkspace.dragToList'));
    draggedTodo.value = { id: item.id, listId: item.listId || null };
  }
  function clearTodoListDrag() {
    draggedTodo.value = undefined;
  }
  async function dropTodoOnList(event: DragEvent, listId: string | null) {
    const item = draggedTodo.value;
    clearTodoListDrag();
    if (
      !todoListDragEnabled.value ||
      hasPendingOperation.value ||
      todoBatchMutating.value ||
      !item ||
      item.id !== event.dataTransfer?.getData(todoDragType)
    )
      return;
    const targetList = todo.lists.find((list) => list.id === listId);
    if (listId !== null && !targetList) return;
    const listName = targetList?.name || t('todoWorkspace.unassigned');
    if (item.listId === listId) {
      message.info(t('todoWorkspace.alreadyInList', { list: listName }));
      return;
    }
    await writeOrganization({ ids: [item.id], listId, scope: 'current' }, () => {
      message.success(t('todoWorkspace.movedToList', { list: listName }));
    });
  }
  const resourceSelectionMode = ref(false);
  const selectedTodoIds = ref<string[]>([]);
  const todoBatchMutating = ref(false);
  const todoBatchActionsOpen = ref(false);
  const todoPageActionsOpen = ref(false);
  const todoPageActions = computed<MobilePageActionItem[]>(() => [
    ...(user.adminContext?.mode === 'readonly' ? [] : [mobileCreateAction(t, 'todo')]),
    {
      key: 'batch',
      label: t('common.batchActions'),
      icon: icon.common.batchSelect,
      disabled: todoView.value !== 'list' || (!todo.items.length && !pageLoading.value),
    },
    ...createMobileResourceHubActions(t),
  ]);
  function handleTodoPageAction(action: MobilePageActionItem) {
    if (action.key === 'create') return openTodoEditor();
    const hubPath = mobileResourceHubPath(action.key);
    if (hubPath) void router.push(hubPath);
    else if (action.key === 'batch') toggleTodoSelectionMode();
  }

  const todoUndo = ref<{ kind: 'complete' | 'delete'; ids: string[] } | null>(null);
  const todoUndoing = ref(false);
  const hasTodoSeries = computed(() =>
    todo.groups.some(
      (group) => group.instanceCount > group.nodeCount || group.nodes.some((node) => node.kind === 'series'),
    ),
  );
  const todoGroupLists = computed(() =>
    todo.groups.map((group) => ({
      ...group,
      label:
        group.key === 'all'
          ? scopeLabel(todo.appliedQuery ?? todo.filters)
          : group.key === 'focus'
            ? t('todoWorkspace.focus')
            : group.key === 'completed'
              ? t('inbox.todoCompleted')
              : todo.lists.find((list) => list.id === group.key)?.name || t('todoWorkspace.unassigned'),
    })),
  );
  const activeSeries = ref<{ representative: TodoItemType; query: TodoSeriesQuery } | null>(null);
  const seriesDrawerOpen = ref(false);
  const selectedTodoItems = computed(() => [
    ...new Map([...todo.items, ...Object.values(todo.selectedSeriesItems)].map((item) => [item.id, item])).values(),
  ]);
  function seriesRows(group: (typeof todo.groups)[number]): Array<TodoWorkspaceNode | { kind: 'more'; key: string }> {
    return [
      ...group.nodes,
      ...(!group.loaded || group.nextCursor || group.failed
        ? [{ kind: 'more' as const, key: `more:${group.key}` }]
        : []),
    ];
  }
  function viewSeries(node: Extract<TodoWorkspaceNode, { kind: 'series' }>, groupKey: string) {
    activeSeries.value = {
      representative: node.representative,
      query: { ...todo.appliedQuery, seriesId: node.seriesId, groupKey },
    };
    seriesDrawerOpen.value = true;
  }
  watch(
    () => Object.keys(todo.selectedSeriesItems),
    (keys) => {
      if (todo.seriesPresentation) selectedTodoIds.value = selectedTodoIds.value.filter((id) => keys.includes(id));
    },
  );
  function selectSeriesItem(item: TodoItemType, selected: boolean) {
    if (selected) todo.selectedSeriesItems[item.id] = item;
    else delete todo.selectedSeriesItems[item.id];
    toggleTodoSelected(item.id, selected);
  }
  let todoMidnightTimer = 0;
  const ensuredCalendarRanges = new Map<string, Promise<void>>();
  let calendarRange: { startDate: string; endDate: string } | undefined;
  const scrollContainer = ref<HTMLElement | null>(null);
  const showTopFade = ref(false);
  const showBottomFade = ref(false);
  const inspectedInboxKey = ref('');
  const resourceInspectorOpen = ref(false);
  const inboxAiResource = ref<InboxItemType | null>(null);
  let resizeObserver: ResizeObserver | null = null;

  const isMobileResourceInbox = computed(
    () => bookmark.isMobile && (embedded.value || isMobileResourceInboxTab(route.query.tab)),
  );
  const usesExplicitResourceSelection = computed(() => embedded.value || isMobileResourceInbox.value);
  const isMobileTodoPrimary = computed(() => bookmark.isMobile && !embedded.value && !isMobileResourceInbox.value);
  const isTodoFocused = computed(() => !embedded.value && (isMobileTodoPrimary.value || inbox.filterType === 'todo'));
  watch(todoListDragEnabled, clearTodoListDrag);

  function resolveRequestedFilter(value: unknown) {
    const tab = String(value || '');
    if (tab === 'todo') return 'todo' as const;
    if (isMobileResourceInboxTab(tab)) return tab;
    return bookmark.isMobile ? ('todo' as const) : ('all' as const);
  }

  function resolveResourceFilter(value: unknown) {
    const tab = String(value || '');
    return isMobileResourceInboxTab(tab) ? tab : ('all' as const);
  }

  function resolveCurrentResourceFilter() {
    return embedded.value ? resolveResourceFilter(route.query.resourceType) : resolveRequestedFilter(route.query.tab);
  }

  const selectedResourceKeys = computed(() => new Set(inbox.selectedKeys));
  const selectedItems = computed(() =>
    inbox.items.filter((item) => selectedResourceKeys.value.has(inbox.resourceKey(item))),
  );
  const inspectedInboxItem = computed(
    () => inbox.items.find((item) => inbox.resourceKey(item) === inspectedInboxKey.value) || inbox.items[0] || null,
  );
  const activeInspectedInboxKey = computed(() =>
    inspectedInboxItem.value ? inbox.resourceKey(inspectedInboxItem.value) : '',
  );
  const inspectedInboxSummary = computed(() => {
    const item = inspectedInboxItem.value;
    if (item?.resourceType === 'file') {
      return formatFileMeta({ title: item.title, fileSize: item.fileSize, fileType: item.summary }, t);
    }
    const raw = item?.summary || '';
    const text = raw
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return text || t('inbox.noSummary');
  });
  const inboxAiResourceRefs = computed<AiSkillResourceRef[]>(() =>
    inboxAiResource.value
      ? [
          {
            type: inboxAiResource.value.resourceType,
            id: String(inboxAiResource.value.resourceId),
          },
        ]
      : [],
  );
  const inboxAiScopeLabel = computed(() => {
    const item = inboxAiResource.value;
    if (!item) return '';
    return t('ai.entry.resourceScope', {
      type: t(`inbox.${item.resourceType}`),
      title: item.title || t('inbox.untitled'),
    });
  });
  const inboxAiSkillId = computed(() => {
    const resourceType = inboxAiResource.value?.resourceType;
    if (resourceType === 'file') return 'file.summarize';
    if (resourceType === 'note') return 'note.batch_summarize';
    if (resourceType === 'bookmark') return 'bookmark.summarize_page';
    return 'file.summarize';
  });
  const inboxAiActions = computed(() => {
    const item = inboxAiResource.value;
    if (!item) return [];
    const filePresentation = resolveFileAiSummaryPresentation({ fileName: item.title });
    const label =
      item.resourceType === 'file'
        ? t(filePresentation.labelKey)
        : item.resourceType === 'note'
          ? t('note.aiSummarize')
          : t('bookmarkMg.aiSummarize');
    const instruction =
      item.resourceType === 'file'
        ? t(filePresentation.instructionKey)
        : item.resourceType === 'note'
          ? t('note.aiSummarizeInstruction')
          : t('bookmarkMg.aiSummarizeCurrentInstruction', { name: item.title || t('inbox.untitled') });
    return [
      {
        id: 'analyze',
        label,
        skillId: inboxAiSkillId.value,
        input: { instruction },
      },
    ];
  });
  const allItemsSelected = computed(() => inbox.items.length > 0 && selectedItems.value.length === inbox.items.length);
  const someItemsSelected = computed(
    () => selectedItems.value.length > 0 && selectedItems.value.length < inbox.items.length,
  );
  const allTodoItemsSelected = computed(
    () => todo.items.length > 0 && todo.items.every((item) => selectedTodoIds.value.includes(item.id)),
  );
  const someTodoItemsSelected = computed(
    () => selectedTodoIds.value.length > 0 && selectedTodoIds.value.length < todo.items.length,
  );
  const todoBatchSummary = computed(() =>
    selectedTodoIds.value.length
      ? t('inbox.selectedCount', { count: selectedTodoIds.value.length })
      : t('inbox.todoBatchSelectPrompt'),
  );
  const todoMobileBatchActions = computed<MobilePageActionItem[]>(() => {
    const disabled = !selectedTodoIds.value.length || todoBatchMutating.value;
    const actions: MobilePageActionItem[] = [
      {
        key: 'list',
        label: t('todoWorkspace.moveToList'),
        icon: icon.cloudSpace.moveFile,
        disabled: disabled || todo.status === 'completed',
      },
      {
        key: 'tags',
        label: t('todoWorkspace.modifyTags'),
        icon: icon.manage_categoryBtn_tag,
        disabled: disabled || todo.status === 'completed',
      },
    ];
    if (todo.status !== 'completed') {
      actions.push({
        key: 'complete',
        label: t('inbox.completeSelected'),
        icon: icon.filterPanel.check,
        disabled,
        loading: todoBatchMutating.value,
      });
    }
    actions.push({
      key: 'clear',
      label: t('inbox.todoBatchClear'),
      icon: icon.common.close,
      disabled,
    });
    actions.push({
      key: 'delete',
      label: t('todoWorkspace.batchDelete'),
      icon: icon.table_delete,
      danger: true,
      dividerBefore: actions.length > 0,
      disabled,
      loading: todoBatchMutating.value,
    });
    return actions;
  });
  const hasPendingWrite = computed(() =>
    Boolean(
      completingKey.value ||
      deletingKey.value ||
      batchCompleting.value ||
      batchDeleting.value ||
      updatingTodoId.value ||
      deletingTodoId.value ||
      organizationSaving.value,
    ),
  );
  const hasPendingOperation = computed(() => hasPendingWrite.value || (todo.seriesPresentation && todo.refreshing));
  const todoPageLoading = ref(false);
  let preparingTodoQuery = false;
  let inboxDisposed = false;
  let pageRefreshGeneration = 0;
  const pageLoading = computed(() => {
    // 列表或分组已出现后，由分组自身反馈加载，不再叠加首屏遮罩。
    if (
      isTodoFocused.value &&
      todoPageLoading.value &&
      !todo.items.length &&
      !todo.groups.length &&
      !recentCompleted.value.length
    )
      return true;
    if (isMobileTodoPrimary.value) return todo.loading;
    if (isMobileResourceInbox.value) return inbox.loading;
    return inbox.filterType === 'todo' ? todo.loading : inbox.loading;
  });
  const todoPending = computed(
    () => isTodoFocused.value && (pageLoading.value || (todo.refreshing && todoResultsStale.value)),
  );
  // 列表先返回分组，再按需请求组内首屏。两段共用等待时间，不在中间闪现遮罩。
  const initialTodoLoad = computed(() => isTodoFocused.value && pageLoading.value && !todo.items.length && !todo.groups.length);
  const initialGroupLoad = computed(
    () =>
      isTodoFocused.value &&
      todoView.value === 'list' &&
      !todoPending.value &&
      todo.groups.some(
        (group) => !collapsedGroups.value[group.key] && !group.loaded && !group.failed && (group.loading || !todo.items.length),
      ),
  );
  const skeletonPhase = useLoadingPhase(() =>
    (initialTodoLoad.value || initialGroupLoad.value) && todoView.value,
  );
  const showTodoSkeleton = computed(() => initialTodoLoad.value && skeletonPhase.value !== 'hidden');
  const showGroupSkeleton = computed(() => initialGroupLoad.value && skeletonPhase.value !== 'hidden');
  const todoHint = useLoadingHint(() => todoPending.value && !initialTodoLoad.value, 'todoWorkspace.loadingTasks');
  const groupHint = useLoadingHint(
    () => isTodoFocused.value && todo.groups.some((group) => group.loaded && group.loading),
    'todoWorkspace.loadingMore',
  );
  const pageLoadFailed = computed(() => {
    if (isMobileTodoPrimary.value) return todo.loadFailed;
    if (isMobileResourceInbox.value) return inbox.loadFailed;
    return inbox.filterType === 'todo' ? todo.loadFailed : inbox.loadFailed;
  });
  const todoRangeSelection = useRangeSelection({
    active: () => isTodoFocused.value && todoView.value === 'list' && todoSelectionMode.value,
    mobile: () => bookmark.isMobile,
    blocked: () =>
      hasPendingOperation.value ||
      todoBatchMutating.value ||
      pageLoading.value ||
      todo.refreshing ||
      seriesDrawerOpen.value,
    groups: () =>
      todoGroupLists.value
        .filter((group) => !collapsedGroups.value[group.key])
        .map((group) => ({
          id: group.key,
          keys: group.nodes.map((node) => (node.kind === 'series' ? node.representative.id : node.item.id)),
        })),
    scope: () => JSON.stringify([todo.appliedQuery, todo.status, todoView.value, todo.ownerId]),
    apply: (keys) => {
      for (const key of keys) toggleTodoSelected(key, true);
    },
    desktopRange: {
      selected: () => new Set(selectedTodoIds.value),
      replace: (keys, previous) => {
        const next = mergeRangeSelection(selectedTodoIds.value, keys, previous);
        const additions = new Set(keys);
        for (const key of previous) if (!next.has(key)) delete todo.selectedSeriesItems[key];
        for (const item of selectedTodoItems.value)
          if (additions.has(item.id)) todo.selectedSeriesItems[item.id] = item;
        selectedTodoIds.value = [...next];
        return true;
      },
    },
  });
  const pullRefresh = useAndroidPullRefresh({
    // 批量选择模式下顶部是操作条,下拉手势与勾选滑动容易互相误触,直接停用。
    enabled: computed(() => !todoSelectionMode.value && !resourceSelectionMode.value),
    externalBusy: pageLoading,
    getScrollContainer: () => scrollContainer.value,
    // 已有左滑面板展开时不允许下拉:此时用户的意图是操作那一项,不是刷新。
    canStart: () => !openSwipeTodoId.value && !openSwipeResourceKey.value,
    onRefresh: async () => {
      // 日程视图的滑动状态在子组件内部,外部只能命令它收起。
      scheduleViewRef.value?.closeSwipe();
      // refreshList 用返回值而非异常表达失败,且失败已由 loadFailed 的顶部横幅呈现,
      // 这里不再转成 reject,避免和横幅重复提示。
      await refreshList(false, true);
    },
  });
  /* 从后台切回来时补一次数据,走同一条静默路径。提示条由顶栏统一负责,页面不必接线。 */
  useForegroundRefresh({
    refresh: () => refreshList(false, true),
    canRefresh: () =>
      !todoSelectionMode.value && !resourceSelectionMode.value && !pageLoading.value && !todoBatchMutating.value,
  });
  const isInboxGloballyEmpty = computed(() =>
    inbox.filterType === 'todo' ? todo.pendingTotal === 0 : inbox.pendingTotal === 0,
  );
  const currentTypeLabel = computed(() =>
    inbox.filterType === 'all' ? t('inbox.all') : t(`inbox.${inbox.filterType}`),
  );
  // 议程只列有日期的任务，statusTotals 统计同一筛选范围下的全部任务。
  const emptyAgenda = computed(() => {
    if (inbox.filterType !== 'todo' || todoView.value !== 'agenda') return null;
    if (todo.statusTotals.pending > 0) return 'schedule';
    return (todo.overview.allTotal ?? todo.pendingTotal) > 0 ? 'filtered' : null;
  });
  const emptyFilteredTodos = computed(() => {
    const query = todo.appliedQuery;
    return inbox.filterType === 'todo' && todoViewUsesStatusFilter(todoView.value) && !!query &&
      !!(query.keyword?.trim() || query.tagIds?.length || (query.priority != null && query.priority !== ''));
  });
  const emptyStateTitle = computed(() => {
    if (emptyFilteredTodos.value) return t('todoWorkspace.noResults');
    if (inbox.filterType === 'todo') {
      if (todo.filters.scope === 'attention') return t('todoWorkspace.attentionEmptyTitle');
      if (emptyAgenda.value === 'filtered') return t('todoWorkspace.agendaFiltered');
      if (todoView.value === 'agenda') return t('todoWorkspace.agendaEmpty');
      return todo.status === 'completed' ? t('inbox.todoCompletedEmptyTitle') : t('inbox.todoEmptyTitle');
    }
    if (isInboxGloballyEmpty.value) return t('inbox.emptyTitle');
    if (inbox.filterType === 'all') return t('inbox.filterEmptyTitle');
    return t('inbox.typeEmptyTitle', { type: currentTypeLabel.value });
  });
  const emptyStateDesc = computed(() => {
    if (emptyFilteredTodos.value) return t('todoWorkspace.noResultsHint');
    if (inbox.filterType === 'todo') {
      if (todo.filters.scope === 'attention') return t('todoWorkspace.attentionEmptyHint');
      if (emptyAgenda.value === 'filtered') return t('todoWorkspace.agendaFilteredHint');
      if (todoView.value === 'agenda') return t('todoWorkspace.agendaHint');
      return isMobileTodoPrimary.value ? t('inbox.todoPrimaryEmptyDesc') : t('inbox.todoEmptyDesc');
    }
    if (isInboxGloballyEmpty.value) return t('inbox.emptyDesc');
    if (inbox.filterType === 'all') {
      return t('inbox.filterEmptyDesc', {
        count: inbox.pendingTotal,
      });
    }
    return t('inbox.typeEmptyDesc', {
      type: currentTypeLabel.value,
      count: inbox.pendingTotal,
    });
  });
  const emptyStateAction = computed(() => {
    if (emptyFilteredTodos.value) return t('todoWorkspace.clearConditions');
    if (inbox.filterType === 'todo' && todo.filters.scope === 'attention') return t('todoWorkspace.viewAll');
    if (emptyAgenda.value === 'schedule') return t('todoWorkspace.scheduleExisting');
    if (emptyAgenda.value === 'filtered') return t('todoWorkspace.viewAll');
    if (inbox.filterType === 'all') return t('inbox.collectFirst');
    if (inbox.filterType === 'todo') return t('inbox.createTodo');
    return t('inbox.collectType', { type: currentTypeLabel.value });
  });

  const filterOptions = computed<Array<{ key: 'all' | InboxItemType['resourceType']; label: string; badge?: number }>>(
    () => {
      const visibleBadge = (count: number) => (count > 0 ? count : undefined);
      return [
        {
          key: 'all',
          label: t('inbox.all'),
          badge: visibleBadge(inbox.pendingTotal),
        },
        { key: 'bookmark', label: t('inbox.bookmark'), badge: visibleBadge(inbox.typeTotals.bookmark) },
        { key: 'note', label: t('inbox.note'), badge: visibleBadge(inbox.typeTotals.note) },
        { key: 'file', label: t('inbox.file'), badge: visibleBadge(inbox.typeTotals.file) },
      ];
    },
  );
  const sortOptions = computed(() =>
    inbox.filterType === 'todo'
      ? [
          { label: t('inbox.todoSmartSort'), value: 'smart' },
          { label: t('inbox.todoActionSort'), value: 'action' },
          { label: t('inbox.todoPrioritySort'), value: 'priority' },
          { label: t('inbox.newest'), value: 'newest' },
        ]
      : [
          { label: t('inbox.newest'), value: 'newest' },
          { label: t('inbox.oldest'), value: 'oldest' },
        ],
  );
  const showTodoSort = computed(() => todoView.value === 'list' && todo.status !== 'completed');
  function applyDefaultTodoSort() {
    const validSorts: TodoSort[] = ['smart', 'action', 'priority', 'newest'];
    if (!validSorts.includes(todo.sort)) todo.sort = 'smart';
  }
  // 桌面与移动端共用的待办状态切换页签(未完成/已完成/全部)。
  const todoStatusTabOptions = computed<Array<{ key: TodoFilterStatus; label: string; badge?: number }>>(() => [
    {
      key: 'pending',
      label: t('inbox.todoPending'),
      badge: !todo.appliedQuery || todo.overview.allTotal === undefined ? undefined : todo.statusTotals.pending,
    },
    {
      key: 'completed',
      label: t('inbox.todoCompleted'),
      badge: !todo.appliedQuery || todo.overview.allTotal === undefined ? undefined : todo.statusTotals.completed,
    },
    {
      key: 'all',
      label: t('inbox.all'),
      badge: !todo.appliedQuery || todo.overview.allTotal === undefined ? undefined : todo.statusTotals.all,
    },
  ]);
  const viewIcons: Record<string, string> = {
    list: icon.common.batchSelect,
    agenda: icon.todoWorkspace.clock,
    calendar: icon.todoWorkspace.calendar,
    matrix: icon.infrastructure.overview,
  };
  const todoViewOptions = computed(() => [
    { key: 'list', label: t('inbox.todoViewList') },
    { key: 'agenda', label: t('inbox.todoViewAgenda') },
    { key: 'calendar', label: t('inbox.todoViewCalendar') },
    { key: 'matrix', label: t('inbox.todoViewMatrix') },
  ]);
  const actionItems = computed(() => {
    if (inbox.filterType === 'todo') {
      return todo.items.map((item) => ({ actionType: 'todo' as const, key: `todo:${item.id}`, item }));
    }
    const resources = inbox.items.map((item) => ({
      actionType: 'resource' as const,
      key: inbox.resourceKey(item),
      item,
    }));
    // 资源中心的“全部”只展示资源；待办拥有独立的列表 / 议程 / 日历 / 四象限工作区。
    return resources;
  });
  const hasPageResult = computed(() => actionItems.value.length > 0 || (isTodoFocused.value && !!todo.appliedQuery));

  const resourceRangeSelection = useRangeSelection({
    active: () => inbox.filterType !== 'todo' && (!usesExplicitResourceSelection.value || resourceSelectionMode.value),
    mobile: () => bookmark.isMobile,
    blocked: () => hasPendingOperation.value || pageLoading.value,
    groups: () => [
      {
        id: 'default',
        keys: actionItems.value.flatMap((action) =>
          action.actionType === 'resource' ? [inbox.resourceKey(action.item)] : [],
        ),
      },
    ],
    scope: () => JSON.stringify([inbox.filterType, router.currentRoute.value.fullPath]),
    ...arrayRangeOptions(
      () => inbox.selectedKeys,
      (keys) => (inbox.selectedKeys = keys),
    ),
  });

  watch(
    () => todoCalendarOwnerKey(user),
    async () => {
      const id = todoCalendarOwnerKey(user);
      calendarRange = undefined;
      todoPreviewVisible.value = false;
      run.reset();
      previewTodoId.value = '';
      previewTodoSeed.value = null;
      todoView.value = normalizeTodoView(user.preferences.todoView);
      resourceInspectorOpen.value = false;
      inspectedInboxKey.value = '';
      inboxAiResource.value = null;
      inbox.resetForOwner(id || 'visitor');
      todo.resetForOwner(id || 'visitor');
      savedTodoRange = null;
      ensuredCalendarRanges.clear();
      collapsedGroups.value = {};
      seriesDrawerOpen.value = false;
      activeSeries.value = null;
      recentCompleted.value = [];
      recentOpen.value = false;
      overviewOverride.value = null;
      dayOverviewOpen.value = false;
      dayOrigin.value = null;
      workspaceTags.value = [];
      selectedTodoIds.value = [];
      organizationOpen.value = false;
      organizationSaving.value = false;
      clearTodoListDrag();
      editingFromPreview.value = false;
      todoEditorVisible.value = false;
      resourceSelectionMode.value = false;
      syncRequestedMobileMode();
      if (isTodoFocused.value) applyDefaultTodoSort();
      await refreshList();
    },
  );

  watch(
    () => bookmark.refreshTagKey,
    () => {
      if (isTodoFocused.value) void refreshList(false, true);
    },
  );
  onMounted(async () => {
    window.addEventListener('resize', updateViewportHeight);
    inbox.resetForOwner(todoCalendarOwnerKey(user));
    todo.resetForOwner(todoCalendarOwnerKey(user));
    resourceSelectionMode.value = false;
    if (bookmark.isMobile) syncRequestedMobileMode();
    else inbox.filterType = resolveCurrentResourceFilter();
    if (isTodoFocused.value) applyDefaultTodoSort();
    const requestedTodoId = String(route.query.todoId || '');
    if (isTodoFocused.value && todoReturn) {
      inbox.keyword = todoReturn.keyword;
      todo.status = todoReturn.status;
      todo.sort = todoReturn.sort;
      todo.filters = todoReturn.filters;
    } else if (isTodoFocused.value) todo.status = requestedTodoId ? 'all' : 'pending';
    if (createOrigin.value) {
      router.options.history.replace(route.fullPath, { todoCreateOrigin: null });
      savedTodoRange = createOrigin.value.range;
      dayOrigin.value = createOrigin.value.dayOrigin;
    } else if (requestedTodoScope.value) {
      await applyTodoListEntry(requestedTodoScope.value);
    } else if (fromTodoSearch) {
      // 查找结果包含已完成待办，不能继承上次打开的清单、日期或状态限制。
      inbox.keyword = String(route.query.todoSearch).trim();
      todo.focusList('all', 'all', inbox.keyword);
      const query = { ...route.query };
      delete query.todoSearch;
      await router.replace({ query, hash: route.hash });
    }
    if (inboxDisposed) return;
    await refreshList(false, false, false, true);
    if (inboxDisposed) return;
    if (createOrigin.value) {
      await nextTick();
      if (scrollContainer.value) scrollContainer.value.scrollTop = createOrigin.value.scrollTop;
      createOrigin.value = undefined;
    } else await openRequestedTodo(requestedTodoId, { listReady: true });
    if (inboxDisposed) return;
    if (scrollContainer.value) {
      resizeObserver = new ResizeObserver(([entry]) => {
        if (entry && scrollContainer.value)
          scrollContainer.value.style.setProperty('--todo-viewport-height', entry.contentRect.height + 'px');
        updateScrollFade();
      });
      resizeObserver.observe(scrollContainer.value);
    }
    scheduleTodoMidnightRefresh();
  });
  onBeforeUnmount(() => {
    inboxDisposed = true;
    run.reset();
    pageRefreshGeneration++;
    window.removeEventListener('resize', updateViewportHeight);
    resizeObserver?.disconnect();
    window.clearTimeout(todoMidnightTimer);
  });

  watch(
    () => [inbox.items.length, todo.items.length, inbox.loading, todo.loading],
    () => {
      syncTodoGroups();
      void nextTick(updateScrollFade);
    },
  );
  watch(
    () => inbox.items.map((item) => inbox.resourceKey(item)).join('|'),
    (resourceKeyList) => {
      const keys = new Set(resourceKeyList ? resourceKeyList.split('|') : []);
      const aiKey = inboxAiResource.value ? inbox.resourceKey(inboxAiResource.value) : '';
      if (aiKey && !keys.has(aiKey)) inboxAiResource.value = null;
      if (inspectedInboxKey.value && !keys.has(inspectedInboxKey.value)) {
        inspectedInboxKey.value = '';
        resourceInspectorOpen.value = false;
      }
    },
  );
  watch(
    () => todo.items,
    () => syncTodoGroups(),
  );
  watch(
    () => user.preferences.todoView,
    (view) => {
      const preferredView = normalizeTodoView(view);
      if (todoView.value !== preferredView) todoView.value = preferredView;
    },
  );
  watch(todoView, (view, previous) => {
    dayOverviewOpen.value = false;
    const temporaryListView = entryViewChange;
    entryViewChange = false;
    scopeDrawerOpen.value = false;
    const unscoped = view === 'calendar' || view === 'matrix';
    const wasUnscoped = previous === 'calendar' || previous === 'matrix';
    if (unscoped && !wasUnscoped) {
      savedTodoRange = { scope: todo.filters.scope, listId: todo.filters.listId };
      todo.filters.scope = 'all';
      delete todo.filters.listId;
    } else if (!unscoped && wasUnscoped && savedTodoRange) {
      todo.filters.scope = savedTodoRange.scope || 'all';
      if (savedTodoRange.listId === undefined) delete todo.filters.listId;
      else todo.filters.listId = savedTodoRange.listId;
      savedTodoRange = null;
    }
    openSwipeTodoId.value = '';
    // 所有视图共用一次刷新；日历会等子组件报告可见范围。
    todo.seriesPresentation = view === 'list';
    if (view !== 'list') todo.filters.presentation = view;
    else delete todo.filters.presentation;
    if (view !== 'calendar') {
      delete todo.filters.rangeStart;
      delete todo.filters.rangeEnd;
    }
    void refreshList(false, true);
    void nextTick(() => {
      if (!scrollContainer.value) return;
      scrollContainer.value.scrollTop = 0;
      updateScrollFade();
    });
    if (view !== 'list' && todoSelectionMode.value) {
      todoSelectionMode.value = false;
      selectedTodoIds.value = [];
      todoBatchActionsOpen.value = false;
    }
    if (temporaryListView || user.preferences.todoView === view) return;
    updatePreference({ todoView: view }).catch(() => {
      message.warning(t('settings.saveFailed'));
    });
  });

  async function applyTodoListEntry(scope: 'all' | 'attention') {
    inbox.filterType = 'todo';
    inbox.keyword = '';
    dayOrigin.value = null;
    todo.focusList(scope, 'pending');
    savedTodoRange = null;
    collapsedGroups.value = {};
    selectedTodoIds.value = [];
    todoSelectionMode.value = false;
    seriesDrawerOpen.value = false;
    scopeDrawerOpen.value = false;
    const viewChanged = todoView.value !== 'list';
    entryViewChange = viewChanged;
    todoView.value = 'list';
    const query = { ...route.query };
    delete query.attention;
    delete query.todoEntry;
    await router.replace({ query, hash: route.hash });
    return viewChanged;
  }

  watch(requestedTodoScope, async (scope) => {
    if (!scope) return;
    // 切换视图时由视图监听器刷新，同视图再次点击才需要主动刷新。
    const viewChanged = await applyTodoListEntry(scope);
    if (!viewChanged) await refreshList(true, true);
  });

  /**
   * 定位并打开指定待办。
   *
   * 从全局搜索点待办结果时组件通常已经挂载，只有路由 query 变化，
   * 因此不能只在 onMounted 里处理，否则地址变了却要刷新才弹出详情。
   */
  async function openRequestedTodo(todoId: string, options: { listReady?: boolean } = {}) {
    if (!todoId) return;
    const path = route.fullPath;
    let requestedTodo = todo.items.find((item) => item.id === todoId);
    if (!requestedTodo && !options.listReady) {
      // 目标可能是已完成待办，默认的「未完成」筛选会让它落在列表之外
      if (isMobileTodoPrimary.value || inbox.filterType === 'todo') todo.status = 'all';
      await refreshList();
      requestedTodo = todo.items.find((item) => item.id === todoId);
    }
    if (!requestedTodo) {
      const res = await getTodoWorkspace({ ids: [todoId], status: 'all' });
      if (route.fullPath !== path) return;
      requestedTodo = res.status === 200 ? res.data.items?.find((item) => item.id === todoId) : null;
      if (!requestedTodo) {
        if (res.status !== 200 && !isResourceAccessFailure(res.status)) return;
        if (reportResourceLogin('inbox', path) || !route.query.focusRef) return;
        message.warning(t('inbox.returnTodoUnavailable'));
      }
    }
    if (route.fullPath !== path) return;
    const requestedFocusRef = String(route.query.focusRef || '');
    const query = { ...route.query };
    delete query.todoId;
    delete query.focusRef;
    const returning = readTodoReturn();
    if (returning && requestedTodo) {
      // 保留详情条目直到关闭抽屉，允许前进到资料后再返回同一条引用。
      if (returning.mobile && bookmark.isMobile) router.options.history.replace(path, RESERVED_MOBILE_OVERLAY);
      openTodoPreview(requestedTodo, requestedFocusRef);
      return;
    }
    if (await router.replace({ query, hash: route.hash, state: { todoReturn: null } })) return;
    if (requestedTodo) openTodoPreview(requestedTodo, requestedFocusRef);
    else if (returning?.mobile) router.back();
  }

  watch(
    () => (embedded.value ? route.query.resourceType : route.query.tab),
    async (requestedFilter, previousFilter) => {
      if (requestedFilter === previousFilter) return;
      if (requestedTodoScope.value) return;
      const nextFilter = embedded.value
        ? resolveResourceFilter(requestedFilter)
        : resolveRequestedFilter(requestedFilter);
      if (inbox.filterType === nextFilter) return;
      inbox.filterType = nextFilter;
      inbox.keyword = '';
      todo.keyword = '';
      // 带 todoId 进来时要能定位已完成待办，不能强制回到「未完成」
      if (nextFilter === 'todo') {
        todo.status = route.query.todoId ? 'all' : 'pending';
        applyDefaultTodoSort();
      } else {
        inbox.sort = 'newest';
        resourceSelectionMode.value = false;
        inbox.selectedKeys = [];
      }
      await refreshList(true);
    },
  );

  // 声明在 tab watch 之后：先完成视图切换，再定位并打开目标待办
  watch(
    () => route.query.todoId,
    (value) => {
      void openRequestedTodo(String(value || ''));
    },
  );

  function syncRequestedMobileMode() {
    if (!bookmark.isMobile) return;
    inbox.filterType = resolveCurrentResourceFilter();
    if (inbox.filterType === 'todo') {
      if (!route.query.todoId) todo.status = 'pending';
    } else {
      inbox.sort = 'newest';
    }
  }

  function openCapture() {
    if (blockGuestWrite('inbox-capture', t('inbox.guestPrompt'))) return;
    recordOperation(OPERATION_LOG_MAP.inbox.openCapture);
    inbox.openQuickCapture(inbox.filterType === 'all' ? 'bookmark' : inbox.filterType);
  }

  async function changeInboxScope(filter: 'all' | InboxItemType['resourceType']) {
    if (inbox.filterType === filter) return;
    inbox.filterType = filter;
    await changeFilter();
  }

  async function changeInboxSort(sort: string) {
    if (sort !== 'newest' && sort !== 'oldest') return;
    if (inbox.sort === sort) return;
    inbox.sort = sort;
    await search();
  }

  function inspectInboxResource(item: InboxItemType) {
    inspectedInboxKey.value = inbox.resourceKey(item);
    inboxAiResource.value = null;
  }

  function openInboxResourceAi(item: InboxItemType) {
    if (item.resourceType === 'file' && !isAiDocumentFileNameSupported(item.title)) {
      message.warning(t('cloudSpace.aiUnsupportedFilesSkipped', { count: 1 }));
      return;
    }
    inspectedInboxKey.value = inbox.resourceKey(item);
    inboxAiResource.value = item;
  }

  function handleInboxItemOpen(item: InboxItemType) {
    if (hasPendingOperation.value || resourceSelectionMode.value) return;
    inspectInboxResource(item);
    if (!bookmark.isDesktop) resourceInspectorOpen.value = true;
  }

  function setMobileInboxKeyword(value: string) {
    inbox.keyword = value;
  }

  watch(
    () => bookmark.isDesktop,
    () => {
      resourceInspectorOpen.value = false;
    },
  );

  function enterResourceSelection() {
    if (!usesExplicitResourceSelection.value) return;
    openSwipeResourceKey.value = '';
    resourceSelectionMode.value = true;
    inbox.selectedKeys = [];
  }

  function leaveResourceSelection() {
    openSwipeResourceKey.value = '';
    resourceSelectionMode.value = false;
    inbox.selectedKeys = [];
  }

  function toggleResourceSelectionMode() {
    if (!usesExplicitResourceSelection.value) return;
    if (resourceSelectionMode.value) leaveResourceSelection();
    else enterResourceSelection();
  }

  async function toggleMobileResourceSort() {
    if (!isMobileResourceInbox.value) return;
    inbox.sort = inbox.sort === 'newest' ? 'oldest' : 'newest';
    await refreshList(true);
  }

  async function cycleMobileResourceFilter() {
    if (!isMobileResourceInbox.value) return;
    const filters = ['all', 'bookmark', 'note', 'file'];
    const currentIndex = Math.max(0, filters.indexOf(inbox.filterType));
    inbox.filterType = filters[(currentIndex + 1) % filters.length] as any;
    await changeFilter();
  }

  useMobileTopBar(['inbox'], {
    // 待整理分区自画顶栏（返回 + 搜索 + 创建），待办分区仍用共享顶栏
    ownTopBar: () => isMobileResourceInbox.value,
    onBack: () => {
      if (resourceSelectionMode.value) leaveResourceSelection();
      else if (todoSelectionMode.value) toggleTodoSelectionMode();
      else leaveResourceInbox();
    },
    canGoBack: () => isMobileResourceInbox.value || todoSelectionMode.value,
    onTitleClick: resetTodoView,
    searchSourceType: 'todo',
    onAuxiliaryAction: () => {
      if (todoSelectionMode.value) toggleTodoSelectionMode();
      else todoPageActionsOpen.value = true;
    },
    auxiliaryActionLabel: () => t(todoSelectionMode.value ? 'common.exitBatch' : 'common.more'),
    auxiliaryActionIcon: () => (todoSelectionMode.value ? icon.common.close : icon.common.more),
  });
  /**
   * 待整理顶栏的返回：回到来源页。
   *
   * 进入资源中心的路径很多（全局搜索的「查看全部」、我的 → 资源中心、今日 → 待整理摘要），
   * 固定目标必然在某些路径下把人送错地方；没有历史时兜底到资料区，
   * 因为资源中心本质是资料的统一视图。
   */
  function leaveResourceInbox() {
    if (window.history.length > 1) {
      router.back();
      return;
    }
    void router.push(getMobileResourceEntryPath());
  }

  function handleEmptyStateAction() {
    if (emptyFilteredTodos.value) {
      inbox.keyword = '';
      todo.filters.tagIds = [];
      delete todo.filters.priority;
      void refreshList(true);
      return;
    }
    if (inbox.filterType === 'todo' && (todo.filters.scope === 'attention' || emptyAgenda.value === 'filtered')) {
      void resetTodoView();
      return;
    }
    if (emptyAgenda.value === 'schedule') {
      todo.status = 'pending';
      entryViewChange = true;
      todoView.value = 'list';
      return;
    }
    if (isMobileTodoPrimary.value || inbox.filterType === 'todo') openTodoEditor();
    else openCapture();
  }
  async function changeFilter() {
    if (inbox.filterType === 'todo') applyDefaultTodoSort();
    else inbox.sort = 'newest';
    const query = { ...route.query };
    if (embedded.value) {
      delete query.tab;
      query.resourceType = inbox.filterType === 'all' ? undefined : inbox.filterType;
    } else {
      query.tab = isMobileResourceInbox.value
        ? inbox.filterType
        : inbox.filterType === 'all'
          ? undefined
          : inbox.filterType;
    }
    router.replace({ query });
    await refreshList(true);
  }
  async function changeTodoStatus() {
    await refreshList(true);
  }
  function onTodoSearchInput(value: string) {
    if (!value && todo.keyword) void search();
  }
  async function search() {
    await refreshList(true);
  }
  // silent: 已有列表的下拉刷新保留内容，也不重置滚动位置。
  async function refreshList(resetScroll = false, silent = false, rangeOnly = false, entry = false) {
    const generation = ++pageRefreshGeneration;
    preparingTodoQuery = inbox.filterType === 'todo';
    // 在等待标签或日历范围前卸下旧视图数据。同一视图内刷新仍保留原结果。
    const switchingView =
      preparingTodoQuery &&
      !!todo.appliedQuery &&
      todo.appliedQuery.presentation !== (todoView.value === 'list' ? 'series' : todoView.value);
    if (switchingView) {
      todo.clearWorkspaceResult();
      recentCompleted.value = [];
    }
    // 页面还需准备标签与最近完成记录，Store 的 loading 只覆盖主列表请求。
    todoPageLoading.value =
      inbox.filterType === 'todo' &&
      !todo.appliedQuery &&
      !todo.items.length &&
      !todo.groups.length &&
      !recentCompleted.value.length;
    try {
      todo.keyword = inbox.keyword;
      let refreshed = false;
      let inboxCountsReady = false;
      if (inbox.filterType === 'todo') {
        if (isUnscopedTodoView.value) {
          if (
            !savedTodoRange &&
            (todo.filters.listId !== undefined || (todo.filters.scope && todo.filters.scope !== 'all'))
          ) {
            savedTodoRange = { scope: todo.filters.scope, listId: todo.filters.listId };
          }
          todo.filters.scope = 'all';
          delete todo.filters.listId;
        }
        // 从四象限或历史记录返回时，需关注也只包含未完成的待办。
        if (todo.filters.scope === 'attention') todo.status = 'pending';
        if (resetScroll) {
          selectedTodoIds.value = [];
          seriesDrawerOpen.value = false;
        }
        todo.workspaceEnabled = true;
        todo.seriesPresentation = todoView.value === 'list';
        if (todoView.value !== 'list') todo.filters.presentation = todoView.value;
        else delete todo.filters.presentation;
        const owner = todoCalendarOwnerKey(user);
        if (todo.refreshing || todo.loadingMore) todo.cancelWorkspaceRequest();
        if (todoView.value === 'calendar') {
          await nextTick();
          if (generation !== pageRefreshGeneration || owner !== todoCalendarOwnerKey(user)) return false;
          if (calendarRange) {
            todo.filters.rangeStart = calendarRange.startDate;
            todo.filters.rangeEnd = calendarRange.endDate;
            await ensureCalendarRange(calendarRange);
            if (generation !== pageRefreshGeneration || owner !== todoCalendarOwnerKey(user)) return false;
          }
        }
        const freshTags = rangeOnly || (switchingView && silent && !entry && !todo.filters.tagIds?.length)
          ? workspaceTags.value
          : await fetchSelectableTags(entry ? resourceEntryKey(user) : undefined).catch(() => workspaceTags.value);
        if (generation !== pageRefreshGeneration || owner !== todoCalendarOwnerKey(user)) return false;
        workspaceTags.value = freshTags;
        todo.filters.tagIds = (todo.filters.tagIds || []).filter((id) => freshTags.some((tag) => tag.id === id));
        preparingTodoQuery = false;
        // 从概览筛选的议程只含未完成任务，普通议程仍包含折叠的完成历史。
        if (todoView.value === 'agenda' && dayOrigin.value) todo.filters.status = 'pending';
        else delete todo.filters.status;
        refreshed = await todo.refreshList({
          silent,
          status: todo.workspaceQuery.status,
          preserveStatus: !todoViewUsesStatusFilter(todoView.value),
        });
        if (generation !== pageRefreshGeneration || owner !== todoCalendarOwnerKey(user)) return false;
        // 只有列表还需要等最近完成记录，其他视图不依赖收件箱计数。
        if (todoView.value !== 'list') todoPageLoading.value = false;
        if (!rangeOnly) inboxCountsReady = await inbox.refreshCount();
      } else if (inbox.filterType === 'all') {
        const inboxRefreshed = await inbox.refreshList({ silent });
        refreshed = inboxRefreshed;
        inboxCountsReady = inboxRefreshed || (await inbox.refreshCount());
      } else {
        const inboxRefreshed = await inbox.refreshList({ silent });
        refreshed = inboxRefreshed;
        inboxCountsReady = inboxRefreshed || (await inbox.refreshCount());
      }
      if (generation !== pageRefreshGeneration) return false;
      if (inboxCountsReady) todo.pendingTotal = inbox.todoPendingTotal;
      if (
        refreshed &&
        inbox.filterType === 'todo' &&
        todoView.value === 'list' &&
        todo.workspaceEnabled &&
        todo.status === 'pending' &&
        todo.sort === 'smart' &&
        (todo.filters.scope || 'all') === 'all' &&
        todo.filters.listId === undefined &&
        !todo.filters.tagIds?.length &&
        !todo.keyword &&
        (todo.filters.priority === undefined || todo.filters.priority === '')
      ) {
        const requestGeneration = todo.requestId;
        const recent = await getTodoWorkspace({ status: 'completed', limit: 5 }).catch(() => null);
        if (generation !== pageRefreshGeneration) return false;
        if (requestGeneration === todo.requestId)
          recentCompleted.value = recent?.status === 200 ? recent.data.items : [];
      } else recentCompleted.value = [];
      await nextTick();
      if (resetScroll && scrollContainer.value) scrollContainer.value.scrollTop = 0;
      updateScrollFade();
      return refreshed;
    } finally {
      if (generation === pageRefreshGeneration) {
        preparingTodoQuery = false;
        todoPageLoading.value = false;
      }
    }
  }

  function changeCalendarRange(range: { startDate: string; endDate: string }) {
    if (todoView.value !== 'calendar') return;
    const previous = calendarRange;
    calendarRange = range;
    // 首次挂载和视图切换由页面刷新；只有已展示的日历翻月才需要额外请求。
    if (previous && previous.startDate !== range.startDate && todo.filters.rangeStart) {
      void refreshList(false, true, true);
    }
  }
  function ensureCalendarRange(range: { startDate: string; endDate: string }) {
    if (!canEnsureTodoCalendarRange(user)) return;
    const owner = todoCalendarOwnerKey(user);
    const key = `${owner}:${range.startDate}:${range.endDate}`;
    // 快速翻回同一个月时，也要等该范围的重复任务补齐后再查工作区。
    const existing = ensuredCalendarRanges.get(key);
    if (existing) return existing;
    const pending = ensureTodoCalendarRangeV2(range.endDate)
      .then((response) => {
        if (response?.status !== 200) throw new Error('calendar range failed');
      })
      .catch((error) => {
        if (ensuredCalendarRanges.get(key) !== pending) return;
        ensuredCalendarRanges.delete(key);
        if (
          todoView.value === 'calendar' &&
          calendarRange?.startDate === range.startDate &&
          !isCalendarPermissionError(error)
        )
          message.warning(t('inbox.todoCalendarRangeFailed'));
      });
    ensuredCalendarRanges.set(key, pending);
    return pending;
  }
  function syncTodoGroups() {
    if (!todo.seriesPresentation)
      selectedTodoIds.value = selectedTodoIds.value.filter((id) => todo.items.some((item) => item.id === id));
  }

  function scheduleTodoMidnightRefresh() {
    window.clearTimeout(todoMidnightTimer);
    const now = new Date();
    const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 100);
    todoMidnightTimer = window.setTimeout(() => {
      if (todo.seriesPresentation) void todo.refreshList({ silent: true });
      else syncTodoGroups();
      scheduleTodoMidnightRefresh();
    }, nextDay.getTime() - now.getTime());
  }
  async function updateTodoPriority(item: TodoItemType, priority: TodoPriority) {
    if (item.priority === priority || user.adminContext?.mode === 'readonly') return;
    const payload = [{ id: item.id, dueAt: item.dueAt || null, priority }];
    const result = await todo.reorder(payload);
    if (result === false) message.error(t('inbox.todoReorderFailed'));
  }
  function toggleTodoSelected(id: string, selected: boolean) {
    if (selected) {
      const item = selectedTodoItems.value.find((item) => item.id === id);
      if (item) todo.selectedSeriesItems[id] = item;
    } else delete todo.selectedSeriesItems[id];
    selectedTodoIds.value = selected
      ? [...new Set([...selectedTodoIds.value, id])]
      : selectedTodoIds.value.filter((value) => value !== id);
  }
  function toggleTodoSelectionMode() {
    openSwipeTodoId.value = '';
    todoBatchActionsOpen.value = false;
    todoSelectionMode.value = !todoSelectionMode.value;
    if (!todoSelectionMode.value) {
      selectedTodoIds.value = [];
      todo.selectedSeriesItems = {};
    }
  }
  function clearTodoSelection() {
    selectedTodoIds.value = [];
    todo.selectedSeriesItems = {};
  }
  function toggleSelectAllTodos(selected: boolean) {
    for (const item of todo.items) toggleTodoSelected(item.id, selected);
  }
  function handleTodoMobileBatchAction(action: MobilePageActionItem) {
    if (action.key === 'list' || action.key === 'tags') {
      todoBatchActionsOpen.value = false;
      openOrganization(
        selectedTodoItems.value.filter((item) => selectedTodoIds.value.includes(item.id)),
        action.key,
      );
      return;
    }
    if (action.key === 'complete') {
      void completeSelectedTodos();
      return;
    }
    if (action.key === 'clear') {
      clearTodoSelection();
      return;
    }
    if (action.key === 'delete') confirmDeleteSelectedTodos();
  }
  async function completeSelectedTodos() {
    const ids = [...selectedTodoIds.value];
    if (!ids.length || todoBatchMutating.value) return;
    todoBatchMutating.value = true;
    try {
      const result = await todo.batchComplete(ids);
      if (result === true) {
        selectedTodoIds.value = [];
        showTodoUndo('complete', ids);
      } else if (result !== 'preview') message.error(t('inbox.todoSaveFailed'));
    } finally {
      todoBatchMutating.value = false;
    }
  }
  function confirmDeleteSelectedTodos() {
    const ids = [...selectedTodoIds.value];
    if (!ids.length || todoBatchMutating.value) return;
    Alert.alert({
      title: t('inbox.deleteTodo'),
      content: t('inbox.deleteTodoBatchConfirm', { count: ids.length }),
      okText: t('common.delete'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => deleteSelectedTodos(ids),
    });
  }
  async function deleteSelectedTodos(ids: string[]) {
    todoBatchMutating.value = true;
    try {
      const result = await todo.batchDelete(ids);
      if (result === true) {
        selectedTodoIds.value = [];
        showTodoUndo('delete', ids);
      } else if (result !== 'preview') message.error(t('inbox.todoSaveFailed'));
    } finally {
      todoBatchMutating.value = false;
    }
  }
  function showTodoUndo(kind: 'complete' | 'delete', ids: string[]) {
    const previous = !todoUndoing.value && todoUndo.value?.kind === kind ? todoUndo.value.ids : [];
    todoUndo.value = { kind, ids: [...new Set([...previous, ...ids])] };
  }
  function clearTodoUndo() {
    todoUndo.value = null;
  }
  async function undoTodoAction() {
    const action = todoUndo.value;
    if (!action || todoUndoing.value) return;
    todoUndoing.value = true;
    try {
      const succeeded =
        action.kind === 'delete' ? await todo.restoreMany(action.ids) : await todo.reopenMany(action.ids);
      if (succeeded === true) {
        message.success(t('inbox.todoUndoSuccess'));
        if (todoUndo.value === action) clearTodoUndo();
      } else if (succeeded !== 'preview') message.warning(t('inbox.todoUndoFailed'));
    } finally {
      todoUndoing.value = false;
    }
  }
  async function snoozeTodoItem(item: TodoItemType, preset: TodoSnoozePreset) {
    const result = await todo.snooze(item, todoSnoozeAt(preset));
    if (result === true) message.success(t('inbox.todoSnoozed'));
    else if (result !== 'preview') message.error(t('inbox.todoSnoozeFailed'));
  }
  function handleReminderPause(item: TodoItemType, action: TodoReminderPauseAction) {
    const owner = todoCalendarOwnerKey(user);
    if (hasPendingOperation.value || user.adminContext?.mode === 'readonly') return;
    if (blockGuestWrite('todo-update', t('inbox.guestPrompt'))) return;
    const apply = async () => {
      if (owner !== todoCalendarOwnerKey(user) || hasPendingOperation.value) return;
      updatingTodoId.value = item.id;
      try {
        const result = await todo.setReminderPause(item, action, generateUUID());
        if (owner !== todoCalendarOwnerKey(user)) return;
        if (result && result !== 'preview') {
          const sameTarget = (other: TodoItemType) => (other.seriesId || other.id) === (item.seriesId || item.id);
          if (previewTodoSeed.value && sameTarget(previewTodoSeed.value)) {
            const seed = previewTodoSeed.value;
            previewTodoSeed.value = { ...seed, ...result };
            if (!todo.items.some((current) => current.id === seed.id)) {
              const detail = await getTodoWorkspace({ ids: [seed.id], status: 'all' }).catch(() => null);
              if (owner !== todoCalendarOwnerKey(user)) return;
              if (previewTodoId.value === seed.id && detail?.status === 200 && detail.data.items[0]) {
                previewTodoSeed.value = detail.data.items[0];
              }
            }
          }
          if (activeSeries.value && sameTarget(activeSeries.value.representative)) {
            activeSeries.value.representative = { ...activeSeries.value.representative, ...result };
          }
          message.success(t(action === 'pause_week' ? 'inbox.todoReminderPaused' : 'inbox.todoReminderResumed'));
        } else if (result !== 'preview') message.error(t('inbox.todoReminderPauseFailed'));
      } catch {
        if (owner === todoCalendarOwnerKey(user)) message.error(t('inbox.todoReminderPauseFailed'));
      } finally {
        if (updatingTodoId.value === item.id) updatingTodoId.value = '';
      }
    };
    if (action === 'resume') {
      void apply();
      return;
    }
    Alert.alert({
      title: t('inbox.todoReminderPause'),
      content: t(item.seriesId ? 'inbox.todoSeriesReminderPauseConfirm' : 'inbox.todoReminderPauseConfirm'),
      okText: t('inbox.todoReminderPauseWeek'),
      cancelText: t('common.cancel'),
      onOk: apply,
    });
  }
  function updateScrollFade() {
    const element = scrollContainer.value;
    if (!element) {
      showTopFade.value = false;
      showBottomFade.value = false;
      return;
    }
    showTopFade.value = element.scrollTop > 3;
    showBottomFade.value = element.scrollTop + element.clientHeight < element.scrollHeight - 3;
  }
  function closeAllSwipe() {
    openSwipeTodoId.value = '';
    openSwipeResourceKey.value = '';
    scheduleViewRef.value?.closeSwipe();
  }
  function handleInboxScroll() {
    closeAllSwipe();
    updateScrollFade();
  }
  function beginTodoSwipe(id: string) {
    openSwipeResourceKey.value = '';
    openSwipeTodoId.value = id;
  }
  function updateTodoSwipe(id: string, open: boolean) {
    if (open) openSwipeTodoId.value = id;
    else if (openSwipeTodoId.value === id) openSwipeTodoId.value = '';
  }
  function beginResourceSwipe(item: InboxItemType) {
    openSwipeTodoId.value = '';
    openSwipeResourceKey.value = inbox.resourceKey(item);
  }
  function updateResourceSwipe(item: InboxItemType, open: boolean) {
    const key = inbox.resourceKey(item);
    if (open) openSwipeResourceKey.value = key;
    else if (openSwipeResourceKey.value === key) openSwipeResourceKey.value = '';
  }
  function toggleSelected(item: InboxItemType, selected: boolean) {
    const key = inbox.resourceKey(item);
    inbox.selectedKeys = selected
      ? Array.from(new Set([...inbox.selectedKeys, key]))
      : inbox.selectedKeys.filter((value) => value !== key);
  }
  function toggleSelectAll(selected: boolean) {
    inbox.selectedKeys = selected ? inbox.items.map((item) => inbox.resourceKey(item)) : [];
  }
  function openResource(item: InboxItemType) {
    if (hasPendingOperation.value || resourceSelectionMode.value) return;
    if (resourceInspectorOpen.value) {
      const snapshot = { ...item };
      void closeCurrentMobileOverlayThen(
        () => {
          resourceInspectorOpen.value = false;
        },
        () => openResource(snapshot),
      );
      return;
    }
    recordOperation(OPERATION_LOG_MAP.inbox.openResource);
    const sourceQuery = embedded.value ? { from: route.fullPath } : {};
    if (item.resourceType === 'bookmark') {
      router.push({ path: `/manage/editBookmark/${item.resourceId}`, query: { organize: 'inbox', ...sourceQuery } });
    } else if (item.resourceType === 'note') {
      router.push({ path: `/noteLibrary/${item.resourceId}`, query: { organize: 'inbox', ...sourceQuery } });
    } else {
      router.push({
        path: '/cloudSpace',
        query: { fileId: item.resourceId, fileName: item.title, organize: 'inbox', ...sourceQuery },
      });
    }
  }
  async function completeResources(item?: InboxItemType) {
    if (hasPendingOperation.value || blockGuestWrite('inbox-complete', t('inbox.guestPrompt'))) return;
    const items = item ? [item] : [...selectedItems.value];
    if (!items.length) return;
    const owner = inbox.ownerId;
    if (item) {
      completingKey.value = inbox.resourceKey(item);
      openSwipeResourceKey.value = '';
    } else {
      batchCompleting.value = true;
    }
    try {
      const completed = await inbox.complete(items);
      if (owner !== inbox.ownerId) return;
      if (completed === null) return message.warning(t('inbox.completeRetry'));
      if (completed) {
        recordOperation(item
          ? OPERATION_LOG_MAP.inbox.completeOne
          : { ...OPERATION_LOG_MAP.inbox.completeBatch, operation: `批量整理完成【${completed}项】` });
      }
      const label = item ? 'inbox.completedSuccess' : 'inbox.completedCount';
      message.success(completed ? t(label, { count: completed }) : t('inbox.alreadyCompleted'));
      if (!item && usesExplicitResourceSelection.value) leaveResourceSelection();
      await nextTick(updateScrollFade);
    } finally {
      completingKey.value = '';
      batchCompleting.value = false;
    }
  }
  function confirmDelete(items: InboxItemType[], batchAction = false) {
    if (!items.length || hasPendingOperation.value || blockGuestWrite('inbox-delete', t('inbox.guestPrompt'))) return;
    openSwipeResourceKey.value = '';
    Alert.alert({
      title: t('inbox.deleteConfirmTitle'),
      content:
        items.length === 1
          ? t('inbox.deleteConfirmOne', { name: items[0].title || t('inbox.untitled') })
          : t('inbox.deleteConfirmBatch', { count: items.length }),
      okType: 'danger',
      okText: t('inbox.deleteConfirmOk'),
      cancelText: t('common.cancel'),
      onOk: () => deleteResources(items, batchAction),
    });
  }
  async function deleteResources(items: InboxItemType[], isBatch: boolean) {
    if (isBatch) batchDeleting.value = true;
    else deletingKey.value = inbox.resourceKey(items[0]);
    try {
      const res = await batchDeleteSearchResources(
        items.map((item) => ({ id: item.resourceId, type: item.resourceType })),
      );
      if (Number(res?.status) !== 200) {
        message.error(res?.msg || t('inbox.deleteFailed'));
        return;
      }
      const affected = Number(res?.data?.affectedItemCount || 0);
      if (!affected) {
        message.warning(res?.msg || t('inbox.deleteFailed'));
        return;
      }
      recordOperation({
        ...(isBatch ? OPERATION_LOG_MAP.inbox.deleteBatch : OPERATION_LOG_MAP.inbox.deleteOne),
        operation: isBatch
          ? `批量移入回收站【选中${items.length}项，删除${affected}项】`
          : `移入回收站【${items[0].title || '未命名资源'}】`,
      });
      clearGlobalSearchCache();
      message.success(t('inbox.deleteSuccess', { count: affected }));
      await refreshList();
      if (usesExplicitResourceSelection.value && isBatch) leaveResourceSelection();
    } catch {
      message.error(t('inbox.deleteFailed'));
    } finally {
      batchDeleting.value = false;
      deletingKey.value = '';
    }
  }
  const todoEditorSection = ref<TodoEditorSection>();
  const todoInitialValues = ref<TodoCreateInitialValues>({});
  function openTodoEditor(
    item: TodoItemType | null = null,
    section?: TodoEditorSection,
    defaults?: Pick<TodoCreateInitialValues, 'priority' | 'dueAt'>,
  ) {
    if (item?.status === 'completed' || user.adminContext?.mode === 'readonly') return;
    todoEditorSection.value = section;
    openSwipeTodoId.value = '';
    scheduleViewRef.value?.closeSwipe();
    const date = !item && !defaults && todoView.value === 'calendar' ? scheduleViewRef.value?.selectedDate : undefined;
    const initial = {
      listId: todo.filters.listId || null,
      tagIds: [...(todo.filters.tagIds || [])],
      ...(defaults?.priority !== undefined ? { priority: defaults.priority } : {}),
      dueAt: defaults?.dueAt ?? (date ? date + 'T23:59' : null),
    };
    if (bookmark.isMobile && !item) {
      // 仅本次返回使用，避免覆盖其他入口的默认视图和筛选。
      if (!props.embedded) {
        router.options.history.replace(route.fullPath, {
          todoCreateOrigin: JSON.parse(JSON.stringify(captureCreateOrigin())),
        });
      }
      void router.push({
        name: 'todoCreate',
        state: { todoInitialValues: initial, fromTodoWorkspace: !props.embedded },
      });
      return;
    }
    todoPreviewVisible.value = false;
    todoInitialValues.value = initial;
    editingTodo.value = item;
    todoEditorVisible.value = true;
  }
  const run = useTodoRun(todo, previewTodoId);
  const { preparing: preparingRun, progress: runProgress } = run;
  const canProcess = computed(
    () =>
      isTodoFocused.value &&
      todoView.value === 'list' &&
      todo.status === 'pending' &&
      !props.embedded &&
      !todoSelectionMode.value &&
      !hasPendingOperation.value &&
      !todoResultsStale.value &&
      !todo.loadFailed &&
      todo.groups.reduce((count, group) => count + group.nodeCount, 0) > 1,
  );
  async function startRun(groupKey?: string) {
    if (!canProcess.value) return;
    try {
      const first = await run.start(groupKey);
      if (first && canProcess.value && !todoPreviewVisible.value && !todoEditorVisible.value) {
        showPreview(first);
        run.prefetch();
      } else run.reset();
    } catch {
      message.error(t('todoWorkspace.loadFailed'));
    }
  }
  async function stepRun(direction: 1 | -1, completed = false) {
    if (!runProgress.value) {
      todoPreviewVisible.value = false;
      return;
    }
    const from = previewTodoId.value;
    try {
      const item = direction === 1 ? await run.next() : run.neighbor(-1);
      if (!todoPreviewVisible.value || previewTodoId.value !== from) return;
      if (item) {
        showPreview(item);
        run.prefetch();
      } else if (completed) todoPreviewVisible.value = false;
    } catch {
      if (!todoPreviewVisible.value || previewTodoId.value !== from) return;
      message.error(t('todoWorkspace.loadFailed'));
      if (completed) todoPreviewVisible.value = false;
    }
  }
  function openTodoPreview(item: TodoItemType, focusRef = '') {
    run.reset();
    showPreview(item, focusRef);
  }
  function showPreview(item: TodoItemType, focusRef = '') {
    openSwipeTodoId.value = '';
    scheduleViewRef.value?.closeSwipe();
    previewTodoId.value = item.id;
    previewTodoSeed.value = item;
    previewTodoFocusRef.value = focusRef;
    todoPreviewVisible.value = true;
  }
  function leaveEditorForResource(returnPath: string) {
    editingFromPreview.value = false;
    rememberTodoReturn(returnPath);
  }
  function finishTodoEdit() {
    if (!editingFromPreview.value || todoEditorVisible.value) return;
    // 编辑接替详情。等待抽屉退出后再清理定位和连续处理状态，避免移动端交接时卸载详情。
    editingFromPreview.value = false;
    clearTodoPreview();
  }
  function clearTodoPreview() {
    if (todoPreviewVisible.value || editingFromPreview.value) return;
    // 桌面端没有浮层历史占位，主动关掉详情后消费临时定位，刷新不再弹出。
    if (route.path === '/inbox' && readTodoReturn()?.mobile === false) {
      const query = { ...route.query };
      delete query.todoId;
      delete query.focusRef;
      void router.replace({ query, hash: route.hash, state: { todoReturn: null } });
    }
    run.reset();
    previewTodoId.value = '';
    previewTodoSeed.value = null;
    previewTodoFocusRef.value = '';
  }
  function closeTodoPreview(itemId: string) {
    if (previewTodoId.value === itemId) todoPreviewVisible.value = false;
  }
  async function toggleTodo(item: TodoItemType, completed: boolean) {
    if (hasPendingOperation.value || blockGuestWrite('todo-complete', t('inbox.guestPrompt'))) return;
    updatingTodoId.value = item.id;
    try {
      const result = await todo.setCompleted(item, completed);
      if (result === true) {
        if (!completed) recentCompleted.value = recentCompleted.value.filter((recent) => recent.id !== item.id);
        if (previewTodoId.value === item.id && completed) {
          if (todoPreviewVisible.value) await stepRun(1, true);
        } else if (previewTodoId.value === item.id) {
          previewTodoSeed.value = todo.items.find((current) => current.id === item.id) || {
            ...item,
            status: completed ? 'completed' : 'pending',
            completedAt: completed ? item.completedAt : null,
          };
          if (!todo.items.some((current) => current.id === item.id)) {
            const detail = await getTodoWorkspace({ ids: [item.id], status: 'all' }).catch(() => null);
            if (previewTodoId.value === item.id && detail?.status === 200 && detail.data.items[0]) {
              previewTodoSeed.value = detail.data.items[0];
            }
          }
        }
        await inbox.refreshCount();
        if (completed) {
          toggleTodoSelected(item.id, false);
          delete todo.selectedSeriesItems[item.id];
          showTodoUndo('complete', [item.id]);
        } else {
          if (todoUndo.value?.kind === 'complete' && todoUndo.value.ids.includes(item.id)) {
            const ids = todoUndo.value.ids.filter((id) => id !== item.id);
            todoUndo.value = ids.length ? { kind: 'complete', ids } : null;
          }
          message.success(t('inbox.todoReopenedSuccess'));
        }
      } else if (result !== 'preview') message.error(t('inbox.todoSaveFailed'));
    } finally {
      updatingTodoId.value = '';
    }
  }
  async function updateTodoChecklist(item: TodoItemType, checklist: TodoChecklistItem[]) {
    if (todo.checklistPending[item.id]) return;
    try {
      const result = await todo.updateChecklist(item, checklist);
      if (result === 'refresh') message.error(t('http.editRefreshRequired'));
      if (result === 'conflict') message.error(t('inbox.todoChecklistChanged'));
      if (result === false) message.error(t('inbox.todoSaveFailed'));
    } catch {
      message.error(t('inbox.todoSaveFailed'));
    }
  }
  function confirmDeleteSeriesOccurrence(item: TodoItemType) {
    if (hasPendingOperation.value || user.adminContext?.mode === 'readonly') return;
    Alert.alert({
      title: t('todoWorkspace.deleteOccurrence'),
      content: t('todoWorkspace.deleteOccurrenceConfirm', { title: item.title }),
      okText: t('common.delete'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => (item.planVersion === 2 && item.seriesId ? removeTodoV2(item, 'current') : removeTodo(item)),
    });
  }
  const requestTodoDeletion = useTodoDeleteConfirmation();
  function confirmDeleteTodo(item: TodoItemType) {
    if (hasPendingOperation.value || user.adminContext?.mode === 'readonly') return;
    openSwipeTodoId.value = '';
    requestTodoDeletion(item, (scope) => (scope ? removeTodoV2(item, scope) : removeTodo(item)));
  }
  function openTodoCalendar(item: TodoItemType) {
    // 无截止时间无法生成日历事件：提示并引导进入编辑，而不是导出错误文件
    if (!item.dueAt) {
      Alert.alert({
        title: t('inbox.calendarModalTitle'),
        content: t('inbox.calendarNeedDueAt'),
        okText: t('inbox.editTodo'),
        cancelText: t('common.cancel'),
        onOk: () => openTodoEditor(item),
      });
      return;
    }
    calendarTodo.value = item;
    todoCalendarVisible.value = true;
  }
  /**
   * App 内「加入日历」：直接打开系统日历的新建事件页（原生 ACTION_INSERT）。
   *
   * 成功只代表日历页打开了，事件存不存由用户在那边按保存决定，所以提示说「请确认保存」，
   * 不能报「已加入」—— 那又会变成在说一件还没发生的事。旧版 App 没有这条通道、等不到回复，
   * 会以 unsupported 收口，此时不关弹窗，让用户改用导出文件。
   */
  async function addTodoToSystemCalendar() {
    if (insertingCalendar.value) return;
    const item = calendarTodo.value;
    if (!item?.dueAt) return;
    const event = buildTodoCalendarEvent(
      { id: item.id, title: item.title, description: item.description, dueAt: item.dueAt },
      window.location.origin,
    );
    if (!event) {
      message.error(t('inbox.calendarExportFailed'));
      return;
    }
    insertingCalendar.value = true;
    try {
      const result = await insertAndroidCalendarEvent(event);
      if (!result.ok) {
        /*
         * 两种失败要分开说，出路不一样：
         * failed      —— App 支持这条通道，但设备上没有能接 ACTION_INSERT 的日历应用
         *               （鸿蒙 + 卓易通这类兼容层容器里很常见），只能改用导出文件；
         * unsupported —— 原生压根没回复，是还没升级到带这条通道的 App 版本。
         */
        message.warning(
          t(result.reason === 'failed' ? 'inbox.calendarInsertNoApp' : 'inbox.calendarInsertUnsupported'),
        );
        return;
      }
      todoCalendarVisible.value = false;
      calendarTodo.value = null;
      message.success(t('inbox.calendarInsertOpened'));
      recordOperation(OPERATION_LOG_MAP.inbox.insertCalendar);
    } finally {
      insertingCalendar.value = false;
    }
  }

  async function exportTodoCalendar(alarmMinutesBefore: number | null) {
    if (exportingCalendar.value) return;
    const item = calendarTodo.value;
    if (!item?.dueAt) return;
    const content = buildTodoIcs(
      { id: item.id, title: item.title, description: item.description, dueAt: item.dueAt, updatedAt: item.updatedAt },
      {
        alarmMinutesBefore,
        alarmDescription: t('inbox.calendarAlarmDescription'),
        origin: window.location.origin,
      },
    );
    if (!content) {
      message.error(t('inbox.calendarExportFailed'));
      return;
    }
    const fileName = buildIcsFileName(item.title, t('inbox.calendarFileFallback'));
    exportingCalendar.value = true;
    try {
      /*
       * App 内先走服务端中转：blob 在 App 里落不了盘（见 utils/androidCalendar.ts），
       * 换成 http 地址交给系统 DownloadManager 才是真的存下来，而且 .ics 里的
       * 提前提醒（VALARM）能一并带上 —— 这是它和「加入日历」并存的理由。
       */
      if (hasAndroidBridge()) {
        const outcome = await deliverIcsViaAndroidBridge({ todoId: item.id, content, fileName });
        if (outcome.ok) {
          todoCalendarVisible.value = false;
          calendarTodo.value = null;
          message.success(t('inbox.calendarHandedToDownloads'));
          recordOperation(OPERATION_LOG_MAP.inbox.exportCalendar);
          return;
        }
        // 中转也没成时给明确出路，不能静默返回让人以为按钮坏了
        message.warning(
          'reason' in outcome && outcome.reason === 'too_large'
            ? t('inbox.calendarExportFailed')
            : t('inbox.calendarUnavailableInApp'),
        );
        return;
      }

      // 移动端优先系统分享（可直达日历应用），取消分享不打扰也不记成功；桌面端直接下载
      const result = await deliverIcsFile(content, fileName, bookmark.isMobile);
      if (result === 'cancelled') return;
      if (result === 'unavailable') {
        // 原生已经弹过「无法开始下载」了，这里再报「已下载」就是同一秒里两个相反的说法；
        // 弹窗也不关、日志也不记，用户还能改用别的方式
        message.warning(t('inbox.calendarUnavailableInApp'));
        return;
      }
      todoCalendarVisible.value = false;
      calendarTodo.value = null;
      message.success(t(result === 'shared' ? 'inbox.calendarShared' : 'inbox.calendarDownloaded'));
      recordOperation(OPERATION_LOG_MAP.inbox.exportCalendar);
    } catch (error) {
      console.error('[TodoCalendar] export failed', error);
      message.error(t('inbox.calendarExportFailed'));
    } finally {
      exportingCalendar.value = false;
    }
  }
  async function removeTodo(item: TodoItemType) {
    deletingTodoId.value = item.id;
    try {
      const result = await todo.remove(item);
      if (result === true) {
        await inbox.refreshCount();
        closeTodoPreview(item.id);
        showTodoUndo('delete', [item.id]);
      } else if (result !== 'preview') message.error(t('inbox.todoSaveFailed'));
    } finally {
      deletingTodoId.value = '';
    }
  }

  async function removeTodoV2(item: TodoItemType, scope: TodoPlanScope) {
    const owner = todoCalendarOwnerKey(user);
    deletingTodoId.value = item.id;
    try {
      const response = await deleteTodoPlanV2(item.id, scope, generateUUID());
      if (owner !== todoCalendarOwnerKey(user)) return;
      if (response.status !== 200) {
        message.error(response.msg || t('inbox.todoSaveFailed'));
        return;
      }
      await Promise.all([todo.refreshList(), inbox.refreshCount()]);
      if (owner !== todoCalendarOwnerKey(user)) return;
      if (scope === 'current' || item.status === 'pending') closeTodoPreview(item.id);
      if (scope === 'current') showTodoUndo('delete', [item.id]);
      else message.success(t('inbox.todoSeriesChanged'));
    } catch (error: any) {
      if (owner === todoCalendarOwnerKey(user)) message.error(error?.message || t('inbox.todoSaveFailed'));
    } finally {
      if (owner === todoCalendarOwnerKey(user)) deletingTodoId.value = '';
    }
  }

  async function runTodoSeriesAction(item: TodoItemType, action: TodoSeriesAction) {
    if (!item.seriesId || hasPendingOperation.value) return;
    updatingTodoId.value = item.id;
    try {
      const key = generateUUID();
      const response =
        action === 'skip'
          ? await skipTodoInstanceV2(item.id, key)
          : action === 'pause'
            ? await pauseTodoSeriesV2(item.seriesId, key)
            : await resumeTodoSeriesV2(item.seriesId, key);
      if (response.status !== 200) {
        message.error(response.msg || t('inbox.todoSaveFailed'));
        return;
      }
      message.success(t('inbox.todoSeriesChanged'));
      await Promise.all([todo.refreshList(), inbox.refreshCount()]);
    } catch (error: any) {
      message.error(error?.message || t('inbox.todoSaveFailed'));
    } finally {
      updatingTodoId.value = '';
    }
  }

  function handleTodoSeriesAction(item: TodoItemType, action: TodoSeriesAction) {
    if (action !== 'pause') {
      void runTodoSeriesAction(item, action);
      return;
    }
    Alert.alert({
      title: t('inbox.todoSeriesPause'),
      content: t('inbox.todoSeriesPauseConfirm'),
      okText: t('inbox.todoSeriesPause'),
      cancelText: t('common.cancel'),
      onOk: () => runTodoSeriesAction(item, action),
    });
  }
</script>

<style scoped lang="less">
  .todo-attention-context {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-8, 8px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-attention-context > div {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    min-width: 0;
  }
  .todo-attention-context strong {
    color: var(--text-color);
  }
  .todo-attention-context > .b_btn {
    flex-shrink: 0;
    font-size: var(--ui-font-12, 12px);
  }
  .workspace-title-reset.b_btn {
    height: auto;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
  }
  .workspace-title-reset.b_btn:hover {
    color: var(--primary-color);
  }
  .inbox-page--todo-focused .workspace-title-reset.b_btn:hover {
    color: var(--todo-module-color);
  }

  .todo-organization-dialog {
    display: grid;
    gap: var(--ui-space-20, 20px);
  }
  .todo-organization-dialog :deep(.todo-organization-fields) {
    gap: var(--ui-space-20, 20px);
  }
  .todo-organization-dialog :deep(.todo-organization-fields > label),
  .todo-organization-dialog :deep(.todo-organization-fields__tags) {
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    color: var(--text-color);
  }
  .todo-organization-dialog :deep(.select-trigger) {
    box-sizing: border-box;
    min-height: var(--ui-layout-42, 42px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    background: var(--card-background);
    box-shadow: none;
  }
  .todo-organization-dialog__footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px);
    border-top: 1px solid var(--surface-divider-color);
  }
  .todo-organization-dialog__footer > .b_btn {
    min-width: var(--ui-layout-76, 76px);
    min-height: var(--ui-layout-36, 36px);
    border-radius: 8px;
  }

  @import (reference) '@/assets/css/skeleton.less';
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) '@/assets/css/workspace-header.less';
  .todo-overview-region,
  .inbox-workspace-body,
  .inbox-workspace-main {
    display: contents;
  }
  .todo-sidebar-layout .inbox-workspace-body {
    display: flex;
    flex: 1;
    min-height: 0;
    gap: var(--ui-space-22, 22px);
  }
  .todo-sidebar-layout .inbox-workspace-main {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  .todo-side-panel {
    flex: 0 0 var(--ui-layout-224, 224px);
    width: var(--ui-layout-224, 224px);
    overflow-y: auto;
  }
  .inbox-hero__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
    flex: 0 1 auto;
  }
  .inbox-hero__actions > :deep(.b_btn) {
    min-height: var(--ui-control-36, 36px);
  }
  .todo-hero-search {
    .workspace-search-width();
  }
  .todo-workspace-filters {
    display: flex;
    gap: var(--ui-space-10, 10px);
    flex-wrap: wrap;
    align-items: center;
    margin-bottom: var(--ui-space-12, 12px);
  }
  .todo-workspace-filters > .todo-filter-controls {
    width: var(--ui-layout-160, 160px);
  }
  .todo-sidebar-layout :deep(.todo-item) {
    border: 0;
    border-radius: 0;
    box-shadow: none;
    border-bottom: 1px solid var(--border-color);
  }
  .todo-sidebar-layout .todo-group {
    overflow: hidden;
    border: 1px solid var(--border-color);
    border-radius: 12px;
    background: var(--card-background);
  }
  .todo-sidebar-layout .todo-group > header {
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
    background: var(--workspace-panel-bg-color);
  }

  .inbox-page {
    height: 100%;
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    padding: var(--ui-space-18, 18px) clamp(var(--ui-space-16, 16px), 1.6vw, var(--ui-space-40, 40px))
      var(--ui-space-24, 24px);
    box-sizing: border-box;
    color: var(--text-color);
  }
  .inbox-page--embedded {
    padding: 0;
  }
  .inbox-page--embedded > .inbox-workspace-body > .inbox-workspace-main > .todo-controls-row > .inbox-toolbar {
    margin-bottom: var(--ui-space-10, 10px);
    padding: 0 0 var(--ui-space-10, 10px);
    border-bottom: 1px solid var(--surface-divider-color);
    border-radius: 0;
    background: transparent;
  }
  .inbox-page--embedded .inbox-toolbar :deep(.tab-container.is-pill) {
    gap: var(--ui-space-6, 6px);
    padding: 0;
    background: transparent;
  }
  .inbox-page--embedded .inbox-toolbar :deep(.is-pill .tab) {
    min-height: var(--ui-layout-36, 36px);
    padding: 0 var(--ui-space-10, 10px);
    border-color: transparent;
    border-radius: 9px;
    color: var(--desc-color);
    background: transparent;
    box-shadow: none;
  }
  .inbox-page--embedded .inbox-toolbar :deep(.is-pill .tab:hover) {
    color: var(--text-color);
    background: var(--workspace-panel-bg-color);
  }
  .inbox-page--embedded .inbox-toolbar :deep(.is-pill .tab.is-active) {
    border-color: var(--surface-border-color);
    color: var(--primary-color);
    background: var(--mobile-selected-bg, var(--workspace-panel-bg-color));
    box-shadow: none;
  }
  .inbox-page--embedded .inbox-toolbar :deep(.tab-badge) {
    min-width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
    padding: 0 var(--ui-space-5, 5px);
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-10, 10px);
  }
  .inbox-page--embedded .inbox-toolbar :deep(.is-pill .tab.is-active .tab-badge) {
    color: var(--primary-color);
    background: var(--card-background);
  }
  .inbox-page--embedded > .inbox-workspace-body > .inbox-workspace-main > .inbox-content {
    overflow: hidden;
    border: 0;
    border-radius: 0;
  }
  .inbox-page--embedded:not(.inbox-page--todo-focused) .inbox-list {
    gap: var(--ui-space-8, 8px);
    padding: 0 0 var(--ui-space-12, 12px);
  }
  .inbox-page--embedded .inbox-toolbar__right--resources {
    width: auto;
    min-width: min(100%, var(--ui-layout-480, 480px));
    flex: 0 1 var(--ui-layout-520, 520px);
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-118, 118px) auto auto;
  }
  .inbox-page--embedded .inbox-toolbar__right--resources :deep(.b-input),
  .inbox-page--embedded .inbox-toolbar__right--resources :deep(.select-trigger),
  .inbox-page--embedded .inbox-toolbar__right--resources > .b_btn:not(.b-batch-toggle) {
    height: var(--ui-layout-40, 40px);
    min-height: var(--ui-layout-40, 40px);
    box-sizing: border-box;
    border-radius: 10px;
  }
  .inbox-page--todo-focused {
    --primary-color: var(--todo-workspace-accent);
    --todo-accent-color: var(--todo-workspace-accent);
    --todo-navigation-color: #655cff;
    --todo-navigation-soft-color: #efedff;
  }
  .section-switcher {
    min-height: var(--ui-layout-34, 34px);
    margin-bottom: var(--ui-space-8, 8px);
    display: flex;
    align-items: center;
    flex-shrink: 0;
    align-self: flex-start;
  }
  .section-switcher--hero {
    margin: 0;
    align-self: center;
  }
  .inbox-hero {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: var(--ui-layout-44, 44px);
    gap: var(--ui-space-12, 12px);
    margin: 0 0 var(--ui-space-8, 8px);
    flex-shrink: 0;
  }
  /* 待整理与全部资源是资源中心的同级视图。
     桌面资源态沿用 ResourcePageShell 的标题基线与正文间距，避免路由切换时整页上移。 */
  .inbox-page--resource-workspace > .inbox-hero {
    min-height: var(--ui-layout-54, 54px);
    margin-bottom: var(--ui-space-14, 14px);
  }
  .inbox-page--resource-workspace .inbox-hero p {
    margin-top: var(--ui-space-5, 5px);
  }
  .inbox-hero__heading {
    min-width: 0;
    flex: 1;
  }
  .inbox-hero__title-row {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
  }
  .inbox-hero__accent {
    width: 8px;
    height: 8px;
    flex: 0 0 auto;
    border-radius: 999px;
    background: var(--desc-color);
    box-shadow: 0 0 0 5px color-mix(in srgb, var(--desc-color) 10%, transparent);
  }
  .todo-workspace-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-10, 10px);
  }
  .todo-workspace-toolbar__views {
    flex-shrink: 0;
  }
  .todo-workspace-toolbar__select {
    flex-shrink: 0;
    justify-content: center;
    margin-left: auto;
    white-space: nowrap;
  }
  .todo-sidebar-layout .inbox-workspace-main {
    position: relative;
  }
  .todo-sidebar-layout :deep(.todo-undo-toast:not(.is-mobile)) {
    position: absolute;
  }
  .todo-skeleton-heading {
    .skeleton-fill();
    width: var(--ui-layout-96, 96px);
    height: var(--ui-layout-14, 14px);
    border-radius: 6px;
  }
  .todo-loading-status {
    position: absolute;
    pointer-events: none;
    &:not(.is-slow) {
      clip-path: inset(50%);
    }
    &.is-slow {
      width: max-content;
      max-width: 90%;
      box-sizing: border-box;
      z-index: 1;
      bottom: var(--ui-space-12, 12px);
      left: 50%;
      transform: translateX(-50%);
      padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
      border-radius: 10px;
      background: var(--workspace-content);
      border: 1px solid var(--workspace-border);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }
  }
  .todo-page-tail {
    min-height: var(--ui-layout-40, 40px);
    display: flex;
    justify-content: center;
    align-items: center;
    padding: var(--ui-space-8, 8px);
  }
  .todo-count-hint {
    color: var(--desc-color);
    padding: 0 var(--ui-space-4, 4px);
  }
  .todo-group-list {
    display: grid;
    gap: var(--ui-space-12, 12px);
    padding: 0 0 var(--ui-space-24, 24px);
  }
  .inbox-page--todo-focused.is-selection-mode .todo-group-list {
    padding-bottom: var(--ui-space-110, 110px);
  }
  .todo-group {
    display: grid;
    gap: 0;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 17px;
    background: var(--card-background);
  }
  .todo-group > header {
    display: flex;
    min-height: var(--ui-layout-48, 48px);
    box-sizing: border-box;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    padding: 0 var(--ui-space-15, 15px);
    border-bottom: 1px solid var(--surface-divider-color);
    color: var(--text-color);
  }
  .todo-group > header > span {
    min-width: var(--ui-layout-21, 21px);
    padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
    border-radius: 999px;
    background: color-mix(in srgb, var(--primary-color) 10%, transparent);
    color: var(--primary-color);
    font-size: var(--ui-font-10, 10px);
    text-align: center;
  }
  .todo-group__items {
    display: grid;
    min-height: var(--ui-layout-18, 18px);
    gap: 0;
  }
  .todo-group__items :deep(.todo-item) {
    border: 0;
    border-bottom: 1px solid var(--surface-divider-color);
    border-radius: 0;
    box-shadow: none;
  }
  .todo-group__items :deep(.todo-series-group .todo-item) {
    border-bottom: 0;
  }
  .todo-group__items :deep(.todo-series-group) {
    border: 0;
    border-bottom: 1px solid var(--workspace-divider);
    border-radius: 0;
  }
  .inbox-hero h1 {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: clamp(var(--ui-font-22, 22px), 2vw, var(--ui-font-28, 28px));
    font-weight: 750;
    line-height: 1.2;
    letter-spacing: -0.025em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .inbox-hero p {
    margin: var(--ui-space-3, 3px) 0 0 var(--ui-space-17, 17px);
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .todo-summary-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
    margin-bottom: var(--ui-space-9, 9px);
    flex-shrink: 0;
  }
  .todo-summary-card {
    display: flex;
    min-height: var(--ui-layout-62, 62px);
    box-sizing: border-box;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 15px;
    background: var(--card-background);
  }
  .todo-summary-card__icon {
    box-sizing: border-box;
    display: grid;
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    flex: 0 0 auto;
    place-items: center;
    border: 1px solid var(--todo-summary-icon-border);
    border-radius: 11px;
    background: var(--todo-summary-icon-bg);
    color: var(--todo-summary-icon-fg);
  }
  .todo-summary-card > div {
    display: grid;
    gap: var(--ui-space-2, 2px);
  }
  .todo-summary-card span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-summary-card strong {
    color: var(--text-color);
    font-size: var(--ui-font-19, 19px);
    line-height: 1.1;
  }
  .todo-summary-card.is-overdue strong {
    color: var(--danger-color, #d83c45);
  }
  .inbox-toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    margin-bottom: var(--ui-space-9, 9px);
    padding: var(--ui-space-6, 6px) var(--ui-space-8, 8px);
    box-sizing: border-box;
    border: 0;
    border-radius: 14px;
    background: var(--workspace-panel-bg-color, var(--background-color));
    box-shadow: none;
    flex-shrink: 0;
  }
  .inbox-toolbar :deep(.tab-container) {
    min-width: 0;
    flex: 1;
  }
  .inbox-toolbar--todo-desktop {
    min-height: var(--ui-layout-42, 42px);
    padding: var(--ui-space-3, 3px) 0;
    border-radius: 0;
    background: transparent;
  }
  .inbox-toolbar__right {
    display: grid;
    grid-template-columns: minmax(var(--ui-layout-180, 180px), var(--ui-layout-280, 280px)) var(--ui-layout-130, 130px);
    gap: var(--ui-space-8, 8px);
    flex-shrink: 0;
  }
  .inbox-toolbar__right--todo {
    grid-template-columns:
      minmax(var(--ui-layout-160, 160px), var(--ui-layout-230, 230px)) var(--ui-layout-120, 120px)
      auto;
  }
  .todo-toolbar-control {
    align-self: stretch;
  }
  .todo-toolbar-control--search :deep(.b-input),
  .todo-toolbar-control--sort :deep(.select-trigger) {
    height: var(--ui-layout-40, 40px);
    min-height: var(--ui-layout-40, 40px);
    box-sizing: border-box;
    border-radius: 10px;
  }
  .todo-toolbar-control--batch {
    --batch-toggle-height: var(--ui-layout-40, 40px);
  }
  .inbox-toolbar__right--resources {
    width: 100%;
    grid-template-columns: minmax(0, 1fr) auto;
    flex: 1 1 auto;
  }
  .inbox-resource-capture {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-6, 6px);
  }
  .inbox-resource-batch {
    --batch-toggle-height: var(--ui-layout-40, 40px);
  }
  .inbox-toolbar__todo-tabs {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: clamp(var(--ui-space-22, 22px), 2vw, var(--ui-space-32, 32px));
  }
  .inbox-page .todo-controls-row .todo-status-tabs {
    width: max-content;
    min-width: 0;
    flex: 0 1 auto;
    gap: var(--ui-space-4, 4px);
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    :deep(.tab) {
      min-height: var(--ui-layout-34, 34px);
      box-sizing: border-box;
      flex: none;
      padding: 0 var(--ui-space-10, 10px);
      border: 1px solid transparent;
      border-radius: var(--ui-space-9, 9px);
      font-weight: 500;
      gap: var(--ui-space-6, 6px);
      color: var(--desc-color);
    }
    :deep(.tab.is-active) {
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
      border-color: var(--surface-border-color);
      box-shadow: none;
    }
    :deep(.tab .tab-badge) {
      color: inherit;
      background: transparent;
      padding: 0;
      min-width: 0;
      font-size: var(--ui-font-12, 12px);
      font-variant-numeric: tabular-nums;
    }
  }
  .inbox-toolbar__todo-views {
    min-width: 0;
    flex: 0 1 auto;
    gap: var(--ui-space-16, 16px);
    margin: 0;
    padding: 0 0 var(--ui-space-4, 4px);
    border-bottom: 0;
  }
  .inbox-toolbar__todo-views :deep(.tab) {
    min-height: var(--ui-layout-34, 34px);
    box-sizing: border-box;
    padding: var(--ui-space-5, 5px) var(--ui-space-1, 1px) var(--ui-space-7, 7px);
  }
  .inbox-toolbar__todo-views :deep(.tab.is-active) {
    color: var(--todo-accent-color);
    font-weight: 650;
  }
  .inbox-toolbar__todo-views :deep(.underline) {
    bottom: 0;
    background: var(--todo-accent-color);
  }
  .inbox-batch {
    position: relative;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
    min-height: var(--ui-layout-44, 44px);
    box-sizing: border-box;
    border: 1px solid color-mix(in srgb, var(--primary-color) 16%, transparent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--primary-color) 7%, var(--background-color));
    flex-shrink: 0;
  }
  .inbox-batch__actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .inbox-batch__actions > span {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .inbox-error-banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
    border-radius: 8px;
    color: var(--text-color);
    background: color-mix(in srgb, var(--danger-color, #e5484d) 10%, transparent);
    flex-shrink: 0;
  }
  .inbox-content {
    position: relative;
    min-height: 0;
    flex: 1;
    overflow: hidden;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .inbox-content::before,
  .inbox-content::after {
    position: absolute;
    left: 0;
    right: 0;
    z-index: 2;
    height: var(--ui-layout-44, 44px);
    content: '';
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.18s ease;
  }
  .inbox-content::before {
    top: 0;
    background: linear-gradient(to bottom, var(--background-color), transparent);
  }
  .inbox-content::after {
    bottom: 0;
    background: linear-gradient(to top, var(--background-color), transparent);
  }
  .inbox-content.has-top-fade::before,
  .inbox-content.has-bottom-fade::after {
    opacity: 0.96;
  }
  .inbox-scroll {
    position: relative;
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    scrollbar-gutter: stable;
    -webkit-overflow-scrolling: touch;
  }
  .inbox-loading {
    min-height: 100%;
  }
  .inbox-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px) var(--ui-space-22, 22px);
  }
  .resource-inbox-entry {
    min-width: 0;
    border-radius: 10px;
    outline: none;
  }
  .resource-inbox-entry.is-inspected :deep(.inbox-item),
  .resource-inbox-entry:focus-visible :deep(.inbox-item) {
    border-color: var(--primary-color);
  }

  .resource-inbox-scope,
  .resource-inbox-inspector {
    min-width: 0;
    min-height: 0;
    box-sizing: border-box;
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 16px;
    background: var(--card-background);
  }

  .resource-inbox-ai-panel {
    margin: 0;
    min-height: 0;
    flex: 1;
    border: 0;
    border-radius: 0;
  }

  .resource-inbox-scope {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px);
    overflow: hidden auto;
  }

  .resource-inbox-scope__title {
    padding: var(--ui-space-3, 3px) var(--ui-space-10, 10px) var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
  }

  .resource-inbox-scope__item {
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

  .resource-inbox-scope__item:hover,
  .resource-inbox-scope__item.active {
    border-color: color-mix(in srgb, var(--primary-color) 30%, var(--surface-border-color));
    background: color-mix(in srgb, var(--primary-color) 8%, var(--card-background));
    color: var(--primary-color);
  }

  .resource-inbox-scope__item--sort {
    grid-template-columns: 8px minmax(0, 1fr);
  }

  .resource-inbox-scope__dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--desc-color);
  }

  .resource-inbox-scope__dot.is-bookmark {
    background: var(--resource-bookmark-color, #615ced);
  }

  .resource-inbox-scope__dot.is-note {
    background: var(--resource-note-color, #00a884);
  }

  .resource-inbox-scope__dot.is-file {
    background: var(--resource-file-color, #f59e0b);
  }

  .resource-inbox-scope__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-inbox-scope__count {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .resource-inbox-scope__divider {
    height: 1px;
    margin: var(--ui-space-8, 8px) var(--ui-space-6, 6px);
    background: var(--surface-border-color);
  }

  .resource-inbox-inspector {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-18, 18px);
  }

  .resource-inbox-inspector__eyebrow,
  .resource-inbox-inspector__type {
    color: var(--primary-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
  }

  .resource-inbox-inspector h2 {
    margin: 0;
    font-size: var(--ui-font-18, 18px);
    line-height: 1.45;
  }

  .resource-inbox-inspector > p,
  .resource-inbox-inspector__empty p {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
  }

  .resource-inbox-inspector__summary {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 6;
  }

  .resource-inbox-inspector__summary.is-scrollable {
    min-height: 0;
    display: block;
    flex: 1 1 auto;
    overflow: hidden auto;
    -webkit-line-clamp: unset;
  }

  .resource-inbox-inspector__meta {
    flex: 0 0 auto;
    display: grid;
    gap: var(--ui-space-8, 8px);
    margin: var(--ui-space-4, 4px) 0 0;
  }

  .resource-inbox-inspector__meta > div {
    display: grid;
    grid-template-columns: var(--ui-layout-72, 72px) minmax(0, 1fr);
    gap: var(--ui-space-8, 8px);
  }

  .resource-inbox-inspector__meta dt,
  .resource-inbox-inspector__meta dd {
    margin: 0;
    font-size: var(--ui-font-12, 12px);
  }

  .resource-inbox-inspector__meta dt {
    color: var(--desc-color);
  }

  .resource-inbox-inspector__meta dd {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-inbox-inspector__actions {
    flex: 0 0 auto;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
    margin-top: auto;
    padding-top: var(--ui-space-14, 14px);
    border-top: 1px solid var(--surface-border-color);
  }

  .resource-inbox-inspector__empty {
    min-height: var(--ui-layout-220, 220px);
    display: grid;
    align-content: center;
    gap: var(--ui-space-8, 8px);
    text-align: center;
  }

  @media (min-width: 981px) {
    .inbox-page--resource-workspace {
      display: grid;
      grid-template-columns: var(--ui-layout-210, 210px) minmax(0, 1fr) var(--ui-layout-320, 320px);
      grid-template-rows: auto auto auto auto minmax(0, 1fr);
      column-gap: var(--ui-space-14, 14px);
    }

    .inbox-page--resource-workspace > .inbox-hero {
      grid-column: 1 / -1;
      grid-row: 1;
    }

    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .resource-inbox-scope {
      grid-column: 1;
      grid-row: 2 / 6;
    }

    .inbox-page--resource-workspace
      > .inbox-workspace-body
      > .inbox-workspace-main
      > .todo-controls-row
      > .inbox-toolbar,
    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-batch,
    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-error-banner,
    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-content {
      grid-column: 2;
    }

    .inbox-page--resource-workspace
      > .inbox-workspace-body
      > .inbox-workspace-main
      > .todo-controls-row
      > .inbox-toolbar {
      grid-row: 2;
    }

    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-batch {
      grid-row: 3;
    }

    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-error-banner {
      grid-row: 4;
    }

    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-content {
      grid-row: 5;
    }

    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .resource-inbox-inspector-host {
      grid-column: 3;
      grid-row: 2 / 6;
    }
  }

  @media (min-width: 981px) and (max-width: 1380px) {
    .inbox-page--resource-workspace {
      grid-template-columns: var(--ui-layout-210, 210px) minmax(0, 1fr);
    }

    .resource-inbox-inspector {
      display: none;
    }
  }

  @media (min-width: 768px) and (max-width: 980px) {
    .inbox-page--resource-workspace {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto auto auto auto minmax(0, 1fr);
    }

    .resource-inbox-scope,
    .resource-inbox-inspector {
      display: none;
    }

    .inbox-page--resource-workspace > .inbox-hero,
    .inbox-page--resource-workspace
      > .inbox-workspace-body
      > .inbox-workspace-main
      > .todo-controls-row
      > .inbox-toolbar,
    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-batch,
    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-error-banner,
    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-content {
      grid-column: 1;
    }

    .inbox-page--resource-workspace > .inbox-hero {
      grid-row: 1;
    }

    .inbox-page--resource-workspace
      > .inbox-workspace-body
      > .inbox-workspace-main
      > .todo-controls-row
      > .inbox-toolbar {
      grid-row: 2;
    }

    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-batch {
      grid-row: 3;
    }

    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-error-banner {
      grid-row: 4;
    }

    .inbox-page--resource-workspace > .inbox-workspace-body > .inbox-workspace-main > .inbox-content {
      grid-row: 5;
    }
  }

  .resource-inbox-inspector-host {
    min-width: 0;
    min-height: 0;
  }
  .resource-inbox-inspector-host > .resource-inbox-inspector,
  .resource-inbox-inspector.resource-inbox-inspector--drawer {
    display: flex;
    height: 100%;
  }
  .resource-inbox-inspector.resource-inbox-inspector--drawer {
    border: 0;
    border-radius: 0;
    padding: 0;
    min-height: var(--ui-layout-320, 320px);
  }
  .resource-inbox-inspector h2 {
    overflow-wrap: anywhere;
  }
  .inbox-page--embedded.has-resource-inspector {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-300, 300px);
    grid-template-rows: auto auto auto minmax(0, 1fr);
    column-gap: var(--ui-space-14, 14px);
  }
  .inbox-page--embedded.has-resource-inspector .todo-controls-row,
  .inbox-page--embedded.has-resource-inspector .todo-controls-row > .inbox-toolbar {
    grid-column: 1 / -1;
    grid-row: 1;
  }
  .inbox-page--embedded.has-resource-inspector .inbox-batch {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .inbox-page--embedded.has-resource-inspector .inbox-error-banner {
    grid-column: 1 / -1;
    grid-row: 3;
  }
  .inbox-page--embedded.has-resource-inspector .inbox-content {
    grid-column: 1;
    grid-row: 4;
  }
  .inbox-page--embedded.has-resource-inspector .resource-inbox-inspector-host {
    grid-column: 2;
    grid-row: 4;
  }

  .inbox-empty {
    min-height: 100%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .inbox-empty__icon {
    width: var(--ui-layout-54, 54px);
    height: var(--ui-layout-54, 54px);
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: #fff;
    background: #615ced;
    font-size: var(--ui-font-24, 24px);
  }
  .inbox-error .inbox-empty__icon {
    background: var(--danger-color, #e5484d);
  }
  .inbox-empty--filtered .inbox-empty__icon {
    border: 1px solid color-mix(in srgb, var(--primary-color) 24%, transparent);
    background: color-mix(in srgb, var(--primary-color) 10%, var(--background-color));
    color: var(--primary-color);
  }
  .inbox-empty h2 {
    margin: var(--ui-space-14, 14px) 0 var(--ui-space-6, 6px);
  }
  .inbox-empty p {
    color: var(--desc-color);
    margin: 0 0 var(--ui-space-16, 16px);
  }
  @media (max-width: 900px) {
    .inbox-page {
      padding: var(--ui-space-12, 12px);
    }
    .inbox-toolbar {
      align-items: stretch;
      flex-direction: column;
    }
    .inbox-toolbar__right {
      width: 100%;
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-130, 130px) auto;
    }
  }
  @media (max-width: 767px) {
    /* 横屏和短屏下为列表预留滚动空间。 */
    .inbox-page--mobile-todo .todo-overview-region {
      display: flex;
      flex-direction: column;
      flex: 0 0 auto;
      max-height: max(var(--ui-layout-64, 64px), calc(100% - var(--ui-layout-240, 240px)));
      overflow-y: auto;
      > * {
        flex-shrink: 0;
      }
    }
    .mobile-todo-heading {
      display: grid;
      gap: var(--ui-space-4, 4px);
      margin: 0 var(--ui-space-2, 2px) var(--ui-space-8, 8px);
      flex-shrink: 0;
    }
    .mobile-todo-heading__row {
      min-height: var(--ui-layout-36, 36px);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-12, 12px);
      min-width: 0;
    }
    .mobile-todo-heading__row h1 {
      flex-shrink: 0;
    }
    .mobile-todo-heading__scope {
      min-width: 0;
      max-width: 72%;
      background: var(--workspace-canvas);
      min-height: var(--ui-layout-32, 32px);
      height: var(--ui-layout-32, 32px);
      gap: var(--ui-space-6, 6px);
      span {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--ui-font-12, 12px);
      border-radius: 10px;
    }
    .inbox-page--mobile-todo .todo-workspace-toolbar__select.b-batch-toggle.b_btn {
      height: var(--ui-layout-36, 36px);
      min-height: var(--ui-layout-36, 36px);
      padding: 0 var(--ui-space-10, 10px);
      border-radius: 10px;
    }
    .mobile-todo-heading h1 {
      margin: 0;
      color: var(--text-color);
      font-size: var(--ui-font-27, 27px);
      font-weight: 780;
      line-height: 1.2;
      letter-spacing: -0.025em;
    }
    .mobile-todo-heading p {
      margin: 0;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      line-height: 1.5;
    }
    /* 视图和完成状态分别占一行，批量入口由共享顶栏承载。 */
    .todo-workspace-toolbar {
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }
    .todo-workspace-toolbar__views {
      min-width: 0;
      flex: 1 1 auto;
    }
    .inbox-page--mobile-todo {
      padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px) 0;
    }

    /* 顶栏在 SearchCenter 里位于页面容器之外、天然贴边；这里它在 .inbox-page 之内，
       必须去掉上内边距并用负 margin 抵消左右，否则两个分区的顶栏会错位。 */
    .inbox-page--mobile-resources {
      padding: 0 var(--ui-space-12, 12px);
    }

    .inbox-page--embedded.inbox-page--mobile-resources {
      padding: 0;
    }

    .inbox-page--embedded > .inbox-workspace-body > .inbox-workspace-main > .todo-controls-row > .inbox-toolbar {
      margin-bottom: var(--ui-space-8, 8px);
      padding: 0 0 var(--ui-space-8, 8px);
      border-bottom: 0;
    }

    .inbox-page--embedded .inbox-toolbar__right--resources {
      width: 100%;
      min-width: 0;
      flex: 0 0 auto;
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .inbox-page--embedded .inbox-resource-capture {
      display: none;
    }

    .inbox-page--mobile-resources > .resource-center-topbar {
      margin: 0 -12px;
    }

    .inbox-page--mobile-resources .section-switcher {
      width: 100%;
      margin-top: var(--ui-space-6, 6px);
      margin-bottom: var(--ui-space-8, 8px);
    }

    .inbox-hero {
      align-items: center;
    }
    .inbox-hero h1 {
      font-size: var(--ui-font-22, 22px);
    }
    .inbox-toolbar {
      gap: var(--ui-space-8, 8px);
      padding: var(--ui-space-8, 8px);
      overflow: visible;
    }
    .mobile-todo-sort {
      width: var(--ui-layout-112, 112px);
      min-width: var(--ui-layout-112, 112px);
      flex: 0 0 var(--ui-layout-112, 112px);
    }
    .mobile-todo-sort :deep(.select-trigger) {
      height: var(--ui-layout-44, 44px);
      min-height: var(--ui-layout-44, 44px);
      border: 0;
      border-radius: 10px;
      background: var(--workspace-panel-bg-color);
    }
    .inbox-toolbar :deep(.tab-container) {
      width: 100%;
      overflow-x: auto;
      padding-bottom: var(--ui-space-2, 2px);
      scrollbar-width: none;
    }
    .inbox-toolbar :deep(.tab-container::-webkit-scrollbar) {
      display: none;
    }
    .inbox-toolbar__right {
      grid-template-columns: 1fr var(--ui-layout-110, 110px);
      margin-top: 0;
    }
    .inbox-batch {
      align-items: flex-start;
      gap: var(--ui-space-8, 8px);
    }
    /* 「全选当前 N 项」被右侧按钮挤压后会断成两行，这里不允许它压缩换行 */
    .inbox-batch > :deep(.b-checkbox) {
      flex: 0 0 auto;
      white-space: nowrap;
    }
    .inbox-batch__actions {
      min-width: 0;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .inbox-batch__actions > span {
      width: 100%;
      text-align: right;
    }
    .inbox-list {
      padding: var(--ui-space-8, 8px) var(--ui-space-8, 8px) var(--ui-space-18, 18px);
    }
    .inbox-page--mobile-todo .inbox-content {
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
    }
    .inbox-page--mobile-todo .inbox-list {
      gap: var(--ui-space-8, 8px);
      padding: 0 0 var(--ui-space-18, 18px);
    }
    /* 分组列表(列表视图)此前保留了桌面的水平内边距,导致卡片比上方工具条多缩进一截 */
    .inbox-page--mobile-todo .todo-group-list {
      gap: var(--ui-space-14, 14px);
      padding: 0 0 var(--ui-space-18, 18px);
    }
    .inbox-page--mobile-todo.is-selection-mode .todo-group-list {
      padding-bottom: var(--ui-space-110, 110px);
    }
    .inbox-page--mobile-todo .todo-group {
      gap: 0;
      padding: 0;
      overflow: hidden;
      border: 1px solid var(--workspace-border);
      border-radius: 12px;
      background: var(--workspace-content);
    }
    .inbox-page--mobile-todo .todo-group__items {
      gap: 0;
    }
    .inbox-page--mobile-todo .todo-group > header {
      padding: var(--ui-space-10, 10px);
      flex-wrap: wrap;
      font-size: var(--ui-font-16, 16px);
    }
    .inbox-page--mobile-todo .todo-group > header > span {
      min-width: 0;
      padding: 0;
      border-radius: 0;
      color: var(--desc-color);
      background: transparent;
      font-size: var(--ui-font-12, 12px);
    }

    .inbox-page--mobile-todo .todo-workspace-toolbar {
      width: 100%;
      margin-bottom: var(--ui-space-12, 12px);
    }
    .inbox-page--mobile-todo .todo-workspace-toolbar__views {
      width: 100%;
      max-width: none;
    }
    /* BTabs 的 class 直接落在组件根节点 .tab-container 上，不能用后代选择器。 */
    .inbox-page--mobile-todo :deep(.todo-workspace-toolbar__views.tab-container) {
      min-height: var(--ui-layout-40, 40px);
      box-sizing: border-box;
      gap: var(--ui-space-2, 2px);
      padding: var(--ui-space-3, 3px);
      border: 0;
      border-radius: 11px;
      background: var(--workspace-panel-bg-color);
    }
    .inbox-page--mobile-todo .todo-workspace-toolbar__views :deep(.tab) {
      min-height: var(--ui-layout-34, 34px);
      flex: 1 1 0;
      justify-content: center;
      padding: 0 var(--ui-space-8, 8px);
      border: 0;
      border-radius: 8px;
      font-size: var(--ui-font-13, 13px);
    }
    .inbox-page--mobile-todo .todo-workspace-toolbar__views :deep(.tab.is-active) {
      border: 0;
      color: var(--todo-navigation-color);
      background: var(--card-background);
      box-shadow: 0 4px 12px rgba(42, 45, 80, 0.08);
      font-weight: 700;
    }
  }

  .inbox-page .todo-workspace-filters > .resource-tag-filter {
    width: var(--ui-layout-240, 240px);
    flex: 0 1 var(--ui-layout-240, 240px);
    min-width: 0;
  }
  .inbox-page.todo-sidebar-layout .todo-group {
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    overflow: hidden;
  }
  @media (max-width: 1099px) {
    .todo-summary-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  /* 工作区紫色导航与状态色分别承担定位和任务状态。 */
  .inbox-page--todo-focused {
    --todo-navigation-color: var(--workspace-purple-text);
    --todo-navigation-soft-color: var(--workspace-purple-selected);
    --todo-workspace-muted: var(--workspace-muted);
    --todo-workspace-panel: var(--workspace-canvas);
    --todo-workspace-line: var(--workspace-divider);
    --todo-workspace-danger: #ff4d73;
    --todo-workspace-danger-bg: #fff2f5;
    --todo-workspace-warning: #e58b20;
    --todo-workspace-warning-bg: #fff7e9;
    --todo-workspace-success: #22ac88;
    --todo-workspace-success-bg: #e9fbf4;
  }
  :global(html[data-theme='night'] .inbox-page--todo-focused) {
    --primary-color: var(--todo-workspace-accent);
    --todo-accent-color: var(--todo-workspace-accent);
    --todo-navigation-color: var(--workspace-purple-text);
    --todo-navigation-soft-color: var(--workspace-purple-selected);
    --todo-workspace-panel: var(--workspace-canvas);
    --todo-workspace-line: var(--workspace-divider);
    --todo-workspace-muted: var(--workspace-muted);
    --todo-workspace-danger: #ff89a2;
    --todo-workspace-danger-bg: #452c37;
    --todo-workspace-warning: #ffc17a;
    --todo-workspace-warning-bg: #433728;
    --todo-workspace-success: #68d8b5;
    --todo-workspace-success-bg: #263e37;
  }
  .todo-side-panel {
    box-sizing: border-box;
    width: var(--ui-layout-224, 224px);
  }
  .todo-summary-grid {
    gap: var(--ui-space-16, 16px);
    margin-bottom: var(--ui-space-20, 20px);
  }
  .todo-summary-card {
    min-height: var(--ui-layout-126, 126px);
    gap: var(--ui-space-18, 18px);
    padding: var(--ui-space-20, 20px);
    border-color: var(--todo-workspace-line);
    border-radius: 14px;
  }
  .todo-summary-card__icon {
    width: var(--ui-layout-64, 64px);
    height: var(--ui-layout-64, 64px);
    border: 0;
    border-radius: 50%;
    color: var(--primary-color);
    background: var(--todo-navigation-soft-color);
  }
  .todo-summary-card > div {
    min-width: 0;
    gap: var(--ui-space-5, 5px);
  }
  .todo-summary-card > div > span {
    color: var(--text-color);
    font-size: var(--ui-font-15, 15px);
    font-weight: 650;
  }
  .todo-summary-card strong {
    color: var(--primary-color);
    font-size: var(--ui-font-32, 32px);
  }
  .todo-summary-card small {
    color: var(--todo-workspace-muted);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .todo-summary-card.is-overdue .todo-summary-card__icon {
    color: var(--todo-workspace-danger);
    background: var(--todo-workspace-danger-bg);
  }
  .todo-summary-card.is-overdue strong {
    color: var(--todo-workspace-danger);
  }
  .todo-summary-card.is-today .todo-summary-card__icon {
    color: var(--todo-workspace-warning);
    background: var(--todo-workspace-warning-bg);
  }
  .todo-summary-card.is-today strong {
    color: var(--todo-workspace-warning);
  }
  .todo-summary-card.is-scheduled .todo-summary-card__icon {
    color: var(--todo-workspace-success);
    background: var(--todo-workspace-success-bg);
  }
  .todo-summary-card.is-scheduled strong {
    color: var(--todo-workspace-success);
  }
  .inbox-page--todo-focused .inbox-toolbar {
    flex-wrap: wrap;
    background: transparent;
    padding: 0;
    gap: var(--ui-space-12, 12px);
  }
  .inbox-page--todo-focused .inbox-toolbar__right--todo {
    margin-left: auto;
  }
  .inbox-page--todo-focused :deep(.tab.is-active) {
    color: var(--primary-color);
  }
  .inbox-page--todo-focused .todo-group > header {
    cursor: pointer;
    transition: background-color 0.15s;
    background: var(--todo-workspace-panel);
    border-bottom: 1px solid var(--todo-workspace-line);
    min-height: var(--ui-layout-46, 46px);
    gap: var(--ui-space-8, 8px);
  }
  .inbox-page--todo-focused .todo-group > header:hover {
    background: color-mix(in srgb, var(--primary-color) 7%, var(--todo-workspace-panel));
  }
  .inbox-page--todo-focused .todo-group > header {
    border-top-left-radius: inherit;
    border-top-right-radius: inherit;
  }
  .inbox-page--todo-focused .todo-group > header.is-collapsed {
    border-bottom-left-radius: inherit;
    border-bottom-right-radius: inherit;
  }
  .inbox-page--todo-focused .todo-group > header > .b_btn:first-child {
    background: transparent;
    border: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
    padding-inline: 0;
    min-width: 0;
    max-width: 100%;
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  @media (prefers-reduced-motion: no-preference) {
    .todo-group-chevron {
      transition: transform 210ms cubic-bezier(0.22, 0.61, 0.36, 1);
    }
  }
  .todo-group-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--ui-layout-16, 16px);
    height: var(--ui-layout-16, 16px);
    flex: 0 0 var(--ui-layout-16, 16px);
    transform: rotate(-90deg);
    transform-origin: center;
  }
  .todo-group-chevron.is-open {
    transform: rotate(0deg);
  }
  .group-focus-icon {
    color: var(--todo-workspace-danger);
  }
  .group-folder-icon {
    color: var(--primary-color);
  }

  .inbox-page--todo-focused :deep(.is-workspace .todo-item__meta .overdue) {
    color: var(--danger-color, #cf3550);
  }
  .inbox-page--todo-focused :deep(.is-list-row .todo-subitems__toggle.b_btn) {
    padding: 0 var(--ui-space-5, 5px);
    height: var(--ui-layout-24, 24px);
    min-height: var(--ui-layout-24, 24px);
    gap: var(--ui-space-6, 6px);
    background: transparent;
    color: var(--desc-color);
    border: 1px solid transparent;
  }
  .inbox-page--todo-focused :deep(.is-list-row .todo-subitems__toggle.b_btn:hover),
  .inbox-page--todo-focused :deep(.is-list-row .todo-subitems__toggle.b_btn[aria-expanded='true']) {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  @media (min-width: 1600px) {
    .todo-sidebar-layout .inbox-workspace-body {
      gap: var(--ui-space-26, 26px);
    }
    .todo-side-panel {
      flex-basis: var(--ui-layout-252, 252px);
      width: var(--ui-layout-252, 252px);
    }
    .todo-summary-card {
      min-height: var(--ui-layout-144, 144px);
    }
    .todo-summary-card__icon {
      width: var(--ui-layout-76, 76px);
      height: var(--ui-layout-76, 76px);
    }
  }
  @media (min-width: 1100px) and (max-width: 1399px) {
    .todo-summary-card {
      gap: var(--ui-space-12, 12px);
      padding: var(--ui-space-15, 15px);
    }
    .todo-summary-card__icon {
      width: var(--ui-layout-48, 48px);
      height: var(--ui-layout-48, 48px);
    }
    .todo-summary-card strong {
      font-size: var(--ui-font-28, 28px);
    }
  }
  .todo-summary-card.is-week .todo-summary-card__icon {
    color: var(--primary-color);
  }
  .inbox-toolbar__todo-views.tab-container {
    gap: var(--ui-space-6, 6px);
    padding: 0;
    background: transparent;
  }
  .inbox-toolbar__todo-views :deep(.tab) {
    min-height: var(--ui-layout-40, 40px);
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    border: 1px solid transparent;
    border-radius: 10px;
    background: var(--todo-workspace-panel);
  }
  .inbox-toolbar__todo-views :deep(.tab.is-active) {
    border-color: var(--primary-color);
    background: var(--todo-navigation-soft-color);
  }
  .inbox-toolbar__todo-tabs {
    flex-wrap: wrap;
  }
  .inbox-page.todo-sidebar-layout .todo-group__items {
    gap: 0;
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .inbox-workspace-main,
  .inbox-content,
  .inbox-page--mobile-todo .inbox-content {
    .workspace-open-surface();
  }
  .resource-inbox-scope {
    .workspace-open-surface();
  }
  .todo-summary-card,
  .resource-inbox-inspector,
  .resource-inbox-entry,
  .inbox-content :deep(.todo-item),
  .inbox-content :deep(.todo-item.is-workspace) {
    .workspace-content-surface();
  }

  .inbox-page--todo-focused .todo-summary-grid {
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-12, 12px);
  }
  .inbox-page--todo-focused .todo-summary-card {
    min-height: var(--ui-layout-76, 76px);
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    gap: var(--ui-space-12, 12px);
  }
  .inbox-page--todo-focused .todo-summary-card__icon {
    width: var(--ui-layout-42, 42px);
    height: var(--ui-layout-42, 42px);
    flex: 0 0 var(--ui-layout-42, 42px);
  }
  .inbox-page--todo-focused .todo-summary-card > div {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    column-gap: var(--ui-space-12, 12px);
    row-gap: var(--ui-space-2, 2px);
    flex: 1;
  }
  .inbox-page--todo-focused .todo-summary-card strong {
    font-size: var(--ui-font-26, 26px);
    line-height: 1.2;
  }
  .inbox-page--todo-focused .todo-summary-card small {
    grid-column: 1 / -1;
  }
  .inbox-page .todo-workspace-filters > .todo-filter-controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
    width: auto;
    margin-left: auto;
  }
  .todo-filter-controls > * {
    width: var(--ui-layout-160, 160px);
  }
  .todo-filter-controls :deep(.select-trigger) {
    border-radius: 10px;
    height: var(--ui-layout-36, 36px);
    min-height: var(--ui-layout-36, 36px);
    box-sizing: border-box;
  }
  .todo-timeline-title {
    font-size: var(--ui-font-16, 16px);
    color: var(--text-color);
  }
  .calendar-tools {
    flex: 1 1 0;
    min-width: 0;
    align-self: flex-start;
  }
  .todo-controls-row.is-mobile .calendar-tools + .todo-workspace-filters {
    align-self: flex-start;
  }
  .matrix-guide.b_btn {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    padding-inline: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .matrix-guide-copy {
    box-sizing: border-box;
    width: min(var(--ui-layout-280, 280px), 82vw);
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
    white-space: normal;
  }
  .inbox-page .todo-controls-row.is-agenda {
    margin-bottom: var(--ui-space-8, 8px);
  }
  .todo-controls-row {
    display: contents;
  }
  .todo-controls-row.is-desktop {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    margin-bottom: var(--ui-space-14, 14px);
    flex-shrink: 0;
  }
  .todo-controls-row.is-desktop .inbox-toolbar {
    min-height: 0;
    margin: 0;
    flex: 0 1 auto;
  }
  .todo-controls-row.is-desktop .inbox-toolbar__todo-tabs {
    gap: var(--ui-space-16, 16px);
  }
  .todo-controls-row.is-desktop .todo-workspace-filters {
    margin: 0 0 0 auto;
    flex-wrap: nowrap;
    gap: var(--ui-space-8, 8px);
  }
  .inbox-page .todo-controls-row.is-desktop .todo-workspace-filters > .resource-tag-filter {
    width: var(--ui-layout-128, 128px);
    min-width: 0;
  }
  .todo-controls-row.is-desktop :deep(.resource-tag-filter__trigger.b_btn) {
    .workspace-filter-trigger();
    height: var(--ui-layout-36, 36px);
    min-height: var(--ui-layout-36, 36px);
    padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    gap: var(--ui-space-6, 6px);
  }
  .todo-controls-row.is-desktop :deep(.resource-tag-filter__trigger-chevron) {
    color: inherit;
  }
  .todo-controls-row.is-desktop :deep(.resource-tag-filter__trigger-copy small) {
    display: none;
  }
  .todo-controls-row.is-desktop :deep(.resource-tag-filter__trigger-copy strong) {
    font-weight: 500;
    font-size: var(--ui-font-13, 13px);
  }
  .todo-controls-row.is-desktop .todo-filter-controls {
    gap: var(--ui-space-8, 8px);
  }
  .todo-controls-row.is-desktop .todo-filter-controls > * {
    width: var(--ui-layout-128, 128px);
  }
  .todo-controls-row.is-desktop :deep(.tab) {
    padding-inline: var(--ui-space-10, 10px);
  }
  .inbox-page .todo-controls-row.is-desktop .todo-workspace-filters > .resource-tag-filter {
    flex: 0 0 var(--ui-layout-128, 128px);
  }
  .todo-controls-row.is-desktop .todo-filter-controls {
    flex: 0 0 auto;
    flex-wrap: nowrap;
  }
  .todo-recent-items {
    display: grid;
  }
  .todo-recent-items > .todo-recent-item {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    width: 100%;
    min-height: var(--ui-layout-44, 44px);
    height: auto;
    line-height: 1.5;
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    margin: 0;
    border: 0;
    border-radius: 0;
    border-top: 1px solid var(--surface-divider-color);
    background: transparent;
    box-shadow: none;
    text-align: left;
  }
  .todo-recent-item > span {
    flex: 1;
    min-width: 0;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .todo-recent-item > small {
    color: var(--desc-color);
    flex-shrink: 0;
  }
  .todo-recent-item:hover {
    background: var(--workspace-panel-bg-color);
  }
  .todo-group > header > small {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .todo-workspace-filters > .todo-overview-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-6, 6px);
    min-height: var(--ui-layout-40, 40px);
    padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 9px;
    background: transparent;
    box-shadow: none;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    white-space: nowrap;
  }
  .todo-workspace-filters > .todo-overview-toggle:hover {
    background: var(--workspace-panel-bg-color);
    color: var(--text-color);
  }
  .todo-workspace-filters > .todo-overview-toggle.is-active {
    color: var(--primary-color);
  }
  .todo-workspace-filters > .todo-overview-toggle:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  .todo-overview-toggle__arrow {
    display: inline-flex;
    transform-origin: center;
  }
  .todo-overview-toggle__arrow.is-open {
    transform: rotate(180deg);
  }
  .todo-side-panel.is-folded {
    width: var(--ui-layout-56, 56px);
    flex-basis: var(--ui-layout-56, 56px);
  }
  @media (min-width: 768px) {
    .inbox-page--todo-focused:not(.inbox-page--embedded) {
      padding-top: 0;
      padding-inline: var(--workspace-gutter);
    }
    .inbox-page--todo-focused .inbox-hero {
      .workspace-compact-header();
      margin: 0;
      flex-wrap: wrap;
      justify-content: flex-start;
      row-gap: var(--ui-space-8, 8px);
      min-width: 0;
    }
    .inbox-page--todo-focused .inbox-hero__heading {
      flex: none;
    }
    .inbox-page--todo-focused .inbox-hero__title-row {
      .workspace-title-row();

      .workspace-title-reset {
        gap: var(--ui-space-8, 8px);
        letter-spacing: inherit;
        &:focus-visible {
          outline: 2px solid var(--workspace-purple-text);
          outline-offset: -2px;
        }
      }
    }
    .inbox-hero__actions {
      margin-left: auto;
    }
    .inbox-page:not(.todo-sidebar-layout) .inbox-hero__actions > :deep(.b_btn) {
      min-height: var(--ui-control-44, 44px);
    }
  }
  .todo-view-label {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    white-space: nowrap;
  }
  .todo-view-switch.tab-container {
    .workspace-view-group();
    border: 0;
  }
  .todo-view-switch :deep(.tab) {
    box-sizing: border-box;
    min-width: 0;
    height: var(--ui-control-30, 30px);
    line-height: 1;
    min-height: 0;
    padding: 0 var(--ui-space-12, 12px);
    border-radius: var(--ui-space-8, 8px);
    color: var(--desc-color);
    border: 1px solid transparent;
  }
  .inbox-page:not(.todo-sidebar-layout) .todo-view-switch :deep(.tab) {
    height: var(--ui-control-38, 38px);
  }
  .inbox-page--todo-focused .todo-view-switch :deep(.tab.is-active) {
    .workspace-view-selected();
  }
  .todo-view-switch :deep(.tab:focus-visible) {
    outline: 2px solid var(--workspace-purple-text);
    outline-offset: -2px;
  }
  .inbox-hero__actions.has-scope {
    flex: 1 0 100%;
    min-width: 0;
  }
  .todo-tablet-scope.b_btn {
    .workspace-filter-trigger();
    margin-right: auto;
    max-width: 32%;
    gap: var(--ui-space-6, 6px);
    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
  .todo-day-context {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-8, 8px);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-13, 13px);
  }
  .inbox-page--todo-focused .todo-group > header {
    min-height: var(--ui-layout-38, 38px);
    padding: var(--ui-space-2, 2px) var(--ui-space-14, 14px);
  }
  .inbox-page--todo-focused .todo-group.is-focus > header {
    background: linear-gradient(105deg, var(--workspace-purple-selected), var(--workspace-canvas));
  }
  .todo-group.is-focus :deep(.group-focus-icon) {
    color: var(--workspace-purple-text);
  }
  .todo-group-chevron {
    order: -1;
  }
  .inbox-page--todo-focused .todo-group > header > .b_btn:first-child {
    font-size: var(--ui-font-15, 15px);
  }
  @media (max-width: 767px) {
    .todo-group__columns {
      display: contents;
      > span {
        display: none;
      }
    }
  }
  @media (min-width: 768px) {
    // 表头和虚拟列表中的普通行、系列行共用列宽，批量选择时一起让出操作列。
    .todo-group {
      --todo-timing-columns: var(--ui-layout-176, 176px) var(--ui-layout-144, 144px);
      --todo-actions-width: var(--ui-layout-30, 30px);
    }
    .is-selection-mode .todo-group {
      --todo-actions-width: 0px;
    }
    .inbox-page--todo-focused .todo-group > header {
      padding-inline: var(--ui-space-16, 16px);
    }
    .todo-group__columns {
      display: grid;
      flex: none;
      grid-template-columns: var(--todo-timing-columns) var(--todo-actions-width);
      column-gap: var(--ui-space-10, 10px);
      align-items: center;
      margin-inline-start: auto;
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      font-weight: 500;
    }
    .todo-group > header .todo-group__columns .todo-process.b_btn {
      margin-inline-start: 0;
      justify-self: end;
    }
  }
  @media (min-width: 768px) and (max-width: 1120px) {
    .todo-group {
      --todo-timing-columns: var(--ui-layout-160, 160px) var(--ui-layout-128, 128px);
    }
  }
  .todo-group > header .todo-process.b_btn,
  .todo-workspace-filters .todo-process.b_btn {
    margin-left: auto;
    padding: 0 var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    gap: var(--ui-space-4, 4px);
    background: transparent;
    color: var(--desc-color);
    white-space: nowrap;
  }
  .todo-workspace-filters .todo-process.b_btn,
  .todo-group > header .todo-process.b_btn:hover {
    color: var(--workspace-purple-text);
  }
  .inbox-page--todo-focused .todo-summary-card {
    min-height: var(--ui-layout-64, 64px);
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
  }
  .inbox-page--todo-focused .todo-summary-card__icon {
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
  }
  .inbox-page--todo-focused .todo-summary-card strong {
    font-size: var(--ui-font-22, 22px);
  }

  .todo-overview-sheet {
    p {
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      margin: var(--ui-space-10, 10px) 0 var(--ui-space-14, 14px);
    }
    div {
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      min-height: var(--ui-layout-52, 52px);
      border-top: 1px solid var(--surface-divider-color);
      font-size: var(--ui-font-14, 14px);
      > span:not(:first-child) {
        color: var(--text-color);
      }
      strong {
        margin-left: auto;
        font-variant-numeric: tabular-nums;
      }
    }
    .is-overdue {
      color: var(--danger-color);
    }
    .is-today {
      color: var(--warning-color);
    }
    .is-week {
      color: var(--workspace-purple-text);
    }
    .is-scheduled {
      color: var(--success-color);
    }
  }
  .todo-controls-row.is-mobile {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    flex: none;
    gap: var(--ui-space-4, 4px);
    margin-bottom: var(--ui-space-10, 10px);
    .inbox-toolbar--todo-primary {
      margin: 0;
      padding: 0;
      flex: 0 1 auto;
      min-width: 0;
      max-width: 100%;
      min-height: 0;
      background: transparent;
      border: none;
      box-shadow: none;
    }
    .inbox-toolbar--todo-primary .todo-status-tabs {
      gap: var(--ui-space-2, 2px);
      max-width: 100%;
      min-height: 0;
      :deep(.tab) {
        padding: 0 var(--ui-space-6, 6px);
        gap: var(--ui-space-4, 4px);
        font-size: var(--ui-font-12, 12px);
      }
    }
    .todo-workspace-filters {
      margin: 0 0 0 auto;
      gap: var(--ui-space-6, 6px);
      flex-wrap: nowrap;
    }
    .todo-filter-controls,
    .todo-toolbar-control--sort {
      flex: none;
      min-width: 0;
      width: var(--ui-layout-34, 34px);
    }
    .todo-toolbar-control--sort {
      :deep(.select-trigger) {
        padding: 0;
        justify-content: center;
        height: var(--ui-layout-34, 34px);
        min-height: var(--ui-layout-34, 34px);
      }
      /* 保持与筛选按钮等高，只扩大排序按钮的触控区域。 */
      :deep(.select-trigger::after) {
        content: '';
        position: absolute;
        inset: calc(50% - var(--ui-control-44, 44px) / 2);
      }
      :deep(.select-prefix) {
        margin-inline-end: 0;
      }
      :deep(.select-text),
      :deep(.select-suffix) {
        display: none;
      }
    }
  }
  .inbox-page--todo-focused .todo-group > header > span {
    min-width: 0;
    padding: 0;
    font-size: var(--ui-font-12, 12px);
    line-height: var(--ui-layout-18, 18px);
    background: transparent;
    color: var(--desc-color);
  }
  .inbox-page--todo-focused .todo-group.is-focus > header > span {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    padding-inline: var(--ui-space-6, 6px);
    border-radius: var(--ui-space-10, 10px);
  }
  .inbox-page.inbox-page--todo-focused .todo-group.todo-recent {
    border: none;
    background: transparent;
    > header {
      background: transparent;
      border: none;
      min-height: var(--ui-layout-32, 32px);
      > .b_btn:first-child {
        color: var(--desc-color);
        font-weight: 500;
        font-size: var(--ui-font-13, 13px);
      }
    }
  }
  @media (max-width: 767px) {
    .inbox-page--mobile-todo .todo-group > header {
      padding-inline: var(--ui-space-10, 10px);
      gap: var(--ui-space-6, 6px);
    }
  }
</style>
