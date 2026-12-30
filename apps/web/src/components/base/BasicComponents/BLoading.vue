<template>
  <div v-if="bar" v-show="loading" class="b-loading-bar" role="progressbar" :aria-label="title" :aria-valuetext="title">
    <span class="b-loading-bar__indicator" aria-hidden="true"></span>
  </div>
  <div v-else-if="inline" v-show="visible" class="b-loading-inline" :class="{ 'is-delayed': delayed }" role="status" aria-live="polite">
    <span class="b-loading-inline__indicator" aria-hidden="true">
      <slot name="indicator"><i></i><i></i><i></i></slot>
    </span>
    <span class="b-loading-inline__title">
      <slot name="title">{{ displayTitle }}</slot>
    </span>
  </div>
  <div
    v-else
    v-show="!!$slots.default || visible"
    class="loader-container"
    :class="{ 'is-standalone': !$slots.default && visible, 'is-visible': visible }"
    :aria-busy="loading"
  >
    <div v-if="$slots.default" class="b-loading-content" :inert="contentInert || undefined" :aria-busy="contentInert || undefined">
      <slot></slot>
    </div>
    <div v-if="visible" class="b-loading-overlay" :class="{ 'is-delayed': delayed }" role="status" aria-live="polite">
      <span class="b-loading-inline__indicator" aria-hidden="true"><slot name="indicator"><i></i><i></i><i></i></slot></span>
      <span v-if="displayTitle || $slots.title" class="b-loading-inline__title">
        <slot name="title">{{ displayTitle }}</slot>
      </span>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, getCurrentInstance } from 'vue';

  import { useLoadingPhase } from '@/composables/useLoadingHint';

  const props = defineProps({
    // 仅普通查询显式开启；提交、上传和路由进度沿用即时反馈。
    delayed: Boolean,
    contentInert: Boolean,
    loading: {
      type: Boolean,
      default: false,
    },
    title: {
      type: String,
      default: '',
    },
    inline: {
      type: Boolean,
      default: false,
    },
    bar: {
      type: Boolean,
      default: false,
    },
  });
  const instance = getCurrentInstance();
  const phase = useLoadingPhase(() => props.delayed && props.loading);
  const visible = computed(() => props.loading && (!props.delayed || phase.value !== 'hidden'));
  const displayTitle = computed(() => {
    if (props.delayed && phase.value === 'slow')
      return instance?.appContext.config.globalProperties.$t?.('common.stillLoading') || props.title;
    const fallback = props.inline
      ? ''
      : instance?.appContext.config.globalProperties.$t?.('common.loading') || 'Loading';
    return (props.title || fallback).replace(/(?:\.{3}|…)+\s*$/u, '').trim();
  });
</script>

<style lang="less" scoped>
  // 请求刚过阈值就返回时，让提示淡入，数据到达直接撤掉，不等待动画结束。
  @media (prefers-reduced-motion: no-preference) {
    .is-delayed {
      animation: b-loading-appear 120ms ease-in;
    }
  }
  .disable-animations .is-delayed {
    animation: none;
  }
  @keyframes b-loading-appear {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .b-loading-bar {
    position: fixed;
    z-index: 1200;
    top: 0;
    left: 0;
    width: 100%;
    height: 3px;
    overflow: hidden;
    pointer-events: none;
    background: rgba(78, 75, 70, 0.12);
  }

  .b-loading-bar__indicator {
    width: 38%;
    height: 100%;
    display: block;
    background: var(--primary-color, #4e4b46);
    transform: translate3d(-120%, 0, 0);
    animation: b-loading-bar-move 1.05s ease-in-out infinite;
  }

  @keyframes b-loading-bar-move {
    0% {
      transform: translate3d(-120%, 0, 0);
    }

    55% {
      transform: translate3d(90%, 0, 0);
    }

    100% {
      transform: translate3d(300%, 0, 0);
    }
  }

  :global(.disable-animations .b-loading-bar__indicator) {
    width: 100%;
    opacity: 0.65;
    transform: none;
    animation: none !important;
  }

  .b-loading-inline {
    display: inline-flex;
    align-items: center;
    min-height: var(--ui-layout-32, 32px);
    gap: var(--ui-space-9, 9px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }

  .b-loading-inline__indicator {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-3, 3px);
  }

  .b-loading-inline__indicator i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--primary-color);
    animation: b-loading-inline-pulse 1.1s ease-in-out infinite;
  }

  .b-loading-inline__indicator i:nth-child(2) {
    animation-delay: 0.14s;
  }

  .b-loading-inline__indicator i:nth-child(3) {
    animation-delay: 0.28s;
  }

  @keyframes b-loading-inline-pulse {
    0%,
    60%,
    100% {
      opacity: 0.35;
      transform: translateY(0);
    }
    30% {
      opacity: 1;
      transform: translateY(-2px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .b-loading-bar__indicator {
      width: 100%;
      opacity: 0.65;
      transform: none;
      animation: none;
    }

    .b-loading-inline__indicator i {
      animation: none;
      opacity: 0.65;
    }
  }

  .loader-container {
    position: relative;
    height: 100%;
    width: 100%;
  }
  .loader-container.is-standalone {
    min-height: var(--ui-layout-100, 100px);
  }
  .loader-container.both-center {
    position: absolute;
  }
  // 同范围更新时保留已有内容，交互保护仍由列表自身的 inert 控制。
  .b-loading-inline.is-refreshing {
    position: absolute;
    left: 50%;
    bottom: var(--ui-space-16, 16px);
    transform: translateX(-50%);
    z-index: 2;
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    border-radius: var(--ui-space-10, 10px);
    background: var(--menu-body-bg-color);
    box-shadow: var(--surface-card-shadow);
    pointer-events: none;
    white-space: nowrap;
  }
  .b-loading-content {
    height: 100%;
  }
  .loader-container.is-visible > .b-loading-content {
    opacity: 0.35;
    filter: blur(1px);
  }
  .b-loading-overlay {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    pointer-events: none;
  }
  .b-loading-overlay .b-loading-inline__indicator {
    gap: var(--ui-space-5, 5px);
  }
  .b-loading-overlay .b-loading-inline__indicator i {
    width: 8px;
    height: 8px;
  }
  :global(.disable-animations .b-loading-inline__indicator i) {
    animation: none !important;
    opacity: 0.65;
  }
</style>
