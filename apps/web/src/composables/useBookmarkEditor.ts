import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import { apiBasePost, apiQueryPost, postCheckedEdit } from '@/http/request';
import { bookmarkStore, useUserStore } from '@/store';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import { recordOperation, refreshBookmarkIconAfterSave } from '@/api/commonApi';
import { clearGlobalSearchCache } from '@/api/search';
import { BOOKMARK_TAG_LIMIT } from '@/config/bookmarkCfg';
import { blockGuestWrite } from '@/composables/useGuestGuard';
import { useInboxOrganizer } from '@/composables/useInboxOrganizer';
import { useMembershipReturnDraft } from './useMembershipReturnDraft';
import { useBookmarkMeta } from '@/composables/useBookmarkMeta';
import { preflightBookmarkUrl } from '@/composables/useBookmarkUrlResolution';
import { useI18n } from 'vue-i18n';

import { discardQuickEditorDraft, quickCaptureOwner, readQuickEditorDraft } from '@/utils/quickCaptureEditor';

export interface BookmarkEditorData {
  id: string;
  name: string;
  url: string;
  iconUrl?: string;
  description: string;
  createTime?: string;
  iconCheckedAt?: string;
  relatedTags: string[];
}

export interface BookmarkTagOption {
  label: string;
  value: string;
}

export interface BookmarkEditorErrors {
  name: string;
  url: string;
}

export function useBookmarkEditor() {
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const { t } = useI18n();
  const { completionFailure, isOrganizingFromInbox, completingInbox, completeInboxResource } = useInboxOrganizer();

  const bookmarkData = ref<BookmarkEditorData>({
    id: '',
    name: '',
    url: '',
    iconUrl: '',
    description: '',
    createTime: '',
    relatedTags: [],
  });
  const tagOptions = ref<BookmarkTagOption[]>([]);
  const saveSnapshot = ref(true);
  const snapVisible = ref(false);
  const loading = ref(false);
  const submitting = ref(false);
  const ready = ref(false);
  const initialSignature = ref('');
  const initialUrl = ref('');
  const fieldErrors = reactive<BookmarkEditorErrors>({ name: '', url: '' });
  let allowLeave = false;

  const handleType = computed<'add' | 'edit'>(() => {
    if (router.currentRoute.value.params.id === 'add' || router.currentRoute.value.params.tagId) return 'add';
    return 'edit';
  });
  const isEdit = computed(() => handleType.value === 'edit');
  const bookmarkId = computed(() => String(router.currentRoute.value.params?.id || ''));
  const pageTitle = computed(() =>
    t(handleType.value === 'add' ? 'bookmarkEditor.addTitle' : 'bookmarkEditor.editTitle'),
  );
  const saveLabel = computed(() =>
    completionFailure.value ? t('common.retryOrganize') : isOrganizingFromInbox.value ? t('inbox.saveAndComplete') : t('bookmarkEditor.saveBookmark'),
  );
  const saving = computed(() => submitting.value || completingInbox.value);

  const editorSignature = computed(() =>
    JSON.stringify({
      name: bookmarkData.value.name,
      url: bookmarkData.value.url,
      description: bookmarkData.value.description,
      relatedTags: bookmarkData.value.relatedTags,
      saveSnapshot: handleType.value === 'add' ? saveSnapshot.value : undefined,
    }),
  );
  const isDirty = computed(() => ready.value && editorSignature.value !== initialSignature.value);

  function markPristine() {
    initialSignature.value = editorSignature.value;
    initialUrl.value = bookmarkData.value.url;
  }

  function hasBookmarkHostChanged(previousUrl: string, nextUrl: string) {
    try {
      return new URL(previousUrl).host.toLowerCase() !== new URL(nextUrl).host.toLowerCase();
    } catch {
      return previousUrl.trim() !== nextUrl.trim();
    }
  }

  // 同站编辑保留已保存的图标，其他站点的临时图标由预览组件单独处理。
  const previewIconUrl = computed(() =>
    isEdit.value && !hasBookmarkHostChanged(initialUrl.value, bookmarkData.value.url) ? bookmarkData.value.iconUrl : '',
  );

  async function getTagSelect(required = false): Promise<BookmarkTagOption[]> {
    const res = await apiQueryPost('/api/bookmark/queryTagList', {
      filters: { userId: user.id },
    });
    if (res.status !== 200 || !Array.isArray(res.data)) {
      if (required) throw new Error('BOOKMARK_TAG_LIST_UNAVAILABLE');
      return [];
    }
    bookmark.tagList = res.data;
    tagOptions.value = res.data
      .filter((tag) => tag.id !== router.currentRoute.value.params.id)
      .map((tag) => ({ label: tag.name, value: tag.id }));
    return tagOptions.value;
  }

  const {
    resolvingUrl,
    generating,
    generateBookmarkMeta: generateMeta,
    stopBookmarkMetaGeneration,
    suggestions,
    applySuggestions,
    dismissSuggestions,
    updatedFields,
    canUndoMeta,
    undoBookmarkMeta,
    clearMetaUndo,
    disposeBookmarkMeta,
    captureMetaDraft,
    restoreMetaDraft,
    recognitionFailure,
    recordSavedAiAdoption,
  } = useBookmarkMeta({
    bookmarkData,
    tagOptions,
    refreshTags: getTagSelect,
  });

  function generateBookmarkMeta() {
    if (loading.value || saving.value) return;
    return generateMeta();
  }

  function validate(): boolean {
    const name = bookmarkData.value.name.trim();
    const url = bookmarkData.value.url.trim();
    fieldErrors.name = name ? '' : t('bookmarkEditor.nameRequired');
    fieldErrors.url = url ? '' : t('bookmarkEditor.urlRequired');
    return !fieldErrors.name && !fieldErrors.url;
  }

  watch(editorSignature, () => { completionFailure.value = null; });

  async function finishOrganizing() {
    const completed = await completeInboxResource('bookmark', bookmarkData.value.id || bookmarkId.value);
    if (!completed) return;
    message.success(t('inbox.saveAndCompleteSuccess'));
    allowLeave = true;
    await router.push({ path: '/organize', query: { issue: 'pending', resourceType: 'bookmark' } });
  }

  async function submit() {
    if (
      blockGuestWrite(
        'add-bookmark',
        '把整理好的书签存进你自己的轻笺？注册即用、自动登录,免费收藏书签、记笔记、存文件。',
      )
    )
      return;
    if (loading.value || saving.value || resolvingUrl.value || generating.value) return;
    if (!ready.value || !initialSignature.value) {
      message.error(t('bookmarkEditor.missingEditBase'));
      return;
    }
    if (!validate()) return;

    if (completionFailure.value && !isDirty.value && isOrganizingFromInbox.value) return finishOrganizing();
    submitting.value = true;
    try {
      const urlResult = await preflightBookmarkUrl(bookmarkData.value.url, {
        checkLiveness: handleType.value === 'add' || bookmarkData.value.url.trim() !== initialUrl.value.trim(),
        showError: false,
      });
      if (!urlResult.ok || !urlResult.url) {
        if (!urlResult.cancelled) fieldErrors.url = urlResult.message || t('bookmarkUrl.invalid');
        return;
      }
      fieldErrors.url = '';
      bookmarkData.value.name = bookmarkData.value.name.trim();
      bookmarkData.value.url = urlResult.url;
      const previousUrl = initialUrl.value;
      const previousIconUrl = bookmarkData.value.iconUrl || '';
      const params: Record<string, any> = JSON.parse(JSON.stringify(bookmarkData.value));
      let payload = params;
      if (handleType.value === 'add') {
        params.userId = user.id;
        params.saveSnapshot = saveSnapshot.value;
      } else {
        const original = JSON.parse(initialSignature.value);
        const editBase: Record<string, unknown> = {};
        payload = { id: params.id, editBase };
        for (const field of ['name', 'url', 'description', 'relatedTags']) {
          if (JSON.stringify(original[field]) === JSON.stringify(params[field])) continue;
          editBase[field] = original[field] ?? '';
          payload[field] = params[field];
        }
      }
      const saveRequest = isEdit.value
        ? postCheckedEdit('/api/bookmark/edit', payload)
        : apiBasePost('/api/bookmark/addBookmark', payload);
      // 请求层已提示断网、超时或服务异常，保留草稿与原始编辑基准。
      const res = await saveRequest.catch(() => null);
      if (res?.status !== 200) return;
      recordSavedAiAdoption(params);
      clearMetaUndo();
      recordOperation({
        module: '书签详情',
        operation: `${handleType.value === 'add' ? '新增' : '保存'}书签成功【${bookmarkData.value.name || params.url}】`,
      });
      if (handleType.value === 'add') {
        discardQuickEditorDraft(router.currentRoute.value.query.captureDraft, quickCaptureOwner(user));
        const createdBookmarkId = String(res.data?.id || '').trim();
        if (createdBookmarkId) {
          bookmarkData.value.id = createdBookmarkId;
          // 新增成功后立即开始取图但不阻塞返回；列表卡片通过全局运行态直接显示加载占位。
          void refreshBookmarkIconAfterSave(
            { ...bookmarkData.value, id: createdBookmarkId, iconUrl: '' },
            { clearExisting: true },
          );
        }
      } else if (payload.url !== undefined) {
        // 保存成功后立即发起后台校验，不阻塞返回列表；跨站点时旧图标不再继续冒充新站点图标。
        void refreshBookmarkIconAfterSave(
          { ...bookmarkData.value, iconUrl: previousIconUrl },
          { clearExisting: hasBookmarkHostChanged(previousUrl, bookmarkData.value.url) },
        );
      }
      markPristine();

      if (isOrganizingFromInbox.value && handleType.value === 'edit') {
        await finishOrganizing();
        return;
      }

      message.success(t('common.saveSuccess'));
      allowLeave = true;
      router.back();
    } finally {
      submitting.value = false;
    }
  }

  function requestCancel() {
    if (!saving.value) router.back();
  }

  function selectCreatedTag(id: string, name: string) {
    if (!id || id === 'add') return;
    clearGlobalSearchCache();
    bookmark.refreshTag();
    if (!tagOptions.value.some((tag) => tag.value === id)) {
      tagOptions.value.unshift({ value: id, label: name });
    }
    const selected = bookmarkData.value.relatedTags;
    if (selected.includes(id)) return;
    if (selected.length >= BOOKMARK_TAG_LIMIT) {
      message.warning(t('quickSave.tagMax'));
      return;
    }
    selected.push(id);
  }

  function confirmDiscardChanges(): Promise<boolean> {
    return new Promise((resolve) => {
      Alert.alert({
        title: t('bookmarkEditor.discardTitle'),
        content: t('bookmarkEditor.discardContent'),
        footer: [
          {
            label: t('bookmarkEditor.continueEditing'),
            function: () => {
              Alert.destroy();
              resolve(false);
            },
          },
          {
            label: t('bookmarkEditor.discardAndLeave'),
            type: 'danger',
            function: () => {
              allowLeave = true;
              Alert.destroy();
              resolve(true);
            },
          },
        ],
      });
    });
  }

  const takeMembershipDraft = useMembershipReturnDraft(
    () => quickCaptureOwner(user),
    () => ({
      data: bookmarkData.value,
      saveSnapshot: saveSnapshot.value,
      meta: captureMetaDraft(),
      initialSignature: initialSignature.value,
      initialUrl: initialUrl.value,
    }),
    () => !ready.value || saving.value || generating.value || resolvingUrl.value,
  );

  onBeforeRouteLeave((to) => {
    if (saving.value && !allowLeave) return false;
    if (to.name === 'membership') return true;
    if (allowLeave || !isDirty.value) return true;
    return confirmDiscardChanges();
  });

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (allowLeave || (!saving.value && !isDirty.value)) return;
    event.preventDefault();
    event.returnValue = '';
  }

  watch(
    () => bookmarkData.value.name,
    (value) => {
      if (value.trim()) fieldErrors.name = '';
    },
  );
  watch(
    () => bookmarkData.value.url,
    (value) => {
      if (value.trim()) fieldErrors.url = '';
    },
  );

  async function loadEditor() {
    if (loading.value || ready.value) return;
    loading.value = true;
    try {
      await getTagSelect(isEdit.value);
      if (handleType.value === 'add') {
        const staged = readQuickEditorDraft(router.currentRoute.value.query.captureDraft, quickCaptureOwner(user));
        if (staged?.kind === 'bookmark') {
          bookmarkData.value.url = staged.url;
          bookmarkData.value.name = staged.title;
        }
        const tagId = router.currentRoute.value.params.tagId;
        if (tagId) bookmarkData.value.relatedTags = [String(tagId)];
      } else {
        const [detailRes, tagRes] = await Promise.all([
          apiQueryPost('/api/bookmark/getBookmarkDetail', {
            filters: { id: router.currentRoute.value.params?.id },
          }),
          apiQueryPost('/api/bookmark/getRelatedTag', {
            filters: {
              userId: user.id,
              id: router.currentRoute.value.params?.id,
              type: 'bookmark',
            },
          }),
        ]);
        if (
          detailRes.status !== 200 || String(detailRes.data?.id) !== bookmarkId.value ||
          tagRes.status !== 200 || !Array.isArray(tagRes.data)
        ) return;
        bookmarkData.value = {
          ...bookmarkData.value,
          ...detailRes.data,
          relatedTags: tagRes.data.map((data) => String(data.id)),
        };
      }
      markPristine();
      const draft = takeMembershipDraft();
      if (draft) {
        // 会员页返回时保留草稿打开时的基准，不能把后台的新值当成原值。
        if (handleType.value === 'edit') {
          initialSignature.value = draft.initialSignature || '';
          initialUrl.value = draft.initialUrl || '';
        }
        bookmarkData.value = draft.data;
        saveSnapshot.value = draft.saveSnapshot;
        restoreMetaDraft(draft.meta);
      }
      ready.value = true;
    } catch {
      // 基准未取齐时不展示空编辑器，也不消费会员页带回的草稿。
      ready.value = false;
    } finally {
      loading.value = false;
    }
  }

  onMounted(() => {
    window.addEventListener('beforeunload', handleBeforeUnload);
    void loadEditor();
  });

  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', handleBeforeUnload);
    disposeBookmarkMeta();
  });

  return {
    completionFailure,
    bookmarkData,
    previewIconUrl,
    tagOptions,
    saveSnapshot,
    snapVisible,
    loading,
    ready,
    loadEditor,
    resolvingUrl,
    generating,
    fieldErrors,
    recognitionFailure,
    handleType,
    isEdit,
    bookmarkId,
    pageTitle,
    saveLabel,
    saving,
    generateBookmarkMeta,
    suggestions,
    applySuggestions,
    dismissSuggestions,
    updatedFields,
    canUndoMeta,
    undoBookmarkMeta,
    stopBookmarkMetaGeneration,
    submit,
    requestCancel,
    selectCreatedTag,
  };
}
