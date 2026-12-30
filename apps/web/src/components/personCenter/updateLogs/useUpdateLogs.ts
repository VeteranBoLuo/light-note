import { computed, shallowRef, ref, watch } from 'vue';
import { listManagedUpdateLogs, listUpdateLogs, type UpdateLogItem } from '@/api/updateLogApi';
import { useUserStore } from '@/store';
import { createPublicListReader } from '../publicList';
import { noteContentToHtml } from '@/utils/common';
import { groupUpdateLogs, prepareUpdateLogHtml } from '@/utils/updateLogReading';

const usePublishedLogs = createPublicListReader<UpdateLogItem>(async () => {
  const response = await listUpdateLogs();
  if (response.status !== 200 || !Array.isArray(response.data?.items)) throw new Error('CHANGELOG_LIST_FAILED');
  return response.data.items.filter((item: UpdateLogItem) => item.status !== 'draft');
});

/** 更新日志列表。公开内容与登录身份无关，只有 Root 身份变化时才需要重新读取。 */
export function useUpdateLogs() {
  const user = useUserStore();
  const published = usePublishedLogs();
  const isRoot = computed(() => user.role === 'root');
  const items = shallowRef<UpdateLogItem[]>([]);
  const loading = ref(false);
  const loaded = ref(false);
  const failed = ref(false);
  let sequence = 0;

  async function load() {
    const current = ++sequence;
    failed.value = false;
    const cached = !isRoot.value && published.peek();
    if (cached) {
      items.value = cached;
      loaded.value = true;
      loading.value = false;
      return;
    }
    // 仅普通用户可复用公开版本。管理目录可能有草稿，每次单独读取。
    const previous = !isRoot.value && published.preview();
    if (previous) items.value = previous;
    loading.value = true;
    try {
      const managed = isRoot.value ? await listManagedUpdateLogs() : null;
      if (current !== sequence) return;
      const result = managed?.status === 200 ? managed.data?.items : await published.load();
      if (current !== sequence) return;
      items.value = Array.isArray(result) ? result : [];
      loaded.value = true;
    } catch (error) {
      if (current !== sequence) return;
      console.error(error);
      failed.value = true;
    } finally {
      if (current === sequence) loading.value = false;
    }
  }

  watch(
    isRoot,
    (root) => {
      // 管理列表含草稿，失去 Root 身份时立即移除；公开内容可以继续显示，不必清空重来。
      if (!root) items.value = items.value.filter((item) => item.status !== 'draft');
      void load();
    },
    { immediate: true },
  );

  return { isRoot, items, groups: computed(() => groupUpdateLogs(items.value)), loading, loaded, failed, load };
}

export interface RenderedUpdateLog {
  item: UpdateLogItem;
  keyword: string;
  html: string;
  sections: string[];
}

/** 只渲染正在看的这一版。标题和正文一起换，避免新标题配旧正文。 */
export function useRenderedUpdateLog(source: () => UpdateLogItem | undefined, keyword: () => string = () => '') {
  const rendered = shallowRef<RenderedUpdateLog>();
  let sequence = 0;
  watch(
    [source, keyword],
    async ([item, term]) => {
      const current = ++sequence;
      if (!item) {
        rendered.value = undefined;
        return;
      }
      const html = item.contentMarkdown.trim() ? await noteContentToHtml(item.contentMarkdown, 'markdown') : '';
      if (current === sequence) rendered.value = { item, keyword: term, ...prepareUpdateLogHtml(html, term) };
    },
    { immediate: true },
  );
  return rendered;
}
