<template>
  <!-- 快速添加只承担低成本捕获；待办的完整字段转交独立抽屉。 -->
  <component :is="shellComponent" v-bind="shellProps" @close="requestExit()" @update:visible="syncVisible">
    <template v-if="!successText && (!isTodoCapture || pendingShare)" #[targetSlot]>
      <BButton
        class="capture-target"
        type="text"
        :leading-icon="bookmark.isMobile ? undefined : icon.contextMenu.inbox"
        trailing-chevron
        v-click-log="captureTargetLog"
        @click="requestExit(goCaptureTarget)"
      >
        {{ captureTargetLabel }}<span v-if="!isTodoCapture && inbox.pendingTotal"> · {{ displayPendingTotal }}</span>
      </BButton>
    </template>
    <div
      class="capture-modal"
      :inert="!!confirmingExit"
      :class="{ 'is-english': locale.startsWith('en') }"
      @paste="handlePaste"
    >
      <div v-if="!successText" class="capture-intro">
        <span class="capture-folder" aria-hidden="true">
          <span class="capture-folder__leaf"></span>
          <span class="capture-folder__pocket"><SvgIcon :src="icon.common.plus" size="18" /></span>
        </span>
        <div>
          <strong>{{ isTodoCapture && !pendingShare ? t('inbox.quickTodoHeading') : captureEyebrow }}</strong>
          <span>{{ isTodoCapture && !pendingShare ? t('inbox.quickTodoHint') : captureHint }}</span>
        </div>
      </div>
      <BTabs
        v-if="!successText"
        :active-tab="captureType"
        :inert="submitting"
        @update:active-tab="selectType"
        class="capture-tabs"
        :options="typeOptions"
        variant="pill"
        @select="manualType = true"
        @change="handleTypeChange"
      >
        <template #label="{ tab }">
          <span class="capture-tab-label" :class="`is-${tab.key}`">
            <SvgIcon :src="typeIcons[tab.key as ActionCaptureType]" size="18" aria-hidden="true" />{{ tab.label }}
          </span>
        </template>
      </BTabs>

      <div
        v-if="pendingShare && (pendingShare.skippedFiles || showShareLimits)"
        class="share-file-report capture-file-notice"
      >
        <MobileNoticeStrip
          v-if="pendingShare.skippedFiles"
          class="share-file-warning capture-file-warning"
          tone="warning"
          role="alert"
          :title="shareWarningTitle"
          :description="shareWarningDescription"
        />
        <p v-else>{{ shareLimitsText }}</p>
        <BButton
          v-if="shareSizeExceeded && canGoToCloudUpload && !fileSelectionTooLarge"
          type="text"
          size="small"
          @click="requestExit(goToCloudUpload)"
        >
          {{ t('inbox.goToCloudUpload') }}
        </BButton>
        <BButton
          v-if="pendingShare.skippedFileDetails?.length"
          type="text"
          size="small"
          :aria-expanded="shareDetailsOpen"
          aria-controls="share-skipped-details"
          @click="shareDetailsOpen = !shareDetailsOpen"
          >{{ t(shareDetailsOpen ? 'inbox.shareHideSkipped' : 'inbox.shareShowSkipped') }}</BButton
        >
        <ul v-if="shareDetailsOpen" id="share-skipped-details" class="share-file-report__details">
          <li v-for="(file, index) in pendingShare.skippedFileDetails" :key="index">
            <span>{{ file.name }}</span
            ><span>{{ t(`inbox.shareSkipReason.${file.reason}`) }}</span>
          </li>
          <li v-if="pendingShare.skippedFiles > (pendingShare.skippedFileDetails?.length || 0)">
            {{
              t('inbox.shareMoreSkipped', {
                count: pendingShare.skippedFiles - (pendingShare.skippedFileDetails?.length || 0),
              })
            }}
          </li>
        </ul>
      </div>
      <template v-if="!successText">
        <section class="capture-workspace" :class="[`is-${captureType}`, { 'has-retry': pendingConfirmation }]">
          <QuickTodoForm
            v-if="captureType === 'todo'"
            :saving="submitting"
            :draft="quickTodo"
            :mobile="bookmark.isMobile"
            :reminder-presets-enabled="quickReminderPresetsEnabled"
            @submit="submitTodo"
            @details="requestExit(() => openTodoDetails($event))"
          >
            <template v-if="todoDestination" #destination>
              <p class="capture-help">{{ t('inbox.quickTodoDestination') }} · {{ todoDestination }}</p>
            </template>
          </QuickTodoForm>
          <template v-else>
            <div class="capture-panel-intro">
              <strong v-if="captureType === 'file'">{{ capturePanelTitle }}</strong>
              <label v-else :for="`capture-${captureType}`">{{ capturePanelTitle }}</label>
              <div class="capture-panel-actions">
                <span class="capture-destination">
                  <SvgIcon
                    :src="captureType === 'file' ? icon.resource.file : icon.common.folderOutline"
                    size="16"
                    aria-hidden="true"
                  />
                  {{ t(`inbox.quickCapturePanels.${captureType}.library`) }}
                </span>
                <BButton
                  v-if="captureType === 'note'"
                  class="capture-formal-note"
                  aria-haspopup="dialog"
                  type="soft"
                  size="small"
                  :disabled="submitting || openingFormalNote"
                  @click="openFormalNote"
                >
                  {{ t(hasNoteDraft ? 'inbox.quickCapturePanels.note.anotherNote' : 'inbox.quickCapturePanels.note.formalCreate') }}
                  <SvgIcon :src="icon.ai.sourceExternal" size="14" aria-hidden="true" />
                </BButton>
              </div>
              <p v-if="captureType === 'file'" class="capture-help">{{ capturePanelHint }}</p>
            </div>
            <BInput
              v-if="captureType !== 'file'"
              :id="`capture-${captureType}`"
              v-model:value="content"
              class="capture-resource-input"
              :disabled="submitting"
              :clearable="captureType === 'bookmark' && !submitting"
              :aria-invalid="captureType === 'bookmark' && !!content && !validUrl"
              :aria-describedby="captureType === 'bookmark' ? 'capture-url-hint' : undefined"
              height="48px"
              :type="captureType === 'bookmark' ? 'text' : 'textarea'"
              :inputmode="captureType === 'bookmark' ? 'url' : 'text'"
              :rows="4"
              :maxlength="60000"
              :placeholder="capturePlaceholder"
              @input="detectType"
            >
              <template #prefix>
                <SvgIcon
                  v-if="captureType === 'bookmark'"
                  :src="icon.noteDetail.toolbar.link"
                  size="20"
                  aria-hidden="true"
                />
              </template>
            </BInput>
            <p
              v-if="captureType === 'bookmark'"
              id="capture-url-hint"
              class="capture-help capture-assist"
              :class="{ 'is-error': content && !validUrl }"
            >
              <SvgIcon :src="icon.message.info" size="16" aria-hidden="true" />
              {{ content && !validUrl ? t('inbox.invalidUrl') : capturePanelHint }}
            </p>
            <div v-if="captureType === 'note'" class="capture-title-field">
              <label for="quick-note-title">{{ t('inbox.quickNoteTitle') }}</label>
              <div class="capture-title-row">
                <BInput
                  id="quick-note-title"
                  height="42px"
                  aria-describedby="capture-note-hint"
                  :value="displayTitle"
                  :disabled="submitting"
                  :maxlength="255"
                  :placeholder="t('inbox.quickNoteTitlePlaceholder')"
                  @update:value="editNoteTitle"
                />
                <BButton
                  type="soft"
                  class="capture-name"
                  :leading-icon="icon.organize.spark"
                  :loading="naming"
                  :disabled="submitting || !content.trim()"
                  @click="suggestTitle"
                  >{{ t('inbox.quickNameWithAi') }}</BButton
                >
              </div>
              <p
                id="capture-note-hint"
                class="capture-help capture-assist"
                role="status"
                :class="{ 'is-error': namingError }"
              >
                <SvgIcon :src="icon.message.info" size="16" aria-hidden="true" />
                {{
                  namingError ||
                  (naming ? t('inbox.quickNaming') : titleFromAi ? t('inbox.quickNamed') : capturePanelHint)
                }}
              </p>
            </div>
            <div v-if="captureType === 'bookmark' || (captureType === 'note' && hasNoteDraft)" class="capture-handoff">
              <span class="capture-handoff__icon" aria-hidden="true">
                <SvgIcon :src="icon.noteDetail.diagramTools.edit" size="20" />
              </span>
              <strong>{{ t(`inbox.quickCapturePanels.${captureType}.editorTitle`) }}</strong>
              <p class="capture-help">{{ t(`inbox.quickCapturePanels.${captureType}.editorHint`) }}</p>
              <BButton
                type="secondary"
                trailing-chevron
                :disabled="submitting"
                @click="captureType === 'note' ? openFullEditor() : requestExit(openFullEditor)"
              >
                {{ t(`inbox.quickCapturePanels.${captureType}.editorAction`) }}
              </BButton>
            </div>

            <div v-if="captureType === 'file'" ref="fileCapture" class="file-capture" :class="{ 'has-files': files.length }">
              <div v-if="fileSelectionTooLarge" class="capture-file-notice">
                <MobileNoticeStrip
                  class="capture-file-warning"
                  tone="warning"
                  role="alert"
                  :title="fileSizeWarningTitle"
                  :description="cloudUploadRecoveryText"
                />
                <BButton v-if="canGoToCloudUpload" type="text" size="small" @click="requestExit(goToCloudUpload)">
                  {{ t('inbox.goToCloudUpload') }}
                </BButton>
              </div>
              <!-- 选择、拖拽和粘贴共用弹窗内的大小提示，选择数量仍由 BUpload 提前校验。 -->
              <BUpload
                block
                :multiple="true"
                :raw-file="true"
                :disabled="submitting"
                :max-count="INCOMING_SHARE_MAX_FILES"
                :max-total-size="null"
                @change="(selected) => addFiles(selected, 'picker')"
              >
                <BButton
                  block
                  class="file-capture__dropzone"
                  :disabled="submitting"
                  @click="fileSelectionTooLarge = false"
                  @dragover.prevent
                  @drop.prevent.stop="handleDrop"
                >
                  <span class="file-capture__art" aria-hidden="true">
                    <SvgIcon :src="icon.toolbox.upload" size="22" />
                  </span>
                  <span class="file-capture__label">
                    <strong>{{ t('inbox.chooseFiles') }}</strong>
                    <span v-if="!bookmark.isMobile">{{ t('inbox.dropOrPasteFiles') }}</span>
                  </span>
                  <kbd v-if="!bookmark.isMobile">{{ t('inbox.pasteShortcut') }}</kbd>
                </BButton>
              </BUpload>
              <p v-if="!fileSelectionTooLarge" class="file-selection-guidance capture-help capture-assist">
                <SvgIcon :src="icon.message.info" size="16" aria-hidden="true" />
                <span>
                  {{ t('inbox.quickCaptureFileLimits', { count: INCOMING_SHARE_MAX_FILES, size: MAX_FILE_TOTAL_MB }) }}
                  {{ shareSizeExceeded ? '' : t('inbox.quickCaptureLargeFileHint') }}
                </span>
              </p>
              <BSelect
                v-model:value="fileFolderId"
                variant="row"
                :row-label="t('inbox.quickCapturePanels.file.destination')"
                :leading-icon="icon.common.folderOutline"
                truncate-start
                :options="folderOptions"
                :loading="foldersLoading"
                :disabled="submitting || pendingConfirmation"
                :show-search="folderOptions.length > 8"
                search-in-dropdown
                @open-change="loadFolders"
              >
                <template #option-prefix>
                  <SvgIcon :src="icon.common.folderOutline" color="var(--resource-file-color)" aria-hidden="true" />
                </template>
              </BSelect>
              <p v-if="submitting && uploadProgress.total" class="file-upload-status" role="status">
                {{ t('inbox.captureFilesProgress', uploadProgress) }}
              </p>
              <p v-if="fileUploadNotice" class="file-upload-status" role="status">{{ fileUploadNotice }}</p>
              <div v-if="files.length" ref="fileSelection" class="file-selection">
                <div class="file-selection__header">
                  <div>
                    <strong>{{ t('inbox.selectedFiles', { count: files.length }) }}</strong>
                    <span>{{ formatFileSize(totalFileSize) }}</span>
                  </div>
                  <BButton type="text" size="small" :disabled="submitting" @click="clearFiles">{{
                    t('inbox.clearSelectedFiles')
                  }}</BButton>
                </div>
                <div ref="fileList" class="file-list">
                  <div v-for="(file, index) in files" :key="selectedFileKey(file)" class="file-list__item">
                    <span class="file-list__icon">
                      <SvgIcon :src="icon.resource.file" size="18" aria-hidden="true" />
                    </span>
                    <span class="file-list__content">
                      <span class="file-list__name" :title="file.name">{{ file.name }}</span>
                      <span class="file-list__meta">
                        {{ formatFileSize(file.size) }}
                        <span v-if="isPastedFile(file)" class="file-list__source">{{ t('inbox.fromClipboard') }}</span>
                        <span v-else-if="isSharedFile(file)" class="file-list__source">{{ t('inbox.fromShare') }}</span>
                      </span>
                      <span v-if="fileReadFailures[selectedFileKey(file)]" class="file-list__read-error">
                        {{ t('inbox.shareReadFailed') }}
                      </span>
                    </span>
                    <BButton
                      size="small"
                      type="ghost"
                      icon-only
                      class="file-list__remove"
                      :disabled="submitting"
                      :aria-label="t('inbox.removeSelectedFile', { name: file.name })"
                      @click="removeFile(index)"
                    >
                      <SvgIcon :src="icon.common.close" size="14" aria-hidden="true" />
                    </BButton>
                  </div>
                </div>
              </div>
            </div>

            <div class="capture-actions" :class="{ 'is-sticky': bookmark.isMobile }">
              <p v-if="pendingConfirmation" class="capture-help capture-retry-hint">{{
                t('inbox.quickConfirmRetry')
              }}</p>
              <BCheckbox v-model="queueChoices[captureType]" controlled :disabled="submitting || pendingConfirmation">
                {{ t('inbox.collect') }}
              </BCheckbox>
              <BButton
                type="primary"
                size="large"
                :leading-icon="icon.organize.check"
                :loading="submitting"
                :disabled="!canSubmit"
                @click="submit"
              >
                {{ t(`inbox.quickCapturePanels.${captureType}.save`) }}
              </BButton>
            </div>
          </template>
        </section>
      </template>

      <div v-else class="capture-success">
        <div class="capture-success__message" role="status">
          <span class="capture-success__icon" aria-hidden="true">
            <SvgIcon :src="icon.organize.check" size="16" />
          </span>
          <strong>{{ successText }}</strong>
          <span v-if="capturedResource?.title" class="capture-saved-title">{{ capturedResource.title }}</span>
        </div>
        <div v-if="capturedResource && capturedResource.type !== 'todo'" class="capture-receipt">
          <div
            ><span>{{ t('inbox.quickDestination') }}</span
            ><strong>{{ t(`inbox.quickCapturePanels.${capturedResource.type}.library`) }}</strong></div
          >
          <div
            ><span>{{ t('inbox.quickOrganizeStatus') }}</span
            ><strong>{{ t(capturedResource.pending ? 'inbox.quickPending' : 'inbox.quickNotPending') }}</strong></div
          >
        </div>
        <div class="capture-success__actions">
          <BButton class="capture-success__link" size="small" @click="requestExit(goInbox)">{{
            successTargetLabel
          }}</BButton>
          <BButton
            class="capture-success__open"
            type="primary"
            size="small"
            @click="requestExit(openCapturedResource)"
            >{{ t('inbox.openCaptured') }}</BButton
          >
          <!-- 从其他应用分享进来时，保存后最常见的下一步是回到原应用，「完成」替代「继续添加」。 -->
          <BButton
            v-if="showShareFinish"
            class="capture-success__continue"
            type="text"
            size="small"
            @click="finishShare"
          >
            {{ t('inbox.shareFinish') }}
          </BButton>
          <BButton v-else class="capture-success__continue" type="text" size="small" @click="continueCapture">
            {{ t('inbox.continueCapture') }}
          </BButton>
        </div>
      </div>
    </div>
  </component>

  <component
    :is="formalPicker"
    v-if="formalPicker"
    :visible="formalPickerVisible"
    :draft-hint="hasNoteDraft ? t('inbox.quickCapturePanels.note.draftHint') : ''"
    @cancel="finishFormalPicker()"
    @navigate="finishFormalPicker"
  />
  <TodoEditorModal
    v-if="!bookmark.isMobile"
    v-model:visible="todoDetailsVisible"
    :initial-values="todoDraft"
    @saved="afterDetailedTodoSaved"
    @closed="closeAfterTodoDetails"
  />
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, toRaw, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { resolveBookmarkUrlInput } from '@lightnote/shared';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import { getAiQuotaErrorPresentation } from '@/utils/aiQuotaErrorPresentation';
  import { createAiSkillRequest, executeAiSkill } from '@/api/aiSkillApi';
  import {
    createQuickCaptureReceipt,
    discardQuickEditorDraft,
    quickCaptureOwner,
    readQuickEditorDraft,
    recordSavedQuickTitle,
    stageQuickEditorDraft,
  } from '@/utils/quickCaptureEditor';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import { resolveMobileUploadDefaultFolderId } from '@/utils/mobileUploadDestination';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import QuickTodoForm from '@/components/todo/QuickTodoForm.vue';
  import TodoEditorModal from '@/components/todo/TodoEditorModal.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { apiBasePost } from '@/http/request';
  import {
    createManagedUploadBatchRequest,
    fetchCloudFolders,
    type CloudFolderOption,
    uploadManagedCloudFile,
    type CloudUploadResult,
    type ManagedCloudUploadReceipt,
    type ManagedCloudUploadFile,
  } from '@/api/cloudFileUploadApi';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { useFileDropNavigationGuard } from '@/composables/useFileDropNavigationGuard';
  import { bookmarkStore, inboxStore, todoStore, useUserStore } from '@/store';
  import cloudSpaceStore from '@/store/cloudSpace';
  import {
    buildMarkdownNotePayload,
    detectInboxCaptureType,
    getAvailableQuickCaptureTypes,
    getQuickCaptureInboxTarget,
    hasCaptureBookmarkCandidate,
    normalizeCaptureUrl,
    isQuickCaptureWorkspaceActive,
    normalizeQuickCaptureType,
    readQuickCaptureType,
    rememberQuickCaptureType,
    refreshQuickCaptureStores,
  } from '@/utils/inboxCapture';
  import { preflightBookmarkUrl } from '@/composables/useBookmarkUrlResolution';
  import { recordOperation } from '@/api/commonApi';
  import { OPERATION_LOG_MAP } from '@/config/logMap';
  import {
    createTodoPlanV2,
    getTodoPlanV2Config,
    previewTodoPlanV2,
    type TodoCreateInitialValues,
  } from '@/api/todoApi';
  import { createQuickTodoDraft, normalizeQuickTodoInitial } from '@/components/todo/todoDraftNormalizer';
  import type { ActionCaptureType } from '@/store/inbox';
  import icon from '@/config/icon';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { findVerticalScrollContainer, scrollIntoContainer } from '@/utils/scrolling';
  import MobileNoticeStrip from '@/components/mobile/MobileNoticeStrip.vue';
  import { isLightNoteAndroidApp } from '@/utils/androidBridge';
  import { completeAndroidShare, finishAndroidShare } from '@/utils/androidIncomingShare';
  import {
    INCOMING_SHARE_MAX_BYTES,
    INCOMING_SHARE_MAX_FILES,
    type QuickCaptureShareDraft,
    type ShareSkipReport,
    type ShareSkipReason,
  } from '@/utils/incomingShare';

  const MAX_FILE_TOTAL_SIZE = INCOMING_SHARE_MAX_BYTES;
  const MAX_FILE_TOTAL_MB = MAX_FILE_TOTAL_SIZE / (1024 * 1024);

  /** 当前弹窗承接的系统分享；completed 表示内容已保存、原生暂存已清理。 */
  interface ShareCaptureState extends ShareSkipReport {
    ids: string[];
    queued: boolean;
    initialText: string;
    bookmarkName: string;
    receivedFiles: number;
    skippedFiles: number;
    textTruncated: boolean;
    hasText: boolean;
    completed: boolean;
    partiallySaved?: boolean;
  }

  const visible = defineModel<boolean>('visible');
  useFileDropNavigationGuard(visible);
  const emit = defineEmits<{ captured: [kind: ActionCaptureType] }>();
  const { t, locale } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  // App 仅在打开时挂载快速添加，在 BModal 移动焦点前记录入口。
  const opener = document.activeElement;
  const openingPath = router.currentRoute.value.fullPath;
  const user = useUserStore();
  const captureOwner = computed(() => quickCaptureOwner(user));
  const inbox = inboxStore();
  const todo = todoStore();
  const initialCaptureType = () =>
    normalizeQuickCaptureType(inbox.quickCaptureType ?? readQuickCaptureType(user), bookmark.isMobile);
  const captureType = ref<ActionCaptureType>(initialCaptureType());

  const shellTitle = computed(() => t(successText.value ? 'inbox.quickSaveResult' : 'inbox.quickCapture'));
  /*
   * 详情抽屉打开期间隐藏快速添加外壳。这里必须是独立状态，不能由 todoDetailsVisible
   * 反推：移动端要先关外壳、等它的 history 占位真正出栈，再打开详情抽屉，
   * 两个动作得能分别控制（详见 openTodoDetails）。
   */
  const quickShellSuppressed = ref(false);
  const formalPicker = shallowRef<typeof import('@/components/noteLibrary/library/FormalNoteCreateModal.vue')['default']>();
  const formalPickerVisible = ref(false);
  const openingFormalNote = ref(false);
  let formalSource: string | null = null;
  const quickShellVisible = computed(() => visible.value === true && !quickShellSuppressed.value);
  const shellComponent = computed(() => (bookmark.isMobile ? BDrawer : BModal));
  const targetSlot = computed(() => (bookmark.isMobile ? 'header-actions' : 'headerActions'));
  const drawerClass = computed(() => {
    if (successText.value) return 'quick-capture-result';
    if (pendingShare.value) return 'quick-capture-shell is-share';
    if (captureType.value === 'file' && !files.value.length) return 'quick-capture-shell is-empty-file';
    return `quick-capture-shell is-${captureType.value}`;
  });
  const confirmingExit = ref<'close' | 'navigate' | null>(null);
  const shellProps = computed(() =>
    bookmark.isMobile
      ? {
          open: quickShellVisible.value,
          title: shellTitle.value,
          placement: 'bottom' as const,
          // 仅待办轻量表单需要多一档高度；资源捕获继续保持更轻的 83vh 抽屉。
          height: captureType.value === 'todo' ? '88vh' : '83vh',
          mobileFullScreen: false,
          mobileCenteredHeader: true,
          panelClass: drawerClass.value,
          bodyPadding: '0',
          // 快速添加包含尚未保存的文本、待办选项和文件。移动端统一只通过
          // 明确关闭按钮或系统返回退出，避免同一抽屉随草稿状态改变关闭规则。
          maskClosable: false,
          closeDisabled: submitting.value,
          // 返回时抽屉的历史项已弹出，取消确认后需要重新注册。
          historyClosable: confirmingExit.value !== 'close',
        }
      : {
          visible: quickShellVisible.value,
          title: shellTitle.value,
          initialFocus: '#capture-note, #capture-bookmark, .quick-todo-form__title input, .file-capture__dropzone',
          showFooter: false,
          modalClass: successText.value ? 'quick-capture-result' : 'quick-capture-shell',
          width: 'min(var(--ui-layout-660, 660px), 92vw)',
          maskClosable: !submitting.value,
          closeDisabled: submitting.value,
        },
  );

  function syncVisible(next: boolean) {
    if (next) visible.value = true;
    else requestExit();
  }

  const content = ref('');
  let switchingTextDraft = false;
  const textDrafts = { bookmark: '', note: '' };
  const queueChoices = ref({ bookmark: true, note: true, file: true });
  const uncertainNote = ref<{ title: string; content: string } | null>(null);
  const noteTitle = ref<string | null>(null);
  const aiTitleRequestId = ref('');
  const titleFromAi = computed(() => Boolean(aiTitleRequestId.value));
  const naming = ref(false);
  const namingError = ref('');
  let namingRequest: AbortController | null = null;
  const defaultTitle = computed(() =>
    content.value.trim() ? buildMarkdownNotePayload(content.value, t('inbox.untitledNote')).title : '',
  );
  const displayTitle = computed(() => noteTitle.value ?? defaultTitle.value);
  const hasNoteDraft = computed(() => Boolean(content.value.trim() || noteTitle.value?.trim()));
  let editorTransfer: { token: string; source: string; owner: string } | null = null;
  const typeIcons = { ...icon.resource, todo: icon.todoWorkspace.checkSquare };

  function cancelNaming() {
    namingRequest?.abort();
    namingRequest = null;
    naming.value = false;
    namingError.value = '';
  }

  function editNoteTitle(value: string) {
    cancelNaming();
    noteTitle.value = value;
    aiTitleRequestId.value = '';
  }

  async function suggestTitle() {
    if (
      !content.value.trim() ||
      naming.value ||
      submitting.value ||
      blockGuestWrite('inbox-capture', t('inbox.guestPrompt'))
    )
      return;
    const request = new AbortController();
    namingRequest = request;
    naming.value = true;
    namingError.value = '';
    try {
      const reply = await executeAiSkill(
        createAiSkillRequest({
          skillId: 'note.transform_text',
          input: { operation: 'title', text: content.value, instruction: t('inbox.quickTitleInstruction') },
          surface: 'quick_capture.note',
        }),
        { signal: request.signal },
      );
      if (request.signal.aborted) return;
      const title =
        reply.result?.kind === 'grounded_markdown' && typeof reply.result.content === 'string'
          ? reply.result.content
              .trim()
              .replace(/^#{1,6}\s+/, '')
              .trim()
          : '';
      if (!title || /[\r\n]/.test(title)) throw new Error(t('inbox.quickNamingFailed'));
      noteTitle.value = title.slice(0, 255);
      aiTitleRequestId.value = reply.requestId;
    } catch (error) {
      if (request.signal.aborted) return;
      const quotaError = getAiQuotaErrorPresentation(error, (key, params) => t(key, params));
      namingError.value = quotaError?.message || t('inbox.quickNamingFailed');
    } finally {
      if (namingRequest === request) {
        naming.value = false;
        namingRequest = null;
      }
    }
  }
  watch(
    content,
    () => {
      cancelNaming();
      if (!switchingTextDraft && captureType.value === 'note' && titleFromAi.value) {
        noteTitle.value = null;
        aiTitleRequestId.value = '';
      }
    },
    { flush: 'sync' },
  );
  let closeSaveError: (() => void) | undefined;
  function dismissSaveError() {
    closeSaveError?.();
    closeSaveError = undefined;
  }
  watch(captureType, () => {
    cancelNaming();
    dismissSaveError();
  }, { flush: 'sync' });

  const noteOperation = createQuickCaptureReceipt('note');
  const todoOperation = createQuickCaptureReceipt('todo');
  let captureGeneration = 0;
  let bookmarkPreflightController: AbortController | null = null;
  onBeforeUnmount(reset);
  watch(
    captureOwner,
    () => {
      // 切换账号不算放弃分享：保留原生暂存，由新身份确认后重新弹出。
      releaseShare(false);
      reset();
      visible.value = false;
    },
    { flush: 'sync' },
  );
  const files = ref<ManagedCloudUploadFile[]>([]);
  const fileCapture = ref<HTMLElement | null>(null);
  const fileSelection = ref<HTMLElement | null>(null);
  const fileList = ref<HTMLElement | null>(null);
  const fileSelectionTooLarge = ref(false);
  const fileUploadNotice = ref('');
  const fileReadFailures = ref<Record<string, boolean>>({});
  const shareDetailsOpen = ref(false);
  const uploadProgress = ref({ processed: 0, total: 0 });
  let fileUploadController: AbortController | null = null;
  const fileUploadReceipts = new Map<ManagedCloudUploadFile, ManagedCloudUploadReceipt>();
  const hasUnconfirmedUpload = computed(
    () =>
      captureType.value === 'file' &&
      Boolean(fileUploadNotice.value) &&
      files.value.some((file) => fileUploadReceipts.get(file)?.pending),
  );
  const pendingConfirmation = computed(
    () =>
      hasUnconfirmedUpload.value ||
      (captureType.value === 'note' &&
        uncertainNote.value?.title === (displayTitle.value.trim() || defaultTitle.value) &&
        uncertainNote.value.content === content.value),
  );
  const pastedFileKeys = new Set<string>();
  // 不同分享中的同名同大小文件可能都有索引 0，按批次和位置区分。
  const sharedFileKeys = new WeakMap<ManagedCloudUploadFile, string>();
  const shareCapture = ref<ShareCaptureState | null>(null);
  const submitting = ref(false);
  const successText = ref('');
  const manualType = ref(inbox.quickCaptureTypeExplicit);
  // 快速添加关闭时才丢弃表单，切换类型只卸载控件。
  const quickTodo = reactive(createQuickTodoDraft());
  const todoDetailsVisible = ref(false);
  const quickReminderPresetsEnabled = ref(true);
  const todoDraft = ref<TodoCreateInitialValues | undefined>();
  const capturedResource = ref<{ type: ActionCaptureType; id?: string; title?: string; pending?: boolean } | null>(
    null,
  );

  const typeOptions = computed(() =>
    getAvailableQuickCaptureTypes(bookmark.isMobile).map((key) => ({
      key,
      label: t(`inbox.${key}`),
    })),
  );
  const pendingShare = computed(() => (shareCapture.value?.completed ? null : shareCapture.value));
  const captureEyebrow = computed(() =>
    pendingShare.value ? t('inbox.shareCaptureEyebrow') : t('inbox.quickCaptureEyebrow'),
  );
  const skipReasons: ShareSkipReason[] = ['count_limit', 'size_limit', 'unreadable', 'unknown'];
  const shareSizeExceeded = computed(() => Boolean(pendingShare.value?.skippedFileCounts?.size_limit));
  const canGoToCloudUpload = computed(
    () =>
      visible.value &&
      captureType.value === 'file' &&
      !submitting.value &&
      !successText.value &&
      !files.value.length &&
      !content.value.trim(),
  );
  const cloudUploadRecoveryText = computed(() =>
    t(canGoToCloudUpload.value ? 'inbox.reselectInCloudSpace' : 'inbox.uploadLargeFilesAfterSaving'),
  );
  const fileSizeWarningTitle = computed(() => t('inbox.quickCaptureFileSizeExceeded', { size: MAX_FILE_TOTAL_MB }));
  // 新版连续分享与手动选择的上限相同时，共用选择按钮下方的说明。
  const showShareLimits = computed(() => {
    const share = pendingShare.value;
    return (
      captureType.value === 'file' &&
      (!share?.queued || share.limits?.files !== INCOMING_SHARE_MAX_FILES || share.limits?.bytes !== MAX_FILE_TOTAL_SIZE)
    );
  });
  const shareLimitsText = computed(() =>
    t('inbox.shareLimits', {
      count: pendingShare.value?.limits?.files ?? INCOMING_SHARE_MAX_FILES,
      size: (pendingShare.value?.limits?.bytes ?? MAX_FILE_TOTAL_SIZE) / (1024 * 1024),
    }),
  );
  const shareSkipSummary = computed(() => {
    const share = pendingShare.value;
    if (!share?.skippedFiles) return [];
    const counts = { ...share.skippedFileCounts };
    const classified = Object.values(counts).reduce((sum, count) => sum + (count || 0), 0);
    counts.unknown = (counts.unknown || 0) + Math.max(0, share.skippedFiles - classified);
    return skipReasons
      .filter((reason) => counts[reason])
      .map((reason) =>
        reason === 'unknown'
          ? t('inbox.shareSkippedFiles', { count: counts[reason] })
          : t(`inbox.shareSkippedSummary.${reason}`, { count: counts[reason] }),
      );
  });
  const shareWarningTitle = computed(() => {
    const share = pendingShare.value;
    return share?.receivedFiles
      ? t('inbox.shareSomeFilesNotAdded', { received: share.receivedFiles, skipped: share.skippedFiles })
      : t('inbox.shareFilesNotAdded');
  });
  const shareWarningDescription = computed(() =>
    [
      ...shareSkipSummary.value,
      shareLimitsText.value,
      pendingShare.value?.skippedFileCounts?.count_limit ? t('inbox.shareFewerFiles') : '',
      shareSizeExceeded.value && captureType.value === 'file' && !fileSelectionTooLarge.value
        ? cloudUploadRecoveryText.value
        : '',
    ]
      .filter(Boolean)
      .join(locale.value.startsWith('zh') ? '' : ' '),
  );
  const captureHint = computed(() => {
    if (captureType.value === 'todo') return t('inbox.todoCaptureHint');
    const share = pendingShare.value;
    if (!share) return t('inbox.captureHint');
    if (share.skippedFiles && !files.value.length && !share.hasText)
      return t(shareSizeExceeded.value ? 'inbox.shareNoFilesAccepted' : 'inbox.shareNoFilesToUpload');
    return (
      [
        t(share.queued && captureType.value === 'file' ? 'inbox.shareAppendHint' : 'inbox.shareCaptureHint'),
        share.textTruncated ? t('inbox.shareTextTruncated') : '',
        share.hasText && captureType.value === 'file' ? t('inbox.shareTextKept') : '',
      ]
        .filter(Boolean)
        // 中文句号后不留空格，英文句子之间保留一个空格。
        .join(locale.value.startsWith('zh') ? '' : ' ')
    );
  });
  // 待整理来源单独记为系统分享，便于后续统计这个入口的真实使用量。
  const captureInboxSource = computed(() => (shareCapture.value ? 'system_share' : 'quick_capture'));
  const showShareFinish = computed(() => Boolean(shareCapture.value?.completed) && isLightNoteAndroidApp());
  const appendIds = computed(() => {
    const share = pendingShare.value;
    return share?.queued && quickShellVisible.value && captureType.value === 'file' && !submitting.value && !successText.value
      ? share.ids
      : null;
  });
  watch(
    appendIds,
    (ids) => {
      inbox.quickCaptureAppendIds = ids;
    },
    { flush: 'sync' },
  );
  watch(
    () => quickShellVisible.value && showShareFinish.value && Boolean(successText.value) && !submitting.value,
    (finished) => {
      inbox.quickCaptureShareFinished = finished;
    },
    { flush: 'sync' },
  );
  const capturePanelTitle = computed(() => t(`inbox.quickCapturePanels.${captureType.value}.title`));
  const capturePanelHint = computed(() =>
    t(
      bookmark.isMobile && captureType.value === 'file'
        ? 'inbox.quickCapturePanels.file.mobileHint'
        : `inbox.quickCapturePanels.${captureType.value}.hint`,
    ),
  );
  const capturePlaceholder = computed(() =>
    captureType.value === 'bookmark' ? t('inbox.urlPlaceholder') : t('inbox.textPlaceholder'),
  );
  const validUrl = computed(() => hasCaptureBookmarkCandidate(content.value));
  const canSubmit = computed(() =>
    captureType.value === 'file'
      ? files.value.length > 0
      : captureType.value !== 'todo' &&
        Boolean(content.value.trim()) &&
        (captureType.value !== 'bookmark' || validUrl.value),
  );
  const totalFileSize = computed(() => files.value.reduce((sum, file) => sum + file.size, 0));
  const displayPendingTotal = computed(() => (inbox.pendingTotal > 99 ? '99+' : String(inbox.pendingTotal)));
  const isTodoCapture = computed(() => captureType.value === 'todo');
  // 顶部入口与成功区都跟随当前 Tab：待办跳待办列表，资源类跳待整理
  const captureTargetLabel = computed(() => (isTodoCapture.value ? t('inbox.goToTodo') : t('inbox.goToInbox')));
  const successTargetLabel = computed(() => {
    const resource = capturedResource.value;
    if (!resource || resource.type === 'todo') return t('inbox.goToTodo');
    return resource.pending
      ? t('inbox.viewInbox')
      : t('inbox.quickViewLibrary', { library: t(`inbox.quickCapturePanels.${resource.type}.library`) });
  });
  // 埋点跟着实际跳转目标走，否则两个入口的使用率会被混在一条记录里
  const captureTargetLog = computed(() =>
    isTodoCapture.value ? OPERATION_LOG_MAP.inbox.openTodoFromCapture : OPERATION_LOG_MAP.inbox.openInboxFromCapture,
  );

  function captureWorkspaceActive(type: ActionCaptureType) {
    const current = router.currentRoute.value;
    return isQuickCaptureWorkspaceActive(type, current.path, current.query);
  }

  const todoContext = computed(() => {
    if (pendingShare.value || !captureWorkspaceActive('todo')) return {};
    return { listId: todo.filters.listId || null, tagIds: [...(todo.filters.tagIds || [])] };
  });
  const todoDestination = computed(() => {
    const { listId, tagIds } = todoContext.value;
    if (!listId && !tagIds?.length) return '';
    const list = todo.lists.find((item) => item.id === listId);
    const tags = todo.workspaceTags.filter((tag) => tagIds?.includes(tag.id));
    return [list?.name, ...tags.map((tag) => tag.name)].filter(Boolean).join(' · ');
  });

  const fileFolderId = ref('all');
  const folderChoices = ref<CloudFolderOption[]>([]);
  const foldersLoading = ref(false);
  const folderOptions = computed(() => [
    { value: 'all', label: t('cloudSpace.allFile') },
    ...folderChoices.value.map((folder) => ({ value: folder.id, label: folder.name })),
  ]);

  function initFolder() {
    const { name } = router.currentRoute.value;
    if (name !== 'cloudSpace' || pendingShare.value) return;
    const cloud = cloudSpaceStore();
    fileFolderId.value = resolveMobileUploadDefaultFolderId(name, cloud.folder.id, cloud.folderList) || 'all';
    folderChoices.value = cloud.folderList.map(({ id, fullPath, name }) => ({ id, name: fullPath || name }));
  }

  async function loadFolders(open: boolean) {
    if (!open || foldersLoading.value) return;
    const generation = captureGeneration;
    foldersLoading.value = true;
    try {
      const folders = await fetchCloudFolders();
      if (generation !== captureGeneration || submitting.value || hasUnconfirmedUpload.value) return;
      folderChoices.value = folders;
      if (!folders.some((item) => item.id === fileFolderId.value)) fileFolderId.value = 'all';
    } catch {
      if (generation === captureGeneration) message.error(t('inbox.quickCapturePanels.file.foldersFailed'));
    } finally {
      if (generation === captureGeneration) foldersLoading.value = false;
    }
  }

  async function refreshCaptureViews(type: ActionCaptureType) {
    const updates: Promise<unknown>[] = [refreshQuickCaptureStores(type, captureWorkspaceActive(type), inbox, todo)];
    if (type === 'file' && router.currentRoute.value.path === '/cloudSpace') {
      // 分享上传也会改变当前云空间；保留筛选、排序与已加载页，静默更新列表和容量。
      updates.push(cloudSpaceStore().refreshAfterFileMutation({ preserveLoaded: true }));
    }
    await Promise.all(updates);
  }

  watch(
    () => inbox.quickCaptureOpenSequence,
    () => {
      if (!editorTransfer) return;
      reset();
      manualType.value = inbox.quickCaptureTypeExplicit;
    },
  );
  watch([visible, () => inbox.quickCaptureShare], ([value, draft], [wasVisible]) => {
    if (!value) {
      reset();
      return;
    }
    if (!wasVisible) {
      void loadTodoPlanConfig();
      captureType.value = initialCaptureType();
      manualType.value = inbox.quickCaptureTypeExplicit;
    } else if (draft && pendingShare.value) {
      appendShareDraft(inbox.takeQuickCaptureShare());
      return;
    } else if (draft) {
      // 新分享接替已完成的内容时保留同一个外壳和移动端 history 占位。
      reset();
    }
    if (draft) applyShareDraft(inbox.takeQuickCaptureShare());
    else if (!wasVisible) initFolder();
  });
  // 弹窗由 v-if 挂载，挂载时 visible 已是 true，上面的 watch 不会触发；分享草稿在这里取走并预填。
  applyShareDraft(inbox.takeQuickCaptureShare());
  initFolder();

  function addSharedFiles(draft: QuickCaptureShareDraft) {
    draft.files.forEach((file, index) => sharedFileKeys.set(toRaw(file), `share:${draft.id}:${index}`));
    addFiles(draft.files, 'share');
  }

  function appendShareDraft(draft: QuickCaptureShareDraft | null) {
    const share = pendingShare.value;
    if (!share || !appendIds.value || !draft?.queued || share.ids.includes(draft.id)) return;
    // 不能合并的整批仍留在原生队首；当前内容保存或关闭后，再按原顺序展示。
    const bytes = draft.files.reduce((sum, file) => sum + file.size, 0);
    if (
      draft.text.trim() ||
      files.value.length + draft.files.length > INCOMING_SHARE_MAX_FILES ||
      totalFileSize.value + bytes > MAX_FILE_TOTAL_SIZE
    ) {
      message.info(t('inbox.shareNextPending'));
      return;
    }
    share.receivedFiles += draft.files.length;
    share.skippedFiles += draft.skippedFiles;
    if (draft.skippedFiles) {
      const counts = { ...share.skippedFileCounts };
      for (const reason of skipReasons) {
        counts[reason] = (counts[reason] || 0) + (draft.skippedFileCounts?.[reason] || 0);
      }
      share.skippedFileCounts = counts;
      share.skippedFileDetails = [...(share.skippedFileDetails ?? []), ...(draft.skippedFileDetails ?? [])].slice(
        0,
        INCOMING_SHARE_MAX_FILES,
      );
    }
    addSharedFiles(draft);
    // 更新已接收编号也会触发下一次查询，处理同一接收通知里已经就绪的多批文件。
    share.ids = [...share.ids, draft.id];
  }

  function applyShareDraft(draft: QuickCaptureShareDraft | null) {
    if (!draft) return;
    shareDetailsOpen.value = !draft.files.length;
    shareCapture.value = {
      ids: [draft.id],
      queued: draft.queued === true,
      limits: draft.limits,
      initialText: draft.text,
      bookmarkName: draft.bookmarkName,
      receivedFiles: draft.files.length,
      skippedFiles: draft.skippedFiles,
      skippedFileCounts: draft.skippedFileCounts,
      skippedFileDetails: draft.skippedFileDetails,
      textTruncated: draft.textTruncated,
      hasText: Boolean(draft.text.trim()),
      completed: false,
    };
    // 同时分享了文字和文件时先按文件保存；文字留在输入框里，切到笔记或书签页签可单独保存。
    content.value = draft.text;
    if (draft.files.length) {
      addSharedFiles(draft);
      return;
    }
    captureType.value = draft.skippedFiles ? 'file' : draft.text.trim() ? detectInboxCaptureType(draft.text) : 'note';
    manualType.value = false;
  }

  /**
   * 结束对本次分享的承接。discard=true 表示用户关闭或已保存，通知原生删除暂存；
   * 切换账号时传 false，保留暂存让新身份重新处理。页面刷新不会走到这里，暂存同样保留。
   */
  function releaseShare(discard: boolean) {
    const share = shareCapture.value;
    if (share && discard && !share.completed) share.ids.forEach((id) => completeAndroidShare(id));
    shareCapture.value = null;
    inbox.quickCaptureAppendIds = null;
  }

  // 每种类型单独保存。混合分享中的文字与文件也分别确认。
  function clearSavedDraft(savedType: ActionCaptureType) {
    if (savedType === 'file') {
      files.value = [];
      pastedFileKeys.clear();
      return;
    }
    if (savedType === 'note' || savedType === 'bookmark') {
      textDrafts[savedType] = '';
      content.value = '';
    }
    if (savedType === 'note') {
      cancelNaming();
      aiTitleRequestId.value = '';
      noteTitle.value = null;
      noteOperation.clear();
      uncertainNote.value = null;
    }
  }

  /** 分享的文字和文件都保存后才清理原生暂存；还有剩余时继续保留「继续添加」。 */
  function settleShareAfterCapture() {
    const share = shareCapture.value;
    if (!share || share.completed) return;
    if (content.value.trim() || files.value.length) {
      share.partiallySaved = true;
      return;
    }
    share.ids.forEach((id) => completeAndroidShare(id));
    share.completed = true;
  }

  function finishShare() {
    visible.value = false;
    finishAndroidShare();
  }

  async function loadTodoPlanConfig() {
    try {
      const response = await getTodoPlanV2Config();
      if (response.status === 200 && response.data?.quickReminderPresetsEnabled !== undefined) {
        quickReminderPresetsEnabled.value = Boolean(response.data.quickReminderPresetsEnabled);
      }
    } catch {
      // 配置失败不阻断快速添加；保留随前端版本发布的默认值。
    }
  }

  watch(
    () => bookmark.isMobile,
    (isMobile) => {
      if (visible.value) {
        captureType.value = normalizeQuickCaptureType(captureType.value, isMobile);
      }
    },
  );

  function selectType(key: string) {
    if (submitting.value) return;
    const next = key as ActionCaptureType;
    const previous = captureType.value;
    if (!pendingShare.value && (previous === 'bookmark' || previous === 'note')) textDrafts[previous] = content.value;
    captureType.value = next;
    if (!pendingShare.value && (next === 'bookmark' || next === 'note')) {
      switchingTextDraft = true;
      content.value = textDrafts[next];
      switchingTextDraft = false;
    }
  }

  function handleTypeChange() {
    manualType.value = true;
    fileSelectionTooLarge.value = false;
    successText.value = '';
    capturedResource.value = null;
  }

  function detectType() {
    successText.value = '';
    capturedResource.value = null;
    // 分享标题只描述分享来的那条链接；用户改了正文就不再沿用，回到默认命名。
    if (pendingShare.value && content.value !== pendingShare.value.initialText) pendingShare.value.bookmarkName = '';
    if (manualType.value || captureType.value === 'file' || captureType.value === 'todo') return;
    const next = detectInboxCaptureType(content.value);
    if (next === captureType.value) return;
    const field = document.activeElement;
    captureType.value = next;
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      const caret = field.selectionEnd;
      void nextTick(() => {
        const input = document.getElementById(`capture-${next}`);
        if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
          input.focus({ preventScroll: true });
          if (caret !== null) input.setSelectionRange(caret, caret);
        }
      });
    }
  }

  function selectedFileKey(file: ManagedCloudUploadFile) {
    return sharedFileKeys.get(toRaw(file)) ?? `${file.name}:${file.size}:${file.lastModified}`;
  }

  function addFiles(value: ManagedCloudUploadFile[], source: 'picker' | 'drop' | 'clipboard' | 'share' = 'picker') {
    if (submitting.value) return;
    if (!value.length) return;
    fileSelectionTooLarge.value = false;
    const seenKeys = new Set(files.value.map(selectedFileKey));
    const additions = value.filter((file) => {
      const key = selectedFileKey(file);
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });
    // 选择器先核对本次所选文件，再核对去重后的草稿总量。
    const pickedSize = source === 'picker' ? value.reduce((sum, file) => sum + file.size, 0) : 0;
    const nextTotalSize = totalFileSize.value + additions.reduce((sum, file) => sum + file.size, 0);
    if (pickedSize > MAX_FILE_TOTAL_SIZE || nextTotalSize > MAX_FILE_TOTAL_SIZE) {
      if (captureType.value === 'file' && !successText.value) {
        fileSelectionTooLarge.value = true;
      } else {
        message.warning(`${fileSizeWarningTitle.value} ${t('inbox.quickCaptureLargeFileHint')}`);
      }
      return;
    }
    if (!additions.length) return;
    if (source === 'clipboard') additions.forEach((file) => pastedFileKeys.add(selectedFileKey(file)));
    const firstAddedIndex = files.value.length;
    files.value = [...files.value, ...additions];
    selectType('file');
    manualType.value = true;
    successText.value = '';
    capturedResource.value = null;
    void nextTick(() => scrollToAddedFiles(firstAddedIndex));
  }

  function scrollToAddedFiles(firstAddedIndex: number) {
    const selection = fileSelection.value;
    const list = fileList.value;
    const firstAdded = list?.children.item(firstAddedIndex);
    if (!quickShellVisible.value || !selection || !list || !(firstAdded instanceof HTMLElement)) return;
    const container = findVerticalScrollContainer(selection);
    if (container?.closest('[role="dialog"]')) scrollIntoContainer(container, selection, 0, 'auto');
    if (list.scrollHeight > list.clientHeight) scrollIntoContainer(list, firstAdded, 0, 'auto');
  }

  function handleDrop(event: DragEvent) {
    addFiles(Array.from(event.dataTransfer?.files || []), 'drop');
  }

  // 刚打开时焦点可能在弹窗标题栏、抽屉外壳或 body。正文里的粘贴已由 @paste 消费。
  watch([quickShellVisible, fileCapture], ([open, panel], _, onCleanup) => {
    const dialog = panel?.closest('[role="dialog"]');
    if (!open || !dialog) return;
    function pasteFromShell(event: ClipboardEvent) {
      const target = event.target === document || event.target === document.body || event.target === document.documentElement
        ? document.activeElement
        : event.target;
      if (target !== document.body && (!(target instanceof Element) || target.closest('[role="dialog"]') !== dialog)) return;
      handlePaste(event);
    }
    document.addEventListener('paste', pasteFromShell);
    onCleanup(() => document.removeEventListener('paste', pasteFromShell));
  });

  function handlePaste(event: ClipboardEvent) {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const pastedFiles = clipboard.files?.length
      ? Array.from(clipboard.files)
      : Array.from(clipboard.items || []).flatMap((item) => {
          const file = item.kind === 'file' && item.getAsFile();
          return file ? [file] : [];
        });
    if (!pastedFiles.length) return;
    // 云空间等底层页面也监听粘贴。弹窗内的同一次操作只交给当前表单。
    event.stopPropagation();
    if (event.defaultPrevented || submitting.value || successText.value) return;
    if (captureType.value === 'note') {
      // 表格、网页选区可能同时携带文本和预览图。让输入框原生处理文本、光标与撤销。
      if (clipboard.getData('text/plain') || clipboard.getData('text/uri-list')) return;
      event.preventDefault();
      const imagesOnly = pastedFiles.every(file => file.type.startsWith('image/'));
      message.info(t(imagesOnly ? 'inbox.quickPasteNoteImage' : 'inbox.quickPasteNoteFile'));
      return;
    }
    event.preventDefault();
    addFiles(pastedFiles, 'clipboard');
  }

  function isPastedFile(file: ManagedCloudUploadFile) {
    return pastedFileKeys.has(selectedFileKey(file));
  }

  function isSharedFile(file: ManagedCloudUploadFile) {
    return sharedFileKeys.has(toRaw(file));
  }

  function removeFile(index: number) {
    if (submitting.value) return;
    const target = files.value[index];
    if (target) {
      pastedFileKeys.delete(selectedFileKey(target));
      fileUploadReceipts.delete(target);
      delete fileReadFailures.value[selectedFileKey(target)];
    }
    files.value = files.value.filter((_, fileIndex) => fileIndex !== index);
    fileSelectionTooLarge.value = false;
  }

  function clearFiles() {
    if (submitting.value) return;
    fileReadFailures.value = {};
    fileUploadReceipts.clear();
    fileUploadNotice.value = '';
    fileSelectionTooLarge.value = false;
    files.value = [];
    pastedFileKeys.clear();
  }

  function formatFileSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  }

  async function collectBookmark(addToInbox: boolean) {
    const generation = captureGeneration;
    const controller = new AbortController();
    bookmarkPreflightController = controller;
    const urlResult = await preflightBookmarkUrl(content.value, { checkLiveness: true, signal: controller.signal });
    if (bookmarkPreflightController === controller) bookmarkPreflightController = null;
    if (generation !== captureGeneration) {
      throw Object.assign(new Error('Capture closed'), { code: 'CAPTURE_CANCELLED' });
    }
    if (!urlResult.ok || !urlResult.url) {
      const error = new Error(urlResult.message || t('bookmarkUrl.invalid')) as Error & { code?: string };
      if (urlResult.cancelled) error.code = 'BOOKMARK_URL_CANCELLED';
      throw error;
    }
    const url = new URL(urlResult.url);
    content.value = urlResult.url;
    const name = pendingShare.value?.bookmarkName || url.hostname.replace(/^www\./, '') || url.href;
    const res = await apiBasePost('/api/bookmark/addBookmark', {
      name,
      url: url.href,
      description: '',
      saveSnapshot: true,
      addToInbox,
      inboxSource: captureInboxSource.value,
      // 自动命名常与已有书签同名（同一网站的不同链接），按序号避让，避免第二条收藏直接失败。
      nameConflict: 'suffix',
    }, { silent: true });
    if (generation !== captureGeneration) {
      throw Object.assign(new Error('Capture closed'), { code: 'CAPTURE_CANCELLED' });
    }
    if (res.status !== 200) throw new Error(res.msg || t('inbox.captureFailed'));
    capturedResource.value = {
      type: 'bookmark',
      pending: addToInbox || res.data?.isPending === true,
      id: String(res.data?.id || ''),
      title: String(res.data?.name || name),
    };
    if (res.data?.duplicate)
      return t(capturedResource.value.pending ? 'inbox.quickDuplicatePending' : 'inbox.quickDuplicateSaved');
    return t(addToInbox ? 'inbox.captureSuccess' : 'inbox.quickCapturePanels.bookmark.saved');
  }

  async function collectNote(addToInbox: boolean) {
    const generation = captureGeneration;
    const payload = {
      content: content.value,
      title: displayTitle.value.trim() || defaultTitle.value,
      type: 'markdown',
      addToInbox,
      inboxSource: captureInboxSource.value,
    };
    const idempotencyKey = noteOperation.keyFor(captureOwner.value, payload);
    const requestTitleId = aiTitleRequestId.value;
    const res = await apiBasePost('/api/note/addNote', { ...payload, idempotencyKey }, { silent: true }).catch(
      (error) => {
        if (generation === captureGeneration) uncertainNote.value = { title: payload.title, content: payload.content };
        throw error;
      },
    );
    if (generation !== captureGeneration) {
      throw Object.assign(new Error('Capture closed'), { code: 'CAPTURE_CANCELLED' });
    }
    if (res.status !== 200) throw new Error(res.msg || t('inbox.captureFailed'));
    uncertainNote.value = null;
    recordSavedQuickTitle(requestTitleId);
    capturedResource.value = {
      type: 'note',
      pending: addToInbox,
      id: String(res.data?.id || ''),
      title: payload.title,
    };
    return t(addToInbox ? 'inbox.captureSuccess' : 'inbox.quickCapturePanels.note.saved');
  }

  async function collectFiles(addToInbox: boolean) {
    const generation = captureGeneration;
    const batch = [...files.value];
    const folderId = fileFolderId.value === 'all' ? null : fileFolderId.value;
    const controller = new AbortController();
    const batchRequest = createManagedUploadBatchRequest();
    fileUploadController = controller;
    fileUploadNotice.value = '';
    const results: Array<CloudUploadResult | null> = batch.map(() => null);
    fileReadFailures.value = {};
    uploadProgress.value = { processed: 0, total: batch.length };
    let next = 0;
    // 复用随机对象键、逐文件确认与确认回包恢复，且限制并发。
    await Promise.all(
      Array.from({ length: Math.min(3, batch.length) }, async () => {
        while (!controller.signal.aborted && generation === captureGeneration) {
          const index = next++;
          if (index >= batch.length) return;
          try {
            const receipt = fileUploadReceipts.get(batch[index]) || {};
            fileUploadReceipts.set(batch[index], receipt);
            results[index] = await uploadManagedCloudFile(batch[index], {
              batchRequest,
              receipt,
              folderId,
              addToInbox,
              inboxSource: captureInboxSource.value,
              signal: controller.signal,
            });
          } catch (error: any) {
            // 只保留失败项供用户重试；已确认的文件不重传，也不回滚。
            if (generation === captureGeneration && error?.code === 'SHARE_FILE_UNREADABLE') {
              fileReadFailures.value[selectedFileKey(batch[index])] = true;
            }
          } finally {
            if (generation === captureGeneration) uploadProgress.value.processed += 1;
          }
        }
      }),
    );
    if (generation !== captureGeneration) {
      throw Object.assign(new Error('Capture closed'), { code: 'CAPTURE_CANCELLED' });
    }
    fileUploadController = null;
    batch.forEach((file, index) => {
      if (results[index]) fileUploadReceipts.delete(file);
    });
    const failed = batch.filter((_, index) => !results[index]);
    const saved = results.filter((item): item is CloudUploadResult => Boolean(item));
    if (failed.length) {
      files.value = failed;
      const remaining = new Set(failed.map(selectedFileKey));
      for (const key of pastedFileKeys) if (!remaining.has(key)) pastedFileKeys.delete(key);
      const hasUnknown = failed.some((file) => fileUploadReceipts.get(file)?.pending);
      fileUploadNotice.value = t(hasUnknown ? 'inbox.captureFilesUnknown' : 'inbox.captureFilesPartial', {
        saved: saved.length,
        failed: failed.length,
      });
      if (saved.length) {
        await refreshCaptureViews('file');
      }
      throw new Error(fileUploadNotice.value);
    }
    capturedResource.value = {
      type: 'file',
      pending: addToInbox,
      id: saved.length === 1 ? saved[0].fileId : undefined,
      title: saved.length === 1 ? saved[0].filename : undefined,
    };
    return t(addToInbox ? 'inbox.captureSuccessCount' : 'inbox.quickCapturePanels.file.saved', { count: saved.length });
  }

  async function submit() {
    const generation = captureGeneration;
    const kind = captureType.value;
    if (kind === 'todo' || !canSubmit.value || submitting.value) return;
    const addToInbox = queueChoices.value[kind];
    cancelNaming();
    if (blockGuestWrite('inbox-capture', t('inbox.guestPrompt'))) return;
    dismissSaveError();
    submitting.value = true;
    try {
      const result =
        kind === 'bookmark'
          ? await collectBookmark(addToInbox)
          : kind === 'note'
            ? await collectNote(addToInbox)
            : await collectFiles(addToInbox);
      if (generation !== captureGeneration) return;
      rememberQuickCaptureType(user, kind);
      successText.value = result;
      const operation =
        kind === 'bookmark'
          ? OPERATION_LOG_MAP.inbox.captureBookmark
          : kind === 'note'
            ? OPERATION_LOG_MAP.inbox.captureNote
            : OPERATION_LOG_MAP.inbox.captureFile;
      recordOperation(operation);
      queueChoices.value[kind] = true;
      clearSavedDraft(kind);
      settleShareAfterCapture();
      await refreshCaptureViews(kind);
      if (generation !== captureGeneration) return;
      emit('captured', kind);
      message.success(successText.value);
    } catch (error: any) {
      if (generation !== captureGeneration || error?.code === 'CAPTURE_CANCELLED') return;
      if (error?.code !== 'BOOKMARK_URL_CANCELLED') {
        closeSaveError = message.error(error?.message || t('inbox.captureFailed'));
      }
    } finally {
      if (generation === captureGeneration) submitting.value = false;
    }
  }

  async function submitTodo(payload: TodoCreateInitialValues & { title: string }) {
    if (submitting.value || blockGuestWrite('todo-create', t('inbox.guestPrompt'))) return;
    dismissSaveError();
    const generation = captureGeneration;
    submitting.value = true;
    try {
      const draft = normalizeQuickTodoInitial({ ...payload, ...todoContext.value });
      const idempotencyKey = todoOperation.keyFor(captureOwner.value, draft);
      const preview = await previewTodoPlanV2(draft);
      if (generation !== captureGeneration) return;
      if (preview.status !== 200 || !preview.data?.previewHash) {
        throw new Error(preview.msg || t('inbox.todoPlanPreviewFailed'));
      }
      const res = await createTodoPlanV2(
        { ...draft, previewHash: preview.data.previewHash, idempotencyKey },
        { silent: true },
      );
      if (generation !== captureGeneration) return;
      if (res.status !== 200) throw new Error(res.msg || t('inbox.todoSaveFailed'));
      capturedResource.value = {
        type: 'todo',
        id: String(res.data?.todoId || res.data?.id || ''),
        title: payload.title,
      };
      Object.assign(quickTodo, createQuickTodoDraft());
      rememberQuickCaptureType(user, 'todo');
      successText.value = t('inbox.todoSaved');
      recordOperation(OPERATION_LOG_MAP.inbox.captureTodo);
      await refreshQuickCaptureStores('todo', captureWorkspaceActive('todo'), inbox, todo);
      if (generation !== captureGeneration) return;
      emit('captured', 'todo');
      message.success(successText.value);
    } catch (error: any) {
      if (generation !== captureGeneration) return;
      closeSaveError = message.error(error?.message || t('inbox.todoSaveFailed'));
    } finally {
      if (generation === captureGeneration) submitting.value = false;
    }
  }

  // 正式创建与「继续编辑」是两条独立路径。只收起外壳，保留当前草稿和分享会话。
  async function openFormalNote() {
    if (openingFormalNote.value || submitting.value || quickShellSuppressed.value) return;
    const generation = captureGeneration;
    openingFormalNote.value = true;
    try {
      const picker = await import('@/components/noteLibrary/library/FormalNoteCreateModal.vue');
      if (
        generation !== captureGeneration ||
        captureType.value !== 'note' ||
        submitting.value ||
        successText.value ||
        editorTransfer
      ) return;
      await closeCurrentMobileOverlayThen(
        () => {
          quickShellSuppressed.value = true;
        },
        () => {
          if (generation !== captureGeneration) return;
          formalPicker.value = picker.default;
          formalPickerVisible.value = true;
        },
      );
    } catch {
      if (generation !== captureGeneration) return;
      quickShellSuppressed.value = false;
      message.error(t('inbox.quickEditorFailed'));
    } finally {
      if (generation === captureGeneration) openingFormalNote.value = false;
    }
  }

  async function finishFormalPicker(target?: { path: string; query?: Record<string, string> }) {
    if (!formalPickerVisible.value) return;
    const generation = captureGeneration;
    await closeCurrentMobileOverlayThen(
      () => {
        formalPickerVisible.value = false;
      },
      async () => {
        if (generation !== captureGeneration) return;
        formalPicker.value = undefined;
        if (target) {
          formalSource = router.currentRoute.value.fullPath;
          try {
            const failed = await router.push({ ...target, state: { fromQuickCreate: true } });
            if (!failed) return;
          } catch {
            message.error(t('inbox.quickEditorFailed'));
          }
        }
        if (generation !== captureGeneration) return;
        formalSource = null;
        quickShellSuppressed.value = false;
      },
    );
  }

  async function openFullEditor() {
    const kind = captureType.value;
    if (submitting.value || editorTransfer || (kind !== 'note' && kind !== 'bookmark')) return;
    cancelNaming();
    const owner = captureOwner.value;
    const url =
      kind === 'bookmark'
        ? resolveBookmarkUrlInput(content.value, { allowTextExtraction: true }).canonicalUrl || content.value.trim()
        : '';
    const token = stageQuickEditorDraft(
      owner,
      kind === 'note'
        ? {
            kind,
            title: displayTitle.value.trim() || defaultTitle.value,
            content: content.value,
            type: 'markdown',
            titleRequestId: aiTitleRequestId.value,
          }
        : {
            kind,
            url,
            title: pendingShare.value?.bookmarkName || normalizeCaptureUrl(url)?.hostname.replace(/^www\./, '') || '',
          },
    );
    editorTransfer = { token, owner, source: router.currentRoute.value.fullPath };
    const path = kind === 'note' ? '/noteLibrary/add' : '/manage/editBookmark/add';
    try {
      const failed = await closeCurrentMobileOverlayThen(
        () => {
          quickShellSuppressed.value = true;
        },
        () =>
          editorTransfer?.token === token && visible.value
            ? router.push({ path, query: { captureDraft: token, ...(kind === 'note' ? { type: 'markdown' } : {}) } })
            : undefined,
      );
      if (!failed) return;
    } catch {
      message.error(t('inbox.quickEditorFailed'));
    }
    if (editorTransfer?.token === token) {
      discardQuickEditorDraft(token, owner);
      editorTransfer = null;
      quickShellSuppressed.value = false;
    }
  }

  watch(
    () => router.currentRoute.value.fullPath,
    (path) => {
      if (formalSource !== null) {
        // 新笔记首次保存会将 /add 替换为详情地址，仍留在独立编辑器内。
        if (path === formalSource || !router.currentRoute.value.path.startsWith('/noteLibrary/')) {
          formalSource = null;
          quickShellSuppressed.value = false;
        }
        return;
      }
      const transfer = editorTransfer;
      if (!transfer || router.currentRoute.value.query?.captureDraft === transfer.token) return;
      const saved = !readQuickEditorDraft(transfer.token, transfer.owner);
      discardQuickEditorDraft(transfer.token, transfer.owner);
      editorTransfer = null;
      if (path === transfer.source && !saved) {
        quickShellSuppressed.value = false;
        return;
      }
      if (saved && pendingShare.value && files.value.length) {
        clearSavedDraft(captureType.value);
        captureType.value = 'file';
        quickShellSuppressed.value = false;
        return;
      }
      visible.value = false;
    },
  );

  async function openTodoDetails(payload: TodoCreateInitialValues & { title: string }) {
    // 路由跳转必须持有关闭前的普通对象快照。移动抽屉关闭后 visible watch 会
    // 立即 reset() 并清空 todoDraft，而 history 占位要异步出栈；若导航回调
    // 再读取 ref，标题、日期、优先级和提醒都会在真正 push 前丢失。
    const todoInitialValues = {
      ...todoContext.value,
      title: payload.title,
      description: payload.description,
      priority: payload.priority,
      dueAt: payload.dueAt,
      checklist: payload.checklist?.map((item) => ({ ...item })),
      quickReminderPreset: payload.quickReminderPreset,
      quickReminderTime: payload.quickReminderTime,
    } satisfies TodoCreateInitialValues;
    todoDraft.value = todoInitialValues;
    // 移动端的完整新建统一进入轻量路由页，不再从快速添加抽屉
    // 叠加一个全屏待办抽屉。历史状态只传递当前草稿，不产生任何写入。
    if (bookmark.isMobile) {
      await closeCurrentMobileOverlayThen(
        () => {
          visible.value = false;
        },
        () => {
          void router.push({ name: 'todoCreate', state: { todoInitialValues } });
        },
      );
      return;
    }

    await closeCurrentMobileOverlayThen(
      () => {
        quickShellSuppressed.value = true;
      },
      () => {
        todoDetailsVisible.value = true;
      },
    );
  }

  async function afterDetailedTodoSaved(result: { id: string; title: string }) {
    rememberQuickCaptureType(user, 'todo');
    capturedResource.value = { type: 'todo', id: result.id, title: result.title };
    recordOperation(OPERATION_LOG_MAP.inbox.captureTodo);
    await refreshQuickCaptureStores('todo', captureWorkspaceActive('todo'), inbox, todo);
    emit('captured', 'todo');
    closeAfterTodoDetails();
  }

  function closeAfterTodoDetails() {
    todoDetailsVisible.value = false;
    quickShellSuppressed.value = false;
    closeToOpener();
  }

  async function goInbox() {
    const resource = capturedResource.value;
    const target =
      resource && resource.type !== 'todo' && !resource.pending
        ? { path: { bookmark: '/home', note: '/noteLibrary', file: '/cloudSpace' }[resource.type] }
        : getQuickCaptureInboxTarget(resource?.type || captureType.value, bookmark.isMobile);
    await closeCurrentMobileOverlayThen(
      () => {
        visible.value = false;
      },
      () => router.push(target),
    );
  }

  async function goToCloudUpload() {
    if (!canGoToCloudUpload.value) return;
    // 先结束空分享，再关闭浮层，避免原生检查在跳转期间重新打开同一次分享。
    releaseShare(true);
    await closeCurrentMobileOverlayThen(
      () => {
        visible.value = false;
      },
      () => {
        if (router.currentRoute.value.path !== '/cloudSpace') return router.push('/cloudSpace');
      },
    );
  }

  /** 复用与成功区同一份目标解析，避免顶部入口和成功区各写一套跳转规则。 */
  function goCaptureTarget() {
    const target = getQuickCaptureInboxTarget(captureType.value, bookmark.isMobile);
    void closeCurrentMobileOverlayThen(
      () => {
        visible.value = false;
      },
      () => router.push(target),
    );
  }

  function continueCapture() {
    todoOperation.clear();
    successText.value = '';
    capturedResource.value = null;
    // 分享内容已全部保存，之后手动添加的内容不再算作系统分享。
    if (shareCapture.value?.completed) releaseShare(false);
    // 分享还剩另一部分未保存：直接切到对应页签，免得用户自己找。
    if (pendingShare.value) {
      captureType.value = files.value.length ? 'file' : detectInboxCaptureType(content.value);
      manualType.value = false;
    }
  }

  async function openCapturedResource() {
    const resource = capturedResource.value;
    if (!resource) return;
    await closeCurrentMobileOverlayThen(
      () => {
        visible.value = false;
      },
      () => {
        if (resource.type === 'todo') {
          return router.push({ path: '/inbox', query: { tab: 'todo', todoId: resource.id } });
        }
        if (resource.type === 'bookmark' && resource.id) return router.push(`/manage/editBookmark/${resource.id}`);
        if (resource.type === 'note' && resource.id) return router.push(`/noteLibrary/${resource.id}`);
        return router.push({
          path: '/cloudSpace',
          query: resource.id ? { fileId: resource.id } : resource.title ? { fileName: resource.title } : {},
        });
      },
    );
  }

  function reset() {
    dismissSaveError();
    // 关闭弹窗即结束本次分享：未保存视为放弃，通知原生删除暂存（切换账号时已先行保留）。
    if (editorTransfer) discardQuickEditorDraft(editorTransfer.token, editorTransfer.owner);
    if (confirmingExit.value) Alert.destroy();
    confirmingExit.value = null;
    editorTransfer = null;
    formalSource = null;
    formalPicker.value = undefined;
    formalPickerVisible.value = false;
    openingFormalNote.value = false;
    cancelNaming();
    noteTitle.value = null;
    aiTitleRequestId.value = '';
    textDrafts.bookmark = '';
    textDrafts.note = '';
    queueChoices.value = { bookmark: true, note: true, file: true };
    releaseShare(true);
    bookmarkPreflightController?.abort();
    bookmarkPreflightController = null;
    fileUploadController?.abort();
    fileUploadController = null;
    fileUploadNotice.value = '';
    fileSelectionTooLarge.value = false;
    fileReadFailures.value = {};
    shareDetailsOpen.value = false;
    uploadProgress.value = { processed: 0, total: 0 };
    fileUploadReceipts.clear();
    captureGeneration += 1;
    fileFolderId.value = 'all';
    folderChoices.value = [];
    foldersLoading.value = false;
    uncertainNote.value = null;
    noteOperation.clear();
    todoOperation.clear();
    content.value = '';
    files.value = [];
    pastedFileKeys.clear();
    submitting.value = false;
    successText.value = '';
    capturedResource.value = null;
    manualType.value = false;
    todoDetailsVisible.value = false;
    // 外壳抑制状态必须一起清掉，否则下次打开快速添加会拿到一个隐形的外壳
    quickShellSuppressed.value = false;
    todoDraft.value = undefined;
    Object.assign(quickTodo, createQuickTodoDraft());
    captureType.value = initialCaptureType();
  }

  function closeToOpener() {
    visible.value = false;
    if (bookmark.isMobile || !(opener instanceof HTMLElement)) return;
    void nextTick(() => {
      if (opener.isConnected && router.currentRoute.value.fullPath === openingPath && document.activeElement === document.body) {
        opener.focus({ preventScroll: true });
      }
    });
  }

  function requestExit(navigate?: () => void) {
    if (submitting.value || confirmingExit.value) return;
    const leave = navigate ?? closeToOpener;
    const note = captureType.value === 'note' ? content.value : textDrafts.note;
    // 混合分享只保存了一部分时，去查看结果也会关闭抽屉并清掉剩余暂存。
    const partialShare = pendingShare.value?.partiallySaved && Boolean(content.value.trim() || files.value.length);
    if (!partialShare && (pendingShare.value || (!note.trim() && !noteTitle.value?.trim()))) return leave();

    const generation = captureGeneration;
    const previousFocus = document.activeElement;
    confirmingExit.value = navigate ? 'navigate' : 'close';
    Alert.alert({
      title: t(partialShare ? 'inbox.discardRemainingShare' : 'inbox.discardQuickNote'),
      content: t(partialShare ? 'inbox.discardRemainingShareHint' : 'todoWorkspace.discardHint'),
      okText: t(partialShare ? 'inbox.discardRemainingAction' : 'todoWorkspace.discardAction'),
      cancelText: t(partialShare ? 'inbox.keepRemainingShare' : 'todoWorkspace.keepEditing'),
      okType: 'danger',
      keyboard: true,
      onOk: () => {
        if (generation !== captureGeneration) return;
        confirmingExit.value = null;
        leave();
      },
      onCancel: () => {
        if (generation !== captureGeneration) return;
        confirmingExit.value = null;
        if (!bookmark.isMobile && previousFocus instanceof HTMLElement) {
          void nextTick(() => previousFocus.focus({ preventScroll: true }));
        }
      },
    });
  }
</script>

<!-- 两种外壳都挂在 body 下，样式仅作用于快速添加，保留各自的标题插槽和关闭按钮。 -->
<style lang="less">
  .quick-capture-result {
    &.modal-view {
      overflow: hidden;
      border-radius: 20px;
      background: var(--card-background);
    }
    &.b-drawer-panel {
      max-height: min(var(--ui-layout-420, 420px), calc(100% - env(safe-area-inset-top)));
      overflow: hidden;
      background: var(--card-background);
    }
    .modal-header,
    .b-drawer-header {
      background: var(--surface-panel-bg);
      border: 0;
    }
    .b-drawer-close.b_btn {
      background: transparent;
    }
  }

  .quick-capture-shell {
    --capture-gutter: var(--ui-space-28, 28px);
    --capture-head: color-mix(in srgb, var(--primary-color) 5%, var(--surface-panel-bg));
    --capture-accent: var(--workspace-purple-text);

    &.modal-view {
      // 按常用表单高度定位，切换页签时保持鼠标下的目标不动。
      --capture-top: max(var(--ui-space-16, 16px), calc(50vh - var(--ui-layout-300, 300px)));
      align-self: flex-start;
      margin-top: var(--capture-top);
      max-height: calc(100% - var(--capture-top) - var(--ui-space-16, 16px));
      border-radius: 20px;
      background: var(--card-background);
      overflow: hidden;

      .modal-header {
        justify-content: flex-end;
        gap: var(--ui-space-12, 12px);
        min-height: var(--ui-layout-60, 60px);
        box-sizing: border-box;
        padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px) 0 var(--ui-space-92, 92px);
        border: 0;
        background: var(--capture-head);
      }
      .modal-title {
        margin-right: auto;
        font-size: var(--ui-font-22, 22px);
        line-height: 1.4;
        font-weight: 650;
      }
      .modal-content {
        padding: 0;
      }
    }

    &.b-drawer-panel {
      --capture-gutter: var(--ui-space-17, 17px);
      --capture-head: var(--mobile-selected-bg);
      background: var(--card-background);
      overflow: hidden;

      // 只收紧普通新建的留白，系统分享仍使用原有的整档高度。
      &:not(.is-share) {
        max-height: min(var(--capture-limit, var(--ui-layout-680, 680px)), calc(100% - env(safe-area-inset-top)));
      }
      &.is-bookmark {
        --capture-limit: var(--ui-layout-520, 520px);
      }
      &.is-empty-file {
        --capture-limit: var(--ui-layout-600, 600px);
      }
      &.is-todo {
        --capture-limit: var(--ui-layout-600, 600px);
      }

      .b-drawer-header.b-drawer-header--centered {
        grid-template-columns: minmax(var(--ui-layout-44, 44px), 1fr) auto minmax(max-content, 1fr);
        padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px) 0 var(--ui-space-6, 6px);
        background: var(--capture-head);
        border: 0;
      }
      .b-drawer-title {
        font-size: var(--ui-font-17, 17px);
        font-weight: 700;
      }
      .b-drawer-close.b_btn {
        background: transparent;
        color: var(--desc-color);
      }
    }
  }
</style>

<style scoped lang="less">
  .capture-file-notice {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    p {
      margin: 0;
    }
  }
  .capture-file-warning {
    align-self: stretch;
    flex-shrink: 0;
    min-height: var(--ui-layout-48, 48px);
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-9, 9px) var(--ui-space-12, 12px);
    :deep(.mobile-notice-strip__copy) {
      gap: var(--ui-space-2, 2px);
      font-size: var(--ui-font-12, 12px);
    }
    :deep(strong) {
      font-size: var(--ui-font-13, 13px);
    }
  }
  .share-file-report__details {
    max-height: var(--ui-layout-160, 160px);
    overflow: auto;
    margin: var(--ui-space-8, 8px) 0 0;
    padding-left: var(--ui-space-16, 16px);
    li {
      overflow-wrap: anywhere;
    }
    li span + span {
      margin-left: var(--ui-space-8, 8px);
    }
  }
  .file-list__read-error {
    color: var(--danger-color);
    font-size: var(--ui-font-12, 12px);
  }

  .capture-modal {
    display: flex;
    flex-direction: column;
    min-width: 0;
    color: var(--text-color);
    line-height: 1.5;
  }

  .capture-target.b_btn {
    color: var(--capture-accent);
    font-size: var(--ui-font-13, 13px);
    min-height: var(--ui-control-34, 34px);
    padding-inline: var(--ui-space-6, 6px);
    gap: var(--ui-space-4, 4px);
    border-radius: 8px;
  }
  .capture-intro {
    padding: 0 var(--capture-gutter) var(--ui-space-20, 20px) var(--ui-space-92, 92px);
    background: var(--capture-head);
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    line-height: 1.6;
    strong {
      font-weight: 500;
      margin-right: var(--ui-space-8, 8px);
    }
  }

  // 纸张和袋口按图标外框的比例绘制，随密度与端型一起缩放。
  .capture-folder {
    position: absolute;
    top: var(--ui-layout-12, 12px);
    left: var(--capture-gutter);
    width: var(--ui-layout-48, 48px);
    aspect-ratio: 1;
    flex: none;
    transform: rotate(-5deg);
    pointer-events: none;
    &::before {
      content: '';
      position: absolute;
      inset: 20% 9% 9% 4%;
      border-radius: 18%;
      background: linear-gradient(138deg, #8c86fa, #4640bc);
      box-shadow: 0 5px 8px #413d9a30;
      transform: rotate(-5deg);
    }
    &__leaf {
      position: absolute;
      inset: 5% 11% 15% 22%;
      background: linear-gradient(114deg, #fff 28%, #f3f2ff 91%);
      border-radius: 12%;
      transform: rotate(13deg);
      box-shadow:
        0 1px 4px #3a318c45,
        -6px 4px 0 #c5c3ff;
      &::before,
      &::after {
        content: '';
        position: absolute;
      }
      &::before {
        inset: 19% 47% 75% 15%;
        border-radius: 3px;
        background: #8782f1;
        box-shadow:
          0 5px 0 #c5c6ec,
          0 10px 0 #c5c6ec,
          6px 10px 0 #c5c6ec;
      }
      &::after {
        inset: 0 16% 65% 62%;
        background: #ffb263;
        clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
      }
    }
    &__pocket {
      position: absolute;
      inset: 44% 4% 5% 5%;
      display: grid;
      place-items: center;
      color: white;
      border-radius: 5px 5px 9px 9px;
      background: linear-gradient(165deg, #a29aff, #756df9 48%, #544de0);
      box-shadow:
        inset 0 1px 1px #fefeff88,
        inset 0 -2px 2px #4a3ac552;
      transform: skewX(-4deg);
    }
  }

  .capture-tabs.tab-container {
    flex: none;
    padding-inline: var(--capture-gutter);
    background: var(--capture-head);
    box-shadow: inset 0 -1px var(--surface-border-color);

    :deep(.tab) {
      flex: 1 1 0;
      justify-content: center;
      position: relative;
      min-height: var(--ui-control-48, 48px);
      padding: 0;
      border: 0;
      border-radius: 12px 12px 0 0;
      font-size: var(--ui-font-15, 15px);
      outline-offset: -3px;
      // 两侧反圆角随选中态即时出现，底色和阴影也要在同一帧切换。
      transition-property: color;
    }
    :deep(.tab.is-active) {
      font-weight: 700;
      color: var(--text-color);
      background: var(--card-background);
      box-shadow:
        0 -1px var(--surface-border-color),
        0 -4px 12px -5px rgb(31 37 90 / 14%);
      &::before,
      &::after {
        content: '';
        position: absolute;
        bottom: 0;
        width: var(--ui-layout-12, 12px);
        height: var(--ui-layout-12, 12px);
        pointer-events: none;
      }
      &::before {
        right: 100%;
        border-bottom-right-radius: 100%;
        box-shadow: 5px 4px 0 3px var(--card-background);
      }
      &::after {
        left: 100%;
        border-bottom-left-radius: 100%;
        box-shadow: -5px 4px 0 3px var(--card-background);
      }
    }
  }
  .capture-tab-label {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    &.is-bookmark > * {
      color: var(--capture-accent);
    }
    &.is-note > * {
      color: var(--resource-note-color);
    }
    &.is-file > * {
      color: var(--resource-file-color);
    }
    &.is-todo > * {
      color: var(--todo-accent-color);
    }
  }

  .share-file-report {
    padding: var(--ui-space-14, 14px) var(--capture-gutter) 0;
  }
  .capture-workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-24, 24px) var(--capture-gutter) 0;
    &.is-todo {
      padding-inline: 0;
    }
    .quick-todo-form {
      padding-inline: var(--capture-gutter);
    }
  }
  .capture-panel-intro,
  .capture-title-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
  }
  .capture-panel-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
  }
  .capture-formal-note.b_btn {
    min-height: var(--ui-control-32, 32px);
    gap: var(--ui-space-4, 4px);
    padding-inline: var(--ui-space-10, 10px);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }
  .capture-destination {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 400;
  }

  .capture-help {
    margin: 0;
    grid-column: 1 / -1;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
    font-weight: 400;
    overflow-wrap: anywhere;
    color: var(--desc-color);

    &.is-error {
      color: var(--danger-color);
    }
  }
  .capture-assist {
    display: flex;
    gap: var(--ui-space-6, 6px);
    > :first-child {
      flex: none;
      margin-top: var(--ui-space-3, 3px);
    }
  }

  .capture-workspace :deep(.b-input),
  .capture-workspace :deep(.b-textarea) {
    font-weight: 400;
    font-size: var(--ui-font-15, 15px);
    border-radius: 11px;
    &:not(:disabled):not(:focus):not(:hover) {
      background: var(--card-background);
    }
    &[aria-invalid='true'] {
      border-color: var(--danger-color);
    }
  }
  .capture-resource-input :deep(.prefix-icon) {
    color: var(--capture-accent);
  }
  .capture-resource-input :deep(.b-textarea) {
    // BInput 的前缀占位由插槽决定，切换成多行输入时恢复正文缩进。
    padding-left: var(--ui-space-12, 12px) !important;
    resize: vertical;
    line-height: 1.6;
    min-height: var(--ui-layout-100, 100px);
    height: var(--ui-layout-110, 110px);
    padding-block: var(--ui-space-10, 10px);
  }
  .capture-title-field {
    margin-top: var(--ui-space-6, 6px);
    row-gap: var(--ui-space-9, 9px);
  }
  .capture-title-row {
    display: contents;
    > :first-child {
      grid-column: 1;
      min-width: 0;
    }
  }
  .capture-name.b_btn {
    height: var(--ui-control-42, 42px);
    border-radius: 10px;
  }
  .capture-handoff {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: var(--ui-space-4, 4px) var(--ui-space-13, 13px);
    padding: var(--ui-space-16, 16px);
    margin-top: var(--ui-space-12, 12px);
    border: 1px solid var(--surface-border-color);
    border-radius: 13px;
    background: var(--surface-panel-bg);
    font-size: var(--ui-font-14, 14px);

    &__icon {
      grid-row: 1 / 3;
      display: grid;
      place-items: center;
      width: var(--ui-layout-38, 38px);
      height: var(--ui-layout-38, 38px);
      color: var(--capture-accent);
      border: 1px solid var(--surface-border-color);
      border-radius: 11px;
      background: var(--card-background);
      box-shadow: 0 2px 4px rgb(21 23 53 / 4%);
    }
    .capture-help {
      grid-column: 2;
    }
    .b_btn {
      grid-area: 1 / 3 / 3;
      align-self: center;
      min-height: var(--ui-control-36, 36px);
      font-size: var(--ui-font-13, 13px);
      border-radius: 9px;
    }
  }
  .file-capture {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-6, 6px);
  }
  .file-capture__dropzone.b_btn {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-10, 10px);
    min-height: var(--ui-layout-170, 170px);
    height: auto;
    padding: var(--ui-space-14, 14px) var(--ui-space-20, 20px);
    border: 1px dashed var(--capture-accent);
    border-color: color-mix(in srgb, var(--capture-accent) 38%, var(--surface-border-color));
    border-radius: 14px;
    background: color-mix(in srgb, var(--primary-color) 2%, var(--card-background));
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
    white-space: normal;

    &:hover:not(:disabled) {
      border-color: var(--capture-accent);
      background: var(--surface-card-hover-bg);
    }
    strong {
      color: var(--capture-accent);
      font-size: var(--ui-font-15, 15px);
    }
    kbd {
      padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
      border: 1px solid var(--surface-border-color);
      border-radius: 6px;
      background: var(--surface-panel-bg);
      font-family: inherit;
      font-size: var(--ui-font-12, 12px);
      box-shadow: 0 1px 0 var(--surface-border-color);
    }
  }
  .file-capture__art {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--ui-layout-46, 46px);
    height: var(--ui-layout-38, 38px);
    flex: none;
    isolation: isolate;
    color: var(--capture-accent);
    &::before,
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      border-radius: 9px;
      border: 1px solid var(--surface-border-color);
      background: var(--card-background);
      box-shadow: 0 2px 5px rgb(31 37 90 / 10%);
    }
    &::before {
      transform: translate(-10%, -5%) rotate(-13deg);
      background: var(--surface-card-hover-bg);
    }
  }
  .file-capture__label {
    display: grid;
    gap: var(--ui-space-3, 3px);
  }
  .has-files .file-capture__dropzone.b_btn {
    flex-direction: row;
    min-height: var(--ui-layout-68, 68px);
    gap: var(--ui-space-16, 16px);
    padding-block: var(--ui-space-10, 10px);
    .file-capture__art {
      transform: scale(0.85);
    }
    .file-capture__label {
      flex: 1;
      gap: 0;
      text-align: left;
    }
  }
  .file-upload-status {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }
  .file-selection__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-14, 14px);
    span {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      margin-left: var(--ui-space-8, 8px);
    }
    .b_btn {
      color: var(--desc-color);
      min-height: var(--ui-control-34, 34px);
    }
  }
  .file-list {
    max-height: var(--ui-layout-194, 194px);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .file-list__item {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    padding-block: var(--ui-space-4, 4px);
    border-top: 1px solid var(--surface-divider-color);
    min-height: var(--ui-layout-48, 48px);
    box-sizing: border-box;
  }
  .file-list__icon {
    color: var(--resource-file-color);
  }
  .file-list__content {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
  }
  .file-list__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--ui-font-14, 14px);
  }
  .file-list__meta {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .file-list__source {
    padding: var(--ui-space-1, 1px) var(--ui-space-5, 5px);
    border-radius: 6px;
    background: var(--capture-head);
    color: var(--capture-accent);
  }
  .file-list__read-error {
    grid-column: 1 / -1;
  }
  .file-list__remove.b_btn {
    color: var(--desc-color);
    height: var(--ui-control-34, 34px);
    width: var(--ui-control-34, 34px);
    &:hover {
      color: var(--danger-color);
    }
  }
  .capture-success {
    display: grid;
    gap: var(--ui-space-20, 20px);
    min-width: 0;
    padding-top: var(--ui-space-10, 10px);
  }
  .capture-success__message {
    display: grid;
    justify-items: center;
    text-align: center;
    gap: var(--ui-space-8, 8px);
  }
  .capture-success__message strong {
    font-size: var(--ui-font-18, 18px);
  }
  .capture-saved-title {
    color: var(--desc-color);
    overflow-wrap: anywhere;
  }
  .capture-success__icon {
    display: grid;
    place-items: center;
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    border-radius: 50%;
    color: var(--workspace-note-text);
    background: var(--hover-background);
  }
  .capture-receipt {
    display: grid;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    background: var(--surface-panel-bg);
    border-radius: 12px;
    font-size: var(--ui-font-14, 14px);
  }
  .capture-receipt > div {
    display: flex;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
  }
  .capture-receipt span {
    color: var(--desc-color);
  }
  .capture-success__actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
    padding-top: var(--ui-space-12, 12px);
    border-top: 1px solid var(--surface-border-color);
    .b_btn {
      min-height: var(--ui-control-36, 36px);
      border-radius: 9px;
      font-size: var(--ui-font-13, 13px);
    }
  }
  .capture-success__continue {
    order: -1;
    margin-right: auto;
  }
  .capture-success__link.b_btn {
    color: var(--workspace-purple-text);
    background: transparent;
  }
  .capture-workspace :deep(.quick-todo-form__actions),
  .capture-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    margin: var(--ui-space-14, 14px) calc(-1 * var(--capture-gutter)) 0;
    padding: var(--ui-space-16, 16px) var(--capture-gutter) var(--ui-space-18, 18px);
    border-top: 1px solid var(--surface-border-color);
    background: var(--card-background);
  }
  .capture-actions {
    flex-wrap: wrap;
  }
  .capture-retry-hint {
    flex-basis: 100%;
  }
  .capture-actions .primary_btn,
  .capture-workspace :deep(.quick-todo-form__actions .primary_btn) {
    min-width: var(--ui-layout-116, 116px);
    border-radius: 10px;
    font-size: var(--ui-font-14, 14px);
  }

  @media (max-width: 767px) {
    .capture-modal {
      height: 100%;
      overflow-x: hidden;
      overflow-y: auto;
      box-sizing: border-box;
      overscroll-behavior-y: contain;
      -webkit-overflow-scrolling: touch;
    }
    .capture-success {
      padding: var(--ui-space-22, 22px) var(--ui-space-16, 16px)
        calc(var(--ui-space-16, 16px) + env(safe-area-inset-bottom));
    }
    .capture-success__actions .b_btn,
    .capture-actions .b-checkbox {
      min-height: var(--ui-control-44, 44px);
      box-sizing: border-box;
    }
    .capture-target.b_btn {
      min-height: var(--ui-control-44, 44px);
      padding-inline: 0;
      gap: var(--ui-space-2, 2px);
    }
    .capture-intro {
      display: flex;
      align-items: center;
      gap: var(--ui-space-12, 12px);
      padding: var(--ui-space-4, 4px) var(--capture-gutter) var(--ui-space-14, 14px);
      font-size: var(--ui-font-12, 12px);
      strong {
        display: block;
        font-size: var(--ui-font-13, 13px);
        color: var(--text-color);
        font-weight: 700;
      }
    }
    .capture-folder {
      position: relative;
      inset: auto;
      width: var(--ui-layout-42, 42px);
    }
    .capture-tabs.tab-container {
      gap: var(--ui-space-2, 2px);
      padding-inline: var(--ui-space-12, 12px);
      :deep(.tab) {
        min-height: var(--ui-control-44, 44px);
        font-size: var(--ui-font-14, 14px);
        flex-basis: auto;
      }
    }
    .capture-tab-label {
      gap: var(--ui-space-4, 4px);
    }
    .capture-panel-intro,
    .capture-title-field,
    .capture-handoff strong {
      font-weight: 700;
    }
    .capture-workspace {
      padding-block: var(--ui-space-18, 18px) calc(var(--ui-space-88, 88px) + env(safe-area-inset-bottom));
      &.has-retry {
        padding-bottom: calc(var(--ui-space-180, 180px) + env(safe-area-inset-bottom));
      }
    }
    .capture-destination {
      font-size: var(--ui-font-12, 12px);
    }
    .capture-workspace :deep(.b-input),
    .capture-workspace :deep(.b-textarea) {
      font-size: var(--ui-font-16, 16px);
    }
    .capture-resource-input :deep(.b-textarea) {
      height: var(--ui-layout-122, 122px);
    }
    .capture-title-field {
      margin-top: 0;
      row-gap: var(--ui-space-6, 6px);
    }
    .capture-title-row > :first-child {
      grid-column: 1 / -1;
    }
    .capture-name.b_btn {
      grid-area: 1 / 2;
      font-size: var(--ui-font-13, 13px);
      height: var(--ui-control-34, 34px);
      padding-inline: var(--ui-space-10, 10px);
    }
    .capture-handoff {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px) var(--ui-space-13, 13px);
      font-size: var(--ui-font-13, 13px);
      gap: var(--ui-space-3, 3px) var(--ui-space-6, 6px);
      &__icon {
        display: none;
      }
      .capture-help {
        grid-column: 1 / -1;
      }
      .b_btn {
        grid-area: 1 / 2;
        color: var(--capture-accent);
        background: transparent;
        border: 0;
        padding: 0;
        box-shadow: none;
        min-height: var(--ui-control-40, 40px);
      }
    }
    .file-capture__dropzone.b_btn {
      min-height: var(--ui-layout-140, 140px);
      background: var(--surface-panel-bg);
      border-color: var(--batch-toggle-accent);
    }
    .has-files .file-capture__dropzone.b_btn {
      min-height: var(--ui-layout-58, 58px);
      .file-capture__label {
        flex: none;
      }
    }
    .file-list__content {
      grid-template-columns: minmax(0, 1fr);
    }
    .file-list__remove.b_btn,
    .file-selection__header .b_btn {
      min-height: var(--ui-control-44, 44px);
      min-width: var(--ui-control-44, 44px);
    }
    .capture-workspace :deep(.quick-todo-form__actions),
    .capture-actions.is-sticky {
      position: absolute;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 2;
      margin: 0;
      padding-block: var(--ui-space-12, 12px) calc(var(--ui-space-16, 16px) + env(safe-area-inset-bottom));
    }
    .capture-actions .b_btn,
    .capture-workspace :deep(.quick-todo-form__actions .b_btn) {
      min-height: var(--ui-control-44, 44px);
      padding-inline: var(--ui-space-14, 14px);
    }
  }
  @media (max-width: 767px) and (max-height: 819px) {
    .capture-resource-input :deep(.b-textarea) {
      height: var(--ui-layout-108, 108px);
      line-height: 1.4;
      padding-block: var(--ui-space-8, 8px);
    }
  }
  @media (max-width: 360px) {
    .capture-tab-label {
      font-size: var(--ui-font-13, 13px);
    }
    .is-english .capture-tab-label > * {
      display: none;
    }
    .capture-panel-intro {
      grid-template-columns: max-content minmax(0, 1fr);
    }
    .is-english .capture-panel-actions {
      gap: var(--ui-space-6, 6px);
      .capture-destination {
        font-size: var(--ui-font-11, 11px);
      }
    }
    .file-capture:not(.has-files) .file-capture__dropzone.b_btn {
      min-height: var(--ui-layout-110, 110px);
    }
  }
  @media (max-width: 420px) {
    .is-english .capture-handoff {
      grid-template-columns: minmax(0, 1fr);
      .b_btn {
        grid-area: auto;
        justify-self: start;
      }
    }
  }
</style>
