<template>
  <section class="task-reward" :class="{ 'is-claimed': state === 'claimed' }">
    <strong class="task-reward-amount">{{ topic.reward ? amount : t('community.feed.postTask') }}</strong>
    <div class="task-reward-copy">
      <template v-if="topic.reward">
        <p :role="state === 'claimed' ? 'status' : undefined">{{ t('community.feed.reward_' + state) }}</p>
        <small>{{ preview ? t('community.feed.previewReward') : period + ' · ' + t('community.feed.rewardOnce') }}</small>
      </template>
      <p v-else role="status">{{ t('community.feed.task_' + (topic.participation || 'not_started')) }}</p>
      <small v-if="error" class="task-reward-error" role="alert">{{ t('community.feed.rewardClaimFailed') }}</small>
    </div>
    <BButton v-if="topic.reward && state === 'claimable' && !preview" type="primary" :loading="busy" @click="claim">{{
      t('community.feed.claimReward')
    }}</BButton>
    <BButton
      v-else-if="topic.participationPostId && !preview"
      @click="router.push('/community/posts/' + topic.participationPostId)"
      >{{ t('community.feed.taskViewPost') }}</BButton
    >
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import type { FeedTopic } from '@/api/communityFeedApi';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import { useCommunityPreview } from '@/composables/useCommunityPreview';
  import { useGrowth } from '@/composables/useGrowth';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  const props = defineProps<{ topic: FeedTopic }>();
  const emit = defineEmits<{ claimed: [] }>();
  const { t, locale } = useI18n();
  const router = useRouter();
  const growth = useGrowth();
  const { preview, identity } = useCommunityPreview();
  let generation = 0;
  watch(
    () => [identity.value, props.topic.slug],
    () => {
      generation++;
      claimed.value = false;
      busy.value = false;
      error.value = false;
    },
  );
  onBeforeUnmount(() => generation++);
  const busy = ref(false),
    error = ref(false),
    claimed = ref(false);
  const state = computed(() => (claimed.value ? 'claimed' : props.topic.reward?.state || 'active'));
  const amount = computed(() =>
    [
      props.topic.reward?.points && `${props.topic.reward.points} ${t('community.feed.rewardPoints')}`,
      props.topic.reward?.exp && `${props.topic.reward.exp} ${t('community.feed.rewardExp')}`,
    ]
      .filter(Boolean)
      .join(' + '),
  );
  const period = computed(() =>
    [props.topic.reward?.startsAt, props.topic.reward?.endsAt]
      .map((value) => publicResourceDay(value, locale.value, true))
      .join(' — '),
  );
  async function claim() {
    if (busy.value || preview.value) return;
    const current = generation;
    busy.value = true;
    error.value = false;
    try {
      const result = await growth.claimAllRewards(['community'], [props.topic.slug]);
      if (current !== generation) return;
      if (
        result?.status !== 200 ||
        !result.data?.ok ||
        !result.data.receipts?.some((r) => r.key === props.topic.slug && ['claimed', 'already'].includes(r.status))
      )
        throw new Error('claim');
      claimed.value = true;
      emit('claimed');
    } catch {
      if (current === generation) error.value = true;
    } finally {
      if (current === generation) busy.value = false;
    }
  }
</script>
<style scoped>
  .task-reward {
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    min-height: var(--ui-layout-60, 60px);
    margin-top: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px) var(--ui-space-10, 10px) var(--ui-space-20, 20px);
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    box-sizing: border-box;
  }
  .task-reward-amount {
    flex: none;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-17, 17px);
  }
  .task-reward-copy {
    flex: 1;
    min-width: 0;
  }
  .task-reward-copy p {
    margin: 0;
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
  }
  .task-reward-copy small {
    display: block;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }
  .is-claimed .task-reward-copy p {
    color: var(--success-color);
  }
  .task-reward-copy .task-reward-error {
    color: var(--danger-color);
  }
  .task-reward > .b_btn {
    flex: none;
  }
  @media (max-width: 767px) {
    .task-reward {
      flex-wrap: wrap;
      gap: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
      padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    }
    .task-reward > .b_btn {
      width: 100%;
      height: var(--ui-control-44, 44px);
      margin-top: var(--ui-space-6, 6px);
    }
  }
</style>
