<template>
  <div class="card-body" :class="{ compact, preview, 'is-selection-mode': selectionMode, 'is-selected': selected }">
    <BButton
      v-if="!preview"
      class="card-open"
      type="text"
      :aria-label="cardInfo.name"
      :aria-pressed="selectionMode ? selected : undefined"
      :title="cardInfo.name"
      @click="toNewPage"
    />
    <div class="card-heading">
      <BookmarkFavicon
        :bookmark-id="preview ? undefined : cardInfo.id"
        :src="cardInfo.iconUrl"
        :fallback-initial="preview ? displayDomain.charAt(0) : ''"
        :loading="cardInfo.iconLoading"
        :size="22"
        :tile-size="34"
      />
      <div class="card-title-copy">
        <strong class="card-title-text">{{ cardInfo.name }}</strong>
        <span class="card-domain" :class="{ broken: cardInfo.isBroken }">{{ subtitle }}</span>
      </div>
      <template v-if="!selectionMode && !preview">
        <PinBadge v-if="!compact && cardInfo.isTop" />
        <InboxPendingBadge v-if="cardInfo.isPending" />
        <div class="card-actions"><slot name="more" /></div>
      </template>
    </div>
    <template v-if="!compact">
      <div v-if="cardInfo.description" class="card-description">{{ cardInfo.description }}</div>
      <div v-if="!selectionMode && (tags.length || showArchive || bookmark.isMobile)" class="card-footer">
        <span v-if="bookmark.isMobile && !preview" class="mobile-domain" :class="{ broken: cardInfo.isBroken }">{{
          subtitle
        }}</span>
        <div v-if="tags.length && (!bookmark.isMobile || !showArchive)" class="footer-tag">
          <ResourceTagChip
            v-for="tag in visibleTags"
            :key="tag.id || tag.name"
            :tag="bookmark.tagsById.get(String(tag.id)) || tag"
            :show-detail-corner="!preview"
            :interactive="!preview"
            max-width="var(--tag-limit, var(--ui-layout-120, 120px))"
            @click="handleToTagPage(tag)"
            @detail="router.push('/tag/' + tag.id)"
          />
          <span v-if="visibleTags.length < tags.length" :title="tags.map((tag) => tag.name).join(' · ')"
            >+{{ tags.length - visibleTags.length }}</span
          >
        </div>
        <BookmarkCapabilityBadge
          v-if="showArchive"
          class="card-archive"
          :bookmark="cardInfo"
          :compact="!bookmark.isMobile"
          @click="emit('snapshot')"
        />
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
  import { computed } from 'vue';
  import { bookmarkStore } from '@/store';
  import router from '@/router';
  import type { BookmarkInterface, TagInterface } from '@/config/bookmarkCfg';
  import { openBookmarkUrl } from '@/utils/openBookmark';
  import { recordOperation } from '@/api/commonApi';
  import { useI18n } from 'vue-i18n';
  import { getBookmarkDisplayDomain } from '@/utils/bookmarkUrlDisplay';
  import { hasArchiveBadge } from '@/composables/useBookmarkArchives';
  import InboxPendingBadge from '@/components/inbox/InboxPendingBadge.vue';
  import PinBadge from '@/components/base/PinBadge.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import BookmarkCapabilityBadge from '@/components/manage/bookmarkMg/BookmarkCapabilityBadge.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';

  const bookmark = bookmarkStore();
  const props = defineProps<{
    cardInfo: BookmarkInterface;
    compact?: boolean;
    preview?: boolean;
    selectionMode?: boolean;
    selected?: boolean;
  }>();
  const emit = defineEmits<{ select: []; snapshot: [] }>();
  const { t } = useI18n();
  const displayDomain = computed(() => getBookmarkDisplayDomain(props.cardInfo.url));
  const subtitle = computed(() => {
    const { isBroken, movedTo } = props.cardInfo;
    if (isBroken) return t('bookmarkMg.broken');
    return movedTo ? t('bookmarkMg.movedTo', { domain: getBookmarkDisplayDomain(movedTo) }) : displayDomain.value;
  });
  const showArchive = computed(() => !props.preview && hasArchiveBadge(props.cardInfo));
  const tags = computed(() => props.cardInfo.tagList || []);
  const visibleTags = computed(() => (bookmark.isMobile ? tags.value.slice(0, 1) : tags.value));

  function toNewPage() {
    if (props.selectionMode) return emit('select');
    openBookmarkUrl(props.cardInfo.url, { resourceId: props.cardInfo.id });
    recordOperation({ module: '首页', operation: `点击书签卡片【${props.cardInfo.name}】` });
  }

  function handleToTagPage(tag: TagInterface) {
    if (props.preview) return;
    bookmark.type = 'normal';
    bookmark.bookmarkSearch = '';
    router.push('/home/' + tag.id).then(() => bookmark.refreshData());
  }
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .card-body {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    box-sizing: border-box;
    height: 100%;
    padding: var(--ui-space-14, 14px);
    border: 1px solid;
    border-radius: 13px;
    .workspace-content-surface();
    &:focus-within {
      border-color: var(--workspace-purple-text);
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .card-body:not(.preview, .is-selected):hover {
      background: var(--surface-card-hover-bg);
      border-color: var(--workspace-purple-text);
      box-shadow: var(--surface-hover-shadow);
    }
    .card-body:not(:hover, :focus-within) .card-actions :deep(.b-action-menu-anchor:not(.is-menu-open)) {
      opacity: 0;
      pointer-events: none;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .card-body {
      transition: background-color 0.16s, border-color 0.16s, box-shadow 0.16s;
    }
  }
  // 整卡点击层必须始终透明，悬停、选中反馈由卡片自身绘制。
  .card-body .card-open {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    background: transparent;
    border: none;
    box-shadow: none;
    z-index: 1;
    &:focus-visible {
      outline: 2px solid var(--workspace-purple-text);
      outline-offset: -2px;
    }
  }
  .card-actions,
  .card-footer {
    position: relative;
    z-index: 2;
  }
  .card-heading,
  .card-footer,
  .footer-tag {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }
  .card-title-copy {
    flex: 1;
    min-width: 0;
  }
  .card-title-text,
  .card-domain,
  .mobile-domain,
  .card-description {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-12, 12px);
    color: var(--workspace-muted);
    line-height: 1.5;
  }
  .card-domain.broken,
  .mobile-domain.broken {
    color: var(--warning-color);
    font-weight: 600;
  }
  .card-title-text {
    font-size: var(--ui-font-15, 15px);
    color: var(--workspace-text);
  }
  .card-description {
    font-size: var(--ui-font-13, 13px);
  }
  .card-footer {
    margin-top: auto;
    pointer-events: none;
    .card-archive,
    .footer-tag > * {
      pointer-events: auto;
    }
  }
  .card-archive {
    flex: none;
    align-self: flex-end;
    margin-inline-start: auto;
  }
  .footer-tag {
    flex: 1;
    flex-wrap: wrap;
    font-size: var(--ui-font-12, 12px);
    color: var(--workspace-muted);
    gap: var(--ui-space-4, 4px);
  }
  .footer-tag :deep(.resource-tag-chip:not(:only-child)) {
    --tag-limit: min(var(--ui-layout-120, 120px), calc((100% - var(--ui-space-4, 4px)) / 2));
  }
  .compact {
    padding: var(--ui-space-10, 10px);
    box-shadow: 0 3px 9px #2523500a;
  }
  .is-selection-mode .card-heading {
    padding-right: var(--ui-space-24, 24px);
  }
  @media (max-width: 767px) {
    .card-body:not(.preview) {
      padding: var(--ui-space-10, 10px) var(--ui-space-4, 4px);
      border-radius: 0;
      border-color: transparent;
      border-bottom-color: var(--workspace-border);
      box-shadow: none;
      .card-description {
        display: none;
      }
    }
    .card-body:not(.preview, .compact, .is-selection-mode) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-rows: auto auto;
      gap: 0 var(--ui-space-8, 8px);
      align-items: center;
      .card-heading {
        display: contents;
      }
      .card-heading > :first-child {
        grid-area: 1 / 1 / 3 / 2;
      }
      .card-title-copy {
        grid-area: 1 / 2;
      }
      .card-domain {
        display: none;
      }
      .card-actions {
        grid-area: 1 / 3 / 3 / 4;
      }
      .card-footer {
        grid-area: 2 / 2;
        justify-content: flex-start;
        flex-wrap: nowrap;
      }
      .mobile-domain {
        min-width: 0;
      }
      .footer-tag {
        flex: 0 0 auto;
        flex-wrap: nowrap;
        max-width: 50%;
        :deep(.resource-tag-chip) {
          --tag-limit: var(--ui-layout-120, 120px);
          flex-shrink: 1;
        }
      }
    }
    .card-body.compact {
      border: none;
      background: transparent;
      padding: var(--ui-space-4, 4px) 0 var(--ui-space-10, 10px);
      .card-heading {
        display: grid;
        grid-template-columns: auto auto;
        justify-items: center;
        gap: 0;
      }
      .card-title-copy,
      .inbox-pending-badge {
        grid-column: 1 / -1;
        max-width: calc(100% - var(--ui-space-8, 8px));
      }
      .card-title-text {
        font-size: var(--ui-font-12, 12px);
        font-weight: 500;
      }
      .card-domain {
        display: none;
      }
      .card-actions {
        grid-area: 1 / 2;
      }
    }
  }
</style>
