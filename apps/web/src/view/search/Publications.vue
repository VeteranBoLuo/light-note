<template>
  <ResourcePageShell
    class="publications-page"
    :class="{ 'is-mobile': bookmark.isMobile }"
    :title="t('publicResources.title')"
    accent="neutral"
    layout="workspace"
    compact-header
    show-back
    :show-header="!bookmark.isMobile"
    @back="leavePublications()"
  >
    <template v-if="scope.eligible" #meta>
      <BTabs v-model:active-tab="view" class="publications-views" v-bind="viewTabs" @change="changeView" />
    </template>
    <template v-if="scope.eligible" #actions>
      <BButton v-if="selected || !guideShown" type="ghost" :aria-pressed="guideOpen" @click="guideOpen = !guideOpen">{{
        t('publicResources.guide.open')
      }}</BButton>
      <PublicationFinder v-model:keyword="keyword" v-model:filter="filter" v-bind="finder" @search="reload" />
      <BBatchToggle
        :active="batch"
        :disabled="operationLocked || unresolved || (!batch && !items.length)"
        @click="toggleBatch"
      />
    </template>
    <template #feedback>
      <MobilePageHeader
        v-if="bookmark.isMobile"
        :title="mobileTitle"
        :leading-label="canExitBatch ? t('publicResources.cancel') : undefined"
        :back-disabled="operationLocked"
        @back="canExitBatch ? toggleBatch() : leavePublications()"
      >
        <BButton
          v-if="batch"
          type="text"
          :disabled="operationLocked || unresolved || loading || !selectablePage.length"
          @click="toggleLoaded"
          >{{ t('publicResources.manage.' + (allPage ? 'unselectAll' : 'selectAll')) }}</BButton
        >
        <BButton
          v-else-if="scope.eligible"
          type="text"
          :disabled="operationLocked || unresolved || !items.length"
          @click="toggleBatch"
          >{{ t('publicResources.manage.batch') }}</BButton
        >
      </MobilePageHeader>
      <div v-if="bookmark.isMobile && scope.eligible" class="publications-mobile-tools">
        <BTabs v-model:active-tab="view" class="publications-views" v-bind="viewTabs" @change="changeView" />
        <PublicationFinder v-model:keyword="keyword" v-model:filter="filter" v-bind="finder" @search="reload" />
      </div>
    </template>
    <p v-if="!scope.eligible" class="publications-message" role="status">{{ t('publicResources.unavailable') }}</p>
    <div v-else class="publications-workspace">
      <p v-if="scope.loaded && !scope.caps.submissionsEnabled" class="publications-notice" role="status">{{
        t('publicResources.batch.submissionsClosed')
      }}</p>
      <div v-if="pageError" class="publications-notice" role="alert">
        <span>{{ t(publicResourceErrorKey(pageError)) }}</span>
        <BButton v-if="error" type="text" :disabled="operationLocked" @click="load()">{{
          t('publicResources.retry')
        }}</BButton>
      </div>
      <div class="publications-layout">
        <section class="publications-list" :aria-label="viewTabs.options.find((option) => option.key === view)?.label">
          <BLoading v-if="loading && !items.length" inline loading :title="t('publicResources.loading')" />
          <BVirtualList
            v-if="displayItems.length"
            ref="listRef"
            class="publications-scroll"
            :class="{ 'has-bar': barOpen && !bookmark.isMobile }"
            :items="listItems"
            item-key="key"
            :item-height="60"
            :gap="2"
            dynamic-height
            :has-more="hasMore && !failureOnly && !moreError && !error"
            :loading="loading || loadingMore"
            :loading-text="t('publicResources.loading')"
            @load-more="load(true)"
          >
            <template #default="{ item }">
              <BButton
                v-if="item.guide"
                class="publications-guide-link"
                type="text"
                tone="muted"
                block
                @click="openGuide"
                >{{ t('publicResources.guide.open') }}</BButton
              >
              <PublicationRow
                v-else
                :row-key="item.key"
                :kind="item.kind"
                :title="item.title"
                :current="!bookmark.isMobile && !!selected && publicationKey(selected) === item.key"
                :selecting="batch"
                :checked="chosen.has(item.key)"
                :selectable="canSelectPublication(item)"
                :disabled="operationLocked || (batch && unresolved)"
                :range="range"
                @activate="activate(item)"
              >
                <span v-if="failures.has(item.key)" class="publications-row-error">{{
                  t(publicResourceErrorKey(failures.get(item.key)!))
                }}</span>
                <template v-else-if="item.publication">
                  <span class="visually-hidden">{{ t('publicResources.' + item.kind) }}</span>
                  <span class="publications-row-meta">
                    <PublicationStatus :status="item.publication.status" />
                    <span class="publications-row-detail">{{ rowDetail(item.publication) }}</span>
                    <span v-if="item.publication.saveCount" class="publications-row-saves">
                      <span aria-hidden="true">·</span>
                      {{
                        t(
                          item.kind === 'bookmark'
                            ? 'publicResources.workspace.bookmarkSaves'
                            : 'publicResources.workspace.noteSaves',
                          item.publication.saveCount,
                        )
                      }}
                    </span>
                  </span>
                </template>
                <template v-else>{{ t('publicResources.' + item.kind) }} · {{ day(item.updatedAt) }}</template>
              </PublicationRow>
            </template>
          </BVirtualList>
          <div v-else-if="!loading && !error" class="publications-message">
            <h3>{{ t(`publicResources.manage.${emptyKey}`) }}</h3>
            <p>{{ t(`publicResources.manage.${emptyKey}Hint`) }}</p>
            <BButton v-if="bookmark.isMobile" type="text" @click="openGuide">{{
              t('publicResources.guide.open')
            }}</BButton>
          </div>
          <div v-if="moreError" class="publications-message" role="alert">
            <p>{{ t('publicResources.error') }}</p>
            <BButton type="secondary" @click="retryMore">{{ t('publicResources.retry') }}</BButton>
          </div>
        </section>
        <div v-if="!bookmark.isMobile" class="publications-panel" :class="{ 'has-bar': barOpen }">
          <component :is="Reader" />
        </div>
      </div>
      <PublicationActionBar
        :open="barOpen"
        :mobile="bookmark.isMobile"
        :summary="
          chosen.size
            ? t('publicResources.batch.selected', { count: chosen.size })
            : t('publicResources.manage.chooseHint')
        "
        :notice="notice.text"
        :tone="notice.tone"
        :range="batch && !unresolved ? range : undefined"
      >
        <template v-if="batch" #leading>
          <BCheckbox
            controlled
            :checked="allPage"
            :indeterminate="somePage && !allPage"
            :disabled="operationLocked || unresolved || loading || !!error || !selectablePage.length"
            :aria-label="selectLabel"
            :title="selectLabel"
            @change="toggleLoaded"
          />
        </template>
        <template v-if="unresolved">
          <BButton type="secondary" :disabled="operationLocked" @click="settle('reconcile')">{{
            t('publicResources.batch.checkResults', { count: unknownCount })
          }}</BButton>
          <BButton
            v-if="retryableUnknown"
            type="primary"
            :disabled="operationLocked"
            @click="settle('retryUnconfirmed')"
            >{{ t('publicResources.batch.retryUnconfirmed', { count: retryableUnknown }) }}</BButton
          >
        </template>
        <template v-else-if="batch">
          <BButton v-if="failures.size" type="ghost" :disabled="operationLocked" @click="viewFailures">{{
            t(failureOnly ? 'publicResources.flow.backResources' : 'publicResources.flow.viewFailures')
          }}</BButton>
          <BButton
            v-if="view === 'submitted'"
            type="secondary"
            :disabled="operationLocked || !selection.withdrawalTargets.value.length"
            @click="withdraw(selection.withdrawalTargets.value)"
            >{{
              selection.withdrawalTargets.value.length
                ? t('publicResources.manage.withdrawCount', { count: selection.withdrawalTargets.value.length })
                : t('publicResources.workspace.cancelPublic')
            }}</BButton
          >
          <BButton
            type="primary"
            :loading="submission.locked.value"
            :disabled="operationLocked || !submitTargets.length || !scope.caps.submissionsEnabled"
            @click="submit(submitTargets)"
            >{{ submitLabel }}</BButton
          >
        </template>
        <template v-else>
          <BButton
            v-if="view === 'unpublished' && operation?.kind === 'submit' && notice.tone === 'success'"
            type="text"
            @click="viewSubmitted"
            >{{ t('publicResources.manage.view') }}</BButton
          >
          <BButton type="ghost" @click="clearResult">{{ t('common.close') }}</BButton>
        </template>
      </PublicationActionBar>
    </div>
    <BDrawer
      :open="bookmark.isMobile && detailVisible"
      :title="t(guideOpen ? 'publicResources.guide.open' : 'publicResources.workspace.preview')"
      mobile-full-screen
      mobile-page-header
      :close-label="t('publicResources.backList')"
      body-padding="0"
      :close-disabled="operationLocked"
      @close="closeDetail"
    >
      <template v-if="!guideOpen" #header-actions>
        <BButton type="text" :disabled="operationLocked || selected?.sourceUnavailable" @click="openSource">{{
          t('publicResources.manage.original')
        }}</BButton>
      </template>
      <component :is="Reader" v-if="detailVisible" />
    </BDrawer>
  </ResourcePageShell>
</template>
<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  type WorkspacePage = PublicPage<PublicationWorkspaceItem> & { totals: Record<string, number> };
  const openingPage = createRecentPageRead<WorkspacePage>();
</script>

<script setup lang="ts">
  import { computed, h, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { onBeforeRouteLeave, useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import {
    PUBLIC_RESOURCE_LIMITS,
    type PublicationOwnState,
    type PublicationRecord,
    type PublicationWorkspaceItem,
  } from '@lightnote/shared/public-resources';
  import { publicGet, type PublicPage } from '@/api/publicResources';
  import { bookmarkStore } from '@/store';
  import { usePublicResourceScope } from '@/store/publicResourceScope';
  import { usePublicationSelection, publicationKey, canSelectPublication } from '@/composables/usePublicationSelection';
  import { usePublicationSubmission } from '@/composables/usePublicationSubmission';
  import { usePublicationWithdrawal } from '@/composables/usePublicationWithdrawal';
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import type { PublicBatchRow } from '@/composables/usePublicResourceBatch';
  import { useEscapeExit } from '@/composables/useEscapeExit';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import type { ResourceListScrollAnchor } from '@/utils/resourceListScroll';
  import { publicResourceErrorKey } from '@/utils/publicResourceErrors';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import { escapeHtml } from '@/utils/globalSearchHighlight';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import PublicationActionBar from '@/components/publicResources/PublicationActionBar.vue';
  import PublicationFinder from '@/components/publicResources/PublicationFinder.vue';
  import PublicationGuide from '@/components/publicResources/PublicationGuide.vue';
  import PublicationReadingPane from '@/components/publicResources/PublicationReadingPane.vue';
  import PublicationRow from '@/components/publicResources/PublicationRow.vue';
  import PublicationStatus from '@/components/publicResources/PublicationStatus.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  const { t, locale } = useI18n(),
    router = useRouter(),
    bookmark = bookmarkStore(),
    scope = usePublicResourceScope();
  const selection = usePublicationSelection(),
    chosen = selection.items,
    selected = selection.active,
    batchLimit = PUBLIC_RESOURCE_LIMITS.selection;
  const items = ref<PublicationWorkspaceItem[]>([]),
    totals = ref<Record<string, number>>({}),
    page = ref(1),
    keyword = ref(''),
    view = ref<'submitted' | 'unpublished'>('submitted'),
    filter = ref('all'),
    loading = ref(false),
    error = ref(''),
    loadingMore = ref(false),
    moreError = ref(false),
    hasMore = ref(false);
  /** Nothing has ever been submitted: explain the feature instead of previewing an arbitrary item. */
  const newcomer = ref(false),
    guideOpen = ref(false),
    detailVisible = ref(false),
    batch = ref(false),
    confirming = ref(false),
    failureOnly = ref(false),
    readerEpoch = ref(0);
  /** Search or filter behind the current list, so an empty result can say why it is empty. */
  const appliedQuery = ref('');
  const knownMaterials = new Map<string, string>();
  const listRef = ref<InstanceType<typeof BVirtualList> | null>(null);
  /** The last operation and the exact items it covered; its rows live in the matching composable. */
  const operation = ref<{ kind: 'submit' | 'withdraw'; items: PublicationWorkspaceItem[]; recall?: boolean } | null>(
      null,
    ),
    resultOpen = ref(false);
  const submission = usePublicationSubmission((rows) => afterOperation(rows, false));
  const withdrawal = usePublicationWithdrawal((rows) => afterOperation(rows, true), updateChecked);
  const operationLocked = computed(() => confirming.value || submission.locked.value || withdrawal.locked.value);
  const unknownCount = computed(() => submission.unknown.value.length + withdrawal.unknown.value.length);
  const unresolved = computed(() => unknownCount.value > 0);
  /** Unconfirmed results keep the selection; leaving the page stays possible instead. */
  const canExitBatch = computed(() => batch.value && !operationLocked.value && !unresolved.value);
  const retryableUnknown = computed(
    () => [...submission.unknown.value, ...withdrawal.unknown.value].filter((r) => r.checkedNotFound).length,
  );
  const resultRows = computed(() =>
    !operation.value ? [] : operation.value.kind === 'withdraw' ? withdrawal.batch.rows.value : submission.rows.value,
  );
  const failures = computed(
    () =>
      new Map(
        resultRows.value.flatMap((row) => {
          if (row.state !== 'failed') return [];
          const item = operation.value!.items.find(
            (i) => row.key === (operation.value!.kind === 'withdraw' ? i.publication?.publicId : publicationKey(i)),
          );
          return item ? [[publicationKey(item), row.code] as const] : [];
        }),
      ),
  );
  const notice = computed<{ text: string; tone: 'plain' | 'success' | 'warning' }>(() => {
    const plain = (text: string) => ({ text, tone: 'plain' as const });
    if (submission.preparing.value) return plain(t('publicResources.flow.preparing'));
    if (submission.batch.busy.value) return plain(t('publicResources.flow.submitting'));
    if (withdrawal.batch.busy.value) return plain(t('publicResources.flow.withdrawing'));
    if (unresolved.value)
      return { text: t('publicResources.batch.unknownSummary', { count: unknownCount.value }), tone: 'warning' };
    if (!operation.value || !resultOpen.value) return plain('');
    const done = resultRows.value.filter((row) => ['success', 'reused'].includes(row.state)).length,
      reused = resultRows.value.filter((row) => row.state === 'reused').length,
      failed = failures.value.size;
    if (failed)
      return {
        text: done
          ? t('publicResources.flow.partial', { done, failed })
          : t('publicResources.manage.failedCount', { count: failed }),
        tone: 'warning',
      };
    if (operation.value.kind === 'withdraw')
      return {
        text: t(`publicResources.manage.${operation.value.recall ? 'recalledCount' : 'withdrawnCount'}`, {
          count: done,
        }),
        tone: 'success',
      };
    // Unchanged content keeps its earlier submission, so it is never reported as newly submitted.
    if (reused && reused === done) return plain(t('publicResources.flow.unchanged'));
    return {
      text: reused
        ? t('publicResources.flow.mixedSubmitted', { count: done - reused, kept: reused })
        : t('publicResources.manage.submittedCount', { count: done }),
      tone: 'success',
    };
  });
  /** A lone failure is explained next to the item it belongs to instead of in a floating summary. */
  const barOpen = computed(
    () => batch.value || unresolved.value || (resultOpen.value && !!operation.value && !failures.value.size),
  );
  const pageError = computed(() => selection.error.value || withdrawal.error.value || error.value);
  const displayItems = computed(() =>
    (failureOnly.value
      ? [...chosen.value.values()].filter((i) => failures.value.has(publicationKey(i)))
      : items.value
    ).map((item) => ({ ...item, key: publicationKey(item) })),
  );
  const selectableItems = computed(() => displayItems.value.filter(canSelectPublication));
  const selectablePage = computed(() => selectableItems.value.slice(0, batchLimit));
  const allPage = computed(
    () => !!selectablePage.value.length && selectablePage.value.every((item) => chosen.value.has(item.key)),
  );
  const somePage = computed(() => selectablePage.value.some((item) => chosen.value.has(item.key)));
  const selectLabel = computed(() =>
    t(
      selectableItems.value.length > batchLimit ? 'publicResources.flow.selectFirst' : 'publicResources.flow.selectAll',
      { count: selectablePage.value.length },
    ),
  );
  /** Items already waiting for review have nothing to submit; everything else selected does. */
  const submitTargets = computed(() =>
    [...chosen.value.values()].filter(
      (item) => !item.publication || ['rejected', 'withdrawn', 'published'].includes(item.publication.status),
    ),
  );
  const submitLabel = computed(() => {
    const count = submitTargets.value.length,
      again = view.value === 'submitted';
    if (count) return t(`publicResources.manage.${again ? 'resubmitCount' : 'submitCount'}`, { count });
    return t(again ? 'publicResources.manage.resubmit' : 'publicResources.submitReview');
  });
  const mobileTitle = computed(() =>
    !batch.value
      ? t('publicResources.title')
      : chosen.value.size
        ? t('publicResources.batch.selected', { count: chosen.value.size })
        : t('publicResources.manage.choose'),
  );
  const viewTabs = computed(() => ({
    variant: 'pill' as const,
    inert: operationLocked.value || unresolved.value || undefined,
    options: [
      { key: 'submitted', label: t('publicResources.manage.submitted'), badge: totals.value.submitted },
      { key: 'unpublished', label: t('publicResources.manage.unsubmitted'), badge: totals.value.unpublished },
    ],
  }));
  const finder = computed(() => ({
    placeholder: t('publicResources.manage.search'),
    states: view.value === 'submitted' ? ['rejected', 'reviewing', 'published', 'withdrawn', 'removed'] : [],
    disabled: operationLocked.value,
  }));
  const guideShown = computed(
    () => guideOpen.value || (!selected.value && !loading.value && !appliedQuery.value && !error.value),
  );
  // On phones the guide is the last line of the list instead of a permanent header button.
  const listItems = computed(() =>
    bookmark.isMobile && !batch.value && !hasMore.value
      ? [...displayItems.value, { key: 'guide', guide: true }]
      : displayItems.value,
  );
  const emptyKey = computed(() =>
    appliedQuery.value ? 'noMatch' : view.value === 'submitted' ? 'noSubmitted' : 'noCandidate',
  );
  const day = (value: string | null) => publicResourceDay(value, locale.value);
  function rowDetail(publication: NonNullable<PublicationWorkspaceItem['publication']>) {
    const text = rowStatusDetail(publication);
    return publication.oldVersionPublic ? [t('publicResources.stillLive'), text].filter(Boolean).join(' · ') : text;
  }
  function rowStatusDetail(publication: NonNullable<PublicationWorkspaceItem['publication']>) {
    if (['rejected', 'removed'].includes(publication.status) && publication.reason) return publication.reason;
    if (publication.status === 'published' && publication.saveCount && bookmark.isMobile)
      return day(publication.publishedAt);
    if (publication.status === 'published')
      return t('publicResources.publishedAt', { time: day(publication.publishedAt) });
    return ['ai_checking', 'pending_review'].includes(publication.status)
      ? t('publicResources.submittedAt', { time: day(publication.updatedAt) })
      : day(publication.updatedAt);
  }
  function applyRange(keys: readonly string[], previous?: ReadonlySet<string>) {
    const byKey = new Map(selectableItems.value.map((item) => [item.key, item]));
    const targets = keys.map((key) => byKey.get(key)!).filter(Boolean);
    if (!selection.add(targets, previous)) return false;
    if (targets.length) selection.focus(targets[targets.length - 1]);
    return true;
  }
  const range = useRangeSelection({
    active: () => scope.eligible && batch.value,
    mobile: () => bookmark.isMobile,
    blocked: () => operationLocked.value || loading.value || unresolved.value || !!error.value,
    groups: () => [{ id: 'default', keys: selectableItems.value.map((item) => item.key) }],
    scope: () => `${scope.identity}:${view.value}:${filter.value}:${keyword.value}:${failureOnly.value}`,
    apply: applyRange,
    desktopRange: {
      selected: () => new Set(chosen.value.keys()),
      replace: applyRange,
    },
  });
  let generation = 0,
    alertOpen = false,
    /** Until the first answer arrives, the opening view depends on whether anything was submitted. */
    openingView = true;
  let failureAnchor: ResourceListScrollAnchor | null = null;
  function leavePublications() {
    returnToPreviousPage(router, '/search');
  }
  useMobileTopBar(['publications'], {
    ownTopBar: true,
    title: () => t('publicResources.title'),
    onBack: () => {
      void leavePublications();
    },
  });
  async function afterOperation(rows: PublicBatchRow[], byPublication: boolean) {
    const done = new Set(rows.filter((row) => ['success', 'reused'].includes(row.state)).map((row) => row.key));
    for (const [key, item] of chosen.value)
      if (done.has(byPublication ? item.publication?.publicId || '' : key)) chosen.value.delete(key);
    await load();
  }
  function updateChecked(ids: string[], states: PublicationOwnState[]) {
    const byId = new Map(states.map((item) => [item.publicId, item]));
    for (const [key, item] of chosen.value) {
      if (!item.publication || !ids.includes(item.publication.publicId)) continue;
      const current = byId.get(item.publication.publicId);
      if (!current) chosen.value.delete(key);
      else chosen.value.set(key, { ...item, publication: { ...item.publication, ...current } });
    }
  }
  function currentFilters() {
    const kind = ['note', 'bookmark'].includes(filter.value) ? filter.value : 'all';
    return {
      kind,
      status: kind === 'all' && filter.value !== 'all' ? filter.value : view.value,
      q: keyword.value.trim(),
    };
  }
  let applied = currentFilters(),
    fromTop = false;
  async function load(append = false, entry = false) {
    if (
      !scope.eligible ||
      (append &&
        (operationLocked.value ||
          loading.value ||
          loadingMore.value ||
          !hasMore.value ||
          !!error.value ||
          moreError.value))
    )
      return;
    const current = append ? generation : ++generation,
      identity = scope.identity;
    if (append) loadingMore.value = true;
    else {
      loading.value = true;
      loadingMore.value = false;
      moreError.value = false;
      error.value = '';
      applied = currentFilters();
    }
    const lastPage = append ? page.value + 1 : page.value;
    try {
      const collected: PublicationWorkspaceItem[] = [];
      let latest: WorkspacePage | null = null;
      for (let nextPage = append ? lastPage : 1; nextPage <= lastPage; nextPage++) {
        const params = { page: nextPage, pageSize: PUBLIC_RESOURCE_LIMITS.workspace, ...applied };
        const read = () => publicGet<WorkspacePage>('workspace', params);
        const data = nextPage === 1
          ? await openingPage.read(resourceEntryKey({ id: identity }, params), read, !entry)
          : await read();
        if (current !== generation || identity !== scope.identity) return;
        collected.push(...data.items);
        latest = data;
        if (!data.hasMore) break;
      }
      if (!latest) return;
      if (!applied.q && applied.kind === 'all') newcomer.value = !latest.totals.submitted;
      if (openingView) {
        openingView = false;
        if (newcomer.value) {
          view.value = 'unpublished';
          return void (await load(false, entry));
        }
      }
      const position =
        selected.value && !fromTop
          ? items.value.findIndex((item) => publicationKey(item) === publicationKey(selected.value!))
          : 0;
      fromTop = false;
      totals.value = latest.totals;
      hasMore.value = latest.hasMore;
      page.value = latest.page;
      appliedQuery.value = applied.q || (applied.kind === 'all' && applied.status === view.value ? '' : filter.value);
      items.value = append
        ? [...new Map([...items.value, ...collected].map((item) => [publicationKey(item), item])).values()]
        : collected;
      for (const item of collected)
        if (chosen.value.has(publicationKey(item))) {
          if (canSelectPublication(item)) chosen.value.set(publicationKey(item), item);
          else chosen.value.delete(publicationKey(item));
        }
      syncReader(position);
    } catch (e) {
      if (current === generation) {
        if (append) moreError.value = true;
        else error.value = (e as { code?: string }).code || 'PUBLIC_RESOURCE_UNAVAILABLE';
      }
    } finally {
      if (current === generation) {
        loading.value = false;
        loadingMore.value = false;
      }
    }
  }
  /** Keep the open item, or move to its neighbour once it has left the list. */
  function syncReader(position: number) {
    const key = selected.value && publicationKey(selected.value),
      target = items.value.find((item) => publicationKey(item) === key);
    if (target) selected.value = target;
    else if (batch.value && selected.value) return;
    else if (bookmark.isMobile) {
      selected.value = null;
      if (!guideOpen.value) detailVisible.value = false;
    } else
      selected.value =
        (!newcomer.value && items.value[Math.min(Math.max(position, 0), items.value.length - 1)]) || null;
  }
  function retryMore() {
    moreError.value = false;
    void load(true);
  }
  function reload() {
    if (operationLocked.value) return;
    page.value = 1;
    if (!unresolved.value) clearResult();
    fromTop = true;
    range.reset();
    listRef.value?.scrollToTop();
    void load();
  }
  function changeView() {
    openingView = false;
    // Types mean the same on both sides; states only exist for submitted items.
    if (view.value === 'unpublished' && !['note', 'bookmark'].includes(filter.value)) filter.value = 'all';
    selection.clear();
    guideOpen.value = false;
    reload();
  }
  function viewSubmitted() {
    view.value = 'submitted';
    keyword.value = '';
    filter.value = 'reviewing';
    changeView();
  }
  function clearResult() {
    withdrawal.error.value = '';
    operation.value = null;
    resultOpen.value = false;
    failureOnly.value = false;
    failureAnchor = null;
  }
  function toggleBatch() {
    if (batch.value ? !canExitBatch.value : operationLocked.value || unresolved.value) return;
    batch.value = !batch.value;
    selection.clear();
    range.reset();
    clearResult();
    guideOpen.value = false;
  }
  function activate(item: PublicationWorkspaceItem) {
    if (operationLocked.value) return;
    guideOpen.value = false;
    if (batch.value) {
      // The previous result has been read once the selection changes; row reasons stay until the next operation.
      resultOpen.value = false;
      selection.toggle(item);
      return;
    }
    if (!unresolved.value) clearResult();
    selection.focus(item);
    detailVisible.value = bookmark.isMobile;
  }
  function toggleLoaded() {
    if (operationLocked.value || unresolved.value || loading.value || error.value || !selectablePage.value.length)
      return;
    resultOpen.value = false;
    if (selection.togglePage(selectablePage.value) && chosen.value.size && !selected.value)
      selection.focus(selectablePage.value[0]);
  }
  async function viewFailures() {
    const open = !failureOnly.value;
    if (open) failureAnchor = listRef.value?.captureScrollAnchor() || null;
    failureOnly.value = open;
    range.reset();
    if (open && displayItems.value.length) selection.focus(displayItems.value[0]);
    await nextTick();
    if (open) listRef.value?.scrollToTop();
    else if (failureAnchor) listRef.value?.restoreScrollAnchor(failureAnchor);
  }
  function openGuide() {
    guideOpen.value = true;
    detailVisible.value = true;
  }
  function closeDetail() {
    detailVisible.value = false;
    guideOpen.value = false;
  }
  /** Show the outcome: a finished batch closes itself, unfinished items stay selected with their reasons. */
  function showResult() {
    if (!operation.value) return;
    resultOpen.value = true;
    failureOnly.value = false;
    // The original moved on after it was read: show what would be submitted now.
    if (selected.value && failures.value.get(publicationKey(selected.value)) === 'PUBLIC_RESOURCE_MATERIAL_CHANGED')
      readerEpoch.value++;
    if (failures.value.size && !unresolved.value) return;
    detailVisible.value = false;
    if (!unresolved.value) {
      batch.value = false;
      selection.clear();
    }
  }
  async function submit(targets: PublicationWorkspaceItem[]) {
    if (operationLocked.value || unresolved.value || !targets.length || !scope.caps.submissionsEnabled) return;
    const snapshot = targets.map((item) => ({ ...item })),
      identity = scope.identity;
    if (!submission.start(snapshot, knownMaterials)) return;
    clearResult();
    operation.value = { kind: 'submit', items: snapshot };
    const ready = await submission.prepare();
    if (identity !== scope.identity) return;
    if (!ready) return showResult();
    const count = submission.preparedCount.value,
      excluded = snapshot.length - count;
    confirm({
      title: count > 1 ? 'submitTitleCount' : 'submitTitle',
      hint: 'submitHint',
      count,
      note: excluded ? t('publicResources.flow.excluded', { count: excluded }) : '',
      okText: t('publicResources.submitReview'),
      onCancel: () => {
        // Items that cannot be submitted keep their reasons in the list.
        if (excluded) resultOpen.value = true;
        else clearResult();
      },
      onOk: async () => {
        if (identity !== scope.identity) return;
        await submission.submit();
        if (identity === scope.identity) showResult();
      },
    });
  }
  async function withdraw(targets: PublicationRecord[]) {
    if (operationLocked.value || unresolved.value) return;
    const identity = scope.identity,
      ids = new Set(targets.map((item) => item.publicId)),
      covered = [...items.value, ...chosen.value.values()].filter(
        (i) => i.publication && ids.has(i.publication.publicId),
      ),
      intent = await withdrawal.prepare(targets);
    if (!intent) return;
    clearResult();
    const recall = intent.items.every((item) => !item.publishedRevision),
      key = recall ? 'recall' : 'withdraw';
    confirm({
      title: intent.count > 1 ? `${key}TitleCount` : `${key}Title`,
      hint: `${key}Hint`,
      count: intent.count,
      danger: !recall,
      okText: t(`publicResources.workspace.${recall ? 'cancelSubmission' : 'cancelPublic'}`),
      onCancel: intent.cancel,
      onOk: async () => {
        if (identity !== scope.identity) return intent.cancel();
        operation.value = { kind: 'withdraw', items: covered, recall };
        await intent.run();
        if (identity === scope.identity) showResult();
      },
    });
  }
  function confirm(options: {
    title: string;
    hint: string;
    count: number;
    note?: string;
    danger?: boolean;
    okText: string;
    onCancel: () => void;
    onOk: () => unknown;
  }) {
    const close = (next: () => unknown) => () => {
      alertOpen = false;
      confirming.value = false;
      void next();
    };
    confirming.value = true;
    alertOpen = true;
    Alert.alert({
      title: t('publicResources.manage.' + options.title, { count: options.count }),
      content: `<div class="b-alert-rich-content">${[t('publicResources.manage.' + options.hint), options.note]
        .filter(Boolean)
        .map((text) => `<p>${escapeHtml(text!)}</p>`)
        .join('')}</div>`,
      okType: options.danger ? 'danger' : 'primary',
      okText: options.okText,
      cancelText: t('publicResources.cancel'),
      onCancel: close(options.onCancel),
      onOk: close(options.onOk),
    });
  }
  async function settle(step: 'reconcile' | 'retryUnconfirmed') {
    const identity = scope.identity;
    await (operation.value?.kind === 'withdraw' ? withdrawal : submission)[step]();
    if (identity === scope.identity && !unresolved.value) showResult();
  }
  function openSource() {
    const item = selected.value;
    if (!item || item.sourceUnavailable || operationLocked.value) return;
    void router.push(
      item.kind === 'note'
        ? '/noteLibrary/' + encodeURIComponent(item.sourceId)
        : { path: '/home', query: { locate: item.sourceId } },
    );
  }
  const Reader = () =>
    guideShown.value
      ? h(PublicationGuide)
      : selected.value &&
        h(PublicationReadingPane, {
          key: readerEpoch.value,
          item: selected.value,
          mobile: bookmark.isMobile,
          selecting: batch.value,
          disabled: operationLocked.value || unresolved.value,
          closed: !scope.caps.submissionsEnabled,
          submitting: submission.locked.value,
          failure: batch.value ? '' : failures.value.get(publicationKey(selected.value)),
          onSource: openSource,
          onSubmit: () => submit([selected.value!]),
          onWithdraw: () => withdraw([selected.value!.publication!]),
          onRefresh: () => load(),
          onMaterial: (key: string, fingerprint: string) => knownMaterials.set(key, fingerprint),
        });
  useEscapeExit(() => canExitBatch.value && !range.selecting, toggleBatch);
  watch(
    () => bookmark.isMobile,
    (mobile) => {
      if (!mobile) detailVisible.value = false;
      syncReader(0);
    },
  );
  watch(
    () => scope.identity,
    async () => {
      if (alertOpen) {
        Alert.destroy();
        alertOpen = false;
      }
      generation++;
      items.value = [];
      selected.value = null;
      totals.value = {};
      loading.value = scope.eligible;
      loadingMore.value = false;
      moreError.value = false;
      hasMore.value = false;
      error.value = '';
      page.value = 1;
      knownMaterials.clear();
      readerEpoch.value = 0;
      keyword.value = '';
      filter.value = 'all';
      view.value = 'submitted';
      openingView = true;
      newcomer.value = false;
      appliedQuery.value = '';
      guideOpen.value = false;
      detailVisible.value = false;
      batch.value = false;
      confirming.value = false;
      clearResult();
      range.reset();
      if (scope.eligible) await loadAfterCapabilities(true);
    },
    { immediate: true, flush: 'sync' },
  );
  async function loadAfterCapabilities(entry: boolean) {
    const current = generation;
    const identity = scope.identity;
    await scope.ensure(true);
    // 离开、切换身份或发起新查询后，不再为旧页面拉取公开列表。
    if (current === generation && identity === scope.identity) await load(false, entry);
  }
  useForegroundRefresh({
    staleMs: 0,
    canRefresh: () => scope.eligible && !operationLocked.value && !detailVisible.value,
    refresh: () => loadAfterCapabilities(false),
  });
  onBeforeRouteLeave(() => !operationLocked.value);
  onBeforeUnmount(() => {
    if (alertOpen) Alert.destroy();
    generation++;
    items.value = [];
    selected.value = null;
    knownMaterials.clear();
  });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .publications-page {
    .workspace-open-surface();
    height: 100%;
  }
  .publications-page.is-mobile {
    padding: 0;
    gap: 0;
  }
  .publications-views {
    margin: 0;
  }
  .publications-page:not(.is-mobile) .publications-views {
    margin-inline-start: .ui-space(12px) [];
  }
  .publications-workspace {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    border-top: 1px solid var(--workspace-divider);
  }
  .publications-notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 .ui-space(8px) [];
    flex-shrink: 0;
    margin: 0;
    padding: .ui-space(8px) [] .ui-space(24px) [];
    border-bottom: 1px solid var(--workspace-divider);
    color: var(--warning-color);
    font-size: .ui-font(13px) [];
    line-height: 1.7;
  }
  .publications-layout {
    display: grid;
    grid-template-columns: clamp(.ui-layout(320px) [], 30vw, .ui-layout(420px) []) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    flex: 1;
    min-height: 0;
  }
  .publications-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    border-inline-end: 1px solid var(--workspace-divider);
  }
  .publications-panel {
    min-width: 0;
    min-height: 0;
  }
  .publications-scroll {
    flex: 1;
    min-height: 0;
    box-sizing: border-box;
    padding: .ui-space(10px) [] .ui-space(12px) [] .ui-space(20px) [];
  }
  // 悬浮栏不占文档流，滚动到底时最后一项仍要完整露出。
  .publications-scroll.has-bar {
    padding-bottom: .ui-space(96px) [];
  }
  .publications-panel.has-bar {
    --publication-reading-inset: .ui-space(96px) [];
  }
  .publications-row-meta {
    display: flex;
    align-items: baseline;
    gap: .ui-space(8px) [];
  }
  .publications-row-detail {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .publications-row-saves {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .publications-row-error {
    color: var(--warning-color);
  }
  .publications-message {
    padding: .ui-space(56px) [] .ui-space(24px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.7;
    text-align: center;
  }
  .publications-message h3 {
    margin: 0;
    color: var(--text-color);
    font-size: .ui-font(15px) [];
  }
  .publications-message p {
    margin: 0;
  }
  .publications-message .b_btn {
    margin: .ui-space(8px) [] auto 0;
  }
  .visually-hidden {
    position: absolute;
    /* ui-density-fixed: 仅供读屏读取 */
    width: 1px;
    /* ui-density-fixed: 仅供读屏读取 */
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .publications-mobile-tools {
    display: flex;
    flex-direction: column;
    gap: .ui-space(10px) [];
    flex-shrink: 0;
    padding: 0 .ui-space(16px) [] .ui-space(8px) [];
  }
  .publications-guide-link {
    min-height: .ui-control(48px) [];
  }
  .is-mobile .publications-views :deep(.tab) {
    flex: 1;
    min-height: .ui-control(44px) [];
    justify-content: center;
  }
  .is-mobile .publications-workspace {
    border-top: 0;
  }
  .is-mobile .publications-notice {
    padding-inline: .ui-space(16px) [];
  }
  .is-mobile .publications-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .is-mobile .publications-list {
    border: 0;
  }
  .is-mobile .publications-scroll {
    padding-inline: .ui-space(6px) [];
  }
</style>
