<template>
  <section class="transfer-card" role="status" :aria-label="label">
    <NoteImportMark v-if="mark" class="transfer-card__mark" :mark="mark" size="large" />
    <span
      v-else
      class="transfer-card__ring"
      :class="{ 'is-unknown': percent === null }"
      :style="{ '--percent': `${percent ?? 25}%` }"
      aria-hidden="true"
    />
    <div>
      <strong>{{ title }}</strong>
      <small>{{ description }}</small>
    </div>
    <BButton type="text" @click="emit('open')">{{ action }}</BButton>
    <BButton v-if="mark" type="ghost" icon-only :aria-label="t('common.close')" @click="emit('close')">
      <SvgIcon :src="icon.common.close" size="16" aria-hidden="true" />
    </BButton>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { NoteImportMark as Mark } from '@/utils/noteImportPresentation';
  import NoteImportMark from './NoteImportMark.vue';

  /** 窗口关掉后留在右下角的进度卡，导入笔记和从备份恢复共用。 */
  defineProps<{
    label: string;
    title: string;
    description: string;
    /** 还不知道总数时传 null，只显示正在进行。 */
    percent: number | null;
    mark: Mark | null;
    action: string;
  }>();
  const emit = defineEmits<{ open: []; close: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .transfer-card {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    box-sizing: border-box;
    width: 100%;
    padding: .ui-space(12px) [] .ui-space(8px) [] .ui-space(12px) [] .ui-space(16px) [];
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--menu-body-bg-color);
    // 外层容器只留了 16px 边距，阴影不能超出，否则会被裁出直边。
    box-shadow: 0 3px 12px rgba(20, 16, 60, 0.14);
    color: var(--text-color);
  }
  .transfer-card + .transfer-card {
    margin-top: .ui-space(8px) [];
  }
  .transfer-card > div {
    flex: 1;
    min-width: 0;
  }
  strong {
    display: block;
    font-size: .ui-font(14px) [];
    font-weight: 600;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    overflow: hidden;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .transfer-card .b_btn {
    flex: none;
  }
  .transfer-card__mark {
    width: .ui-layout(34px) [];
    height: .ui-layout(34px) [];
    font-size: .ui-font(16px) [];
  }
  .transfer-card__ring {
    flex: none;
    width: .ui-layout(36px) [];
    height: .ui-layout(36px) [];
    border-radius: 50%;
    background: conic-gradient(var(--primary-color) var(--percent), var(--workspace-purple-selected) 0);
    -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
    mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
  }
  .transfer-card__ring.is-unknown {
    animation: transfer-card-ring 1s linear infinite;
  }
  @keyframes transfer-card-ring {
    to {
      transform: rotate(1turn);
    }
  }
  @media (max-width: 767px) {
    .transfer-card .b_btn {
      min-height: .ui-control(44px) [];
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .transfer-card__ring.is-unknown {
      animation: none;
    }
  }
</style>
