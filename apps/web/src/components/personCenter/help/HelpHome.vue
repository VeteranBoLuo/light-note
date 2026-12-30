<template>
  <main ref="scrollRef" v-auto-scrollbar class="help-home" :class="{ 'is-tablet': tablet }">
    <header class="help-home__hero">
      <span class="help-home__art" aria-hidden="true"></span>
      <h1>{{ t('help.title') }}</h1>
      <HelpSearchBox
        ref="searchRef"
        v-model="keyword"
        class="help-home__search"
        :search="search"
        :href-for="hrefFor"
        @open="(hit) => emit('open', hit.article, hit.heading)"
        @ask="emit('ask')"
        @retry="emit('retry')"
      />
      <p v-if="quick" class="help-home__quick">
        <span>{{ t('help.quickQuestions') }}</span>
        <BButton v-for="question in HELP_QUICK_QUESTIONS" :key="question" type="text" @click="pick(question)">
          {{ question }}
        </BButton>
      </p>
    </header>

    <slot />
    <template v-if="blocks.length">
      <div class="help-home__topics">
        <section v-for="block in blocks" :key="block.name" class="help-topic" :class="block.classes">
          <a
            v-if="block.group"
            class="help-topic__head"
            :href="hrefFor(block.group.items[0])"
            @click="followHelpLink($event, () => emit('topic', block.group!))"
          >
            <HelpTopicIcon :group="block.group" />
            <h2>{{ block.name }}</h2>
            <small>
              {{ t('help.articleCount', { count: block.group.items.length }, block.group.items.length) }}
              <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
            </small>
          </a>
          <h2 v-else>{{ block.name }}</h2>
          <ul v-if="block.group">
            <li v-for="{ article, label } in block.articles" :key="article.id">
              <a
                :href="hrefFor(article)"
                :title="article.title"
                @click="followHelpLink($event, () => emit('open', article))"
                >{{ label }}</a
              >
            </li>
          </ul>
          <slot v-else name="guides" />
        </section>
      </div>
      <p class="help-home__after">
        {{ t('help.notFound') }}
        <BButton type="text" @click="emit('feedback')">{{ t('help.reportProblem') }}</BButton>
      </p>
    </template>
  </main>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import HelpSearchBox from './HelpSearchBox.vue';
  import HelpTopicIcon from './HelpTopicIcon.vue';
  import { HELP_QUICK_QUESTIONS, homeArticles, type HelpArticle, type HelpSectionGroup } from './helpCatalog';
  import { followHelpLink } from './helpReading';
  import type { HelpSearchView } from './useHelpSearch';

  const props = defineProps<{
    groups: HelpSectionGroup[];
    guideName: string;
    /** AI 指南还在核实或核实失败：先占住它的位置，说明由外层给出，避免核实完成后整页跳动。 */
    guidePending: boolean;
    /** 有正式文章时才列常见问题。 */
    quick: boolean;
    tablet: boolean;
    search: HelpSearchView;
    hrefFor: (article: HelpArticle) => string;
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
  const scrollRef = ref<HTMLElement | null>(null);
  const searchRef = ref<InstanceType<typeof HelpSearchBox> | null>(null);
  useDensityScrollAnchor(scrollRef);

  interface TopicBlock {
    name: string;
    group?: HelpSectionGroup;
    articles: ReturnType<typeof homeArticles>;
    classes: Record<string, boolean>;
  }
  /** 第一个正式栏目与 AI 指南并排放大，其余主题各列几篇，数量让两侧高度接近、末行不留空格。 */
  const blocks = computed<TopicBlock[]>(() => {
    const guides = props.groups.find((group) => group.name === props.guideName);
    const [first, ...rest] = props.groups.filter((group) => group !== guides);
    const paired = Boolean(first && (guides || props.guidePending));
    const lead = (name: string, group: HelpSectionGroup | undefined, columns: number, count: number): TopicBlock => ({
      name,
      group,
      articles: group ? homeArticles(group, count) : [],
      classes: { 'is-lead': true, 'is-wide': !paired, 'has-three': columns === 3 },
    });
    const wideCount = props.tablet ? 10 : 9;
    const list: TopicBlock[] = [];
    if (first) list.push(lead(first.name, first, paired ? 2 : 3, paired && !props.tablet ? 6 : wideCount));
    if (guides || (first && props.guidePending)) list.push(lead(props.guideName, guides, 3, Infinity));
    return [
      ...list,
      ...rest.map((group) => ({ name: group.name, group, articles: homeArticles(group, 4), classes: {} })),
    ];
  });

  /** 常见问题只是代填搜索词，仍由用户从结果里选。 */
  function pick(question: string) {
    keyword.value = question;
    searchRef.value?.focus();
  }

  defineExpose({ scrollRef });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-home {
    /* ui-density-fixed: 与阅读页同一套框架，内容总宽 1216px */
    --help-gutter: max(var(--ui-space-48, 48px), calc((100% - 1216px) / 2));
    --help-hero: linear-gradient(104deg, #e9e6ff 0%, #f2f0ff 46%, #fbf6f0 100%);
    --help-hero-line: rgba(81, 70, 217, 0.16);
    --help-lead: var(--workspace-canvas);
    height: 100%;
    overflow-y: auto;
    padding: .ui-space(8px)[] var(--help-gutter) .ui-space(64px)[];
    box-sizing: border-box;
  }
  html[data-theme='night'] .help-home {
    --help-hero: linear-gradient(104deg, #37334f 0%, #31313f 52%, #35322f 100%);
    --help-hero-line: rgba(170, 166, 255, 0.22);
    // 深色下页面与 canvas 同色，并排的两块改用高一层的内容底色。
    --help-lead: var(--workspace-content);
  }
  .help-home__hero {
    position: relative;
    // 搜索下拉要盖在下面的主题上。
    z-index: 3;
    min-height: .ui-layout(210px)[];
    padding: .ui-space(36px)[] .ui-space(40px)[] .ui-space(26px)[];
    box-sizing: border-box;
    border-radius: 20px;
    background: var(--help-hero);
  }
  .help-home__hero h1 {
    margin: 0;
    font-size: .ui-font(30px)[];
    font-weight: 700;
    line-height: .ui-layout(40px)[];
  }
  .help-home__art {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
  }
  .help-home__art::after {
    content: '';
    position: absolute;
    right: .ui-space(26px)[];
    bottom: .ui-space(6px)[];
    /* ui-density-fixed: 插画按原图比例展示，不随界面密度缩放 */
    width: 478px;
    aspect-ratio: 960 / 384;
    background: url('@/assets/workshop/book.webp') center / contain no-repeat;
    mix-blend-mode: multiply;
    // 原图带浅色底，四边渐隐后与头图底色接上。
    --help-art-mask:
      linear-gradient(90deg, transparent, #000 9%, #000 92%, transparent),
      linear-gradient(transparent, #000 12%, #000 90%, transparent);
    -webkit-mask-image: var(--help-art-mask);
    -webkit-mask-composite: source-in;
    mask-image: var(--help-art-mask);
    mask-composite: intersect;
  }
  html[data-theme='night'] .help-home__art::after {
    background-image: url('@/assets/workshop/book-night.webp');
    mix-blend-mode: normal;
    opacity: 0.92;
  }
  .help-home__search {
    width: min(var(--ui-layout-600, 600px), 100%);
    margin-top: .ui-space(18px)[];
  }
  .help-home__search :deep(.b-input:not(:focus)) {
    border-color: var(--help-hero-line);
    box-shadow: 0 14px 30px -24px rgba(56, 46, 160, 0.55);
  }
  .help-home__quick {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 .ui-space(18px)[];
    margin: .ui-space(8px)[] 0 0;
    padding-left: .ui-space(2px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
  }
  .help-home__quick .b_btn {
    height: .ui-control(28px)[];
    padding: 0;
    font-size: inherit;
    line-height: .ui-control(28px)[];
  }

  .help-home__topics {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: .ui-space(28px)[];
    margin-top: .ui-space(20px)[];
  }
  .help-topic {
    min-width: 0;
  }
  .help-topic.is-lead {
    grid-column: span 2;
    padding: .ui-space(18px)[] .ui-space(20px)[] .ui-space(14px)[];
    border-radius: 16px;
    background: var(--help-lead);
  }
  .help-topic.is-wide {
    grid-column: 1 / -1;
  }
  .help-topic h2 {
    margin: 0;
    font-size: .ui-font(16px)[];
    font-weight: 700;
    line-height: .ui-layout(32px)[];
  }
  .help-topic__head {
    display: flex;
    align-items: center;
    gap: .ui-space(12px)[];
    border-radius: 10px;
    color: inherit;
    font-weight: 400;
    text-decoration: none;
  }
  .help-topic__head h2 {
    min-width: 0;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .help-topic__head h2,
  .help-topic__head small {
    transition: color 160ms ease-out;
  }
  .help-topic__head small {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: .ui-space(2px)[];
    margin-left: auto;
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
  }
  .help-topic ul {
    display: grid;
    margin: .ui-space(8px)[] 0 0;
    padding: 0;
    list-style: none;
  }
  .help-topic.is-lead ul {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: .ui-space(12px)[];
  }
  .help-topic.has-three ul {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .help-topic li {
    min-width: 0;
  }
  .help-topic li a {
    display: block;
    height: .ui-control(34px)[];
    // 悬停底色向外扩，文字仍与主题图标左边缘对齐。
    margin: 0 calc(-1 * var(--ui-space-10, 10px));
    padding: 0 .ui-space(10px)[];
    overflow: hidden;
    border-radius: 8px;
    color: inherit;
    font-weight: 400;
    line-height: .ui-control(34px)[];
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition:
      background-color 160ms ease-out,
      color 160ms ease-out;
  }
  .help-topic a:focus-visible {
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .help-topic__head:hover h2,
    .help-topic__head:hover small {
      color: var(--workspace-purple-text);
    }
    .help-topic li a:hover {
      color: var(--workspace-purple-text);
      background: var(--surface-card-hover-bg);
    }
  }
  .help-home__after {
    display: flex;
    align-items: center;
    margin: .ui-space(24px)[] 0 0;
    color: var(--workspace-muted);
  }
  .help-home__after .b_btn {
    padding: 0 .ui-space(8px)[];
  }

  .help-home.is-tablet {
    --help-gutter: var(--ui-space-32, 32px);

    .help-home__search {
      width: min(var(--ui-layout-560, 560px), 100%);
    }
    .help-home__art::after {
      right: .ui-space(12px)[];
      /* ui-density-fixed: 给搜索框让出 620px，剩余宽度放插画 */
      width: min(420px, calc(100% - 620px));
    }
    .help-home__topics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .help-topic.is-lead:not(.is-wide) {
      grid-column: auto;
    }
    .help-topic.is-lead ul {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  // 竖屏平板放不下插画，搜索框铺满。
  @media (max-width: 959px) {
    .help-home__art {
      display: none;
    }
    .help-home.is-tablet .help-home__search {
      width: 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .help-topic__head h2,
    .help-topic__head small,
    .help-topic li a {
      transition: none;
    }
  }
</style>
