<template>
  <p v-if="current < 0" class="co-build-track-status">
    <CoBuildStatus :status="status" />
    <span v-if="status === 'pending_review'">{{ t('coBuild.detail.pendingHint') }}</span>
  </p>
  <ol v-else class="co-build-track">
    <li
      v-for="(key, index) in PROGRESS_STEPS"
      :key="key"
      :class="`is-${stateOf(index)}`"
      :aria-current="index === current ? 'step' : undefined"
    >
      <span class="co-build-track__dot">
        <SvgIcon v-if="STEP_MARKS[stateOf(index)]" :src="STEP_MARKS[stateOf(index)]!" size="11" aria-hidden="true" />
      </span>
      {{ t(`coBuild.status.${key}`) }}
      <time v-if="stateOf(index) === 'released' && detail.releasedAt" :datetime="detail.releasedAt">{{
        publicResourceDay(detail.releasedAt, locale)
      }}</time>
    </li>
  </ol>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeatureRequestDetail, FeatureRequestProgressStatus } from '@/api/featureRequestApi';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import CoBuildStatus from './CoBuildStatus.vue';
  import { PROGRESS_STEPS, requestStatus, STEP_MARKS, type ProgressStep } from './coBuildData';

  /** 手机上的横向进度：四个阶段占一行，没有继续推进的只显示状态。 */
  const props = defineProps<{ detail: FeatureRequestDetail }>();
  const { t, locale } = useI18n();
  const status = computed(() => requestStatus(props.detail));
  const current = computed(() => PROGRESS_STEPS.indexOf(status.value as FeatureRequestProgressStatus));

  function stateOf(index: number): ProgressStep['state'] {
    if (index < current.value) return 'done';
    if (index > current.value) return 'upcoming';
    return PROGRESS_STEPS[index] === 'released' ? 'released' : 'current';
  }
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-track-status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    margin: var(--ui-space-12, 12px) 0 0;
    color: var(--scene-muted);
    font-size: var(--ui-font-13, 13px);
  }
  .co-build-track {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin: var(--ui-space-16, 16px) 0 0;
    padding: 0;
    list-style: none;
    .co-build-dots(~'.co-build-track__dot', var(--workspace-content));

    li {
      position: relative;
      padding: var(--ui-space-21, 21px) var(--ui-space-2, 2px) 0;
      color: var(--scene-muted);
      font-size: var(--ui-font-12, 12px);
      line-height: 1.5;
      text-align: center;
    }
    // 连线在圆点之间，两端各留一点空隙。
    li + li::before {
      content: '';
      position: absolute;
      top: calc(var(--ui-layout-14, 14px) / 2 - 1px);
      right: calc(50% + var(--ui-space-11, 11px));
      left: calc(var(--ui-space-11, 11px) - 50%);
      /* ui-density-fixed: 圆点之间的连线 */
      height: 2px;
      border-radius: 2px;
      background: var(--co-build-track);
    }
    li:not(.is-upcoming) {
      color: var(--workspace-text);
      font-weight: var(--scene-strong);
    }
    li + li:not(.is-upcoming)::before {
      background: var(--co-build-line);
    }
    time {
      display: block;
      color: var(--scene-muted);
      font-size: var(--ui-font-11, 11px);
      font-weight: 400;
    }
  }
  .co-build-track__dot {
    top: 0;
    left: calc(50% - var(--ui-layout-14, 14px) / 2);
  }
</style>
