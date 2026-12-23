<template>
  <section class="publication-reading" :class="{ 'is-mobile': mobile }">
    <div v-if="!mobile" class="publication-reading__bar publication-reading__width">
      <span class="publication-reading__meta">{{ meta }}</span>
      <div class="publication-reading__actions"><slot name="actions" /></div>
    </div>
    <div v-auto-scrollbar class="publication-reading__scroll">
      <div class="publication-reading__width">
        <p v-if="mobile" class="publication-reading__meta">{{ meta }}</p>
        <h2>{{ title }}</h2>
        <slot name="notice" />
        <div class="publication-reading__body"><slot /></div>
      </div>
    </div>
    <footer v-if="mobile" class="publication-reading__footer"><slot name="actions" /></footer>
  </section>
</template>
<script setup lang="ts">
  /** Shared frame for reading a submission: actions share the text's edges; on phones they stay at the bottom. */
  defineProps<{ title: string; meta: string; mobile?: boolean }>();
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-reading {
    height: 100%;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    color: var(--text-color);
  }
  .publication-reading__width {
    width: 100%;
    max-width: .ui-layout(800px) [];
    box-sizing: border-box;
    margin: 0 auto;
    padding-inline: .ui-space(40px) [];
  }
  .publication-reading__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(12px) [];
    flex-shrink: 0;
    min-height: .ui-control(58px) [];
  }
  .publication-reading__meta {
    min-width: 0;
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .publication-reading__actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: .ui-space(8px) [];
  }
  .publication-reading__scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: .ui-space(8px) [] 0 var(--publication-reading-inset, .ui-space(48px) []);
    box-sizing: border-box;
  }
  h2 {
    margin: 0;
    font-family: 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif;
    font-size: .ui-font(28px) [];
    font-weight: 700;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .publication-reading__body {
    margin-top: .ui-space(22px) [];
    padding-top: .ui-space(24px) [];
    border-top: 1px solid var(--workspace-divider);
  }
  .is-mobile .publication-reading__width {
    padding-inline: .ui-space(20px) [];
  }
  .is-mobile .publication-reading__scroll {
    padding-block: .ui-space(4px) [] .ui-space(32px) [];
  }
  .is-mobile h2 {
    margin-top: .ui-space(6px) [];
    font-size: .ui-font(24px) [];
  }
  .publication-reading__footer {
    display: flex;
    flex-shrink: 0;
    gap: .ui-space(10px) [];
    padding: .ui-space(12px) [] .ui-space(16px) [] max(.ui-space(16px) [], env(safe-area-inset-bottom));
    border-top: 1px solid var(--workspace-divider);
    background: var(--workspace-content);
  }
  // 没有可做的操作时不留空底栏。
  .publication-reading__footer:empty {
    display: none;
  }
  .publication-reading__footer :deep(.b_btn) {
    flex: 1;
    min-width: 0;
    height: .ui-control(44px) [];
  }
</style>
