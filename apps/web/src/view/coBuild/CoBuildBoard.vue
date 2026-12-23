<template>
  <div v-if="!ready && !failure" class="co-build-loading"><BLoading delayed :loading="true" /></div>
  <CoBuildEmpty v-else-if="isEmpty" />
  <div v-else class="co-build-board" :class="{ 'is-mobile': bookmark.isMobile }">
    <div class="co-build-heading">
      <h2>{{ t(searching ? 'coBuild.searchTitle' : 'coBuild.openTitle') }}</h2>
      <BButton
        v-if="bookmark.isMobile"
        type="ghost"
        icon-only
        class="co-build-find"
        :aria-label="t('coBuild.searchPlaceholder')"
        :aria-expanded="browsing.finding"
        @click="toggleSearch"
      >
        <SvgIcon :src="browsing.finding ? icon.common.close : icon.navigation.search" size="20" />
      </BButton>
      <CoBuildSearch
        v-else
        v-model="browsing.keyword"
        class="co-build-search-field"
        :label="t('coBuild.searchPlaceholder')"
      />
    </div>
    <CoBuildSearch
      v-if="bookmark.isMobile && browsing.finding"
      v-model="browsing.keyword"
      class="co-build-search-wide"
      height="42px"
      focus-on-mount
      :label="t('coBuild.searchPlaceholder')"
    />
    <CoBuildListTail v-if="failure" :list="failure.list" @retry="failure.retry" />

    <template v-if="ready">
      <article v-for="item in openItems" :key="item.id" class="co-build-row">
        <span v-if="!bookmark.isMobile" class="co-build-row__icon" :class="`is-${item.category}`">
          <SvgIcon :src="CATEGORY_ICONS[item.category]" size="21" />
        </span>
        <div class="co-build-row__body">
          <h3>
            <RouterLink :to="`/co-build/${item.id}`">{{ item.title }}</RouterLink>
          </h3>
          <p>{{ plainText(item.content) }}</p>
          <div class="co-build-row__meta">
            <span class="co-build-stage">
              <i v-for="step in PROGRESS_STEPS.length" :key="step" :class="{ 'is-on': step <= stageOf(item) }" />
              {{ t(`coBuild.status.${item.progressStatus}`) }}
            </span>
            <span>{{ t(`coBuild.category.${item.category}`) }}</span>
            <span v-if="item.sourceType === 'user'" class="co-build-chip">{{ authorLabel(item) }}</span>
          </div>
        </div>
        <BButton
          class="co-build-vote"
          :aria-pressed="Boolean(item.viewerVoted)"
          :aria-label="
            t(item.viewerVoted ? 'coBuild.unsupportLabel' : 'coBuild.supportLabel', {
              title: item.title,
              count: item.voteCount,
            })
          "
          @click="toggleVote(item)"
        >
          <span class="co-build-vote__count">
            <SvgIcon :src="item.viewerVoted ? icon.coBuild.vote : icon.coBuild.voteOutline" size="18" />{{
              item.voteCount
            }}
          </span>
          <span>{{ t(item.viewerVoted ? 'coBuild.supported' : 'coBuild.support') }}</span>
        </BButton>
      </article>
      <p v-if="!openItems.length && (!searching || !shown.length)" class="co-build-hint">
        {{ t(searching ? 'coBuild.searchEmpty' : 'coBuild.openEmpty') }}
      </p>

      <section v-if="releasedItems.length" class="co-build-released">
        <div class="co-build-heading">
          <h2>
            {{ t('coBuild.releasedTitle') }}<span>{{ releasedItems.length }}</span>
          </h2>
          <BButton type="text" size="inline" trailing-chevron @click="router.push('/updateLogs')">{{
            t('coBuild.changelog')
          }}</BButton>
        </div>
        <div
          v-for="(groups, part) in months"
          :key="part"
          :class="part ? ['co-build-fold', { 'is-open': browsing.earlierOpen }] : undefined"
        >
          <div>
            <div
              v-for="group in groups"
              :key="group.key"
              class="co-build-month"
              :class="{ 'is-continued': group.continued }"
            >
              <time :datetime="group.time">{{ group.continued ? '' : monthLabel(group) }}</time>
              <div><CoBuildDoneRow v-for="item in group.items" :key="item.id" :item="item" /></div>
            </div>
          </div>
        </div>
        <BButton
          v-if="earlierCount"
          type="text"
          class="co-build-fold-button co-build-earlier"
          :aria-expanded="browsing.earlierOpen"
          @click="toggleEarlier"
        >
          {{
            browsing.earlierOpen
              ? t('coBuild.collapse')
              : t('coBuild.earlierItems', { count: earlierCount }, earlierCount)
          }}<SvgIcon class="co-build-chevron" :src="icon.noteTree.chevron" size="16" aria-hidden="true" />
        </BButton>
      </section>

      <section v-if="declinedItems.length" class="co-build-declined">
        <p v-if="searching" class="co-build-declined__title">{{ declinedLabel }}</p>
        <BButton
          v-else
          type="text"
          tone="muted"
          class="co-build-fold-button co-build-declined__title"
          :aria-expanded="browsing.declinedOpen"
          @click="browsing.declinedOpen = !browsing.declinedOpen"
          >{{ declinedLabel
          }}<SvgIcon class="co-build-chevron" :src="icon.noteTree.chevron" size="16" aria-hidden="true"
        /></BButton>
        <div class="co-build-fold" :class="{ 'is-open': searching || browsing.declinedOpen }">
          <div><CoBuildDoneRow v-for="item in declinedItems" :key="item.id" :item="item" /></div>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { RouterLink, useRouter } from 'vue-router';
  import type { FeatureBoardItem, FeatureRequestCategory } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import { parseServerTime } from '@/utils/publicResourceTime';
  import CoBuildDoneRow from './CoBuildDoneRow.vue';
  import CoBuildEmpty from './CoBuildEmpty.vue';
  import CoBuildListTail from './CoBuildListTail.vue';
  import CoBuildSearch from './CoBuildSearch.vue';
  import { useFeatureVote } from './coBuildActions';
  import { groupByMonth, isOpenProgress, plainText, PROGRESS_STEPS, splitMonths, type MonthGroup } from './coBuildData';
  import { useCoBuildLists } from './useCoBuildLists';

  const CATEGORY_ICONS: Record<FeatureRequestCategory, string> = {
    bookmark: icon.resource.bookmark,
    note: icon.resource.note,
    cloud: icon.resource.cloud,
    tag: icon.resource.tag,
    ai: icon.organize.spark,
    experience: icon.drawingNote.select,
    other: icon.growth.organize,
  };

  const { t, locale } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const lists = useCoBuildLists();
  const { browsing, board, results } = lists;
  const { toggleVote } = useFeatureVote(lists.refreshBoard);

  const ready = computed(() => board.state.loaded);
  const searching = computed(() => Boolean(browsing.applied));
  const shown = computed(() => (searching.value ? results.state.items : board.state.items));
  const isEmpty = computed(() => ready.value && !board.state.items.length && !searching.value);
  const failure = computed(() => {
    if (results.state.failed) return { list: results.state, retry: lists.search };
    return board.state.failed ? { list: board.state, retry: board.retry } : null;
  });

  const openItems = computed(() => shown.value.filter((item) => isOpenProgress(item.progressStatus)));
  const releasedItems = computed(() => shown.value.filter((item) => item.progressStatus === 'released'));
  const declinedItems = computed(() => shown.value.filter((item) => item.progressStatus === 'declined'));
  const declinedLabel = computed(() =>
    t('coBuild.declinedItems', { count: declinedItems.value.length }, declinedItems.value.length),
  );
  const months = computed(() =>
    splitMonths(groupByMonth(releasedItems.value), searching.value ? Infinity : bookmark.isMobile ? 5 : 8),
  );
  const earlierCount = computed(() => months.value[1].reduce((sum, group) => sum + group.items.length, 0));

  const stageOf = (item: FeatureBoardItem) => PROGRESS_STEPS.indexOf(item.progressStatus) + 1;
  const authorLabel = (item: FeatureBoardItem) => t(item.viewerIsOwner ? 'coBuild.fromMe' : 'coBuild.fromUser');
  const monthLabel = (group: MonthGroup) =>
    new Intl.DateTimeFormat(locale.value, {
      ...(group.withYear ? { year: 'numeric' as const } : {}),
      month: 'short',
    }).format(parseServerTime(group.time));

  function toggleSearch() {
    browsing.finding = !browsing.finding;
    if (!browsing.finding) browsing.keyword = '';
  }
  function toggleEarlier(event: MouseEvent) {
    browsing.earlierOpen = !browsing.earlierOpen;
    if (browsing.earlierOpen) return;
    const button = event.currentTarget as HTMLElement;
    // 收起后内容变短，等过渡结束再把按钮留在视野里。
    window.setTimeout(() => button.scrollIntoView({ block: 'nearest' }), 220);
  }

  // 停止输入后再搜索；清空立即回到完整看板。
  watch(
    () => browsing.keyword,
    (keyword, _previous, onCleanup) => {
      const timer = window.setTimeout(() => void lists.search(), keyword.trim() ? 300 : 0);
      onCleanup(() => window.clearTimeout(timer));
    },
  );
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-loading {
    position: relative;
    min-height: var(--ui-layout-250, 250px);
  }
  .co-build-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-14, 14px);
    min-height: var(--ui-layout-34, 34px);

    h2 {
      margin: 0;
      font-size: var(--ui-font-17, 17px);
      font-weight: var(--scene-strong);
      line-height: 1.5;
    }
    h2 span {
      margin-left: var(--ui-space-6, 6px);
      color: var(--workspace-muted);
      font-size: var(--ui-font-15, 15px);
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }
    .text_btn {
      font-weight: var(--scene-strong);
    }
  }
  .co-build-search-field {
    width: var(--ui-layout-196, 196px);
  }

  .co-build-row {
    .co-build-row-hover(0 calc(0px - var(--ui-space-16, 16px)), 14px);
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0 var(--ui-space-16, 16px);
    padding: var(--ui-space-18, 18px) 0;
  }
  .co-build-heading + .co-build-row {
    margin-top: var(--ui-space-6, 6px);
  }
  .co-build-row + .co-build-row {
    border-top: 1px solid var(--workspace-divider);
  }
  .co-build-row__icon {
    .co-build-tint(13px);
    align-self: start;
    width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    color: var(--workspace-purple-text);

    &.is-note {
      color: var(--workspace-note-text);
    }
    &.is-cloud {
      color: var(--workspace-file-text);
    }
    &.is-tag {
      color: var(--workspace-tag-text);
    }
    &.is-ai {
      color: var(--info-color);
    }
    &.is-experience {
      color: var(--co-build-experience);
    }
    &.is-other {
      color: var(--workspace-muted);
    }
  }
  .co-build-row__body {
    min-width: 0;

    h3 {
      margin: 0;
      font-size: var(--ui-font-16, 16px);
      font-weight: var(--scene-strong);
      line-height: 1.5;
      overflow-wrap: anywhere;
    }
    h3 a {
      color: var(--workspace-text);
      font-weight: inherit;
      text-decoration: none;
    }
    // 标题链接铺满整行，投票按钮在它上面。
    h3 a::after {
      content: '';
      position: absolute;
      inset: 0 calc(0px - var(--ui-space-16, 16px));
      border-radius: 14px;
    }
    h3 a:focus-visible {
      outline: none;
    }
    h3 a:focus-visible::after {
      .co-build-focus-ring();
    }
    p {
      display: -webkit-box;
      margin: var(--ui-space-3, 3px) 0 0;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      color: var(--workspace-muted);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.65;
      overflow-wrap: anywhere;
    }
  }
  .co-build-row__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-4, 4px) var(--ui-space-14, 14px);
    margin-top: var(--ui-space-9, 9px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    line-height: var(--ui-layout-20, 20px);
  }
  .co-build-stage {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-3, 3px);
    color: var(--workspace-text);
    font-weight: var(--scene-strong);

    i {
      width: var(--ui-space-17, 17px);
      height: var(--ui-space-4, 4px);
      border-radius: 2px;
      background: var(--co-build-track);
    }
    i.is-on {
      background: var(--co-build-done);
    }
    i:last-of-type {
      margin-right: var(--ui-space-6, 6px);
    }
  }
  .co-build-chip {
    .co-build-chip();
  }
  .co-build-vote.b_btn {
    position: relative;
    flex-direction: column;
    gap: var(--ui-space-1, 1px);
    width: var(--ui-control-76, 76px);
    height: var(--ui-control-68, 68px);
    padding: 0;
    border-radius: 16px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    box-shadow: inset 0 0 0 1px transparent;
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    line-height: 1.4;
    transition:
      background-color 0.15s ease,
      box-shadow 0.15s ease;
  }
  .co-build-vote.b_btn[aria-pressed='true'] {
    background: var(--workspace-content);
    box-shadow: inset 0 0 0 1.5px var(--workspace-purple-text);
  }
  @media (hover: hover) and (pointer: fine) {
    .co-build-vote.b_btn:hover {
      box-shadow: inset 0 0 0 1.5px var(--workspace-purple-text);
    }
  }
  .co-build-vote__count {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-19, 19px);
    font-weight: 700;
    line-height: 1.35;
    font-variant-numeric: tabular-nums;
  }
  .co-build-hint {
    margin: var(--ui-space-14, 14px) 0 var(--ui-space-22, 22px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.7;
  }

  .co-build-released {
    margin-top: var(--ui-space-26, 26px);
    padding-top: var(--ui-space-24, 24px);
    border-top: 1px solid var(--workspace-divider);
  }
  .co-build-heading .text_btn.has-decoration {
    margin-right: calc(0px - var(--ui-space-4, 4px));
  }
  .co-build-month {
    display: grid;
    grid-template-columns: var(--ui-layout-60, 60px) minmax(0, 1fr);
    padding-top: var(--ui-space-4, 4px);

    > time {
      color: var(--workspace-muted);
      font-size: var(--ui-font-13, 13px);
      font-weight: var(--scene-strong);
      line-height: var(--ui-layout-42, 42px);
      white-space: nowrap;
    }
    &.is-continued {
      padding-top: 0;
    }
  }
  .co-build-fold {
    .co-build-fold();
  }
  .co-build-fold-button.b_btn {
    .co-build-fold-button();
    gap: var(--ui-space-5, 5px);
    height: var(--ui-control-34, 34px);
    font-size: var(--ui-font-13, 13px);
  }
  .co-build-earlier.b_btn {
    margin: var(--ui-space-8, 8px) 0 0 calc(var(--ui-layout-60, 60px) - var(--ui-space-4, 4px));
    font-weight: var(--scene-strong);
  }
  .co-build-declined {
    margin-top: var(--ui-space-16, 16px);
    padding-top: var(--ui-space-14, 14px);
    border-top: 1px solid var(--workspace-divider);
  }
  p.co-build-declined__title {
    margin: 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: var(--ui-layout-34, 34px);
  }
  .co-build-declined__title.b_btn {
    margin-left: calc(0px - var(--ui-space-4, 4px));
    font-weight: 400;
  }

  // 手机：图标让位给文字，投票块缩小，时间线的月份移到标题行。
  .co-build-board.is-mobile {
    .co-build-find.b_btn {
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
      margin: calc(0px - var(--ui-space-5, 5px)) calc(0px - var(--ui-space-10, 10px)) calc(0px - var(--ui-space-5, 5px))
        0;
      color: var(--workspace-muted);
    }
    .co-build-search-wide {
      margin: var(--ui-space-8, 8px) 0 var(--ui-space-4, 4px);
    }
    .co-build-row {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: start;
      gap: 0 var(--ui-space-14, 14px);
      padding: var(--ui-space-15, 15px) 0;
    }
    .co-build-row__body h3 {
      font-size: var(--ui-font-15, 15px);
    }
    .co-build-vote.b_btn {
      width: var(--ui-control-64, 64px);
      height: var(--ui-control-60, 60px);
      margin-top: var(--ui-space-2, 2px);
      border-radius: 15px;
    }
    .co-build-vote__count {
      gap: var(--ui-space-5, 5px);
      font-size: var(--ui-font-17, 17px);
    }
    .co-build-released {
      margin-top: var(--ui-space-8, 8px);
      padding-top: var(--ui-space-20, 20px);
    }
    .co-build-month {
      grid-template-columns: minmax(0, 1fr);
      padding-top: var(--ui-space-12, 12px);

      > time {
        line-height: 1.6;
      }
      > time:empty {
        display: none;
      }
      &.is-continued {
        padding-top: 0;
      }
    }
    .co-build-fold-button.b_btn {
      height: var(--ui-control-44, 44px);
    }
    .co-build-earlier.b_btn {
      margin: 0 0 0 calc(0px - var(--ui-space-4, 4px));
    }
    .co-build-declined {
      margin-top: var(--ui-space-4, 4px);
      padding-top: var(--ui-space-6, 6px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .co-build-fold,
    .co-build-vote.b_btn,
    .co-build-chevron {
      transition: none;
    }
  }
</style>
