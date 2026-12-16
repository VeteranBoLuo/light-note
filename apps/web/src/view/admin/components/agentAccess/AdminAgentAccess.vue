<template>
  <AdminDataPage
    v-if="root"
    class="center-page"
    appearance="workspace"
    layout="scroll"
    :back-action="selected ? closeUser : detail ? closeDetail : undefined"
    :title="selected ? userLabel(selected) : t('adminAgentAccess.title')"
    :subtitle="
      selected
        ? t('adminAgentAccess.userSummary', { id: selected.id, count: selected.grantCount })
        : label('qualityIntro')
    "
  >
    <template v-if="selected && !mobile" #actions>
      <BButton ref="backButton" type="text" @click="closeUser">
        <SvgIcon :src="icon.arrow_left" size="16" aria-hidden="true" />
        {{ t('adminAgentAccess.back') }}
      </BButton>
    </template>

    <template v-else-if="!mobile" #actions>
      <BButton type="text" trailing-chevron @click="catalog()">{{ label('catalog') }}</BButton>
      <BButton :leading-icon="icon.infrastructure.refresh" @click="refresh">{{ label('refresh') }}</BButton>
    </template>
    <div v-if="!selected && !detail" class="access-tabs">
      <BTabs v-model:active-tab="section" :options="sections" />
    </div>
    <McpQuality
      v-if="section === 'quality'"
      ref="quality"
      v-model:detail="detail"
      @catalog="catalog"
      @grants="
        section = 'access';
        detail = false;
      "
    />
    <template v-else>
      <div v-if="!selected" class="report-values panel">
        <div v-for="metric in metrics" :key="metric.key">
          <small>{{ mobile ? label(metric.key) : t('adminAgentAccess.metrics.' + metric.key) }}</small>
          <strong>{{ metric.value == null ? '—' : n(metric.value) }}</strong>
        </div>
      </div>

      <section
        v-if="!selected"
        ref="usersPanel"
        class="agent-access-panel account-list"
        :aria-label="t('adminAgentAccess.users')"
      >
        <div class="agent-access-bar">
          <div class="agent-access-section-title">
            <h3>{{ t('adminAgentAccess.users') }}</h3>
            <span v-if="users.items.value.length" class="agent-access-secondary" aria-live="polite">
              {{
                t(users.hasMore.value ? 'adminAgentAccess.usersLoaded' : 'adminAgentAccess.usersCount', {
                  count: n(users.items.value.length),
                })
              }}
            </span>
          </div>
          <div class="agent-access-controls agent-access-user-controls">
            <BInput
              v-model:value="keyword"
              clearable
              class="agent-access-search"
              :maxlength="128"
              :aria-label="t('adminAgentAccess.search')"
              :placeholder="t('adminAgentAccess.search')"
              @enter="reloadUsers"
            />
            <BSelect
              v-model:value="accountState"
              :options="accountOptions"
              class="agent-access-select"
              :aria-label="t('adminAgentAccess.accountStatus')"
              @change="reloadUsers"
            />
          </div>
        </div>
        <p class="agent-access-activity-hint">{{ t('adminAgentAccess.lastCallHint') }}</p>
        <AgentAccessRecords
          :rows="users.items.value"
          :columns="userColumns"
          :mobile="mobile"
          :label="t('adminAgentAccess.users')"
          :empty="t('adminAgentAccess.emptyUsers')"
          :loading="users.loading.value"
          :failed="users.failed.value"
          :has-more="users.hasMore.value"
          @more="users.loadMore"
          @retry="retry(users)"
        >
          <template #cell="{ row, field }">
            <div v-if="field === 'user'" class="agent-access-identity">
              <span class="agent-access-avatar" aria-hidden="true">{{ Array.from(userLabel(row))[0] }}</span>
              <div class="agent-access-value"
                ><strong>{{ userLabel(row) }}</strong
                ><small>{{ row.id }}</small></div
              >
            </div>
            <div v-else-if="field === 'counts'" class="agent-access-value">
              <strong v-if="!mobile">{{
                t('adminAgentAccess.grantNumber', { count: n(row.connected + row.pending) })
              }}</strong>
              <small>{{
                row.connected || row.pending
                  ? t('adminAgentAccess.grantBreakdown', { connected: n(row.connected), pending: n(row.pending) })
                  : t('adminAgentAccess.inactiveOnly')
              }}</small>
            </div>
            <span v-else-if="field === 'lastCall'" class="agent-access-time">{{ lastCallTime(row.lastCallAt) }}</span>
            <BButton v-else type="text" :data-owner-id="row.id" @click="openUser(row)">
              {{ t('adminAgentAccess.viewUser') }}
              <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
            </BButton>
          </template>
        </AgentAccessRecords>
      </section>

      <template v-else>
        <p v-if="mobile" class="agent-access-detail-meta">
          {{ t('adminAgentAccess.userSummary', { id: selected.id, count: selected.grantCount }) }}
        </p>
        <section class="agent-access-panel" :aria-label="t('adminAgentAccess.userDetail')">
          <BTabs
            v-model:active-tab="activeTab"
            :options="tabOptions"
            class="agent-access-tabs"
            :aria-label="t('adminAgentAccess.userDetail')"
          />
          <div v-if="activeTab === 'grants'" role="tabpanel" :aria-label="t('adminAgentAccess.grants')">
            <p class="agent-access-activity-hint">{{ t('adminAgentAccess.lastCallHint') }}</p>
            <AgentAccessRecords
              :rows="grants.items.value"
              :columns="grantColumns"
              :mobile="mobile"
              :label="t('adminAgentAccess.grants')"
              :empty="t('adminAgentAccess.emptyGrants')"
              :loading="grants.loading.value"
              :failed="grants.failed.value"
              :has-more="grants.hasMore.value"
              @more="grants.loadMore"
              @retry="retry(grants)"
            >
              <template #cell="{ row, field }">
                <div v-if="field === 'grant'" class="agent-access-value">
                  <strong>{{ grantLabel(row) }}</strong>
                  <small :title="row.id"
                    >{{ shortId(row.id) }} · {{ t('adminAgentAccess.createdAt', { time: time(row.createdAt) }) }}</small
                  >
                </div>
                <BChip v-else-if="field === 'state'" :tone="grantTone(row.state)">{{
                  t('adminAgentAccess.states.' + row.state)
                }}</BChip>
                <span v-else-if="field === 'expires'" class="agent-access-time">
                  {{ row.expiresAt ? time(row.expiresAt) : t('adminAgentAccess.permanent') }}
                </span>
                <span v-else-if="field === 'lastCall'" class="agent-access-time">{{
                  lastCallTime(row.lastCallAt)
                }}</span>
                <BButton v-else type="text" @click="openGrantCalls(row.id)">
                  {{ t('adminAgentAccess.viewCalls') }}<SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
                </BButton>
              </template>
            </AgentAccessRecords>
          </div>
          <div v-else role="tabpanel" :aria-label="t('adminAgentAccess.calls')">
            <div class="agent-access-bar agent-access-call-bar">
              <div class="agent-access-controls">
                <label
                  ><span>{{ t('adminAgentAccess.grant') }}</span>
                  <BSelect
                    v-model:value="grantId"
                    :options="grantOptions"
                    class="agent-access-select"
                    :aria-label="t('adminAgentAccess.grant')"
                  />
                </label>
                <label
                  ><span>{{ t('adminAgentAccess.period') }}</span>
                  <BSelect
                    v-model:value="days"
                    :options="dayOptions"
                    class="agent-access-select"
                    :aria-label="t('adminAgentAccess.period')"
                  />
                </label>
                <label
                  ><span>{{ t('adminAgentAccess.result') }}</span>
                  <BSelect
                    v-model:value="callResult"
                    :options="resultOptions"
                    class="agent-access-select"
                    :aria-label="t('adminAgentAccess.result')"
                  />
                </label>
              </div>
              <span v-if="calls.items.value.length" class="agent-access-secondary" aria-live="polite">
                {{
                  t(calls.hasMore.value ? 'adminAgentAccess.callsLoaded' : 'adminAgentAccess.callsCount', {
                    count: n(calls.items.value.length),
                  })
                }}
              </span>
            </div>
            <AgentAccessRecords
              :rows="calls.items.value"
              :columns="callColumns"
              :mobile="mobile"
              :label="t('adminAgentAccess.calls')"
              :empty="t('adminAgentAccess.emptyCalls')"
              :loading="calls.loading.value"
              :failed="calls.failed.value"
              :has-more="calls.hasMore.value"
              @more="calls.loadMore"
              @retry="retry(calls)"
            >
              <template #cell="{ row, field }">
                <div v-if="field === 'tool'" class="agent-access-value">
                  <strong>{{ toolLabel(row) }}</strong>
                  <small v-if="toolLabel(row) !== row.tool"
                    ><code>{{ row.tool }}</code></small
                  >
                </div>
                <div v-else-if="field === 'grant'" class="agent-access-value">
                  <span>{{ callGrantLabel(row.grantId) }}</span>
                  <small v-if="row.grantId" :title="row.grantId">{{ shortId(row.grantId) }}</small>
                </div>
                <div v-else-if="field === 'result'" class="agent-access-value">
                  <BChip :tone="row.outcome === 'ok' ? 'success' : 'danger'">
                    {{ t(getMcpOutcomeLabelKey(row.outcome)) }}
                  </BChip>
                  <small v-if="row.outcome !== 'ok'"
                    ><code>{{ row.outcome }}</code></small
                  >
                </div>
                <div v-else-if="field === 'time'" class="agent-access-value">
                  <span class="agent-access-time">{{ time(row.requestTime, true) }}</span>
                  <AdminRequestTrace v-if="!mobile" :request-id="row.requestId" />
                </div>
                <AdminRequestTrace v-else-if="field === 'request'" :request-id="row.requestId" />
                <span v-else>{{ row.durationMs == null ? '—' : n(row.durationMs) + ' ms' }}</span>
              </template>
            </AgentAccessRecords>
          </div>
        </section>
      </template>
    </template>
  </AdminDataPage>
  <p v-else role="alert">{{ label('denied') }}</p>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    readAdminAgentAccessCalls,
    readAdminAgentAccessGrants,
    readAdminAgentAccessUsers,
    type AgentAccessAccountState,
    type AgentAccessCall,
    type AgentAccessCallDays,
    type AgentAccessGrant,
    type AgentAccessGrantState,
    type AgentAccessResult,
    type AgentAccessTotals,
    type AgentAccessUser,
    type AgentAccessUserPage,
  } from '@/api/adminAgentAccessApi';
  import AdminDataPage from '@/components/admin/AdminDataPage.vue';
  import AdminRequestTrace from '@/components/admin/AdminRequestTrace.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import type { Column } from '@/components/base/BasicComponents/BTable/config';
  import { useAdminCursorList } from '@/composables/useAdminCursorList';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import icon from '@/config/icon.ts';
  import { formatAdminDateTime } from '@/utils/adminDateTime';
  import { getMcpOutcomeLabelKey } from '@/utils/apiLogPresentation';
  import AgentAccessRecords from './AgentAccessRecords.vue';

  import { useRouter } from 'vue-router';
  import { useAssistantRoot } from '../aiOperations/assistantRoot';
  import { useReportLabels } from '../aiOperations/useReport';
  import McpQuality from './McpQuality.vue';
  const root = useAssistantRoot(),
    router = useRouter(),
    { label } = useReportLabels();
  const section = ref('access'),
    detail = ref(false),
    quality = ref<InstanceType<typeof McpQuality>>();
  const sections = computed(() => ['access', 'quality'].map((key) => ({ key, label: label(key) })));
  function catalog(tool?: string) {
    if (root.value)
      void router.push({ path: (mobile.value ? '/' : '/admin/') + 'aiCapabilities', query: tool ? { mcp: tool } : {} });
  }
  function closeDetail() {
    quality.value?.close();
  }
  function refresh() {
    if (section.value === 'quality') quality.value?.reload();
    else {
      appliedSearch = undefined;
      reloadUsers();
    }
  }
  const { t, n, locale } = useI18n();
  const mobile = useMobileLayout();
  const keyword = ref('');
  const accountState = ref<AgentAccessAccountState>('all');
  const overview = ref<AgentAccessTotals>();
  const selected = ref<AgentAccessUser | null>(null);
  const activeTab = ref('grants');
  const grantId = ref('all');
  const days = ref<AgentAccessCallDays>(7);
  const callResult = ref<AgentAccessResult>('all');
  const backButton = ref<InstanceType<typeof BButton> | null>(null);
  const usersPanel = ref<HTMLElement>();
  const users = useAdminCursorList<AgentAccessUser, AgentAccessUserPage>({
    request: (cursor, _limit, options) =>
      readAdminAgentAccessUsers(keyword.value.trim(), accountState.value, cursor, options),
    onPage: (page) => {
      if (page.overview) overview.value = page.overview;
    },
  });
  const grants = useAdminCursorList<AgentAccessGrant>({
    request: (cursor, _limit, options) => readAdminAgentAccessGrants(selected.value!.id, cursor, options),
  });
  const calls = useAdminCursorList<AgentAccessCall>({
    request: (cursor, _limit, options) =>
      readAdminAgentAccessCalls(
        {
          userId: selected.value!.id,
          grantId: grantId.value === 'all' ? undefined : grantId.value,
          days: days.value,
          result: callResult.value,
        },
        cursor,
        options,
      ),
  });

  const metrics = computed(() =>
    (['users', 'connected', 'pending'] as const).map((key) => ({ key, value: overview.value?.[key] })),
  );
  const tabOptions = computed(() => ['grants', 'calls'].map((key) => ({ key, label: t('adminAgentAccess.' + key) })));
  const accountOptions = computed(() =>
    ['all', 'connected', 'pending', 'inactive'].map((value) => ({
      value,
      label: t('adminAgentAccess.accountFilters.' + value),
    })),
  );
  const dayOptions = computed(() => [
    ...[7, 30].map((value) => ({ value, label: t('adminAgentAccess.days', { days: value }) })),
    { value: 'all', label: t('adminAgentAccess.allRetainedCalls') },
  ]);
  const resultOptions = computed(() => [
    { value: 'all', label: t('adminAgentAccess.allResults') },
    { value: 'ok', label: t('adminAgentAccess.success') },
    { value: 'error', label: t('adminAgentAccess.failure') },
  ]);
  const grantsById = computed(() => new Map(grants.items.value.map((grant) => [grant.id, grant])));
  const grantOptions = computed(() => [
    { value: 'all', label: t('adminAgentAccess.allGrants') },
    ...grants.items.value.map((grant) => ({ value: grant.id, label: grantLabel(grant) + ' ' + shortId(grant.id) })),
  ]);
  const column = (key: string): Column => ({
    key,
    title: t('adminAgentAccess.columns.' + key),
    ellipsis: false,
  });
  const userColumns = computed(() => ['user', 'counts', 'lastCall', 'action'].map(column));
  const grantColumns = computed(() => ['grant', 'state', 'expires', 'lastCall', 'action'].map(column));
  const callColumns = computed(() =>
    ['tool', 'grant', 'result', 'time', 'duration', ...(mobile.value ? ['request'] : [])].map(column),
  );

  const userLabel = (user: AgentAccessUser) => user.alias || t('adminAgentAccess.unnamedUser');
  const grantLabel = (grant: AgentAccessGrant) => grant.displayName || t('adminAgentAccess.unnamedGrant');
  const shortId = (value: string) => '…' + value.slice(-8);
  const time = (value: string | null, includeSeconds = false) =>
    formatAdminDateTime(value, locale.value, { includeSeconds });
  const lastCallTime = (value: string | null) => (value ? time(value, true) : t('adminAgentAccess.noCallRecorded'));

  function callGrantLabel(value: string | null) {
    if (!value) return t('adminAgentAccess.unattributed');
    const grant = grantsById.value.get(value);
    return grant ? grantLabel(grant) : t('adminAgentAccess.unnamedGrant');
  }

  function toolLabel(row: AgentAccessCall) {
    if (row.tool === 'tools/call') return t('adminAgentAccess.rejectedCall');
    return (locale.value.startsWith('zh') && row.toolTitle) || row.tool;
  }

  function grantTone(state: AgentAccessGrantState) {
    if (state === 'connected') return 'success';
    return state === 'pending' || state === 'issued' ? 'pending' : 'neutral';
  }

  function retry(
    list:
      | Pick<typeof users, 'items' | 'loadMore' | 'reload'>
      | Pick<typeof grants, 'items' | 'loadMore' | 'reload'>
      | Pick<typeof calls, 'items' | 'loadMore' | 'reload'>,
  ) {
    if (list.items.value.length) void list.loadMore();
    else void list.reload();
  }

  let appliedSearch: string | undefined;
  function reloadUsers() {
    if (!root.value || section.value !== 'access') return;
    const key = JSON.stringify([keyword.value.trim(), accountState.value]);
    if (appliedSearch === key) return;
    appliedSearch = key;
    overview.value = undefined;
    void users.reload();
  }

  function openUser(user: AgentAccessUser) {
    selected.value = user;
    activeTab.value = 'grants';
    grantId.value = 'all';
    days.value = 7;
    callResult.value = 'all';
    void grants.reload();
    void nextTick(() => backButton.value?.$el.focus());
  }

  function closeUser() {
    const previous = selected.value?.id;
    selected.value = null;
    grants.cancel();
    calls.cancel();
    void nextTick(() =>
      usersPanel.value?.querySelector<HTMLElement>('[data-owner-id="' + CSS.escape(previous || '') + '"]')?.focus(),
    );
  }

  function openGrantCalls(id: string) {
    grantId.value = id;
    days.value = 'all';
    callResult.value = 'all';
    activeTab.value = 'calls';
    void nextTick(() => document.querySelector<HTMLElement>('.agent-access-tabs [aria-selected="true"]')?.focus());
  }

  watch(keyword, (_value, _previous, onCleanup) => {
    const timer = setTimeout(reloadUsers, 260);
    onCleanup(() => clearTimeout(timer));
  });
  watch([activeTab, grantId, days, callResult], () => {
    if (selected.value && activeTab.value === 'calls') void calls.reload();
  });
  watch(
    [root, section],
    ([owner], [previous]) => {
      if (owner !== previous) {
        keyword.value = '';
        accountState.value = 'all';
        grantId.value = 'all';
      }
      selected.value = null;
      overview.value = undefined;
      detail.value = false;
      for (const list of [users, calls, grants]) {
        list.cancel();
        list.items.value = [];
      }
      appliedSearch = undefined;
      reloadUsers();
    },
    { immediate: true, flush: 'sync' },
  );
</script>

<style lang="less" scoped>
  @import '../aiOperations/report.less';
  .account-list :deep(.agent-mobile-fields) {
    align-items: center;
    gap: .ui-space(6px) [];
    .is-wide {
      grid-column: 1;
      grid-row: 1;
    }
    .is-action {
      grid-column: 2;
      grid-row: 1;
    }
  }
  .account-list .agent-access-time {
    font-size: .ui-font(13px) [];
  }

  .agent-access-panel {
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-12, 12px);
    background: var(--card-background);
    min-width: 0;
  }

  .agent-access-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
  }

  .agent-access-activity-hint {
    margin: 0;
    padding: var(--ui-space-8, 8px) var(--ui-space-14, 14px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .agent-access-section-title h3 {
    margin: 0;
    font-size: var(--ui-font-16, 16px);
  }

  .agent-access-section-title {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-8, 8px);
  }

  .agent-access-controls {
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    align-items: end;
    min-width: 0;
    gap: var(--ui-space-8, 8px);
  }

  .agent-access-controls label {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }

  .agent-access-search {
    min-width: 0;
    width: 100%;
  }
  .agent-access-user-controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    width: 100%;
    flex: 1 1 100%;
  }
  .agent-access-select {
    max-width: 100%;
    width: var(--ui-layout-160, 160px);
    min-width: var(--ui-layout-112, 112px);
  }
  .agent-access-call-bar .agent-access-select {
    width: var(--ui-layout-112, 112px);
  }
  .agent-access-call-bar label:first-child .agent-access-select {
    width: var(--ui-layout-200, 200px);
  }
  .agent-access-tabs {
    padding-inline: var(--ui-space-14, 14px);

    :deep(.tab.is-active) {
      color: var(--workspace-purple-text);
      font-weight: 600;
    }
  }

  .agent-access-detail-meta {
    margin: 0 0 var(--ui-space-10, 10px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    overflow-wrap: anywhere;
  }

  .agent-access-identity {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }

  .agent-access-avatar {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    border-radius: var(--ui-space-8, 8px);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-weight: 600;
  }

  .agent-access-value {
    display: grid;
    justify-items: start;
    min-width: 0;
    overflow-wrap: anywhere;
    white-space: normal;
    gap: var(--ui-space-2, 2px);
  }

  .agent-access-value small,
  .agent-access-secondary {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .agent-access-time {
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    white-space: normal;
  }
</style>
