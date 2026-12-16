<template>
  <BDrawer
    :open="open"
    :title="drawerTitle"
    placement="bottom"
    height="auto"
    body-padding="0"
    :mobile-centered-header="hasSubView"
    @close="closeDrawer"
    @after-close="handleAfterClose"
  >
    <template #header-leading>
      <BButton
        v-if="hasSubView"
        class="mobile-cloud-actions__back"
        :disabled="isBusy"
        :aria-label="t('common.back')"
        @click="goBack"
      >
        <SvgIcon :src="icon.arrow_left" size="20" aria-hidden="true" />
      </BButton>
    </template>
    <template #header-actions>
      <BButton
        v-if="hasSubView"
        class="mobile-cloud-actions__close"
        :disabled="isBusy"
        :aria-label="t('common.close')"
        @click="closeDrawer"
      >
        <SvgIcon :src="icon.common.close" size="18" aria-hidden="true" />
      </BButton>
    </template>

    <div v-if="!hasSubView" class="mobile-page-actions" role="menu" :aria-label="drawerTitle">
      <BButton
        v-if="canUpload"
        class="mobile-page-actions__item is-create has-description"
        role="menuitem"
        :disabled="isBusy"
        @click="handoff(() => emit('upload'))"
      >
        <span class="mobile-page-actions__icon" aria-hidden="true">
          <SvgIcon :src="uploadAction.icon" size="20" />
        </span>
        <span class="mobile-page-actions__copy">
          <strong>{{ uploadAction.label }}</strong>
          <small>{{ uploadAction.description }}</small>
        </span>
        <SvgIcon :src="icon.arrow_right" size="18" aria-hidden="true" />
      </BButton>
      <BButton class="mobile-page-actions__item" role="menuitem" @click="openManageFolders">
        <span class="mobile-page-actions__icon" aria-hidden="true">
          <SvgIcon :src="icon.common.folderOutline" size="20" />
        </span>
        <span class="mobile-page-actions__copy">
          <strong>{{ t('cloudSpace.manageFolders') }}</strong>
        </span>
      </BButton>
      <BButton class="mobile-page-actions__item" role="menuitem" @click="handoff(() => emit('storage'))">
        <span class="mobile-page-actions__icon" aria-hidden="true"
          ><SvgIcon :src="icon.growth.storage" size="20"
        /></span>
        <span class="mobile-page-actions__copy"
          ><strong>{{ t('cloudSpace.capacityLabel') }}</strong></span
        >
        <SvgIcon :src="icon.arrow_right" size="18" aria-hidden="true" />
      </BButton>
      <BButton class="mobile-page-actions__item has-description" role="menuitem" @click="view = 'sort'">
        <span class="mobile-page-actions__icon" aria-hidden="true">
          <SvgIcon :src="icon.cloudSpace.sort" size="20" />
        </span>
        <span class="mobile-page-actions__copy">
          <strong>{{ t('cloudSpace.sort') }}</strong>
          <small>{{ currentSortLabel }}</small>
        </span>
      </BButton>
      <div class="mobile-cloud-scope">
        <div class="mobile-cloud-scope__heading">
          <strong>{{ t('cloudSpace.scopeLabel') }}</strong>
          <CloudFileScopeControl
            compact
            :all-files="currentFolderId === 'all'"
            :counts="scopeCounts ?? null"
            :include-descendants="!!includeDescendants"
            :local-only="!!scopeLocal"
            :disabled="!!scopeDisabled"
            :error="scopeError || ''"
            @change="emit('scope-change', $event)"
            @retry="emit('scope-retry')"
          />
        </div>
      </div>
      <BButton class="mobile-page-actions__item" role="menuitem" @click="selectBatchAction">
        <span class="mobile-page-actions__icon" aria-hidden="true">
          <SvgIcon :src="icon.filterPanel.check" size="20" />
        </span>
        <span class="mobile-page-actions__copy">
          <strong>{{ t(batchMode ? 'common.exitBatch' : 'common.batchActions') }}</strong>
        </span>
      </BButton>
      <span class="mobile-page-actions__group">{{ t('mobileNavigation.commonEntries') }}</span>
      <BButton
        v-for="action in resourceHubActions"
        :key="action.key"
        class="mobile-page-actions__item"
        :class="{ 'has-description': action.description }"
        role="menuitem"
        @click="selectResourceHubAction(action.key)"
      >
        <span class="mobile-page-actions__icon" aria-hidden="true">
          <SvgIcon :src="action.icon" size="20" />
        </span>
        <span class="mobile-page-actions__copy">
          <strong>{{ action.label }}</strong>
          <small v-if="action.description">{{ action.description }}</small>
        </span>
      </BButton>
    </div>

    <div v-else-if="isSortView" class="mobile-cloud-sort" role="radiogroup" :aria-label="drawerTitle">
      <p class="mobile-cloud-sort__hint">{{ t('cloudSpace.sortDescription') }}</p>
      <BButton
        v-for="option in sortOptions"
        :key="option.value"
        class="mobile-cloud-sort__option"
        :class="{ 'is-selected': option.value === sortValue }"
        role="radio"
        :aria-checked="option.value === sortValue"
        @click="selectSort(option.value)"
      >
        <span>{{ option.label }}</span>
        <SvgIcon v-if="option.value === sortValue" :src="icon.filterPanel.check" size="18" aria-hidden="true" />
      </BButton>
    </div>

    <div v-else-if="isManageFoldersView" class="mobile-folder-manager">
      <div class="mobile-folder-manager__create-wrap">
        <BButton class="mobile-folder-manager__create" :disabled="isBusy" @click="openCreateFolderForm(null)">
          <SvgIcon :src="icon.common.plus" size="18" aria-hidden="true" />
          <span>{{ t('cloudSpace.newFolder') }}</span>
        </BButton>
      </div>

      <div v-auto-scrollbar class="mobile-folder-manager__list" role="list" :aria-label="drawerTitle">
        <div v-if="!folders.length" class="mobile-folder-manager__empty" role="status">
          {{ t('cloudSpace.noFoldersToManage') }}
        </div>
        <div
          v-for="folder in flatFolders"
          :key="folder.id"
          class="mobile-folder-manager__row"
          :class="{ 'is-current': String(folder.id) === String(currentFolderId) }"
          :style="{ '--mobile-folder-manager-depth': String(Math.min(folder.depth, 4)) }"
          role="listitem"
        >
          <span class="mobile-folder-manager__folder-icon" aria-hidden="true">
            <SvgIcon :src="icon.common.folder" size="24" />
          </span>
          <span class="mobile-folder-manager__name" :title="folder.name">{{ folder.name }}</span>
          <span v-if="String(folder.id) === String(currentFolderId)" class="mobile-folder-manager__current">
            {{ t('cloudSpace.currentFolder') }}
          </span>
          <BActionMenu
            :items="folderActionItems(folder)"
            :triggers="['click']"
            placement="bottom-right"
            :z-index="800"
            :disabled="Boolean(folderMutationId)"
            :aria-label="t('cloudSpace.folderActionsFor', { name: folder.name })"
            @select="(action) => handleFolderAction(action, folder)"
          >
            <BButton
              class="mobile-folder-manager__action"
              :disabled="Boolean(folderMutationId)"
              :aria-label="t('cloudSpace.folderActionsFor', { name: folder.name })"
            >
              <SvgIcon :src="icon.common.more" size="19" aria-hidden="true" />
            </BButton>
          </BActionMenu>
        </div>
      </div>
    </div>

    <form v-else class="mobile-folder-form" @submit.prevent="submitFolder">
      <div class="mobile-folder-form__field">
        <label class="mobile-folder-form__label" :for="folderInputId">{{ t('cloudSpace.folderName') }}</label>
        <BInput
          :id="folderInputId"
          ref="folderInputRef"
          v-model:value="folderName"
          :class="{ 'is-invalid': folderNameError }"
          height="44px"
          :maxlength="255"
          :placeholder="t('cloudSpace.folderNamePlaceholder')"
          :disabled="formSubmitting"
          autocomplete="off"
          @input="clearFolderError"
        />
        <div class="mobile-folder-form__meta">
          <span v-if="folderNameError" class="mobile-folder-form__error" role="alert">{{ folderNameError }}</span>
          <span v-else class="mobile-folder-form__hint">{{ t('cloudSpace.folderNameHint') }}</span>
          <span class="mobile-folder-form__counter">{{ folderName.length }}/255</span>
        </div>
        <p v-if="isCreateFolderView && createParent" class="mobile-folder-form__parent">
          {{ t('cloudSpace.createSubfolderUnder', { path: createParent.fullPath }) }}
        </p>
      </div>

      <div class="mobile-folder-form__actions">
        <BButton class="mobile-folder-form__button" :disabled="formSubmitting" @click="goBack">
          {{ t('common.cancel') }}
        </BButton>
        <BButton class="mobile-folder-form__button" type="primary" native-type="submit" :loading="formSubmitting">
          {{ t(isRenameFolderView ? 'cloudSpace.saveFolderName' : 'cloudSpace.createAndEnterFolder') }}
        </BButton>
      </div>
    </form>
  </BDrawer>
</template>

<script lang="ts" setup>
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import CloudFileScopeControl from './CloudFileScopeControl.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { CloudFolderNode } from '@/types/cloudFolder';
  import { flattenCloudFolderTree, normalizeCloudFolderList } from '@/utils/cloudFolderTree';
  import {
    createMobileResourceHubActions,
    mobileCreateAction,
    mobileResourceHubPath,
    type MobileResourceHubPath,
  } from '@/utils/mobileResourceHubActions';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  type DrawerView = 'actions' | 'sort' | 'create-folder' | 'manage-folders' | 'rename-folder';
  interface SortOption {
    value: string;
    label: string;
  }
  type FolderMutationDone = (success: boolean) => void;

  const props = withDefaults(
    defineProps<{
      open: boolean;
      batchMode?: boolean;
      canManageTags?: boolean;
      canUpload?: boolean;
      creating?: boolean;
      folders?: CloudFolderNode[];
      currentFolderId?: string;
      maxDepth?: number;
      folderMutationId?: string;
      beforeOpenCreateFolder?: () => boolean;
      beforeManageFolders?: () => boolean;
      sortValue?: string;
      sortOptions?: SortOption[];
      includeDescendants?: boolean;
      scopeCounts?: { direct: number; total: number } | null;
      scopeLocal?: boolean;
      scopeDisabled?: boolean;
      scopeError?: string;
    }>(),
    {
      batchMode: false,
      canManageTags: true,
      creating: false,
      folders: () => [],
      currentFolderId: '',
      maxDepth: 8,
      folderMutationId: '',
      sortValue: '',
      sortOptions: () => [],
    },
  );

  const emit = defineEmits<{
    'update:open': [open: boolean];
    batch: [];
    upload: [];
    storage: [];
    sort: [value: string];
    'scope-change': [value: boolean];
    'scope-retry': [];
    'create-folder': [name: string, parentId: string | null];
    'rename-folder': [folder: CloudFolderNode, done: FolderMutationDone];
    'move-folder': [folder: CloudFolderNode];
    'manage-folder-tags': [folder: CloudFolderNode];
    'clear-folder-files': [folder: CloudFolderNode];
    'delete-folder': [folder: CloudFolderNode];
    navigate: [path: MobileResourceHubPath];
  }>();

  const { t } = useI18n();
  const resourceHubActions = computed(() => createMobileResourceHubActions(t));
  const view = ref<DrawerView>('actions');
  const folderName = ref('');
  const folderNameError = ref('');
  const editingFolder = ref<CloudFolderNode | null>(null);
  const createParent = ref<CloudFolderNode | null>(null);
  const renamePending = ref(false);
  const navigationHandoffPending = ref(false);
  let resolveVisualClose: (() => void) | null = null;
  const folderInputRef = ref<InstanceType<typeof BInput> | null>(null);
  const folderInputId = `mobile-cloud-folder-name-${Math.random().toString(36).slice(2)}`;
  const isCreateFolderView = computed(() => view.value === 'create-folder');
  const isSortView = computed(() => view.value === 'sort');
  const isManageFoldersView = computed(() => view.value === 'manage-folders');
  const isRenameFolderView = computed(() => view.value === 'rename-folder');
  const hasSubView = computed(() => view.value !== 'actions');
  const currentSortLabel = computed(
    () => props.sortOptions.find((option) => option.value === props.sortValue)?.label || t('cloudSpace.sortLatest'),
  );
  const normalizedFolders = computed(() => normalizeCloudFolderList(props.folders));
  const uploadAction = computed(() => {
    const current = normalizedFolders.value.find((folder) => folder.id === props.currentFolderId);
    const folder = current?.fullPath || current?.name || t('cloudSpace.allFile');
    return mobileCreateAction((key) => t(key, { folder }), 'file');
  });
  const flatFolders = computed(() => flattenCloudFolderTree(normalizedFolders.value));
  const formSubmitting = computed(() =>
    isRenameFolderView.value
      ? renamePending.value || String(props.folderMutationId) === String(editingFolder.value?.id || '')
      : props.creating,
  );
  const isBusy = computed(
    () => formSubmitting.value || Boolean(props.folderMutationId) || navigationHandoffPending.value,
  );
  const drawerTitle = computed(() => {
    if (isCreateFolderView.value) return t(createParent.value ? 'cloudSpace.newSubfolder' : 'cloudSpace.newFolder');
    if (isSortView.value) return t('cloudSpace.sort');
    if (isRenameFolderView.value) return t('cloudSpace.renameFolder');
    if (isManageFoldersView.value) return t('cloudSpace.manageFolders');
    return t('cloudSpace.mobileActionsTitle');
  });

  function resetFolderForm() {
    folderName.value = '';
    folderNameError.value = '';
    editingFolder.value = null;
    createParent.value = null;
    renamePending.value = false;
  }

  function resetDrawer() {
    view.value = 'actions';
    resetFolderForm();
  }

  function closeDrawer() {
    if (isBusy.value) return;
    emit('update:open', false);
  }

  function openCreateFolderForm(parent: CloudFolderNode | null) {
    if (props.beforeOpenCreateFolder && !props.beforeOpenCreateFolder()) return;
    if (parent && parent.depth >= props.maxDepth) return;
    createParent.value = parent;
    view.value = 'create-folder';
    folderNameError.value = '';
    nextTick(() => folderInputRef.value?.focus());
  }

  function openManageFolders() {
    if (props.beforeManageFolders && !props.beforeManageFolders()) return;
    resetFolderForm();
    view.value = 'manage-folders';
  }

  function waitForVisualClose() {
    return new Promise<void>((resolve) => {
      resolveVisualClose = resolve;
    });
  }

  function handleAfterClose() {
    resolveVisualClose?.();
    resolveVisualClose = null;
  }

  function selectResourceHubAction(key: string) {
    const path = mobileResourceHubPath(key);
    if (path) void handoff(() => emit('navigate', path));
  }

  async function handoff(run: () => void) {
    if (isBusy.value) return;
    navigationHandoffPending.value = true;
    const visuallyClosed = waitForVisualClose();
    try {
      await closeCurrentMobileOverlayThen(
        () => emit('update:open', false),
        async () => {
          await visuallyClosed;
          run();
        },
      );
    } finally {
      navigationHandoffPending.value = false;
    }
  }

  function openRenameFolderForm(folder: CloudFolderNode) {
    if (!folder.id || props.folderMutationId) return;
    editingFolder.value = folder;
    folderName.value = folder.name;
    folderNameError.value = '';
    view.value = 'rename-folder';
    nextTick(() => folderInputRef.value?.focus());
  }

  function goBack() {
    if (isBusy.value) return;
    if (isRenameFolderView.value || isCreateFolderView.value) {
      resetFolderForm();
      view.value = 'manage-folders';
      return;
    }
    resetDrawer();
  }

  function selectSort(value: string) {
    emit('sort', value);
    emit('update:open', false);
  }

  function clearFolderError() {
    if (folderNameError.value) folderNameError.value = '';
  }

  function submitFolder() {
    if (formSubmitting.value) return;
    const name = folderName.value.trim();
    if (!name) {
      folderNameError.value = t('cloudSpace.folderNameRequired');
      nextTick(() => folderInputRef.value?.focus());
      return;
    }
    if (isRenameFolderView.value && editingFolder.value?.id) {
      if (name === editingFolder.value.name) {
        goBack();
        return;
      }
      renamePending.value = true;
      emit('rename-folder', { ...editingFolder.value, name }, (success) => {
        renamePending.value = false;
        if (!success) return;
        resetFolderForm();
        view.value = 'manage-folders';
      });
      return;
    }
    emit('create-folder', name, createParent.value?.id || null);
  }

  function requestDeleteFolder(folder: CloudFolderNode) {
    if (!folder.id || props.folderMutationId) return;
    emit('delete-folder', folder);
  }

  function folderActionItems(folder: CloudFolderNode): BActionMenuItem[] {
    return [
      {
        key: 'new-child',
        label: t('cloudSpace.newSubfolder'),
        icon: icon.common.plus,
        disabled: folder.depth >= props.maxDepth,
      },
      ...(props.canManageTags
        ? [{ key: 'tags', label: t('cloudSpace.folderTagsAction'), icon: icon.resource.tag }]
        : []),
      { key: 'move', label: t('cloudSpace.moveFolder'), icon: icon.noteTree.move },
      { key: 'rename', label: t('cloudSpace.renameFolder'), icon: icon.table_edit },
      { key: 'folder-actions-divider', divider: true },
      {
        key: 'clear-files',
        label: t('cloudSpace.clearFolderFilesAction'),
        icon: icon.table_delete,
        danger: true,
      },
      { key: 'delete', label: t('common.delete'), icon: icon.table_delete, danger: true },
    ];
  }

  function handleFolderAction(action: string, folder: CloudFolderNode) {
    if (action === 'new-child') openCreateFolderForm(folder);
    if (action === 'move') emit('move-folder', folder);
    if (action === 'tags') emit('manage-folder-tags', folder);
    if (action === 'rename') openRenameFolderForm(folder);
    if (action === 'clear-files') emit('clear-folder-files', folder);
    if (action === 'delete') requestDeleteFolder(folder);
  }

  function selectBatchAction() {
    emit('update:open', false);
    emit('batch');
  }

  watch(
    () => props.open,
    (open) => {
      if (!open) resetDrawer();
    },
  );
  onBeforeUnmount(handleAfterClose);
</script>

<style lang="less" scoped>
  @import '../mobile/mobilePageActions.less';
  .mobile-cloud-scope {
    padding: var(--ui-space-14, 14px) var(--ui-space-8, 8px);
    border-top: 1px solid var(--card-border-color);
    border-bottom: 1px solid var(--card-border-color);
  }
  .mobile-cloud-scope__heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }
  .mobile-cloud-scope__heading strong {
    min-width: 0;
  }
  .mobile-page-actions {
    padding: 10px 16px max(18px, env(safe-area-inset-bottom));
  }

  .mobile-cloud-sort {
    display: grid;
    gap: 8px;
    padding: 10px 16px max(18px, env(safe-area-inset-bottom));
  }

  .mobile-cloud-sort__hint {
    margin: 0 0 2px;
    color: var(--desc-color);
    font-size: 12px;
    line-height: 1.5;
  }

  .mobile-cloud-sort__option {
    width: 100%;
    min-height: 48px;
    height: 48px;
    justify-content: space-between;
    padding: 0 14px;
    border: 1px solid var(--card-border-color);
    border-radius: var(--mobile-control-radius, 10px);
    background: var(--card-background) !important;
    color: var(--text-color);
    font-size: 14px;
  }

  .mobile-cloud-sort__option.is-selected {
    border-color: var(--resource-file-color, #ff8a00);
    color: var(--resource-file-color, #ff8a00);
    font-weight: 600;
  }

  .mobile-cloud-actions__back,
  .mobile-cloud-actions__close {
    width: 36px;
    min-width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 10px;
  }

  .mobile-folder-manager {
    max-height: min(58vh, 520px);
    min-height: 180px;
    display: flex;
    flex-direction: column;
  }

  .mobile-folder-manager__create-wrap {
    flex: 0 0 auto;
    padding: 12px 16px 10px;
  }

  .mobile-folder-manager__create {
    width: 100%;
    min-height: 48px;
    height: 48px;
    justify-content: flex-start;
    gap: 9px;
    padding: 0 14px;
    border: 1px solid var(--resource-file-color, #ff8a00);
    border-radius: var(--mobile-control-radius, 10px);
    background: var(--workspace-panel-bg-color) !important;
    color: var(--resource-file-color, #ff8a00);
    font-size: 14px;
    font-weight: 600;
  }

  .mobile-folder-manager__list {
    min-height: 0;
    overflow-y: auto;
    display: grid;
    align-content: start;
    gap: 8px;
    padding: 0 16px max(18px, env(safe-area-inset-bottom));
    scrollbar-gutter: stable;
  }

  .mobile-folder-manager__empty {
    min-height: 104px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    border: 1px dashed var(--card-border-color);
    border-radius: var(--mobile-control-radius, 10px);
    color: var(--desc-color);
    font-size: 13px;
    line-height: 1.5;
    text-align: center;
  }

  .mobile-folder-manager__row {
    min-height: 64px;
    display: grid;
    grid-template-columns: 26px minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 10px;
    padding: 8px 10px 8px calc(12px + (var(--mobile-folder-manager-depth, 1) - 1) * 14px);
    box-sizing: border-box;
    border: 1px solid var(--card-border-color);
    border-radius: var(--mobile-control-radius, 10px);
    background: var(--card-background);
  }

  .mobile-folder-manager__row.is-current {
    border-color: var(--resource-file-color, #ff8a00);
  }

  .mobile-folder-manager__folder-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--resource-file-color, #ff8a00);
  }

  .mobile-folder-manager__name {
    min-width: 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: 14px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mobile-folder-manager__current {
    padding: 2px 6px;
    border: 1px solid var(--resource-file-color, #ff8a00);
    border-radius: 999px;
    color: var(--resource-file-color, #ff8a00);
    font-size: 10px;
    line-height: 16px;
    white-space: nowrap;
  }

  .mobile-folder-manager__actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .mobile-folder-manager__action {
    width: 40px;
    min-width: 40px;
    height: 40px;
    padding: 0;
    border: 1px solid var(--card-border-color);
    border-radius: 10px;
  }

  .mobile-folder-manager :deep(.b-action-menu-anchor) {
    display: inline-flex;
  }

  .mobile-folder-manager__action--danger {
    border-color: var(--danger-color);
  }

  .mobile-folder-form {
    display: grid;
    gap: 22px;
    padding: 18px 18px max(20px, env(safe-area-inset-bottom));
  }

  .mobile-folder-form__field {
    display: grid;
    gap: 8px;
  }

  .mobile-folder-form__label {
    color: var(--text-color);
    font-size: 14px;
    font-weight: 600;
  }

  .mobile-folder-form :deep(.b-input) {
    border: 1px solid var(--card-border-color) !important;
    border-radius: var(--mobile-control-radius, 10px);
    background: var(--card-background) !important;
    font-size: 16px;
  }

  .mobile-folder-form :deep(.b-input:focus-visible) {
    border-color: var(--resource-file-color, #ff8a00) !important;
    outline: 2px solid color-mix(in srgb, var(--resource-file-color, #ff8a00) 18%, transparent);
    outline-offset: 1px;
  }

  .mobile-folder-form .is-invalid :deep(.b-input) {
    border-color: var(--danger-color) !important;
  }

  .mobile-folder-form__meta {
    min-height: 18px;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    color: var(--desc-color);
    font-size: 12px;
    line-height: 18px;
  }

  .mobile-folder-form__error {
    color: var(--danger-color);
  }

  .mobile-folder-form__hint {
    min-width: 0;
  }

  .mobile-folder-form__counter {
    flex: 0 0 auto;
    font-variant-numeric: tabular-nums;
  }

  .mobile-folder-form__parent {
    margin: 0;
    color: var(--desc-color);
    font-size: 12px;
    line-height: 1.5;
  }

  .mobile-folder-form__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr);
    gap: 10px;
  }

  .mobile-folder-form__button {
    width: 100%;
    min-height: 44px;
    height: 44px;
    border-radius: var(--mobile-control-radius, 10px);
  }

  html.light-note-mobile-rendering .mobile-folder-form :deep(.b-input:focus-visible) {
    border-color: var(--resource-file-color, #ff8a00) !important;
  }
</style>
