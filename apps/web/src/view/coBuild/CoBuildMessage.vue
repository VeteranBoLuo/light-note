<template>
  <article class="co-build-message" :class="{ 'is-developer': developer, 'is-mobile': bookmark.isMobile }">
    <CoBuildAvatar class="co-build-message__avatar" :team="developer" :src="avatar" :icon-size="20" />
    <div class="co-build-message__body">
      <div class="co-build-message__meta">
        <strong>{{ name }}</strong>
        <time v-if="time" :datetime="time">{{ publicResourceDay(time, locale) }}</time>
        <slot />
      </div>
      <CommunityMarkdown class="co-build-message__bubble" :body="content" />
    </div>
  </article>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import CommunityMarkdown from '@/components/community/CommunityMarkdown.vue';
  import { bookmarkStore } from '@/store';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import CoBuildAvatar from './CoBuildAvatar.vue';

  defineProps<{
    name: string;
    content: string;
    /** 早期的答复没有留下时间。 */
    time?: string;
    avatar?: string | null;
    developer?: boolean;
  }>();
  const { locale } = useI18n();
  const bookmark = bookmarkStore();
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-message {
    display: flex;
    gap: var(--ui-space-14, 14px);
  }
  .co-build-message__avatar {
    width: var(--ui-layout-38, 38px);
    height: var(--ui-layout-38, 38px);
  }
  .co-build-message__body {
    flex: 1;
    min-width: 0;
  }
  .co-build-message__meta {
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    min-height: var(--ui-layout-24, 24px);
    margin-bottom: var(--ui-space-4, 4px);

    strong {
      font-weight: var(--scene-strong);
    }
    time {
      color: var(--workspace-muted);
      font-size: var(--ui-font-12, 12px);
    }
  }
  .co-build-message__bubble.community-markdown {
    .co-build-markdown();
    width: fit-content;
    max-width: 100%;
    box-sizing: border-box;
    padding: var(--ui-space-14, 14px) var(--ui-space-18, 18px);
    border-radius: 4px 16px 16px;
    background: var(--workspace-hover);
    line-height: 1.75;
  }
  .is-developer .co-build-message__bubble.community-markdown {
    background: var(--workspace-purple-selected);
  }

  .co-build-message.is-mobile {
    gap: var(--ui-space-10, 10px);

    .co-build-message__avatar {
      width: var(--ui-layout-32, 32px);
      height: var(--ui-layout-32, 32px);
    }
  }
</style>
