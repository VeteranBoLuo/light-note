<template>
  <button
    class="b_btn"
    :type="nativeType"
    :style="{ border }"
    :class="[
      btnClass,
      sizeClass,
      {
        loading,
        disabled,
        'is-block': block,
        'is-icon-only': iconOnly,
        'text_btn--muted': type === 'text' && tone === 'muted',
        'ghost_btn--danger': type === 'ghost' && tone === 'danger',
        'has-decoration': !iconOnly && (leadingIcon || trailingChevron),
      },
    ]"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
  >
    <span v-if="iconOnly" class="btn-icon">
      <span class="btn-icon-content" :class="{ 'is-loading': loading }" :aria-hidden="loading || undefined"
        ><slot></slot
      ></span>
      <span v-if="loading" class="btn-spinner" aria-hidden="true"></span>
    </span>
    <template v-else>
      <span v-if="leadingIcon" class="btn-icon" aria-hidden="true">
        <SvgIcon :src="leadingIcon" :size="iconSize" :class="{ 'btn-leading-hidden': loading }" />
        <span v-if="loading" class="btn-spinner"></span>
      </span>
      <span v-else-if="loading" class="btn-spinner" aria-hidden="true"></span>
      <slot></slot>
      <SvgIcon
        v-if="trailingChevron && (!loading || leadingIcon)"
        class="btn-chevron"
        :src="icon.arrow_right"
        :size="iconSize"
        aria-hidden="true"
      />
    </template>
  </button>
</template>

<script lang="ts" setup>
  import { computed, PropType } from 'vue';

  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps({
    size: {
      type: String as PropType<'default' | 'small' | 'inline' | 'large'>,
      default: 'default',
    },
    type: {
      type: String as PropType<'primary' | 'soft' | 'secondary' | 'ghost' | 'text' | 'danger' | 'success' | 'function'>,
      default: '',
    },
    leadingIcon: String,
    trailingChevron: Boolean,
    tone: {
      type: String as PropType<'muted' | 'danger'>,
    },
    border: {
      type: String,
      default: '',
    },
    loading: {
      type: Boolean,
      default: false,
    },
    iconOnly: {
      type: Boolean,
      default: false,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    block: {
      type: Boolean,
      default: false,
    },
    nativeType: {
      type: String as PropType<'button' | 'submit' | 'reset'>,
      default: 'button',
    },
  });

  const btnClass = computed(() => (props.type || 'default') + '_btn');
  const sizeClass = computed(() => (props.size === 'default' ? '' : props.size + '_btn'));
  const iconSize = computed(() => (props.size === 'small' ? 14 : props.size === 'large' ? 18 : 16));
</script>

<style scoped lang="less">
  .b_btn {
    appearance: none;
    border: none;
    border-radius: 6px;
    white-space: nowrap;
    text-align: center;
    box-sizing: border-box;
    cursor: pointer;
    height: var(--ui-control-32, 32px);
    line-height: var(--ui-control-32, 32px);
    // 不让 border-width、outline 和布局尺寸参与插值，切换状态时不出现浏览器默认边框。
    transition:
      background-color 160ms ease-out,
      color 160ms ease-out;
    width: max-content;
    display: flex;
    justify-content: center;
    align-items: center;
    --btn-padding: var(--ui-space-15, 15px);
    --btn-loading-inset: 0px;
    padding: 0 max(0px, calc(var(--btn-padding) - var(--btn-loading-inset)));
    font-size: var(--ui-font-14, 14px);
    font-family: inherit;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;

    &:focus-visible {
      outline: 2px solid var(--focus-ring-color, #615ced);
      outline-offset: 2px;
    }
  }

  .b_btn.is-block {
    width: 100%;
  }
  .primary_btn,
  .danger_btn,
  .soft_btn,
  .ghost_btn,
  .secondary_btn,
  .text_btn {
    --btn-padding: var(--ui-space-14, 14px);
    border-radius: 8px;
    font-weight: 500;
  }

  .primary_btn {
    color: white;
    background-color: var(--button-primary-bg);
  }
  .danger_btn {
    color: white;
    background-color: var(--button-danger-bg);
  }
  .soft_btn {
    color: var(--button-soft-fg);
    background-color: var(--button-soft-bg);
  }
  .secondary_btn {
    color: var(--text-color);
    border: 1px solid var(--button-outline);
    background-color: var(--workspace-content);
  }
  .ghost_btn {
    color: var(--button-ghost-fg);
    background-color: transparent;
    border: 1px solid transparent;
  }
  .ghost_btn--danger {
    color: var(--button-danger-fg);
  }
  // 只有这些类型在两态都保留同宽的实线，才允许过渡描边颜色。
  .secondary_btn,
  .ghost_btn {
    transition-property: background-color, color, border-color;
  }
  .text_btn {
    background: transparent;
    color: var(--workspace-purple-text, var(--primary-color));
  }
  .text_btn--muted {
    color: var(--desc-color);
  }
  .text_btn--muted:focus-visible {
    color: var(--workspace-purple-text);
  }

  // 保留未指定类型的插槽按钮和历史配色，旧调用可按场景逐步迁移。
  .default_btn:where(:not(:disabled), .loading, [aria-busy='true']) {
    color: var(--text-color);
    background-color: var(--primary-btn-bg-color);
  }
  .success_btn {
    background-color: #52c41a;
    color: white;
  }
  .function_btn {
    background-color: #554dd5;
    color: white;
  }

  @media (hover: hover) and (pointer: fine) {
    .text_btn:not(:disabled):hover {
      color: color-mix(in srgb, var(--workspace-purple-text) 68%, var(--text-color));
    }
    .text_btn--muted:not(:disabled):hover {
      color: var(--workspace-purple-text);
    }
    .secondary_btn:not(:disabled):hover {
      border-color: var(--workspace-purple-text);
    }
    .ghost_btn:not(:disabled):hover {
      background-color: var(--button-ghost-hover);
      color: var(--text-color);
    }
    .ghost_btn--danger:not(:disabled):hover {
      background-color: var(--button-danger-wash);
      color: var(--button-danger-fg);
    }
    .soft_btn:not(:disabled):hover {
      background-color: var(--button-soft-hover);
    }
    .primary_btn:where(:not(:disabled)):hover {
      background-color: var(--button-primary-hover);
    }
    .danger_btn:where(:not(:disabled)):hover {
      background-color: var(--button-danger-hover);
    }
    .success_btn:where(:not(:disabled)):hover {
      background-color: #73d13d;
    }
    .default_btn:where(:not(:disabled)):hover {
      background-color: var(--primary-btn-h-bg-color);
    }
    .function_btn:where(:not(:disabled)):hover {
      background-color: #6762ee;
    }
  }

  .primary_btn:not(:disabled):active {
    background-color: var(--button-primary-pressed);
  }
  .danger_btn:not(:disabled):active {
    background-color: var(--button-danger-pressed);
  }
  .soft_btn:not(:disabled):active {
    background-color: var(--button-soft-pressed);
  }
  .secondary_btn:not(:disabled):active {
    border-color: var(--workspace-purple-text);
    background-color: var(--workspace-canvas);
  }
  .ghost_btn:not(:disabled):active {
    background-color: var(--button-ghost-pressed);
  }
  .ghost_btn--danger:not(:disabled):active {
    background-color: var(--button-danger-wash-pressed);
  }
  .text_btn:not(:disabled):active {
    color: color-mix(in srgb, var(--workspace-purple-text) 45%, var(--text-color));
  }

  .ghost_btn[aria-pressed='true']:not(.ghost_btn--danger):where(:enabled, .loading) {
    border-color: var(--workspace-purple-text);
    color: var(--button-soft-fg);
    background-color: var(--button-soft-bg);
  }

  .small_btn {
    --btn-padding: var(--ui-space-10, 10px);
    border-radius: 6px;
    height: var(--ui-control-24, 24px);
    line-height: var(--ui-control-24, 24px);
    font-size: var(--ui-font-12, 12px);
  }
  .inline_btn {
    --btn-padding: var(--ui-space-10, 10px);
    border-radius: 7px;
    height: var(--ui-control-28, 28px);
    line-height: var(--ui-control-28, 28px);
    font-size: var(--ui-font-13, 13px);
  }
  .large_btn {
    --btn-padding: var(--ui-space-20, 20px);
    height: var(--ui-control-40, 40px);
    line-height: var(--ui-control-40, 40px);
    font-size: var(--ui-font-16, 16px);
  }
  .has-decoration {
    gap: var(--ui-space-6, 6px);
  }
  .text_btn.has-decoration {
    flex-shrink: 0;
    gap: var(--ui-space-4, 4px);
    --btn-padding: var(--ui-space-4, 4px);
  }
  .text_btn--muted .btn-chevron {
    opacity: 0.8;
  }
  .btn-chevron {
    flex: none;
  }
  .text_btn:not(.has-decoration):not(.is-icon-only) {
    --btn-padding: var(--ui-space-10, 10px);
  }
  .is-icon-only:where(.primary_btn, .soft_btn, .secondary_btn, .ghost_btn, .danger_btn, .text_btn) {
    width: auto;
    aspect-ratio: 1;
    padding-inline: 0;
    flex-shrink: 0;
  }

  // 原生 disabled 也覆盖工具脚本直接禁用的按钮。自绘进度的操作用 aria-busy 保留加载配色。
  button.b_btn:disabled:not(.loading, [aria-busy='true']) {
    cursor: not-allowed;
    box-shadow: none;
    color: var(--button-disabled-fg);

    &:not(.default_btn) {
      opacity: 1;
      border-color: transparent;
    }
    &:is(.ghost_btn, .text_btn) {
      background: transparent;
    }
  }
  // 默认类型也用于目录行等自定义插槽。以低优先级提供底纹，让调用方的透明或自定义背景优先。
  :where(.default_btn:disabled:not(.loading, [aria-busy='true'])),
  .b_btn:disabled:not(.loading, [aria-busy='true']):is(.primary_btn, .danger_btn, .soft_btn, .secondary_btn, .success_btn, .function_btn) {
    background-color: var(--button-disabled-bg);
    background-image: repeating-linear-gradient(
      -45deg,
      transparent 0 0.35em,
      var(--button-disabled-stripe) 0.35em calc(0.35em + 1px)
    );
  }
  .b_btn.loading {
    cursor: progress;
  }

  @media (hover: none) and (pointer: coarse) {
    .b_btn:where(.default_btn, .success_btn, .function_btn):not(:disabled):active {
      opacity: 0.72;
    }
  }

  html.light-note-mobile-rendering {
    .inline_btn,
    .text_btn.has-decoration {
      min-height: var(--ui-control-32, 32px);
    }
    .inline_btn {
      font-size: var(--ui-font-14, 14px);
    }
    .large_btn.is-block,
    .danger_btn,
    .ghost_btn--danger,
    .is-icon-only:where(.primary_btn, .soft_btn, .secondary_btn, .ghost_btn, .danger_btn, .text_btn) {
      min-height: var(--ui-control-44, 44px);
      min-width: var(--ui-control-44, 44px);
    }
  }

  .btn-spinner {
    display: inline-block;
    width: var(--ui-layout-14, 14px);
    height: var(--ui-layout-14, 14px);
    box-sizing: border-box;
    margin-inline-end: var(--ui-space-4, 4px);
    border: 2px solid currentColor;
    border-top-color: transparent;
    border-radius: 50%;
    animation: btn-spin 0.6s linear infinite;
    flex-shrink: 0;
  }

  // 纯文字用两侧留白容纳转圈。带尾箭头时用同尺寸转圈替换箭头。
  .b_btn.loading:not(.has-decoration):not(.is-icon-only):not(.default_btn) {
    --btn-loading-inset: calc((var(--ui-layout-14, 14px) + var(--ui-space-4, 4px)) / 2);
  }
  .has-decoration > .btn-spinner {
    margin: 0;
    width: var(--ui-layout-16, 16px);
    height: var(--ui-layout-16, 16px);
  }
  .small_btn.has-decoration > .btn-spinner {
    width: var(--ui-layout-14, 14px);
    height: var(--ui-layout-14, 14px);
  }
  .large_btn.has-decoration > .btn-spinner {
    width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
  }

  // 保留原图标的占位，转圈覆盖同一盒子，不参与横向挤压。
  .btn-icon {
    position: relative;
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
  }

  .btn-icon-content {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .btn-leading-hidden,
  .btn-icon-content.is-loading {
    visibility: hidden;
  }

  .btn-icon > .btn-spinner {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    box-sizing: border-box;
  }

  @keyframes btn-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .b_btn {
      transition: none;
    }

    .btn-spinner {
      animation-duration: 1.2s;
    }
  }
</style>
