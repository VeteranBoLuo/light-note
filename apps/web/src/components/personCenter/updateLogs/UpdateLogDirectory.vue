<template>
  <div class="update-directory" :class="{ 'is-mobile': mobile }">
    <div class="update-directory__search" role="search">
      <BInput
        ref="inputRef"
        v-model:value="text"
        inputmode="search"
        :height="mobile ? '44px' : '36px'"
        :placeholder="t('changelog.searchPlaceholder')"
        @enter="openFirstResult"
        @keydown="handleSearchKeydown"
        @compositionstart="composing = true"
        @compositionend="endComposition"
      >
        <template #prefix><SvgIcon :src="icon.navigation.search" size="16" aria-hidden="true" /></template>
        <template #suffix>
          <BButton
            v-if="text"
            type="ghost"
            icon-only
            class="update-directory__clear"
            :aria-label="t('changelog.clearSearch')"
            @click="clearSearch"
          >
            <SvgIcon :src="icon.common.close" size="14" aria-hidden="true" />
          </BButton>
        </template>
      </BInput>
    </div>

    <nav ref="listRef" v-auto-scrollbar class="update-directory__list" :aria-label="t('changelog.allVersions')">
      <template v-if="term">
        <p v-if="rows.length" class="update-directory__group is-first" role="status">
          {{ t('changelog.resultCount', { count: rows.length, keyword: term }) }}
        </p>
        <div v-else class="update-directory__empty" role="status">
          <strong>{{ t('changelog.noResult', { keyword: term }) }}</strong>
          <span>{{ t('changelog.noResultHint') }}</span>
          <BButton type="text" class="update-directory__reset" @click="clearSearch">
            {{ t('changelog.clearSearch') }}
          </BButton>
        </div>
      </template>
      <template v-else>
        <a
          v-for="draft in groups.drafts"
          :key="draft.id"
          class="update-directory__row"
          :href="draftHref(draft.id)"
          @click="follow($event, () => emit('edit', draft.id))"
        >
          <span class="update-directory__title">{{ keepMixedWords(updateLogTitle(draft)) }}</span>
          <span class="update-directory__meta">
            <b v-if="draft.productVersion">{{ draft.productVersion }}</b>
            <time :datetime="draft.publishDate">{{ shortDate(draft.publishDate) }}</time>
            <i class="is-draft">{{ t('changelog.status.draft') }}</i>
          </span>
        </a>
        <hr v-if="groups.drafts.length" class="update-directory__divider" />
      </template>

      <template v-for="row in rows" :key="row.item.id">
        <p v-if="row.group" class="update-directory__group">{{ row.group }}</p>
        <a
          class="update-directory__row"
          :class="{ 'is-selected': row.selected }"
          :href="hrefFor(row.key)"
          :aria-current="row.selected ? 'page' : undefined"
          @click="follow($event, () => emit('open', row.key))"
        >
          <span class="update-directory__title">
            <UpdateLogHitText :text="keepMixedWords(updateLogTitle(row.item))" :keyword="term" />
          </span>
          <span class="update-directory__meta">
            <b v-if="row.item.productVersion" class="log-version">
              <UpdateLogHitText :text="row.item.productVersion" :keyword="term" />
            </b>
            <time :datetime="row.item.publishDate">{{ shortDate(row.item.publishDate) }}</time>
            <i v-if="row.latest">{{ t('changelog.latest') }}</i>
          </span>
          <span v-if="row.text" class="update-directory__text">
            <UpdateLogHitText :text="row.text" :keyword="term" />
          </span>
        </a>
      </template>

      <a
        v-if="!term && groups.archive.length"
        class="update-directory__row"
        :class="{ 'is-selected': archiveSelected }"
        :href="hrefFor(UPDATE_LOG_ARCHIVE_KEY)"
        :aria-current="archiveSelected ? 'page' : undefined"
        @click="follow($event, () => emit('open', UPDATE_LOG_ARCHIVE_KEY))"
      >
        <span class="update-directory__title">{{ t('changelog.earlier') }}</span>
        <span class="update-directory__meta">{{ archiveRange }}</span>
      </a>
    </nav>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { scrollCenterIntoContainer, scrollNearestIntoContainer } from '@/utils/scrolling';
  import { restoreScrollTop } from '@/utils/scrollContainer';
  import {
    formatUpdateLogDate,
    formatUpdateLogMonth,
    keepMixedWords,
    searchUpdateLogs,
    tidyPunctuation,
    UPDATE_LOG_ARCHIVE_KEY,
    updateLogKey,
    updateLogTitle,
    type UpdateLogGroups,
  } from '@/utils/updateLogReading';
  import type { UpdateLogItem } from '@/api/updateLogApi';
  import UpdateLogHitText from './UpdateLogHitText.vue';

  const props = defineProps<{
    groups: UpdateLogGroups;
    /** 正在看的版本 id；看旧记录合并页时是被搜索命中的那条，没有则为空。 */
    currentId?: string;
    archiveSelected?: boolean;
    mobile?: boolean;
  }>();
  const emit = defineEmits<{ open: [key: string]; edit: [id: string] }>();
  const keyword = defineModel<string>('keyword', { default: '' });
  const { t, locale } = useI18n();
  const router = useRouter();
  const inputRef = ref<InstanceType<typeof BInput> | null>(null);
  const listRef = ref<HTMLElement | null>(null);

  // 拼音输入过程中的字母不参与搜索，避免一直闪“没有找到”。
  const text = ref(keyword.value);
  const composing = ref(false);
  const term = computed(() => keyword.value.trim());
  watch(text, (value) => {
    if (!composing.value) keyword.value = value;
  });
  function endComposition() {
    composing.value = false;
    keyword.value = text.value;
  }

  const published = computed(() => [...props.groups.entries, ...props.groups.archive]);

  interface DirectoryRow {
    key: string;
    item: UpdateLogItem;
    latest: boolean;
    selected: boolean;
    text: string;
    group: string;
  }
  const rows = computed<DirectoryRow[]>(() => {
    const { entries } = props.groups;
    const toRow = (item: UpdateLogItem, rowText: string, group = ''): DirectoryRow => ({
      key: updateLogKey(item, published.value),
      item,
      latest: item.id === entries[0]?.id,
      selected: item.id === props.currentId,
      text: rowText,
      group,
    });
    if (term.value) return searchUpdateLogs(published.value, term.value).map((hit) => toRow(hit.item, hit.snippet));
    // 版本号是后来才启用的：在第一条没有版本号的记录前说明一次。
    const firstUnversioned = entries.findIndex((item) => !item.productVersion);
    return entries.map((item, index) =>
      toRow(
        item,
        props.mobile && !index ? tidyPunctuation(item.summary) : '',
        index && index === firstUnversioned
          ? t('changelog.beforeVersion', { version: entries[index - 1].productVersion })
          : '',
      ),
    );
  });
  const archiveRange = computed(() => {
    const { archive } = props.groups;
    return t('changelog.earlierRange', {
      from: formatUpdateLogMonth(archive[archive.length - 1].publishDate, locale.value),
      to: formatUpdateLogMonth(archive[0].publishDate, locale.value),
      count: archive.length,
    });
  });

  const currentYear = String(new Date().getFullYear());
  const shortDate = (date: string) => formatUpdateLogDate(date, locale.value, !date.startsWith(currentYear));
  const hrefFor = (key: string) => router.resolve({ name: 'updateLogs', query: { v: key } }).href;
  const draftHref = (id: string) => router.resolve({ name: 'updateLogEdit', params: { id } }).href;

  /** 普通点击在页内切换；按住 ⌘/Ctrl 等组合键时交给浏览器，保留新标签打开。 */
  function follow(event: MouseEvent, action: () => void) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    action();
  }

  function openFirstResult() {
    if (term.value && rows.value.length) emit('open', rows.value[0].key);
  }
  function handleSearchKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.isComposing || !text.value) return;
    // 有关键词时 Esc 先清空搜索，不连带关闭外层抽屉。
    event.preventDefault();
    event.stopPropagation();
    clearSearch();
  }
  function clearSearch() {
    text.value = '';
    inputRef.value?.focus();
  }
  function revealSelected() {
    const list = listRef.value;
    const selected = list?.querySelector<HTMLElement>('.is-selected');
    if (!list || !selected) return;
    const row = selected.getBoundingClientRect();
    const view = list.getBoundingClientRect();
    // 完全在视野外（直接打开旧版本、清空搜索）时居中，露出前后几版；刚点的行只补齐被裁掉的部分。
    if (row.bottom <= view.top || row.top >= view.bottom) scrollCenterIntoContainer(list, selected);
    else scrollNearestIntoContainer(list, selected);
  }
  // 搜索列表和完整目录共用滚动容器。进入搜索前保存原位，所有清空方式走同一条恢复路径。
  let directoryTop = 0;
  watch(term, async (value, previous) => {
    const list = listRef.value;
    if (!list) return;
    if (!previous) directoryTop = list.scrollTop;
    await nextTick();
    if (value !== term.value) return;
    if (value) list.scrollTop = 0;
    else if (props.mobile) restoreScrollTop(list, directoryTop);
    else revealSelected();
  });
  // 手机列表没有选中项，由页面恢复返回前的滚动位置。
  onMounted(revealSelected);
  watch([() => props.currentId, () => props.archiveSelected], revealSelected, { flush: 'post' });

  defineExpose({ listRef });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .update-directory {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .update-directory__search {
    flex: none;
    margin: .ui-space(4px)[] .ui-space(14px)[] .ui-space(10px)[];
    color: var(--workspace-muted);
  }
  .update-directory__search :deep(.suffix-icon) {
    right: .ui-space(2px)[];
  }
  .update-directory__clear.b_btn {
    width: .ui-control(32px)[];
    min-width: .ui-control(32px)[];
    height: .ui-control(32px)[];
    padding: 0;
  }
  .update-directory__list {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: .ui-space(2px)[];
    min-height: 0;
    overflow-y: auto;
    padding: 0 .ui-space(12px)[] .ui-space(28px)[] 0;
  }
  .update-directory__list > * {
    flex: none;
  }
  .update-directory__row {
    display: block;
    padding: .ui-space(9px)[] .ui-space(14px)[];
    border-radius: 10px;
    color: var(--workspace-text);
    font-weight: 400;
    text-decoration: none;
    transition:
      background-color 160ms ease-out,
      color 160ms ease-out;
  }
  .update-directory__row:focus-visible {
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: -2px;
  }
  .update-directory__row.is-selected {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .update-directory__title {
    display: block;
    font-size: .ui-font(14px)[];
    font-weight: 500;
    line-height: .ui-layout(22px)[];
    // 按标点和空格换行，不把词语拆开；放不下的长词仍可断开。
    word-break: keep-all;
    overflow-wrap: anywhere;
  }
  .update-directory__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 .ui-space(8px)[];
    margin-top: .ui-space(2px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    line-height: .ui-layout(18px)[];
    font-variant-numeric: tabular-nums;
  }
  .update-directory__meta b {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .update-directory__meta i {
    padding: 0 .ui-space(7px)[];
    border-radius: 99px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-size: .ui-font(11px)[];
    font-style: normal;
    font-weight: 600;
    line-height: .ui-layout(16px)[];
  }
  .update-directory__meta i.is-draft {
    color: var(--workspace-text);
    background: var(--workspace-hover);
  }
  .update-directory__text {
    display: -webkit-box;
    margin-top: .ui-space(4px)[];
    overflow: hidden;
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
    line-height: .ui-layout(20px)[];
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
  .is-selected .update-directory__meta,
  .is-selected .update-directory__text {
    color: inherit;
  }
  .is-selected .update-directory__meta i {
    background: var(--workspace-content);
  }
  .is-selected :deep(mark) {
    background: var(--workspace-purple-text);
    color: var(--workspace-content);
  }
  @media (hover: hover) and (pointer: fine) {
    .update-directory__row:not(.is-selected):hover {
      background: var(--workspace-hover);
    }
    .update-directory__row:not(.is-selected):hover .update-directory__meta,
    .update-directory__row:not(.is-selected):hover .update-directory__text {
      color: var(--workspace-text);
    }
  }
  .update-directory__group {
    margin: .ui-space(8px)[] 0 0;
    padding: .ui-space(16px)[] .ui-space(14px)[] .ui-space(4px)[];
    border-top: 1px solid var(--workspace-divider);
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
  }
  .update-directory__group.is-first {
    margin: 0;
    padding-top: .ui-space(2px)[];
    padding-bottom: .ui-space(8px)[];
    border: 0;
  }
  .update-directory__divider {
    width: 100%;
    margin: .ui-space(8px)[] 0;
    border: 0;
    border-top: 1px solid var(--workspace-divider);
  }
  .update-directory__empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: .ui-space(4px)[];
    padding: .ui-space(24px)[] .ui-space(14px)[];
    color: var(--workspace-muted);
    line-height: 1.7;
    overflow-wrap: anywhere;
  }
  .update-directory__empty strong {
    color: var(--workspace-text);
  }
  .update-directory__reset.b_btn {
    margin-top: .ui-space(4px)[];
    padding: 0;
  }

  .update-directory.is-mobile {
    .update-directory__search {
      margin: .ui-space(4px)[] .ui-space(16px)[] .ui-space(8px)[];
    }
    .update-directory__search :deep(.b-input) {
      font-size: .ui-font(16px)[];
    }
    .update-directory__clear.b_btn {
      width: .ui-control(44px)[];
      height: .ui-control(44px)[];
    }
    .update-directory__list {
      gap: 0;
      padding: 0 .ui-space(16px)[] calc(.ui-space(28px)[] + env(safe-area-inset-bottom));
      overscroll-behavior-y: contain;
    }
    .update-directory__row {
      padding: .ui-space(13px)[] 0;
      border-top: 1px solid var(--workspace-divider);
      border-radius: 0;
    }
    .update-directory__row:first-child,
    .update-directory__group + .update-directory__row,
    .update-directory__divider + .update-directory__row {
      border-top: 0;
    }
    .update-directory__title {
      font-size: .ui-font(16px)[];
      font-weight: 600;
      line-height: .ui-layout(23px)[];
      word-break: normal;
      line-break: strict;
      text-wrap: balance;
    }
    .update-directory__text {
      margin-top: .ui-space(6px)[];
      font-size: .ui-font(14px)[];
      line-height: .ui-layout(22px)[];
    }
    .update-directory__group,
    .update-directory__empty {
      padding-inline: 0;
    }
    .update-directory__divider {
      margin: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .update-directory__row {
      transition: none;
    }
  }
</style>
