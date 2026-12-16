<template>
  <AdminDataPage
    v-if="root"
    class="center-page"
    layout="scroll"
    appearance="workspace"
    :title="l('title')"
    :subtitle="l('intro')"
  >
    <template #actions>
      <small v-if="mobile" class="owner">{{ l('intro') }}</small
      ><BButton v-if="!mobile" type="text" trailing-chevron @click="go()">{{ l('operations') }}</BButton>
      <BButton :leading-icon="icon.infrastructure.refresh" :loading="busy" @click="load">{{
        label('refresh')
      }}</BButton>
    </template>
    <div class="stack usage">
      <div class="tab-strip"><BTabs v-model:active-tab="tab" :options="tabs" /></div>
      <div class="filters">
        <div><BSelect v-model:value="days" :options="periods" :aria-label="l('period', { n: days })" /></div>
        <div><BSelect v-model:value="ability" :options="abilities" :aria-label="l('allAbilities')" /></div>
        <div><BSelect v-model:value="version" :options="rules" :aria-label="l('rules')" /></div>
        <BButton type="text" size="small" trailing-chevron @click="lookup = !lookup">{{
          l(mobile ? 'lookupShort' : 'lookup')
        }}</BButton>
      </div>
      <div v-if="lookup" class="actions search"
        ><BInput v-model:value="id" :placeholder="l('executions')" :maxlength="40" @keydown.enter="open(id)" />
        <BButton :loading="detailBusy" @click="open(id)">{{ l('search') }}</BButton></div
      >
      <p v-if="message" role="alert">{{ l(message) }}</p>
      <p v-if="failed" role="alert">{{ label('failed') }}</p>
      <p v-else-if="busy" role="status">{{ label('loading') }}</p>
      <template v-else-if="data && s">
        <template v-if="tab === 'overview' || tab === 'quota'">
          <div class="metrics">
            <div class="panel"
              ><small>{{ l('calls') }}</small
              ><strong>{{ num(s.calls) }}</strong
              ><small>{{
                s.calls ? l('reported', { n: Math.floor((1000 * s.reported) / s.calls) / 10 }) : '—'
              }}</small></div
            >
            <div class="panel"
              ><small>{{ l('cost') }}</small
              ><strong>{{ expense(s) }}</strong
              ><small>{{
                s.calls > s.priced ? l('unknown', { n: s.calls - s.priced }) : l('priced', { n: s.priced })
              }}</small></div
            >
            <div class="panel"
              ><small>{{ l('charged') }}</small
              ><strong>{{ charge(s) }}</strong
              ><small>{{ l('members', { n: s.members }) }}</small>
              <small v-if="s.unverified">{{ l('unverified', { n: s.unverified }) }}</small></div
            >
            <div class="panel" :class="{ warn: s.issues }"
              ><small>{{ l('issues') }}</small
              ><strong>{{ l('entries', { n: s.issues }) }}</strong>
              <BButton type="text" size="small" trailing-chevron @click="tab = 'audit'">{{
                l('openAudit')
              }}</BButton></div
            >
          </div>
        </template>
        <div v-if="tab === 'overview' || tab === 'providers'" class="bar">
          <small
            ><b>DeepSeek</b>　{{ l('balance') }}
            {{ balance?.amount != null ? balance.currency + ' ' + balance.amount : l('unavailable') }}</small
          >
          <small v-if="balance"
            >{{ balance.stale ? l('cached') + ' · ' : '' }}{{ l('updated', { time: time(balance.fetchedAt) }) }}</small
          >
        </div>
        <p v-if="!data.abilities.length" class="panel" role="status">{{ l('none') }}</p>
        <div v-if="tab === 'overview' && data.abilities.length" class="charts">
          <div class="panel stack">
            <div class="bar"
              ><h4>{{ l('daily') }}</h4
              ><small><span class="dot" />{{ l('calls') }}</small></div
            >
            <div class="chart" :class="{ dense: days !== '7' }">
              <div
                v-for="d in chart"
                :key="d.id"
                class="day"
                :title="d.id + ' · ' + num(d.calls)"
                :aria-label="d.id + ' · ' + num(d.calls)"
              >
                <div class="column" :style="{ height: d.percent + '%' }"
                  ><b v-if="d.tick">{{ num(d.calls) }}</b></div
                >
                <small v-if="d.tick">{{ d.id.slice(5).replace('-', '/') }}</small>
              </div>
            </div>
          </div>
          <div class="panel stack">
            <div class="bar"
              ><h4>{{ l('costs') }}</h4
              ><BButton size="small" type="text" trailing-chevron @click="tab = 'providers'">{{
                l('details')
              }}</BButton></div
            >
            <div v-if="s.cost > 0" class="ribbon"
              ><span v-for="slice in slices" :key="slice.id" :style="{ flexGrow: slice.cost }"
            /></div>
            <small v-if="!s.priced">{{ s.calls ? l('unknownValue') : '—' }}</small>
            <div class="legend"
              ><div v-for="slice in slices" :key="slice.id" class="bar"
                ><span><i class="dot" />{{ slice.label ? action(slice) : l('other') }}</span
                ><b>{{ money(slice.cost) }}</b></div
              ></div
            >
          </div>
        </div>
        <template v-if="tab === 'providers'">
          <div class="panel stack"
            ><h3>{{ l('policy') }}</h3>
            <div class="row"
              ><small>{{ l('supplier') }}</small
              >{{
                l(!balance || balance.stale ? 'unknownValue' : balance.available ? 'available' : 'unavailable')
              }}</div
            >
            <div class="row"
              ><small>{{ l('allow') }}</small
              >{{ data.policy.allowed.join(' · ') }}</div
            >
            <div class="row"
              ><small>{{ l('assistant') }}</small
              >{{ data.policy.assistant }}</div
            >
            <p>{{ l('limits', data.policy) }}</p>
            <div class="row"
              ><small>{{ l('budget') }}</small
              >{{ data.policy.limit ? num(data.policy.limit) + ' Token' : l('closed') }}</div
            >
          </div>
          <div v-if="data.models.length" class="panel"
            ><h3>{{ l('models') }}</h3>
            <div v-for="m in data.models" :key="m.provider + '-' + m.model" class="row">
              <b>{{ m.provider || '—' }} · {{ m.model || '—' }}</b>
              <span>{{ l('calls') }} {{ num(m.calls) }} · {{ l('priced', { n: m.priced }) }}</span
              ><b>{{ expense(m) }}</b>
            </div>
          </div>
          <div v-for="section in ['monthly', 'versions'] as const" :key="section" class="panel">
            <h3>{{ l(section) }}</h3>
            <div v-for="r in data[section]" :key="r.id" class="row">
              <b>{{ r.id }}</b
              ><span>{{ l('calls') }} {{ num(r.calls) }} · {{ l('priced', { n: r.priced }) }}</span>
              <span>{{ l('avg') }} {{ r.successes && r.priced === r.calls ? money(r.cost / r.successes) : '—' }}</span
              ><b>{{ expense(r) }}</b>
            </div>
          </div>
        </template>
        <div v-if="tab === 'providers' || tab === 'quota'" class="panel stack">
          <div v-for="key in ['failedCost', 'repairCost', 'coveredCost'] as const" :key="key" class="row"
            ><span>{{ l(key) }}</span
            >{{ s.priced ? money(s[key]) : '—' }}</div
          >
          <small>{{ l('notes') }}</small>
        </div>
        <div v-if="tab === 'quota'" class="panel">
          <p>{{ l('settled') }}</p>
          <div v-for="a in data.abilities" :key="a.id" class="row">
            <b>{{ action(a) }}</b
            ><span>{{ l('members', { n: a.members }) }}</span>
            <span>{{ l('charged') }} {{ charge(a) }}</span>
          </div>
        </div>
        <div v-if="tab === 'overview' || tab === 'audit'" class="panel">
          <div class="bar"
            ><h4>{{ l('issues') }} · {{ l('entries', { n: s.issues }) }}</h4>
            <BButton v-if="tab === 'overview'" type="text" size="small" trailing-chevron @click="tab = 'audit'">{{
              l('all')
            }}</BButton>
          </div>
          <div v-if="!data.items.length" class="muted">{{ l('clean') }}</div>
          <div v-else>
            <div v-if="!mobile" class="ledger caption"
              ><span v-for="k in ['time', 'ability', 'id', 'reason', 'charged']" :key="k">{{ l(k) }}</span></div
            >
            <div v-for="e in tab === 'overview' ? data.items.slice(0, 3) : data.items" :key="e.id" class="ledger">
              <span>{{ time(e.time) }}</span
              ><b>{{ action(e) }}</b
              ><code>{{ suffix(e.id) }}</code
              ><span>{{ l(e.reason!) }}</span>
              <span>{{ mobile ? l('charged') + ' ' : '' }}{{ amount(e.charged) }}</span>
              <BButton type="text" size="small" trailing-chevron :disabled="detailBusy" @click="open(e.id)">{{
                l('view')
              }}</BButton>
            </div>
            <BButton v-if="tab === 'audit' && data.next" :loading="moreBusy" @click="more">{{ l('more') }}</BButton>
          </div>
        </div>
        <BButton v-if="mobile" type="text" trailing-chevron @click="go()">{{ l('operations') }}</BButton>
      </template>
    </div>
    <BDrawer
      :open="!!detail"
      :title="l('detail')"
      mobile-full-screen
      :width="dimension(450, 'layout') + 'px'"
      body-padding="0"
      @close="detail = null"
    >
      <div v-if="detail" class="section stack billing">
        <div class="bar"
          ><h3>{{ action(detail) }}</h3
          ><BChip v-if="detail.reason" tone="pending">{{ l('issues') }}</BChip></div
        >
        <small
          >{{ l('id') }} {{ suffix(detail.id) }}　·　{{ time(detail.time) }}　·　{{
            l('rule', { n: detail.rule })
          }}</small
        >
        <div v-if="detail.reason" class="note-box warn"
          ><b>{{ l(detail.reason) }}</b
          ><p>{{ l('check') }}</p></div
        >
        <div v-for="group in groups" :key="group.title"
          ><h4>{{ l(group.title) }}</h4>
          <div v-for="[k, v] in group.rows" :key="k" class="row"
            ><small>{{ l(k) }}</small
            ><b>{{ v }}</b></div
          >
        </div>
        <BButton type="primary" trailing-chevron @click="go(detail.id)">{{ l('open') }}</BButton>
      </div>
    </BDrawer>
  </AdminDataPage>
  <p v-else role="alert">{{ label('denied') }}</p>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUiDensity } from '@/composables/useUiDensity';
  import AdminDataPage from '@/components/admin/AdminDataPage.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import icon from '@/config/icon';
  import { useCenterLabel } from './centers';
  import { useModelUsage, costSlices, usageDays } from './modelUsage';
  const { dimension } = useUiDensity(),
    { t, te, locale } = useI18n(),
    label = useCenterLabel();
  const {
    root,
    mobile,
    data,
    detail,
    balance,
    days,
    ability,
    version,
    tab,
    lookup,
    id,
    message,
    busy,
    failed,
    moreBusy,
    detailBusy,
    load,
    go,
    more,
    open,
  } = useModelUsage();
  const l = (key: string, args: Record<string, unknown> = {}) => t('modelUsage.' + key, args);
  const action = (a: { label: string; ability?: string; id?: string }) =>
    a.label === 'assistant'
      ? l('assistant')
      : a.label === 'otherAiAction' || !te('settings.ai.usage.actions.' + a.label)
        ? a.ability || a.id || l('other')
        : t('settings.ai.usage.actions.' + a.label);
  const num = (n: number) => n.toLocaleString(locale.value);
  const money = (n: number) =>
    '¥ ' + n.toLocaleString(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  const expense = (r: { cost: number; priced: number; calls: number }) =>
    r.priced ? money(r.cost) : r.calls ? l('unknownValue') : '—';
  const amount = (n: number | null) => (n === null ? l('unknownValue') : num(n));
  const time = (value: number | string) =>
    new Intl.DateTimeFormat('en-GB', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Shanghai',
      hourCycle: 'h23',
    })
      .format(new Date(value))
      .replace(/^(\d+)\/(\d+),/, '$2/$1');
  const charge = (a: { charged: number; unverified: number }) =>
    a.unverified && !a.charged ? l('unknownValue') : num(a.charged);
  const suffix = (v: string) => '…' + v.slice(-6).toUpperCase();
  const tabs = computed(() => ['overview', 'providers', 'quota', 'audit'].map((key) => ({ key, label: l(key) })));
  const periods = computed(() => [7, 30, 90].map((n) => ({ value: String(n), label: l('period', { n }) })));
  const abilities = computed(() => [
    { value: 'all', label: l('allAbilities') },
    ...(data.value?.abilitiesFilter ?? []).map((a) => ({ value: a.id, label: action(a) })),
  ]);
  const rules = computed(() => [
    { value: 'all', label: l('rules') },
    ...(data.value?.rules ?? []).map((n) => ({ value: String(n), label: l('rule', { n }) })),
  ]);
  const s = computed(() => data.value?.summary);
  const chart = computed(() => usageDays(data.value?.daily ?? [])),
    slices = computed(() => costSlices(data.value?.abilities ?? []));
  const groups = computed(() => {
    const d = detail.value;
    if (!d) return [];
    const rows: { title: string; rows: [string, string][] }[] = [
      {
        title: 'model',
        rows: [
          ['models', d.models.join(' · ') || '—'],
          ['calls', num(d.calls)],
          ['usageCount', d.reported + ' / ' + d.calls],
          ['cost', d.cost === null ? l('unknownValue') : money(d.cost)],
          ['coveredCost', d.cost === null ? l('unknownValue') : money(d.coveredCost)],
        ],
      },
      {
        title: 'userSide',
        rows: [
          ['billing', l(d.policy === 'none' ? 'free' : d.policy)],
          ['reserved', amount(d.reserved)],
          ['released', amount(d.released)],
          ['charged', amount(d.charged)],
          ...(d.policy === 'user'
            ? ([
                ['dailyCharge', amount(d.daily)],
                ['permanent', amount(d.permanent)],
                ['refund', amount(d.refund)],
              ] as [string, string][])
            : []),
          [
            'entitlement',
            l(
              d.entitlement === 'consumed'
                ? 'consumed'
                : d.entitlement === 'reserved'
                  ? 'memberPending'
                  : d.policy === 'member'
                    ? 'unknownValue'
                    : 'notApplied',
            ),
          ],
        ],
      },
    ];
    return rows;
  });
</script>
<style scoped lang="less">
  @import './centers.less';
  .usage {
    grid-template-columns: minmax(0, 1fr);
  }
  .filters :deep(.b-select) {
    width: 100%;
  }
  .owner {
    margin-right: auto;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(10px) [];
    > div {
      width: .ui-layout(155px) [];
      min-width: 0;
    }
    .b_btn {
      margin-left: auto;
    }
  }
  .search > div {
    flex: 1;
    min-width: 0;
  }
  .metrics,
  .charts {
    display: grid;
    gap: .ui-space(14px) [];
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .metrics .panel {
    padding: .ui-space(16px) [] .ui-space(18px) [];
    strong {
      display: block;
      font-size: .ui-font(24px) [];
      line-height: 1.4;
      margin: .ui-space(5px) [] 0;
      font-variant-numeric: tabular-nums;
    }
    .b_btn {
      padding: 0;
      height: auto;
      line-height: 1.6;
    }
  }
  .warn,
  .warn .b_btn {
    color: var(--warning-color);
  }
  .charts {
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  }
  .chart {
    display: flex;
    justify-content: space-around;
    height: .ui-layout(96px) [];
    margin: .ui-space(24px) [] 0 .ui-space(26px) [];
    background: linear-gradient(to bottom, var(--surface-divider-color) 1px, transparent 1px) 0 0 / 100% 33.333%;
    border-bottom: 1px solid var(--surface-divider-color);
  }
  .day {
    flex: 1;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    min-width: 0;
    position: relative;
    font-size: .ui-font(12px) [];
    b,
    small {
      position: absolute;
      left: 50%;
      transform: translateX(-50%);
      white-space: nowrap;
    }
    b {
      bottom: 100%;
      padding-bottom: .ui-space(4px) [];
    }
    small {
      top: 100%;
      padding-top: .ui-space(6px) [];
      font-size: inherit;
    }
  }
  .column {
    position: relative;
    background: var(--primary-color);
    width: 62%;
    max-width: .ui-layout(55px) [];
    border-radius: 5px 5px 0 0;
  }
  .dense .column {
    width: 80%;
  }
  .dense .day:first-child {
    b,
    small {
      left: 0;
      transform: none;
    }
  }
  .dot {
    display: inline-block;
    width: .ui-layout(9px) [];
    height: .ui-layout(9px) [];
    border-radius: 3px;
    margin-right: .ui-space(6px) [];
    background: var(--primary-color);
  }
  .ribbon {
    display: flex;
    gap: var(--ui-space-2, 2px);
    overflow: hidden;
    border-radius: 6px;
    height: .ui-layout(12px) [];
    span {
      background: var(--primary-color);
    }
  }
  .ribbon span:nth-child(2),
  .legend .bar:nth-child(2) .dot {
    background: var(--info-color);
  }
  .ribbon span:nth-child(3),
  .legend .bar:nth-child(3) .dot {
    background: var(--success-color);
  }
  .ribbon span:nth-child(4),
  .legend .bar:nth-child(4) .dot {
    background: var(--desc-color);
  }
  .legend {
    display: grid;
    gap: .ui-space(10px) [];
  }
  .legend,
  .ledger {
    font-size: .ui-font(13px) [];
  }
  .ledger {
    display: grid;
    align-items: center;
    grid-template-columns: 1fr 1.15fr 1fr 1.38fr 1.25fr auto;
    gap: .ui-space(10px) [];
    padding: .ui-space(6px) [] .ui-space(12px) [];
    border-bottom: 1px solid var(--surface-divider-color);
    &:last-child {
      border: 0;
    }
  }
  .caption {
    background: var(--surface-panel-bg);
    color: var(--desc-color);
    border-radius: 8px;
    line-height: 1.6;
    &:after {
      content: '';
      width: .ui-layout(65px) [];
    }
  }
  .billing {
    font-size: .ui-font(14px) [];
    color: var(--text-color);
    min-height: 100%;
    grid-template-columns: minmax(0, 1fr);
    align-content: stretch;
    grid-template-rows: auto auto auto auto 1fr auto;
  }
  @media (max-width: 1060px) {
    .metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .charts {
      grid-template-columns: minmax(0, 1fr);
    }
    .ledger {
      grid-template-columns: 1fr 1fr auto;
      padding: .ui-space(10px) [] 0;
      code {
        text-align: right;
      }
    }
  }
  @media (max-width: 760px) {
    .metrics {
      gap: .ui-space(10px) [];
    }
    .metrics .panel {
      padding: .ui-space(12px) [];
      strong {
        font-size: .ui-font(20px) [];
      }
    }
    .filters {
      gap: .ui-space(6px) [];
      > div {
        flex: 1;
        min-width: .ui-layout(80px) [];
      }
    }
    .filters :deep(.select-trigger) {
      padding-left: .ui-space(6px) [];
      padding-right: .ui-space(20px) [];
      font-size: .ui-font(12px) [];
    }
    .filters .b_btn {
      padding: 0;
    }
    .center-page :deep(.admin-data-page__actions) {
      width: 100%;
    }
    .filters :deep(.select-arrow) {
      right: .ui-space(4px) [];
    }
    .filters :deep(.select-label) {
      min-width: 0;
    }

    .tab-strip :deep(.tab-container) {
      gap: .ui-space(12px) [];
    }
    .ledger {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    }
    .day {
      font-size: .ui-font(11px) [];
    }
    .billing {
      grid-template-rows: none;
      align-content: start;
    }
  }
</style>
