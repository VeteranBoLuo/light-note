<template>
  <section
    v-range-selection-scroll="resourceType === 'tag' ? iconRangeSelection : suggestionRangeSelection"
    ref="scrollRoot"
    @scroll.passive="updatePinnedGroup"
    class="organize-suggestion-workspace"
    :class="{ 'has-icon-batch': resourceType === 'tag' && iconReview.selecting.value }"
  >
    <header
      :inert="batch.busy.value || batchPreparing || iconReview.batchBusy.value || undefined"
      class="workspace-header"
      ><div
        ><h2>{{ t('organizeWorkspace.title') }}</h2
        ><p>{{ t('organizeWorkspace.description') }}</p></div
      ><div class="workspace-tools"
        ><BButton v-if="run && !reviewEntry" type="primary" @click="resetDraft">{{
          t('organize.aiSuggestions.regenerate')
        }}</BButton></div
      ></header
    >
    <div v-if="reviewEntry" class="workspace-notice review-entry">
      <span>{{ t('organizeWorkspace.reviewEntryHint') }}</span>
      <BButton @click="exitReviewEntry">{{ t('organizeWorkspace.exitReviewEntry') }}</BButton>
    </div>
    <div v-if="error" class="workspace-notice" role="alert"
      ><span>{{ error }}</span
      ><BButton @click="loadLatest">{{ t('common.retry') }}</BButton></div
    >
    <div v-if="loading && !run" class="workspace-empty"
      ><BLoading delayed :loading="true" inline :title="t('organizeWorkspace.loading')"
    /></div>
    <div v-else-if="!run && !error" class="workspace-empty"
      ><h3>{{ t('organizeWorkspace.empty') }}</h3
      ><p>{{ t('organizeWorkspace.emptyHint') }}</p
      ><BButton type="primary" @click="resetDraft">{{ t('organize.summaryView.aiAction') }}</BButton></div
    >
    <section v-if="run" class="workspace-results" :aria-busy="loading">
      <BCard class="workspace-overview" padding="0" radius="16px">
        <header class="workspace-run-header">
          <div class="workspace-run-identity">
            <h3>{{ t('organizeWorkspace.runTitle', { count: run.summary.total }) }}</h3>
            <small>{{ date(run.createdAt) }}</small>
            <BChip
              :tone="
                run.status === 'paused' || activeAi
                  ? 'pending'
                  : overviewWarning || aiFailed || countStatuses(['failed', 'conflict'])
                    ? 'danger'
                    : run.status === 'ended'
                      ? 'neutral'
                      : 'success'
              "
              ><span class="workspace-run-status"
                ><SvgIcon
                  :src="statusIcon"
                  size="14"
                  :class="{ 'status-spinning': statusWorking }"
                  aria-hidden="true"
                />{{ runStatusLabel }}</span
              ></BChip
            >
          </div>
          <div
            class="workspace-tools"
            :inert="batch.busy.value || batchPreparing || iconReview.batchBusy.value || undefined"
          >
            <BButton
              v-if="run.review?.retryFiles && ['completed', 'ended', 'failed', 'cancelled'].includes(run.status)"
              class="workspace-retry-files"
              :disabled="loading || draftBusy"
              :aria-busy="(loading && !draftBusy) || undefined"
              @click="retryFiles"
              >{{ t('organizeFile.retry') }}</BButton
            >
            <BButton
              v-if="run.canPause"
              v-bind="runControlProps('pause')"
              @click="controlRun('pause')"
              >{{ t(run.runVersion === 3 ? 'organizeProgress.pauseAi' : 'organizeProgress.pauseProcessing') }}</BButton
            >
            <BButton
              v-if="run.canResume"
              v-bind="runControlProps('resume')"
              @click="controlRun('resume')"
              >{{ t(run.runVersion === 3 ? 'organizeProgress.resumeAi' : 'organizeLifecycle.resume') }}</BButton
            >
            <BButton
              v-if="run.canEnd || ((run.runVersion || 1) < 2 && queuedCount > 0)"
              v-bind="runControlProps('end')"
              @click="cancelRemaining"
              >{{ t('organizeLifecycle.end') }}</BButton
            >
          </div>
        </header>
        <OrganizeRunProgress
          v-if="run.runVersion === 3 ? run.overview : run.progress"
          :run="run"
          :mobile="bookmark.isMobile"
        />
        <div
          v-else-if="loading"
          class="workspace-empty"
          :style="{ minHeight: bookmark.isMobile ? '360px' : 'var(--ui-layout-180, 180px)' }"
          ><BLoading delayed :loading="true" inline
        /></div>
        <p v-if="run.ruleRetrying" class="workspace-ai-warning" role="status">{{
          t('organizeLifecycle.ruleRetrying')
        }}</p>
        <p v-if="run.skipped" class="workspace-background">{{
          t('organizeLifecycle.skippedCount', { count: run.skipped })
        }}</p>
        <div v-if="run.status === 'paused'" class="workspace-run-notice">
          <div class="workspace-run-notice-copy" role="status">
            <SvgIcon class="workspace-run-notice-icon" :src="icon.message.info" size="16" aria-hidden="true" />
            <div>
              <p>{{
                t(
                  `${run.runVersion === 3 ? 'organizeProgress.pauseReasons' : 'organizeLifecycle.reasons'}.${run.pauseReason || 'user'}`,
                )
              }}</p>
              <p v-if="run.inFlight" class="workspace-run-notice-hint">{{
                t(run.runVersion === 3 ? 'organizeProgress.pausing' : 'organizeLifecycle.pausing')
              }}</p>
              <p v-if="run.pauseReason === 'quota' && run.canResume" class="workspace-run-notice-hint">{{
                t('organizeProgress.quotaResumeHint', {
                  action: t(run.runVersion === 3 ? 'organizeProgress.resumeAi' : 'organizeLifecycle.resume'),
                })
              }}</p>
            </div>
          </div>
          <BButton v-if="run.pauseReason === 'quota'" @click="acquireQuotaVisible = true">{{
            t('entitlementJourney.acquire')
          }}</BButton>
        </div>
        <EntitlementAcquireModal
          v-if="acquireQuotaVisible"
          v-model:visible="acquireQuotaVisible"
          asset="ai"
          source="organize"
          :return-path="acquireReturnPath"
        />
      </BCard>
      <nav
        :inert="batch.busy.value || batchPreparing || iconReview.batchBusy.value || undefined"
        class="workspace-filters"
        :aria-label="t('organizeWorkspace.filter')"
      >
        <BTabs v-model:active-tab="resourceType" :options="resourceTabs" variant="pill" class="workspace-tabs">
          <template #label="{ tab }"
            ><span class="resource-tab-label" :class="tab.key"
              ><SvgIcon :src="resourceIcons[tab.key as ResourceType]" size="16" />{{ tab.label }}</span
            ></template
          >
        </BTabs>
        <BSelect
          variant="compact"
          :leading-icon="icon.cloudSpace.filter"
          :highlighted="kind !== 'all'"
          v-model:value="kind"
          :options="kindOptions"
          :aria-label="t('organizeWorkspace.checkFilter')"
        />
      </nav>
      <p class="workspace-count-hint">{{ t('organizeProgress.tabHint') }}</p>
      <p
        v-if="resourceType === 'tag' && iconReview.selecting.value && iconReview.outcome.value"
        class="batch-outcome"
        role="status"
        >{{ t('organizeIcons.batchResult', iconReview.outcome.value) }}</p
      >
      <p v-if="batch.outcome.value" class="batch-outcome" role="status">{{
        t('organizeWorkspace.batch.result', batch.outcome.value)
      }}</p>
      <p v-if="actionFeedback" class="workspace-count-hint" role="status">{{ actionFeedback }}</p>
      <div class="workspace-list-heading">
        <span>{{ t('organizeWorkspace.resultsLabel') }}</span>
        <small>{{ t('organizeWorkspace.resultsHint') }}</small>
      </div>
      <p v-if="pageError" class="workspace-notice" role="alert"
        >{{ pageError }} <BButton @click="refresh">{{ t('common.retry') }}</BButton></p
      >
      <div
        ref="listShell"
        class="workspace-list-shell"
        :style="{ minHeight: `max(var(--ui-layout-240, 240px), ${listFloor}px)` }"
        :aria-busy="loading"
      >
        <div v-if="switching && !pageError && loadingHint" class="workspace-switch-feedback" role="status">
          <BLoading :loading="true" inline :title="loadingHint" />
        </div>
        <div
          :class="{ 'is-switching': switching && loadingHint }"
          :inert="switching || undefined"
          :aria-hidden="switching || undefined"
        >
          <div v-if="!resultGroups.length" class="workspace-empty">{{
            loading ? loadingHint : t('organizeWorkspace.noMatching')
          }}</div>
          <section
            v-for="group in resultGroups"
            :key="group.key"
            class="result-group"
            :data-group="group.key"
            :class="`group-${group.key}`"
          >
            <div
              class="group-heading"
              :class="{
                'is-pinned': pinnedGroup === group.key,
                'has-batch-action':
                  (group.key === 'priority' && resourceBatchAvailable && !batch.selecting.value) ||
                  group.key === iconBatchGroup,
              }"
            >
              <BButton
                class="group-toggle"
                :aria-expanded="openGroups.has(group.key)"
                :aria-controls="`group-${group.key}`"
                @click="toggleGroup(group.key)"
              >
                <span class="group-symbol"><SvgIcon :src="group.icon" size="22" /></span>
                <span class="group-copy"
                  ><strong
                    >{{
                      t(
                        resourceType === 'tag' && group.key === 'manual'
                          ? 'organizeIcons.manualGroup'
                          : `organizeWorkspace.groups.${group.key}`,
                      )
                    }}
                    <span class="group-count">{{ run.groupTotals?.[group.key] ?? group.items.length }}</span></strong
                  ><small>{{
                    t(
                      resourceType === 'tag' && group.key === 'manual'
                        ? 'organizeIcons.manualHint'
                        : `organizeWorkspace.groupHints.${group.key}`,
                    )
                  }}</small></span
                >
                <SvgIcon
                  :src="icon.noteTree.chevron"
                  size="18"
                  class="expand-chevron"
                  :class="{ 'is-open': openGroups.has(group.key) }"
                />
              </BButton>
              <BButton
                v-if="group.key === iconBatchGroup"
                class="batch-entry"
                size="small"
                :disabled="iconReview.batchBusy.value || loading"
                @click="iconReview.selecting.value ? iconReview.exitBatch() : iconReview.startBatch()"
                >{{ t(iconReview.selecting.value ? 'common.exitBatch' : 'organizeWorkspace.batch.start') }}</BButton
              >
              <BButton
                v-if="group.key === 'priority' && resourceBatchAvailable && !batch.selecting.value"
                class="batch-entry"
                size="small"
                :loading="batchPreparing"
                :disabled="loading || readingView"
                @click="startResourceBatch"
                >{{ t('organizeWorkspace.batch.start') }}</BButton
              >
            </div>
            <div v-if="group.key === 'priority' && batch.selecting.value" class="resource-batch-toolbar">
              <RangeSelectionHint :controller="suggestionRangeSelection" />
              <div v-if="!bookmark.isMobile" class="batch-selection-info">
                <BCheckbox
                  controlled
                  :model-value="
                    batch.selectedCount.value === batch.applicable.value.length && batch.selectedCount.value > 0
                  "
                  :indeterminate="
                    batch.selectedCount.value > 0 && batch.selectedCount.value < batch.applicable.value.length
                  "
                  :disabled="batch.busy.value || suggestionRangeSelection.selecting"
                  @update:model-value="batch.selectAll"
                  >{{ t('organizeWorkspace.batch.all') }}</BCheckbox
                >
                <span>{{ t('organizeWorkspace.batch.scope') }}</span>
              </div>
              <div class="batch-selection-actions">
                <BButton
                  v-if="!bookmark.isMobile"
                  type="primary"
                  :loading="batch.busy.value"
                  :disabled="!batch.selectedCount.value || loading || suggestionRangeSelection.selecting"
                  @click="batch.apply"
                  >{{ t('organizeWorkspace.batch.apply', { count: batch.selectedCount.value }) }}</BButton
                >
                <BButton :disabled="batch.busy.value" @click="batch.reset">{{ t(bookmark.isMobile ? 'common.exitBatch' : 'common.cancel') }}</BButton>
                <span v-if="batch.busy.value" role="status">{{
                  t('organizeWorkspace.batch.progress', { done: batch.progress.value, total: batch.total.value })
                }}</span>
              </div>
            </div>
            <BCollapse :open="openGroups.has(group.key)">
              <div
                :id="`group-${group.key}`"
                class="group-content"
                :inert="batchPreparing || undefined"
              >
                <BSelect
                  variant="compact"
                  :leading-icon="icon.cloudSpace.filter"
                  :highlighted="reviewFilter !== 'all'"
                  v-if="group.key === 'reviewed'"
                  v-model:value="reviewFilter"
                  :options="reviewFilterOptions"
                  :aria-label="t('organizeWorkspace.reviewFilter')"
                />
                <p v-if="group.key === 'reviewed' && reviewFilter !== 'all'" class="workspace-count-hint" role="status">{{
                  t('organizeWorkspace.reviewVisible', { count: filteredGroupItems(group).length })
                }}</p>
                <BCard
                  v-for="item in filteredGroupItems(group)"
                  v-range-select="{ controller: resourceType === 'tag' ? iconRangeSelection : suggestionRangeSelection, key: item.id, group: group.key }"
                  :key="item.id"
                  as="article"
                  padding="0"
                  :class="{ 'is-quiet': !primarySuggestions(item).length, 'is-expanded': expanded.has(item.id) }"
                  class="workspace-resource"
                  ><header
                    :class="{
                      'is-expandable': item.suggestions.length || workDetails(item).length,
                      'has-selection':
                        batch.selecting.value &&
                        item.suggestions.some((s) => batch.applicable.value.some((a) => a.id === s.id)),
                    }"
                    @click="(item.suggestions.length || workDetails(item).length) && toggleDetails(item.id)"
                    ><BCheckbox
                      v-if="
                        batch.selecting.value &&
                        item.suggestions.some((s) => batch.applicable.value.some((a) => a.id === s.id))
                      "
                      controlled
                      :model-value="resourceSelected(item)"
                      :indeterminate="resourceMixed(item)"
                      :disabled="batch.busy.value"
                      :aria-label="t('organizeWorkspace.batch.select', { title: item.resource.title })"
                      @click.stop
                      @update:model-value="selectResource(item, $event)"
                    />
                    <BButton
                      class="resource-symbol"
                      :class="item.resource.type"
                      :loading="openingFile === item.id"
                      :aria-label="
                        resourceOpenLabel(item) + '：' + (item.resource.title || t('organizeWorkspace.unnamed'))
                      "
                      @click.stop="openOriginal(item)"
                      ><SvgIcon
                        v-if="openingFile !== item.id"
                        :src="item.resource.iconUrl || resourceIcons[item.resource.type]"
                        size="21" /></BButton
                    ><div class="resource-identity"
                      ><h4
                        ><BButton class="resource-title-link" @click.stop="openOriginal(item)">{{
                          item.resource.title || t('organizeWorkspace.unnamed')
                        }}</BButton></h4
                      ><small
                        >{{
                          item.resource.type === 'tag'
                            ? t('organizeWorkspace.resources.tag')
                            : item.resource.source.folder || t('organizeWorkspace.root')
                        }}<template v-if="item.resource.type === 'file'">
                          ·
                          {{
                            t(
                              `organizeFile.${item.resource.reading?.state || (['waiting_content', 'preparing_content'].includes(item.aiStatus) ? 'waiting' : 'legacy')}`,
                            )
                          }}</template
                        ></small
                      ></div
                    >
                    <div class="resource-conclusion-tools">
                      <BChip
                        v-if="item.resource.type === 'tag' && item.outcome"
                        :tone="
                          item.outcome === 'unfinished' ? 'danger' : item.outcome === 'manual' ? 'pending' : 'neutral'
                        "
                        class="resource-outcome"
                      >
                        {{
                          t(
                            item.outcome === 'manual'
                              ? 'organizeIcons.manualGroup'
                              : `organizeProgress.outcomes.${item.outcome}`,
                          )
                        }}
                      </BChip>
                      <span
                        v-if="['priority', 'manual'].includes(group.key) && primarySuggestions(item).length"
                        class="resource-issue-label"
                        :class="`issue-${group.key}`"
                        >{{ resourceConclusion(item) }}</span
                      >
                      <span v-else class="resource-conclusion" :class="`conclusion-${group.key}`">{{
                        resourceConclusion(item)
                      }}</span>
                      <BButton
                        v-if="item.suggestions.length || workDetails(item).length"
                        class="resource-detail-toggle"
                        :aria-expanded="expanded.has(item.id)"
                        :aria-controls="`checks-${item.id}`"
                        :aria-label="
                          t(expanded.has(item.id) ? 'organizeWorkspace.hideChecks' : 'organizeWorkspace.showChecks') +
                          '：' +
                          (item.resource.title || t('organizeWorkspace.unnamed'))
                        "
                        @click.stop="toggleDetails(item.id)"
                      >
                        <SvgIcon
                          :src="icon.noteTree.chevron"
                          size="16"
                          class="expand-chevron"
                          :class="{ 'is-open': expanded.has(item.id) }"
                        />
                      </BButton>
                    </div> </header
                  ><p v-if="resourceSecondaryState(item)" class="resource-state-detail">{{
                    resourceSecondaryState(item)
                  }}</p>
                  <BCollapse :open="expanded.has(item.id)">
                    <div :id="`checks-${item.id}`" class="resource-expanded"
                      ><p v-if="Object.values(item.resource.guards || {}).some(Boolean)" class="resource-guards">{{
                        t('organizeWorkspace.usage', {
                          children: item.resource.guards.children || 0,
                          pinned: item.resource.guards.pinned || 0,
                          references: item.resource.guards.references || 0,
                          todos: item.resource.guards.todos || 0,
                          shares: item.resource.guards.shares || 0,
                        })
                      }}</p
                      ><OrganizeTagIconSuggestion
                        v-for="suggestion in primarySuggestions(item).filter((s) => s.kind === 'tag_icon')"
                        :key="suggestion.id"
                        :suggestion="suggestion"
                        :title="item.resource.title"
                        :review="iconReview"
                        :unfinished="item.outcome === 'unfinished'"
                      />
                      <p v-if="workDetails(item).length" class="resource-work-details">
                        <span v-for="detail in workDetails(item)" :key="detail">{{ detail }}</span>
                      </p>
                      <p v-if="fileReadingDetails(item).length" class="file-reading-details">
                        <span
                          v-for="detail in fileReadingDetails(item)"
                          :key="detail.text"
                          :class="{ 'reading-warning': detail.warning }"
                          >{{ detail.text }}</span
                        >
                      </p>
                      <OrganizeWorkspaceSuggestion
                        v-for="suggestion in primarySuggestions(item).filter((s) => s.kind !== 'tag_icon')"
                        :key="suggestion.id"
                        :run-id="run.id"
                        :resource-title="item.resource.title"
                        :resource-id="item.resource.id"
                        :suggestion="suggestion"
                        :batch-busy="batch.busy.value"
                        :batch-selecting="batch.selecting.value"
                        :batch-selected="batch.selected.has(suggestion.id)"
                        :batch-error="batch.errors.get(suggestion.id)"
                        @batch-select="
                          (checked) => (checked ? batch.selected.add(suggestion.id) : batch.selected.delete(suggestion.id))
                        "
                        :analyzing="['queued', 'running', 'waiting_content', 'preparing_content'].includes(item.aiStatus)"
                        @changed="changed"
                        @busy-change="suggestionBusy"
                        @preview-archive="openArchive"
                      />
                      <div v-if="secondarySuggestions(item).length" class="resource-check-summary">
                        <div class="resource-check-details">
                          <div v-for="suggestion in secondarySuggestions(item)" :key="suggestion.id">
                            <span>{{ t(`organizeWorkspace.checks.${suggestion.kind}`) }}</span>
                            <p
                              ><template v-if="['applied', 'ignored', 'closed', 'expired'].includes(suggestion.status)"
                                ><span :class="{ 'suggestion-applied': suggestion.status === 'applied' }">{{
                                  t(`organizeWorkspace.status.${suggestion.status}`)
                                }}</span>
                                · </template
                              >{{ suggestion.reason }}</p
                            >
                          </div>
                        </div>
                      </div>
                    </div>
                  </BCollapse>
                </BCard>
                <OrganizeGroupContinuation
                  v-if="run.pages && (!(group.key in groupCursors) || groupCursors[group.key] || groupErrors[group.key])"
                  :cursor="groupCursors[group.key]"
                  :loading="groupLoading.has(group.key)"
                  :error="groupErrors[group.key]"
                  :disabled="readingView || loading || switching || writing || batchPreparing"
                  @load="loadGroup(group.key)"
                  @retry="loadGroup(group.key)"
                />
              </div>
            </BCollapse>
          </section>
          <BButton
            v-if="resourceType === 'tag' && tagPageIndex > 0"
            :disabled="loading || iconReview.batchBusy.value"
            @click="
              tagPageIndex--;
              loadPage();
            "
            >{{ t('organizeIcons.previousPage') }}</BButton
          >
          <BButton v-if="nextCursor" class="workspace-more" :loading="loading" @click="loadPage(true)">{{
            t(resourceType === 'tag' ? 'organizeIcons.nextPage' : 'organize.loadMore')
          }}</BButton>
        </div>
      </div>
    </section>
    <ResourceBatchActionBar
      :range-selection="suggestionRangeSelection"
      :open="bookmark.isMobile && resourceType !== 'tag' && batch.selecting.value"
      mobile
      :above-navigation="false"
      :summary="t('organize.selectedCount', { count: batch.selectedCount.value })"
      :clear-label="t('common.cancel')"
      :primary-label="t('organizeWorkspace.batch.apply', { count: batch.selectedCount.value })"
      :more-label="t('common.more')"
      :primary-icon="icon.organize.check"
      :show-clear="false"
      :show-more="false"
      :primary-disabled="!batch.selectedCount.value || loading"
      :primary-loading="batch.busy.value"
      @primary="batch.apply"
    >
      <template #leading>
        <BCheckbox controlled :checked="batch.selectedCount.value > 0 && batch.selectedCount.value === batch.applicable.value.length"
          :indeterminate="batch.selectedCount.value > 0 && batch.selectedCount.value < batch.applicable.value.length"
          :disabled="suggestionRangeSelection.selecting || !suggestionRangeSelection.available"
          :aria-label="t('organizeWorkspace.batch.all')" @change="batch.selectAll" />
      </template>
    </ResourceBatchActionBar>
    <ResourceBatchActionBar
      :range-selection="iconRangeSelection"
      :open="resourceType === 'tag' && iconReview.selecting.value"
      :mobile="bookmark.isMobile"
      :above-navigation="false"
      :summary="t('organize.selectedCount', { count: iconReview.selectedCount.value })"
      :detail="t('organizeIcons.sharedImpact')"
      :aria-label="t('common.batchActions')"
      :clear-label="t('organizeIcons.clearSelection')"
      :primary-label="t('organizeIcons.applySelected', { count: iconReview.selectedCount.value })"
      :more-label="t('common.more')"
      :primary-icon="icon.organize.check"
      :show-clear="false"
      :show-more="false"
      :primary-disabled="!iconReview.selectedCount.value || loading"
      :primary-loading="iconReview.batchBusy.value"
      @primary="iconReview.applySelected"
    >
      <template #leading>
        <BCheckbox
          controlled
          :model-value="
            iconReview.selectedCount.value > 0 && iconReview.selectedCount.value === iconReview.applicable.value.length
          "
          :indeterminate="
            iconReview.selectedCount.value > 0 && iconReview.selectedCount.value < iconReview.applicable.value.length
          "
          :disabled="iconReview.batchBusy.value || loading || !iconReview.applicable.value.length || iconRangeSelection.selecting"
          :aria-label="t('organizeIcons.selectAvailable')"
          @update:model-value="iconReview.selectAll"
        />
      </template>
    </ResourceBatchActionBar>
    <FilePreview
      v-if="previewFile && filePreviewVisible"
      v-model:visible="filePreviewVisible"
      :file-info="previewFile"
      @close="filePreviewVisible = false"
    />
    <component
      :is="fromOverview ? BModal : BDrawer"
      v-bind="fromOverview
        ? { visible: drawer, showFooter: false, fullscreenMobile: true, closeDisabled: starting, contentClass: 'organize-wizard-modal' }
        : { open: drawer, bodyPadding: '0' }"
      :title="run ? t('organize.aiSuggestions.regenerate') : t('organize.summaryView.aiAction')"
      width="var(--ui-layout-660, 660px)"
      @close="closeDrawer"
    >
      <template #header-actions><div ref="wizardHeader" /></template>
      <div v-if="retryConfirmation" class="file-retry-confirmation">
        <p>{{ t('organizeFile.retryHint') }}</p>
        <p>{{ t('organizeFile.automatic') }}</p>
        <p v-if="draftError" role="alert">{{ draftError }}</p>
        <p v-if="preview">{{ t('organizeFile.confirmCount', { count: preview.summary.total }) }}</p>
        <BButton v-if="preview" type="primary" :loading="draftBusy" @click="start">{{
          t('organizeWorkspace.start')
        }}</BButton>
        <BLoading v-else-if="draftBusy" :loading="true" inline />
      </div>
      <OrganizeRunWizard
        :header-target="wizardHeader"
        :from-overview="fromOverview"
        @cancel="closeDrawer"
        :initial-step="initialStep"
        v-if="drawer && !retryConfirmation"
        v-model="draft"
        v-model:preview="preview"
        :busy="draftBusy"
        :error="draftError"
        @clear-error="draftError = ''"
        @preview="preflight"
        @start="start"
      />
    </component>
    <BookmarkSnapshotModal
      v-if="archiveVisible"
      v-model:visible="archiveVisible"
      :bookmark-id="archiveResourceId"
      :draft-context="archiveDraftContext"
    />
  </section>
</template>
<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import { vRangeSelect, vRangeSelectionScroll } from '@/directives/rangeSelection';
  import { useUiDensity } from '@/composables/useUiDensity';
  const { dimension } = useUiDensity();
  import OrganizeRunProgress from './OrganizeRunProgress.vue';
  import { resourceGroup, resourceOutcome, resourceWork, reviewDisposition } from './organizeResourceState';
  import { organizeOverviewStatus } from '@lightnote/shared/organize-progress';
  import EntitlementAcquireModal from '@/components/support/EntitlementAcquireModal.vue';
  const acquireQuotaVisible = ref(false);
  import OrganizeTagIconSuggestion from './OrganizeTagIconSuggestion.vue';
  import ResourceBatchActionBar from '@/components/resourceActions/ResourceBatchActionBar.vue';
  import RangeSelectionHint from '@/components/resourceActions/RangeSelectionHint.vue';
  import useBookmarkStore from '@/store/bookmark';
  import { useOrganizeIconReview } from '@/composables/useOrganizeIconReview';
  import { supportsOrganizeCheck } from '@lightnote/shared/organize-capabilities';
  import { useUserStore } from '@/store';
  import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
  import { consumeOrganizeHandoff } from '@/utils/organizeHandoff';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import {
    defineAsyncComponent,
    computed,
    onActivated,
    onBeforeUnmount,
    nextTick,
    onDeactivated,
    onMounted,
    ref,
    watch,
  } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { apiBasePost } from '@/http/request';
  const FilePreview = defineAsyncComponent(() =>
    import('@/components/FilePreview.vue').then((module) => module.default),
  );
  import { resolveResourceRoute } from '@/utils/resourceNavigation';
  import { openBookmarkUrl } from '@/utils/openBookmark';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useOrganizeBatchApply } from '@/composables/useOrganizeBatchApply';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import { fileReadingReasonKey } from '@/utils/organizeFileReading';
  import OrganizeRunWizard from './OrganizeRunWizard.vue';
  import OrganizeGroupContinuation from './OrganizeGroupContinuation.vue';
  import BookmarkSnapshotModal from '@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue';
  import OrganizeWorkspaceSuggestion from './OrganizeWorkspaceSuggestion.vue';
  import { generateUUID } from '@/utils/common';
  import {
    previewRun,
    previewFileRetry,
    startRun,
    getRun,
    getWorkspace,
    type SuggestionPage,
    cancelRun,
    pauseRun,
    resumeRun,
    type ResourceType,
    type CheckKind,
    type RunOptions,
    type SuggestionRun,
    type WorkspaceItem,
    type SuggestionChange,
  } from '@/api/organizeSuggestionApi';
  const { t, locale } = useI18n();
  const props = defineProps<{ fromOverview?: boolean }>();
  const emit = defineEmits<{
    'refresh-summary': [];
    'run-status': [status: string, pending: boolean];
    'wizard-close': [];
    'wizard-started': [];
  }>();
  const archiveVisible = ref(false);
  const archiveResourceId = ref('');
  const archiveDraftContext = ref<{ runId: string; suggestionId: string }>();
  function openArchive(resourceId: string, suggestionId?: string) {
    archiveDraftContext.value = suggestionId && run.value ? { runId: run.value.id, suggestionId } : undefined;
    archiveResourceId.value = resourceId;
    archiveVisible.value = true;
  }
  const wizardHeader = ref<HTMLElement | null>(null);
  const checks: CheckKind[] = [
    'tags',
    'title',
    'description',
    'empty',
    'duplicate',
    'archive',
    'bookmark_health',
    'tag_icon',
    'tag_merge',
  ];
  const resourceIcons = {
    tag: icon.resource.tag,
    bookmark: icon.resource.bookmark,
    note: icon.resource.note,
    file: icon.organize.file,
  };
  const defaults = (): RunOptions => ({
    resourceTypes: [],
    checks: [],
    scope: 'recent',
    items: [],
  });
  const run = ref<SuggestionRun | null>(null),
    items = ref<WorkspaceItem[]>([]),
    nextCursor = ref<string | null>(null);
  const bookmark = useBookmarkStore();
  const iconReview = useOrganizeIconReview(run, items, changed);
  const tagPageStarts = ref(['']);
  const tagPageIndex = ref(0);
  const loading = ref(false),
    error = ref(''),
    pageError = ref(''),
    resourceType = ref<ResourceType>('bookmark'),
    kind = ref('all');
  const scrollRoot = ref<HTMLElement | null>(null),
    listShell = ref<HTMLElement | null>(null),
    listFloor = ref(0);
  const switching = ref(false),
    displayedKind = ref('all');
  const loadingHint = useLoadingHint(() => loading.value, 'organizeWorkspace.loading');
  const controlling = ref(false);
  type RunControl = 'pause' | 'resume' | 'end';
  const controlAction = ref<RunControl | null>(null);
  function runControlProps(action: RunControl) {
    const submitting = controlAction.value === action;
    return {
      loading: submitting,
      disabled: loading.value || controlling.value,
      'aria-busy': submitting || (loading.value && !controlling.value) || undefined,
    };
  }
  const initialStep = ref(0);
  const starting = ref(false);
  const startedPreview = ref<SuggestionRun | null>(null);
  const user = useUserStore();
  let draftSequence = 0;
  const drawer = ref(false),
    draft = ref(defaults()),
    preview = ref<SuggestionRun | null>(null),
    draftBusy = ref(false),
    draftError = ref('');
  let committingView = false;
  let viewLifetime = 0;
  let sequence = 0,
    disposed = false,
    timer: ReturnType<typeof setTimeout> | undefined,
    previewRequest = '',
    previewKey = '';
  const expanded = ref(new Set<string>());
  const actionFeedback = ref('');
  const reviewFilter = ref('all');
  const reviewFilterOptions = computed(() =>
    ['all', 'applied', 'ignored', 'mixed', 'closed'].map((value) => ({
      value,
      label: t(`organizeWorkspace.reviewFilters.${value}`),
    })),
  );
  const openGroups = ref(new Set(['priority', 'manual', 'unfinished']));
  const groupCursors = ref<Record<string, string | null>>({});
  const groupLoading = ref(new Set<string>());
  const groupErrors = ref<Record<string, string>>({});
  const batchPreparing = ref(false);
  const readingView = ref(false);

  let viewState: {
    id?: string;
    type?: string;
    kind?: string;
    views?: Record<string, { expanded: string[]; groups: string[] }>;
  } = {};
  const detailChoices = new Map<string, boolean>();
  const detailKey = (id: string) => `${run.value?.id}:${resourceType.value}:${kind.value}:${id}`;
  function storedView() {
    return viewState;
  }
  function saveView() {
    if (!run.value) return;
    const views = viewState.id === run.value.id ? viewState.views || {} : {};
    views[`${resourceType.value}:${kind.value}`] = {
      expanded: [...expanded.value],
      groups: [...openGroups.value],
    };
    viewState = { id: run.value.id, type: resourceType.value, kind: kind.value, views };
  }
  const pinnedGroup = ref('');
  function updatePinnedGroup() {
    const root = scrollRoot.value;
    if (!root) return;
    const top = root.getBoundingClientRect().top;
    pinnedGroup.value =
      Array.from(root.querySelectorAll<HTMLElement>('.result-group')).find((group) => {
        const rect = group.getBoundingClientRect();
        return rect.top < top && rect.bottom > top + dimension(48, 'control');
      })?.dataset.group || '';
  }
  function toggleGroup(key: string) {
    const root = scrollRoot.value;
    const group = root?.querySelector<HTMLElement>(`.group-${key}`);
    if (
      openGroups.value.has(key) &&
      root &&
      group &&
      group.getBoundingClientRect().top < root.getBoundingClientRect().top
    ) {
      root.scrollTop += group.getBoundingClientRect().top - root.getBoundingClientRect().top;
    }
    const next = new Set(openGroups.value);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    openGroups.value = next;
    saveView();
    if (next.has(key) && run.value?.pages && !(key in groupCursors.value)) void loadGroup(key);
    nextTick(updatePinnedGroup);
  }
  function fileReadingDetails(item: WorkspaceItem) {
    const reading = item.resource.reading;
    if (!reading) return [];
    const details = new Map<string, { text: string; warning: boolean }>();
    const addDetail = (text: string, warning = false) => details.set(text, { text, warning });
    if (reading.totalPages)
      addDetail(t('organizeFile.pages', { read: reading.readPages || 0, total: reading.totalPages }));
    if (reading.missingPages?.length) addDetail(t('organizeFile.missing', { pages: reading.missingPages.join(', ') }));
    if (reading.reasonCode) {
      const reason = t(fileReadingReasonKey(reading.reasonCode));
      const shownInSuggestion = primarySuggestions(item).some(
        (s) =>
          (s.reading && !s.reading.complete && t(fileReadingReasonKey(s.reading.reasonCode)) === reason) ||
          s.reason === reason,
      );
      if (!shownInSuggestion) addDetail(reason, !reading.complete);
    }
    for (const range of (reading.failedRanges || []).filter((r) => r.unit !== 'pages'))
      addDetail(
        t('organizeFile.range', {
          type: t(`organizeFile.rangeTypes.${range.unit}`),
          start: range.start,
          end: range.end,
        }),
      );
    return [...details.values()];
  }
  function groupFor(item: WorkspaceItem) {
    return run.value ? resourceGroup(item, run.value) : 'unfinished';
  }
  const resultGroups = computed(() =>
    [
      { key: 'priority', icon: icon.common.batchSelect },
      { key: 'manual', icon: icon.organize.manual },
      { key: 'analysis', icon: icon.organize.clock },
      { key: 'unfinished', icon: icon.message.warning },
      { key: 'skipped', icon: icon.organize.manual },
      { key: 'clear', icon: icon.organize.check },
      { key: 'expired', icon: icon.organize.clock },
      { key: 'reviewed', icon: icon.organize.check },
    ]
      .map((group) => ({
        ...group,
        items: items.value
          .filter((item) => groupFor(item) === group.key)
          .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      }))
      .filter(
        (group) =>
          group.items.length ||
          (run.value?.pages && run.value.groupTotals?.[group.key]) ||
          (group.key === 'reviewed' && reviewFilter.value !== 'all'),
      ),
  );
  function filteredGroupItems(group: { key: string; items: WorkspaceItem[] }) {
    return group.key === 'reviewed' && reviewFilter.value !== 'all'
      ? group.items.filter((item) => reviewDisposition(item) === reviewFilter.value)
      : group.items;
  }
  const iconBatchGroup = computed(() => {
    if (resourceType.value !== 'tag' || user.adminContext || user.role === 'visitor') return null;
    if (!iconReview.selecting.value && !iconReview.applicable.value.length) return null;
    const groups = resultGroups.value;
    return groups.find((group) => group.key === 'priority')?.key || groups[0]?.key || null;
  });
  const resourceTabs = computed(() =>
    (run.value?.options.resourceTypes || []).map((type) => ({
      key: type,
      label: t(`organizeWorkspace.resources.${type}`),
      badge: run.value?.summary.types[type] || 0,
    })),
  );
  const router = useRouter();
  const acquireReturnPath = computed(() => router.currentRoute.value.fullPath);
  const resourceOpenLabel = (item: WorkspaceItem) => t(`organizeWorkspace.openOriginal.${item.resource.type}`);
  const filePreviewVisible = ref(false);
  const previewFile = ref<{
    id: string;
    fileName: string;
    fileType: string;
    fileUrl?: string;
    category?: string;
  } | null>(null);
  const openingFile = ref('');
  async function openOriginal(item: WorkspaceItem) {
    if (item.resource.type === 'tag') {
      void router.push(`/tag/${encodeURIComponent(item.resource.id)}`);
      return;
    }
    if (item.resource.type === 'file') {
      if (openingFile.value) return;
      openingFile.value = item.id;
      const previewIdentity = buildNoteDetailRequestScope(user);
      const lifetime = viewLifetime;
      const stillCurrent = () =>
        !disposed && active && lifetime === viewLifetime && previewIdentity === buildNoteDetailRequestScope(user);
      try {
        const response = await apiBasePost(
          '/api/file/getFileInfo',
          { id: item.resource.id },
          { silent: true, feedback: false },
        );
        if (!stillCurrent()) return;
        if (response.status !== 200 || !response.data) {
          message.warning(t('cloudSpace.fileUnavailable'));
          return;
        }
        const file = response.data;
        previewFile.value = {
          ...file,
          id: String(file.id),
          fileName: file.fileName || file.file_name || '',
          fileType: file.fileType || file.file_type || '',
          fileUrl: file.fileUrl || file.file_url || '',
        };
        filePreviewVisible.value = true;
      } catch {
        if (stillCurrent()) message.warning(t('cloudSpace.fileUnavailable'));
      } finally {
        openingFile.value = '';
      }
      return;
    }
    if (item.resource.type === 'bookmark') {
      openBookmarkUrl(item.resource.url || item.resource.source.url || '', {
        resourceId: item.resource.id,
        forceNewTab: true,
      });
      return;
    }
    const target = resolveResourceRoute(item.resource, { noteReturnPath: '/organize?issue=ai_suggestions' });
    if (target) window.open(router.resolve(target).href, '_blank', 'noopener,noreferrer');
  }
  function toggleDetails(id: string) {
    const next = new Set(expanded.value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expanded.value = next;
    detailChoices.set(detailKey(id), next.has(id));
    saveView();
  }
  const countStatuses = (statuses: string[]) =>
    (run.value?.counts || [])
      .filter((row) => statuses.includes(row.status))
      .reduce((n, row) => n + Number(row.total), 0);
  const kindOptions = computed(() => [
    { value: 'all', label: t('organizeWorkspace.allChecks') },
    ...checks
      .filter((k) => supportsOrganizeCheck(resourceType.value, k))
      .map((k) => ({ value: k, label: t(`organizeWorkspace.checks.${k}`) })),
  ]);
  const activeAi = computed(
    () =>
      (run.value?.overview &&
        (run.value.status === 'running' ||
          (run.value.status === 'paused' &&
            (organizeOverviewStatus(run.value.overview, run.value.status) === 'aiPausedWorking' ||
              run.value.overview.ai.running > 0)))) ||
      run.value?.status === 'preparing' ||
      (run.value?.status === 'paused' && run.value?.rulePhase !== 'completed') ||
      (run.value?.progress || []).some(
        (p) =>
          (p.aiStatus === 'running' ||
            (['queued', 'waiting_content', 'preparing_content'].includes(p.aiStatus) &&
              run.value?.status === 'running')) &&
          Number(p.total) > 0,
      ),
  );
  const statusWorking = computed(
    () => activeAi.value && !['completed', 'ended', 'failed'].includes(run.value?.status || ''),
  );
  const overviewWarning = computed(() => {
    const o = run.value?.overview;
    return (
      ((o?.review || run.value?.review)?.outcomes?.unfinished || 0) > 0 ||
      (o ? o.direct.failed + o.direct.partial + o.ai.failed + o.ai.partial > 0 : false)
    );
  });
  const statusIcon = computed(() =>
    statusWorking.value
      ? icon.message.loading
      : run.value?.status === 'paused' || run.value?.status === 'ended'
        ? icon.organize.clock
        : run.value?.status === 'failed' ||
            overviewWarning.value ||
            aiFailed.value ||
            countStatuses(['failed', 'conflict'])
          ? icon.message.warning
          : icon.organize.check,
  );
  const queuedCount = computed(() =>
    (run.value?.progress || [])
      .filter((p) => ['queued', 'waiting_content', 'preparing_content'].includes(p.aiStatus))
      .reduce((n, p) => n + Number(p.total), 0),
  );
  const aiFailed = computed(() =>
    (run.value?.progress || [])
      .filter((p) => ['failed', 'conflict'].includes(p.aiStatus))
      .reduce((n, p) => n + Number(p.total), 0),
  );
  const runStatusLabel = computed(() => {
    const unfinished = (run.value?.overview?.review || run.value?.review)?.outcomes?.unfinished;
    if (run.value?.status === 'completed' && unfinished)
      return t('organizeProgress.endedUnfinished', { count: unfinished });
    if (run.value?.overview)
      return t(`organizeProgress.states.${organizeOverviewStatus(run.value.overview, run.value.status)}`);
    if (run.value?.status === 'preparing') return t('organizeProgress.states.running');
    if (['paused', 'ended'].includes(run.value?.status || '')) return t(`organizeProgress.states.${run.value?.status}`);
    if (activeAi.value) return t('organizeProgress.states.running');
    if (run.value?.status === 'completed' && run.value.summary.aiTotal === 0 && countStatuses(['failed', 'conflict']))
      return t('organizeProgress.states.partialFailure');
    if (run.value?.status === 'completed')
      return t(
        aiFailed.value || countStatuses(['failed', 'conflict'])
          ? 'organizeProgress.states.partialFailure'
          : 'organizeProgress.states.completed',
      );
    return t(`organizeWorkspace.status.${run.value?.status}`);
  });
  const visibleSuggestions = (item: WorkspaceItem) =>
    item.suggestions.filter((s) => displayedKind.value === 'all' || s.kind === displayedKind.value);
  const isSecondary = (s: WorkspaceItem['suggestions'][number]) =>
    s.kind !== 'tag_icon' &&
    ((['not_applicable', 'applied', 'ignored', 'closed'].includes(s.status) &&
      !(s.kind === 'archive' && s.status === 'applied')) ||
      (s.status === 'no_suggestion' && !['tags', 'title', 'description', 'tag_icon', 'archive'].includes(s.kind)));
  const primarySuggestions = (item: WorkspaceItem) => visibleSuggestions(item).filter((s) => !isSecondary(s));
  const secondarySuggestions = (item: WorkspaceItem) => visibleSuggestions(item).filter(isSecondary);
  function workLabel(work: ReturnType<typeof resourceWork>[number]) {
    let state = work.status;
    if (
      ['ended', 'cancelled', 'completed', 'failed'].includes(run.value?.status || '') &&
      ['queued', 'waiting', 'running'].includes(state)
    )
      state = 'unfinished';
    else if (run.value?.status === 'paused' && work.lane === 'ai' && ['queued', 'waiting'].includes(state))
      state = 'paused';
    return t('organizeWorkspace.workDetail', {
      kind: t(`organizeWorkspace.workKinds.${work.kind}`),
      state: t(`organizeWorkspace.workStates.${state}`),
    });
  }
  function workDetails(item: WorkspaceItem) {
    return [...new Set(resourceWork(item).map(workLabel))];
  }
  function resourceConclusion(item: WorkspaceItem) {
    const group = groupFor(item);
    if (group === 'manual' && item.resource.unsupported) return t('organizeWorkspace.checkLimited');
    if (group === 'analysis' || group === 'unfinished') {
      const reading = item.resource.reading;
      if (reading?.state === 'waiting' && group === 'analysis' && run.value?.status !== 'paused')
        return t('organizeFile.waiting');
      if (reading && !reading.complete && reading.state !== 'waiting') {
        if (reading.state === 'partial') return t('organizeFile.partial');
        if (reading.reasonCode === 'UNSUPPORTED_FILE_TYPE') return t('organizeWorkspace.checkLimited');
        if (reading.reasonCode) return t('organizeFile.failed');
      }
      const works = resourceWork(item);
      const next =
        works.find((w) => w.status === 'running') ||
        works.find((w) => ['queued', 'waiting'].includes(w.status)) ||
        works[0];
      if (next) return workLabel(next);
      return t('organizeWorkspace.stateUnknown');
    }
    if (group === 'reviewed') return t(`organizeWorkspace.dispositions.${reviewDisposition(item)}`);
    if (group === 'clear') return t('organizeWorkspace.checkClear');
    return t(`organizeWorkspace.groups.${group}`);
  }
  function resourceSecondaryState(item: WorkspaceItem) {
    const states: string[] = [];
    if (groupFor(item) === 'skipped') states.push(t('organizeWorkspace.skippedExplanation'));
    if (groupFor(item) !== 'reviewed' && item.suggestions.some((s) => ['applied', 'ignored'].includes(s.status)))
      states.push(t(`organizeWorkspace.partialDispositions.${reviewDisposition(item)}`));
    if (groupFor(item) === 'priority' && !expanded.value.has(item.id)) states.push(...workDetails(item));
    return states.join(' · ');
  }

  function date(value?: string) {
    return value
      ? new Date(value).toLocaleString(locale.value, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '—';
  }
  function readResponse(response: { status: number; msg?: string; data?: any }) {
    if (response.status !== 200) throw new Error(response.msg || t('organize.actionFailed'));
    return response.data;
  }
  const failure = (e: unknown) =>
    e && typeof e === 'object' && 'message' in e && typeof e.message === 'string'
      ? e.message
      : t('organize.actionFailed');
  const keyOf = (i: { type: string; id: string | number }) => `${i.type}:${i.id}`;
  const retryConfirmation = ref(false);
  async function retryFiles() {
    if (!run.value || draftBusy.value) return;
    const runId = run.value.id;
    resetDraft();
    retryConfirmation.value = true;
    draftBusy.value = true;
    const ticket = ++draftSequence;
    const identity = buildNoteDetailRequestScope(user);
    try {
      const result = readResponse(await previewFileRetry(runId, generateUUID()));
      if (!disposed && drawer.value && ticket === draftSequence && identity === buildNoteDetailRequestScope(user))
        preview.value = result;
    } catch (error) {
      if (ticket === draftSequence) draftError.value = failure(error);
    } finally {
      if (ticket === draftSequence) draftBusy.value = false;
    }
  }
  defineExpose({ openWizard: resetDraft });
  function resetDraft() {
    startedPreview.value = null;
    retryConfirmation.value = false;
    draftSequence++;
    initialStep.value = 0;
    draftBusy.value = false;
    draft.value = defaults();
    preview.value = null;
    previewRequest = '';
    previewKey = '';
    draftError.value = '';
    drawer.value = true;
  }
  watch(
    drawer,
    (open) => {
      if (!open) {
        if (props.fromOverview) emit('wizard-close');
        draftSequence++;
        draftBusy.value = false;
        preview.value = null;
      }
    },
    { flush: 'sync' },
  );
  watch(
    () => buildNoteDetailRequestScope(user),
    () => {
      starting.value = false;
      drawer.value = false;
      draft.value = defaults();
    },
    { flush: 'sync' },
  );
  function closeDrawer() {
    if (starting.value) return;
    if (startedPreview.value) void loadLatest();
    drawer.value = false;
  }
  async function preflight(options: RunOptions) {
    if (draftBusy.value || !options.resourceTypes.length || !options.checks.length) return;
    startedPreview.value = null;
    const ticket = ++draftSequence;
    const identity = buildNoteDetailRequestScope(user);
    draftBusy.value = true;
    draftError.value = '';
    const key = JSON.stringify(options);
    const current = () =>
      !disposed && drawer.value && ticket === draftSequence && identity === buildNoteDetailRequestScope(user);
    if (previewKey !== key) {
      previewKey = key;
      previewRequest = generateUUID();
    }
    try {
      const result = readResponse(await previewRun(options, previewRequest));
      if (current()) preview.value = result;
    } catch (e) {
      if (current()) draftError.value = failure(e);
    } finally {
      if (current()) draftBusy.value = false;
    }
  }
  function start() {
    if (!preview.value || draftBusy.value) return;
    if (startedPreview.value?.id === preview.value.id) {
      void startConfirmed();
      return;
    }
    const previewId = preview.value.id;
    const startCurrent = (replaceRunId?: string) => {
      if (drawer.value && preview.value?.id === previewId) void startConfirmed(replaceRunId);
    };
    if (run.value?.canEnd) {
      const oldId = run.value.id;
      Alert.alert({
        title: t('organizeLifecycle.replaceTitle'),
        content: t('organizeLifecycle.replaceHint'),
        okText: t('organizeLifecycle.replaceStart'),
        cancelText: t('common.cancel'),
        onOk: () => startCurrent(oldId),
      });
    } else startCurrent();
  }
  async function startConfirmed(replaceRunId?: string) {
    if (!preview.value || draftBusy.value) return;
    const ticket = ++draftSequence;
    const identity = buildNoteDetailRequestScope(user);
    const current = () => !disposed && ticket === draftSequence && identity === buildNoteDetailRequestScope(user);
    starting.value = true;
    clearTimeout(timer);
    draftBusy.value = true;
    draftError.value = '';
    try {
      const created =
        startedPreview.value || (readResponse(await startRun(preview.value.id, replaceRunId)) as SuggestionRun);
      if (!current()) return;
      startedPreview.value = created;
      const loaded = await loadPage(false, false, {
        id: created.id,
        type: created.options.resourceTypes[0],
        kind: 'all',
        request: ++sequence,
      });
      if (!current()) return;
      if (!loaded) {
        draftError.value = t('organizeWorkspace.startedLoadFailed');
        return;
      }
      starting.value = false;
      draftBusy.value = false;
      if (props.fromOverview) emit('wizard-started');
      drawer.value = false;
      startedPreview.value = null;
      schedule();
      emit('refresh-summary');
    } catch (e) {
      if (current()) draftError.value = failure(e);
    } finally {
      if (current()) {
        starting.value = false;
        draftBusy.value = false;
      }
    }
  }
  const reviewEntry = computed(() => router.currentRoute.value.query.review === 'pending');
  async function exitReviewEntry() {
    const query = { ...router.currentRoute.value.query };
    delete query.review;
    delete query.runId;
    delete query.resourceType;
    await router.replace({ query });
  }
  async function loadLatest() {
    const request = ++sequence;
    readingView.value = false;
    groupLoading.value = new Set();
    batchPreparing.value = false;
    loading.value = true;
    error.value = '';
    try {
      const requestedRun = router.currentRoute.value.query.runId;
      const requestedType = router.currentRoute.value.query.resourceType;
      if (reviewEntry.value && typeof requestedRun === 'string' && requestedRun) {
        await loadPage(false, false, {
          id: requestedRun,
          type: (['bookmark', 'note', 'file', 'tag'].includes(String(requestedType))
            ? requestedType
            : 'bookmark') as ResourceType,
          kind: 'all',
          request,
        });
        return;
      }
      const saved = storedView();
      const result = readResponse(
        await getWorkspace({
          preferredRunId: saved.id,
          after: saved.type === 'tag' ? tagPageStarts.value[tagPageIndex.value] : undefined,
          resourceType: saved.type,
          kind: saved.kind === 'all' ? '' : saved.kind,
          reviewState: reviewFilter.value === 'all' ? undefined : reviewFilter.value,
          groups: [...new Set([...openGroups.value, ...Object.keys(groupCursors.value)])].join(','),
        }),
      ) as SuggestionRun | null;
      if (disposed || request !== sequence) return;
      if (!result) {
        actionFeedback.value = '';
        run.value = null;
        items.value = [];
        nextCursor.value = null;
        groupCursors.value = {};
        return;
      }
      const type = result.resourceType || result.options.resourceTypes[0];
      const filter = result.kind || 'all';
      await loadPage(false, false, { id: result.id, type, kind: filter, request, initial: result });
    } catch (e) {
      if (!disposed && request === sequence) error.value = failure(e);
    } finally {
      if (!disposed && request === sequence) loading.value = false;
    }
  }
  async function loadPage(
    append = false,
    background = false,
    target?: { id: string; type: ResourceType; kind: string; request: number; initial?: SuggestionRun },
  ) {
    if (!run.value && !target) return;
    if (resourceType.value === 'tag' && append && nextCursor.value) {
      tagPageStarts.value[++tagPageIndex.value] = nextCursor.value;
    }
    const request = target?.request ?? ++sequence,
      id = target?.id ?? run.value!.id,
      requestedKind = target?.kind ?? kind.value,
      requestedReview = target && target.id !== run.value?.id ? 'all' : reviewFilter.value,
      requestedType = target?.type ?? resourceType.value;
    clearTimeout(timer);
    readingView.value = true;
    if (!background) loading.value = true;
    groupLoading.value = new Set();
    groupErrors.value = {};
    batchPreparing.value = false;
    pageError.value = '';
    try {
      const result = readResponse(
        target?.initial
          ? { status: 200, data: target.initial }
          : await getRun(id, {
              ...(reviewEntry.value ? { reviewOnly: true } : {}),
              ...(requestedReview !== 'all' ? { reviewState: requestedReview } : {}),
              groups: requestedGroups(id, requestedType, requestedKind).join(','),
              resourceType: requestedType,
              kind: requestedKind === 'all' ? '' : requestedKind,
              after:
                requestedType === 'tag'
                  ? target &&
                    (target.id !== run.value?.id ||
                      requestedType !== resourceType.value ||
                      requestedKind !== kind.value)
                    ? ''
                    : tagPageStarts.value[tagPageIndex.value] || ''
                  : append
                    ? nextCursor.value || ''
                    : '',
            }),
      ) as SuggestionRun;
      if (result.pages) {
        // Refresh the already-read range atomically; never collapse it back to the first page.
        const sameView = run.value?.id === id && !switching.value && resourceType.value === requestedType;
        for (const [group, page] of Object.entries(result.pages)) {
          const boundary = sameView
            ? items.value
                .filter((item) => groupFor(item) === group)
                .reduce((last, item) => (item.id > last ? item.id : last), '')
            : '';
          const seen = new Set<string>();
          while (page.nextCursor && (page.nextCursor < boundary || (group === 'priority' && batch.selecting.value))) {
            if (disposed || request !== sequence) return;
            if (seen.has(page.nextCursor)) throw new Error(t('organize.actionFailed'));
            seen.add(page.nextCursor);
            const more = readResponse(
              await getRun(id, {
                resourceType: requestedType,
                kind: requestedKind === 'all' ? '' : requestedKind,
                reviewOnly: reviewEntry.value || undefined,
                reviewState: requestedReview === 'all' ? undefined : requestedReview,
                group,
                after: page.nextCursor,
              }),
            ) as SuggestionPage;
            page.items.push(...more.items);
            page.nextCursor = more.nextCursor;
          }
        }
        result.items = [
          ...new Map(
            Object.values(result.pages)
              .flatMap((page) => page.items)
              .map((item) => [item.id, item]),
          ).values(),
        ];
      }
      if (disposed || request !== sequence) return;
      const changedRun = run.value?.id !== id;
      committingView = true;
      error.value = '';
      run.value = result;
      groupCursors.value = Object.fromEntries(
        Object.entries(result.pages || {}).map(([key, page]) => [key, page.nextCursor]),
      );
      resourceType.value = requestedType;
      kind.value = requestedKind;
      committingView = false;
      displayedKind.value = requestedKind;
      const saved = storedView();
      const view = saved.id === id ? saved.views?.[`${requestedType}:${requestedKind}`] : null;
      if (changedRun || switching.value || !items.value.length) {
        expanded.value = new Set(view?.expanded || []);
        openGroups.value = new Set(view?.groups || ['priority', 'manual', 'unfinished']);
      }
      for (const item of result.items || []) {
        const choice = detailChoices.get(detailKey(item.id));
        if (choice ?? ['priority', 'manual'].includes(groupFor(item))) expanded.value.add(item.id);
        else if (choice === false) expanded.value.delete(item.id);
      }
      switching.value = false;
      items.value =
        append && requestedType !== 'tag'
          ? [...items.value, ...(result.items || []).filter((i) => !items.value.some((v) => v.id === i.id))]
          : result.items || [];
      nextCursor.value = result.nextCursor || null;
      saveView();
      return true;
    } catch (e) {
      if (!disposed && request === sequence) {
        if (!run.value) error.value = failure(e);
        else pageError.value = failure(e);
      }
    } finally {
      if (!disposed && request === sequence) {
        readingView.value = false;
        if (!background) loading.value = false;
        schedule();
      }
    }
  }
  function requestedGroups(id: string, type: ResourceType, filter: string) {
    if (run.value?.id === id && !switching.value)
      return [...new Set([...openGroups.value, ...Object.keys(groupCursors.value)])];
    const saved = storedView();
    return saved.id === id
      ? saved.views?.[`${type}:${filter}`]?.groups || ['priority', 'manual', 'unfinished']
      : ['priority', 'manual', 'unfinished'];
  }
  const groupRequests = new Map<string, { sequence: number; promise: Promise<boolean> }>();
  function loadGroup(group: string): Promise<boolean> {
    const existing = groupRequests.get(group);
    if (existing?.sequence === sequence) return existing.promise;
    const promise = fetchGroup(group).finally(() => {
      if (groupRequests.get(group)?.promise === promise) groupRequests.delete(group);
    });
    groupRequests.set(group, { sequence, promise });
    return promise;
  }
  async function fetchGroup(group: string): Promise<boolean> {
    if (!run.value?.pages || readingView.value || writing.value || switching.value) return false;
    if (group in groupCursors.value && !groupCursors.value[group]) return true;
    const request = sequence,
      id = run.value.id;
    const cursor = groupCursors.value[group];
    groupLoading.value.add(group);
    delete groupErrors.value[group];
    try {
      const page = readResponse(
        await getRun(id, {
          group,
          after: cursor || '',
          resourceType: resourceType.value,
          kind: kind.value === 'all' ? '' : kind.value,
          ...(reviewEntry.value ? { reviewOnly: true } : {}),
          ...(reviewFilter.value === 'all' ? {} : { reviewState: reviewFilter.value }),
        }),
      ) as SuggestionPage;
      if (disposed || request !== sequence) return false;
      if (page.nextCursor && page.nextCursor === cursor) throw new Error(t('organize.actionFailed'));
      items.value = [...new Map([...items.value, ...page.items].map((item) => [item.id, item])).values()];
      for (const item of page.items) {
        const choice = detailChoices.get(detailKey(item.id));
        if (choice ?? ['priority', 'manual'].includes(groupFor(item))) expanded.value.add(item.id);
      }
      groupCursors.value[group] = page.nextCursor;
      saveView();
      return true;
    } catch (e) {
      if (!disposed && request === sequence) groupErrors.value[group] = failure(e);
      return false;
    } finally {
      if (request === sequence) groupLoading.value.delete(group);
    }
  }
  async function startResourceBatch() {
    if (batchPreparing.value || readingView.value || loading.value) return;
    const request = sequence;
    batchPreparing.value = true;
    try {
      // All applicable resource suggestions are in the priority group. Complete this
      // scope before the existing select-all logic runs, without reading quiet groups.
      while (run.value?.pages && (!('priority' in groupCursors.value) || groupCursors.value.priority)) {
        if (!(await loadGroup('priority')) || request !== sequence) return;
      }
      if (request === sequence) batch.start();
    } finally {
      if (request === sequence) {
        batchPreparing.value = false;
        schedule();
      }
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (!disposed && active && activeAi.value && !document.hidden && !starting.value && !writing.value)
      timer = setTimeout(() => {
        void refresh(true);
      }, 2400);
  }
  // 已展开多页时刷新每页，避免轮询把后续资料移出界面。
  let refreshing: { promise: Promise<void>; sequence: number } | undefined;
  async function refresh(background = false) {
    if (!active || !run.value) return;
    if (
      writing.value ||
      starting.value ||
      batchPreparing.value ||
      (background && (loading.value || controlling.value))
    ) {
      schedule();
      return;
    }
    if (background && refreshing?.sequence === sequence) return refreshing.promise;
    const promise = loadPage(false, background).then(() => {});
    refreshing = { promise, sequence };
    try {
      await promise;
    } finally {
      if (refreshing?.promise === promise) refreshing = undefined;
    }
  }
  function cancelRemaining() {
    Alert.alert({
      title: t('organizeLifecycle.end'),
      content: t('organizeLifecycle.endHint'),
      okText: t('organizeLifecycle.end'),
      cancelText: t('common.cancel'),
      onOk: () => controlRun('end'),
    });
  }
  async function controlRun(action: RunControl) {
    if (!run.value || controlling.value) return;
    const lifetime = viewLifetime;
    const id = run.value.id;
    const current = () => !disposed && lifetime === viewLifetime && run.value?.id === id;
    controlling.value = true;
    controlAction.value = action;
    try {
      readResponse(await { pause: pauseRun, resume: resumeRun, end: cancelRun }[action](id));
      if (current()) await refresh();
    } catch (e) {
      if (current()) pageError.value = failure(e);
    } finally {
      if (current()) {
        controlling.value = false;
        controlAction.value = null;
      }
    }
  }
  const batchRows = computed(() => items.value.map((item) => ({ ...item, suggestions: visibleSuggestions(item) })));
  const batch = useOrganizeBatchApply(
    computed(() => [run.value?.id, resourceType.value, kind.value, buildNoteDetailRequestScope(user)].join(':')),
    computed(() => run.value?.id || ''),
    batchRows,
    computed(() => !user.adminContext && user.role !== 'visitor' && resourceType.value !== 'tag'),
    changed,
    applyAcknowledgements,
  );
  const resourceBatchAvailable = computed(
    () =>
      !user.adminContext &&
      user.role !== 'visitor' &&
      resourceType.value !== 'tag' &&
      (run.value?.batchAvailable ?? batch.applicable.value.length),
  );
  const pendingActions = ref(new Set<string>());
  const writing = computed(
    () => pendingActions.value.size > 0 || batch.busy.value || iconReview.busy.size > 0 || iconReview.batchBusy.value,
  );
  function visibleRangeGroups(eligible: Set<string>, icons: boolean) {
    return resultGroups.value
      .filter((group) => openGroups.value.has(group.key))
      .map((group) => ({
        id: group.key,
        keys: filteredGroupItems(group)
          .filter((item) =>
            item.suggestions.some(
              (suggestion) =>
                (icons ? suggestion.kind === 'tag_icon' : suggestion.kind !== 'tag_icon') && eligible.has(suggestion.id),
            ),
          )
          .map((item) => item.id),
      }));
  }
  const rangeScope = () =>
    JSON.stringify([
      run.value?.id,
      resourceType.value,
      kind.value,
      reviewFilter.value,
      buildNoteDetailRequestScope(user),
    ]);
  function suggestionDesktopRange(selected: Set<string>, applicable: () => readonly { id: string }[]) {
    const keysByRow = computed(() => {
      const eligible = new Set(applicable().map((suggestion) => suggestion.id));
      return new Map(
        items.value.map((item) => [
          item.id,
          item.suggestions.filter((suggestion) => eligible.has(suggestion.id)).map((suggestion) => suggestion.id),
        ]),
      );
    });
    return {
      selected: () => selected,
      selectionKeys: (row: string) => keysByRow.value.get(row) ?? [],
      replace: (keys: readonly string[], previous: ReadonlySet<string>) => {
        const next = new Set(keys);
        for (const key of previous) if (!next.has(key)) selected.delete(key);
        for (const key of keys) selected.add(key);
        return true;
      },
    };
  }
  const iconRangeSelection = useRangeSelection({
    active: iconReview.selecting,
    mobile: () => bookmark.isMobile,
    blocked: () => loading.value || readingView.value || switching.value || writing.value,
    groups: () => visibleRangeGroups(new Set(iconReview.applicable.value.map((suggestion) => suggestion.id)), true),
    scope: rangeScope,
    desktopRange: suggestionDesktopRange(iconReview.selected, () => iconReview.applicable.value),
    apply: (keys) => {
      const selectedItems = new Set(keys),
        eligible = new Set(iconReview.applicable.value.map((suggestion) => suggestion.id));
      for (const item of items.value)
        if (selectedItems.has(item.id))
          for (const suggestion of item.suggestions)
            if (eligible.has(suggestion.id)) iconReview.selected.add(suggestion.id);
    },
  });
  const suggestionRangeSelection = useRangeSelection({
    active: batch.selecting,
    mobile: () => bookmark.isMobile,
    blocked: () => loading.value || readingView.value || switching.value || writing.value || batchPreparing.value,
    groups: () => visibleRangeGroups(new Set(batch.applicable.value.map((suggestion) => suggestion.id)), false),
    scope: rangeScope,
    desktopRange: suggestionDesktopRange(batch.selected, () => batch.applicable.value),
    apply: (keys) => {
      const selectedItems = new Set(keys);
      for (const item of items.value) if (selectedItems.has(item.id)) selectResource(item, true);
    },
  });
  let refreshAfterWrite = false;
  function suggestionBusy(key: string, busy: boolean) {
    if (busy) pendingActions.value.add(key);
    else pendingActions.value.delete(key);
  }
  watch(
    writing,
    (busy) => {
      if (busy) {
        sequence++;
        clearTimeout(timer);
        loading.value = false;
        groupLoading.value = new Set();
        readingView.value = false;
        batchPreparing.value = false;
      } else if (refreshAfterWrite) {
        refreshAfterWrite = false;
        void refresh(true);
      } else schedule();
    },
    { flush: 'sync' },
  );
  function selectResource(item: WorkspaceItem, checked: boolean) {
    for (const s of item.suggestions.filter((s) => batch.applicable.value.some((a) => a.id === s.id)))
      if (checked) batch.selected.add(s.id);
      else batch.selected.delete(s.id);
  }
  function resourceSelected(item: WorkspaceItem) {
    const entries = item.suggestions.filter((s) => batch.applicable.value.some((a) => a.id === s.id));
    return entries.length > 0 && entries.every((s) => batch.selected.has(s.id));
  }
  function resourceMixed(item: WorkspaceItem) {
    return !resourceSelected(item) && item.suggestions.some((s) => batch.selected.has(s.id));
  }
  function applyAcknowledgements(changes: SuggestionChange[]) {
    const current = new Map(
      changes.filter((change) => change.runId === run.value?.id).map((change) => [change.suggestionId, change]),
    );
    const moved = new Set<string>();
    if (!current.size) return moved;
    // A successful write is authoritative immediately; a pre-write read cannot revive it.
    sequence++;
    const counted = (item: WorkspaceItem, group: string) =>
      group !== 'reviewed' || reviewFilter.value === 'all' || reviewDisposition(item) === reviewFilter.value;
    for (const item of items.value) {
      if (!item.suggestions.some((suggestion) => current.has(suggestion.id))) continue;
      const from = groupFor(item),
        fromOutcome = resourceOutcome(item, run.value!),
        countedBefore = counted(item, from);
      let pendingDelta = 0;
      for (const suggestion of item.suggestions) {
        const change = current.get(suggestion.id);
        if (!change) continue;
        if (
          suggestion.status === 'pending' ||
          (suggestion.status === 'info' && ['trash', 'duplicate_bookmarks'].includes(suggestion.action || ''))
        )
          pendingDelta--;
        suggestion.status = change.status;
        suggestion.applied = change.applied;
        if (change.reason) suggestion.reason = change.reason;
        if (
          change.status === 'applied' &&
          change.applied !== undefined &&
          ['tags', 'title', 'description'].includes(suggestion.kind)
        )
          suggestion.after = change.applied as typeof suggestion.after;
        if (suggestion.kind === 'title' && typeof change.applied === 'string') item.resource.title = change.applied;
      }
      // All acknowledgements for this object contribute one group transition.
      delete item.outcome;
      const to = groupFor(item),
        toOutcome = resourceOutcome(item, run.value!),
        countedAfter = counted(item, to);
      if (from !== to) moved.add(to);
      if ((from !== to || countedBefore !== countedAfter) && run.value?.groupTotals) {
        if (countedBefore) run.value.groupTotals[from] = Math.max(0, (run.value.groupTotals[from] || 0) - 1);
        if (countedAfter) run.value.groupTotals[to] = (run.value.groupTotals[to] || 0) + 1;
      }
      // Adjust only acknowledged objects; unread pages keep their server totals.
      const reviews = new Set([run.value?.review, run.value?.overview?.review]);
      for (const review of reviews) {
        if (!review) continue;
        review.pending = Math.max(0, review.pending + pendingDelta);
        review.manualObjects = Math.max(
          0,
          review.manualObjects + Number(toOutcome === 'manual') - Number(fromOutcome === 'manual'),
        );
      }
      for (const outcomes of new Set([...reviews].map((review) => review?.outcomes))) {
        if (!outcomes || fromOutcome === toOutcome) continue;
        outcomes[fromOutcome] = Math.max(0, (outcomes[fromOutcome] || 0) - 1);
        outcomes[toOutcome] = (outcomes[toOutcome] || 0) + 1;
      }
    }
    return moved;
  }
  async function changed(change?: SuggestionChange) {
    if (change && change.runId !== run.value?.id) return;
    const id = run.value?.id;
    const identity = buildNoteDetailRequestScope(user);
    const view = `${resourceType.value}:${kind.value}:${reviewFilter.value}`;
    const before = new Map(items.value.map((item) => [item.id, groupFor(item)]));
    actionFeedback.value = '';
    if (change) {
      const moved = applyAcknowledgements([change]);
      actionFeedback.value =
        change.status === 'expired'
          ? change.reason || ''
          : t(`organizeWorkspace.action${change.status === 'applied' ? 'Applied' : 'Ignored'}`);
      if (change.status !== 'expired' && moved.size)
        actionFeedback.value = t('organizeWorkspace.actionMoved', {
          action: actionFeedback.value,
          groups: [...moved].map((group) => t(`organizeWorkspace.groups.${group}`)).join('、'),
        });
    }
    if (writing.value) {
      refreshAfterWrite = true;
      bookmark.refreshTag();
      emit('refresh-summary');
      return;
    }
    await refresh(true);
    if (
      disposed ||
      run.value?.id !== id ||
      identity !== buildNoteDetailRequestScope(user) ||
      view !== `${resourceType.value}:${kind.value}:${reviewFilter.value}`
    )
      return;
    if (!change && !pageError.value) {
      const moved = new Set(
        items.value.filter((item) => before.has(item.id) && before.get(item.id) !== groupFor(item)).map(groupFor),
      );
      actionFeedback.value = moved.size
        ? t('organizeWorkspace.resultsMoved', {
            groups: [...moved].map((group) => t(`organizeWorkspace.groups.${group}`)).join('、'),
          })
        : t('organizeWorkspace.resultsUpdated');
    }
    bookmark.refreshTag();
    emit('refresh-summary');
  }
  useForegroundRefresh({ refresh: () => refresh(true), trailingWake: true, staleMs: 1000, canRefresh: () => Boolean(active && run.value) });
  function visibility() {
    if (document.hidden) clearTimeout(timer);
  }
  watch(
    () => run.value?.id,
    () => {
      const wasCommitting = committingView;
      committingView = true;
      reviewFilter.value = 'all';
      committingView = wasCommitting;
      tagPageStarts.value = [''];
      tagPageIndex.value = 0;
      actionFeedback.value = '';
    },
    { flush: 'sync' },
  );
  watch(
    [resourceType, kind],
    () => {
      if (committingView) return;
      tagPageStarts.value = [''];
      tagPageIndex.value = 0;
      actionFeedback.value = '';
      // 保留旧列表几何；空结果也至少填满当前可见区域，避免浏览器压缩 scrollTop。
      if (scrollRoot.value && listShell.value) {
        const offset = listShell.value.getBoundingClientRect().top - scrollRoot.value.getBoundingClientRect().top;
        listFloor.value = Math.max(0, scrollRoot.value.clientHeight - offset);
      }
      switching.value = true;
      void loadPage();
    },
    { flush: 'sync' },
  );
  watch(
    reviewFilter,
    () => {
      if (committingView || !run.value) return;
      tagPageStarts.value = [''];
      tagPageIndex.value = 0;
      void loadPage();
    },
    { flush: 'sync' },
  );
  watch(
    [() => run.value?.status, () => run.value?.overview?.review.pending ?? run.value?.review?.pending],
    ([status, pending]) => emit('run-status', status || '', Boolean(pending)),
  );
  let active = false;
  let lastHandoffToken: string | undefined;
  function receiveHandoff() {
    if (!active) return;
    const token = router.currentRoute.value.query.organizeSelection;
    if (typeof token !== 'string' || token === lastHandoffToken) return;
    lastHandoffToken = token;
    const options = consumeOrganizeHandoff(token, buildNoteDetailRequestScope(user));
    const route = router.currentRoute.value;
    const query = { ...route.query };
    delete query.organizeSelection;
    void router.replace({ path: route.path, query, hash: route.hash }).catch(() => {});
    if (!options) {
      message.warning(t('organizeWizard.handoffExpired'));
    } else {
      resetDraft();
      initialStep.value = 3;
      draft.value = options;
      void preflight(options);
    }
  }
  watch(
    () => [router.currentRoute.value.query.runId, router.currentRoute.value.query.review],
    () => {
      void loadLatest();
    },
  );
  watch(() => router.currentRoute.value.query.organizeSelection, receiveHandoff);
  watch(
    () => buildNoteDetailRequestScope(user),
    () => {
      sequence++;
      viewLifetime++;
      controlling.value = false;
      controlAction.value = null;
      filePreviewVisible.value = false;
      previewFile.value = null;
      archiveVisible.value = false;
      acquireQuotaVisible.value = false;
      draftSequence++;
      refreshAfterWrite = false;
      actionFeedback.value = '';
      run.value = null;
      iconReview.reset();
      pendingActions.value.clear();
      startedPreview.value = null;
      items.value = [];
      nextCursor.value = null;
      readingView.value = false;
      groupCursors.value = {};
      groupErrors.value = {};
      groupLoading.value = new Set();
      batchPreparing.value = false;
      viewState = {};
      detailChoices.clear();
      expanded.value = new Set();
      openGroups.value = new Set(['priority', 'manual', 'unfinished']);
      switching.value = false;
      loading.value = false;
      error.value = '';
      pageError.value = '';
      drawer.value = false;
      clearTimeout(timer);
      if (active) void loadLatest();
    },
    { flush: 'sync' },
  );
  onMounted(() => {
    active = true;
    void loadLatest();
    document.addEventListener('visibilitychange', visibility);
    receiveHandoff();
  });
  onActivated(() => {
    const returning = !active;
    active = true;
    if (returning) void loadLatest();
    receiveHandoff();
  });
  onDeactivated(() => {
    active = false;
    readingView.value = false;
    batchPreparing.value = false;
    groupLoading.value = new Set();
    refreshAfterWrite = false;
    iconReview.reset();
    pendingActions.value.clear();
    viewLifetime++;
    controlling.value = false;
    controlAction.value = null;
    filePreviewVisible.value = false;
    previewFile.value = null;
    archiveVisible.value = false;
    acquireQuotaVisible.value = false;
    sequence++;
    const saved = storedView();
    if (saved.id === run.value?.id && saved.type) {
      committingView = true;
      resourceType.value = saved.type as ResourceType;
      kind.value = displayedKind.value;
      committingView = false;
    }
    loading.value = false;
    switching.value = false;
    draftSequence++;
    drawer.value = false;
    draftBusy.value = false;
    starting.value = false;
    clearTimeout(timer);
  });
  onBeforeUnmount(() => {
    disposed = true;
    sequence++;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibility);
  });
</script>
<style scoped lang="less">
  .organize-suggestion-workspace {
    --ow-border: #e7e8f5;
    --ow-surface: #fff;
    --ow-inset: #f7f8fd;
    --ow-muted: #787e95;
    --ow-purple: #6254f4;
    --ow-blue: #1677c8;
    --ow-purple-soft: #efedff;
    --ow-red: #f54870;
    --ow-red-soft: #fff0f4;
    --ow-amber: #f39b12;
    --ow-amber-soft: #fff3df;
    --ow-green: #08b776;
    --ow-green-soft: #e5faed;
    height: 100%;
    min-height: 0;
    min-width: 0;
    overflow: hidden auto;
    scrollbar-gutter: stable;
    overflow-anchor: none;
    box-sizing: border-box;
    --group-sticky-top: calc(-1 * var(--ui-space-24, 24px));
    padding: var(--ui-space-24, 24px) var(--ui-space-28, 28px);
    color: var(--text-color);
  }
  :global(html[data-theme='night'] .organize-suggestion-workspace) {
    --ow-border: #343d4b;
    --ow-surface: #222830;
    --ow-inset: #272e39;
    --ow-muted: #a1aabd;
    --ow-purple: #a49bff;
    --ow-blue: #70bbff;
    --ow-purple-soft: #363252;
    --ow-red: #ff6c8b;
    --ow-red-soft: #482d3c;
    --ow-amber: #ffbb4d;
    --ow-amber-soft: #463923;
    --ow-green: #45dca0;
    --ow-green-soft: #233f37;
  }
  h2,
  h3,
  h4,
  p {
    margin: 0;
  }
  h2 {
    font-size: var(--ui-font-23, 23px);
    letter-spacing: -0.5px;
  }
  h3 {
    font-size: var(--ui-font-15, 15px);
  }
  h4 {
    font-size: var(--ui-font-14, 14px);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .workspace-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
    margin-bottom: var(--ui-space-22, 22px);
  }
  .workspace-header p {
    margin-top: var(--ui-space-7, 7px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    color: var(--ow-muted);
  }
  .workspace-tools {
    display: flex;
    gap: var(--ui-space-8, 8px);
    align-items: center;
    flex-wrap: wrap;
  }
  .workspace-tools .b_btn {
    font-size: var(--ui-font-12, 12px);
  }
  .workspace-tools .workspace-retry-files {
    background: transparent;
    color: var(--ow-purple);
    padding-inline: var(--ui-space-8, 8px);
    box-shadow: none;
  }
  .workspace-tools .workspace-retry-files:disabled {
    color: var(--ow-muted);
  }
  @media (hover: hover) and (pointer: fine) {
    .workspace-tools .workspace-retry-files:not(:disabled):hover {
      background: var(--ow-purple-soft);
    }
  }
  .workspace-results {
    min-width: 0;
  }
  .workspace-overview {
    --b-card-shadow: none;
    --b-card-background: var(--ow-surface);
    border: 1px solid var(--ow-border);
    border-radius: 12px !important;
    background: var(--ow-surface);
    margin-bottom: var(--ui-space-18, 18px);
  }
  .workspace-run-header {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    align-items: center;
    padding: var(--ui-space-12, 12px) var(--ui-space-18, 18px) var(--ui-space-6, 6px);
  }
  .workspace-run-identity {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
  }
  .workspace-run-status {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
  }
  .status-spinning {
    animation: organize-status-spin 1s linear infinite;
  }
  @keyframes organize-status-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .status-spinning {
      animation: none;
    }
    .workspace-overview :deep(.b-progress__bar) {
      transition: none;
    }
  }
  :global(.disable-animations .status-spinning) {
    animation: none !important;
  }
  .workspace-run-identity small {
    font-size: var(--ui-font-11, 11px);
    color: var(--ow-muted);
  }
  .workspace-count-hint {
    margin: calc(-1 * var(--ui-space-8, 8px)) 0 var(--ui-space-12, 12px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
  }
  .workspace-background {
    padding: 0 var(--ui-space-20, 20px) var(--ui-space-12, 12px);
    font-size: var(--ui-font-12, 12px);
    color: var(--ow-muted);
  }
  .workspace-run-notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px) var(--ui-space-18, 18px);
    padding: var(--ui-space-12, 12px) var(--ui-space-18, 18px);
    border-top: 1px solid var(--workspace-divider);
  }
  .workspace-run-notice-copy {
    display: flex;
    align-items: flex-start;
    flex: 1;
    min-width: 0;
    gap: var(--ui-space-8, 8px);
  }
  .workspace-run-notice-icon {
    flex-shrink: 0;
    margin-top: var(--ui-space-2, 2px);
    color: var(--ow-amber);
  }
  .workspace-run-notice-copy p {
    color: var(--workspace-text);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .workspace-run-notice-copy .workspace-run-notice-hint {
    margin-top: var(--ui-space-4, 4px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
  }
  .workspace-run-notice > .b_btn {
    flex-shrink: 0;
    margin-inline-start: auto;
  }
  .workspace-filters {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-14, 14px);
  }
  .workspace-filters > .b-select {
    width: var(--ui-layout-180, 180px);
  }
  .workspace-tabs {
    gap: var(--ui-space-6, 6px) !important;
    padding: 0 !important;
    background: transparent !important;
  }
  .workspace-tabs :deep(.tab) {
    min-height: var(--ui-control-36, 36px);
    padding: var(--ui-space-7, 7px) var(--ui-space-14, 14px) !important;
    border: 1px solid transparent !important;
    border-radius: 8px;
    background: var(--ow-inset);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600 !important;
    box-sizing: border-box;
    transition:
      background-color 0.15s,
      color 0.15s !important;
  }
  .workspace-tabs :deep(.tab.is-active) {
    outline: 1px solid var(--ow-purple) !important;
    outline-offset: -1px;
    border-color: var(--ow-purple) !important;
    background: var(--ow-surface) !important;
    color: var(--text-color) !important;
    box-shadow: 0 2px 6px #6254f418 !important;
  }
  .resource-tab-label {
    display: flex;
    gap: var(--ui-space-7, 7px);
    align-items: center;
  }
  .resource-tab-label {
    color: var(--ow-purple);
  }
  .resource-tab-label.file {
    color: var(--ow-amber);
  }
  .resource-tab-label.note {
    color: var(--ow-green);
  }
  .workspace-tabs :deep(.tab-badge) {
    font-size: var(--ui-font-10, 10px);
    background: var(--ow-purple-soft) !important;
    color: var(--ow-purple) !important;
  }
  .workspace-list-heading {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    color: var(--ow-muted);
    font-size: var(--ui-font-11, 11px);
    margin: 0 0 var(--ui-space-10, 10px);
  }
  .workspace-list-heading > span {
    font-weight: 600;
    color: var(--text-color);
  }
  .workspace-list-shell {
    position: relative;
    min-height: var(--ui-layout-240, 240px);
  }
  .is-switching {
    opacity: 0.35;
    pointer-events: none;
  }
  .workspace-switch-feedback {
    position: absolute;
    inset: 0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    gap: var(--ui-space-10, 10px);
    padding-top: var(--ui-space-50, 50px);
    color: var(--ow-muted);
  }
  .organize-suggestion-workspace.has-icon-batch {
    padding-bottom: calc(var(--ui-space-180, 180px) + env(safe-area-inset-bottom, 0px));
  }
  .group-heading {
    position: sticky;
    top: var(--group-sticky-top);
    z-index: 3;
    background: var(--workspace-canvas);
  }
  .group-heading.is-pinned {
    border-bottom: 1px solid var(--workspace-border);
  }
  .group-heading.is-pinned .group-copy small {
    display: none;
  }
  .group-heading.is-pinned .group-toggle {
    min-height: var(--ui-control-48, 48px);
    padding-top: var(--ui-space-8, 8px);
    padding-bottom: var(--ui-space-8, 8px);
  }
  .group-heading.has-batch-action .group-copy {
    padding-right: var(--ui-space-110, 110px);
  }
  .batch-entry.b_btn {
    position: absolute;
    right: var(--ui-space-34, 34px);
    top: 50%;
    transform: translateY(-50%);
    height: var(--ui-control-32, 32px);
    padding: 0 var(--ui-space-12, 12px);
    font-size: var(--ui-font-12, 12px);
    border: 1px solid transparent;
    &:enabled {
      color: var(--ow-purple);
      background: var(--ow-purple-soft);
    }
  }
  .batch-entry.b_btn:enabled:hover {
    border-color: var(--ow-purple);
  }
  .resource-batch-toolbar {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-12, 12px);
    border-radius: 8px;
    background: var(--workspace-content);
  }
  .batch-selection-info,
  .batch-selection-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
  }
  .batch-selection-actions {
    margin-left: auto;
  }
  .batch-selection-actions .b_btn {
    height: var(--ui-control-32, 32px);
    font-size: var(--ui-font-12, 12px);
  }
  .batch-selection-info > span,
  .batch-selection-actions > span,
  .batch-outcome {
    color: var(--ow-muted);
    font-size: var(--ui-font-12, 12px);
  }
  .result-group {
    margin-bottom: var(--ui-space-20, 20px);
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px) var(--ui-space-16, 16px);
    border-radius: 16px;
    background: var(--workspace-canvas);
  }
  .group-toggle.b_btn {
    width: 100%;
    height: auto;
    min-height: var(--ui-control-60, 60px);
    padding: var(--ui-space-10, 10px) var(--ui-space-2, 2px) var(--ui-space-14, 14px);
    display: flex;
    gap: var(--ui-space-10, 10px);
    align-items: center;
    text-align: left;
    white-space: normal;
    background: transparent;
    border: 0;
    color: var(--text-color);
  }
  .group-toggle.b_btn:hover .group-copy strong {
    color: var(--ow-purple);
  }
  .group-symbol {
    display: grid;
    place-items: center;
    width: var(--ui-layout-29, 29px);
    height: var(--ui-layout-29, 29px);
    border-radius: 50%;
    flex-shrink: 0;
    background: #9297aa;
    color: #fff;
  }
  .group-priority .group-symbol {
    background: var(--ow-purple-soft);
    color: var(--ow-purple);
  }
  .group-manual .group-symbol {
    background: #ffb019;
  }
  .group-clear .group-symbol,
  .group-reviewed .group-symbol {
    background: #08b877;
  }
  .group-copy {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: var(--ui-space-3, 3px);
  }
  .group-copy strong {
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    font-size: var(--ui-font-14, 14px);
    line-height: var(--ui-layout-20, 20px);
  }
  .group-copy small {
    font-size: var(--ui-font-11, 11px);
    font-weight: 400;
    color: var(--ow-muted);
    line-height: 1.5;
  }
  .group-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--ui-layout-22, 22px);
    height: var(--ui-layout-20, 20px);
    box-sizing: border-box;
    padding: 0 var(--ui-space-6, 6px);
    border-radius: 10px;
    background: var(--ow-inset);
    color: var(--ow-muted);
    font-size: var(--ui-font-11, 11px);
    line-height: var(--ui-layout-20, 20px);
  }
  .group-priority .group-count {
    background: var(--ow-purple-soft);
    color: var(--ow-purple);
  }
  .group-manual .group-count {
    background: var(--ow-amber-soft);
    color: var(--ow-amber);
  }
  .group-clear .group-count,
  .group-reviewed .group-count {
    background: var(--ow-green-soft);
    color: var(--ow-green);
  }
  .group-content {
    display: grid;
    gap: var(--ui-space-12, 12px);
  }
  .group-content .workspace-resource {
    margin: 0;
    --b-card-border-color: var(--workspace-border);
    --b-card-background: var(--workspace-content);
    --b-card-shadow: none;
  }
  .workspace-resource > header {
    display: flex;
    align-items: center;
    gap: var(--ui-space-11, 11px);
    padding: var(--ui-space-16, 16px) var(--ui-space-18, 18px);
    border-radius: 13px;
    transition: background-color 0.15s;
  }
  .workspace-resource.is-expanded > header {
    border-radius: 13px 13px 0 0;
  }
  .workspace-resource > header.is-expandable {
    cursor: pointer;
  }
  .resource-title-link.b_btn {
    height: auto;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .resource-title-link.b_btn:hover {
    color: var(--primary-color);
    text-decoration: underline;
  }
  .resource-title-link.b_btn:focus-visible,
  .resource-symbol.b_btn:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 3px;
  }
  .file-retry-confirmation {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-24, 24px);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.7;
    color: var(--text-color);
  }
  .file-reading-details {
    margin: 0;
    padding: var(--ui-space-12, 12px) 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    color: var(--desc-color);
    overflow-wrap: anywhere;
    font-size: var(--ui-font-12, 12px);
  }
  .reading-warning {
    color: var(--workspace-file-text);
  }
  .suggestion-applied {
    color: var(--workspace-note-text);
    font-weight: 500;
  }
  .resource-symbol.b_btn :deep(.btn-spinner) {
    margin: 0;
  }
  .resource-symbol.b_btn {
    padding: 0;
    border: 0;
  }

  .resource-symbol {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-38, 38px);
    border-radius: 9px;
    background: var(--ow-purple-soft);
    color: var(--ow-purple);
  }
  .resource-symbol.note {
    background: var(--ow-green-soft);
    color: var(--ow-green);
  }
  .resource-symbol.file {
    background: #ffa818;
    color: #fff;
  }
  .resource-identity {
    flex: 1;
    min-width: 0;
  }
  .resource-identity small {
    font-size: var(--ui-font-11, 11px);
    line-height: 1.5;
    color: var(--ow-muted);
  }
  .resource-conclusion-tools {
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    flex-shrink: 0;
  }
  .resource-issue-label {
    font-size: var(--ui-font-11, 11px);
    border-radius: 6px;
    padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    color: var(--ow-amber);
    background: var(--ow-amber-soft);
  }
  .issue-priority {
    color: var(--ow-purple);
    background: var(--ow-purple-soft);
  }
  .resource-detail-toggle.b_btn {
    display: flex;
    gap: var(--ui-space-5, 5px);
    align-items: center;
    font-size: var(--ui-font-11, 11px);
    color: var(--ow-muted);
    background: transparent;
    padding: var(--ui-space-4, 4px);
    min-height: var(--ui-control-28, 28px);
  }
  .resource-conclusion {
    font-size: var(--ui-font-11, 11px);
    color: var(--ow-muted);
  }
  .conclusion-clear {
    color: var(--workspace-note-text);
  }
  .conclusion-analysis,
  .conclusion-unfinished {
    color: var(--workspace-file-text);
  }
  @media (prefers-reduced-motion: no-preference) {
    .expand-chevron {
      transition: transform 210ms cubic-bezier(0.22, 0.61, 0.36, 1);
    }
  }
  .expand-chevron {
    flex-shrink: 0;
  }
  .expand-chevron.is-open {
    transform: rotate(180deg);
  }
  .resource-state-detail {
    margin: 0 var(--ui-space-18, 18px) var(--ui-space-12, 12px) var(--ui-space-65, 65px);
    color: var(--workspace-file-text);
    font-size: var(--ui-font-12, 12px);
  }
  .resource-work-details {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px) var(--ui-space-16, 16px);
    color: var(--workspace-file-text);
    font-size: var(--ui-font-12, 12px);
  }
  .resource-expanded {
    margin: 0 var(--ui-space-18, 18px) var(--ui-space-16, 16px) var(--ui-space-65, 65px);
  }
  .resource-guards {
    padding: var(--ui-space-10, 10px) 0;
    color: var(--ow-muted);
    font-size: var(--ui-font-11, 11px);
  }
  .resource-check-summary {
    padding: var(--ui-space-12, 12px) 0 0;
    color: var(--ow-muted);
  }
  .resource-check-details {
    display: flex;
    gap: var(--ui-space-10, 10px) var(--ui-space-24, 24px);
    flex-wrap: wrap;
  }
  .resource-check-details > div {
    display: flex;
    gap: var(--ui-space-10, 10px);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.5;
  }
  .resource-check-details > div > span {
    font-weight: 400;
  }
  .resource-check-details p {
    color: var(--ow-muted);
  }
  .workspace-empty {
    padding: var(--ui-space-52, 52px) var(--ui-space-20, 20px);
    text-align: center;
    display: grid;
    justify-items: center;
    gap: var(--ui-space-14, 14px);
    color: var(--ow-muted);
  }
  @media (max-width: 767px) {
    .workspace-empty > .b_btn,
    .workspace-header .workspace-tools > .b_btn {
      min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
      padding-inline: var(--ui-space-18, 18px);
    }
  }
  .workspace-notice {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-16, 16px) 0;
    color: var(--danger-color);
    font-size: var(--ui-font-13, 13px);
  }
  .review-entry {
    color: var(--workspace-muted);
    flex-wrap: wrap;
  }
  .workspace-more {
    margin: var(--ui-space-12, 12px) 0;
  }
  @media (max-width: 760px) {
    .organize-suggestion-workspace {
      --group-sticky-top: -16px;
      padding: 16px 0;
    }
    .workspace-header {
      align-items: flex-start;
      gap: 10px;
    }
    .workspace-header h2 {
      font-size: 21px;
    }
    .workspace-header p {
      font-size: 12px;
    }
    .workspace-header > .workspace-tools {
      flex-shrink: 0;
    }
    .workspace-run-header {
      padding: 12px;
      flex-wrap: wrap;
    }
    .workspace-run-identity {
      gap: 7px;
    }
    .workspace-run-header .workspace-tools {
      margin-left: auto;
    }
    .workspace-run-notice {
      padding: var(--ui-space-12, 12px);
    }
    .workspace-run-notice-copy {
      flex-basis: 100%;
    }
    .workspace-filters {
      flex-wrap: wrap;
      gap: 8px;
    }
    .workspace-tabs {
      width: 100%;
      justify-content: space-between;
    }
    .workspace-tabs :deep(.tab) {
      padding: 7px 10px !important;
    }
    .workspace-filters > .b-select {
      width: 100%;
    }
    .workspace-list-heading small {
      display: none;
    }
    .result-group {
      padding: 8px 12px 12px;
    }
    .group-toggle.b_btn {
      padding: 8px 0 12px;
      gap: 10px;
    }
    .group-heading.has-batch-action .group-copy {
      padding-right: 88px;
    }
    .batch-entry.b_btn {
      right: 26px;
      padding: 0 9px;
      font-size: 11px;
    }
    .batch-selection-info > span {
      flex-basis: 100%;
    }
    .group-copy small {
      font-size: 10px;
    }
    .workspace-resource > header {
      flex-wrap: wrap;
      padding: 12px 11px;
      gap: 8px;
    }
    .resource-state-detail {
      margin: 0 12px 14px;
    }
    .resource-expanded {
      margin: 0 12px 14px;
    }
    .resource-identity {
      flex-basis: calc(100% - 44px);
    }
    .workspace-resource > header.has-selection {
      display: grid;
      grid-template-columns: 20px 36px minmax(0, 1fr);
    }
    .workspace-resource > header.has-selection .resource-conclusion-tools {
      grid-column: 2 / -1;
      padding-left: 44px;
    }
    .resource-conclusion-tools {
      width: 100%;
      justify-content: space-between;
      padding-left: 44px;
      box-sizing: border-box;
      gap: 8px;
    }
    .resource-issue-label {
      font-size: 10px;
    }
    .file-reading-details {
      padding: 12px 0;
    }
    .resource-check-details {
      display: grid;
    }
    .resource-check-details > div {
      font-size: 11px;
    }
  }
</style>
