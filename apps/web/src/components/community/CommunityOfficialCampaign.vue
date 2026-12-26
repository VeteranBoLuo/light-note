<template>
  <section v-if="cards.length" class="official-campaigns" :aria-label="t('community.feed.topicActivities')">
    <BButton v-for="card in cards" :key="card.key" class="official-campaign" @click="router.push(card.path)">
      <img :src="card.cover" alt="" loading="lazy" />
      <span class="official-campaign-copy">
        <strong>{{ card.title }}</strong>
        <span>{{ card.description }}</span>
        <em v-if="card.claimable">{{ t('community.feed.reward_claimable') }}</em>
      </span>
    </BButton>
  </section>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';
  import type { FeedTopic } from '@/api/communityFeedApi';
  import { communityTopicCover } from '@/config/communityTopicCovers';
  import { useCampaignEntry } from '@/composables/useCampaignEntry';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  const props = defineProps<{ topics: FeedTopic[] }>();
  const { entry, path } = useCampaignEntry();
  const router = useRouter();
  const { t, locale } = useI18n();
  // 充值活动和官方置顶话题用同一种小卡片，参与、奖励和说明都在各自页面里。
  const cards = computed(() => [
    ...(entry.value
      ? [
          {
            key: 'recharge',
            path: path.value,
            cover: '/brand-scenes/campaign.webp',
            title: entry.value.title,
            description: entry.value.description,
            claimable: false,
          },
        ]
      : []),
    ...props.topics
      .filter((topic) => topic.officialPinned)
      .map((topic) => ({
        key: topic.slug,
        path: '/community/topics/' + topic.slug,
        cover: communityTopicCover(topic.slug) || '/brand-scenes/autumn-vista.webp',
        title: locale.value.startsWith('en') ? topic.nameEn : topic.nameZh,
        description: locale.value.startsWith('en') ? topic.descriptionEn : topic.descriptionZh,
        claimable: topic.reward?.state === 'claimable',
      })),
  ]);
</script>
<style scoped>
  .official-campaigns {
    display: grid;
    gap: var(--ui-space-12, 12px);
  }
  .official-campaign.b_btn {
    display: block;
    width: 100%;
    height: auto;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    background: var(--workspace-content);
    color: var(--text-color);
    text-align: start;
    white-space: normal;
  }
  .official-campaign img {
    display: block;
    width: 100%;
    height: var(--ui-layout-86, 86px);
    object-fit: cover;
  }
  .official-campaign-copy {
    display: block;
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px) var(--ui-space-12, 12px);
  }
  .official-campaign-copy strong {
    display: block;
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
    line-height: 1.6;
  }
  .official-campaign-copy span,
  .official-campaign-copy em {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-style: normal;
    font-weight: 400;
    line-height: 1.6;
  }
  .official-campaign-copy em {
    color: var(--workspace-purple-text);
  }
  @media (hover: hover) and (pointer: fine) {
    .official-campaign.b_btn:hover {
      border-color: var(--workspace-purple-text);
      background: var(--workspace-content);
    }
  }
  @media (max-width: 1199px) {
    .official-campaign.b_btn {
      display: flex;
      align-items: stretch;
    }
    .official-campaign img {
      flex: none;
      width: var(--ui-layout-132, 132px);
      height: auto;
      min-height: var(--ui-layout-72, 72px);
      max-height: var(--ui-layout-100, 100px);
    }
    .official-campaign-copy {
      flex: 1;
      min-width: 0;
      align-self: center;
    }
  }
</style>
