import { computed, ref, watch } from 'vue';
import { apiBasePost } from '@/http/request';
import { getCloudFileCategory } from '@/constants/cloudFileCategory';
import { noteContentToHtml, normalizeNoteContentResourceUrls } from '@/utils/common';
import type { TrashItem } from '@/utils/trashPresentation';

export interface TrashPreview {
  noteType?: string;
  content?: string;
  html?: string;
  description?: string;
  checklist?: { text: string; done: boolean }[];
  imageUrl?: string | null;
}

/** 只有正文、清单和原图需要再读一次；书签与其他文件用列表里的信息就够。 */
function needsRequest(item: TrashItem) {
  if (item.resourceType === 'file')
    return getCloudFileCategory({ fileName: item.name, fileType: item.fileType }) === 'image';
  return item.resourceType !== 'bookmark';
}

const hasVisibleContent = (html: string) =>
  /<(?:img|video|audio|iframe|table|input|hr|svg)\b/i.test(html) || !!html.replace(/<[^>]*>|&nbsp;|\s/g, '');

/** 读取当前选中内容的完整预览；切换得快时只采用最后一条的结果。 */
export function useTrashPreview(source: () => TrashItem | null) {
  const preview = ref<TrashPreview | null>(null);
  const loading = ref(false);
  const failed = ref(false);
  const html = computed(() => preview.value?.html || '');
  let sequence = 0;

  async function load() {
    const item = source();
    const current = ++sequence;
    preview.value = null;
    failed.value = false;
    loading.value = Boolean(item && needsRequest(item));
    if (!item || !loading.value) return;
    try {
      const response = await apiBasePost(
        '/api/trash/preview',
        { resourceType: item.resourceType, id: item.id },
        { silent: true, activity: 'background' },
      );
      if (current !== sequence) return;
      if (response.status !== 200 || !response.data) throw new Error('Trash preview request failed');
      const data: TrashPreview = { ...response.data };
      if (item.resourceType === 'note' && data.noteType !== 'drawing') {
        const rendered = await noteContentToHtml(
          normalizeNoteContentResourceUrls(data.content || ''),
          data.noteType || 'html',
        );
        if (current !== sequence) return;
        data.html = hasVisibleContent(rendered) ? rendered : '';
      }
      preview.value = data;
    } catch {
      if (current === sequence) failed.value = true;
    } finally {
      if (current === sequence) loading.value = false;
    }
  }

  watch(
    () => {
      const item = source();
      return item ? `${item.key}:${item.deletedAt}` : '';
    },
    load,
    { immediate: true },
  );

  return { preview, html, loading, failed, retry: load };
}
