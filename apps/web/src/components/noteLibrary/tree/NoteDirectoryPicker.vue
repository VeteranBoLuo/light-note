<template>
  <BModalSheet
    v-model:visible="visible"
    :title="t('note.chooseLocation')"
    height="min(var(--ui-layout-640, 640px), 88vh)"
    initial-focus=".tree-picker__search input"
  >
    <TreePicker
      v-model:selected="selected"
      :nodes="nodes"
      tone="note"
      :label="t('note.moveTarget')"
      :search-placeholder="t('note.searchPageTitle')"
      :empty-text="t('note.emptyKnowledgeRoot')"
      :reveal="[initialParentId]"
      :loading="loading"
      :error="error"
      @retry="load"
    />
    <template #footer>
      <BModalActions>
        <template v-if="path" #hint>{{ path }}</template>
        <BButton type="secondary" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="loading || !path" @click="confirmSelection">
          {{ t('note.useLocation') }}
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
  import TreePicker from '@/components/treePicker/TreePicker.vue';
  import { TREE_ROOT_ID, treePickerTrail, type TreePickerNode } from '@/components/treePicker/treePicker';
  import icon from '@/config/icon';
  import { useNoteTreeSource } from './useNoteTreeSource';

  const props = withDefaults(defineProps<{ initialParentId?: string | null }>(), { initialParentId: null });
  const visible = defineModel<boolean>('visible', { default: false });
  const emit = defineEmits<{ selected: [parentId: string | null] }>();
  const { t } = useI18n();
  const { flat, maxDepth, loading, error, load, cancel, toNode } = useNoteTreeSource();
  const selected = ref<string[]>([]);
  const nodes = computed<TreePickerNode[]>(() => [
    { id: TREE_ROOT_ID, depth: 1, label: t('note.knowledgeRoot'), icon: icon.noteTree.root },
    ...flat.value.map((item) => {
      const disabled = Boolean(item.invalidParent) || item.depth >= maxDepth.value;
      return toNode(item, {
        disabled,
        note: disabled ? t('note.locationDepthLimit', { count: maxDepth.value }) : undefined,
      });
    }),
  ]);
  const path = computed(() => {
    const id = selected.value[0];
    if (!id) return '';
    const trail = id === TREE_ROOT_ID ? [] : treePickerTrail(nodes.value, id).map((node) => node.label);
    return [t('note.knowledgeRoot'), ...trail].join(' / ');
  });

  function confirmSelection() {
    const id = selected.value[0];
    if (id) emit('selected', id === TREE_ROOT_ID ? null : id);
  }

  watch(
    [visible, () => props.initialParentId] as const,
    async ([isVisible]) => {
      selected.value = [];
      if (!isVisible) return cancel();
      await load();
      if (error.value || !visible.value) return;
      // 原来选中的页面已删除或不能再放子页面时，回到笔记库顶层。
      const initial = nodes.value.find((node) => node.id === props.initialParentId && !node.disabled);
      selected.value = [initial?.id || TREE_ROOT_ID];
    },
    { immediate: true },
  );
</script>
