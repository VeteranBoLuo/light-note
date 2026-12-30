<template>
  <div v-if="item.group" class="publication-batch">
    <div v-for="entry in expanded ? item.group : item.group.slice(0, 2)" :key="entry.publicId" class="publication-link">
      <BButton type="text" @click="actions.open(entry)">
        <SvgIcon :src="entry.kind === 'bookmark' ? icon.ai.sourceExternal : icon.resource.note" size="16" />
        <span>{{ entry.title }}</span>
      </BButton>
      <small v-if="!expanded && entry.url">{{ publicationHost(entry.url) }}</small>
      <CommunityCopyActions v-if="expanded" :item="entry" :actions="actions" />
    </div>
    <BButton type="text" class="publication-expand" :aria-expanded="expanded" @click="actions.open(item)">
      {{ t(expanded ? 'community.feed.collapseGroup' : 'community.feed.showGroup', { count: item.group.length }) }}
      <SvgIcon :src="icon.arrow_right" size="13" />
    </BButton>
  </div>
  <template v-else>
    <h2>
      <BButton type="text" class="publication-title" @click="actions.open(item)">{{ item.title }}</BButton>
    </h2>
    <p v-if="item.summary" class="publication-summary">{{ item.summary }}</p>
    <div class="publication-actions">
      <a
        v-if="item.kind === 'bookmark' && host"
        :href="item.url"
        target="_blank"
        rel="noopener noreferrer"
        :title="item.url"
      >
        <SvgIcon :src="icon.ai.sourceExternal" size="16" /><span>{{ host }}</span>
      </a>
      <BButton v-else type="text" @click="actions.open(item)">
        {{ t('publicResources.read') }}<SvgIcon :src="icon.arrow_right" size="13" />
      </BButton>
      <CommunityCopyActions :item="item" :actions="actions" />
    </div>
  </template>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeedPublication } from '@/api/communityFeedApi';
  import type { CommunityDiscovery } from '@/composables/useCommunityDiscovery';
  import { publicationHost } from '@/utils/communityDiscovery';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import CommunityCopyActions from './CommunityCopyActions.vue';
  const props = defineProps<{ item: FeedPublication; actions: CommunityDiscovery }>();
  const { t } = useI18n();
  const host = computed(() => publicationHost(props.item.url));
  const expanded = computed(() => props.actions.expanded.has(props.item.publicId));
</script>
<style scoped lang="less">
  h2 {
    font-size: var(--ui-font-17, 17px);
    line-height: var(--ui-layout-26, 26px);
    margin: var(--ui-space-6, 6px) 0 0;
    font-weight: 700;
  }
  .publication-title.b_btn {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    font: inherit;
    height: auto;
    min-height: 0;
    max-width: 100%;
    color: inherit;
    text-align: start;
    padding: 0;
    white-space: normal;
    overflow-wrap: anywhere;
    overflow: hidden;
  }
  .publication-summary {
    margin: var(--ui-space-4, 4px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.7;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow-wrap: anywhere;
    overflow: hidden;
  }
  .publication-actions,
  .publication-link {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    margin-top: var(--ui-space-8, 8px);
  }
  .publication-actions > a,
  .publication-link > .b_btn,
  .publication-actions > .b_btn,
  .publication-expand.b_btn {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    min-width: 0;
    padding: 0;
    font-size: var(--ui-font-13, 13px);
    text-decoration: none;
  }
  .publication-actions > a,
  .publication-link small {
    max-width: 60%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--desc-color);
  }
  .publication-link > .b_btn {
    flex: 1 1 var(--ui-layout-120, 120px);
    justify-content: flex-start;
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
  }
  .publication-actions > a > :first-child,
  .publication-link > .b_btn > :first-child {
    flex: none;
  }
  .publication-link small {
    font-size: var(--ui-font-12, 12px);
    max-width: 34%;
  }
  .publication-link > .b_btn span,
  .publication-actions > a span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .publication-expand.b_btn {
    margin-top: var(--ui-space-6, 6px);
  }
  @media (hover: hover) {
    .publication-title.b_btn:hover,
    .publication-link > .b_btn:hover,
    .publication-actions > a:hover {
      color: var(--workspace-purple-text);
      background: transparent;
      text-decoration: none;
    }
  }
  @media (max-width: 767px) {
    h2 {
      font-size: var(--ui-font-16, 16px);
      line-height: var(--ui-layout-24, 24px);
    }
    .publication-actions,
    .publication-link {
      margin-top: var(--ui-space-2, 2px);
    }
    .publication-actions > a,
    .publication-actions > .b_btn,
    .publication-link > .b_btn,
    .publication-expand.b_btn {
      min-height: var(--ui-control-44, 44px);
    }
  }
</style>
