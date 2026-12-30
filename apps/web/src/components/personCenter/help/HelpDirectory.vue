<template>
  <div class="help-directory">
    <div class="help-directory__search" role="search">
      <HelpSearchField
        v-model="keyword"
        height="36px"
        :placeholder="t('help.searchShort')"
        :pending="search.pending"
        @submit="submit"
        @clear="nextTick(revealCurrent)"
      />
    </div>

    <BSelect
      v-if="!search.active"
      class="help-directory__topic"
      variant="compact"
      :value="group.id"
      :options="topicOptions"
      :dropdown-max-height="480"
      :aria-label="t('help.topic')"
      @change="switchTopic"
    >
      <template #prefix>
        <SvgIcon :class="toneOf(group.id)" :src="lookOf(group.id).icon" size="18" />
      </template>
      <template #selected-label>
        <strong>{{ group.name }}</strong>
        <small>{{ t('help.articleCount', { count: group.items.length }, group.items.length) }}</small>
      </template>
      <template #option-prefix="{ option }">
        <SvgIcon :class="toneOf(option.value)" :src="lookOf(option.value).icon" size="17" aria-hidden="true" />
        <small v-if="option.value !== group.id" class="help-directory__count">{{ countOf(option.value) }}</small>
      </template>
    </BSelect>

    <nav ref="listRef" v-auto-scrollbar class="help-directory__list" :aria-label="t('help.catalog')">
      <template v-if="search.active">
        <HelpSearchNotice class="help-directory__notice" :search="search" @retry="emit('retry')" />
        <template v-if="!search.failed">
          <p v-if="search.hits.length" class="help-directory__notice" role="status">
            {{ t('help.searchResults', { count: search.hits.length }, search.hits.length) }}
          </p>
          <a
            v-for="hit in search.hits"
            :key="hit.article.id"
            class="help-directory__row is-result"
            :class="{ 'is-selected': isCurrent(hit.article) }"
            :href="hrefFor(hit.article)"
            :aria-current="isCurrent(hit.article) ? 'page' : undefined"
            @click="followHelpLink($event, () => emit('open', hit.article, hit.heading))"
          >
            <HelpHitText :text="hit.article.title" :terms="search.terms" />
            <small>{{ hit.section }}</small>
            <p><HelpHitText :text="hit.excerpt" :terms="search.terms" /></p>
          </a>
        </template>
        <p v-if="!search.hint" class="help-directory__ask">
          <span v-if="search.hits.length && !search.failed">{{ t('help.notFoundHere') }}</span>
          <BButton type="text" data-drawer-keep-open aria-haspopup="dialog" @click="emit('ask')">
            {{ t('help.askAssistant') }}
          </BButton>
          <small>{{ t('help.askCost') }}</small>
        </p>
      </template>
      <template v-else>
        <a
          v-for="article in group.items"
          :key="article.id"
          class="help-directory__row"
          :class="{ 'is-selected': isCurrent(article) }"
          :href="hrefFor(article)"
          :aria-current="isCurrent(article) ? 'page' : undefined"
          @click="followHelpLink($event, () => emit('open', article))"
        >
          {{ article.title }}
        </a>
      </template>
    </nav>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { scrollCenterIntoContainer, scrollNearestIntoContainer } from '@/utils/scrolling';
  import HelpHitText from './HelpHitText.vue';
  import HelpSearchField from './HelpSearchField.vue';
  import HelpSearchNotice from './HelpSearchNotice.vue';
  import { helpTopicLook, type HelpArticle, type HelpSectionGroup } from './helpCatalog';
  import { followHelpLink } from './helpReading';
  import type { HelpSearchView } from './useHelpSearch';

  const props = defineProps<{
    groups: HelpSectionGroup[];
    /** 正在看的文章所在的主题。 */
    group: HelpSectionGroup;
    currentId: string;
    search: HelpSearchView;
    hrefFor: (article: HelpArticle) => string;
  }>();
  const emit = defineEmits<{
    open: [article: HelpArticle, heading?: string];
    topic: [group: HelpSectionGroup];
    ask: [];
    retry: [];
  }>();
  const keyword = defineModel<string>({ required: true });
  const { t } = useI18n();
  const listRef = ref<HTMLElement | null>(null);

  const topicOptions = computed(() => props.groups.map(({ id, name }) => ({ value: id, label: name })));
  const groupOf = (id: string) => props.groups.find((group) => group.id === id) || props.group;
  const lookOf = (id: string) => helpTopicLook(groupOf(id));
  const toneOf = (id: string) => `help-directory__icon is-${lookOf(id).tone || 'plain'}`;
  const countOf = (id: string) => groupOf(id).items.length;
  const isCurrent = (article: HelpArticle) => String(article.id) === props.currentId;

  function switchTopic(id: string) {
    emit('topic', groupOf(id));
  }
  /** 一条都没有时转去提问，和首页搜索一致。 */
  function submit() {
    const [first] = props.search.hits;
    if (props.search.failed) emit('retry');
    else if (first) emit('open', first.article, first.heading);
    else emit('ask');
  }

  function revealCurrent() {
    const list = listRef.value;
    const selected = list?.querySelector<HTMLElement>('.is-selected');
    if (!list || !selected) return;
    const row = selected.getBoundingClientRect();
    const view = list.getBoundingClientRect();
    // 完全在视野外（直接打开链接、清空搜索）时居中，露出前后几篇；刚点的行只补齐被裁掉的部分。
    if (row.bottom <= view.top || row.top >= view.bottom) scrollCenterIntoContainer(list, selected);
    else scrollNearestIntoContainer(list, selected);
  }
  onMounted(revealCurrent);
  watch(() => props.currentId, revealCurrent, { flush: 'post' });
  watch(
    () => props.search.foundTerm,
    (term) => {
      if (term && listRef.value) listRef.value.scrollTop = 0;
    },
    { flush: 'post' },
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-directory {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .help-directory__search {
    flex: none;
    margin: .ui-space(4px)[] .ui-space(14px)[] .ui-space(8px)[];
  }
  .help-directory__topic {
    flex: none;
    margin: 0 .ui-space(12px)[] .ui-space(4px)[] 0;
    --b-select-compact-padding: var(--ui-space-14, 14px) var(--ui-space-36, 36px);
  }
  .help-directory .help-directory__topic :deep(.select-trigger) {
    height: .ui-control(40px)[];
    border-radius: 10px;
    font-size: .ui-font(14px)[];
  }
  // 平时与文章行同底，悬停和展开时沿用选择框自己的底色。
  .help-directory__topic:not(.is-open) :deep(.select-trigger:not(:hover)) {
    background: transparent;
  }
  .help-directory__topic :deep(.select-text) {
    display: flex;
    align-items: baseline;
    gap: .ui-space(8px)[];
  }
  .help-directory__topic strong {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .help-directory__topic small {
    flex: none;
    margin-left: auto;
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    font-weight: 400;
  }
  .help-directory__icon {
    flex: none;
    color: var(--button-ghost-fg);
  }
  .help-directory__icon.is-purple {
    color: var(--workspace-purple-text);
  }
  .help-directory__icon.is-green {
    color: var(--workspace-note-text);
  }
  .help-directory__icon.is-orange {
    color: var(--workspace-file-text);
  }
  .help-directory__icon.is-blue {
    color: var(--chip-todo-fg);
  }
  // 篇数排在主题名称后面，与当前项的对勾同列。
  .help-directory__count {
    order: 1;
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
  }
  .help-directory__list {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: .ui-space(2px)[];
    min-height: 0;
    overflow-y: auto;
    padding: 0 .ui-space(12px)[] .ui-space(28px)[] 0;
  }
  .help-directory__list > * {
    flex: none;
  }
  .help-directory__row {
    padding: .ui-space(6px)[] .ui-space(14px)[];
    border-radius: 10px;
    color: var(--workspace-text);
    font-size: .ui-font(14px)[];
    font-weight: 400;
    line-height: .ui-layout(22px)[];
    text-decoration: none;
    overflow-wrap: anywhere;
    transition:
      background-color 160ms ease-out,
      color 160ms ease-out;
  }
  .help-directory__row:focus-visible {
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: -2px;
  }
  .help-directory__row.is-selected {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-weight: 600;
  }
  .help-directory__row.is-result {
    padding-block: .ui-space(9px)[];
    font-weight: 500;
  }
  .help-directory__row small {
    display: block;
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    font-weight: 400;
    line-height: .ui-layout(18px)[];
  }
  .help-directory__row p {
    display: -webkit-box;
    margin: .ui-space(3px)[] 0 0;
    overflow: hidden;
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
    font-weight: 400;
    line-height: .ui-layout(20px)[];
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
  .help-directory__row.is-selected small,
  .help-directory__row.is-selected p {
    color: inherit;
  }
  // 选中底色与命中底色相同，用内容底色保留命中词的辨识度。
  .help-directory__row.is-selected :deep(mark) {
    background: var(--workspace-content);
  }
  @media (hover: hover) and (pointer: fine) {
    .help-directory__row:not(.is-selected):hover {
      background: var(--workspace-hover);
    }
  }
  .help-directory__notice {
    margin: 0;
    padding: .ui-space(2px)[] .ui-space(14px)[] .ui-space(8px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
  }
  .help-directory__ask {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    margin: .ui-space(10px)[] .ui-space(14px)[] 0;
    padding-top: .ui-space(10px)[];
    border-top: 1px solid var(--workspace-divider);
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
  }
  .help-directory__ask .b_btn {
    padding: 0 .ui-space(8px)[];
    font-size: inherit;
  }
  .help-directory__ask .b_btn:first-child {
    padding-left: 0;
  }
  .help-directory__ask small {
    font-size: .ui-font(12px)[];
  }
  @media (prefers-reduced-motion: reduce) {
    .help-directory__row {
      transition: none;
    }
  }
</style>
