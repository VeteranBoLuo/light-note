<template>
  <AdminDataPage
    v-if="root"
    class="center-page"
    layout="scroll"
    appearance="workspace"
    :title="label('capabilities')"
    :subtitle="label('root')"
  >
    <template #actions>
      <BButton type="text" trailing-chevron @click="go('aiEvaluations')">{{ label('reports') }}</BButton>
      <BButton
        :leading-icon="icon.infrastructure.refresh"
        :disabled="action !== null"
        :loading="busy"
        @click="refresh"
        >{{ label('refresh') }}</BButton
      >
    </template>
    <p v-if="failed" role="alert">{{ label('failed') }}</p>
    <p v-else-if="!data" role="status">{{ label('loading') }}</p>
    <div v-else class="stack">
      <div v-if="receipt && (!mobile || !detail)" class="note-box attention" role="status"
        >{{ label('saved', { n: receipt.revision }) }} · {{ receipt.operationId }}</div
      >
      <div class="tab-strip"><BTabs v-model:active-tab="filters.category" variant="pill" :options="categories" /></div>
      <div class="filters">
        <BInput v-model:value="filters.term" clearable :placeholder="label('search')" :aria-label="label('search')">
          <template #prefix><SvgIcon :src="icon.navigation.search" size="15" /></template>
        </BInput>
        <BSelect
          v-for="k in selectKeys"
          :key="k"
          v-model:value="filters[k]"
          :options="options[k]"
          :aria-label="label(k)"
        />
      </div>
      <div v-if="!current" class="panel stack">
        <h3>{{ label('none') }}</h3
        ><BButton type="text" @click="reset">{{ label('reset') }}</BButton>
      </div>
      <div v-else class="catalog">
        <div class="panel catalog-list">
          <div class="bar"
            ><small>{{ label('list') }}</small
            ><small>{{ label('total', { n: filtered.length }) }}</small></div
          >
          <BButton
            v-for="item in visible"
            :key="item.id"
            type="text"
            class="list-button"
            :class="{ selected: !mobile && item.id === selected }"
            :aria-pressed="item.id === selected"
            :data-id="item.id"
            trailing-chevron
            @click="select(item.id)"
          >
            <span class="summary"
              ><strong>{{ item.title }}</strong
              ><small>{{ code(item) }}</small></span
            >
            <BChip :tone="item.state === 'enabled' ? 'neutral' : tone(item.state)">{{
              label(item.state === 'enabled' ? kind(item) : item.state)
            }}</BChip>
          </BButton>
          <div class="pager">
            <BButton type="text" size="small" :disabled="page === 0" @click="turn(-1)">{{ label('prev') }}</BButton>
            <small>{{ page + 1 }} / {{ Math.ceil(filtered.length / size) }}</small>
            <BButton type="text" size="small" :disabled="!hasNext" @click="turn(1)">{{ label('next') }}</BButton>
          </div>
        </div>
        <component
          :is="mobile ? BDrawer : 'div'"
          v-bind="mobile ? { open: detail, title: label('detail'), mobileFullScreen: true, bodyPadding: '0' } : {}"
          @close="detail = false"
        >
          <div :class="mobile ? 'section stack' : 'panel stack'" :key="current.id">
            <div class="bar">
              <div class="actions">
                <span class="mark"><SvgIcon :src="icon.settings.ai" size="22" /></span>
                <div
                  ><div class="actions"
                    ><h3>{{ current.title }}</h3
                    ><BChip :tone="tone(current.state)">{{ label(current.state) }}</BChip></div
                  >
                  <small>{{ label(kind(current)) }} · {{ code(current) }} · v{{ current.version }}</small></div
                >
              </div>
              <div class="actions">
                <BButton
                  v-if="choices(current, true).length"
                  type="ghost"
                  tone="danger"
                  :leading-icon="icon.ai.pause"
                  :disabled="busy"
                  @click="open(true, $event)"
                  >{{ label('pause') }}</BButton
                >
                <BButton
                  v-if="current.scopes.some((s) => s.stopped)"
                  :disabled="busy || !choices(current, false).length"
                  :leading-icon="icon.ai.play"
                  @click="open(false, $event)"
                  >{{ label('restore') }}</BButton
                >
              </div>
            </div>
            <div v-if="mobile && receipt" class="note-box attention" role="status"
              >{{ label('saved', { n: receipt.revision }) }} <small>{{ receipt.operationId }}</small></div
            >
            <p class="muted">{{ current.description }}</p>
            <div class="tab-strip"><BTabs v-model:active-tab="tab" :options="tabs" /></div>
            <template v-if="tab === 'overview'">
              <div
                ><h4>{{ label('caller') }}</h4>
                <div v-for="sc in current.scopes" :key="sc.entry" class="row">
                  <span>{{ label(sc.entry) }}</span>
                  <span v-if="current.id === 'mcp:save_todo_plan' && current.state === 'partial'" class="muted">{{
                    label('sharedWriteOff')
                  }}</span>
                  <span v-if="sc.blocked" class="muted">{{ label(sc.blocked + 'Off') }}</span>
                  <BChip :tone="sc.stopped ? 'danger' : sc.blocked ? 'neutral' : 'success'">{{
                    label(
                      sc.stopped
                        ? 'stopped'
                        : sc.blocked
                          ? 'blocked'
                          : current.scopes.length === 1
                            ? current.state
                            : 'enabled',
                    )
                  }}</BChip>
                </div>
              </div>
              <p v-if="current.scopes.some((s) => s.stopped && s.blocked)" class="note-box">{{ label('upper') }}</p>
              <div
                ><h4>{{ label('gate') }}</h4
                ><small>{{ current.guard }}</small></div
              >
            </template>
            <template v-if="tab === 'contract'">
              <div v-for="key in contractKeys" :key="key"
                ><h4>{{ label(key === 'input' ? 'inputs' : 'outputs') }}</h4>
                <pre class="note-box">{{
                  typeof current[key] === 'string' ? current[key] : JSON.stringify(current[key], null, 2)
                }}</pre>
              </div>
              <div v-if="current.errors?.length"
                ><h4>{{ label('errors') }}</h4
                ><small>{{ current.errors.join(' · ') }}</small></div
              >
            </template>
            <template v-if="tab === 'links' || tab === 'overview'">
              <div v-if="current.links.length"
                ><h4>{{ label('related') }}</h4>
                <div class="actions"
                  ><BButton
                    v-for="link in current.links"
                    :key="link"
                    type="text"
                    trailing-chevron
                    @click="jump(link)"
                    >{{ titleOf(link) }}</BButton
                  ></div
                >
              </div>
              <div v-if="tab === 'links' && shared" class="note-box"
                ><h4>{{ label('shared') }}</h4
                >{{ label('sharedInfo') }}</div
              >
              <div class="note-box"
                ><h4 v-if="managed">{{ label('control') }}</h4
                >{{
                  label(current.id === 'flow:ai_create_todo' ? 'sharedRule' : managed ? 'separate' : 'readonly')
                }}</div
              >
            </template>
            <template v-if="tab === 'checks'">
              <div
                ><h4 v-if="current.usage">{{ label('usage') }}</h4
                ><small>{{ usage }}</small></div
              >
              <div
                ><h4>{{ label('tests') }}</h4
                ><small>{{ current.tests || label('noTests') }}</small></div
              >
              <div v-if="history.length"
                ><h4>{{ label('recent') }}</h4>
                <div v-for="h in history" :key="h.revision" class="row"
                  ><div
                    >{{ label('version', { n: h.revision }) }} · {{ h.operator }} ·
                    {{ new Date(Number(h.time)).toLocaleString() }}<small>{{ h.target }} · {{ h.reason }}</small></div
                  ></div
                >
              </div>
              <BButton
                type="text"
                trailing-chevron
                @click="go('aiEvaluations', { case: current.tests.split(' ')[0] })"
                >{{ label('reports') }}</BButton
              >
            </template>
            <div class="bar bottom">
              <small>{{ label('version', { n: data.revision }) }}</small>
              <BButton v-if="kind(current) === 'mcp'" type="text" trailing-chevron @click="go('agentAccess')">{{
                label('mcpRecords')
              }}</BButton>
              <BButton
                v-else-if="kind(current) === 'policy'"
                type="text"
                trailing-chevron
                @click="go('assistantAdmin')"
                >{{ label('manage') }}</BButton
              >
              <BButton
                v-else
                type="text"
                trailing-chevron
                @click="go('agentLog', { capability: kind(current) === 'skill' ? code(current) : 'assistant_turn' })"
                >{{ label('records') }}</BButton
              >
            </div>
          </div>
        </component>
        <CapabilityDrawer
          v-if="action"
          :key="action.item.id"
          v-bind="action"
          @close="close"
          @reload="refresh"
          @saved="saved"
          @denied="invalidate"
        />
      </div>
    </div>
  </AdminDataPage>
  <p v-else role="alert">{{ label('denied') }}</p>
</template>
<script setup lang="ts">
  import { useRoute } from 'vue-router';
  import { computed, reactive, ref, shallowRef, watch, nextTick } from 'vue';
  import AdminDataPage from '@/components/admin/AdminDataPage.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import CapabilityDrawer from './CapabilityDrawer.vue';
  import { useCenter, usePages, matches, kind, tone, code, choices, type Catalog, type Capability } from './centers';
  const initial = { category: 'all', domain: 'all', entry: 'all', state: 'all', term: '' };
  const filters = reactive({ ...initial });
  const selectKeys = ['domain', 'entry', 'state'] as const,
    contractKeys = ['input', 'output'] as const;
  const selected = ref(''),
    detail = ref(false),
    tab = ref('overview');
  const action = shallowRef<{ item: Capability; stop: boolean; revision: number } | null>(null);
  const receipt = ref<{ revision: number; operationId: string } | null>(null);
  let focus: HTMLElement | null = null;
  const { label, mobile, root, data, busy, failed, load, go, invalidate } = useCenter<Catalog>('capabilities', () => {
    selected.value = '';
    detail.value = false;
    action.value = null;
    receipt.value = null;
    focus = null;
    Object.assign(filters, initial);
  });
  const rows = computed(() => data.value?.items ?? []);
  const filtered = computed(() => rows.value.filter((i) => matches(i, filters)));
  const size = 7;
  const { page, visible, hasNext } = usePages(() => filtered.value, size);
  const current = computed(() => filtered.value.find((i) => i.id === selected.value));
  const managed = computed(() => current.value?.scopes.some((s) => s.managed));
  const shared = computed(() =>
    ['mcp:create_todo', 'mcp:save_todo_plan', 'flow:save_todo', 'flow:ai_create_todo'].includes(selected.value),
  );
  const history = computed(() => data.value?.history.filter((h) => h.target.startsWith(selected.value + '/')) ?? []);
  const usage = computed(() => {
    const s = current.value?.usage;
    return s
      ? label('numbers', {
          n: s.calls,
          f: s.failures,
          p: s.calls ? ((s.failures * 100) / s.calls).toFixed(1) + '%' : '—',
        })
      : label('noUsage');
  });
  const tabs = computed(() => ['overview', 'contract', 'links', 'checks'].map((key) => ({ key, label: label(key) })));
  const categories = computed(() =>
    ['all', 'tool', 'mcp', 'skill', 'flow', 'policy'].map((key) => ({
      key,
      label: label(key) + (key === 'all' ? '' : '  ' + rows.value.filter((i) => kind(i) === key).length),
    })),
  );
  function optionsFor(k: string, values: string[]) {
    return [
      { label: label(k), value: 'all' },
      ...values.map((value) => ({ value, label: label(value === 'search' ? 'searchDomain' : value) })),
    ];
  }
  const options = computed(() => ({
    domain: optionsFor('domain', [...new Set(rows.value.map((i) => i.domain))]),
    entry: optionsFor('entry', ['assistant', 'mcp', 'page', 'sharedWrite', 'internal']),
    state: optionsFor('state', ['enabled', 'partial', 'stopped', 'blocked']),
  }));
  function select(id: string, show = true) {
    receipt.value = null;
    selected.value = id;
    detail.value = show;
    tab.value = 'overview';
  }
  function titleOf(id: string) {
    const item = rows.value.find((i) => i.id === id);
    return item ? label(kind(item)) + ' · ' + item.title : id;
  }
  function turn(n: number) {
    page.value += n;
    select(visible.value[0].id, false);
  }
  function reset() {
    Object.assign(filters, initial);
  }
  function jump(id: string) {
    reset();
    select(id);
    page.value = Math.max(0, Math.floor(filtered.value.findIndex((r) => r.id === id) / size));
  }
  watch(
    filtered,
    (list) => {
      let index = list.findIndex((i) => i.id === selected.value);
      if (index < 0) {
        index = 0;
        select(list[0]?.id ?? '', false);
      }
      page.value = Math.floor(index / size);
    },
    { immediate: true },
  );
  const route = useRoute();
  const contractTarget = computed(() => {
    const tool = route.query.mcp;
    return typeof tool === 'string' && rows.value.some((item) => item.id === 'mcp:' + tool) ? 'mcp:' + tool : '';
  });
  watch(
    contractTarget,
    (id) => {
      if (!id) return;
      jump(id);
      tab.value = 'contract';
    },
    { immediate: true },
  );
  function open(stop: boolean, event: MouseEvent) {
    if (!current.value || !data.value) return;
    focus = event.currentTarget as HTMLElement;
    receipt.value = null;
    action.value = { stop, item: current.value, revision: data.value.revision };
  }
  function close() {
    action.value = null;
    const el = focus;
    focus = null;
    void nextTick(() => el?.focus());
  }
  function refresh() {
    close();
    void load();
  }
  function saved(result: { revision: number; operationId: string }) {
    refresh();
    receipt.value = result;
  }
</script>
<style scoped lang="less">
  @import './centers.less';
  .catalog {
    display: grid;
    grid-template-columns: minmax(0, 30%) minmax(0, 1fr);
    gap: .ui-space(16px) [];
    align-items: start;
  }
  .catalog > div {
    min-width: 0;
  }
  .filters {
    display: grid;
    grid-template-columns: minmax(0, 1fr) repeat(3, minmax(.ui-layout(120px) [], auto));
    gap: .ui-space(10px) [];
  }
  .mark {
    display: grid;
    place-items: center;
    width: .ui-layout(44px) [];
    height: .ui-layout(44px) [];
    border-radius: 10px;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .catalog-list {
    padding: .ui-space(10px) [];
  }
  .catalog-list .bar {
    padding: .ui-space(8px) [] .ui-space(12px) [];
  }
  .bottom {
    border-top: 1px solid var(--surface-border-color);
    padding-top: .ui-space(14px) [];
  }
  pre {
    margin: .ui-space(8px) [] 0 0;
    max-height: .ui-layout(360px) [];
    overflow: auto;
    white-space: pre-wrap;
    font-size: .ui-font(13px) [];
  }
  @media (max-width: 1050px) {
    .filters {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .filters > :first-child {
      grid-column: 1/-1;
    }
    .filters > * {
      min-width: 0;
    }
    .catalog {
      grid-template-columns: minmax(0, 36%) minmax(0, 1fr);
    }
  }
  @media (max-width: 767px) {
    .catalog {
      display: block;
    }
  }
</style>
