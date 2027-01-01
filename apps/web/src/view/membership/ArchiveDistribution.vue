<template>
  <div class="distribution" :class="{ complete: !pending && !issues }">
    <div class="headline">
      <strong>{{ status }}</strong>
      <BButton v-if="issues" type="text" size="small" @click="emit('explain')">
        {{ l('archiveSeeWhy') }}<SvgIcon :src="icon.arrow_right" size="14" />
      </BButton>
    </div>
    <div class="segments" role="img" :aria-label="description" :title="description">
      <i v-if="saved" class="saved" :style="{ flex: saved }"></i>
      <i v-if="issues" class="issues" :style="{ flex: issues }"></i>
      <i v-if="pending" class="pending" :style="{ flex: pending }"></i>
    </div>
    <div class="legend">
      <span
        ><i class="saved"></i>{{ l('savedLabel') }} <b>{{ saved }}</b></span
      >
      <span v-if="issues"
        ><i class="issues"></i>{{ l(issueLabel) }} <b>{{ issues }}</b></span
      >
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import type { Summary } from '@/api/memberServices';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useServiceText } from './serviceUi';

  const props = defineProps<{ summary: Summary }>();
  const emit = defineEmits<{ explain: [] }>();
  const { l } = useServiceText();
  const saved = computed(() => props.summary.counts.archiveSaved);
  const issues = computed(() => props.summary.failures.reduce((n, row) => n + Number(row.count), 0));
  const pending = computed(() => props.summary.counts.archiveActive + props.summary.counts.archiveWaiting);
  const issueLabel = computed(() =>
    pending.value && !props.summary.failures.some((row) => row.skipped) ? 'archiveFailedCount' : 'notSaved',
  );
  const status = computed(() =>
    pending.value
      ? l(props.summary.counts.archiveActive ? 'archiveRemaining' : 'archivePending', { n: pending.value })
      : l(issues.value ? 'archiveDone' : 'archiveAllSaved'),
  );
  const description = computed(() =>
    l('archiveDistribution', { saved: saved.value, issues: issues.value, pending: pending.value }),
  );
</script>
<style scoped>
  .distribution {
    min-width: 0;
    max-width: var(--ui-layout-228, 228px);
    font-variant-numeric: tabular-nums;
  }
  .headline,
  .legend,
  .legend span,
  .segments {
    display: flex;
    align-items: center;
  }
  .headline,
  .legend {
    justify-content: space-between;
    flex-wrap: wrap;
    column-gap: var(--ui-space-6, 6px);
  }
  .headline strong,
  .legend b {
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    color: var(--text-color);
  }
  .headline .b_btn {
    padding: 0;
    min-width: 0;
    gap: var(--ui-space-2, 2px);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-13, 13px);
  }
  .segments {
    gap: var(--ui-space-3, 3px);
    height: var(--ui-space-7, 7px);
    overflow: hidden;
    border-radius: var(--ui-space-8, 8px);
    margin-block: var(--ui-space-6, 6px) var(--ui-space-7, 7px);
  }
  .segments i {
    height: 100%;
    min-width: var(--ui-space-2, 2px);
    border-radius: var(--ui-space-2, 2px);
  }
  .legend {
    font-size: var(--ui-font-13, 13px);
    color: var(--sub-text-color);
  }
  .legend span {
    gap: var(--ui-space-5, 5px);
  }
  .legend i {
    width: var(--ui-space-7, 7px);
    height: var(--ui-space-7, 7px);
    border-radius: 50%;
  }
  .saved {
    background: var(--primary-color);
  }
  .complete .saved {
    background: var(--success-color);
  }
  .issues {
    background: var(--message-warning-color);
  }
  .pending {
    background: var(--button-outline);
  }
  @media (max-width: 767px) {
    .distribution {
      max-width: none;
      background: var(--surface-panel-bg);
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px) var(--ui-space-12, 12px);
      border-radius: var(--ui-space-10, 10px);
    }
    .legend {
      justify-content: flex-start;
      column-gap: var(--ui-space-20, 20px);
    }
    .headline .b_btn {
      min-height: var(--ui-control-36, 36px);
    }
  }
</style>
