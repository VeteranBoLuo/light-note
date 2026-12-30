<template>
  <div class="governance-summary">
    <header class="governance-summary__ai-entry">
      <img class="ai-art" src="@/assets/tagSpace/directory.webp" alt="" />
      <h2
        ><SvgIcon :src="icon.organize.spark" size="19" aria-hidden="true" />{{ t('organize.views.aiSuggestions') }}</h2
      >
      <p class="description"
        >{{ t('organize.summaryView.aiDescription') }}{{ t('organize.summaryView.aiConfirmation') }}</p
      >
      <p class="short-description">{{ t('organize.summaryView.aiShort') }}</p>
      <div class="ai-actions">
        <BButton type="primary" class="ai-action" @click="emit('select', 'ai_suggestions')">
          {{ actionLabel }}
          <span aria-hidden="true">→</span>
        </BButton>
        <RouterLink v-if="autoCheck" class="auto-check" :to="autoCheck === 'member_only' ? '/membership?from=organize' : '/membership?from=organize&tab=overview'">
          <SvgIcon v-if="autoCheck === 'member_only'" :src="icon.growth.crown" size="14" aria-hidden="true" />
          <SvgIcon v-if="autoCheck === 'on'" class="enabled" :src="icon.organize.check" size="14" aria-hidden="true" />
          {{ t('organize.summaryView.' + autoCheckLabels[autoCheck]) }}
          <SvgIcon class="forward" :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
        </RouterLink>
      </div>
    </header>
    <p v-if="error" class="summary-warning" role="status">{{ t('organize.staleSummaryHint') }}</p>
    <section>
      <header class="summary-heading">
        <h3>{{ t(done ? 'organize.summaryView.complete' : 'organize.summaryView.tasks') }}</h3>
        <BChip v-if="count" class="total" tone="neutral" size="small">{{ count.toLocaleString(locale) }}</BChip>
        <span class="overlap">{{ t('organize.summaryView.overlap') }}</span>
        <span class="short-overlap">{{ t('organize.summaryView.shortOverlap') }}</span>
        <time v-if="updatedAt" :datetime="summary?.generatedAt" :title="updatedAt.toLocaleString(locale)">
          {{
            t('organize.overview.updatedAt', {
              time: updatedAt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
            })
          }}
        </time>
        <BButton type="ghost" size="small" class="refresh" @click="emit('refresh')">
          <SvgIcon :src="icon.infrastructure.refresh" size="15" aria-hidden="true" />{{ t('organize.refresh') }}
        </BButton>
      </header>
      <div class="task-grid">
        <BButton
          v-for="metric in metrics"
          :key="metric.key"
          class="governance-summary__metric"
          :class="[metric.key, { 'needs-check': metric.warning, complete: metric.complete }]"
          @click="emit('select', metric.key)"
        >
          <span class="task-title">
            <span class="task-icon"><SvgIcon :src="metric.icon" size="17" aria-hidden="true" /></span>
            {{ metric.label }}
          </span>
          <span class="task-value">
            <strong v-if="metric.notStarted" class="not-started">{{ t('organize.overview.healthUnchecked') }}</strong>
            <template v-else
              ><strong>{{ metric.count }}</strong
              >{{ metric.unit }}</template
            >
          </span>
          <span class="task-hint">
            <SvgIcon v-if="metric.complete" :src="icon.organize.check" size="14" aria-hidden="true" />
            {{ metric.hint }}
            <SvgIcon
              v-if="!metric.complete && metric.exact"
              class="task-arrow forward"
              :src="icon.noteTree.chevron"
              size="14"
              aria-hidden="true"
            />
          </span>
        </BButton>
      </div>
    </section>
    <section>
      <div class="charts">
        <BCard class="panel" padding="0" radius="14px">
          <header class="panel-heading">
            <h4>{{ t('organize.summaryView.composition') }}</h4>
            <div class="type-legend"
              ><span v-for="type in types" :key="type.key" class="legend"
                ><i :style="{ background: type.color }" />{{ type.label }}</span
              >
            </div>
          </header>
          <div v-for="row in composition" :key="row.label" class="composition">
            <span>{{ row.label }}</span>
            <template v-if="row.totals">
              <strong>{{ row.total.toLocaleString(locale) }}</strong>
              <span class="track" aria-hidden="true">
                <i
                  v-for="type in types"
                  :key="type.key"
                  :style="{ background: type.color, width: (100 * row.totals[type.key]) / scale + '%' }"
                />
              </span>
              <span class="breakdown">
                <span
                  v-for="type in types"
                  :key="type.key"
                  class="legend"
                  :aria-label="type.label + ' ' + row.totals[type.key]"
                  :title="type.label + ' ' + row.totals[type.key]"
                >
                  {{ row.totals[type.key].toLocaleString(locale) }}
                </span>
              </span>
            </template>
            <span v-else class="missing">{{ t('organize.summaryView.compositionUnavailable') }}</span>
          </div>
        </BCard>
        <BCard class="panel" padding="0" radius="14px">
          <header class="panel-heading">
            <h4>{{ t('organize.summaryView.health') }}</h4>
            <span v-if="coverage">{{ t('organize.overview.healthCoverageValue', coverage) }}</span>
          </header>
          <div v-if="coverage" class="coverage">
            <OrganizeDonutChart
              compact
              :items="coverageItems"
              :total="coverage.total"
              :center-value="coveragePercent"
              :center-label="t('organize.summaryView.checked')"
              :aria-label="t('organize.overview.healthCoverageAria', coverage)"
            />
            <dl :aria-label="t('organize.overview.healthStatus')">
              <div v-for="status in healthStatuses" :key="status.label" :class="{ suspect: status.warning }">
                <dt class="legend"><i :style="{ background: status.color }" />{{ status.label }}</dt>
                <dd>{{ status.value?.toLocaleString(locale) ?? '—' }}</dd>
              </div>
            </dl>
          </div>
          <p v-else class="missing">{{ t('organize.summaryView.unavailable') }}</p>
        </BCard>
      </div>
    </section>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import OrganizeDonutChart from './OrganizeDonutChart.vue';
  import { useOrganizeTasks } from './useOrganizeTasks';
  import icon from '@/config/icon';
  import type { OrganizeIssueType, OrganizeSummary } from '@/api/organizeApi';
  const props = defineProps<{
    summary: OrganizeSummary | null;
    error?: boolean;
    runStatus?: string;
    pendingReview?: boolean;
    autoCheck?: OrganizeSummary['bookmarkAutoCheck'];
  }>();
  const emit = defineEmits<{ select: [view: 'pending' | 'ai_suggestions' | OrganizeIssueType]; refresh: [] }>();
  const { t, locale } = useI18n();
  const autoCheckLabels = { on: 'autoCheckOn', off: 'autoCheckOff', member_only: 'autoCheckMember' };
  const metrics = useOrganizeTasks(() => props.summary);
  const actionLabel = computed(() => {
    if (props.runStatus === 'paused') return t('organize.summaryView.aiResume');
    if (['running', 'preparing'].includes(props.runStatus || '')) return t('organize.summaryView.aiContinue');
    if (props.pendingReview) return t('organize.summaryView.aiReview');
    return t(props.runStatus ? 'organize.aiSuggestions.regenerate' : 'organize.summaryView.aiAction');
  });
  const count = computed(() => {
    const summary = props.summary;
    if (
      props.error ||
      !summary?.totals ||
      !summary.totals.exact ||
      summary.totals.hasMore ||
      !metrics.value.every((item) => item.exact)
    )
      return null;
    return (summary.pendingShortcut.count ?? 0) + summary.totals.findingTotal;
  });
  const done = computed(() => count.value === 0 && metrics.value.every((item) => item.complete));
  const updatedAt = computed(() => {
    const date = new Date(props.summary?.generatedAt || '');
    return Number.isNaN(date.getTime()) ? null : date;
  });
  const types = computed(
    () =>
      [
        { key: 'bookmark', label: t('resourceCenter.types.bookmark'), color: 'var(--primary-color)' },
        { key: 'note', label: t('resourceCenter.types.note'), color: 'var(--resource-note-color)' },
        { key: 'file', label: t('resourceCenter.types.file'), color: 'var(--resource-file-color)' },
      ] as const,
  );
  const composition = computed(() => {
    const pending = props.summary?.pendingShortcut;
    const untagged = props.summary?.issues.untagged;
    return [
      { label: t('organize.views.pending'), totals: pending?.state === 'ready' ? pending.typeTotals : null },
      { label: t('organize.summaryView.untagged'), totals: untagged?.state === 'ready' ? untagged.typeTotals : null },
    ].map(({ label, totals }) => {
      if (!totals || !types.value.every(({ key }) => Number.isFinite(totals[key]))) {
        return { label, totals: null, total: 0 };
      }
      return { label, totals, total: types.value.reduce((sum, type) => sum + totals[type.key], 0) };
    });
  });
  const scale = computed(() => Math.max(1, ...composition.value.map((row) => row.total)));
  const coverage = computed(() => {
    const health = props.summary?.issues.bookmarkHealth;
    const data = health?.coverage;
    return health?.state === 'ready' && data && Number.isFinite(data.checked) && Number.isFinite(data.total)
      ? data
      : null;
  });
  const coverageItems = computed(() => [
    {
      key: 'checked',
      label: t('organize.overview.healthCoverage'),
      value: coverage.value?.checked ?? 0,
      color: 'var(--primary-color)',
    },
  ]);
  const coveragePercent = computed(() => {
    if (!coverage.value?.total) return '—';
    const { checked, total } = coverage.value;
    const percent = Math.round((100 * checked) / total);
    if (checked > 0 && !percent) return '<1%';
    if (checked < total && percent === 100) return '>99%';
    return percent + '%';
  });
  const healthStatuses = computed(() => {
    const health = props.summary?.issues.bookmarkHealth;
    return [
      { label: t('organize.overview.healthNormal'), value: health?.alive, color: 'var(--success-color)' },
      {
        label: t('organize.views.bookmarkHealth'),
        value: health?.findingCount,
        warning: !!health?.findingCount,
        color: 'var(--warning-color)',
      },
      { label: t('organize.overview.healthUserNormal'), value: health?.userNormalCount, color: 'var(--primary-color)' },
      { label: t('organize.overview.healthUnknown'), value: health?.unknownCount, color: 'var(--desc-color)' },
      ...(health?.movedCount
        ? [
            {
              label: t('organize.health.resultMoved'),
              value: health.movedCount,
              color: 'var(--workbench-insight-log-accent)',
            },
          ]
        : []),
      ...(health?.localCount
        ? [{ label: t('organize.overview.healthLocal'), value: health.localCount, color: 'var(--info-color)' }]
        : []),
      ...(health?.unchecked === 0
        ? []
        : [
            {
              label: t('organize.overview.healthUnchecked'),
              value: health?.unchecked,
              color: 'var(--workspace-border)',
            },
          ]),
    ];
  });
</script>
<style scoped lang="less">
  .governance-summary {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-20, 20px);
    font-size: var(--ui-font-12, 12px);
    color: var(--workspace-muted);
    h2,
    h3,
    h4,
    p,
    dl,
    dd {
      margin: 0;
    }
    h2,
    h3,
    h4,
    strong,
    dd {
      color: var(--workspace-text);
    }
    h4 {
      margin-right: auto;
    }
    h3 {
      font-size: var(--ui-font-16, 16px);
    }
    h4 {
      font-size: var(--ui-font-14, 14px);
    }
  }
  .governance-summary__ai-entry {
    isolation: isolate;
    position: relative;
    overflow: hidden;
    padding: var(--ui-space-22, 22px) 39% var(--ui-space-22, 22px) var(--ui-space-32, 32px);
    border: 1px solid var(--workspace-border);
    border-radius: 16px;
    background: linear-gradient(
      112deg,
      var(--workspace-purple-selected),
      var(--workspace-canvas) 54%,
      var(--workspace-tag-selected)
    );
    &::before {
      content: '';
      position: absolute;
      inset: 0 0 0 40%;
      z-index: -2;
      opacity: 0.2;
      background: radial-gradient(var(--workspace-purple-text) 0.8px, transparent 1px) 0 0 / var(--ui-space-16, 16px)
        var(--ui-space-16, 16px);
      mask-image: linear-gradient(90deg, transparent, black);
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      font-size: var(--ui-font-23, 23px);
      line-height: 1.45;
    }
    h2 > :first-child {
      color: var(--workspace-purple-text);
    }
    p {
      font-size: var(--ui-font-13, 13px);
      margin: var(--ui-space-6, 6px) 0 var(--ui-space-18, 18px);
      line-height: 1.7;
    }
  }
  .ai-art {
    position: absolute;
    z-index: -1;
    right: 3%;
    top: 4%;
    height: 92%;
    width: 39%;
    object-fit: contain;
  }
  .ai-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px) var(--ui-space-18, 18px);
  }
  .auto-check {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    text-decoration: none;
    &:hover {
      color: var(--primary-color);
    }
  }
  .ai-action.b_btn {
    gap: var(--ui-space-10, 10px);
    padding-inline: var(--ui-space-18, 18px);
    height: var(--ui-control-36, 36px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    box-shadow: 0 4px 10px color-mix(in srgb, var(--primary-color) 14%, transparent);
  }
  .governance-summary .summary-warning {
    color: var(--warning-color);
  }
  .total.b-chip.b-chip--neutral {
    --b-chip-fg: var(--workspace-purple-text);
    --b-chip-bg: var(--workspace-purple-selected);
    --b-chip-border: transparent;
    font-variant-numeric: tabular-nums;
  }
  .forward {
    transform: rotate(-90deg);
  }
  .enabled {
    color: var(--success-color);
  }
  .overlap,
  .short-overlap {
    margin-right: auto;
  }
  .short-description,
  .short-overlap {
    display: none;
  }
  .summary-heading,
  .panel-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    min-height: var(--ui-layout-24, 24px);
    margin-bottom: var(--ui-space-12, 12px);
  }
  .refresh.b_btn {
    height: var(--ui-control-28, 28px);
    padding-inline: var(--ui-space-6, 6px);
    gap: var(--ui-space-6, 6px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    &:not(:disabled):hover {
      color: var(--workspace-purple-text);
    }
  }
  .task-grid,
  .charts {
    display: grid;
    gap: var(--ui-space-16, 16px);
  }
  .task-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .governance-summary__metric.b_btn {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    align-items: stretch;
    gap: var(--ui-space-4, 4px);
    width: 100%;
    min-width: 0;
    height: auto;
    padding: var(--ui-space-18, 18px) var(--ui-space-20, 20px);
    min-height: var(--ui-layout-150, 150px);
    line-height: 1.5;
    background: var(--workspace-content);
    color: var(--workspace-muted);
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
    font-size: var(--ui-font-12, 12px);
    border-radius: 14px;
    border: 1px solid var(--workspace-border);
    transition:
      border-color 0.16s,
      background-color 0.16s;
    &:focus-visible {
      border-color: var(--workspace-purple-text);
    }
    @media (hover: hover) and (pointer: fine) {
      &:not(:disabled):hover {
        border-color: var(--workspace-purple-text);
        background: color-mix(in srgb, var(--workspace-content) 72%, var(--workspace-purple-selected));
      }
    }
  }
  .governance-summary__metric.b_btn.needs-check {
    border-color: color-mix(in srgb, var(--workspace-file-text) 32%, var(--workspace-border));
    background: color-mix(in srgb, var(--workspace-file-selected) 50%, var(--workspace-content));
    > span:last-child {
      color: var(--workspace-file-text);
      font-weight: 600;
    }
    .task-value strong {
      color: var(--workspace-file-text);
    }
    .task-value .not-started {
      color: var(--workspace-file-text);
      font-size: var(--ui-font-18, 18px);
    }
  }
  .task-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    font-weight: 650;
    color: var(--workspace-text);
    font-size: var(--ui-font-14, 14px);
  }
  .task-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    border-radius: 10px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .untagged .task-icon {
    color: var(--resource-tag-color, var(--workspace-tag-text));
    background: var(--workspace-tag-selected);
  }
  .duplicate_bookmark .task-icon {
    color: var(--info-color);
    background: color-mix(in srgb, var(--info-color) 10%, var(--workspace-content));
  }
  .bookmark_health .task-icon {
    color: var(--resource-file-color);
    background: var(--workspace-file-selected);
  }
  .task-arrow {
    margin-left: auto;
  }
  .task-hint {
    margin-top: auto;
    color: var(--workspace-purple-text);
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    font-weight: 600;
  }
  .complete {
    .task-hint {
      color: var(--success-color);
    }
    .task-value strong {
      color: var(--workspace-muted);
    }
  }
  .task-value {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    column-gap: var(--ui-space-6, 6px);
    margin-top: var(--ui-space-6, 6px);
    font-variant-numeric: tabular-nums;
    strong {
      font-size: var(--ui-font-28, 28px);
      line-height: 1.25;
    }
  }
  .charts {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  }
  .panel.card-container {
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px) var(--ui-space-10, 10px);
    --b-card-shadow: none;
    --b-card-background: var(--workspace-content);
    --b-card-border-color: var(--workspace-border);
    color: var(--workspace-muted);
  }
  .panel-heading {
    margin-bottom: var(--ui-space-6, 6px);
  }
  .type-legend {
    margin-left: auto;
    display: flex;
    justify-content: space-around;
    gap: var(--ui-space-4, 4px);
    flex-wrap: wrap;
  }
  .legend {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    i {
      width: var(--ui-space-8, 8px);
      height: var(--ui-space-8, 8px);
      border-radius: 50%;
      flex: none;
    }
  }
  .composition {
    display: grid;
    grid-template-columns: minmax(var(--ui-layout-48, 48px), max-content) minmax(2ch, auto) minmax(0, 1fr) 33%;
    > strong {
      text-align: right;
    }
    align-items: center;
    gap: var(--ui-space-12, 12px);
    min-height: var(--ui-layout-38, 38px);
    font-variant-numeric: tabular-nums;
    > :first-child {
      color: var(--workspace-text);
    }
  }
  .missing {
    grid-column: 2/-1;
  }
  .track {
    display: flex;
    height: var(--ui-space-8, 8px);
    background: var(--workspace-canvas);
    border-radius: 999px;
    overflow: hidden;
    i {
      box-shadow: inset 1px 0 var(--workspace-content);
    }
  }
  .panel:first-child .panel-heading {
    gap: var(--ui-space-6, 6px);
  }
  .panel:first-child h4 {
    width: 100%;
  }
  .type-legend {
    width: 33%;
  }
  .breakdown {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    color: var(--workspace-text);
    .legend {
      justify-content: center;
      overflow-wrap: anywhere;
    }
  }
  .suspect,
  .suspect dd {
    color: var(--workspace-file-text);
    font-weight: 600;
  }
  .coverage {
    display: flex;
    gap: var(--ui-space-16, 16px);
    align-items: center;
    margin-left: calc(-1 * var(--ui-space-8, 8px));
    dl {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--ui-space-12, 12px) var(--ui-space-24, 24px);
    }
    dl > div {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      column-gap: var(--ui-space-4, 4px);
    }
    dd {
      font-weight: 600;
    }
  }
  @media (min-width: 921px) and (max-height: 760px) {
    .governance-summary {
      gap: var(--ui-space-20, 20px);
    }
    .governance-summary__ai-entry {
      padding-block: var(--ui-space-18, 18px);
      p {
        margin-bottom: var(--ui-space-12, 12px);
      }
    }
    .summary-heading {
      margin-bottom: var(--ui-space-14, 14px);
    }
  }
  @media (max-width: 1199px) {
    .governance-summary__metric.b_btn {
      padding: var(--ui-space-14, 14px);
    }
    .task-grid,
    .charts {
      gap: var(--ui-space-10, 10px);
    }
    .task-title {
      gap: var(--ui-space-6, 6px);
    }
    .panel.card-container {
      padding: var(--ui-space-14, 14px);
    }
    .composition {
      gap: var(--ui-space-8, 8px);
    }
    .type-legend {
      width: 42%;
    }
    .composition {
      grid-template-columns: var(--ui-layout-48, 48px) minmax(2ch, auto) minmax(0, 1fr) 42%;
    }
    .coverage {
      gap: var(--ui-space-8, 8px);
      dl {
        gap: var(--ui-space-8, 8px);
      }
    }
  }
  @media (max-width: 920px) {
    .task-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .charts {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 767px) {
    .governance-summary {
      gap: var(--ui-space-10, 10px);
      font-size: var(--ui-font-11, 11px);
      h3 {
        font-size: var(--ui-font-15, 15px);
      }
      h4 {
        font-size: var(--ui-font-13, 13px);
      }
    }
    .governance-summary__ai-entry {
      padding: var(--ui-space-10, 10px) 40% var(--ui-space-10, 10px) var(--ui-space-16, 16px);
      border-radius: 14px;
      h2 {
        font-size: var(--ui-font-17, 17px);
        gap: var(--ui-space-6, 6px);
      }
      p {
        margin: var(--ui-space-6, 6px) 0 var(--ui-space-12, 12px);
        font-size: var(--ui-font-12, 12px);
        line-height: 1.6;
        overflow-wrap: anywhere;
      }
      .ai-action {
        min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
      }
      .short-description {
        display: block;
        margin-block: var(--ui-space-4, 4px);
      }
      .description,
      .auto-check {
        display: none;
      }
    }
    .ai-art {
      width: 42%;
      height: 48%;
      right: 0;
      top: 26%;
      object-fit: cover;
      object-position: 70% center;
      mask-image: linear-gradient(90deg, transparent, black 12%);
    }
    .overlap,
    .summary-heading time {
      display: none;
    }
    .short-overlap {
      display: inline;
    }
    .panel-heading {
      gap: var(--ui-space-4, 4px);
    }
    .summary-heading {
      gap: var(--ui-space-6, 6px);
      margin-block: calc(-1 * var(--ui-space-5, 5px));
    }
    .refresh.b_btn {
      font-size: var(--ui-font-11, 11px);
      min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
    }
    .governance-summary__metric.b_btn {
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
      min-height: var(--ui-layout-106, 106px);
      gap: var(--ui-space-2, 2px);
      font-size: var(--ui-font-11, 11px);
    }
    .task-title {
      font-size: var(--ui-font-13, 13px);
      gap: var(--ui-space-8, 8px);
    }
    .task-icon {
      width: var(--ui-layout-26, 26px);
      height: var(--ui-layout-26, 26px);
      border-radius: 9px;
    }
    .task-value {
      margin-top: 0;
    }
    .task-value strong {
      font-size: var(--ui-font-22, 22px);
    }
    .panel.card-container {
      padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px) var(--ui-space-8, 8px);
    }
    .composition {
      min-height: var(--ui-layout-26, 26px);
      gap: var(--ui-space-6, 6px);
    }
    .coverage {
      margin-left: 0;
    }
    .coverage dl {
      grid-template-columns: repeat(auto-fit, minmax(var(--ui-layout-96, 96px), 1fr));
    }
  }
  @media (max-width: 359px) {
    .governance-summary__metric.b_btn {
      padding: var(--ui-space-10, 10px);
    }
    .task-title {
      gap: var(--ui-space-4, 4px);
    }
    .task-arrow {
      display: none;
    }
    .summary-heading {
      flex-wrap: wrap;
    }
    .governance-summary__ai-entry {
      padding-right: 34%;
    }
    .ai-art {
      width: 34%;
    }
    .short-overlap {
      display: none;
    }
    .type-legend {
      width: 100%;
      justify-content: flex-end;
      gap: var(--ui-space-8, 8px);
    }
    .refresh {
      margin-left: auto;
    }
  }
</style>
