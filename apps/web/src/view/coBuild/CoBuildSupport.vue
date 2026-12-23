<template>
  <BButton
    class="co-build-support"
    :type="voted || quiet ? 'secondary' : 'primary'"
    :class="{ 'is-voted': voted }"
    :aria-pressed="voted"
    :aria-label="
      t(voted ? 'coBuild.unsupportLabel' : 'coBuild.supportLabel', { title: detail.title, count: detail.voteCount })
    "
    @click="emit('toggle')"
  >
    <SvgIcon :src="voted ? icon.coBuild.vote : icon.coBuild.voteOutline" size="19" />
    <span class="co-build-support__label" :data-reserve-label="t('coBuild.supported')">{{
      t(voted ? 'coBuild.supported' : 'coBuild.support')
    }}</span>
    <span class="co-build-support__count">{{ detail.voteCount }}</span>
  </BButton>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeatureRequestDetail } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{
    detail: FeatureRequestDetail;
    /** 开发者也能投票，但不是这一页的主要操作。 */
    quiet?: boolean;
  }>();
  const emit = defineEmits<{ toggle: [] }>();
  const { t } = useI18n();
  const voted = computed(() => Boolean(props.detail.viewerVoted));
</script>

<style scoped lang="less">
  .co-build-support.b_btn {
    gap: var(--ui-space-8, 8px);
    height: var(--ui-control-46, 46px);
    padding: 0 var(--ui-space-18, 18px);
    border-radius: 14px;
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
  }
  // 按较长的「已支持」留出宽度，点击后按钮不移动。
  .co-build-support__label {
    display: grid;
    justify-items: center;

    &::after {
      content: attr(data-reserve-label);
      height: 0;
      overflow: hidden;
      visibility: hidden;
    }
  }
  .co-build-support__count {
    min-width: 2ch;
    margin-left: var(--ui-space-4, 4px);
    padding-left: var(--ui-space-12, 12px);
    border-left: 1px solid currentColor;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }
  .co-build-support.b_btn:not(:disabled) {
    color: var(--workspace-purple-text);
  }
  .co-build-support.b_btn.primary_btn:not(:disabled) {
    border: 1px solid transparent;
    color: #fff;
  }
  .co-build-support.b_btn.is-voted:not(:disabled) {
    border-color: var(--workspace-purple-text);
    box-shadow: inset 0 0 0 0.5px var(--workspace-purple-text);
  }
  .primary_btn .co-build-support__count {
    border-color: rgba(255, 255, 255, 0.35);
  }
</style>
