<template>
  <MobileNoticeStrip
    v-if="list.failed"
    class="co-build-tail__failed"
    tone="danger"
    :icon="icon.message.error"
    :title="t('coBuild.loadFailed')"
  >
    <BButton class="co-build-tail__retry" size="inline" @click="emit('retry')">{{ t('common.retry') }}</BButton>
  </MobileNoticeStrip>
  <div v-else-if="!list.loaded || hasMore" ref="moreRef" class="co-build-tail">
    <BLoading delayed inline :loading="list.loading" />
  </div>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import MobileNoticeStrip from '@/components/mobile/MobileNoticeStrip.vue';
  import icon from '@/config/icon';
  import type { CoBuildList } from './useCoBuildLists';

  const props = defineProps<{ list: CoBuildList<unknown> }>();
  const emit = defineEmits<{ more: []; retry: [] }>();
  const { t } = useI18n();
  const moreRef = ref<HTMLElement | null>(null);
  const hasMore = computed(() => props.list.loaded && props.list.items.length < props.list.total);

  let observer: IntersectionObserver | undefined;
  // 续页后重新观察：内容不足一屏时，底部一直可见，不会再次触发进入事件。
  watch(
    [moreRef, hasMore, () => props.list.items.length],
    ([element, more]) => {
      observer?.disconnect();
      if (!element || !more || typeof IntersectionObserver === 'undefined') return;
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) emit('more');
      });
      observer.observe(element);
    },
    { immediate: true, flush: 'post' },
  );
  onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped lang="less">
  .co-build-tail {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: var(--ui-layout-44, 44px);
  }
  .co-build-tail__failed {
    margin: var(--ui-space-8, 8px) 0;
  }
  .co-build-tail__retry.b_btn {
    margin-top: var(--ui-space-6, 6px);
    border: 1px solid currentColor;
    color: inherit;
    background: transparent;
  }
</style>
