<template>
  <div ref="panel" class="b-collapse" :class="{ 'is-open': open }" :inert="open ? undefined : true">
    <div class="b-collapse__clip">
      <slot v-if="open || keepMounted || retainContent" />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue';

  const props = defineProps<{ open: boolean; keepMounted?: boolean }>();
  const panel = ref<HTMLElement>();
  const retainContent = ref(props.open);

  // 收起动画结束后再释放内容；若中途重新展开，旧动画不能卸载新内容。
  watch(() => props.open, async (open, _, onCleanup) => {
    if (open || props.keepMounted) {
      retainContent.value = open;
      return;
    }
    let cancelled = false;
    onCleanup(() => { cancelled = true; });
    const animations = panel.value?.getAnimations?.() ?? [];
    if (animations.length) await Promise.allSettled(animations.map((animation) => animation.finished));
    if (!cancelled) retainContent.value = false;
  }, { flush: 'post' });
</script>

<style scoped>
  .b-collapse {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 0fr;
    transition: grid-template-rows 210ms cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .b-collapse.is-open {
    grid-template-rows: 1fr;
  }
  .b-collapse__clip {
    min-height: 0;
    overflow: clip;
    display: flow-root;
  }
  @media (prefers-reduced-motion: reduce) {
    .b-collapse {
      transition: none;
    }
  }
</style>
