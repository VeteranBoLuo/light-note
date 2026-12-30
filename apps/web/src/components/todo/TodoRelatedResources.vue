<template>
  <div class="todo-related">
    <div class="entry">
      <BButton ref="trigger" size="small" :disabled="disabled" :aria-expanded="open" @click="togglePanel">
        <SvgIcon :src="icon.noteDetail.toolbar.link" size="15" />{{ t('inbox.relatedLink') }}
      </BButton>
    </div>
    <section v-if="open" class="picker" :aria-label="t('inbox.relatedLink')" @keydown.esc.stop.prevent="close">
      <div class="query"
        ><label class="sr" :for="searchId">{{ t('inbox.relatedSearch') }}</label
        ><BInput
          :id="searchId"
          ref="inputRef"
          v-model:value="query"
          clearable
          :placeholder="t('inbox.relatedSearch')"
          :aria-label="t('inbox.relatedSearch')"
        >
          <template #prefix><SvgIcon :src="icon.navigation.search" size="15" /></template> </BInput
      ></div>
      <section v-for="group in groups" :key="group.type" class="group" :aria-label="group.label">
        <header>
          <div class="caption"
            ><SvgIcon class="spark" v-if="group.rec" :src="icon.organize.spark" size="15" />
            <strong>{{ group.label }}</strong
            ><small v-if="group.count !== null">{{ t('inbox.relatedCount', { n: group.count }) }}</small>
            <small v-if="group.rec" class="origin">{{ t('inbox.relatedOrigin') }}</small>
          </div>
          <BButton v-if="!term && canRecommend && recKey" type="text" size="small" @click="browse = !browse">
            {{ t(browse ? 'inbox.relatedReturn' : 'inbox.relatedBrowse') }}
          </BButton>
        </header>
        <div v-if="group.rec && stale" class="status" role="status"
          >{{ t('inbox.relatedChanged') }}
          <BButton size="small" type="text" @click="load">{{ t('inbox.relatedUpdate') }}</BButton></div
        >
        <div v-else-if="group.error" class="status" role="status"
          >{{ group.error }}
          <BButton v-if="!group.rec || !quota" size="small" type="text" @click="group.rec ? load() : searchNow(term)">{{
            t('common.retry')
          }}</BButton></div
        >
        <div v-else-if="group.loading" class="status"
          ><BLoading delayed inline :loading="group.rec || !debouncing" :title="t(group.rec ? 'inbox.relatedLoading' : 'common.loading')"
        /></div>
        <div v-else-if="!group.items.length" class="status">{{
          t(group.rec ? 'inbox.relatedEmpty' : 'inbox.relatedNoMatch')
        }}</div>
        <div
          v-for="item in group.items"
          :key="resourceItemKey(item)"
          class="row"
          :class="{ picked: selected.has(resourceItemKey(item)) }"
        >
          <BCheckbox
            controlled
            :checked="selected.has(resourceItemKey(item))"
            :disabled="disabled || (!selected.has(resourceItemKey(item)) && selected.size >= capacity)"
            :aria-label="t('inbox.relatedSelect', { name: item.title })"
            @change="pick(item, $event)"
          />
          <div class="details">
            <BButton class="name" type="text" size="small" @click="openItem(item)">
              <SvgIcon
                :class="item.type"
                :src="item.type === 'todo' ? icon.todoWorkspace.checkSquare : icon.resource[item.type]"
                size="15"
              /><span
                ><template v-for="(part, index) in searchSegments(item.title, group.rec ? '' : term)" :key="index"
                  ><mark v-if="part.highlight">{{ part.text }}</mark
                  ><template v-else>{{ part.text }}</template></template
                ></span
              >
            </BButton>
            <p v-if="reasons.has(resourceItemKey(item))"
              ><b v-if="!group.rec">{{ t('inbox.relatedRecommended') }} · </b
              ><strong>{{ t('inbox.relatedReason.' + reasons.get(resourceItemKey(item))!.kind) }}</strong>
              {{ reasons.get(resourceItemKey(item))!.evidence }}</p
            >
            <p v-else>{{ t('ai.sourceTypes.' + item.type) }}</p>
          </div>
          <BButton
            type="text"
            size="small"
            :aria-label="t('inbox.relatedOpenItem', { name: item.title })"
            @click="openItem(item)"
            >{{ t('inbox.relatedOpen') }}<SvgIcon :src="icon.noteTree.openPage" size="12"
          /></BButton>
        </div>
        <div
          v-if="!group.rec && !group.loading && (group.items.length < manualItems.length || hasMore || loadMoreFailed)"
          class="more"
        >
          <BButton size="small" type="text" :loading="loadingMore" @click="more">{{
            t(loadMoreFailed ? 'common.retry' : 'inbox.relatedMore')
          }}</BButton></div
        >
      </section>
      <footer>
        <BButton
          v-if="selected.size"
          size="small"
          type="text"
          :aria-expanded="showPicked"
          @click="showPicked = !showPicked"
          >{{ t('inbox.relatedSelected', { n: selected.size }) }} ▾</BButton
        >
        <small v-else>{{ t('inbox.relatedSelected', { n: 0 }) }}</small>
        <div
          ><BButton size="small" type="text" @click="close">{{ t('common.cancel') }}</BButton>
          <BButton size="small" type="primary" :disabled="disabled || !selected.size" @click="apply">{{
            t('inbox.relatedApply', { n: selected.size })
          }}</BButton></div
        >
      </footer>
      <div v-if="showPicked && selected.size" class="selection">
        <BButton
          v-for="[id, item] in selected"
          :key="id"
          size="small"
          :aria-label="t('inbox.relatedRemove', { name: item.title })"
          @click="pick(item, false)"
          >{{ item.title }} <SvgIcon :src="icon.common.close" size="12"
        /></BButton>
      </div>
    </section>
    <TodoMaterialPreview v-if="preview" :item="preview" @close="preview = null" @open="openItem" />
  </div>
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, shallowRef, toRef, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { useAiSkillAvailability } from '@/composables/useAiSkillAvailability';
  import {
    resourceItemKey,
    useResourcePickerSearch,
    type ResourcePickerItem,
  } from '@/composables/useResourcePickerSearch';
  import { searchIdentityVersion } from '@/api/searchCache';
  import { getAiSkillPublicErrorMessage } from '@/api/aiSkillApi';
  import { getAiQuotaErrorPresentation } from '@/utils/aiQuotaErrorPresentation';
  import { searchSegments } from '@/utils/globalSearchHighlight';
  import { resolveResourceRoute } from '@/utils/resourceNavigation';
  import useUserStore from '@/store/useUser';
  import { relatedSkillId, useTodoRecommendations } from './useTodoRecommendations';

  const props = defineProps<{
    title: string;
    description: string;
    linked: { type: string; id: string }[];
    todoId?: string;
    disabled?: boolean;
  }>();
  const emit = defineEmits<{ apply: [items: ResourcePickerItem[]]; pending: [count: number] }>();
  const { t } = useI18n();
  const searchId = useId();
  const router = useRouter();
  const user = useUserStore();
  const { available } = useAiSkillAvailability(relatedSkillId);
  const canRecommend = computed(() => available.value && !!user.id && user.role !== 'visitor');
  const {
    key: recKey,
    stale,
    current,
    load,
    reset: resetRecommendations,
  } = useTodoRecommendations(toRef(props, 'title'), toRef(props, 'description'));
  const query = ref(''),
    term = computed(() => query.value.trim()),
    browse = ref(false),
    open = ref(false),
    showPicked = ref(false);
  const trigger = ref<InstanceType<typeof BButton>>(),
    inputRef = ref<InstanceType<typeof BInput>>();
  const selected = ref(new Map<string, ResourcePickerItem>()),
    limit = ref(4);
  const excluded = computed(
    () => new Set([...props.linked.map((item) => item.type + ':' + item.id), 'todo:' + props.todoId]),
  );
  const capacity = computed(() => Math.max(0, 10 - props.linked.length));
  const {
    results,
    loading,
    searchFailed,
    debouncing,
    searchNow,
    search,
    reset: resetSearch,
    hasMore,
    loadMore,
    loadingMore,
    loadMoreFailed,
  } = useResourcePickerSearch({
    allowedTypes: ['bookmark', 'note', 'file', 'todo', 'tag'],
    exhaustive: true,
    singleTypePageSize: 16,
    excludeKeys: () => excluded.value,
  });
  const showManual = computed(() => !!term.value || browse.value || !recKey.value || !canRecommend.value);
  const manualItems = computed(() => results.value.filter((item) => !excluded.value.has(resourceItemKey(item))));
  const visibleManual = computed(() => manualItems.value.slice(0, limit.value));
  const recommended = computed(() =>
    (current.value?.rows || []).filter((item) => !excluded.value.has(resourceItemKey(item))).slice(0, 3),
  );
  const reasons = computed(() => new Map(recommended.value.map((item) => [resourceItemKey(item), item])));
  const quota = computed(() => getAiQuotaErrorPresentation(current.value?.error, t));
  interface Group {
    type: string;
    label: string;
    rec: boolean;
    count: number | null;
    loading: boolean;
    error: string;
    items: ResourcePickerItem[];
  }
  const groups = computed(() => {
    const list: Group[] = [];
    if (showManual.value)
      list.push({
        type: 'search',
        label: t(term.value ? 'inbox.relatedResults' : 'inbox.relatedAll'),
        rec: false,
        count: loading.value || searchFailed.value || hasMore.value ? null : manualItems.value.length,
        loading: loading.value,
        error: searchFailed.value ? t('inbox.relatedSearchError') : '',
        items: loading.value || searchFailed.value ? [] : visibleManual.value,
      });
    if (canRecommend.value && recKey.value && (!browse.value || term.value)) {
      const shown = new Set(list.flatMap((group) => group.items.map(resourceItemKey)));
      const items = recommended.value.filter((item) => !shown.has(resourceItemKey(item)));
      const state = current.value;
      const error = state?.error
        ? quota.value?.message || getAiSkillPublicErrorMessage(state.error) || t('inbox.relatedFailed')
        : '';
      if (!term.value || items.length || stale.value || !state?.rows || !visibleManual.value.length)
        list.push({
          type: 'recommend',
          label: t('inbox.relatedRecommended'),
          rec: true,
          count: state?.rows ? items.length : null,
          error,
          loading: !!state?.loading && !state.rows,
          items,
        });
    }
    return list;
  });
  watch([term, showManual, open], ([value, manual, visible], [old]) => {
    limit.value = 4;
    if (!value && old) browse.value = false;
    if (visible && manual) {
      resetSearch();
      if (value) {
        search(value);
      } else void searchNow('');
    } else resetSearch();
  });
  watch(excluded, (keys) => {
    for (const id of keys) selected.value.delete(id);
    for (const id of [...selected.value.keys()].slice(capacity.value)) selected.value.delete(id);
  });
  watch(
    () => selected.value.size,
    (n) => emit('pending', n),
    { flush: 'sync' },
  );
  function pick(item: ResourcePickerItem, on: boolean) {
    const id = resourceItemKey(item);
    if (!on) selected.value.delete(id);
    else if (!excluded.value.has(id) && selected.value.size < capacity.value) selected.value.set(id, item);
  }
  async function more() {
    if (limit.value >= manualItems.value.length && hasMore.value) await loadMore();
    limit.value += 4;
  }
  const TodoMaterialPreview = defineAsyncComponent(() => import('./TodoMaterialPreview.vue'));
  const preview = shallowRef<ResourcePickerItem | null>(null);
  defineExpose({ openItem });
  function openItem(item: ResourcePickerItem) {
    if (['file', 'bookmark', 'note'].includes(item.type)) {
      preview.value = item;
      return;
    }
    const route = resolveResourceRoute(item);
    if (route) window.open(router.resolve(route).href, '_blank', 'noopener,noreferrer');
  }
  function close() {
    open.value = false;
    selected.value.clear();
    showPicked.value = false;
    query.value = '';
    browse.value = false;
    preview.value = null;
    nextTick(() => trigger.value?.$el?.focus({ preventScroll: true }));
  }
  function togglePanel() {
    if (open.value) {
      close();
      return;
    }
    open.value = true;
    if (canRecommend.value) void load();
    nextTick(() => {
      if (!matchMedia('(max-width: 767px)').matches) inputRef.value?.inputEl?.focus({ preventScroll: true });
    });
  }
  function apply() {
    emit('apply', [...selected.value.values()]);
    close();
  }
  watch(
    searchIdentityVersion,
    () => {
      if (open.value) close();
      resetRecommendations();
    },
    { flush: 'sync' },
  );
  onBeforeUnmount(() => {
    resetSearch();
    resetRecommendations();
    emit('pending', 0);
  });
</script>
<style scoped lang="less">
  .sr {
    position: absolute;
    clip-path: inset(50%);
    /* ui-density-fixed: 读屏标签的裁切区域固定为一个像素。 */
    width: 1px;
    /* ui-density-fixed: 读屏标签的裁切区域固定为一个像素。 */
    height: 1px;
    overflow: hidden;
  }
  .todo-related,
  .details,
  .caption {
    min-width: 0;
  }
  .entry,
  header,
  footer,
  .caption,
  footer > div,
  .selection,
  .status {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  header,
  footer {
    justify-content: space-between;
  }
  .entry {
    justify-content: flex-end;
  }
  small,
  .details p,
  .status {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .entry .b_btn,
  .row > .b_btn,
  .name {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
  }
  .entry .b_btn {
    border: 1px solid transparent;
    transition: none;
  }
  .entry [aria-expanded='true'] {
    color: var(--primary-color);
    border-color: var(--primary-color);
  }
  .picker {
    margin-top: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    overflow: hidden;
    background: var(--card-background);
  }
  .query,
  header,
  .status,
  .selection,
  footer,
  .row {
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
  }
  .query :deep(.input-container) {
    width: 100%;
  }
  header {
    padding-block: var(--ui-space-4, 4px);
  }
  .caption,
  .selection,
  .status {
    flex-wrap: wrap;
  }
  .caption strong {
    font-size: var(--ui-font-14, 14px);
  }
  .caption .spark,
  .details b {
    color: var(--workspace-purple-text);
  }
  header > .b_btn,
  .row > .b_btn {
    flex: none;
    white-space: nowrap;
  }
  .group + .group header,
  footer {
    background: var(--workspace-panel-bg-color);
    border-top: 1px solid var(--surface-divider-color);
  }
  .row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: var(--ui-space-8, 8px);
    align-items: center;
    border-top: 1px solid var(--surface-divider-color);
  }
  .row.picked {
    background: var(--primary-soft-color);
  }
  .details .name {
    max-width: 100%;
    height: auto;
    padding: 0;
    white-space: normal;
    text-align: left;
    justify-content: flex-start;
    font-weight: 600;
    color: var(--workspace-purple-text);
    line-height: 1.5;
  }
  @media (hover: hover) and (pointer: fine) {
    .details .name:not(:disabled):hover {
      opacity: 1;
      background: var(--workspace-purple-selected);
    }
  }
  .name mark {
    color: inherit;
    background: var(--workspace-purple-selected);
    font-weight: 700;
  }
  .name .file {
    color: var(--workspace-file-text);
  }
  .name .note {
    color: var(--workspace-note-text);
  }
  .name .bookmark {
    color: var(--workspace-purple-text);
  }
  .name span,
  .details p {
    overflow-wrap: anywhere;
  }
  .details p {
    margin: var(--ui-space-4, 4px) 0 0;
    line-height: 1.5;
  }
  .details strong {
    color: var(--text-color);
    margin-inline-end: var(--ui-space-4, 4px);
  }
  .more {
    text-align: center;
  }
  .status {
    min-height: var(--ui-layout-40, 40px);
  }
  @media (max-width: 767px) {
    .origin {
      flex-basis: 100%;
    }
    .row {
      padding-inline: var(--ui-space-8, 8px);
    }
  }
</style>
