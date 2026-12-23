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

    <div v-if="visible" class="help-ask__panel">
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
          :id="optionId(hits.length)"
          type="ghost"
          block
          class="help-ask__row help-ask__question"
          :class="{ 'is-active': active === hits.length }"
          role="option"
          tabindex="-1"
          :aria-selected="active === hits.length"
          data-drawer-keep-open
          @mousemove="active = hits.length"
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
  import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import HelpHitText from './HelpHitText.vue';
  import HelpSearchField from './HelpSearchField.vue';
  import HelpSearchNotice from './HelpSearchNotice.vue';
  import type { HelpArticle } from './helpCatalog';
  import { followHelpLink } from './helpReading';
  import type { HelpSearchHit, HelpSearchView } from './useHelpSearch';

  /** 首页搜索：下拉先给最相关的几篇，更多结果进入文章后在左侧查看。 */
  const VISIBLE_HITS = 6;

  const props = defineProps<{ search: HelpSearchView; hrefFor: (article: HelpArticle) => string }>();
  const emit = defineEmits<{ open: [hit: HelpSearchHit]; ask: []; retry: [] }>();
  const keyword = defineModel<string>({ required: true });
  const { t } = useI18n();
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;
  const rootRef = ref<HTMLElement | null>(null);
  const fieldRef = ref<InstanceType<typeof HelpSearchField> | null>(null);

  const opened = ref(false);
  const active = ref(-1);
  const hits = computed(() => (props.search.failed ? [] : props.search.hits.slice(0, VISIBLE_HITS)));
  const visible = computed(() => opened.value && props.search.active);
  watch([() => props.search.foundTerm, () => props.search.failed], () => {
    active.value = -1;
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
  /** 没有选中时打开第一条；一条都没有时转去提问，问题一并带过去。 */
  function submit() {
    if (props.search.failed) emit('retry');
    else if (!hits.value.length || active.value === hits.value.length) ask();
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
      const count = hits.value.length + 1;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active.value = active.value < 0 ? (step > 0 ? 0 : count - 1) : (active.value + step + count) % count;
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
  .help-ask__row.is-active {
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
