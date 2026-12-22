<template>
  <ResourcePageShell
    :class="{ 'cloud-space-page--desktop': !bookmark.isMobile }"
    :title="$t('cloudSpace.title')"
    accent="file"
    layout="workspace"
    :show-header="!bookmark.isMobile"
    :compact-header="!bookmark.isMobile"
    :style="{ '--cloud-title-width': sidebar && !sidebar.collapsed ? sidebar.width + 'px' : undefined }"
    :title-actionable="!bookmark.isMobile"
    @title-click="resetCloudSpace"
  >
    <template #feedback><InlineReceipt v-model="selection.store.receipt" /></template>
    <template #title-prefix>
      <span class="cloud-emblem" aria-hidden="true"><SvgIcon :src="icon.resource.cloud" size="21" /></span>
    </template>
    <template v-if="!bookmark.isMobile" #meta>
      <div class="cloud-header-line">
        <strong :title="mobileCurrentFolderLabel" class="cloud-current-folder">{{ mobileCurrentFolderLabel }}</strong>
        <CloudFileCountSummary
          class="cloud-header-count"
          :counts="currentFolderCounts"
          :file-total="cloud.fileTotal"
          :all-file-count="cloud.allFileCount"
          :filtered="hasFileFilters"
          :loading="cloud.loading || cloud.folderLoading"
          :search-pending="cloud.searchPending"
          :include-descendants="cloud.includeDescendants"
          :folder-name="cloud.folder.name"
          compact
        />
        <div ref="receiptHost" class="cloud-upload-feedback"></div>
      </div>
    </template>
    <template v-if="!bookmark.isMobile" #actions>
      <div class="cloud-search-action">
        <BInput
          v-model:value="cloud.searchFileName"
          :placeholder="$t('cloudSpace.searchFile')"
          :aria-label="$t('cloudSpace.searchFile')"
          clearable
          @input="onCloudSearchInput"
          @enter="submitCloudSearch"
        >
          <template #prefix>
            <SvgIcon :src="icon.navigation.search" size="16" />
          </template>
        </BInput>
      </div>
      <FileTypeFilter class="cloud-type-filter" />
      <BTooltip class="cloud-sort-tooltip" :title="`${$t('cloudSpace.sort')}：${cloudSortLabel}`">
        <div class="cloud-sort-control">
          <BSelect
            class="cloud-sort-select"
            variant="compact"
            :leading-icon="icon.cloudSpace.sort"
            :highlighted="cloudSortValue !== 'createTime:desc'"
            :value="cloudSortValue"
            :options="cloudSortOptions"
            :aria-label="$t('cloudSpace.sort')"
            @change="changeCloudSort"
          />
        </div>
      </BTooltip>
      <div class="cloud-view-toggle" :aria-label="$t('cloudSpace.viewMode')">
        <BTooltip :title="$t('note.cardView')">
          <BButton
            class="cloud-view-button"
            :class="{ active: viewMode === 'card' }"
            :aria-label="$t('note.cardView')"
            :aria-pressed="viewMode === 'card'"
            @click="setViewMode('card')"
          >
            <SvgIcon :src="icon.navigation.portal" size="15" />
            <span class="cloud-view-label">{{ $t('note.cardView') }}</span>
          </BButton>
        </BTooltip>
        <BTooltip :title="$t('note.listView')">
          <BButton
            class="cloud-view-button"
            :class="{ active: viewMode === 'table' }"
            :aria-label="$t('note.listView')"
            :aria-pressed="viewMode === 'table'"
            @click="setViewMode('table')"
          >
            <SvgIcon :src="icon.filterPanel.list" size="15" />
            <span class="cloud-view-label">{{ $t('note.listView') }}</span>
          </BButton>
        </BTooltip>
      </div>
      <BBatchToggle
        class="batch-toggle-btn"
        @click="toggleBatchMode"
        v-click-log="{ module: '云空间', operation: batchMode ? '退出批量操作' : '开启批量操作' }"
        :active="batchMode"
      />
      <HandleBtnGroup class="header-handle-group" />
    </template>

    <CloudStorageBar v-if="bookmark.isMobile" ref="mobileCloudStorageBar" mobile />
    <div
      ref="cloudContainerRef"
      class="cloud-container"
      @dragenter.prevent
      @dragover.capture="guardFileDrag"
      @drop.capture="guardFileDrag"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <!-- 拖拽提示层 -->
      <div v-if="dragActive" class="drag-overlay">
        <div class="drag-content">
          <svg-icon :src="icon.file_upload" size="64" color="var(--primary-color)" />
          <p>{{ $t('cloudSpace.dropFiles') }}</p>
        </div>
      </div>

      <div v-if="showInboxFileOrganizer" class="inbox-file-organizer">
        <span v-if="cloud.loading">{{ t('inbox.locatingFile') }}</span>
        <template v-else-if="organizingFile?.isPending === false">
          <span>{{ t('inbox.alreadyCompleted') }}</span>
          <BButton size="small" @click="returnToPendingFiles">{{ t('noteDetail.backToOrganizer') }}</BButton>
        </template>
        <template v-else-if="organizingFile">
          <InlineReceipt v-if="completionFailure" v-model="completionFailure" />
          <span v-else>{{ t('inbox.completeFileHint', { name: organizingFile.fileName }) }}</span>
          <BButton type="primary" size="small" :disabled="renamingFile" :loading="completingInbox" @click="completeOrganizingFile">
            {{ t('inbox.complete') }}
          </BButton>
        </template>
        <template v-else>
          <span>{{ t('inbox.fileOutsideList') }}</span>
          <BButton size="small" :loading="locatingFile" @click="locateOrganizingFile">
            {{ t('inbox.locateFile') }}
          </BButton>
        </template>
      </div>
      <div v-if="bookmark.isMobile" class="mobile-folder-filter">
        <div v-if="mobileSearchOpen" id="mobile-cloud-search" class="mobile-cloud-search">
          <BInput
            ref="mobileSearchInput"
            v-model:value="cloud.searchFileName"
            :placeholder="$t('cloudSpace.searchFile')"
            :aria-label="$t('cloudSpace.searchFile')"
            clearable
            @input="onCloudSearchInput"
            @enter="submitCloudSearch"
          >
            <template #prefix>
              <SvgIcon :src="icon.navigation.search" size="16" />
            </template>
          </BInput>
        </div>

        <template v-else>
          <BButton
            class="mobile-folder-trigger"
            :class="{ 'is-folder': cloud.folder.id !== 'all' }"
            :aria-label="$t('cloudSpace.openFolderTree')"
            @click="mobileFolderDrawerOpen = true"
          >
            <span class="cloud-emblem" aria-hidden="true"><SvgIcon :src="icon.resource.cloud" size="13" /></span>
            <span class="mobile-folder-trigger__label">{{ mobileCurrentFolderLabel }}</span>
            <SvgIcon :src="icon.noteTree.chevron" size="15" aria-hidden="true" />
          </BButton>

          <span class="mobile-cloud-count">{{
            cloud.loading
              ? '—'
              : t(hasFileFilters ? 'cloudSpace.shortFound' : 'cloudSpace.shortCount', { count: cloud.fileTotal })
          }}</span>
        </template>
        <BButton
          class="mobile-cloud-search-toggle"
          :class="{ active: mobileSearchOpen || Boolean(cloud.searchFileName) }"
          :aria-label="mobileSearchOpen ? t('common.close') : t('cloudSpace.searchFile')"
          :aria-expanded="mobileSearchOpen"
          aria-controls="mobile-cloud-search"
          @click="toggleMobileSearch"
        >
          <SvgIcon :src="mobileSearchOpen ? icon.common.close : icon.navigation.search" size="18" />
        </BButton>

        <FileTypeFilter
          class="cloud-type-filter"
          :sort-value="cloudSortValue"
          :sort-options="cloudSortOptions"
          @sort="changeCloudSort"
        />
        <BButton
          class="mobile-view-switch"
          icon-only
          :aria-label="t(viewMode === 'card' ? 'note.listView' : 'note.cardView')"
          @click="setViewMode(viewMode === 'card' ? 'table' : 'card')"
        >
          <SvgIcon :src="viewMode === 'card' ? icon.filterPanel.list : icon.navigation.portal" size="18" />
        </BButton>
      </div>
      <div v-if="bookmark.isMobile" ref="receiptHost" class="cloud-upload-feedback"></div>
      <div class="content-area">
        <CloudFolderSidebar
          ref="sidebar"
          v-if="!bookmark.isMobile"
          :current-folder="cloud.folder.id === 'all' ? '' : mobileCurrentFolderLabel"
        >
          <CloudFolder
            :can-manage-tags="user.adminContext?.mode !== 'readonly'"
            @uploadFiles="onUploadFiles"
            @manage-tags="openFolderTags"
          >
            <template #scope>
              <CloudFileScopeControl
                compact
                :include-descendants="cloud.includeDescendants"
                :all-files="cloud.folder.id === 'all'"
                :counts="currentFolderCounts"
                :disabled="scopeDisabled"
                :local-only="fileScope.localOnly.value"
                :error="fileScope.error.value"
                @change="changeFileScope"
                @retry="fileScope.retry"
              />
            </template>
            <template #storage><CloudStorageBar /></template>
          </CloudFolder>
        </CloudFolderSidebar>
        <FieldList
          :view-mode="viewMode"
          :batch-mode="batchMode"
          :clear-key="clearSelectionKey"
          :descendant-file-count="Math.max(0, (currentFolderCounts?.total || 0) - (currentFolderCounts?.direct || 0))"
          :scope-disabled="scopeDisabled"
          @show-descendants="changeFileScope(true)"
          @preview-file="previewFile"
          @move-field="moveField"
          @files-deleted="handleFilesDeleted"
          @exit-batch="toggleBatchMode"
          @request-upload="openCurrentFolderUpload"
          @clear-filters="clearFileFilters"
        />
      </div>
    </div>
    <MoveFile
      v-model:visible="moveCfg.moveFileVisible"
      :files="moveCfg.files"
      :selection-operation="moveCfg.operation"
      :selection-scope="moveCfg.scope"
      @moved="handleMoveDone"
    />
    <MobileCloudFolderDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobileFolderDrawerOpen"
      :include-descendants="cloud.includeDescendants"
      :folders="cloud.folderList"
      :current-folder-id="String(cloud.folder.id || 'all')"
      :all-file-count="cloud.allFileCount"
      :expanded-ids="cloud.expandedFolderIds"
      :loading="cloud.folderLoading"
      @select="selectMobileFolderFromTree"
      @toggle="cloud.toggleFolderExpanded"
    />
    <CloudFolderMoveModal
      v-if="bookmark.isMobile"
      v-model:visible="mobileFolderMoveVisible"
      :folder="mobileMovingFolder"
      @moved="handleMobileFolderMoved"
    />
    <CloudFolderClearModal
      v-if="bookmark.isMobile"
      v-model:visible="mobileFolderClearVisible"
      :folder="mobileClearingFolder"
      :folders="cloud.folderList"
    />

    <CloudFolderTagsModal
      v-model:visible="folderTagsVisible"
      :folder="taggingFolder"
      :folders="cloud.folderList"
      @prepared="openPreparedFolderTags"
    />

    <!-- 全屏文件预览 -->
    <FilePreview
      v-if="previewVisible"
      v-model:visible="previewVisible"
      :file-info="previewFileInfo"
      :pdf-excerpt="previewPdfExcerpt"
      :show-next="cloud.fileTotal > 1"
      :text-edit-scope="previewTextEditScope"
      :text-edit-folders="cloud.folderList"
      @prev="previewPrevFile"
      @next="previewNextFile"
      @close="closePreview"
      @text-edit-saved="handleTextEditSaved"
    />
    <MobileCloudUploadEntry v-if="bookmark.isMobile && mobileUploadOpen" v-model:open="mobileUploadOpen" />
    <MobileCloudSpaceActionsDrawer
      v-if="bookmark.isMobile"
      v-model:open="mobilePageActionsOpen"
      :can-upload="user.adminContext?.mode !== 'readonly'"
      @upload="mobileUploadOpen = true"
      @storage="openMobileStorageDetails(0)"
      :batch-mode="batchMode"
      :creating="mobileFolderCreating"
      :folders="cloud.folderList"
      :current-folder-id="String(cloud.folder.id || '')"
      :max-depth="cloud.folderMaxDepth"
      :folder-mutation-id="mobileFolderMutationId"
      :sort-value="cloudSortValue"
      :sort-options="cloudSortOptions"
      :include-descendants="cloud.includeDescendants"
      :scope-disabled="scopeDisabled"
      :scope-counts="currentFolderCounts"
      :scope-local="fileScope.localOnly.value"
      :scope-error="fileScope.error.value"
      :before-open-create-folder="allowMobileFolderCreate"
      :before-manage-folders="allowMobileFolderCreate"
      :can-manage-tags="user.adminContext?.mode !== 'readonly'"
      @batch="toggleBatchMode"
      @sort="changeCloudSort"
      @scope-change="changeFileScope"
      @scope-retry="fileScope.retry"
      @create-folder="createMobileFolder"
      @rename-folder="renameMobileFolder"
      @move-folder="openMobileFolderMove"
      @manage-folder-tags="openFolderTags"
      @clear-folder-files="openMobileFolderClear"
      @delete-folder="requestMobileFolderDelete"
      @navigate="(path) => router.push(path)"
    />
  </ResourcePageShell>
</template>

<script lang="ts" setup>
  import InlineReceipt from '@/components/base/InlineReceipt.vue';
  import icon from '@/config/icon';
  import { isEditableShortcutTarget } from '@/config/keyboardShortcuts';
  import { hasActiveModalLayer } from '@/utils/modalLayer';
  import { useFileDropNavigationGuard } from '@/composables/useFileDropNavigationGuard';
  import { useResourceSelection } from '@/composables/useResourceSelection';
  import type { SelectedResource, SelectionOperation } from '@/store/resourceSelection';
  import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
  import { bookmarkStore, cloudSpaceStore, inboxStore, useUserStore } from '@/store';
  import { storeToRefs } from 'pinia';
  import useCloudUpload from '@/store/cloudUpload';
  import HandleBtnGroup from '@/components/cloudSpace/HandleBtnGroup.vue';
  import CloudStorageBar from '@/components/cloudSpace/CloudStorageBar.vue';
  import CloudFileCountSummary from '@/components/cloudSpace/CloudFileCountSummary.vue';
  import CloudFileScopeControl from '@/components/cloudSpace/CloudFileScopeControl.vue';
  import { useCloudFileScope } from '@/composables/useCloudFileScope';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import CloudFolder from '@/components/cloudSpace/CloudFolder.vue';
  import CloudFolderSidebar from '@/components/cloudSpace/CloudFolderSidebar.vue';
  import FileTypeFilter from '@/components/cloudSpace/FileTypeFilter.vue';
  import MoveFile from '@/components/cloudSpace/MoveFile.vue';
  import { recordOperation } from '@/api/commonApi.ts';
  import type { CloudTextEditResult } from '@/api/cloudTextEditApi';
  import type { PdfExcerptHandler } from '@/utils/pdfExcerpt';
  import { updatePreference } from '@/utils/savePreference';
  import { useRoute, useRouter } from 'vue-router';
  import { useI18n } from 'vue-i18n';

  import FieldList from '@/components/cloudSpace/fieldList.vue';

  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BBatchToggle from '@/components/base/BasicComponents/BBatchToggle.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import ResourcePageShell from '@/components/base/ResourcePageShell.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { useInboxOrganizer } from '@/composables/useInboxOrganizer';
  import { CLOUD_FILE_CATEGORY_ORDER } from '@/constants/cloudFileCategory.ts';
  import { apiBasePost } from '@/http/request';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import MobileCloudSpaceActionsDrawer from '@/components/cloudSpace/MobileCloudSpaceActionsDrawer.vue';
  import MobileCloudFolderDrawer from '@/components/cloudSpace/MobileCloudFolderDrawer.vue';
  import CloudFolderMoveModal from '@/components/cloudSpace/CloudFolderMoveModal.vue';
  import CloudFolderClearModal from '@/components/cloudSpace/CloudFolderClearModal.vue';
  import CloudFolderTagsModal from '@/components/cloudSpace/CloudFolderTagsModal.vue';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { isResourceAccessFailure, useResourceLoginPrompt } from '@/composables/useResourceLoginPrompt';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import FilePreviewLoadingState from '@/components/cloudSpace/FilePreviewLoadingState.vue';
  import type { CloudFileSort, CloudFileSortField, CloudFileSortOrder } from '@/store/cloudSpace';
  import type { CloudFolderNode } from '@/types/cloudFolder';
  import {
    cloudFolderAncestors,
    cloudFolderFileTotals,
    collectCloudFolderDescendantIds,
  } from '@/utils/cloudFolderTree';
  const FilePreview = defineAsyncComponent({
    loader: () => import('@/components/FilePreview.vue'),
    loadingComponent: FilePreviewLoadingState,
    delay: 0,
    suspensible: false,
  });

  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const cloud = cloudSpaceStore();
  const inbox = inboxStore();
  const upload = useCloudUpload();
  const { receiptHost } = storeToRefs(upload);
  const user = useUserStore();
  const fileScope = useCloudFileScope();
  const scopeReady = ref(false);
  let initializationGeneration = 0;
  let scopeLoad: Promise<void> | null = null;
  const route = useRoute();
  const router = useRouter();
  const reportResourceLogin = useResourceLoginPrompt();
  const { completionFailure, isOrganizingFromInbox, completingInbox, completeInboxResource } = useInboxOrganizer();
  const deletedOrganizingFileId = ref('');
  const organizingFileId = computed(() => {
    const value = route.query.fileId;
    return Array.isArray(value) ? String(value[0] || '') : String(value || '');
  });
  const showInboxFileOrganizer = computed(
    () =>
      isOrganizingFromInbox.value &&
      Boolean(organizingFileId.value) &&
      deletedOrganizingFileId.value !== organizingFileId.value,
  );

  function queryValue(value: unknown) {
    return Array.isArray(value) ? String(value[0] || '') : String(value || '');
  }

  function getRouteFileId() {
    return queryValue(route.query.fileId);
  }

  function getRouteFolderId() {
    return queryValue(route.query.folderId);
  }

  function routeQueryWith(key: 'fileId' | 'folderId' | 'fileName', value = '') {
    const query = { ...route.query };
    if (value) query[key] = value;
    else delete query[key];
    return query;
  }

  function syncFileRoute(fileId = '') {
    // 整理入口的 fileId 绑定待整理对象，预览其他文件不能替换它。
    if (isOrganizingFromInbox.value || getRouteFileId() === fileId) return Promise.resolve();
    return router.replace({ path: '/cloudSpace', query: routeQueryWith('fileId', fileId) });
  }

  function syncFolderRoute(folderId = '') {
    if (getRouteFolderId() === folderId) return;
    void router.replace({ path: '/cloudSpace', query: routeQueryWith('folderId', folderId) });
  }

  function handleFilesDeleted(fileIds: string[]) {
    const currentId = organizingFileId.value;
    if (!currentId || !fileIds.map(String).includes(currentId)) return;

    // 后端删除事务已同步清理待整理关系；先在本地隐藏入口，再清理只属于该目标的路由上下文。
    deletedOrganizingFileId.value = currentId;
    const query = { ...route.query };
    delete query.fileId;
    delete query.fileName;
    delete query.organize;
    delete query.from;
    void router.replace({ path: '/cloudSpace', query });
  }

  const organizingFile = computed(() => {
    if (!showInboxFileOrganizer.value || cloud.loading || cloud.fileError) return null;
    return cloud.fileList.find((file) => String(file.id) === organizingFileId.value);
  });
  const locatingFile = ref(false);

  async function locateOrganizingFile() {
    if (locatingFile.value || !showInboxFileOrganizer.value) return;
    const id = organizingFileId.value;
    const path = route.fullPath;
    const identity = cloudIdentityKey.value;
    locatingFile.value = true;
    try {
      const res = await apiBasePost('/api/file/getFileInfo', { id }, { silent: true }).catch(() => null);
      if (path !== route.fullPath || identity !== cloudIdentityKey.value || !showInboxFileOrganizer.value) return;
      const file = res?.status === 200 && res.data ? normalizeFileInfo(res.data) : null;
      if (!file || file.id !== id || !file.fileName) {
        message.warning(t(isResourceAccessFailure(res?.status) ? 'cloudSpace.fileUnavailable' : 'inbox.locateFailed'));
        return;
      }
      window.clearTimeout(cloudSearchTimer);
      cloud.pendingOnly = false;
      cloud.typeCheckValue = [...CLOUD_FILE_CATEGORY_ORDER];
      const query = routeQueryWith('fileName', file.fileName);
      delete query.folderId;
      cloud.searchFileName = file.fileName;
      await router.replace({ query, hash: route.hash });
      if (identity === cloudIdentityKey.value && id === organizingFileId.value) await initializeCloudSpace();
    } finally {
      locatingFile.value = false;
    }
  }

  async function completeOrganizingFile() {
    if (!organizingFile.value || organizingFile.value.isPending === false || renamingFile.value) return;
    const completed = await completeInboxResource('file', organizingFileId.value);
    if (!completed) return;
    message.success(t('inbox.completedSuccess'));
    returnToPendingFiles();
  }

  function returnToPendingFiles() {
    router.push({ path: '/organize', query: { issue: 'pending', resourceType: 'file' } });
  }

  const CLOUD_SPACE_VIEW_STORAGE_KEY = 'cloud-space-view-mode';

  const sidebar = ref<InstanceType<typeof CloudFolderSidebar> | null>(null);
  const mobileCloudStorageBar = ref<{ openDetails: (shortfallMb?: number) => void } | null>(null);
  const selection = useResourceSelection(
    'files',
    computed(() => cloud.fileList),
    'file',
    computed(() => cloud.loading),
    () => cloud.refreshLoadedFiles(),
  );
  const batchMode = selection.mode;
  const renamingFile = computed(() => cloud.fileList.some((file) => file.isRename));
  const scopeDisabled = computed(
    () =>
      fileScope.loading.value ||
      fileScope.saving.value ||
      fileScope.error.value === 'load' ||
      selection.busy.value ||
      renamingFile.value,
  );
  function changeFileScope(value: boolean) {
    if (scopeDisabled.value) return;
    void fileScope.save(value);
  }
  let appliedFileScope = cloud.includeDescendants;
  watch([() => cloud.includeDescendants, () => selection.busy.value || renamingFile.value], ([scope, busy]) => {
    if (busy || scope === appliedFileScope) return;
    appliedFileScope = scope;
    if (!scopeReady.value || cloud.folder.id === 'all') return;
    selection.clear();
    clearSelectionKey.value++;
    void cloud.queryFieldList();
  });
  const MobileCloudUploadEntry = defineAsyncComponent(
    () => import('@/components/cloudSpace/MobileCloudUploadEntry.vue'),
  );
  const mobileUploadOpen = ref(false);
  const mobilePageActionsOpen = ref(false);
  const mobileFolderDrawerOpen = ref(false);
  const cloudContainerRef = ref<HTMLElement | null>(null);
  const mobileFolderCreating = ref(false);
  const mobileFolderMutationId = ref('');
  const mobileFolderMoveVisible = ref(false);
  const mobileMovingFolder = ref<CloudFolderNode | null>(null);
  const mobileFolderClearVisible = ref(false);
  const mobileClearingFolder = ref<CloudFolderNode | null>(null);
  const folderTagsVisible = ref(false);
  const taggingFolder = ref<CloudFolderNode | null>(null);

  function openFolderTags(folder: CloudFolderNode) {
    if (selection.busy.value || blockGuestWrite('update-file-tags') || user.adminContext?.mode === 'readonly') return;
    const snapshot = { ...folder };
    void closeCurrentMobileOverlayThen(
      () => {
        mobilePageActionsOpen.value = false;
      },
      () => {
        taggingFolder.value = snapshot;
        folderTagsVisible.value = true;
      },
    );
  }

  function openPreparedFolderTags(items: SelectedResource[]) {
    void closeCurrentMobileOverlayThen(
      () => {
        folderTagsVisible.value = false;
      },
      () => {
        void selection.openTags('add', items);
      },
    );
  }

  function openMobileStorageDetails(shortfallMb: number) {
    mobileCloudStorageBar.value?.openDetails(shortfallMb);
  }
  // 视图优先取用户偏好(设置页「云空间视图」/ 跨设备),再回退本浏览器独立缓存,最后卡片——与标签详情/资源中心对齐。
  // user 偏好在 App.vue setup 阶段已从 localStorage 早恢复,本路由组件 setup 时已就绪。
  const viewMode = ref<'card' | 'table'>(
    (user.preferences.cloudView as 'card' | 'table') ||
      (localStorage.getItem(CLOUD_SPACE_VIEW_STORAGE_KEY) as 'card' | 'table') ||
      'card',
  );
  const cloudSortOptions = computed(() => [
    { value: 'createTime:desc', label: t('cloudSpace.sortLatest') },
    { value: 'createTime:asc', label: t('cloudSpace.sortEarliest') },
    { value: 'fileName:asc', label: t('cloudSpace.sortNameAsc') },
    { value: 'fileName:desc', label: t('cloudSpace.sortNameDesc') },
    { value: 'fileSize:desc', label: t('cloudSpace.sortSizeDesc') },
    { value: 'fileSize:asc', label: t('cloudSpace.sortSizeAsc') },
  ]);
  const cloudSortValue = computed(() => `${cloud.fileSort.field}:${cloud.fileSort.order}`);
  const cloudSortLabel = computed(
    () =>
      cloudSortOptions.value.find((option) => option.value === cloudSortValue.value)?.label ||
      t('cloudSpace.sortLatest'),
  );

  // 在页面统一刷新，避免切换端型时重复监听。变更排序自身已触发查询。
  watch([() => cloud.typeCheckValue, () => cloud.pendingOnly, () => cloud.fileSort], (next, previous) => {
    if (next[2] === previous[2]) void cloud.queryFieldList();
  });

  async function changeCloudSort(value: string | number) {
    const [field, order] = String(value).split(':') as [CloudFileSortField, CloudFileSortOrder];
    if (!['createTime', 'fileName', 'fileSize'].includes(field) || !['asc', 'desc'].includes(order)) return;
    await cloud.setFileSortValue({ field, order } as CloudFileSort);
    await nextTick();
    const scrollElement = cloudContainerRef.value?.querySelector<HTMLElement>('[data-mobile-resource-scroll]');
    if (scrollElement) scrollElement.scrollTop = 0;
  }
  // 切换云空间视图:本地即时生效(下方 watch 写独立缓存)+ 记忆到偏好(登录用户同步后端、设置页可改)
  function setViewMode(mode: 'card' | 'table') {
    if (viewMode.value === mode) return;
    viewMode.value = mode;
    updatePreference({ cloudView: mode }).catch(() => {});
  }
  const mobileSearchOpen = ref(Boolean(getRouteFileName() || cloud.searchFileName));
  const mobileSearchInput = ref<{ focus: () => void } | null>(null);
  async function toggleMobileSearch() {
    mobileSearchOpen.value = !mobileSearchOpen.value;
    if (mobileSearchOpen.value) {
      await nextTick();
      mobileSearchInput.value?.focus();
    } else if (cloud.searchFileName) {
      cloud.searchFileName = '';
      await submitCloudSearch();
    }
  }
  watch(
    () => cloud.searchFileName,
    (value) => {
      if (value) mobileSearchOpen.value = true;
    },
  );

  let cloudSearchTimer = 0;
  let suppressRouteFileNameWatch = false;
  let suppressFolderRouteWatch = Boolean(getRouteFolderId());
  let folderListLoaded = cloud.folderList.length > 0;
  let unavailableFolderId = '';
  function onCloudSearchInput() {
    window.clearTimeout(cloudSearchTimer);
    if (!cloud.searchFileName) {
      void submitCloudSearch();
      return;
    }
    cloud.beginSearchInput();
    cloudSearchTimer = window.setTimeout(() => void submitCloudSearch(), 220);
  }

  async function submitCloudSearch() {
    window.clearTimeout(cloudSearchTimer);
    if (route.path !== '/cloudSpace') return;
    const fileName = cloud.searchFileName;
    if (getRouteFileName() !== fileName) {
      await router.replace({ path: '/cloudSpace', query: routeQueryWith('fileName', fileName) });
    }
    if (route.path === '/cloudSpace' && cloud.searchFileName === fileName) {
      void cloud.queryFieldList();
    }
  }

  const cloudIdentityKey = computed(() =>
    [
      user.id || '',
      user.role || '',
      user.visitorWorkspace ? 'visitor-workspace' : '',
      user.adminContext?.subjectUserId || '',
      user.adminContext?.mode || '',
    ].join('|'),
  );

  useMobileTopBar(['cloudSpace'], {
    onBack: () => toggleBatchMode(),
    canGoBack: () => batchMode.value,
    onTitleClick: resetCloudSpace,
    searchSourceType: 'file',
    onAuxiliaryAction: () => {
      if (batchMode.value) {
        toggleBatchMode();
        return;
      }
      mobilePageActionsOpen.value = true;
    },
    auxiliaryActionLabel: () => t(batchMode.value ? 'cloudSpace.exitBatch' : 'common.more'),
    auxiliaryActionIcon: () => (batchMode.value ? icon.common.close : icon.common.more),
  });

  // 拖拽状态
  const dragActive = ref(false);

  const mobileCurrentFolderLabel = computed(() => {
    if (cloud.folder.id === 'all') return t('cloudSpace.allFile');
    const breadcrumbs = cloudFolderAncestors(cloud.folderList, String(cloud.folder.id));
    return breadcrumbs.length ? breadcrumbs.map((folder) => folder.name).join(' / ') : cloud.folder.name;
  });

  const folderFileTotals = computed(() => cloudFolderFileTotals(cloud.folderList));
  const currentFolderCounts = computed(() => {
    const folder = cloud.folderList.find((item) => item.id === String(cloud.folder.id));
    return folder
      ? { direct: folder.directFileCount, total: folderFileTotals.value.get(folder.id) ?? folder.directFileCount }
      : null;
  });
  const hasFileFilters = computed(
    () =>
      Boolean(cloud.searchFileName.trim()) ||
      cloud.pendingOnly ||
      cloud.typeCheckValue.length !== CLOUD_FILE_CATEGORY_ORDER.length,
  );

  async function selectMobileFolderFromTree(folder: CloudFolderNode | null) {
    await closeCurrentMobileOverlayThen(
      () => {
        mobileFolderDrawerOpen.value = false;
      },
      async () => {
        cloud.folder = folder ? { id: folder.id, name: folder.name } : { name: t('cloudSpace.allFile'), id: 'all' };
        if (folder) cloud.expandFolderAncestors(folder.id);
        await cloud.queryFieldList();
      },
    );
  }

  function getRouteFileName() {
    const value = route.query.fileName;
    return Array.isArray(value) ? String(value[0] || '') : String(value || '');
  }

  async function applyFolderFromRoute() {
    if (!scopeReady.value) return;
    const folderId = getRouteFolderId();
    if (folderId && !folderListLoaded) return;
    const targetFolder = folderId ? cloud.folderList.find((folder) => String(folder.id) === folderId) : null;
    if (folderId && !targetFolder) {
      if (!getRouteFileId() && reportResourceLogin('cloudSpace', route.fullPath)) return;
      syncFolderRoute('');
      if (unavailableFolderId !== folderId) {
        unavailableFolderId = folderId;
        message.warning(t('cloudSpace.folderUnavailable'));
      }
    } else {
      unavailableFolderId = '';
    }
    const targetFolderId = targetFolder ? String(targetFolder.id) : 'all';
    if (String(cloud.folder?.id || 'all') === targetFolderId) {
      suppressFolderRouteWatch = false;
      return;
    }
    suppressFolderRouteWatch = true;
    cloud.folder = targetFolder
      ? { name: targetFolder.name, id: String(targetFolder.id) }
      : { name: t('cloudSpace.allFile'), id: 'all' };
    cloud.queryFieldList();
    await nextTick();
    suppressFolderRouteWatch = false;
  }

  async function initializeCloudSpace(fileName = getRouteFileName()) {
    const initialization = ++initializationGeneration;
    if (!scopeReady.value) {
      cloud.loading = true;
      await (scopeLoad ||= fileScope.load());
      if (initialization !== initializationGeneration) return;
      scopeReady.value = true;
    }
    suppressFolderRouteWatch = Boolean(getRouteFolderId());
    cloud.folder = {
      name: t('cloudSpace.allFile'),
      id: 'all',
    };
    cloud.searchFileName = fileName;
    cloud.queryFieldList();

    if (getRouteFolderId()) {
      void applyFolderFromRoute();
    } else {
      void nextTick(() => {
        suppressFolderRouteWatch = false;
      });
    }
  }

  function clearFileFilters() {
    window.clearTimeout(cloudSearchTimer);
    cloud.searchFileName = '';
    mobileSearchOpen.value = false;
    // 与搜索框的清空操作保持一致，保留正在浏览的目录及其他查询参数。
    if (getRouteFileName()) void router.replace({ path: '/cloudSpace', query: routeQueryWith('fileName') });
    cloud.pendingOnly = false;
    cloud.typeCheckValue = [...CLOUD_FILE_CATEGORY_ORDER];
  }

  async function resetCloudSpace() {
    window.clearTimeout(cloudSearchTimer);
    suppressRouteFileNameWatch = true;
    suppressFolderRouteWatch = true;
    try {
      if (route.path !== '/cloudSpace' || Object.keys(route.query).length) {
        await router.replace({ path: '/cloudSpace', query: {} });
      }
    } finally {
      suppressRouteFileNameWatch = false;
    }

    cloud.folder = {
      name: t('cloudSpace.allFile'),
      id: 'all',
    };
    clearFileFilters();
    await nextTick();
    suppressFolderRouteWatch = false;
  }

  const moveCfg = reactive({
    moveFileVisible: false,
    scope: '',
    files: [],
    operation: null as SelectionOperation | null,
  });
  const clearSelectionKey = ref(0);

  const toggleBatchMode = () => {
    batchMode.value = !batchMode.value;
    if (!batchMode.value) {
      clearSelectionKey.value += 1;
    }
  };

  function allowMobileFolderCreate() {
    return !blockGuestWrite('manage-folder');
  }

  async function createMobileFolder(name: string, parentId: string | null) {
    if (blockGuestWrite('manage-folder') || mobileFolderCreating.value) return;
    mobileFolderCreating.value = true;
    try {
      const res = await apiBasePost('/api/file/addFolder', { name, parentId }, { silent: true });
      if (res?.status !== 200 || res.data === undefined || res.data === null) {
        message.error(res?.msg || t('cloudSpace.createFolderFailed'));
        return;
      }

      const folderId = String(res.data);
      if (parentId) cloud.setFolderExpanded(parentId, true);
      const folderRefreshed = await cloud.queryFolder();
      const createdFolder = folderRefreshed
        ? cloud.folderList.find((folder) => String(folder.id) === folderId)
        : undefined;
      if (createdFolder) {
        cloud.folder = { id: createdFolder.id, name: createdFolder.name };
        cloud.expandFolderAncestors(createdFolder.id);
      }
      mobilePageActionsOpen.value = false;
      recordOperation({ module: '云空间', operation: `新增文件夹成功【${name}】` });
      message.success(t('cloudSpace.createFolderSuccess', { name }));
      await cloud.queryFieldList();
    } catch {
      message.error(t('cloudSpace.createFolderFailed'));
    } finally {
      mobileFolderCreating.value = false;
    }
  }

  async function renameMobileFolder(folder: CloudFolderNode, done: (success: boolean) => void) {
    if (blockGuestWrite('manage-folder') || mobileFolderMutationId.value) {
      done(false);
      return;
    }
    mobileFolderMutationId.value = folder.id;
    let success = false;
    try {
      const res = await apiBasePost('/api/file/updateFolder', folder, { silent: true });
      if (res?.status !== 200) {
        message.error(res?.msg || t('cloudSpace.renameFolderFailed'));
        return;
      }

      cloud.folderList = cloud.folderList.map((item) =>
        String(item.id) === folder.id ? { ...item, name: folder.name } : item,
      );
      if (String(cloud.folder.id) === folder.id) {
        cloud.folder = { id: cloud.folder.id, name: folder.name };
      }
      recordOperation({ module: '云空间', operation: `重命名文件夹成功【${folder.name}】` });
      message.success(t('cloudSpace.renameFolderSuccess', { name: folder.name }));
      success = true;
      await cloud.queryFolder();
      void cloud.queryFieldList();
    } catch {
      message.error(t('cloudSpace.renameFolderFailed'));
    } finally {
      mobileFolderMutationId.value = '';
      done(success);
    }
  }

  function openMobileFolderMove(folder: CloudFolderNode) {
    if (blockGuestWrite('manage-folder')) return;
    void closeCurrentMobileOverlayThen(
      () => {
        mobilePageActionsOpen.value = false;
      },
      () => {
        mobileMovingFolder.value = folder;
        mobileFolderMoveVisible.value = true;
      },
    );
  }

  function handleMobileFolderMoved() {
    const folderId = mobileMovingFolder.value?.id;
    if (folderId) cloud.expandFolderAncestors(folderId);
    void cloud.queryFieldList();
  }

  function openMobileFolderClear(folder: CloudFolderNode) {
    if (blockGuestWrite('delete-file')) {
      mobilePageActionsOpen.value = false;
      return;
    }
    void closeCurrentMobileOverlayThen(
      () => {
        mobilePageActionsOpen.value = false;
      },
      () => {
        mobileClearingFolder.value = folder;
        mobileFolderClearVisible.value = true;
      },
    );
  }

  function requestMobileFolderDelete(folder: CloudFolderNode) {
    if (blockGuestWrite('delete-folder')) {
      mobilePageActionsOpen.value = false;
      return;
    }
    void closeCurrentMobileOverlayThen(
      () => {
        mobilePageActionsOpen.value = false;
      },
      () => {
        Alert.alert({
          title: t('cloudSpace.deleteFolderTitle'),
          content: t('cloudSpace.deleteFolderTreeConfirm', { name: folder.name }),
          okText: t('common.delete'),
          okType: 'danger',
          cancelText: t('common.cancel'),
          onOk: () => void deleteMobileFolder(folder),
        });
      },
    );
  }

  async function deleteMobileFolder(folder: CloudFolderNode) {
    if (mobileFolderMutationId.value) return;
    mobileFolderMutationId.value = folder.id;
    const deletedFolderIds = collectCloudFolderDescendantIds(cloud.folderList, folder.id);
    deletedFolderIds.add(folder.id);
    try {
      const res = await apiBasePost('/api/file/deleteFolder', { id: folder.id, recursive: true }, { silent: true });
      if (res?.status !== 200) {
        message.error(res?.msg || t('cloudSpace.deleteFolderFailed'));
        return;
      }

      const deletingCurrentFolder = deletedFolderIds.has(String(cloud.folder.id));
      cloud.folderList = cloud.folderList.filter((item) => !deletedFolderIds.has(String(item.id)));
      if (deletingCurrentFolder) {
        cloud.folder = { id: 'all', name: t('cloudSpace.allFile') };
      }
      recordOperation({ module: '云空间', operation: `删除文件夹成功【${folder.name}】` });
      message.success(t('cloudSpace.deleteFolderSuccess', { name: folder.name }));
      await Promise.all([cloud.queryFolder(), cloud.queryFieldList()]);
    } catch {
      message.error(t('cloudSpace.deleteFolderFailed'));
    } finally {
      mobileFolderMutationId.value = '';
    }
  }

  const onUploadFiles = ({ files, folderId }) => {
    upload.enqueue(files, folderId);
  };

  function openCurrentFolderUpload() {
    const folderId = cloud.folder.id === 'all' ? null : String(cloud.folder.id);
    upload.openPicker(folderId);
  }

  function ownsFileInput(target: EventTarget | null) {
    if (isEditableShortcutTarget(target)) return true;
    return (
      target instanceof Element &&
      Boolean(
        target.closest(
          '[role="textbox"], [role="combobox"], [role="dialog"], [role="alertdialog"], .mobile-cloud-search',
        ),
      )
    );
  }

  function shouldYieldFileInput(event: ClipboardEvent | DragEvent) {
    // 预览独立于弹窗栈，快速添加还需覆盖异步挂载期。
    if (inbox.quickCaptureVisible || previewVisible.value || renamingFile.value || hasActiveModalLayer()) return true;
    if (ownsFileInput(event.composedPath()[0] ?? event.target)) return true;
    // 粘贴可能派发到 body，拖放则只看实际落点，避免输入框残留的焦点挡住文件区。
    return event.type === 'paste' && ownsFileInput(document.activeElement);
  }

  // 在文件夹行处理外部文件之前统一拦截，内部移动文件、排序文件夹仍由原组件处理。
  function guardFileDrag(event: DragEvent) {
    if (!event.dataTransfer?.types.includes('Files') || !shouldYieldFileInput(event)) return;
    dragActive.value = false;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'none';
  }

  function onDragOver(event: DragEvent) {
    // 文件夹行已通过 preventDefault 接管拖拽，保留它自己的目标提示。
    dragActive.value = !event.defaultPrevented && Boolean(event.dataTransfer?.types.includes('Files'));
    event.preventDefault();
    if (dragActive.value && event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  function onDragLeave(event: DragEvent) {
    if (event.relatedTarget instanceof Node && cloudContainerRef.value?.contains(event.relatedTarget)) return;
    dragActive.value = false;
  }

  function onDrop(event: DragEvent) {
    dragActive.value = false;
    if (event.defaultPrevented) return;
    event.preventDefault();
    if (!event.dataTransfer?.types.includes('Files')) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length) {
      upload.enqueue(files, cloud.folder.id === 'all' ? null : cloud.folder.id);
    }
  }

  useFileDropNavigationGuard();

  function onPaste(event: ClipboardEvent) {
    if (event.defaultPrevented || shouldYieldFileInput(event)) return;
    const items = event.clipboardData?.items ?? (window as any).clipboardData?.items;

    if (items) {
      const files = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file') {
          // 处理所有类型的文件粘贴
          const file = item.getAsFile();
          if (file) {
            // 为截图等没有文件名的文件生成唯一名称
            if (!file.name || file.name === 'image.png') {
              const timestamp = Date.now();
              const extension = file.type.split('/')[1] || 'png';
              const uniqueName = `paste_${timestamp}.${extension}`;
              // 创建新的文件对象，保留原始文件的内容和类型
              const newFile = new File([file], uniqueName, { type: file.type });
              files.push(newFile);
            } else {
              files.push(file);
            }
          }
        }
      }

      if (files.length) {
        upload.enqueue(files, cloud.folder.id === 'all' ? null : cloud.folder.id);
      }
    }
  }

  interface FileItem {
    id: string;
    createBy?: string;
    fileName: string;
    fileType: string;
    fileUrl?: string;
    size?: number;
    category?: string;
  }

  // 预览相关状态
  const previewVisible = ref(false);
  const previewTextEditScope = computed(() =>
    user.id &&
    user.role &&
    user.role !== 'visitor' &&
    !user.adminContext &&
    !user.visitorWorkspace &&
    (!previewFileInfo.createBy || previewFileInfo.createBy === user.id)
      ? cloudIdentityKey.value
      : '',
  );
  // 登录用户预览自己的 PDF 时可以摘录到笔记；游客看的是示例账号的文件，只能复制。
  const previewPdfExcerpt = computed<PdfExcerptHandler | undefined>(() =>
    user.role && user.role !== 'visitor' && previewFileInfo.id
      ? { mode: 'pick', file: { fileId: String(previewFileInfo.id), fileName: previewFileInfo.fileName } }
      : undefined,
  );

  const previewFileInfo = reactive<FileItem>({
    id: '',
    fileName: '',
    fileType: '',
    fileUrl: '',
    category: 'other',
  });
  let pendingLocalPreviewId = '';
  let previewRequestId = 0;
  let unavailableFileId = '';

  function normalizeFileInfo(file: any): FileItem {
    return {
      ...file,
      id: String(file?.id || ''),
      createBy: file?.createBy || file?.create_by || undefined,
      fileName: file?.fileName || file?.file_name || '',
      fileType: file?.fileType || file?.file_type || '',
      fileUrl: file?.fileUrl || file?.file_url || '',
      size: file?.size ?? file?.fileSize ?? file?.file_size,
      category: file?.category || 'other',
    };
  }

  async function handleTextEditSaved(result: CloudTextEditResult) {
    if (result.kind === 'overwrite') {
      if (String(previewFileInfo.id) === result.file.id) {
        Object.assign(previewFileInfo, result.file, { size: result.file.fileSize });
      }
      message.success(t('cloudSpace.textEdit.overwriteSuccess'));
    } else {
      message.success(t('cloudSpace.textEdit.copySuccess', { name: result.fileName }));
    }
    const identity = cloudIdentityKey.value;
    const refreshed = await cloud.refreshAfterFileMutation({ preserveLoaded: true });
    if (!refreshed && cloudIdentityKey.value === identity) message.warning(t('cloudSpace.refreshPartialFailed'));
  }

  async function openRouteFile(fileId = getRouteFileId()) {
    if (!fileId || isOrganizingFromInbox.value || pendingLocalPreviewId === fileId) return;
    const requestId = ++previewRequestId;
    const path = route.fullPath;
    let res;
    try {
      res = await apiBasePost('/api/file/getFileInfo', { id: fileId }, { silent: true });
    } catch {
      res = null;
    }
    if (requestId !== previewRequestId || getRouteFileId() !== fileId) return;
    if (res?.status !== 200 || !res.data) {
      previewVisible.value = false;
      if (isResourceAccessFailure(res?.status) && reportResourceLogin('cloudSpace', path)) return;
      if (unavailableFileId !== fileId) {
        unavailableFileId = fileId;
        message.warning(t('cloudSpace.fileUnavailable'));
      }
      await syncFileRoute('');
      return;
    }
    unavailableFileId = '';
    Object.assign(previewFileInfo, normalizeFileInfo(res.data));
    previewVisible.value = true;
  }

  // 文件预览函数
  async function previewFile(file: FileItem) {
    if (!file || !file.fileType) return;
    const normalized = normalizeFileInfo(file);
    pendingLocalPreviewId = normalized.id;
    Object.assign(previewFileInfo, normalized);
    previewVisible.value = true;
    try {
      await syncFileRoute(normalized.id);
    } finally {
      if (pendingLocalPreviewId === normalized.id) pendingLocalPreviewId = '';
    }
  }

  async function previewNextFile() {
    let list = cloud.fileList || [];
    if (!list.length) return;
    let currentIndex = list.findIndex((item) => String(item.id) === String(previewFileInfo.id));
    if (currentIndex === list.length - 1 && cloud.fileHasMore) {
      const loaded = await cloud.loadMoreFiles();
      if (!loaded) return;
      list = cloud.fileList || [];
      currentIndex = list.findIndex((item) => String(item.id) === String(previewFileInfo.id));
    }
    const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % list.length;
    const target = normalizeFileInfo(list[nextIndex]);
    pendingLocalPreviewId = target.id;
    Object.assign(previewFileInfo, target);
    previewVisible.value = true;
    try {
      await syncFileRoute(target.id);
    } finally {
      if (pendingLocalPreviewId === target.id) pendingLocalPreviewId = '';
    }
  }

  async function previewPrevFile() {
    const list = cloud.fileList || [];
    if (!list.length) return;
    const currentIndex = list.findIndex((item) => String(item.id) === String(previewFileInfo.id));
    if (currentIndex === 0 && cloud.fileHasMore) return;
    const prevIndex = currentIndex === -1 ? 0 : (currentIndex - 1 + list.length) % list.length;
    const target = normalizeFileInfo(list[prevIndex]);
    pendingLocalPreviewId = target.id;
    Object.assign(previewFileInfo, target);
    previewVisible.value = true;
    try {
      await syncFileRoute(target.id);
    } finally {
      if (pendingLocalPreviewId === target.id) pendingLocalPreviewId = '';
    }
  }

  // 关闭预览
  async function closePreview() {
    previewVisible.value = false;
    previewRequestId += 1;
    if (!isOrganizingFromInbox.value) await syncFileRoute('');
  }

  function moveField(fileOrFiles: FileItem | FileItem[], operation: SelectionOperation | null = null, scope = '') {
    moveCfg.operation = operation;
    moveCfg.scope = scope;
    const files = Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles];
    recordOperation({ module: '云空间', operation: `打开移动文件弹窗【${files.length}个】` });
    moveCfg.moveFileVisible = true;
    moveCfg.files = files;
  }

  function handleMoveDone() {
    moveCfg.operation = null;
  }

  initializeCloudSpace();

  watch(cloudIdentityKey, () => {
    scopeReady.value = false;
    scopeLoad = null;
    folderListLoaded = false;
    unavailableFolderId = '';
    unavailableFileId = '';
    initializeCloudSpace();
    void cloud.queryFolder();
  });

  watch(viewMode, (val) => {
    localStorage.setItem(CLOUD_SPACE_VIEW_STORAGE_KEY, val);
  });

  watch(
    () => route.query.fileName,
    () => {
      if (suppressRouteFileNameWatch) return;
      if (!route.path.includes('/cloudSpace')) return;
      if (getRouteFileName() === cloud.searchFileName) return;
      initializeCloudSpace();
    },
  );

  watch(
    () => [route.query.fileId, route.query.organize],
    ([rawFileId, organize]) => {
      const nextFileId = queryValue(rawFileId);
      if (queryValue(organize) !== 'inbox' || !nextFileId || nextFileId !== deletedOrganizingFileId.value) {
        deletedOrganizingFileId.value = '';
      }
      const fileId = getRouteFileId();
      if (!fileId || isOrganizingFromInbox.value) {
        if (!fileId) unavailableFileId = '';
        previewRequestId += 1;
        previewVisible.value = false;
        return;
      }
      void openRouteFile(fileId);
    },
    { immediate: true },
  );

  watch(
    () => route.query.folderId,
    () => void applyFolderFromRoute(),
  );

  watch(
    () => cloud.folderList,
    (folders, previousFolders) => {
      if (folders.length || previousFolders !== undefined) folderListLoaded = true;
      if (getRouteFolderId()) void applyFolderFromRoute();
    },
    { immediate: true },
  );

  watch(
    () => cloud.folder?.id,
    (folderId) => {
      if (suppressFolderRouteWatch) return;
      syncFolderRoute(folderId && folderId !== 'all' ? String(folderId) : '');
    },
  );

  onMounted(() => {
    if (bookmark.isMobile) {
      cloud.queryFolder();
    }
    window.addEventListener('paste', onPaste);
  });

  onUnmounted(() => {
    initializationGeneration++;
    window.removeEventListener('paste', onPaste);
    if (cloud.searchPending) {
      cloud.searchPending = false;
      cloud.loading = false;
    }
    window.clearTimeout(cloudSearchTimer);
  });
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .cloud-upload-feedback {
    min-width: 0;
    max-width: 100%;
  }
  .cloud-upload-feedback:empty {
    display: none;
  }

  .cloud-space-page--desktop.resource-page-shell--compact-header {
    padding: 0 var(--workspace-gutter) var(--ui-space-24, 24px);
  }
  .cloud-space-page--desktop :deep(.resource-page-header.is-compact) {
    padding-inline: 0;
    border: 0;
    flex-wrap: wrap;
    row-gap: var(--ui-space-6, 6px);
  }
  .cloud-space-page--desktop :deep(.resource-page-heading) {
    flex: 1 1 var(--ui-layout-440, 440px);
    container-type: inline-size;
  }
  .cloud-space-page--desktop :deep(.resource-page-title-row) {
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) 0;
  }
  .cloud-space-page--desktop :deep(.resource-page-title-row h1) {
    // 默认让当前目录与文件区对齐，侧栏较宽时优先保留目录名和数量。
    width: var(--cloud-title-width, var(--ui-layout-230, 230px));
    min-width: max-content;
    max-width: calc(100% - var(--ui-layout-200, 200px));
  }
  .cloud-space-page--desktop .cloud-emblem {
    // 标题按钮会裁切溢出部分，需完整预留文件夹上沿的高度。
    margin-top: var(--emblem-tab-height);
    margin-inline-end: var(--ui-space-9, 9px);
  }
  .cloud-space-page--desktop :deep(.resource-page-actions) {
    flex: 0 1 auto;
  }
  .cloud-emblem {
    display: grid;
    place-items: center;
    position: relative;
    isolation: isolate;
    flex: none;
    --emblem-size: var(--ui-font-26, 26px);
    --emblem-tab-height: calc(var(--emblem-size) * 0.38);
    font-size: var(--emblem-size);
    width: calc(var(--emblem-size) * 1.55);
    height: calc(var(--emblem-size) * 0.94);
    margin-top: calc(var(--emblem-size) * 0.33);
    border-radius: 0.2em 0.2em 0.28em 0.28em;
    background: linear-gradient(135deg, #ffda69, #ff9b10);
    color: white;
    &::before,
    &::after {
      position: absolute;
      content: '';
      left: 0;
      z-index: -1;
    }
    &::before {
      top: calc(-1 * var(--emblem-tab-height));
      width: calc(var(--emblem-size) * 0.85);
      height: calc(var(--emblem-size) * 0.43);
      border-radius: 0.22em 0.28em 0 0;
      background: #ffae1b;
    }
    &::after {
      top: calc(var(--emblem-size) * -0.2);
      right: 0;
      height: calc(var(--emblem-size) * 0.42);
      border-radius: 0.16em 0.16em 0 0;
      background: linear-gradient(#ffd36a, #ffefbf 44%, #fff 48%, #fff 60%, transparent 62%);
    }
  }
  .cloud-header-line {
    display: flex;
    align-items: center;
    flex: 1 1 100%;
    min-width: 0;
    gap: var(--ui-space-10, 10px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    font-variant-numeric: tabular-nums;
  }
  @container (min-width: 380px) {
    .cloud-header-line {
      flex: 1 1 0%;
      margin-left: var(--ui-space-14, 14px);
    }
  }
  .cloud-current-folder {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: var(--ui-font-18, 18px);
    color: var(--text-color);
    max-width: 60%;
  }
  .cloud-header-count {
    flex-shrink: 0;
    min-width: 0;
    max-width: 65%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .cloud-space-page--desktop :deep(.cloud-folder-tools .b-popover-trigger),
  .cloud-space-page--desktop :deep(.cloud-scope-trigger-value) {
    min-width: 0;
  }
  .cloud-space-page--desktop :deep(.cloud-scope-trigger.b_btn) {
    min-width: 0;
    height: auto;
    min-height: var(--ui-control-30, 30px);
    white-space: normal;
    word-break: keep-all;
    border: 0;
    background: transparent;
    padding: 0 var(--ui-space-2, 2px);
    gap: var(--ui-space-4, 4px);
    color: var(--desc-color);
  }
  .cloud-space-page--desktop :deep(.cloud-scope-trigger.b_btn:hover) {
    background: var(--workspace-hover);
    color: var(--text-color);
  }
  .cloud-view-toggle {
    display: flex;
    gap: var(--ui-space-3, 3px);
    padding: var(--ui-space-3, 3px);
    border-radius: 10px;
    background: var(--bl-input-noBorder-bg-color);
  }

  .cloud-sort-control {
    position: relative;
    height: var(--ui-layout-36, 36px);
    width: var(--ui-layout-142, 142px);
    min-width: var(--ui-layout-142, 142px);
    display: flex;
    align-items: center;
    border: 0;
    border-radius: 10px;
    background: var(--bl-input-noBorder-bg-color);
    transition:
      color 0.2s,
      background-color 0.2s;
  }

  .cloud-sort-control:hover {
    background: var(--primary-btn-h-bg-color);
  }

  .cloud-sort-control:focus-within {
    outline: 2px solid var(--focus-ring-color);
    outline-offset: -2px;
  }

  .cloud-sort-select {
    width: 100%;
  }

  .cloud-sort-select :deep(.select-trigger) {
    height: var(--ui-control-36, 36px);
  }

  @media (max-width: 980px) and (min-width: 768px) {
    .cloud-sort-tooltip {
      flex: 0 0 var(--ui-layout-48, 48px);
    }

    .cloud-sort-control {
      width: var(--ui-layout-48, 48px);
      min-width: var(--ui-layout-48, 48px);
    }

    .cloud-sort-select :deep(.select-trigger) {
      --b-select-compact-padding: 0;
      justify-content: center;
    }

    .cloud-sort-select :deep(.select-prefix) {
      margin: 0;
    }

    .cloud-sort-select :deep(.select-text) {
      display: none;
    }

    .cloud-sort-select :deep(.select-suffix) {
      display: none;
    }
  }

  .cloud-view-button {
    width: var(--ui-layout-30, 30px);
    min-width: var(--ui-layout-30, 30px);
    height: var(--ui-layout-30, 30px);
    padding: 0;
    border-radius: 8px;
    color: var(--desc-color);
    background: transparent;
  }

  .cloud-view-label {
    display: none;
  }

  .cloud-view-button.active {
    color: var(--workspace-purple-text);
    background: var(--menu-body-bg-color);
    box-shadow: 0 2px 7px rgba(15, 23, 42, 0.08);
  }

  .mobile-cloud-search {
    flex: 1;
    min-width: 0;
  }
  .cloud-search-action {
    width: clamp(var(--ui-layout-180, 180px), 17vw, var(--ui-layout-280, 280px));
  }
  .cloud-search-action :deep(.b-input) {
    height: var(--ui-control-36, 36px);
    border-radius: 10px;
    background: var(--bl-input-noBorder-bg-color);
    border-color: transparent;
  }
  @media (max-width: 1310px) and (min-width: 768px) {
    .cloud-space-page--desktop :deep(.resource-page-actions) {
      flex: 1 1 100%;
      justify-content: flex-start;
    }
    .cloud-search-action {
      flex: 1;
      max-width: var(--ui-layout-360, 360px);
    }
    .header-handle-group {
      margin-left: auto;
    }
  }
  .inbox-file-organizer {
    > span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    > button {
      flex-shrink: 0;
    }
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    margin: 0 0 var(--ui-space-10, 10px);
    padding: var(--ui-space-9, 9px) var(--ui-space-12, 12px);
    border: 1px solid color-mix(in srgb, var(--primary-color) 18%, var(--card-border-color));
    border-radius: 8px;
    color: var(--desc-color);
    background: color-mix(in srgb, var(--primary-color) 8%, var(--background-color));
    font-size: var(--ui-font-13, 13px);
  }
  .cloud-container {
    padding: 0;
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    display: flex;
    gap: var(--ui-space-9, 9px);
    flex-direction: column;
    position: relative;
  }

  .content-area {
    // 分隔条落在文件夹栏与文件列表之间的留白正中，与这里的 gap 保持一致。
    --workspace-splitter-gap: var(--ui-space-14, 14px);

    flex: 1;
    min-height: 0;
    overflow: hidden;
    display: flex;
    gap: var(--workspace-splitter-gap);
  }

  // 文件夹栏收起后，展开按钮骑在文件卡片左边框上：内容区向左扩出按钮伸出的部分作为可见区域，卡片位置不变。
  // 伸出最多 10px：窄窗口页面留白只有 16px，也不让按钮顶到窗口边。
  .cloud-space-page--desktop .content-area {
    --cloud-folder-expand-size: var(--ui-control-28, 28px);
    --cloud-folder-expand-overhang: min(var(--cloud-folder-expand-size) / 2, var(--ui-space-10, 10px));

    margin-left: calc(-1 * var(--cloud-folder-expand-overhang));
    padding-left: var(--cloud-folder-expand-overhang);
  }

  // 按钮伸进卡片的部分会压住表头和第一列卡片：收起时表头、文件行与卡片网格一起向右让出按钮的位置。
  .content-area :deep(.cloud-folder-sidebar.is-collapsed + .field-list) {
    --cloud-folder-expand-inset: calc(
      var(--cloud-folder-expand-size) - var(--cloud-folder-expand-overhang) + var(--ui-space-8, 8px)
    );
  }

  .content-area :deep(.cloud-folder-sidebar.is-collapsed + .field-list .field-header),
  .content-area :deep(.cloud-folder-sidebar.is-collapsed + .field-list .field-item),
  .content-area :deep(.cloud-folder-sidebar.is-collapsed + .field-list .file-card-grid) {
    padding-left: var(--cloud-folder-expand-inset);
  }

  .header-handle-group {
    flex: 0 0 auto;
  }

  .mobile-folder-filter {
    flex: none;
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--ui-space-2, 2px);
  }
  .mobile-folder-filter .b_btn {
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
  }
  .mobile-cloud-search-toggle,
  .mobile-view-switch {
    flex: none;
    width: var(--ui-control-40, 40px);
    height: var(--ui-control-44, 44px);
    color: var(--desc-color);
  }
  .mobile-cloud-search-toggle.active {
    color: var(--workspace-purple-text);
  }
  .mobile-folder-trigger {
    max-width: 55%;
    height: var(--ui-control-44, 44px);
    gap: var(--ui-space-5, 5px);
    color: var(--text-color);
  }
  .mobile-folder-trigger .cloud-emblem {
    --emblem-size: var(--ui-font-16, 16px);
  }
  .mobile-folder-trigger__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
  }
  .mobile-cloud-count {
    min-width: 0;
    max-width: 34%;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--desc-color);
    flex: 1 0 auto;
    font-size: var(--ui-font-12, 12px);
    white-space: nowrap;
    margin: 0 var(--ui-space-4, 4px);
  }
  .content-area :deep(.folder-list) {
    width: 100%;
    padding: 0 var(--ui-space-14, 14px) 0 0;
    box-sizing: border-box;
    border-right: 1px solid var(--workspace-divider);
  }
  .content-area :deep(.field-list) {
    min-width: 0;
    padding: 0;
    overflow: hidden;
  }
  .cloud-space-page--desktop .content-area :deep(.field-list--table) {
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
  }
  // 拖拽样式
  .drag-overlay {
    // 提示层不能遮住文件夹或输入框，否则移动后无法识别真实落点。
    pointer-events: none;
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    // 主题变量而非写死白色:暗色主题下拖拽不再闪出刺眼白幕
    background: color-mix(in srgb, var(--background-color) 80%, transparent);
    border: 2px dashed var(--primary-color);
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 300;
    backdrop-filter: blur(5px);
    transition: all 0.3s ease;
  }

  .drag-content {
    text-align: center;
    color: var(--primary-color);
    font-size: var(--ui-font-20, 20px);
    font-weight: 500;
  }

  .drag-content p {
    margin-top: var(--ui-space-16, 16px);
  }

  // 共享工作区表面：仅改变颜色，布局与滚动由原组件负责。
  .content-area :deep(.folder-list) {
    .workspace-open-surface();
  }
  .content-area :deep(.field-list) {
    .workspace-open-surface();
  }
</style>
