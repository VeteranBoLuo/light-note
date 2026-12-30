<template>
  <section class="related-panel">
    <div v-if="total > 1" ref="strip" class="relation-strip">
      <BButton
        v-for="item in visible"
        :key="item.id"
        size="small"
        type="secondary"
        class="relation-choice"
        :aria-pressed="item.id === current.id"
        :title="tagPath(item)"
        @click="choose(item)"
      >
        <SvgIcon :src="item.iconUrl || icon.resource.tag" size="16" aria-hidden="true" />
        <span class="name">{{ item.name }}</span>
        <span class="count">{{ item.sharedCount }}</span>
      </BButton>
      <BPopover v-if="total > visible.length" v-model:open="more" placement="bottom-right" destroy-on-close>
        <BButton size="small" type="secondary" class="relation-more" :aria-expanded="more">
          {{ t('common.more') }}
          <SvgIcon :src="icon.noteTree.chevron" size="12" aria-hidden="true" />
        </BButton>
        <template #content>
          <div class="relation-picker" @keydown.esc="more = false">
            <BInput variant="search" ref="search" v-model:value="keyword" clearable :placeholder="t('tagSpace.searchRelated')" />
            <div ref="options" v-auto-scrollbar class="relation-options" :aria-busy="searching" @scroll="moreChoices">
              <BButton
                v-for="item in matches"
                :inert="(searching && !searchPage) || undefined"
                :key="item.id"
                type="text"
                :aria-pressed="item.id === current.id"
                :title="tagPath(item)"
                @click="choose(item)"
              >
                <SvgIcon :src="item.iconUrl || icon.resource.tag" size="16" aria-hidden="true" />
                <span class="name">{{ tagPath(item) }}</span>
                <span class="count">{{ item.sharedCount }}</span>
              </BButton>
              <BLoading v-if="searchHint" inline loading :title="searchHint" />
              <BButton v-else-if="searchFailed" @click="findTags">{{ t('common.retry') }}</BButton>
              <p v-else-if="!searching && !matches.length" role="status">{{ t('common.noMatch') }}</p>
            </div>
          </div>
        </template>
      </BPopover>
    </div>
    <div class="relation-summary" :inert="replacing || undefined" :class="{ single: total === 1 }">
      <div v-if="total === 1" class="pair">
        <span class="pair-icon"><SvgIcon :src="tag.iconUrl || icon.resource.tag" size="19" aria-hidden="true" /></span>
        <SvgIcon class="link" :src="icon.noteDetail.toolbar.link" size="19" aria-hidden="true" />
        <span class="pair-icon target"
          ><SvgIcon :src="displayed.iconUrl || icon.resource.tag" size="19" aria-hidden="true"
        /></span>
        <strong class="name" :title="tagPath(displayed)">{{ displayed.name }}</strong>
      </div>
      <span v-if="total === 1" class="summary-count">{{
        t('tagSpace.sharedWith', { name: tag.name, count }, count)
      }}</span>
      <strong v-else class="shared-caption" :title="tagPath(displayed)">
        {{ t('tagSpace.sharedTitle') }} <small>{{ count }}</small>
      </strong>
      <BButton type="text" size="small" class="visit" trailing-chevron @click="emit('openTag', displayed.id)">
        {{ t('tagSpace.visitTag') }}
      </BButton>
    </div>
    <div
      ref="list"
      v-auto-scrollbar
      class="shared-list"
      :class="{ refreshing: replacing && listHint }"
      :inert="replacing || undefined"
      :aria-busy="loading"
      @scroll="moreResources"
    >
      <strong v-if="total === 1" class="shared-title">{{ t('tagSpace.sharedTitle') }} {{ count }}</strong>
      <TagSpaceResourceRow
        v-for="item in items"
        :key="item.type + ':' + item.id"
        :item="item"
        :current-tag-id="tag.id"
        :shared-tag-id="displayed.id"
        stream
        sort="updated"
        @open="emit('openResource', $event)"
      />
      <BLoading v-if="listHint && !replacing" inline loading :title="listHint" />
      <div v-else-if="failed" role="alert">
        {{ t('tagSpace.resourcesLoadFailed') }}
        <BButton size="small" @click="load">{{ t('common.retry') }}</BButton>
      </div>
      <p v-else-if="!loading && !items.length" role="status">{{ t('tagSpace.noSharedItems') }}</p>
    </div>
    <BLoading v-if="listHint && replacing" class="shared-loading" inline loading :title="listHint" />
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { mergeTagResources } from './mergeTagResources';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import TagSpaceResourceRow from '@/components/tagSpace/TagSpaceResourceRow.vue';
  import icon from '@/config/icon';
  import {
    RELATED_TAG_PAGE_SIZE,
    fetchTagSpace,
    fetchTagSpaceResources,
    type RelatedTagSummary,
    type TagSpaceSummary,
    type TagSpaceResourceItem,
  } from '@/api/tagSpace';

  const props = defineProps<{
    tag: TagSpaceSummary;
    tags: RelatedTagSummary[];
    directory: TagSpaceSummary[];
    total: number;
    inactive: boolean;
  }>();
  const emit = defineEmits<{ openTag: [id: string]; openResource: [item: TagSpaceResourceItem] }>();
  const selected = defineModel<RelatedTagSummary>('selected');
  const { t } = useI18n();
  const strip = ref<HTMLElement>();
  const options = ref<HTMLElement>();
  const list = ref<HTMLElement>();
  const search = ref<InstanceType<typeof BInput>>();
  const more = ref(false);
  const slots = ref(5);
  const names = computed(() => new Map(props.directory.map((item) => [item.id, item.name])));
  const tagPath = (item: RelatedTagSummary) => names.value.get(item.id) || item.name;
  const current = computed(() => selected.value || props.tags[0]);
  const visible = computed(() => {
    const top = props.tags.slice(0, slots.value);
    if (!top.some((item) => item.id === current.value.id)) top.splice(-1, 1, current.value);
    return top;
  });
  function choose(item: RelatedTagSummary) {
    selected.value = item;
    more.value = false;
  }

  const keyword = ref('');
  const matches = ref<RelatedTagSummary[]>([]);
  const searching = ref(false);
  const searchFailed = ref(false);
  const searchPage = ref(0);
  const timer = ref<number>();
  const searchHint = useLoadingHint(() => more.value && searching.value && !timer.value);
  let searchTotal = 0;
  let searchId = 0;

  async function findTags() {
    timer.value = undefined;
    const id = ++searchId;
    searching.value = true;
    searchFailed.value = false;
    try {
      const result = await fetchTagSpace(props.tag.id, RELATED_TAG_PAGE_SIZE, {
        relatedOrder: 'shared',
        relatedPage: searchPage.value + 1,
        relatedKeyword: keyword.value.trim(),
      });
      if (id !== searchId) return;
      const next = new Map((searchPage.value ? matches.value : []).map((item) => [item.id, item]));
      for (const tag of result.relatedTags) next.set(tag.id, tag);
      matches.value = [...next.values()];
      searchPage.value++;
      searchTotal = result.relatedTotal ?? matches.value.length;
    } catch {
      if (id === searchId) {
        if (!searchPage.value) matches.value = [];
        searchFailed.value = true;
      }
    } finally {
      if (id === searchId) searching.value = false;
    }
  }
  function moreChoices() {
    const el = options.value;
    if (
      el &&
      el.scrollHeight - el.scrollTop < el.clientHeight * 1.5 &&
      !searching.value &&
      !searchFailed.value &&
      searchPage.value * RELATED_TAG_PAGE_SIZE < searchTotal
    )
      void findTags();
  }
  watch([more, keyword, () => props.tags], () => {
    ++searchId;
    window.clearTimeout(timer.value);
    if (!more.value) {
      keyword.value = '';
      return;
    }
    if (options.value) options.value.scrollTop = 0;
    const filter = keyword.value.trim();
    if (!filter) matches.value = [...props.tags];
    searchTotal = props.total;
    searchPage.value = filter ? 0 : 1;
    searchFailed.value = false;
    searching.value = !!filter;
    if (filter) timer.value = window.setTimeout(findTags, 200);
  });
  watch(more, async (open) => {
    if (open) {
      await nextTick();
      search.value?.focus();
    }
  });

  const items = ref<TagSpaceResourceItem[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  // 高亮可以先变，摘要、计数与资料必须同一次提交，避免旧资料挂到新标签下。
  const displayed = ref(current.value);
  const count = ref(current.value.sharedCount || 0);
  const page = ref(0);
  const replacing = computed(() => !page.value && loading.value);
  const listHint = useLoadingHint(() => loading.value && !props.inactive);
  let requestId = 0;
  let hasMore = false;

  async function load() {
    if (loading.value || !hasMore || props.inactive) return;
    const id = ++requestId;
    const target = current.value;
    loading.value = true;
    failed.value = false;
    try {
      const result = await fetchTagSpaceResources({
        id: props.tag.id,
        sharedTagId: target.id,
        page: page.value + 1,
        pageSize: 20,
      });
      if (id !== requestId) return;
      const previous = page.value ? items.value : [];
      const merged = mergeTagResources(previous, result.items);
      if (result.hasMore && (merged.length === previous.length || result.page <= page.value)) {
        throw new Error('Shared resource pagination made no progress');
      }
      if (!page.value && list.value) list.value.scrollTop = 0;
      displayed.value = target;
      items.value = merged;
      count.value = result.total;
      page.value++;
      hasMore = result.hasMore;
    } catch {
      if (id !== requestId) return;
      if (!page.value) {
        displayed.value = target;
        count.value = target.sharedCount || 0;
        items.value = [];
      }
      failed.value = true;
    } finally {
      if (id === requestId) {
        loading.value = false;
        void nextTick(moreResources);
      }
    }
  }
  function moreResources() {
    const el = list.value;
    if (el?.clientHeight && !failed.value && el.scrollHeight - el.scrollTop < el.clientHeight * 1.5) void load();
  }
  watch(
    [() => props.tags, () => current.value.id],
    () => {
      ++requestId;
      loading.value = failed.value = false;
      page.value = 0;
      hasMore = true;
      void load();
    },
    { immediate: true },
  );
  watch(
    () => props.inactive,
    (value) => {
      if (value) more.value = false;
      else if (!page.value && !failed.value) void load();
      else void nextTick(moreResources);
    },
  );
  let observer: ResizeObserver | undefined;
  onMounted(() => {
    if (typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(() => {
      const el = strip.value;
      if (el?.clientWidth) {
        const unit = parseFloat(getComputedStyle(el).fontSize);
        const available = el.clientWidth / unit;
        // 每个选项预留图标、四个汉字及计数，溢出时为“更多”保留空间。
        const capacity = Math.min(5, Math.floor(available / 8));
        slots.value = Math.max(1, capacity < props.total ? Math.min(5, Math.floor((available - 5) / 8)) : capacity);
      }
      moreResources();
    });
    if (strip.value) observer.observe(strip.value);
    if (list.value) observer.observe(list.value);
  });
  onBeforeUnmount(() => {
    observer?.disconnect();
    window.clearTimeout(timer.value);
    ++requestId;
    ++searchId;
  });
</script>
<style scoped lang="less">
  .related-panel,
  .shared-list {
    min-width: 0;
    min-height: 0;
    flex: 1;
  }
  .shared-loading {
    position: absolute;
    right: var(--ui-space-12, 12px);
    bottom: var(--ui-space-12, 12px);
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border-radius: 10px;
    border: 1px solid var(--surface-border-color);
    background: var(--card-background);
    pointer-events: none;
  }
  .shared-list.refreshing {
    opacity: 0.65;
    @media (prefers-reduced-motion: no-preference) {
      transition: opacity 120ms ease 180ms;
    }
  }
  .related-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    padding-top: var(--ui-space-14, 14px);
    font-size: var(--ui-font-14, 14px);
  }
  .relation-strip,
  .relation-summary,
  .pair,
  .shared-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    flex: none;
  }
  .relation-choice.b_btn,
  .relation-more.b_btn,
  .relation-options .b_btn,
  .visit.b_btn {
    height: var(--ui-control-32, 32px);
    font-size: var(--ui-font-13, 13px);
    border-radius: 8px;
  }
  .relation-choice.b_btn,
  .relation-options .b_btn {
    min-width: 0;
    gap: var(--ui-space-6, 6px);
    &[aria-pressed='true'] {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      border-color: currentColor;
    }
  }
  .relation-choice.b_btn {
    max-width: var(--ui-layout-180, 180px);
  }
  .relation-choice > :not(.name),
  .relation-options .b_btn > :not(.name) {
    flex: none;
  }
  .name {
    min-width: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
  }
  .count {
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .relation-picker {
    width: min(var(--ui-layout-280, 280px), 80vw);
    box-sizing: border-box;
    padding: var(--ui-space-8, 8px);
  }
  .relation-options {
    margin-top: var(--ui-space-8, 8px);
    max-height: min(var(--ui-layout-280, 280px), 35vh);
    overflow: auto;
    .b_btn {
      width: 100%;
      justify-content: flex-start;
    }
    .count {
      margin-left: auto;
    }
  }
  .shared-caption small { color: var(--workspace-muted); font-weight: 400; }
  .relation-summary.single {
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    border-radius: 12px;
    background: linear-gradient(
      100deg,
      var(--workspace-purple-selected),
      color-mix(in srgb, var(--workspace-purple-selected) 48%, var(--workspace-content))
    );
  }
  .pair {
    min-width: 0;
    flex: 0 1 auto;
  }
  .pair-icon {
    flex: none;
    display: grid;
    place-items: center;
    color: var(--workspace-tag-text);
  }
  .pair-icon.target {
    color: var(--workspace-purple-text);
  }
  .link,
  .visit.b_btn {
    flex: none;
    color: var(--workspace-purple-text);
  }
  .visit.b_btn {
    margin-left: auto;
  }
  .summary-count {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    white-space: nowrap;
  }
  .relation-summary.single {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: var(--ui-space-4, 4px);
    .pair {
      font-size: var(--ui-font-16, 16px);
    }
    @media (min-width: 768px) {
      .pair-icon {
        width: var(--ui-layout-40, 40px);
        height: var(--ui-layout-40, 40px);
        border-radius: 50%;
        background: var(--workspace-tag-selected);
        &.target {
          background: var(--workspace-content);
        }
      }
      .pair {
        grid-area: 1 / 1 / 3 / 2;
      }
      .pair .name {
        align-self: start;
      }
    }
    .summary-count {
      @media (min-width: 768px) {
        grid-area: 1 / 1 / 3 / 2;
        align-self: end;
        padding-left: calc(2 * var(--ui-layout-40, 40px) + var(--ui-layout-19, 19px) + 3 * var(--ui-space-10, 10px));
      }
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .visit {
      grid-area: 1 / 2 / 3 / 3;
    }
  }
  .shared-list {
    overflow: auto;
    overscroll-behavior: contain;
    @media (min-width: 768px) {
      .tag-space-resource-row {
        min-height: var(--ui-layout-54, 54px);
        padding-block: var(--ui-space-7, 7px);
      }
    }
  }
  .shared-title {
    margin-block: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    &::after {
      content: '';
      border-top: 1px solid var(--workspace-divider);
      flex: 1;
    }
  }
  [role='alert'],
  [role='status'] {
    text-align: center;
    color: var(--desc-color);
    padding: var(--ui-space-14, 14px);
  }
  @media (max-width: 767px) {
    .related-panel {
      // 单独合成可滚动面板，避免移动 WebView 在深色模式下把两侧绘成白块。
      transform: translateZ(0);
    }
    .relation-summary.single {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      padding: var(--ui-space-8, 8px);
      gap: var(--ui-space-4, 4px);
      .pair {
        gap: var(--ui-space-4, 4px);
      }
      .visit {
        grid-area: 1 / 2 / 3 / 3;
        padding-inline: var(--ui-space-4, 4px);
      }
      .summary-count {
        padding: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
    .relation-choice.b_btn, .relation-more.b_btn, .visit.b_btn {
      min-height: var(--ui-control-44, 44px);
    }
    .relation-choice.b_btn {
      flex: 1 1 0;
      padding-inline: var(--ui-space-6, 6px);
      gap: var(--ui-space-4, 4px);
    }
    .relation-strip {
      gap: var(--ui-space-6, 6px);
    }
  }
</style>
