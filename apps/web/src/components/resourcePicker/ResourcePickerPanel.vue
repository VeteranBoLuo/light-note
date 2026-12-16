<template>
  <div
    ref="panelRef"
    class="resource-picker-panel"
    :aria-busy="loading || loadingMore"
    :class="{
      'is-inline': inline,
      'has-search': showSearch,
      'is-fill': fill,
      'is-virtualized': virtualizedMode,
      'is-page-scroll': pageScroll,
      'is-multi-select': multiSelect,
    }"
    :style="pageScrollHoldStyle"
  >
    <!-- @ 触发时不带搜索框:关键词直接来自输入框里 @ 后面的文字(与 Claude Code 的 @ 一致);
         显式按钮打开时才需要自己的搜索框 -->
    <BInput
      v-if="showSearch"
      ref="keywordInputRef"
      v-model:value="innerKeyword"
      class="resource-picker-panel__search"
      :placeholder="placeholder || t('ai.searchContext')"
      :disabled="disabled"
      clearable
      @enter="chooseActive"
      @keydown.down.prevent="moveActive(1)"
      @keydown.up.prevent="moveActive(-1)"
      @keydown.esc.prevent.stop="emit('close')"
    />

    <div v-if="multiSelect && flatItems.length" class="resource-picker-panel__batch">
      <span>{{
        virtualizedMode
          ? t('toolbox.workbench.loadedResults', { loaded: flatItems.length, total: resultTotal })
          : t('toolbox.workbench.currentResults', { count: flatItems.length })
      }}</span>
      <BButton
        size="small"
        :loading="collecting"
        :disabled="disabled || staleResults || (selectAllMatching ? loading || !resultTotal : !selectableFlatItems.length)"
        @click="selectCurrentResults"
      >
        {{
          selectAllMatching
            ? t('organizePicker.selectMatching', { count: resultTotal })
            : batchLabel ||
              (exhaustive
                ? t('toolbox.project.loaded', { count: selectableFlatItems.length })
                : t('toolbox.workbench.addCurrentResults'))
        }}
      </BButton>
    </div>
    <p v-if="collectionError" class="resource-picker-panel__load-error" role="alert">{{ collectionError }}</p>

    <span v-if="searchHint && flatOptions.length" class="resource-picker-panel__hint" role="status">{{ searchHint }}</span>
    <div v-if="searchFailed" class="resource-picker-panel__load-error" role="alert">
      <span>{{ t('toolbox.workbench.resourceSearchFailed') }}</span>
      <BButton size="small" @click="retryInitialSearch">{{ t('common.retry') }}</BButton>
    </div>

    <BVirtualList
      v-else-if="virtualizedMode && virtualOptions.length"
      ref="virtualListRef"
      class="resource-picker-panel__virtual-list"
      role="listbox"
      :inert="staleResults || undefined"
      :items="virtualOptions"
      item-key="key"
      :total-count="virtualTotalCount"
      :item-height="52"
      :gap="multiSelect ? 8 : 2"
      :overscan="7"
      :loading="loadingMore"
      :show-loading-indicator="!!moreHint"
      :loading-text="moreHint"
      :has-more="hasMore && !loadMoreFailed"
      :scroll-mode="pageScroll ? 'ancestor' : 'self'"
      @load-more="loadMore"
      @scroll-position="forwardScrollPosition"
    >
      <template #default="{ item: entry }">
        <BButton
          v-if="entry.kind === 'resource'"
          class="resource-picker-panel__item"
          :class="{
            'is-active': entry.index === activeIndex,
            'is-selected': resourceSelected(entry.item),
            'is-multi': multiSelect,
          }"
          :disabled="resourceDisabled(entry.item)"
          :aria-selected="resourceSelected(entry.item)"
          :aria-current="entry.index === activeIndex ? 'true' : undefined"
          @mousemove="activateFromPointer(entry.index)"
          @click="chooseResource(entry.item)"
        >
          <span v-if="multiSelect" class="resource-picker-panel__check" aria-hidden="true">
            <SvgIcon v-if="resourceSelected(entry.item)" :src="icon.message.success" size="13" />
          </span>
          <span v-if="entry.pinned" class="resource-picker-panel__pinned-tag">{{ pinnedLabel || t('ai.currentPage') }}</span>
          <slot v-else name="resource-icon" :item="entry.item"
            ><span class="resource-picker-panel__dot" :style="{ background: typeColor(entry.item.type) }"
          /></slot>
          <span class="resource-picker-panel__copy">
            <span class="resource-picker-panel__title">{{ entry.item.title }}</span>
            <small v-if="exhaustive"
              >{{ typeLabel(entry.item.type)
              }}<template v-if="entry.item.path"> · {{ entry.item.path }}</template></small
            >
            <small v-else-if="entry.item.path">{{ entry.item.path }}</small>
          </span>
        </BButton>
        <BButton
          v-else
          class="resource-picker-panel__item resource-picker-panel__item--scope"
          :class="{
            'is-active': entry.index === activeIndex,
            'is-selected': scopeSelected(entry.scope),
            'is-multi': multiSelect,
          }"
          :disabled="scopeDisabled(entry.scope)"
          :aria-selected="scopeSelected(entry.scope)"
          :aria-current="entry.index === activeIndex ? 'true' : undefined"
          @mousemove="activateFromPointer(entry.index)"
          @click="chooseScope(entry.scope)"
        >
          <span v-if="multiSelect" class="resource-picker-panel__check" aria-hidden="true">
            <SvgIcon v-if="scopeSelected(entry.scope)" :src="icon.message.success" size="13" />
          </span>
          <span class="resource-picker-panel__scope-icon" aria-hidden="true">
            <SvgIcon :src="icon.noteTree.root" size="15" />
          </span>
          <span class="resource-picker-panel__copy">
            <span class="resource-picker-panel__title">{{ entry.scope.title }}</span>
            <small>{{ scopeDescription(entry) }}</small>
          </span>
        </BButton>
      </template>
    </BVirtualList>
    <span v-else-if="virtualizedMode && loading" v-show="searchHint" class="resource-picker-panel__hint">{{ searchHint }}</span>
    <span v-else-if="virtualizedMode" class="resource-picker-panel__hint">{{ t('ai.noContext') }}</span>

    <div
      v-else
      ref="resultsRef"
      v-auto-scrollbar
      class="resource-picker-panel__results"
      role="listbox"
      :inert="staleResults || undefined"
      @scroll.passive="handleResultsScroll"
    >
      <BButton
        v-for="(item, index) in pinned"
        :key="`pinned:${item.type}:${item.id}`"
        class="resource-picker-panel__item"
        :class="{
          'is-active': index === activeIndex,
          'is-selected': resourceSelected(item),
          'is-multi': multiSelect,
        }"
        :disabled="resourceDisabled(item)"
        :data-scroll-anchor="`resource:${resourceItemKey(item)}`"
        :aria-selected="resourceSelected(item)"
        :aria-current="index === activeIndex ? 'true' : undefined"
        @mousemove="activateFromPointer(index)"
        @click="chooseResource(item)"
      >
        <span v-if="multiSelect" class="resource-picker-panel__check" aria-hidden="true">
          <SvgIcon v-if="resourceSelected(item)" :src="icon.message.success" size="13" />
        </span>
        <span class="resource-picker-panel__pinned-tag">{{ pinnedLabel || t('ai.currentPage') }}</span>
        <span class="resource-picker-panel__copy">
          <span class="resource-picker-panel__title">{{ item.title }}</span>
        </span>
      </BButton>
      <template v-for="group in groups" :key="group.type">
        <div class="resource-picker-panel__group">{{ typeLabel(group.type) }}</div>
        <BButton
          v-for="entry in group.items"
          :key="`${entry.item.type}:${entry.item.id}`"
          class="resource-picker-panel__item"
          :class="{
            'is-active': entry.index === activeIndex,
            'is-selected': resourceSelected(entry.item),
            'is-multi': multiSelect,
          }"
          :disabled="resourceDisabled(entry.item)"
          :data-scroll-anchor="`resource:${resourceItemKey(entry.item)}`"
          :aria-selected="resourceSelected(entry.item)"
          :aria-current="entry.index === activeIndex ? 'true' : undefined"
          @mousemove="activateFromPointer(entry.index)"
          @click="chooseResource(entry.item)"
        >
          <span v-if="multiSelect" class="resource-picker-panel__check" aria-hidden="true">
            <SvgIcon v-if="resourceSelected(entry.item)" :src="icon.message.success" size="13" />
          </span>
          <slot name="resource-icon" :item="entry.item"
            ><span class="resource-picker-panel__dot" :style="{ background: typeColor(entry.item.type) }"
          /></slot>
          <span class="resource-picker-panel__copy">
            <span class="resource-picker-panel__title">{{ entry.item.title }}</span>
            <small v-if="entry.item.path">{{ entry.item.path }}</small>
          </span>
        </BButton>
      </template>
      <template v-if="includeNoteScopes && scopeEntries.length">
        <div class="resource-picker-panel__group resource-picker-panel__group--scope">
          {{ t('ai.scope.directoryGroup') }}
        </div>
        <BButton
          v-for="entry in scopeEntries"
          :key="`scope:${entry.scope.id}`"
          class="resource-picker-panel__item resource-picker-panel__item--scope"
          :class="{
            'is-active': entry.index === activeIndex,
            'is-selected': scopeSelected(entry.scope),
            'is-multi': multiSelect,
          }"
          :disabled="scopeDisabled(entry.scope)"
          :data-scroll-anchor="`scope:${entry.scope.id}`"
          :aria-selected="scopeSelected(entry.scope)"
          :aria-current="entry.index === activeIndex ? 'true' : undefined"
          @mousemove="activateFromPointer(entry.index)"
          @click="chooseScope(entry.scope)"
        >
          <span v-if="multiSelect" class="resource-picker-panel__check" aria-hidden="true">
            <SvgIcon v-if="scopeSelected(entry.scope)" :src="icon.message.success" size="13" />
          </span>
          <span class="resource-picker-panel__scope-icon" aria-hidden="true">
            <SvgIcon :src="icon.noteTree.root" size="15" />
          </span>
          <span class="resource-picker-panel__copy">
            <span class="resource-picker-panel__title">{{ entry.scope.title }}</span>
            <small v-if="entry.path">{{ entry.path }}</small>
            <small>
              {{
                t('ai.scope.branchDescription', {
                  count: entry.descendantCount,
                })
              }}
            </small>
          </span>
        </BButton>
      </template>
      <span v-if="loading && !flatOptions.length" v-show="searchHint" class="resource-picker-panel__hint">{{ searchHint }}</span>
      <span v-else-if="!flatOptions.length" class="resource-picker-panel__hint">{{ t('ai.noContext') }}</span>
    </div>
    <div v-if="virtualizedMode && loadMoreFailed" class="resource-picker-panel__load-error" role="status">
      <span>{{ t('toolbox.workbench.loadMoreFailed') }}</span>
      <BButton size="small" @click="retryLoadMore">{{ t('common.retry') }}</BButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { RESOURCE_COLOR_CSS_VAR, type ResourceType } from '@/config/resourceColor';
  import {
    resourceItemKey,
    useResourcePickerSearch,
    type ResourcePickerItem,
    type ResourcePickerType,
  } from '@/composables/useResourcePickerSearch';
  import type { AiScopeRef } from '@/types/aiScope';
  import type { ResourceListScrollAnchor, ResourceListScrollPosition } from '@/utils/resourceListScroll';
  import { findScrollContainer, restoreScrollTop } from '@/utils/scrollContainer';
  import { scrollNearestIntoContainer } from '@/utils/scrolling';

  /**
   * 全站唯一的资源选择面板。
   * - showSearch 只决定是否显示独立搜索框。
   * - inline 只决定是否使用跟随编辑器光标的紧凑浮层宽度。
   * 二者不能互相推导：显式“添加资源”使用 showSearch=true + inline=false；
   * 待办与笔记内联 @ 则同时使用 showSearch=false + inline=true。
   * 结果按书签 / 笔记 / 文件分组展示,键盘导航跨组线性移动。
   */
  const props = withDefaults(
    defineProps<{
      allowedTypes?: ResourcePickerType[];
      fileExtensions?: string[];
      remainingSelection?: number;
      excludeKeys?: string[];
      /** 受控关键词(showSearch=false 时生效) */
      keyword?: string;
      showSearch?: boolean;
      /** 是否作为编辑器光标旁的紧凑内联浮层展示。 */
      inline?: boolean;
      /** 是否填满调用方提供的可用高度。 */
      fill?: boolean;
      /** 结果跟随最近的页面滚动容器，不再创建面板内滚动区。 */
      pageScroll?: boolean;
      perType?: number;
      limit?: number;
      /** 单类型筛选时使用游标分页与虚拟列表浏览完整结果。 */
      exhaustiveSingleType?: boolean;
      exhaustive?: boolean;
      singleTypePageSize?: number;
      autoFocus?: boolean;
      placeholder?: string;
      /** 置顶快捷项(如「当前页面」),始终显示在结果最上方 */
      pinnedItems?: ResourcePickerItem[];
      /** 置顶项前的标签；默认「当前页面」，其他场景（如最近参考）传入自己的含义。 */
      pinnedLabel?: string;
      /** AI 专用：在普通笔记结果之外追加同一根页面的目录范围结果。 */
      includeNoteScopes?: boolean;
      /** 已选择的单篇资源仍保留在列表中，但不可重复选择；目录入口仍可独立使用。 */
      selectedResourceKeys?: string[];
      /** 已选择的目录范围不可重复选择。 */
      selectedScopeKeys?: string[];
      /** 达到业务选择上限时只禁用对应类别，不影响另一类入口。 */
      resourcesDisabled?: boolean;
      scopesDisabled?: boolean;
      /** 工具箱等批量场景可启用；默认单选以保持 @ 提及等现有交互不变。 */
      multiSelect?: boolean;
      batchLabel?: string;
      selectAllMatching?: boolean;
      maxSelection?: number;
      /** 在展示候选前校验业务支持范围；失败沿用搜索重试。 */
      filterItems?: (items: ResourcePickerItem[]) => Promise<ResourcePickerItem[]>;
      /** 锁定搜索与选择操作，但保留当前结果供用户查看。 */
      disabled?: boolean;
    }>(),
    {
      keyword: '',
      showSearch: true,
      inline: false,
      fill: false,
      pageScroll: false,
      exhaustiveSingleType: false,
      singleTypePageSize: 40,
      autoFocus: true,
      includeNoteScopes: false,
      selectedResourceKeys: () => [],
      selectedScopeKeys: () => [],
      multiSelect: false,
      disabled: false,
    },
  );
  const emit = defineEmits<{
    select: [value: ResourcePickerItem];
    deselect: [value: ResourcePickerItem];
    'select-many': [value: ResourcePickerItem[]];
    'batch-loading': [value: boolean];
    'select-scope': [value: AiScopeRef];
    'deselect-scope': [value: AiScopeRef];
    close: [];
    'results-count': [value: number];
    'scroll-position': [position: ResourceListScrollPosition];
  }>();

  const { t } = useI18n();
  const innerKeyword = ref('');
  const collecting = ref(false);
  const collectionError = ref('');
  const panelRef = ref<HTMLElement | null>(null);
  const keywordInputRef = ref<{ focus?: () => void } | null>(null);
  const resultsRef = ref<HTMLElement | null>(null);
  const virtualListRef = ref<InstanceType<typeof BVirtualList> | null>(null);
  const pageScrollHoldHeight = ref(0);
  const pageScrollHoldStyle = computed(() =>
    pageScrollHoldHeight.value > 0 ? { minHeight: `${pageScrollHoldHeight.value}px` } : undefined,
  );
  let pageScrollTransitionId = 0;
  let pendingPageScroll:
    | {
        id: number;
        container: HTMLElement;
        scrollTop: number;
      }
    | undefined;
  let pendingPreparedScrollAnchor: ResourceListScrollAnchor | null | undefined;
  let preparedAnchorAwaitingFilterChange = false;
  let filterTransitionVersion = 0;
  let activeFilterTransition = 0;
  const {
    results,
    loading,
    debouncing,
    searchFailed,
    loadingMore,
    loadMoreFailed,
    hasMore,
    total: resultTotal,
    activeIndex,
    search,
    searchNow,
    loadMore,
    retryLoadMore,
    collectMatching,
    reset,
  } = useResourcePickerSearch({
    filterItems: props.filterItems,
    allowedTypes: () => props.allowedTypes,
    fileExtensions: () => props.fileExtensions,
    excludeKeys: () => props.excludeKeys || [],
    limit: props.limit,
    perType: props.perType,
    exhaustiveSingleType: props.exhaustiveSingleType,
    exhaustive: props.exhaustive,
    singleTypePageSize: props.singleTypePageSize,
  });
  const searchHint = useLoadingHint(() => loading.value && !debouncing.value, 'ai.searching');
  const moreHint = useLoadingHint(() => loadingMore.value);
  const virtualizedMode = computed(
    () => props.exhaustive || (props.exhaustiveSingleType && (props.allowedTypes || []).length === 1),
  );

  function beginPageScrollTransition() {
    const panel = panelRef.value;
    // 调用方会在改变 allowedTypes 之前先触发一次；子组件的属性 watcher 随后
    // 再进入这里时必须沿用最早的快照，不能把已经被浏览器夹紧的位置覆盖掉。
    if (!props.pageScroll || !panel || pendingPageScroll) return;
    const container = findScrollContainer(panel);
    const id = ++pageScrollTransitionId;
    pageScrollHoldHeight.value = Math.max(pageScrollHoldHeight.value, Math.ceil(panel.getBoundingClientRect().height));
    pendingPageScroll = { id, container, scrollTop: container.scrollTop };
  }

  async function finishPageScrollTransition() {
    const snapshot = pendingPageScroll;
    if (!snapshot) return;
    await nextTick();
    if (pendingPageScroll?.id !== snapshot.id) return;
    restoreScrollTop(snapshot.container, snapshot.scrollTop);
    pageScrollHoldHeight.value = 0;
    await nextTick();
    if (pendingPageScroll?.id !== snapshot.id) return;
    restoreScrollTop(snapshot.container, snapshot.scrollTop);
    pendingPageScroll = undefined;
  }

  function forwardScrollPosition(position: ResourceListScrollPosition) {
    emit('scroll-position', position);
  }

  function handleResultsScroll() {
    const results = resultsRef.value;
    if (!results) return;
    forwardScrollPosition({ top: results.scrollTop, viewportHeight: results.clientHeight });
  }

  function regularAnchorElements() {
    return [...(resultsRef.value?.querySelectorAll<HTMLElement>('[data-scroll-anchor]') || [])];
  }

  function captureRegularScrollAnchor(): ResourceListScrollAnchor | null {
    const results = resultsRef.value;
    const entries = regularAnchorElements();
    if (!results || !entries.length) return null;
    const top = Math.max(0, results.scrollTop);
    let index = 0;
    for (let current = 1; current < entries.length; current += 1) {
      if ((entries[current]?.offsetTop || 0) > top) break;
      index = current;
    }
    const entry = entries[index];
    return {
      key: String(entry?.dataset.scrollAnchor || ''),
      index,
      offset: Math.max(0, top - (entry?.offsetTop || 0)),
    };
  }

  function captureScrollAnchor(): ResourceListScrollAnchor | null {
    if (props.pageScroll) return null;
    return virtualizedMode.value ? virtualListRef.value?.captureScrollAnchor?.() || null : captureRegularScrollAnchor();
  }

  function prepareScrollAnchor(anchor: ResourceListScrollAnchor | null) {
    if (props.pageScroll) return;
    pendingPreparedScrollAnchor = anchor;
    // 父级会先准备目标筛选的锚点，再修改 allowedTypes。两者之间 flatOptions
    // 可能先触发一次 watcher；此时不能提前消费锚点，否则真正的筛选归零会覆盖恢复值。
    preparedAnchorAwaitingFilterChange = true;
  }

  function restoreRegularScrollAnchor(anchor: ResourceListScrollAnchor) {
    const results = resultsRef.value;
    const entries = regularAnchorElements();
    if (!results || !entries.length) return false;
    const keyedIndex = anchor.key ? entries.findIndex((entry) => entry.dataset.scrollAnchor === anchor.key) : -1;
    const index = keyedIndex >= 0 ? keyedIndex : Math.min(entries.length - 1, Math.max(0, anchor.index));
    const entry = entries[index];
    results.scrollTop = Math.max(0, (entry?.offsetTop || 0) + Math.max(0, anchor.offset));
    handleResultsScroll();
    return keyedIndex >= 0;
  }

  async function restorePreparedScrollAnchor() {
    if (
      props.pageScroll ||
      preparedAnchorAwaitingFilterChange ||
      activeFilterTransition ||
      pendingPreparedScrollAnchor === undefined
    )
      return;
    await nextTick();
    const anchor = pendingPreparedScrollAnchor;
    if (anchor === null) {
      scrollToTop('auto');
      pendingPreparedScrollAnchor = undefined;
      return;
    }
    const matched = virtualizedMode.value
      ? virtualListRef.value?.restoreScrollAnchor?.(anchor) === true
      : restoreRegularScrollAnchor(anchor);
    if (matched || !virtualizedMode.value || !hasMore.value) pendingPreparedScrollAnchor = undefined;
  }

  function scrollToTop(behavior: ScrollBehavior = 'auto') {
    if (props.pageScroll) return;
    if (virtualizedMode.value) {
      virtualListRef.value?.scrollToTop(behavior);
      return;
    }
    const results = resultsRef.value;
    if (!results) return;
    if (behavior === 'smooth' && typeof results.scrollTo === 'function') {
      results.scrollTo({ top: 0, left: 0, behavior });
    } else results.scrollTop = 0;
    forwardScrollPosition({ top: 0, viewportHeight: results.clientHeight });
  }

  async function moveActive(offset: number) {
    const optionCount = flatOptions.value.length;
    if (staleResults.value || !optionCount) return;
    activeIndex.value = (activeIndex.value + offset + optionCount) % optionCount;
    await nextTick();
    if (virtualizedMode.value) {
      virtualListRef.value?.scrollToIndex(activeIndex.value);
      return;
    }
    const container = resultsRef.value;
    const activeItem = container?.querySelector<HTMLElement>('.resource-picker-panel__item.is-active');
    if (container && activeItem) scrollNearestIntoContainer(container, activeItem, 'auto');
  }

  function activateFromPointer(index: number) {
    if (activeIndex.value !== index) activeIndex.value = index;
  }

  const typeLabel = (type: string) => t(`ai.sourceTypes.${type}`);
  const typeColor = (type: string) => {
    if (type === 'todo') return 'var(--todo-accent-color)';
    const cssVar = RESOURCE_COLOR_CSS_VAR[type as ResourceType];
    return cssVar ? `var(${cssVar})` : 'var(--desc-color)';
  };
  const selectedResourceKeySet = computed(() => new Set(props.selectedResourceKeys));
  const selectedScopeKeySet = computed(() => new Set(props.selectedScopeKeys));
  const resourceSelected = (item: Pick<ResourcePickerItem, 'type' | 'id'>) =>
    selectedResourceKeySet.value.has(`${item.type}:${item.id}`);
  const scopeSelected = (item: Pick<AiScopeRef, 'type' | 'id'>) =>
    selectedScopeKeySet.value.has(`${item.type}:${item.id}`);
  const resourceDisabled = (item: Pick<ResourcePickerItem, 'type' | 'id'>) =>
    props.disabled || (resourceSelected(item) ? !props.multiSelect : props.resourcesDisabled === true);
  const scopeDisabled = (item: Pick<AiScopeRef, 'type' | 'id'>) =>
    props.disabled || (scopeSelected(item) ? !props.multiSelect : props.scopesDisabled === true);

  function chooseResource(item: ResourcePickerItem) {
    if (staleResults.value || resourceDisabled(item)) return;
    if (props.multiSelect && resourceSelected(item)) emit('deselect', item);
    else emit('select', item);
  }

  function chooseScope(scope: AiScopeRef) {
    if (staleResults.value || scopeDisabled(scope)) return;
    if (props.multiSelect && scopeSelected(scope)) emit('deselect-scope', scope);
    else emit('select-scope', scope);
  }

  // 置顶项跟随生效关键字过滤,占据键盘导航的前几个下标
  const pinned = computed(() => {
    const list = props.pinnedItems || [];
    const keyword = String((props.showSearch ? innerKeyword.value : props.keyword) || '')
      .trim()
      .toLowerCase();
    return list.filter(
      (item) =>
        item &&
        item.id &&
        (!keyword ||
          String(item.title || '')
            .toLowerCase()
            .includes(keyword)),
    );
  });

  // 置顶项已按新关键词在本地过滤，可直接选择。没有置顶项时才保留上次远端结果占位。
  const remoteItems = computed(() => loading.value && pinned.value.length ? [] : results.value);
  const staleResults = computed(() => loading.value && remoteItems.value.length > 0);

  // 结果已按类型顺序排好,这里只做切分;下标接在置顶项之后,供键盘线性导航
  const groups = computed(() => {
    const offset = pinned.value.length;
    const pinnedKeys = new Set(pinned.value.map((item) => `${item.type}:${item.id}`));
    const out: { type: string; items: { item: ResourcePickerItem; index: number }[] }[] = [];
    let index = offset;
    remoteItems.value.forEach((item) => {
      if (pinnedKeys.has(`${item.type}:${item.id}`)) return;
      const last = out[out.length - 1];
      const entry = { item, index };
      if (last && last.type === item.type) last.items.push(entry);
      else out.push({ type: item.type, items: [entry] });
      index += 1;
    });
    return out;
  });

  const flatItems = computed<ResourcePickerItem[]>(() => [
    ...pinned.value,
    ...groups.value.flatMap((group) => group.items.map((entry) => entry.item)),
  ]);
  const selectableFlatItems = computed(() =>
    flatItems.value
      .filter((item) => !resourceSelected(item) && !resourceDisabled(item))
      .slice(0, props.remainingSelection),
  );

  async function selectCurrentResults() {
    if (staleResults.value || props.disabled || collecting.value) return;
    if (props.selectAllMatching && virtualizedMode.value) {
      collecting.value = true;
      emit('batch-loading', true);
      collectionError.value = '';
      const query = innerKeyword.value;
      const types = (props.allowedTypes || []).join(',');
      try {
        const items = await collectMatching(props.maxSelection || 1000, props.selectedResourceKeys);
        if (items && query === innerKeyword.value && types === (props.allowedTypes || []).join(',')) {
          emit(
            'select-many',
            items.filter((item) => !resourceSelected(item) && !resourceDisabled(item)),
          );
        }
      } catch (error) {
        if (query === innerKeyword.value && types === (props.allowedTypes || []).join(',')) {
          collectionError.value = t(
            error instanceof Error && error.message === 'selection-limit'
              ? 'organizePicker.limit'
              : 'organizePicker.selectFailed',
          );
        }
      } finally {
        collecting.value = false;
        emit('batch-loading', false);
      }
      return;
    }
    if (!selectableFlatItems.value.length) return;
    emit('select-many', selectableFlatItems.value);
  }

  const scopeEntries = computed(() => {
    if (!props.includeNoteScopes) return [];
    const candidates = [...pinned.value, ...remoteItems.value].filter((item) => item.type === 'note');
    const byId = new Map<string, ResourcePickerItem>();
    for (const item of candidates) {
      const previous = byId.get(item.id);
      // 搜索结果带权威路径/后代数，优先覆盖置顶项的轻量数据。
      if (!previous || Number(item.descendantCount || 0) >= Number(previous.descendantCount || 0)) {
        byId.set(item.id, item);
      }
    }
    return [...byId.values()]
      .filter((item) => Number(item.descendantCount || 0) > 0)
      .map((item, offset) => {
        const descendantCount = Math.max(0, Number(item.descendantCount || 0));
        return {
          index: flatItems.value.length + offset,
          path: String(item.path || ''),
          descendantCount,
          scope: {
            type: 'note_branch' as const,
            id: item.id,
            title: item.title,
            estimatedResourceCount: descendantCount + 1,
          },
        };
      });
  });

  const virtualOptions = computed(() => {
    const pinnedKeys = new Set(pinned.value.map((item) => resourceItemKey(item)));
    const scopesById = new Map(scopeEntries.value.map((entry) => [entry.scope.id, entry]));
    const entries: Array<
      | {
          key: string;
          kind: 'resource';
          index: number;
          item: ResourcePickerItem;
          pinned: boolean;
        }
      | {
          key: string;
          kind: 'scope';
          index: number;
          scope: AiScopeRef;
          path: string;
          descendantCount: number;
        }
    > = [];
    for (const item of flatItems.value) {
      entries.push({
        key: `resource:${resourceItemKey(item)}`,
        kind: 'resource',
        index: entries.length,
        item,
        pinned: pinnedKeys.has(resourceItemKey(item)),
      });
      const scopeEntry = item.type === 'note' ? scopesById.get(item.id) : undefined;
      if (scopeEntry) {
        entries.push({
          key: `scope:${scopeEntry.scope.id}`,
          kind: 'scope',
          index: entries.length,
          scope: scopeEntry.scope,
          path: scopeEntry.path,
          descendantCount: scopeEntry.descendantCount,
        });
      }
    }
    return entries;
  });
  const virtualTotalCount = computed(() =>
    hasMore.value || loadMoreFailed.value
      ? Math.max(resultTotal.value + scopeEntries.value.length, virtualOptions.value.length)
      : virtualOptions.value.length,
  );

  const flatOptions = computed(() =>
    virtualizedMode.value
      ? virtualOptions.value.map((entry) =>
          entry.kind === 'scope'
            ? { kind: 'scope' as const, item: entry.scope }
            : { kind: 'resource' as const, item: entry.item },
        )
      : [
          ...flatItems.value.map((item) => ({ kind: 'resource' as const, item })),
          ...scopeEntries.value.map((entry) => ({ kind: 'scope' as const, item: entry.scope })),
        ],
  );

  function scopeDescription(entry: { path: string; descendantCount: number }) {
    const description = t('ai.scope.branchDescription', { count: entry.descendantCount });
    return entry.path ? `${entry.path} · ${description}` : description;
  }

  function chooseActive() {
    const option = flatOptions.value[activeIndex.value];
    if (!option) return;
    if (option.kind === 'scope') {
      chooseScope(option.item);
    } else chooseResource(option.item);
  }

  function currentKeyword() {
    return props.showSearch ? innerKeyword.value : props.keyword || '';
  }

  async function resetResultScroll(preservePreparedAnchor = false) {
    if (!preservePreparedAnchor) {
      pendingPreparedScrollAnchor = undefined;
      preparedAnchorAwaitingFilterChange = false;
    }
    activeIndex.value = 0;
    await nextTick();
    // 页面滚动模式的唯一滚动所有者是外层工作台。类型切换时如果调用
    // BVirtualList.scrollToTop(),会把整页强制拉回资源列表起点；异步分页随后扩高左栏，
    // 用户在右栏继续滚动时就会感知为二次回弹。这里只重置键盘高亮，保留页面位置。
    if (props.pageScroll) return;
    if (virtualizedMode.value) virtualListRef.value?.scrollToTop();
    else if (resultsRef.value) {
      resultsRef.value.scrollTop = 0;
      forwardScrollPosition({ top: 0, viewportHeight: resultsRef.value.clientHeight });
    }
  }

  async function handleAllowedTypesChange() {
    const version = ++filterTransitionVersion;
    preparedAnchorAwaitingFilterChange = false;
    activeFilterTransition = version;
    beginPageScrollTransition();
    reset();
    try {
      // 必须先等新筛选对应的容器完成归零，再发起搜索并恢复语义锚点。
      // 否则 loading/flatOptions watcher 可能提前恢复，随后又被异步归零覆盖，
      // 形成用户看到的“先回原位、再跳到顶部”。
      await resetResultScroll(true);
      await searchNow(currentKeyword());
    } finally {
      if (activeFilterTransition !== version) return;
      activeFilterTransition = 0;
      await restorePreparedScrollAnchor();
    }
  }

  async function retryInitialSearch() {
    beginPageScrollTransition();
    await resetResultScroll();
    await searchNow(currentKeyword());
  }

  onMounted(async () => {
    if (props.showSearch) {
      innerKeyword.value = '';
      await nextTick();
      if (props.autoFocus) keywordInputRef.value?.focus?.();
    }
    // 打开即出结果,不必等用户输入
    void searchNow(currentKeyword());
  });

  watch(innerKeyword, (value) => {
    if (!props.showSearch) return;
    beginPageScrollTransition();
    void resetResultScroll();
    search(String(value || ''));
  });
  watch(
    () => props.keyword,
    (value) => {
      if (props.showSearch) return;
      beginPageScrollTransition();
      void resetResultScroll();
      search(String(value || ''));
    },
  );
  watch(
    () => `${(props.allowedTypes || []).join(',')}:${(props.fileExtensions || []).join(',')}`,
    () => void handleAllowedTypesChange(),
  );

  watch(loading, (value, previous) => {
    if (previous && !value) {
      void finishPageScrollTransition();
      void restorePreparedScrollAnchor();
    }
  });

  watch(
    () => flatOptions.value.length,
    () => void restorePreparedScrollAnchor(),
  );

  watch(
    () => flatOptions.value.length,
    (count) => emit('results-count', count),
    { immediate: true },
  );

  onBeforeUnmount(() => {
    emit('batch-loading', false);
    filterTransitionVersion += 1;
    activeFilterTransition = 0;
    preparedAnchorAwaitingFilterChange = false;
    pendingPageScroll = undefined;
    pendingPreparedScrollAnchor = undefined;
    pageScrollHoldHeight.value = 0;
    reset();
  });

  defineExpose({
    beginPageScrollTransition,
    captureScrollAnchor,
    chooseActive,
    moveActive,
    prepareScrollAnchor,
    scrollToTop,
  });
</script>

<style scoped lang="less">
  .resource-picker-panel {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: none;
    max-height: min(var(--ui-layout-340, 340px), calc(100vh - var(--ui-layout-140, 140px)));
    max-height: min(var(--ui-layout-340, 340px), calc(100dvh - var(--ui-layout-140, 140px)));
    padding: 0;
    box-sizing: border-box;
    overflow: hidden;
  }

  .resource-picker-panel.is-inline {
    width: var(--ui-layout-320, 320px);
    max-width: min(var(--ui-layout-360, 360px), calc(100vw - var(--ui-space-24, 24px)));
    padding: var(--ui-space-6, 6px);
  }

  .resource-picker-panel.is-fill {
    height: 100%;
    max-height: none;
  }

  .resource-picker-panel.is-page-scroll {
    height: auto;
    max-height: none;
    overflow: visible;
    overflow-anchor: none;
  }

  .resource-picker-panel__results {
    display: grid;
    grid-auto-rows: max-content;
    align-content: start;
    gap: var(--ui-space-2, 2px);
    min-height: 0;
    min-width: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .resource-picker-panel.is-fill .resource-picker-panel__results,
  .resource-picker-panel__virtual-list {
    min-height: 0;
    flex: 1;
  }

  .resource-picker-panel.is-multi-select .resource-picker-panel__results {
    gap: var(--ui-space-8, 8px);
  }

  .resource-picker-panel.is-page-scroll .resource-picker-panel__results,
  .resource-picker-panel.is-page-scroll .resource-picker-panel__virtual-list {
    flex: none;
    overflow: visible;
  }

  .resource-picker-panel__virtual-list .resource-picker-panel__item {
    height: 100%;
    min-height: 0;
  }

  .resource-picker-panel__virtual-list .resource-picker-panel__item--scope {
    padding-top: var(--ui-space-6, 6px);
    padding-bottom: var(--ui-space-6, 6px);
  }

  .resource-picker-panel.has-search .resource-picker-panel__results,
  .resource-picker-panel.has-search .resource-picker-panel__virtual-list {
    margin-top: var(--ui-space-8, 8px);
  }

  .resource-picker-panel__batch {
    min-height: var(--ui-layout-34, 34px);
    margin-top: var(--ui-space-8, 8px);
    padding: 0 var(--ui-space-4, 4px) var(--ui-space-7, 7px) var(--ui-space-8, 8px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    border-bottom: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .resource-picker-panel__batch :deep(.b_btn) {
    min-height: var(--ui-layout-27, 27px);
  }

  .resource-picker-panel__group {
    padding: var(--ui-space-7, 7px) var(--ui-space-8, 8px) var(--ui-space-3, 3px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .resource-picker-panel__group:first-child {
    padding-top: var(--ui-space-2, 2px);
  }

  .resource-picker-panel__item {
    width: 100%;
    min-width: 0;
    max-width: 100%;
    height: auto;
    min-height: var(--ui-layout-30, 30px);
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-7, 7px) var(--ui-space-8, 8px);
    overflow: hidden;
    border: 1px solid transparent;
    border-radius: 8px;
    line-height: normal;
    text-align: left;
  }

  .resource-picker-panel__item.b_btn {
    background: transparent;

    &:hover {
      background: var(--hover-background);
    }

    &.is-active {
      border-color: var(--primary-color);
      background: var(--workspace-purple-selected);
      color: var(--primary-color);
      font-weight: 600;
    }

    &.is-multi.is-active {
      border-color: transparent;
      color: var(--text-color);
      background: var(--hover-background);
      box-shadow: inset 2px 0 var(--primary-color);
      font-weight: 500;
    }

    &.is-selected {
      border-color: var(--primary-color);
      color: var(--primary-color);
      background: var(--card-background);
    }

    &.is-multi.is-selected {
      border-color: transparent;
      background: var(--workspace-purple-selected);
    }

    &:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
    }
  }

  .resource-picker-panel__check {
    width: var(--ui-layout-17, 17px);
    height: var(--ui-layout-17, 17px);
    flex: 0 0 var(--ui-layout-17, 17px);
    display: grid;
    place-items: center;
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 5px;
    color: #fff;
    background: var(--card-background);
  }

  .resource-picker-panel__item.is-selected .resource-picker-panel__check {
    border-color: var(--primary-color);
    background: var(--primary-color);
  }

  .resource-picker-panel__group--scope {
    margin-top: var(--ui-space-4, 4px);
    border-top: 1px solid var(--surface-border-color);
  }

  .resource-picker-panel__item--scope {
    min-height: var(--ui-layout-62, 62px);
    padding-top: var(--ui-space-8, 8px);
    padding-bottom: var(--ui-space-8, 8px);
  }

  .resource-picker-panel__pinned-tag {
    flex: 0 0 auto;
    color: var(--info-color, #1c7ed6);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }

  .resource-picker-panel__dot {
    width: 6px;
    height: 6px;
    flex: 0 0 auto;
    border-radius: 50%;
  }

  .resource-picker-panel__scope-icon {
    display: inline-flex;
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--resource-note-color);
    border-radius: 8px;
    color: var(--resource-note-color);
  }

  .resource-picker-panel__copy {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
    min-height: 100%;
    gap: var(--ui-space-3, 3px);
    padding: var(--ui-space-2, 2px) 0;
    text-align: left;
  }

  .resource-picker-panel__copy small {
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 400;
    line-height: 1.3;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .resource-picker-panel__title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
  }

  .resource-picker-panel__hint {
    padding: var(--ui-space-16, 16px) var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }

  .resource-picker-panel__load-error {
    min-height: var(--ui-layout-36, 36px);
    padding: var(--ui-space-5, 5px) var(--ui-space-8, 8px) 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .resource-picker-panel__load-error :deep(.b_btn) {
    min-height: var(--ui-layout-28, 28px);
    flex: 0 0 auto;
  }

  @media (max-width: 767px) {
    .resource-picker-panel {
      width: 100%;
      max-width: none;
    }
  }
</style>
