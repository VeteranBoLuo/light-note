<template>
  <div class="landing-shots" :style="{ aspectRatio: `${width} / ${height}` }">
    <template v-for="item in items" :key="item.key">
      <template v-if="requested.has(item.key)">
        <img
          v-for="theme in THEMES"
          :key="theme"
          loading="lazy"
          :class="['landing-shots__image', `landing-only-${theme}`, { 'is-shown': item.key === shown }]"
          v-bind="source(item.key, theme)"
          :width="width"
          :height="height"
          :alt="item.alt"
          :aria-hidden="item.key !== shown || undefined"
          draggable="false"
          @load="settle(item.key)"
          @error="settle(item.key)"
        />
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { reactive, ref, watch } from 'vue';
  import type { LandingShotSource, LandingTheme } from '../landingShots.ts';

  /**
   * 深浅两张图同时在 DOM 里，由 CSS 按主题显示：预渲染 HTML 不知道访客的主题，改 src 会闪错图。
   * 隐藏的图片配合 loading="lazy" 不会下载；它必须写在图片地址前面，浏览器一拿到地址就决定要不要下载。
   * 未选中的画面等到第一次需要时才加载，加载完再换，切换不露白。
   */
  const props = defineProps<{
    items: { key: string; alt: string }[];
    active: string;
    width: number;
    height: number;
    source: (key: string, theme: LandingTheme) => LandingShotSource;
  }>();

  const THEMES: LandingTheme[] = ['day', 'night'];
  const requested = reactive(new Set([props.active]));
  const settled = new Set<string>();
  const shown = ref(props.active);

  function settle(key: string) {
    settled.add(key);
    if (key === props.active) shown.value = key;
  }

  watch(
    () => props.active,
    (key) => {
      requested.add(key);
      if (settled.has(key)) shown.value = key;
    },
  );

  defineExpose({ preload: () => props.items.forEach((item) => requested.add(item.key)) });
</script>

<style lang="less" scoped>
  .landing-shots {
    position: relative;
    overflow: hidden;
    background: var(--landing-card);
  }

  .landing-shots__image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    transition: opacity 0.2s;

    &.is-shown {
      opacity: 1;
    }
  }
</style>
