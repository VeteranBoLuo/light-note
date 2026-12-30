<template>
  <article
    class="result-item"
    :class="[
      `result-item--${view}`,
      {
        'result-item--selected': selected,
        'result-item--inspected': inspected,
        'result-item--selectable': canSelect,
        'result-item--todo-preview': batchMode && item.type === 'todo',
        'result-item--compact': compact,
        'result-item--locatable': canLocate,
      },
    ]"
  >
    <!-- 列表视图:横向紧凑行(信息密度高,适合快速检索定位) -->
    <template v-if="view === 'list'">
      <div v-if="canSelect" class="row-checkbox-wrap">
        <BCheckbox :checked="selected" @click.stop @change="emit('toggle-select')" />
      </div>
      <BButton
        data-range-select="primary"
        class="result-row"
        :aria-current="inspected || undefined"
        @click="handlePrimaryClick"
      >
        <span class="row-name" :title="item.nameHint?.full || typeLabel">
          <SearchArtwork :item="item" badge />
          <span class="row-title">
            <span v-if="compact && (item.nameHint || compactFileMeta)" class="row-hint">
              {{ item.nameHint?.short || compactFileMeta }}
            </span>
            <template v-for="(segment, index) in titleSegments" :key="`lt-${index}`">
              <mark v-if="segment.highlight">{{ segment.text }}</mark>
              <span v-else>{{ segment.text }}</span>
            </template>
          </span>
        </span>
        <TodoSearchMeta v-if="item.type === 'todo'" :item="item" />
        <span v-else-if="!compact" class="row-desc" :title="headerExtra">{{ headerExtra || typeLabel }}</span>
        <span class="row-tags" :class="{ 'row-meta--empty': !tagMetaText, 'is-public': item.origin === 'public' }"
          ><span v-html="tagMarkup"></span
        ></span>
        <span class="row-time" :title="updateMetaText" :class="{ 'row-meta--empty': !updateMetaText }">{{
          shortDate || '—'
        }}</span>
      </BButton>
    </template>

    <!-- 图文视图 -->
    <template v-else>
      <BCheckbox
        v-if="canSelect"
        class="result-checkbox-wrap"
        :checked="selected"
        @click.stop
        @change="emit('toggle-select')"
      />

      <BButton
        data-range-select="primary"
        class="result-click-area"
        :title="item.nameHint?.full"
        :aria-current="inspected || undefined"
        @click="handlePrimaryClick"
      >
        <div class="item-copy">
          <header class="item-head">
            <SearchArtwork :item="item" badge />
            <h3 class="item-title">
              <template v-for="(segment, index) in titleSegments" :key="`title-${index}`">
                <mark v-if="segment.highlight">{{ segment.text }}</mark>
                <span v-else>{{ segment.text }}</span>
              </template>
            </h3>
            <BChip v-if="item.origin === 'public'" tone="neutral">{{ t('publicResources.public') }}</BChip>
            <span v-else-if="!compact && headerExtra" class="item-extra">{{ headerExtra }}</span>
          </header>

          <p v-if="descSegments.length" class="item-desc">
            <template v-for="(segment, index) in descSegments" :key="`desc-${index}`">
              <mark v-if="segment.highlight">{{ segment.text }}</mark>
              <span v-else>{{ segment.text }}</span>
            </template>
          </p>
          <TodoSearchMeta v-if="item.type === 'todo'" :item="item" />

          <div class="item-meta">
            <span v-if="item.origin === 'public'" class="item-author">
              {{ item.publicResource?.author.name }}
            </span>
            <template v-else-if="tagMetaText">
              <span class="item-tags">
                <SvgIcon :src="icon.resource.tag" size="14" aria-hidden="true" />
                <span v-html="tagMarkup"></span>
              </span>
            </template>
            <span v-if="shortDate" class="item-date" :title="updateMetaText">{{ shortDate }}</span>
            <span v-if="matchReasonText" class="match-reason">{{ matchReasonText }}</span>
          </div>
        </div>
        <SearchArtwork v-if="item.type !== 'todo'" class="thumb" :item="item" />
      </BButton>
    </template>
    <BTooltip v-if="canLocate" class="result-locate" :title="t('resourceCenter.locateFile')">
      <BButton
        class="result-locate__button"
        icon-only
        :aria-label="`${t('resourceCenter.locateFile')}：${item.title}`"
        @click.stop="emit('locate')"
      >
        <SvgIcon :src="icon.toolbox.locate" size="16" aria-hidden="true" />
      </BButton>
    </BTooltip>
  </article>
</template>

<script setup lang="ts">
  import { searchSegments, highlightKeyword } from '@/utils/globalSearchHighlight';
  import TodoSearchMeta from './TodoSearchMeta.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import { computed } from 'vue';
  import dayjs from 'dayjs';
  import { getSearchNoteTypeLabel } from './searchMeta';
  import SearchArtwork from './SearchArtwork.vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { DisplaySearchItem, ResourceView } from './searchUtils.ts';

  const props = defineProps<{
    item: DisplaySearchItem;
    typeLabel: string;
    keyword: string;
    selected?: boolean;
    inspected?: boolean;
    selectable?: boolean;
    batchMode?: boolean;
    view: ResourceView;
    compact?: boolean;
  }>();

  const emit = defineEmits<{
    (e: 'open'): void;
    (e: 'toggle-select'): void;
    (e: 'locate'): void;
  }>();

  const { t, locale } = useI18n();
  const canSelect = computed(() => props.selectable && props.item.origin !== 'public' && props.item.type !== 'todo');
  const canLocate = computed(() => props.item.origin !== 'public' && props.item.type === 'file' && !canSelect.value);

  function handlePrimaryClick() {
    if (canSelect.value) {
      emit('toggle-select');
      return;
    }
    emit('open');
  }

  const titleSegments = computed(() => searchSegments(props.item.title, props.keyword, props.item.titleMatch));
  const compactFileMeta = computed(() =>
    props.compact && props.item.origin !== 'public' && props.item.type === 'file' ? props.item.fileMeta : '',
  );
  const descSegments = computed(() => {
    const description = props.item.snippet || props.item.description;
    return searchSegments([compactFileMeta.value, description].filter(Boolean).join(' · '), props.keyword, false);
  });
  const matchReasonText = computed(() => {
    const reason = props.item.matchReason;
    if (!reason) return '';
    const knownReasons = new Set(['title_exact', 'title_prefix', 'title', 'tag', 'url', 'description', 'content']);
    return knownReasons.has(reason) ? t(`resourceCenter.matchReason.${reason}`) : '';
  });
  const tagMetaText = computed(() =>
    props.item.origin === 'public'
      ? `${t('publicResources.public')} · ${props.item.publicResource?.author.name || ''}`
      : props.item.tagNames.slice(0, 3).join(' / '),
  );
  const tagMarkup = computed(() =>
    props.item.origin === 'public'
      ? highlightKeyword(tagMetaText.value, '')
      : props.item.tagNames
          .slice(0, 3)
          .map((name) => highlightKeyword(name, props.keyword))
          .join(' / ') || '—',
  );
  const updateMetaText = computed(() =>
    props.item.origin === 'public' && props.item.updatedAtMs
      ? new Date(props.item.updatedAtMs).toLocaleString(locale.value, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : props.item.updatedAtText || '',
  );
  const shortDate = computed(() => {
    if (!props.item.updatedAtMs) return updateMetaText.value;
    const date = dayjs(props.item.updatedAtMs);
    if (props.view === 'list' || date.year() !== dayjs().year()) return date.format('YYYY-MM-DD');
    return date.toDate().toLocaleDateString(locale.value, { month: 'short', day: 'numeric' });
  });
  const headerExtra = computed(() => {
    if (props.item.nameHint) return props.view === 'list' ? props.item.nameHint.short : '';
    const { type, extra, domain, fileMeta, updatedAtText } = props.item;
    if (type === 'todo') return '';
    if (type === 'note') return getSearchNoteTypeLabel(t, props.item.raw?.type);
    if (type === 'bookmark' && domain) return domain;
    if (type === 'file' && fileMeta) return fileMeta;
    return extra && extra !== updatedAtText && extra !== shortDate.value ? extra : '';
  });
</script>

<style scoped lang="less">
  .row-tags.is-public {
    color: var(--workspace-purple-text);
  }
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .result-item {
    .workspace-content-surface();
    position: relative;
    box-sizing: border-box;
    height: 100%;
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    display: flex;
    min-width: 0;

    @media (prefers-reduced-motion: no-preference) {
      transition:
        background-color 160ms ease,
        border-color 160ms ease;
    }
  }

  @media (hover: hover) and (pointer: fine) {
    .result-item:not(.result-item--selected):not(.result-item--inspected):hover {
      background: var(--surface-card-hover-bg);
      border-color: var(--workspace-muted);
    }
  }

  .result-item--selected {
    background: var(--workspace-purple-selected);
  }

  .result-item--inspected {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }

  .result-item--todo-preview {
    .badge {
      display: none;
    }
    &.result-item--inspected,
    &:not(.result-item--selected):not(.result-item--inspected):hover {
      background: var(--workspace-content);
    }
  }

  .result-item--inspected.result-item--selectable:not(.result-item--selected) {
    background: var(--workspace-content);
  }

  .result-item .result-row.b_btn,
  .result-item .result-click-area.b_btn {
    width: 100%;
    height: auto;
    min-width: 0;
    box-sizing: border-box;
    justify-content: flex-start;
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
    text-align: left;
    white-space: normal;
    line-height: 1.45;
    color: var(--workspace-text);
    border: 0;
    background: transparent;
    border-radius: inherit;
    gap: var(--ui-space-12, 12px);
    &:focus-visible {
      outline-offset: -2px;
    }
  }
  .row-hint {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .result-click-area,
  .item-head,
  .item-meta,
  .row-name {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: var(--ui-space-9, 9px);
  }
  .item-copy {
    min-width: 0;
    flex: 1;
  }
  .result-item:not(.result-item--compact) .result-click-area.b_btn {
    padding-block: var(--ui-space-7, 7px);
    .badge { width: var(--ui-layout-20, 20px); height: var(--ui-layout-20, 20px); }
    .item-tags { padding-block: var(--ui-space-1, 1px); }
  }
  .result-click-area .thumb {
    width: min(22%, var(--ui-layout-108, 108px));
    height: var(--ui-layout-60, 60px);
    font-size: var(--ui-font-13, 13px);
  }
  .item-extra,
  .row-title,
  .row-desc,
  .row-time,
  .item-date,
  .item-title,
  .row-tags,
  .item-tags,
  .item-author,
  .match-reason {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item-title,
  .row-title {
    margin: 0;
    font-size: var(--ui-font-15, 15px);
    font-weight: 650;
  }
  .item-extra,
  .item-meta,
  .row-time,
  .row-desc,
  .row-tags,
  .match-reason {
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
  }
  .item-extra {
    max-width: 38%;
  }
  .item-desc {
    margin: var(--ui-space-2, 2px) 0;
    line-height: 1.35;
    font-weight: 400;
    font-size: var(--ui-font-13, 13px);
    color: var(--workspace-muted);
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 1;
    -webkit-box-orient: vertical;
  }
  .item-meta {
    margin-top: var(--ui-space-2, 2px);
    gap: var(--ui-space-10, 10px);
  }
  .item-date {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .item-tags,
  .row-tags:not(.row-meta--empty):not(.is-public) {
    color: var(--workspace-tag-text);
    background: var(--workspace-tag-selected);
    width: fit-content;
    max-width: 100%;
    padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
    border-radius: 6px;
    box-sizing: border-box;
  }
  .item-tags {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  .match-reason {
    margin-left: auto;
  }
  .result-item--inspected .item-tags,
  .result-item--inspected .row-tags:not(.row-meta--empty):not(.is-public) {
    background: var(--workspace-content);
  }
  .result-item--selected {
    border-color: var(--workspace-purple-text);
  }
  .result-item--selectable .badge {
    visibility: hidden;
  }
  .result-checkbox-wrap,
  .row-checkbox-wrap,
  .result-locate {
    position: absolute;
    z-index: 1;
  }
  .result-checkbox-wrap,
  .row-checkbox-wrap {
    left: var(--ui-space-16, 16px);
    top: var(--ui-space-12, 12px);
  }
  .result-locate {
    right: var(--ui-space-6, 6px);
    top: 50%;
    transform: translateY(-50%);
  }
  .result-locate__button {
    height: var(--ui-control-36, 36px);
    width: var(--ui-control-36, 36px);
    color: var(--workspace-muted);
    background: transparent;
  }
  .result-item--locatable .result-click-area.b_btn {
    padding-right: var(--ui-space-46, 46px);
  }
  .result-item--list {
    border-radius: 0;
    &:not(.result-item--selected):not(.result-item--inspected) {
      border-top-color: transparent;
    }
    &.result-item--inspected {
      border-radius: 8px;
      .row-title {
        color: var(--workspace-purple-text);
      }
    }
    .result-row.b_btn {
      display: grid;
      grid-template-columns: var(--list-columns);
      gap: 0;
      align-items: center;
      padding-block: var(--ui-space-9, 9px);
      min-height: var(--ui-control-44, 44px);
      > span:not(:last-child) {
        padding-right: var(--ui-space-8, 8px);
      }
    }
    &.result-item--locatable .row-time {
      padding-right: var(--ui-space-34, 34px);
    }
  }
  .result-item--compact {
    .result-click-area.b_btn,
    .result-row.b_btn {
      padding: var(--ui-space-12, 12px);
      gap: var(--ui-space-8, 8px);
    }
    .item-title,
    .row-title {
      font-size: var(--ui-font-14, 14px);
    }
    .item-head,
    .item-meta,
    .row-name {
      gap: var(--ui-space-6, 6px);
    }
    .match-reason {
      display: none;
    }
    .item-meta,
    .row-tags,
    .row-time {
      font-size: var(--ui-font-11, 11px);
    }
    .item-desc {
      -webkit-line-clamp: 1;
    }
    .thumb {
      width: 22%;
      height: var(--ui-layout-64, 64px);
      font-size: var(--ui-font-11, 11px);
    }
    .result-locate__button {
      height: var(--ui-control-44, 44px);
      width: var(--ui-control-44, 44px);
    }
    .result-locate {
      right: 0;
    }
    &.result-item--locatable .result-click-area.b_btn {
      padding-right: var(--ui-space-44, 44px);
    }
    .result-row.b_btn {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--ui-space-4, 4px);
      .row-name {
        grid-column: 1;
      }
      .todo-search-meta {
        grid-column: 1/3;
      }
      .row-tags {
        display: none;
        &.is-public { display: block; grid-column: 1/3; }
      }
      .row-time {
        grid-column: 2;
        grid-row: 1;
      }
    }
    &.result-item--locatable .result-row.b_btn {
      padding-right: var(--ui-space-44, 44px);
      .row-time {
        padding: 0;
      }
    }
  }

  mark {
    background: var(--search-hit-bg);
    color: var(--search-hit-text);
    border-radius: 3px;
    padding: 0 var(--ui-space-2, 2px);
    font-weight: 700;
  }
</style>
