<template>
  <article ref="rootRef" class="help-article" :class="{ 'is-mobile': mobile }">
    <component :is="mobile ? 'h2' : 'h1'" class="help-article__title">{{ article.title }}</component>
    <p v-if="guide" class="help-article__summary">{{ guide.purpose }}</p>

    <nav v-if="content.sections.length" class="help-article__sections" :aria-label="t('help.outline')">
      <span>{{ t('help.outline') }}</span>
      <BButton v-for="(section, index) in content.sections" :key="index" type="text" @click="scrollToSection(index)">
        {{ section }}
      </BButton>
    </nav>

    <GuideArticleView v-if="guide" class="help-article__body" :guide="guide" @ask="emit('ask')" />
    <div v-else ref="bodyRef" class="help-article__body" @click="previewImage" v-html="content.html"></div>

    <p class="help-article__after">
      {{ t('help.notSolved') }}
      <BButton type="text" @click="emit('feedback')">{{ t('help.reportProblem') }}</BButton>
    </p>
    <nav v-if="previous || next" class="help-article__siblings" :aria-label="t('help.siblings')">
      <a v-if="previous" :href="hrefFor(previous)" @click="followHelpLink($event, () => emit('open', previous!))">
        <SvgIcon :src="icon.arrow_left" size="16" aria-hidden="true" />
        <span
          ><small>{{ t('help.previousArticle') }}</small
          >{{ previous.title }}</span
        >
      </a>
      <a v-if="next" class="is-next" :href="hrefFor(next)" @click="followHelpLink($event, () => emit('open', next!))">
        <span
          ><small>{{ t('help.nextArticle') }}</small
          >{{ next.title }}</span
        >
        <SvgIcon :src="icon.arrow_right" size="16" aria-hidden="true" />
      </a>
    </nav>
  </article>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import { findScrollContainer } from '@/utils/scrollContainer';
  import { scrollIntoContainer } from '@/utils/scrolling';
  import GuideArticleView from './GuideArticle.vue';
  import type { GuideArticle } from './guideArticles';
  import type { HelpArticle } from './helpCatalog';
  import { followHelpLink, prepareHelpHtml } from './helpReading';

  const props = defineProps<{
    article: HelpArticle;
    guide?: GuideArticle;
    /** 从搜索结果进入时命中的小节，打开后直接定位。 */
    heading?: string;
    previous?: HelpArticle;
    next?: HelpArticle;
    mobile?: boolean;
    hrefFor: (article: HelpArticle) => string;
  }>();
  const emit = defineEmits<{ open: [article: HelpArticle]; ask: []; feedback: [] }>();
  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const rootRef = ref<HTMLElement | null>(null);
  const bodyRef = ref<HTMLElement | null>(null);
  const SECTION_OFFSET = 16;

  const content = computed(() => (props.guide ? { html: '', sections: [] } : prepareHelpHtml(props.article.content)));

  function scrollTo(target: HTMLElement, behavior: ScrollBehavior) {
    scrollIntoContainer(findScrollContainer(target), target, SECTION_OFFSET, behavior);
  }
  function scrollToSection(index: number) {
    const target = bodyRef.value?.querySelector<HTMLElement>(`[data-section="${index}"]`);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (target) scrollTo(target, reduced ? 'auto' : 'smooth');
  }

  /** 打开后的落点：命中的小节，否则从头看起。命中的就是开头时不滚动，标题要看得见。 */
  function reveal(heading = props.heading) {
    const body = bodyRef.value;
    const target =
      heading &&
      Array.from(body?.querySelectorAll<HTMLElement>('h2, h3, h4') || []).find(
        (element) => element.textContent?.trim() === heading,
      );
    if (!target || target === body?.firstElementChild) {
      if (rootRef.value) findScrollContainer(rootRef.value).scrollTop = 0;
      return;
    }
    scrollTo(target, 'auto');
    target.classList.remove('is-found');
    void target.offsetWidth;
    target.classList.add('is-found');
  }
  onMounted(() => reveal());

  function previewImage(event: MouseEvent) {
    const { target } = event;
    if (target instanceof HTMLImageElement && !target.closest('a')) bookmark.refreshViewer(target.src, {});
  }

  defineExpose({ reveal });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-article {
    /* ui-density-fixed: 正文行宽，约 48 个汉字 */
    max-width: 744px;
    padding-bottom: .ui-space(64px)[];
    color: var(--workspace-text);
    animation: help-article-in 160ms ease-out;
  }
  @keyframes help-article-in {
    from {
      opacity: 0.25;
    }
  }
  .help-article__title {
    margin: 0;
    padding-top: .ui-space(4px)[];
    font-size: .ui-font(26px)[];
    font-weight: 700;
    line-height: 1.38;
    overflow-wrap: anywhere;
  }
  .help-article__summary {
    margin: .ui-space(10px)[] 0 0;
    color: var(--workspace-muted);
    font-size: .ui-font(15px)[];
    line-height: 1.75;
  }
  .help-article__sections {
    display: flex;
    flex-wrap: wrap;
    gap: 0 .ui-space(22px)[];
    margin-top: .ui-space(18px)[];
    padding-top: .ui-space(14px)[];
    border-top: 1px solid var(--workspace-divider);
  }
  .help-article__sections > span {
    width: 100%;
    margin-bottom: .ui-space(4px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    line-height: .ui-layout(18px)[];
  }
  .help-article__sections .b_btn {
    max-width: 100%;
    height: auto;
    min-height: .ui-control(30px)[];
    padding: 0;
    border-radius: 4px;
    font-weight: 400;
    line-height: 1.5;
    text-align: left;
    white-space: normal;
  }

  .help-article__body {
    margin-top: .ui-space(18px)[];
    padding-top: .ui-space(22px)[];
    border-top: 1px solid var(--workspace-divider);
    font-size: .ui-font(15px)[];
    line-height: 1.8;
    overflow-wrap: anywhere;

    > :deep(:first-child) {
      margin-top: 0 !important;
    }
    :deep(h2),
    :deep(h3),
    :deep(h4) {
      margin: .ui-space(32px)[] 0 .ui-space(10px)[];
      border-radius: 6px;
      font-size: .ui-font(18px)[];
      font-weight: 700;
      line-height: 1.4;
    }
    :deep(h3),
    :deep(h4) {
      margin-top: .ui-space(24px)[];
      font-size: .ui-font(16px)[];
    }
    :deep(.is-found) {
      animation: help-found 1.6s ease-out;
    }
    :deep(p),
    :deep(blockquote) {
      margin: .ui-space(8px)[] 0;
    }
    :deep(ul),
    :deep(ol) {
      margin: .ui-space(8px)[] 0;
      padding-left: .ui-space(24px)[];
    }
    :deep(li) {
      margin: .ui-space(8px)[] 0;
      padding-left: .ui-space(2px)[];
    }
    :deep(li > p) {
      margin: 0;
    }
    :deep(li::marker) {
      color: var(--workspace-muted);
    }
    :deep(blockquote) {
      padding-left: .ui-space(14px)[];
      border-left: 3px solid var(--workspace-border);
      color: var(--workspace-muted);
    }
    :deep(a) {
      color: var(--workspace-purple-text);
    }
    :deep(hr) {
      margin: .ui-space(28px)[] 0;
      border: 0;
      border-top: 1px solid var(--workspace-divider);
    }
    :deep(img) {
      display: block;
      max-width: 100%;
      height: auto;
      margin: .ui-space(16px)[] auto;
      border-radius: 12px;
      cursor: zoom-in;
    }
    :deep(pre) {
      max-width: 100%;
      overflow-x: auto;
      padding: .ui-space(14px)[];
      border-radius: 10px;
      background: var(--workspace-hover);
    }
    :deep(code) {
      font-family: ui-monospace, Menlo, 'JetBrains Mono', 'SFMono-Regular', Consolas, monospace;
      /* ui-density-fixed: 行内代码随所在文字缩放 */
      font-size: 0.92em;
    }
    :deep(:not(pre) > code) {
      /* ui-density-fixed: 行内代码的底色外扩，不随密度变化 */
      padding: 1px 5px;
      border-radius: 5px;
      background: var(--workspace-hover);
    }
    :deep(table) {
      display: block;
      max-width: 100%;
      overflow-x: auto;
      border-collapse: collapse;
      font-size: .ui-font(14px)[];
    }
    :deep(th),
    :deep(td) {
      padding: .ui-space(8px)[] .ui-space(12px)[];
      border: 1px solid var(--workspace-border);
      text-align: left;
    }
    // 从别处粘贴来的正文写死了黑字，深色下看不见。
    :deep([style*='color: #000000']) {
      color: inherit !important;
    }
  }
  @keyframes help-found {
    0%,
    40% {
      background: var(--workspace-purple-selected);
      box-shadow: 0 0 0 6px var(--workspace-purple-selected);
    }
  }

  .help-article__after {
    display: flex;
    align-items: center;
    margin: .ui-space(36px)[] 0 0;
    color: var(--workspace-muted);
    font-size: .ui-font(14px)[];
  }
  .help-article__after .b_btn {
    padding: 0 .ui-space(8px)[];
  }
  .help-article__siblings {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: .ui-space(12px)[];
    margin-top: .ui-space(14px)[];
    padding-top: .ui-space(12px)[];
    border-top: 1px solid var(--workspace-divider);
  }
  .help-article__siblings a {
    display: grid;
    grid-template-columns: .ui-layout(18px)[] minmax(0, 1fr);
    align-items: center;
    gap: .ui-space(8px)[];
    // 外扩一个内边距，悬停底色外溢后文字仍与正文左右对齐。
    margin-left: calc(-1 * var(--ui-space-14, 14px));
    padding: .ui-space(12px)[] .ui-space(14px)[];
    border-radius: 10px;
    color: var(--workspace-muted);
    text-decoration: none;
    transition: background-color 160ms ease-out;
  }
  .help-article__siblings a:focus-visible {
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: -2px;
  }
  .help-article__siblings .is-next {
    grid-column: 2;
    grid-template-columns: minmax(0, 1fr) .ui-layout(18px)[];
    margin-right: calc(-1 * var(--ui-space-14, 14px));
    margin-left: 0;
    text-align: right;
  }
  .help-article__siblings span {
    color: var(--workspace-text);
    font-size: .ui-font(14px)[];
    font-weight: 700;
    line-height: .ui-layout(21px)[];
    overflow-wrap: anywhere;
  }
  .help-article__siblings small {
    display: block;
    margin-bottom: .ui-space(2px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    font-weight: 400;
  }
  @media (hover: hover) and (pointer: fine) {
    .help-article__siblings a:hover {
      background: var(--workspace-hover);
    }
  }

  .help-article.is-mobile {
    padding-bottom: calc(var(--ui-space-48, 48px) + env(safe-area-inset-bottom));

    .help-article__title {
      padding-top: .ui-space(2px)[];
      font-size: .ui-font(22px)[];
      line-height: 1.4;
    }
    .help-article__body {
      font-size: .ui-font(16px)[];
    }
    .help-article__sections .b_btn {
      min-height: .ui-control(44px)[];
      font-size: .ui-font(15px)[];
    }
    .help-article__body :deep(.primary_btn) {
      height: .ui-control(44px)[];
      padding: 0 .ui-space(20px)[];
      border-radius: 10px;
    }
    .help-article__after .b_btn {
      height: .ui-control(44px)[];
    }
    .help-article__siblings {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
    .help-article__siblings .is-next {
      grid-column: 1;
      margin-left: calc(-1 * var(--ui-space-14, 14px));
      text-align: left;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .help-article,
    .help-article__body :deep(.is-found) {
      animation: none;
    }
    .help-article__siblings a {
      transition: none;
    }
  }
</style>
