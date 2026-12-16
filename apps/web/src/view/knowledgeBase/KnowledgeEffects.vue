<template>
  <div class="stack knowledge-effects">
    <div v-if="showStats && data" class="report-values panel">
      <div v-for="(count, i) in [data.questions, data.matched, data.missed]" :key="i">
        <small
          >{{ label((mobile ? ['shortQuestion', 'shortMatched', 'shortMissed'] : ['question', 'matched', 'missed'])[i])
          }}{{ !i && !mobile ? ' · ' + t('adminAgentAccess.days', { days }) : '' }}</small
        >
        <strong>{{ n(count) }}</strong>
      </div>
    </div>
    <div class="report-grid">
      <section v-if="showStats" class="panel stack">
        <div class="report-head">
          <div
            ><h3>{{ label('versions') }}</h3
            ><small v-if="!mobile">{{ label('rule') }}</small></div
          >
          <BSelect
            v-if="!mobile"
            class="choice"
            v-model:value="filter"
            :options="versions"
            :aria-label="label('versions')"
          />
          <BSelect class="choice" v-model:value="days" :options="periods" :aria-label="t('adminAgentAccess.period')" />
        </div>
        <div class="report-head">
          <BInput
            v-model:value="term"
            clearable
            :placeholder="label('searchVersion')"
            :aria-label="label('searchVersion')"
          >
            <template #prefix><SvgIcon :src="icon.navigation.search" size="15" /></template>
          </BInput>
          <BSelect
            v-if="mobile"
            class="choice"
            v-model:value="filter"
            :options="versions"
            :aria-label="label('versions')"
          />
          <template v-else
            ><small class="hit">{{ label('hit') }}</small
            ><small class="cited">{{ label('cited') }}</small></template
          >
        </div>
        <p v-if="failed" role="alert"
          >{{ label('error') }} <BButton @click="reload">{{ label('again') }}</BButton></p
        >
        <p v-else-if="!data" role="status">{{ label('loading') }}</p>
        <div v-else-if="!rows.length"
          >{{ label('none') }}
          <BButton
            v-if="term || filter !== 'all'"
            type="text"
            @click="
              term = '';
              filter = 'all';
            "
            >{{ label('reset') }}</BButton
          ></div
        >
        <div v-else>
          <div class="report-line report-legend"
            ><span>{{ label('article') }}</span
            ><span v-if="!mobile"></span><span>{{ label('hit') }}</span
            ><span>{{ label('cited') }}</span></div
          >
          <div v-for="article in rows.slice(0, limit)" :key="article.id + article.version" class="report-line article">
            <div
              ><strong>{{ article.title || label('removed') }}</strong>
              <small :title="article.version"
                >{{ article.version.slice(0, 8) }} · {{ article.section || label('articles') }}
                <span v-if="!article.current"> · {{ label('historic') }}</span></small
              >
            </div>
            <div v-if="!mobile" aria-hidden="true">
              <i :style="{ width: (article.hits / rows[0].hits) * 100 + '%' }"></i>
              <i :style="{ width: (article.citations / rows[0].hits) * 100 + '%' }"></i>
            </div>
            <span>{{ n(article.hits) }}</span
            ><strong>{{ n(article.citations) }}</strong>
          </div>
          <BButton v-if="limit < rows.length" type="text" @click="limit += 30">{{ label('more') }}</BButton>
        </div>
        <small>{{ label('foot') }}</small>
      </section>
      <section v-if="showProbe" class="panel stack">
        <div
          ><div class="bar"
            ><h3>{{ label('probe') }}</h3
            ><BChip tone="success">{{ label('synthetic') }}</BChip></div
          ><small>{{ label('only') }}</small></div
        >
        <div class="report-box"
          ><small>{{ label('example') }}</small>
          <BSelect v-model:value="example" :options="questions" :aria-label="label('example')" class="example" />
        </div>
        <BButton block type="primary" :loading="!probe && !probeError" @click="test">{{ label('retryProbe') }}</BButton>
        <p v-if="probeError" role="alert">{{ label('error') }}</p>
        <template v-if="probe">
          <div class="bar"
            ><h4>{{ label('results', { count: probe.items.length }) }}</h4
            ><small>{{ label('order') }}</small></div
          >
          <div v-for="(item, i) in probe.items" :key="item.id">
            <div class="report-head"
              ><h4>{{ i + 1 }}　{{ item.title }}</h4
              ><BButton size="small" type="text" trailing-chevron @click="emit('open', item.id)">{{
                label('view')
              }}</BButton></div
            >
            <small>{{ item.excerpt }}</small
            ><small>{{ item.section }} · {{ item.version.slice(0, 8) }}</small>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useReport, useReportLabels } from '../admin/components/aiOperations/useReport';
  interface Article {
    id: string;
    title: string | null;
    section: string | null;
    version: string;
  }
  type Version = Article & { current: boolean; hits: number; citations: number };
  type Effect = { questions: number; matched: number; missed: number; items: Version[] };
  const props = defineProps<{ tab: string; initial: { id: string; version: string } | null }>();
  const emit = defineEmits<{ open: [id: string] }>();
  const { t, n } = useI18n(),
    { label, periods } = useReportLabels(),
    mobile = useMobileLayout();
  const showStats = computed(() => !mobile.value || props.tab === 'effects'),
    showProbe = computed(() => !mobile.value || props.tab === 'probe');
  const term = ref(props.initial?.version.slice(0, 8) ?? ''),
    days = ref(7),
    filter = ref('all'),
    limit = ref(30),
    example = ref('tag');
  const opts = (values: string[]) => computed(() => values.map((value) => ({ value, label: label(value) })));
  const versions = opts(['all', 'active', 'historic']),
    questions = opts(['tag', 'bookmark', 'reminder', 'trash', 'search']);
  const { data, failed, reload } = useReport<Effect>('knowledgeBase/effects', () =>
    showStats.value ? { days: days.value } : null,
  );
  const {
    data: probe,
    failed: probeError,
    reload: test,
  } = useReport<{ items: (Article & { excerpt: string })[] }>('knowledgeBase/probe', () =>
    showProbe.value ? { example: example.value } : null,
  );
  const rows = computed(() =>
    (data.value?.items || []).filter(
      (item) =>
        (!props.initial ||
          term.value !== props.initial.version.slice(0, 8) ||
          (item.id === props.initial.id && item.version === props.initial.version)) &&
        (filter.value === 'all' || (filter.value === 'active') === item.current) &&
        ((item.title || '') + ' ' + item.version).toLowerCase().includes(term.value.trim().toLowerCase()),
    ),
  );
  watch([term, days, filter], () => {
    limit.value = 30;
  });
  defineExpose({
    refresh: () => {
      reload();
      test();
    },
  });
</script>
<style lang="less" scoped>
  @import '../admin/components/aiOperations/report.less';
  .knowledge-effects {
    flex: 1;
    overflow: auto;
    min-height: 0;
  }
  .report-line {
    grid-template-columns: minmax(0, 1fr) 24% 12% 12%;
  }
  .article {
    padding: .ui-space(10px) [];
    border-bottom: 1px solid var(--surface-border-color);
    line-height: 1.6;
  }
  i,
  .hit::before,
  .cited::before {
    display: block;
    border-radius: 4px;
    height: .ui-layout(6px) [];
    background: var(--workspace-purple-text);
  }
  i + i {
    margin-top: .ui-space(6px) [];
  }
  i + i,
  .cited::before {
    background: var(--success-color, #16a383);
  }
  .hit::before,
  .cited::before {
    content: '';
    display: inline-block;
    width: .ui-space(8px) [];
    margin-right: .ui-space(4px) [];
  }
  .example {
    width: 100%;
    min-width: 0;
  }
  @media (max-width: 767px) {
    .report-line {
      grid-template-columns: minmax(0, 1fr) 18% 18%;
    }
    .report-line small {
      font-size: .ui-font(12px) [];
    }
  }
</style>
