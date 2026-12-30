<template>
  <ResourcePageShell
    class="tag-space-shell"
    :title="t('tagSpace.title')"
    accent="tag"
    layout="workspace"
    :show-header="!bookmark.isMobile"
    compact-header
    title-actionable
    @title-click="resetTagView"
  >
    <template #title-prefix>
      <SvgIcon class="tag-emblem" :src="icon.resource.tagEmblem" size="36" aria-hidden="true" />
    </template>
    <template #meta>
      <span v-if="sidebarTagTotal" class="rail-count" :aria-label="t('tagSpace.resultCount', { count: sidebarTagTotal })">
        {{ sidebarTagTotal }}
      </span>
    </template>
    <template #actions>
      <BTooltip v-if="!isReadOnly" class="rail-create" :title="createDisabledReason" :disabled="!createDisabled">
        <BButton
          type="primary"
          :class="{ 'workspace-header-action': bookmark.isDesktop }"
          :disabled="createDisabled"
          :aria-description="createDisabled ? createDisabledReason : undefined"
          :leading-icon="batchActive ? icon.account.lock : icon.common.plus"
          @click="createTag"
        >{{ t('tagSpace.createTag') }}</BButton>
      </BTooltip>
    </template>
    <div class="tag-space-detail" :aria-busy="detailLoading">
      <div
        v-if="detailLoading"
        v-show="initialHint"
        class="tag-space-workspace tag-space-workspace--skeleton"
        aria-busy="true"
        :aria-label="initialHint"
      >
        <span v-if="initialHint === t('common.stillLoading')" class="tag-initial-status" role="status">{{ initialHint }}</span>
        <aside class="tag-directory-rail tag-directory-rail--skeleton" aria-hidden="true">
          <span class="skeleton-block skeleton-block--directory-label"></span>
          <span class="skeleton-block skeleton-block--directory-search"></span>
          <div class="skeleton-directory-list">
            <div v-for="index in 9" :key="index" class="skeleton-directory-row">
              <span class="skeleton-block skeleton-block--directory-icon"></span>
              <span class="skeleton-block skeleton-block--directory-name"></span>
              <span class="skeleton-block skeleton-block--directory-count"></span>
            </div>
          </div>
        </aside>

        <main class="tag-space-main tag-space-main--skeleton" aria-hidden="true">
          <BCard variant="card" class="skeleton-profile-card">
            <div class="skeleton-profile-identity">
              <span class="skeleton-block skeleton-block--profile-icon"></span>
              <div class="skeleton-profile-copy">
                <span class="skeleton-block skeleton-block--profile-title"></span>
                <span class="skeleton-block skeleton-block--profile-description"></span>
                <span class="skeleton-block skeleton-block--profile-meta"></span>
              </div>
            </div>
          </BCard>

          <BCard variant="card" padding="0" class="skeleton-resources-panel">
            <div class="space-primary-tabs">
              <span v-for="tab in viewTabs" :key="tab.value" class="skeleton-block skeleton-block--tab"></span>
            </div>
            <div class="skeleton-resource-toolbar">
              <div class="skeleton-resource-filters">
                <span v-for="index in 4" :key="index" class="skeleton-block skeleton-block--filter"></span>
              </div>
              <span class="skeleton-block skeleton-block--search"></span>
              <span class="skeleton-block skeleton-block--sort"></span>
            </div>
            <div v-for="groupIndex in 2" :key="groupIndex" class="skeleton-resource-group">
              <div class="skeleton-resource-heading">
                <span class="skeleton-block skeleton-block--group-dot"></span>
                <span class="skeleton-block skeleton-block--group-title"></span>
                <span class="skeleton-block skeleton-block--group-hint"></span>
              </div>
              <span v-for="rowIndex in 2" :key="rowIndex" class="skeleton-row"></span>
            </div>
          </BCard>
        </main>

      </div>

      <BCard v-else-if="detailError || !tag" variant="card" class="detail-state" role="alert">
        <span class="state-symbol"><SvgIcon :src="icon.message.warning" size="24" aria-hidden="true" /></span>
        <strong>{{ t('tagSpace.detailLoadFailedTitle') }}</strong>
        <p>{{ t('tagSpace.detailLoadFailedDesc') }}</p>
        <div class="state-actions">
          <BButton @click="router.replace('/manage/tagMg')">{{ t('tagSpace.backToSpaces') }}</BButton>
          <BButton type="primary" @click="loadDetail()">{{ t('common.retry') }}</BButton>
        </div>
      </BCard>

      <div
        v-else
        class="tag-space-workspace"
      >
        <aside class="tag-directory-rail" :aria-label="t('tagSpace.sidebarTitle')">
          <TagDirectoryBatch
            v-model:active="batchActive"
            v-model:keyword="directoryKeyword"
            v-model:busy="directoryBusy"
            :scope="directoryScope"
            :tags="directorySidebarTags"
            :current-id="requestedTagId"
            :open-branches="expandedDirectoryTags"
            :read-only="isReadOnly || isGuest"
            :disabled="sidebarError || sidebarLoading || tagMutationBusy"
            :delete-disabled="detailRefreshing"
            @deleted="settleDeletedTags"
            @refresh="loadSidebarTags"
          >
            <template #search>
              <BInput
                v-model:value="directoryKeyword"
                :disabled="tagMutationBusy || directoryBusy"
                variant="search"
                class="rail-search"
                clearable
                :placeholder="t('tagSpace.searchPlaceholder')"
              >
                <template #prefix><SvgIcon :src="icon.navigation.search" size="16" aria-hidden="true" /></template>
              </BInput>
            </template>
          </TagDirectoryBatch>
          <div v-if="!batchActive && directorySidebarTags.length" v-auto-scrollbar ref="directoryScrollRef" class="rail-section rail-section--directory">
            <div v-if="sidebarError" class="rail-directory-state" role="alert">
              <span>{{ t('tagSpace.staleError') }}</span>
              <BButton size="small" @click="loadSidebarTags()">{{ t('common.retry') }}</BButton>
            </div>
            <p v-else-if="sidebarLoading && !sidebarTags.length" v-show="directoryHint" class="rail-directory-state" role="status">
              {{ directoryHint }}
            </p>
            <p v-else-if="!directoryTree.rows.length" class="rail-directory-state" role="status">
              {{ t('tagSpace.noMatchTitle') }}
            </p>
            <DirectoryRows v-slot="{ item: sidebarTag, guides, expandable }" :branches="directoryTree.groups">
              <BActionMenu
                :items="tagDirectoryActionItems(sidebarTag)"
                :triggers="tagMenuTriggers"
                placement="right-start"
                :disabled="!bookmark.isDesktop || isReadOnly || detailRefreshing"
                :aria-label="t('tagSpace.tagActions', { name: sidebarTag.name })"
                @select="(action, source) => handleDirectoryTagAction(action, sidebarTag, source)"
              >
                <TagDirectoryBranch
                  :label="sidebarTag.name"
                  :guides="guides"
                  :selected="(switchingTagId || displayedTagId) === sidebarTag.id"
                  :depth="guides.length"
                  :hierarchical="directoryHasHierarchy"
                  :expandable="!directoryKeyword.trim() && expandable"
                  :expanded="expandedDirectoryTags.has(sidebarTag.id)"
                  @toggle="toggleDirectoryTag(sidebarTag.id)"
                >
                  <TagDirectoryRow
                    :label="sidebarTag.shortName || sidebarTag.name"
                    :full-label="sidebarTag.name"
                    :count="sidebarTag.counts.total || (sidebarTag.todoCounts?.total ? t('tagSpace.taskBadge', { count: sidebarTag.todoCounts.total }) : 0)"
                    :count-hint="countHint(sidebarTag)"
                    :icon-src="sidebarTag.iconUrl || icon.resource.tag"
                    :icon-size="15"
                    :active="(switchingTagId || displayedTagId) === sidebarTag.id"
                    @activate="activateTag(sidebarTag.id, openRelatedTag)"
                  />
                </TagDirectoryBranch>
              </BActionMenu>
            </DirectoryRows>
          </div>
        </aside>

        <main class="tag-space-main" :aria-busy="detailRefreshing">
          <BCard as="section" variant="card" padding="0" class="tag-profile-card"
            :class="{ 'with-copy': tag.description || (tag.shortName || tag.name).length > 8 }"
          >
            <img class="tag-illustration" src="@/assets/tagSpace/landscape.webp" alt="" />
            <div class="tag-profile-main">
              <span class="tag-profile-icon" :class="{ 'has-custom-icon': tag.iconUrl && !tagIconLoadError }">
                <img
                  v-if="tag.iconUrl && !tagIconLoadError"
                  :src="tag.iconUrl"
                  alt=""
                  @error="tagIconLoadError = true"
                />
                <SvgIcon v-else :src="icon.resource.tag" size="34" />
              </span>
              <div class="tag-profile-identity">
                <div class="tag-profile-title-row">
                  <h2>
                    <BButton
                      class="tag-title-reset mobile-tag-switcher"
                      :aria-label="`${tag.name} · ${t('tagSpace.switchTag')}`"
                      :disabled="directoryBusy"
                      @click="openMobileTagDirectory"
                    >
                      <span class="mobile-tag-name">{{ tag.shortName || tag.name }}</span>
                      <SvgIcon class="mobile-tag-chevron" :src="icon.noteTree.chevron" size="13" aria-hidden="true" />
                    </BButton>
                    <span class="desktop-tag-title" :title="tag.name">{{ tag.shortName || tag.name }}</span>
                  </h2>
                </div>
                <div class="tag-profile-meta">
                  <template v-if="parentPath">
                    <SvgIcon :src="icon.resource.tag" size="14" aria-hidden="true" />
                    <span :title="tag.name">{{ parentPath }}</span>
                  </template>
                  <span>{{ profileActivityLabel }}</span>
                </div>
              </div>
            </div>
            <p v-if="tag.description" class="tag-description" :title="tag.description">{{ tag.description }}</p>
            <div class="tag-profile-actions">
              <BButton
                v-if="tag.counts.total"
                type="soft"
                size="small"
                :disabled="detailRefreshing"
                :aria-busy="detailRefreshing || undefined"
                @click="openTagInAi"
              >
                <SvgIcon :src="icon.ai.ask" size="16" aria-hidden="true" />
                {{ t('tagSpace.askAi') }}
              </BButton>
              <BButton
                v-if="!isReadOnly"
                class="tag-edit"
                type="ghost"
                :icon-only="bookmark.isMobile && !!tag.counts.total"
                size="small"
                :aria-label="t('tagSpace.editDescription')"
                :title="t('tagSpace.editDescription')"
                :disabled="detailRefreshing || directoryBusy"
                :aria-busy="detailRefreshing || undefined"
                @click="editTag()"
              >
                <SvgIcon :src="icon.table_edit" size="16" aria-hidden="true" />
                <span v-if="!bookmark.isMobile || !tag.counts.total">{{ t('tagSpace.editDescription') }}</span>
              </BButton>
              <BButton
                v-if="tag.formCount"
                :aria-busy="detailRefreshing || undefined"
                size="small"
                :disabled="detailRefreshing"
                @click="router.push({ path: '/toolbox/forms', query: { tagId: tag.id } })"
              >{{ t('collectionForms.tagEntry', { count: tag.formCount }) }}</BButton>
            </div>
          </BCard>

          <BCard class="tag-content" :class="{ 'with-todos': showTodoSide }" padding="0" :inert="detailRefreshing">
            <div class="tag-views">
              <BTabs
                class="space-primary-tabs no-scrollbar"
                :aria-label="t('tagSpace.viewMode')"
                :active-tab="activeTab"
                :options="tabOptions"
                @select="selectTab"
              >
                <template #label="{ tab }">
                  <span class="tab-label">
                    <SvgIcon v-if="!bookmark.isMobile && tab.key" :src="tabIcons[tab.key]" size="16" aria-hidden="true" />
                    {{ tab.label }}
                  </span>
                </template>
              </BTabs>

              <template v-if="bookmark.isDesktop && viewMode === 'resources' && (noTodos || todoCollapsed)">
                <template v-if="noTodos">
                  <BButton
                    v-if="!user.adminContext" class="no-tag-todos" type="text" size="small"
                    :leading-icon="icon.common.plus" :title="t('todoWorkspace.tagTasksHint')" @click="newTodo"
                  >{{ t('tagSpace.addTask') }}</BButton>
                </template>
                <BButton v-else ref="expandButton" type="text" size="small" :aria-expanded="false" @click="setCollapsed(false)">
                  <SvgIcon :src="icon.todoWorkspace.checkSquare" size="16" />
                  {{ t('todoWorkspace.taggedTasks') }}
                  <span v-if="tag.todoCounts?.pending" class="view-count">{{ tag.todoCounts.pending }}</span>
                  <SvgIcon v-else :src="icon.message.success" size="16" />
                  <SvgIcon :src="icon.noteTree.chevron" size="14" />
                </BButton>
              </template>
              <BButton
                v-else
                class="graph-toggle"
                :class="{ 'is-hidden': activeTab !== 'related' }"
                size="small"
                type="ghost"
                :icon-only="bookmark.isMobile"
                :aria-label="t(viewMode === 'graph' ? 'tagSpace.backToRelated' : 'tagSpace.showGraph')"
                :title="t(viewMode === 'graph' ? 'tagSpace.backToRelated' : 'tagSpace.showGraph')"
                @click="setViewMode(viewMode === 'graph' ? 'related' : 'graph')"
              >
                <SvgIcon :src="viewMode === 'graph' ? icon.resource.tag : icon.toolbox.conceptMap" size="18" />
                <span v-if="!bookmark.isMobile">{{ t(viewMode === 'graph' ? 'tagSpace.listLabel' : 'tagSpace.graphLabel') }}</span>
              </BButton>
            </div>

            <BCard v-show="viewMode === 'resources'" as="section" variant="card" padding="0" class="resources-panel">
              <div class="resource-toolbar">
                <div class="resource-tabs no-scrollbar" :aria-label="t('tagSpace.resourceFilters')">
                  <BButton
                    v-for="typeOption in typeOptions"
                    :key="typeOption.value"
                    size="small"
                    class="resource-tab"
                    :class="[`resource-tab--${typeOption.value}`, { 'is-active': activeType === typeOption.value }]"
                    :aria-pressed="activeType === typeOption.value"
                    @click="activeType = typeOption.value"
                  >
                    <span>{{ typeOption.label }}</span>
                    <strong>{{ typeOption.count }}</strong>
                  </BButton>
                </div>
                <div class="resource-controls">
                  <TagScopeControl
                    kind="tag"
                    compact
                    :counts="scopeCounts"
                  />
                  <BInput
                    v-if="!bookmark.isMobile"
                    v-model:value="resourceKeyword"
                    clearable
                    height="32px"
                    variant="search"
                    class="resource-search"
                    :placeholder="t(includeDescendants ? 'generalFields.searchTree' : 'tagSpace.searchInSpace')"
                  >
                    <template #prefix><SvgIcon :src="icon.navigation.search" size="16" /></template>
                  </BInput>
                  <BSelect
                    v-model:value="resourceSort"
                    class="resource-sort"
                    variant="compact"
                    :aria-label="t('inbox.sortTitle')"
                    :leading-icon="icon.cloudSpace.sort"
                    :highlighted="resourceSort !== 'updated'"
                    :options="resourceSortOptions"
                  />
                </div>
              </div>

              <div
                ref="resourceScrollRef"
                v-auto-scrollbar
                class="resource-scroll-region"
                :aria-busy="resourceLoading || resourceLoadingMore"
                :inert="resourceLoading || undefined"
                :class="{ 'is-refreshing': filterHint }"
                @scroll.passive="scheduleResourceAutoLoad"
              >
                <div v-if="resourceError && !resourceItems.length" class="resource-state" role="alert">
                  <span class="state-symbol"><SvgIcon :src="icon.message.warning" size="24" aria-hidden="true" /></span>
                  <strong>{{ t('tagSpace.resourcesLoadFailed') }}</strong>
                  <BButton type="primary" @click="loadResources(true)">{{ t('common.retry') }}</BButton>
                </div>

                <div v-else-if="!resourceLoading && !resourceItems.length" class="resource-state" role="status">
                  <span class="state-symbol"><SvgIcon :src="emptyResources.icon" size="24" aria-hidden="true" /></span>
                  <strong>{{ emptyResources.title }}</strong>
                  <p>{{ emptyResources.hint }}</p>
                  <BButton type="soft" @click="emptyResources.run()">{{ emptyResources.action }}</BButton>
                </div>

                <div v-else class="grouped-resource-stream">
                  <div v-if="displayedFilter && resourceItems.length" class="resource-match">
                    <span role="status">{{ t(displayedKeyword ? 'tagSpace.matchTotal' : 'tagSpace.resultTotal', { count: resultTotal }) }}</span>
                    <BButton type="text" size="small" @click="resetResourceFilters">{{ t('tagSpace.resetResources') }}</BButton>
                  </div>
                  <section v-for="group in resourceGroups" :key="group.type" class="resource-group">
                    <header class="resource-group-heading">
                      <SvgIcon :src="icon.resource[group.type]" :class="'group-' + group.type" size="17" aria-hidden="true" />
                      <strong>{{ group.label }}</strong>
                      <small v-if="group.count != null">{{ group.count }}</small>
                    </header>
                    <div class="resource-stream">
                      <TagSpaceResourceRow
                        v-for="item in group.items"
                        :key="`${item.type}:${item.id}`"
                        :item="item"
                        :current-tag-id="displayedTagId"
                        stream
                        :sort="displayedSort"
                        :keyword="displayedKeyword"
                        @open="openResource"
                      />
                    </div>
                  </section>
                </div>

                <div v-if="resourceError && resourceItems.length" class="inline-error" role="alert">
                  <span>{{ t('tagSpace.staleResourceError') }}</span>
                  <BButton size="small" @click="loadResources(false)">{{ t('common.retry') }}</BButton>
                </div>

                <div
                  v-if="resourceItems.length && (resourceHasMore || resourceLoadingMore)"
                  ref="resourceSentinelRef"
                  class="resource-sentinel"
                  aria-live="polite"
                >
                  <BLoading v-if="moreHint" inline loading :title="moreHint" />
                </div>
              </div>
            </BCard>

            <TagTodoPanel
              v-if="viewMode === 'todos' || (!noTodos && openedTodoTag === tag.id)"
              v-show="viewMode === 'todos' || showTodoSide"
              :key="`todos-${tag.id}`"
              :tag-id="tag.id"
              :side="bookmark.isDesktop"
              ref="todoPanel"
              :counts="tag.todoCounts"
              @counts="tag.todoCounts = $event"
              @collapse="setCollapsed(true)"
              @create="newTodo"
            />
            <RelatedTagPanel
              v-if="relatedTags.length && (viewMode === 'related' || selectedRelation)"
              v-show="viewMode === 'related'"
              :key="tag.id"
              v-model:selected="selectedRelation"
              :tag="tag"
              :tags="relatedTags"
              :directory="sidebarTags"
              :total="relatedTotal"
              :inactive="detailRefreshing || viewMode !== 'related'"
              @open-tag="openRelatedTag"
              @open-resource="openResource"
            />
            <div v-else-if="viewMode === 'related'" class="resource-state resource-state--compact">
              <SvgIcon :src="icon.resource.tag" size="26" aria-hidden="true" />
              <strong>{{ t('tagSpace.relatedEmptyTitle') }}</strong>
              <p>{{ t('tagSpace.relatedEmptyHint') }}</p>
            </div>
            <BCard v-if="viewMode === 'graph'" as="section" variant="card" padding="0" class="graph-panel">
              <div v-if="graphError" class="graph-error" role="alert">
                <span>{{ t('tagSpace.graphLoadFailed') }}</span>
                <BButton size="small" @click="loadGraph">{{ t('common.retry') }}</BButton>
              </div>
              <div class="graph-layout">
                <TagGraphCanvas
                  ref="graphCanvasRef"
                  :nodes="graphData?.nodes || []"
                  :edges="graphData?.edges || []"
                  :loading="graphLoading"
                  :compact="false"
                  :full-height="true"
                  :active-node-id="activeGraphNode?.id"
                  :touch-hint="compactGraph"
                  @node-click="selectGraphNode"
                  @node-dblclick="!compactGraph && openGraphNode($event)"
                  @canvas-click="clearGraphNode"
                >
                  <template #actions>
                    <BButton size="small" type="soft" @click="graphCanvasRef?.resetView()">
                      {{ t('tagGraph.reset') }}
                    </BButton>
                  </template>
                </TagGraphCanvas>
                <TagGraphPanel
                  v-if="!compactGraph"
                  :node="activeGraphNode"
                  :connected-resources="graphConnectedResources"
                  @explore-tag="exploreGraphTag"
                  @open-resource="openGraphNode"
                />
              </div>
            </BCard>
          </BCard>

          <div v-if="switchingHint || filterHint" class="tag-switching-status">
            <BLoading inline loading :title="switchingHint || filterHint" />
          </div>
        </main>

      </div>
    </div>

    <BDrawer
      v-if="compactGraph"
      :open="graphSheetOpen"
      :title="activeGraphNode?.type === 'tag' ? activeGraphNode.label : t('tagSpace.nodeDetails')"
      placement="bottom"
      height="auto"
      body-padding="0"
      show-handle
      @close="clearGraphNode"
    >
      <template v-if="activeGraphNode?.type === 'tag'" #header-leading>
        <SvgIcon :src="activeGraphNode.iconUrl || icon.resource.tag" size="20" aria-hidden="true" />
      </template>
      <TagGraphPanel
        sheet
        class="graph-sheet"
        :node="activeGraphNode"
        :connected-resources="graphConnectedResources"
        @explore-tag="openSheetNode"
        @open-resource="openSheetNode"
      />
    </BDrawer>
    <FilePreview
      v-model:visible="filePreviewVisible"
      :file-info="previewFileInfo"
      @close="filePreviewVisible = false"
    />
    <component
      :is="todoEditor"
      v-if="todoEditor"
      v-model:visible="todoEditorVisible"
      :initial-values="todoInitialValues"
      @saved="inboxStore().refreshCount()"
    />
    <TagEditorDialog
      v-if="tagEditorVisible"
      :key="editingTagId"
      v-model:visible="tagEditorVisible"
      :tag-id="editingTagId"
      @saved="handleTagEditorSaved"
      @deleted="settleDeletedTags"
    />
    <MobileTagDirectoryDrawer
      v-model:open="mobileTagDirectoryVisible"
      :tags="directorySidebarTags"
      :total="sidebarTagTotal"
      :current-tag-id="displayedTagId"
      :switching-tag-id="switchingTagId"
      :loading="sidebarLoading"
      :error="sidebarError"
      :read-only="isReadOnly"
      :batch-read-only="isGuest"
      :scope="directoryScope"
      :batch-disabled="tagMutationBusy || directoryBusy"
      :delete-disabled="detailRefreshing"
      @deleted="settleDeletedTags"
      @select="openRelatedTag"
      @create="createTag"
      @retry="loadSidebarTags"
    />
    <MobilePageActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobilePageActionsOpen"
      :title="t('common.more')"
      :actions="mobilePageActions"
      @action="handleMobilePageAction"
    />
    <BDrawer
      :open="tagAiVisible"
      :title="t('tagManage.aiSkillTitle')"
      width="min(var(--ui-layout-520,520px),100vw)"
      panel-class="reviewDrawer"
      body-padding="0"
      mobile-full-screen
      @close="tagAiVisible = false"
    >
      <template #header-leading><SvgIcon class="drawerMark" :src="icon.ai.organize" size="23" /></template>
      <div class="drawerScroll" :class="{ reading: tagReading }" v-auto-scrollbar>
        <ReviewScope
          surface="tag_detail" :items="[]" :tag-name="tag?.shortName || tag?.name"
          :count="tag?.counts.total" :tag-icon="tagIconLoadError ? undefined : tag?.iconUrl"
        />
        <AiSkillPanel
          :key="`tag-ai:${requestedTagId}`"
          v-if="tagAiVisible && tagFollow"
          :review="tagFollow"
          class="surface askSection"
          :show-header="false"
          @turn="tagReading = $event"
          :title="t('materialReview.tagAsk')"
          :description="t('tagManage.aiSkillDescription')"
          skill-id="tag.ask"
          prompt-key="question"
          :placeholder="t('tagManage.aiQuestionPlaceholder')"
          surface="tag_detail"
          :resource-refs="tagAiResourceRefs"
          :scope-resource-count="tag?.counts.total || 0"
          :actions="tagAiActions"
          :disabled="detailRefreshing || !tagAiResourceRefs.length"
          :prompt-disabled="tagAskOverLimit"
          :empty-text="
            !tagAiResourceRefs.length
              ? t('tagManage.aiNoResources')
              : tagAskOverLimit
                ? t('tagManage.aiAskLimit', { count: TAG_ASK_MAX_RESOURCES })
                : ''
          "
          show-prompt
          streaming
          clear-prompt-on-send
          :show-grounding="false"
        >
          <template #result="{ response, result, typing }">
            <div class="tag-ai-result">
              <div class="tag-ai-result__tools">
                <BButton
                  type="ghost"
                  size="inline"
                  :leading-icon="icon.ai.maximize"
                  @click="openExpandedTagAnswer(response)"
                >
                  {{ t('ai.maximize') }}
                </BButton>
                <BButton
                  type="ghost"
                  size="inline"
                  :leading-icon="icon.toolbox.copy"
                  @click="copyTagAiAnswer(response)"
                >
                  {{ t('ai.copy') }}
                </BButton>
                <BButton
                  v-if="canSaveTagAiResponse(response) && !isReadOnly"
                  size="inline"
                  type="soft"
                  :leading-icon="icon.resource.note"
                  :loading="creatingTagNote"
                  :disabled="creatingTagNote"
                  @click="createNoteFromTagAnalysis(response)"
                >
                  {{ t('aiSkills.saveAsNote') }}
                </BButton>
              </div>
              <AiSkillResultContent :result="result" :show-grounding="false" :typing="typing" />
            </div>
          </template>
        </AiSkillPanel>

        <section v-if="!tagReading" class="tagSources">
          <div class="sectioncap">
            <h2><SvgIcon :src="icon.ai.materials" size="19" />{{ t('tagSpace.askScope') }}</h2>
            <small>{{ tagPreview.length }} / {{ tag?.counts.total }}</small>
          </div>
          <p class="source-scope">{{ t('tagSpace.askScopeHint') }}</p>
          <div v-if="tagPreview.length" class="sourceList surface">
            <div v-for="item in tagPreview" :key="item.type + item.id" class="sourceRow">
              <SvgIcon :src="icon.resource[item.type]" :class="'source-' + item.type" size="17" />
              <span>{{ item.title || t('inbox.untitled') }}</span
              ><small>{{ t('resourceOutcome.type.' + item.type) }}</small>
            </div>
          </div>
        </section>
      </div>
      <div ref="tagFollow" class="reviewFollow" />
    </BDrawer>
    <BModal
      v-model:visible="tagAiExpandedVisible"
      :title="t('tagManage.aiSkillTitle')"
      :show-footer="false"
      width="min(var(--ui-layout-920, 920px), calc(100vw - 32px))"
      height="min(var(--ui-layout-760, 760px), calc(100vh - 48px))"
      content-class="tag-ai-preview-modal__content"
    >
      <div v-if="expandedTagAiResponse?.result" class="tag-ai-preview">
        <div class="tag-ai-preview__tools">
          <small v-if="expandedTagCounts" class="tag-ai-preview__scope">{{ t('tagManage.aiReadingScope', expandedTagCounts) }}</small>
          <BButton type="ghost" size="inline" :leading-icon="icon.toolbox.copy" @click="copyTagAiAnswer(expandedTagAiResponse)">
            {{ t('ai.copy') }}
          </BButton>
          <BButton
            v-if="canSaveTagAiResponse(expandedTagAiResponse) && !isReadOnly"
            size="inline"
            type="soft"
            :leading-icon="icon.resource.note"
            :loading="creatingTagNote"
            :disabled="creatingTagNote"
            @click="createNoteFromTagAnalysis(expandedTagAiResponse)"
          >
            {{ t('aiSkills.saveAsNote') }}
          </BButton>
        </div>
        <div class="tag-ai-preview__body">
          <AiSkillResultContent :result="expandedTagAiResponse.result" :show-grounding="false" />
        </div>
      </div>
    </BModal>
  </ResourcePageShell>
</template>

<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import type { TagSpaceDetailResponse, TagSpaceResourceListResponse, TagSpaceListResponse } from '@/api/tagSpace';

  const directoryEntry = createRecentPageRead<TagSpaceListResponse>(RESOURCE_ENTRY_MAX_AGE_MS);
  const detailEntry = createRecentPageRead<TagSpaceDetailResponse>(RESOURCE_ENTRY_MAX_AGE_MS);
  const resourcesEntry = createRecentPageRead<TagSpaceResourceListResponse>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

<script setup lang="ts">
  import { getTagViewPreference, type TagSpaceViewMode } from '@/utils/preferences';
  import DirectoryRows from '@/components/workspace/DirectoryRows.vue';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import TagTodoPanel from '@/components/todo/TagTodoPanel.vue';
  import useTodoStore from '@/store/todo';
  import { shallowRef, computed, onActivated, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { mergeTagResources } from './mergeTagResources';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import { apiBasePost } from '@/http/request.ts';
  import {
    RELATED_TAG_PAGE_SIZE,
    fetchTagSpace,
    fetchTagSpaceResources,
    fetchTagSpaces,
    type RelatedTagSummary,
    type TagSpaceCounts,
    type TagSpaceResourceFilter,
    type TagSpaceResourceItem,
    type TagSpaceResourceSort,
    type TagSpaceSummary,
  } from '@/api/tagSpace';
  import { fetchTagGraph, type TagGraphNode, type TagGraphResponse } from '@/api/tagGraph';
  import { openBookmarkUrl } from '@/utils/openBookmark';
  import { forgetTagSpaceId, readLastTagSpaceId, rememberTagSpaceId } from '@/utils/tagSpaceNavigation';
  import icon from '@/config/icon';
  import { resourceActionMenu } from '@/utils/resourceActionMenu';
  import { isLatestNavigation } from '@/utils/routePending';
  import { buildResourceReadScope, resourceEntryKey } from '@/utils/resourceReadScope';
  import TagDirectoryBatch from '@/components/tagSpace/TagDirectoryBatch.vue';
  import { blockGuestWrite, useGuestGuard } from '@/composables/useGuestGuard';
  import { isResourceAccessFailure, useResourceLoginPrompt } from '@/composables/useResourceLoginPrompt';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type {
    BActionMenuItem,
    BActionMenuSource,
    BActionMenuTrigger,
  } from '@/components/base/BasicComponents/actionMenu';
  import { useTagDeletion } from '@/composables/useTagDeletion';
  import TagGraphPanel from '@/components/tagGraph/TagGraphPanel.vue';
  import TagScopeControl from '@/components/workspace/TagScopeControl.vue';
  import TagDirectoryRow from '@/components/tagSpace/TagDirectoryRow.vue';
  import TagDirectoryBranch from '@/components/tagSpace/TagDirectoryBranch.vue';
  import { useTagDirectoryTree } from '@/composables/useTagDirectoryTree';
  import MobileTagDirectoryDrawer from '@/components/tagSpace/MobileTagDirectoryDrawer.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import RelatedTagPanel from './RelatedTagPanel.vue';
  import TagSpaceResourceRow from '@/components/tagSpace/TagSpaceResourceRow.vue';
  import TagEditorDialog from '@/components/manage/tagEditMg/TagEditorDialog.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import ReviewScope from '@/components/aiSkills/review/ReviewScope.vue';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import { tagReadingCounts } from '@/utils/aiSkillPresentation';
  import AiSkillResultContent from '@/components/aiSkills/AiSkillResultContent.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import {
    AI_TAG_MAX_RESOURCES,
    type AiSkillResourceRef,
    type AiSkillResponse,
  } from '@lightnote/shared/ai-skill-protocol';
  import type { BaseOptions } from '@/config/bookmarkCfg.ts';
  import { bookmarkStore, inboxStore, useUserStore } from '@/store';
  import { recordOperation } from '@/api/commonApi';
  import { clearGlobalSearchCache } from '@/api/search';
  import { persistAiMarkdownResultAsNote } from '@/utils/aiNoteDraft';
  import { stripAiAnalysisCitations } from '@/utils/aiAnalysisContent';
  import { recordAiSkillApplied } from '@/api/aiTelemetry';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { createMobileResourceHubActions, mobileCreateAction, mobileResourceHubPath } from '@/utils/mobileResourceHubActions';

  const FilePreview = defineAsyncComponent(() => import('@/components/FilePreview.vue'));
  const TagGraphCanvas = defineAsyncComponent(() => import('@/components/tagGraph/TagGraphCanvas.vue'));
  const route = useRoute();
  const router = useRouter();
  const reportResourceLogin = useResourceLoginPrompt();
  const { t, locale } = useI18n();
  const bookmark = bookmarkStore();
  const user = useUserStore();

  const tag = ref<TagSpaceSummary | null>(null);
  const relatedTags = ref<RelatedTagSummary[]>([]);
  const relatedTotal = ref(0);
  const selectedRelation = ref<RelatedTagSummary>();
  const tagIconLoadError = ref(false);
  const detailLoading = ref(true);
  const detailRefreshing = ref(false);
  const detailError = ref(false);
  const switchingTagId = ref('');

  const viewMode = ref<TagSpaceViewMode>('resources');
  const sidebarTags = ref<TagSpaceSummary[]>([]);
  const directoryKeyword = ref('');
  const directoryScope = computed(() => buildResourceReadScope(user));
  const { isGuest } = useGuestGuard();
  const batchActive = ref(false);
  const directoryBusy = ref(false);
  const sidebarTotal = ref(0);
  const sidebarLoading = ref(false);
  const sidebarError = ref(false);
  const mobileTagDirectoryVisible = ref(false);
  const mobilePageActionsOpen = ref(false);
  const activeType = ref<TagSpaceResourceFilter>('all');
  const resourceSort = ref<TagSpaceResourceSort>('updated');
  const resourceKeyword = ref('');
  const resourceItems = ref<TagSpaceResourceItem[]>([]);
  // The tag scope includes all types, even when the main list is filtered.
  const tagPreview = ref<TagSpaceResourceItem[]>([]);
  const resultCounts = ref<TagSpaceCounts>();
  const resultTotal = ref(0);
  const displayedKeyword = ref('');
  const displayedFilter = ref(false);
  const resourcePage = ref(1);
  const resourceHasMore = ref(false);
  const resourceLoading = ref(false);
  const resourceLoadingMore = ref(false);
  const resourceError = ref(false);
  const displayedSort = ref<TagSpaceResourceSort>('updated');
  const initialHint = useLoadingHint(() => detailLoading.value);
  const switchingHint = useLoadingHint(() => detailRefreshing.value);
  const directoryHint = useLoadingHint(() => sidebarLoading.value && !sidebarTags.value.length);
  const resourceDebounce = ref<number>();
  const filterHint = useLoadingHint(
    () => resourceLoading.value && !resourceDebounce.value && !detailRefreshing.value && viewMode.value === 'resources',
  );
  const moreHint = useLoadingHint(() => resourceLoadingMore.value, 'tagSpace.loadingMore');
  const resourceScrollRef = ref<HTMLElement | null>(null);
  const directoryScrollRef = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(resourceScrollRef);
  useDensityScrollAnchor(directoryScrollRef);
  const resourceSentinelRef = ref<HTMLElement | null>(null);
  const filePreviewVisible = ref(false);
  const previewFileInfo = ref<any>({});
  const tagAiVisible = ref(false);
  const tagFollow = ref<HTMLElement|null>(null);
  const tagReading = ref(false);
  const tagAiExpandedVisible = ref(false);
  const expandedTagAiResponse = ref<AiSkillResponse | null>(null);
  const expandedTagCounts = computed(() => tagReadingCounts(expandedTagAiResponse.value?.coverage));
  const creatingTagNote = ref(false);
  const tagEditorVisible = ref(false);
  const editingTagId = ref('');
  const tagMutationBusy = ref(false);
  const createDisabled = computed(() => batchActive.value || directoryBusy.value || tagMutationBusy.value);
  const createDisabledReason = computed(() => t(batchActive.value ? 'tagSpace.createAfterBatch' : 'tagSpace.createAfterUpdate'));
  const graphLoading = ref(false);
  const graphError = ref(false);
  const graphData = ref<TagGraphResponse | null>(null);
  const activeGraphNode = ref<TagGraphNode | null>(null);
  const compactGraph = computed(() => bookmark.screenWidth <= 900);
  const graphSheetOpen = ref(false);
  function clearGraphNode() {
    graphSheetOpen.value = false;
    activeGraphNode.value = null;
  }
  function selectGraphNode(node: TagGraphNode) {
    activeGraphNode.value = node;
    graphSheetOpen.value = compactGraph.value;
  }
  async function openSheetNode(node: TagGraphNode) {
    const origin = displayedTagId.value;
    await closeCurrentMobileOverlayThen(clearGraphNode, () => {
      if (origin === displayedTagId.value && viewMode.value === 'graph') return openGraphNode(node);
    });
  }
  watch([compactGraph, viewMode, () => route.params.id], () => { graphSheetOpen.value = false; });
  const graphCanvasRef = ref<InstanceType<typeof TagGraphCanvas> | null>(null);
  let detailSequence = 0;
  let sidebarSequence = 0;
  let resourceSequence = 0;
  let graphSequence = 0;
  let suppressResourceWatch = false;
  let resourceObserver: IntersectionObserver | null = null;
  let resourceAutoLoadFrame = 0;
  const TAG_ASK_MAX_RESOURCES = AI_TAG_MAX_RESOURCES;

  const includeDescendants = computed(() => user.preferences.tagIncludeDescendants === true);
  // Only the browsing surface expands. The original detail and AI context stay direct.
  const treeCounts = ref<Record<string, TagSpaceCounts>>({});
  const currentTreeCounts = computed(() => tag.value && treeCounts.value[tag.value.id]);
  const resourceCounts = computed(() =>
    (includeDescendants.value && currentTreeCounts.value) || tag.value?.counts,
  );
  const scopeCounts = computed(() => {
    if (!tag.value || sidebarLoading.value || sidebarError.value) return null;
    const direct = tag.value.counts.total;
    return { direct, total: currentTreeCounts.value?.total ?? direct };
  });
  function countHint(item: TagSpaceSummary & { directTotal?: number }) {
    const total = treeCounts.value[item.id]?.total;
    return total === undefined ? '' : t('generalFields.countHint', { direct: item.directTotal ?? item.counts.total, total });
  }
  const overviewMetrics = computed(() => [
    { key: 'bookmark' as const, label: t('tagSpace.bookmark'), value: resourceCounts.value?.bookmark || 0 },
    { key: 'note' as const, label: t('tagSpace.note'), value: resourceCounts.value?.note || 0 },
    { key: 'file' as const, label: t('tagSpace.file'), value: resourceCounts.value?.file || 0 },
  ]);
  const typeOptions = computed(() => [
    { value: 'all' as const, label: t('inbox.all'), count: resourceCounts.value?.total || 0 },
    ...overviewMetrics.value.map((metric) => ({
      value: metric.key,
      label: metric.label,
      count: metric.value,
    })),
  ]);
  const displayedTagId = computed(() => String(tag.value?.id || '').trim());
  // 路由一旦切换就立即重建问答面板，中止旧标签仍在执行的请求；
  // displayedTagId 会等新详情返回后才更新，不能作为取消边界。
  const requestedTagId = computed(() => currentTagId());
  const sidebarTagTotal = computed(() => sidebarTotal.value || Math.max(sidebarTags.value.length, tag.value ? 1 : 0));
  const directorySidebarTags = computed(() => {
    const tags = new Map(sidebarTags.value.map((item) => [String(item.id), item]));
    if (tag.value && !tags.has(displayedTagId.value)) tags.set(displayedTagId.value, tag.value);
    return [...tags.values()].map(item => {
      if (tag.value && item.id === displayedTagId.value) item = tag.value;
      const counts = includeDescendants.value && treeCounts.value[item.id];
      return counts ? { ...item, counts, directTotal: item.counts.total } : item;
    });
  });
  const {
    visibleTree: directoryTree,
    hasHierarchy: directoryHasHierarchy,
    expanded: expandedDirectoryTags,
    toggleBranch: toggleDirectoryTag,
    activateTag,
  } = useTagDirectoryTree({
    tags: () => directorySidebarTags.value,
    keyword: () => directoryKeyword.value,
    activeId: () => switchingTagId.value || displayedTagId.value,
  });
  const resourceGroups = computed(() => {
    return overviewMetrics.value
      .map(({ key, label, value }) => ({
        type: key,
        label,
        count: resultCounts.value?.[key] ?? (displayedKeyword.value ? undefined : value),
        items: resourceItems.value.filter((item) => item.type === key),
      }))
      .filter((group) => group.items.length > 0);
  });
  const tagMenuTriggers: BActionMenuTrigger[] = ['hover', 'contextmenu'];
  const parentPath = computed(() => {
    const current = tag.value;
    if (!current?.shortName || !current.name.endsWith(current.shortName)) return '';
    return current.name.slice(0, -current.shortName.length).replace(/\s*\/\s*$/, '');
  });
  const profileActivityLabel = computed(() => {
    const raw = tag.value?.lastActivityTime;
    if (!raw) return t('tagSpace.noActivity');
    const date = new Date(String(raw).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return t('tagSpace.hasActivity');
    return t('tagSpace.lastUpdatedAt', {
      time: new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' }).format(date),
    });
  });
  const activeTab = computed(() => viewMode.value === 'graph' ? 'related' : viewMode.value);
  const noTodos = computed(() => tag.value?.todoCounts?.total === 0);
  const taskOnly = computed(() => resourceCounts.value?.total === 0 && !!tag.value?.todoCounts?.total);
  const emptyResources = computed(() => {
    if (displayedKeyword.value) return {
      icon: icon.navigation.search,
      title: t('tagSpace.noResourceMatch'),
      hint: t('tagSpace.noResourceMatchHint'),
      action: t('tagSpace.clearSearch'),
      run: () => { resourceKeyword.value = ''; },
    };
    const type = activeType.value;
    if (type !== 'all' && resourceCounts.value?.total) return {
      icon: icon.resource[type],
      title: t('tagSpace.emptyType', { type: t(`tagSpace.${type}`) }),
      hint: t('tagSpace.otherTypes', { count: resourceCounts.value.total }),
      action: t('tagSpace.allResources'),
      run: () => { activeType.value = 'all'; },
    };
    const revealTasks = taskOnly.value && (!bookmark.isDesktop || todoCollapsed.value);
    return {
      icon: taskOnly.value ? icon.ai.materials : icon.resource.tag,
      title: t(taskOnly.value ? 'tagSpace.noMaterials' : 'tagSpace.noResources'),
      hint: taskOnly.value ? t('tagSpace.taskCount', { count: tag.value?.todoCounts?.total ?? 0 }) : t('tagSpace.noResourcesHint'),
      action: t(revealTasks ? 'tagSpace.showTasks' : 'tagSpace.organizeResources'),
      run: () => {
        if (!revealTasks) void router.push('/search');
        else if (bookmark.isDesktop) void setCollapsed(false);
        else setViewMode('todos');
      },
    };
  });
  const todoCollapsed = ref(false);
  const todoPanel = ref<InstanceType<typeof TagTodoPanel>>();
  const expandButton = ref<InstanceType<typeof BButton>>();
  const showTodoSide = computed(() => bookmark.isDesktop && viewMode.value === 'resources' && !noTodos.value && !todoCollapsed.value);
  watch(displayedTagId, () => { todoCollapsed.value = false; });
  async function setCollapsed(value: boolean) {
    todoCollapsed.value = value;
    await nextTick();
    if (value) expandButton.value?.$el.focus();
    else todoPanel.value?.focusCollapse();
    scheduleResourceAutoLoad();
  }

  const todoEditor = shallowRef<typeof import('@/components/todo/TodoEditorModal.vue')['default']>();
  const todoEditorVisible = ref(false);
  const todoInitialValues = ref<{ tagIds: string[] }>();
  async function newTodo() {
    const target = tag.value;
    if (!target || user.adminContext || detailRefreshing.value) return;
    try {
      todoEditor.value ??= (await import('@/components/todo/TodoEditorModal.vue')).default;
      await nextTick();
      if (target !== tag.value || user.adminContext || detailRefreshing.value || todoEditorVisible.value) return;
      todoInitialValues.value = { tagIds: [target.id] };
      todoEditorVisible.value = true;
    } catch {
      message.error(t('todoWorkspace.loadFailed'));
    }
  }
  // 首次查看资料时再加载，切换到相关标签不丢失待办的状态和滚动位置。
  const openedTodoTag = ref<string>();
  watch([() => showTodoSide.value || viewMode.value === 'todos', () => tag.value?.id], ([visible, id]) => {
    if (visible) openedTodoTag.value = id;
  });
  watch(() => bookmark.isDesktop, (desktop) => {
    if (desktop && viewMode.value === 'todos') setViewMode('resources');
  });
  const tabIcons: Record<string, string> = {
    resources: icon.ai.materials,
    todos: icon.todoWorkspace.checkSquare,
    related: icon.resource.tag,
  };
  const viewTabs = computed<Array<{ value: TagSpaceViewMode; label: string; count: number }>>(() => [
    { value: 'resources', label: t(bookmark.isMobile ? 'tagSpace.mobileResources' : 'tagSpace.relatedResourcesTab'), count: resourceCounts.value?.total || 0 },
    ...(bookmark.isDesktop ? [] : [{
      value: 'todos' as const,
      label: t(bookmark.isMobile ? 'tagSpace.mobileTodos' : 'todoWorkspace.taggedTasks'),
      count: tag.value?.todoCounts?.total || 0,
    }]),
    { value: 'related', label: t(bookmark.isMobile ? 'tagSpace.mobileRelated' : 'tagSpace.relatedTagsTab'), count: relatedTotal.value },
  ]);
  const tabOptions = computed(() => viewTabs.value.map(({ value, label, count }) => ({ key: value, label, badge: count })));
  function selectTab(key: string) {
    const option = viewTabs.value.find(tab => tab.value === key);
    if (option) setViewMode(option.value);
  }
  const resourceSortOptions = computed<BaseOptions[]>(() => [
    { value: 'updated', label: t('tagSpace.sortByUpdated') },
    { value: 'added', label: t('tagSpace.sortByAdded') },
  ]);
  const isReadOnly = computed(() => user.adminContext?.mode === 'readonly');
  const mobilePageActions = computed<MobilePageActionItem[]>(() => [
    ...(!isReadOnly.value ? [mobileCreateAction(t, 'tag')] : []),
    ...createMobileResourceHubActions(t),
  ]);
  useMobileTopBar(['tagDetail'], {
    onBack: leaveTagView,
    onTitleClick: resetTagView,
    onAuxiliaryAction: () => (mobilePageActionsOpen.value = true),
    auxiliaryActionLabel: () => t('common.more'),
    auxiliaryActionIcon: () => icon.common.more,
  });
  function leaveTagView() {
    if (window.history.state?.back) router.back();
    else void router.replace('/home');
  }
  function resetResourceFilters() {
    activeType.value = 'all';
    resourceSort.value = 'updated';
    resourceKeyword.value = '';
  }
  async function resetTagView() {
    resetResourceFilters();
    selectedRelation.value = undefined;
    viewMode.value = 'resources';
    activeGraphNode.value = null;
    await nextTick();
    resourceScrollRef.value?.scrollTo({ top: 0 });
    document.querySelector<HTMLElement>('.tag-space-main')?.scrollTo({ top: 0 });
  }
  function handleMobilePageAction(action: MobilePageActionItem) {
    if (action.key === 'create') return createTag();
    const path = mobileResourceHubPath(action.key);
    if (path) void router.push(path);
  }
  const tagAiResourceRefs = computed<AiSkillResourceRef[]>(() =>
    displayedTagId.value && Number(tag.value?.counts.total || 0) > 0 ? [{ type: 'tag', id: displayedTagId.value }] : [],
  );
  const tagAskOverLimit = computed(() => Number(tag.value?.counts.total || 0) > TAG_ASK_MAX_RESOURCES);
  const tagAiActions = computed(() =>
    tagAiResourceRefs.value.length
      ? [
          {
            id: 'summarize',
            disabled: tagAskOverLimit.value,
            label: t('tagManage.aiSummarize'),
            skillId: 'tag.analyze',
            input: {
              instruction: t('tagManage.aiSummarizeInstruction'),
            },
          },
        ]
      : [],
  );
  const graphConnectedResources = computed(() => {
    if (!activeGraphNode.value || !graphData.value) return [];
    const linkedIds = new Set<string>();
    graphData.value.edges.forEach((edge) => {
      if (edge.source === activeGraphNode.value?.id) linkedIds.add(edge.target);
      if (edge.target === activeGraphNode.value?.id) linkedIds.add(edge.source);
    });
    return graphData.value.nodes.filter((node) => linkedIds.has(node.id) && node.type !== 'tag');
  });

  function currentTagId() {
    return String(route.params.id || '').trim();
  }

  function loadSidebarTags() {
    return readDirectory(false);
  }

  async function readDirectory(entry: boolean) {
    const key = resourceEntryKey(user, locale.value);
    const recent = entry && directoryEntry.peek(key);
    if (recent) {
      sidebarTags.value = recent.items;
      sidebarTotal.value = recent.overview?.tagTotal ?? recent.total ?? recent.items.length;
      treeCounts.value = { ...recent.treeCounts };
    }
    const sequence = ++sidebarSequence;
    sidebarLoading.value = true;
    sidebarError.value = false;
    try {
      const collected = new Map<string, TagSpaceSummary>();
      let page = 1;
      let hasMore = true;
      let expected: number | undefined;
      let totals: Record<string, TagSpaceCounts> = {};
      while (hasMore) {
        const read = () => fetchTagSpaces({
          sort: 'default',
          includeEmpty: true,
          includeMetadata: page === 1,
          includeTreeCounts: page === 1,
          page,
          pageSize: 50,
        });
        // 后续页仍由当前目录实例串行读取，避免退出后继续拉完整个目录。
        const result = page === 1 ? await directoryEntry.read(key, read, !entry) : await read();
        if (sequence !== sidebarSequence) return;
        if (page === 1) totals = result.treeCounts ?? {};
        const previousSize = collected.size;
        result.items.forEach((item) => collected.set(String(item.id), item));
        const total = result.overview?.tagTotal ?? result.total;
        if (total !== undefined) expected = total;
        hasMore = result.hasMore;
        if (hasMore && (!result.items.length || collected.size === previousSize)) {
          throw new Error('Tag directory pagination made no progress');
        }
        page += 1;
      }
      if (expected !== undefined && expected !== collected.size) throw new Error('Incomplete tag directory');
      treeCounts.value = { ...totals };
      sidebarTotal.value = collected.size;
      sidebarTags.value = [...collected.values()];
    } catch (error) {
      if (sequence !== sidebarSequence) return;
      sidebarError.value = true;
      batchActive.value = false;
      console.warn('[tag-space] failed to load detail directory', error);
    } finally {
      if (sequence === sidebarSequence) sidebarLoading.value = false;
    }
  }

  function openMobileTagDirectory() {
    batchActive.value = false;
    mobileTagDirectoryVisible.value = true;
    if (!sidebarTags.value.length && !sidebarLoading.value) void loadSidebarTags();
  }

  function setResultSummary(result: TagSpaceResourceListResponse | null) {
    displayedKeyword.value = resourceKeyword.value.trim();
    displayedFilter.value = !!displayedKeyword.value || activeType.value !== 'all' || resourceSort.value !== 'updated';
    resultCounts.value = result?.matchedCounts;
    resultTotal.value = result?.total ?? 0;
  }
  function entryMode() {
    if (!bookmark.isDesktop && taskOnly.value && !resourceError.value) return 'todos';
    return getTagViewPreference(user.preferences.tagView);
  }

  function displayTag(detail: TagSpaceDetailResponse, resources: TagSpaceResourceListResponse | null, subtree: boolean) {
    tag.value = detail.tag;
    if (resources?.counts) treeCounts.value[detail.tag.id] = resources.counts;
    relatedTags.value = detail.relatedTags || [];
    relatedTotal.value = detail.relatedTotal ?? relatedTags.value.length;
    setResultSummary(resources);
    resourceItems.value = mergeTagResources([], resources?.items || []);
    tagPreview.value = subtree ? [] : resourceItems.value;
    resourcePage.value = resources?.page || 1;
    resourceHasMore.value = Boolean(resources?.hasMore);
    resourceError.value = !resources;
  }

  async function loadDetail(options: { force?: boolean; entry?: boolean } = {}) {
    const tagId = currentTagId();
    if (!tagId) return;
    // 快速切回当前展示的标签时，仍要让先前目标的在途响应失效。
    if (!options.force && displayedTagId.value === tagId && !switchingTagId.value) return;

    const subtree = includeDescendants.value;
    const key = resourceEntryKey(user, locale.value, tagId, subtree);
    const recent = options.entry && detailEntry.peek(key);
    const page = options.entry && resourcesEntry.peek(key);
    const restored = Boolean(recent && page);
    if (recent && page) {
      displayTag(recent, page, subtree);
      setViewMode(entryMode());
    }
    const previousTagId = displayedTagId.value;
    const path = route.fullPath;
    const preserveContent = Boolean(tag.value);
    const sequence = ++detailSequence;
    cancelResourceDebounce();
    detailLoading.value = !preserveContent;
    detailRefreshing.value = preserveContent && !restored;
    switchingTagId.value = preserveContent && previousTagId !== tagId ? tagId : '';
    detailError.value = false;
    const initialResources = ++resourceSequence;
    // 丢弃在途续页。回退后由列表观察器按原页码重新判断是否需要续页。
    resourceLoadingMore.value = false;
    if (!restored) {
      graphSequence += 1;
      graphLoading.value = false;
    }
    suppressResourceWatch = !restored;
    disconnectResourceObserver();
    tagAiVisible.value = false;
    tagAiExpandedVisible.value = false;
    expandedTagAiResponse.value = null;
    filePreviewVisible.value = false;
    if (!preserveContent) {
      tag.value = null;
      relatedTags.value = [];
      relatedTotal.value = 0;
      selectedRelation.value = undefined;
      tagIconLoadError.value = false;
      graphData.value = null;
      activeGraphNode.value = null;
      resourceItems.value = [];
      resourceHasMore.value = false;
      resourceLoading.value = false;
      resourceLoadingMore.value = false;
      resourceError.value = false;
    }
    if (!sidebarTags.value.length && !sidebarLoading.value) void readDirectory(Boolean(options.entry));

    try {
      const [detailResult, resourcesResult] = await Promise.allSettled([
        detailEntry.read(key, () => fetchTagSpace(tagId, RELATED_TAG_PAGE_SIZE, { relatedOrder: 'shared' }), !options.entry),
        resourcesEntry.read(key, () => fetchTagSpaceResources({
          id: tagId,
          includeDescendants: subtree,
          groupByType: true,
          keyword: '',
          type: 'all',
          sort: 'updated',
          page: 1,
          pageSize: 20,
        }), !options.entry),
      ]);
      if (sequence !== detailSequence) return;

      if (detailResult.status === 'rejected') throw detailResult.reason;
      const detail = detailResult.value;
      const resources = resourcesResult.status === 'fulfilled' ? resourcesResult.value : null;

      // 回访校验期间用户可以继续筛选和翻页，不能把新结果切回默认第一页。
      if (restored && (initialResources !== resourceSequence || resourcePage.value > 1 || resourceLoadingMore.value)) return;
      activeType.value = 'all';
      resourceSort.value = 'updated';
      resourceKeyword.value = '';
      displayTag(detail, resources, subtree);
      rememberTagSpaceId(detail.tag.id);
      if (!restored) {
        selectedRelation.value = undefined;
        tagIconLoadError.value = false;
        graphData.value = null;
        activeGraphNode.value = null;
        setViewMode(previousTagId === tagId ? viewMode.value : entryMode());
      }
      displayedSort.value = 'updated';
      resourceLoading.value = false;
      resourceLoadingMore.value = false;
      if (resourcesResult.status === 'rejected') {
        if (isResourceAccessFailure(resourcesResult.reason?.status)) clearGlobalSearchCache();
        console.warn('[tag-space] failed to load initial resources', resourcesResult.reason);
      }
      if (!restored && resourceScrollRef.value) resourceScrollRef.value.scrollTop = 0;
      await nextTick();
      if (sequence === detailSequence) {
        suppressResourceWatch = false;
        if (subtree !== includeDescendants.value) resourceLoading.value = true;
      }
    } catch (error) {
      if (sequence !== detailSequence) return;
      const status = (error as { status?: unknown })?.status;
      // 仅从“标签”入口恢复的失效目标可回退。显式深链和网络错误保留原页面的重试语义。
      const current = router.currentRoute.value;
      if (restored && isResourceAccessFailure(status)) {
        clearGlobalSearchCache();
        tag.value = null;
        detailError.value = true;
      }
      if (
        Number(status) === 404 &&
        current.redirectedFrom?.name === 'tagMg' &&
        readLastTagSpaceId() === tagId &&
        current.fullPath === path &&
        isLatestNavigation(current)
      ) {
        forgetTagSpaceId(tagId);
        await router.replace({ name: 'tagMg' });
        return;
      }
      if (isResourceAccessFailure(status) && reportResourceLogin('tagDetail', path)) return;
      console.warn('[tag-space] failed to load detail', error);
      if (preserveContent && previousTagId && tag.value) {
        message.error(t('tagSpace.detailLoadFailedDesc'));
        if (currentTagId() === tagId && previousTagId !== tagId) {
          // 请求已结束，回退路由时直接保留原详情，避免离线时再次请求和报错。
          switchingTagId.value = '';
          await router.replace(`/tag/${previousTagId}`);
        }
      } else {
        detailError.value = true;
      }
    } finally {
      if (sequence === detailSequence) {
        detailLoading.value = false;
        detailRefreshing.value = false;
        switchingTagId.value = '';
        suppressResourceWatch = false;
        if (tag.value) {
          // 切换失败时原筛选请求已失效，必须让当前条件重新取得结果。
          if (resourceLoading.value && !restored) void loadResources(true);
          else void nextTick(connectResourceObserver);
          if (viewMode.value === 'graph' && !graphData.value && !graphLoading.value && !graphError.value) void loadGraph();
        }
      }
    }
  }

  async function loadResources(reset: boolean) {
    const tagId = displayedTagId.value;
    if (!tagId || (!reset && ((!resourceHasMore.value && !resourceError.value) || resourceLoadingMore.value))) return;
    if (reset) cancelResourceDebounce();
    const sequence = reset ? ++resourceSequence : resourceSequence;
    if (reset) {
      resourceLoading.value = true;
      resourceLoadingMore.value = false;
      resourceError.value = false;
      resourceHasMore.value = false;
    } else {
      resourceLoadingMore.value = true;
      resourceError.value = false;
    }
    try {
      const previousPage = resourcePage.value;
      const previousSize = resourceItems.value.length;
      const result = await fetchTagSpaceResources({
        id: tagId,
        includeDescendants: includeDescendants.value,
        groupByType: true,
        keyword: resourceKeyword.value.trim(),
        type: activeType.value,
        sort: resourceSort.value,
        page: reset ? 1 : resourcePage.value + 1,
        pageSize: 20,
      });
      if (sequence !== resourceSequence) return;
      if (result.counts) treeCounts.value[tagId] = result.counts;
      setResultSummary(result);
      if (reset) {
        if (resourceScrollRef.value) resourceScrollRef.value.scrollTop = 0;
        displayedSort.value = resourceSort.value;
        resourceItems.value = mergeTagResources([], result.items);
      } else {
        resourceItems.value = mergeTagResources(resourceItems.value, result.items);
      }
      if (!reset && result.hasMore && (result.page <= previousPage || resourceItems.value.length <= previousSize)) {
        resourceError.value = true;
        resourceHasMore.value = false;
        console.warn('[tag-space] stopped non-progressing resource pagination');
        return;
      }
      resourcePage.value = result.page;
      resourceHasMore.value = result.hasMore;
    } catch (error) {
      if (sequence === resourceSequence) {
        resourceError.value = true;
        if (reset) resourceItems.value = [];
        resourceHasMore.value = false;
      }
      console.warn('[tag-space] failed to load resources', error);
    } finally {
      if (sequence === resourceSequence) {
        resourceLoading.value = false;
        resourceLoadingMore.value = false;
        void nextTick(connectResourceObserver);
      }
    }
  }

  function openTagInAi() {
    if (!tag.value?.counts.total) {
      message.info(t('tagManage.aiNoResources'));
      return;
    }
    if (!tagPreview.value.length) {
      const sequence = detailSequence;
      void fetchTagSpaceResources({ id: tag.value.id, page: 1, pageSize: 20 })
        .then(result => { if (sequence === detailSequence) tagPreview.value = result.items; })
        .catch(() => { if (sequence === detailSequence) message.error(t('tagSpace.detailLoadFailedDesc')); });
    }
    tagReading.value=false;
    tagAiVisible.value = true;
  }

  function tagAiAnswerText(response: AiSkillResponse) {
    const result = response.result;
    if (!result) return '';
    if (result.kind === 'grounded_markdown' || result.kind === 'artifact_preview' || result.kind === 'text') {
      return stripAiAnalysisCitations(String(result.content || '')).trim();
    }
    return JSON.stringify(result, null, 2);
  }

  function canSaveTagAiResponse(response: AiSkillResponse) {
    return response.result?.kind === 'grounded_markdown' && response.sources.length > 0;
  }

  function openExpandedTagAnswer(response: AiSkillResponse) {
    expandedTagAiResponse.value = response;
    tagAiExpandedVisible.value = true;
    recordOperation({ module: '标签', operation: '放大查看标签问答结果' });
  }

  async function copyTagAiAnswer(response: AiSkillResponse) {
    const copied = await copyTextToClipboard(tagAiAnswerText(response));
    if (copied) {
      message.success(t('ai.copied'));
      void recordAiSkillApplied({
        skillId: response.skillId,
        requestId: response.requestId,
        adoptionKind: 'copy',
        surface: 'tag_detail',
        resourceType: 'tag',
        resourceCount: 1,
      });
      recordOperation({ module: '标签', operation: '复制标签问答结果' });
      return;
    }
    message.warning(t('ai.copyFailed'));
  }

  async function createNoteFromTagAnalysis(response: AiSkillResponse) {
    if (creatingTagNote.value || isReadOnly.value || blockGuestWrite('tag-ai-save-note')) return;
    const sourceId = tag.value?.id;
    creatingTagNote.value = true;
    try {
      const handoff = await persistAiMarkdownResultAsNote(
        response,
        t('tagManage.aiGeneratedNoteTitle', { tag: tag.value?.name || t('tagManage.unnamedTag') }),
        () => tag.value?.id === sourceId && !isReadOnly.value,
      );
      if (!handoff) return;
      message.success(t('aiSkills.noteCreated'));
      if (!handoff.openAfterSave) return;
      if (tagAiExpandedVisible.value) await closeCurrentMobileOverlayThen(() => { tagAiExpandedVisible.value = false; }, () => undefined);
      await closeCurrentMobileOverlayThen(() => { tagAiVisible.value = false; }, () => router.push({path: handoff.route.path,query:{from:route.fullPath}}));
      recordOperation({ module: '标签', operation: '标签问答结果存为笔记' });

    } catch (error: any) {
      message.error(String(error?.message || t('aiSkills.noteCreateFailed')));
    } finally {
      creatingTagNote.value = false;
    }
  }

  async function loadGraph() {
    const tagId = displayedTagId.value;
    if (!tagId) return;
    const sequence = ++graphSequence;
    graphLoading.value = true;
    graphError.value = false;
    try {
      const response = await fetchTagGraph({
        tagId,
        includeResources: true,
        resourceTypes: ['bookmark', 'note', 'file'],
        limitRelatedTags: 12,
        limitPerResourceType: 40,
      });
      if (sequence !== graphSequence) return;
      if (response.status !== 200) throw new Error(response.msg || 'TAG_GRAPH_FAILED');
      graphData.value = response.data;
      activeGraphNode.value = response.data.nodes.find((node) => node.meta?.isCenter) || response.data.nodes[0] || null;
    } catch (error) {
      if (sequence === graphSequence) graphError.value = true;
      console.warn('[tag-space] failed to load graph', error);
    } finally {
      if (sequence === graphSequence) graphLoading.value = false;
    }
  }

  function setViewMode(mode: TagSpaceViewMode) {
    if (mode === 'related') selectedRelation.value ??= relatedTags.value[0];
    viewMode.value = bookmark.isDesktop && mode === 'todos' ? 'resources' : mode;
    if (mode === 'graph' && !graphData.value && !graphLoading.value) loadGraph();
  }

  function tagDirectoryActionItems(target: TagSpaceSummary): BActionMenuItem[] {
    return resourceActionMenu(t, {
      openTagSpace: { key: 'open', disabled: String(target.id) === displayedTagId.value },
      edit: true,
      addBookmark: { label: t('tagSpace.addBookmarkToTag') },
      delete: { disabled: tagMutationBusy.value },
    });
  }

  function handleDirectoryTagAction(action: string, target: TagSpaceSummary, source: BActionMenuSource) {
    if (isReadOnly.value) return;
    recordOperation({
      module: '标签',
      operation: `${source === 'contextmenu' ? '右键' : '悬停'}菜单操作标签【${target.name}】：${action}`,
    });
    if (action === 'open') openRelatedTag(target.id);
    if (action === 'addBookmark') router.push(`/manage/editBookmark/add/${target.id}`);
    if (action === 'edit') editTag(target.id);
    if (action === 'delete') handleDeleteDirectoryTag(target);
  }

  function createTag() {
    if (isReadOnly.value || createDisabled.value || blockGuestWrite('create-tag')) return;
    editingTagId.value = 'add';
    tagEditorVisible.value = true;
  }

  function editTag(id?: string) {
    const targetId = typeof id === 'string' ? id : String(tag.value?.id || '');
    if (isReadOnly.value || !targetId || blockGuestWrite('edit-tag')) return;
    editingTagId.value = targetId;
    tagEditorVisible.value = true;
  }

  async function handleTagEditorSaved(id: string) {
    clearGlobalSearchCache();
    await Promise.all([bookmark.refreshTag(), loadSidebarTags()]);
    if (String(id) !== currentTagId()) {
      await router.push(`/tag/${id}`);
      return;
    }
    await loadDetail({ force: true });
  }

  async function settleDeletedTags(ids: string[]) {
    const scope = directoryScope.value;
    const removed = new Set(ids);
    const rememberedId = readLastTagSpaceId();
    if (removed.has(rememberedId)) forgetTagSpaceId(rememberedId);
    clearGlobalSearchCache();
    sidebarTags.value = sidebarTags.value.filter(item => !removed.has(item.id));
    sidebarTotal.value = sidebarTags.value.length;
    if (selectedRelation.value && removed.has(selectedRelation.value.id)) selectedRelation.value = undefined;
    relatedTotal.value -= relatedTags.value.filter(item => removed.has(item.id)).length;
    relatedTags.value = relatedTags.value.filter(item => !removed.has(item.id));
    for (const item of new Set([...resourceItems.value, ...tagPreview.value])) {
      if (item.tags?.length) item.tags = item.tags.filter(link => !removed.has(link.id));
    }
    graphSequence++;
    graphLoading.value = false;
    graphData.value = null;
    activeGraphNode.value = null;
    if (removed.has(displayedTagId.value) && removed.has(currentTagId())) {
      // 目录在刷新期间会临时补入当前详情，先清掉已删除的详情，避免重新显示该标签。
      detailLoading.value = true;
      tag.value = null;
    }
    bookmark.refreshTag();
    bookmark.refreshData();
    await loadSidebarTags();
    if (directoryScope.value !== scope || route.name !== 'tagDetail') return;
    if (removed.has(currentTagId())) {
      const fallback = sidebarTags.value[0];
      await router.replace(fallback ? `/tag/${fallback.id}` : '/manage/tagMg');
      return;
    }
    // 保留当前标签和资源列表的浏览状态，同步所有受提升或重命名影响的路径。
    const fresh = new Map(sidebarTags.value.map(item => [item.id, item]));
    const current = fresh.get(displayedTagId.value);
    if (current) tag.value = current;
    const tagId = displayedTagId.value;
    const sequence = detailSequence;
    try {
      const detail = await fetchTagSpace(tagId, RELATED_TAG_PAGE_SIZE, { relatedOrder: 'shared' });
      if (sequence !== detailSequence || directoryScope.value !== scope) return;
      relatedTags.value = detail.relatedTags || [];
      relatedTotal.value = detail.relatedTotal ?? relatedTags.value.length;
      selectedRelation.value = relatedTags.value.find(item => item.id === selectedRelation.value?.id);
    } catch {
      if (sequence !== detailSequence || directoryScope.value !== scope) return;
      sidebarError.value = true;
    }
    for (const item of new Set([...resourceItems.value, ...tagPreview.value])) {
      for (const link of item.tags || []) link.name = fresh.get(link.id)?.name ?? link.name;
    }
    if (includeDescendants.value) await loadResources(true);
    if (viewMode.value === 'graph') void loadGraph();
  }

  const requestDeletion = useTagDeletion(tagMutationBusy);
  function handleDeleteDirectoryTag(target: TagSpaceSummary) {
    if (isReadOnly.value || directoryBusy.value || batchActive.value) return;
    const current = currentTagId();
    void requestDeletion({
      ids: [target.id],
      isCurrent: () => !isReadOnly.value && current === currentTagId(),
      matches: impact => impact.tags[0]?.name === target.name,
      onChanged: loadSidebarTags,
      onDeleted: settleDeletedTags,
    });
  }

  function openRelatedTag(id: string) {
    const targetId = String(id || '').trim();
    if (!targetId || targetId === currentTagId() || targetId === switchingTagId.value) return;
    router.push(`/tag/${targetId}`);
  }

  async function openResource(item: TagSpaceResourceItem) {
    if (item.type === 'bookmark' && item.url) {
      openBookmarkUrl(item.url, { resourceId: item.id });
      return;
    }
    if (item.type === 'note') {
      router.push({
        path: `/noteLibrary/${item.id}`,
        query: { from: route.fullPath },
      });
      return;
    }
    if (item.type === 'file') {
      await openFile(item.id);
    }
  }

  async function openFile(fileId: string | number) {
    try {
      const response = await apiBasePost('/api/file/getFileInfo', { id: fileId }, { silent: true });
      if (response.status !== 200 || !response.data) throw new Error(response.msg || 'FILE_INFO_FAILED');
      previewFile(response.data);
    } catch {
      message.error(t('tagSpace.fileOpenFailed'));
    }
  }

  async function openGraphNode(node: TagGraphNode) {
    if (node.type === 'tag') {
      exploreGraphTag(node);
      return;
    }
    if (node.type === 'bookmark' && node.meta?.url) {
      openBookmarkUrl(node.meta.url, { resourceId: node.rawId });
      return;
    }
    if (node.type === 'note') {
      router.push({
        path: `/noteLibrary/${node.rawId}`,
        query: { from: route.fullPath },
      });
      return;
    }
    if (node.type === 'file') {
      await openFile(node.rawId);
    }
  }

  function exploreGraphTag(node: TagGraphNode) {
    if (node.type !== 'tag') return;
    if (String(node.rawId) === displayedTagId.value) {
      graphCanvasRef.value?.resetView();
      return;
    }
    router.push(`/tag/${node.rawId}`);
  }

  function previewFile(file: any) {
    previewFileInfo.value = {
      ...file,
      id: file.id,
      fileName: file.fileName || file.file_name,
      fileType: file.fileType || file.file_type,
      fileSize: file.fileSize ?? file.file_size,
      uploadTime: file.uploadTime || file.create_time,
    };
    filePreviewVisible.value = true;
  }

  async function autoLoadMoreResources() {
    if (
      viewMode.value !== 'resources' ||
      detailRefreshing.value ||
      resourceLoading.value ||
      resourceLoadingMore.value ||
      !resourceHasMore.value
    ) {
      return;
    }
    await loadResources(false);
    await nextTick();
    scheduleResourceAutoLoad();
  }

  function resourceSentinelIsNearViewport() {
    const container = resourceScrollRef.value;
    const sentinel = resourceSentinelRef.value;
    if (!container || !sentinel) return false;
    const containerRect = container.getBoundingClientRect();
    const sentinelRect = sentinel.getBoundingClientRect();
    return sentinelRect.top <= containerRect.bottom + 280;
  }

  function scheduleResourceAutoLoad() {
    if (resourceAutoLoadFrame) window.cancelAnimationFrame(resourceAutoLoadFrame);
    resourceAutoLoadFrame = window.requestAnimationFrame(() => {
      resourceAutoLoadFrame = 0;
      if (resourceSentinelIsNearViewport()) void autoLoadMoreResources();
    });
  }

  function connectResourceObserver() {
    resourceObserver?.disconnect();
    resourceObserver = null;
    const container = resourceScrollRef.value;
    const sentinel = resourceSentinelRef.value;
    if (!container || !sentinel || typeof IntersectionObserver === 'undefined') {
      scheduleResourceAutoLoad();
      return;
    }
    resourceObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void autoLoadMoreResources();
      },
      { root: container, rootMargin: '280px 0px', threshold: 0 },
    );
    resourceObserver.observe(sentinel);
    scheduleResourceAutoLoad();
  }

  function disconnectResourceObserver() {
    resourceObserver?.disconnect();
    resourceObserver = null;
    if (resourceAutoLoadFrame) {
      window.cancelAnimationFrame(resourceAutoLoadFrame);
      resourceAutoLoadFrame = 0;
    }
  }

  function cancelResourceDebounce() {
    window.clearTimeout(resourceDebounce.value);
    resourceDebounce.value = undefined;
  }

  function refreshResources(delay = 0) {
    if (!tag.value || suppressResourceWatch || detailRefreshing.value) return;
    cancelResourceDebounce();
    // 立即让上一个查询失效，包含等待关键词防抖的这段时间。
    resourceSequence++;
    resourceLoading.value = true;
    resourceLoadingMore.value = false;
    if (delay) {
      resourceDebounce.value = window.setTimeout(() => {
        resourceDebounce.value = undefined;
        void loadResources(true);
      }, delay);
    } else void loadResources(true);
  }

  watch(includeDescendants, () => refreshResources());
  watch([activeType, resourceSort, resourceKeyword], ([, , keyword], [, , previous]) => {
    refreshResources(keyword.trim() && keyword !== previous ? 260 : 0);
  });
  watch([viewMode, resourceHasMore, () => resourceItems.value.length], () => {
    void nextTick(connectResourceObserver);
  });
  watch(
    () => route.params.id,
    () => loadDetail(),
  );
  watch(
    () => route.query.edit,
    (value) => {
      if (String(Array.isArray(value) ? value[0] || '' : value || '') !== '1') return;
      editTag(currentTagId());
      const query = { ...route.query };
      delete query.edit;
      void router.replace({ path: route.path, query });
    },
    { immediate: true },
  );

  watch(directoryScope, () => {
    todoEditorVisible.value = false;
    todoInitialValues.value = undefined;
    sidebarSequence++;
    sidebarLoading.value = false;
    expandedDirectoryTags.value.clear();
    sidebarTags.value = [];
    treeCounts.value = {};
    sidebarTotal.value = 0;
    directoryKeyword.value = '';
    mobileTagDirectoryVisible.value = false;
    tag.value = null;
    if (route.name === 'tagDetail') void loadDetail({ force: true });
  });
  onMounted(() => loadDetail({ entry: true }));
  const todoOrganization = useTodoStore();
  watch(
    () => todoOrganization.organizationEpoch,
    // 待办变化仅更新该标签的任务与计数，保留资料筛选、分页和阅读位置。
    async (epoch) => {
      detailEntry.clear();
      const target = tag.value;
      if (!target || tagEditorVisible.value || todoPanel.value) return;
      try {
        const { tag: fresh } = await fetchTagSpace(target.id, RELATED_TAG_PAGE_SIZE, { relatedOrder: 'shared' });
        if (target === tag.value && epoch === todoOrganization.organizationEpoch) target.todoCounts = fresh.todoCounts;
      } catch {
        if (target === tag.value && epoch === todoOrganization.organizationEpoch) message.error(t('todoWorkspace.loadFailed'));
      }
    },
  );
  onActivated(() => {
    if (!detailLoading.value) {
      if (sidebarTags.value.length && !sidebarLoading.value) void loadSidebarTags();
      void loadDetail({ force: true });
    }
  });
  onBeforeUnmount(() => {
    detailSequence += 1;
    sidebarSequence += 1;
    resourceSequence += 1;
    graphSequence += 1;
    cancelResourceDebounce();
    disconnectResourceObserver();
  });
</script>

<style scoped lang="less">
  @import (reference) "@/assets/css/workspace-surfaces.less";

  .tag-space-shell.resource-page-shell {
    .workspace-open-surface();
    padding: 0 var(--workspace-gutter) var(--ui-space-20, 20px);
  }
  .tag-space-shell :deep(.resource-page-header.is-compact) {
    padding-inline: 0;
    border: 0;
  }
  .tag-emblem {
    flex: none;
    margin-inline-end: var(--ui-space-8, 8px);
  }
  .rail-count {
    padding: var(--ui-space-2, 2px) var(--ui-space-9, 9px);
    color: var(--workspace-tag-text);
    background: var(--workspace-tag-selected);
    border-radius: 10px;
    font-weight: 600;
    font-size: var(--ui-font-14, 14px);
  }
  .rail-create .b_btn { height: var(--ui-control-36, 36px); }

  .tag-space-detail {
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .tag-space-workspace {
    --tag-profile-height: var(--ui-layout-120, 120px);
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-columns: var(--ui-layout-228, 228px) minmax(0, 1fr);
    align-items: stretch;
    gap: var(--ui-space-14, 14px);
  }

  .tag-directory-rail {
    .workspace-content-surface();
    --directory-gap: var(--ui-space-2, 2px);
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
    padding: var(--ui-space-12, 12px);
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
  }
  .tag-directory-rail :deep(.batch-tools) {
    margin: 0 0 var(--ui-space-8, 8px);
    > span {
      color: var(--workspace-text);
      font-size: var(--ui-font-15, 15px);
      padding: 0;
    }
    .b-batch-toggle:not(:disabled) {
      border-color: transparent;
      background: transparent;
      padding-inline: var(--ui-space-5, 5px);
      &:hover { background: var(--workspace-hover); }
    }
  }
  .tag-title-reset.b_btn {
    max-width: 100%;
    min-width: 0;
    min-height: 0;
    height: auto;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
  }
  .tag-title-reset.b_btn:hover { color: var(--workspace-tag-text); }
  .tag-profile-actions .b_btn {
    height: var(--ui-control-32, 32px);
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
    border-radius: 8px;
  }
  .rail-search {
    flex: 0 0 auto;
    margin-bottom: var(--ui-space-8, 8px);
  }

  .rail-directory-state {
    margin: 0;
    padding: var(--ui-space-8, 8px) var(--ui-space-7, 7px);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    overflow-wrap: anywhere;
  }

  .rail-section {
    display: flex;
    flex-direction: column;
    gap: var(--directory-gap);
  }

  .rail-section :deep(.b-action-menu-anchor) {
    width: 100%;
  }

  .rail-section--directory {
    min-height: 0;
    flex: 1;
    padding-right: var(--ui-space-2, 2px);
    overflow: auto;
  }

  .tag-space-main {
    .workspace-open-surface();
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
    gap: 0;
    overflow: auto;
  }

  .tag-profile-card {
    position: relative;
    isolation: isolate;
    flex: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    min-height: var(--tag-profile-height);
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) 38% var(--ui-space-10, 10px) var(--ui-space-24, 24px);
    border-radius: 16px;
    background: linear-gradient(110deg, var(--workspace-purple-selected), var(--workspace-tag-selected));
    border: 0;
    box-shadow: none;
    overflow: hidden;
  }
  .tag-illustration {
    position: absolute;
    z-index: -1;
    inset-inline-end: 0;
    top: 50%;
    transform: translateY(-55%);
    width: auto;
    max-width: 56%;
    height: 130%;
    object-fit: cover;
    object-position: 85% center;
    mask-image: linear-gradient(90deg, transparent 30%, black 54%);
    pointer-events: none;
  }
  html[data-theme='night'] .tag-illustration {
    opacity: 0.72;
    filter: brightness(0.72);
  }
  .tag-profile-main, .tag-profile-actions, .tag-profile-meta {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    min-width: 0;
    max-width: 100%;
  }
  .tag-profile-main { gap: var(--ui-space-12, 12px); }
  .tag-profile-card.with-copy { padding-inline-end: 30%; }
  .tag-profile-card.with-copy .tag-illustration { max-width: 41%; }
  .tag-profile-icon {
    display: grid;
    flex: none;
    place-items: center;
    height: var(--ui-layout-48, 48px);
    width: var(--ui-layout-48, 48px);
    border-radius: 15px;
    color: var(--workspace-tag-text);
    background: var(--workspace-content);
    box-shadow: 0 4px 12px rgba(52, 36, 128, 0.09);
    img { width: 68%; height: 68%; object-fit: contain; }
  }
  .tag-profile-identity { min-width: 0; }
  .tag-profile-title-row h2 { margin: 0; font-size: var(--ui-font-24, 24px); line-height: 1.25; }
  .tag-title-reset.b_btn.mobile-tag-switcher { display: none; }
  .desktop-tag-title, .tag-description, .mobile-tag-name {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    white-space: normal;
    overflow-wrap: anywhere;
    overflow: hidden;
    text-align: start;
  }
  .tag-profile-meta span:first-of-type {
    min-width: 0;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
  }
  .tag-description {
    margin: calc(-1 * var(--ui-space-4, 4px)) 0 0;
    max-width: 100%;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
  }
  .tag-profile-meta {
    margin-top: var(--ui-space-5, 5px);
    font-size: var(--ui-font-12, 12px);
    gap: var(--ui-space-6, 6px);
    color: var(--workspace-muted);
    span + span {
      border-inline-start: 1px solid var(--workspace-border);
      padding-inline-start: var(--ui-space-10, 10px);
      margin-inline-start: var(--ui-space-4, 4px);
      white-space: nowrap;
    }
  }
  @media (min-width: 768px) {
    .tag-profile-actions, .tag-description {
      margin-inline-start: calc(var(--ui-layout-48, 48px) + var(--ui-space-12, 12px));
      max-width: calc(100% - var(--ui-layout-48, 48px) - var(--ui-space-12, 12px));
    }
  }
  .tag-profile-actions {
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    --button-soft-fg: var(--tag-banner-soft-fg);
    --button-soft-bg: var(--tag-banner-soft-bg);
    --button-soft-hover: var(--tag-banner-soft-hover);
    --button-soft-pressed: var(--tag-banner-soft-pressed);
    --button-ghost-hover: var(--tag-banner-ghost-hover);
    --button-ghost-pressed: var(--tag-banner-ghost-pressed);
    .b_btn { padding-inline: var(--ui-space-13, 13px); }
  }
  .tag-content, .skeleton-resources-panel {
    .workspace-content-surface();
    min-height: var(--ui-layout-260, 260px);
    flex: 1;
    display: flex;
    flex-direction: column;
    padding-inline: var(--ui-space-16, 16px) 0;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    overflow: hidden;
  }
  .space-primary-tabs, .resource-tabs {
    display: flex;
    flex: none;
    align-items: center;
    overflow-x: auto;
  }
  .tag-views {
    display: flex;
    flex: none;
    min-width: 0;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .graph-toggle.b_btn {
    &.is-hidden { visibility: hidden; }
    flex: none;
    height: var(--ui-control-32, 32px);
    font-size: var(--ui-font-13, 13px);
  }
  .space-primary-tabs {
    min-width: 0;
    flex: 1;
    height: var(--ui-control-52, 52px);
    gap: var(--ui-space-32, 32px);
    margin: 0;
    padding: 0;
    border: 0;
    .tab-label { display: inline-flex; align-items: center; gap: var(--ui-space-6, 6px); vertical-align: middle; }
    :deep(.tab) {
      height: 100%;
      box-sizing: border-box;
      font-weight: 500;
      color: var(--workspace-muted);
      &:hover, &.is-active { color: var(--workspace-purple-text); }
      &:focus-visible { outline: 2px solid var(--workspace-purple-text); outline-offset: -3px; }
    }
    :deep(.tab-badge) {
      min-width: calc(2ch + var(--ui-space-10, 10px));
      font-variant-numeric: tabular-nums;
      border-radius: 7px;
      background: var(--workspace-canvas);
    }
    :deep(.tab.is-active .tab-badge) { color: inherit; background: var(--workspace-purple-selected); }
    :deep(.underline) { height: var(--ui-layout-3, 3px); background: var(--primary-color); border-radius: 3px; }
  }
  .resource-tab.b_btn {
    position: relative;
    flex: none;
    gap: var(--ui-space-6, 6px);
    height: 100%;
    padding: 0;
    font-size: var(--ui-font-14, 14px);
    border: 0;
    border-radius: 0;
    color: var(--workspace-muted);
    background: transparent;
    &:hover, &.is-active { color: var(--workspace-purple-text); }
    &:focus-visible { outline-offset: -3px; }
  }
  .view-count {
    min-width: calc(2ch + var(--ui-space-1, 1px));
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .view-count {
    line-height: 1.35;
    padding: var(--ui-space-2, 2px) var(--ui-space-4, 4px);
    border-radius: 7px;
    font-size: var(--ui-font-11, 11px);
    background: var(--workspace-canvas);
  }
  .resource-tab.b_btn.is-active {
    background: var(--workspace-purple-selected);
  }
  .no-tag-todos.b_btn { font-size: var(--ui-font-13, 13px); }
  html[data-theme='night'] .tag-profile-card { border-radius: 16px 16px 0 0; }
  html[data-theme='night'] .tag-content {
    border-radius: 0 0 14px 14px;
    padding-inline-end: var(--ui-space-16, 16px);
  }
  .tag-content.with-todos {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-320, 320px);
    grid-template-rows: auto minmax(0, 1fr);
    column-gap: var(--ui-space-24, 24px);
    .tag-views { grid-column: 1 / -1; }
    .resources-panel { min-width: 0; }
  }
  .resources-panel, .graph-panel {
    border: 0;
    border-radius: 0;
    box-shadow: none;
    background: transparent;
  }
  .resources-panel {
    min-height: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .resource-toolbar {
    display: flex;
    flex-wrap: wrap;
    flex: none;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding-block: var(--ui-space-14, 14px) var(--ui-space-6, 6px);
  }
  .resource-tabs {
    max-width: 100%;
    gap: var(--ui-space-4, 4px);
  }
  .resource-controls {
    display: flex;
    flex: 1 1 var(--ui-layout-400, 400px);
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    :deep(.cloud-scope-trigger.b_btn) {
      .workspace-filter-trigger();
      height: var(--ui-control-32, 32px);
      .cloud-scope-trigger-value { font-weight: inherit; }
    }
  }
  .resource-tab.b_btn {
    height: var(--ui-control-32, 32px);
    padding-inline: var(--ui-space-9, 9px);
    border-radius: 8px;
    font-size: var(--ui-font-13, 13px);
    &:hover:not(.is-active) { background: var(--workspace-hover); }
    strong { font-size: var(--ui-font-12, 12px); font-weight: 500; }
  }
  .resource-search {
    flex: 1 1 var(--ui-layout-140, 140px);
    min-width: var(--ui-layout-120, 120px);
    width: var(--ui-layout-180, 180px);
    max-width: var(--ui-layout-260, 260px);
  }
  .resource-sort { min-width: var(--ui-layout-116, 116px); }
  .resource-match {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
  }
  .resources-panel { container-type: inline-size; }
  @container (max-width: 665px) {
    .resource-controls { flex-basis: 100%; }
    .resource-search { max-width: none; }
  }
  .resource-scroll-region {
    &.is-refreshing {
      opacity: 0.65;
      @media (prefers-reduced-motion: no-preference) {
        transition: opacity 120ms ease 180ms;
      }
    }
    min-height: 0;
    flex: 1;
    overflow: auto;
  }
  .grouped-resource-stream {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    padding-block: var(--ui-space-2, 2px) var(--ui-space-12, 12px);
  }
  .resource-group-heading {
    display: flex;
    gap: var(--ui-space-7, 7px);
    align-items: center;
    min-height: var(--ui-control-28, 28px);
    font-size: var(--ui-font-14, 14px);
    small { color: var(--workspace-muted); }
    .group-bookmark { color: var(--resource-bookmark-color); }
    .group-note { color: var(--resource-note-color); }
    .group-file { color: var(--resource-file-color); }
    &::after {
      content: '';
      flex: 1;
      margin-inline-start: var(--ui-space-8, 8px);
      border-top: 1px solid var(--workspace-divider);
    }
  }
  .detail-state,
  .resource-state {
    min-height: var(--ui-layout-250, 250px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    text-align: center;
  }
  .detail-state p,
  .resource-state p {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
  }
  .state-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .state-symbol {
    width: var(--ui-layout-42, 42px);
    height: var(--ui-layout-42, 42px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 12px;
    color: var(--workspace-muted);
    background: var(--workspace-canvas);
  }
  .source-scope {
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    margin: 0 0 var(--ui-space-12, 12px);
  }

  .inline-error,
  .graph-error {
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    border: 1px solid var(--danger-color, #fe2c55);
    border-radius: 9px;
    color: var(--danger-color, #fe2c55);
    background: var(--workspace-panel-bg-color);
  }

  .graph-panel {
    min-height: 0;
    flex: 1;
    overflow: hidden;
  }
  .graph-error {
    margin: var(--ui-space-12, 12px);
  }
  .graph-layout {
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-300, 300px);
  }

  @keyframes tag-space-detail-pulse {
    to {
      opacity: 0.42;
    }
  }

  .resource-sentinel {
    min-height: var(--ui-layout-46, 46px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding-top: var(--ui-space-8, 8px);
  }

  .inline-error {
    margin: var(--ui-space-10, 10px) var(--ui-space-12, 12px) 0;
  }

  .resource-state--compact {
    min-height: var(--ui-layout-260, 260px);
  }

  .tag-ai-result {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-10, 10px);
  }

  .tag-ai-preview__scope {
    margin-inline-end: auto;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .tag-ai-result__tools,
  .tag-ai-preview__tools {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
  }

  .tag-ai-result__tools {
    padding-bottom: var(--ui-space-8, 8px);
    border-bottom: 1px solid var(--surface-divider-color);
    background: var(--workspace-panel-bg-color);
  }

  .tag-ai-preview {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .tag-ai-preview__tools {
    flex: 0 0 auto;
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    border-bottom: 1px solid var(--surface-divider-color);
    background: var(--card-background);
  }

  .tag-ai-preview__body {
    min-height: 0;
    padding: var(--ui-space-22, 22px) clamp(var(--ui-space-18, 18px), 5vw, var(--ui-space-56, 56px)) var(--ui-space-32, 32px);
    overflow: auto;
  }

  :global(.tag-ai-preview-modal__content) {
    padding: 0;
    overflow: hidden;
  }

  .tag-initial-status,
  .tag-switching-status {
    position: absolute;
    z-index: 8;
    right: var(--ui-space-12, 12px);
    bottom: var(--ui-space-12, 12px);
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    pointer-events: none;
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--card-background);
  }

  .tag-space-workspace--skeleton {
    position: relative;
    pointer-events: none;
  }

  .skeleton-block {
    display: block;
    border-radius: 999px;
    background: var(--skeleton-bg-color, var(--surface-divider-color));
    animation: tag-space-detail-pulse 1.15s ease-in-out infinite alternate;
  }

  .tag-directory-rail--skeleton {
    gap: var(--ui-space-10, 10px);
  }

  .skeleton-directory-row {
    min-width: 0;
    min-height: var(--ui-control-34, 34px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .skeleton-directory-list {
    display: flex;
    flex-direction: column;
    gap: var(--directory-gap);
  }

  .skeleton-block--directory-icon {
    width: var(--ui-layout-20, 20px);
    height: var(--ui-layout-20, 20px);
    flex: 0 0 auto;
    border-radius: 7px;
  }

  .skeleton-block--directory-search {
    width: 100%;
    height: var(--ui-layout-32, 32px);
    flex: 0 0 auto;
    margin-bottom: var(--ui-space-8, 8px);
    border-radius: 8px;
  }

  .skeleton-block--directory-name {
    width: min(var(--ui-layout-96, 96px), 64%);
    height: var(--ui-layout-10, 10px);
  }

  .skeleton-block--directory-count {
    width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-9, 9px);
    margin-left: auto;
  }

  .skeleton-block--directory-label {
    width: var(--ui-layout-52, 52px);
    height: var(--ui-layout-8, 8px);
    margin: var(--ui-space-2, 2px) var(--ui-space-7, 7px) 0;
  }

  .skeleton-profile-card {
    min-height: var(--tag-profile-height);
    padding: var(--ui-space-15, 15px) !important;
    display: grid;
    grid-template-columns: 1fr;
    align-items: center;
    gap: var(--ui-space-18, 18px);
  }

  .skeleton-profile-identity {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
  }

  .skeleton-block--profile-icon {
    width: var(--ui-layout-58, 58px);
    height: var(--ui-layout-58, 58px);
    flex: 0 0 auto;
    border-radius: 14px;
  }

  .skeleton-profile-copy {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-9, 9px);
  }

  .skeleton-block--profile-title {
    width: 34%;
    height: var(--ui-layout-17, 17px);
  }

  .skeleton-block--profile-description {
    width: 86%;
    height: var(--ui-layout-11, 11px);
  }

  .skeleton-block--profile-meta {
    width: 48%;
    height: var(--ui-layout-8, 8px);
  }

  .skeleton-block--tab {
    width: var(--ui-layout-72, 72px);
    height: var(--ui-layout-11, 11px);
  }

  .skeleton-resource-toolbar {
    min-height: var(--ui-layout-50, 50px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    box-sizing: border-box;
    border-bottom: 1px solid var(--surface-divider-color);
  }

  .skeleton-resource-filters {
    min-width: 0;
    display: flex;
    gap: var(--ui-space-7, 7px);
  }

  .skeleton-block--filter {
    width: var(--ui-layout-64, 64px);
    height: var(--ui-layout-30, 30px);
    border-radius: 8px;
  }

  .skeleton-block--search {
    width: min(var(--ui-layout-300, 300px), 28%);
    height: var(--ui-layout-32, 32px);
    margin-left: auto;
    border-radius: 8px;
  }

  .skeleton-block--sort {
    width: var(--ui-layout-110, 110px);
    height: var(--ui-layout-32, 32px);
    border-radius: 8px;
  }

  .skeleton-resource-group {
    padding: var(--ui-space-12, 12px) var(--ui-space-12, 12px) 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }

  .skeleton-resource-group:last-child {
    padding-bottom: var(--ui-space-14, 14px);
  }

  .skeleton-resource-heading {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .skeleton-block--group-dot {
    width: 8px;
    height: 8px;
  }

  .skeleton-block--group-title {
    width: var(--ui-layout-88, 88px);
    height: var(--ui-layout-11, 11px);
  }

  .skeleton-block--group-hint {
    width: var(--ui-layout-150, 150px);
    height: var(--ui-layout-9, 9px);
  }

  .skeleton-row {
    min-height: var(--ui-layout-66, 66px);
    display: block;
    border-radius: 11px;
    background: var(--skeleton-bg-color, var(--surface-divider-color));
    animation: tag-space-detail-pulse 1.15s ease-in-out infinite alternate;
  }

  @media (max-width: 1260px) {
    .tag-space-workspace { grid-template-columns: minmax(0, 1fr); }
    .desktop-tag-title, .tag-directory-rail { display: none; }
    .tag-title-reset.b_btn.mobile-tag-switcher {
      display: inline-flex;
      position: relative;
      gap: var(--ui-space-5, 5px);
      &::before {
        content: '';
        position: absolute;
        inset-inline: 0;
        top: 50%;
        transform: translateY(-50%);
        height: var(--ui-control-44, 44px);
      }
    }
    .mobile-tag-chevron { flex: none; }
  }
  @media (max-width: 900px) {
    .graph-layout { grid-template-columns: 1fr; }
    .graph-sheet {
      max-height: 68vh;
      max-height: 68dvh;
      background: var(--workspace-content);
    }
  }
  @media (max-width: 767px) {
    .tag-space-shell.resource-page-shell { padding: 0; }
    .tag-space-shell :deep(.resource-page-body) {
      padding: var(--ui-space-12, 12px);
      box-sizing: border-box;
    }
    .tag-profile-meta span + span { display: none; }
    .graph-toggle.b_btn { width: var(--ui-control-44, 44px); height: var(--ui-control-44, 44px); padding: 0; }
    .tag-space-workspace { --tag-profile-height: var(--ui-layout-116, 116px); }
    .resource-state .b_btn, .inline-error .b_btn, .graph-error .b_btn { min-height: var(--ui-control-44, 44px); }

    .tag-description { max-width: 76%; line-height: 1.45; }
    .tag-profile-card.with-copy {
      padding-inline-end: var(--ui-space-14, 14px);
      .tag-profile-main { width: 100%; }
      .tag-illustration {
        top: auto;
        bottom: 0;
        transform: none;
        max-width: 45%;
        height: var(--ui-layout-76, 76px);
        mask-image: linear-gradient(90deg, transparent, black 52%), linear-gradient(180deg, transparent, black 32%);
        mask-composite: intersect;
      }
    }
    .tag-profile-card { padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px); gap: var(--ui-space-8, 8px); }
    .tag-profile-main { gap: var(--ui-space-10, 10px); width: 67%; }
    .tag-profile-icon { width: var(--ui-layout-42, 42px); height: var(--ui-layout-42, 42px); border-radius: 12px; }
    .tag-profile-title-row h2 { font-size: var(--ui-font-19, 19px); }
    .tag-profile-meta {
      font-size: var(--ui-font-11, 11px);
      gap: var(--ui-space-3, 3px);
      margin-top: var(--ui-space-3, 3px);
      :deep(.icon-base64) { display: none; }
    }
    .tag-profile-actions { gap: var(--ui-space-6, 6px); max-width: 48%; }
    .tag-profile-actions .b_btn { padding-inline: var(--ui-space-9, 9px); min-height: var(--ui-control-36, 36px); }
    .tag-profile-actions .tag-edit.b_btn:not(:first-child) { width: var(--ui-control-44, 44px); height: var(--ui-control-44, 44px); padding: 0; }
    .tag-illustration {
      width: 62%;
      max-width: none;
      height: 100%;
      transform: translateY(-50%);
      mask-image: linear-gradient(90deg, transparent 8%, black 60%);
    }
    .tag-content, html[data-theme='night'] .tag-content, .skeleton-resources-panel { padding-inline: var(--ui-space-10, 10px); }
    .space-primary-tabs {
      justify-content: space-between;
      gap: var(--ui-space-12, 12px);
    }
    .space-primary-tabs :deep(.tab) { font-size: var(--ui-font-13, 13px); gap: var(--ui-space-4, 4px); }
    .skeleton-block--search { display: none; }
    .view-count { padding-inline: var(--ui-space-3, 3px); font-size: var(--ui-font-10, 10px); }
    .resource-toolbar { padding-block: var(--ui-space-8, 8px) var(--ui-space-4, 4px); gap: var(--ui-space-6, 6px); }
    .resource-tabs { flex-basis: 100%; gap: var(--ui-space-2, 2px); }
    .resource-tab.b_btn { height: var(--ui-control-36, 36px); }
    .resource-controls { flex-basis: 100%; justify-content: space-between; }
    .resource-sort { margin-left: auto; min-width: var(--ui-layout-90, 90px); }

    .resource-group-heading { font-size: var(--ui-font-14, 14px); }
    .skeleton-profile-card { grid-template-columns: 1fr; }
    .graph-panel { overflow: auto; }
    .graph-layout { min-height: var(--ui-layout-360, 360px); }
  }
  @media (max-width: 374px) {

    .resource-controls :deep(.cloud-scope-trigger.b_btn) { padding-inline: var(--ui-space-6, 6px); }
    .resource-tab.b_btn { padding-inline: var(--ui-space-7, 7px); }
    .space-primary-tabs { gap: var(--ui-space-4, 4px); }
    .tag-profile-actions { max-width: 54%; }

  }
  @media (prefers-reduced-motion: reduce) {
    .skeleton-block, .skeleton-row { animation: none; }
  }
</style>
