<template>
  <main ref="pageRef" class="toolbox-tasks-page" data-mobile-resource-scroll @scroll.passive="onScroll">
    <div class="toolbox-tasks-page__inner">
      <ToolboxPageHeader
        :title="t('toolbox.presentation.tasks')"
        :back-label="t('toolbox.back')"
        :native-mobile-back="false"
        @back="returnHome"
      >
        <template #actions>
          <BButton :loading="refreshing" :disabled="loading" :aria-busy="loading || undefined" @click="reload">
            {{ t('common.refresh') }}
          </BButton>
        </template>
      </ToolboxPageHeader>
      <div class="task-filters">
        <BTabs :active-tab="filter" :options="filters" variant="pill" @update:active-tab="changeFilter" />
        <span>{{ t('toolbox.taskList.order') }}</span>
      </div>
      <BLoading delayed v-if="loading && !returning && !items.length" loading :title="t('common.loading')" />
      <div v-else-if="failed && !items.length" class="task-list-state" role="alert">
        <span>{{ t('toolbox.home.loadFailed') }}</span
        ><BButton @click="reload">{{ t('common.retry') }}</BButton>
      </div>
      <div v-else-if="!items.length" class="task-list-state" role="status">
        <span>{{ t('toolbox.taskList.empty') }}</span>
        <BButton v-if="filter !== 'all'" type="text" @click="changeFilter('all')">
          {{ t('toolbox.taskList.allTasks') }}
        </BButton>
      </div>
      <div v-else class="task-records">
        <article v-for="job in items" :key="job.id" class="task-record">
          <span class="task-record__icon" :class="`is-${job.toolId}`" aria-hidden="true">
            <span v-if="['material_to_note', 'ocr_to_text', 'translation'].includes(job.toolId)" class="illustration"></span>
            <SvgIcon v-else :src="presentation(job).icon" size="22" />
          </span>
          <div class="task-record__copy">
            <BButton type="text" class="task-name" @click="open(job)">{{ title(job) }}</BButton>
            <div class="task-record__meta">{{ t(`toolbox.tool.${job.toolId}.name`) }} · {{ date(job.updatedAt) }}</div>
          </div>
          <div class="task-record__status">
            <BChip :tone="toolboxJobStatusTone(job.save.status === 'save_failed' ? 'failed' : job.status)">
              {{ toolboxTaskStateLabel(job, t) }}
            </BChip>
          </div>
          <div class="task-record__summary">
            <p v-if="job.save.status === 'save_failed'">{{ t('toolbox.taskList.saveFailed') }}</p>
            <p v-else-if="job.status === 'failed'">{{ toolboxJobErrorMessage(job, t) }}</p>
            <p v-else-if="toolboxTaskReady(job)">{{ t('toolbox.home.resultReadyDescription') }}</p>
            <p v-else-if="job.status === 'processing' || job.status === 'queued'">{{ t('toolbox.home.processingDescription') }}</p>
            <small v-if="!job.title && !job.artifact">{{ t('toolbox.taskList.legacy') }}</small>
          </div>
          <div class="task-record__actions">
            <BButton type="text" @click="open(job)"
              >{{ t(toolboxTaskReady(job) ? 'toolbox.home.viewResultAction' : 'toolbox.taskList.details')
              }}<SvgIcon :src="icon.ai.sourceArrow" size="14"
            /></BButton>
          </div>
        </article>
      </div>
      <div class="task-list-foot" role="status">
        <BLoading delayed v-if="loading && !returning && items.length" inline loading :title="t('common.loading')" />
        <template v-else-if="failed && items.length"
          ><span>{{ t(failedAppend ? 'toolbox.taskList.appendFailed' : 'toolbox.taskList.refreshFailed') }}</span
          ><BButton type="text" @click="failedAppend ? loadMore() : reload()">{{
            t('common.retry')
          }}</BButton></template
        >
        <span v-else-if="items.length && !nextCursor">{{ t('toolbox.taskList.end') }}</span>
      </div>
    </div>
  </main>
</template>
<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const taskEntry = createRecentPageRead<Awaited<ReturnType<typeof fetchToolboxTaskPage>>>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import { fetchToolboxTaskPage, type ToolboxJob, type ToolboxTaskFilter } from '@/api/toolbox';
  import { useUserStore } from '@/store';
  import { TOOLBOX_PRESENTATION, toolboxJobStatusTone } from '@/config/toolbox';
  import type { ToolboxToolId } from '@lightnote/shared/toolbox-protocol';
  import icon from '@/config/icon';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import ToolboxPageHeader from './components/ToolboxPageHeader.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { restoreToolboxScrollSnapshot, saveToolboxScrollSnapshot } from '@/utils/toolboxNavigation';
  import { toolboxRecentUseIdentityKey } from '@/utils/toolboxRecentUse';
  import { toolboxTaskReady, toolboxTaskStateLabel, toolboxTaskTitle } from '@/utils/toolboxTaskPresentation';
  import { toolboxJobErrorMessage } from '@/utils/toolboxErrorPresentation';
  const { t, locale } = useI18n();
  const route = useRoute(),
    router = useRouter(),
    user = useUserStore();
  const keys: ToolboxTaskFilter[] = ['all', 'failed', 'active', 'ready', 'finished'];
  const filter = computed<ToolboxTaskFilter>(() =>
    keys.includes(route.query.filter as ToolboxTaskFilter) ? (route.query.filter as ToolboxTaskFilter) : 'all',
  );
  const filters = computed(() => keys.map((key) => ({ key, label: t(`toolbox.taskList.filters.${key}`) })));
  const identity = computed(() => toolboxRecentUseIdentityKey(user));
  const pageRef = ref<HTMLElement | null>(null),
    items = ref<ToolboxJob[]>([]),
    nextCursor = ref<string | null>(null);
  const failedAppend = ref(false);
  const loading = ref(false),
    refreshing = ref(false),
    failed = ref(false);
  let generation = 0,
    pages = 0,
    disposed = false;
  useDensityScrollAnchor(pageRef);
  const title = (job: ToolboxJob) => toolboxTaskTitle(job, t, locale.value);
  const presentation = (job: ToolboxJob) =>
    TOOLBOX_PRESENTATION[job.toolId as ToolboxToolId] || TOOLBOX_PRESENTATION.material_to_note;
  const date = (value: string) =>
    Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
      : '';
  function returnHome() {
    const back = router.options.history.state.back;
    if (typeof back === 'string' && router.resolve(back).name === 'toolboxHome') router.back();
    else void router.replace({ name: 'toolboxHome' });
  }
  useMobileTopBar(['toolboxTasks'], {
    title: () => t('toolbox.presentation.tasks'),
    onBack: returnHome,
    ownTopBar: true,
  });
  function changeFilter(value: string | number) {
    if (keys.includes(value as ToolboxTaskFilter)) void router.replace({ query: { ...route.query, filter: value } });
  }
  function remember() {
    saveToolboxScrollSnapshot({ routeFullPath: route.fullPath, identityKey: identity.value, element: pageRef.value });
    window.history.replaceState(
      { ...window.history.state, toolboxTaskPages: { owner: identity.value, filter: filter.value, pages } },
      '',
    );
  }
  function open(job: ToolboxJob) {
    remember();
    void router.push(`/toolbox/task/${encodeURIComponent(job.id)}`);
  }
  const returning = ref(false);
  async function read(sequence: number, append: boolean, entry = false) {
    if (disposed || sequence !== generation) return;
    loading.value = true;
    failed.value = false;
    try {
      const params = {
        filter: filter.value,
        ...(append && nextCursor.value ? { cursor: nextCursor.value } : {}),
      };
      const key = resourceEntryKey(user, params);
      const previous = entry ? taskEntry.peek(key) : undefined;
      returning.value = Boolean(previous);
      if (previous) items.value = previous.items;
      const load = () => fetchToolboxTaskPage(params);
      const result = append ? await load() : await taskEntry.read(key, load, !entry);
      if (sequence !== generation || disposed) return;
      const known = new Set((append ? items.value : []).map((job) => job.id));
      const fresh = result.items.filter((job) => !known.has(job.id));
      items.value = append ? [...items.value, ...fresh] : fresh;
      nextCursor.value = result.nextCursor;
      pages = append ? pages + 1 : 1;
    } catch {
      if (sequence === generation) {
        failed.value = true;
        failedAppend.value = append;
      }
    } finally {
      if (sequence === generation) loading.value = false;
    }
  }
  async function reload() {
    const sequence = ++generation;
    refreshing.value = Boolean(items.value.length);
    await read(sequence, false);
    if (sequence === generation) {
      refreshing.value = false;
      await nextTick();
      onScroll();
    }
  }
  async function loadMore() {
    if (loading.value || !nextCursor.value) return;
    await read(generation, true);
    await nextTick();
    if (!failed.value) onScroll();
  }
  function onScroll() {
    const el = pageRef.value;
    if (
      el &&
      !loading.value &&
      !failed.value &&
      nextCursor.value &&
      el.scrollHeight - el.scrollTop - el.clientHeight < 180
    )
      void loadMore();
  }
  watch(
    [identity, filter],
    async () => {
      const sequence = ++generation;
      items.value = [];
      nextCursor.value = null;
      pages = 0;
      refreshing.value = false;
      const saved = window.history.state?.toolboxTaskPages;
      const restorePages =
        saved?.owner === identity.value && saved?.filter === filter.value ? Math.max(1, Number(saved.pages) || 1) : 1;
      await read(sequence, false, true);
      while (sequence === generation && !failed.value && nextCursor.value && pages < restorePages)
        await read(sequence, true);
      if (sequence !== generation) return;
      await nextTick();
      restoreToolboxScrollSnapshot({
        routeFullPath: route.fullPath,
        identityKey: identity.value,
        element: pageRef.value,
      });
      onScroll();
    },
    { immediate: true },
  );
  useForegroundRefresh({ refresh: reload, canRefresh: () => !loading.value });
  onBeforeUnmount(() => {
    disposed = true;
    generation++;
  });
</script>
<style scoped lang="less">
  @import (reference) './toolboxPresentation.less';
  .task-filters {
    .toolbox-tabs();
  }
  .toolbox-artwork();
  .toolbox-tasks-page {
    height: 100%;
    min-height: 0;
    overflow: auto;
    color: var(--text-color);
    background: var(--workspace-open-canvas);
  }
  .toolbox-tasks-page__inner {
    max-width: var(--ui-layout-1260, 1260px);
    margin: 0 auto;
    padding: var(--ui-space-16, 16px) var(--ui-space-24, 24px) var(--ui-space-24, 24px);
  }
  .task-filters {
    display: flex;
    gap: var(--ui-space-12, 12px);
    align-items: center;
    justify-content: space-between;
    margin: var(--ui-space-24, 24px) 0 var(--ui-space-16, 16px);
    min-width: 0;
  }
  .task-filters :deep(.tab-container) {
    min-width: 0;
    overflow-x: auto;
  }
  .task-filters :deep(.tab) {
    flex-shrink: 0;
  }
  .task-filters :deep(.tab.is-active) {
    border-color: var(--primary-color);
  }
  .task-filters > span,
  .task-record__meta,
  .task-record small,
  .task-list-foot {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .task-records {
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    overflow: hidden;
    background: var(--workspace-content);
  }
  .task-record {
    display: grid;
    grid-template-columns: var(--ui-layout-44, 44px) minmax(0, 1fr) minmax(var(--ui-layout-120, 120px), auto) minmax(
        0,
        1.25fr
      ) auto;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-18, 18px) var(--ui-space-22, 22px);
  }
  .task-record + .task-record {
    border-top: 1px solid var(--workspace-divider);
  }
  .task-record:hover {
    background: var(--workspace-canvas);
  }
  .task-record__icon {
    display: grid;
    place-items: center;
    color: var(--workspace-purple-text);
    width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
  }
  .task-record__copy,
  .task-record__summary {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .task-name.b_btn {
    color: var(--text-color);
    font-weight: 650;
    font-size: var(--ui-font-15, 15px);
    padding: 0;
    height: auto;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .task-record__meta {
    margin-top: var(--ui-space-6, 6px);
  }
  .task-record p {
    margin: 0;
    line-height: 1.6;
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-muted);
  }
  .task-name.b_btn {
    max-width: 100%;
    justify-content: flex-start;
  }
  .task-name.b_btn:hover {
    color: var(--workspace-purple-text);
  }
  .task-record__actions {
    justify-self: end;
  }
  .task-list-foot,
  .task-list-state {
    display: flex;
    flex-wrap: wrap;
    text-align: center;
    justify-content: center;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-24, 24px);
  }
  @media (max-width: 767px) {
    .toolbox-tasks-page__inner {
      padding: 0 var(--ui-space-14, 14px) var(--ui-space-14, 14px);
    }
    .toolbox-tasks-page__inner > :deep(.mobile-page-header) {
      margin-inline: calc(-1 * var(--ui-space-14, 14px));
    }
    .task-filters {
      gap: var(--ui-space-6, 6px);
      margin-top: var(--ui-space-16, 16px);
    }
    .task-filters > span {
      display: none;
    }
    .task-record {
      grid-template-columns: var(--ui-layout-36, 36px) minmax(0, 1fr) auto;
      gap: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
      padding: var(--ui-space-14, 14px);
    }
    .task-record__icon {
      width: var(--ui-layout-36, 36px);
      height: var(--ui-layout-36, 36px);
    }
    .task-record__status {
      align-self: start;
    }
    .task-record__summary {
      grid-column: 2 / -1;
    }
    .task-record__summary:empty {
      display: none;
    }
    .task-record__actions {
      grid-column: 2 / -1;
    }
  }
</style>
