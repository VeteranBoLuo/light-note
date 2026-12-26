<template>
  <div
    ref="layout"
    class="community-layout"
    :style="availableHeight ? { '--community-available-height': availableHeight + 'px' } : undefined"
    :class="{ 'is-disabled': disabled, 'is-chat': chat, 'split-feed': splitFeed, 'has-context': !disabled && $slots.aside }"
  >
    <aside v-show="!disabled" class="community-layout-nav"><slot name="navigation" /></aside>
    <div class="community-layout-main">
      <div ref="content" class="community-layout-content"><slot /></div>
      <aside v-if="!disabled && $slots.aside" class="community-layout-context"><slot name="aside" /></aside>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { onMounted, onBeforeUnmount, ref } from 'vue';
  defineProps<{ disabled?: boolean; chat?: boolean; splitFeed?: boolean }>();
  const content = ref<HTMLElement>();
  defineExpose({ content });
  const layout = ref<HTMLElement>();
  const availableHeight = ref(0);
  let observer: ResizeObserver | undefined;
  onMounted(() => {
    const parent = layout.value?.parentElement;
    if (!parent) return;
    const measure = () => {
      availableHeight.value = parent.clientHeight;
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(parent);
    }
  });
  onBeforeUnmount(() => observer?.disconnect());
</script>
<style lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';

  .community-surface {
    .workspace-open-surface();
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: auto;
    box-sizing: border-box;
    // 整行悬停用很浅的底，行内按钮再用常规悬停色叠在上面。
    --community-row-hover: #f8f7ff;
  }
  html[data-theme='night'] .community-surface {
    --community-row-hover: #2e3038;
  }
</style>
<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';

  .community-layout {
    .workspace-open-surface();
    --community-sidebar-width: var(--ui-layout-228, 228px);
    --community-sidebar-padding: var(--ui-space-12, 12px);
    display: grid;
    grid-template-columns: var(--community-sidebar-width) minmax(0, 1fr);
    width: 100%;
    box-sizing: border-box;
    min-height: 100%;
    color: var(--text-color);
  }
  .community-layout-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    width: 100%;
    max-width: calc(var(--ui-layout-1600, 1600px) - var(--community-sidebar-width));
    min-width: 0;
    min-height: 0;
    margin-inline: auto;
  }
  .has-context .community-layout-main {
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-260, 260px);
  }
  .community-layout-nav {
    position: sticky;
    top: 0;
    height: 100%;
    max-height: var(--community-available-height, calc(100vh - var(--ui-layout-80, 80px)));
    overflow: auto;
    box-sizing: border-box;
    border-right: 1px solid var(--workspace-divider);
    padding: var(--ui-space-12, 12px) var(--community-sidebar-padding) 0;
    min-width: 0;
  }
  .community-layout-content {
    min-width: 0;
    --community-content-top: var(--ui-space-32, 32px);
    padding: var(--community-content-top) var(--ui-space-38, 38px) var(--ui-space-72, 72px);
    box-sizing: border-box;
  }
  .community-layout-context {
    padding: var(--ui-space-32, 32px) var(--ui-space-24, 24px);
    border-left: 1px solid var(--workspace-divider);
    min-width: 0;
  }
  .community-layout.is-post-detail .community-layout-context {
    position: sticky;
    top: 0;
    align-self: start;
    max-height: var(--community-available-height, calc(100vh - var(--ui-layout-80, 80px)));
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
  }
  .is-post-detail .community-layout-context :deep(.post-detail-tools-target) {
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  /* 广场和我的发布：内容居中，两侧留白随窗口变宽，滚动条仍在最右边。 */
  .is-community-page .community-layout-main {
    max-width: none;
  }
  .is-community-page .community-layout-content {
    --community-content-top: var(--ui-space-24, 24px);
    --community-content-side: var(--ui-space-38, 38px);
    padding: var(--community-content-top)
      max(var(--community-content-side), calc((100% - var(--ui-layout-1120, 1120px)) / 2)) var(--ui-space-64, 64px);
  }
  .community-layout.split-feed {
    height: 100%;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr);
  }
  .split-feed .community-layout-main {
    grid-template-rows: minmax(0, 1fr);
  }
  .split-feed .community-layout-content.community-layout-content {
    padding-top: 0;
  }
  .split-feed .community-layout-content::before {
    content: '';
    display: block;
    height: var(--community-content-top);
  }
  .split-feed .community-layout-nav,
  .split-feed .community-layout-content,
  .split-feed .community-layout-context {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    overflow-anchor: none;
  }
  .community-layout.is-chat {
    grid-template-rows: minmax(0, 1fr);
    height: 100%;
    min-height: 0;
  }
  .is-chat .community-layout-main {
    max-width: none;
    grid-template-rows: minmax(0, 1fr);
  }
  .is-chat .community-layout-content {
    padding: 0;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .is-chat .community-layout-nav {
    max-height: none;
  }
  @media (min-width: 768px) {
    .community-layout-nav {
      overflow: hidden;
      overflow: clip;
    }
  }
  @media (min-width: 768px) and (max-height: 420px) {
    .community-layout-nav {
      padding-block-start: var(--ui-space-4, 4px);
    }
  }
  .community-layout.is-disabled {
    display: block;
    padding: var(--ui-space-18, 18px);
    box-sizing: border-box;
  }
  .is-disabled .community-layout-content {
    width: 100%;
    max-width: var(--ui-layout-1080, 1080px);
    margin: 0 auto;
  }
  @media (max-width: 1199px) {
    .community-layout {
      --community-sidebar-width: var(--ui-layout-200, 200px);
    }
    .has-context .community-layout-main {
      grid-template-columns: minmax(0, 1fr);
    }
    .community-layout-context,
    .community-layout.is-post-detail .community-layout-context {
      display: none;
    }
    .community-layout-content {
      --community-content-top: var(--ui-space-28, 28px);
      padding: var(--community-content-top) var(--ui-space-28, 28px) var(--ui-space-72, 72px);
    }
  }
  @media (max-width: 1199px) {
    .is-community-page .community-layout-content {
      --community-content-top: var(--ui-space-20, 20px);
      --community-content-side: var(--ui-space-28, 28px);
    }
  }
  @media (min-width: 768px) and (max-height: 760px) {
    .is-community-page .community-layout-content {
      --community-content-top: var(--ui-space-16, 16px);
    }
  }
  @media (max-width: 767px) {
    // The mobile navigation already names the page; retain a heading for assistive technology.
    :deep(.community-page-title) {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    .community-layout {
      --community-sidebar-width: 0px;
      display: flex;
      flex-direction: column;
    }
    .is-chat .community-layout-main {
      flex: 1;
    }
    .community-layout-nav {
      position: static;
      height: auto;
      max-height: none;
      border-right: 0;
      border-bottom: 1px solid var(--workspace-divider);
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
      flex: 0 0 auto;
    }
    .community-layout-content {
      padding: var(--ui-space-20, 20px) var(--ui-space-16, 16px) var(--ui-space-88, 88px);
    }
    .is-community-page {
      --community-mobile-bar: 49px;
    }
    // 模块切换栏留在顶部，换模块和搜索不用先滚回去。
    .is-community-page .community-layout-nav {
      position: sticky;
      top: 0;
      z-index: 101;
      display: flex;
      align-items: center;
      height: var(--community-mobile-bar);
      padding: 0 var(--ui-space-6, 6px) 0 var(--ui-space-12, 12px);
      background: var(--workspace-open-canvas);
    }
    .is-community-page .community-layout-nav > :deep(*) {
      flex: 1;
    }
    .is-community-page .community-layout-content {
      padding: 0 var(--ui-space-16, 16px) var(--ui-space-40, 40px);
    }
    .community-layout.is-disabled {
      display: flex;
      padding: 0;
    }
  }
</style>
