<template>
  <nav v-if="topic" class="help-mobile" :aria-label="topic.name">
    <a
      v-for="article in topic.items"
      :key="article.id"
      class="help-mobile__row is-article"
      :href="hrefFor(article)"
      @click="followHelpLink($event, () => emit('open', article))"
    >
      <span>{{ article.title }}</span>
    </a>
  </nav>

  <div v-else class="help-mobile is-home">
    <p class="help-mobile__hero">{{ t('help.heroTitle') }}</p>
    <div ref="searchRef" class="help-mobile__search" role="search">
      <HelpSearchField
        ref="fieldRef"
        v-model="keyword"
        height="46px"
        :placeholder="t('help.searchPlaceholder')"
        :pending="search.pending"
        @submit="fieldRef?.blur()"
      />
    </div>

    <template v-if="search.active">
      <HelpSearchNotice class="help-mobile__notice" :search="search" @retry="emit('retry')" />
      <nav v-if="!search.failed" :aria-label="t('help.searchResultsLabel')">
        <a
          v-for="hit in search.hits"
          :key="hit.article.id"
          class="help-mobile__row is-article"
          :href="hrefFor(hit.article)"
          @click="followHelpLink($event, () => emit('open', hit.article, hit.heading))"
        >
          <span>
            <HelpHitText :text="hit.article.title" :terms="search.terms" />
            <small>{{ hit.section }} · <HelpHitText :text="hit.excerpt" :terms="search.terms" /></small>
          </span>
        </a>
      </nav>
      <p v-if="!search.hint" class="help-mobile__foot">
        <span v-if="search.hits.length && !search.failed">{{ t('help.notFoundHere') }}</span>
        <BButton type="text" aria-haspopup="dialog" @click="emit('ask')">{{ t('help.askAssistant') }}</BButton>
        <small>{{ t('help.askCost') }}</small>
      </p>
    </template>

    <template v-else>
      <div v-if="quick" class="help-mobile__quick" role="group" :aria-label="t('help.quickQuestions')">
        <BButton v-for="question in HELP_QUICK_QUESTIONS" :key="question" type="text" @click="keyword = question">
          {{ question }}
        </BButton>
      </div>
      <slot />
      <nav v-if="groups.length" :aria-label="t('help.topic')">
        <a
          v-for="(group, index) in groups"
          :key="group.id"
          class="help-mobile__row"
          :class="{ 'is-lead': groups.length > 2 && index < 2 }"
          :href="topicHref(group)"
          @click="followHelpLink($event, () => emit('topic', group))"
        >
          <HelpTopicIcon :group="group" />
          <span>{{ group.name }}</span>
          <small>{{ t('help.articleCount', { count: group.items.length }, group.items.length) }}</small>
          <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
        </a>
      </nav>
      <slot name="guides" />
      <p v-if="groups.length" class="help-mobile__foot">
        {{ t('help.notFound') }}
        <BButton type="text" @click="emit('feedback')">{{ t('help.reportProblem') }}</BButton>
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { findScrollContainer } from '@/utils/scrollContainer';
  import HelpHitText from './HelpHitText.vue';
  import HelpSearchField from './HelpSearchField.vue';
  import HelpSearchNotice from './HelpSearchNotice.vue';
  import HelpTopicIcon from './HelpTopicIcon.vue';
  import { HELP_QUICK_QUESTIONS, type HelpArticle, type HelpSectionGroup } from './helpCatalog';
  import { followHelpLink } from './helpReading';
  import type { HelpSearchView } from './useHelpSearch';

  const props = defineProps<{
    groups: HelpSectionGroup[];
    /** 正在看的主题；为空时显示帮助首页。 */
    topic?: HelpSectionGroup;
    /** 有正式文章时才列常见问题。 */
    quick: boolean;
    search: HelpSearchView;
    hrefFor: (article: HelpArticle) => string;
    topicHref: (group: HelpSectionGroup) => string;
  }>();
  const emit = defineEmits<{
    open: [article: HelpArticle, heading?: string];
    topic: [group: HelpSectionGroup];
    ask: [];
    retry: [];
    feedback: [];
  }>();
  const keyword = defineModel<string>({ required: true });
  const { t } = useI18n();
  const fieldRef = ref<InstanceType<typeof HelpSearchField> | null>(null);
  const searchRef = ref<HTMLElement | null>(null);

  // 换了关键词从第一条看起；搜索框保持吸顶，不把上面的插画条拉回来。
  watch(
    () => props.search.foundTerm,
    () => {
      const hero = searchRef.value?.previousElementSibling;
      if (!searchRef.value || !(hero instanceof HTMLElement)) return;
      const container = findScrollContainer(searchRef.value);
      container.scrollTop = Math.min(container.scrollTop, hero.offsetHeight);
    },
    { flush: 'post' },
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-mobile {
    --help-lead: var(--workspace-canvas);
    padding-bottom: calc(var(--ui-space-32, 32px) + env(safe-area-inset-bottom));
    color: var(--workspace-text);
  }
  // 搜索框的吸顶衬底：先被插画条盖住，插画条滚走后挡住搜索框圆角外露出的内容。
  .help-mobile.is-home::before {
    content: '';
    position: sticky;
    z-index: 1;
    top: 0;
    display: block;
    height: .ui-control(50px)[];
    margin: 0 calc(-1 * var(--ui-space-16, 16px)) calc(-1 * var(--ui-control-50, 50px));
    background: var(--workspace-open-canvas);
  }
  .help-mobile__hero {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    height: .ui-layout(92px)[];
    margin: 0;
    padding: 0 .ui-space(18px)[] .ui-space(14px)[];
    box-sizing: border-box;
    overflow: hidden;
    border-radius: 16px 16px 0 0;
    background: linear-gradient(104deg, #e9e6ff 0%, #f2f0ff 46%, #fbf6f0 100%);
    font-size: .ui-font(18px)[];
    font-weight: 700;
  }
  .help-mobile__hero::after {
    content: '';
    position: absolute;
    right: .ui-space(8px)[];
    bottom: .ui-space(8px)[];
    // 窄屏先缩小插画，不压住标题。
    width: min(var(--ui-layout-176, 176px), calc(100% - var(--ui-layout-180, 180px)));
    aspect-ratio: 960 / 384;
    background: url('@/assets/workshop/book.webp') center / contain no-repeat;
    mix-blend-mode: multiply;
  }
  // 深色下页面与 canvas 同色，重点入口改用高一层的内容底色。
  html[data-theme='night'] .help-mobile {
    --help-lead: var(--workspace-content);
  }
  html[data-theme='night'] .help-mobile__hero {
    background: linear-gradient(104deg, #37334f 0%, #31313f 52%, #35322f 100%);
  }
  html[data-theme='night'] .help-mobile__hero::after {
    background-image: url('@/assets/workshop/book-night.webp');
    mix-blend-mode: normal;
  }
  // 搜索框压住插画条下沿，滚动后吸顶。
  .help-mobile__search {
    position: sticky;
    z-index: 3;
    top: 0;
    margin-top: calc(-1 * var(--ui-space-18, 18px));
    padding-bottom: .ui-space(4px)[];
  }
  .help-mobile__search :deep(.b-input) {
    padding-left: .ui-space(40px)[] !important;
    border-radius: 12px;
    font-size: .ui-font(16px)[];
  }
  .help-mobile__search :deep(.prefix-icon) {
    left: .ui-space(14px)[];
  }
  .help-mobile__search :deep(.help-field__clear) {
    width: .ui-control(42px)[];
    height: .ui-control(42px)[];
  }
  .help-mobile__quick {
    display: flex;
    gap: min(4.5%, var(--ui-space-16, 16px));
    overflow-x: auto;
    scrollbar-width: none;
  }
  .help-mobile__quick::-webkit-scrollbar {
    display: none;
  }
  .help-mobile__quick .b_btn {
    flex: none;
    height: .ui-control(44px)[];
    padding: 0;
    font-size: .ui-font(13px)[];
  }

  // 前两个主题并排放大，其余逐行排列。
  nav {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: .ui-space(10px)[];
  }
  .help-mobile__row {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: .ui-space(12px)[];
    min-height: .ui-control(54px)[];
    border-top: 1px solid var(--workspace-divider);
    box-sizing: border-box;
    color: inherit;
    font-size: .ui-font(16px)[];
    font-weight: 400;
    text-decoration: none;
  }
  .help-mobile__row:first-child,
  .is-lead + .help-mobile__row:not(.is-lead) {
    border-top: 0;
  }
  .help-mobile__row > span:not([aria-hidden]) {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .help-mobile__row > small {
    flex: none;
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
  }
  .help-mobile__row > :last-child:not(span) {
    flex: none;
    color: var(--workspace-muted);
  }
  .help-mobile__row:active {
    background: var(--workspace-hover);
  }
  .help-mobile__row:focus-visible {
    border-radius: 10px;
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: -2px;
  }
  .help-mobile__row.is-lead {
    display: grid;
    grid-column: auto;
    grid-template-columns: auto minmax(0, 1fr);
    align-content: center;
    gap: 0 .ui-space(10px)[];
    min-height: .ui-control(60px)[];
    margin: .ui-space(2px)[] 0 .ui-space(8px)[];
    padding: .ui-space(8px)[] .ui-space(12px)[];
    border: 0;
    border-radius: 14px;
    background: var(--help-lead);
    font-size: .ui-font(15px)[];
    font-weight: 700;
    line-height: .ui-layout(21px)[];
  }
  .is-lead > :first-child {
    grid-row: span 2;
  }
  .is-lead > small {
    font-size: .ui-font(12px)[];
    font-weight: 400;
    line-height: .ui-layout(17px)[];
  }
  .is-lead > :last-child {
    display: none;
  }
  .help-mobile__row.is-article {
    padding: .ui-space(13px)[] 0;
    line-height: .ui-layout(23px)[];
  }
  .is-article small {
    display: -webkit-box;
    margin-top: .ui-space(3px)[];
    overflow: hidden;
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
    line-height: .ui-layout(20px)[];
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
  .help-mobile__notice {
    padding: .ui-space(14px)[] 0;
  }
  .help-mobile__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    margin: .ui-space(12px)[] 0 0;
    color: var(--workspace-muted);
  }
  .help-mobile__foot small {
    font-size: .ui-font(12px)[];
  }
  .help-mobile__foot .b_btn:first-child {
    padding-left: 0;
  }
  .help-mobile__foot .b_btn {
    height: .ui-control(44px)[];
    padding: 0 .ui-space(8px)[];
  }
</style>
