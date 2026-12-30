<template>
  <section class="feed-hero" :class="{ 'has-cover': cover }" :style="cover ? { '--hero-cover': `url('${cover}')` } : undefined">
    <i class="feed-hero-art" aria-hidden="true"></i>
    <h1 :class="{ 'community-page-title': !topic }">
      <template v-if="topic"
        ><BButton type="text" class="feed-hero-back" :aria-label="t('community.feed.back')" @click="emit('back')"
          >{{ t('community.feed.title') }} /</BButton
        >
        {{ topicName }}</template
      >
      <template v-else>{{ t('community.feed.title') }}</template>
      <small v-if="topic && description" :title="description">{{ description }}</small>
    </h1>
    <p v-if="access === 'readonly' || access === 'preview'" class="feed-say is-readonly" role="status">
      <SvgIcon :src="icon.growth.lock" size="16" aria-hidden="true" />
      <span>{{ t('community.feed.' + (access === 'preview' ? 'previewReadonly' : 'readonly')) }}</span>
    </p>
    <BButton v-else class="feed-say" @click="access === 'guest' ? emit('login') : emit('write')">
      <template v-if="access === 'guest'">
        <SvgIcon :src="icon.ai.conversations" size="18" aria-hidden="true" />
        <span class="feed-say-hint">{{ t('community.feed.guestWriteHint') }}</span>
      </template>
      <template v-else>
        <img v-if="avatar" class="feed-say-avatar" :src="avatar" alt="" />
        <span v-else class="feed-say-avatar" aria-hidden="true">{{ Array.from(name || '?')[0] }}</span>
        <span class="feed-say-hint">{{
          topic && !isMobile ? t('community.feed.topicWriteHint', { topic: topicName }) : t('community.feed.writeHint')
        }}</span>
      </template>
      <span class="feed-say-action">{{ t(access === 'guest' ? 'community.feed.login' : 'community.feed.newPost') }}</span>
    </BButton>
  </section>
</template>
<script setup lang="ts">
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeedTopic } from '@/api/communityFeedApi';
  import { communityTopicCover } from '@/config/communityTopicCovers';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  const props = defineProps<{
    topic: FeedTopic | null;
    topicName: string;
    description?: string;
    /** write：可以发布；guest：先登录；readonly／preview：只能阅读，并说明原因。 */
    access: 'write' | 'guest' | 'readonly' | 'preview';
    avatar?: string;
    name?: string;
  }>();
  const emit = defineEmits<{ write: []; login: []; back: [] }>();
  const { t } = useI18n();
  const isMobile = useMobileLayout();
  const cover = computed(() => (props.topic ? communityTopicCover(props.topic.slug) : ''));
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/scene-panel.less';

  .feed-hero {
    .scene-wash();
    --hero-field: #fff;
    --hero-field-border: #dcd8fb;
    --scene-image: url('@/assets/img/community/scene.svg');
    // 插画从这一列开始，标题和输入框不压到上面。
    --hero-art-space: var(--ui-layout-248, 248px);
    position: relative;
    height: var(--ui-layout-128, 128px);
    padding: var(--ui-space-16, 16px) var(--ui-space-28, 28px) 0;
    box-sizing: border-box;
    overflow: hidden;
    border-radius: 16px;
    background: var(--scene-wash);
  }
  html[data-theme='night'] .feed-hero {
    .scene-wash-night();
    --hero-field: #25272e;
    --hero-field-border: #4b4666;
    --scene-image: url('@/assets/img/community/scene-night.svg');
  }
  .feed-hero-art {
    position: absolute;
    inset: 0;
    background: var(--scene-image) right bottom / auto 100% no-repeat;
  }
  .has-cover .feed-hero-art {
    left: auto;
    width: var(--ui-layout-300, 300px);
    background: var(--hero-cover) center / cover no-repeat;
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 46%);
    mask-image: linear-gradient(90deg, transparent, #000 46%);
  }
  .feed-hero h1 {
    position: relative;
    max-width: calc(100% - var(--hero-art-space));
    margin: 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-24, 24px);
    font-weight: 700;
    line-height: var(--ui-layout-32, 32px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .feed-hero h1 small {
    margin-inline-start: var(--ui-space-8, 8px);
    color: var(--scene-muted);
    font-size: var(--ui-font-13, 13px);
    font-weight: 400;
  }
  .feed-hero-back.b_btn {
    display: inline;
    height: auto;
    min-width: 0;
    margin-inline-end: var(--ui-space-4, 4px);
    padding: 0;
    color: var(--scene-muted);
    font-size: var(--ui-font-16, 16px);
    font-weight: 500;
    line-height: 1.4;
  }
  .feed-hero-back.b_btn:hover {
    color: var(--workspace-purple-text);
  }
  .feed-say,
  .feed-say.b_btn {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    width: min(var(--ui-layout-520, 520px), calc(100% - var(--hero-art-space)));
    height: var(--ui-control-46, 46px);
    margin: var(--ui-space-12, 12px) 0 0;
    padding: 0 var(--ui-space-6, 6px) 0 var(--ui-space-10, 10px);
    box-sizing: border-box;
    border: 1px solid var(--hero-field-border);
    border-radius: 12px;
    background: var(--hero-field);
    box-shadow: 0 2px 8px rgba(81, 70, 217, 0.06);
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 400;
    text-align: start;
    transition: border-color 0.15s;
  }
  .feed-say.is-readonly {
    line-height: 1.4;
  }
  .feed-say-hint {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .feed-say-avatar {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--ui-layout-28, 28px);
    height: var(--ui-layout-28, 28px);
    border-radius: 50%;
    object-fit: cover;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }
  .feed-say-action {
    flex: none;
    padding: 0 var(--ui-space-14, 14px);
    border-radius: 8px;
    background: var(--primary-color);
    color: #fff;
    font-weight: 600;
    line-height: var(--ui-control-32, 32px);
  }
  @media (hover: hover) and (pointer: fine) {
    .feed-say.b_btn:hover {
      border-color: var(--workspace-purple-text);
      background: var(--hero-field);
    }
  }
  // 主列变窄时先收起插画，让输入框用满整行。
  @media (max-width: 839px) {
    .feed-hero-art {
      display: none;
    }
    .feed-say,
    .feed-say.b_btn {
      width: min(var(--ui-layout-520, 520px), 100%);
    }
    .feed-hero h1 {
      max-width: none;
    }
  }
  // 顶栏已有广场页名，话题页保留具体名称和返回入口。
  @media (max-width: 767px) {
    .feed-hero {
      height: auto;
      padding: var(--ui-space-12, 12px) 0 0;
      overflow: visible;
      border-radius: 0;
      background: none;
    }
    .feed-hero h1 {
      margin-bottom: var(--ui-space-8, 8px);
      font-size: var(--ui-font-18, 18px);
      line-height: 1.5;
    }
    .feed-hero h1 small {
      display: block;
      margin-inline-start: 0;
      color: var(--desc-color);
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .feed-say,
    .feed-say.b_btn {
      width: 100%;
      height: var(--ui-control-48, 48px);
      margin: 0;
      border-color: transparent;
      background: var(--workspace-canvas);
      box-shadow: none;
    }
    html[data-theme='night'] .feed-say {
      background: var(--workspace-content);
    }
    .feed-say.is-readonly {
      height: auto;
      min-height: var(--ui-control-48, 48px);
      padding-block: var(--ui-space-8, 8px);
      color: var(--text-color);
    }
  }
</style>
