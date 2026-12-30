<template>
  <BCard
    as="article"
    variant="card"
    interactive
    padding="0"
    class="tag-space-resource-row"
    :class="[`tag-space-resource-row--${item.type}`, { stream }]"
    role="button"
    tabindex="0"
    :aria-label="
      t('tagSpace.openResourceAria', {
        type: resourceTypeLabel,
        title: item.title || t('tagSpace.untitledResource'),
      })
    "
    @click="emit('open', item)"
    @keydown.enter="emit('open', item)"
    @keydown.space.prevent="emit('open', item)"
  >
    <span class="resource-row-icon">
      <BookmarkFavicon
        v-if="item.type === 'bookmark'"
        :bookmark-id="item.id"
        :src="item.iconUrl"
        :size="20"
        :tile-size="stream ? 32 : 38"
      />
      <SvgIcon v-else :src="resourceIcon" size="20" />
    </span>

    <div class="resource-row-identity" :class="{ wide: !item.description }" :title="item.title">
      <strong>
        <template v-for="(part, index) in searchSegments(item.title || t('tagSpace.untitledResource'), keyword || '', false)" :key="index">
          <mark v-if="part.highlight">{{ part.text }}</mark><template v-else>{{ part.text }}</template>
        </template>
      </strong>
      <span v-if="resourceMeta" :title="resourceMeta">{{ resourceMeta }}</span>
    </div>

    <p v-if="item.description" :title="item.description">
      <template v-for="(part, index) in searchSegments(item.description, keyword || '', false)" :key="index">
        <mark v-if="part.highlight">{{ part.text }}</mark><template v-else>{{ part.text }}</template>
      </template>
    </p>

    <div class="resource-row-tags">
      <span v-for="resourceTag in visibleOtherTags" :key="resourceTag.id">#{{ resourceTag.name }}</span>
    </div>

    <time>{{ timeLabel }}</time>
    <SvgIcon class="resource-row-open" :src="icon.arrow_right" size="15" aria-hidden="true" />
  </BCard>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { searchSegments } from '@/utils/globalSearchHighlight';
  import { formatFileMeta } from '@/constants/cloudFileCategory';
  import { getFileIcon } from '@/utils/fileIcon';
  import icon from '@/config/icon';
  import type { TagSpaceResourceItem, TagSpaceResourceSort } from '@/api/tagSpace';
  import BookmarkFavicon from '@/components/base/BookmarkFavicon.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';

  const props = defineProps<{
    item: TagSpaceResourceItem;
    currentTagId: string;
    sharedTagId?: string;
    stream?: boolean;
    keyword?: string;
    sort: TagSpaceResourceSort;
  }>();
  const emit = defineEmits<{ open: [item: TagSpaceResourceItem] }>();
  const { t, locale } = useI18n();

  const resourceIcon = computed(() => {
    if (props.item.type === 'note') return icon.resource.note;
    if (props.item.type === 'file') return getFileIcon({ fileName: props.item.title, fileType: props.item.fileType });
    return icon.resource.bookmark;
  });
  const resourceTypeLabel = computed(() => {
    if (props.item.type === 'note') return t('tagSpace.note');
    if (props.item.type === 'file') return t('tagSpace.file');
    return t('tagSpace.bookmark');
  });
  const visibleOtherTags = computed(() =>
    (props.item.tags || []).filter((tag) => String(tag.id) !== props.currentTagId && String(tag.id) !== props.sharedTagId).slice(0, 2),
  );
  const resourceMeta = computed(() => {
    if (props.item.type === 'bookmark') {
      try {
        return new URL(props.item.url).hostname.replace(/^www\./, '');
      } catch {
        return props.item.url || resourceTypeLabel.value;
      }
    }
    if (props.item.type === 'file') return formatFileMeta(props.item, t);
    return props.item.folderName || (props.stream ? '' : resourceTypeLabel.value);
  });
  const timeLabel = computed(() => {
    const raw = props.sort === 'added' ? props.item.addedTime : props.item.updateTime;
    if (!raw) return props.sort === 'added' ? t('tagSpace.addedUnknown') : t('tagSpace.updatedUnknown');
    const date = new Date(String(raw).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return String(raw);
    return new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' }).format(date);
  });
</script>

<style scoped lang="less">
  .resource-row-highlight() {
    background: var(--surface-card-hover-bg);

    @media (min-width: 768px) {
      &.tag-space-resource-row--bookmark .resource-row-icon {
        background: var(--workspace-content);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--workspace-purple-text) 22%, var(--workspace-content));
      }
    }
  }

  .tag-space-resource-row {
    --resource-row-tint: var(--workspace-purple-selected);
    --resource-row-accent: var(--resource-bookmark-color, #615ced);
    min-height: var(--ui-layout-60, 60px);
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 0;
    background: var(--workspace-content);
    box-shadow: none;
    @media (hover: hover) and (pointer: fine) {
      &:hover { .resource-row-highlight(); }
    }
    &:focus-visible {
      .resource-row-highlight();
      outline: 2px solid var(--workspace-purple-text);
      outline-offset: -2px;
    }
    display: grid;
    grid-template-columns: auto minmax(var(--ui-layout-190, 190px), 0.9fr) minmax(var(--ui-layout-230, 230px), 1.3fr) minmax(var(--ui-layout-90, 90px), auto) auto auto;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    cursor: pointer;
  }

  .tag-space-resource-row--note {
    --resource-row-tint: var(--workspace-note-selected);
    --resource-row-accent: var(--resource-note-color, #00a884);
  }

  .tag-space-resource-row--file {
    --resource-row-tint: var(--workspace-file-selected);
    --resource-row-accent: var(--resource-file-color, #ff8a00);
  }

  .resource-row-icon {
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    display: inline-flex;
    align-items: center;
    justify-content: center;

    border-radius: 11px;
    color: var(--resource-row-accent);
    background: var(--resource-row-tint);
  }

  @media (min-width: 768px) {
    .tag-space-resource-row.stream .resource-row-open { opacity: 0; }
    .tag-space-resource-row.stream:is(:hover, :focus-visible) .resource-row-open { opacity: 1; color: var(--workspace-purple-text); }
    .resource-row-identity.wide { grid-column: span 2; }
  }

  .resource-row-identity {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
  }

  .resource-row-identity strong,
  .resource-row-identity span,
  .tag-space-resource-row > p {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-row-identity strong {
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }

  .resource-row-identity span,
  .tag-space-resource-row > p,
  .tag-space-resource-row > time {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .tag-space-resource-row > p {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
  }

  .resource-row-tags {
    min-width: 0;
    display: flex;
    gap: var(--ui-space-5, 5px);
    overflow: hidden;
  }

  .resource-row-tags span {
    max-width: var(--ui-layout-92, 92px);
    overflow: hidden;
    color: var(--workspace-tag-text);
    padding: var(--ui-space-3, 3px) var(--ui-space-7, 7px);
    background: var(--workspace-tag-selected);
    border-radius: 8px;
    font-size: var(--ui-font-12, 12px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tag-space-resource-row > time {
    white-space: nowrap;
  }

  mark {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    border-radius: 3px;
  }
  .resource-row-open {
    color: var(--desc-color);
    font-size: var(--ui-font-16, 16px);
  }

  @media (min-width: 768px) {
    .tag-space-resource-row.stream {
      min-height: var(--ui-layout-46, 46px);
      grid-template-columns: auto minmax(0, min(35%, var(--ui-layout-310, 310px))) minmax(0, 1fr) auto auto auto;
      padding: var(--ui-space-6, 6px) var(--ui-space-5, 5px);
      gap: var(--ui-space-12, 12px);
      .resource-row-icon { width: var(--ui-layout-32, 32px); height: var(--ui-layout-32, 32px); border-radius: 9px; }
      .resource-row-identity:not(.wide) {
        flex-direction: row;
        align-items: baseline;
        gap: var(--ui-space-7, 7px);
        span { max-width: 45%; }
      }
      .resource-row-identity.wide {
        flex-direction: row;
        align-items: baseline;
        span { margin-inline-start: var(--ui-space-8, 8px); }
      }
      .resource-row-tags { max-width: var(--ui-layout-120, 120px); }
    }
  }
  @media (max-width: 1180px) {
    .tag-space-resource-row, .tag-space-resource-row.stream {
      grid-template-columns: auto minmax(0, 0.9fr) minmax(0, 1.2fr) auto auto;
    }

    .resource-row-tags {
      display: none;
    }
  }

  @media (min-width: 768px) {
    @container (max-width: 665px) {
      .tag-space-resource-row.stream {
        grid-template-columns: auto minmax(0, 1fr) auto auto;
        row-gap: var(--ui-space-3, 3px);
        .resource-row-icon { grid-row: 1 / 3; }
        .resource-row-tags { display: none; }
        .resource-row-identity.wide { grid-column: 2; }
        > p { grid-area: 2 / 2 / 3 / -1; }
        > time { grid-column: 3; }
      }
    }
  }

  @media (max-width: 767px) {
    .tag-space-resource-row, .tag-space-resource-row.stream {
      min-height: 0;
      padding: var(--ui-space-10, 10px) 0;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--ui-space-6, 6px) var(--ui-space-10, 10px);
    }
    .tag-space-resource-row.stream .resource-row-identity:not(.wide) {
      flex-direction: row;
      align-items: baseline;
      gap: var(--ui-space-6, 6px);
      span { max-width: 42%; }
    }
    .tag-space-resource-row.stream .resource-row-icon { grid-row: 1 / 3; }
    .tag-space-resource-row > p {
      grid-column: 2 / -1;
      grid-row: 2;
      font-size: var(--ui-font-12, 12px);
    }
    .tag-space-resource-row > time {
      align-self: start;
      font-size: var(--ui-font-11, 11px);
    }
    .resource-row-open,
    .resource-row-tags { display: none; }
    .resource-row-icon {
      width: var(--ui-layout-38, 38px);
      height: var(--ui-layout-38, 38px);
    }
  }
</style>
