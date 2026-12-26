<template>
  <div class="overview-placeholder" :class="kind" :aria-label="t('common.loading')" aria-busy="true">
    <div class="shapes" aria-hidden="true">
      <b v-if="kind === 'tasks'">{{ t('growth.mobileGrowth.today') }}</b>
      <i v-else class="heading"></i>
      <div v-if="kind === 'tasks'" class="rows">
        <div v-for="n in 3" :key="n"><i></i><i></i><i></i></div>
      </div>
      <div v-else-if="kind === 'streak' || kind === 'medals'" class="circles">
        <i v-for="n in kind === 'streak' ? 7 : 3" :key="n"></i>
      </div>
      <i v-else class="line"></i>
      <i class="end"></i>
    </div>
    <span v-if="phase === 'slow' && kind === 'tasks'" role="status">{{ t('common.stillLoading') }}</span>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { useLoadingPhase } from '@/composables/useLoadingHint';

  const props = defineProps<{ kind: 'level' | 'tasks' | 'streak' | 'medals' | 'benefits' }>();
  const { t } = useI18n();
  // 仅任务卡负责慢网说明，骨架本身从首帧可见。
  const phase = useLoadingPhase(() => props.kind === 'tasks');
</script>

<style scoped lang="less">
  .overview-placeholder {
    position: relative;
    min-width: 0;
    width: 100%;
    box-sizing: border-box;
    span {
      position: absolute;
      bottom: var(--ui-space-8, 8px);
      left: var(--ui-space-24, 24px);
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
    }
  }
  .shapes {
    display: grid;
    gap: var(--ui-space-24, 24px);
    b {
      font-size: var(--ui-font-18, 18px);
      color: var(--text-color);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .shapes i {
      animation: breathe 1.4s ease-in-out 200ms infinite alternate;
    }
  }
  @keyframes breathe {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.65;
    }
  }
  i {
    display: block;
    height: var(--ui-layout-14, 14px);
    border-radius: 8px;
    background: color-mix(in srgb, var(--desc-color) 18%, transparent);
  }
  .heading {
    width: 32%;
    height: var(--ui-layout-22, 22px);
  }
  .line {
    width: 88%;
  }
  .end {
    width: 65%;
  }
  .level .heading {
    height: var(--ui-layout-32, 32px);
  }
  .tasks {
    min-height: var(--ui-layout-360, 360px);
    .end {
      width: 100%;
      height: var(--ui-layout-54, 54px);
    }
  }
  .rows {
    display: grid;
    gap: var(--ui-space-12, 12px);
    div {
      display: flex;
      align-items: center;
      gap: var(--ui-space-12, 12px);
      height: var(--ui-layout-54, 54px);
    }
    i:first-child {
      width: var(--ui-layout-34, 34px);
      height: var(--ui-layout-34, 34px);
    }
    i:nth-child(2) {
      width: 32%;
    }
    i:last-child {
      width: 14%;
      margin-left: auto;
      height: var(--ui-layout-22, 22px);
    }
  }
  .circles {
    display: flex;
    justify-content: space-around;
    i {
      width: var(--ui-layout-28, 28px);
      height: var(--ui-layout-28, 28px);
      border-radius: 50%;
    }
  }
  .streak .end {
    width: 100%;
    height: var(--ui-layout-74, 74px);
  }
  .medals,
  .benefits {
    min-height: var(--ui-layout-244, 244px);
  }
  .medals .circles i {
    width: var(--ui-layout-72, 72px);
    height: var(--ui-layout-72, 72px);
  }
  .benefits .line,
  .benefits .end {
    height: var(--ui-layout-64, 64px);
    width: 100%;
  }
</style>
