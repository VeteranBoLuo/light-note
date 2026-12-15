<template>
  <section class="extension-batch">
    <template v-if="showResult">
      <div class="ln-extension-view batch-body">
        <div class="ln-extension-result__summary" role="status">
          <span class="ln-extension-result__mark" :class="{ 'is-warning': !savedCount }">
            <SvgIcon :src="savedCount ? icon.organize.check : icon.message.warning" size="19" aria-hidden="true" />
          </span>
          <div>
            <h1 ref="resultHeading" tabindex="-1">
              {{
                savedCount
                  ? t('browserExtension.batch.saved', { count: savedCount })
                  : t('browserExtension.batch.notSaved')
              }}
            </h1>
            <p v-if="savedCount">{{ resultSummary }}</p>
          </div>
        </div>

        <p v-if="statusText" class="extension-batch__note" role="status">{{ statusText }}</p>
        <div class="ln-extension-result__actions">
          <template v-if="saving">
            <BButton :disabled="stopRequested" @click="stopRequested = true">{{
              t('browserExtension.batch.stop')
            }}</BButton>
          </template>
          <template v-else-if="unsaved.length">
            <BButton type="primary" :disabled="cooldown > 0" @click="saveItems(unsaved)">
              {{ t('browserExtension.batch.resume') }}
            </BButton>
            <BButton type="text" @click="confirmRestart">{{ t('browserExtension.batch.reselect') }}</BButton>
          </template>
          <BButton v-else type="primary" @click="emit('continue')">{{
            t('browserExtension.success.continue')
          }}</BButton>
          <a
            v-if="savedCount && !saving"
            class="ln-link"
            :href="EXTENSION_INBOX_URL"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ t('browserExtension.batch.openInbox') }}
            <SvgIcon :src="icon.noteTree.openPage" size="15" aria-hidden="true" />
          </a>
        </div>

        <div v-if="unsaved.length" class="extension-batch__failures">
          <h2>
            <SvgIcon :src="icon.message.warning" size="15" aria-hidden="true" />
            {{ t('browserExtension.batch.unsaved', { count: unsaved.length }) }}
          </h2>
          <div v-for="item in unsaved" :key="item.tab.tabId" class="extension-batch__failure">
            <span class="extension-batch__copy">
              <strong :title="item.tab.title">{{ item.tab.title }}</strong>
              <small>{{ item.error || t('browserExtension.batch.notSubmitted') }}</small>
            </span>
            <BButton
              type="text"
              :aria-label="t('browserExtension.batch.retryItem', { title: item.tab.title })"
              :disabled="saving || cooldown > 0"
              :loading="savingTabId === item.tab.tabId"
              @click="saveItems([item])"
            >
              {{ t('browserExtension.batch.retry') }}
            </BButton>
          </div>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="ln-extension-view batch-body">
        <div class="extension-batch__heading">
          <p v-if="loadState === 'ready'">
            <SvgIcon :src="icon.noteTree.sidebarOpen" size="15" aria-hidden="true" />
            {{ t('browserExtension.batch.currentWindow', { count: tabs.length }) }}
          </p>
          <span v-if="skipSummary" class="ln-hint">{{ skipSummary }}</span>
        </div>
        <BLoading
          v-if="loadingSavedBatch || loadState === 'idle' || loadState === 'loading'"
          :loading="true"
          inline
          :title="t('browserExtension.batch.reading')"
        />
        <div v-else-if="loadState === 'error' || !tabs.length" class="extension-batch__empty" role="status">
          <SvgIcon
            :src="loadState === 'error' ? icon.message.warning : icon.common.batchSelect"
            size="23"
            aria-hidden="true"
          />
          <strong>{{
            t(loadState === 'error' ? 'browserExtension.batch.readFailed' : 'browserExtension.batch.empty')
          }}</strong>
          <p v-if="loadState === 'ready'">{{ t('browserExtension.batch.emptyHint') }}</p>
          <BButton size="small" @click="loadTabs">{{ t('browserExtension.batch.reload') }}</BButton>
        </div>
        <template v-else>
          <BInput v-model:value="filter" :disabled="saving" :placeholder="t('browserExtension.panel.search')">
            <template #prefix><SvgIcon :src="icon.navigation.search" size="16" /></template>
          </BInput>
          <div v-if="filter.trim()" class="ln-row filter-summary">
            <span role="status">{{
              t('browserExtension.panel.matches', { count: visibleTabs.length, selected: visibleCount })
            }}</span>
            <BButton type="text" size="inline" @click="filter = ''">{{
              t('browserExtension.panel.resetSearch')
            }}</BButton>
          </div>
          <p v-if="!visibleTabs.length" class="ln-hint" role="status">{{ t('browserExtension.panel.noMatch') }}</p>
          <div v-else class="extension-batch__list">
            <div class="ln-row list-actions">
              <BCheckbox
                class="extension-batch__select-all"
                controlled
                :model-value="allSelected"
                :indeterminate="visibleCount > 0 && !allSelected"
                :disabled="saving"
                @update:model-value="selectAll"
              >
                {{ t(filter.trim() ? 'browserExtension.panel.matchAll' : 'browserExtension.batch.selectAll') }}
              </BCheckbox>
              <BButton size="inline" type="text" :disabled="saving" @click="invert">{{
                t('browserExtension.panel.invert')
              }}</BButton>
            </div>
            <BCheckbox
              v-for="tab in visibleTabs"
              :key="tab.tabId"
              class="extension-batch__row"
              :class="{ 'is-selected': selection.has(tab.tabId) }"
              controlled
              :model-value="selection.has(tab.tabId)"
              :disabled="saving"
              :title="tab.url"
              @update:model-value="setSelected(tab.tabId, $event)"
            >
              <span v-if="saving && progressByTab.has(tab.tabId)" class="extension-batch__site">
                <SvgIcon v-if="savingTabId === tab.tabId" :src="icon.organize.clock" size="16" />
                <SvgIcon v-else-if="progressByTab.get(tab.tabId) === 'failed'" :src="icon.message.warning" size="16" />
                <SvgIcon v-else-if="progressByTab.get(tab.tabId) !== 'pending'" :src="icon.organize.check" size="16" />
                <template v-else>{{ siteInitial(tab.host) }}</template>
              </span>
              <span v-else class="extension-batch__site" aria-hidden="true">{{ siteInitial(tab.host) }}</span>
              <span class="extension-batch__copy">
                <strong>{{ tab.title }}</strong>
                <small>{{ tab.host }}</small>
              </span>
            </BCheckbox>
          </div>
        </template>
        <p v-if="!saving && statusText" class="extension-batch__note" role="status">{{ statusText }}</p>
      </div>
      <footer v-if="tabs.length" class="extension-batch__footer">
        <div class="extension-batch__footer-inner">
          <div class="extension-batch__count" aria-live="polite">
            <strong>{{ t('browserExtension.batch.selected', { count: selectedCount }) }}</strong>
            <small v-if="saving">{{ statusText }}</small>
            <small v-else-if="filter.trim() && selectedCount > visibleCount">{{
              t('browserExtension.panel.hiddenSelected', { count: selectedCount - visibleCount })
            }}</small>
            <small v-else>{{ t('browserExtension.batch.metadataOnly') }}</small>
          </div>
          <BButton v-if="saving" :disabled="stopRequested" @click="stopRequested = true">{{
            t('browserExtension.batch.stop')
          }}</BButton>
          <BButton v-else type="primary" :disabled="!selectedCount || loadingSavedBatch" @click="saveSelection">
            {{ t(ownerId ? 'browserExtension.batch.save' : 'browserExtension.batch.loginToSave') }}
          </BButton>
        </div>
      </footer>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { buildBookmarkCapturePayload } from '@/utils/bookmarkCapture';
  import { ExtensionApiError, EXTENSION_REQUEST_TIMEOUT_MS, extensionRequest, isExtensionAuthError } from '../api';
  import { readBatchBookmarkTabs, type BatchBookmarkTab } from '../batchBookmarks';
  import { createStoredExtensionDraft } from '../draftPersistence';
  import { EXTENSION_INBOX_URL } from '../success';

  type SaveItem = {
    tab: BatchBookmarkTab;
    idempotencyKey: string;
    status: 'pending' | 'new' | 'existing' | 'failed';
    error?: string;
  };
  type StoredBatch = { items: SaveItem[]; retryAt: number };

  const props = defineProps<{ ownerId: string; draftOwnerId: string }>();
  const excluded = defineModel<string[]>('excluded', { default: () => [] });
  const emit = defineEmits<{ 'auth-required': []; busy: [saving: boolean]; continue: [] }>();
  const { t } = useI18n();
  const loadState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const tabs = shallowRef<BatchBookmarkTab[]>([]);
  const selection = ref(new Set<number>());
  const skipped = ref(0);
  const repeated = ref(0);
  const items = ref<SaveItem[]>([]);
  const saving = ref(false);
  const stopRequested = ref(false);
  const loadingSavedBatch = ref(false);
  const notice = ref<'restored' | 'stopped' | 'offline' | 'storageError' | ''>('');
  const retryAt = ref(0);
  const now = ref(Date.now());
  const cooldown = computed(() => Math.max(0, Math.ceil((retryAt.value - now.value) / 1000)));
  const progressByTab = computed(() => new Map(items.value.map((item) => [item.tab.tabId, item.status])));
  const savingTabId = ref<number>();
  const showResult = ref(false);
  const resultHeading = ref<HTMLElement>();
  const progress = ref({ done: 0, total: 0 });
  const statusText = computed(() => {
    if (saving.value)
      return stopRequested.value
        ? t('browserExtension.batch.stopping')
        : t('browserExtension.batch.progress', progress.value);
    if (cooldown.value) return t('browserExtension.batch.rateWait', { seconds: cooldown.value });
    return notice.value ? t(`browserExtension.batch.${notice.value}`) : '';
  });
  const selectedCount = computed(() => selection.value.size);
  const filter = ref('');
  const visibleTabs = computed(() => {
    const query = filter.value.trim().toLowerCase();
    return query ? tabs.value.filter((tab) => (tab.title + ' ' + tab.host).toLowerCase().includes(query)) : tabs.value;
  });
  const visibleCount = computed(() => visibleTabs.value.filter((tab) => selection.value.has(tab.tabId)).length);
  const allSelected = computed(() => visibleTabs.value.length > 0 && visibleCount.value === visibleTabs.value.length);
  const added = computed(() => items.value.filter((item) => item.status === 'new').length);
  const existing = computed(() => items.value.filter((item) => item.status === 'existing').length);
  const savedCount = computed(() => added.value + existing.value);
  const unsaved = computed(() => items.value.filter((item) => item.status === 'failed' || item.status === 'pending'));
  const skipSummary = computed(() =>
    [
      skipped.value ? t('browserExtension.batch.skipped', { count: skipped.value }) : '',
      repeated.value ? t('browserExtension.batch.repeated', { count: repeated.value }) : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
  const resultSummary = computed(() =>
    [
      added.value ? t('browserExtension.batch.added', { count: added.value }) : '',
      existing.value ? t('browserExtension.batch.existing', { count: existing.value }) : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
  let batchStore: ReturnType<typeof createStoredExtensionDraft<StoredBatch>> | undefined;
  let request: AbortController | undefined;
  let disposed = false;

  function selectAll(checked: boolean) {
    for (const tab of visibleTabs.value) setSelected(tab.tabId, checked);
  }

  function invert() {
    for (const tab of visibleTabs.value) setSelected(tab.tabId, !selection.value.has(tab.tabId));
  }

  function setSelected(tabId: number, checked: boolean) {
    if (checked) selection.value.add(tabId);
    else selection.value.delete(tabId);
  }

  function siteInitial(host: string) {
    return host
      .replace(/^www\./iu, '')
      .charAt(0)
      .toLocaleUpperCase();
  }

  async function loadTabs() {
    if (loadState.value === 'loading') return;
    loadState.value = 'loading';
    try {
      const result = await readBatchBookmarkTabs();
      if (disposed) return;
      tabs.value = result.items;
      skipped.value = result.skipped;
      repeated.value = result.repeated;
      const skip = new Set(excluded.value);
      selection.value = new Set(result.items.filter((tab) => !skip.has(tab.url)).map((tab) => tab.tabId));
      loadState.value = 'ready';
    } catch {
      if (!disposed) loadState.value = 'error';
    }
  }

  watch(
    retryAt,
    (until, _, onCleanup) => {
      now.value = Date.now();
      if (until <= now.value) return;
      const timer = window.setInterval(() => {
        now.value = Date.now();
        if (now.value >= until) window.clearInterval(timer);
      }, 250);
      onCleanup(() => window.clearInterval(timer));
    },
    { flush: 'sync' },
  );

  watch(
    () => props.draftOwnerId,
    async (owner) => {
      if (owner && !batchStore) {
        loadingSavedBatch.value = true;
        try {
          const browserWindow = await chrome.windows.getCurrent();
          if (disposed) return;
          if (browserWindow.id === undefined) throw new Error('EXTENSION_WINDOW_UNKNOWN');
          const store = createStoredExtensionDraft<StoredBatch>(
            chrome.storage.session,
            `lightNoteBatch:${owner}:${browserWindow.id}`,
          );
          const saved = await store.load();
          if (disposed) return;
          batchStore = store;
          if (saved?.items.length) {
            items.value = saved.items;
            retryAt.value = saved.retryAt;
            notice.value = 'restored';
            showResult.value = true;
          }
        } catch {
          notice.value = 'storageError';
        } finally {
          loadingSavedBatch.value = false;
        }
      }
      if (!disposed && !showResult.value && loadState.value === 'idle') void loadTabs();
    },
    { immediate: true },
  );

  async function checkpoint() {
    if (!batchStore) throw new Error('EXTENSION_BATCH_UNAVAILABLE');
    await batchStore.save(
      unsaved.value.length
        ? {
            items: items.value.map((item) => ({ ...item, tab: { ...item.tab } })),
            retryAt: retryAt.value,
          }
        : null,
    );
  }

  function confirmRestart() {
    Alert.alert({
      title: t('browserExtension.batch.reselectTitle'),
      content: t('browserExtension.batch.reselectDescription'),
      okText: t('browserExtension.batch.reselect'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          await batchStore?.save(null);
          items.value = [];
          excluded.value = [];
          filter.value = '';
          retryAt.value = 0;
          notice.value = '';
          showResult.value = false;
          void loadTabs();
        } catch {
          notice.value = 'storageError';
        }
      },
    });
  }

  function saveSelection() {
    if (saving.value || loadingSavedBatch.value || !selectedCount.value) return;
    if (!props.ownerId) return emit('auth-required');
    filter.value = '';
    items.value = tabs.value
      .filter((tab) => selection.value.has(tab.tabId))
      .map((tab) => ({
        tab,
        idempotencyKey: 'browser-extension:bookmark:inbox:' + crypto.randomUUID(),
        status: 'pending',
      }));
    void saveItems(items.value);
  }

  async function saveItems(pending: SaveItem[]) {
    const ownerId = props.ownerId;
    if (saving.value || cooldown.value || !pending.length) return;
    if (!ownerId || ownerId !== props.draftOwnerId) return emit('auth-required');

    const controller = new AbortController();
    request = controller;
    saving.value = true;
    stopRequested.value = false;
    notice.value = '';
    retryAt.value = 0;
    emit('busy', true);
    progress.value = { done: 0, total: pending.length };
    try {
      await checkpoint();
      // 一个窗口内按顺序写入，避免同名网页同时抢占后缀。每条重试沿用原幂等键。
      for (const item of pending) {
        if (controller.signal.aborted || stopRequested.value || props.ownerId !== ownerId) break;
        savingTabId.value = item.tab.tabId;
        const payload = buildBookmarkCapturePayload({
          mode: 'inbox',
          source: 'browser_extension',
          url: item.tab.url,
          name: item.tab.title,
        });
        let paused = false;
        const deadline = AbortSignal.timeout(EXTENSION_REQUEST_TIMEOUT_MS);
        try {
          const result = await extensionRequest<{ id: string; duplicate?: boolean; addedToInbox: boolean }>(
            '/api/bookmark/addBookmark',
            {
              body: { ...payload, nameConflict: 'suffix', idempotencyKey: item.idempotencyKey },
              requireAuth: true,
              expectedUserId: ownerId,
              signal: AbortSignal.any([controller.signal, deadline]),
            },
          );
          if (controller.signal.aborted) break;
          if (!result?.id || !result.addedToInbox) throw new Error('BOOKMARK_INBOX_RESULT_MISSING');
          item.status = result.duplicate ? 'existing' : 'new';
          item.error = undefined;
        } catch (error) {
          if (controller.signal.aborted) break;
          item.status = 'failed';
          if (isExtensionAuthError(error)) {
            item.status = 'pending';
            item.error = undefined;
            emit('auth-required');
            paused = true;
          } else if (error instanceof ExtensionApiError && Number(error.status) === 429) {
            retryAt.value = Date.now() + (error.retryAfterMs ?? 1000);
            item.error = t('browserExtension.batch.rateLimited');
            paused = true;
          } else if (deadline.aborted || error instanceof TypeError) {
            item.error = t('browserExtension.batch.unknownResult');
            notice.value = 'offline';
            paused = true;
          } else {
            item.error = error instanceof ExtensionApiError ? error.message : t('browserExtension.bookmark.saveFailed');
          }
        }
        progress.value.done++;
        await checkpoint();
        if (paused) break;
      }
      if (stopRequested.value && unsaved.value.length) notice.value = 'stopped';
    } catch {
      notice.value = 'storageError';
    } finally {
      request = undefined;
      saving.value = false;
      savingTabId.value = undefined;
      if (!disposed) {
        showResult.value = true;
        emit('busy', false);
      }
    }
  }

  watch(showResult, async (visible) => {
    if (!visible) return;
    await nextTick();
    resultHeading.value?.focus();
  });

  onBeforeUnmount(() => {
    if (loadState.value === 'ready') {
      excluded.value = showResult.value
        ? []
        : tabs.value.filter((tab) => !selection.value.has(tab.tabId)).map((tab) => tab.url);
    }
    disposed = true;
    request?.abort();
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .extension-batch {
    min-height: 100%;
    display: flex;
    flex-direction: column;
  }

  .batch-body {
    min-height: auto;
    padding-bottom: .ui-space(16px) [];
    gap: .ui-space(10px) [];
  }
  .list-actions {
    padding-right: .ui-space(10px) [];
    border-bottom: 1px solid var(--workspace-border);
  }
  .filter-summary {
    color: var(--workspace-purple-text);
    font-size: .ui-font(12px) [];
    font-weight: 600;
    flex-wrap: wrap;
  }
  .extension-batch__count {
    flex: 1;
    strong {
      color: var(--workspace-purple-text);
      font-size: .ui-font(14px) [];
    }
  }
  .extension-batch__heading {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: flex-start;
    gap: .ui-space(5px) [] .ui-space(12px) [];
    flex-wrap: wrap;

    h1 {
      margin: 0;
      font-size: .ui-font(22px) [];
      line-height: 1.3;
    }
    p {
      margin: 0;
    }
  }

  .extension-batch__heading p,
  .extension-batch__note {
    display: flex;
    align-items: center;
    gap: .ui-space(6px) [];
    color: var(--workspace-muted);
    font-size: .ui-font(12px) [];
  }

  .extension-batch__note {
    margin: .ui-space(10px) [] 0 0;
    :deep(svg) {
      flex: none;
    }
  }

  .extension-batch__list,
  .extension-batch__failures {
    border: 1px solid var(--workspace-border);
    border-radius: 10px;
    background: var(--workspace-content);
  }

  .extension-batch__select-all,
  .extension-batch__row {
    flex: 1;
    box-sizing: border-box;
    padding: .ui-space(5px) [] .ui-space(10px) [];
    gap: .ui-space(9px) [];
  }

  .extension-batch__select-all {
    min-height: .ui-control(35px) [];
    font-size: .ui-font(12px) [];
    font-weight: 620;
  }

  .extension-batch__row {
    width: 100%;
    min-height: .ui-control(49px) [];
    scroll-margin-block-end: .ui-space(76px) [];
    & + & {
      border-top: 1px solid var(--workspace-divider);
    }
    &:last-child {
      border-radius: 0 0 9px 9px;
    }
    &.is-selected {
      background: color-mix(in srgb, var(--workspace-purple-selected) 54%, var(--workspace-content));
    }
    &:hover {
      background: var(--workspace-hover);
    }

    :deep(.b-checkbox__label) {
      display: flex;
      align-items: center;
      flex: 1;
      min-width: 0;
      gap: .ui-space(9px) [];
    }
  }

  .extension-batch__site {
    width: .ui-layout(25px) [];
    height: .ui-layout(25px) [];
    display: grid;
    place-items: center;
    flex: none;
    border: 1px solid var(--workspace-border);
    border-radius: 7px;
    background: var(--workspace-content);
    color: var(--workspace-purple-text);
    font-size: .ui-font(11px) [];
    font-weight: 650;
  }

  .extension-batch__copy,
  .extension-batch__count {
    display: grid;
    min-width: 0;
    font-size: .ui-font(13px) [];
    line-height: 1.45;

    strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 630;
    }
    small {
      color: var(--workspace-muted);
      font-size: .ui-font(12px) [];
    }
  }

  .extension-batch__row small {
    overflow: hidden;
    color: var(--workspace-text);
    color: color-mix(in srgb, var(--workspace-muted) 82%, var(--workspace-text));
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .extension-batch__footer {
    position: sticky;
    bottom: 0;
    margin-top: auto;
    border-top: 1px solid var(--workspace-border);
    background: var(--workspace-content);
  }

  .extension-batch__footer-inner {
    box-sizing: border-box;
    width: min(100%, var(--ln-extension-content-width));
    margin-inline: auto;
    padding: .ui-space(11px) [] var(--ln-extension-gutter);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(8px) [] .ui-space(12px) [];

    .b_btn {
      height: .ui-control(39px) [];
    }
  }

  .extension-batch__failures {
    margin-top: .ui-space(16px) [];
    padding: .ui-space(10px) [];

    h2 {
      display: flex;
      align-items: center;
      gap: .ui-space(6px) [];
      margin: 0;
      color: var(--warning-color);
      font-size: .ui-font(13px) [];
    }
  }

  .extension-batch__failure {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(8px) [];
    padding: .ui-space(8px) [] 0 0;
    & + & {
      border-top: 1px solid var(--workspace-divider);
      margin-top: .ui-space(8px) [];
    }
    .b_btn {
      flex: none;
    }
  }

  .extension-batch__empty {
    display: grid;
    justify-items: center;
    gap: .ui-space(8px) [];
    padding: .ui-space(24px) [] .ui-space(8px) [];
    text-align: center;

    p {
      margin: 0;
      color: var(--workspace-muted);
      font-size: .ui-font(13px) [];
    }
    :deep(svg) {
      color: var(--workspace-purple-text);
    }
  }

  @media (min-width: 535px) {
    .extension-batch__heading {
      flex-direction: row;
      align-items: baseline;
    }
  }
</style>
