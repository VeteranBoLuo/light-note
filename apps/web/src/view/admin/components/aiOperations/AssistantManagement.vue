<template>
  <AdminDataPage
    v-if="rootId"
    class="assistant-admin"
    layout="scroll"
    appearance="workspace"
    :title="label('title')"
    :subtitle="label('only')"
  >
    <template #actions>
      <BButton :leading-icon="icon.infrastructure.refresh" :loading="busy" :disabled="open" @click="load">{{
        label('refresh')
      }}</BButton>
    </template>
    <p v-if="error" role="alert">{{ label('failure') }}</p>
    <p v-else-if="!data" role="status">{{ label('loading') }}</p>
    <template v-if="data">
      <BCard class="hero" padding="20px" radius="14px">
        <div class="mark"><SvgIcon :src="icon.ai.ask" size="24" /></div>
        <div>
          <div class="name"
            ><h2>{{ label('assistant') }}</h2
            ><BChip :tone="active ? 'success' : 'neutral'">{{ label(pilotStatus) }}</BChip></div
          >
          <small>{{ label('official', { n: data.members.length }) }}</small>
        </div>
        <div class="commands">
          <BButton
            v-if="data.ready && (data.enabled || data.members.length)"
            :disabled="busy || (!data.enabled && !canResume)"
            :leading-icon="data.enabled ? icon.ai.pause : icon.ai.play"
            @click="edit(data.enabled ? 'pause' : 'resume', $event)"
          >
            {{ label(data.enabled ? 'pause' : 'resume') }}
          </BButton>
          <BButton
            type="primary"
            :disabled="busy || !data.ready || !accounts.length"
            @click="edit('members', $event)"
            >{{ label('manage') }}</BButton
          >
        </div>
      </BCard>
      <p v-if="notice" class="notice" role="status">{{ label(notice) }}</p>
      <p v-if="saved" role="status">{{ label('saved') }}</p>
      <BTabs v-model:active-tab="tab" :options="tabs" />
      <div v-if="tab === 'rules'" class="rules">
        <BCard padding="20px" radius="14px">
          <h3
            >{{ label('capabilities')
            }}<small>{{ active && writeOpen ? writeLabel(data.writeState) : label('readOnly') }}</small></h3
          >
          <div v-for="key in capabilities" :key="key" class="row">
            <div
              ><strong>{{ label(key) }}</strong
              ><small>{{ label(key + 'Desc') }}</small></div
            >
            <BChip :tone="active ? 'success' : 'neutral'">{{ label(active ? 'available' : 'pending') }}</BChip>
          </div>
          <div class="row writes">
            <div>
              <strong>{{ label('write') }}</strong>
              <small>{{
                autoPilot ? label('approvalOrAuto') : writeLabel(data.writeState) + ' · ' + label('writeDesc')
              }}</small>
            </div>
            <BButton
              v-if="data.enabled && (writeOpen || data.writeState === 'paused')"
              :disabled="busy || (!writeOpen && !canResume)"
              @click="edit(writeOpen ? 'pause_writes' : 'resume_writes', $event)"
              >{{ label(writeOpen ? 'pause_writes' : 'resume_writes') }}</BButton
            >
          </div>
          <div v-if="autoPilot" class="row writes">
            <div>
              <strong>{{ writeLabel(data.writeState) }}</strong>
              <small>{{ label('autoScope') }}</small>
            </div>
            <BButton
              :disabled="busy || (autoPaused && !canResume)"
              @click="edit(autoPaused ? 'resume_auto' : 'pause_auto', $event)"
              >{{ label(autoPaused ? 'resume_auto' : 'pause_auto') }}</BButton
            >
          </div>
        </BCard>
        <div class="details">
          <BCard v-for="card in details" :key="card.key" padding="20px" radius="14px">
            <h3
              >{{ label(card.key) }}<small>{{ label(card.meta) }}</small></h3
            >
            <div v-for="[key, value] in card.rows" :key="key" class="pair"
              ><span>{{ label(key) }}</span
              ><strong>{{ value }}</strong></div
            >
            <small v-if="card.key === 'privacy'" class="privacy">{{ label('private') }}</small>
          </BCard>
        </div>
      </div>
      <BCard v-else-if="tab === 'members'" padding="20px">
        <BInput v-model:value="search" :placeholder="label('searchUser')" />
        <p v-if="!members.length">{{ label(data.members.length ? 'noMatches' : 'empty') }}</p>
        <div v-for="person in members" :key="person.id" class="row">
          <div
            ><strong>{{ person.name }}</strong
            ><small>{{ person.id }}</small></div
          >
          <BChip :tone="!person.eligible ? 'pending' : active ? 'success' : 'neutral'">{{
            label(!person.eligible ? 'removed' : active ? 'active' : 'paused')
          }}</BChip>
        </div>
      </BCard>
      <BCard v-else padding="20px">
        <p v-if="!data.versions.length">{{ label('none') }}</p>
        <div v-for="item in data.versions" :key="item.revision" class="row">
          <div>
            <strong>{{ label('version', { n: item.revision }) }} · {{ date(item.createdAt) }}</strong>
            <small>{{ item.reason }} · {{ label('operator') }} {{ item.operator }}</small>
            <small
              >{{ label('official', { n: item.count }) }} · {{ item.tokenLimit.toLocaleString() }} tokens ·
              {{ label(item.enabled ? 'active' : 'paused') }} · {{ writeLabel(item.writeState) }}</small
            >
          </div>
          <BChip :tone="item.revision === data.revision ? 'success' : 'neutral'">{{
            label(item.revision === data.revision ? 'current' : 'previous')
          }}</BChip>
        </div>
      </BCard>
      <PilotDrawer
        :key="rootId"
        :open="open"
        :action="action"
        :data="data"
        @close="open = false"
        @closed="restore"
        @reload="finish(false)"
        @saved="finish(true)"
      />
    </template>
  </AdminDataPage>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { useI18n } from 'vue-i18n';
  import AdminDataPage from '@/components/admin/AdminDataPage.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import PilotDrawer from './PilotDrawer.vue';
  import { useAssistantRoot } from './assistantRoot';
  import { readPilot, roster, type Pilot, type Action } from './pilot';

  const { t, locale } = useI18n();
  const label = (key: string, values: Record<string, number> = {}) => t('assistantAdmin.' + key, values);
  const date = (time: number | null) =>
    time ? new Date(time).toLocaleString(locale.value, { timeZone: 'Asia/Shanghai', hour12: false }) : '—';
  const rootId = useAssistantRoot();
  const capabilities = ['todo', 'find', 'search', 'read'];
  const data = ref<Pilot | null>(null);
  const autoPaused = computed(() => data.value?.writeState === 'auto_paused');
  const autoPilot = computed(() => autoPaused.value || data.value?.writeState === 'auto_pilot');
  const writeOpen = computed(() => data.value?.writeState === 'approval' || autoPilot.value);
  const writeLabel = (state: Pilot['writeState']) =>
    label(state === 'unavailable' ? 'writesClosed' : state === 'paused' ? 'writesPaused' : state);
  const tab = ref('rules'),
    search = ref(''),
    action = ref<Action>('members');
  const busy = ref(false),
    error = ref(false),
    open = ref(false),
    saved = ref(false);
  const accounts = computed(() => (data.value ? roster(data.value) : []));
  const selected = computed(() => accounts.value.filter((a) => data.value?.members.includes(a.id)));
  const members = computed(() =>
    selected.value.filter((a) => (a.name + ' ' + a.id).toLowerCase().includes(search.value.trim().toLowerCase())),
  );
  const canResume = computed(() => selected.value.length && selected.value.every((a) => a.eligible));
  const active = computed(() => Boolean(data.value?.enabled && selected.value.some((a) => a.eligible)));
  const pilotStatus = computed(() => {
    if (!data.value?.ready || !data.value.members.length) return 'pending';
    if (!data.value.enabled) return 'paused';
    return active.value ? 'active' : 'restricted';
  });
  const notice = computed(() =>
    !data.value?.ready
      ? 'unavailable'
      : selected.value.some((a) => !a.eligible)
        ? 'ineligible'
        : !accounts.value.length
          ? 'noAccounts'
          : !selected.value.length
            ? 'empty'
            : '',
  );
  const tabs = computed(() =>
    ['rules', 'members', 'versions'].map((key) => ({
      key,
      label: label(key),
      ...(key === 'members' ? { badge: selected.value.length } : {}),
    })),
  );
  const details = computed(() => {
    const p = data.value;
    if (!p) return [];
    return [
      {
        key: 'limits',
        meta: 'fixed',
        rows: [
          ['revision', p.revision ? '#' + p.revision : '—'],
          ['verification', p.verifiedRevision ? label('verified', { n: p.verifiedRevision }) : label('unverified')],
          ['model', p.model],
          ['time', label('seconds', { n: p.seconds })],
          ['calls', p.rounds + ' / ' + p.calls],
          ['budget', p.tokenLimit ? p.tokenLimit.toLocaleString() + ' tokens' : '—'],
          ['expiry', date(p.expiresAt)],
        ],
      },
      {
        key: 'privacy',
        meta: 'readOnly',
        rows: [
          ['conversation', label('single')],
          ['context', label('compress')],
          ['memory', label('personal')],
        ],
      },
    ];
  });
  let sequence = 0;
  let focus: HTMLElement | null = null;
  async function load() {
    if (!rootId.value || open.value) return;
    const ticket = ++sequence,
      owner = rootId.value;
    busy.value = true;
    error.value = false;
    try {
      const result = await readPilot();
      if (sequence === ticket && owner === rootId.value) data.value = result;
    } catch {
      if (sequence === ticket) {
        data.value = null;
        error.value = true;
      }
    } finally {
      if (sequence === ticket) busy.value = false;
    }
  }
  function edit(next: Action, event: MouseEvent) {
    if (!rootId.value || busy.value || open.value) return;
    focus = event.currentTarget as HTMLElement;
    action.value = next;
    saved.value = false;
    open.value = true;
  }
  function restore() {
    focus?.focus();
    focus = null;
  }
  function finish(success: boolean) {
    open.value = false;
    saved.value = success;
    search.value = '';
    void load();
  }
  watch(
    rootId,
    () => {
      sequence++;
      data.value = null;
      focus = null;
      open.value = busy.value = saved.value = error.value = false;
      tab.value = 'rules';
      search.value = '';
      void load();
    },
    { immediate: true, flush: 'sync' },
  );
  onBeforeUnmount(() => {
    sequence++;
  });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .assistant-admin {
    @media (min-width: 1061px) {
      :deep(.admin-data-page__surface) {
        padding: .ui-space(24px) [] .ui-space(32px) [];
      }
      :deep(.admin-data-page__heading-copy) {
        display: flex;
        align-items: center;
        gap: .ui-space(12px) [];
      }
      :deep(.admin-data-page__subtitle) {
        margin: 0;
        padding-left: .ui-space(12px) [];
        border-left: 1px solid var(--surface-border-color);
      }
    }
    background: var(--surface-panel-bg);
    color: var(--text-color);
    font-size: .ui-font(14px) [];
    :deep(.admin-data-page__surface) {
      background: transparent;
    }
    :deep(.card-container) {
      min-width: 0;
      border: 1px solid var(--surface-border-color);
      background: var(--surface-card-bg);
      box-shadow: none;
    }
  }
  .hero,
  .commands,
  .name,
  .row,
  .pair,
  h3,
  .mark {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
  }
  .hero,
  .commands,
  .name {
    flex-wrap: wrap;
  }
  .hero {
    gap: .ui-space(16px) [];
  }
  .mark {
    justify-content: center;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    width: .ui-layout(52px) [];
    height: .ui-layout(52px) [];
    border-radius: 14px;
  }
  .commands {
    margin-left: auto;
  }
  h2,
  h3,
  p {
    margin: 0;
  }
  h2 {
    font-size: .ui-font(18px) [];
  }
  h3 {
    font-size: .ui-font(16px) [];
    margin-bottom: .ui-space(8px) [];
  }
  h3 small {
    margin: 0 0 0 auto;
  }
  small {
    display: block;
    font-size: .ui-font(13px) [];
    color: var(--desc-color);
    font-weight: 400;
    margin-top: .ui-space(4px) [];
    line-height: 1.6;
  }
  .rules,
  .details {
    display: grid;
    gap: .ui-space(16px) [];
    align-content: start;
  }
  .rules {
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  }
  .row,
  .pair {
    justify-content: space-between;
    overflow-wrap: anywhere;
    line-height: 1.5;
  }
  .row {
    padding: .ui-space(18px) [] 0;
  }
  .row + .row,
  .privacy {
    border-top: 1px solid var(--surface-divider-color);
  }
  .writes {
    flex-wrap: wrap;
  }
  .row :deep(.b-chip) {
    flex: none;
  }
  .pair {
    padding: .ui-space(7px) [] 0;
    color: var(--desc-color);
  }
  .pair strong {
    color: var(--text-color);
    text-align: right;
    font-weight: 550;
  }
  .privacy {
    padding-top: .ui-space(12px) [];
    margin-top: .ui-space(8px) [];
  }
  .notice {
    color: var(--sub-text-color);
  }
  @media (max-width: 1060px) {
    .rules {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 640px) {
    .hero {
      gap: .ui-space(12px) [];
    }
    .commands {
      width: 100%;
      margin: 0;
    }
    .commands > * {
      flex: 1;
    }
    .pair {
      flex-wrap: wrap;
    }
  }
</style>
