<template>
  <aside ref="directory" class="bookmark-directory-shell" :style="{ width: `${width}px` }">
    <div class="bookmark-browse-directory">
      <FilterPanel />
    </div>
    <WorkspaceSplitter
      v-if="maximum > minimum"
      side="start"
      resize-only
      :width="width"
      :min-width="minimum"
      :max-width="maximum"
      :label="$t('bookmarkHierarchy.resize')"
      @resize="resize"
      @reset="resize(dimension(defaultWidth, 'layout'))"
    />
  </aside>
</template>

<script lang="ts">
  import { ref } from 'vue';
  const defaultWidth = 228;
  const storageKey = 'light-note:bookmark-directory-width';
  function storedWidth() {
    try {
      return Number(localStorage.getItem(storageKey)) || defaultWidth;
    } catch {
      return defaultWidth;
    }
  }
  const preferredWidth = ref(storedWidth());
</script>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted } from 'vue';
  import FilterPanel from '@/view/home/FilterPanel.vue';
  import WorkspaceSplitter from '@/components/workspace/WorkspaceSplitter.vue';
  import { useUiDensity } from '@/composables/useUiDensity';

  const { dimension } = useUiDensity();
  const directory = ref<HTMLElement>();
  const availableWidth = ref(0);
  const minimum = computed(() => dimension(200, 'layout'));
  const maximum = computed(() => availableWidth.value
    ? Math.max(minimum.value, Math.min(dimension(420, 'layout'), availableWidth.value - dimension(480, 'layout')))
    : dimension(420, 'layout'));
  const width = computed(() => Math.min(maximum.value, Math.max(minimum.value, dimension(preferredWidth.value, 'layout'))));
  let observer: ResizeObserver | undefined;
  onMounted(() => {
    const parent = directory.value?.parentElement;
    if (!parent) return;
    availableWidth.value = parent.clientWidth;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => { availableWidth.value = parent.clientWidth; });
      observer.observe(parent);
    }
  });
  onBeforeUnmount(() => observer?.disconnect());

  function resize(pixels: number) {
    preferredWidth.value = Math.round(pixels * defaultWidth / dimension(defaultWidth, 'layout'));
    try { localStorage.setItem(storageKey, String(preferredWidth.value)); } catch { /* session only */ }
  }
</script>

<style scoped lang="less">
  @import (reference) "@/assets/css/workspace-surfaces.less";
  .bookmark-directory-shell {
    position: relative;
    min-width: 0;
    min-height: 0;
  }
  .bookmark-browse-directory {
    height: 100%;
    min-width: 0;
    min-height: 0;
    padding: var(--ui-space-12, 12px);
    box-sizing: border-box;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--card-border-color) 72%, transparent);
    border-radius: 14px;
    box-shadow: 0 12px 30px -28px color-mix(in srgb, var(--text-color) 38%, transparent);
    .workspace-open-surface();
  }

  :deep(.filter-panel),
  :deep(.header-input) {
    width: 100%;
    min-width: 0;
  }
</style>
