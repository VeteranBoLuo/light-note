<template>
  <section class="note-import-stage" :class="{ 'is-full': full, 'is-over': state === 'over' }">
    <div class="note-import-stage__copy" :aria-live="live ? 'polite' : undefined">
      <span v-if="failed" class="note-import-stage__alert" aria-hidden="true">!</span>
      <h3>{{ title }}</h3>
      <p v-if="description">{{ description }}</p>
      <slot />
    </div>
    <NoteImportScene :state="state" :restore="restore" />
  </section>
</template>

<script setup lang="ts">
  import NoteImportScene from './NoteImportScene.vue';

  /** 选文件、读取、导入和结果共用的画面，只换文字和插画状态。 */
  withDefaults(
    defineProps<{
      title: string;
      description?: string;
      state?: 'idle' | 'over' | 'in' | 'done';
      /** 内容较少的结果页让插画占满剩余高度。 */
      full?: boolean;
      failed?: boolean;
      live?: boolean;
      /** 从备份恢复：插画换成笔记、书签和文件。 */
      restore?: boolean;
    }>(),
    { description: '', state: 'idle', full: false, failed: false, live: false, restore: false },
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .note-import-stage {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--note-import-stage);
  }
  .note-import-stage::after {
    content: '';
    position: absolute;
    z-index: 2;
    inset: .ui-space(12px) [];
    border: 2px dashed transparent;
    border-radius: 14px;
    pointer-events: none;
    transition: border-color 0.18s;
  }
  .note-import-stage.is-over::after {
    border-color: var(--primary-color);
  }
  .note-import-stage__copy {
    position: relative;
    z-index: 1;
    padding: .ui-space(44px) [] .ui-space(48px) [] 0;
  }
  .note-import-stage__alert {
    display: grid;
    place-items: center;
    width: .ui-layout(28px) [];
    height: .ui-layout(28px) [];
    margin-bottom: .ui-space(12px) [];
    border-radius: 50%;
    background: var(--danger-fill-bg);
    color: #fff;
    font-size: .ui-font(17px) [];
    font-weight: 700;
  }
  h3 {
    margin: 0;
    font-size: .ui-font(28px) [];
    font-weight: 700;
    line-height: 1.3;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }
  p {
    margin: .ui-space(8px) [] 0 0;
    color: var(--note-import-stage-sub);
    font-size: .ui-font(15px) [];
    line-height: 1.6;
  }
  @media (max-width: 767px) {
    .note-import-stage {
      flex: none;
      /* ui-density-fixed: 手机首屏同时露出插画和下方来源 */
      min-height: 392px;
    }
    .note-import-stage.is-full {
      flex: 1;
    }
    .note-import-stage::after {
      display: none;
    }
    .note-import-stage__copy {
      padding: .ui-space(26px) [] .ui-space(20px) [] 0;
    }
    h3 {
      font-size: .ui-font(23px) [];
    }
    p {
      margin-top: .ui-space(4px) [];
      font-size: .ui-font(14px) [];
    }
    :deep(.note-import-scene) {
      /* ui-density-fixed: 插画按原型比例裁切 */
      height: 230px;
    }
    .is-full :deep(.note-import-scene) {
      /* ui-density-fixed: 插画按原型比例裁切 */
      height: 320px;
    }
  }
</style>
