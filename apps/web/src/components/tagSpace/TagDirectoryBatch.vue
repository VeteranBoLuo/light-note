<template>
  <div class="batch-tools" :class="{ mobile }">
    <BCheckbox v-if="active" v-model="onlyEmpty" :disabled="busy">{{ t('tagSpace.onlyEmpty') }}</BCheckbox>
    <span v-else-if="mobile">{{ t('tagSpace.allTags') }} <strong>{{ total }}</strong></span>
    <span v-else>{{ t('tagSpace.directoryTopics') }}</span>
    <BBatchToggle
      v-if="!readOnly && tags.length"
      size="small"
      :active="active"
      :disabled="busy || (!active && disabled)"
      @click="toggleBatch"
    />
  </div>
  <slot name="search" />
  <template v-if="active">
    <p v-if="onlyEmpty" class="empty-hint">{{ t('tagSpace.emptyHint') }}</p>
    <div v-auto-scrollbar class="batch-tree" :class="{ mobile }">
      <div v-if="!rows.length" class="batch-empty" role="status">
        <SvgIcon :src="icon.resource.tag" :size="24" aria-hidden="true" />
        {{ t(onlyEmpty && !keyword.trim() ? 'tagSpace.noEmpty' : 'tagSpace.noMatchTitle') }}
        <BButton type="text" @click="showAll">{{ t('tagSpace.clearFilters') }}</BButton>
      </div>
      <DirectoryRows v-else v-slot="{ item, guides, expandable }" :branches="groups">
        <TagDirectoryBranch
          :label="item.name"
          :guides="guides"
          :selected="picked.has(item.id)"
          :depth="guides.length"
          :hierarchical="!flat && hasHierarchy"
          :expandable="expandable"
          :expanded="expanded.has(item.id)"
          :mobile="mobile"
          @toggle="toggleBranch(item.id)"
        >
          <BCheckbox
            v-range-select="{ controller: range, key: item.id }"
            class="pick"
            :class="{ current: item.id === currentId }"
            :title="item.name"
            :aria-label="item.name"
            :checked="picked.has(item.id)"
            :disabled="busy || disabled"
            controlled
            @change="toggleItem(item.id)"
          >
            <SvgIcon :src="item.iconUrl || icon.resource.tag" :size="mobile ? 18 : 15" aria-hidden="true" />
            <span class="pick-name">
              <span>{{ flat && !mobile ? item.name : item.shortName || item.name }}</span>
              <small v-if="mobile">{{ rowSummary(item) }}</small>
            </span>
            <span class="pick-count">{{ item.counts.total || (!mobile && extraCount(item)) || 0 }}</span>
          </BCheckbox>
        </TagDirectoryBranch>
      </DirectoryRows>
    </div>
    <div class="batch-footer" :class="{ mobile }">
      <RangeSelectionHint :controller="range" />
      <div v-if="hidden" class="batch-notice" role="status">
        <span>{{ t(flat ? 'tagSpace.hiddenPicks' : 'tagSpace.foldedPicks', { count: hidden }) }}</span>
        <BButton size="small" type="text" :disabled="blocked" @click="showAll">{{ t('tagSpace.showPicks') }}</BButton>
      </div>
      <div class="batch-bar">
        <BCheckbox
          controlled
          :disabled="!scopeSelection.ids.length || blocked"
          :aria-label="t('tagSpace.pickMatching')"
          :checked="scopeSelection.checked"
          :indeterminate="scopeSelection.partial"
          @change="toggleAll"
        >{{ t('common.selectAll') }}</BCheckbox>
        <BButton type="text" size="small" :disabled="!picked.size || blocked" @click="review = true">
          {{ t('tagSpace.picked', { count: picked.size }) }}
          <SvgIcon v-if="picked.size" :src="icon.noteTree.chevron" :size="12" aria-hidden="true" />
        </BButton>
        <RangeSelectionToggle v-if="mobile" :controller="range" />
        <BButton
          type="ghost"
          tone="danger"
          size="inline"
          :disabled="!picked.size || blocked || deleteDisabled"
          :loading="busy"
          :leading-icon="icon.toolbox.delete"
          @click="preview"
        >{{ t('common.delete') }}</BButton>
      </div>
      <p v-if="range.hintKey" role="status">{{ t(range.hintKey) }}</p>
    </div>
    <BModal v-model:visible="review" width="min(var(--ui-layout-420, 420px), 92vw)" :title="t('tagSpace.reviewPicks', { count: picked.size })">
      <div v-auto-scrollbar class="batch-review">
        <BCheckbox
          v-for="item in selectedTags"
          :key="item.id"
          controlled
          checked
          @change="toggleItem(item.id)"
        >{{ item.name }}</BCheckbox>
      </div>
      <template #footer>
        <div class="batch-review-actions">
          <BButton type="text" :disabled="!picked.size" @click="picked = new Set()">{{ t('tagSpace.clearPicks') }}</BButton>
          <BButton type="primary" @click="review = false">{{ t('tagSpace.done') }}</BButton>
        </div>
      </template>
    </BModal>
  </template>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { MAX_EXPLICIT_RESOURCE_SELECTION } from '@lightnote/shared/resource-selection';
  import type { TagSpaceSummary } from '@/api/tagSpace';
  import { useTagDeletion } from '@/composables/useTagDeletion';
  import { mergeRangeSelection, useRangeSelection } from '@/composables/useRangeSelection';
  import { useTagDirectoryTree } from '@/composables/useTagDirectoryTree';
  import { vRangeSelect } from '@/directives/rangeSelection';
  import { directoryBranches } from '@/utils/directoryGuides';
  import { batchSelectionScope, filterBatchTags } from './tagBatchSelection';
  import DirectoryRows from '@/components/workspace/DirectoryRows.vue';
  import TagDirectoryBranch from './TagDirectoryBranch.vue';
  import RangeSelectionHint from '@/components/resourceActions/RangeSelectionHint.vue';
  import RangeSelectionToggle from '@/components/resourceActions/RangeSelectionToggle.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{
    tags: TagSpaceSummary[];
    currentId: string;
    openBranches: Set<string>;
    total?: number;
    mobile?: boolean;
    readOnly?: boolean;
    disabled?: boolean;
    deleteDisabled?: boolean;
    scope: string;
  }>();
  const emit = defineEmits<{ deleted: [ids: string[]]; refresh: [] }>();
  const active = defineModel<boolean>('active', { required: true });
  const keyword = defineModel<string>('keyword', { required: true });
  const busy = defineModel<boolean>('busy', { default: false });
  const { t } = useI18n();
  const picked = ref(new Set<string>());
  const review = ref(false);
  const onlyEmpty = ref(false);
  const flat = computed(() => onlyEmpty.value || !!keyword.value.trim());
  const { tree, visibleTree, expanded, toggleBranch, expandTagPath, hasHierarchy } = useTagDirectoryTree({
    tags: () => props.tags,
    keyword: () => '',
    activeId: () => props.currentId,
  });
  const matches = computed(() => flat.value
    ? filterBatchTags(props.tags, keyword.value, new Set(tree.value.children.keys()), onlyEmpty.value)
    : props.tags);
  const rows = computed(() => flat.value ? matches.value : visibleTree.value.rows);
  const scopeSelection = computed(() => batchSelectionScope(matches.value, picked.value));
  const groups = computed(() => flat.value ? directoryBranches(rows.value, () => false) : visibleTree.value.groups);
  const selectedTags = computed(() => props.tags.filter(tag => picked.value.has(tag.id)));
  const visibleCount = computed(() => rows.value.filter(tag => picked.value.has(tag.id)).length);
  const hidden = computed(() => picked.value.size - visibleCount.value);
  const range = useRangeSelection({
    active: () => active.value && !review.value,
    mobile: () => !!props.mobile,
    blocked: () => !!props.disabled || busy.value,
    groups: () => [{ id: 'default', keys: rows.value.map(tag => tag.id) }],
    scope: () => JSON.stringify([props.scope, keyword.value, onlyEmpty.value]),
    apply: include,
    desktopRange: { selected: () => picked.value, replace: include },
  });
  const blocked = computed(() => props.disabled || busy.value || range.selecting);
  const requestDeletion = useTagDeletion(busy);
  let session = 0;

  function extraCount(item: TagSpaceSummary) {
    if (item.todoCounts?.total) return t('tagSpace.todo') + ' ' + item.todoCounts.total;
    if (item.formCount) return t('tagSpace.form') + ' ' + item.formCount;
    return item.hasStoredLinks ? t('tagSpace.otherLinks') : '';
  }

  function rowSummary(item: TagSpaceSummary) {
    const metrics = (['bookmark', 'note', 'file'] as const)
      .filter(key => item.counts[key]).map(key => t('tagSpace.' + key) + ' ' + item.counts[key]);
    const parent = flat.value && item.parentId && tree.value.byId.get(item.parentId);
    if (parent) metrics.unshift(t('tagSpace.parentLabel', { name: parent.name }));
    return metrics.join(' · ') || extraCount(item) || t('tagSpace.noLinks');
  }

  function include(keys: readonly string[], previous?: ReadonlySet<string>) {
    const next = mergeRangeSelection(picked.value, keys, previous);
    if (next.size > MAX_EXPLICIT_RESOURCE_SELECTION) {
      message.warning(t('tagSpace.pickLimit', { count: MAX_EXPLICIT_RESOURCE_SELECTION }));
      return false;
    }
    picked.value = next;
    return true;
  }

  function toggleItem(id: string) {
    if (!picked.value.delete(id) && include([id]) && !flat.value && tree.value.children.has(id)) {
      expanded.value.add(id);
    }
  }

  function toggleAll(checked: boolean) {
    if (checked) include(scopeSelection.value.ids);
    else {
      const next = new Set(picked.value);
      for (const id of scopeSelection.value.ids) next.delete(id);
      picked.value = next;
    }
  }

  function showAll() {
    onlyEmpty.value = false;
    keyword.value = '';
    for (const id of picked.value) expandTagPath(tree.value.byId.get(id)?.parentId);
  }

  function reset() {
    session++;
    active.value = false;
    review.value = false;
    onlyEmpty.value = false;
    busy.value = false;
    picked.value.clear();
  }

  function toggleBatch() {
    if (active.value) return reset();
    expanded.value = new Set(props.openBranches);
    active.value = true;
  }

  watch(() => [props.scope, props.currentId, props.readOnly], reset);
  watch(active, value => {
    if (!value && (picked.value.size || onlyEmpty.value || review.value)) reset();
  });
  watch(() => picked.value.size, count => {
    if (!count) review.value = false;
  });
  watch(() => props.tags, () => {
    if (active.value && selectedTags.value.length !== picked.value.size) reset();
  });
  onDeactivated(reset);
  onBeforeUnmount(reset);

  function preview() {
    if (blocked.value || props.deleteDisabled || !active.value || props.readOnly || !picked.value.size) return;
    const ids = [...picked.value];
    const request = session;
    void requestDeletion({
      ids,
      isCurrent: () => request === session && active.value && !props.disabled && !props.deleteDisabled && !props.readOnly &&
        picked.value.size === ids.length && ids.every(id => picked.value.has(id)),
      matches: impact => impact.tags.every(tag => tree.value.byId.get(tag.id)?.name === tag.name),
      onChanged: () => emit('refresh'),
      onDeleted: confirmed => {
        reset();
        keyword.value = '';
        emit('deleted', confirmed);
      },
    });
  }
</script>

<style scoped lang="less">
  .batch-tools, .batch-bar, .batch-notice, .batch-review-actions {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    :deep(.b-checkbox__label) { font-size: inherit; }
    .b-checkbox:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
  }
  .batch-tools {
    margin: var(--ui-space-4, 4px) 0 var(--ui-space-8, 8px);
    > span { padding-inline-start: var(--ui-space-7, 7px); font-weight: 600; }
    strong { color: var(--text-color); }
    &.mobile {
      padding: 0 var(--ui-space-16, 16px);
      font-size: var(--ui-font-14, 14px);
      > span { padding: 0; }
    }
  }
  .empty-hint, .batch-footer p {
    margin: 0;
    color: var(--desc-color);
    padding: 0 var(--ui-space-4, 4px) var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
  }
  .batch-tools.mobile + .empty-hint { padding-inline: var(--ui-space-20, 20px); }
  .batch-tree {
    flex: 1;
    min-height: 0;
    overflow: auto;
    &.mobile {
      --directory-gap: var(--ui-space-6, 6px);
      border-top: 1px solid var(--surface-divider-color);
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    }
  }
  .batch-empty {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-24, 24px) 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .pick {
    display: flex;
    min-height: var(--ui-control-34, 34px);
    padding: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    padding-inline-start: calc(var(--ui-space-5, 5px) + var(--tag-directory-row-offset, 0px));
    box-sizing: border-box;
    border: 1px solid transparent;
    border-radius: 8px;
    :deep(.b-checkbox__label) {
      min-width: 0;
      flex: 1;
      display: flex;
      gap: var(--ui-space-6, 6px);
      align-items: center;
      font-size: var(--ui-font-13, 13px);
    }
    :deep(.icon-base64) { flex: none; color: var(--resource-tag-color); }
    &:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
    &.current { border-color: var(--chip-tag-border); }
    &:hover { background: var(--workspace-hover); }
    &.is-checked {
      background: var(--workspace-purple-selected);
      :deep(.b-checkbox__label), .pick-count { color: var(--workspace-purple-text); font-weight: 550; }
    }
  }
  .pick-name {
    min-width: 0;
    flex: 1;
    > span, small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    small { margin-top: var(--ui-space-3, 3px); color: var(--desc-color); font-size: var(--ui-font-12, 12px); }
  }
  .pick-count { font-size: var(--ui-font-12, 12px); color: var(--desc-color); font-variant-numeric: tabular-nums; }
  .mobile .pick {
    min-height: var(--ui-control-60, 60px);
    :deep(.b-checkbox__label) { font-size: var(--ui-font-15, 15px); gap: var(--ui-space-10, 10px); }
  }
  .batch-footer {
    flex: none;
    position: relative;
    padding-top: var(--ui-space-8, 8px);
    border-top: 1px solid var(--surface-divider-color);
    &.mobile {
      padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
      padding-bottom: max(var(--ui-space-12, 12px), env(safe-area-inset-bottom));
      .batch-bar { font-size: var(--ui-font-14, 14px); }
      .batch-bar .b_btn, .batch-bar .b-checkbox, .batch-notice .b_btn {
        box-sizing: border-box;
        min-height: var(--ui-control-40, 40px);
      }
    }
  }
  .batch-notice {
    margin-bottom: var(--ui-space-6, 6px);
    border-radius: 8px;
    background: var(--workspace-purple-selected);
    padding-inline: var(--ui-space-6, 6px);
    color: var(--workspace-purple-text);
  }
  .batch-bar, .batch-notice {
    gap: var(--ui-space-2, 2px);
    .b_btn { padding-inline: var(--ui-space-4, 4px); font-size: inherit; gap: var(--ui-space-3, 3px); }
    .b-checkbox { padding-inline: var(--ui-space-2, 2px); }
  }
  .batch-bar .b_btn:last-child { margin-inline-start: auto; }
  .batch-bar .b_btn:first-of-type { margin-inline: auto; }
  .mobile .batch-bar .b_btn { margin-inline: 0; }
  .batch-review {
    max-height: 50vh;
    overflow: auto;
    .b-checkbox { display: flex; min-height: var(--ui-control-40, 40px); overflow-wrap: anywhere; }
  }
  .batch-review-actions { padding: 0 var(--ui-space-16, 16px) var(--ui-space-16, 16px); }
</style>
