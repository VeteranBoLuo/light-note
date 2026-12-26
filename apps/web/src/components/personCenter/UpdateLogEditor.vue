<template>
  <main
    class="update-editor"
    :class="{ 'is-split': split, 'is-mobile': isMobile }"
    @keydown="handleShortcut"
  >
    <MobilePageHeader v-if="isMobile" :title="pageTitle" :back-label="t('changelog.editor.back')" @back="goBack">
      <BActionMenu
        v-if="ready && menuItems.length"
        :items="menuItems"
        placement="bottom-right"
        :aria-label="t('changelog.editor.more')"
        @select="handleMenu"
      >
        <BButton type="ghost" icon-only class="update-editor__more" :aria-label="t('changelog.editor.more')">
          <SvgIcon :src="icon.noteDetail.toolbar.more" size="20" aria-hidden="true" />
        </BButton>
      </BActionMenu>
    </MobilePageHeader>
    <header v-else class="update-editor__header">
      <BButton type="ghost" icon-only :aria-label="t('changelog.editor.back')" @click="goBack">
        <SvgIcon :src="icon.arrow_left" size="18" aria-hidden="true" />
      </BButton>
      <h1>{{ pageTitle }}</h1>
      <template v-if="ready">
        <span class="update-editor__status" role="status">{{ stateText }}</span>
        <BActionMenu
          v-if="menuItems.length"
          :items="menuItems"
          placement="bottom-right"
          :aria-label="t('changelog.editor.more')"
          @select="handleMenu"
        >
          <BButton type="text" tone="muted">{{ t('changelog.editor.more') }}</BButton>
        </BActionMenu>
        <BButton
          v-if="status === 'draft'"
          type="secondary"
          :loading="saving === 'draft'"
          :disabled="busy || (!dirty && !!logId)"
          @click="saveDraft"
        >
          {{ t('changelog.editor.saveDraft') }}
        </BButton>
        <BButton type="primary" :loading="saving === 'published'" :disabled="publishDisabled" @click="publish">
          {{ publishLabel }}
        </BButton>
      </template>
    </header>

    <div v-if="!ready" class="update-editor__state">
      <BLoading v-if="loading" delayed :loading="true" inline :title="t('common.loading')" />
      <div v-else role="alert">
        <p>{{ t(missing ? 'changelog.editor.notFound' : 'changelog.errorInfo') }}</p>
        <BButton v-if="missing" type="secondary" @click="goBack">{{ t('changelog.editor.back') }}</BButton>
        <BButton v-else type="secondary" @click="openEntry(routeId)">{{ t('common.retry') }}</BButton>
      </div>
    </div>

    <template v-else>
      <div v-if="!split" class="update-editor__switch">
        <BTabs v-model:active-tab="activeTab" variant="segment" :options="tabs" />
        <span v-if="isMobile" class="update-editor__status" role="status">{{ stateText }}</span>
      </div>

      <div v-show="split || activeTab === 'edit'" v-auto-scrollbar class="update-editor__form">
        <div v-if="restored" class="update-editor__restored" role="status">
          <span>{{ t(restored === 'outdated' ? 'changelog.editor.restoredOutdated' : 'changelog.editor.restored') }}</span>
          <BButton type="text" @click="resetToSaved">
            {{ t(logId ? 'changelog.editor.discardRestored' : 'changelog.editor.startOver') }}
          </BButton>
        </div>

        <div class="update-editor__fields">
          <label class="update-editor__field is-title">
            <span>{{ t('changelog.fields.title') }}</span>
            <BInput
              ref="titleRef"
              v-model:value="form.title"
              :height="isMobile ? '44px' : '36px'"
              :maxlength="200"
              :placeholder="t('changelog.placeholders.title')"
            />
            <small v-if="titleHint" :class="{ 'is-warning': hasTitleConflict }">{{ titleHint }}</small>
          </label>
          <label class="update-editor__field">
            <span>{{ t('changelog.fields.productVersion') }}</span>
            <BInput
              ref="versionRef"
              v-model:value="form.productVersion"
              :height="isMobile ? '44px' : '36px'"
              :maxlength="32"
              :placeholder="t('changelog.placeholders.productVersion')"
            />
            <small v-if="versionCheck.duplicate" class="is-warning">
              {{ t('changelog.editor.versionDuplicate', { title: updateLogTitle(versionCheck.duplicate) }) }}
            </small>
          </label>
          <div class="update-editor__field">
            <span>{{ t('changelog.fields.publishDate') }}</span>
            <BDateTimePicker v-model:value="form.publishDate" :show-time="false" />
          </div>
        </div>
        <label class="update-editor__field">
          <span>{{ t('changelog.fields.summary') }}</span>
          <BInput
            v-model:value="form.summary"
            :height="isMobile ? '44px' : '36px'"
            :maxlength="500"
            :placeholder="t('changelog.placeholders.summary')"
          />
        </label>

        <div class="update-editor__content">
          <div class="update-editor__toolbar" role="toolbar" :aria-label="t('changelog.markdownToolbar')">
            <BButton
              v-for="tool in tools"
              :key="tool.key"
              type="ghost"
              icon-only
              :title="tool.label"
              :aria-label="tool.label"
              @click="tool.run"
            >
              <SvgIcon :src="tool.icon" size="17" aria-hidden="true" />
            </BButton>
            <BUpload
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              :multiple="false"
              :raw-file="true"
              :max-total-size="IMAGE_MAX_BYTES"
              :disabled="uploading"
              :aria-label="t('changelog.uploadImage')"
              @change="uploadImage"
            >
              <BButton
                type="ghost"
                icon-only
                :disabled="uploading"
                :title="t('changelog.uploadImage')"
                :aria-label="t('changelog.uploadImage')"
              >
                <SvgIcon :src="icon.noteDetail.toolbar.image" size="17" aria-hidden="true" />
              </BButton>
            </BUpload>
            <span v-if="uploading" class="update-editor__progress" role="status">
              {{ t('changelog.uploading', { percent: uploadProgress }) }}
            </span>
            <BSelect
              v-else-if="imageSize"
              class="update-editor__image-size"
              :value="imageSize"
              :options="imageSizeOptions"
              :aria-label="t('changelog.imageSize')"
              @change="changeImageSize"
            />
          </div>
          <BInput
            ref="contentRef"
            v-model:value="form.contentMarkdown"
            class="update-editor__textarea"
            type="textarea"
            :maxlength="200000"
            :placeholder="t('changelog.placeholders.markdown')"
            @click="syncImageSize"
            @keyup="syncImageSize"
            @input="syncImageSize"
            @paste="handlePaste"
          />
        </div>
      </div>

      <div v-if="split || activeTab === 'preview'" v-auto-scrollbar class="update-editor__preview">
        <p class="update-editor__preview-label">{{ t('changelog.editor.preview') }}</p>
        <UpdateLogArticle v-if="preview" :log="preview">
          <template v-if="!form.contentMarkdown.trim()" #footer>
            <p class="update-editor__preview-empty">{{ t('changelog.editor.previewEmpty') }}</p>
          </template>
        </UpdateLogArticle>
      </div>

      <MobileStickyActionBar v-if="isMobile" :above-navigation="false">
        <BButton
          v-if="status === 'draft'"
          type="secondary"
          :loading="saving === 'draft'"
          :disabled="busy || (!dirty && !!logId)"
          @click="saveDraft"
        >
          {{ t('changelog.editor.saveDraft') }}
        </BButton>
        <BButton type="primary" :loading="saving === 'published'" :disabled="publishDisabled" @click="publish">
          {{ publishLabel }}
        </BButton>
      </MobileStickyActionBar>
    </template>
  </main>
</template>

<script setup lang="ts">
  import { normalizeProductVersion } from '@lightnote/shared';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { onBeforeRouteLeave, useRoute, useRouter, type RouteLocationNormalized } from 'vue-router';
  import { recordOperation } from '@/api/commonApi';
  import {
    cleanupUpdateLogImages,
    createUpdateLogDraft,
    deleteUpdateLog,
    listManagedUpdateLogs,
    saveUpdateLog,
    uploadUpdateLogImage,
    type UpdateLogItem,
    type UpdateLogStatus,
  } from '@/api/updateLogApi';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDateTimePicker from '@/components/base/BasicComponents/BDateTimePicker.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import MobileStickyActionBar from '@/components/mobile/MobileStickyActionBar.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import { localDateKey } from '@/utils/featureShortcuts';
  import {
    buildCodeBlock,
    insertBlock,
    insertMarkdownLink,
    setLinePrefix,
    toggleLinePrefix,
    wrapSelection,
    type EditorSelection,
    type EditResult,
  } from '@/utils/markdownEditing';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { applyTextareaEdit } from '@/utils/textareaEdit';
  import {
    createUpdateLogImageHtml,
    detectUpdateLogImageSizeAtCursor,
    insertUpdateLogImageAtSelection,
    resizeUpdateLogImageAtCursor,
    type UpdateLogImageSize,
  } from '@/utils/updateLogImageSize';
  import { checkUpdateLogVersion, updateLogKey, updateLogTitle } from '@/utils/updateLogReading';
  import { updateLogMarkdownSummaryItems } from '@/utils/updateLogSummary';
  import UpdateLogArticle from './updateLogs/UpdateLogArticle.vue';
  import {
    readUpdateLogStash,
    removeUpdateLogStash,
    writeUpdateLogStash,
    type UpdateLogForm,
  } from './updateLogs/updateLogStash';
  import { useRenderedUpdateLog } from './updateLogs/useUpdateLogs';

  const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
  const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const isMobile = computed(() => bookmark.isMobile);
  // 左右各半需要桌面宽度；平板和手机改为“编辑 / 预览”切换。
  const split = computed(() => bookmark.isDesktop);
  const activeTab = ref('edit');
  const tabs = computed(() => [
    { key: 'edit', label: t('changelog.tabs.edit') },
    { key: 'preview', label: t('changelog.tabs.preview') },
  ]);

  // ---- 内容与暂存 ----
  const blankForm = (): UpdateLogForm => ({
    title: '',
    productVersion: '',
    publishDate: localDateKey(),
    summary: '',
    contentMarkdown: '',
  });
  const toForm = (item: UpdateLogItem): UpdateLogForm => ({
    title: item.title || '',
    productVersion: item.productVersion || '',
    publishDate: item.publishDate || '',
    summary: item.summary || '',
    // 早期日志只有要点，编辑时先转成正文列表。
    contentMarkdown:
      item.contentMarkdown || (item.highlights || []).map((text, index) => `${index + 1}. ${text}`).join('\n\n'),
  });
  const serialize = (value: UpdateLogForm) =>
    JSON.stringify([value.title, value.productVersion, value.publishDate, value.summary, value.contentMarkdown]);

  const routeId = computed(() => String(route.params.id || ''));
  const logId = ref('');
  const form = reactive<UpdateLogForm>(blankForm());
  const savedForm = shallowRef<UpdateLogForm>(blankForm());
  const status = ref<UpdateLogStatus>('draft');
  const tags = ref<string[]>([]);
  const others = shallowRef<UpdateLogItem[]>([]);
  const pendingImageKeys = ref<string[]>([]);
  const loading = ref(false);
  const missing = ref(false);
  const ready = ref(false);
  const restored = ref<'' | 'current' | 'outdated'>('');
  const stashFailed = ref(false);
  /** 本次为了保存或传图才建的空记录，还没存过内容；什么都没写就离开时要删掉。 */
  let placeholderRecord = false;
  /** 当前改动是在哪份已保存内容上写的；恢复暂存后仍沿用当时那份。 */
  let editBase = '';
  let openSequence = 0;
  let disposed = false;

  const dirty = computed(() => serialize(form) !== serialize(savedForm.value));

  /** keepForm：保存途中又写了新内容，只更新“已保存”的那份，正在写的不动。 */
  function applySaved(item?: UpdateLogItem, keepForm = false) {
    savedForm.value = item ? toForm(item) : blankForm();
    editBase = serialize(savedForm.value);
    if (!keepForm) Object.assign(form, savedForm.value);
    status.value = item?.status || 'draft';
    tags.value = [...(item?.tags || [])];
    pendingImageKeys.value = [];
    restored.value = '';
  }

  async function openEntry(id: string) {
    const current = ++openSequence;
    ready.value = false;
    missing.value = false;
    loading.value = true;
    logId.value = id;
    placeholderRecord = false;
    try {
      const response = await listManagedUpdateLogs();
      if (current !== openSequence) return;
      const items: UpdateLogItem[] = response.status === 200 ? response.data?.items || [] : [];
      const item = items.find((entry) => entry.id === id);
      // 新建时列表只用来提示版本号重复，读不到也能先写。
      if (id && !item) {
        missing.value = response.status === 200;
        return;
      }
      others.value = items.filter((entry) => entry.id !== id);
      applySaved(item);
      const stash = readUpdateLogStash(user.id, id);
      if (stash && serialize(stash.form) !== serialize(form)) {
        Object.assign(form, stash.form);
        pendingImageKeys.value = stash.pendingImageKeys;
        restored.value = id && stash.basedOn !== editBase ? 'outdated' : 'current';
        editBase = stash.basedOn;
      }
      ready.value = true;
    } catch (error) {
      console.error(error);
      if (current === openSequence && !id) {
        applySaved();
        ready.value = true;
      }
    } finally {
      if (current === openSequence) loading.value = false;
    }
  }
  watch(
    routeId,
    (id) => {
      // 首次保存后只是给网址补上 id，正在写的内容不重新读取。
      if (route.name === 'updateLogEdit' && (id !== logId.value || !ready.value)) void openEntry(id);
    },
    { immediate: true },
  );

  function syncStash() {
    if (!ready.value) return;
    if (dirty.value) {
      stashFailed.value = !writeUpdateLogStash(user.id, logId.value, {
        form: { ...form },
        pendingImageKeys: pendingImageKeys.value,
        basedOn: editBase,
      });
    } else {
      stashFailed.value = false;
      restored.value = '';
      removeUpdateLogStash(user.id, logId.value);
    }
  }
  watch([form, pendingImageKeys, dirty], syncStash, { deep: true });

  function discardPendingImages() {
    const keys = pendingImageKeys.value;
    pendingImageKeys.value = [];
    if (logId.value && keys.length) void cleanupUpdateLogImages(logId.value, keys).catch(() => {});
  }
  function resetToSaved() {
    discardPendingImages();
    Object.assign(form, savedForm.value);
    editBase = serialize(savedForm.value);
    restored.value = '';
  }

  // ---- 提示 ----
  const pageTitle = computed(() => t(logId.value ? 'changelog.editor.title' : 'changelog.editor.newTitle'));
  const stateText = computed(() => {
    const state = (key: string) => t(`changelog.editor.state.${key}`);
    if (dirty.value && stashFailed.value) return state('notStashed');
    if (status.value === 'published') return state(dirty.value ? 'publishedStashed' : 'published');
    if (dirty.value) return state('draftStashed');
    return state(logId.value ? 'draft' : 'unsaved');
  });
  const versionCheck = computed(() => checkUpdateLogVersion(form.title, form.productVersion, others.value));
  const hasTitleConflict = computed(() => Boolean(versionCheck.value.titleVersion));
  const titleHint = computed(() => {
    const { titleVersion, repeated } = versionCheck.value;
    const version = form.productVersion.trim();
    if (titleVersion) {
      return version
        ? t('changelog.editor.titleMismatch', { title: titleVersion, version })
        : t('changelog.editor.titleVersionOnly', { title: titleVersion });
    }
    return repeated ? t('changelog.editor.titleRepeated') : '';
  });
  const hasConflict = computed(() => hasTitleConflict.value || Boolean(versionCheck.value.duplicate));

  const previewItem = computed<UpdateLogItem>(() => ({
    ...form,
    id: 'preview',
    highlights: [],
    tags: tags.value,
    imageKeys: [],
    status: status.value,
  }));
  const preview = useRenderedUpdateLog(() =>
    ready.value && (split.value || activeTab.value === 'preview') ? previewItem.value : undefined,
  );

  // ---- 保存、发布与删除 ----
  const saving = ref<'' | UpdateLogStatus>('');
  const deleting = ref(false);
  const busy = computed(() => Boolean(saving.value) || deleting.value || uploading.value);
  const publishDisabled = computed(() => busy.value || (status.value === 'published' && !dirty.value));
  const publishLabel = computed(() =>
    t(status.value === 'published' ? 'changelog.editor.updatePublished' : 'changelog.editor.publish'),
  );
  const titleRef = ref<InstanceType<typeof BInput> | null>(null);
  const versionRef = ref<InstanceType<typeof BInput> | null>(null);
  const contentRef = ref<InstanceType<typeof BInput> | null>(null);
  const textarea = () => contentRef.value?.inputEl as HTMLTextAreaElement | null | undefined;

  function validate(next: UpdateLogStatus): boolean {
    const reject = (text: string, field?: { focus(): void } | null) => {
      message.warning(text);
      activeTab.value = 'edit';
      field?.focus();
      return false;
    };
    if (!form.title.trim()) return reject(t('changelog.editor.titleRequired'), titleRef.value);
    if (normalizeProductVersion(form.productVersion) === null) {
      return reject(t('changelog.invalidProductVersion'), versionRef.value);
    }
    if (!form.publishDate) return reject(t('changelog.editor.dateRequired'));
    if (next === 'published' && !form.contentMarkdown.trim()) {
      return reject(t('changelog.editor.contentRequired'), contentRef.value);
    }
    return true;
  }

  /** 打开“新建”不写库；真正保存或上传图片时才建记录。 */
  async function ensureRecord(): Promise<boolean> {
    if (logId.value) return true;
    const response = await createUpdateLogDraft();
    const item = response.data?.item as UpdateLogItem | undefined;
    if (response.status !== 200 || !item?.id) {
      message.error(response.msg || t('changelog.createFailed'));
      return false;
    }
    removeUpdateLogStash(user.id, '');
    placeholderRecord = true;
    logId.value = item.id;
    savedForm.value = toForm(item);
    editBase = serialize(savedForm.value);
    // 暂存跟着换到新记录名下，接下来保存失败也不会丢。
    syncStash();
    if (!disposed) await router.replace({ name: 'updateLogEdit', params: { id: item.id } });
    return true;
  }

  async function save(next: UpdateLogStatus): Promise<UpdateLogItem | null> {
    if (busy.value || !validate(next)) return null;
    saving.value = next;
    try {
      if (!(await ensureRecord())) return null;
      const submitted = serialize(form);
      const response = await saveUpdateLog({
        ...form,
        id: logId.value,
        productVersion: normalizeProductVersion(form.productVersion) || '',
        highlights: updateLogMarkdownSummaryItems(form.contentMarkdown),
        tags: tags.value,
        status: next,
      });
      const item = response.data?.item as UpdateLogItem | undefined;
      if (response.status !== 200 || !item) {
        message.error(response.msg || t('changelog.saveFailed'));
        return null;
      }
      placeholderRecord = false;
      applySaved(item, serialize(form) !== submitted);
      syncStash();
      return item;
    } catch (error) {
      console.error(error);
      message.error(t('changelog.saveFailed'));
      return null;
    } finally {
      saving.value = '';
    }
  }

  async function saveDraft() {
    const item = await save('draft');
    if (!item) return;
    message.success(t('changelog.draftSaved'));
    void recordOperation({ module: '更新日志', operation: `保存更新日志草稿「${item.title}」` });
  }

  function publish() {
    if (publishDisabled.value || !validate('published')) return;
    const updating = status.value === 'published';
    const commit = async () => {
      const item = await save('published');
      if (!item) return;
      message.success(t(updating ? 'changelog.updateSuccess' : 'changelog.publishSuccess'));
      void recordOperation({ module: '更新日志', operation: `${updating ? '更新' : '发布'}更新日志「${item.title}」` });
      // 发布途中又写了新内容就留在编辑页，由作者决定要不要再更新一次。
      if (!dirty.value) showInLogs(updateLogKey(item, [item, ...others.value.filter((entry) => entry.status !== 'draft')]));
    };
    if (updating && !hasConflict.value) return void commit();
    const version = form.productVersion.trim();
    Alert.alert({
      title: updating
        ? t('changelog.editor.updateConfirm')
        : version
          ? t('changelog.editor.publishConfirm', { name: version })
          : t('changelog.editor.publishConfirmUntitled'),
      content: [hasConflict.value && t('changelog.editor.publishWarning'), t('changelog.editor.publishContent')]
        .filter(Boolean)
        .join(' '),
      okText: publishLabel.value,
      onOk: commit,
    });
  }

  function withdraw() {
    Alert.alert({
      title: t('changelog.editor.withdrawTitle'),
      content: t('changelog.editor.withdrawContent'),
      okText: t('changelog.editor.withdraw'),
      async onOk() {
        const item = await save('draft');
        if (!item) return;
        message.success(t('changelog.editor.withdrawn'));
        void recordOperation({ module: '更新日志', operation: `撤回更新日志「${item.title}」` });
      },
    });
  }

  async function removeEntry() {
    const id = logId.value;
    const { title } = savedForm.value;
    deleting.value = true;
    try {
      const response = await deleteUpdateLog(id);
      if (response.status !== 200) {
        message.error(response.msg || t('changelog.deleteFailed'));
        return;
      }
      pendingImageKeys.value = [];
      placeholderRecord = false;
      removeUpdateLogStash(user.id, id);
      message.success(t('changelog.deleteSuccess'));
      void recordOperation({ module: '更新日志', operation: `删除更新日志「${title}」` });
      showInLogs();
    } catch (error) {
      console.error(error);
      message.error(t('changelog.deleteFailed'));
    } finally {
      deleting.value = false;
    }
  }

  const menuItems = computed(() => [
    ...(logId.value && dirty.value && !placeholderRecord
      ? [{ key: 'discard', label: t('changelog.editor.discard'), disabled: busy.value }]
      : []),
    ...(status.value === 'published'
      ? [{ key: 'withdraw', label: t('changelog.editor.withdraw'), disabled: busy.value }]
      : []),
    ...(logId.value
      ? [
          {
            key: 'delete',
            label: t(status.value === 'published' ? 'changelog.editor.deletePublished' : 'changelog.editor.deleteDraft'),
            danger: true,
            disabled: busy.value,
          },
        ]
      : []),
  ]);
  function handleMenu(key: string) {
    if (key === 'withdraw') withdraw();
    else if (key === 'discard') {
      Alert.alert({
        title: t('changelog.editor.discardTitle'),
        content: t('changelog.editor.discardContent'),
        okText: t('changelog.editor.discardAction'),
        okType: 'danger',
        onOk: resetToSaved,
      });
    } else {
      Alert.alert({
        title: t('changelog.editor.deleteTitle', { title: form.title.trim() || t('changelog.untitled') }),
        content: t('changelog.editor.deleteContent'),
        okText: t('common.delete'),
        okType: 'danger',
        onOk: removeEntry,
      });
    }
  }

  // ---- 离开 ----
  let allowLeave = false;
  /** 看到刚保存的结果：上一页正好是它就后退，否则替换当前这条记录，不多留一层。 */
  function showInLogs(key = '') {
    // 保存途中已经去了别的页面，不再把人拉回来。
    if (disposed) return;
    allowLeave = true;
    const { fullPath } = router.resolve({ name: 'updateLogs', query: key ? { v: key } : {} });
    returnToPreviousPage(router, fullPath, fullPath);
  }
  const goBack = () => returnToPreviousPage(router, '/updateLogs');
  const wouldLoseWork = () => Boolean(saving.value) || uploading.value || (dirty.value && stashFailed.value);

  onBeforeRouteLeave((to: RouteLocationNormalized) => {
    if (allowLeave || !ready.value) return true;
    if (!wouldLoseWork()) {
      if (dirty.value) message.info(t('changelog.editor.stashed'));
      return true;
    }
    Alert.alert({
      title: t('changelog.editor.leaveTitle'),
      content: t('changelog.editor.leaveContent'),
      okText: t('changelog.editor.leave'),
      okType: 'danger',
      cancelText: t('changelog.editor.stay'),
      onOk() {
        allowLeave = true;
        void router.push(to.fullPath);
      },
    });
    return false;
  });
  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (wouldLoseWork()) event.preventDefault();
  }
  onMounted(() => window.addEventListener('beforeunload', handleBeforeUnload));
  onBeforeUnmount(() => {
    disposed = true;
    openSequence += 1;
    window.removeEventListener('beforeunload', handleBeforeUnload);
    // 传过图又删掉内容：没有东西可以接着写，不留下空草稿和没人引用的图片。
    if (placeholderRecord && serialize(form) === serialize(blankForm())) {
      removeUpdateLogStash(user.id, logId.value);
      void deleteUpdateLog(logId.value).catch(() => {});
    } else if (!dirty.value) discardPendingImages();
  });
  useMobileTopBar(['updateLogEdit'], {
    title: () => pageTitle.value,
    onBack: goBack,
    ownTopBar: true,
    showNotification: false,
  });

  // ---- 正文编辑 ----
  function edit(operation: (input: EditorSelection) => EditResult) {
    const element = textarea();
    if (!element) return;
    applyTextareaEdit(
      element,
      operation({
        value: element.value,
        selectionStart: element.selectionStart,
        selectionEnd: element.selectionEnd,
      }),
    );
  }
  function toggleHeading(input: EditorSelection): EditResult {
    const result = setLinePrefix(input, '## ', /^#{1,6}\s+/);
    // 已经是小标题时再点一次恢复成普通段落。
    return result.text === input.value.slice(result.rangeStart, result.rangeEnd)
      ? toggleLinePrefix(input, '## ')
      : result;
  }
  function toggleCode(input: EditorSelection): EditResult {
    const selected = input.value.slice(input.selectionStart, input.selectionEnd);
    return selected.includes('\n')
      ? insertBlock(input, buildCodeBlock('', selected))
      : wrapSelection(input, '`', t('changelog.snippets.code'));
  }
  const toggleBold = (input: EditorSelection) => wrapSelection(input, '**', t('changelog.snippets.bold'));
  const tools = computed(() => {
    const { toolbar } = icon.noteDetail;
    return [
      { key: 'heading', icon: toolbar.heading2, run: () => edit(toggleHeading) },
      { key: 'bold', icon: toolbar.bold, run: () => edit(toggleBold) },
      { key: 'list', icon: toolbar.bulletList, run: () => edit((input) => toggleLinePrefix(input, '- ')) },
      {
        key: 'link',
        icon: toolbar.link,
        run: () => edit((input) => insertMarkdownLink(input, t('changelog.snippets.linkText'))),
      },
      { key: 'code', icon: toolbar.codeBlock, run: () => edit(toggleCode) },
    ].map((tool) => ({ ...tool, label: t(`changelog.tools.${tool.key}`) }));
  });

  function handleShortcut(event: KeyboardEvent) {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      if (!ready.value || busy.value) return;
      if (status.value === 'published') publish();
      else if (dirty.value || !logId.value) void saveDraft();
    } else if (key === 'b' && event.target === textarea()) {
      event.preventDefault();
      edit(toggleBold);
    }
  }

  // ---- 图片 ----
  const uploading = ref(false);
  const uploadProgress = ref(0);
  /** 光标所在行是图片时才有值，尺寸选择只在这时出现。 */
  const imageSize = ref<UpdateLogImageSize | null>(null);
  const imageSizeOptions = computed(() =>
    (['original', 'small', 'medium', 'large', 'full'] as const).map((value) => ({
      value,
      label: t(`changelog.imageSizes.${value}`),
    })),
  );
  function syncImageSize() {
    const element = textarea();
    imageSize.value = element ? detectUpdateLogImageSizeAtCursor(element.value, element.selectionStart) : null;
  }
  /** 图片工具返回整篇正文，这里还原成一次区间替换，才能一步撤销。 */
  function applyMarkdown(markdown: string, selectionStart: number) {
    edit(({ value }) => {
      let start = 0;
      while (start < value.length && start < markdown.length && value[start] === markdown[start]) start += 1;
      let tail = 0;
      const limit = Math.min(value.length, markdown.length) - start;
      while (tail < limit && value[value.length - 1 - tail] === markdown[markdown.length - 1 - tail]) tail += 1;
      return {
        rangeStart: start,
        rangeEnd: value.length - tail,
        text: markdown.slice(start, markdown.length - tail),
        selectionStart,
        selectionEnd: selectionStart,
      };
    });
  }
  function changeImageSize(size: UpdateLogImageSize) {
    const element = textarea();
    if (!element) return;
    const result = resizeUpdateLogImageAtCursor(element.value, element.selectionStart, size);
    if (result.changed) applyMarkdown(result.markdown, result.selectionStart);
    imageSize.value = size;
  }

  async function uploadImage(files: File[]) {
    const file = files[0];
    const element = textarea();
    if (!file || !element) return;
    if (uploading.value) {
      message.warning(t('changelog.imageUploadBusy'));
      return;
    }
    if (saving.value || deleting.value) return;
    if (!IMAGE_TYPES.has(file.type.toLowerCase())) {
      message.warning(t('changelog.imageTypeUnsupported'));
      return;
    }
    if (!file.size || file.size > IMAGE_MAX_BYTES) {
      message.warning(t('common.maxTotalSize', { n: 5 }));
      return;
    }
    const requested = { markdown: element.value, start: element.selectionStart, end: element.selectionEnd };
    uploading.value = true;
    uploadProgress.value = 0;
    try {
      if (!(await ensureRecord())) return;
      const response = await uploadUpdateLogImage(logId.value, file, (percent) => {
        uploadProgress.value = percent;
      });
      if (response.status !== 200 || !response.data?.url || !response.data?.objectKey) {
        message.error(response.msg || t('changelog.imageUploadFailed'));
        return;
      }
      const objectKey = String(response.data.objectKey);
      const target = textarea();
      if (disposed || !target) {
        void cleanupUpdateLogImages(logId.value, [objectKey]).catch(() => {});
        return;
      }
      pendingImageKeys.value = [...pendingImageKeys.value, objectKey];
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '') || t('changelog.imageAlt');
      // 上传期间可能继续写。正文变了就用完成时的真实光标，旧位置已经对不上。
      const unchanged = target.value === requested.markdown;
      const result = insertUpdateLogImageAtSelection(
        target.value,
        unchanged ? requested.start : target.selectionStart,
        unchanged ? requested.end : target.selectionEnd,
        createUpdateLogImageHtml(response.data.url, alt, 'medium'),
      );
      applyMarkdown(result.markdown, result.selectionStart);
      message.success(t('changelog.imageUploadSuccess'));
    } catch (error) {
      console.error(error);
      message.error(t('changelog.imageUploadFailed'));
    } finally {
      uploading.value = false;
    }
  }

  function handlePaste(event: ClipboardEvent) {
    const items = Array.from(event.clipboardData?.items || [])
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file): file is File => Boolean(file));
    const files = items.length
      ? items
      : Array.from(event.clipboardData?.files || []).filter((file) => file.type.startsWith('image/'));
    // 粘贴文字交给浏览器，只接管图片。
    if (!files.length) return;
    event.preventDefault();
    void uploadImage(files);
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) '@/assets/css/ui-density.less';

  .update-editor {
    .workspace-open-surface();
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    height: 100%;
    overflow: hidden;
    color: var(--workspace-text);
    font-size: .ui-font(14px)[];
  }
  .update-editor.is-split {
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .update-editor__header {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: .ui-space(8px)[];
    height: .ui-layout(64px)[];
    padding: 0 .ui-space(24px)[] 0 .ui-space(16px)[];
    border-bottom: 1px solid var(--workspace-divider);
    box-sizing: border-box;
  }
  .update-editor__header h1 {
    flex: none;
    margin: 0;
    font-size: .ui-font(17px)[];
    font-weight: 700;
  }
  .update-editor__status {
    flex: 1;
    min-width: 0;
    color: var(--workspace-muted);
    font-size: .ui-font(13px)[];
  }
  .update-editor__state {
    display: grid;
    grid-row: 2 / -1;
    grid-column: 1 / -1;
    place-content: center;
    justify-items: center;
    color: var(--workspace-muted);
    text-align: center;
  }
  .update-editor__state .b_btn {
    margin: .ui-space(12px)[] auto 0;
  }
  .update-editor__switch {
    display: flex;
    align-items: center;
    gap: .ui-space(12px)[];
    padding: .ui-space(12px)[] .ui-space(24px)[] 0;
  }
  // 公用分段页签的选中文字用原始主色，深色下看不清，这里换成可读的强调色。
  .update-editor__switch :deep(.is-segment .tab.is-active) {
    color: var(--workspace-purple-text);
  }
  .update-editor__form {
    display: flex;
    flex-direction: column;
    gap: .ui-space(16px)[];
    min-height: 0;
    overflow-y: auto;
    padding: .ui-space(20px)[] .ui-space(24px)[] .ui-space(24px)[];
  }
  .is-split .update-editor__form {
    padding: .ui-space(20px)[] .ui-space(28px)[] .ui-space(24px)[] .ui-space(32px)[];
    border-right: 1px solid var(--workspace-divider);
  }
  .update-editor__restored {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 .ui-space(12px)[];
    padding: .ui-space(6px)[] .ui-space(12px)[];
    border-radius: 8px;
    background: var(--workspace-purple-selected);
    font-size: .ui-font(13px)[];
    line-height: 1.6;
  }
  .update-editor__restored .b_btn {
    padding: 0;
  }
  .update-editor__fields {
    display: grid;
    grid-template-columns: minmax(0, 1fr) .ui-layout(116px)[] .ui-layout(160px)[];
    align-items: start;
    gap: .ui-space(12px)[];
  }
  .update-editor__field {
    display: flex;
    flex-direction: column;
    gap: .ui-space(6px)[];
    min-width: 0;
    font-size: .ui-font(13px)[];
    font-weight: 600;
  }
  .update-editor__field small {
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    font-weight: 400;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .update-editor__field small.is-warning {
    color: var(--warning-color);
  }
  .update-editor__field :deep(.b-datetime-trigger) {
    height: .ui-control(36px)[];
    min-height: .ui-control(36px)[];
    justify-content: flex-start;
    gap: .ui-space(8px)[];
    padding: 0 .ui-space(11px)[];
    border: 1px solid var(--bl-input-border-color);
    border-radius: 8px;
    background: var(--bl-input-bg-color);
    font-weight: 400;
  }
  .update-editor__content {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    height: 0;
    min-height: .ui-layout(300px)[];
    overflow: hidden;
    border: 1px solid var(--workspace-border);
    border-radius: 10px;
    transition: border-color 160ms ease-out;
  }
  .update-editor__content:focus-within {
    border-color: var(--bl-input-focus-border-color);
  }
  .update-editor__toolbar {
    display: flex;
    flex: none;
    align-items: center;
    gap: .ui-space(2px)[];
    min-height: .ui-control(42px)[];
    padding: 0 .ui-space(6px)[];
    border-bottom: 1px solid var(--workspace-divider);
  }
  .update-editor__progress {
    margin-left: .ui-space(6px)[];
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    font-variant-numeric: tabular-nums;
  }
  .update-editor__image-size {
    width: .ui-layout(108px)[];
    margin-left: auto;
  }
  .update-editor__textarea {
    flex: 1;
    min-height: 0;
  }
  // 外框由正文区域统一给出，输入框自身不再重复边框和焦点环。
  .update-editor__textarea :deep(.b-textarea) {
    display: block;
    height: 100%;
    padding: .ui-space(14px)[] .ui-space(16px)[] !important;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    font-family: ui-monospace, Menlo, 'JetBrains Mono', 'SFMono-Regular', Consolas, monospace;
    font-size: .ui-font(14px)[];
    line-height: 1.8;
    outline: none;
    resize: none;
    word-break: normal;
  }
  .update-editor__preview {
    min-height: 0;
    overflow-y: auto;
    padding: .ui-space(12px)[] .ui-space(24px)[] .ui-space(40px)[];
  }
  .is-split .update-editor__preview {
    padding-inline: .ui-space(40px)[];
  }
  .update-editor__preview-label {
    margin: 0;
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
    line-height: .ui-layout(32px)[];
  }
  .update-editor__preview-empty {
    margin: .ui-space(18px)[] 0 0;
    color: var(--workspace-muted);
  }

  .update-editor.is-mobile {
    .update-editor__switch {
      padding: .ui-space(4px)[] .ui-space(16px)[] 0;
    }
    .update-editor__switch :deep(.is-segment .tab) {
      min-height: .ui-control(44px)[];
      padding: 0 .ui-space(18px)[];
      font-size: .ui-font(14px)[];
    }
    .update-editor__status {
      font-size: .ui-font(12px)[];
      line-height: 1.5;
    }
    .update-editor__field :deep(.b-datetime-trigger) {
      height: .ui-control(44px)[];
      min-height: .ui-control(44px)[];
    }
    .update-editor__more.b_btn {
      width: .ui-control(44px)[];
      min-width: .ui-control(44px)[];
      height: .ui-control(44px)[];
      padding: 0;
    }
    // 底部固定操作条浮在页面上，给它留出高度。
    .update-editor__form,
    .update-editor__preview {
      padding: .ui-space(16px)[] .ui-space(16px)[] calc(var(--ui-layout-92, 92px) + env(safe-area-inset-bottom));
      overscroll-behavior-y: contain;
    }
    .update-editor__fields {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }
    .is-title {
      grid-column: 1 / -1;
    }
    .update-editor__field :deep(.b-input),
    .update-editor__textarea :deep(.b-textarea) {
      font-size: .ui-font(16px)[];
    }
    .update-editor__toolbar {
      min-height: .ui-control(48px)[];
    }
    .update-editor__toolbar :deep(.b_btn.is-icon-only) {
      width: .ui-control(40px)[];
      height: .ui-control(44px)[];
    }
  }
</style>
