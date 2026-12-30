<template>
  <div class="organize-center-route">
    <ResourcePageShell
      class="organize-shell"
      :title="t('resourceCenter.title')"
      :subtitle="t('resourceCenter.subtitle')"
      compact-header
      title-actionable
      @title-click="resetOrganizer"
      accent="neutral"
      layout="workspace"
      :show-header="!bookmark.isMobile"
    >
      <template #title-prefix>
        <SvgIcon class="resource-page-emblem" :src="icon.resource.centerEmblem" size="36" aria-hidden="true" />
      </template>
      <template #feedback><InlineReceipt v-model="selectionStore.receipt" /></template>
      <template #meta>
        <ResourceCenterSectionNav v-if="!bookmark.isMobile" @switching="saveOrganizePosition" />
      </template>
      <template #actions>
        <PublicationsEntry v-if="showPublicScope" @click="openPublications" />
      </template>

      <div class="organize-page">
        <div class="organize-workspace">
          <aside v-if="!bookmark.isMobile" class="organize-sidebar" :aria-label="t('organize.navigationLabel')">
            <div v-for="group in navigationGroups" :key="group.label" class="organize-nav-group">
              <div class="organize-sidebar__heading">{{ group.label }}</div>
              <BButton
                v-for="item in group.items"
                :key="item.key"
                class="organize-nav-item"
                :class="{ active: activeView === item.key }"
                :aria-pressed="activeView === item.key"
                @click="selectView(item.key)"
              >
                <SvgIcon :src="item.icon" size="16" aria-hidden="true" />
                <span>{{ item.label }}</span>
                <span
                  v-if="item.key === 'ai_suggestions' && aiNavLabel"
                  class="organize-ai-status"
                  :class="{ paused: aiNavStatus === 'paused' }"
                  role="status"
                >{{ aiNavLabel }}</span>
                <span v-if="item.count !== null" class="organize-nav-item__count">{{ item.count }}</span>
              </BButton>
            </div>
          </aside>

          <component :is="bookmark.isMobile ? 'div' : 'main'" ref="organizeMainRef" class="organize-main" tabindex="-1">
            <div v-if="bookmark.isMobile" class="mobile-categories">
              <nav
                ref="mobileNavRef"
                @scroll.passive="updateMobileNavEnd"
                class="organize-mobile-nav"
                role="tablist"
                :aria-label="t('organize.navigationLabel')"
              >
                <BButton
                  v-for="item in issueOptions"
                  :key="item.key"
                  :data-organize-view="item.key"
                  class="organize-mobile-nav__item"
                  :class="{ active: activeView === item.key }"
                  role="tab"
                  :aria-selected="activeView === item.key"
                  @click="selectView(item.key)"
                >
                  <span>{{ item.label }}</span>
                  <span v-if="showMobileNavigationCount(item.count)" class="organize-mobile-nav__count">
                    {{ item.count }}
                  </span>
                </BButton>
              </nav>
              <BButton
                v-if="mobileNavOverflow"
                type="ghost"
                class="more-categories"
                :class="{ backwards: mobileNavEnd }"
                :aria-label="t(mobileNavEnd ? 'organize.summaryView.first' : 'organize.summaryView.more')"
                @click="scrollCategories"
              >
                <SvgIcon :src="icon.noteTree.chevron" size="16" aria-hidden="true" />
              </BButton>
            </div>

            <KeepAlive>
              <OrganizeAiSuggestions
                ref="aiWorkspace"
                v-if="activeView === 'ai_suggestions' || overviewWizard"
                v-show="activeView === 'ai_suggestions'"
                :from-overview="overviewWizard"
                @wizard-close="overviewWizard = false"
                @wizard-started="selectView('ai_suggestions')"
                @refresh-summary="refreshSummary"
                @run-status="updateAiNavStatus"
              />
            </KeepAlive>

            <section v-if="activeView === 'overview'" v-auto-scrollbar class="organize-overview organize-scroll-view">
              <div v-if="organize.summaryError && !summary" class="organize-state organize-state--error" role="alert">
                <strong>{{ t('organize.loadFailedTitle') }}</strong>
                <span>{{ t('organize.loadFailedDescription') }}</span>
                <BButton size="small" type="primary" @click="refreshSummary">{{ t('organize.retry') }}</BButton>
              </div>

              <BLoading delayed
                v-else
                class="organize-overview__loading"
                :loading="organize.summaryLoading"
                :title="t('organize.loading')"
              >
                <OrganizeOverviewDashboard
                  :summary="summary"
                  :error="organize.summaryError"
                  :run-status="aiNavStatus"
                  :pending-review="pendingReview"
                  :auto-check="user.adminContext ? null : summary?.bookmarkAutoCheck"
                  @select="selectOverviewTask"
                  @refresh="refreshSummary"
                />
              </BLoading>
            </section>

            <section v-else-if="activeView === 'pending'" class="organize-issue-view organize-issue-view--pending">
              <header class="organize-view-heading organize-view-heading--compact">
                <div>
                  <h2>{{ currentTaskTitle }}</h2>
                  <p>{{ t('organize.pendingDescription') }}</p>
                </div>
              </header>
              <div class="organize-pending-content">
                <Inbox embedded />
              </div>
            </section>

            <section
              v-else-if="activeView === 'untagged'"
              class="organize-issue-view"
              :class="{ 'has-batch-bar': untaggedBatchMode && !bookmark.isMobile }"
            >
              <header class="organize-view-heading organize-view-heading--compact">
                <div>
                  <h2>{{ currentTaskTitle }}</h2>
                  <p>{{ t('organize.untagged.description') }}</p>
                </div>
              </header>

              <div class="organize-filter-bar">
                <BTabs
                  v-if="!bookmark.isMobile"
                  v-model:active-tab="untaggedType"
                  class="organize-filter-bar__tabs"
                  variant="pill"
                  :aria-label="t('organize.untagged.typeFilter')"
                  :options="resourceTypeOptions.map(({ label, value }) => ({ label, key: value }))"
                  @change="applyUntaggedFilters"
                />
                <BInput
                  v-model:value="untaggedKeyword"
                  variant="search"
                  class="organize-filter-bar__search"
                  :placeholder="t('organize.untagged.searchPlaceholder')"
                  clearable
                  @input="onUntaggedInput"
                  @enter="applyUntaggedFilters"
                />
                <BSelect
                  v-if="bookmark.isMobile"
                  v-model:value="untaggedType"
                  class="organize-filter-bar__type"
                  variant="compact"
                  :leading-icon="icon.cloudSpace.filter"
                  :highlighted="untaggedType !== 'all'"
                  :aria-label="t('organize.untagged.typeFilter')"
                  :options="resourceTypeOptions"
                  @change="applyUntaggedFilters"
                />
                <BButton class="organize-filter-bar__submit" @click="applyUntaggedFilters">
                  {{ t('organize.search') }}
                </BButton>
                <BBatchToggle
                  class="organize-filter-bar__batch"
                  :disabled="!untaggedBatchMode && !untaggedItems.length"
                  :inert="(!untaggedBatchMode && untaggedList.loading) || undefined"
                  @click="toggleUntaggedBatchMode"
                  :active="untaggedBatchMode"
                  style="--batch-toggle-height: var(--ui-control-32, 32px)"
                />
              </div>

              <OrganizeIssueListState
                :loading="untaggedList.loading"
                :error="untaggedList.error"
                :empty="!untaggedItems.length"
                :empty-title="t('organize.untagged.emptyTitle')"
                :empty-description="t('organize.untagged.emptyDescription')"
                @retry="loadUntagged(true)"
              >
                <BVirtualList
                  v-range-selection-scroll="rangeSelection"
                  ref="untaggedVirtualListRef"
                  class="organize-resource-list"
                  :items="untaggedVirtualItems"
                  item-key="virtualKey"
                  role="list"
                  scroll-mode="ancestor"
                  dynamic-height
                  :item-height="bookmark.isMobile ? 150 : 100"
                  :gap="10"
                  :loading="untaggedList.loading || untaggedList.loadingMore"
                  :show-loading-indicator="!!untaggedHint"
                  :has-more="untaggedList.hasMore && !untaggedList.error && !restoringUntagged"
                  :loading-text="untaggedHint"
                  @load-more="loadUntagged(false)"
                >
                  <template #default="{ item }">
                    <article
                      v-range-select="{ controller: rangeSelection, key: untaggedKey(item) }"
                      class="organize-resource-row"
                      :inert="untaggedList.loading || undefined"
                      :data-untagged-resource-key="untaggedKey(item)"
                      :class="{
                        'is-batch-mode': untaggedBatchMode,
                        'is-selected': selectedUntaggedKeys.includes(untaggedKey(item)),
                      }"
                      role="listitem"
                      :tabindex="untaggedBatchMode ? 0 : undefined"
                      @click="handleUntaggedRowSelection(item, $event)"
                      @keydown.enter.self="handleUntaggedRowSelection(item, $event)"
                      @keydown.space.self.prevent="handleUntaggedRowSelection(item, $event)"
                    >
                      <BCheckbox
                        v-if="untaggedBatchMode"
                        controlled
                        :model-value="selectedUntaggedKeys.includes(untaggedKey(item))"
                        :aria-label="t('organize.selectResource', { title: item.title || t('inbox.untitled') })"
                        @update:model-value="toggleUntagged(item, $event)"
                      />
                      <span class="organize-resource-row__icon" :class="`is-${item.resourceType}`">
                        <SvgIcon :src="resourceIcon(item.resourceType)" size="18" aria-hidden="true" />
                      </span>
                      <div class="organize-resource-row__body">
                        <div class="organize-resource-row__title-line">
                          <strong v-if="untaggedBatchMode">{{ item.title || t('inbox.untitled') }}</strong>
                          <BButton v-else class="resource-link" type="text" @click="openResource(item)"
                            :aria-label="t('organize.open') + ' ' + (item.title || t('inbox.untitled'))">
                            <strong>{{ item.title || t('inbox.untitled') }}</strong>
                          </BButton>
                          <span class="organize-type-chip" :class="`is-${item.resourceType}`">
                            {{ resourceTypeLabel(item.resourceType) }}
                          </span>
                        </div>
                        <p>{{ untaggedSummary(item) }}</p>
                        <small>{{ formatDate(item.updatedAt || item.createdAt) }}</small>
                      </div>
                      <div v-if="!untaggedBatchMode" class="organize-resource-row__actions">
                        <BButton size="small" type="primary" @click="openBatchTags([item])">
                          {{ t('organize.untagged.addTag') }}
                        </BButton>
                      </div>
                    </article>
                  </template>
                </BVirtualList>
                <BButton
                  v-if="untaggedList.error"
                  class="organize-list-retry"
                  :loading="untaggedList.loadingMore"
                  @click="loadUntagged(untaggedList.retryReset)"
                >
                  {{ t('organize.retry') }}
                </BButton>
              </OrganizeIssueListState>
            </section>

            <section v-else-if="activeView === 'duplicate_bookmark'" class="organize-issue-view">
              <header class="organize-view-heading organize-view-heading--compact">
                <div>
                  <h2>{{ currentTaskTitle }}</h2>
                  <p>{{ t('organize.duplicate.description') }}</p>
                </div>
                <BButton :disabled="duplicateList.loading" :aria-busy="duplicateList.loading || undefined" @click="loadDuplicates(true)">{{
                  t('organize.refresh')
                }}</BButton>
              </header>

              <OrganizeIssueListState
                :loading="duplicateList.loading"
                :error="duplicateList.error"
                :empty="!duplicateGroups.length"
                :empty-title="t('organize.duplicate.emptyTitle')"
                :empty-description="t('organize.duplicate.emptyDescription')"
                @retry="loadDuplicates(true)"
              >
                <BVirtualList
                  class="organize-duplicate-list"
                  :items="duplicateGroups"
                  item-key="groupKey"
                  role="list"
                  scroll-mode="ancestor"
                  dynamic-height
                  :item-height="bookmark.isMobile ? 150 : 100"
                  :gap="10"
                  :loading="duplicateList.loading || duplicateList.loadingMore"
                  :show-loading-indicator="!!duplicateHint"
                  :has-more="duplicateList.hasMore && !duplicateList.error"
                  :loading-text="duplicateHint"
                  @load-more="loadDuplicates(false)"
                >
                  <template #default="{ item: group }">
                    <article class="organize-duplicate-card" role="listitem">
                      <span class="organize-duplicate-card__icon">
                        <SvgIcon :src="icon.resource.bookmark" size="20" aria-hidden="true" />
                      </span>
                      <div class="organize-duplicate-card__body">
                        <div class="organize-duplicate-card__heading">
                          <strong>{{ getBookmarkDisplayDomain(group.url) || group.members[0]?.name || group.url }}</strong>
                          <small>{{ t('organize.duplicate.groupTitle', { count: group.memberCount }) }}</small>
                          <span v-if="!group.canResolve" class="organize-status-chip is-blocked">
                            {{ t('organize.duplicate.blocked') }}
                          </span>
                        </div>
                        <p>{{ group.url }}</p>
                        <div class="organize-duplicate-card__members">
                          <span v-for="member in group.members.slice(0, 3)" :key="member.id">
                            {{ member.name || t('inbox.untitled') }}
                          </span>
                        </div>
                      </div>
                      <div class="organize-duplicate-card__actions">
                        <BButton size="small" @click="ignoreDuplicate(group)">{{ t('organize.ignore') }}</BButton>
                        <BButton size="small" type="primary" @click="openDuplicatePreview(group)">
                          {{ t('organize.duplicate.review') }}
                        </BButton>
                      </div>
                    </article>
                  </template>
                </BVirtualList>
                <BButton
                  v-if="duplicateList.error"
                  class="organize-list-retry"
                  :loading="duplicateList.loadingMore"
                  @click="loadDuplicates(duplicateList.retryReset)"
                >
                  {{ t('organize.retry') }}
                </BButton>
              </OrganizeIssueListState>
            </section>

            <section v-else-if="activeView === 'bookmark_health'" class="organize-issue-view">
              <header class="organize-view-heading organize-view-heading--compact">
                <div>
                  <h2>{{ healthTitle }}</h2>
                  <p>{{ t(`organize.health.descriptions.${healthFilter}`) }}</p>
                </div>
                <BButton
                  type="primary"
                  :loading="healthScanStarting || healthScanRunning"
                  :disabled="healthActionDisabled"
                  @click="startHealthScan"
                >
                  {{ healthActionLabel }}
                </BButton>
              </header>

              <div v-if="healthSummary" class="organize-health-scan" :class="`is-${healthRunStatus}`">
                <div class="organize-health-scan__heading">
                  <div>
                    <strong>{{ healthScanTitle }}</strong>
                    <span>{{ healthScanDescription }}</span>
                  </div>
                  <BChip :tone="healthStatusTone" size="medium">{{ healthStatusLabel }}</BChip>
                </div>
                <template v-if="healthScanRunning">
                  <BProgress
                    :percent="healthProgressPercent"
                    :aria-label="
                      t('organize.health.progressAria', { processed: healthProcessed, total: healthScanTotal })
                    "
                    show-info
                  />
                  <div class="organize-health-scan__progress-copy">
                    <strong>{{
                      t('organize.health.progress', { processed: healthProcessed, total: healthScanTotal })
                    }}</strong>
                    <span>{{ t('organize.health.canLeave') }}</span>
                  </div>
                </template>
                <div
                  v-if="healthScanRunning || healthRunFinished || healthSummary.checked > 0"
                  class="organize-health-scan__results"
                  :class="`has-${healthFilters.length + 1}`"
                  role="group"
                  :aria-label="t('organize.health.results')"
                >
                  <div class="organize-health-result">
                    <strong>{{ healthNormalCount }}</strong>
                    <span>{{ t('organize.health.resultNormal') }}</span>
                  </div>
                  <BButton
                    v-for="filter in healthFilters"
                    :key="filter.key"
                    type="ghost"
                    class="organize-health-result"
                    :aria-pressed="healthFilter === filter.key"
                    @click="selectHealthFilter(filter.key)"
                  >
                    <strong>{{ filter.count }}</strong>
                    <span>{{ filter.label }}</span>
                  </BButton>
                </div>
                <p
                  v-if="
                    healthRunFinished && (Number(healthScan?.skipped || 0) > 0 || Number(healthScan?.failed || 0) > 0)
                  "
                  class="organize-health-scan__coverage"
                >
                  {{
                    t('organize.health.scanExceptions', {
                      skipped: Number(healthScan?.skipped || 0),
                      failed: Number(healthScan?.failed || 0),
                    })
                  }}
                </p>
                <p v-if="!healthScanRunning && !healthRunFinished" class="organize-health-scan__coverage">
                  {{
                    t('organize.health.currentCoverage', { checked: healthSummary.checked, total: healthSummary.total })
                  }}
                </p>
                <div v-if="healthSummaryError" class="organize-health-scan__stale" role="alert">
                  <span>{{ t('organize.health.statusStale') }}</span>
                  <BButton size="small" @click="refreshHealthScan()">{{ t('organize.retry') }}</BButton>
                </div>
              </div>
              <div v-else-if="healthSummaryLoading" class="organize-health-scan is-loading">
                <BLoading delayed inline :loading="true" :title="t('organize.health.statusLoading')" />
              </div>
              <div v-else-if="healthSummaryError" class="organize-health-scan is-error" role="alert">
                <div class="organize-health-scan__heading">
                  <div>
                    <strong>{{ t('organize.health.statusLoadFailed') }}</strong>
                    <span>{{ t('organize.health.statusLoadFailedDescription') }}</span>
                  </div>
                  <BButton size="small" @click="refreshHealthScan()">{{ t('organize.retry') }}</BButton>
                </div>
              </div>

              <OrganizeIssueListState
                :loading="healthList.loading"
                :error="healthList.error"
                :empty="!healthItems.length"
                :empty-pending="healthEmptyState.pending"
                :empty-title="healthEmptyState.title"
                :empty-description="healthEmptyState.description"
                @retry="loadHealth(true)"
              >
                <BVirtualList
                  class="organize-health-list"
                  :items="healthItems"
                  item-key="id"
                  role="list"
                  scroll-mode="ancestor"
                  dynamic-height
                  :item-height="bookmark.isMobile ? 190 : 120"
                  :gap="10"
                  :loading="healthList.loading || healthList.loadingMore"
                  :show-loading-indicator="!!healthHint"
                  :has-more="healthList.hasMore && !healthList.error"
                  :loading-text="healthHint"
                  @load-more="loadHealth(false)"
                >
                  <template #default="{ item }">
                    <article
                      class="organize-health-row"
                      :class="{ 'is-suspect': item.effectiveStatus === 'suspect', 'is-handled': item.handled }"
                      role="listitem"
                    >
                      <span class="organize-health-row__status" aria-hidden="true">
                        <SvgIcon :src="healthRowIcon(item)" size="19" />
                      </span>
                      <div class="organize-health-row__body">
                        <div class="organize-health-row__heading">
                          <strong>{{ item.name || t('inbox.untitled') }}</strong>
                          <BChip
                            v-if="!['local', 'moved'].includes(item.effectiveStatus)"
                            :tone="item.effectiveStatus === 'suspect' ? 'danger' : 'neutral'"
                          >
                            {{ itemReasonLabel(item) }}
                          </BChip>
                        </div>
                        <p v-if="item.handled" role="status">
                          <template v-if="item.duplicated">
                            {{ t('organize.health.moved.duplicated') }}
                            <BButton type="text" @click="selectView('duplicate_bookmark')">{{
                              t('organize.health.moved.merge')
                            }}</BButton>
                          </template>
                          <template v-else-if="item.handled === 'replace'">{{
                            t('organize.health.moved.replaced', { url: item.redirectUrl })
                          }}</template>
                          <template v-else>{{ t('organize.health.moved.kept') }}</template>
                        </p>
                        <dl v-else-if="item.effectiveStatus === 'moved'" class="organize-health-row__moved">
                          <dt>{{ t('organize.health.moved.from') }}</dt>
                          <dd
                            ><span :title="item.url">{{ item.url }}</span></dd
                          >
                          <dt>{{ t('organize.health.moved.to') }}</dt>
                          <dd>
                            <b v-if="item.redirectTitle">{{ item.redirectTitle }}</b>
                            <span :title="item.redirectUrl">{{ item.redirectUrl }}</span>
                          </dd>
                        </dl>
                        <template v-else>
                          <p>{{ item.url }}</p>
                          <span v-if="reasonHint(item.reason)" class="organize-health-row__reason">
                            {{ reasonHint(item.reason) }}
                          </span>
                          <small>
                            <span>{{ t('organize.health.checkedAt', { time: formatDate(item.checkedAt) }) }}</span>
                            <span v-if="item.lastAliveAt">
                              {{ t('organize.health.lastAliveAt', { time: formatDate(item.lastAliveAt) }) }}
                            </span>
                          </small>
                        </template>
                      </div>
                      <div v-if="item.handled" class="organize-health-row__actions">
                        <BButton
                          size="small"
                          :loading="checkingHealthIds.has(item.id)"
                          @click="resolveMoved(item, 'undo')"
                        >
                          {{ t('common.undo') }}
                        </BButton>
                      </div>
                      <div v-else class="organize-health-row__actions">
                        <BButton
                          size="small"
                          @click="openBookmarkUrl(item.url, { resourceId: item.id, forceNewTab: true })"
                        >
                          {{ t('organize.open') }}
                        </BButton>
                        <BButton
                          v-if="item.hasSnapshot"
                          size="small"
                          @click="openArchive(item.id)"
                          v-click-log="OPERATION_LOG_MAP.bookmarkMg.viewSnapshot"
                        >
                          {{ t('organize.health.viewArchive') }}
                        </BButton>
                        <template v-if="item.effectiveStatus === 'moved'">
                          <BButton
                            size="small"
                            :disabled="checkingHealthIds.has(item.id)"
                            @click="resolveMoved(item, 'keep')"
                          >
                            {{ t('organize.health.moved.keep') }}
                          </BButton>
                          <BButton
                            size="small"
                            type="primary"
                            :disabled="checkingHealthIds.has(item.id)"
                            @click="replaceMoved(item)"
                          >
                            {{ t('organize.health.moved.replace') }}
                          </BButton>
                        </template>
                        <template v-else-if="item.effectiveStatus !== 'local'">
                          <BButton size="small" type="primary" :loading="checkingHealthIds.has(item.id)" @click="recheckHealth(item)">
                            {{ t('organize.health.recheck') }}
                          </BButton>
                          <BButton size="small" :disabled="checkingHealthIds.has(item.id)" @click="markHealthNormal(item)">
                            {{ t('organize.health.markNormal') }}
                          </BButton>
                        </template>
                      </div>
                    </article>
                  </template>
                </BVirtualList>
                <BButton
                  v-if="healthList.error"
                  class="organize-list-retry"
                  :loading="healthList.loadingMore"
                  @click="loadHealth(healthList.retryReset)"
                >
                  {{ t('organize.retry') }}
                </BButton>
              </OrganizeIssueListState>
            </section>
          </component>
        </div>
      </div>
    </ResourcePageShell>

    <BModal
      v-model:visible="duplicateModalVisible"
      :title="t('organize.duplicate.modalTitle')"
      width="var(--ui-layout-760, 760px)"
      height="min(var(--ui-layout-760, 760px), 86vh)"
      modal-class="organize-duplicate-modal"
      content-class="organize-duplicate-modal__content"
      :show-footer="true"
      :mask-closable="!resolvingDuplicate"
      :close-disabled="resolvingDuplicate"
      initial-focus=".duplicate-candidate.selected"
      fullscreen-mobile
      @close="closeDuplicateModal"
    >
      <BLoading delayed :loading="duplicatePreviewLoading" :title="t('organize.loading')">
        <div v-if="duplicatePreview" class="duplicate-review">
          <div class="duplicate-review__url">
            <span>{{ t('organize.duplicate.exactUrl') }}</span>
            <strong>{{ duplicatePreview.url }}</strong>
          </div>
          <p class="duplicate-review__hint">{{ t('organize.duplicate.chooseKeeper') }}</p>
          <div class="duplicate-review__members">
            <BButton
              v-for="member in duplicatePreview.members"
              :key="member.id"
              class="duplicate-candidate"
              :class="{
                selected: duplicateKeepId === member.id,
                recommended: duplicatePreview.recommendedKeepBookmarkId === member.id,
                blocked: !canKeepDuplicateMember(member.id),
              }"
              :aria-pressed="duplicateKeepId === member.id"
              :disabled="!canKeepDuplicateMember(member.id)"
              @click="duplicateKeepId = member.id"
            >
              <span class="duplicate-candidate__header">
                <strong>{{ member.name || t('inbox.untitled') }}</strong>
                <span
                  v-if="duplicatePreview.recommendedKeepBookmarkId === member.id"
                  class="organize-status-chip is-recommended"
                >
                  {{ t('organize.duplicate.recommended') }}
                </span>
              </span>
              <span class="duplicate-candidate__meta">
                {{ t('organize.duplicate.createdAt', { time: formatDate(member.createdAt) }) }}
              </span>
              <span class="duplicate-candidate__tags">
                <span v-for="tag in member.tags" :key="tag.id">{{ tag.name }}</span>
                <em v-if="!member.tags.length">{{ t('organize.duplicate.noTags') }}</em>
              </span>
              <span v-if="member.guard.blockers.length" class="duplicate-candidate__blockers">
                {{ member.guard.blockers.map((blocker) => blocker.label).join(' · ') }}
              </span>
            </BButton>
          </div>
          <div class="duplicate-review__recommendation">
            <strong>{{ t('organize.duplicate.recommendationTitle') }}</strong>
            <span>{{ duplicatePreview.recommendationReason }}</span>
          </div>
          <BCheckbox v-model="mergeDuplicateTags">{{ t('organize.duplicate.mergeTags') }}</BCheckbox>
          <div v-if="!selectedKeeperCanResolve" class="organize-inline-warning is-error" role="alert">
            {{ t('organize.duplicate.selectionBlocked') }}
          </div>
          <div v-else-if="duplicateTagMergeBlocked" class="organize-inline-warning is-error" role="alert">
            {{ t('organize.duplicate.tagLimitBlocked', { count: duplicateMergedTagCount }) }}
          </div>
        </div>
        <div v-else-if="duplicatePreviewError" class="organize-state organize-state--error">
          <strong>{{ t('organize.loadFailedTitle') }}</strong>
          <span>{{ t('organize.duplicate.previewFailed') }}</span>
        </div>
      </BLoading>
      <template #footer>
        <div class="duplicate-review__footer">
          <span v-if="duplicatePreview && selectedKeeperCanSubmit">
            {{ t('organize.duplicate.resolveSummary', { count: duplicateDeleteIds.length }) }}
          </span>
          <span v-else></span>
          <div>
            <BButton :disabled="resolvingDuplicate" @click="closeDuplicateModal">{{ t('common.cancel') }}</BButton>
            <BButton
              type="danger"
              :loading="resolvingDuplicate"
              :disabled="!duplicatePreview || !selectedKeeperCanSubmit"
              @click="resolveDuplicateGroup"
            >
              {{ t('organize.duplicate.confirmResolve') }}
            </BButton>
          </div>
        </div>
      </template>
    </BModal>

    <ResourceBatchActionBar
      :range-selection="rangeSelection"
      :open="activeView === 'untagged' && untaggedBatchMode"
      :mobile="bookmark.isMobile"
      :summary="t('organize.selectedCount', { count: selectedUntaggedItems.length })"
      :aria-label="t('organize.untagged.batchActions')"
      :clear-label="t('resourceOutcome.batch.clear')"
      :primary-label="t('resourceCenter.manageResourceTags')"
      :more-label="t('common.more')"
      :primary-icon="icon.resource.tag"
      :show-clear="selectedUntaggedItems.length > 0"
      :show-more="bookmark.isMobile && selectedUntaggedItems.length > 0"
      :primary-disabled="selectedUntaggedItems.length === 0"
      @clear="selectedUntaggedKeys = []"
      @more="mobileUntaggedActionsOpen = true"
      @primary="openBatchTags(selectedUntaggedItems)"
    >
      <template #leading>
        <BCheckbox
          controlled
          :disabled="rangeSelection.selecting || rangeSelectionBlocked"
          :checked="allVisibleUntaggedSelected"
          :indeterminate="someVisibleUntaggedSelected"
          :aria-label="t('organize.untagged.selectAllVisible')"
          @change="toggleAllVisibleUntagged"
        />
      </template>
      <template #actions>
        <BButton
          :disabled="selectedUntaggedItems.length === 0"
          :loading="ignoringUntagged"
          @click="ignoreSelectedUntagged"
        >
          {{ t('organize.untagged.ignore') }}
        </BButton>
        <BButton
          class="batch-action-delete"
          :disabled="selectedUntaggedItems.length === 0"
          @click="confirmDeleteUntagged"
        >
          <SvgIcon :src="icon.table_delete" size="16" aria-hidden="true" />
          {{ t('organize.moveToTrash') }}
        </BButton>
      </template>
    </ResourceBatchActionBar>

    <MobilePageActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobileUntaggedActionsOpen"
      :title="t('organize.selectedCount', { count: selectedUntaggedItems.length })"
      :actions="mobileUntaggedActions"
      @action="handleMobileUntaggedAction"
    />
    <BookmarkSnapshotModal v-model:visible="archiveVisible" :bookmark-id="archiveBookmarkId" />
    <ResourceBatchTagsDrawer
      v-if="tagDrawerSnapshot"
      :selection="tagDrawerSnapshot.selection"
      :initial-items="tagDrawerSnapshot.items"
      :count="tagDrawerSnapshot.items.length"
      :is-current="tagDrawerIsCurrent"
      @updated="refreshAfterTags"
      @close="tagDrawerSnapshot = null"
    />
  </div>
</template>

<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const runList = createRecentPageRead<Awaited<ReturnType<typeof listRuns>>>();
</script>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useResourceSelectionStore } from '@/store/resourceSelection';
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import { useBookmarkHealthReason } from '@/composables/useBookmarkHealthReason';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { arrayRangeOptions, useRangeSelection } from '@/composables/useRangeSelection';
  import { vRangeSelect, vRangeSelectionScroll } from '@/directives/rangeSelection';
  import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
  import ResourceBatchTagsDrawer from '@/components/resourceActions/ResourceBatchTagsDrawer.vue';
  import type { BatchSelection } from '@/api/search';
  import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import PublicationsEntry from '@/components/searchCenter/PublicationsEntry.vue';
  import { usePublicResourceScope } from '@/store/publicResourceScope';
  import ResourceCenterSectionNav from '@/components/searchCenter/ResourceCenterSectionNav.vue';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import MobilePageActionsDrawer, { type MobilePageActionItem } from '@/components/mobile/MobilePageActionsDrawer.vue';
  import { useOrganizeTasks } from './useOrganizeTasks';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import OrganizeOverviewDashboard from '@/view/organize/OrganizeOverviewDashboard.vue';
  import { getBookmarkDisplayDomain } from '@/utils/bookmarkUrlDisplay';
  import { listRuns, type SuggestionRun } from '@/api/organizeSuggestionApi';
  import OrganizeAiSuggestions from '@/view/organize/OrganizeSuggestionWorkspace.vue';
  import OrganizeIssueListState from '@/view/organize/OrganizeIssueListState.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import Inbox from '@/view/inbox/Inbox.vue';
  import BookmarkSnapshotModal from '@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue';
  import { openBookmarkUrl } from '@/utils/openBookmark';
  import { bookmarkStore, organizeStore, useUserStore } from '@/store';
  import {
    getBookmarkHealth,
    getDuplicateBookmarkPreview,
    ignoreDuplicateBookmarks,
    ignoreUntaggedResources,
    markBookmarkHealthNormal,
    recheckBookmarkHealth,
    resolveDuplicateBookmarks,
    resolveMovedBookmark,
    startBookmarkHealthScan,
    type BookmarkHealthFilter,
    type BookmarkHealthScanStatus,
    type BookmarkHealthSummary,
    type BookmarkHealthItem,
    type DuplicateBookmarkGroup,
    type MovedBookmarkAction,
    type OrganizeIssueType,
    type OrganizeResourceType,
    type UntaggedResourceItem,
  } from '@/api/organizeApi';
  import { batchDeleteSearchResources, clearGlobalSearchCache } from '@/api/search';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { generateUUID } from '@/utils/common';
  import { scrollIntoContainer } from '@/utils/scrolling';
  import {
    clearUntaggedNoteReturn,
    readUntaggedNoteReturn,
    rememberUntaggedNoteReturn,
    trackUntaggedNoteReturn,
  } from '@/utils/untaggedNoteReturn';
  import icon from '@/config/icon';
  import { OPERATION_LOG_MAP } from '@/config/logMap';
  import { CLOUD_FILE_CATEGORY_LABEL_KEY, fileExtensionLabel, getCloudFileCategory } from '@/constants/cloudFileCategory';

  /** 处理完的「跳到别处」书签留在原位，方便撤销；重新加载列表后消失。 */
  type HealthRow = BookmarkHealthItem & { handled?: 'replace' | 'keep'; duplicated?: boolean };
  type OrganizeView = 'overview' | 'pending' | 'ai_suggestions' | OrganizeIssueType;

  const { t, locale } = useI18n();
  const { itemReasonLabel, reasonHint } = useBookmarkHealthReason();
  const route = useRoute();
  const router = useRouter();
  trackUntaggedNoteReturn(router);
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const organize = organizeStore();
  const publicScope = usePublicResourceScope();
  const showPublicScope = computed(() => publicScope.eligible && publicScope.caps.enabled);
  watch(() => publicScope.identity, () => void publicScope.ensure(), { immediate: true });
  function openPublications() {
    void router.push('/search/publications');
  }
  const untaggedKeyword = ref('');
  const untaggedType = ref<'all' | OrganizeResourceType>('all');
  const appliedUntaggedFilters = ref<{ keyword: string; resourceType: 'all' | OrganizeResourceType }>({
    keyword: '',
    resourceType: 'all',
  });
  const untaggedVirtualListRef = ref<InstanceType<typeof BVirtualList> | null>(null);
  const restoringUntagged = ref(false);
  let untaggedLoadGeneration = 0;
  const untaggedBatchMode = ref(false);
  const selectedUntaggedKeys = ref<string[]>([]);
  const ignoringUntagged = ref(false);
  const mobileUntaggedActionsOpen = ref(false);
  const healthSummary = ref<BookmarkHealthSummary | null>(null);
  const healthSummaryLoading = ref(false);
  const healthSummaryError = ref(false);
  const healthScanStarting = ref(false);
  const checkingHealthIds = ref(new Set<string>());
  const duplicateModalVisible = ref(false);
  const duplicatePreviewLoading = ref(false);
  const duplicatePreviewError = ref(false);
  const duplicatePreview = ref<DuplicateBookmarkGroup | null>(null);
  const duplicateKeepId = ref('');
  const mergeDuplicateTags = ref(true);
  const resolvingDuplicate = ref(false);
  const pendingDuplicateResolveRequest = ref<{ payloadKey: string; requestId: string } | null>(null);
  const organizeMainRef = ref<HTMLElement | null>(null);
  const mobileNavRef = ref<HTMLElement | null>(null);
  const mobileNavEnd = ref(false);
  const mobileNavOverflow = ref(false);
  function updateMobileNavEnd() {
    const nav = mobileNavRef.value;
    if (!nav) return;
    mobileNavOverflow.value = nav.scrollWidth > (nav.parentElement?.clientWidth || nav.clientWidth);
    mobileNavEnd.value = nav.scrollLeft >= nav.scrollWidth - nav.clientWidth - 1;
  }
  watch(mobileNavRef, (nav, _, cleanup) => {
    if (!nav) return;
    updateMobileNavEnd();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateMobileNavEnd);
    observer.observe(nav);
    for (const item of nav.children) observer.observe(item);
    cleanup(() => observer.disconnect());
  }, { flush: 'post' });
  function mobileNavScrollBehavior(): ScrollBehavior {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false ? 'smooth' : 'auto';
  }
  function scrollCategories() {
    const nav = mobileNavRef.value;
    if (!nav) return;
    const end = nav.scrollWidth - nav.clientWidth;
    nav.scrollTo({
      left: nav.scrollLeft >= end - 1 ? 0 : Math.min(end, nav.scrollLeft + nav.clientWidth * 0.8),
      behavior: mobileNavScrollBehavior(),
    });
  }
  let duplicateReturnFocus: HTMLElement | null = null;
  let healthPoller: ReturnType<typeof setTimeout> | null = null;
  let healthRequestGeneration = 0;
  let mounted = false;
  let activatedOnce = false;

  const summary = computed(() => organize.summary);
  const activeView = computed<OrganizeView>(() => {
    const issue = String(route.query.issue || 'overview');
    if (issue === 'ai_suggestions') return issue;
    return ['pending', 'untagged', 'duplicate_bookmark', 'bookmark_health'].includes(issue)
      ? (issue as OrganizeView)
      : 'overview';
  });
  const untaggedList = computed(() => organize.lists.untagged);
  const untaggedHint = useLoadingHint(() => untaggedList.value.loadingMore, 'organize.loading');
  const duplicateList = computed(() => organize.lists.duplicate_bookmark);
  const duplicateHint = useLoadingHint(() => duplicateList.value.loadingMore, 'organize.loading');
  const healthList = computed(() => organize.lists.bookmark_health);
  const healthHint = useLoadingHint(() => healthList.value.loadingMore, 'organize.loading');
  const untaggedItems = computed(() => untaggedList.value.items as UntaggedResourceItem[]);
  const untaggedVirtualItems = computed(() =>
    untaggedItems.value.map((item) => ({ ...item, virtualKey: untaggedKey(item) })),
  );
  const rangeSelectionBlocked = computed(
    () => untaggedList.value.loading || ignoringUntagged.value || restoringUntagged.value,
  );
  const rangeSelection = useRangeSelection({
    active: () => activeView.value === 'untagged' && untaggedBatchMode.value,
    mobile: () => bookmark.isMobile,
    blocked: rangeSelectionBlocked,
    groups: () => [{ id: 'default', keys: untaggedItems.value.map(untaggedKey) }],
    scope: () => JSON.stringify([activeView.value, appliedUntaggedFilters.value, user.id]),
    ...arrayRangeOptions(() => selectedUntaggedKeys.value, (keys) => (selectedUntaggedKeys.value = keys)),
  });
  const duplicateGroups = computed(() => duplicateList.value.items as DuplicateBookmarkGroup[]);
  const healthItems = computed(() => healthList.value.items as HealthRow[]);
  const healthScan = computed(() => healthSummary.value?.scan || null);
  const healthRunStatus = computed<BookmarkHealthScanStatus>(
    () => healthScan.value?.status || healthSummary.value?.runStatus || 'idle',
  );
  const healthScanRunning = computed(() => Boolean(healthScan.value?.running));
  const healthRunFinished = computed(() =>
    ['succeeded', 'completed_with_errors', 'failed'].includes(healthRunStatus.value),
  );
  const healthScanTotal = computed(() => Number(healthScan.value?.total || healthSummary.value?.total || 0));
  const healthProcessed = computed(() => Number(healthScan.value?.processed || 0));
  const healthProgressPercent = computed(() =>
    healthScanTotal.value > 0 ? (healthProcessed.value / healthScanTotal.value) * 100 : 0,
  );
  const healthNormalCount = computed(
    () => Number(healthSummary.value?.alive || 0) + Number(healthSummary.value?.userNormal || 0),
  );
  const healthFilter = computed<BookmarkHealthFilter>(() => {
    const value = String(route.query.health) as BookmarkHealthFilter;
    return ['moved', 'unknown', 'local'].includes(value) ? value : 'suspect';
  });
  // 多数人没有跳到别处、本机或内网的书签，只在有数量或正在查看时才占一格。
  const healthFilters = computed(() => {
    const summary = healthSummary.value;
    const filters: Array<{ key: BookmarkHealthFilter; label: string; count: number }> = [
      { key: 'suspect', label: t('organize.health.resultSuspect'), count: Number(summary?.suspectCount || 0) },
      { key: 'moved', label: t('organize.health.resultMoved'), count: Number(summary?.moved || 0) },
      { key: 'unknown', label: t('organize.health.resultUnknown'), count: Number(summary?.unknown || 0) },
      { key: 'local', label: t('organize.health.resultLocal'), count: Number(summary?.local || 0) },
    ];
    return filters.filter(
      ({ key, count }) => key === 'suspect' || key === 'unknown' || count > 0 || healthFilter.value === key,
    );
  });
  const currentHealthFilter = computed(
    () => healthFilters.value.find((filter) => filter.key === healthFilter.value) || healthFilters.value[0],
  );
  const healthTitle = computed(() =>
    healthSummary.value?.checked
      ? `${currentHealthFilter.value.label} · ${currentHealthFilter.value.count}`
      : currentHealthFilter.value.label,
  );
  const healthEmptyState = computed(() => {
    const unknown = Number(healthSummary.value?.unknown || 0);
    const pending = healthScanRunning.value
      ? 'running'
      : healthSummary.value && !healthSummary.value.checked
        ? 'unchecked'
        : null;
    const key = `organize.health.empty.${pending || healthFilter.value}`;
    return {
      pending: Boolean(pending),
      title: t(`${key}.title`),
      description:
        !pending && healthFilter.value === 'suspect' && unknown > 0
          ? t('organize.health.emptyWithUnknown', { count: unknown })
          : t(`${key}.description`),
    };
  });
  const healthActionDisabled = computed(
    () =>
      healthScanStarting.value ||
      healthScanRunning.value ||
      healthSummaryLoading.value ||
      !healthSummary.value ||
      healthSummaryError.value ||
      Number(healthSummary.value.total || 0) <= 0,
  );
  const healthActionLabel = computed(() => {
    if (healthScanRunning.value) return t('organize.health.checking');
    if (healthRunFinished.value) return t('organize.health.recheckAll');
    return t('organize.health.checkAll');
  });
  const healthStatusLabel = computed(() => t(`organize.health.status.${healthRunStatus.value}`));
  const healthStatusTone = computed<'pending' | 'bookmark' | 'success' | 'danger' | 'neutral'>(() => {
    if (healthRunStatus.value === 'queued') return 'pending';
    if (healthRunStatus.value === 'running') return 'bookmark';
    if (healthRunStatus.value === 'succeeded') return 'success';
    if (['completed_with_errors', 'failed'].includes(healthRunStatus.value)) return 'danger';
    return 'neutral';
  });
  const healthScanTitle = computed(() => {
    if (healthScanRunning.value) return t('organize.health.scanRunningTitle');
    if (healthRunFinished.value) return t('organize.health.scanResultTitle');
    return t('organize.health.scanIdleTitle');
  });
  const healthScanDescription = computed(() => {
    if (healthRunStatus.value === 'queued') return t('organize.health.scanQueuedDescription');
    if (healthRunStatus.value === 'running') return t('organize.health.scanRunningDescription');
    if (healthRunStatus.value === 'completed_with_errors')
      return t('organize.health.scanPartialDescription', { count: Number(healthScan.value?.failed || 0) });
    if (healthRunStatus.value === 'failed')
      return t('organize.health.scanFailedDescription', { count: Number(healthScan.value?.failed || 0) });
    if (healthRunStatus.value === 'succeeded') return t('organize.health.scanCompletedDescription');
    return t('organize.health.scanIdleDescription');
  });
  const organizeOwnerKey = computed(() =>
    [user.id || 'visitor', user.role || '', user.adminContext?.subjectUserId || '', user.adminContext?.mode || ''].join(
      '|',
    ),
  );

  function showMobileNavigationCount(value: string | null) {
    return value !== null && value !== '—' && value !== '0' && value !== '0+';
  }

  const aiNavStatus = ref('');
  const pendingReview = ref(false);
  const aiNavLabel = computed(() => {
    if (aiNavStatus.value === 'paused') return t('organizeLifecycle.states.paused');
    if (aiNavStatus.value === 'preparing') return t('organizeLifecycle.states.preparing');
    if (aiNavStatus.value === 'running') return t('organizeWorkspace.status.running');
    return '';
  });
  let aiNavTimer: ReturnType<typeof setTimeout> | undefined;
  let aiNavGeneration = 0;
  let aiNavActive = false;
  function stopAiNavPolling() {
    aiNavActive = false;
    aiNavGeneration++;
    clearTimeout(aiNavTimer);
  }
  function updateAiNavStatus(status: string, pending = false) {
    pendingReview.value = pending;
    aiNavStatus.value = status;
    aiNavGeneration++;
    clearTimeout(aiNavTimer);
    if (aiNavActive && !document.hidden) aiNavTimer = setTimeout(pollAiNav, 5000);
  }
  async function pollAiNav() {
    clearTimeout(aiNavTimer);
    if (!aiNavActive || document.hidden) return;
    const generation = ++aiNavGeneration;
    try {
      // 仅轮询轻量任务列表；暂停时也能感知其他标签页的继续操作。
      {
        const response = await runList.read(resourceEntryKey(user), listRuns);
        if (generation !== aiNavGeneration || !aiNavActive) return;
        if (response.status === 200 && Array.isArray(response.data)) {
          const latest: SuggestionRun | undefined = response.data[0];
          aiNavStatus.value = latest?.status || '';
          pendingReview.value = Boolean(latest?.hasPendingReview);
        }
      }
    } catch {
      /* 暂时断网保留最近确认状态，下一轮重新检查。 */
    } finally {
      if (generation === aiNavGeneration && aiNavActive && !document.hidden) aiNavTimer = setTimeout(pollAiNav, 5000);
    }
  }
  function resumeAiNavPolling() {
    if (aiNavActive) return;
    aiNavActive = true;
    void pollAiNav();
  }
  useForegroundRefresh({
    refresh: async () => {
      if (aiNavActive) await pollAiNav();
      if (activeView.value === 'bookmark_health') await refreshHealthScan({ silent: Boolean(healthSummary.value) });
    },
    trailingWake: true, staleMs: 1000,
  });
  function aiNavVisibility() {
    if (document.hidden) {
      clearTimeout(aiNavTimer);
      aiNavGeneration++;
    }
  }
  watch(organizeOwnerKey, () => {
    aiNavStatus.value = '';
    pendingReview.value = false;
    aiNavGeneration++;
    if (aiNavActive) void pollAiNav();
  });
  onMounted(() => {
    document.addEventListener('visibilitychange', aiNavVisibility);
    resumeAiNavPolling();
  });
  onActivated(resumeAiNavPolling);
  onDeactivated(stopAiNavPolling);
  onBeforeUnmount(() => {
    stopAiNavPolling();
    document.removeEventListener('visibilitychange', aiNavVisibility);
  });

  const aiWorkspace = ref<InstanceType<typeof OrganizeAiSuggestions> | null>(null);
  const tasks = useOrganizeTasks(() => summary.value);
  type NavigationItem = { key: OrganizeView; label: string; icon: string; count: string | null };
  const navigationGroups = computed<Array<{ label: string; items: NavigationItem[] }>>(() => [
    {
      label: t('organize.summaryView.workspace'),
      items: [
        { key: 'overview', label: t('organize.views.overview'), icon: icon.navigation.portal, count: null },
        { key: 'ai_suggestions', label: t('organize.views.aiSuggestions'), icon: icon.organize.spark, count: null },
      ],
    },
    { label: t('organize.navigationLabel'), items: tasks.value },
  ]);
  const issueOptions = computed(() => navigationGroups.value.flatMap((group) => group.items));
  const currentTaskTitle = computed(() => {
    const task = tasks.value.find((item) => item.key === activeView.value);
    return task && task.count !== '—' ? `${task.label} · ${task.count}` : task?.label;
  });

  // 让向导沿用建议页的预检与确认逻辑，取消时保留总览滚动位置。
  const overviewWizard = ref(false);
  watch(activeView, () => {
    overviewWizard.value = false;
  });
  async function selectOverviewTask(view: OrganizeView) {
    if (view !== 'ai_suggestions' || aiNavLabel.value || pendingReview.value) return selectView(view);
    overviewWizard.value = true;
    await nextTick();
    if (overviewWizard.value) aiWorkspace.value?.openWizard();
  }

  const resourceTypeOptions = computed(() => [
    { label: t('resourceCenter.types.all'), value: 'all' },
    { label: t('resourceCenter.types.bookmark'), value: 'bookmark' },
    { label: t('resourceCenter.types.note'), value: 'note' },
    { label: t('resourceCenter.types.file'), value: 'file' },
  ]);

  const selectedUntaggedItems = computed(() => {
    const selected = new Set(selectedUntaggedKeys.value);
    return untaggedItems.value.filter((item) => selected.has(untaggedKey(item)));
  });
  const allVisibleUntaggedSelected = computed(
    () => untaggedItems.value.length > 0 && selectedUntaggedItems.value.length === untaggedItems.value.length,
  );
  const someVisibleUntaggedSelected = computed(
    () => selectedUntaggedItems.value.length > 0 && !allVisibleUntaggedSelected.value,
  );
  const mobileUntaggedActions = computed<MobilePageActionItem[]>(() => [
    {
      key: 'clear',
      label: t('resourceOutcome.batch.clear'),
      icon: icon.common.close,
    },
    {
      key: 'ignore',
      label: t('organize.untagged.ignore'),
      icon: icon.contextMenu.archive,
      loading: ignoringUntagged.value,
    },
    {
      key: 'delete',
      label: t('organize.moveToTrash'),
      icon: icon.table_delete,
      danger: true,
      dividerBefore: true,
    },
  ]);
  const duplicateDeleteIds = computed(
    () =>
      duplicatePreview.value?.members
        .filter((member) => member.id !== duplicateKeepId.value)
        .map((member) => member.id) || [],
  );
  const selectedKeeperCanResolve = computed(() =>
    Boolean(duplicatePreview.value && duplicateKeepId.value && canKeepDuplicateMember(duplicateKeepId.value)),
  );
  const duplicateMergedTagCount = computed(
    () => new Set(duplicatePreview.value?.members.flatMap((member) => member.tags.map((tag) => tag.id)) || []).size,
  );
  const duplicateTagMergeBlocked = computed(() => mergeDuplicateTags.value && duplicateMergedTagCount.value > 4);
  const selectedKeeperCanSubmit = computed(() => selectedKeeperCanResolve.value && !duplicateTagMergeBlocked.value);

  function selectView(view: OrganizeView) {
    const currentRouteView = String(route.query.issue || 'overview');
    const targetRouteView = view === 'overview' ? 'overview' : view;
    if (currentRouteView === targetRouteView && !route.query.health) return;
    const query = { ...route.query };
    delete query._rt;
    delete query.health;
    delete query.organizeSelection;
    delete query.review;
    delete query.runId;
    delete query.resourceType;
    if (view === 'overview') delete query.issue;
    else query.issue = view;
    void router.replace({ path: '/organize', query });
  }

  function selectHealthFilter(filter: BookmarkHealthFilter) {
    // 检测还在进行时，再点一次当前数字可以取到最新结果。
    if (filter === healthFilter.value) return void loadHealth(true);
    const query = { ...route.query };
    delete query._rt;
    if (filter === 'suspect') delete query.health;
    else query.health = filter;
    void router.replace({ path: '/organize', query });
  }

  async function scrollMobileNavigationToActive(behavior: ScrollBehavior = 'auto') {
    if (!bookmark.isMobile) return;
    await nextTick();
    const navigation = mobileNavRef.value;
    const selected = navigation?.querySelector<HTMLElement>(`[data-organize-view="${activeView.value}"]`);
    if (!navigation || !selected) return;
    const left = selected.offsetLeft - (navigation.clientWidth - selected.offsetWidth) / 2;
    navigation.scrollTo({ left: Math.max(0, left), behavior });
  }

  async function refreshSummary() {
    await organize.loadSummary({ silent: Boolean(organize.summary) });
  }

  async function loadActiveView(reset = true) {
    if (activeView.value === 'untagged') await loadUntagged(reset);
    else if (activeView.value === 'duplicate_bookmark') await loadDuplicates(reset);
    else if (activeView.value === 'bookmark_health') {
      await Promise.all([loadHealth(reset), refreshHealthScan({ silent: Boolean(healthSummary.value) })]);
    }
  }

  async function loadUntagged(reset: boolean) {
    if (!reset && restoringUntagged.value) return;
    const generation = ++untaggedLoadGeneration;
    const scope = buildNoteDetailRequestScope(user);
    const path = route.fullPath;
    const saved = organize.untaggedPosition;
    const sectionReturn = saved?.scope === scope && saved.path === path ? saved : null;
    const snapshot = reset ? readUntaggedNoteReturn(scope, path) ?? sectionReturn : null;
    restoringUntagged.value = Boolean(snapshot);
    if (snapshot) {
      untaggedKeyword.value = snapshot.keyword;
      untaggedType.value = snapshot.resourceType;
      appliedUntaggedFilters.value = {
        keyword: snapshot.appliedKeyword,
        resourceType: snapshot.appliedResourceType,
      };
    } else if (reset) {
      if (appliedUntaggedFilters.value.keyword !== untaggedKeyword.value.trim() ||
          appliedUntaggedFilters.value.resourceType !== untaggedType.value) selectedUntaggedKeys.value = [];
      appliedUntaggedFilters.value = {
        keyword: untaggedKeyword.value.trim(),
        resourceType: untaggedType.value,
      };
    }
    const loaded = await organize.loadIssue('untagged', {
      reset,
      ...appliedUntaggedFilters.value,
      ...(snapshot ? { restoreCount: snapshot.loadedCount } : {}),
    });
    if (generation !== untaggedLoadGeneration) return;
    if (loaded && reset && selectedUntaggedKeys.value.length) {
      const available = new Set(untaggedItems.value.map(untaggedKey));
      selectedUntaggedKeys.value = selectedUntaggedKeys.value.filter((key) => available.has(key));
    }
    if (loaded && snapshot) {
      await nextTick();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (
        generation !== untaggedLoadGeneration ||
        route.fullPath !== path ||
        buildNoteDetailRequestScope(user) !== scope
      )
        return;
      if (snapshot.anchor && untaggedItems.value.length) {
        untaggedVirtualListRef.value?.restoreScrollAnchor(snapshot.anchor);
        // First materialize the virtual row, then correct estimates using its real geometry.
        await nextTick();
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (
          generation !== untaggedLoadGeneration ||
          route.fullPath !== path ||
          buildNoteDetailRequestScope(user) !== scope
        )
          return;
        const container = untaggedScrollContainer();
        const anchor =
          container &&
          [...container.querySelectorAll<HTMLElement>('[data-untagged-resource-key]')].find(
            (element) => element.dataset.untaggedResourceKey === snapshot.anchor?.key,
          );
        if (container && anchor) scrollIntoContainer(container, anchor, -snapshot.anchor.offset, 'auto');
      } else {
        untaggedScrollContainer()?.scrollTo({ top: snapshot.top, behavior: 'auto' });
      }
      if (snapshot === organize.untaggedPosition) organize.untaggedPosition = null;
      else clearUntaggedNoteReturn(snapshot);
    }
    restoringUntagged.value = false;
  }

  function untaggedScrollContainer() {
    return organizeMainRef.value?.querySelector<HTMLElement>('.organize-issue-view') || null;
  }

  function captureUntaggedAnchor() {
    const container = untaggedScrollContainer();
    if (!container) return null;
    const top = container.getBoundingClientRect().top;
    const row = [...container.querySelectorAll<HTMLElement>('[data-untagged-resource-key]')].find(
      (element) => element.getBoundingClientRect().bottom > top,
    );
    if (!row) return untaggedVirtualListRef.value?.captureScrollAnchor() || null;
    const key = row.dataset.untaggedResourceKey || '';
    return {
      key,
      index: Math.max(
        0,
        untaggedItems.value.findIndex((item) => untaggedKey(item) === key),
      ),
      offset: top - row.getBoundingClientRect().top,
    };
  }

  function onUntaggedInput(value: string) {
    if (!value && appliedUntaggedFilters.value.keyword) {
      untaggedKeyword.value = '';
      applyUntaggedFilters();
    }
  }

  function applyUntaggedFilters() {
    const applied = appliedUntaggedFilters.value;
    if (untaggedItems.value.length && !untaggedList.value.error && applied.keyword === untaggedKeyword.value.trim() &&
        applied.resourceType === untaggedType.value) return;
    organize.untaggedPosition = null;
    clearUntaggedNoteReturn();
    organizeMainRef.value?.querySelector<HTMLElement>('.organize-issue-view')?.scrollTo({ top: 0 });
    void loadUntagged(true);
  }

  function actionErrorMessage(error: any, fallback = t('organize.actionFailed')) {
    return String(error?.response?.data?.msg || error?.message || fallback);
  }

  function actionErrorStatus(error: any) {
    return Number(error?.status || error?.response?.status || 0);
  }

  async function loadDuplicates(reset: boolean) {
    await organize.loadIssue('duplicate_bookmark', { reset });
  }

  async function loadHealth(reset: boolean) {
    await organize.loadIssue('bookmark_health', { reset, kind: healthFilter.value });
  }

  function stopHealthPolling() {
    if (!healthPoller) return;
    clearTimeout(healthPoller);
    healthPoller = null;
  }

  function scheduleHealthPolling() {
    stopHealthPolling();
    if (!aiNavActive || !healthScanRunning.value || activeView.value !== 'bookmark_health' || document.hidden) return;
    const delay = Math.min(10_000, Math.max(1500, Number(healthSummary.value?.pollAfterMs || 2500)));
    healthPoller = setTimeout(() => {
      healthPoller = null;
      void refreshHealthScan({ silent: true });
    }, delay);
  }

  async function refreshHealthScan({ silent = false } = {}) {
    const generation = ++healthRequestGeneration;
    const wasRunning = healthScanRunning.value;
    if (!silent || !healthSummary.value) healthSummaryLoading.value = true;
    healthSummaryError.value = false;
    try {
      const response = await getBookmarkHealth();
      if (generation !== healthRequestGeneration) return false;
      if (response.status !== 200 || !response.data) {
        healthSummaryError.value = true;
        return false;
      }
      healthSummary.value = response.data as BookmarkHealthSummary;
      if (wasRunning && !healthScanRunning.value) {
        await Promise.all([loadHealth(true), refreshSummary()]);
      } else if (
        healthScanRunning.value &&
        !healthItems.value.length &&
        !healthList.value.loading &&
        currentHealthFilter.value.count > 0
      ) {
        // 检测中先把首批结果列出来；列表已有内容时等结束再更新，避免打断正在看的位置。
        await loadHealth(true);
      }
      return true;
    } catch {
      if (generation === healthRequestGeneration) healthSummaryError.value = true;
      return false;
    } finally {
      if (generation === healthRequestGeneration) {
        healthSummaryLoading.value = false;
        scheduleHealthPolling();
      }
    }
  }

  async function startHealthScan() {
    if (healthActionDisabled.value) return;
    stopHealthPolling();
    const generation = ++healthRequestGeneration;
    healthScanStarting.value = true;
    try {
      const response = await startBookmarkHealthScan();
      if (generation !== healthRequestGeneration) return;
      if (response.status !== 200 || !response.data) {
        message.error(response.msg || t('organize.actionFailed'));
        return;
      }
      healthSummary.value = response.data as BookmarkHealthSummary;
      healthSummaryError.value = false;
      message.success(response.data?.already ? t('organize.health.scanReused') : t('organize.health.scanStarted'));
    } catch (error) {
      if (generation === healthRequestGeneration) message.error(actionErrorMessage(error));
    } finally {
      if (generation === healthRequestGeneration) {
        healthScanStarting.value = false;
        scheduleHealthPolling();
      }
    }
  }

  function handleHealthVisibilityChange() {
    if (document.hidden) stopHealthPolling();
  }

  function untaggedKey(item: UntaggedResourceItem) {
    return `${item.resourceType}:${item.resourceId}`;
  }

  function toggleUntagged(item: UntaggedResourceItem, selected: boolean) {
    const key = untaggedKey(item);
    selectedUntaggedKeys.value = selected
      ? [...new Set([...selectedUntaggedKeys.value, key])]
      : selectedUntaggedKeys.value.filter((value) => value !== key);
  }

  function handleUntaggedRowSelection(item: UntaggedResourceItem, event: MouseEvent | KeyboardEvent) {
    if (!untaggedBatchMode.value) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest('button, a, input, textarea, [role="button"], [role="checkbox"]')) return;
    if (event instanceof MouseEvent) {
      const selection = window.getSelection?.();
      if (selection && !selection.isCollapsed) return;
    }
    const key = untaggedKey(item);
    toggleUntagged(item, !selectedUntaggedKeys.value.includes(key));
  }

  function toggleAllVisibleUntagged(selected: boolean) {
    selectedUntaggedKeys.value = selected ? untaggedItems.value.map(untaggedKey) : [];
  }

  function toggleUntaggedBatchMode() {
    untaggedBatchMode.value = !untaggedBatchMode.value;
    if (!untaggedBatchMode.value) {
      selectedUntaggedKeys.value = [];
      mobileUntaggedActionsOpen.value = false;
    }
  }

  function handleMobileUntaggedAction(action: MobilePageActionItem) {
    if (action.key === 'clear') selectedUntaggedKeys.value = [];
    else if (action.key === 'ignore') void ignoreSelectedUntagged();
    else if (action.key === 'delete') confirmDeleteUntagged();
  }

  const tagDrawerSnapshot = ref<{
    selection: BatchSelection;
    items: Array<{ id: string; type: 'bookmark' | 'note' | 'file'; title: string }>;
    identity: string;
  } | null>(null);
  const tagDrawerIsCurrent = () =>
    !!tagDrawerSnapshot.value && tagDrawerSnapshot.value.identity === buildNoteDetailRequestScope(user);
  function openBatchTags(items: UntaggedResourceItem[]) {
    const resources = items.map((item) => ({
      id: String(item.resourceId),
      type: item.resourceType,
      title: item.title,
    }));
    if (!resources.length || tagDrawerSnapshot.value) return;
    tagDrawerSnapshot.value = {
      selection: { mode: 'explicit', items: resources.map(({ id, type }) => ({ id, type })) },
      items: resources,
      identity: buildNoteDetailRequestScope(user),
    };
  }
  const selectionStore = useResourceSelectionStore();
  async function refreshAfterTags(_key: string, result: Receipt) {
    selectionStore.receipt = result;
    await Promise.all([loadUntagged(true), refreshSummary()]);
  }

  async function ignoreSelectedUntagged() {
    if (!selectedUntaggedItems.value.length || ignoringUntagged.value) return;
    ignoringUntagged.value = true;
    try {
      const items = selectedUntaggedItems.value.map(({ resourceType, resourceId }) => ({ resourceType, resourceId }));
      const response = await ignoreUntaggedResources(items);
      if (response.status !== 200) {
        message.error(response.msg || t('organize.actionFailed'));
        return;
      }
      const keys = new Set(items.map((item) => `${item.resourceType}:${item.resourceId}`));
      organize.removeIssueItems('untagged', (item) => keys.has(untaggedKey(item as UntaggedResourceItem)));
      selectedUntaggedKeys.value = [];
      message.success(
        t('organize.untagged.ignoreSuccess', { count: Number(response.data?.ignoredCount || items.length) }),
      );
      await refreshSummary();
    } catch (error) {
      message.error(actionErrorMessage(error));
    } finally {
      ignoringUntagged.value = false;
    }
  }

  function confirmDeleteUntagged() {
    const items = [...selectedUntaggedItems.value];
    if (!items.length) return;
    Alert.alert({
      title: t('organize.deleteConfirmTitle'),
      content: t('organize.deleteConfirmDescription', { count: items.length }),
      okText: t('organize.moveToTrash'),
      cancelText: t('common.cancel'),
      onOk: () => deleteUntagged(items),
    });
  }

  async function deleteUntagged(items: UntaggedResourceItem[]) {
    try {
      const response = await batchDeleteSearchResources(
        items.map((item) => ({ id: item.resourceId, type: item.resourceType })),
      );
      if (response.status !== 200) {
        message.error(response.msg || t('organize.actionFailed'));
        return;
      }
      const keys = new Set(items.map(untaggedKey));
      organize.removeIssueItems('untagged', (item) => keys.has(untaggedKey(item as UntaggedResourceItem)));
      selectedUntaggedKeys.value = [];
      clearGlobalSearchCache();
      message.success(t('organize.deleteSuccess', { count: Number(response.data?.affectedItemCount || items.length) }));
      await refreshSummary();
    } catch (error) {
      message.error(actionErrorMessage(error));
    }
  }

  function untaggedPosition(path: string) {
    return {
      scope: buildNoteDetailRequestScope(user),
      path,
      keyword: untaggedKeyword.value,
      resourceType: untaggedType.value,
      appliedKeyword: appliedUntaggedFilters.value.keyword,
      appliedResourceType: appliedUntaggedFilters.value.resourceType,
      loadedCount: untaggedItems.value.length,
      anchor: captureUntaggedAnchor(),
      top: untaggedScrollContainer()?.scrollTop || 0,
    };
  }

  function saveOrganizePosition(path: string) {
    organize.untaggedPosition = activeView.value === 'untagged'
      ? { ...untaggedPosition(path), id: 'section', returning: true, createdAt: Date.now() } : null;
  }

  function openResource(item: UntaggedResourceItem) {
    if (item.resourceType === 'bookmark') {
      void router.push({ path: `/manage/editBookmark/${item.resourceId}`, query: { organize: 'untagged' } });
    } else if (item.resourceType === 'note') {
      rememberUntaggedNoteReturn(untaggedPosition(route.fullPath));
      void router.push({
        path: `/noteLibrary/${item.resourceId}`,
        query: { organize: 'untagged', from: route.fullPath },
      });
    } else {
      void router.push({
        path: '/cloudSpace',
        query: { fileId: item.resourceId, fileName: item.title, organize: 'untagged' },
      });
    }
  }

  function resourceIcon(type: OrganizeResourceType) {
    return icon.resource[type];
  }

  function resourceTypeLabel(type: OrganizeResourceType) {
    return t(`resourceCenter.types.${type}`);
  }

  function untaggedSummary(item: UntaggedResourceItem) {
    if (item.resourceType !== 'file') return item.summary || item.url || t('organize.untagged.noSummary');
    const category = getCloudFileCategory({ fileName: item.title, fileType: item.summary });
    const label = t(CLOUD_FILE_CATEGORY_LABEL_KEY[category]);
    const ext = fileExtensionLabel(item.title, item.summary);
    return ext && ext !== label.toUpperCase() ? `${label} · ${ext}` : label;
  }

  function formatDate(value?: string | null) {
    if (!value) return t('organize.unknownTime');
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return t('organize.unknownTime');
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  async function openDuplicatePreview(group: DuplicateBookmarkGroup) {
    duplicateReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    duplicateModalVisible.value = true;
    duplicatePreviewLoading.value = true;
    duplicatePreviewError.value = false;
    duplicatePreview.value = null;
    duplicateKeepId.value = '';
    mergeDuplicateTags.value = true;
    try {
      const response = await getDuplicateBookmarkPreview(group.groupKey);
      if (response.status !== 200) {
        duplicatePreviewError.value = true;
        message.error(response.msg || t('organize.duplicate.previewFailed'));
        return;
      }
      duplicatePreview.value = response.data as DuplicateBookmarkGroup;
      duplicateKeepId.value = duplicatePreview.value.recommendedKeepBookmarkId;
    } catch (error) {
      duplicatePreviewError.value = true;
      message.error(actionErrorMessage(error, t('organize.duplicate.previewFailed')));
    } finally {
      duplicatePreviewLoading.value = false;
    }
  }

  function canKeepDuplicateMember(memberId: string) {
    const preview = duplicatePreview.value;
    if (!preview) return false;
    return preview.members.every((member) => member.id === memberId || member.guard.blockerCount === 0);
  }

  function closeDuplicateModal() {
    if (resolvingDuplicate.value) return;
    duplicateModalVisible.value = false;
  }

  async function resolveDuplicateGroup() {
    const preview = duplicatePreview.value;
    if (!preview || !selectedKeeperCanSubmit.value || resolvingDuplicate.value) return;
    const payloadKey = JSON.stringify({
      groupKey: preview.groupKey,
      keepBookmarkId: duplicateKeepId.value,
      deleteBookmarkIds: [...duplicateDeleteIds.value].sort(),
      mergeTags: mergeDuplicateTags.value,
      expectedContextHash: preview.contextHash,
    });
    if (pendingDuplicateResolveRequest.value?.payloadKey !== payloadKey) {
      pendingDuplicateResolveRequest.value = { payloadKey, requestId: generateUUID() };
    }
    resolvingDuplicate.value = true;
    try {
      const response = await resolveDuplicateBookmarks(preview.groupKey, {
        keepBookmarkId: duplicateKeepId.value,
        deleteBookmarkIds: duplicateDeleteIds.value,
        mergeTags: mergeDuplicateTags.value,
        expectedContextHash: preview.contextHash,
        clientRequestId: pendingDuplicateResolveRequest.value.requestId,
      });
      if (response.status !== 200) {
        message.error(response.msg || t('organize.actionFailed'));
        if (response.status === 409) {
          pendingDuplicateResolveRequest.value = null;
          duplicateModalVisible.value = false;
          await loadDuplicates(true);
        }
        return;
      }
      organize.removeIssueItems(
        'duplicate_bookmark',
        (item) => (item as DuplicateBookmarkGroup).groupKey === preview.groupKey,
      );
      duplicateModalVisible.value = false;
      pendingDuplicateResolveRequest.value = null;
      clearGlobalSearchCache();
      message.success(t('organize.duplicate.resolveSuccess', { count: Number(response.data?.deletedCount || 0) }));
      await refreshSummary();
    } catch (error) {
      message.error(actionErrorMessage(error));
      if (actionErrorStatus(error) === 409) {
        pendingDuplicateResolveRequest.value = null;
        duplicateModalVisible.value = false;
        await loadDuplicates(true);
      }
    } finally {
      resolvingDuplicate.value = false;
    }
  }

  function ignoreDuplicate(group: DuplicateBookmarkGroup) {
    Alert.alert({
      title: t('organize.duplicate.ignoreTitle'),
      content: t('organize.duplicate.ignoreDescription'),
      okText: t('organize.ignore'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          const response = await ignoreDuplicateBookmarks(group.groupKey);
          if (response.status !== 200) {
            message.error(response.msg || t('organize.actionFailed'));
            return;
          }
          organize.removeIssueItems(
            'duplicate_bookmark',
            (item) => (item as DuplicateBookmarkGroup).groupKey === group.groupKey,
          );
          message.success(t('organize.duplicate.ignoreSuccess'));
          await refreshSummary();
        } catch (error) {
          message.error(actionErrorMessage(error));
        }
      },
    });
  }

  function showRecheckResult(item: BookmarkHealthItem | null, observedStatus?: string) {
    const status = item?.effectiveStatus;
    const reason = itemReasonLabel(item || { reason: null });
    if (status === 'alive' || status === 'user_normal') message.success(t('organize.health.recheckResult.alive'));
    else if (status === 'local') message.info(t('organize.health.recheckResult.local'));
    else if (status === 'moved') message.info(t('organize.health.recheckResult.moved'));
    else if (status !== 'suspect') message.info(t('organize.health.recheckResult.unknown', { reason }));
    // 网站明确说过网页不存在，这次只是没连上，原来的判断仍然有效。
    else if (observedStatus === 'unknown' && item?.reason !== 'domain_missing')
      message.info(t('organize.health.recheckResult.kept'));
    else message.warning(t('organize.health.recheckResult.suspect', { reason }));
  }

  async function recheckHealth(item: BookmarkHealthItem) {
    checkingHealthIds.value = new Set([...checkingHealthIds.value, item.id]);
    const filter = healthFilter.value;
    try {
      const response = await recheckBookmarkHealth(item.id);
      if (response.status !== 200) {
        message.error(response.msg || t('organize.actionFailed'));
        return;
      }
      const current = (response.data?.item || null) as BookmarkHealthItem | null;
      showRecheckResult(current, response.data?.observation?.status);
      // 只更新这一行，翻到后面的列表不会被重新加载打回开头。
      const isItem = (entry: unknown) => (entry as BookmarkHealthItem).id === item.id;
      if (current?.effectiveStatus === filter) organize.replaceIssueItem('bookmark_health', isItem, current);
      else organize.removeIssueItems('bookmark_health', isItem);
      await Promise.all([
        healthFilter.value === filter ? null : loadHealth(true),
        refreshSummary(),
        refreshHealthScan({ silent: true }),
      ]);
    } catch (error) {
      message.error(actionErrorMessage(error));
    } finally {
      const next = new Set(checkingHealthIds.value);
      next.delete(item.id);
      checkingHealthIds.value = next;
    }
  }

  function healthRowIcon(item: HealthRow) {
    if (item.handled) return icon.organize.check;
    if (item.effectiveStatus === 'moved') return icon.ai.sourceExternal;
    return item.effectiveStatus === 'suspect' ? icon.message.warning : icon.message.info;
  }

  async function resolveMoved(item: HealthRow, action: MovedBookmarkAction) {
    checkingHealthIds.value = new Set([...checkingHealthIds.value, item.id]);
    try {
      const response = await resolveMovedBookmark(item.id, action);
      if (response.status !== 200) {
        message.error(response.msg || t('organize.actionFailed'));
        return;
      }
      const next: HealthRow = {
        ...item,
        handled: action === 'undo' ? undefined : action,
        duplicated: Boolean(response.data?.duplicated),
      };
      organize.replaceIssueItem('bookmark_health', (entry) => (entry as HealthRow).id === item.id, next);
      // 数字在后台更新；等它会让刚出现的“撤销”先转圈，看起来像正在撤销。
      void Promise.allSettled([refreshSummary(), refreshHealthScan({ silent: true })]);
    } catch (error) {
      message.error(actionErrorMessage(error));
    } finally {
      const next = new Set(checkingHealthIds.value);
      next.delete(item.id);
      checkingHealthIds.value = next;
    }
  }

  function replaceMoved(item: HealthRow) {
    if (!item.hasSnapshot) return void resolveMoved(item, 'replace');
    Alert.alert({
      title: t('organize.health.moved.confirmTitle'),
      content: t('organize.health.moved.confirmArchive'),
      okText: t('organize.health.moved.replace'),
      cancelText: t('common.cancel'),
      onOk: () => resolveMoved(item, 'replace'),
    });
  }

  const archiveVisible = ref(false);
  const archiveBookmarkId = ref('');
  function openArchive(id: string) {
    archiveBookmarkId.value = id;
    archiveVisible.value = true;
  }

  async function markHealthNormal(item: BookmarkHealthItem) {
    try {
      const response = await markBookmarkHealthNormal(item.id);
      if (response.status !== 200 || !response.data?.ok) {
        message.error(response.msg || t('organize.actionFailed'));
        return;
      }
      organize.removeIssueItems('bookmark_health', (entry) => (entry as BookmarkHealthItem).id === item.id);
      message.success(t('organize.health.markNormalSuccess'));
      await Promise.all([refreshSummary(), refreshHealthScan({ silent: true })]);
    } catch (error) {
      message.error(actionErrorMessage(error));
    }
  }

  function resetOrganizer() {
    organize.untaggedPosition = null;
    clearUntaggedNoteReturn();
    untaggedKeyword.value = '';
    untaggedType.value = 'all';
    untaggedBatchMode.value = false;
    selectedUntaggedKeys.value = [];
    void router.replace('/organize');
    organizeMainRef.value?.scrollTo({ top: 0 });
  }
  function leaveOrganizer() {
    returnToPreviousPage(router, '/search');
  }

  useMobileTopBar(['organizeCenter'], {
    title: () => t('organize.title'),
    onBack: leaveOrganizer,
    onTitleClick: resetOrganizer,
    onAuxiliaryAction: openPublications,
    auxiliaryActionLabel: () => showPublicScope.value ? t('publicResources.title') : '',
    auxiliaryActionIcon: () => icon.cloudSpace.preview.globe,
    showNotification: false,
  });

  watch(organizeOwnerKey, async (ownerKey) => {
    stopHealthPolling();
    healthRequestGeneration += 1;
    healthSummary.value = null;
    healthSummaryError.value = false;
    organize.resetForOwner(ownerKey);
    untaggedKeyword.value = '';
    untaggedType.value = 'all';
    untaggedBatchMode.value = false;
    selectedUntaggedKeys.value = [];
    await Promise.all([organize.loadSummary({ silent: true, entry: true }), loadActiveView(true)]);
  });

  watch(duplicateModalVisible, async (visible) => {
    if (visible) return;
    await nextTick();
    if (duplicateReturnFocus?.isConnected) duplicateReturnFocus.focus({ preventScroll: true });
    else organizeMainRef.value?.focus({ preventScroll: true });
    duplicateReturnFocus = null;
  });

  watch(
    () => [route.query.issue, route.query.health, route.query._rt, bookmark.isDesktop],
    async () => {
      if (!mounted) return;
      if (bookmark.isMobile) void scrollMobileNavigationToActive(mobileNavScrollBehavior());
      if (activeView.value !== 'bookmark_health') stopHealthPolling();
      if (activeView.value !== 'untagged') {
        untaggedBatchMode.value = false;
        selectedUntaggedKeys.value = [];
        mobileUntaggedActionsOpen.value = false;
      }
      await loadActiveView(true);
      if (route.query._rt) await refreshSummary();
    },
  );

  onMounted(async () => {
    document.addEventListener('visibilitychange', handleHealthVisibilityChange);
    organize.resetForOwner(organizeOwnerKey.value);
    mounted = true;
    await Promise.all([organize.loadSummary({ silent: true, entry: true }), loadActiveView(true)]);
    await scrollMobileNavigationToActive();
  });

  onActivated(() => {
    if (!mounted) return;
    if (!activatedOnce) {
      activatedOnce = true;
      return;
    }
    void Promise.all([organize.loadSummary({ silent: true, entry: true }), loadActiveView(true)]);
  });

  onDeactivated(stopHealthPolling);

  onBeforeUnmount(() => {
    untaggedLoadGeneration += 1;
    stopHealthPolling();
    healthRequestGeneration += 1;
    document.removeEventListener('visibilitychange', handleHealthVisibilityChange);
  });
</script>

<style scoped lang="less">
  .organize-ai-status {
    margin-left: auto;
    flex-shrink: 0;
    padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
    border: 1px solid var(--primary-color);
    border-radius: 20px;
    color: var(--primary-color);
    font-size: var(--ui-font-10, 10px);
    line-height: var(--ui-layout-18, 18px);
    white-space: nowrap;
  }
  .organize-ai-status.paused {
    color: var(--desc-color);
    border-color: var(--desc-color);
  }
  .organize-center-route {
    width: 100%;
    height: 100%;
    min-height: 0;
    color: var(--text-color);
  }

  .organize-shell {
    --organize-accent: var(--primary-color);
  }

  @media (min-width: 768px) {
    .organize-main {
      padding: var(--ui-space-18, 18px) clamp(var(--ui-space-12, 12px), 1.5vw, var(--ui-space-22, 22px)) 0;
    }
  }

  .organize-page,
  .organize-workspace,
  .organize-main {
    width: 100%;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
  }

  .organize-workspace {
    display: grid;
    grid-template-columns: clamp(var(--ui-layout-178, 178px), 15.1vw, var(--ui-layout-224, 224px)) minmax(0, 1fr);
    background: var(--workspace-open-canvas);
  }

  .organize-sidebar {
    overflow: hidden auto;
    padding: var(--ui-space-22, 22px) var(--ui-space-13, 13px);
    border-right: 1px solid var(--workspace-border);
    color: var(--workspace-muted);
  }

  .organize-nav-group {
    display: grid;
    gap: var(--ui-space-8, 8px);
    grid-template-columns: minmax(0, 1fr);
  }

  .organize-nav-group + .organize-nav-group {
    border-top: 1px solid var(--workspace-border);
    margin-top: var(--ui-space-22, 22px);
    padding-top: var(--ui-space-18, 18px);
  }

  .organize-sidebar__heading {
    padding-inline: var(--ui-space-10, 10px);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }

  .organize-nav-item.b_btn {
    width: 100%;
    height: var(--ui-control-34, 34px);
    display: grid;
    grid-template-columns: var(--ui-layout-16, 16px) minmax(0, 1fr) auto;
    gap: var(--ui-space-8, 8px);
    padding: 0 var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 9px;
    color: inherit;
    background: transparent;
    text-align: left;
    line-height: 1.4;
    font-size: var(--ui-font-13, 13px);
    transition:
      color 0.16s ease,
      background-color 0.16s ease,
      border-color 0.16s ease;
  }

  .organize-nav-item > span:nth-child(2) {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .organize-nav-item.b_btn:hover,
  .organize-nav-item:focus-visible {
    color: var(--workspace-purple-text);
    background: var(--workspace-canvas);
  }

  .organize-nav-item.b_btn.active {
    border-color: var(--primary-color);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-weight: 650;
  }

  .organize-nav-item__count {
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }

  .organize-main {
    min-width: 0;
    overflow: hidden;
  }

  .organize-scroll-view,
  .organize-issue-view {
    height: 100%;
    min-height: 0;
    overflow: hidden auto;
    padding: var(--ui-space-2, 2px) var(--ui-space-4, 4px) var(--ui-space-24, 24px);
    box-sizing: border-box;
    scrollbar-gutter: stable;
  }

  .organize-overview__loading {
    height: auto;
    min-height: 100%;
  }

  .organize-issue-view {
    display: flex;
    flex-direction: column;
  }

  .organize-issue-view.has-batch-bar {
    padding-bottom: var(--ui-layout-96, 96px);
  }

  .organize-issue-view--pending {
    overflow: hidden;
  }

  .organize-view-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
    margin-bottom: var(--ui-space-18, 18px);
  }

  .organize-view-heading--compact {
    flex: 0 0 auto;
    margin-bottom: var(--ui-space-14, 14px);
  }

  .organize-view-heading h2 {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-20, 20px);
    line-height: 1.35;
  }

  .organize-view-heading p {
    margin: var(--ui-space-5, 5px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
  }

  .organize-pending-content {
    min-height: 0;
    flex: 1 1 auto;
  }

  .organize-filter-bar {
    flex: 0 0 auto;
    display: grid;
    grid-template-columns: 1fr minmax(var(--ui-layout-160, 160px), var(--ui-layout-320, 320px)) auto auto;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-10, 10px);
  }

  .organize-filter-bar__tabs {
    justify-self: start;
  }

  .organize-filter-bar__search,
  .organize-filter-bar__type {
    min-width: 0;
  }

  .organize-resource-row__actions,
  .organize-duplicate-card__actions,
  .organize-health-row__actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-7, 7px);
    flex-wrap: wrap;
  }

  .organize-list-state {
    min-height: var(--ui-layout-240, 240px);
    flex: 1 1 auto;
  }

  .organize-list-state__content {
    min-height: 100%;
  }

  .organize-resource-row,
  .organize-duplicate-card,
  .organize-health-row {
    min-width: 0;
    display: grid;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-13, 13px) var(--ui-space-14, 14px);
    border: 1px solid var(--surface-border-color);
    border-radius: 15px;
    background: var(--card-background);
  }

  .organize-resource-row {
    grid-template-columns: var(--ui-layout-40, 40px) minmax(0, 1fr) auto;
  }

  .organize-resource-row.is-batch-mode {
    grid-template-columns: auto var(--ui-layout-40, 40px) minmax(0, 1fr);
    cursor: pointer;
    align-items: center;
    .organize-resource-row__body small { display: none; }
  }

  .organize-resource-row.is-batch-mode.is-selected {
    background: var(--workspace-purple-selected);
    border-color: var(--primary-color);
  }

  .organize-resource-row.is-batch-mode:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    .organize-resource-row.is-batch-mode:hover {
      border-color: var(--primary-color);
    }
  }

  .organize-resource-row__icon,
  .organize-duplicate-card__icon {
    width: var(--ui-layout-38, 38px);
    height: var(--ui-layout-38, 38px);
    display: grid;
    place-items: center;
    border-radius: 11px;
    color: var(--primary-color);
    background: var(--workspace-panel-bg-color);
  }

  .organize-resource-row__icon.is-bookmark,
  .organize-duplicate-card__icon {
    background: var(--workspace-purple-selected);
  }

  .organize-resource-row__icon.is-note {
    background: var(--workspace-note-selected);
    color: var(--resource-note-color, #00a884);
  }

  .organize-resource-row__icon.is-file {
    background: var(--workspace-file-selected);
    color: var(--resource-file-color, #f59e0b);
  }

  .organize-resource-row__body,
  .organize-duplicate-card__body,
  .organize-health-row__body {
    min-width: 0;
  }

  .organize-resource-row__title-line,
  .organize-duplicate-card__heading,
  .organize-health-row__heading {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }

  .resource-link.b_btn {
    min-width: 0;
    padding: 0;
    height: auto;
    color: var(--workspace-text);
    font-size: inherit;
    &:hover, &:focus-visible { color: var(--workspace-purple-text); }
  }
  .organize-duplicate-card__heading small { flex: none; color: var(--workspace-muted); }
  .organize-resource-row__title-line strong,
  .organize-duplicate-card__heading strong,
  .organize-health-row__heading strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .organize-resource-row__body p,
  .organize-duplicate-card__body p,
  .organize-health-row__body p {
    margin: var(--ui-space-4, 4px) 0;
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.45;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .organize-resource-row__body small,
  .organize-health-row__body small {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .organize-type-chip,
  .organize-status-chip {
    flex: 0 0 auto;
    padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
    border: 1px solid var(--surface-border-color);
    border-radius: 999px;
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-10, 10px);
    line-height: var(--ui-layout-17, 17px);
    font-style: normal;
  }

  .organize-type-chip.is-bookmark {
    color: var(--resource-bookmark-color, #615ced);
  }

  .organize-type-chip.is-note {
    color: var(--resource-note-color, #00a884);
  }

  .organize-type-chip.is-file {
    color: var(--resource-file-color, #f59e0b);
  }

  .organize-status-chip.is-blocked {
    border-color: var(--danger-color, #dc3f4f);
    color: var(--danger-color, #dc3f4f);
    background: var(--card-background);
  }

  .organize-status-chip.is-recommended {
    border-color: var(--primary-color);
    color: var(--primary-color);
    background: var(--card-background);
  }

  .organize-duplicate-card {
    grid-template-columns: var(--ui-layout-42, 42px) minmax(0, 1fr) auto;
  }

  .organize-duplicate-card__members {
    display: flex;
    gap: var(--ui-space-6, 6px);
    flex-wrap: wrap;
  }

  .organize-duplicate-card__members span {
    max-width: var(--ui-layout-180, 180px);
    padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
    overflow: hidden;
    border-radius: 6px;
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-11, 11px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .organize-health-scan {
    flex: 0 0 auto;
    display: grid;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-10, 10px);
    padding: var(--ui-space-14, 14px);
    border: 1px solid var(--surface-border-color);
    border-radius: 13px;
    background: var(--card-background);
  }

  .organize-health-scan.is-running,
  .organize-health-scan.is-queued {
    border-color: var(--primary-color);
  }

  .organize-health-scan.is-completed_with_errors,
  .organize-health-scan.is-failed,
  .organize-health-scan.is-error {
    border-color: var(--danger-color, #dc3f4f);
  }

  .organize-health-scan__heading {
    min-width: 0;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .organize-health-scan__heading > div {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-3, 3px);
  }

  .organize-health-scan__heading strong {
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }

  .organize-health-scan__heading > div > span,
  .organize-health-scan__coverage,
  .organize-health-scan__progress-copy span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.45;
  }

  .organize-health-scan__coverage {
    margin: 0;
  }

  .organize-health-scan__progress-copy {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    font-size: var(--ui-font-12, 12px);
  }

  .organize-health-scan__progress-copy strong {
    color: var(--primary-color);
    font-variant-numeric: tabular-nums;
  }

  .organize-health-scan__results {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }

  .organize-health-scan__results.has-4 {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .organize-health-scan__results.has-5 {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }

  .organize-health-result,
  .organize-health-result.b_btn {
    min-width: 0;
    width: 100%;
    height: auto;
    display: grid;
    align-content: start;
    justify-content: start;
    gap: var(--ui-space-2, 2px);
    padding: var(--ui-space-9, 9px) var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 10px;
    box-sizing: border-box;
    color: var(--text-color);
    font-weight: 400;
    line-height: 1.45;
    text-align: left;
    white-space: normal;
  }

  // “正常”没有可看的列表，保持纯数字；能点开的才有边框和底色。
  .organize-health-result.b_btn[aria-pressed='false'] {
    border-color: var(--surface-border-color);
    background: var(--workspace-panel-bg-color);
  }

  .organize-health-result strong {
    font-size: var(--ui-font-18, 18px);
    font-variant-numeric: tabular-nums;
  }

  .organize-health-result span {
    font-size: var(--ui-font-12, 12px);
  }

  .organize-health-result:not([aria-pressed='true']) span {
    color: var(--desc-color);
  }

  @media (hover: hover) and (pointer: fine) {
    .organize-health-result.b_btn[aria-pressed='false']:hover {
      border-color: var(--primary-color);
    }
  }

  .organize-health-scan__stale {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-border-color);
    color: var(--danger-color, #dc3f4f);
    font-size: var(--ui-font-12, 12px);
  }

  .organize-inline-warning {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-bottom: var(--ui-space-10, 10px);
    padding: var(--ui-space-9, 9px) var(--ui-space-11, 11px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.45;
  }

  .organize-inline-warning.is-error {
    border-color: var(--danger-color, #dc3f4f);
    color: var(--danger-color, #dc3f4f);
    background: var(--card-background);
  }

  .organize-health-row {
    grid-template-columns: var(--ui-layout-34, 34px) minmax(0, 1fr) auto;
  }

  .organize-health-row__status {
    width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    display: grid;
    place-items: center;
    border: 2px solid var(--surface-border-color);
    border-radius: 50%;
    color: var(--desc-color);
    background: var(--card-background);
  }

  .organize-health-row.is-suspect .organize-health-row__status {
    border-color: var(--danger-color, #dc3f4f);
    color: var(--danger-color, #dc3f4f);
  }

  .organize-health-row__reason {
    display: block;
    margin-bottom: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.45;
  }

  .organize-health-row__body small {
    display: flex;
    flex-wrap: wrap;
    column-gap: var(--ui-space-12, 12px);
  }

  .organize-health-row__moved {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--ui-space-3, 3px) var(--ui-space-10, 10px);
    margin: var(--ui-space-4, 4px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.55;

    dd {
      display: flex;
      flex-wrap: wrap;
      column-gap: var(--ui-space-10, 10px);
      min-width: 0;
      margin: 0;
    }

    b {
      min-width: 0;
      color: var(--text-color);
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    span {
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .organize-health-row.is-handled {
    align-items: center;
    padding-block: var(--ui-space-12, 12px);

    /* 处理后只剩“撤销”，窄屏也放在右侧同一行。 */
    .organize-health-row__actions {
      grid-column: auto;
    }

    .organize-health-row__status {
      border-color: var(--success-color);
      color: var(--success-color);
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
      white-space: normal;
    }

    p .b_btn {
      position: relative;
      display: inline;
      height: auto;
      padding: 0;
      font-size: inherit;
      font-weight: 600;
      line-height: inherit;
    }

    /* 文字按钮跟在句子后面，可点范围向四周放大。 */
    p .b_btn::after {
      position: absolute;
      inset: calc(-1 * var(--ui-space-12, 12px)) calc(-1 * var(--ui-space-8, 8px));
      content: '';
    }
  }

  .organize-list-retry {
    margin: var(--ui-space-16, 16px) auto 0;
  }

  .organize-state {
    min-height: var(--ui-layout-230, 230px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-24, 24px);
    box-sizing: border-box;
    color: var(--desc-color);
    text-align: center;
  }

  .organize-state strong {
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
  }

  .organize-state__mark {
    width: var(--ui-layout-46, 46px);
    height: var(--ui-layout-46, 46px);
    display: grid;
    place-items: center;
    border: 2px solid var(--success-color, #00a884);
    border-radius: 50%;
    color: var(--success-color, #00a884);
    font-size: var(--ui-font-21, 21px);
    font-weight: 800;
  }

  .organize-state--error {
    border: 1px solid var(--danger-color, #dc3f4f);
    border-radius: 14px;
    background: var(--card-background);
  }

  .duplicate-review {
    display: grid;
    gap: var(--ui-space-14, 14px);
  }

  .duplicate-review__url {
    display: grid;
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-11, 11px) var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--workspace-panel-bg-color);
  }

  .duplicate-review__url span,
  .duplicate-review__hint,
  .duplicate-review__recommendation span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .duplicate-review__url strong {
    overflow-wrap: anywhere;
    font-size: var(--ui-font-13, 13px);
  }

  .duplicate-review__hint {
    margin: 0;
  }

  .duplicate-review__members {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px);
  }

  .duplicate-candidate {
    width: 100%;
    height: auto;
    min-height: var(--ui-layout-128, 128px);
    display: flex;
    align-items: stretch;
    flex-direction: column;
    gap: var(--ui-space-7, 7px);
    padding: var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 13px;
    color: var(--text-color);
    background: var(--card-background);
    text-align: left;
    white-space: normal;
  }

  .duplicate-candidate.selected {
    border: 2px solid var(--primary-color);
    padding: var(--ui-space-11, 11px);
    box-shadow: inset 4px 0 0 var(--primary-color);
  }

  .duplicate-candidate.blocked {
    border-color: var(--danger-color, #dc3f4f);
  }

  .duplicate-candidate__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }

  .duplicate-candidate__header strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .duplicate-candidate__meta,
  .duplicate-candidate__blockers {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.4;
  }

  .duplicate-candidate__blockers {
    color: var(--danger-color, #dc3f4f);
  }

  .duplicate-candidate__tags {
    display: flex;
    gap: var(--ui-space-5, 5px);
    flex-wrap: wrap;
  }

  .duplicate-candidate__tags span {
    padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
    border: 1px solid var(--surface-border-color);
    border-radius: 999px;
    color: var(--resource-tag-color, #ec4899);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-10, 10px);
  }

  .duplicate-candidate__tags em {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-style: normal;
  }

  .duplicate-review__recommendation {
    display: flex;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border-left: 4px solid var(--primary-color);
    border-radius: 8px;
    background: var(--workspace-panel-bg-color);
  }

  .duplicate-review__footer {
    width: 100%;
    min-height: var(--ui-layout-56, 56px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-18, 18px);
    box-sizing: border-box;
    border-top: 1px solid var(--surface-divider-color);
  }

  .duplicate-review__footer > span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .duplicate-review__footer > div {
    display: flex;
    gap: var(--ui-space-8, 8px);
  }

  :global(.organize-duplicate-modal__content) {
    overflow: hidden auto;
  }

  .organize-mobile-nav {
    display: none;
  }

  @media (max-width: 1100px) and (min-width: 768px) {
    .organize-filter-bar {
      grid-template-columns: minmax(0, 1fr) auto auto;
    }

    .organize-filter-bar__tabs {
      grid-column: 1 / -1;
    }

    .organize-resource-row,
    .organize-duplicate-card,
    .organize-health-row {
      align-items: flex-start;
    }

    .organize-resource-row__actions,
    .organize-duplicate-card__actions,
    .organize-health-row__actions {
      grid-column: 2 / -1;
      justify-content: flex-start;
    }
  }

  @media (max-width: 767px) {
    .organize-shell {
      padding: 0;
      background: var(--workspace-canvas);
    }

    .organize-page {
      display: flex;
      flex-direction: column;
    }

    .organize-workspace {
      min-height: 0;
      display: flex;
      flex: 1 1 auto;
    }

    .organize-main {
      display: flex;
      flex-direction: column;
      padding-inline: var(--ui-space-13, 13px);
      background: var(--workspace-canvas);
    }

    .mobile-categories {
      display: flex;
      flex: none;
      align-items: center;
      margin: 0 calc(-1 * var(--ui-space-13, 13px)) var(--ui-space-8, 8px);
      border-bottom: 1px solid var(--workspace-border);
      background: var(--workspace-content);
    }
    .more-categories.b_btn {
      flex: none;
      width: var(--mobile-touch-size, var(--ui-control-44, 44px));
      height: var(--mobile-touch-size, var(--ui-control-44, 44px));
      padding: 0;
      border-left: 1px solid var(--workspace-border);
      border-radius: 0;
      > :first-child { transform: rotate(-90deg); }
      &.backwards > :first-child { transform: rotate(90deg); }
    }
    .organize-mobile-nav {
      display: flex;
      flex: 1;
      position: relative;
      gap: var(--ui-space-4, 4px);
      padding: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
      overflow-x: auto;
      scrollbar-width: none;
      scroll-snap-type: x proximity;
      scroll-padding-inline: var(--ui-space-12, 12px);
    }

    .organize-mobile-nav::-webkit-scrollbar {
      display: none;
    }

    .organize-mobile-nav__item.b_btn {
      height: var(--mobile-touch-size, var(--ui-control-44, 44px));
      display: flex;
      flex: 0 0 auto;
      gap: var(--ui-space-6, 6px);
      padding: 0 var(--ui-space-10, 10px);
      border: 0;
      border-radius: 8px;
      color: var(--workspace-muted);
      background: transparent;
      font-size: var(--ui-font-12, 12px);
      scroll-snap-align: start;
    }

    .organize-mobile-nav__item.b_btn:focus-visible {
      outline-offset: -2px;
    }

    .organize-mobile-nav__item.b_btn.active {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      font-weight: 650;
    }

    .organize-mobile-nav__count {
      font-size: var(--ui-font-11, 11px);
    }

    .organize-scroll-view,
    .organize-issue-view {
      min-height: 0;
      flex: 1 1 auto;
      padding: 0 0 18px;
    }

    .organize-issue-view--pending {
      overflow: hidden;
    }

    .organize-view-heading {
      align-items: flex-start;
      gap: 10px;
      margin: 2px 2px 14px;
    }

    .organize-view-heading h2 {
      font-size: 21px;
    }

    .organize-view-heading p {
      display: block;
      font-size: 12px;
    }

    .organize-view-heading > .b_btn {
      min-height: 40px;
      flex: 0 0 auto;
    }

    .organize-filter-bar {
      grid-template-columns: minmax(0, 1fr) 118px;
    }

    .organize-filter-bar > .b_btn {
      width: 100%;
      min-height: 44px;
    }

    .organize-filter-bar__submit {
      grid-column: 1;
    }

    .organize-filter-bar__batch {
      grid-column: 2;
    }

    .organize-health-scan {
      padding: 12px;
    }

    .organize-health-scan__progress-copy {
      align-items: flex-start;
      flex-direction: column;
      gap: 3px;
    }

    .organize-health-scan__results:is(.has-4, .has-5) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    /* 五项时“正常”单独占一行，其余两两并排。 */
    .organize-health-scan__results.has-5 > :first-child {
      grid-column: 1 / -1;
      display: flex;
      align-items: baseline;
      gap: var(--ui-space-6, 6px);
      padding-block: var(--ui-space-2, 2px);
    }

    .organize-resource-row,
    .organize-duplicate-card,
    .organize-health-row {
      align-items: flex-start;
      padding: 12px;
    }

    .organize-resource-row {
      grid-template-columns: 36px minmax(0, 1fr);
    }

    .organize-resource-row.is-batch-mode {
      grid-template-columns: auto 36px minmax(0, 1fr);
    }

    .organize-duplicate-card {
      grid-template-columns: 38px minmax(0, 1fr);
    }

    .organize-health-row {
      grid-template-columns: 32px minmax(0, 1fr);
    }

    /* 原因标签较长，换到下一行，不挤掉书签名称。 */
    .organize-health-row__heading {
      flex-wrap: wrap;
      row-gap: var(--ui-space-4, 4px);
    }

    .organize-resource-row__actions,
    .organize-duplicate-card__actions,
    .organize-health-row__actions {
      grid-column: 2 / -1;
      justify-content: flex-start;
    }


    .organize-duplicate-card__heading { flex-wrap: wrap; }
    .organize-duplicate-card__heading small { flex: 0 1 auto; }
    .resource-link.b_btn { min-height: var(--mobile-touch-size, var(--ui-control-44, 44px)); }
    .organize-resource-row__actions :deep(.b_btn),
    .organize-duplicate-card__actions :deep(.b_btn),
    .organize-health-row__actions :deep(.b_btn) {
      min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
    }

    .organize-health-row.is-handled {
      grid-template-columns: var(--ui-layout-32, 32px) minmax(0, 1fr) auto;
    }

    .duplicate-review__members {
      grid-template-columns: 1fr;
    }

    .duplicate-candidate {
      min-height: 116px;
    }

    .duplicate-review__recommendation {
      flex-direction: column;
    }

    .duplicate-review__footer {
      align-items: stretch;
      flex-direction: column;
      padding-bottom: max(10px, env(safe-area-inset-bottom));
    }

    .duplicate-review__footer > div {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }

    .duplicate-review__footer :deep(.b_btn) {
      width: 100%;
      min-height: 44px;
    }
  }

  :global(html.light-note-mobile-rendering .organize-nav-item.active),
  :global(html.light-note-mobile-rendering .duplicate-candidate.selected) {
    border-color: var(--primary-color);
    box-shadow: none;
  }

  :global(html.light-note-mobile-rendering .organize-resource-row),
  :global(html.light-note-mobile-rendering .organize-duplicate-card),
  :global(html.light-note-mobile-rendering .organize-health-row) {
    box-shadow: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .organize-nav-item.b_btn {
      transition: none;
    }
  }
</style>
