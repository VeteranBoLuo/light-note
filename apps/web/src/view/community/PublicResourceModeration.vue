<template>
  <main class="public-moderation" :class="{ 'is-mobile': bookmark.isMobile }">
    <CommunityLayout>
      <template #navigation><CommunityNavigation active="feed" /></template>
      <section class="public-moderation-main">
        <header ref="headerRef" class="moderation-header">
          <h1 class="community-page-title">{{ t('community.feed.moderation') }}</h1>
          <BTabs
            active-tab="publicResources"
            variant="line"
            :options="sectionOptions"
            :inert="locked || undefined"
            @change="emit('section', String($event))"
          />
        </header>
        <p v-if="!canReview" class="moderation-message" role="status">{{ t('publicResources.unavailable') }}</p>
        <template v-else>
          <div class="moderation-toolbar">
            <div v-if="bookmark.isMobile && selecting" class="moderation-selection">
              <BButton type="text" :disabled="locked || unresolved" @click="toggleSelecting">{{
                t('publicResources.cancel')
              }}</BButton>
              <strong>{{
                chosen.size
                  ? t('publicResources.batch.selected', { count: chosen.size })
                  : t('publicResources.manage.choose')
              }}</strong>
              <BButton type="text" :disabled="selectAllDisabled" @click="toggleAll">{{
                t('publicResources.manage.' + (allSelected ? 'unselectAll' : 'selectAll'))
              }}</BButton>
            </div>
            <BTabs
              v-else
              v-model:active-tab="queue"
              class="moderation-queues"
              variant="pill"
              :options="queueOptions"
              :inert="locked || unresolved || undefined"
              @change="reload()"
            />
            <div v-if="queue !== 'reports'" class="moderation-tools">
              <PublicationFinder
                v-model:keyword="query"
                v-model:filter="kind"
                :placeholder="t('publicResources.flow.reviewSearch')"
                :disabled="locked"
                @search="reload"
              />
              <!-- 其他队列没有批量操作，留住位置，搜索框不左右移动。 -->
              <div
                v-if="!bookmark.isMobile"
                class="moderation-batch"
                :class="{ 'is-placeholder': queue !== 'pending' }"
                :inert="queue !== 'pending' || undefined"
              >
                <BBatchToggle
                  :active="selecting"
                  :disabled="locked || unresolved || (!selecting && !items.length)"
                  @click="toggleSelecting"
                />
              </div>
              <BButton
                v-else-if="queue === 'pending' && !selecting"
                type="text"
                :disabled="locked || unresolved || !items.length"
                @click="toggleSelecting"
                >{{ t('publicResources.manage.batch') }}</BButton
              >
            </div>
          </div>
          <div v-if="error || selectionError" class="moderation-notice" role="alert">
            <span>{{ t(publicResourceErrorKey(error || selectionError)) }}</span>
            <BButton v-if="error" type="text" :disabled="locked" @click="load()">{{
              t('publicResources.retry')
            }}</BButton>
          </div>
          <div v-if="!items.length && !loading && !error" class="moderation-message">
            <template v-if="appliedQuery">
              <h2>{{ t('publicResources.manage.noMatch') }}</h2>
              <p>{{ t('publicResources.manage.noMatchHint') }}</p>
            </template>
            <template v-else-if="queue === 'pending'">
              <h2>{{ t('publicResources.review.empty') }}</h2>
              <p>{{ t('publicResources.review.emptyHint') }}</p>
              <BButton type="secondary" @click="showPublished">{{ t('publicResources.review.viewPublished') }}</BButton>
            </template>
            <h2 v-else>{{ t('publicResources.review.noItems') }}</h2>
          </div>
          <div v-else class="moderation-workspace">
            <div class="moderation-queue">
              <BLoading v-if="loading && !items.length" inline loading :title="t('publicResources.loading')" />
              <BVirtualList
                v-if="displayItems.length"
                ref="listRef"
                class="moderation-list"
                :class="{ 'has-bar': barOpen && !bookmark.isMobile }"
                :items="displayItems"
                item-key="key"
                :item-height="60"
                :gap="2"
                dynamic-height
                :loading="loading || loadingMore"
                :has-more="queue === 'pending' && hasMore && !moreError && !error"
                :loading-text="t('publicResources.loading')"
                @load-more="load(true)"
              >
                <template #default="{ item }">
                  <PublicationRow
                    :row-key="item.key"
                    :kind="item.kind"
                    :title="item.title"
                    :current="!bookmark.isMobile && !!selected && rowKey(selected) === item.key"
                    :selecting="selecting"
                    :checked="chosen.has(item.publicId)"
                    :disabled="locked || loading || (selecting && unresolved)"
                    :range="range"
                    @activate="activate(item)"
                  >
                    <span v-if="failures.has(item.publicId)" class="moderation-row-error">{{
                      failureText(item.publicId)
                    }}</span>
                    <template v-else>{{ rowDetail(item) }}</template>
                    <template v-if="queue === 'pending' && !selecting && !bookmark.isMobile" #trailing>
                      <BButton
                        type="secondary"
                        icon-only
                        :disabled="locked || unresolved || loading"
                        :aria-label="t('publicResources.flow.approveResource', { title: item.title })"
                        :title="t('publicResources.approve')"
                        @click="runReview([item], 'approve')"
                        ><SvgIcon :src="icon.organize.check" size="17"
                      /></BButton>
                    </template>
                  </PublicationRow>
                </template>
              </BVirtualList>
              <div v-if="moreError" class="moderation-message" role="alert">
                <BButton type="secondary" @click="retryMore">{{ t('publicResources.retry') }}</BButton>
              </div>
              <BPagination
                v-if="queue !== 'pending' && total > 20"
                class="moderation-pages"
                :current="page"
                :page-size="20"
                :show-size-selector="false"
                :total="total"
                @page-change="changePage"
              />
            </div>
            <div v-if="!bookmark.isMobile" class="moderation-detail" :class="{ 'has-bar': barOpen }">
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
            :notice="notice"
            :tone="unresolved || failures.size ? 'warning' : 'plain'"
            :range="selecting && !unresolved ? range : undefined"
          >
            <template v-if="selecting" #leading>
              <BCheckbox
                controlled
                :checked="allSelected"
                :indeterminate="someSelected && !allSelected"
                :disabled="selectAllDisabled"
                :aria-label="selectLabel"
                :title="selectLabel"
                @change="toggleAll"
              />
            </template>
            <template v-if="unresolved">
              <BButton type="secondary" :disabled="locked" @click="settle('reconcile')">{{
                t('publicResources.batch.checkResults', { count: unknownRows.length })
              }}</BButton>
              <BButton v-if="retryableUnknown" type="primary" :disabled="locked" @click="settle('retryUnconfirmed')">{{
                t('publicResources.batch.retryUnconfirmed', { count: retryableUnknown })
              }}</BButton>
            </template>
            <template v-else>
              <BButton
                type="secondary"
                :disabled="locked || loading || !chosen.size"
                @click="openRejection([...chosen.values()])"
                >{{ t('publicResources.reject') }}</BButton
              >
              <BButton
                type="primary"
                :loading="batch.busy.value"
                :disabled="locked || loading || !chosen.size"
                @click="runReview([...chosen.values()], 'approve')"
                >{{
                  chosen.size
                    ? t('publicResources.review.approveCount', { count: chosen.size })
                    : t('publicResources.approve')
                }}</BButton
              >
            </template>
          </PublicationActionBar>
        </template>
      </section>
    </CommunityLayout>
    <BDrawer
      :open="bookmark.isMobile && detailVisible"
      :title="
        queue === 'pending'
          ? t('publicResources.review.pendingCount', { count: total })
          : queueOptions.find((option) => option.key === queue)?.label
      "
      mobile-full-screen
      mobile-page-header
      :close-label="t('publicResources.backList')"
      body-padding="0"
      :close-disabled="locked"
      @close="detailVisible = false"
    >
      <component :is="Reader" v-if="detailVisible" />
    </BDrawer>
    <BModal
      v-model:visible="decisionVisible"
      :title="decisionTitle"
      :show-footer="false"
      width="var(--ui-layout-460, 460px)"
      :close-disabled="writer.busy.value"
    >
      <div class="moderation-decision">
        <p v-if="decisionTargets.length < 2" class="moderation-decision__title">{{
          decisionTargets[0]?.title || decisionTarget?.title
        }}</p>
        <p v-if="decisionHint">{{ decisionHint }}</p>
        <BInput
          v-if="requiresReason"
          v-model:value="reason"
          type="textarea"
          :maxlength="500"
          :placeholder="t('publicResources.reasonPlaceholder')"
          :aria-label="t('publicResources.authorReason')"
        />
        <p v-if="decisionError" class="moderation-row-error" role="alert">{{ decisionError }}</p>
        <div class="moderation-decision__actions">
          <BButton type="secondary" :disabled="writer.busy.value" @click="decisionVisible = false">{{
            t('publicResources.cancel')
          }}</BButton>
          <BButton v-if="decisionStale" type="primary" @click="refreshDecision">{{
            t('publicResources.retry')
          }}</BButton>
          <BButton
            v-else
            :type="requiresReason ? 'danger' : 'primary'"
            :disabled="requiresReason && !reason.trim()"
            :loading="writer.busy.value"
            @click="submitDecision"
            >{{ decisionLabel }}</BButton
          >
        </div>
      </div>
    </BModal>
  </main>
</template>
<script setup lang="ts">
  import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { onBeforeRouteLeave } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import { PUBLIC_RESOURCE_LIMITS } from '@lightnote/shared/public-resources';
  import { bookmarkStore, useUserStore } from '@/store';
  import {
    publicGet,
    type ModerationQueueItem,
    type ModerationDetail,
    type PublicReport,
    type PublicPage,
  } from '@/api/publicResources';
  import { usePublicResourceWrite } from '@/composables/usePublicResourceWrite';
  import { usePublicResourceBatch } from '@/composables/usePublicResourceBatch';
  import { usePublicResourceScope } from '@/store/publicResourceScope';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { useRangeSelection } from '@/composables/useRangeSelection';
  import { useEscapeExit } from '@/composables/useEscapeExit';
  import { publicResourceErrorKey } from '@/utils/publicResourceErrors';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import CommunityLayout from '@/components/community/CommunityLayout.vue';
  import CommunityNavigation from '@/components/community/CommunityNavigation.vue';
  import PublicResourceReviewPanel from '@/components/publicResources/PublicResourceReviewPanel.vue';
  import PublicationActionBar from '@/components/publicResources/PublicationActionBar.vue';
  import PublicationFinder from '@/components/publicResources/PublicationFinder.vue';
  import PublicationRow from '@/components/publicResources/PublicationRow.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BPagination from '@/components/base/BasicComponents/BPagination.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  defineProps<{ sectionOptions: { key: string; label: string }[] }>();
  const emit = defineEmits<{ section: [value: string] }>();
  const { t, locale } = useI18n(),
    user = useUserStore(),
    bookmark = bookmarkStore(),
    writer = usePublicResourceWrite(),
    scope = usePublicResourceScope(),
    batch = usePublicResourceBatch();
  const canReview = computed(() => user.role === 'root' && !user.adminContext && !user.adminPreview),
    owner = computed(() => scope.identity),
    limit = PUBLIC_RESOURCE_LIMITS.selection;
  const queue = ref('pending'),
    page = ref(1),
    total = ref(0),
    query = ref(''),
    kind = ref('all'),
    items = ref<ModerationQueueItem[]>([]),
    chosen = ref(new Map<string, ModerationQueueItem>()),
    selected = ref<ModerationQueueItem | null>(null),
    detail = ref<ModerationDetail | null>(null),
    selectedReport = ref<PublicReport | null>(null),
    loading = ref(false),
    loadingMore = ref(false),
    moreError = ref(false),
    hasMore = ref(false),
    detailLoading = ref(false),
    detailVisible = ref(false),
    selecting = ref(false),
    appliedQuery = ref(false),
    error = ref('');
  const decision = ref(''),
    decisionVisible = ref(false),
    reason = ref(''),
    decisionError = ref(''),
    decisionStale = ref(false),
    decisionTargets = ref<ModerationQueueItem[]>([]),
    decisionTarget = ref<{
      path: string;
      expectedVersion: number;
      publicationVersion?: number;
      action: string;
      title: string;
      revision: number;
    } | null>(null);
  const selectionError = ref(''),
    /** The last batch result is shown until the reviewer changes the selection. */
    resultOpen = ref(false),
    headerRef = ref<HTMLElement | null>(null);
  const locked = computed(() => writer.busy.value || batch.busy.value || decisionVisible.value);
  const unknownRows = computed(() => batch.rows.value.filter((row) => row.state === 'unknown'));
  const unresolved = computed(() => unknownRows.value.length > 0);
  const retryableUnknown = computed(() => unknownRows.value.filter((row) => row.checkedNotFound).length);
  const failures = computed(
    () => new Map(batch.rows.value.filter((row) => row.state === 'failed').map((row) => [row.key, row.code])),
  );
  const rowKey = (item: ModerationQueueItem) => item.reportId || item.publicId;
  const displayItems = computed(() => items.value.map((item) => ({ ...item, key: rowKey(item) })));
  const moderationByRow = computed(() => new Map(displayItems.value.map((item) => [item.key, item])));
  const selectionRange = computed(() => displayItems.value.slice(0, limit));
  const allSelected = computed(
    () => !!selectionRange.value.length && selectionRange.value.every((item) => chosen.value.has(item.publicId)),
  );
  const someSelected = computed(() => selectionRange.value.some((item) => chosen.value.has(item.publicId)));
  const selectLabel = computed(() =>
    t(items.value.length > limit ? 'publicResources.flow.selectFirst' : 'publicResources.flow.selectAll', {
      count: selectionRange.value.length,
    }),
  );
  const selectAllDisabled = computed(
    () => locked.value || unresolved.value || loading.value || !!error.value || !selectionRange.value.length,
  );
  const barOpen = computed(() => selecting.value || unresolved.value);
  const notice = computed(() => {
    if (batch.busy.value) return t('publicResources.flow.reviewing');
    if (unresolved.value) return t('publicResources.batch.unknownSummary', { count: unknownRows.value.length });
    return selecting.value && resultOpen.value && failures.value.size
      ? t('publicResources.flow.partial', {
          done: batch.rows.value.length - failures.value.size,
          failed: failures.value.size,
        })
      : '';
  });
  const range = useRangeSelection({
    active: () => canReview.value && selecting.value,
    mobile: () => bookmark.isMobile,
    blocked: () => locked.value || loading.value || unresolved.value || !!error.value,
    groups: () => [{ id: 'default', keys: displayItems.value.map((item) => item.key) }],
    scope: () => `${owner.value}:${queue.value}:${query.value}:${kind.value}`,
    apply: (keys) => applyRange(keys.map((key) => moderationByRow.value.get(key)!).filter(Boolean)),
    desktopRange: {
      selected: () => new Set(chosen.value.keys()),
      selectionKeys: (key) => {
        const item = moderationByRow.value.get(key);
        return item ? [item.publicId] : [];
      },
      replace: (keys, previous) => {
        const byId = new Map(displayItems.value.map((item) => [item.publicId, item]));
        return applyRange(keys.map((key) => byId.get(key)!).filter(Boolean), previous);
      },
    },
  });
  const listRef = ref<InstanceType<typeof BVirtualList> | null>(null);
  const queueOptions = computed(() => [
    { key: 'pending', label: t('publicResources.review.pending') },
    { key: 'published', label: t('publicResources.publicQueue') },
    { key: 'removed', label: t('publicResources.removedQueue') },
    { key: 'reports', label: t('publicResources.reports') },
  ]);
  const requiresReason = computed(() => ['reject', 'remove', 'removeReport'].includes(decision.value)),
    decisionLabel = computed(() =>
      t('publicResources.' + ({ removeReport: 'remove' }[decision.value] || decision.value || 'reject')),
    ),
    decisionTitle = computed(() => {
      const count = decisionTargets.value.length;
      if (count) return t(`publicResources.review.${count > 1 ? 'rejectTitleCount' : 'rejectTitle'}`, { count });
      return ['remove', 'removeReport'].includes(decision.value)
        ? t('publicResources.review.removeTitle')
        : decisionLabel.value;
    }),
    decisionHint = computed(() => {
      if (decision.value === 'reject') return t('publicResources.review.rejectHint');
      if (decision.value === 'unlock') return t('publicResources.unlockHint');
      return requiresReason.value ? t('publicResources.review.removeHint') : '';
    });
  let generation = 0,
    detailGeneration = 0,
    disposed = false,
    fromTop = false,
    lastAction: 'approve' | 'reject' = 'approve',
    applied = { status: 'pending', q: '', kind: 'all' };
  function applyRange(targets: ModerationQueueItem[], previous?: ReadonlySet<string>) {
    if (!addSelection(targets, previous)) return false;
    resultOpen.value = false;
    if (targets.length && !bookmark.isMobile) void select(targets[targets.length - 1]);
    return true;
  }
  function addSelection(targets: ModerationQueueItem[], previous?: ReadonlySet<string>) {
    const next = new Map(chosen.value);
    if (previous) for (const key of previous) next.delete(key);
    targets.forEach((item) => next.set(item.publicId, { ...item }));
    if (next.size > limit) {
      selectionError.value = 'PUBLIC_RESOURCE_BATCH_LIMIT';
      return false;
    }
    selectionError.value = '';
    chosen.value = next;
    return true;
  }
  function toggle(item: ModerationQueueItem) {
    if (locked.value || unresolved.value || loading.value) return;
    selectionError.value = '';
    resultOpen.value = false;
    if (chosen.value.has(item.publicId)) chosen.value.delete(item.publicId);
    else if (!addSelection([item])) return;
    if (!bookmark.isMobile) void select(item);
  }
  function toggleAll() {
    if (selectAllDisabled.value) return;
    resultOpen.value = false;
    if (allSelected.value) selectionRange.value.forEach((item) => chosen.value.delete(item.publicId));
    else addSelection(selectionRange.value);
  }
  function stopSelecting() {
    selecting.value = false;
    chosen.value.clear();
    selectionError.value = '';
    range.reset();
  }
  function toggleSelecting() {
    if (locked.value || unresolved.value) return;
    const next = !selecting.value;
    stopSelecting();
    batch.reset();
    selecting.value = next;
  }
  function activate(item: ModerationQueueItem) {
    if (selecting.value) toggle(item);
    else if (!locked.value && !loading.value) void select(item, true, true);
  }
  function showPublished() {
    queue.value = 'published';
    reload();
  }
  function rowDetail(item: ModerationQueueItem) {
    return [
      item.authorName,
      item.reason,
      queue.value === 'pending' && item.isUpdate && t('publicResources.review.update'),
      item.ai && t(item.ai.decision === 'pass' ? 'publicResources.aiPass' : 'publicResources.aiHold'),
      publicResourceDay(item.createdAt, locale.value, true),
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function failureText(publicId: string) {
    const code = failures.value.get(publicId);
    if (!code) return '';
    return t(
      code === 'PUBLIC_RESOURCE_VERSION_CONFLICT' ? 'publicResources.flow.reviewChanged' : publicResourceErrorKey(code),
    );
  }
  async function load(append = false) {
    if (
      !canReview.value ||
      (append &&
        (locked.value || loading.value || loadingMore.value || !hasMore.value || moreError.value || !!error.value))
    )
      return;
    const current = append ? generation : ++generation,
      identity = owner.value;
    if (append) loadingMore.value = true;
    else {
      detailGeneration++;
      detailLoading.value = false;
      loading.value = true;
      error.value = '';
      moreError.value = false;
      applied = { status: queue.value, q: query.value.trim(), kind: kind.value };
    }
    const targetPage = append ? page.value + 1 : page.value;
    try {
      const collected: ModerationQueueItem[] = [];
      let latest: PublicPage<ModerationQueueItem> | null = null;
      for (let next = append ? targetPage : queue.value === 'pending' ? 1 : targetPage; next <= targetPage; next++) {
        const data = await publicGet<PublicPage<ModerationQueueItem>>('moderation', {
          ...applied,
          page: next,
          pageSize: queue.value === 'pending' ? PUBLIC_RESOURCE_LIMITS.workspace : 20,
        });
        if (current !== generation || identity !== owner.value) return;
        collected.push(...data.items);
        latest = data;
        if (!data.hasMore) break;
      }
      if (!latest) return;
      // A handled resource leaves the queue, so reading continues with the one that took its place.
      const key = selected.value && rowKey(selected.value),
        position = fromTop ? 0 : items.value.findIndex((item) => rowKey(item) === key);
      fromTop = false;
      total.value = latest.total;
      hasMore.value = latest.hasMore;
      page.value = latest.page || targetPage;
      items.value = append
        ? [...new Map([...items.value, ...collected].map((item) => [rowKey(item), item])).values()]
        : collected;
      appliedQuery.value = !!applied.q || applied.kind !== 'all';
      // Explicit selections retain their revision/version until the reviewer reselects or rereads them.
      if (!append) {
        const reading = !bookmark.isMobile || detailVisible.value,
          target =
            reading &&
            (items.value.find((item) => rowKey(item) === key) ||
              items.value[Math.min(Math.max(position, 0), items.value.length - 1)]);
        if (target) void select(target);
        else {
          selected.value = null;
          detail.value = null;
          selectedReport.value = null;
          detailVisible.value = false;
        }
      }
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
  function reload() {
    if (locked.value) return;
    page.value = 1;
    fromTop = true;
    range.reset();
    listRef.value?.scrollToTop();
    void load();
  }
  function changePage(value: number) {
    if (!locked.value) {
      page.value = value;
      void load();
    }
  }
  function retryMore() {
    moreError.value = false;
    void load(true);
  }
  async function select(item: ModerationQueueItem, open = false, acknowledge = false) {
    selected.value = item;
    detailLoading.value = true;
    const current = ++detailGeneration,
      identity = owner.value;
    detail.value = null;
    selectedReport.value = null;
    if (open && bookmark.isMobile) detailVisible.value = true;
    try {
      const [data, report] = await Promise.all([
        publicGet<ModerationDetail>('moderation/' + item.publicId),
        item.reportId ? publicGet<PublicReport>('moderation/reports/' + item.reportId) : Promise.resolve(null),
      ]);
      if (current === detailGeneration && identity === owner.value) {
        detail.value = data;
        selectedReport.value = report;
        if (acknowledge && data.hasPending && !data.removed && !data.withdrawn) {
          const snapshot = {
            ...item,
            version: data.version,
            revision: data.latestRevision,
            title: data.revisions.find((revision) => revision.revision === data.latestRevision)?.title || item.title,
          };
          selected.value = snapshot;
          items.value = items.value.map((row) => (row.publicId === item.publicId ? snapshot : row));
          if (chosen.value.has(item.publicId)) chosen.value.set(item.publicId, snapshot);
        }
      }
    } catch (e) {
      if (current === detailGeneration) error.value = (e as { code?: string }).code || 'PUBLIC_RESOURCE_UNAVAILABLE';
    } finally {
      if (current === detailGeneration) detailLoading.value = false;
    }
  }
  async function finishReview(identity: string) {
    if (identity !== owner.value || disposed) return;
    for (const row of batch.rows.value)
      if (row.state === 'success' || row.state === 'reused') chosen.value.delete(row.key);
    await load();
    if (identity !== owner.value || disposed || unknownRows.value.length) return;
    resultOpen.value = true;
    if (failures.value.size) return;
    // On phones the next submission's buttons are at the bottom, where messages appear by default.
    message.open({
      type: 'success',
      placement: 'top',
      content: t(`publicResources.review.${lastAction === 'approve' ? 'approvedCount' : 'rejectedCount'}`, {
        count: batch.rows.value.length,
      }),
    });
    stopSelecting();
  }
  async function runReview(targets: ModerationQueueItem[], action: 'approve' | 'reject', authorReason = '') {
    if (
      locked.value ||
      loading.value ||
      unresolved.value ||
      !targets.length ||
      !canReview.value ||
      queue.value !== 'pending'
    )
      return;
    const identity = owner.value;
    lastAction = action;
    await batch.start(
      targets.map((item) => ({
        key: item.publicId,
        kind: item.kind,
        title: item.title,
        path: `moderation/${item.publicId}/decide`,
        body: { expectedVersion: item.version, action, reason: authorReason },
      })),
    );
    if (identity !== owner.value || disposed) return;
    if (unknownRows.value.length) await batch.reconcile();
    await finishReview(identity);
  }
  async function settle(step: 'reconcile' | 'retryUnconfirmed') {
    const identity = owner.value;
    await batch[step]();
    await finishReview(identity);
  }
  function openRejection(targets: ModerationQueueItem[]) {
    if (locked.value || unresolved.value || !targets.length) return;
    decisionTargets.value = targets.map((item) => ({ ...item }));
    decision.value = 'reject';
    decisionTarget.value = null;
    reason.value = '';
    decisionError.value = '';
    decisionStale.value = false;
    decisionVisible.value = true;
  }
  function startDecision(action: string) {
    if (!detail.value || loading.value || detailLoading.value || locked.value || unresolved.value) return;
    if (['approve', 'reject'].includes(action)) {
      const item = {
        ...selected.value!,
        publicId: detail.value.publicId,
        version: detail.value.version,
        revision: detail.value.latestRevision,
      };
      if (action === 'approve') void runReview([item], 'approve');
      else openRejection([item]);
      return;
    }
    const reportAction = ['dismiss', 'removeReport'].includes(action);
    if (reportAction && !selectedReport.value) return;
    const revision =
      selectedReport.value?.evidence ||
      detail.value.revisions.find(
        (row) =>
          row.revision ===
          (queue.value === 'published' ? detail.value!.publishedRevision : detail.value!.latestRevision),
      );
    decisionTargets.value = [];
    decisionTarget.value = {
      path: reportAction
        ? 'moderation/reports/' + selectedReport.value!.reportId
        : 'moderation/' + detail.value.publicId + '/decide',
      expectedVersion: reportAction ? selectedReport.value!.version : detail.value.version,
      ...(reportAction ? { publicationVersion: detail.value.version } : {}),
      action: action === 'removeReport' ? 'remove' : action,
      title: revision?.title || selected.value?.title || '',
      revision: revision?.revision || detail.value.latestRevision,
    };
    decision.value = action;
    reason.value = '';
    decisionError.value = '';
    decisionStale.value = false;
    decisionVisible.value = true;
  }
  async function submitDecision() {
    if (decisionStale.value || (requiresReason.value && !reason.value.trim())) return;
    if (decisionTargets.value.length) {
      const snapshot = decisionTargets.value,
        authorReason = reason.value.trim();
      decisionVisible.value = false;
      await runReview(snapshot, 'reject', authorReason);
      return;
    }
    const target = decisionTarget.value,
      identity = owner.value;
    if (!target) return;
    try {
      await writer.execute(target.path, {
        expectedVersion: target.expectedVersion,
        ...(target.publicationVersion !== undefined ? { publicationVersion: target.publicationVersion } : {}),
        action: target.action,
        reason: reason.value.trim(),
      });
      if (identity !== owner.value || decisionTarget.value !== target || disposed) return;
      decisionVisible.value = false;
      await load();
    } catch (e) {
      if (identity !== owner.value || disposed) return;
      decisionStale.value = (e as any)?.code === 'PUBLIC_RESOURCE_VERSION_CONFLICT';
      decisionError.value = t(publicResourceErrorKey((e as any)?.code || 'PUBLIC_RESOURCE_UNAVAILABLE'));
    }
  }
  async function refreshDecision() {
    decisionVisible.value = false;
    decisionTarget.value = null;
    await load();
  }
  const Reader = () =>
    detail.value
      ? h(PublicResourceReviewPanel, {
          detail: detail.value,
          report: selectedReport.value,
          busy: locked.value || loading.value || unresolved.value,
          mobile: bookmark.isMobile,
          selecting: selecting.value,
          publishedView: queue.value === 'published',
          aiEnabled: scope.caps.aiEnabled,
          failure: selecting.value ? '' : failureText(detail.value.publicId),
          onDecision: startDecision,
        })
      : detailLoading.value && h(BLoading, { inline: true, loading: true, delayed: true });
  useEscapeExit(() => selecting.value && !locked.value && !unresolved.value && !range.selecting, toggleSelecting);
  watch(queue, stopSelecting);
  watch(
    owner,
    () => {
      generation++;
      detailGeneration++;
      items.value = [];
      detail.value = null;
      selected.value = null;
      selectedReport.value = null;
      stopSelecting();
      total.value = 0;
      page.value = 1;
      error.value = '';
      selectionError.value = '';
      decisionError.value = '';
      reason.value = '';
      decisionTarget.value = null;
      decisionTargets.value = [];
      loading.value = false;
      detailLoading.value = false;
      detailVisible.value = false;
      decisionVisible.value = false;
      if (canReview.value) {
        void scope.ensure(true);
        void load();
      }
    },
    { immediate: true, flush: 'sync' },
  );
  useForegroundRefresh({
    staleMs: 0,
    canRefresh: () => canReview.value && !locked.value && !detailVisible.value,
    refresh: load,
  });
  onBeforeRouteLeave(() => !locked.value);
  // The active section comes last, so on phones the row starts scrolled to it.
  onMounted(() => {
    const tabs = headerRef.value?.querySelector<HTMLElement>('[role="tablist"]'),
      active = tabs?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (tabs && active) tabs.scrollLeft = active.offsetLeft + active.offsetWidth - tabs.clientWidth;
  });
  onBeforeUnmount(() => {
    disposed = true;
    generation++;
    detailGeneration++;
  });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .public-moderation {
    .workspace-open-surface();
    height: 100%;
    min-height: 0;
    overflow: hidden;
    box-sizing: border-box;
    color: var(--text-color);
  }
  .public-moderation :deep(.community-layout) {
    height: 100%;
    min-height: 0;
  }
  // 列表与正文各自滚动，宽屏也用满可用宽度。
  .public-moderation :deep(.community-layout-main) {
    max-width: none;
    grid-template-rows: minmax(0, 1fr);
  }
  .public-moderation :deep(.community-layout-content) {
    display: flex;
    min-height: 0;
    padding: 0;
  }
  .public-moderation-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .moderation-header {
    flex-shrink: 0;
    padding: .ui-space(16px) [] .ui-space(24px) [] 0;
  }
  .moderation-header h1 {
    margin: 0 0 .ui-space(8px) [];
    font-size: .ui-font(24px) [];
    line-height: 1.4;
  }
  .moderation-header :deep(.tab-container),
  .moderation-queues {
    margin: 0;
  }
  .moderation-toolbar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(12px) [];
    min-height: .ui-control(58px) [];
    padding: 0 .ui-space(24px) [] 0 .ui-space(14px) [];
    border-bottom: 1px solid var(--workspace-divider);
  }
  .moderation-tools {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    min-width: 0;
  }
  .moderation-batch.is-placeholder {
    opacity: 0;
  }
  .moderation-notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 .ui-space(8px) [];
    flex-shrink: 0;
    padding: .ui-space(8px) [] .ui-space(24px) [];
    border-bottom: 1px solid var(--workspace-divider);
    color: var(--warning-color);
    font-size: .ui-font(13px) [];
    line-height: 1.7;
  }
  .moderation-workspace {
    display: grid;
    grid-template-columns: clamp(.ui-layout(300px) [], 27vw, .ui-layout(390px) []) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    flex: 1;
    min-height: 0;
  }
  .moderation-queue {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    border-inline-end: 1px solid var(--workspace-divider);
  }
  .moderation-detail {
    min-width: 0;
    min-height: 0;
  }
  .moderation-list {
    flex: 1;
    min-height: 0;
    box-sizing: border-box;
    padding: .ui-space(10px) [] .ui-space(12px) [] .ui-space(20px) [];
  }
  // 悬浮栏不占文档流，滚动到底时最后一项仍要完整露出。
  .moderation-list.has-bar {
    padding-bottom: .ui-space(96px) [];
  }
  .moderation-detail.has-bar {
    --publication-reading-inset: .ui-space(96px) [];
  }
  .moderation-pages {
    flex-shrink: 0;
    padding: .ui-space(8px) [] .ui-space(12px) [];
    border-top: 1px solid var(--workspace-divider);
  }
  .moderation-row-error {
    color: var(--warning-color);
  }
  .moderation-message {
    margin: 0;
    padding: .ui-space(96px) [] .ui-space(24px) [];
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.7;
    text-align: center;
  }
  .moderation-message h2 {
    margin: 0;
    color: var(--text-color);
    font-size: .ui-font(16px) [];
  }
  .moderation-message p {
    margin: 0;
  }
  .moderation-message .b_btn {
    margin: .ui-space(16px) [] auto 0;
  }
  .moderation-queue > .moderation-message {
    padding-block: .ui-space(8px) [];
  }
  .moderation-decision {
    display: flex;
    flex-direction: column;
    gap: .ui-space(12px) [];
    font-size: .ui-font(14px) [];
    line-height: 1.7;
  }
  .moderation-decision p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .moderation-decision__title {
    font-weight: 600;
  }
  .moderation-decision__actions {
    display: flex;
    justify-content: flex-end;
    gap: .ui-space(10px) [];
    margin-top: .ui-space(4px) [];
  }
  .is-mobile .moderation-header {
    padding: .ui-space(4px) [] .ui-space(16px) [] 0;
  }
  .is-mobile .moderation-header :deep(.tab-container) {
    overflow-x: auto;
    scrollbar-width: none;
  }
  .is-mobile .moderation-header :deep(.tab) {
    flex-shrink: 0;
  }
  .is-mobile .moderation-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: .ui-space(8px) [];
    padding: .ui-space(10px) [] .ui-space(16px) [] .ui-space(6px) [];
    border-bottom: 0;
  }
  // 进入批量后「批量」按钮收起，行高不变，列表不会上移。
  .is-mobile .moderation-tools {
    min-height: .ui-control(44px) [];
  }
  .is-mobile .moderation-tools > .publication-finder {
    flex: 1;
  }
  .is-mobile .moderation-tools > .b_btn {
    flex-shrink: 0;
    min-height: .ui-control(44px) [];
    margin-inline-end: calc(0px - .ui-space(8px) []);
  }
  .is-mobile .moderation-queues :deep(.tab) {
    flex: 1;
    min-height: .ui-control(44px) [];
    justify-content: center;
  }
  .moderation-selection {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    min-height: .ui-control(44px) [];
  }
  .moderation-selection .b_btn {
    min-height: .ui-control(44px) [];
    justify-self: start;
    padding-inline: .ui-space(4px) [];
  }
  .moderation-selection .b_btn:last-child {
    justify-self: end;
  }
  .is-mobile .moderation-notice {
    padding-inline: .ui-space(16px) [];
  }
  .is-mobile .moderation-workspace {
    grid-template-columns: minmax(0, 1fr);
  }
  .is-mobile .moderation-queue {
    border: 0;
  }
  .is-mobile .moderation-list {
    padding-inline: .ui-space(6px) [];
  }
  // 弹窗挂在页面之外，不能依赖页面上的手机类名。
  @media (max-width: 767px) {
    .moderation-decision__actions .b_btn {
      flex: 1;
      height: .ui-control(44px) [];
    }
  }
</style>
