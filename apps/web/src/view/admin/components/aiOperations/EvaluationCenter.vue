<template>
  <AdminDataPage
    v-if="root"
    class="center-page"
    layout="scroll"
    appearance="workspace"
    :title="label('evaluations')"
    :subtitle="label('historyOnly')"
  >
    <template #actions
      ><BButton :leading-icon="icon.infrastructure.refresh" :loading="busy" @click="load">{{
        label('refresh')
      }}</BButton></template
    >
    <p v-if="failed" role="alert">{{ label('failed') }}</p>
    <p v-else-if="!data" role="status">{{ label('loading') }}</p>
    <p v-else-if="!report">
      {{ label('missing') }}
      <BButton v-if="data.length" type="text" @click="batch = data[0].batch">{{ label('latestBatch') }}</BButton>
    </p>
    <div v-else class="stack">
      <div class="panel stack">
        <div class="bar"
          ><h3>{{ label(report.isolatedAutomatic ? 'autoTitle' : 'reportTitle') }} · {{ report.stage }}</h3
          ><BChip tone="pending">{{ label('hold') }}</BChip></div
        >
        <small
          >{{ report.date }} · {{ label('fixed') }} ·
          {{
            report.build
              .split('+sha256:')
              .map((v) => v.slice(0, 8))
              .join(' + ')
          }}</small
        >
        <div class="bar">
          <BButton type="text" trailing-chevron @click="expanded = !expanded">{{
            label(expanded ? 'hide' : 'build')
          }}</BButton>
          <div class="batches"
            ><BSelect
              v-model:value="batch"
              :aria-label="label('batch')"
              :options="data.map((r) => ({ value: r.batch, label: r.stage + ' · ' + r.date }))"
          /></div>
        </div>
        <div v-if="expanded" class="note-box">
          <p>{{ label('environment') }}</p
          ><small>{{ report.batch }} · {{ report.browserBatch }}</small> <small>{{ report.build }}</small
          ><small v-for="(value, key) in report.hashes" :key="key">{{ key }} SHA-256 · {{ value }}</small>
          <p>{{ label('unrecorded') }}</p>
        </div>
      </div>
      <div class="panel metrics">
        <div v-for="m in metrics" :key="m.key">
          <small>{{ label(m.key) }}</small
          ><strong>{{ m.count }}</strong
          ><span> / {{ m.total }}</span>
          <small>{{ m.key }}</small>
        </div>
        <div
          ><small>{{ label('live') }}</small
          ><strong>{{ label('untested') }}</strong></div
        >
      </div>
      <div class="report-grid">
        <div class="panel stack">
          <div class="tab-strip"><BTabs v-model:active-tab="group" :options="tabs" /></div>
          <div class="bar"
            ><h4>{{ label('cases') }} · {{ filtered.length }}</h4>
            <div class="result-select"
              ><BSelect v-model:value="status" :aria-label="label('results')" :options="statuses"
            /></div>
          </div>
          <div>
            <p v-if="!filtered.length" class="note-box">{{ label('none') }}</p>
            <BButton
              v-for="item in visible"
              :key="item.id"
              class="list-button"
              type="text"
              trailing-chevron
              @click="selected = item"
            >
              <small>{{ item.id }}</small
              ><span class="summary">{{ item.title }}</span
              ><BChip :tone="tone(item.status)">{{ label(item.status) }}</BChip>
            </BButton>
          </div>
          <div v-if="filtered.length" class="pager">
            <BButton size="small" type="text" :disabled="page === 0" @click="page--">{{ label('prev') }}</BButton>
            <small>{{ page * 6 + 1 }}–{{ page * 6 + visible.length }} / {{ filtered.length }}</small>
            <BButton size="small" type="text" :disabled="!hasNext" @click="page++">{{ label('next') }}</BButton>
          </div>
        </div>
        <div class="panel stack">
          <h4>{{ label('remaining') }}</h4>
          <div
            ><div v-for="k in ['live', 'matrix', 'catalog', 'auto']" :key="k" class="row">
              <span>{{ label(k) }}</span
              ><BChip :tone="k === 'live' ? 'pending' : 'neutral'">{{
                label(k === 'auto' ? automaticStatus : k === 'live' ? 'untested' : 'check')
              }}</BChip>
            </div></div
          >
          <p class="note-box attention">{{ label('notice') }}</p>
          <div
            ><BButton type="text" trailing-chevron @click="go('aiCapabilities')">{{ label('related') }}</BButton></div
          >
        </div>
      </div>
      <BDrawer
        :open="!!selected"
        :title="label('caseTitle')"
        :width="dimension(480, 'layout') + 'px'"
        mobile-full-screen
        body-padding="0"
        @close="selected = null"
      >
        <div v-if="selected" class="section stack">
          <div class="bar"
            ><h3>{{ selected.id }} · {{ selected.title }}</h3
            ><BChip :tone="tone(selected.status)">{{ label(selected.status) }}</BChip></div
          >
          <small>{{ selected.id.startsWith('D') ? report.browserBatch : report.batch }}</small>
          <h4>{{ label('expected') }}</h4
          ><p>{{ selected.expected }}</p> <h4>{{ label('actual') }}</h4
          ><p class="note-box">{{ selected.actual || label('missing') }}</p>
          <small>{{ label('notice') }}</small>
        </div>
      </BDrawer>
    </div>
  </AdminDataPage>
  <p v-else role="alert">{{ label('denied') }}</p>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import { useUiDensity } from '@/composables/useUiDensity';
  import AdminDataPage from '@/components/admin/AdminDataPage.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import icon from '@/config/icon';
  import { useCenter, usePages, tone, type Report, type Case } from './centers';
  const route = useRoute();
  const { dimension } = useUiDensity();
  const expanded = ref(false),
    batch = ref(''),
    group = ref('R'),
    status = ref('results'),
    selected = ref<Case | null>(null);
  const { label, root, data, failed, load, go, busy } = useCenter<Report[]>('evaluations', () => {
    selected.value = null;
    expanded.value = false;
    batch.value = '';
    group.value = 'R';
    status.value = 'results';
  });
  const report = computed(() => data.value?.find((r) => r.batch === batch.value));
  const automaticStatus = computed(() => (report.value?.isolatedAutomatic ? 'isolated' : 'closed'));
  const tabs = computed(() => ['R', 'B', 'E', 'D'].map((key) => ({ key, label: label(key) })));
  const statuses = computed(() =>
    ['results', 'passed', 'mismatch', 'missing'].map((value) => ({ value, label: label(value) })),
  );
  const metrics = computed(() =>
    ['R', 'BE', 'D5'].map((key) => {
      const records = report.value?.cases.filter((c) => key.includes(c.id[0])) ?? [];
      return {
        key,
        count: records.filter((c) => c.status === 'passed').length,
        total: key === 'R' ? 17 : key === 'BE' ? 15 : 6,
      };
    }),
  );
  const filtered = computed(
    () =>
      report.value?.cases.filter(
        (i) => i.id.startsWith(group.value) && (status.value === 'results' || i.status === status.value),
      ) ?? [],
  );
  const { page, visible, hasNext } = usePages(() => filtered.value, 6);
  watch(
    [group, status, batch],
    () => {
      page.value = 0;
      selected.value = null;
    },
    { flush: 'sync' },
  );
  watch(data, (rows) => {
    selected.value = null;
    if (!rows?.length || batch.value) return;
    batch.value = rows[0].batch;
    const linked = String(route.query.case || '');
    if (linked === 'D5') group.value = 'D';
    const item = report.value?.cases.find((c) => c.id === linked);
    if (item) {
      group.value = item.id[0];
      status.value = 'results';
      page.value = Math.floor(filtered.value.indexOf(item) / 6);
      selected.value = item;
    }
  });
</script>
<style scoped lang="less">
  @import './centers.less';
  .report-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
    gap: .ui-space(16px) [];
    align-items: start;
  }
  .metrics {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .metrics > div {
    padding-left: .ui-space(16px) [];
    border-left: 1px solid var(--surface-border-color);
  }
  .metrics > div:first-child {
    border: 0;
    padding: 0;
  }
  .metrics strong {
    font-size: .ui-font(24px) [];
    font-weight: 650;
    line-height: 1.6;
  }
  .metrics span {
    color: var(--desc-color);
  }
  .batches {
    width: min(100%, .ui-layout(300px) []);
  }
  .result-select {
    width: .ui-layout(140px) [];
  }
  .list-button.b_btn {
    border-bottom-color: var(--surface-border-color);
    border-radius: 0;
    padding: .ui-space(12px) [] 0;
  }
  .report-grid > .stack {
    gap: .ui-space(10px) [];
  }
  .list-button small {
    min-width: .ui-layout(44px) [];
  }
  @media (max-width: 1000px) {
    .report-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 640px) {
    .metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      row-gap: .ui-space(12px) [];
    }
    .metrics > div:nth-child(odd) {
      border: 0;
      padding: 0;
    }
    .metrics strong {
      font-size: .ui-font(20px) [];
    }
  }
</style>
