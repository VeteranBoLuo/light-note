<template>
  <BModal
    :visible="true"
    :title="t('bookmarkHierarchy.moveTag')"
    :mask-closable="false"
    :close-disabled="saving"
    width="min(var(--ui-layout-600, 600px), 92vw)"
    initial-focus=".bookmark-tag-move-search input"
    @update:visible="next => { if (!next) emit('close'); }"
  >
    <div class="tag-move">
      <div class="tag-move-source">
        <SvgIcon :src="source.iconUrl || icon.manage_categoryBtn_tag" :size="18" aria-hidden="true" />
        <strong :title="source.name">{{ source.name }}</strong>
        <span v-if="planner.subtreeCount">{{ t('bookmarkHierarchy.moveSubtree', { count: planner.subtreeCount }) }}</span>
      </div>
      <BInput
        v-model:value="query"
        class="bookmark-tag-move-search"
        :placeholder="t('bookmarkHierarchy.moveSearch')"
        :aria-label="t('bookmarkHierarchy.moveSearch')"
      >
        <template #prefix><SvgIcon :src="icon.navigation.search" :size="16" aria-hidden="true" /></template>
      </BInput>
      <div class="tag-move-targets" role="group" :aria-label="t('bookmarkHierarchy.moveTargetList')">
        <BButton
          class="tag-move-target tag-move-root"
          :class="{ 'is-selected': selected === null }"
          :aria-pressed="selected === null"
          :disabled="saving || !planner.plan(null, 'inside')"
          @click="selectTarget(null)"
        >
          <SvgIcon :src="icon.resource.bookmark" :size="17" aria-hidden="true" />
          <span>{{ t('bookmarkHierarchy.moveToRoot') }}</span>
          <SvgIcon v-if="selected === null" class="tag-move-check" :src="icon.filterPanel.check" :size="16" aria-hidden="true" />
        </BButton>
        <div v-auto-scrollbar class="tag-move-list">
          <div
            v-for="row in rows"
            :key="row.tag.id"
            class="tag-move-row"
            :style="{ '--tag-move-depth': row.depth }"
          >
            <BButton
              v-if="row.hasChildren"
              class="tag-move-expand"
              type="text"
              :aria-expanded="expanded.has(row.tag.id)"
              :aria-label="t(expanded.has(row.tag.id) ? 'bookmarkHierarchy.collapse' : 'bookmarkHierarchy.expand', { name: row.label })"
              @click="toggleExpanded(row.tag.id)"
            >
              <SvgIcon :class="{ 'is-collapsed': !expanded.has(row.tag.id) }" :src="icon.noteTree.chevron" :size="14" />
            </BButton>
            <span v-else-if="!keyword" class="tag-move-spacer" aria-hidden="true" />
            <BButton
              class="tag-move-target"
              :class="{ 'is-selected': selected === row.tag.id }"
              :aria-pressed="selected === row.tag.id"
              :disabled="saving || !row.available"
              @click="selectTarget(row.tag.id)"
            >
              <SvgIcon :src="row.tag.iconUrl || icon.manage_categoryBtn_tag" :size="17" aria-hidden="true" />
              <span class="tag-move-copy" :title="row.path">
                <strong>{{ row.label }}</strong>
                <span v-if="keyword && row.label !== row.path">{{ row.path }}</span>
              </span>
              <span v-if="!row.available" class="tag-move-unavailable">{{ t('bookmarkHierarchy.moveDisabled') }}</span>
              <SvgIcon v-if="selected === row.tag.id" class="tag-move-check" :src="icon.filterPanel.check" :size="16" aria-hidden="true" />
            </BButton>
          </div>
          <p v-if="keyword && !rows.length" class="tag-move-no-match">{{ t('home.noTagMatch') }}</p>
        </div>
      </div>
      <div v-if="selected != null" class="tag-move-placements" role="group" :aria-label="t('bookmarkHierarchy.parent')">
        <BButton
          v-for="option in placements"
          :key="option.value"
          :class="{ 'is-selected': placement === option.value }"
          :aria-pressed="placement === option.value"
          :disabled="saving || !option.available"
          @click="placement = option.value"
        >{{ t(option.label) }}</BButton>
      </div>
      <p v-if="destination" class="tag-move-preview" aria-live="polite">{{ locationPreview }}</p>
    </div>
    <template #footer>
      <div class="tag-move-actions">
        <BButton :disabled="saving" @click="emit('close')">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="!destination || saving" :loading="saving" @click="confirm">
          {{ t('bookmarkHierarchy.moveConfirm') }}
        </BButton>
      </div>
    </template>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { TagInterface } from '@/config/bookmarkCfg';
  import { bookmarkTagPath, bookmarkTagTree } from '@/utils/bookmarkTagTree';
  import { bookmarkTagMovePositions, createBookmarkTagMovePlanner, normalizeTagPathSearch, type BookmarkTagMove } from '@/utils/bookmarkTagMove';
  import type { TreeRowDropPosition } from '@/utils/treeRowDrop';

  const props = defineProps<{ source: TagInterface; tags: TagInterface[]; saving: boolean }>();
  const emit = defineEmits<{ close: []; confirm: [move: BookmarkTagMove] }>();
  const { t } = useI18n();
  const query = ref('');
  const keyword = computed(() => normalizeTagPathSearch(query.value));
  const tree = computed(() => bookmarkTagTree(props.tags));
  const planner = computed(() => createBookmarkTagMovePlanner(props.tags, props.source.id));
  const selected = ref<string | null>();
  const placement = ref<TreeRowDropPosition>('inside');
  const expanded = ref(new Set<string>());
  let ancestor = props.source.parentId || null;
  while (ancestor && !expanded.value.has(ancestor)) {
    expanded.value.add(ancestor);
    ancestor = tree.value.byId.get(ancestor)?.parentId || null;
  }

  const positionLabel = {
    before: 'bookmarkHierarchy.moveBefore',
    inside: 'bookmarkHierarchy.moveInside',
    after: 'bookmarkHierarchy.moveAfter',
  };
  const placements = computed(() => bookmarkTagMovePositions.map(value => ({
    value,
    label: positionLabel[value],
    available: selected.value !== undefined && Boolean(planner.value.plan(selected.value, value)),
  })));
  const destination = computed(() => selected.value === undefined
    ? null
    : planner.value.plan(selected.value, placement.value));
  const locationPreview = computed(() => {
    const path = destination.value?.path || '';
    const tag = selected.value ? tree.value.byId.get(selected.value) : null;
    const target = tag?.shortName || tag?.name || '';
    if (placement.value === 'before') return t('bookmarkHierarchy.moveBeforePreview', { path, target });
    if (placement.value === 'after') return t('bookmarkHierarchy.moveAfterPreview', { path, target });
    return t('bookmarkHierarchy.movePreview', { path });
  });

  const rows = computed(() => {
    const { byId, children } = tree.value;
    const result: Array<{ tag: TagInterface; label: string; path: string; depth: number; available: boolean; hasChildren: boolean }> = [];
    function visit(parent: string, depth: number) {
      for (const tag of children.get(parent) || []) {
        const label = tag.shortName || tag.path?.at(-1) || tag.name;
        const path = bookmarkTagPath(byId, tag.id).join(' / ');
        const hasChildren = Boolean(children.get(tag.id)?.length);
        if (!keyword.value || normalizeTagPathSearch(path).includes(keyword.value)) {
          result.push({
            tag, label, path,
            depth: keyword.value ? 0 : Math.min(depth, 8),
            hasChildren: !keyword.value && hasChildren,
            available: bookmarkTagMovePositions.some(position => planner.value.plan(tag.id, position)),
          });
        }
        if (hasChildren && (keyword.value || expanded.value.has(tag.id))) visit(tag.id, depth + 1);
      }
    }
    visit('', 0);
    return result;
  });
  watch(keyword, () => {
    if (selected.value && !rows.value.some(row => row.tag.id === selected.value)) selected.value = undefined;
  });

  function toggleExpanded(id: string) {
    if (expanded.value.has(id)) expanded.value.delete(id);
    else expanded.value.add(id);
  }

  function selectTarget(id: string | null) {
    selected.value = id;
    placement.value = (['inside', 'before', 'after'] as const).find(value => planner.value.plan(id, value)) || 'inside';
  }

  function confirm() {
    if (destination.value && !props.saving) emit('confirm', destination.value.request);
  }
</script>

<style scoped lang="less">
  .tag-move {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }
  .tag-move-source {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    background: var(--workspace-panel-bg-color);
  }
  .tag-move-source strong {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tag-move-source span, .tag-move-unavailable, .tag-move-no-match, .tag-move-preview {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .tag-move-targets {
    border-bottom: 1px solid var(--surface-divider-color);
    padding-bottom: var(--ui-space-8, 8px);
  }
  .tag-move-list {
    max-height: min(32vh, var(--ui-layout-260, 260px));
    overflow-y: auto;
  }
  .tag-move-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    padding-inline-start: calc(var(--tag-move-depth) * var(--ui-space-12, 12px));
  }
  .tag-move-target.b_btn {
    display: flex;
    flex: 1 1 0;
    width: 100%;
    min-width: 0;
    min-height: var(--ui-control-36, 36px);
    height: auto;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-7, 7px) var(--ui-space-10, 10px);
    background: transparent;
    border: 1px solid transparent;
    text-align: start;
  }
  .tag-move-root.b_btn { margin-bottom: var(--ui-space-4, 4px); }
  .tag-move-target.b_btn.is-selected, .tag-move-placements .b_btn.is-selected {
    border-color: var(--workspace-purple-stat);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .tag-move-expand.b_btn, .tag-move-spacer {
    flex: 0 0 var(--ui-control-24, 24px);
    width: var(--ui-control-24, 24px);
    min-width: 0;
    padding: 0;
  }
  .tag-move-expand .is-collapsed { transform: rotate(-90deg); }
  .tag-move-copy {
    display: flex;
    flex: 1;
    min-width: 0;
    flex-direction: column;
    align-items: flex-start;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .tag-move-copy > span { color: var(--desc-color); font-size: var(--ui-font-12, 12px); }
  .tag-move-check { margin-inline-start: auto; color: var(--workspace-purple-text); }
  .tag-move-placements, .tag-move-actions {
    display: flex;
    gap: var(--ui-space-8, 8px);
  }
  .tag-move-placements .b_btn {
    flex: 1 1 0;
    min-width: 0;
  }
  .tag-move-preview, .tag-move-no-match {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .tag-move-actions {
    justify-content: flex-end;
    padding: var(--ui-space-4, 4px) var(--ui-space-20, 20px) var(--ui-space-16, 16px);
  }
</style>
