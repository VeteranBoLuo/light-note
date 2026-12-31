<template>
  <div v-if="skeleton" class="card-body is-skeleton" aria-hidden="true">
    <div class="card-heading">
      <i class="skeleton-icon"></i>
      <div class="card-title-copy">
        <span class="card-title-text"><i class="skeleton-bar"></i></span>
        <i v-if="skeleton.pin && bookmark.isMobile" class="skeleton-pin"></i>
        <span class="card-domain"><i class="skeleton-bar"></i></span>
      </div>
      <div class="card-actions" :class="{ 'has-menu': bookmark.isDesktop }">
        <i
          v-if="skeleton.pin && !bookmark.isMobile"
          class="card-pin"
          :class="bookmark.isDesktop ? 'skeleton-chip' : 'skeleton-pin'"
          >{{ bookmark.isDesktop ? '\u3000'.repeat(3) : '' }}</i
        >
        <i v-if="skeleton.archive && bookmark.isMobile" class="skeleton-archive"></i>
        <div class="card-tools">
          <BButton icon-only type="ghost" size="small" disabled><i class="skeleton-bar"></i></BButton>
        </div>
      </div>
    </div>
    <div v-if="skeleton.lines" class="card-description">
      <i v-for="n in skeleton.lines" :key="n" class="skeleton-bar"></i>
    </div>
    <div v-if="skeleton.tags.length || skeleton.archive || bookmark.isMobile" class="card-footer">
      <span v-if="bookmark.isMobile" class="mobile-domain"><i class="skeleton-bar"></i></span>
      <div v-if="skeleton.tags.length" class="footer-tag">
        <i v-for="(width, i) in skeleton.tags.slice(0, inlineTagLimit)" :key="i" class="skeleton-chip">{{
          '\u3000'.repeat(width)
        }}</i>
      </div>
      <i v-if="skeleton.archive && !bookmark.isMobile" class="skeleton-archive card-archive"></i>
    </div>
  </div>
  <div v-else class="card-body" :class="{ preview, 'is-selection-mode': selectionMode, 'is-selected': selected }">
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
        :size="22"
        :tile-size="34"
      />
      <div class="card-title-copy">
        <strong class="card-title-text">{{ cardInfo.name }}</strong>
        <SvgIcon
          v-if="bookmark.isMobile && cardInfo.isTop && !selectionMode && !preview"
          class="card-pin"
          :src="icon.contextMenu.pin"
          size="15"
          role="img"
          :aria-label="t('bookmarkMg.pinned')"
        />
        <div class="card-subtitle">
          <span class="card-domain" :class="{ broken: cardInfo.isBroken }">{{ subtitle }}</span>
          <InboxPendingBadge v-if="!selectionMode && !preview && cardInfo.isPending" />
        </div>
      </div>
      <div
        v-if="!selectionMode && !preview"
        class="card-actions"
        :class="{ 'has-menu': bookmark.isDesktop && $slots.more, 'is-menu-open': menuOpen }"
      >
        <span
          v-if="cardInfo.isTop && !bookmark.isMobile"
          class="card-pin"
          role="img"
          :aria-label="t('bookmarkMg.pinned')"
        >
          <PinBadge v-if="bookmark.isDesktop" />
          <SvgIcon v-else :src="icon.contextMenu.pin" size="18" />
        </span>
        <BookmarkCapabilityBadge
          v-if="bookmark.isMobile && archive"
          class="card-archive"
          :bookmark="archive"
          compact
          @click="emit('snapshot')"
        />
        <div class="card-tools"><slot name="more" :on-open-change="(open: boolean) => (menuOpen = open)" /></div>
      </div>
    </div>
    <div v-if="cardInfo.description" class="card-description">{{ cardInfo.description }}</div>
    <div v-if="!selectionMode && (tags.length || archive || bookmark.isMobile)" class="card-footer">
      <span v-if="bookmark.isMobile && !preview" class="mobile-domain" :class="{ broken: cardInfo.isBroken }">{{
        subtitle
      }}</span>
      <div v-if="tags.length" class="footer-tag">
        <ResourceTagChip
          v-for="tag in visibleTags"
          :key="tag.id || tag.name"
          :tag="bookmark.tagsById.get(String(tag.id)) || tag"
          :show-detail-corner="!preview"
          :interactive="!preview"
          max-width="var(--tag-limit, var(--ui-layout-120, 120px))"
          @click="handleToTagPage(tag)"
          @detail="openTagDetail(tag)"
        />
        <span
          v-if="bookmark.isMobile && hiddenTags.length"
          class="tag-count"
          :title="tags.map((tag) => tag.name).join(' · ')"
          >+{{ hiddenTags.length }}</span
        >
        <BPopover v-else-if="hiddenTags.length" v-model:open="moreTagsOpen" class="tag-overflow">
          <BChip
            tone="neutral"
            interactive
            :aria-label="t('todoWorkspace.moreTags', { count: hiddenTags.length })"
            :aria-expanded="moreTagsOpen"
          >
            +{{ hiddenTags.length }}
          </BChip>
          <template #content>
            <div class="bookmark-extra-tags">
              <ResourceTagChip
                v-for="tag in hiddenTags"
                :key="tag.id || tag.name"
                :tag="bookmark.tagsById.get(String(tag.id)) || tag"
                show-detail-corner
                max-width="100%"
                @click="handleToTagPage(tag)"
                @detail="openTagDetail(tag)"
              />
            </div>
          </template>
        </BPopover>
      </div>
      <BookmarkCapabilityBadge
        v-if="!bookmark.isMobile && archive"
        class="card-archive"
        :bookmark="archive"
        compact
        @click="emit('snapshot')"
      />
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, ref } from 'vue';
  import { bookmarkStore } from '@/store';
  import router from '@/router';
  import type { BookmarkInterface, TagInterface } from '@/config/bookmarkCfg';
  import type { BookmarkCardShape } from '@/utils/bookmarkCardShape';
  import { openBookmarkUrl } from '@/utils/openBookmark';
  import { recordOperation } from '@/api/commonApi';
  import { useI18n } from 'vue-i18n';
  import { getBookmarkDisplayDomain } from '@/utils/bookmarkUrlDisplay';
  import { hasArchiveBadge } from '@/composables/useBookmarkArchives';
  import PinBadge from '@/components/base/PinBadge.vue';
  import InboxPendingBadge from '@/components/inbox/InboxPendingBadge.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import BookmarkCapabilityBadge from '@/components/manage/bookmarkMg/BookmarkCapabilityBadge.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';

  const bookmark = bookmarkStore();
  const menuOpen = ref(false);
  const props = withDefaults(
    defineProps<{
      cardInfo?: BookmarkInterface;
      /** 加载占位的版面，与真实卡片共用布局，此时不需要 cardInfo。 */
      skeleton?: BookmarkCardShape;
      preview?: boolean;
      selectionMode?: boolean;
      selected?: boolean;
    }>(),
    { cardInfo: () => ({}) as BookmarkInterface },
  );
  const emit = defineEmits<{ select: []; snapshot: [] }>();
  const { t } = useI18n();
  const displayDomain = computed(() => getBookmarkDisplayDomain(props.cardInfo.url));
  const subtitle = computed(() => {
    const { isBroken, movedTo } = props.cardInfo;
    if (isBroken) return t('bookmarkMg.broken');
    return movedTo ? t('bookmarkMg.movedTo', { domain: getBookmarkDisplayDomain(movedTo) }) : displayDomain.value;
  });
  // 卡片只标出能读的正文和进行中的存档。没存成功不提示，更新失败但留有上次正文时按可阅读显示。
  const archive = computed<BookmarkInterface | null>(() => {
    const item = props.cardInfo;
    if (props.preview || !hasArchiveBadge(item)) return null;
    if (item.archiveStatus !== 'failed') return item;
    return item.hasSnapshot ? { ...item, archiveStatus: 'succeeded' } : null;
  });
  const tags = computed(() => props.cardInfo.tagList || []);
  const inlineTagLimit = computed(() => (bookmark.isMobile ? 1 : props.preview ? undefined : 2));
  const visibleTags = computed(() => tags.value.slice(0, inlineTagLimit.value));
  const hiddenTags = computed(() => tags.value.slice(visibleTags.value.length));
  const moreTagsOpen = ref(false);

  function openTagDetail(tag: TagInterface) {
    moreTagsOpen.value = false;
    router.push('/tag/' + tag.id);
  }

  function toNewPage() {
    if (props.selectionMode) return emit('select');
    openBookmarkUrl(props.cardInfo.url, { resourceId: props.cardInfo.id });
    recordOperation({ module: '首页', operation: `点击书签卡片【${props.cardInfo.name}】` });
  }

  function handleToTagPage(tag: TagInterface) {
    if (props.preview) return;
    moreTagsOpen.value = false;
    bookmark.type = 'normal';
    bookmark.bookmarkSearch = '';
    router.push('/home/' + tag.id).then(() => bookmark.refreshData());
  }
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) '@/assets/css/skeleton.less';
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
    .card-body:not(.preview, .is-selected, .is-skeleton):hover {
      background: var(--surface-card-hover-bg);
      border-color: var(--workspace-purple-text);
      box-shadow: var(--surface-hover-shadow);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .card-body {
      transition:
        background-color 0.16s,
        border-color 0.16s,
        box-shadow 0.16s;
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
  .card-subtitle {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    .inbox-pending-badge {
      padding-block: 0;
    }
  }
  .card-title-text,
  .card-domain,
  .mobile-domain {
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
  .card-actions {
    display: flex;
    align-self: flex-start;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    margin-inline-end: calc(-1 * var(--ui-space-4, 4px));
    pointer-events: none;
  }
  .card-pin {
    display: flex;
    flex: none;
    color: var(--chip-pin-fg);
  }
  .card-tools {
    display: flex;
    pointer-events: auto;
  }
  // 桌面角标和菜单共用一格，切换时保留标题宽度和读屏状态。
  @media (hover: hover) and (pointer: fine) {
    .card-actions.has-menu {
      display: grid;
      justify-items: end;
      > * {
        grid-area: 1 / 1;
      }
      .card-pin {
        opacity: 0;
      }
    }
    .card-body:not(:hover, :focus-within) .card-actions.has-menu:not(.is-menu-open) {
      .card-pin {
        opacity: 1;
      }
      .card-tools {
        opacity: 0;
        pointer-events: none;
      }
    }
  }
  .card-description {
    display: -webkit-box;
    flex: none;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow-wrap: anywhere;
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-muted);
    line-height: 1.5;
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
  .bookmark-extra-tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-12, 12px);
    max-width: var(--ui-layout-260, 260px);
  }
  @media (min-width: 768px) {
    .card-body:not(.preview) {
      padding-block: var(--ui-space-10, 10px);
      gap: var(--ui-space-6, 6px);
      .card-footer {
        flex: none;
        min-height: var(--bookmark-footer-height, var(--ui-control-25, 25px));
      }
      .footer-tag {
        flex-wrap: nowrap;
        :deep(.resource-tag-chip) {
          flex-shrink: 1;
        }
        .tag-overflow {
          flex: none;
        }
      }
    }
  }
  .is-selection-mode .card-heading {
    padding-right: var(--ui-space-24, 24px);
  }
  .is-skeleton {
    pointer-events: none;
    .card-description {
      display: block;
      /* ui-density-fixed: 由密度字号和两行行高换算，与真实描述的行数上限一致。 */
      max-height: 3em;
    }
    .card-tools .skeleton-bar {
      width: var(--ui-layout-16, 16px);
      height: var(--ui-layout-4, 4px);
    }
    .mobile-domain {
      flex: 0 1 40%;
    }
    @media (max-width: 767px) {
      .card-title-text {
        flex: 0 1 45%;
      }
      .card-title-text .skeleton-bar {
        width: 100%;
      }
    }
  }
  .skeleton-icon,
  .skeleton-bar,
  .skeleton-chip,
  .skeleton-pin,
  .skeleton-archive {
    display: inline-block;
    .skeleton-fill();
  }
  // 与站点图标同为 34px 外框、22px 图形。
  .skeleton-icon {
    flex: none;
    box-sizing: border-box;
    width: var(--ui-layout-34, 34px);
    aspect-ratio: 1;
    padding: var(--ui-space-6, 6px);
    border-radius: 11px;
    background-clip: content-box;
  }
  .skeleton-bar {
    width: 45%;
    height: var(--ui-layout-10, 10px);
    border-radius: 6px;
    vertical-align: middle;
    .card-title-text & {
      width: 70%;
    }
    .card-description &,
    .mobile-domain & {
      width: 100%;
    }
  }
  // 用全角空格撑出与真实标签相近的宽度。
  .skeleton-chip {
    box-sizing: border-box;
    max-width: var(--tag-limit, var(--ui-layout-120, 120px));
    height: var(--ui-layout-22, 22px);
    padding-inline: var(--ui-space-6, 6px);
    border-radius: 999px;
    overflow: hidden;
    font-size: var(--ui-font-12, 12px);
    font-style: normal;
    white-space: pre;
  }
  .skeleton-pin {
    flex: none;
    width: var(--ui-layout-16, 16px);
    aspect-ratio: 1;
    border-radius: 6px;
  }
  // 与存档按钮同尺寸：触屏占 44px，只画 30px 色块。
  .skeleton-archive {
    flex: none;
    box-sizing: border-box;
    width: var(--ui-control-25, 25px);
    aspect-ratio: 1;
    border-radius: 8px;
    @media (max-width: 767px), (hover: none) and (pointer: coarse) {
      width: var(--ui-control-44, 44px);
      padding: var(--ui-space-7, 7px);
      border-radius: 13px;
      background-clip: content-box;
    }
  }
  @media (max-width: 767px) {
    .card-body:not(.preview) {
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
      gap: var(--ui-space-6, 6px);
      .card-description {
        grid-area: 3 / 1 / 4 / -1;
        margin-top: var(--ui-space-4, 4px);
        align-self: start;
        min-width: 0;
      }
    }
    .card-body:not(.preview, .is-selection-mode) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-rows: auto minmax(var(--ui-layout-22, 22px), auto) minmax(0, 1fr);
      gap: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
      align-items: center;
      .card-heading {
        display: contents;
      }
      .card-heading > :first-child {
        grid-area: 1 / 1 / 3 / 2;
      }
      .card-title-copy {
        grid-area: 1 / 2;
        display: flex;
        align-items: center;
        gap: var(--ui-space-6, 6px);
      }
      .card-subtitle {
        display: contents;
      }
      .card-domain {
        display: none;
      }
      .card-actions {
        grid-area: 1 / 3 / 3 / 4;
        align-self: center;
        gap: 0;
        .card-archive {
          align-self: center;
          pointer-events: auto;
        }
      }
      .card-footer {
        grid-area: 2 / 2;
        margin-top: 0;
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
        .tag-count {
          flex: none;
        }
        :deep(.resource-tag-chip) {
          --tag-limit: var(--ui-layout-120, 120px);
          flex-shrink: 1;
        }
        // 扩大标签点击范围，保留原来的胶囊高度。
        :deep(.resource-tag-chip__label.b_btn) {
          min-height: var(--ui-control-32, 32px);
          margin-block: calc(-1 * var(--ui-space-6, 6px));
        }
      }
    }
  }
</style>
