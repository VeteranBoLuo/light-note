<template>
  <BModalSheet
    v-model:visible="visible"
    :title="title"
    height="min(var(--ui-layout-640, 640px), 88vh)"
    :close-disabled="saving"
    initial-focus=".tree-picker__search input"
  >
    <TreePicker
      v-model:selected="selected"
      :nodes="nodes"
      tone="note"
      :label="t('note.moveTarget')"
      :search-placeholder="t('note.searchPageTitle')"
      :empty-text="t('note.emptyKnowledgeRoot')"
      :reveal="planner.movingIds"
      :loading="loading"
      :error="error"
      :disabled="saving"
      @retry="load"
    />
    <TreeDestination
      v-if="!loading && !error"
      v-model:placement="placement"
      :path="destinationPath"
      :suffix="destinationSuffix"
      :hint="t(isBatchMove ? 'note.moveBatchPickHint' : 'note.movePickHint')"
      :options="placementOptions"
      :placeable="!isBatchMove"
      :disabled="saving"
    />
    <template #footer>
      <BModalActions>
        <template v-if="scopeHint" #hint>{{ scopeHint }}</template>
        <BButton type="secondary" :disabled="saving" @click="visible = false">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" :disabled="!destination" :loading="saving" @click="confirmMove()">
          {{ t('treePicker.confirmMove') }}
        </BButton>
      </BModalActions>
    </template>
  </BModalSheet>
</template>

<script lang="ts" setup>
  import { computed, ref, watch } from 'vue';
  import { useResourceSelectionStore, type SelectionOperation } from '@/store/resourceSelection';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import TreeDestination from '@/components/treePicker/TreeDestination.vue';
  import TreePicker from '@/components/treePicker/TreePicker.vue';
  import { TREE_ROOT_ID, treePickerTrail, type TreePickerNode } from '@/components/treePicker/treePicker';
  import icon from '@/config/icon';
  import { apiBasePost } from '@/http/request';
  import { recordNoteTreeProductEvent } from '@/api/noteTreeTelemetry';
  import { bookmarkStore } from '@/store';
  import { requestNoteShareExposureConfirmation } from '@/utils/noteShareExposure';
  import { createNoteMovePlanner, type NoteMovePlacement } from '@/utils/noteTree';
  import { useNoteTreeSource } from './useNoteTreeSource';

  const props = withDefaults(
    defineProps<{ note?: any | null; notes?: any[]; selectionOperation?: SelectionOperation | null }>(),
    {
      note: null,
      selectionOperation: null,
      notes: () => [],
    },
  );
  const selectionStore = useResourceSelectionStore();
  const operationValid = (op = props.selectionOperation) => !op || selectionStore.isCurrent(op);
  const visible = defineModel<boolean>('visible', { default: false });
  const emit = defineEmits<{ moved: [result: any] }>();
  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const { items, maxDepth, loading, error, load, cancel, toNode } = useNoteTreeSource();
  const selected = ref<string[]>([]);
  const placement = ref<NoteMovePlacement>('inside');
  const saving = ref(false);

  const placements: NoteMovePlacement[] = ['inside', 'before', 'after'];
  const isBatchMove = computed(() => props.notes.length > 0);
  const movingNotes = computed(() => (isBatchMove.value ? props.notes : props.note ? [props.note] : []));
  const planner = computed(() => createNoteMovePlanner(items.value, movingNotes.value, maxDepth.value));
  const title = computed(() =>
    isBatchMove.value
      ? t('note.moveCountTitle', { count: planner.value.movingIds.length })
      : t('note.moveNamedTitle', { title: props.note?.title || t('note.untitled') }),
  );
  const nodes = computed<TreePickerNode[]>(() => {
    if (loading.value) return [];
    const { flat, moving, descendants, currentParentId, plan } = planner.value;
    const root: TreePickerNode = {
      id: TREE_ROOT_ID,
      depth: 1,
      label: t('note.knowledgeRoot'),
      icon: icon.noteTree.root,
      note: currentParentId === null ? t('treePicker.current') : undefined,
      disabled: !plan(null, 'inside'),
    };
    return [
      root,
      ...flat.map((item) => {
        const disabled = !placements.some((value) => plan(item.id, value));
        const note = moving.has(item.id)
          ? t('treePicker.moving')
          : descendants.has(item.id)
            ? t('note.movingDescendant')
            : item.id === currentParentId
              ? t('treePicker.current')
              : disabled
                ? t('note.moveDepthDisabled', { count: maxDepth.value })
                : undefined;
        return toNode(item, { note, disabled });
      }),
    ];
  });

  const targetId = computed(() => selected.value[0]);
  const targetNoteId = computed(() => (targetId.value === TREE_ROOT_ID ? null : targetId.value));
  const targetTitle = computed(() => nodes.value.find((node) => node.id === targetId.value)?.label || '');
  const destination = computed(() =>
    targetNoteId.value === undefined ? null : planner.value.plan(targetNoteId.value, placement.value),
  );
  const placementOptions = computed(() =>
    isBatchMove.value || !targetNoteId.value
      ? []
      : placements.map((value) => ({
          value,
          label: t({ inside: 'note.moveInside', before: 'treePicker.before', after: 'treePicker.after' }[value]),
          disabled: !planner.value.plan(targetNoteId.value!, value),
        })),
  );
  const destinationPath = computed(() => {
    if (!destination.value) return '';
    const trail = treePickerTrail(nodes.value, destination.value.parentId).map((node) => node.label);
    return [t('note.knowledgeRoot'), ...trail].join(' / ');
  });
  const pinHint = computed(() => {
    const { single, currentParentId } = planner.value;
    if (!single || isBatchMove.value || !destination.value) return '';
    const target = planner.value.flat.find((item) => item.id === targetNoteId.value);
    const nextPinned =
      placement.value === 'inside'
        ? destination.value.parentId === currentParentId && single.isTop
        : Boolean(target?.isTop);
    if (nextPinned === Boolean(single.isTop)) return '';
    return t(nextPinned ? 'note.moveWillPin' : 'note.moveWillUnpin');
  });
  const destinationSuffix = computed(() => {
    const order =
      placement.value === 'inside' ? '' : t(`treePicker.${placement.value}Suffix`, { name: targetTitle.value });
    return order + pinHint.value;
  });
  const scopeHint = computed(() =>
    planner.value.descendants.size ? t('note.moveWithDescendants', { count: planner.value.descendants.size }) : '',
  );

  watch(selected, () => {
    if (targetNoteId.value === undefined) return;
    placement.value = placements.find((value) => planner.value.plan(targetNoteId.value!, value)) || 'inside';
  });

  async function confirmMove(shareExposureAcknowledged = false) {
    const target = destination.value;
    if (!visible.value || saving.value || !target) return;
    const operation = props.selectionOperation;
    if (!operationValid(operation)) return;
    const { flat, movingIds, moving, descendants } = planner.value;
    const affectedCount = new Set([...moving, ...descendants]).size;
    const startedAt = Date.now();
    const telemetryBase = {
      surface: (bookmark.isMobile ? 'mobile' : 'desktop') as 'mobile' | 'desktop',
      depth: target.depth,
      childCount: Math.max(0, Number(flat.find((item) => item.id === target.parentId)?.childCount || 0)),
      subtreeSize: affectedCount,
    };
    saving.value = true;
    try {
      const response = await apiBasePost(
        isBatchMove.value ? '/api/note/moveNoteNodes' : '/api/note/moveNoteNode',
        {
          ...(isBatchMove.value
            ? { ids: movingIds, parentId: target.parentId }
            : { id: movingIds[0], parentId: target.parentId, previousId: target.previousId, nextId: target.nextId }),
          ...(shareExposureAcknowledged ? { shareExposureAcknowledged: true } : {}),
        },
        { silent: true },
      );
      if (!operationValid(operation)) return;
      if (response.status !== 200) {
        if (
          requestNoteShareExposureConfirmation(response, () => {
            if (operationValid(operation)) void confirmMove(true);
          })
        )
          return;
        void recordNoteTreeProductEvent('note_tree_move_rejected', {
          ...telemetryBase,
          durationMs: Date.now() - startedAt,
          result:
            response.status === 409 || String(response.data?.code || '').includes('CONFLICT') ? 'conflict' : 'rejected',
        });
        message.error(response.msg || t('note.moveFailed'));
        return;
      }
      message.success(
        isBatchMove.value
          ? t('note.moveBatchSuccess', { count: Number(response.data?.affectedCount || affectedCount) })
          : placement.value === 'before'
            ? t('note.moveBeforeSuccess', { title: targetTitle.value })
            : placement.value === 'after'
              ? t('note.moveAfterSuccess', { title: targetTitle.value })
              : t('note.moveSuccess'),
      );
      void recordNoteTreeProductEvent('note_tree_node_moved', {
        ...telemetryBase,
        durationMs: Date.now() - startedAt,
        result: 'success',
      });
      emit('moved', response.data);
      visible.value = false;
    } catch {
      void recordNoteTreeProductEvent('note_tree_move_rejected', {
        ...telemetryBase,
        durationMs: Date.now() - startedAt,
        result: 'failed',
      });
      message.error(t('note.moveFailed'));
    } finally {
      saving.value = false;
    }
  }

  watch(
    [visible, () => planner.value.movingIds.join(',')] as const,
    ([isVisible]) => {
      selected.value = [];
      if (isVisible) void load();
      else cancel();
    },
    { immediate: true },
  );
</script>
