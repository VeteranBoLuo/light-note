<template>
  <div class="services auto-check" :aria-busy="!data && !error">
    <BCard v-if="error"
      ><div class="spread"
        >{{ l('servicesUnavailable') }}<BButton @click="load">{{ l('retry') }}</BButton></div
      ></BCard
    >
    <template v-else>
      <div ref="dock" class="board-tabs" :class="{ joined: currentTab === 'overview' }">
        <div class="spread"
          ><h2><SvgIcon :src="icon.ai.organize" size="21" />{{ l('automation') }}</h2>
          <BLoading v-if="!data" inline loading delayed />
          <small v-else class="count">{{ l('enabledLabel') }} {{ enabledCount }} / {{ keys.length }}</small>
          <BButton
            v-if="data && currentTab === 'overview'"
            type="text"
            class="group"
            :disabled="saving"
            @click="toggleGroup"
          >
            {{ l(enabledCount === keys.length ? 'groupOff' : 'groupOn') }}
          </BButton>
        </div>
        <BTabs
          variant="pill"
          :options="tabs"
          :active-tab="currentTab"
          :aria-label="l('automation')"
          @select="navigate"
        />
      </div>
      <BCard v-if="!data && currentTab === 'overview'" padding="0" class="pending-sheet" aria-hidden="true">
        <div class="matrix head">
          <span v-for="key in columns" :key="key">{{ l(key) }}</span>
        </div>
        <div v-for="k in keys" :key="k" class="matrix service" :class="k">
          <div class="name">
            <span class="tile"><SvgIcon :src="serviceIcon[k]" size="23" /></span>
            <div
              ><b>{{ label(k) }}</b
              ><small>{{ l(serviceHint[k]) }}</small></div
            >
          </div>
          <span class="pending-line"></span>
        </div>
      </BCard>
    </template>
    <template v-if="!error && data">
      <div v-show="currentTab === 'overview'" class="overview-pane">
        <HistoryBoard
          :key="data.revision"
          :summary="data"
          @bookmark-remaining="emit('bookmarkRemaining', $event)"
          :visible="currentTab === 'overview'"
          :claimed="claimed"
          @reload="refreshSummary"
          v-slot="{ run, queue, paused, waiting, busy, toggleHistory }"
        >
          <div class="matrix head">
            <span v-for="key in columns" :key="key">{{ l(key) }}</span>
          </div>
          <div v-for="k in keys" :key="k" class="matrix service" :class="k">
            <div class="name">
              <span class="tile"><SvgIcon :src="serviceIcon[k]" size="23" /></span>
              <div
                ><b>{{ label(k) }}</b
                ><small>{{ l(serviceHint[k]) }}</small></div
              >
            </div>
            <div class="scope-info">
              <span>{{
                !data[k]
                  ? '—'
                  : k === 'tags' && !queue
                    ? '…'
                    : l(
                        k === 'health' || (k === 'archive' ? data.scope === 'all' : !!run)
                          ? 'allBookmarks'
                          : 'newBookmarksOnly',
                      )
              }}</span>
              <small
                v-if="
                  k === 'archive' &&
                  data.archive &&
                  data.counts.archiveTotal &&
                  !data.counts.archiveActive &&
                  !data.counts.archiveWaiting
                "
                >{{ l('archiveFuture') }}</small
              >
              <small v-if="k === 'tags' && queue && data.tags">
                {{
                  queue.waiting
                    ? l('historyWaitingFresh')
                    : queue.fresh
                      ? l('historyQueued', { n: queue.fresh })
                      : run && run.state !== 'completed'
                        ? l(paused ? 'tagFreshNormal' : 'tagFreshPriority')
                        : ''
                }}
              </small>
            </div>
            <div class="result">
              <span v-if="!data[k]" class="muted">{{ l('serviceDisabled') }}</span>
              <span v-else-if="k === 'health'" class="status" :class="{ warn: data.counts.suspect }">{{
                l('suspectCount', { n: data.counts.suspect })
              }}</span>
              <template v-else-if="k === 'archive'">
                <ArchiveDistribution v-if="data.counts.archiveTotal" :summary="data" @explain="issuesOpen = true" />
                <span v-else class="muted">{{ l('waitingForNew') }}</span>
              </template>
              <template v-else-if="run && (run.state !== 'completed' || run.discovered)">
                <div class="batch-line">
                  <span class="status" :class="{ warn: paused || waiting }">
                    {{
                      l(
                        paused
                          ? 'pastHold'
                          : waiting
                            ? 'historyWaiting'
                            : run.state === 'completed'
                              ? 'pastDone'
                              : run.total
                                ? 'pastBookmarks'
                                : 'historyChecking',
                      )
                    }}
                    <b v-if="run.total">{{ run.processed }} / {{ run.total }}</b>
                  </span>
                  <BButton
                    v-if="run.state !== 'completed'"
                    type="text"
                    size="small"
                    class="batch-action"
                    :disabled="busy || saving"
                    @click="toggleHistory"
                    :aria-label="l(paused ? 'historyResume' : 'historyPause')"
                    :title="l(paused ? 'historyPauseTip' : 'historyPause')"
                    >{{ l(paused ? 'resumeShort' : 'pauseShort') }}</BButton
                  >
                </div>
                <BProgress
                  v-if="run.total"
                  size="small"
                  :percent="(100 * run.processed) / run.total"
                  :aria-label="l('pastBookmarks')"
                  :stroke-color="paused || waiting ? 'var(--warning-color)' : 'var(--primary-color)'"
                />
              </template>
              <span v-else-if="queue" class="status" :class="{ warn: queue.waiting }">{{
                l(queue.waiting ? 'historyWaiting' : queue.fresh ? 'historyRunning' : 'waitingForNew')
              }}</span>
              <span v-else>—</span>
            </div>
            <div class="last-run">
              <small>{{ latest[k] || '—' }}</small>
              <BButton type="text" @click="history(k)" :aria-label="label(k) + ' · ' + l('recordsTab')">
                <span class="short">{{ l('recordShort') }}</span
                ><span class="long">{{ l('recordsTab') }}</span
                ><SvgIcon :src="icon.arrow_right" size="14" />
              </BButton>
            </div>
            <div class="configure">
              <BButton
                v-if="k === 'tags' && data.tags"
                type="text"
                :disabled="busy || saving"
                @click="openTagSettings"
                >{{ l('smartSettings') }}</BButton
              >
              <BButton type="text" @click="manage(k)">{{ l(actions[k]) }}</BButton>
            </div>
            <BSwitch
              controlled
              :checked="data[k]"
              :disabled="saving || busy"
              :aria-label="label(k)"
              @change="toggle(k)"
            />
          </div>
        </HistoryBoard>
        <BCard as="section" :padding="pad">
          <div class="spread"
            ><h2>{{ l('membershipActivity') }}</h2
            ><div class="seg"
              ><BButton
                v-for="(s, i) in [l('month'), l('allTime')]"
                :key="s"
                type="text"
                :aria-pressed="all === !!i"
                @click="
                  all = !!i;
                  load();
                "
                >{{ s }}</BButton
              ></div
            ></div
          >
          <div class="metrics">
            <div v-for="(key, i) in metrics" :key="key">
              <span><SvgIcon :src="symbols[i]" size="18" />{{ titles[i] }}</span>
              <strong>{{ data.metrics[key].toLocaleString() }}</strong> <small>{{ units[i] }}</small>
            </div>
          </div>
          <small
            >{{ l('automationTrackedSince') }}{{ date(data.since) }}{{ l('recordedSinceSuffix')
            }}<template v-if="data.metrics.undone">
              · {{ l('undoneBatches') }} {{ data.metrics.undone }}</template
            ></small
          >
        </BCard>
      </div>
      <div v-if="visitedRecords" v-show="currentTab === 'records'" class="records-pane">
        <BCard as="section" :padding="pad">
          <ServiceEvents v-model:filters="filters" :visible="currentTab === 'records'" @changed="load" />
        </BCard>
      </div>
    </template>
    <ArchiveIssues
      v-if="data?.archive"
      v-model:visible="issuesOpen"
      :failures="data.failures"
      :refresh="refreshSummary"
    />
    <ServiceConsent
      v-model:visible="show"
      :service="selected"
      :active="data?.[selected]"
      :saving="saving"
      :failures="data?.failures"
      :initial-scope="data?.archive ? data.scope : 'new'"
      :allow-create="data?.create"
      @save="save"
    />

    <BModal v-model:visible="details" :show-footer="false" :title="label('health')" width="var(--ui-layout-620,620px)"
      ><MembershipAutoCheck v-if="details" readonly
    /></BModal>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { membershipService as api } from '@/api/memberServices';
  import { useServiceText } from './serviceUi';
  import { useRouter } from 'vue-router';
  import { bookmarkStore, useUserStore } from '@/store';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import type { Service, Summary } from '@/api/memberServices';
  import { parseServerTime } from '@/utils/publicResourceTime';
  import MembershipAutoCheck from './MembershipAutoCheck.vue';
  import ServiceConsent from './ServiceConsent.vue';
  import HistoryBoard from './HistoryBoard.vue';
  import ArchiveDistribution from './ArchiveDistribution.vue';
  import ArchiveIssues from './ArchiveIssues.vue';
  import ServiceEvents from './ServiceEvents.vue';
  const { l, label, confirm } = useServiceText(),
    router = useRouter(),
    user = useUserStore(),
    device = bookmarkStore();
  const props = defineProps<{ claimed: boolean }>();
  const emit = defineEmits<{ bookmarkRemaining: [number] }>();
  const data = ref<Summary>();
  const dock = ref<HTMLElement>();
  const tabs = computed(() => [
    { key: 'overview', label: l('board') },
    { key: 'records', label: l('recordsTab') },
  ]);
  const enabledCount = computed(() => keys.filter((k) => data.value?.[k]).length);
  const currentTab = computed(
    () => tabs.value.find((t) => t.key === router.currentRoute.value.query.tab)?.key || 'overview',
  );
  const visitedRecords = ref(false);
  // 记录比概览短，切换前留足当前视口所需的高度，避免浏览器把滚动条拉回页尾。
  function anchor(initial = false, savedTop?: number) {
    const el = dock.value;
    const viewport = el?.closest('.commerce-page__scroll');
    if (!el || !viewport) return;
    const section = el.parentElement!;
    const top = viewport.getBoundingClientRect().top;
    const offset = section.getBoundingClientRect().top - top;
    const trailing = viewport.scrollHeight - viewport.scrollTop - offset - section.offsetHeight;
    const sectionTop = viewport.scrollTop + offset;
    const target = initial ? (savedTop ?? sectionTop) : Math.min(viewport.scrollTop, sectionTop);
    const keep = Math.max(0, sectionTop - target);
    section.style.minHeight = Math.max(0, viewport.clientHeight - trailing - keep) + 'px';
    viewport.scrollTop = target;
  }
  function navigate(tab: string) {
    if (currentTab.value === tab) return;
    void router.replace({ name: 'membership', query: { ...router.currentRoute.value.query, tab } });
  }
  watch(
    currentTab,
    (tab, previous) => {
      if (tab === 'records') visitedRecords.value = true;
      if (previous) anchor();
    },
    { immediate: true },
  );
  watch(
    () => (data.value ? dock.value : undefined),
    (el, _, cleanup) => {
      const viewport = el?.closest('.commerce-page__scroll');
      if (!el || !viewport) return;
      // 页签参数用于外部直达。刷新时只消费本标签页上一次离开同一地址时的位置。
      const key = 'membership:scroll';
      const remember = () => {
        try {
          sessionStorage.setItem(key, JSON.stringify({ path: location.href, top: viewport.scrollTop }));
        } catch {
          // 浏览器禁用存储时保留默认滚动行为。
        }
      };
      window.addEventListener('pagehide', remember);
      let observer: ResizeObserver | undefined;
      cleanup(() => {
        window.removeEventListener('pagehide', remember);
        observer?.disconnect();
      });

      const navigation = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
      let saved: number | undefined;
      try {
        const value = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        if (value && navigation?.type === 'reload') {
          const position = JSON.parse(value);
          if (position.path === location.href && Number.isFinite(position.top)) saved = position.top;
        }
      } catch {
        // 无存储或旧格式时跳过恢复。
      }
      if (saved === undefined) {
        if (router.currentRoute.value.query.tab) anchor(true);
        return;
      }
      const restoredTop = saved;
      anchor(true, restoredTop);
      // 记录或进度尚未加载时，等内容撑开再恢复。用户已滚动或切换页签则停止。
      if (viewport.scrollTop + 1 >= restoredTop) return;
      let top = viewport.scrollTop;
      const tab = currentTab.value;
      observer = new ResizeObserver(() => {
        if (viewport.scrollTop !== top || tab !== currentTab.value) return observer?.disconnect();
        viewport.scrollTop = restoredTop;
        top = viewport.scrollTop;
        if (top + 1 >= restoredTop) observer?.disconnect();
      });
      observer.observe(el.parentElement!);
    },
    { flush: 'post' },
  );
  watch(
    () => props.claimed,
    () => load(),
  );
  const pad = computed(() => (device.isMobile ? '16px' : '20px 24px'));
  const keys: Service[] = ['tags', 'archive', 'health'];
  const columns = ['servicesCol', 'rangeCol', 'progressCol', 'lastRun', 'manageCol', 'switchCol'] as const;
  const serviceHint = { health: 'healthBrief', archive: 'archiveBrief', tags: 'ruleFirst' } as const;
  const metrics = ['health', 'archive', 'tags', 'uses', 'credits'] as const;
  const symbols = [
    icon.bookmarkManage.healthCheck,
    icon.bookmarkManage.snapshot,
    icon.resource.tag,
    icon.ai.organize,
    icon.growth.ai,
  ];
  const titles = computed(() => [
    l('linkChecks'),
    l('pagesSaved'),
    l('bookmarksTagged'),
    l('freeToolUses'),
    l('aiCreditsClaimed'),
  ]);
  const units = computed(() => [l('timesUnit'), l('pagesUnit'), l('linksUnit'), l('timesUnit'), '']);
  const actions = { health: 'detailsLabel', archive: 'scope', tags: 'rules' } as const;
  const serviceIcon = {
    health: icon.bookmarkManage.healthCheck,
    archive: icon.bookmarkManage.snapshot,
    tags: icon.resource.tag,
  };
  const issuesOpen = ref(false);
  const selected = ref<Service>('health'),
    all = ref(false),
    error = ref(false),
    saving = ref(false),
    show = ref(false),
    details = ref(false),
    filters = ref({ service: '', search: '', days: '', result: '' });
  const date = (s: string, time = false) =>
    time
      ? parseServerTime(s).toLocaleString(undefined, {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : parseServerTime(s).toLocaleDateString();
  const latest = computed(() =>
    Object.fromEntries(
      (data.value?.latest || []).filter((row) => row.lastAt).map((row) => [row.service, date(row.lastAt, true)]),
    ),
  );
  function toggleGroup() {
    if (!data.value || saving.value) return;
    const enabled = enabledCount.value !== keys.length;
    const delta = keys.filter((k) => Boolean(data.value?.[k]) !== enabled);
    const n = seq;
    const detail = enabled
      ? [
          delta.includes('tags') ? l('groupTagConsent') : '',
          delta.includes('archive') ? l('archiveTiming') : '',
          l('preserveGroup'),
        ]
          .filter(Boolean)
          .join(' ')
      : l('groupStop');
    confirm(
      l(enabled ? 'groupOn' : 'groupOff'),
      delta.map(label).join('、') + '。 ' + detail,
      l(enabled ? 'enable' : 'disableLabel'),
      () => {
        if (n === seq)
          void save({ service: 'bookmarks', enabled, consent: enabled && delta.includes('tags'), create: false });
      },
    );
  }
  let seq = 0;
  async function refreshSummary() {
    if (!show.value && !saving.value) await fetchData(undefined, true);
  }
  async function fetchData(body?: Record<string, unknown>, background = false) {
    const n = ++seq;
    error.value = false;
    try {
      const res = await api<Summary>(body ? 'configure' : 'summary', {
        ...body,
        all: all.value,
        revision: data.value?.revision,
      });
      if (n !== seq || (background && show.value)) return;
      if (!res.active) {
        data.value = undefined;
        error.value = true;
        return;
      }
      data.value = res;
      if (body) {
        show.value = false;
        message.success(l('settingsSaved'));
      }
    } catch (reason) {
      if (n !== seq) return;
      if (body && !(reason instanceof Error && reason.message === 'RELOAD_SERVICE')) {
        message.error(l('saveRetry'));
        return;
      }
      if (body) {
        message.error(l('couldNotSaveSettingsRefreshed'));
        show.value = false;
        await fetchData();
      } else if (!background) error.value = true;
    }
  }
  function load() {
    if (!saving.value) void fetchData();
  }
  watch(
    () => [user.id, user.adminContext],
    () => {
      data.value = undefined;
      filters.value = { service: '', search: '', days: '', result: '' };
      show.value = details.value = issuesOpen.value = false;
      seq++;
      saving.value = false;
      all.value = false;
      if (user.id && !user.adminContext) load();
    },
    { immediate: true },
  );
  onBeforeUnmount(() => seq++);
  async function save(payload: Record<string, unknown>) {
    if (saving.value) return;
    saving.value = true;
    try {
      await fetchData(payload);
    } finally {
      saving.value = false;
    }
  }
  function history(k?: Service) {
    filters.value = { service: k || '', search: '', days: '', result: '' };
    navigate('records');
  }
  function openTagSettings() {
    selected.value = 'tags';
    show.value = true;
  }
  function manage(k: Service) {
    if (k === 'tags') return router.push({ name: 'membershipAutoTags', query: { from: 'settings' } });
    if (k === 'health') {
      details.value = true;
      return;
    }
    selected.value = k;
    show.value = true;
  }
  function toggle(k: Service) {
    if (!data.value) return;
    if (!data.value[k]) {
      selected.value = k;
      show.value = true;
      return;
    }
    const n = seq;
    confirm(
      l('disable') + label(k) + '?',
      k === 'tags' ? l('smartRecognitionAndRulesWillStopExisting') : l('previousResultsAndOtherServicesAreUnaffected'),
      l('disableLabel'),
      () => {
        if (n === seq) void save({ service: k, enabled: false });
      },
    );
  }
</script>
<style scoped>
  .board-tabs {
    position: sticky;
    top: 0;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px) var(--ui-space-20, 20px);
    border: 1px solid var(--workspace-border);
    border-radius: var(--ui-space-14, 14px);
    background: var(--workspace-content);
  }
  .board-tabs h2 {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .board-tabs h2 :deep(svg) {
    color: var(--workspace-purple-text);
  }
  .board-tabs .spread {
    gap: var(--ui-space-12, 12px);
  }
  .board-tabs :deep(.tab-container.is-pill) {
    padding: var(--ui-space-4, 4px);
    background: var(--surface-panel-bg);
    border-radius: var(--ui-space-12, 12px);
  }
  .board-tabs :deep(.is-pill .tab) {
    padding-inline: var(--ui-space-18, 18px);
    color: var(--sub-text-color);
    font-weight: 500;
    justify-content: center;
    white-space: nowrap;
  }
  .board-tabs :deep(.is-pill .tab.is-active) {
    background: var(--workspace-content);
    border-color: var(--workspace-border);
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  @media (max-width: 767px) {
    .board-tabs {
      display: grid;
      gap: var(--ui-space-10, 10px);
      padding: var(--ui-space-12, 12px);
      grid-template-columns: minmax(0, 1fr);
    }
    .board-tabs :deep(.is-pill .tab) {
      flex: 1;
      padding-inline: var(--ui-space-4, 4px);
    }
  }
  .services,
  .overview-pane {
    display: grid;
    gap: var(--ui-space-16, 16px);
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .overview-pane {
    align-content: start;
  }
  .records-pane {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .services {
    grid-template-rows: auto 1fr;
    grid-column: 1/-1;
  }
  .spread,
  .metrics span,
  .seg,
  .tile {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .spread {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .services h2 {
    margin: 0;
    font-size: var(--ui-font-18, 18px);
  }
  .services p,
  .services small {
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
  }
  .metrics {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    margin: var(--ui-space-18, 18px) 0;
    gap: var(--ui-space-12, 12px);
  }
  .metrics > div {
    padding-inline-start: var(--ui-space-16, 16px);
    border-inline-start: 1px solid var(--workspace-border);
  }
  .metrics > div:first-child {
    padding: 0;
    border: 0;
  }
  .metrics span {
    font-size: var(--ui-font-13, 13px);
    color: var(--sub-text-color);
  }
  .metrics strong {
    display: inline-block;
    margin-top: var(--ui-space-8, 8px);
    font-size: var(--ui-font-24, 24px);
    font-variant-numeric: tabular-nums;
  }
  .seg {
    gap: var(--ui-space-2, 2px);
    padding: var(--ui-space-3, 3px);
    background: var(--surface-panel-bg);
    border-radius: var(--ui-space-10, 10px);
  }
  .seg [aria-pressed='true'] {
    color: var(--workspace-purple-text);
    background: var(--workspace-content);
  }
  .tile {
    background: var(--surface-panel-bg);
    border-radius: var(--ui-space-12, 12px);
    width: var(--ui-control-40, 40px);
    height: var(--ui-control-40, 40px);
    justify-content: center;
    flex: none;
    color: var(--workspace-purple-text);
  }

  .board-tabs.joined {
    border-bottom: 0;
    border-radius: var(--ui-space-14, 14px) var(--ui-space-14, 14px) 0 0;
  }
  .board-tabs .group {
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
    padding-inline: var(--ui-space-6, 6px);
  }
  .board-tabs .group:hover {
    color: var(--workspace-purple-text);
  }
  .overview-pane {
    margin-top: calc(-1 * var(--ui-space-16, 16px));
  }
  .pending-sheet {
    margin-top: calc(-1 * var(--ui-space-16, 16px));
    border-radius: 0 0 var(--ui-space-14, 14px) var(--ui-space-14, 14px);
  }
  .pending-line {
    grid-column: 2 / -1;
    height: var(--ui-space-12, 12px);
    background: var(--surface-panel-bg);
    border-radius: var(--ui-space-6, 6px);
  }
  @media (max-width: 767px) {
    .pending-line {
      grid-column: 1 / -1;
      margin-block: var(--ui-space-20, 20px);
    }
  }
  .matrix {
    --inset: var(--ui-space-20, 20px);
    display: grid;
    grid-template-columns: 1.18fr 0.95fr 1.44fr 1.1fr 1.08fr var(--ui-control-44, 44px);
    align-items: center;
    column-gap: var(--ui-space-24, 24px);
    margin-inline: var(--inset);
    padding-block: var(--ui-space-20, 20px);
    font-size: var(--ui-font-14, 14px);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .matrix > * {
    min-width: 0;
  }
  .matrix.head {
    background: var(--surface-panel-bg);
    color: var(--sub-text-color);
    margin: 0;
    padding: var(--ui-space-10, 10px) var(--inset);
    font-size: var(--ui-font-13, 13px);
  }
  .head :last-child {
    white-space: nowrap;
    text-align: center;
  }
  .service + .service {
    border-top: 1px solid var(--workspace-border);
  }
  .name,
  .configure,
  .status,
  .batch-line,
  .last-run {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .name,
  .configure {
    gap: var(--ui-space-12, 12px);
  }
  .name b {
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
  }
  .name small,
  .scope-info small:not(:empty) {
    display: block;
    margin-top: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
  }
  .matrix.archive .result {
    margin: 0;
  }
  @media (min-width: 1041px) {
    .matrix {
      grid-template-columns: 1.33fr 0.84fr 1.63fr 1.07fr 0.88fr var(--ui-control-44, 44px);
      column-gap: var(--ui-space-22, 22px);
    }
    .matrix.archive {
      padding-block: var(--ui-space-14, 14px);
    }
  }
  .archive .tile {
    color: var(--success-color);
  }
  .tags .tile {
    color: var(--warning-color);
  }
  .service .b-switch {
    justify-self: center;
  }
  .batch-line,
  .last-run {
    justify-content: space-between;
  }
  .configure,
  .last-run {
    flex-wrap: wrap;
    row-gap: 0;
  }
  .service .b_btn {
    padding-inline: 0;
    min-width: 0;
    color: var(--workspace-purple-text);
    font-weight: 500;
  }
  .service .b_btn:hover {
    background: var(--surface-panel-bg);
  }
  .service .batch-action,
  .service .last-run .b_btn {
    font-size: var(--ui-font-13, 13px);
  }
  .service .long {
    display: none;
  }
  .result {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-6, 6px);
    margin-right: var(--ui-space-12, 12px);
  }
  .muted {
    color: var(--sub-text-color);
  }
  .status {
    gap: var(--ui-space-6, 6px);
    flex-wrap: wrap;
  }
  .status b {
    white-space: nowrap;
    font-weight: 600;
  }
  .status:before {
    content: '';
    flex: none;
    width: var(--ui-space-6, 6px);
    height: var(--ui-space-6, 6px);
    border-radius: 50%;
    background: var(--success-color);
  }
  .status.warn:before {
    background: var(--warning-color);
  }
  .tags .status.warn {
    color: var(--warning-color);
  }
  @media (min-width: 768px) and (max-width: 1040px) {
    .matrix {
      grid-template-columns: 1.02fr 0.94fr 1.38fr 1.04fr 1fr var(--ui-control-44, 44px);
      column-gap: var(--ui-space-12, 12px);
    }
    .matrix .tile {
      display: none;
    }
    .result {
      margin-right: 0;
    }
    .batch-line {
      flex-wrap: wrap;
    }
  }
  @media (max-width: 767px) {
    .matrix.head {
      display: none;
    }
    .matrix {
      --inset: var(--ui-space-14, 14px);
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: var(--ui-space-8, 8px);
      padding-block: var(--ui-space-14, 14px);
      font-size: var(--ui-font-13, 13px);
    }
    .name {
      grid-area: 1/1/2/3;
      gap: var(--ui-space-8, 8px);
    }
    .matrix .name small {
      display: none;
    }
    .matrix .tile {
      width: var(--ui-control-28, 28px);
      height: var(--ui-control-28, 28px);
      border-radius: var(--ui-space-8, 8px);
    }
    .matrix .tile :deep(svg) {
      width: var(--ui-font-18, 18px) !important;
      height: var(--ui-font-18, 18px) !important;
    }
    .matrix .b-switch {
      grid-area: 1/3;
      justify-self: end;
    }
    .scope-info {
      grid-area: 2/1/3/-1;
      display: flex;
      flex-wrap: wrap;
      color: var(--sub-text-color);
    }
    .scope-info small:not(:empty) {
      margin: 0;
      font-size: inherit;
    }
    .scope-info small:not(:empty):before {
      content: '·';
      padding-inline: var(--ui-space-8, 8px);
    }
    .result {
      grid-area: 3/1/4/-1;
      margin: 0;
    }
    .configure {
      grid-area: 4/1/5/2;
    }
    .last-run {
      grid-area: 4/2/5/-1;
      flex-direction: row-reverse;
      gap: var(--ui-space-12, 12px);
    }
    .service .long {
      display: inline;
    }
    .service .short,
    .last-run :deep(svg) {
      display: none;
    }
    .matrix .b_btn,
    .matrix .last-run small {
      font-size: var(--ui-font-13, 13px);
    }
  }
  @media (max-width: 389px) {
    .last-run small {
      display: none;
    }
    .board-tabs .spread {
      gap: var(--ui-space-6, 6px);
    }
  }

  @media (max-width: 820px) {
    .metrics {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .metrics > div {
      border: 0;
      padding: 0;
    }
    .metrics span {
      font-size: var(--ui-font-12, 12px);
      gap: var(--ui-space-4, 4px);
    }
    .metrics strong {
      font-size: var(--ui-font-20, 20px);
    }

    .services h2 {
      font-size: var(--ui-font-16, 16px);
    }
  }
  @media (max-width: 400px) {
    .metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
