<template>
  <BModalSheet
    v-model:visible="open"
    :title="l('archiveIssues', { n: total })"
    width="min(var(--ui-layout-680,680px), 92vw)"
    :close-disabled="sending"
  >
    <div class="notice">
      <SvgIcon :src="icon.message.info" size="18" />
      <div>
        <strong>{{ l(!total ? 'archiveEmpty' : total === skipped ? 'archiveIneligible' : 'archiveRetryHint') }}</strong>
        <p v-if="total">
          <template v-if="total > skipped">{{
            l('archiveTotals', { auto: automatic, other: total - automatic - skipped })
          }}</template>
          {{ skipped && total > skipped ? l('archiveExcluded', { n: skipped }) : '' }}
          {{ l(total === skipped ? 'archiveSkippedHint' : 'archiveRetryFree') }}
        </p>
      </div>
    </div>
    <div v-if="total" class="groups">
      <BButton
        v-for="g in groups"
        :key="g.id"
        type="text"
        tone="muted"
        size="small"
        :aria-pressed="group === g.id"
        :disabled="sending"
        @click="group = g.id"
        >{{ l(g.label) }} <span>{{ g.count }}</span></BButton
      >
    </div>
    <BInput
      v-if="total"
      v-model:value="query"
      :disabled="sending"
      :maxlength="96"
      :placeholder="l('archiveQuery')"
      :aria-label="l('archiveQuery')"
    />
    <div ref="list" class="entries" v-if="total" :aria-busy="pending">
      <article v-for="item in items" :key="item.id">
        <div class="symbol" :class="item.group"><SvgIcon :src="symbols[item.group]" size="18" /></div>
        <div class="name">
          <strong :title="item.title">{{ item.title || l('unavailable') }}</strong>
          <small v-if="item.atTime">{{ date(item.atTime) }}</small>
        </div>
        <div class="why">
          <span>{{ reason(item.reason) }}</span>
          <small>{{
            item.retry && item.attempts && item.group === 'network'
              ? l('archiveRetryAttempts', { n: item.attempts })
              : hint(item.reason)
          }}</small>
        </div>
        <BButton
          v-if="item.retry"
          type="text"
          :disabled="sending || pending"
          :aria-label="l('retry') + ' ' + item.title"
          @click="submit([item.retry])"
          >{{ l('retry') }}</BButton
        >
      </article>
      <BLoading v-if="pending" inline loading delayed />
      <BButton v-else-if="failed" type="text" @click="load(items.length > 0)">{{ l('retryLabel') }}</BButton>
      <p v-else-if="!items.length">{{ l('archiveNoMatch') }}</p>
      <BButton v-else-if="more" type="text" :disabled="sending" @click="load(true)">{{ l('more') }}</BButton>
    </div>
    <template #footer>
      <BModalActions v-if="batch.length">
        <template #hint
          >{{ l('archiveRetryScope')
          }}{{
            batch.length === MAX_EXPLICIT_RESOURCE_SELECTION ? ' · ' + l('archiveRetryMax', { n: batch.length }) : ''
          }}</template
        >
        <BButton
          type="primary"
          :leading-icon="icon.infrastructure.refresh"
          :disabled="pending || failed || sending"
          @click="submit(batch)"
          >{{ l('archiveRetryBatch', { n: batch.length }) }}</BButton
        >
      </BModalActions>
    </template>
  </BModalSheet>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { MAX_EXPLICIT_RESOURCE_SELECTION } from '@lightnote/shared/resource-selection';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import {
    membershipService as api,
    type ArchivePage,
    type ArchiveIssue,
    type ArchiveTarget,
    type ArchiveFailure,
    type ArchiveGroup,
  } from '@/api/memberServices';
  import { parseServerTime } from '@/utils/publicResourceTime';
  import { useServiceText } from './serviceUi';
  import { useArchiveUi } from './archiveUi';

  const props = defineProps<{ failures: ArchiveFailure[]; refresh: () => Promise<void> }>();
  const open = defineModel<boolean>('visible', { default: false });
  const { l } = useServiceText();
  const { reason, hint, retry, sending } = useArchiveUi();
  const group = ref<ArchiveGroup | 'all'>('all'),
    query = ref(''),
    list = ref<HTMLElement>();
  const symbols = {
    network: icon.common.time,
    access: icon.account.lock,
    content: icon.bookmarkManage.snapshot,
    other: icon.message.warning,
  };
  const labels = {
    all: 'archiveAll',
    network: 'archiveNetwork',
    access: 'archiveAccess',
    content: 'archiveContent',
    other: 'archiveOther',
  } as const;
  const sum = (filter: (row: ArchiveFailure) => boolean) =>
    props.failures.reduce((n, row) => (filter(row) ? n + row.count : n), 0);
  const total = computed(() => sum(() => true));
  const automatic = computed(() => props.failures.reduce((n, row) => n + row.automatic, 0));
  const skipped = computed(() => sum((row) => row.skipped));
  const groups = computed(() =>
    (Object.keys(labels) as (keyof typeof labels)[])
      .map((id) => ({
        id,
        label: labels[id],
        count: sum((row) => id === 'all' || row.group === id),
      }))
      .filter((g) => g.count),
  );
  const items = ref<ArchiveIssue[]>([]),
    batch = ref<ArchiveTarget[]>([]);
  const more = ref(false),
    pending = ref(false),
    failed = ref(false);
  const date = (s: string) =>
    parseServerTime(s).toLocaleString(undefined, {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  let seq = 0,
    timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    ++seq;
    clearTimeout(timer);
  }
  onBeforeUnmount(cancel);
  watch(open, () => {
    group.value = 'all';
    query.value = '';
  });
  const signature = computed(() =>
    props.failures
      .map(({ reason, count }) => reason + ':' + count)
      .sort()
      .join(','),
  );
  watch(
    [open, group, query, signature],
    ([visible, g, q], old) => {
      cancel();
      items.value = [];
      batch.value = [];
      more.value = false;
      failed.value = false;
      pending.value = false;
      if (!visible || !total.value) return;
      if (!groups.value.some((x) => x.id === g)) {
        group.value = 'all';
        return;
      }
      pending.value = true;
      if (old?.[0] && q !== old[2]) timer = setTimeout(() => load(), 250);
      else void load();
    },
    { immediate: true },
  );
  async function load(append = false) {
    if (!open.value) return;
    const n = ++seq;
    pending.value = true;
    failed.value = false;
    const search = query.value.trim().slice(0, 96);
    const reasons = props.failures.filter((r) => group.value === 'all' || r.group === group.value).map((r) => r.reason);
    const matches = reasons.filter((code) =>
      (reason(code) + ' ' + hint(code)).toLowerCase().includes(search.toLowerCase()),
    );
    try {
      const page = await api<ArchivePage>('archiveIssues', {
        search,
        reasons,
        matches,
        offset: append ? items.value.length : 0,
      });
      if (n !== seq) return;
      if (!append) {
        batch.value = page.batch;
        if (list.value) list.value.scrollTop = 0;
      }
      items.value = append ? [...items.value, ...page.items] : page.items;
      more.value = page.more;
    } catch {
      if (n === seq) failed.value = true;
    } finally {
      if (n === seq) pending.value = false;
    }
  }
  async function submit(targets: ArchiveTarget[]) {
    if (pending.value || !(await retry(targets))) return;
    const prior = seq;
    pending.value = true;
    await props.refresh();
    // 新统计会刷新明细。若前后原因分布相同，仍需重新读取最新重试凭据。
    if (open.value && prior === seq) await load();
  }
</script>
<style scoped>
  .notice,
  .groups,
  article,
  .symbol {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .notice {
    background: var(--surface-panel-bg);
    border-radius: var(--ui-space-10, 10px);
    padding: var(--ui-space-12, 12px);
    align-items: flex-start;
    font-size: var(--ui-font-14, 14px);
  }
  .notice > :first-child {
    flex: none;
    color: var(--workspace-purple-text);
  }
  .notice p,
  small {
    display: block;
    color: var(--sub-text-color);
    margin: var(--ui-space-3, 3px) 0 0;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .groups {
    gap: var(--ui-space-4, 4px);
    flex-wrap: wrap;
  }
  .groups .b_btn,
  article .b_btn {
    font-size: var(--ui-font-13, 13px);
    min-width: 0;
    padding-inline: var(--ui-space-8, 8px);
  }
  .groups span {
    margin-inline-start: var(--ui-space-4, 4px);
    font-weight: 500;
    font-size: var(--ui-font-12, 12px);
  }
  .groups .b_btn[aria-pressed='true'] {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .entries {
    min-height: var(--ui-layout-100, 100px);
    height: var(--ui-layout-360, 360px);
    overflow: auto;
    overscroll-behavior: contain;
  }
  article {
    display: grid;
    grid-template-columns: auto minmax(0, 0.95fr) minmax(0, 1.1fr) auto;
    padding-block: var(--ui-space-12, 12px);
    min-height: var(--ui-space-72, 72px);
    font-size: var(--ui-font-14, 14px);
    overflow-wrap: anywhere;
  }
  article + article {
    border-top: 1px solid var(--workspace-border);
  }
  article .b_btn {
    color: var(--workspace-purple-text);
  }
  .symbol {
    justify-content: center;
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    border-radius: var(--ui-space-10, 10px);
    background: var(--surface-panel-bg);
    color: var(--warning-color);
  }
  .network {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .name strong {
    display: block;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
    font-weight: 600;
  }
  @media (max-width: 767px) {
    .entries {
      flex: 1 0 var(--ui-layout-100, 100px);
      height: auto;
    }
    .groups {
      justify-content: space-between;
    }
    .groups .b_btn {
      padding-inline: var(--ui-space-4, 4px);
      font-size: var(--ui-font-12, 12px);
      min-height: var(--ui-control-32, 32px);
    }
    article {
      grid-template-columns: auto minmax(0, 1fr) auto;
      row-gap: var(--ui-space-3, 3px);
    }
    article .b_btn {
      grid-area: 1/3/3/4;
      min-width: var(--ui-control-40, 40px);
      padding-inline: 0;
      min-height: var(--ui-control-40, 40px);
    }
    .name {
      display: flex;
      gap: var(--ui-space-6, 6px);
      align-items: center;
      min-width: 0;
    }
    .name small {
      margin: 0 0 0 auto;
      white-space: nowrap;
    }
    .symbol {
      grid-row: 1/3;
      width: var(--ui-layout-30, 30px);
      height: var(--ui-layout-30, 30px);
    }
    .why {
      grid-area: 2/2;
      font-size: var(--ui-font-13, 13px);
    }
  }
</style>
