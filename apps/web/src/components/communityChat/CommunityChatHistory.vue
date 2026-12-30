<template>
  <aside
    class="chat-history"
    :class="{ 'chat-history--mobile': mobile }"
    :aria-label="t('communityChat.history.title')"
    @keydown.esc="closeOnEscape"
  >
    <header v-if="!mobile" class="chat-history__header">
      <div>
        <h2>{{ t('communityChat.history.title') }}</h2>
        <p v-if="conversationName" class="chat-history__scope">{{ conversationName }}</p>
      </div>
      <BButton type="text" icon-only :aria-label="t('common.close')" @click="$emit('close')">
        <SvgIcon :src="icon.common.close" size="16" aria-hidden="true" />
      </BButton>
    </header>

    <div class="chat-history__search" role="search" :aria-label="t('communityChat.history.title')">
      <p v-if="mobile && conversationName" class="chat-history__scope">{{ conversationName }}</p>
      <label class="chat-history__label" :for="inputId">{{ keywordLabel }}</label>
      <BInput
        :id="inputId"
        ref="input"
        v-model:value="query"
        :placeholder="keywordLabel"
        :maxlength="80"
        clearable
        @compositionstart="composing = true"
        @compositionend="finishComposition"
      >
        <template #prefix><SvgIcon :src="icon.navigation.search" size="16" aria-hidden="true" /></template>
      </BInput>

      <BTabs
        class="chat-history__tabs"
        :active-tab="kind"
        :options="kindOptions"
        :aria-label="t('communityChat.history.contentType')"
        @change="selectKind"
      />

      <div v-if="active" class="chat-history__filters">
        <BSelect
          variant="compact"
          :highlighted="!!sender"
          v-model:value="sender"
          class="chat-history__sender"
          :options="senderOptions"
          :placeholder="t('communityChat.history.sender')"
          :aria-label="t('communityChat.history.sender')"
          :show-search="!peerPublicId"
          :search-in-dropdown="!peerPublicId"
          :search-placeholder="t('communityChat.history.senderKeyword')"
          :filter-option="keepSenderOption"
          :loading="senderLoading"
          :maxlength="80"
          dropdown-width="content"
          @search="senderQuery = $event"
          @open-change="setSenderPickerOpen"
          @change="rememberSender"
        >
          <template #prefix><SvgIcon :src="icon.navigation.user" size="15" /></template>
          <template v-if="!peerPublicId" #dropdown-footer>
            <div v-if="senderFailed" class="chat-history__sender-feedback" role="status">
              {{ t('communityChat.history.senderFailed') }}
              <BButton type="text" size="small" @click="senderRetry++">{{ t('communityChat.retryMessages') }}</BButton>
            </div>
            <div
              v-else-if="senderLoaded && !senderList.length && senderQuery"
              class="chat-history__sender-feedback"
              role="status"
            >
              {{ t('communityChat.history.noSenders') }}
            </div>
          </template>
        </BSelect>

        <BSelect
          variant="compact"
          :highlighted="!!period"
          v-model:value="period"
          :options="periodOptions"
          :placeholder="t('communityChat.history.time')"
          :aria-label="t('communityChat.history.time')"
          dropdown-width="content"
          @change="changePeriod"
        >
          <template #prefix><SvgIcon :src="icon.common.calendar" size="15" /></template>
        </BSelect>
      </div>

      <BDateTimePicker
        filter-panel
        v-if="period === 'custom'"
        v-model:open="datePickerOpen"
        v-model:value="startDate"
        v-model:end-value="endDate"
        class="chat-history__dates"
        mode="range"
        :show-time="false"
        start-range-empty
        :placeholder="t('communityChat.history.chooseDates')"
      />
    </div>

    <div class="chat-history__results-header">
      <span>{{ t(hasFilters ? 'communityChat.history.results' : 'communityChat.history.recent') }}</span>
      <BButton v-if="hasFilters" type="text" size="small" @click="clearFilters">{{
        t('communityChat.history.clearFilters')
      }}</BButton>
    </div>
    <div ref="results" v-auto-scrollbar class="chat-history__results" :aria-busy="loading || waiting">
      <p v-if="!criteria" class="chat-history__state" role="status">{{ t('communityChat.history.chooseDates') }}</p>
      <p
        v-else-if="loaded && !items.length && !nextBefore && !loading && !failed"
        class="chat-history__state"
        role="status"
      >
        {{ t('communityChat.history.empty') }}
      </p>
      <CommunityChatHistoryResults :items="items" :kind="kind" :selected-id="selectedId" @locate="select" />
      <div v-if="loading" class="chat-history__state"><BLoading inline loading :title="t('common.loading')" /></div>
      <div v-else-if="failed" class="chat-history__state" role="status">
        {{ t('communityChat.history.failed') }}
        <BButton size="small" @click="load(nextBefore)">{{ t('communityChat.retryMessages') }}</BButton>
      </div>
      <div v-else-if="nextBefore" ref="sentinel" class="chat-history__state">
        <BButton type="text" size="small" @click="load(nextBefore)">{{ t('communityChat.history.loadMore') }}</BButton>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, useId, watch, watchEffect } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    searchCommunityChatHistorySenders,
    searchCommunityChatMessages,
    type CommunityChatHistoryKind,
    type CommunityChatMentionItem,
    type CommunityChatSearchInput,
    type CommunityChatSearchPage,
    type CommunityChatSearchResult,
  } from '@/api/communityChatApi';
  import { searchDirectMessages } from '@/api/communityDirectApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDateTimePicker from '@/components/base/BasicComponents/BDateTimePicker.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { shouldIgnoreBackgroundEscape } from '@/utils/topLayerEscape';
  import CommunityChatHistoryResults from './CommunityChatHistoryResults.vue';

  const SEARCH_DEBOUNCE_MS = 500;
  const HISTORY_KINDS = ['all', 'image', 'file', 'link'] as const;
  const PERIODS = ['', 'today', 'week', 'month', 'custom'] as const;
  type Period = (typeof PERIODS)[number];

  const props = defineProps<{
    scope: string;
    roomSlug?: string;
    peerPublicId?: string;
    active: boolean;
    visibilityRevision: number;
    conversationName?: string;
    canFilterSelf?: boolean;
    mobile?: boolean;
  }>();
  const emit = defineEmits<{
    close: [];
    locate: [publicId: string];
  }>();
  const { t } = useI18n();
  const inputId = useId();
  const input = ref<InstanceType<typeof BInput>>();
  defineExpose({ focusSearch: () => input.value?.focus() });
  const results = ref<HTMLElement>();
  const sentinel = ref<HTMLElement>();
  const query = ref('');
  const keyword = computed(() => query.value.trim());
  const kind = ref<CommunityChatHistoryKind>('all');
  const sender = ref('');
  const period = ref<Period>('');
  let previousPeriod: Period = '';
  const startDate = ref('');
  const endDate = ref('');
  const datePickerOpen = ref(false);
  const composing = ref(false);

  const senderPickerOpen = ref(false);
  const senderQuery = ref('');
  const senderList = ref<CommunityChatMentionItem[]>([]);
  const rememberedSender = ref<CommunityChatMentionItem>();
  const senderFailed = ref(false);
  const senderLoaded = ref(false);
  const senderLoading = ref(false);
  const senderRetry = ref(0);

  const kindOptions = computed(() =>
    HISTORY_KINDS.map((key) => ({ key, label: t('communityChat.history.kind.' + key) })),
  );
  const periodOptions = computed(() =>
    PERIODS.map((value) => ({ value, label: t('communityChat.history.periods.' + (value || 'any')) })),
  );
  const keywordLabel = computed(() =>
    t('communityChat.history.' + (kind.value === 'all' ? 'keyword' : kind.value + 'Keyword')),
  );
  const senderOptions = computed(() => {
    const option = (value: string, label: string) => ({ value, label: t('communityChat.history.' + label) });
    const fixed = [option('', 'allSenders')];
    if (props.canFilterSelf || props.peerPublicId) fixed.push(option('self', 'self'));
    if (props.peerPublicId) return [...fixed, option('peer', 'peer')];

    const senders = senderList.value.slice();
    const remembered = rememberedSender.value;
    if (remembered && !senders.some((item) => item.userPublicId === remembered.userPublicId)) senders.push(remembered);
    return [
      ...fixed,
      ...senders.map((item) => ({
        value: item.userPublicId,
        label: (item.displayName || t('communityChat.memberFallback')) + ' · ' + item.communityId,
      })),
    ];
  });

  function keepSenderOption(_: string, option: { value: unknown }) {
    return (
      option.value === '' ||
      option.value === 'self' ||
      senderList.value.some((item) => item.userPublicId === option.value)
    );
  }

  function rememberSender(value: string) {
    rememberedSender.value =
      senderList.value.find((item) => item.userPublicId === value) ||
      (rememberedSender.value?.userPublicId === value ? rememberedSender.value : undefined);
  }

  function setSenderPickerOpen(open: boolean) {
    senderPickerOpen.value = open;
    if (!open) senderQuery.value = '';
  }

  watch(
    [senderPickerOpen, senderQuery, () => props.scope, () => props.active, () => props.visibilityRevision, senderRetry],
    ([open, value, scope, active], previous, onCleanup) => {
      if (!open || !active || !scope || !props.roomSlug || props.peerPublicId) return;
      const controller = new AbortController();
      senderList.value = [];
      senderFailed.value = false;
      senderLoaded.value = false;
      senderLoading.value = true;
      const room = props.roomSlug;
      const keyword = value.trim().replace(/^@/, '');
      const timer = window.setTimeout(
        async () => {
          try {
            const response = await searchCommunityChatHistorySenders(room, keyword, {
              signal: controller.signal,
              activity: 'background',
            });
            if (!controller.signal.aborted) {
              senderList.value = response.data.items;
              senderLoaded.value = true;
            }
          } catch {
            if (!controller.signal.aborted) senderFailed.value = true;
          } finally {
            if (!controller.signal.aborted) senderLoading.value = false;
          }
        },
        previous?.[0] && previous[1] !== value ? SEARCH_DEBOUNCE_MS : 0,
      );
      onCleanup(() => {
        window.clearTimeout(timer);
        controller.abort();
        senderLoading.value = false;
      });
    },
  );

  function localDay(value: string, offset = 0) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day + offset).toISOString();
  }

  const criteria = computed<CommunityChatSearchInput | null>(() => {
    let dates: { startAt?: string; endBefore?: string } = {};
    if (period.value === 'custom') {
      if (!startDate.value || !endDate.value) return null;
      dates = { startAt: localDay(startDate.value), endBefore: localDay(endDate.value, 1) };
    } else if (period.value) {
      const days = { today: 1, week: 7, month: 30 }[period.value];
      const now = new Date();
      const midnight = (offset: number) =>
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).toISOString();
      dates = { startAt: midnight(1 - days), endBefore: midnight(1) };
    }
    return { query: keyword.value, kind: kind.value, ...(sender.value ? { sender: sender.value } : {}), ...dates };
  });
  const hasFilters = computed(() =>
    Boolean(query.value.trim() || sender.value || period.value || kind.value !== 'all'),
  );

  const items = ref<CommunityChatSearchResult[]>([]);
  const nextBefore = ref<string | null>(null);
  const selectedId = ref('');
  const loading = ref(false);
  const waiting = ref(false);
  const loaded = ref(false);
  const failed = ref(false);
  let request: AbortController | null = null;
  let requestedKeyword = '';

  function stopRequest() {
    request?.abort();
    request = null;
    loading.value = false;
  }

  function resetResults() {
    stopRequest();
    loaded.value = false;
    failed.value = false;
    items.value = [];
    nextBefore.value = null;
    selectedId.value = '';
    if (results.value) results.value.scrollTop = 0;
  }

  async function load(before: string | null = null) {
    const input = criteria.value;
    const conversation = props.peerPublicId || props.roomSlug;
    if (!props.active || !props.scope || !conversation || !input || composing.value || loading.value || waiting.value)
      return;
    const controller = new AbortController();
    request = controller;
    requestedKeyword = input.query;
    loading.value = true;
    failed.value = false;
    try {
      const search = props.peerPublicId ? searchDirectMessages : searchCommunityChatMessages;
      const response = await search(
        conversation,
        { ...input, ...(before ? { before } : {}) },
        {
          signal: controller.signal,
          activity: before ? 'incremental' : 'foreground',
        },
      );
      if (request !== controller) return;
      const page = response.data as CommunityChatSearchPage;
      items.value = before ? [...items.value, ...page.items] : page.items;
      nextBefore.value = page.nextBefore;
      loaded.value = true;
    } catch {
      if (request === controller) failed.value = true;
    } finally {
      if (request === controller) {
        request = null;
        loading.value = false;
      }
    }
  }

  function finishComposition(event: CompositionEvent) {
    query.value = (event.target as HTMLInputElement).value;
    composing.value = false;
  }

  function selectKind(value: string) {
    const tab = HISTORY_KINDS.find((item) => item === value);
    if (tab) kind.value = tab;
  }

  function changePeriod(value: Period) {
    if (value !== 'custom') {
      previousPeriod = value;
      return;
    }
    void nextTick(() => {
      if (props.active && period.value === 'custom') datePickerOpen.value = true;
    });
  }

  watch(datePickerOpen, (open) => {
    if (!open && period.value === 'custom') {
      if (startDate.value && endDate.value) previousPeriod = '';
      else period.value = previousPeriod;
    }
  });

  function select(publicId: string) {
    selectedId.value = publicId;
    emit('locate', publicId);
  }

  function clearFilters() {
    kind.value = 'all';
    query.value = '';
    sender.value = '';
    rememberedSender.value = undefined;
    period.value = '';
    previousPeriod = '';
    startDate.value = '';
    endDate.value = '';
    datePickerOpen.value = false;
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (props.mobile || shouldIgnoreBackgroundEscape(event)) return;
    event.preventDefault();
    event.stopPropagation();
    emit('close');
  }

  watch(
    () => props.scope,
    () => {
      clearFilters();
      composing.value = false;
      senderList.value = [];
      senderQuery.value = '';
      requestedKeyword = '';
      resetResults();
    },
    { flush: 'sync' },
  );

  watch(
    [criteria, () => props.active, () => props.scope, () => props.visibilityRevision, composing],
    ([input, active, scope, revision, isComposing], previous, onCleanup) => {
      const [priorInput, wasActive, priorScope, priorRevision] = previous || [];
      if ((active && !wasActive) || input !== priorInput || scope !== priorScope || revision !== priorRevision)
        resetResults();
      if (!active || isComposing) {
        stopRequest();
        if (!active) {
          datePickerOpen.value = false;
          setSenderPickerOpen(false);
        }
        return;
      }
      if (!input || !scope || loaded.value || failed.value) return;
      if (input.query && input.query !== requestedKeyword) {
        waiting.value = true;
        const timer = window.setTimeout(() => {
          waiting.value = false;
          void load();
        }, SEARCH_DEBOUNCE_MS);
        onCleanup(() => {
          window.clearTimeout(timer);
          waiting.value = false;
        });
      } else {
        void load();
      }
    },
    { immediate: true },
  );

  watchEffect((onCleanup) => {
    const cursor = nextBefore.value;
    if (
      !props.active ||
      !cursor ||
      composing.value ||
      loading.value ||
      waiting.value ||
      failed.value ||
      !results.value ||
      !sentinel.value ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (nextBefore.value === cursor && entries.some((entry) => entry.isIntersecting)) void load(cursor);
      },
      { root: results.value },
    );
    observer.observe(sentinel.value);
    onCleanup(() => observer.disconnect());
  });

  onBeforeUnmount(stopRequest);
</script>

<style scoped>
  .chat-history {
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-inline-start: 1px solid var(--workspace-divider);
    overflow: hidden;
  }

  .chat-history--mobile {
    height: 100%;
    border: none;
  }

  .chat-history__header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    min-height: var(--chat-header-height, var(--ui-layout-58, 58px));
    box-sizing: border-box;
    padding-inline: var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--workspace-divider);
  }

  .chat-history__header > div {
    min-width: 0;
  }

  .chat-history__header h2 {
    margin: 0;
    font-size: var(--ui-font-16, 16px);
  }

  .chat-history__scope {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chat-history__header .b_btn {
    padding: 0;
    width: var(--ui-control-32, 32px);
    min-height: var(--ui-control-32, 32px);
    flex-shrink: 0;
  }

  .chat-history__search {
    display: grid;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--workspace-divider);
  }

  .chat-history__label {
    position: absolute;
    clip-path: inset(50%);
    overflow: hidden;
    white-space: nowrap;
  }

  .chat-history__tabs {
    justify-content: space-between;
    min-width: 0;
  }

  .chat-history__tabs :deep(.tab) {
    justify-content: center;
    flex: 1;
    min-width: 0;
    padding-inline: var(--ui-space-4, 4px);
  }

  .chat-history__filters {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: var(--ui-space-8, 8px);
  }

  .chat-history__filters :deep(.b-select) {
    min-width: 0;
    width: 100%;
  }

  .chat-history__sender-feedback {
    color: var(--desc-color);
    padding: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    font-size: var(--ui-font-12, 12px);
  }

  .chat-history__results {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding: 0 var(--ui-space-14, 14px) var(--ui-space-12, 12px);
  }

  .chat-history__results-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-6, 6px);
    min-height: var(--ui-control-34, 34px);
    padding-inline: var(--ui-space-14, 14px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .chat-history__state {
    margin: var(--ui-space-14, 14px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .chat-history--mobile :deep(.select-trigger),
  .chat-history--mobile .chat-history__tabs :deep(.tab),
  .chat-history--mobile :deep(.b-datetime-trigger),
  .chat-history--mobile .chat-history__results-header .b_btn {
    min-height: var(--ui-control-44, 44px);
  }
</style>
