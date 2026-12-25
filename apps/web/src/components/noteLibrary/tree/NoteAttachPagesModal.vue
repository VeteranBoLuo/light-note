<template>
  <BModalSheet
    v-model:visible="visible"
    :title="t('note.attachPagesTitle', { title: targetNote?.title || t('note.untitled') })"
    height="min(var(--ui-layout-640, 640px), 88vh)"
    :close-disabled="saving"
    initial-focus=".tree-picker__search input"
  >
    <TreePicker
      v-model:selected="selected"
      :nodes="nodes"
      multiple
      :label="t('note.attachListLabel')"
      :search-placeholder="t('note.searchPageTitle')"
      :empty-text="t('note.attachNoCandidates')"
      :loading="loading"
      :error="error || missingTarget"
      :disabled="saving"
      @retry="load"
    />
    <template #footer>
      <BModalActions>
        <template #hint>{{ t(selected.length ? 'note.attachPagesHint' : 'note.attachMultipleHint') }}</template>
        <BButton type="secondary" :disabled="saving" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="!selected.length" :loading="saving" @click="confirmAttach()">
          {{ selected.length ? t('note.attachConfirmCount', { count: selected.length }) : t('note.attachConfirm') }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
</template>

<script lang="ts" setup>
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import TreePicker from '@/components/treePicker/TreePicker.vue';
  import { treePickerTrail, type TreePickerNode } from '@/components/treePicker/treePicker';
  import { apiBasePost } from '@/http/request';
  import { requestNoteShareExposureConfirmation } from '@/utils/noteShareExposure';
  import { canMoveNoteSubtreeToDepth, collectNoteDescendantIds } from '@/utils/noteTree';
  import { useNoteTreeSource } from './useNoteTreeSource';

  const ATTACH_LIMIT = 100;
  const props = defineProps<{ targetNote: { id: string; title?: string } | null }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const emit = defineEmits<{ attached: [result: any] }>();
  const { t } = useI18n();
  const { items, flat, maxDepth, loading, error, load, cancel, toNode } = useNoteTreeSource();
  const selected = ref<string[]>([]);
  const saving = ref(false);
  const targetId = computed(() => String(props.targetNote?.id || '').trim());
  const target = computed(() => flat.value.find((item) => item.id === targetId.value));
  const missingTarget = computed(() =>
    !loading.value && maxDepth.value && !target.value ? t('note.treeLoadFailed') : '',
  );

  /** 每个页面的子树还向下延伸几层，用来判断移入后是否超出层级上限。 */
  const subtreeDepth = computed(() => {
    const result = new Map<string, number>();
    const stack: string[] = [];
    for (const item of flat.value) {
      stack.length = item.depth - 1;
      stack.forEach((id, index) => result.set(id, Math.max(result.get(id) || 0, item.depth - index - 1)));
      stack.push(item.id);
    }
    return result;
  });
  const nodes = computed<TreePickerNode[]>(() => {
    const list = flat.value.map((item) => toNode(item));
    const descendants = collectNoteDescendantIds(items.value, targetId.value);
    const ancestors = new Set(treePickerTrail(list, targetId.value).map((node) => node.id));
    for (const node of list) {
      if (node.id === targetId.value) node.note = t('note.attachCurrentPage');
      else if (descendants.has(node.id)) node.note = t('note.attachAlreadyInBranch');
      else if (ancestors.has(node.id)) node.note = t('note.attachAncestor');
      else if (
        !canMoveNoteSubtreeToDepth(target.value?.depth || 0, subtreeDepth.value.get(node.id) || 0, maxDepth.value)
      )
        node.note = t('note.moveDepthDisabled', { count: maxDepth.value });
      node.disabled = Boolean(node.note);
    }
    return list;
  });

  watch(selected, (next, previous) => {
    if (next.length <= ATTACH_LIMIT) return;
    selected.value = previous;
    message.warning(t('note.attachLimit', { count: ATTACH_LIMIT }));
  });

  async function confirmAttach(shareExposureAcknowledged = false) {
    if (saving.value || !targetId.value || !selected.value.length) return;
    saving.value = true;
    try {
      const response = await apiBasePost(
        '/api/note/moveNoteNodes',
        {
          ids: selected.value,
          parentId: targetId.value,
          ...(shareExposureAcknowledged ? { shareExposureAcknowledged: true } : {}),
        },
        { silent: true },
      );
      if (response.status !== 200) {
        if (requestNoteShareExposureConfirmation(response, () => confirmAttach(true))) return;
        message.error(response.msg || t('note.moveFailed'));
        return;
      }
      message.success(t('note.attachSuccess', { count: selected.value.length }));
      emit('attached', response.data);
      visible.value = false;
    } catch {
      message.error(t('note.moveFailed'));
    } finally {
      saving.value = false;
    }
  }

  watch(
    [visible, targetId] as const,
    ([isVisible]) => {
      selected.value = [];
      if (isVisible && targetId.value) void load();
      else cancel();
    },
    { immediate: true },
  );
</script>
