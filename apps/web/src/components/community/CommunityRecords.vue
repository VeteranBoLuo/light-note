<template>
  <BDrawer
    :open="open"
    :title="t('community.feed.records')"
    width="var(--ui-layout-420, 420px)"
    body-padding="0"
    mobile-full-screen
    :mobile-page-header="isMobile"
    @close="open = false"
  >
    <div class="community-records" :aria-busy="loading">
      <BLoading v-if="hint && !items.length" loading inline :title="hint" class="records-state" />
      <article v-for="item in items" :key="item.publicId">
        <header>
          <strong :data-tone="tone(item.action)">{{ t('community.feed.record_' + item.action) }}</strong>
          <time :datetime="item.createdAt">{{ communityDayTime(item.createdAt, locale) }}</time>
        </header>
        <h3>
          <BButton v-if="Number(item.canOpen)" class="record-title" @click="openPost(item)">{{
            item.title || t('community.feed.untitled')
          }}</BButton>
          <template v-else>{{ item.title || t('community.feed.untitled') }}</template>
        </h3>
        <p v-if="reasonOf(item)">{{ reasonOf(item) }}</p>
        <p v-if="item.appealStatus">{{
          [t('community.feed.appeal_state_' + item.appealStatus), item.appealResult].filter(Boolean).join(' · ')
        }}</p>
        <BButton
          v-else-if="['reject', 'remove', 'lock'].includes(item.action)"
          type="text"
          class="record-appeal"
          @click="emit('appeal', { publicId: item.publicId })"
          >{{ t('community.feed.appeal') }}</BButton
        >
      </article>
      <div v-if="failed" class="records-state" role="alert">
        <p>{{ t('community.feed.recordsFailed') }}</p>
        <BButton @click="load(Boolean(items.length))">{{ t('community.feed.retry') }}</BButton>
      </div>
      <BButton v-else-if="cursor" class="records-more" :loading="loading" @click="load(true)">{{
        t('community.feed.more')
      }}</BButton>
      <div v-else-if="loaded && !loading && !items.length" class="records-state">
        <h3>{{ t('community.feed.resultsEmpty') }}</h3>
        <p>{{ t('community.feed.resultsEmptyHint') }}</p>
      </div>
    </div>
  </BDrawer>
</template>
<script setup lang="ts">
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { feedGet, type FeedPage } from '@/api/communityFeedApi';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { communityDayTime } from '@/utils/communityPostTime';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';

  const open = defineModel<boolean>('open', { default: false });
  const emit = defineEmits<{ appeal: [record: { publicId: string }] }>();
  const { t, locale } = useI18n();
  const router = useRouter();
  const isMobile = useMobileLayout();
  const items = ref<any[]>([]),
    cursor = ref<string | null>(null),
    loading = ref(false),
    loaded = ref(false),
    failed = ref(false);
  const hint = useLoadingHint(() => loading.value, 'community.feed.loading');
  let generation = 0;
  onBeforeUnmount(() => generation++);

  async function load(more = false) {
    const current = ++generation;
    loading.value = true;
    failed.value = false;
    try {
      const page = await feedGet<FeedPage<any>>('own/results', more && cursor.value ? { before: cursor.value } : {});
      if (current !== generation) return;
      items.value = more ? [...items.value, ...page.items] : page.items;
      cursor.value = page.nextCursor;
      loaded.value = true;
    } catch {
      if (current === generation) failed.value = true;
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  watch(open, (value) => value && void load(), { immediate: true });
  defineExpose({ reload: () => (open.value ? load() : Promise.resolve()) });

  const tone = (action: string) =>
    ['approve', 'restore', 'unlock', 'appeal_accepted'].includes(action)
      ? 'ok'
      : ['reject', 'remove', 'lock', 'appeal_rejected'].includes(action)
        ? 'bad'
        : 'muted';
  // 自动通过和默认批准说明没有额外信息，只在管理员写了话时显示。
  const reasonOf = (item: any) =>
    item.action === 'approve' && ['ai_pass', '审批通过'].includes(item.reason) ? '' : item.reason;
  function openPost(item: any) {
    void closeCurrentMobileOverlayThen(
      () => {
        open.value = false;
      },
      () => void router.push({ path: '/community/posts/' + item.postId, query: { from: '/community/manage' } }),
    );
  }
</script>
<style scoped>
  .community-records article {
    padding: var(--ui-space-16, 16px) var(--ui-space-24, 24px);
  }
  .community-records article + article {
    border-top: 1px solid var(--workspace-divider);
  }
  .community-records header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .community-records header strong {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    font-weight: 700;
  }
  .community-records header strong::before {
    content: '';
    width: var(--ui-layout-7, 7px);
    height: var(--ui-layout-7, 7px);
    border-radius: 50%;
    background: currentColor;
  }
  .community-records [data-tone='ok'] {
    color: var(--success-color);
  }
  .community-records [data-tone='bad'] {
    color: var(--danger-color);
  }
  .community-records h3,
  .record-title.b_btn {
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
    line-height: 1.6;
    text-align: start;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .community-records h3 {
    margin: var(--ui-space-4, 4px) 0 0;
  }
  .record-title.b_btn {
    height: auto;
    padding: 0;
    border: 0;
    background: transparent;
  }
  .community-records p {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .record-appeal.b_btn {
    height: auto;
    min-height: var(--ui-control-28, 28px);
    padding: 0;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-13, 13px);
  }
  .records-state {
    padding: var(--ui-space-44, 44px) var(--ui-space-24, 24px);
    text-align: center;
  }
  .records-state .b_btn {
    margin-top: var(--ui-space-12, 12px);
  }
  .records-more.b_btn {
    display: flex;
    margin: var(--ui-space-16, 16px) auto;
  }
  @media (hover: hover) and (pointer: fine) {
    .record-title.b_btn:hover {
      background: transparent;
      color: var(--workspace-purple-text);
    }
    .record-appeal.b_btn:hover {
      background: transparent;
      text-decoration: underline;
    }
  }
  @media (max-width: 767px) {
    .community-records article {
      padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    }
    .record-appeal.b_btn {
      min-height: var(--ui-control-32, 32px);
    }
  }
</style>
