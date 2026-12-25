import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiBasePost } from '@/http/request';
import type { TreePickerNode } from '@/components/treePicker/treePicker';
import type { NoteTreeItem, NoteTreeQueryResult } from '@/types/noteTree';
import { flattenNoteTree, type FlatNoteTreeItem } from '@/utils/noteTree';
import { getNoteTreePageColor, getNoteTreePageIcon } from '@/utils/noteTreePresentation';

/** 选页面弹窗共用的整棵页面树：每次打开重新读取，旧响应不会覆盖新的一次。 */
export function useNoteTreeSource() {
  const { t } = useI18n();
  const items = ref<NoteTreeItem[]>([]);
  const maxDepth = ref(0);
  const loading = ref(false);
  const error = ref('');
  const flat = computed(() => flattenNoteTree(items.value));
  let sequence = 0;

  function reset(message = '') {
    items.value = [];
    maxDepth.value = 0;
    error.value = message;
  }

  async function load() {
    const current = ++sequence;
    loading.value = true;
    reset();
    try {
      const response = await apiBasePost('/api/note/queryNoteTree', { parentId: null, depth: 'all' }, { silent: true });
      if (current !== sequence) return;
      const data = (response.data || {}) as NoteTreeQueryResult;
      const depth = Number(data.maxDepth);
      if (response.status !== 200) reset(response.msg || t('note.treeLoadFailed'));
      else if (!Number.isInteger(depth) || depth < 1) reset(t('note.treeLoadFailed'));
      else {
        items.value = Array.isArray(data.items) ? data.items : [];
        maxDepth.value = depth;
      }
    } catch {
      if (current === sequence) reset(t('note.treeLoadFailed'));
    } finally {
      if (current === sequence) loading.value = false;
    }
  }

  function cancel() {
    sequence += 1;
    loading.value = false;
  }

  const toNode = (item: FlatNoteTreeItem, state: Pick<TreePickerNode, 'note' | 'disabled'> = {}): TreePickerNode => ({
    id: item.id,
    depth: item.depth,
    label: item.title || t('note.untitled'),
    icon: getNoteTreePageIcon(item.type),
    iconColor: getNoteTreePageColor(item.type),
    count: item.childCount,
    ...state,
  });

  return { items, flat, maxDepth, loading, error, load, cancel, toNode };
}
