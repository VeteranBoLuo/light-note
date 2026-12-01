<template>
  <aside class="chat-history" :aria-label="t('communityChat.history.title')" @keydown.esc="closeOnEscape">
    <header class="chat-history__header">
      <h2>{{ t('communityChat.history.title') }}</h2>
      <BButton type="text" icon-only :aria-label="t('common.close')" @click="$emit('close')">
        <SvgIcon :src="icon.common.close" size="16" aria-hidden="true" />
      </BButton>
    </header>
    <div class="chat-history__search" role="search" :aria-label="t('communityChat.history.title')">
      <label class="chat-history__label" :for="inputId">{{ t('communityChat.history.keyword') }}</label>
      <BInput
        :id="inputId"
        ref="input"
        v-model:value="query"
        :placeholder="t('communityChat.history.keyword')"
        :maxlength="80"
        clearable
        @compositionstart="composing = true"
        @compositionend="finishComposition"
      >
        <template #prefix><SvgIcon :src="icon.navigation.search" size="16" aria-hidden="true" /></template>
      </BInput>
    </div>

    <div ref="results" v-auto-scrollbar class="chat-history__results" :aria-busy="loading">
      <p v-if="!keyword" class="chat-history__state">{{ t('communityChat.history.prompt') }}</p>
      <p v-else-if="loaded && !items.length && !loading && !failed" class="chat-history__state" role="status">
        {{ t('communityChat.history.empty') }}
      </p>
      <ul v-if="items.length" class="chat-history__list">
        <li v-for="item in items" :key="item.publicId">
          <BButton
            class="chat-history__result"
            :class="{ 'is-current': selectedId === item.publicId }"
            :aria-current="selectedId === item.publicId ? 'true' : undefined"
            @click="select(item.publicId)"
          >
            <span class="chat-history__copy">
              <span class="chat-history__meta">
                <strong>{{ item.authorName || t('communityChat.memberFallback') }}</strong>
                <time :datetime="item.createdAt">{{ formatTime(item.createdAt) }}</time>
              </span>
              <span class="chat-history__snippet"
                >{{ item.snippet.before }}<mark>{{ item.snippet.match }}</mark
                >{{ item.snippet.after }}</span
              >
            </span>
            <SvgIcon class="chat-history__result-arrow" :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
          </BButton>
        </li>
      </ul>
      <div v-if="loading" class="chat-history__state"><BLoading inline loading :title="t('common.loading')" /></div>
      <div v-else-if="failed" class="chat-history__state" role="status">
        {{ t('communityChat.history.failed') }}
        <BButton size="small" @click="load(items.length ? nextBefore : null)">{{
          t('communityChat.retryMessages')
        }}</BButton>
      </div>
      <div v-if="nextBefore && !failed" ref="sentinel" aria-hidden="true"></div>
    </div>
  </aside>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, useId, watch, watchEffect } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    searchCommunityChatMessages,
    type CommunityChatSearchPage,
    type CommunityChatSearchResult,
  } from '@/api/communityChatApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const SEARCH_DEBOUNCE_MS = 500;

  const props = defineProps<{
    scope: string;
    roomSlug: string;
    active: boolean;
    visibilityRevision: number;
  }>();
  const emit = defineEmits<{ close: []; locate: [publicId: string] }>();
  const { t, locale } = useI18n();
  const inputId = useId();
  const input = ref<InstanceType<typeof BInput>>();
  defineExpose({ focusSearch: () => input.value?.focus() });
  const results = ref<HTMLElement>();
  const sentinel = ref<HTMLElement>();
  const query = ref('');
  const keyword = computed(() => query.value.trim());
  const requestedKeyword = ref('');
  const composing = ref(false);
  const items = ref<CommunityChatSearchResult[]>([]);
  const nextBefore = ref<string | null>(null);
  const selectedId = ref('');
  const loading = ref(false);
  const loaded = ref(false);
  const failed = ref(false);
  let request: AbortController | null = null;
  const formatter = computed(
    () =>
      new Intl.DateTimeFormat(locale.value, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
  );

  function formatTime(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : formatter.value.format(date);
  }

  function resetResults() {
    request?.abort();
    request = null;
    loading.value = false;
    loaded.value = false;
    failed.value = false;
    items.value = [];
    nextBefore.value = null;
    selectedId.value = '';
  }

  async function load(before: string | null = null) {
    const searchKeyword = requestedKeyword.value;
    if (
      !props.active || !props.scope || !searchKeyword || searchKeyword !== keyword.value || composing.value || loading.value
    ) return;
    const controller = new AbortController();
    request = controller;
    loading.value = true;
    failed.value = false;
    try {
      const response = await searchCommunityChatMessages(
        props.roomSlug,
        {
          query: searchKeyword,
          ...(before ? { before } : {}),
        },
        { signal: controller.signal, activity: before ? 'incremental' : 'foreground' },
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

  function select(publicId: string) {
    selectedId.value = publicId;
    emit('locate', publicId);
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    emit('close');
  }

  watch(
    () => props.scope,
    () => {
      resetResults();
      query.value = '';
      requestedKeyword.value = '';
      composing.value = false;
    },
    { flush: 'sync' },
  );

  watch(
    () => props.visibilityRevision,
    () => {
      resetResults();
      if (props.active) void load();
    },
  );

  watch(
    [query, () => props.active, composing],
    ([value, active, isComposing], [previousQuery], onCleanup) => {
      const searchKeyword = value.trim();
      if (searchKeyword !== previousQuery.trim()) {
        requestedKeyword.value = '';
        resetResults();
        if (results.value) results.value.scrollTop = 0;
      }
      if (!active || !props.scope || !searchKeyword || isComposing) return;
      if (searchKeyword === requestedKeyword.value) {
        if (!loaded.value && !failed.value) void load();
        return;
      }
      const timer = window.setTimeout(() => {
        requestedKeyword.value = searchKeyword;
        void load();
      }, SEARCH_DEBOUNCE_MS);
      onCleanup(() => window.clearTimeout(timer));
    },
  );

  watchEffect((onCleanup) => {
    const cursor = nextBefore.value;
    if (!props.active || !cursor || composing.value || loading.value || failed.value || !results.value || !sentinel.value)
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

  onBeforeUnmount(() => request?.abort());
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

  .chat-history__header h2 {
    margin: 0;
    font-size: var(--ui-font-16, 16px);
  }

  .chat-history__header .b_btn {
    padding: 0;
    width: var(--ui-control-32, 32px);
    min-height: var(--ui-control-32, 32px);
    flex-shrink: 0;
  }

  .chat-history__search {
    padding: var(--ui-space-14, 14px) var(--ui-space-14, 14px) var(--ui-space-10, 10px);
  }

  .chat-history__label {
    position: absolute;
    clip-path: inset(50%);
    overflow: hidden;
    white-space: nowrap;
  }

  .chat-history__results {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-inline: var(--ui-space-14, 14px);
  }

  .chat-history__state {
    margin: var(--ui-space-18, 18px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .chat-history__list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .chat-history__list li {
    padding-block: var(--ui-space-4, 4px);
    border-bottom: 1px solid var(--workspace-divider);
  }

  .chat-history__result.b_btn {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    width: 100%;
    height: auto;
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    gap: var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--text-color);
    text-align: start;
    white-space: normal;
  }

  .chat-history__result.b_btn:hover,
  .chat-history__result.b_btn:focus-visible {
    background: var(--workspace-hover);
  }

  .chat-history__result.b_btn.is-current {
    border-color: var(--primary-color);
    background: var(--workspace-purple-selected);
  }

  .chat-history__result-arrow {
    transform: rotate(-90deg);
  }

  .chat-history__copy {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-4, 4px);
  }

  .chat-history__meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    align-items: baseline;
    overflow-wrap: anywhere;
  }

  .chat-history__meta time {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .chat-history__snippet {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
    line-height: 1.5;
  }

  .chat-history__snippet mark {
    color: var(--workspace-purple-text);
    background: transparent;
    font-weight: 700;
  }

  @media (max-width: 767px) {
    .chat-history__header,
    .chat-history__search,
    .chat-history__results {
      padding-inline: var(--ui-space-8, 8px);
    }

    .chat-history__header h2 {
      font-size: var(--ui-font-14, 14px);
    }

    .chat-history__header .b_btn {
      width: var(--ui-control-40, 40px);
      min-height: var(--ui-control-40, 40px);
    }
  }
</style>
