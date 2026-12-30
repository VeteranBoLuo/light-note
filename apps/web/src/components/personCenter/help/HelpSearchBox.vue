<template>
  <div ref="rootRef" class="help-ask" role="search" @focusout="handleFocusout">
    <HelpSearchField
      ref="fieldRef"
      v-model="keyword"
      class="help-ask__field"
      height="52px"
      :placeholder="t('help.searchPlaceholder')"
      :pending="search.pending"
      :aria="aria"
      @focus="opened = true"
      @submit="submit"
      @keydown="handleKeydown"
    >
      <BButton
        type="soft"
        class="help-ask__button"
        :leading-icon="icon.ai.ask"
        data-drawer-keep-open
        aria-haspopup="dialog"
        @click="ask"
      >
        {{ t('help.aiTitle') }}
      </BButton>
    </HelpSearchField>

    <div v-if="visible" ref="panelRef" v-auto-scrollbar class="help-ask__panel">
      <HelpSearchNotice :search="search" class="help-ask__notice" @retry="emit('retry')" />
      <div :id="listId" role="listbox" :aria-label="t('help.searchResultsLabel')" @mouseleave="active = -1">
        <a
          v-for="(hit, index) in hits"
          :id="optionId(index)"
          :key="hit.article.id"
          class="help-ask__row"
          :class="{ 'is-active': index === active }"
          role="option"
          tabindex="-1"
          :aria-selected="index === active"
          :href="hrefFor(hit.article)"
          @mousemove="active = index"
          @click="followHelpLink($event, () => open(hit))"
        >
          <strong><HelpHitText :text="hit.article.title" :terms="search.terms" /></strong>
          <small><b>{{ hit.section }}</b><HelpHitText :text="hit.excerpt" :terms="search.terms" /></small>
        </a>
        <BButton
          v-if="hasMore"
          :id="optionId(hits.length)"
          type="text"
          block
          class="help-ask__more"
          :class="{ 'is-active': active === hits.length }"
          role="option"
          tabindex="-1"
          :aria-selected="active === hits.length"
          @mousemove="active = hits.length"
          @mousedown.prevent
          @click="showAll"
        >
          {{ t('help.showAllResults', { count: search.hits.length }) }}
        </BButton>
        <BButton
          :id="optionId(askIndex)"
          type="ghost"
          block
          class="help-ask__row help-ask__question"
          :class="{ 'is-active': active === askIndex }"
          role="option"
          tabindex="-1"
          :aria-selected="active === askIndex"
          data-drawer-keep-open
          @mousemove="active = askIndex"
          @click="ask"
        >
          <SvgIcon :src="icon.ai.ask" size="16" aria-hidden="true" />
          <span>{{ t('help.askQuestion') }}<b>{{ search.term }}</b></span>
          <small>{{ t('help.askCost') }}</small>
        </BButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { findScrollContainer } from '@/utils/scrollContainer';
  import { scrollNearestIntoContainer } from '@/utils/scrolling';
  import HelpHitText from './HelpHitText.vue';
  import HelpSearchField from './HelpSearchField.vue';
  import HelpSearchNotice from './HelpSearchNotice.vue';
  import type { HelpArticle } from './helpCatalog';
  import { followHelpLink } from './helpReading';
  import type { HelpSearchHit, HelpSearchView } from './useHelpSearch';

  /** 首页先展示最相关的几篇，展开时沿用本次检索结果。 */
  const VISIBLE_HITS = 6;

  const props = defineProps<{ search: HelpSearchView; hrefFor: (article: HelpArticle) => string }>();
  const emit = defineEmits<{ open: [hit: HelpSearchHit]; ask: []; retry: [] }>();
  const keyword = defineModel<string>({ required: true });
  const { t } = useI18n();
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;
  const rootRef = ref<HTMLElement | null>(null);
  const panelRef = ref<HTMLElement | null>(null);
  const fieldRef = ref<InstanceType<typeof HelpSearchField> | null>(null);

  const opened = ref(false);
  const active = ref(-1);
  const expanded = ref(false);
  const hasMore = computed(() => !props.search.failed && !expanded.value && props.search.hits.length > VISIBLE_HITS);
  const hits = computed(() => {
    if (props.search.failed) return [];
    return hasMore.value ? props.search.hits.slice(0, VISIBLE_HITS) : props.search.hits;
  });
  const askIndex = computed(() => hits.value.length + Number(hasMore.value));
  const visible = computed(() => opened.value && props.search.active);
  watch([visible, () => props.search.foundTerm, () => props.search.failed, () => props.search.hits.length], () => {
    active.value = -1;
    expanded.value = false;
    if (panelRef.value) panelRef.value.scrollTop = 0;
  });
  watch(keyword, () => {
    opened.value = true;
  });

  const aria = computed(() => ({
    role: 'combobox',
    'aria-autocomplete': 'list',
    'aria-expanded': String(visible.value),
    'aria-controls': visible.value ? listId : undefined,
    'aria-activedescendant': visible.value && active.value >= 0 ? optionId(active.value) : undefined,
  }));

  function open(hit: HelpSearchHit) {
    opened.value = false;
    emit('open', hit);
  }
  function ask() {
    opened.value = false;
    emit('ask');
  }
  function revealActive() {
    const panel = panelRef.value;
    const selected = panel?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (panel && selected) scrollNearestIntoContainer(panel, selected);
  }
  function showAll() {
    if (!hasMore.value) return;
    expanded.value = true;
    active.value = VISIBLE_HITS;
    fieldRef.value?.focus();
    void nextTick(revealActive);
  }
  // 面板随搜索框滚动，限制在当前可见区域内，方向键只滚动面板。
  watch(
    panelRef,
    (panel, _, onCleanup) => {
      const root = rootRef.value;
      if (!panel || !root) return;
      const viewport = window.visualViewport;
      const resize = () => {
        const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
        const available = bottom - root.getBoundingClientRect().bottom;
        panel.style.maxHeight = `calc(${available}px - 2 * var(--ui-space-8, 8px))`;
        revealActive();
      };
      const home = findScrollContainer(root);
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
      observer?.observe(root);
      resize();
      home.addEventListener('scroll', resize);
      window.addEventListener('resize', resize);
      viewport?.addEventListener('resize', resize);
      viewport?.addEventListener('scroll', resize);
      onCleanup(() => {
        observer?.disconnect();
        home.removeEventListener('scroll', resize);
        window.removeEventListener('resize', resize);
        viewport?.removeEventListener('resize', resize);
        viewport?.removeEventListener('scroll', resize);
      });
    },
    { flush: 'post' },
  );
  /** 没有选中时打开第一条；一条都没有时转去提问，问题一并带过去。 */
  function submit() {
    if (props.search.failed) emit('retry');
    else if (active.value === askIndex.value || !hits.value.length) ask();
    else if (hasMore.value && active.value === hits.value.length) showAll();
    else open(hits.value[Math.max(active.value, 0)]);
  }
  function handleKeydown(event: KeyboardEvent) {
    if (event.isComposing || !props.search.term) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!visible.value) {
        opened.value = true;
        return;
      }
      const count = askIndex.value + 1;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active.value = active.value < 0 ? (step > 0 ? 0 : count - 1) : (active.value + step + count) % count;
      void nextTick(revealActive);
    } else if (event.key === 'Escape' && visible.value) {
      event.preventDefault();
      opened.value = false;
    }
  }

  function handleFocusout(event: FocusEvent) {
    // 部分浏览器点击按钮不转移焦点，此时没有去向，交给下面的点击判断。
    if (event.relatedTarget instanceof Node && !rootRef.value?.contains(event.relatedTarget)) opened.value = false;
  }
  function handleOutsidePointer(event: PointerEvent) {
    if (!rootRef.value?.contains(event.target as Node)) opened.value = false;
  }
  onMounted(() => document.addEventListener('pointerdown', handleOutsidePointer, true));
  onBeforeUnmount(() => document.removeEventListener('pointerdown', handleOutsidePointer, true));

  defineExpose({ focus: () => fieldRef.value?.focus() });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-ask {
    position: relative;
  }
  .help-ask__field :deep(.b-input) {
    // 右侧依次是清空和帮助问答，输入内容不能压到按钮下面。
    padding-right: .ui-space(164px)[] !important;
    padding-left: .ui-space(44px)[] !important;
    border-radius: 14px;
    font-size: .ui-font(15px)[];
  }
  .help-ask__field :deep(.prefix-icon) {
    left: .ui-space(16px)[];
  }
  .help-ask__field :deep(.suffix-icon) {
    right: .ui-space(8px)[];
  }
  .help-ask__button.b_btn {
    height: .ui-control(36px)[];
    border-radius: 9px;
  }
  .help-ask__panel {
    position: absolute;
    box-sizing: border-box;
    overflow-y: auto;
    overscroll-behavior: contain;
    z-index: 1;
    top: calc(100% + var(--ui-space-8, 8px));
    right: 0;
    left: 0;
    padding: .ui-space(6px)[];
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    color: var(--workspace-text);
    background: var(--workspace-content);
    box-shadow:
      0 24px 56px -24px rgba(25, 28, 50, 0.36),
      0 2px 10px rgba(25, 28, 50, 0.07);
    animation: help-ask-in 140ms ease-out;
  }
  @keyframes help-ask-in {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  .help-ask__notice {
    padding: .ui-space(12px)[] .ui-space(12px)[] .ui-space(10px)[];
  }
  .help-ask__row {
    display: block;
    padding: .ui-space(9px)[] .ui-space(12px)[];
    border-radius: 9px;
    color: inherit;
    font-weight: 400;
    text-align: left;
    text-decoration: none;
  }
  .help-ask__more.b_btn {
    height: .ui-control(36px)[];
    font-size: .ui-font(13px)[];
  }
  .help-ask__row.is-active,
  .help-ask__more.is-active {
    background: var(--workspace-hover);
  }
  .help-ask__row strong,
  .help-ask__row small {
    // 用行数截断，被截掉的命中词不会在省略号后面留下底色。
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 1;
  }
  .help-ask__row strong {
    font-size: .ui-font(14px)[];
    font-weight: 500;
    line-height: .ui-layout(22px)[];
  }
  .help-ask__row small {
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    line-height: .ui-layout(19px)[];
  }
  .help-ask__row small b {
    margin-right: .ui-space(8px)[];
    color: var(--workspace-text);
    font-weight: 400;
  }
  .help-ask__question.b_btn {
    display: flex;
    justify-content: flex-start;
    gap: .ui-space(10px)[];
    height: auto;
    margin-top: .ui-space(6px)[];
    border-top: 1px solid var(--workspace-divider);
    border-radius: 0 0 9px 9px;
    color: var(--workspace-text);
    font-size: .ui-font(13px)[];
    line-height: .ui-layout(22px)[];
  }
  .help-ask__question.b_btn > :first-child {
    flex: none;
    color: var(--workspace-purple-text);
  }
  .help-ask__question.b_btn > span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .help-ask__question.b_btn b {
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .help-ask__question.b_btn small {
    display: block;
    flex: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .help-ask__panel {
      animation: none;
    }
  }
</style>
