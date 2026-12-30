<template>
  <section class="update-article log-card">
    <div class="update-article__meta">
      <strong v-if="log.item.productVersion" class="log-version">{{ log.item.productVersion }}</strong>
      <time v-if="log.item.publishDate" :datetime="log.item.publishDate">
        {{ formatUpdateLogDate(log.item.publishDate, locale) }}
      </time>
      <span v-if="latest" class="update-article__latest">{{ t('changelog.latest') }}</span>
      <div v-if="$slots.actions" class="update-article__actions"><slot name="actions" /></div>
    </div>

    <h2 class="update-article__title">
      <UpdateLogHitText
        :text="keepMixedWords(updateLogTitle(log.item)) || t('changelog.untitled')"
        :keyword="log.keyword"
      />
    </h2>
    <p v-if="log.item.summary" class="update-article__summary">
      <UpdateLogHitText :text="tidyPunctuation(log.item.summary)" :keyword="log.keyword" />
    </p>

    <nav
      v-if="log.sections.length > 2"
      class="update-article__sections"
      :class="{ 'is-foldable': foldable }"
      :aria-label="t('changelog.sections')"
    >
      <BButton
        v-if="foldable"
        class="update-article__toggle"
        type="text"
        block
        :aria-expanded="expanded"
        :aria-controls="sectionsId"
        @click="expanded = !expanded"
      >
        {{ t('changelog.sections') }}
        <span class="update-article__count">{{ t('changelog.sectionCount', { count: log.sections.length }) }}</span>
        <SvgIcon :src="icon.arrow_right" class="update-article__arrow" size="16" aria-hidden="true" />
      </BButton>
      <span v-else>{{ t('changelog.sections') }}</span>
      <BCollapse :id="sectionsId" :open="!foldable || expanded">
        <div class="update-article__links">
          <BButton v-for="(section, index) in log.sections" :key="index" type="text" @click="scrollToSection(index)">
            {{ section }}
          </BButton>
        </div>
      </BCollapse>
    </nav>

    <div v-if="log.html" ref="bodyRef" v-mermaid class="update-article__body" v-html="log.html"></div>
    <ol v-else-if="log.item.highlights.length" class="update-article__body">
      <li v-for="(highlight, index) in log.item.highlights" :key="index">
        <UpdateLogHitText :text="highlight" :keyword="log.keyword" />
      </li>
    </ol>
    <slot name="footer" />
  </section>
</template>

<script setup lang="ts">
  import { computed, ref, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { findScrollContainer } from '@/utils/scrollContainer';
  import { scrollIntoContainer } from '@/utils/scrolling';
  import { formatUpdateLogDate, keepMixedWords, tidyPunctuation, updateLogTitle } from '@/utils/updateLogReading';
  import UpdateLogHitText from './UpdateLogHitText.vue';
  import type { RenderedUpdateLog } from './useUpdateLogs';

  const props = defineProps<{ log: RenderedUpdateLog; latest?: boolean; mobile?: boolean }>();
  const sectionsId = useId();
  const foldable = computed(() => props.mobile && props.log.sections.length >= 5);
  const expanded = ref(false);
  const { t, locale } = useI18n();
  const bodyRef = ref<HTMLElement | null>(null);
  const SECTION_OFFSET = 16;

  function scrollToSection(index: number) {
    const heading = bodyRef.value?.querySelector<HTMLElement>(`[data-section="${index}"]`);
    if (!heading) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    scrollIntoContainer(findScrollContainer(heading), heading, SECTION_OFFSET, reduced ? 'auto' : 'smooth');
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .update-article {
    /* ui-density-fixed: 正文行宽，约 48 个汉字 */
    max-width: 744px;
    color: var(--workspace-text);
  }
  .update-article__meta {
    display: flex;
    align-items: center;
    gap: .ui-space(10px)[];
    min-height: .ui-control(40px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
    font-variant-numeric: tabular-nums;
  }
  .update-article__meta strong {
    min-width: 0;
    color: var(--workspace-purple-text);
    font-size: .ui-font(14px)[];
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .update-article__meta time {
    flex: none;
  }
  .update-article__latest {
    flex: none;
    padding: .ui-space(2px)[] .ui-space(8px)[];
    border-radius: 99px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-size: .ui-font(11px)[];
    font-weight: 600;
  }
  .update-article__actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: .ui-space(4px)[];
    // 图标按钮四周留有点击区，外移后图标与正文右边缘对齐。
    margin-right: calc(-1 * var(--ui-space-8, 8px));
    margin-left: auto;
  }
  .update-article__title {
    margin: .ui-space(4px)[] 0 0;
    font-size: .ui-font(26px)[];
    font-weight: 700;
    line-height: 1.35;
    word-break: keep-all;
    overflow-wrap: anywhere;
  }
  .update-article__summary {
    margin: .ui-space(10px)[] 0 0;
    color: var(--workspace-muted);
    font-size: .ui-font(15px)[];
    line-height: 1.75;
    overflow-wrap: anywhere;
  }
  .update-article__sections {
    margin-top: .ui-space(18px)[];
    padding-top: .ui-space(14px)[];
    border-top: 1px solid var(--workspace-divider);
  }
  .update-article__links {
    display: flex;
    flex-wrap: wrap;
    gap: 0 .ui-space(22px)[];
  }
  .update-article__sections > span {
    display: block;
    margin-bottom: .ui-space(4px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    line-height: .ui-layout(18px)[];
  }
  .update-article__sections .b_btn {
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
  .update-article__sections.is-foldable {
    padding-top: .ui-space(4px)[];
  }
  .update-article__sections.is-foldable + .update-article__body {
    margin-top: .ui-space(4px)[];
  }
  .update-article__toggle.b_btn {
    justify-content: flex-start;
    gap: .ui-space(8px)[];
    font-weight: 600;
  }
  .update-article__count {
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
    font-weight: 400;
  }
  .update-article__arrow {
    margin-left: auto;
    transform: rotate(90deg);
    transition: transform 210ms ease-out;
  }
  [aria-expanded='true'] .update-article__arrow {
    transform: rotate(270deg);
  }
  @media (prefers-reduced-motion: reduce) {
    .update-article__arrow {
      transition: none;
    }
  }
  .update-article__body {
    margin: .ui-space(18px)[] 0 0;
    padding-top: .ui-space(22px)[];
    border-top: 1px solid var(--workspace-divider);
    font-size: .ui-font(15px)[];
    line-height: 1.8;
    overflow-wrap: anywhere;

    > :deep(:first-child) {
      margin-top: 0;
    }
    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4) {
      margin: .ui-space(34px)[] 0 .ui-space(10px)[];
      font-size: .ui-font(18px)[];
      font-weight: 700;
      line-height: 1.4;
    }
    // 只有带小节标记的标题进入「本版内容」，它下面的小标题再低一级。
    :deep([data-section] ~ h3:not([data-section])),
    :deep(h4) {
      margin-top: .ui-space(24px)[];
      font-size: .ui-font(16px)[];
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
      margin: .ui-space(10px)[] 0;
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
    :deep(mark) {
      /* ui-density-fixed: 命中底色外扩 1px，避免贴住文字 */
      padding: 0 1px;
      border-radius: 3px;
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      font-weight: 600;
    }
    :deep(img) {
      display: block;
      max-width: 100%;
      height: auto;
      margin: .ui-space(16px)[] auto;
      border-radius: 12px;
      box-shadow: var(--surface-card-shadow);
    }
    // 图片宽度由作者在正文里选定，属于文档内容，不随界面密度变化。
    :deep(img[data-ln-size='small']) {
      /* ui-density-fixed: 作者选定的图片尺寸 */
      width: min(100%, 360px);
    }
    :deep(img[data-ln-size='medium']) {
      /* ui-density-fixed: 作者选定的图片尺寸 */
      width: min(100%, 640px);
    }
    :deep(img[data-ln-size='large']) {
      /* ui-density-fixed: 作者选定的图片尺寸 */
      width: min(100%, 900px);
    }
    :deep(img[data-ln-size='full']) {
      width: 100%;
    }
    :deep(pre) {
      max-width: 100%;
      overflow-x: auto;
      padding: .ui-space(14px)[];
      border-radius: 10px;
      background: var(--workspace-canvas);
    }
    :deep(code) {
      font-family: ui-monospace, Menlo, 'JetBrains Mono', 'SFMono-Regular', Consolas, monospace;
      /* ui-density-fixed: 行内代码随所在文字缩放 */
      font-size: 0.92em;
    }
    :deep(table) {
      display: block;
      max-width: 100%;
      overflow-x: auto;
      border-collapse: collapse;
    }
    :deep(th),
    :deep(td) {
      padding: .ui-space(6px)[] .ui-space(12px)[];
      border: 1px solid var(--workspace-border);
    }
  }
  ol.update-article__body {
    padding-left: .ui-space(24px)[];
  }
  html[data-theme='night'] .update-article__body :deep(pre) {
    background: var(--workspace-content);
  }
</style>
