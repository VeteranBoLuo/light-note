<template>
  <BModalSheet
    :visible="true"
    :title="item.title"
    width="min(var(--ui-layout-640, 640px), 92vw)"
    mobile-height="auto"
    :close-disabled="Boolean(actions.saving)"
    @update:visible="actions.selected = undefined"
  >
    <template #title>
      <span class="publication-byline">
        <span class="publication-avatar">
          <img
            v-if="item.author.avatar && !avatarFailed"
            :src="item.author.avatar"
            alt=""
            @error="avatarFailed = true"
          />
          <span v-else>{{ Array.from(item.author.name)[0] }}</span>
        </span>
        <span class="publication-author">{{ item.author.name }}</span>
        <CommunityPublicationKind :item="item" />
        <time
          :datetime="item.publishedAt"
          :title="
            [
              t('publicResources.detail.authorVersion'),
              'V' + item.revision,
              communityFullTime(item.publishedAt, locale),
            ].join(' · ')
          "
          >{{ publicResourceDay(item.publishedAt, locale) }}</time
        >
      </span>
    </template>
    <PublicResourceReader :resource-id="item.publicId" embedded @unavailable="actions.removeUnavailable">
      <template #embeddedContent="{ resource }">
        <article class="publication-reading">
          <h2>{{ resource.title }}</h2>
          <template v-if="resource.kind === 'bookmark'">
            <p v-if="resource.description">{{ resource.description }}</p>
            <a
              class="publication-site"
              :href="resource.url"
              target="_blank"
              rel="noopener noreferrer"
              :title="resource.url"
            >
              <SvgIcon :src="icon.cloudSpace.preview.globe" size="20" aria-hidden="true" />
              <span dir="ltr">{{ resource.url }}</span>
              <strong>{{ t('publicResources.detail.openWebsite') }}</strong>
              <SvgIcon :src="icon.ai.sourceExternal" size="16" aria-hidden="true" />
            </a>
            <small>{{ t('publicResources.linkScope') }}</small>
          </template>
          <template v-else>
            <p v-for="(paragraph, index) in resource.body.split(/\n{2,}/)" :key="index">{{ paragraph }}</p>
          </template>
        </article>
      </template>
      <template #copyActions="{ resource }">
        <CommunityCopyActions
          v-if="item.revision === resource.revision && item.version === resource.version"
          :item="item"
          :actions="actions"
          detail
        />
        <span v-else role="status">{{ t('community.feed.resourceChanged') }}</span>
      </template>
    </PublicResourceReader>
  </BModalSheet>
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeedPublication } from '@/api/communityFeedApi';
  import type { CommunityDiscovery } from '@/composables/useCommunityDiscovery';
  import CommunityPublicationKind from './CommunityPublicationKind.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import PublicResourceReader from '@/components/publicResources/PublicResourceReader.vue';
  import icon from '@/config/icon';
  import { communityFullTime } from '@/utils/communityPostTime';
  import { publicResourceDay } from '@/utils/publicResourceTime';
  import CommunityCopyActions from './CommunityCopyActions.vue';

  defineProps<{ item: FeedPublication; actions: CommunityDiscovery }>();
  const { t, locale } = useI18n();
  const avatarFailed = ref(false);
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-byline {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
    min-width: 0;
    padding-inline-end: .ui-space(8px) [];
    font-size: .ui-font(14px) [];
    line-height: 1.5;
  }
  .publication-avatar {
    display: grid;
    place-items: center;
    flex: none;
    width: .ui-layout(32px) [];
    height: .ui-layout(32px) [];
    border-radius: 50%;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    overflow: hidden;
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }
  .publication-author {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  time,
  small {
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    font-weight: 400;
    line-height: 1.6;
  }
  time {
    flex: none;
    white-space: nowrap;
  }
  .publication-reading {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    overflow-wrap: anywhere;
    color: var(--text-color);
    h2 {
      margin: .ui-space(4px) [] 0 .ui-space(14px) [];
      font-size: .ui-font(22px) [];
      letter-spacing: -0.015em;
      font-weight: 700;
      line-height: 1.45;
    }
    p {
      margin: 0;
      white-space: pre-wrap;
      font-size: .ui-font(15px) [];
      line-height: 1.85;
    }
    p + p {
      margin-top: .ui-space(12px) [];
    }
    small {
      display: block;
      margin-top: .ui-space(8px) [];
    }
  }
  .publication-site {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    margin-top: .ui-space(18px) [];
    padding: .ui-space(14px) [];
    border-radius: 10px;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: .ui-font(14px) [];
    text-decoration: none;
    line-height: 1.55;
    > :not(span) {
      flex: none;
    }
    span {
      flex: 1;
      min-width: 0;
      text-align: start;
    }
    strong {
      font-weight: 600;
      font-size: .ui-font(13px) [];
    }
    &:hover,
    &:focus-visible {
      text-decoration: none;
      box-shadow: inset 0 0 0 1px currentColor;
    }
  }
  @media (max-width: 767px) {
    .publication-byline {
      gap: .ui-space(8px) [];
    }
    .publication-reading h2 {
      font-size: .ui-font(20px) [];
    }
    .publication-site {
      padding: .ui-space(12px) [];
    }
    .publication-site strong {
      display: none;
    }
  }
</style>
