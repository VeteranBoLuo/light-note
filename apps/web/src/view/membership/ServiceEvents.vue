<template>
  <div class="events">
    <template v-if="!service">
      <div class="spread">
        <h2>{{ l('eventDetails') }}</h2
        ><BButton v-if="filtered" type="text" @click="clear">{{ l('resetFilters') }}</BButton>
      </div>
      <div class="controls">
        <BInput
          v-model:value="filters.search"
          :aria-label="l('searchEvents')"
          :placeholder="l('searchEvents')"
          :maxlength="96"
        />
        <BSelect
          v-model:value="filters.service"
          :options="services"
          :placeholder="l('anyService')"
          :aria-label="l('anyService')"
        />
        <BSelect v-model:value="filters.days" :options="days" :placeholder="l('anyTime')" :aria-label="l('anyTime')" />
        <BSelect
          v-model:value="filters.result"
          :options="results"
          :placeholder="l('anyResult')"
          :aria-label="l('anyResult')"
        />
      </div>
    </template>
    <p v-if="failed"
      ><BButton @click="load()">{{ l('retryLabel') }}</BButton></p
    >
    <p v-else-if="pending">{{ l('loading') }}</p>
    <template v-else>
      <p v-if="!rows.length">{{ l(filtered ? 'noEvents' : 'resultsWillAppearHere') }}</p>
      <div class="event headings" v-if="rows.length && !service" aria-hidden="true">
        <span v-for="k in columns" :key="k">{{ l(k) }}</span>
      </div>
      <article v-for="r in rows" :key="r.batch + r.outcome">
        <div class="event" :class="{ 'archive-event': r.service === 'archive' }">
          <small>{{ date(r.atTime) }}</small>
          <strong
            >{{ r.title || l('unavailable')
            }}<template v-if="r.count > 1"> · {{ l('batchCount', { n: r.count }) }}</template></strong
          >
          <div class="result">
            <span :class="{ success: !r.undone && ['added', 'alive', 'saved'].includes(r.outcome) }">
              {{ r.undone ? l('undone') : r.addedTags?.length ? l('addedLabels') : resultText(r) }}
            </span>
            <div v-if="!r.undone && r.addedTags?.length" class="labels">
              <span v-for="(value, i) in r.addedTags" :key="i" class="tag" :class="{ missing: !value }">{{
                value || l('deleted')
              }}</span>
            </div>
          </div>
          <span>{{ r.service === 'archive' && r.textOnly ? l('archiveRetryService') : label(r.service) }}</span>
          <small>{{ fees(r) }}</small>
          <div class="actions">
            <small v-if="r.queued">{{ l('archiveQueue') }}</small>
            <BButton
              v-else-if="r.retry"
              type="text"
              :disabled="busy || sending"
              :title="l('archiveRetryFree')"
              @click="retryEvent(r)"
              >{{ l('retry') }}</BButton
            >
            <BButton
              v-if="r.count > 1 || r.service === 'tags' || (r.service === 'archive' && r.outcome === 'saved')"
              type="text"
              :aria-expanded="current === r"
              @click="details(r)"
              >{{ current === r ? l('collapseDetails') : l('activityDetails') }}</BButton
            >
            <BButton
              v-if="!r.undone && r.service === 'tags' && r.outcome === 'added'"
              type="text"
              :disabled="busy"
              @click="undo(r.batch)"
              >{{ l('undo') }}</BButton
            >
          </div>
        </div>
        <template v-if="current === r">
          <div class="line" v-for="(item, i) in list" :key="i">
            <strong v-if="r.count > 1">{{ item.title || l('unavailable') }}</strong>
            <div
              class="labels"
              v-if="
                item.details?.added?.length && (r.undone || !r.addedTags?.length || item.details.added.some(hasParent))
              "
            >
              <small>{{ l(r.undone ? 'priorLabels' : r.addedTags?.length ? 'labelPath' : 'addedLabels') }}</small>
              <span v-for="id in item.details.added" :key="id" class="tag" :class="{ missing: !tag(id) || r.undone }">{{
                tag(id) || l('deleted')
              }}</span>
            </div>
            <div v-if="item.details?.origins?.length" class="labels">
              <small>{{ l('processingMethod') }}</small>
              <span>{{ item.details.origins.map(name).join('、') }}</span>
            </div>
            <span v-else-if="r.count === 1 && !item.details?.added?.length && !item.id">{{ l('unavailable') }}</span>
            <span v-else-if="r.count === 1 && !item.details?.added?.length && r.outcome !== 'saved'">{{
              resultText(r)
            }}</span>
            <small v-if="r.count > 1 && item.details?.usage?.billing === 'free'">{{ l('usageFree') }}</small>
            <small
              v-else-if="r.count > 1 && item.details?.usage?.billing === 'personal' && item.details.usage.cost != null"
              >{{ l('usagePaid', { n: item.details.usage.cost }) }}</small
            >
            <BButton
              v-if="item.id && r.service === 'archive' && r.outcome === 'saved'"
              type="text"
              @click="
                snapshot = item.id;
                reader = true;
              "
              >{{ l('readCopy') }}</BButton
            >
          </div>
          <BButton v-if="list.length && list.length % 100 === 0" type="text" @click="details(r, true)">{{
            l('more')
          }}</BButton>
        </template></article
      >
      <div class="pager"
        ><BButton v-if="cursors.length" @click="previous">{{ l('previous') }}</BButton>
        <BButton v-if="more" @click="next">{{ l('next') }}</BButton></div
      >
    </template>
  </div>

  <BookmarkSnapshotModal v-if="reader" v-model:visible="reader" :bookmark-id="snapshot" />
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, ref, watch, onBeforeUnmount } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import {
    membershipService as api,
    type Service,
    type Settings,
    type ServiceEvent,
    type EventDetail,
  } from '@/api/memberServices';
  import { parseServerTime } from '@/utils/publicResourceTime';
  import { useArchiveUi } from './archiveUi';
  import { useServiceText } from './serviceUi';
  const BookmarkSnapshotModal = defineAsyncComponent(
    () => import('@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue'),
  );
  const { l, label, confirm } = useServiceText();
  const columns = ['runTime', 'runTarget', 'runResult', 'runService', 'runBilling'] as const;
  const props = defineProps<{ service?: Service; visible?: boolean }>();
  const emit = defineEmits<{ changed: [] }>();
  const empty = () => ({ service: '', days: '', search: '', result: '' });
  const filters = defineModel<ReturnType<typeof empty>>('filters', {
    default: () => ({ service: '', search: '', days: '', result: '' }),
  });
  const filtered = computed(() => Object.values(filters.value).some(Boolean));
  function clear() {
    filters.value = empty();
  }
  const services = computed(() => [
    { value: '', label: l('anyService') },
    ...(['health', 'archive', 'tags'] as const).map((value) => ({ value, label: label(value) })),
  ]);
  const days = computed(() => [
    { value: '', label: l('anyTime') },
    { value: '7', label: l('lastWeek') },
    { value: '30', label: l('lastMonth') },
  ]);
  const results = computed(() => [
    { value: '', label: l('anyResult') },
    { value: 'success', label: l('eventSuccess') },
    { value: 'issues', label: l('eventIssues') },
    { value: 'undone', label: l('undone') },
  ]);
  const cursors = ref<string[]>([]);
  const pending = ref(false),
    failed = ref(false),
    busy = ref(false),
    more = ref(false),
    reader = ref(false),
    snapshot = ref('');
  const rows = ref<ServiceEvent[]>([]),
    list = ref<EventDetail[]>([]),
    current = ref<ServiceEvent>(),
    settings = ref<Settings>();
  let seq = 0;
  let refreshing = false;
  const date = (s: string) => parseServerTime(s).toLocaleString();
  const tags = computed(() => new Map(settings.value?.tags.map((t) => [t.id, t])));
  const tag = (id: string) => tags.value.get(id)?.path;
  const hasParent = (id: string) => tag(id) !== tags.value.get(id)?.name;
  const name = (id: string) =>
    id === 'smart' ? l('smartRecognition') : settings.value?.rules.find((r) => r.id === id)?.name || l('deletedRule');
  const { reason, sending, retry } = useArchiveUi();
  async function retryEvent(row: ServiceEvent) {
    if (!row.retry || !(await retry([row.retry]))) return;
    emit('changed');
    if (!pending.value) await load(true);
  }
  function fees(r: ServiceEvent) {
    if (r.service === 'archive' && r.outcome === 'saved') return l('archiveTextFree');
    if (r.service !== 'tags') return l('noModel');
    if (Number(r.freeUses) > 0) return l('runFree', { n: Number(r.freeUses) });
    if (r.paidUses != null) return l('runCredits', { n: Number(r.paidUses) });
    return '—';
  }
  function resultText(r: ServiceEvent) {
    if (r.service === 'archive' && r.outcome !== 'saved') return reason(r.outcome);
    const results: Record<string, string> = {
      added: l('tagged'),
      skipped: l('skipped'),
      limit: l('dailyLimit'),
      unreadable: l('pageUnavailable'),
      failed: l('recognitionFailed'),
      interrupted: l('interrupted'),
      saved: l('savedLabel'),
      alive: l('reachable'),
      unknown: l('unknown'),
      suspect: l('suspect'),
    };
    return results[r.outcome] || l('notSaved');
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  function previous() {
    cursors.value.pop();
    void load();
  }
  function next() {
    const cursor = rows.value.at(-1)?.cursorId;
    if (cursor) {
      cursors.value.push(cursor);
      void load();
    }
  }
  watch(
    [() => ({ ...filters.value }), () => props.service],
    ([f], prior) => {
      ++seq;
      clearTimeout(timer);
      cursors.value = [];
      current.value = undefined;
      pending.value = true;
      if (prior?.[0] && prior[0].search !== f.search) timer = setTimeout(load, 260);
      else void load();
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    seq++;
    clearTimeout(timer);
  });
  watch(
    () => props.visible,
    (visible) => {
      if (visible && !pending.value && !busy.value) void load(true);
    },
  );
  // 仅在当前页存在重试中的书签时更新回执，展开详情时保留阅读位置。
  watch(
    () => props.visible && !current.value && rows.value.some((row) => row.queued),
    (queued, _, cleanup) => {
      if (!queued) return;
      const poll = setInterval(() => {
        if (!document.hidden && !pending.value && !busy.value && !sending.value && !failed.value && !refreshing)
          void load(true);
      }, 10000);
      cleanup(() => clearInterval(poll));
    },
  );
  async function load(silent = false) {
    refreshing = true;
    const n = ++seq;
    pending.value = !silent;
    failed.value = false;
    if (!silent) current.value = undefined;
    try {
      const data = await api<ServiceEvent[]>('events', {
        ...filters.value,
        service: props.service || filters.value.service,
        cursor: cursors.value.at(-1),
        paginate: true,
      });
      if (n === seq) {
        rows.value = data.slice(0, 30);
        more.value = data.length > 30;
        const expanded = current.value;
        if (expanded)
          current.value = rows.value.find(
            (row) =>
              row.batch === expanded.batch &&
              row.outcome === expanded.outcome &&
              row.count === expanded.count &&
              row.undone === expanded.undone,
          );
      }
    } catch {
      if (n === seq) failed.value = true;
    } finally {
      refreshing = false;
      if (n === seq) pending.value = false;
    }
  }
  async function details(r: ServiceEvent, more = false) {
    if (current.value === r && !more) {
      ++seq;
      current.value = undefined;
      return;
    }
    const n = ++seq;
    try {
      const [data, state] = await Promise.all([
        api<EventDetail[]>('details', { batch: r.batch, outcome: r.outcome, offset: more ? list.value.length : 0 }),
        r.service === 'tags' ? api<Settings>('read') : undefined,
      ]);
      if (seq !== n) return;
      settings.value = state;
      list.value = more ? list.value.concat(data) : data;
      current.value = r;
    } catch {
      message.error(l('couldNotLoad'));
    }
  }
  function undo(batch: string) {
    const n = seq;
    confirm(l('undoAutomaticTags'), l('onlyUntouchedAdditionsFromThisBatchAre'), l('undoLabel'), async () => {
      if (n !== seq) return;
      busy.value = true;
      try {
        const data = await api<{ removed: number; skipped: number }>('undo', { batch });
        message.success(l('undoResult', { removed: data.removed, skipped: data.skipped }));
        emit('changed');
        await load();
      } catch {
        message.error(l('refreshAndRetry'));
      } finally {
        busy.value = false;
      }
    });
  }
</script>
<style scoped>
  .spread,
  .controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }
  h2 {
    margin: 0;
    font-size: var(--ui-font-18, 18px);
  }
  .controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr) repeat(3, minmax(0, 17%));
    margin-block: var(--ui-space-16, 16px);
  }
  .controls > * {
    min-width: 0;
    width: 100%;
  }
  @media (max-width: 900px) {
    .controls {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--ui-space-8, 8px);
    }
  }
  .event {
    display: grid;
    grid-template-columns: 1.3fr 1.55fr 1.65fr 1fr 0.9fr calc(var(--ui-font-14, 14px) * 8);
    align-items: center;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-14, 14px);
    overflow-wrap: anywhere;
  }
  .success {
    color: var(--success-color);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .headings {
    background: var(--surface-panel-bg);
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
    padding-block: var(--ui-space-10, 10px);
  }
  .events {
    container-type: inline-size;
  }
  @container (max-width:820px) {
    .event {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .event.headings {
      display: none;
    }
    .event .result {
      grid-column: 1/-1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }
    .event strong {
      grid-column: 1/-1;
      grid-row: 1;
    }
    .archive-event .actions {
      grid-area: 4/2;
      justify-self: end;
    }
    .event.archive-event small:first-child {
      grid-column: 1;
    }
    .event small:first-child {
      grid-row: 4;
      grid-column: 1/-1;
    }
  }
  @media (max-width: 900px) {
    .event {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .event.headings {
      display: none;
    }
    .event .result {
      grid-column: 1/-1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }
    .event strong {
      grid-column: 1/-1;
      grid-row: 1;
    }
    .archive-event .actions {
      grid-area: 4/2;
      justify-self: end;
    }
    .event.archive-event small:first-child {
      grid-column: 1;
    }
    .event small:first-child {
      grid-row: 4;
      grid-column: 1/-1;
    }
  }
  .pager,
  .line {
    display: flex;
    gap: var(--ui-space-8, 8px);
    align-items: center;
    flex-wrap: wrap;
  }

  .events article {
    padding: var(--ui-space-12, 12px) 0;
    border-bottom: 1px solid var(--workspace-border);
  }
  .events small {
    display: block;
    color: var(--sub-text-color);
    font-size: var(--ui-font-12, 12px);
  }
  .result {
    display: grid;
    gap: var(--ui-space-4, 4px);
    justify-items: start;
  }
  .labels {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    flex-wrap: wrap;
    min-width: 0;
  }
  .tag {
    max-width: 100%;
    box-sizing: border-box;
    font-weight: 600;
    font-size: var(--ui-font-13, 13px);
    padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    border-radius: var(--ui-space-6, 6px);
    color: var(--workspace-purple-text);
    background: color-mix(in srgb, var(--primary-color) 10%, var(--workspace-content));
  }
  .tag.missing {
    color: var(--sub-text-color);
    background: var(--surface-panel-bg);
  }
  .line {
    background: var(--surface-panel-bg);
    border-radius: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-8, 8px);
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    gap: var(--ui-space-12, 12px) var(--ui-space-24, 24px);
    font-size: var(--ui-font-14, 14px);
    overflow-wrap: anywhere;
  }
  .pager:empty {
    display: none;
  }
  .pager {
    justify-content: end;
    margin-top: var(--ui-space-12, 12px);
  }
</style>
