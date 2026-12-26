<template>
  <Teleport to="body" :disabled="embedded">
    <div
      v-if="visible"
      ref="previewRootRef"
      class="fullscreen-preview"
      data-reuse-resource-type="file"
      :data-reuse-resource-id="
        !loading && !error && (!previewAccess || previewAccess.kind === 'owner') ? fileInfo?.id : undefined
      "
      :class="{ 'html-fullscreen-mode': isHtmlFullscreen, 'is-embedded': embedded }"
    >
      <div v-if="!embedded" class="preview-header">
        <div class="preview-title">
          <span class="file-type-badge">{{ previewType === 'csv' ? 'CSV' : getFileTypeName(currentCategory) }}</span>
          <span class="file-name" :title="fileInfo.fileName">{{ fileInfo.fileName }}</span>
          <ResourceBacklinks
            v-if="fileInfo?.id && (!previewAccess || previewAccess.kind === 'owner') && !isHtmlFullscreen"
            class="file-preview-backlinks"
            target-type="file"
            :target-id="String(fileInfo.id)"
            placement="header"
            compact
          />
        </div>
        <div class="preview-actions">
          <BTooltip
            v-if="canFind && !loading && !error"
            :title="t('cloudSpace.previewPanel.findInFile')"
            :shortcut="getGlobalShortcutLabel('globalSearch')"
          >
            <BButton
              size="small"
              class="action-btn"
              :aria-label="t('cloudSpace.previewPanel.findInFile')"
              :aria-expanded="previewFind?.findVisible ?? false"
              @click="previewFind?.openFind()"
            >
              <SvgIcon :src="icon.navigation.search" size="17" />
            </BButton>
          </BTooltip>
          <BTooltip
            v-if="previewType === 'html' && !loading && !error"
            :title="t('cloudSpace.previewPanel.enterFullscreen')"
          >
            <BButton
              size="small"
              class="action-btn header-fullscreen-btn"
              :aria-label="t('cloudSpace.previewPanel.enterFullscreen')"
              @click="enterHtmlFullscreen"
            >
              <SvgIcon :src="icon.ai.maximize" size="17" />
            </BButton>
          </BTooltip>
          <BTooltip :title="t(textEditing ? 'cloudSpace.textEdit.back' : 'cloudSpace.previewPanel.close')">
            <BButton
              size="small"
              class="action-btn header-close-btn"
              :aria-label="t(textEditing ? 'cloudSpace.textEdit.back' : 'cloudSpace.previewPanel.close')"
              @click="handleClose"
            >
              <SvgIcon :src="icon.common.close" size="17" />
            </BButton>
          </BTooltip>
        </div>
      </div>
      <div v-if="isHtmlFullscreen" class="fullscreen-exit-bar">
        <BTooltip :title="t('cloudSpace.previewPanel.exitFullscreen')">
          <BButton
            size="small"
            class="exit-fullscreen-btn"
            :aria-label="t('cloudSpace.previewPanel.exitFullscreen')"
            @click="exitHtmlFullscreen"
          >
            <SvgIcon :src="icon.ai.restoreWindow" size="17" />
            <span>{{ t('cloudSpace.previewPanel.exitFullscreen') }}</span>
          </BButton>
        </BTooltip>
      </div>
      <div class="preview-content" :class="{ 'worksheet-preview-content': isExcelPreview }" @click.stop>
        <!-- 表格按单元格查找，由 ExcelPreview 自带；文本和 Word 直接在正文里找。 -->
        <PreviewFindBar
          v-if="canFind && !isExcelPreview"
          ref="textFindRef"
          :key="previewAttempt"
          :search="searchText"
          :detail="textTruncated ? t('cloudSpace.previewPanel.findTruncated') : undefined"
          :content="findContent"
          @change="showTextMatch"
        />
        <!-- 加载状态 -->
        <div v-if="loading" class="preview-loading">
          <BLoading
            inline
            loading
            :title="
              t(imageSourceState?.strategy === 'image_display' ? 'imagePreview.generatingDisplay' : 'cloudSpace.previewPanel.loading')
            "
          />
        </div>

        <!-- 错误状态 -->
        <div v-else-if="error" class="preview-error">
          <SvgIcon :src="icon.cloudSpace.preview.unknown" size="64" class="error-icon" />
          <h3>{{ t('cloudSpace.previewPanel.loadFailed') }}</h3>
          <p>{{ errorMessage }}</p>
          <BButton v-if="canRetryPreview" type="primary" @click="retry" class="retry-btn">
            <SvgIcon :src="icon.cloudSpace.preview.retry" size="16" />
            {{ t('cloudSpace.previewPanel.retry') }}
          </BButton>
        </div>

        <!-- 文件预览内容 -->
        <!-- 失败时保留容器尺寸，Office 重试初始化需要测量实际宽高。 -->
        <div
          :style="{ opacity: loading ? '0' : '1', visibility: error ? 'hidden' : 'visible' }"
          class="preview-main flex-center"
        >
          <!-- 1. PDF预览 -->
          <PdfPreview
            ref="pdfPreviewRef"
            v-if="(previewType === 'pdf' || previewType === 'converted-pdf') && effectiveFileUrl"
            :key="previewAttempt"
            :src="effectiveFileUrl"
            :file-name="fileInfo.fileName"
            :initial-page="pdfStartPage || undefined"
            :excerpt="ownedPreview ? pdfExcerpt : undefined"
            :explain-file-id="ownedPreview ? fileInfo.id : undefined"
            @excerpt-docked="excerptDocked = $event"
            class="preview-pdf-viewer"
            @rendered="onRendered"
            @error="onPdfError"
          />

          <!-- 1.25 压缩包只展示目录，不在服务器或浏览器解压内容 -->
          <ArchivePreview
            v-else-if="previewType === 'archive' && derivedReady"
            :file-id="String(fileInfo.id)"
            :preview-ticket="sharePreviewTicket"
            :community-chat-public-id="chatFileAccess?.publicId"
            :community-chat-peer-id="chatFileAccess?.peerId"
            @error="onDerivedPreviewError"
          />

          <!-- 1.5 HTML 交互预览：必须与轻笺页面隔离，禁止直接 v-html 注入 -->
          <iframe
            v-else-if="previewType === 'html' && htmlDocument"
            ref="htmlPreviewFrame"
            :key="previewAttempt"
            :srcdoc="htmlDocument"
            :title="fileInfo.fileName"
            :sandbox="previewAccess?.kind === 'community_post_html' ? 'allow-scripts' : HTML_PREVIEW_SANDBOX"
            :referrerpolicy="HTML_PREVIEW_REFERRER_POLICY"
            class="html-preview-iframe"
            allow="fullscreen"
            @load="onHtmlLoad"
            @error="onHtmlError"
          />

          <!-- 2. 视频预览 -->
          <VideoPreview
            v-else-if="previewType === 'video' && effectiveFileUrl"
            :key="String(fileInfo.id)"
            :video-url="effectiveFileUrl"
            :mime-type="mediaMimeType"
            :format-label="mediaFormatLabel"
            class="preview-video"
            @loaded="onRendered"
            @error="onMediaError"
          />

          <!-- 2.5 音频预览 -->
          <div v-else-if="previewType === 'audio' && effectiveFileUrl" class="preview-audio-container">
            <div class="preview-audio-card">
              <div class="preview-audio-summary">
                <div class="preview-audio-artwork">
                  <SvgIcon :src="getFileIcon(fileInfo)" size="42" aria-hidden="true" />
                </div>
                <div class="preview-audio-meta">
                  <span class="preview-audio-name" :title="fileInfo.fileName">{{ fileInfo.fileName }}</span>
                  <span class="preview-audio-format">{{ mediaFormatLabel || t('cloudSpace.audio') }}</span>
                </div>
              </div>
              <audio
                :key="String(fileInfo.id)"
                class="preview-audio"
                controls
                preload="metadata"
                @loadedmetadata="onRendered"
                @error="onMediaError"
              >
                <source :src="effectiveFileUrl" :type="mediaMimeType || undefined" />
              </audio>
            </div>
          </div>

          <!-- 3. 图片预览 -->
          <div
            v-else-if="previewType === 'image' && effectiveFileUrl"
            ref="imageViewportRef"
            v-auto-scrollbar
            class="preview-image-container"
            :class="{
              'is-scrollable': isImageScrollable,
              'is-dragging': isDragging,
            }"
            @mousedown="startDrag"
            @mousemove="drag"
            @mouseup="stopDrag"
            @mouseleave="stopDrag"
            @touchstart="startTouch"
            @touchmove="moveTouch"
            @touchend="endTouch"
            @touchcancel="endTouch"
          >
            <div class="preview-image-stage" :style="imageStageStyle">
              <img
                :src="effectiveFileUrl"
                :alt="fileInfo.fileName"
                class="preview-image"
                :style="imageStyle"
                draggable="false"
                @load="onImageLoad"
                @error="onError"
                @dblclick="handleImageDblClick"
              />
            </div>
          </div>

          <!-- 4. Word文档预览 -->
          <div
            v-else-if="previewType === 'word' && effectiveFileUrl"
            ref="officeContainerRef"
            class="office-preview-container"
            tabindex="-1"
            @click.capture="handleOfficeLink"
          >
            <VueOfficeDocx
              :key="previewAttempt"
              :src="effectiveFileUrl"
              @rendered="onRendered"
              @error="onOfficeError"
              class="office-preview"
            />
          </div>

          <!-- 5. 表格预览 -->
          <div v-else-if="previewType === 'csv' && effectiveFileUrl" class="office-preview-container">
            <CsvPreview
              :key="previewAttempt"
              :src="effectiveFileUrl"
              class="office-preview"
              @rendered="onRendered"
              @error="onCsvError"
            />
          </div>
          <div
            v-else-if="isExcelPreview && effectiveFileUrl"
            class="office-preview-container"
          >
            <ExcelPreview
              ref="excelPreviewRef"
              :key="previewAttempt"
              :src="effectiveFileUrl"
              @rendered="onRendered"
              @error="onOfficeError"
              class="office-preview"
            />
          </div>

          <!-- 6. PPT预览 -->
          <div v-else-if="previewType === 'ppt' && effectiveFileUrl" class="office-preview-container">
            <VueOfficePptx
              :key="previewAttempt"
              :src="effectiveFileUrl"
              @rendered="onRendered"
              @error="onOfficeError"
              class="office-preview"
            />
          </div>

          <!-- 7. 文本文件预览 -->
          <div v-else-if="previewType === 'text'" ref="textWorkspace" class="text-preview-container">
            <CloudTextFileEditor
              v-if="textEditing"
              ref="textEditorRef"
              :id="String(fileInfo?.id)"
              :folders="textEditFolders || []"
              @close="exitTextEditing"
              @saved="handleTextEditSaved"
            />
            <div v-show="!textEditing" class="text-toolbar">
              <div class="text-toolbar-actions">
                <BTooltip :title="t('cloudSpace.previewPanel.autoWrap')">
                  <BButton
                    size="small"
                    @click="toggleWrap"
                    :type="wrapText ? 'primary' : undefined"
                    class="toolbar-btn"
                  >
                    <SvgIcon :src="icon.cloudSpace.preview.alignLeft" size="15" />
                  </BButton>
                </BTooltip>
                <BTooltip :title="t('cloudSpace.previewPanel.copyText')">
                  <BButton size="small" @click="copyText" class="toolbar-btn">
                    <SvgIcon :src="icon.cloudSpace.preview.copy" size="15" />
                  </BButton>
                </BTooltip>
                <span class="text-info">{{
                  t('cloudSpace.previewPanel.charCount', { count: textContent.length })
                }}</span>
              </div>
            </div>
            <template v-if="isMarkdownFile">
              <div
                ref="markdownContainerRef"
                v-show="!textEditing"
                v-html="markdownContent"
                class="markdown-container"
                tabindex="-1"
                @click="handleMarkdownLink"
                v-mermaid
              ></div>
            </template>
            <pre
              v-else
              v-show="!textEditing"
              :class="{ 'text-wrap': wrapText, 'text-no-wrap': !wrapText }"
              ref="plainTextRef"
              class="preview-text"
              tabindex="-1"
              @scroll="onTextScroll"
            >{{ textContent }}</pre>
            <small v-if="textTruncated && !textEditing" class="text-truncated">{{ t('cloudSpace.previewPanel.contentTruncated') }}</small>
            <ContentSelectionMenu
              v-if="ownedPreview && visible && !textEditing && !loading && !error && textContent"
              :key="previewAttempt"
              ref="textMenuRef"
              :workspace="textWorkspace"
              :viewport="isMarkdownFile ? markdownContainerRef : plainTextRef"
              :content="isMarkdownFile ? markdownContainerRef : plainTextRef"
              :excerpt="pdfExcerpt"
              :source="fileInfo.id ? { type: 'file', id: fileInfo.id } : undefined"
              @excerpt-docked="excerptDocked = $event"
            />
          </div>

          <!-- 8. 不支持预览的文件类型 -->
          <div v-else-if="unsupportedTypes.includes(previewType)" class="unsupported-preview">
            <div class="unsupported-icon">
              <SvgIcon :src="icon.cloudSpace.preview.unknown" size="72" />
            </div>
            <h3>{{ unsupportedTitle }}</h3>
            <p>{{ unsupportedDescription }}</p>
          </div>
        </div>

        <!-- 预览控制栏：悬浮在内容区内，避免额外占用预览高度 -->
        <!-- 手机上 PDF 底部摘录条出现时先让开，选区消失后恢复。 -->
        <div
          v-if="
            !loading && !isHtmlFullscreen && !excerptDocked && !textEditing && (showNext || sourceDownloadUrl || canEditText)
          "
          class="preview-controls"
        >
          <!-- 嵌入页面局部时没有标题栏，查找入口放在这里。 -->
          <div v-if="embedded && canFind" class="preview-control-group">
            <BTooltip
              :title="t('cloudSpace.previewPanel.findInFile')"
              :shortcut="getGlobalShortcutLabel('globalSearch')"
            >
              <BButton
                size="small"
                :aria-label="t('cloudSpace.previewPanel.findInFile')"
                :aria-expanded="previewFind?.findVisible ?? false"
                class="action-btn"
                @click="previewFind?.openFind()"
              >
                <SvgIcon :src="icon.navigation.search" size="17" />
              </BButton>
            </BTooltip>
          </div>
          <div v-if="showNext" class="preview-control-group">
            <BTooltip :title="t('cloudSpace.previewPanel.previous')">
              <BButton size="small" :aria-label="t('cloudSpace.previewPanel.previous')" @click="handlePrev" class="action-btn">
                <SvgIcon :src="icon.arrow_left" size="17" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('cloudSpace.previewPanel.next')">
              <BButton size="small" :aria-label="t('cloudSpace.previewPanel.next')" @click="handleNext" class="action-btn">
                <SvgIcon :src="icon.arrow_left" size="17" class="next-icon" />
              </BButton>
            </BTooltip>
          </div>
          <span v-if="showNext && (sourceDownloadUrl || canEditText)" class="control-divider"></span>
          <div v-if="sourceDownloadUrl || canEditText" class="preview-control-group">
            <BTooltip v-if="sourceDownloadUrl" :title="t('cloudSpace.previewPanel.download')">
              <BButton size="small" :aria-label="t('cloudSpace.previewPanel.download')" @click="downloadFile" class="action-btn">
                <SvgIcon :src="icon.cloudSpace.download" size="17" />
              </BButton>
            </BTooltip>
            <BButton
              v-if="canEditText"
              data-text-edit-action
              size="small"
              class="action-btn text-edit-btn"
              @click="textEditing = true"
            >
              <SvgIcon :src="icon.table_edit" size="17" density-aware aria-hidden="true" />
              {{ t('cloudSpace.textEdit.edit') }}
            </BButton>
          </div>
          <span v-if="previewType === 'image' && (showNext || sourceDownloadUrl)" class="control-divider"></span>
          <div v-if="previewType === 'image'" class="preview-control-group image-control-group">
            <BTooltip :title="t('cloudSpace.previewPanel.zoomOut')">
              <BButton size="small" @click="zoomOut()" :disabled="scale <= 0.1" class="action-btn">
                <SvgIcon :src="icon.cloudSpace.preview.zoomOut" size="17" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('cloudSpace.previewPanel.resetZoom')">
              <BButton size="small" @click="resetZoom" class="action-btn zoom-value-btn">
                {{ zoomPercent }}
              </BButton>
            </BTooltip>
            <BTooltip :title="t('cloudSpace.previewPanel.zoomIn')">
              <BButton size="small" @click="zoomIn()" :disabled="scale >= 5" class="action-btn">
                <SvgIcon :src="icon.cloudSpace.preview.zoomIn" size="17" />
              </BButton>
            </BTooltip>
            <BTooltip :title="t('cloudSpace.previewPanel.rotate')">
              <BButton size="small" @click="rotateImage" class="action-btn">
                <SvgIcon :src="icon.cloudSpace.preview.rotate" size="17" />
              </BButton>
            </BTooltip>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
  import { useForegroundLoading } from '@/composables/useForegroundLoading';
  import { useUserStore } from '@/store';
  import { openContentLinkInNewWindow } from '@/utils/contentLinks';
  import { personalDeskOwner, recordDeskVisit } from '@/utils/deskHistory';
  import { captureResourceOpen } from '@/utils/resourceReuseRuntime';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
  import type { CSSProperties } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { imagePreviewMessageKey } from '@/utils/imagePreviewMessage';
  import { isImagePreviewCandidate } from '@lightnote/shared/file-category';
  import VideoPreview from '@/components/base/VideoPreview.vue';
  import ContentSelectionMenu from '@/components/ContentSelectionMenu.vue';
  import PdfPreview from '@/components/cloudSpace/PdfPreview.vue';
  import { takeRememberedPdfPage } from '@/utils/pdfExcerptHandoff';
  import type { PdfExcerptHandler } from '@/utils/pdfExcerpt';
  import ArchivePreview from '@/components/cloudSpace/ArchivePreview.vue';
  import PreviewFindBar, { type PreviewFindExpose } from '@/components/cloudSpace/PreviewFindBar.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { getFileIcon } from '@/utils/fileIcon';
  import { recordOperation } from '@/api/commonApi.ts';
  import { announceNativeDownloadStart } from '@/composables/useAndroidDownloadProgress';
  import { getCommunityChatFileDownload, getCommunityChatImageDownload } from '@/api/communityChatApi';
  import { getFileShareDownload, requestAndroidDownload } from '@/http/common.ts';
  import {
    prepareCommunityChatFilePreview,
    prepareOwnedFilePreview,
    prepareSharedFilePreview,
    renderOwnedTemporaryImagePreview,
    resolveCommunityChatFilePreview,
    resolveOwnedFilePreview,
    resolveSharedFilePreview,
    type FilePreviewState,
  } from '@/api/filePreviewApi.ts';
  import { acquireTopLayerEscapeLock } from '@/utils/topLayerEscape';
  import { getGlobalShortcutLabel, matchesGlobalShortcut } from '@/config/keyboardShortcuts';
  import ResourceBacklinks from '@/components/noteLibrary/detail/ResourceBacklinks.vue';
  import {
    CLOUD_FILE_CATEGORY_LABEL_KEY,
    getCloudFileCategory,
    getCloudMediaMimeType,
    getCloudMediaPlaybackSupport,
    getCloudPreviewType,
    isLegacyOfficeFile,
  } from '@/constants/cloudFileCategory.ts';
  import { HTML_PREVIEW_REFERRER_POLICY, HTML_PREVIEW_SANDBOX, buildHtmlPreviewDocument } from '@/utils/htmlPreview.ts';
  import {
    registerMobileOverlayHistory,
    releaseMobileOverlayHistory,
    requestMobileOverlayHistoryClose,
    type MobileOverlayHistoryHandle,
  } from '@/utils/mobileOverlayHistory';
  import { readTextPreviewSource } from '@/utils/textPreviewSource';
  import { createTextHighlighter, findTextRanges, revealTextRange } from '@/utils/previewTextSearch';
  import { CLOUD_TEXT_EDIT_MAX_BYTES } from '@lightnote/shared/cloud-upload';
  import type { CloudTextEditResult } from '@/api/cloudTextEditApi';
  import type { CloudFolderNode } from '@/types/cloudFolder';
  import { configureMarkdownRenderer } from '@/utils/markdownRenderer';
  import { getFilePreviewPollDelay, hasFilePreviewPollingTimedOut } from '@/utils/filePreviewPolling';
  import { resolveImageViewportLayout } from '@/utils/imageViewport';

  const VueOfficeDocx = defineAsyncComponent(() => import('@vue-office/docx/lib/v3/vue-office-docx.mjs'));
  const ExcelPreview = defineAsyncComponent(() => import('@/components/cloudSpace/ExcelPreview.vue'));
  const excelPreviewRef = ref<InstanceType<typeof ExcelPreview>>();
  const CsvPreview = defineAsyncComponent(() => import('@/components/cloudSpace/CsvPreview.vue'));
  const CloudTextFileEditor = defineAsyncComponent(() => import('@/components/cloudSpace/CloudTextFileEditor.vue'));
  const VueOfficePptx = defineAsyncComponent(() => import('@vue-office/pptx/lib/v3/vue-office-pptx.mjs'));

  const props = defineProps<{
    visible: boolean;
    showNext?: boolean;
    fileInfo?: {
      id: string;
      fileName: string;
      fileType: string;
      fileUrl?: string;
      category?: string;
      size?: number;
    };
    textEditScope?: string;
    textEditFolders?: CloudFolderNode[];
    previewAccess?:
      | { kind: 'share'; token: string; accessCode?: string }
      | { kind: 'owner' }
      | { kind: 'community_post_html'; load: (signal: AbortSignal) => Promise<string> }
      | { kind: 'community_chat_file'; publicId: string; peerId?: string }
      | { kind: 'community_chat_image'; publicId: string };
    /**
     * 嵌入在页面局部（如笔记参考栏）：不全屏、不锁页面滚动、不占用移动返回栈，
     * Esc 与左右键交给宿主页面；标题与关闭由宿主自行提供。
     */
    embedded?: boolean;
    /** PDF 打开后先跳到这一页；不传时沿用摘录时记下的页码。 */
    initialPage?: number;
    /** PDF 选中文字后除复制外还能做什么，由宿主决定；只对自己的文件生效。 */
    pdfExcerpt?: PdfExcerptHandler;
  }>();

  const emit = defineEmits<{
    'update:visible': [value: boolean];
    close: [];
    prev: [];
    next: [];
    'text-edit-saved': [result: CloudTextEditResult];
    'source-expired': [];
  }>();

  const showNext = computed(() => !!props.showNext);
  const chatFileAccess = computed(() => props.previewAccess?.kind === 'community_chat_file' ? props.previewAccess : null);
  const { t } = useI18n();

  // 内部状态
  const loading = ref(false);
  useForegroundLoading(() => props.visible && loading.value);
  const previewAttempt = ref(0);
  const pdfStartPage = ref(0);
  const ownedPreview = computed(() => !props.previewAccess || props.previewAccess.kind === 'owner');
  const textWorkspace = ref<HTMLElement | null>(null);
  const plainTextRef = ref<HTMLElement | null>(null);
  const textMenuRef = ref<InstanceType<typeof ContentSelectionMenu> | null>(null);
  const textTruncated = ref(false);
  const excerptDocked = ref(false);
  const pdfPreviewRef = ref<{ closeExplanation: () => boolean } | null>(null);
  const error = ref(false);
  const errorMessage = ref('');
  const previewFailureCode = ref('');
  const canRetryPreview = computed(
    () =>
      ![
        'IMAGE_SOURCE_MISSING',
        'IMAGE_SOURCE_UNSUPPORTED',
        'IMAGE_DECODE_FAILED',
        'IMAGE_SOURCE_INVALID',
        'IMAGE_SOURCE_SIZE_LIMIT',
        'IMAGE_RESOURCE_LIMIT',
        'IMAGE_OUTPUT_SIZE_LIMIT',
        'FILE_CONTENT_INVALID',
        'FILE_SIZE_INVALID',
        'ARCHIVE_PASSWORD_REQUIRED',
        'ARCHIVE_MULTIPART_OR_DAMAGED',
      ].includes(previewFailureCode.value),
  );
  const rotate = ref(0);
  const scale = ref(1);
  const isDragging = ref(false);
  const dragStart = ref({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });
  const MIN_IMAGE_SCALE = 0.1;
  const MAX_IMAGE_SCALE = 5;
  const MAX_TEXT_PREVIEW_CHARS = 1_000_000;
  let touchGesture: 'pinch' | null = null;
  let pinchStartDistance = 0;
  let pinchStartScale = 1;
  let pinchAnchor: ImageViewportAnchor | null = null;
  const textContent = ref('');
  const wrapText = ref(true);
  const htmlDocument = ref<string>('');
  const htmlPreviewFrame = ref<HTMLIFrameElement | null>(null);
  let htmlLoadTimer: ReturnType<typeof setTimeout> | null = null;

  function clearHtmlLoadTimer() {
    if (htmlLoadTimer !== null) clearTimeout(htmlLoadTimer);
    htmlLoadTimer = null;
  }

  function onHtmlLoad(event: Event) {
    if (event.target !== htmlPreviewFrame.value) return;
    clearHtmlLoadTimer();
    onLoad();
  }

  function onHtmlError() {
    clearHtmlLoadTimer();
    onError();
  }
  const previewRootRef = ref<HTMLElement | null>(null);
  const imageViewportRef = ref<HTMLElement | null>(null);
  const imageNaturalSize = ref({ width: 0, height: 0 });
  const imageViewportSize = ref({ width: 0, height: 0 });
  const imageViewportPadding = ref({ x: 24, top: 24, bottom: 86 });
  const isHtmlFullscreen = ref(false);
  let previewHistoryHandle: MobileOverlayHistoryHandle | null = null;
  const markdownContainerRef = ref<HTMLElement | null>(null);
  const officeContainerRef = ref<HTMLElement | null>(null);
  const markdownContent = ref('');
  let activePreviewFileId = '';
  let textAbortController: AbortController | null = null;
  let htmlAbortController: AbortController | null = null;
  let temporaryImageRequest: AbortController | null = null;
  let temporaryImageUrl = '';
  const derivedPreviewUrl = ref('');
  const derivedReady = ref(false);
  const sharePreviewTicket = ref('');
  const sharedSourceFileUrl = ref('');
  let previewPollTimer: ReturnType<typeof setTimeout> | null = null;
  let releasePreviewPollWait: (() => void) | null = null;

  let officeStyleLoaded = false;
  let markdownLibLoaded = false;
  let markdownParser: ((markdown: string) => string) | null = null;
  let markdownSanitizer: ((html: string) => string) | null = null;
  let previousBodyOverflow = '';
  let releaseEscapeLock: (() => void) | null = null;
  let imageResizeObserver: ResizeObserver | null = null;

  interface ImageViewportAnchor {
    ratioX: number;
    ratioY: number;
    offsetX: number;
    offsetY: number;
  }

  const currentCategory = computed(() => getCloudFileCategory(props.fileInfo));
  const imageSourceState = ref<FilePreviewState | null>(null);
  const isImageCandidate = computed(() => isImagePreviewCandidate(props.fileInfo));
  const previewType = computed(() =>
    isImageCandidate.value ? imageSourceState.value?.previewType || 'unsupported' : getCloudPreviewType(props.fileInfo),
  );
  const isExcelPreview = computed(() => previewType.value === 'excel' || previewType.value === 'converted-xlsx');
  const isConvertedOfficePreview = computed(
    () => previewType.value === 'converted-pdf' || previewType.value === 'converted-xlsx',
  );
  const textEditing = ref(false);
  const textEditorRef = ref<{ requestClose: () => void }>();
  const canFind = computed(
    () => isExcelPreview.value || (['text', 'word'].includes(previewType.value) && !textEditing.value),
  );
  const textFindRef = ref<PreviewFindExpose>();
  const previewFind = computed(() => (isExcelPreview.value ? excelPreviewRef.value : textFindRef.value));
  const canEditText = computed(
    () =>
      !!props.fileInfo?.id &&
      !props.embedded &&
      !!props.textEditScope &&
      (!props.previewAccess || props.previewAccess.kind === 'owner') &&
      previewType.value === 'text' &&
      !loading.value &&
      !error.value &&
      (props.fileInfo.size == null || props.fileInfo.size <= CLOUD_TEXT_EDIT_MAX_BYTES),
  );
  const mediaMimeType = computed(() => getCloudMediaMimeType(props.fileInfo));
  const mediaPlaybackSupport = computed(() => getCloudMediaPlaybackSupport(props.fileInfo));
  const mediaFormatLabel = computed(() => {
    const fileName = String(props.fileInfo?.fileName || '');
    const extension = fileName.includes('.') ? fileName.split('.').pop()?.trim().toUpperCase() : '';
    return extension || mediaMimeType.value.split('/').pop()?.split(';')[0]?.toUpperCase() || '';
  });
  const legacyOfficeFile = computed(() => isLegacyOfficeFile(props.fileInfo));
  const unsupportedTitle = computed(() =>
    t(
      legacyOfficeFile.value ? 'cloudSpace.previewPanel.legacyOfficeTitle' : 'cloudSpace.previewPanel.unsupportedTitle',
    ),
  );
  const unsupportedDescription = computed(() =>
    t(
      isImageCandidate.value && imageSourceState.value
        ? 'imagePreview.originalUnsupported'
        : legacyOfficeFile.value
          ? 'cloudSpace.previewPanel.legacyOfficeDesc'
          : 'cloudSpace.previewPanel.unsupportedDesc',
    ),
  );
  const zoomPercent = computed(() => `${Math.round(scale.value * 100)}%`);
  const imageLayout = computed(() =>
    resolveImageViewportLayout({
      naturalWidth: imageNaturalSize.value.width,
      naturalHeight: imageNaturalSize.value.height,
      viewportWidth: imageViewportSize.value.width,
      viewportHeight: imageViewportSize.value.height,
      padding: imageViewportPadding.value,
      scale: scale.value,
      rotation: rotate.value,
    }),
  );
  const imageStageStyle = computed<CSSProperties>(() => ({
    width: `${imageLayout.value.stageWidth}px`,
    height: `${imageLayout.value.stageHeight}px`,
  }));
  const imageStyle = computed<CSSProperties>(() => ({
    width: imageLayout.value.imageWidth ? `${imageLayout.value.imageWidth}px` : undefined,
    height: imageLayout.value.imageHeight ? `${imageLayout.value.imageHeight}px` : undefined,
    transform: `rotate(${rotate.value}deg)`,
    userSelect: 'none',
  }));
  const isImageScrollable = computed(
    () =>
      imageLayout.value.stageWidth > imageViewportSize.value.width + 1 ||
      imageLayout.value.stageHeight > imageViewportSize.value.height + 1,
  );
  const unsupportedTypes = ['unsupported'];
  const isMarkdownFile = computed(() => {
    const fileName = props.fileInfo?.fileName?.toLowerCase() || '';
    if (fileName.lastIndexOf('.') > 0) return fileName.endsWith('.md') || fileName.endsWith('.markdown');
    return /^text\/(?:x-)?markdown(?:\s*;|$)/i.test(props.fileInfo?.fileType || '');
  });

  const findContent = computed(() => {
    if (previewType.value === 'word') return officeContainerRef.value;
    return isMarkdownFile.value ? markdownContainerRef.value : plainTextRef.value;
  });
  const highlightText = createTextHighlighter();

  function searchText(query: string) {
    return findContent.value ? findTextRanges(findContent.value, query) : [];
  }

  function showTextMatch(matches: StaticRange[], index: number) {
    const current = matches[index];
    // 流程图会晚一步替换掉代码块，原来的位置随之失效，要按现在的正文重新找。
    if (current && !findContent.value?.contains(current.startContainer)) {
      void textFindRef.value?.openFind();
      return;
    }
    highlightText(matches, index);
    if (current && findContent.value) revealTextRange(findContent.value, current);
  }

  function buildHeadingId(text: string) {
    return text
      .trim()
      .toLowerCase()
      .replace(/[^\u4e00-\u9fa5a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }

  function enrichMarkdownHeadings(html: string) {
    if (!html) return '';
    const template = document.createElement('template');
    template.innerHTML = html;

    const headingEls = template.content.querySelectorAll('h1, h2, h3, h4, h5, h6');
    const usedIds = new Set<string>();

    headingEls.forEach((heading) => {
      const el = heading as HTMLElement;
      const text = (el.textContent || '').trim();
      let id = (el.id || '').trim() || buildHeadingId(text) || 'section';
      let uniqueId = id;
      let i = 2;
      while (usedIds.has(uniqueId)) {
        uniqueId = `${id}-${i}`;
        i += 1;
      }
      usedIds.add(uniqueId);
      el.id = uniqueId;
    });

    template.content.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((link) => {
      const href = (link.getAttribute('href') || '').trim();
      if (!/^https?:/i.test(href)) return;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    });

    return template.innerHTML;
  }

  async function ensureOfficeStylesLoaded() {
    if (officeStyleLoaded) return;
    await Promise.all([import('@vue-office/docx/lib/v3/index.css'), import('@vue-office/excel/lib/v3/index.css')]);
    officeStyleLoaded = true;
  }

  async function ensureMarkdownLibLoaded() {
    if (markdownLibLoaded) return;
    const [{ marked }, dompurifyModule] = await Promise.all([import('marked'), import('dompurify')]);
    const markdownRenderer = configureMarkdownRenderer(marked);
    markdownParser = (markdown: string) =>
      markdownRenderer.parse(markdown, {
        gfm: true,
        breaks: true,
      }) as string;
    markdownSanitizer = (html: string) => dompurifyModule.default.sanitize(html) as string;
    markdownLibLoaded = true;
  }

  async function updateMarkdownContent() {
    if (!isMarkdownFile.value || !textContent.value) {
      markdownContent.value = '';
      return;
    }
    await ensureMarkdownLibLoaded();
    const html = markdownParser ? markdownParser(textContent.value) : '';
    const sanitized = markdownSanitizer ? markdownSanitizer(html) : html;
    markdownContent.value = enrichMarkdownHeadings(sanitized);
  }

  const sourceDownloadUrl = computed(() => sharedSourceFileUrl.value || props.fileInfo.fileUrl || '');
  const effectiveFileUrl = computed(() => {
    if (isConvertedOfficePreview.value || imageSourceState.value?.strategy === 'image_display') {
      return derivedPreviewUrl.value;
    }
    return sourceDownloadUrl.value;
  });

  // 监听 visible 变化，开始预览
  watch(
    () => props.visible,
    async (newVisible) => {
      if (!props.embedded) syncEscapeLock(newVisible);
      if (newVisible && props.fileInfo) {
        // 文件监听可能已在同一批更新中启动；外壳仍需初始化，内容不重复请求。
        const shouldStart = !props.fileInfo.id || activePreviewFileId !== String(props.fileInfo.id);
        activePreviewFileId = String(props.fileInfo.id || '');
        if (props.embedded) {
          if (shouldStart) await startPreview(props.fileInfo);
          return;
        }
        previousBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        registerPreviewHistory();
        if (shouldStart) await startPreview(props.fileInfo);
        return;
      }
      if (!newVisible) {
        textEditing.value = false;
        cancelPreviewPolling();
        htmlAbortController?.abort();
        htmlAbortController = null;
        textAbortController?.abort();
        textAbortController = null;
        void exitHtmlFullscreen();
        activePreviewFileId = '';
        resetDerivedPreviewState();
        resetHtmlPreview();
        if (!props.embedded) document.body.style.overflow = previousBodyOverflow;
        if (previewHistoryHandle) {
          releaseMobileOverlayHistory(previewHistoryHandle);
          previewHistoryHandle = null;
        }
      }
    },
    { immediate: true },
  );

  function syncEscapeLock(visible: boolean) {
    if (visible && !releaseEscapeLock) {
      releaseEscapeLock = acquireTopLayerEscapeLock();
      return;
    }
    if (!visible && releaseEscapeLock) {
      releaseEscapeLock();
      releaseEscapeLock = null;
    }
  }

  watch(
    () => props.fileInfo?.id,
    (fileId, previousFileId) => {
      if (!props.visible || !fileId || fileId === previousFileId || activePreviewFileId === String(fileId)) return;
      textEditing.value = false;
      activePreviewFileId = String(fileId);
      void startPreview(props.fileInfo);
    },
  );

  const user = useUserStore();
  // 同一次预览的重试、派生文件轮询和编辑后重新加载都只记一次。
  let pendingVisitOwner = '';
  watch(
    () => (props.visible && ownedPreview.value ? props.fileInfo?.id : null),
    (id) => {
      pendingVisitOwner = id ? personalDeskOwner(user) : '';
    },
    { immediate: true },
  );
  watch(
    [loading, error, () => props.fileInfo?.id, () => props.visible],
    () => {
      const id = props.fileInfo?.id;
      if (!pendingVisitOwner || !id || loading.value || error.value || unsupportedTypes.includes(previewType.value)) return;
      if (props.visible && ownedPreview.value && pendingVisitOwner === personalDeskOwner(user)) {
        recordDeskVisit(user, 'file', id);
      }
      pendingVisitOwner = '';
    },
    { flush: 'post' },
  );

  watch(
    () => props.textEditScope,
    () => {
      textEditing.value = false;
    },
  );

  watch(
    () => [isMarkdownFile.value, textContent.value],
    () => {
      updateMarkdownContent();
    },
    { immediate: true },
  );

  // 开始预览
  async function startPreview(file: typeof props.fileInfo, retryDerived = false) {
    if (props.visible && file?.id && (!props.previewAccess || props.previewAccess.kind === 'owner')) {
      captureResourceOpen()('file', file.id);
    }
    const requestAttempt = ++previewAttempt.value;
    if (!retryDerived) pdfStartPage.value = props.initialPage || (file?.id ? takeRememberedPdfPage(String(file.id)) : 0) || 0;
    excerptDocked.value = false;
    cancelPreviewPolling();
    htmlAbortController?.abort();
    htmlAbortController = null;
    textAbortController?.abort();
    textAbortController = null;
    loading.value = true;
    error.value = false;
    errorMessage.value = '';
    previewFailureCode.value = '';
    textContent.value = '';
    textTruncated.value = false;
    markdownContent.value = '';
    resetImageView();
    resetHtmlPreview();
    resetDerivedPreviewState();
    try {
      const access = props.previewAccess;
      if (access?.kind === 'community_chat_image') {
        const sourceUrl = await fetchChatImageSource(access.publicId);
        if (requestAttempt !== previewAttempt.value || !props.visible) return;
        imageSourceState.value = {
          fileId: access.publicId,
          previewType: 'image',
          formatId: '',
          status: 'ready',
          errorCode: '',
          pollAfterMs: 0,
        };
        sharedSourceFileUrl.value = sourceUrl;
        return;
      }
      if (isImageCandidate.value) {
        const state =
          access?.kind === 'share'
            ? await prepareSharedFilePreview(access.token, String(access.accessCode || '').trim(), retryDerived)
            : access?.kind === 'community_chat_file'
              ? await resolveCommunityChatFilePreview(access.publicId, access.peerId)
              : await resolveOwnedFilePreview(String(file.id));
        if (requestAttempt !== previewAttempt.value || !props.visible) return;
        if (state.previewType !== 'image' && state.errorCode !== 'IMAGE_SOURCE_UNSUPPORTED') {
          throw Object.assign(new Error('IMAGE_SOURCE_RESOLVE_FAILED'), { code: state.errorCode });
        }
        if (state.strategy === 'image_display') {
          imageSourceState.value = state;
          await loadDerivedPreview(retryDerived, state);
          return;
        }
        imageSourceState.value = state;
        sharedSourceFileUrl.value = String(state.sourceDownloadUrl || '');
        if (state.previewType !== 'image') loading.value = false;
        return;
      }
      if (previewType.value === 'archive' || isConvertedOfficePreview.value) {
        await loadDerivedPreview(retryDerived);
        return;
      }
      if (
        props.previewAccess?.kind === 'share' &&
        !effectiveFileUrl.value &&
        !unsupportedTypes.includes(previewType.value)
      ) {
        const expectedFileId = activePreviewFileId;
        const result = await getFileShareDownload(
          props.previewAccess.token,
          String(props.previewAccess.accessCode || '').trim(),
        );
        if (expectedFileId !== activePreviewFileId) return;
        sharedSourceFileUrl.value = result.downloadUrl;
      }
      if (
        access?.kind === 'community_chat_file' &&
        !effectiveFileUrl.value &&
        !unsupportedTypes.includes(previewType.value)
      ) {
        const response = await getCommunityChatFileDownload(access.publicId, access.peerId);
        if (requestAttempt !== previewAttempt.value || !props.visible) return;
        if (response?.status !== 200 || !response?.data?.downloadUrl) {
          throw Object.assign(new Error(response?.msg || 'COMMUNITY_CHAT_FILE_DOWNLOAD_FAILED'), { status: response?.status });
        }
        sharedSourceFileUrl.value = String(response.data.downloadUrl);
      }
      if (['word', 'excel', 'ppt'].includes(previewType.value)) {
        await ensureOfficeStylesLoaded();
      }
      if (previewType.value === 'html') {
        await loadHtmlDocument(effectiveFileUrl.value);
      } else if (previewType.value === 'text') {
        await loadTextContent(effectiveFileUrl.value);
      } else if (
        (previewType.value === 'video' || previewType.value === 'audio') &&
        mediaPlaybackSupport.value === 'unsupported'
      ) {
        error.value = true;
        errorMessage.value = t('cloudSpace.previewPanel.mediaUnsupported');
        loading.value = false;
      } else if (unsupportedTypes.includes(previewType.value)) {
        loading.value = false;
      }
    } catch (err) {
      if (requestAttempt !== previewAttempt.value || !props.visible) return;
      if (props.previewAccess?.kind.startsWith('community_chat_') && previewRequestStatus(err) === 410) {
        loading.value = false;
        emit('source-expired');
        return;
      }
      error.value = true;
      previewFailureCode.value = String((err as { code?: string })?.code || '');
      errorMessage.value = previewFailureCode.value
        ? derivedFailureMessage(previewFailureCode.value)
        : t('cloudSpace.previewPanel.loadFailed');
      loading.value = false;
    }
  }

  function resetDerivedPreviewState() {
    temporaryImageRequest?.abort();
    temporaryImageRequest = null;
    if (temporaryImageUrl) URL.revokeObjectURL(temporaryImageUrl);
    temporaryImageUrl = '';
    imageSourceState.value = null;
    derivedPreviewUrl.value = '';
    derivedReady.value = false;
    sharePreviewTicket.value = '';
    sharedSourceFileUrl.value = '';
  }

  function cancelPreviewPolling() {
    if (previewPollTimer) clearTimeout(previewPollTimer);
    previewPollTimer = null;
    releasePreviewPollWait?.();
    releasePreviewPollWait = null;
  }

  function waitForPreviewPoll(milliseconds: number) {
    return new Promise<void>((resolve) => {
      releasePreviewPollWait = resolve;
      previewPollTimer = setTimeout(
        () => {
          previewPollTimer = null;
          releasePreviewPollWait = null;
          resolve();
        },
        Math.min(5000, Math.max(500, milliseconds || 1500)),
      );
    });
  }

  function derivedFailureMessage(code: string) {
    if (code?.startsWith('IMAGE_')) return t(imagePreviewMessageKey(code));
    const keyByCode: Record<string, string> = {
      ARCHIVE_PASSWORD_REQUIRED: 'cloudSpace.previewPanel.archivePasswordUnsupported',
      ARCHIVE_MULTIPART_OR_DAMAGED: 'cloudSpace.previewPanel.archiveMultipartOrDamaged',
      ARCHIVE_ENTRY_LIMIT_EXCEEDED: 'cloudSpace.previewPanel.archiveTooManyEntries',
      ARCHIVE_MANIFEST_TOO_LARGE: 'cloudSpace.previewPanel.archiveManifestTooLarge',
      FILE_CONTENT_INVALID: 'cloudSpace.previewPanel.previewContentInvalid',
      FILE_SIZE_INVALID: 'cloudSpace.previewPanel.previewFileTooLarge',
      OFFICE_CONVERSION_FAILED: 'cloudSpace.previewPanel.officeConversionFailed',
      OFFICE_CONVERSION_TIMEOUT: 'cloudSpace.previewPanel.officeConversionTimeout',
      OFFICE_OUTPUT_TOO_LARGE: 'cloudSpace.previewPanel.officeOutputTooLarge',
    };
    return t(keyByCode[code] || 'cloudSpace.previewPanel.derivedPreviewFailed');
  }

  async function loadDerivedPreview(retryDerived: boolean, initialState?: FilePreviewState) {
    const requestAttempt = previewAttempt.value;
    const expectedFileId = activePreviewFileId;
    const pollingStartedAt = Date.now();
    const shareAccess = props.previewAccess?.kind === 'share' ? props.previewAccess : null;
    const chatAccess = chatFileAccess.value;
    const needsPreparation = (state: FilePreviewState) =>
      state.status === 'missing' || (state.status === 'failed' && retryDerived);
    let state: FilePreviewState;
    if (shareAccess) {
      state =
        initialState ||
        (await prepareSharedFilePreview(shareAccess.token, String(shareAccess.accessCode || '').trim(), retryDerived));
      if (requestAttempt !== previewAttempt.value || !props.visible) return;
      sharePreviewTicket.value = String(state.previewTicket || '');
      sharedSourceFileUrl.value = String(state.sourceDownloadUrl || '');
    } else if (chatAccess) {
      state = initialState || (await resolveCommunityChatFilePreview(chatAccess.publicId, chatAccess.peerId));
      if (requestAttempt !== previewAttempt.value || !props.visible) return;
      if (needsPreparation(state)) {
        state = await prepareCommunityChatFilePreview(chatAccess.publicId, retryDerived, chatAccess.peerId);
      }
      if (requestAttempt !== previewAttempt.value || !props.visible) return;
      const downloadResponse = await getCommunityChatFileDownload(chatAccess.publicId, chatAccess.peerId);
      if (requestAttempt !== previewAttempt.value || !props.visible) return;
      if (downloadResponse?.status === 200) {
        sharedSourceFileUrl.value = String(downloadResponse.data?.downloadUrl || '');
      }
    } else {
      state = initialState || (await resolveOwnedFilePreview(expectedFileId));
      if (requestAttempt !== previewAttempt.value || !props.visible) return;
      if (needsPreparation(state) && !state.temporaryImagePreview) {
        state = await prepareOwnedFilePreview(expectedFileId, retryDerived);
      }
    }

    if (requestAttempt !== previewAttempt.value || !props.visible) return;
    if (state.sourceDownloadUrl) sharedSourceFileUrl.value = state.sourceDownloadUrl;
    for (let pollCount = 0; ; pollCount += 1) {
      if (requestAttempt !== previewAttempt.value || expectedFileId !== activePreviewFileId || !props.visible) return;
      if (state.temporaryImagePreview && needsPreparation(state)) {
        if (state.sourceDownloadUrl) sharedSourceFileUrl.value = state.sourceDownloadUrl;
        const controller = new AbortController();
        temporaryImageRequest = controller;
        try {
          const image = await renderOwnedTemporaryImagePreview(expectedFileId, controller.signal);
          if (controller.signal.aborted || requestAttempt !== previewAttempt.value || !props.visible) return;
          temporaryImageUrl = URL.createObjectURL(image);
          state = { ...state, status: 'ready', previewUrl: temporaryImageUrl };
        } finally {
          if (temporaryImageRequest === controller) temporaryImageRequest = null;
        }
      }
      if (state.status === 'failed') {
        const failure = new Error(derivedFailureMessage(state.errorCode));
        Object.assign(failure, { code: state.errorCode });
        throw failure;
      }
      if (state.previewType === 'unsupported' || state.previewType !== previewType.value) {
        throw new Error(t('cloudSpace.previewPanel.derivedPreviewFailed'));
      }
      if (state.status === 'ready') {
        if (state.previewType === 'archive') {
          loading.value = false;
        } else {
          if (!state.previewUrl) throw new Error(t('cloudSpace.previewPanel.derivedPreviewFailed'));
          if (state.previewType === 'converted-xlsx') {
            await ensureOfficeStylesLoaded();
            if (requestAttempt !== previewAttempt.value || !props.visible) return;
          }
          derivedPreviewUrl.value = state.previewUrl;
          if (state.previewType === 'image') imageSourceState.value = state;
          // 文件产物保持加载态，等对应查看器渲染完成。
        }
        derivedReady.value = true;
        return;
      }
      if (hasFilePreviewPollingTimedOut(state.previewType, pollingStartedAt)) {
        throw new Error(t('cloudSpace.previewPanel.derivedPreviewTimeout'));
      }
      await waitForPreviewPoll(getFilePreviewPollDelay(pollCount, state.pollAfterMs));
      if (requestAttempt !== previewAttempt.value || expectedFileId !== activePreviewFileId || !props.visible) return;
      state = shareAccess
        ? await resolveSharedFilePreview(sharePreviewTicket.value)
        : chatAccess
          ? await resolveCommunityChatFilePreview(chatAccess.publicId, chatAccess.peerId)
          : await resolveOwnedFilePreview(expectedFileId);
    }
  }

  function resetHtmlPreview() {
    clearHtmlLoadTimer();
    htmlDocument.value = '';
  }

  async function loadHtmlDocument(url?: string) {
    const post = props.previewAccess?.kind === 'community_post_html' ? props.previewAccess : null;
    if (!url && !post) {
      error.value = true;
      errorMessage.value = t('cloudSpace.previewPanel.invalidUrl');
      loading.value = false;
      return;
    }

    const expectedFileId = activePreviewFileId;
    const controller = new AbortController();
    htmlAbortController = controller;
    htmlLoadTimer = setTimeout(() => {
      controller.abort();
      htmlDocument.value = '';
      onHtmlError();
    }, 30_000);
    try {
      if (post) {
        const source = await post.load(controller.signal);
        if (!controller.signal.aborted && expectedFileId === activePreviewFileId) htmlDocument.value = source;
        return;
      }
      const response = await fetch(url!, { mode: 'cors', signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP错误! 状态码: ${response.status}`);
      }
      const sourceBlob = await response.blob();
      if (controller.signal.aborted || expectedFileId !== activePreviewFileId) return;

      // 按 HTML 文本承载，兼容对象存储把 .html 误标为 application/octet-stream 的情况。
      const source = await sourceBlob.text();
      if (controller.signal.aborted || expectedFileId !== activePreviewFileId) return;
      // srcdoc 避免旧 Android 壳将 blob: 预览导航当成外部协议拦截。
      htmlDocument.value = buildHtmlPreviewDocument(source);
      // 保持加载态，直到 iframe 真正完成导航并触发 onLoad。
    } catch (err) {
      if (controller.signal.aborted || expectedFileId !== activePreviewFileId) return;
      clearHtmlLoadTimer();
      console.error('加载HTML文件失败:', err);
      error.value = true;
      errorMessage.value = t('cloudSpace.previewPanel.textLoadFailed');
      loading.value = false;
    } finally {
      if (htmlAbortController === controller) htmlAbortController = null;
    }
  }

  // 加载文本内容
  async function loadTextContent(url?: string) {
    const expectedFileId = activePreviewFileId;
    if (!url) {
      error.value = true;
      errorMessage.value = t('cloudSpace.previewPanel.invalidUrl');
      loading.value = false;
      return;
    }

    const controller = new AbortController();
    textAbortController = controller;
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP错误! 状态码: ${response.status}`);
      }

      const { content, truncated } = await readTextPreviewSource(response, MAX_TEXT_PREVIEW_CHARS);

      if (controller.signal.aborted || textAbortController !== controller || expectedFileId !== activePreviewFileId)
        return;
      textContent.value = content;
      textTruncated.value = truncated;
      loading.value = false;
    } catch (err) {
      if (
        controller.signal.aborted ||
        textAbortController !== controller ||
        (err as DOMException)?.name === 'AbortError' ||
        expectedFileId !== activePreviewFileId
      )
        return;
      console.error('加载文本文件失败:', err);
      textContent.value = t('cloudSpace.previewPanel.textLoadFailed');
      throw err;
    } finally {
      if (textAbortController === controller) textAbortController = null;
    }
  }

  // 事件处理
  function onLoad() {
    loading.value = false;
    error.value = false;
  }

  function onError(err?: any) {
    console.error('预览加载失败:', err);
    loading.value = false;
    error.value = true;
    errorMessage.value =
      previewType.value === 'image' ? t('imagePreview.originalLoadFailed') : t('cloudSpace.previewPanel.genericLoadFailed');
  }

  function onImageLoad(event: Event) {
    const image = event.currentTarget as HTMLImageElement | null;
    if (image) {
      imageNaturalSize.value = {
        width: image.naturalWidth,
        height: image.naturalHeight,
      };
    }
    observeImageViewport();
    loading.value = false;
  }

  function onRendered() {
    loading.value = false;
    error.value = false;
  }

  function onMediaError() {
    loading.value = false;
    error.value = true;
    errorMessage.value = t('cloudSpace.previewPanel.mediaLoadFailed');
  }

  function onPdfError(err: unknown) {
    console.error('PDF 文档渲染失败:', err);
    loading.value = false;
    error.value = true;
    errorMessage.value = t('cloudSpace.previewPanel.pdfLoadFailed');
  }

  function onCsvError(err: unknown) {
    if (props.previewAccess?.kind === 'community_chat_file' && previewRequestStatus(err) === 410) {
      loading.value = false;
      emit('source-expired');
      return;
    }
    loading.value = false;
    error.value = true;
    previewFailureCode.value = String((err as { code?: string })?.code || '');
    errorMessage.value = previewFailureCode.value
      ? derivedFailureMessage(previewFailureCode.value)
      : t('cloudSpace.previewPanel.textLoadFailed');
  }

  function onOfficeError(err: any) {
    console.error(`${previewType.value} 文档渲染失败:`, err);
    loading.value = false;
    error.value = true;
    errorMessage.value = t('cloudSpace.previewPanel.officeLoadFailed', {
      message: t('cloudSpace.previewPanel.checkFile'),
    });
  }

  function onDerivedPreviewError(err: unknown) {
    if (props.previewAccess?.kind === 'community_chat_file' && previewRequestStatus(err) === 410) {
      loading.value = false;
      emit('source-expired');
      return;
    }
    loading.value = false;
    error.value = true;
    errorMessage.value = (err as Error)?.message || t('cloudSpace.previewPanel.derivedPreviewFailed');
  }

  // 工具函数
  function toggleWrap() {
    wrapText.value = !wrapText.value;
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(textContent.value);
      message.success(t('cloudSpace.previewPanel.copySuccess'));
    } catch (err) {
      console.error('复制失败:', err);
      message.error(t('cloudSpace.previewPanel.copyFailed'));
    }
  }

  function decodeAnchorFragment(value: string) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  function normalizeAnchorKey(value: string) {
    return decodeAnchorFragment(value)
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, '')
      .replace(/[^\u4e00-\u9fa5a-z0-9]/g, '');
  }

  function findAnchorTarget(container: HTMLElement, rawHash: string) {
    const decodedHash = decodeAnchorFragment(rawHash);
    const candidateIds = new Set([rawHash, decodedHash, rawHash.toLowerCase(), decodedHash.toLowerCase()]);
    const exact = Array.from(container.querySelectorAll<HTMLElement>('[id]')).find((element) =>
      candidateIds.has(element.id),
    );
    if (exact) return exact;

    const normalizedHash = normalizeAnchorKey(rawHash);
    if (!normalizedHash) return null;

    const headingEls = Array.from(container.querySelectorAll('h1, h2, h3, h4, h5, h6')) as HTMLElement[];
    return (
      headingEls.find((el) => normalizeAnchorKey(el.id || '') === normalizedHash) ||
      headingEls.find((el) => normalizeAnchorKey(el.textContent || '') === normalizedHash) ||
      null
    );
  }

  function handleOfficeLink(event: Event) {
    const target = event.target as HTMLElement | null;
    const link = target?.closest('a[href]') as HTMLAnchorElement | null;
    const container = officeContainerRef.value;
    if (!link || !container?.contains(link)) return;

    const href = (link.getAttribute('href') || '').trim();
    if (!href.startsWith('#')) return;

    const rawHash = href.slice(1);
    if (!rawHash) return;

    // 浏览器默认的 hash 导航会新增历史记录，进而被预览浮层误判为返回关闭。
    event.preventDefault();
    findAnchorTarget(container, rawHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleMarkdownLink(event: Event) {
    const target = event.target as HTMLElement | null;
    const link = target?.closest('a') as HTMLAnchorElement | null;
    if (!link) return;

    const href = (link.getAttribute('href') || '').trim();
    if (!href) return;

    if (/^(https?:|mailto:|tel:)/i.test(href)) return openContentLinkInNewWindow(event);

    const hashIndex = href.indexOf('#');
    if (hashIndex === -1) {
      event.preventDefault();
      message.warning(t('cloudSpace.previewPanel.relativeLinkUnavailable'));
      return;
    }

    const rawHash = href.slice(hashIndex + 1);
    if (!rawHash) return;

    event.preventDefault();
    const container = markdownContainerRef.value;
    if (!container) return;

    const targetElement = findAnchorTarget(container, rawHash);
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function onTextScroll() {}

  function previewRequestStatus(error: unknown) {
    const requestError = error as any;
    return Number(requestError?.status || requestError?.response?.status || requestError?.response?.data?.status || 0);
  }

  async function fetchChatImageSource(publicId: string, asAttachment = false) {
    const response = await getCommunityChatImageDownload(publicId, asAttachment);
    if (response?.status !== 200 || !response?.data?.downloadUrl) {
      throw Object.assign(new Error(response?.msg || 'COMMUNITY_CHAT_IMAGE_DOWNLOAD_FAILED'), { status: response?.status });
    }
    return String(response.data.downloadUrl);
  }

  async function downloadFile() {
    const file = props.fileInfo;
    const access = props.previewAccess;
    let downloadUrl = sourceDownloadUrl.value;
    try {
      if (access?.kind === 'community_chat_image') {
        downloadUrl = await fetchChatImageSource(access.publicId, true);
      } else if (access?.kind === 'community_chat_file') {
        const response = await getCommunityChatFileDownload(access.publicId, access.peerId, true);
        downloadUrl = String(response?.data?.downloadUrl || '');
        if (response?.status !== 200 || !downloadUrl) {
          throw Object.assign(new Error(response?.msg || 'COMMUNITY_CHAT_FILE_DOWNLOAD_FAILED'), { status: response?.status });
        }
      }
    } catch (err) {
      if (previewRequestStatus(err) === 410) {
        if (file.id === activePreviewFileId) emit('source-expired');
        return;
      }
      message.error((err as Error)?.message || t('communityChat.attachment.downloadFailed'));
      return;
    }
    if (!downloadUrl) return;

    if (requestAndroidDownload(downloadUrl, file.fileName)) {
      announceNativeDownloadStart();
      return;
    }

    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = file.fileName;
    link.target = '_blank';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (access?.kind !== 'community_chat_file' || !access.peerId) {
      recordOperation({
        module: '文件预览',
        operation: `下载文件成功【${file.fileName || file.id}】`,
      });
    }
  }

  function retry() {
    startPreview(props.fileInfo, true);
  }

  async function enterHtmlFullscreen() {
    const previewRoot = previewRootRef.value;
    if (previewType.value !== 'html' || !previewRoot) return;

    // 先进入轻笺沉浸态，Fullscreen API 不可用或被浏览器拒绝时仍可正常使用。
    isHtmlFullscreen.value = true;
    if (typeof previewRoot.requestFullscreen !== 'function') return;

    try {
      await previewRoot.requestFullscreen();
    } catch {
      // 浏览器可能因权限或运行环境拒绝原生全屏，此时保留页面内沉浸态作为兼容降级。
    }
  }

  async function exitHtmlFullscreen() {
    isHtmlFullscreen.value = false;
    const previewRoot = previewRootRef.value;
    if (!previewRoot || document.fullscreenElement !== previewRoot || typeof document.exitFullscreen !== 'function')
      return;

    try {
      await document.exitFullscreen();
    } catch (err) {
      console.warn('退出浏览器全屏失败:', err);
    }
  }

  function handleFullscreenChange() {
    if (document.fullscreenElement === previewRootRef.value) {
      isHtmlFullscreen.value = true;
      return;
    }
    isHtmlFullscreen.value = false;
  }

  function resetImageView() {
    rotate.value = 0;
    scale.value = 1;
    imageNaturalSize.value = { width: 0, height: 0 };
    imageResizeObserver?.disconnect();
    const viewport = imageViewportRef.value;
    if (viewport) {
      viewport.scrollLeft = 0;
      viewport.scrollTop = 0;
    }
    resetTouchGesture();
  }

  function registerPreviewHistory() {
    if (previewHistoryHandle) return;
    previewHistoryHandle = registerMobileOverlayHistory(() => {
      previewHistoryHandle = null;
      if (textEditing.value) {
        registerPreviewHistory();
        requestTextEditClose();
        return;
      }
      emit('update:visible', false);
      emit('close');
    });
  }

  function exitTextEditing() {
    textEditing.value = false;
    void nextTick(() => {
      previewRootRef.value?.querySelector<HTMLButtonElement>('[data-text-edit-action]')?.focus({ preventScroll: true });
    });
  }

  function requestTextEditClose() {
    if (textEditorRef.value) textEditorRef.value.requestClose();
    else exitTextEditing();
  }

  async function handleTextEditSaved(result: CloudTextEditResult) {
    if (!textEditing.value) return;
    exitTextEditing();
    emit('text-edit-saved', result);
    if (result.kind !== 'overwrite') return;
    await nextTick();
    if (props.visible && String(props.fileInfo?.id) === result.file.id) void startPreview(props.fileInfo);
  }

  function handleClose() {
    if (textEditing.value) {
      requestTextEditClose();
      return;
    }
    resetHtmlPreview();
    resetImageView();
    if (previewHistoryHandle && requestMobileOverlayHistoryClose(previewHistoryHandle)) return;
    previewHistoryHandle = null;
    emit('update:visible', false);
    emit('close');
  }

  function handlePrev() {
    emit('prev');
  }

  function handleNext() {
    emit('next');
  }

  function readCssPixel(style: CSSStyleDeclaration, property: string, fallback: number) {
    const value = Number.parseFloat(style.getPropertyValue(property));
    return Number.isFinite(value) ? value : fallback;
  }

  function syncImageViewportMetrics() {
    const viewport = imageViewportRef.value;
    if (!viewport) return;
    const style = window.getComputedStyle(viewport);
    imageViewportSize.value = {
      width: viewport.clientWidth,
      height: viewport.clientHeight,
    };
    imageViewportPadding.value = {
      x: readCssPixel(style, '--file-preview-image-padding-x', 24),
      top: readCssPixel(style, '--file-preview-image-padding-top', 24),
      bottom: readCssPixel(style, '--file-preview-image-padding-bottom', 86),
    };
  }

  function observeImageViewport() {
    const viewport = imageViewportRef.value;
    if (!viewport) return;
    syncImageViewportMetrics();
    imageResizeObserver?.disconnect();
    if (typeof ResizeObserver === 'undefined') return;
    imageResizeObserver = new ResizeObserver(() => {
      const anchor = captureImageViewportAnchor();
      syncImageViewportMetrics();
      void restoreImageViewportAnchor(anchor);
    });
    imageResizeObserver.observe(viewport);
  }

  function captureImageViewportAnchor(clientX?: number, clientY?: number): ImageViewportAnchor | null {
    const viewport = imageViewportRef.value;
    if (!viewport) return null;
    const rect = viewport.getBoundingClientRect();

    const offsetX = clientX == null ? viewport.clientWidth / 2 : (clientX - rect.left);
    const offsetY = clientY == null ? viewport.clientHeight / 2 : (clientY - rect.top);
    return {
      ratioX: (viewport.scrollLeft + offsetX) / Math.max(1, viewport.scrollWidth),
      ratioY: (viewport.scrollTop + offsetY) / Math.max(1, viewport.scrollHeight),
      offsetX,
      offsetY,
    };
  }

  async function restoreImageViewportAnchor(anchor: ImageViewportAnchor | null) {
    if (!anchor) return;
    await nextTick();
    const viewport = imageViewportRef.value;
    if (!viewport) return;
    viewport.scrollLeft = anchor.ratioX * viewport.scrollWidth - anchor.offsetX;
    viewport.scrollTop = anchor.ratioY * viewport.scrollHeight - anchor.offsetY;
  }

  function setImageScale(nextScale: number, clientX?: number, clientY?: number) {
    const clampedScale = Math.min(Math.max(nextScale, MIN_IMAGE_SCALE), MAX_IMAGE_SCALE);
    if (Math.abs(clampedScale - scale.value) < 0.001) return;
    const anchor = captureImageViewportAnchor(clientX, clientY);
    scale.value = clampedScale;
    void restoreImageViewportAnchor(anchor);
  }

  function rotateImage() {
    const anchor = captureImageViewportAnchor();
    rotate.value = (rotate.value + 90) % 360;
    void restoreImageViewportAnchor(anchor);
  }

  function zoomIn(clientX?: number, clientY?: number) {
    setImageScale(scale.value * 1.2, clientX, clientY);
  }

  function zoomOut(clientX?: number, clientY?: number) {
    setImageScale(scale.value / 1.2, clientX, clientY);
  }

  function resetZoom() {
    const anchor = captureImageViewportAnchor();
    scale.value = 1;
    rotate.value = 0;
    resetTouchGesture();
    void restoreImageViewportAnchor(anchor);
  }

  function handleImageDblClick() {
    if (previewType.value !== 'image') return;
    if (scale.value === 1) {
      zoomIn();
      zoomIn();
      return;
    }
    resetZoom();
  }

  /** 嵌入模式下只响应发生在预览区域内的全局键鼠事件，不干扰宿主页面。 */
  function eventOutsideEmbeddedPreview(target: EventTarget | null) {
    if (!props.embedded) return false;
    return !(target instanceof Node && previewRootRef.value?.contains(target));
  }

  function handleMiddleDblClick(e: MouseEvent) {
    if (!props.visible || eventOutsideEmbeddedPreview(e.target)) return;
    if (e.button !== 1 || e.detail !== 2) return;
    if (previewType.value !== 'image') return;
    e.preventDefault();
    resetZoom();
  }

  function startDrag(e: MouseEvent) {
    const viewport = imageViewportRef.value;
    if (!viewport || e.button !== 0 || !isImageScrollable.value) return;
    isDragging.value = true;
    dragStart.value = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
    };
    e.preventDefault();
  }

  function drag(e: MouseEvent) {
    const viewport = imageViewportRef.value;
    if (!viewport || !isDragging.value) return;

    viewport.scrollLeft = dragStart.value.scrollLeft - (e.clientX - dragStart.value.x);
    viewport.scrollTop = dragStart.value.scrollTop - (e.clientY - dragStart.value.y);
    e.preventDefault();
  }

  function stopDrag() {
    isDragging.value = false;
  }

  function getTouchPoint(touch: Touch) {
    return { x: touch.clientX, y: touch.clientY };
  }

  function getTouchCenter(touches: TouchList) {
    const first = getTouchPoint(touches[0]);
    const second = getTouchPoint(touches[1]);
    return {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
    };
  }

  function getTouchDistance(touches: TouchList) {
    const first = getTouchPoint(touches[0]);
    const second = getTouchPoint(touches[1]);
    return Math.hypot(second.x - first.x, second.y - first.y);
  }

  function resetTouchGesture() {
    touchGesture = null;
    pinchStartDistance = 0;
    pinchAnchor = null;
    isDragging.value = false;
  }

  function startTouch(e: TouchEvent) {
    if (previewType.value !== 'image') return;
    if (e.touches.length >= 2) {
      touchGesture = 'pinch';
      pinchStartDistance = getTouchDistance(e.touches);
      pinchStartScale = scale.value;
      const center = getTouchCenter(e.touches);
      pinchAnchor = captureImageViewportAnchor(center.x, center.y);
      isDragging.value = false;
      e.preventDefault();
    }
  }

  function moveTouch(e: TouchEvent) {
    if (previewType.value !== 'image') return;
    if (e.touches.length >= 2) {
      if (touchGesture !== 'pinch' || pinchStartDistance <= 0) startTouch(e);
      const distanceRatio = getTouchDistance(e.touches) / pinchStartDistance;
      scale.value = Math.min(Math.max(pinchStartScale * distanceRatio, MIN_IMAGE_SCALE), MAX_IMAGE_SCALE);
      void restoreImageViewportAnchor(pinchAnchor);
      isDragging.value = false;
      e.preventDefault();
    }
  }

  function endTouch(e: TouchEvent) {
    if (e.touches.length < 2) resetTouchGesture();
  }

  function getFileTypeName(type: string) {
    const labelKey = CLOUD_FILE_CATEGORY_LABEL_KEY[getCloudFileCategory({ category: type })];
    return t(labelKey);
  }

  // 键盘事件
  function handleFindShortcut(e: KeyboardEvent) {
    if (!props.visible || !canFind.value) return;
    if (eventOutsideEmbeddedPreview(document.activeElement)) return;
    if (e.shiftKey || !(e.ctrlKey || e.metaKey) || !matchesGlobalShortcut(e, 'globalSearch')) return;
    // An overlaid dialog (including global search) owns its own keyboard input.
    const dialog = e.target instanceof Element ? e.target.closest('[role="dialog"], [role="alertdialog"]') : null;
    if (dialog && !previewRootRef.value?.contains(dialog)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat || loading.value || error.value) return;
    const find = previewFind.value;
    if (find && !find.closeFind()) void find.openFind();
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (!props.visible || props.embedded || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (pdfPreviewRef.value?.closeExplanation?.() || textMenuRef.value?.closeExplanation()) return;
      if (previewFind.value?.closeFind()) return;
      if (isHtmlFullscreen.value) {
        void exitHtmlFullscreen();
        return;
      }
      handleClose();
      return;
    }

    if (isHtmlFullscreen.value || textEditing.value) return;
    if (!showNext.value) return;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handlePrev();
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleNext();
    }
  }

  function preventSelect(e: Event) {
    if (isDragging.value) {
      e.preventDefault();
    }
  }

  function handleWheel(e: WheelEvent) {
    if (!props.visible || eventOutsideEmbeddedPreview(e.target)) return;
    if (e.ctrlKey && previewType.value === 'image') {
      e.preventDefault();
      if (e.deltaY < 0) {
        zoomIn(e.clientX, e.clientY);
      } else {
        zoomOut(e.clientX, e.clientY);
      }
      return;
    }
  }

  onMounted(() => {
    document.addEventListener('keydown', handleFindShortcut, true);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('wheel', handleWheel, { passive: false });
    document.addEventListener('mousedown', handleMiddleDblClick);
    document.addEventListener('selectstart', preventSelect);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
  });

  onUnmounted(() => {
    previewAttempt.value += 1;
    document.removeEventListener('keydown', handleFindShortcut, true);
    cancelPreviewPolling();
    resetDerivedPreviewState();
    htmlAbortController?.abort();
    htmlAbortController = null;
    textAbortController?.abort();
    textAbortController = null;
    syncEscapeLock(false);
    document.removeEventListener('keydown', handleKeyDown);
    document.removeEventListener('wheel', handleWheel);
    document.removeEventListener('mousedown', handleMiddleDblClick);
    document.removeEventListener('selectstart', preventSelect);
    document.removeEventListener('fullscreenchange', handleFullscreenChange);
    imageResizeObserver?.disconnect();
    imageResizeObserver = null;
    if (previewHistoryHandle) releaseMobileOverlayHistory(previewHistoryHandle);
    previewHistoryHandle = null;
    if (!props.embedded) document.body.style.overflow = previousBodyOverflow;
    resetHtmlPreview();
    void exitHtmlFullscreen();
  });
</script>

<style lang="less" scoped>
  .fullscreen-preview {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-rows: var(--ui-layout-48, 48px) minmax(0, 1fr);
    background: var(--background-color);
    color: var(--text-color);
    z-index: 900;
    isolation: isolate;
    overflow: hidden;

    &:fullscreen {
      width: 100vw;
      height: 100vh;
    }

    // 嵌入宿主局部区域：不再覆盖全屏，也不显示自带标题栏。
    &.is-embedded {
      position: relative;
      inset: auto;
      z-index: auto;
      width: 100%;
      height: 100%;
      grid-template-rows: minmax(0, 1fr);
      background: transparent;

      .preview-content {
        grid-row: 1;
      }
    }

    &.html-fullscreen-mode {
      grid-template-rows: var(--ui-layout-40, 40px) minmax(0, 1fr);

      .preview-header {
        display: none;
      }

      .preview-content {
        grid-row: 2;
      }
    }

    .fullscreen-exit-bar {
      grid-row: 1;
      z-index: 40;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      min-width: 0;
      padding: 0 max(var(--ui-space-10, 10px), env(safe-area-inset-right)) 0 max(var(--ui-space-10, 10px), env(safe-area-inset-left));
      border-bottom: 1px solid var(--card-border-color);
      background: color-mix(in srgb, var(--background-color) 94%, var(--primary-color) 6%);
      box-sizing: border-box;
    }

    .exit-fullscreen-btn {
      display: flex;
      align-items: center;
      gap: var(--ui-space-7, 7px);
      height: var(--ui-layout-34, 34px);
      padding: 0 var(--ui-space-12, 12px);
      border-radius: 10px;
    }

    .preview-actions .action-btn,
    .exit-fullscreen-btn {
      color: var(--text-color);
      background: var(--file-preview-action-bg);

      &:focus-visible {
        outline-color: var(--focus-ring-color);
        outline-offset: -2px;
      }

      @media (hover: hover) and (pointer: fine) {
        &:hover {
          background: var(--file-preview-action-hover-bg);
        }
      }

      &[aria-expanded='true'] {
        color: var(--workspace-purple-text);
        background: var(--file-preview-action-active-bg);
      }
    }

    .preview-header {
      position: relative;
      z-index: 30;
      display: grid;
      grid-template-columns:
        minmax(var(--ui-layout-72, 72px), 1fr)
        minmax(0, max-content)
        minmax(var(--ui-layout-72, 72px), 1fr);
      align-items: center;
      gap: var(--ui-space-8, 8px);
      width: 100%;
      min-width: 0;
      background: color-mix(in srgb, var(--background-color) 94%, var(--primary-color) 6%);
      color: var(--text-color);
      padding: 0 var(--ui-space-14, 14px);
      box-sizing: border-box;
      border-bottom: 1px solid var(--card-border-color);

      .preview-title {
        grid-column: 2;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--ui-space-8, 8px);
        min-width: 0;
        max-width: var(--ui-layout-720, 720px);
      }

      .file-preview-backlinks {
        flex: 0 0 auto;
      }

      .file-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: var(--ui-font-14, 14px);
        font-weight: 600;
      }

      .file-type-badge {
        flex: 0 0 auto;
        padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
        border: 1px solid var(--resource-file-color);
        border-radius: 999px;
        background: color-mix(in srgb, var(--resource-file-color) 12%, transparent);
        color: var(--resource-file-color);
        font-size: var(--ui-font-11, 11px);
        font-weight: 600;
      }

      .preview-actions {
        grid-column: 3;
        justify-self: end;
        display: flex;
        align-items: center;
        gap: var(--ui-space-8, 8px);

        .action-btn {
          width: var(--ui-layout-30, 30px);
          height: var(--ui-layout-30, 30px);
          padding: 0;
          border-radius: 9px;
        }
      }
    }

    .preview-content {
      position: relative;
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      overflow: hidden;
      background:
        radial-gradient(circle at 18% 12%, color-mix(in srgb, var(--primary-color) 5%, transparent), transparent 30%),
        var(--background-color);

      &.worksheet-preview-content {
        .preview-main {
          flex: 1;
        }

        .preview-controls {
          position: static;
          flex: 0 0 auto;
          margin-block: var(--ui-space-6, 6px) max(var(--ui-space-6, 6px), env(safe-area-inset-bottom));
          transform: none;
        }
      }

      .preview-loading {
        position: absolute;
        z-index: 10;
        text-align: center;
        padding: var(--ui-space-40, 40px);
      }

      .preview-error {
        z-index: 10;
        text-align: center;
        padding: var(--ui-space-40, 40px);
        position: absolute;
        .error-icon {
          color: var(--error-color, #ff4d4f);
          margin-bottom: var(--ui-space-16, 16px);
        }

        h3 {
          margin-bottom: var(--ui-space-8, 8px);
          color: var(--text-color);
        }

        p {
          color: var(--desc-color);
          margin-bottom: var(--ui-space-20, 20px);
        }

        .retry-btn {
          display: inline-flex;
          gap: var(--ui-space-6, 6px);
          margin-top: var(--ui-space-16, 16px);
        }
      }

      .preview-main {
        position: relative;
        width: 100%;
        height: 100%;
        min-width: 0;
        min-height: 0;

        .html-preview-iframe {
          width: 100%;
          height: 100%;
          border: none;
          background: var(--background-color);
        }

        .preview-pdf-viewer {
          width: 100%;
          height: 100%;
          border: none;
        }

        .preview-video {
          width: 100%;
          height: 100%;
          display: flex;
          justify-content: center;
          align-items: center;
        }

        .preview-audio-container {
          width: 100%;
          height: 100%;
          display: flex;
          justify-content: center;
          align-items: center;
          box-sizing: border-box;
          padding: var(--ui-space-24, 24px) var(--ui-space-20, 20px) var(--ui-space-88, 88px);

          .preview-audio-card {
            width: min(var(--ui-layout-560, 560px), 100%);
            padding: var(--ui-space-22, 22px);
            box-sizing: border-box;
            border: 1px solid var(--card-border-color);
            border-radius: 16px;
            background: var(--card-background);
            box-shadow: var(--surface-card-shadow);
          }

          .preview-audio-summary {
            display: flex;
            align-items: center;
            gap: var(--ui-space-14, 14px);
            min-width: 0;
            margin-bottom: var(--ui-space-18, 18px);
          }

          .preview-audio-artwork {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            justify-content: center;
            width: var(--ui-layout-64, 64px);
            height: var(--ui-layout-64, 64px);
            border: 1px solid var(--resource-file-color);
            border-radius: 18px;
            background: color-mix(in srgb, var(--resource-file-color) 10%, var(--card-background));
          }

          .preview-audio-meta {
            display: flex;
            flex-direction: column;
            gap: var(--ui-space-6, 6px);
            min-width: 0;
          }

          .preview-audio-name {
            overflow: hidden;
            color: var(--text-color);
            font-size: var(--ui-font-15, 15px);
            font-weight: 650;
            text-overflow: ellipsis;
            white-space: nowrap;
          }

          .preview-audio-format {
            color: var(--desc-color);
            font-size: var(--ui-font-12, 12px);
            font-weight: 600;
          }

          .preview-audio {
            display: block;
            width: 100%;
            accent-color: var(--resource-file-color);
          }
        }

        .preview-image-container {
          --file-preview-image-padding-x: var(--ui-space-24, 24px);
          --file-preview-image-padding-top: var(--ui-space-24, 24px);
          --file-preview-image-padding-bottom: var(--ui-space-86, 86px);

          width: 100%;
          height: 100%;
          min-width: 0;
          min-height: 0;
          box-sizing: border-box;
          overflow: auto;
          overscroll-behavior: contain;
          touch-action: pan-x pan-y;
          -webkit-overflow-scrolling: touch;

          &.is-scrollable {
            cursor: grab;
          }

          &.is-dragging {
            cursor: grabbing;
          }

          .preview-image-stage {
            position: relative;
            display: grid;
            place-items: center;
            min-width: 100%;
            min-height: 100%;
            padding: var(--file-preview-image-padding-top) var(--file-preview-image-padding-x)
              var(--file-preview-image-padding-bottom);
            box-sizing: border-box;
          }

          .preview-image {
            display: block;
            max-width: none;
            max-height: none;
            object-fit: contain;
            border-radius: 4px;
            transform-origin: center;
            pointer-events: auto;
            box-shadow: 0 10px 30px color-mix(in srgb, #000 14%, transparent);
          }
        }

        .office-preview-container {
          width: 100%;
          height: 100%;
          background: var(--background-color);
          position: absolute;
          top: 0;
          left: 0;

          .office-preview {
            width: 100%;
            height: 100%;
            border: none;
          }
        }

        .text-preview-container {
          position: relative;

          .text-truncated {
            padding: var(--ui-space-4, 4px) var(--ui-space-16, 16px);
            color: var(--desc-color);
          }

          width: 100%;
          height: 100%;
          display: flex;
          flex-direction: column;
          background: var(--background-color);

          .text-toolbar {
            padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
            border-bottom: 1px solid var(--card-border-color);
            background: var(--menu-body-bg-color, var(--background-color));

            .text-toolbar-actions {
              display: flex;
              align-items: center;
              gap: var(--ui-space-10, 10px);
            }

            .toolbar-btn {
              display: flex;
              align-items: center;
              justify-content: center;
              width: var(--ui-layout-28, 28px);
              padding: 0;
            }

            .text-info {
              color: var(--desc-color);
              font-size: var(--ui-font-12, 12px);
            }
          }

          .preview-text {
            flex: 1;
            margin: 0;
            padding: 16px 16px 86px;
            overflow: auto;
            background: var(--pre-bg-color);
            font-family: 'Monaco', 'Menlo', 'Consolas', 'Ubuntu Mono', monospace;
            font-size: 14px;
            line-height: 1.5;
            color: var(--text-color);
            outline: none;
          }

          .text-wrap {
            white-space: pre-wrap;
            word-wrap: break-word;
          }

          .text-no-wrap {
            white-space: pre;
            overflow-x: auto;
          }
        }

        .unsupported-preview {
          text-align: center;
          padding: var(--ui-space-60, 60px) var(--ui-space-40, 40px) var(--ui-space-104, 104px);

          .unsupported-icon {
            color: var(--desc-color);
            margin-bottom: var(--ui-space-24, 24px);
          }

          h3 {
            margin-bottom: var(--ui-space-12, 12px);
            color: var(--text-color);
          }

          p {
            color: var(--desc-color);
            margin-bottom: var(--ui-space-24, 24px);
            max-width: var(--ui-layout-300, 300px);
            margin-left: auto;
            margin-right: auto;
          }
        }
      }
    }

    .preview-controls {
      position: absolute;
      left: 50%;
      bottom: max(var(--ui-space-18, 18px), env(safe-area-inset-bottom));
      z-index: 25;
      display: flex;
      align-items: center;
      gap: var(--ui-space-6, 6px);
      max-width: calc(100% - var(--ui-layout-28, 28px));
      padding: var(--ui-space-7, 7px);
      box-sizing: border-box;
      overflow-x: auto;
      border: 1px solid color-mix(in srgb, var(--card-border-color) 86%, transparent);
      border-radius: 14px;
      background: color-mix(in srgb, var(--menu-body-bg-color, var(--background-color)) 88%, transparent);
      box-shadow: 0 10px 30px color-mix(in srgb, #000 18%, transparent);
      backdrop-filter: blur(16px) saturate(1.25);
      transform: translateX(-50%);
      scrollbar-width: none;

      &::-webkit-scrollbar {
        display: none;
      }

      .preview-control-group {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        gap: var(--ui-space-4, 4px);
      }

      .control-divider {
        flex: 0 0 auto;
        width: 1px;
        height: var(--ui-layout-20, 20px);
        margin: 0 var(--ui-space-2, 2px);
        background: var(--card-border-color);
      }

      .action-btn {
        width: var(--ui-layout-30, 30px);
        min-width: var(--ui-layout-30, 30px);
        height: var(--ui-layout-30, 30px);
        padding: 0;
        border-radius: 9px;
        &:enabled {
          color: var(--text-color);
        }
        &:disabled {
          background: transparent;
        }
      }

      .preview-control-group .action-btn.text-edit-btn {
        width: auto;
        gap: var(--ui-space-5, 5px);
        padding-inline: var(--ui-space-10, 10px);
        font-weight: 600;
      }

      .zoom-value-btn {
        width: var(--ui-layout-54, 54px);
        min-width: var(--ui-layout-54, 54px);
        color: var(--desc-color);
        font-variant-numeric: tabular-nums;
      }

      .next-icon {
        transform: rotate(180deg);
      }
    }
  }

  .markdown-container {
    flex: 1;
    margin: 0;
    padding: 16px 16px 86px;
    overflow: auto;
    color: var(--text-color);
    line-height: 1.7;
    outline: none;

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4),
    :deep(h5),
    :deep(h6) {
      margin: 0.9em 0 0.5em;
      color: var(--text-color);
      font-weight: 600;
    }

    :deep(p),
    :deep(ul),
    :deep(ol),
    :deep(blockquote) {
      margin: 0.7em 0;
    }

    :deep(blockquote) {
      border-left: 4px solid #d9d9d9;
      padding-left: 12px;
      color: var(--desc-color);
    }

    :deep(code) {
      background: var(--pre-bg-color);
      padding: 2px 6px;
      border-radius: 4px;
      font-family: 'Monaco', 'Menlo', 'Consolas', 'Ubuntu Mono', monospace;
      font-size: 13px;
    }

    :deep(pre) {
      border-radius: 8px;
      padding: 12px;
      overflow: auto;
    }

    :deep(pre code) {
      background: transparent;
      padding: 0;
    }

    :deep(a) {
      color: var(--primary-color);
      text-decoration: underline;
    }

    :deep(img) {
      max-width: 100%;
      height: auto;
    }
  }

  @media (max-width: 767px) {
    .header-fullscreen-btn {
      display: none;
    }
  }

  @media (max-width: 600px) {
    .fullscreen-preview {
      grid-template-rows: 44px minmax(0, 1fr);

      .preview-header {
        grid-template-columns: minmax(0, 1fr) auto;
        padding: 0 var(--ui-space-10, 10px);

        .preview-title {
          grid-column: 1;
          justify-content: flex-start;
        }

        .preview-actions {
          grid-column: 2;

          .action-btn {
            width: var(--ui-layout-40, 40px);
            height: var(--ui-layout-40, 40px);
            border-radius: 11px;
          }
        }
      }

      .preview-content {
        .preview-main .preview-image-container {
          --file-preview-image-padding-x: 14px;
          --file-preview-image-padding-top: 14px;
          --file-preview-image-padding-bottom: 78px;
        }

        .preview-main .preview-audio-container {
          padding: 14px 12px 76px;

          .preview-audio-card {
            padding: 16px;
            border-radius: 13px;
          }

          .preview-audio-artwork {
            width: 54px;
            height: 54px;
            border-radius: 15px;
          }
        }

        .preview-controls {
          bottom: max(10px, env(safe-area-inset-bottom));
          max-width: calc(100% - 16px);
          padding: 6px;
          border-radius: 13px;

          .action-btn {
            width: 40px;
            min-width: 40px;
            height: 40px;
            border-radius: 11px;
          }

          .zoom-value-btn {
            width: 58px;
            min-width: 58px;
          }
        }
      }

      &.html-fullscreen-mode {
        grid-template-rows: 40px minmax(0, 1fr);
      }
    }
  }
</style>

<style>
  ::highlight(preview-find-match) {
    background-color: rgb(97 92 237 / 28%);
  }

  ::highlight(preview-find-current) {
    background-color: var(--primary-color, #615ced);
    color: #fff;
  }
</style>
