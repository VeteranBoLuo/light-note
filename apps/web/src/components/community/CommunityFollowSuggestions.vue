<template>
  <section class="feed-empty follow-suggestions" aria-live="polite">
    <h2>{{ t('community.feed.' + (following ? 'followingQuiet' : 'noFollowing')) }}</h2>
    <p>{{ t('community.feed.' + (following ? 'followingQuietHint' : 'followingEmptyHint')) }}</p>
    <BButton v-if="followed.size" type="primary" @click="emit('refresh')">{{
      t('community.feed.viewFollowedPosts')
    }}</BButton>
    <ul v-if="authors.length">
      <li v-for="author in authors" :key="author.userPublicId">
        <BButton class="suggested-author" @click="router.push('/community/people/' + author.userPublicId)">
          <span class="suggested-avatar" aria-hidden="true">
            <img v-if="author.avatar" :src="author.avatar" alt="" />
            <template v-else>{{ Array.from(author.name || '?')[0] }}</template>
          </span>
          <span class="suggested-copy">
            <strong>{{ author.name }}</strong>
            <small>{{ t('community.feed.recentlyPosted', { title: author.recent }) }}</small>
          </span>
        </BButton>
        <BButton
          :class="{ 'is-follow': !followed.has(author.userPublicId) }"
          :loading="busy === author.userPublicId"
          :disabled="!canWrite || Boolean(busy)"
          :aria-pressed="followed.has(author.userPublicId)"
          @click="toggle(author)"
          >{{ t(followed.has(author.userPublicId) ? 'community.feed.followed' : 'community.feed.follow') }}</BButton
        >
      </li>
    </ul>
  </section>
</template>
<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { feedGet, feedOperation, type FeedAuthor, type FeedPage, type FeedPost } from '@/api/communityFeedApi';
  import { communityPostHeading } from '@/utils/communityPostHeading';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  defineProps<{ canWrite: boolean }>();
  const emit = defineEmits<{ refresh: [] }>();
  const { t } = useI18n();
  const router = useRouter();
  const authors = ref<(FeedAuthor & { recent: string })[]>([]);
  const followed = ref(new Set<string>());
  const following = ref(0);
  const busy = ref('');
  let alive = true;
  onBeforeUnmount(() => {
    alive = false;
  });
  // 推荐只是附带内容：取不到就只留说明，不报错。
  onMounted(async () => {
    const [counts, recent] = await Promise.allSettled([
      feedGet<{ followingCount: number }>('relations', { scope: 'me', kind: 'summary' }),
      feedGet<FeedPage<FeedPost>>('posts', { order: 'recent', limit: 20 }),
    ]);
    if (!alive) return;
    if (counts.status === 'fulfilled') following.value = Number(counts.value.followingCount) || 0;
    if (recent.status !== 'fulfilled') return;
    const seen = new Set<string>();
    authors.value = recent.value.items
      .filter((post) => {
        const id = post.author?.userPublicId;
        if (!id || post.isOwn || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, 4)
      .map((post) => ({ ...post.author, recent: communityPostHeading(post) }));
  });
  async function toggle(author: FeedAuthor) {
    const id = author.userPublicId,
      enabled = !followed.value.has(id);
    busy.value = id;
    try {
      await feedOperation('relations', { userPublicId: id, action: 'follow', enabled }, 'put')();
      if (enabled) followed.value.add(id);
      else followed.value.delete(id);
    } catch {
      if (alive) message.error(t('community.feed.followFailed', { name: author.name }));
    } finally {
      busy.value = '';
    }
  }
</script>
<style scoped lang="less">
  .follow-suggestions ul {
    width: 100%;
    margin: var(--ui-space-12, 12px) 0 0;
    padding: 0;
    list-style: none;
    text-align: start;
  }
  .follow-suggestions li {
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    padding: var(--ui-space-14, 14px) 0;
  }
  .follow-suggestions li + li {
    border-top: 1px solid var(--workspace-divider);
  }
  .suggested-author.b_btn {
    flex: 1;
    justify-content: flex-start;
    gap: var(--ui-space-14, 14px);
    min-width: 0;
    height: auto;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text-color);
    text-align: start;
  }
  .suggested-avatar {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    overflow: hidden;
    border-radius: 50%;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-weight: 700;
  }
  .suggested-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .suggested-copy {
    min-width: 0;
    line-height: 1.6;
  }
  .suggested-copy strong,
  .suggested-copy small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .suggested-copy strong {
    font-size: var(--ui-font-14, 14px);
    font-weight: 700;
  }
  .suggested-copy small {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 400;
  }
  .follow-suggestions li > .b_btn:last-child {
    flex: none;
    min-width: var(--ui-layout-72, 72px);
  }
  .follow-suggestions .is-follow.b_btn {
    border: 1px solid var(--workspace-purple-text);
    background: transparent;
    color: var(--workspace-purple-text);
  }
  @media (max-width: 767px) {
    .follow-suggestions li > .b_btn:last-child {
      height: var(--ui-control-44, 44px);
    }
  }
</style>
