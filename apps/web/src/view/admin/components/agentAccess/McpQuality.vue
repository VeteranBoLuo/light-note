<template>
  <div class="stack quality">
    <p v-if="failed" role="alert"
      >{{ label('error') }} <BButton @click="reload">{{ label('again') }}</BButton></p
    >
    <p v-else-if="!data" role="status">{{ label('loading') }}</p>
    <template v-else>
      <div v-if="!detail" class="report-values panel">
        <div
          ><small>{{ mobile ? label('calls') : label('outside') + ' · ' + period }}</small
          ><strong>{{ n(total.calls) }}</strong></div
        >
        <div
          ><small>{{ label('rate') }}</small
          ><strong>{{ rate(total) }}</strong></div
        >
        <div
          ><small>{{ label('failures') }}</small
          ><strong>{{ n(total.failed) }}</strong></div
        >
      </div>
      <div class="report-grid">
        <section v-if="!detail" class="panel stack">
          <div class="report-head"
            ><h3>{{ label('toolTitle') }}</h3>
            <BSelect
              v-model:value="days"
              class="choice"
              :options="periods"
              :aria-label="t('adminAgentAccess.period')"
            />
          </div>
          <div class="report-head">
            <BInput v-model:value="term" :placeholder="label('searchTool')" :aria-label="label('searchTool')" clearable>
              <template #prefix><SvgIcon :src="icon.navigation.search" size="15" /></template>
            </BInput>
            <BSelect v-model:value="sort" class="choice" :options="sorts" :aria-label="label('toolTitle')" />
          </div>
          <div v-if="!rows.length" role="status"
            >{{ label('none') }} <BButton v-if="term" type="text" @click="term = ''">{{ label('reset') }}</BButton></div
          >
          <div v-else>
            <div class="report-line report-legend"
              ><span>{{ label('tool') }}</span
              ><span v-if="!mobile">{{ label('calls') }}</span
              ><span>{{ label('rate') }}</span
              ><span>{{ label('failures') }}</span></div
            >
            <BButton
              v-for="row in rows"
              :key="row.tool"
              type="text"
              class="list-button"
              :class="{ selected: !mobile && current === row }"
              :data-current="current === row"
              :aria-pressed="!mobile && current === row"
              @click="open(row)"
            >
              <span class="report-line">
                <span
                  ><strong>{{ title(row) }}</strong
                  ><small v-if="!mobile && title(row) !== row.tool">{{ row.tool }}</small>
                  <small v-if="mobile">{{ n(row.calls) }} · {{ mean(row) }}</small></span
                >
                <span v-if="!mobile"
                  >{{ n(row.calls) }}<small>{{ mean(row) }}</small></span
                >
                <strong>{{ rate(row) }}</strong
                ><strong :class="{ warning: row.failed }">{{ n(row.failed) }} ›</strong>
              </span>
            </BButton>
          </div>
          <small>{{ label('scope') }}</small>
        </section>
        <div v-if="current && (!mobile || detail)" class="stack">
          <div v-if="detail" class="bar"
            ><BButton ref="back" type="text" :leading-icon="icon.arrow_left" @click="close">{{
              label('quality')
            }}</BButton
            ><small>{{ period }}</small></div
          >
          <section class="panel stack tool-detail">
            <div class="bar"
              ><div
                ><h3>{{ title(current) }}</h3
                ><small>{{ current.tool }}</small></div
              ><BChip tone="neutral">{{ label('outside') }}</BChip></div
            >
            <div class="report-box">
              <div class="bar"
                ><strong>{{ label('succeeded', { count: n(current.calls - current.failed) }) }}</strong
                ><strong>{{ label('failed', { count: n(current.failed) }) }}</strong></div
              >
              <small>{{ t('adminAgentAccess.callsCount', { count: n(current.calls) }) }} · {{ mean(current) }}</small>
            </div>
            <div class="bar"
              ><h4>{{ label('daily') }}</h4
              ><small>{{ data.dates[0].slice(5) }} – {{ data.dates.at(-1)?.slice(5) }}</small></div
            >
            <div class="days" :class="{ month: days === 30 }" role="list">
              <div
                v-for="(count, i) in current.daily"
                :key="data.dates[i]"
                role="listitem"
                :aria-label="data.dates[i] + ' · ' + count"
              >
                <strong>{{ n(count) }}</strong>
                <i :style="{ height: (count / Math.max(1, ...current.daily)) * 60 + '%' }"></i>
                <small>{{ data.dates[i].slice(-2) }}</small>
              </div>
            </div>
            <div class="group">
              <h4>{{ label('reasons') }}</h4>
              <small v-if="!current.failed">{{ label('noErrors') }}</small>
              <div class="bar" v-for="item in current.reasons" :key="item.code">
                <small>{{ t(getMcpOutcomeLabelKey(item.code)) }} · {{ item.code }}</small
                ><strong>{{ n(item.count) }}</strong>
              </div>
            </div>
            <div class="group">
              <div class="bar"
                ><h4>{{ label('related') }}</h4
                ><BButton size="small" type="text" trailing-chevron @click="emit('grants')">{{
                  label('grants')
                }}</BButton></div
              >
              <p>{{ states.map((s) => t('adminAgentAccess.states.' + s) + ' ' + n(current!.grants[s])).join(' · ') }}</p
              ><small>{{ label('unique') }}</small>
            </div>
            <div class="group">
              <div class="bar">
                <BButton
                  v-if="current.registered"
                  type="text"
                  trailing-chevron
                  @click="emit('catalog', current.tool)"
                  >{{ label('contract') }}</BButton
                >
                <BButton type="text" trailing-chevron @click="emit('catalog')">{{ label('catalog') }}</BButton>
              </div>
              <small>{{ label(current.registered ? 'check' : 'former') }}</small>
            </div>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, nextTick, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { getMcpOutcomeLabelKey } from '@/utils/apiLogPresentation';
  import { useReport, useReportLabels } from '../aiOperations/useReport';
  const states = ['connected', 'pending', 'revoked', 'expired'] as const;
  type Count = { calls: number; failed: number };
  type Tool = Count & {
    tool: string;
    toolTitle: string | null;
    registered: boolean;
    avgMs: number | null;
    daily: number[];
    reasons: { code: string; count: number }[];
    grants: Record<(typeof states)[number], number>;
  };
  const emit = defineEmits<{ catalog: [tool?: string]; grants: [] }>();
  const detail = defineModel<boolean>('detail', { required: true });
  const { t, n, locale } = useI18n(),
    { label, periods } = useReportLabels(),
    mobile = useMobileLayout();
  const term = ref(''),
    sort = ref('byFailures'),
    days = ref(7),
    selected = ref('');
  const { data, failed, reload } = useReport<{ items: Tool[]; dates: string[] }>('admin/agent-access/quality', () => ({
    days: days.value,
  }));
  const period = computed(() => t('adminAgentAccess.days', { days: days.value }));
  const sorts = computed(() => ['byFailures', 'byCalls', 'byRate'].map((value) => ({ value, label: label(value) })));
  const title = (row: Tool) =>
    row.tool === 'tools/call'
      ? t('adminAgentAccess.rejectedCall')
      : (locale.value.startsWith('zh') && row.toolTitle) || row.tool;
  const mean = (row: Tool) => (row.avgMs === null ? '—' : label('mean', { ms: n(row.avgMs) }));
  const rate = (row: Count) => (row.calls ? (((row.calls - row.failed) * 100) / row.calls).toFixed(1) + '%' : '—');
  const total = computed(() =>
    (data.value?.items ?? []).reduce(
      (acc, row) => ({ calls: acc.calls + row.calls, failed: acc.failed + row.failed }),
      { calls: 0, failed: 0 },
    ),
  );
  const rows = computed(() =>
    (data.value?.items ?? [])
      .filter((row) => (title(row) + ' ' + row.tool).toLowerCase().includes(term.value.trim().toLowerCase()))
      .sort(
        (a, b) =>
          (sort.value === 'byRate'
            ? b.failed / b.calls - a.failed / a.calls
            : sort.value === 'byCalls'
              ? b.calls - a.calls
              : b.failed - a.failed) ||
          b.calls - a.calls ||
          a.tool.localeCompare(b.tool),
      ),
  );
  const current = computed(() => rows.value.find((row) => row.tool === selected.value) ?? rows.value[0]);
  const back = ref<InstanceType<typeof BButton>>();
  function open(row: Tool) {
    selected.value = row.tool;
    if (mobile.value) {
      detail.value = true;
      void nextTick(() => back.value?.$el.focus());
    }
  }
  function close() {
    detail.value = false;
    void nextTick(() =>
      document
        .querySelector<HTMLElement>('.quality [aria-pressed="true"],.quality .list-button[data-current="true"]')
        ?.focus(),
    );
  }
  watch([days, term, sort, mobile], () => {
    selected.value = '';
    detail.value = false;
  });
  defineExpose({ reload, close });
</script>
<style lang="less" scoped>
  @import '../aiOperations/report.less';
  .report-line {
    grid-template-columns: minmax(0, 1.4fr) 1fr 0.65fr 0.55fr;
  }
  .warning {
    color: var(--warning-color, var(--text-color));
  }
  .group {
    border-top: 1px solid var(--surface-border-color);
    padding-top: .ui-space(12px) [];
    line-height: 1.8;
  }
  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: .ui-space(4px) [];
    > div {
      height: .ui-layout(96px) [];
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: end;
      gap: .ui-space(4px) [];
      font-size: .ui-font(12px) [];
    }
    i {
      display: block;
      width: 60%;
      max-width: .ui-layout(24px) [];
      background: var(--workspace-purple-text);
      border-radius: 4px 4px 0 0;
    }
    &.month {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }
  @media (max-width: 767px) {
    .report-line {
      grid-template-columns: minmax(0, 1fr) 24% 18%;
    }
  }
</style>
