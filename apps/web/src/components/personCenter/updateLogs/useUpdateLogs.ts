import { computed, shallowRef, ref, watch } from 'vue';
import { listManagedUpdateLogs, listUpdateLogs, type UpdateLogItem } from '@/api/updateLogApi';
import { useUserStore } from '@/store';
import { noteContentToHtml } from '@/utils/common';
import { groupUpdateLogs, prepareUpdateLogHtml } from '@/utils/updateLogReading';

/** 更新日志列表。公开内容与登录身份无关，只有 Root 身份变化时才需要重新读取。 */
export function useUpdateLogs() {
  const user = useUserStore();
  const isRoot = computed(() => user.role === 'root');
  const items = shallowRef<UpdateLogItem[]>([]);
  const loading = ref(false);
  const loaded = ref(false);
  const failed = ref(false);
  let sequence = 0;

  async function load() {
    const current = ++sequence;
    loading.value = true;
    failed.value = false;
    try {
      let response = isRoot.value ? await listManagedUpdateLogs() : await listUpdateLogs();
      if (isRoot.value && response.status !== 200) response = await listUpdateLogs();
      if (current !== sequence) return;
      if (response.status !== 200) throw new Error(response.msg || 'CHANGELOG_LIST_FAILED');
      items.value = Array.isArray(response.data?.items) ? response.data.items : [];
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
