<template>
  <!-- 常驻节点，读屏能播报内容变化；没有内容时整条移出视野并停止响应。 -->
  <div class="save-bar" :class="{ 'is-open': bar, 'is-warning': shown?.warning }" :inert="!bar || undefined">
    <template v-if="shown">
      <div class="save-bar__copy" role="status">
        <strong>{{ shown.title }}</strong>
        <small v-if="shown.hint">{{ shown.hint }}</small>
      </div>
      <BButton
        v-if="shown.secondary"
        type="text"
        class="save-bar__secondary"
        :disabled="busy"
        @click="shown.secondary.run"
        >{{ shown.secondary.label }}</BButton
      >
      <BButton
        v-if="shown.primary"
        :type="shown.primary.tone ? undefined : 'primary'"
        class="save-bar__primary"
        :class="shown.primary.tone && `is-${shown.primary.tone}`"
        :loading="busy"
        :disabled="shown.primary.disabled"
        @click="shown.primary.run"
        ><SvgIcon
          v-if="shown.primary.coin && !busy"
          :src="icon.growth.coin"
          size="16"
          aria-hidden="true"
        />{{ shown.primary.label }}</BButton
      >
    </template>
  </div>
</template>

<script lang="ts">
  export interface SaveBarContent {
    title: string;
    hint?: string;
    warning?: boolean;
    secondary?: { label: string; run: () => void };
    /** tone：gold 用于会员，soft 用于离开当前页去别处。 */
    primary?: { label: string; run: () => void; tone?: 'gold' | 'soft'; coin?: boolean; disabled?: boolean };
  }
</script>

<script setup lang="ts">
  import { ref, watch } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{ bar: SaveBarContent | null; busy: boolean }>();
  // 收起时保留最后的文字，避免下滑过程中先变空。
  const shown = ref<SaveBarContent | null>(null);
  watch(
    () => props.bar,
    (bar) => {
      if (bar) shown.value = bar;
    },
    { immediate: true },
  );
</script>

<style scoped lang="less">
  .save-bar {
    position: absolute;
    z-index: 3;
    right: 0;
    bottom: calc(var(--ui-space-24, 24px) + env(safe-area-inset-bottom));
    left: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    box-sizing: border-box;
    width: calc(100% - var(--ui-space-32, 32px));
    max-width: var(--ui-layout-560, 560px);
    min-height: var(--ui-layout-68, 68px);
    margin-inline: auto;
    padding: var(--ui-space-12, 12px) var(--ui-space-12, 12px) var(--ui-space-12, 12px) var(--ui-space-22, 22px);
    border-radius: 20px;
    color: #fff;
    background: #1d1a31;
    box-shadow: 0 18px 44px -12px rgba(24, 18, 66, 0.55);
    opacity: 0;
    visibility: hidden;
    transform: translateY(110px);
    transition:
      transform 0.34s cubic-bezier(0.2, 1.1, 0.3, 1),
      opacity 0.2s ease,
      visibility 0s linear 0.34s;
    &.is-open {
      opacity: 1;
      visibility: visible;
      transform: none;
      transition-delay: 0s;
    }
  }
  html[data-theme='night'] .save-bar {
    background: #353846;
    box-shadow:
      0 0 0 1px #4d5163,
      0 18px 44px -10px rgba(0, 0, 0, 0.8);
  }
  .save-bar__copy {
    flex: 1;
    min-width: 0;
    strong,
    small {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow-wrap: anywhere;
    }
    strong {
      -webkit-line-clamp: 1;
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
      line-height: 1.5;
    }
    small {
      color: #c3bfda;
      font-size: var(--ui-font-12, 12px);
      line-height: 1.5;
    }
  }
  .is-warning .save-bar__copy strong {
    color: #ffc46b;
  }
  .save-bar .save-bar__secondary.b_btn,
  .save-bar .save-bar__primary.b_btn {
    flex: none;
    height: var(--ui-control-44, 44px);
    border-radius: 13px;
    gap: var(--ui-space-6, 6px);
  }
  .save-bar .save-bar__secondary.b_btn {
    --btn-padding: var(--ui-space-14, 14px);
    color: #d3d0e6;
    &:enabled:hover {
      color: #fff;
      background: rgba(255, 255, 255, 0.1);
    }
  }
  .save-bar .save-bar__primary.b_btn {
    --btn-padding: var(--ui-space-20, 20px);
    font-weight: 600;
    &:disabled {
      color: #a9a5c2;
      background: rgba(255, 255, 255, 0.1);
    }
    &.is-soft {
      color: #fff;
      background: rgba(255, 255, 255, 0.16);
      &:enabled:hover {
        background: rgba(255, 255, 255, 0.24);
      }
    }
    &.is-gold {
      color: #4a2b12;
      background: linear-gradient(180deg, #ffe9bd, #eec67d);
    }
  }
  @media (max-width: 767px) {
    .save-bar {
      bottom: calc(var(--ui-space-14, 14px) + env(safe-area-inset-bottom));
      width: calc(100% - var(--ui-space-24, 24px));
      padding-inline-start: var(--ui-space-16, 16px);
    }
    .save-bar .save-bar__primary.b_btn {
      --btn-padding: var(--ui-space-16, 16px);
    }
    .save-bar .save-bar__secondary.b_btn {
      --btn-padding: var(--ui-space-8, 8px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .save-bar {
      transition: none;
    }
  }
</style>
