<template>
  <ol class="co-build-steps">
    <li
      v-for="step in steps"
      :key="step.key"
      :class="`is-${step.state}`"
      :aria-current="step.state === 'current' ? 'step' : undefined"
    >
      <span class="co-build-steps__dot">
        <SvgIcon v-if="STEP_MARKS[step.state]" :src="STEP_MARKS[step.state]!" size="11" aria-hidden="true" />
      </span>
      <strong>{{ labelOf(step) }}</strong>
      <time v-if="step.time" :datetime="step.time">{{ publicResourceDay(step.time, locale) }}</time>
      <small v-if="step.key === 'pending_review'">{{ t('coBuild.detail.pendingHint') }}</small>
      <BButton
        v-if="step.state === 'released' && detail.releaseUrl"
        type="text"
        size="inline"
        trailing-chevron
        @click="emit('changelog')"
        >{{ t('coBuild.detail.viewChangelog') }}</BButton
      >
      <BButton
        v-if="removable && step.updateId"
        type="ghost"
        size="inline"
        icon-only
        class="co-build-steps__remove"
        :disabled="disabled"
        :aria-label="t('coBuild.admin.deleteStep', { status: labelOf(step) })"
        @click="emit('remove', step.updateId, labelOf(step))"
      >
        <SvgIcon :src="icon.table_delete" size="15" />
      </BButton>
    </li>
  </ol>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeatureRequestDetail } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import { buildSteps, STEP_MARKS, type ProgressStep } from './coBuildData';

  const props = defineProps<{
    detail: FeatureRequestDetail;
    /** 开发者可以删除记错的阶段。 */
    removable: boolean;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ changelog: []; remove: [updateId: string, label: string] }>();
  const { t, locale } = useI18n();
  const steps = computed(() => buildSteps(props.detail));
  const labelOf = ({ key }: ProgressStep) =>
    t(key === 'submitted' || key === 'planPublished' ? `coBuild.detail.${key}` : `coBuild.status.${key}`);
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-steps {
    margin: 0;
    padding: var(--ui-space-12, 12px) var(--ui-space-12, 12px) 0;
    list-style: none;
    .co-build-dots(~'.co-build-steps__dot', var(--workspace-canvas));

    li {
      position: relative;
      min-height: var(--ui-layout-22, 22px);
      padding: 0 0 var(--ui-space-20, 20px) var(--ui-space-28, 28px);
      color: var(--workspace-muted);
    }
    li:last-child {
      padding-bottom: 0;
    }
    // 连线从圆点下方接到下一个圆点上方。
    li:not(:last-child)::before {
      content: '';
      position: absolute;
      top: var(--ui-space-20, 20px);
      bottom: calc(0px - var(--ui-space-2, 2px));
      left: calc(var(--ui-layout-14, 14px) / 2 - 1px);
      /* ui-density-fixed: 圆点之间的连线 */
      width: 2px;
      border-radius: 2px;
      background: var(--co-build-track);
    }
    li.is-done:not(:last-child)::before {
      background: var(--co-build-line);
    }
    strong {
      display: block;
      font-weight: 500;
      line-height: var(--ui-layout-22, 22px);
    }
    li:not(.is-upcoming) strong {
      color: var(--workspace-text);
      font-weight: var(--scene-strong);
    }
    time,
    small {
      display: block;
      font-size: var(--ui-font-12, 12px);
      line-height: 1.6;
    }
  }
  .co-build-steps__dot {
    top: var(--ui-space-4, 4px);
    left: 0;
  }
  .is-current .co-build-steps__dot {
    outline: 4px solid var(--workspace-purple-selected);
  }
  .co-build-steps .text_btn {
    margin-left: calc(0px - var(--ui-space-4, 4px));
    font-weight: var(--scene-strong);
  }
  .co-build-steps__remove.b_btn {
    position: absolute;
    top: calc(0px - var(--ui-space-3, 3px));
    right: 0;
    color: var(--workspace-muted);
  }
  // 桌面平时收起删除按钮，悬停或键盘移到时出现；触屏一直显示。
  @media (hover: hover) and (pointer: fine) {
    .co-build-steps__remove.b_btn:not(:focus-visible) {
      opacity: 0;
    }
    .co-build-steps li:hover .co-build-steps__remove.b_btn {
      opacity: 1;
    }
  }
</style>
