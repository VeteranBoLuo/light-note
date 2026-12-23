<template>
  <div ref="listRef" v-auto-scrollbar class="opinion-records" :aria-busy="loading || undefined">
    <BButton
      v-for="item in items"
      :key="item.id"
      class="opinion-record"
      :class="{ 'is-selected': item.id === selectedId }"
      :aria-current="item.id === selectedId ? 'true' : undefined"
      @click="emit('select', item.id)"
    >
      <span class="opinion-record__head">
        <OpinionStatus :status="opinionStatus(item)" />
        <time :title="item.createTime">{{ formatOpinionTime(item.createTime, locale, false) }}</time>
      </span>
      <span class="opinion-record__content">{{ item.content }}</span>
      <span v-if="showReply && item.replyContent" class="opinion-record__reply">{{
        t('personCenter.opinions.replyPreview', { content: item.replyContent })
      }}</span>
    </BButton>
    <MobileNoticeStrip
      v-if="failed || appendFailed"
      tone="danger"
      :icon="icon.message.error"
      :title="t('personCenter.opinions.historyLoadFailed')"
    >
      <BButton class="opinion-retry" @click="emit('retry')">{{ t('common.retry') }}</BButton>
    </MobileNoticeStrip>
    <div v-else-if="hasMore" ref="moreRef" class="opinion-records__more">
      <BLoading delayed :loading="appending" inline />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import MobileNoticeStrip from '@/components/mobile/MobileNoticeStrip.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import icon from '@/config/icon';
  import OpinionStatus from './OpinionStatus.vue';
  import { formatOpinionTime } from './opinionTime';
  import { opinionStatus, type OpinionRecord } from './opinionTypes';

  const props = defineProps<{
    items: OpinionRecord[];
    selectedId?: string;
    showReply?: boolean;
    loading: boolean;
    appending: boolean;
    failed: boolean;
    appendFailed: boolean;
    hasMore: boolean;
  }>();
  const emit = defineEmits<{ select: [id: string]; retry: []; more: [] }>();
  const { t, locale } = useI18n();
  const listRef = ref<HTMLElement | null>(null);
  const moreRef = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(listRef);

  let observer: IntersectionObserver | undefined;
  // 续页后重新观察：内容不足一屏时，哨兵一直可见，不会再次触发进入事件。
  watch(
    [moreRef, () => props.items.length],
    ([element]) => {
      observer?.disconnect();
      if (!element || typeof IntersectionObserver === 'undefined') return;
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) emit('more');
      });
      observer.observe(element);
    },
    { flush: 'post' },
  );
  onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped lang="less">
  .opinion-records {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    min-width: 0;
  }
  .opinion-record.b_btn {
    flex: none;
    flex-direction: column;
    align-items: stretch;
    gap: var(--ui-space-5, 5px);
    width: 100%;
    height: auto;
    padding: var(--ui-space-12, 12px);
    border: 1px solid transparent;
    border-radius: 12px;
    color: var(--text-color);
    background: transparent;
    line-height: 1.6;
    text-align: left;
    white-space: normal;
  }
  .opinion-record.b_btn.is-selected {
    border-color: var(--workspace-border);
    background: var(--workspace-content);
    box-shadow: var(--surface-raised-shadow);
  }
  .opinion-record.b_btn:focus-visible {
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .opinion-record.b_btn:not(.is-selected):hover {
      background: var(--workspace-hover);
    }
  }
  .opinion-record__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .opinion-record__content,
  .opinion-record__reply {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow-wrap: anywhere;
  }
  .opinion-record__reply {
    -webkit-line-clamp: 1;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
  }
  .opinion-records__more {
    position: relative;
    display: flex;
    flex: none;
    justify-content: center;
    min-height: var(--ui-layout-40, 40px);
  }
  .opinion-retry.b_btn {
    margin-top: var(--ui-space-8, 8px);
    border: 1px solid currentColor;
    color: inherit;
    background: transparent;
  }
</style>
