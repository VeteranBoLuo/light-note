<template>
  <BModalSheet
    :visible="true"
    :title="t('bookmarkHierarchy.moveNamedTag', { name: source.shortName || source.name })"
    height="min(var(--ui-layout-640, 640px), 88vh)"
    :close-disabled="saving"
    initial-focus=".tree-picker__search input"
    @update:visible="next => { if (!next) emit('close'); }"
  >
    <TreePicker
      v-model:selected="selected"
      :nodes="nodes"
      :label="t('bookmarkHierarchy.moveTargetList')"
      :search-placeholder="t('bookmarkHierarchy.moveSearch')"
      :reveal="[source.id]"
      :disabled="saving"
    />
    <TreeDestination
      v-model:placement="placement"
      :path="destinationPath"
      :suffix="placement === 'inside' ? '' : t(`treePicker.${placement}Suffix`, { name: targetName })"
      :hint="t('bookmarkHierarchy.movePickHint')"
      :options="placementOptions"
      placeable
      :disabled="saving"
    />
    <template #footer>
      <BModalActions>
        <template v-if="planner.subtreeCount" #hint>
          {{ t('bookmarkHierarchy.moveSubtree', { count: planner.subtreeCount }) }}
        </template>
        <BButton type="secondary" :disabled="saving" @click="emit('close')">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="!destination" :loading="saving" @click="confirm">
          {{ t('treePicker.confirmMove') }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import TreeDestination from '@/components/treePicker/TreeDestination.vue';
  import TreePicker from '@/components/treePicker/TreePicker.vue';
  import { TREE_ROOT_ID, treePickerTrail, type TreePickerNode } from '@/components/treePicker/treePicker';
  import icon from '@/config/icon';
  import type { TagInterface } from '@/config/bookmarkCfg';
  import { bookmarkTagDescendants, bookmarkTagTree } from '@/utils/bookmarkTagTree';
  import { createBookmarkTagMovePlanner, type BookmarkTagMove } from '@/utils/bookmarkTagMove';
  import type { TreeRowDropPosition } from '@/utils/treeRowDrop';

  const props = defineProps<{ source: TagInterface; tags: TagInterface[]; saving: boolean }>();
  const emit = defineEmits<{ close: []; confirm: [move: BookmarkTagMove] }>();
  const { t } = useI18n();
  const placements: TreeRowDropPosition[] = ['inside', 'before', 'after'];
  const planner = computed(() => createBookmarkTagMovePlanner(props.tags, props.source.id));
  const selected = ref<string[]>([]);
  const placement = ref<TreeRowDropPosition>('inside');
  const labelOf = (tag: TagInterface) => tag.shortName || tag.path?.at(-1) || tag.name;

  const nodes = computed<TreePickerNode[]>(() => {
    const { children } = bookmarkTagTree(props.tags);
    const branch = bookmarkTagDescendants(children, props.source.id);
    const currentParentId = props.source.parentId || null;
    const result: TreePickerNode[] = [];
    const add = (id: string | null, depth: number, label: string, iconSrc: string) => {
      const disabled = !placements.some((value) => planner.value.plan(id, value));
      const note =
        id === props.source.id
          ? t('treePicker.moving')
          : id === currentParentId
            ? t('treePicker.current')
            : id && branch.has(id)
              ? t('bookmarkHierarchy.moveDescendant')
              : disabled
                ? t('bookmarkHierarchy.moveDisabled')
                : undefined;
      result.push({ id: id ?? TREE_ROOT_ID, depth, label, icon: iconSrc, note, disabled });
    };
    const visit = (parent: string, depth: number) => {
      for (const tag of children.get(parent) || []) {
        add(tag.id, depth, labelOf(tag), tag.iconUrl || icon.manage_categoryBtn_tag);
        visit(tag.id, depth + 1);
      }
    };
    add(null, 1, t('bookmarkHierarchy.root'), icon.resource.bookmark);
    visit('', 1);
    return result;
  });

  const targetId = computed(() => {
    const id = selected.value[0];
    return id === TREE_ROOT_ID ? null : id;
  });
  const targetName = computed(() => nodes.value.find((node) => node.id === selected.value[0])?.label || '');
  const destination = computed(() =>
    targetId.value === undefined ? null : planner.value.plan(targetId.value, placement.value),
  );
  const destinationPath = computed(() => {
    if (!destination.value) return '';
    const trail = treePickerTrail(nodes.value, destination.value.request.parentId).map((node) => node.label);
    return [t('bookmarkHierarchy.root'), ...trail].join(' / ');
  });
  const placementOptions = computed(() =>
    !targetId.value
      ? []
      : placements.map((value) => ({
          value,
          label: t({ inside: 'bookmarkHierarchy.moveInside', before: 'treePicker.before', after: 'treePicker.after' }[value]),
          disabled: !planner.value.plan(targetId.value!, value),
        })),
  );

  watch(selected, () => {
    if (targetId.value === undefined) return;
    placement.value = placements.find((value) => planner.value.plan(targetId.value!, value)) || 'inside';
  });

  function confirm() {
    if (destination.value && !props.saving) emit('confirm', destination.value.request);
  }
</script>
