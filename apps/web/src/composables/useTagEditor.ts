import { computed, onMounted, reactive, ref, unref, type MaybeRef } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import type { TagInterface } from '@/config/bookmarkCfg.ts';
import { apiBasePost } from '@/http/request.ts';
import { RESOURCE_COLOR_HEX, type ResourceType } from '@/config/resourceColor.ts';
import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
import { blockGuestWrite } from '@/composables/useGuestGuard';
import { recordOperation } from '@/api/commonApi.ts';
import { useTagDeletion } from '@/composables/useTagDeletion';
import { normalizeTagIconValue } from '@/utils/tagIcon.ts';

export type TagResourceKind = 'bookmark' | 'note' | 'file';
export type TagResourceItem = { rawId: string; name: string; type: ResourceType };

export interface UseTagEditorOptions {
  tagId?: MaybeRef<string>;
  excludeBookmarkId?: string;
  onSaved?: (id: string, name: string) => void | Promise<void>;
  onDeleted?: (ids: string[]) => void | Promise<void>;
  onClose?: () => void;
}

export function useTagEditor(options: UseTagEditorOptions = {}) {
  const router = useRouter();
  const { t } = useI18n();
  const loading = ref(false);
  const saving = ref(false);
  const allowLeave = ref(false);
  const initialFingerprint = ref('');

  const tag = ref<TagInterface>({
    id: '',
    name: '',
    description: '',
    iconUrl: '',
    color: '',
    createTime: '',
    updateTime: '',
    bookmarkList: [],
    noteList: [],
    fileList: [],
  });
  const allResources = ref<TagResourceItem[]>([]);
  const selectedBookmarkIds = ref<string[]>([]);
  const selectedNoteIds = ref<string[]>([]);
  const selectedFileIds = ref<string[]>([]);
  const activeResourceType = ref<TagResourceKind>('bookmark');
  const searchMap = reactive<Record<TagResourceKind, string>>({ bookmark: '', note: '', file: '' });

  const resolvedTagId = computed(() =>
    String(options.tagId === undefined ? router.currentRoute.value.params.id || '' : unref(options.tagId)).trim(),
  );
  const handleType = computed<'add' | 'edit'>(() => (resolvedTagId.value === 'add' ? 'add' : 'edit'));
  const pageTitle = computed(() =>
    t(handleType.value === 'add' ? 'tagManage.editorAddTitle' : 'tagManage.editorEditTitle'),
  );
  const totalSelectedCount = computed(
    () => selectedBookmarkIds.value.length + selectedNoteIds.value.length + selectedFileIds.value.length,
  );

  function getResourceItems(type: TagResourceKind) {
    return allResources.value.filter((item) => item.type === type);
  }

  function filterItems(type: TagResourceKind) {
    const keyword = searchMap[type].trim().toLowerCase();
    const items = getResourceItems(type);
    return keyword ? items.filter((item) => item.name.toLowerCase().includes(keyword)) : items;
  }

  const resourceSections = computed(() => [
    {
      type: 'bookmark' as const,
      label: t('tagManage.bookmark'),
      color: RESOURCE_COLOR_HEX.bookmark,
      items: getResourceItems('bookmark'),
      filteredItems: filterItems('bookmark'),
      selectedIds: selectedBookmarkIds.value,
      selectedCount: selectedBookmarkIds.value.length,
    },
    {
      type: 'note' as const,
      label: t('tagManage.note'),
      color: RESOURCE_COLOR_HEX.note,
      items: getResourceItems('note'),
      filteredItems: filterItems('note'),
      selectedIds: selectedNoteIds.value,
      selectedCount: selectedNoteIds.value.length,
    },
    {
      type: 'file' as const,
      label: t('tagManage.file'),
      color: RESOURCE_COLOR_HEX.file,
      items: getResourceItems('file'),
      filteredItems: filterItems('file'),
      selectedIds: selectedFileIds.value,
      selectedCount: selectedFileIds.value.length,
    },
  ]);
  const activeResourceSection = computed(() =>
    resourceSections.value.find((section) => section.type === activeResourceType.value)!,
  );

  function toggleResource(type: TagResourceKind, id: string, checked: boolean) {
    const selectedMap = {
      bookmark: selectedBookmarkIds,
      note: selectedNoteIds,
      file: selectedFileIds,
    };
    const selected = selectedMap[type];
    if (checked) {
      if (!selected.value.includes(id)) selected.value.push(id);
    } else {
      selected.value = selected.value.filter((item) => item !== id);
    }
  }

  function fingerprint() {
    return JSON.stringify({
      name: tag.value.name?.trim() || '',
      description: tag.value.description?.trim() || '',
      iconUrl: tag.value.iconUrl || '',
      bookmarks: [...selectedBookmarkIds.value].sort(),
      notes: [...selectedNoteIds.value].sort(),
      files: [...selectedFileIds.value].sort(),
    });
  }

  const isDirty = computed(() => Boolean(initialFingerprint.value && fingerprint() !== initialFingerprint.value));

  async function loadEditor() {
    loading.value = true;
    try {
      const response = await apiBasePost(
        '/api/bookmark/getTagEditorData',
        handleType.value === 'edit' ? { tagId: resolvedTagId.value } : {},
      );
      if (response.status !== 200 || !response.data) return;

      if (response.data.tag) tag.value = response.data.tag;
      // 从书签表单新建时，当前书签的关联由外层表单保存，避免取消编辑后仍已绑定。
      const excluded = handleType.value === 'add' && options.excludeBookmarkId;
      allResources.value = (response.data.resources || [])
        .filter((item: TagResourceItem) => !excluded || item.type !== 'bookmark' || String(item.rawId) !== excluded)
        .map((item: TagResourceItem) => ({
          rawId: String(item.rawId),
          name: item.name || (item.type === 'note' ? t('inbox.untitledNote') : ''),
          type: item.type,
        }));
      const activeIds = new Set(allResources.value.map((item) => `${item.type}:${item.rawId}`));
      const selectedIds = (type: TagResourceKind) =>
        (response.data.selectedIds?.[type] || []).map(String).filter((id: string) => activeIds.has(`${type}:${id}`));
      selectedBookmarkIds.value = selectedIds('bookmark');
      selectedNoteIds.value = selectedIds('note');
      selectedFileIds.value = selectedIds('file');
      initialFingerprint.value = fingerprint();
    } finally {
      loading.value = false;
    }
  }

  async function submit() {
    if (blockGuestWrite(handleType.value === 'add' ? 'add-tag' : 'update-tag')) return;
    if (loading.value || saving.value) {
      message.warning(t('tagManage.waitForLoading'));
      return;
    }
    const name = tag.value.name?.trim();
    if (!name) {
      message.warning(t('tagManage.tagNameRequired'));
      return;
    }

    saving.value = true;
    try {
      tag.value.name = name;
      tag.value.iconUrl = normalizeTagIconValue(tag.value.iconUrl);
      tag.value.bookmarkList = selectedBookmarkIds.value;
      tag.value.noteList = selectedNoteIds.value;
      tag.value.fileList = selectedFileIds.value;
      const endpoint = handleType.value === 'add' ? '/api/bookmark/addTag' : '/api/bookmark/updateTag';
      const response = await apiBasePost(endpoint, tag.value);
      if (response.status !== 200) return;
      recordOperation({
        module: '标签详情',
        operation: `${handleType.value === 'add' ? '新增' : '保存'}标签成功【${tag.value.name}】`,
      });
      message.success(t('common.saveSuccess'));
      allowLeave.value = true;
      initialFingerprint.value = fingerprint();
      const savedId = String(response.data?.id || tag.value.id || resolvedTagId.value);
      if (options.onSaved) await options.onSaved(savedId, name);
      else router.back();
    } finally {
      saving.value = false;
    }
  }

  function confirmLeave(onConfirm: () => void) {
    if (!isDirty.value) {
      onConfirm();
      return;
    }
    Alert.alert({
      title: t('tagManage.discardTitle'),
      keyboard: true,
      content: t('tagManage.discardContent'),
      okText: t('tagManage.discardAndLeave'),
      cancelText: t('tagManage.continueEditing'),
      onOk() {
        allowLeave.value = true;
        onConfirm();
      },
    });
  }

  function requestCancel() {
    if (saving.value || deleting.value) return;
    confirmLeave(() => {
      allowLeave.value = true;
      if (options.onClose) options.onClose();
      else router.back();
    });
  }

  const deleting = ref(false);

  const requestDeletion = useTagDeletion(deleting);
  function requestDelete() {
    const id = tag.value.id;
    if (handleType.value !== 'edit' || !id || saving.value || loading.value) return;
    void requestDeletion({
      ids: [id],
      isCurrent: () => tag.value.id === id && resolvedTagId.value === id && !saving.value,
      async onDeleted(ids) {
        allowLeave.value = true;
        if (options.onDeleted) await options.onDeleted(ids);
        else await router.push('/manage/tagMg');
      },
    });
  }

  onBeforeRouteLeave((to) => {
    if (allowLeave.value || !isDirty.value) return true;
    confirmLeave(() => router.push(to.fullPath));
    return false;
  });

  onMounted(loadEditor);

  return {
    tag,
    loading,
    saving,
    isDirty,
    activeResourceType,
    searchMap,
    handleType,
    pageTitle,
    totalSelectedCount,
    resourceSections,
    activeResourceSection,
    toggleResource,
    submit,
    requestCancel,
    deleting,
    requestDelete,
  };
}
