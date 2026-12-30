<template>
  <AdminDataPage
    eyebrow="Admin / API"
    :title="t('adminApiLog.title')"
    :subtitle="t('adminApiLog.subtitle')"
    :toolbar-hint="t('adminApiLog.toolbarHint')"
    :summary-count="total"
  >
    <template #actions>
      <BButton type="danger" @click="clearApiLogs">{{ t('adminApiLog.clear') }}</BButton>
    </template>

    <template #toolbar>
      <BInput
        v-model:value="filters.keyword"
        class="log-filter log-filter--search"
        clearable
        :placeholder="t('adminApiLog.filters.keyword')"
        @input="scheduleSearch"
        @enter="reloadLogs"
      />
      <BInput
        v-model:value="filters.requestId"
        class="log-filter log-filter--request"
        clearable
        :placeholder="t('adminApiLog.filters.requestId')"
        @input="scheduleSearch"
        @enter="reloadLogs"
      />
      <BSelect v-model:value="filters.method" class="log-filter" :options="methodOptions" @change="reloadLogs()" />
      <BSelect v-model:value="filters.status" class="log-filter" :options="statusOptions" @change="reloadLogs()" />
      <BSelect
        v-model:value="filters.runtime"
        class="log-filter log-filter--source"
        :options="runtimeOptions"
        :placeholder="t('adminApiLog.filters.allSources')"
        :aria-label="t('apiLog.runtime')"
        @change="reloadLogs()"
      />
      <BInput
        v-model:value="filters.minDurationMs"
        type="number"
        class="log-filter log-filter--duration"
        :placeholder="t('adminApiLog.filters.minDuration')"
        @enter="reloadLogs"
      />
      <DateRangePicker
        class="log-filter--range"
        initial-preset="all"
        :start="filters.startDate"
        :end="filters.endDate"
        @change="onDateRangeChange"
      />
      <span class="admin-toolbar-switch">
        <BSwitch v-model:checked="filters.hideInternal" @change="reloadLogs()" />
        {{ t('adminApiLog.filters.hideInternal') }}
      </span>
      <BButton @click="resetFilters">{{ t('adminApiLog.filters.reset') }}</BButton>
    </template>

    <div v-if="!loading && (failed || (filters.requestId && !logList.length && hasLoaded))" class="api-log-notice">
      <p :role="failed ? 'alert' : 'status'">
        {{ t(failed ? 'common.requestFailedDescription' : 'adminApiLog.noMatchingRequest') }}
      </p>
      <BButton v-if="failed" size="small" @click="nextCursor ? loadMore() : reloadLogs({ preserveRows: true })">{{ t('common.retry') }}</BButton>
    </div>
    <BTable
      v-if="logList.length || loading || (!failed && (!filters.requestId || !hasLoaded))"
      ref="tableRef"
      fill
      virtual
      row-key="id"
      :data="logList"
      :columns="logColumns"
      :row-clickable="true"
      :loading="loading" :show-loading-indicator="!!queryHint"
      :has-more="hasMore && !failed"
      :row-height="48"
      @load-more="loadMore"
      @row-click="openDetail"
    >
      <template #bodyCell="{ text, record, column }">
        <span v-if="column.key === 'mobileActor'" class="admin-log-mobile-actor">
          <span :title="record.alias || record.email">{{ record.alias || record.email || '-' }}</span>
          <time>{{ formatTimeOnly(record.requestTime) }}</time>
        </span>
        <span v-else-if="column.key === 'requestTime'">{{ formatTime(record.requestTime) }}</span>
        <span
          v-else-if="column.key === 'action'"
          class="admin-log-mobile-action"
          :title="`${record.method || ''} ${record.url || ''}`"
        >
          <b>{{ record.method || '-' }}</b
          ><span>{{ record.url || '-' }}</span>
        </span>
        <BChip v-else-if="column.key === 'statusCode'" :tone="statusTone(record.statusCode)">
          {{ record.statusCode || '-' }}
        </BChip>
        <span
          v-else-if="column.key === 'durationMs'"
          :class="{ 'is-slow': !isMcpApiLog(record.url) && Number(record.durationMs) >= 1000 }"
        >
          {{ formatDuration(record.durationMs) }}
        </span>
        <span
          v-else-if="column.key === 'system'"
          :style="{ color: getApiLogOsColor(text?.os), fontSize: 'var(--ui-font-12, 12px)' }"
        >
          {{ text?.os || t('apiLog.unknown') }}
        </span>
        <span
          v-else-if="column.key === 'runtime'"
          :style="{ color: getApiLogRuntimeColor(record.system?.runtime), fontSize: 'var(--ui-font-12, 12px)' }"
        >
          {{ t(getApiLogRuntimeLabelKey(record.system?.runtime))
          }}{{ getApiLogAppVersionSuffix(record.system?.runtime, record.system?.appVersion) }}
        </span>
        <code v-else-if="column.key === 'requestId'" class="api-log__request-id">{{ shortId(record.requestId) }}</code>
      </template>
    </BTable>
  </AdminDataPage>

  <BModal
    v-model:visible="detailVisible"
    :title="t('adminApiLog.detail.title')"
    width="min(var(--ui-layout-720, 720px), 94vw)"
    :show-footer="false"
    :mask-closable="true"
    content-class="admin-log-detail-content"
    fullscreen-mobile
  >
    <BLoading delayed v-if="detailLoading" loading :title="t('adminApiLog.detail.loading')" />
    <div v-else-if="detailFailed" class="api-log-notice">
      <p role="alert">{{ t('adminApiLog.detail.loadFailed') }}</p>
      <BButton size="small" @click="openDetail(selectedRecord)">{{ t('common.retry') }}</BButton>
    </div>
    <dl v-else-if="selectedRecord" class="api-log-detail">
      <div
        ><dt>{{ t('adminApiLog.detail.time') }}</dt
        ><dd>{{ formatTime(selectedRecord.requestTime) }}</dd></div
      >
      <div
        ><dt>{{ t('adminApiLog.detail.method') }}</dt
        ><dd>{{ selectedRecord.method || '-' }}</dd></div
      >
      <div
        ><dt>{{ t('adminApiLog.detail.status') }}</dt
        ><dd><BChip :tone="statusTone(selectedRecord.statusCode)">{{ selectedRecord.statusCode || '-' }}</BChip></dd></div
      >
      <div>
        <dt>{{
          t(mcpLog?.kind === 'subscription' ? 'adminApiLog.detail.connectionDuration' : 'adminApiLog.detail.duration')
        }}</dt>
        <dd>{{ formatDuration(selectedRecord.durationMs, mcpLog?.kind === 'subscription') }}</dd>
      </div>
      <div v-if="mcpLog">
        <dt>{{ t('adminApiLog.detail.mcpActivity') }}</dt>
        <dd><span>{{ t('adminApiLog.mcpActivity.' + mcpLog.kind) }}</span> <code>{{ mcpLog.name }}</code></dd>
      </div>
      <div v-if="mcpLog?.outcome">
        <dt>{{ t('adminApiLog.detail.mcpResult') }}</dt>
        <dd>
          <BChip :tone="mcpLog.outcome === 'ok' ? 'success' : 'danger'">{{ t(getMcpOutcomeLabelKey(mcpLog.outcome)) }}</BChip>
          <code v-if="mcpLog.outcome !== 'ok'">{{ mcpLog.outcome }}</code>
        </dd>
      </div>
      <div class="is-wide"
        ><dt>{{ t('adminApiLog.detail.url') }}</dt
        ><dd>{{ selectedRecord.url || '-' }}</dd></div
      >
      <div class="is-wide"
        ><dt>{{ t('adminApiLog.detail.requestId') }}</dt
        ><dd
          ><code>{{ selectedRecord.requestId || '-' }}</code></dd
        ></div
      >
      <div
        ><dt>{{ t('adminApiLog.detail.user') }}</dt
        ><dd>{{ selectedRecord.alias || selectedRecord.email || '-' }}</dd></div
      >
      <div
        ><dt>{{ t('adminApiLog.detail.ip') }}</dt
        ><dd>{{ selectedRecord.ip || '-' }}</dd></div
      >
      <div
        ><dt>{{ t('adminApiLog.detail.location') }}</dt
        ><dd>{{ locationLabel(selectedRecord) }}</dd></div
      >
      <div
        ><dt>{{ t('adminApiLog.detail.browser') }}</dt
        ><dd>{{ selectedRecord.system?.browser || '-' }}</dd></div
      >
      <div
        ><dt>{{ t('apiLog.operatingSystem') }}</dt
        ><dd>{{ selectedRecord.system?.os || t('apiLog.unknown') }}</dd></div
      >
      <div
        ><dt>{{ t('apiLog.runtime') }}</dt
        ><dd>{{ runtimeLabel(selectedRecord) }}</dd></div
      >
      <div class="is-wide">
        <dt>{{ t(mcpLog ? 'adminApiLog.detail.mcpSummary' : 'adminApiLog.detail.payload') }}</dt>
        <dd>
          <pre>{{ payloadText(selectedRecord.req) }}</pre>
        </dd>
      </div>
    </dl>
  </BModal>

  <AdminRiskActionModal
    v-model:visible="clearVisible"
    :title="t('adminApiLog.clearTitle')"
    :impact="t('adminApiLog.clearConfirm')"
    confirm-phrase="确认清理日志"
    :loading="clearing"
    @confirm="confirmClearApiLogs"
  />
</template>

<script lang="ts" setup>
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute } from 'vue-router';
  import { apiBasePost, apiQueryPost } from '@/http/request.ts';
  import AdminRiskActionModal from '@/components/admin/AdminRiskActionModal.vue';
  import AdminDataPage from '@/components/admin/AdminDataPage.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BTable from '@/components/base/BasicComponents/BTable/BTable.vue';
  import DateRangePicker from '@/view/admin/components/conversion/DateRangePicker.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { bookmarkStore } from '@/store';
  import { useAdminCursorList } from '@/composables/useAdminCursorList.ts';
  import {
    getApiLogAppVersionSuffix,
    getApiLogOsColor,
    getApiLogRuntimeColor,
    getApiLogRuntimeLabelKey,
    getMcpOutcomeLabelKey,
    isMcpApiLog,
    readMcpApiLog,
  } from '@/utils/apiLogPresentation.ts';
  import { ADMIN_DEFAULT_TIME_ZONE, formatAdminDateTime, parseAdminDateTime } from '@/utils/adminDateTime';

  const { t, locale } = useI18n();
  const route = useRoute();
  const bookmark = bookmarkStore();
  const tableRef = ref<InstanceType<typeof BTable> | null>(null);
  const linkedRequestId = String(route.query.requestId || '').trim().slice(0, 64);
  const filters = reactive({
    keyword: String(route.query.keyword || '').slice(0, 120),
    requestId: linkedRequestId,
    method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(String(route.query.method || '').toUpperCase())
      ? String(route.query.method).toUpperCase()
      : '',
    status: ['success', '4xx', '5xx'].includes(String(route.query.status || '')) ? String(route.query.status) : '',
    runtime: route.query.runtime === 'browser_extension' ? 'browser_extension' : '',
    minDurationMs: '',
    startDate: '',
    endDate: '',
    hideInternal: !linkedRequestId,
  });
  const selectedRecord = ref<any>(null);
  const mcpLog = computed(() => readMcpApiLog(selectedRecord.value?.url, selectedRecord.value?.req));
  const detailVisible = ref(false);
  const detailLoading = ref(false);
  const detailFailed = ref(false);
  const clearVisible = ref(false);
  const clearing = ref(false);
  const hasLoaded = ref(false);
  let timer: number | null = null;
  let detailRequestSequence = 0;

  const methodOptions = computed(() => [
    { value: '', label: t('adminApiLog.filters.allMethods') },
    ...['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((value) => ({ value, label: value })),
  ]);
  const statusOptions = computed(() => [
    { value: '', label: t('adminApiLog.filters.allStatuses') },
    { value: 'success', label: t('adminApiLog.filters.success') },
    { value: '4xx', label: t('adminApiLog.filters.clientErrors') },
    { value: '5xx', label: t('adminApiLog.filters.serverErrors') },
    { value: 'errors', label: t('adminApiLog.filters.allErrors') },
  ]);
  const runtimeOptions = computed(() => [
    { value: '', label: t('adminApiLog.filters.allSources') },
    { value: 'browser_extension', label: t(getApiLogRuntimeLabelKey('browser_extension')) },
  ]);
  const logColumns = computed(() =>
    bookmark.isMobile
      ? [
          { title: t('adminApiLog.columns.mobileActor'), key: 'mobileActor', width: 'var(--ui-layout-110, 110px)' },
          { title: t('adminApiLog.columns.url'), key: 'action', width: 'minmax(0, 1fr)' },
          { title: 'HTTP', key: 'statusCode', width: 'var(--ui-layout-64, 64px)', ellipsis: false },
        ]
      : [
          { title: t('adminApiLog.columns.user'), key: 'alias', width: 'var(--ui-layout-150, 150px)' },
          { title: t('adminApiLog.columns.time'), key: 'requestTime' },
          { title: t('adminApiLog.columns.method'), key: 'method', width: 'var(--ui-layout-72, 72px)' },
          { title: t('adminApiLog.columns.status'), key: 'statusCode', width: 'var(--ui-layout-110, 110px)', ellipsis: false },
          { title: t('adminApiLog.columns.duration'), key: 'durationMs', width: 'var(--ui-layout-88, 88px)' },
          { title: t('adminApiLog.columns.url'), key: 'url', width: '1fr' },
          { title: t('apiLog.operatingSystem'), key: 'system', width: 'var(--ui-layout-80, 80px)' },
          { title: t('apiLog.runtime'), key: 'runtime', width: 'var(--ui-layout-126, 126px)' },
        ],
  );

  const {
    items: logList,
    total,
    loading,
    failed,
    hasMore,
    nextCursor,
    loadMore,
    reload,
    cancel,
  } = useAdminCursorList<any>({
    request: (cursor, limit, options) =>
      apiQueryPost('/api/common/getApiLogs', {
        cursor,
        limit,
        filters: {
          key: filters.keyword,
          requestId: filters.requestId,
          method: filters.method,
          status: filters.status,
          runtime: filters.runtime,
          minDurationMs: filters.minDurationMs,
          startDate: filters.startDate,
          endDate: filters.endDate,
          hideInternal: filters.hideInternal,
        },
      }, options),
  });

  function clearTimer() {
    if (timer) window.clearTimeout(timer);
    timer = null;
  }
  function scheduleSearch() {
    clearTimer();
    timer = window.setTimeout(() => reloadLogs({ silent: true }), 350);
  }
  async function reloadLogs(options: { silent?: boolean; preserveRows?: boolean } = {}) {
    clearTimer();
    if (!options.preserveRows) tableRef.value?.scrollToTop();
    const loaded = await reload(options);
    if (loaded) hasLoaded.value = true;
  }
  function onDateRangeChange(start?: string, end?: string) {
    const startDate = start || '';
    const endDate = end || '';
    if (filters.startDate === startDate && filters.endDate === endDate) return;
    Object.assign(filters, { startDate, endDate });
    void reloadLogs();
  }
  function resetFilters() {
    Object.assign(filters, {
      keyword: '',
      requestId: '',
      method: '',
      status: '',
      runtime: '',
      minDurationMs: '',
      startDate: '',
      endDate: '',
      hideInternal: true,
    });
    void reloadLogs();
  }
  async function openDetail(record: any) {
    const requestSequence = ++detailRequestSequence;
    selectedRecord.value = record;
    detailVisible.value = true;
    detailLoading.value = true;
    detailFailed.value = false;
    try {
      const response = await apiBasePost(
        '/api/common/getApiLogDetail',
        { id: record?.id },
        { silent: true, feedback: false },
      );
      if (requestSequence !== detailRequestSequence) return;
      if (response?.status !== 200 || !response.data?.id) {
        throw new Error(response?.msg || t('adminApiLog.detail.loadFailed'));
      }
      selectedRecord.value = { ...record, ...response.data };
    } catch {
      if (requestSequence !== detailRequestSequence) return;
      detailFailed.value = true;
    } finally {
      if (requestSequence === detailRequestSequence) detailLoading.value = false;
    }
  }
  function clearApiLogs() {
    clearVisible.value = true;
  }
  async function confirmClearApiLogs(payload: { reason: string; confirmed: true; confirmText: string }) {
    clearing.value = true;
    try {
      const response = await apiBasePost('/api/common/clearApiLogs', payload);
      if (response?.status === 200) {
        clearVisible.value = false;
        message.success(`${t('adminApiLog.clearSuccess')} · 审计 ${String(response.data?.auditId || '').slice(0, 8)}`);
        await reloadLogs();
      }
    } finally {
      clearing.value = false;
    }
  }
  function statusTone(value: unknown): 'success' | 'pending' | 'danger' | 'neutral' {
    const code = Number(value);
    if (code >= 500) return 'danger';
    if (code >= 400) return 'pending';
    if (code >= 200 && code < 400) return 'success';
    return 'neutral';
  }
  function formatDuration(value: unknown, connection = false) {
    const ms = Number(value);
    if (value == null || value === '' || !Number.isFinite(ms)) return '-';
    if (connection && ms >= 60_000) {
      const minutes = new Intl.NumberFormat(locale.value, { style: 'unit', unit: 'minute', unitDisplay: 'short' });
      const seconds = new Intl.NumberFormat(locale.value, { style: 'unit', unit: 'second', unitDisplay: 'short' });
      return `${minutes.format(Math.floor(ms / 60_000))} ${seconds.format(Math.floor(ms / 1000) % 60)}`;
    }
    return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`;
  }
  function formatTime(value: unknown) {
    return formatAdminDateTime(value, locale.value);
  }
  const timeOnly = computed(() => new Intl.DateTimeFormat(locale.value, {
    timeZone: ADMIN_DEFAULT_TIME_ZONE,
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }));
  function formatTimeOnly(value: unknown) {
    const date = parseAdminDateTime(value);
    return date ? timeOnly.value.format(date) : String(value || '-');
  }
  function shortId(value: unknown) {
    const text = String(value || '');
    return text.length > 14 ? `${text.slice(0, 12)}…` : text || '-';
  }
  function payloadText(value: unknown) {
    if (value == null || value === '') return '-';
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  }
  function locationLabel(record: any) {
    return [record?.location?.province, record?.location?.city].filter(Boolean).join(' / ') || '-';
  }
  function runtimeLabel(record: any) {
    return `${t(getApiLogRuntimeLabelKey(record?.system?.runtime))}${getApiLogAppVersionSuffix(
      record?.system?.runtime,
      record?.system?.appVersion,
    )}`;
  }
  const handleVisibilityChange = () => {
    if (!document.hidden && hasLoaded.value && !timer && !loading.value && !failed.value)
      void reloadLogs({ silent: true, preserveRows: true });
  };

  onMounted(() => {
    void reloadLogs();
    document.addEventListener('visibilitychange', handleVisibilityChange);
  });
  onUnmounted(() => {
    clearTimer();
    cancel();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  });
  const queryHint = useLoadingHint(() => loading.value);
</script>

<style lang="less" scoped>
  @import '@/assets/css/admin-breakpoints.less';

  .log-filter {
    width: var(--ui-layout-126, 126px);
  }
  .log-filter--search {
    width: min(var(--ui-layout-240, 240px), 24vw);
  }
  .log-filter--request {
    width: min(var(--ui-layout-210, 210px), 21vw);
  }
  .log-filter--source {
    width: var(--ui-layout-150, 150px);
  }
  .log-filter--duration {
    width: var(--ui-layout-118, 118px);
  }
  .log-filter--range {
    width: var(--ui-layout-210, 210px);
  }
  .log-filter--range :deep(.drp-trigger.b_btn) {
    width: 100%;
    justify-content: space-between;
  }
  .admin-toolbar-switch {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
    white-space: nowrap;
  }
  .is-slow {
    color: var(--error-color);
    font-weight: 600;
  }
  .api-log__request-id {
    color: var(--sub-text-color);
    font-size: var(--ui-font-11, 11px);
  }
  .api-log-notice {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-14, 14px);
    text-align: center;
    color: var(--desc-color);
  }
  .api-log-notice p {
    margin: 0;
  }
  .admin-log-mobile-actor,
  .admin-log-mobile-actor > span,
  .admin-log-mobile-action,
  .admin-log-mobile-action span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .admin-log-mobile-action,
  .admin-log-mobile-actor {
    display: grid;
    gap: var(--ui-space-2, 2px);
    line-height: 1.25;
  }
  .admin-log-mobile-actor time {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
  }
  .admin-log-mobile-action span {
    font-size: var(--ui-font-12, 12px);
  }
  .admin-log-mobile-action b {
    color: var(--primary-color);
    font-size: var(--ui-font-10, 10px);
  }
  .api-log-detail {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-10, 10px) var(--ui-space-18, 18px);
    margin: 0;
  }
  .api-log-detail > div {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-3, 3px);
  }
  .api-log-detail > div.is-wide {
    grid-column: 1 / -1;
  }
  .api-log-detail dt {
    color: var(--sub-text-color);
    font-size: var(--ui-font-11, 11px);
  }
  .api-log-detail dd {
    min-width: 0;
    margin: 0;
    color: var(--text-color);
    overflow-wrap: anywhere;
  }
  .api-log-detail dd > code:not(:first-child) {
    margin-inline-start: var(--ui-space-4, 4px);
  }
  .api-log-detail pre {
    max-height: var(--ui-layout-240, 240px);
    margin: 0;
    padding: var(--ui-space-10, 10px);
    overflow: auto;
    border: 1px solid var(--card-border-color);
    border-radius: 8px;
    font:
      var(--ui-font-12, 12px)/1.55 ui-monospace,
      SFMono-Regular,
      Menlo,
      Consolas,
      monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  @media (max-width: @admin-bp-mobile) {
    .log-filter,
    .log-filter--search,
    .log-filter--request,
    .log-filter--source,
    .log-filter--duration,
    .log-filter--range {
      width: 100%;
    }
    .api-log-detail {
      grid-template-columns: 1fr;
    }
    .api-log-detail > div.is-wide {
      grid-column: auto;
    }
    :global(.admin-log-detail-content) {
      padding: 16px !important;
      overflow-y: auto;
      background: var(--surface-page-bg, var(--background-color));
    }
    .api-log-detail > div {
      padding: 11px 12px;
      border: 1px solid var(--surface-border-color);
      border-radius: 10px;
      background: var(--card-background);
    }
  }
</style>
