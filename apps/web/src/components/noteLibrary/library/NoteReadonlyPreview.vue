<template>
  <section class="note-readonly-preview" :class="{ 'is-reference': variant === 'reference' }" aria-live="polite">
    <header v-if="variant !== 'reference'" class="note-readonly-preview__header">
      <div class="note-readonly-preview__heading">
        <nav class="note-readonly-preview__breadcrumb" :aria-label="t('note.currentDirectory')">
          <BButton
            type="ghost"
            class="note-readonly-preview__return"
            :icon-only="returnIconOnly"
            :title="t('note.backToScope', { target: returnLabel })"
            :aria-label="t('note.backToScope', { target: returnLabel })"
            @click="emit('closePreview')"
          >
            <SvgIcon :src="icon.noteDetail.back" size="16" aria-hidden="true" />
            <span v-if="!returnIconOnly" class="text-hidden">{{ returnLabel }}</span>
          </BButton>
          <span class="note-readonly-preview__divider" aria-hidden="true"></span>
          <template v-for="item in parentBreadcrumb" :key="item.id">
            <BButton
              size="small"
              class="note-readonly-preview__crumb"
              :title="item.title || t('note.untitled')"
              @click="emit('openPage', item)"
            >
              {{ item.title || t('note.untitled') }}
            </BButton>
            <SvgIcon class="note-readonly-preview__crumb-separator" :src="icon.noteTree.chevron" size="12" aria-hidden="true" />
          </template>
          <strong class="note-readonly-preview__current text-hidden" :title="displayNote.title">{{ displayNote.title || t('note.untitled') }}</strong>
        </nav>
      </div>

      <div class="note-readonly-preview__actions">
        <BCheckbox
          v-if="batchMode"
          class="note-readonly-preview__select"
          controlled
          :checked="selected"
          :disabled="selectionDisabled"
          @change="emit('selectNote', $event)"
        >
          {{ t(selected ? 'note.pageSelected' : 'note.selectThisPage') }}
        </BCheckbox>
        <BDropdown v-if="menuOptions.length" trigger="click" align="right" :menu-options="menuOptions">
          <BButton type="ghost" class="note-readonly-preview__more" :aria-label="t('common.more')">
            <SvgIcon :src="icon.common.more" size="17" aria-hidden="true" />
          </BButton>
        </BDropdown>
        <BButton type="primary" class="note-readonly-preview__edit" @click="emit('edit')">
          <SvgIcon :src="icon.card_edit" size="16" aria-hidden="true" />
          {{ t('common.edit') }}
        </BButton>
      </div>
    </header>

    <div ref="readingPaneRef" class="note-readonly-preview__body">
      <div
        ref="previewScrollRef"
        v-auto-scrollbar
        class="note-readonly-preview__scroll"
        @wheel.passive="releaseOutlineNavigation"
        @touchstart.passive="releaseOutlineNavigation"
        @pointerdown="releaseOutlineNavigation"
        @keydown="handleOutlineNavigationKey"
      >
        <div v-if="loading" class="note-readonly-preview__loading">
          <BLoading inline loading :title="t('common.loading')" />
        </div>
        <template v-else-if="error">
          <div class="note-readonly-preview__error">
            <strong>{{ t('common.requestFailed') }}</strong>
            <BButton size="small" @click="loadPreview">{{ t('common.retry') }}</BButton>
          </div>
        </template>
        <article v-else class="note-readonly-preview__article">
          <div v-if="variant === 'library'" class="note-readonly-preview__title-row">
            <h2>{{ displayNote.title || t('note.untitled') }}</h2>
            <InboxPendingBadge v-if="previewPending" />
            <BButton
              v-if="childCount > 0"
              class="note-readonly-preview__child-count"
              :aria-label="t('note.browseChildPages')"
              @click="emit('browseChildren')"
            >
              {{ t('note.childPagesCount', { count: childCount }) }}
              <SvgIcon :src="icon.arrow_right" size="13" aria-hidden="true" />
            </BButton>
            <div class="note-readonly-preview__meta" :class="{ 'is-compact': bookmark.isMobile }">
              <NoteFormatBadge :type="displayNote.type" expanded />
              <NoteInlineTags v-if="previewTags.length" :tags="previewTags" :compact="bookmark.isMobile" />
              <span v-if="displayTime && !bookmark.isMobile" class="note-readonly-preview__time">{{ displayTime }}</span>
            </div>
          </div>
          <DrawingNoteEditor
            v-if="displayNote.type === 'drawing'"
            class="note-readonly-preview__drawing"
            :content="String(displayNote.content || '')"
            :title="String(displayNote.title || '')"
            :note-id="String(displayNote.id || noteId)"
            readonly
            @ready="centerDrawingPreview"
          />
          <div
            v-else-if="previewHtml"
            ref="previewContentRef"
            class="note-readonly-preview__content note-rich-content is-image-preview-enabled"
            @click="handlePreviewContentActivation"
            @keydown="handlePreviewImageActivation"
            v-html="previewHtml"
            v-mermaid
          ></div>
          <p v-else class="note-readonly-preview__empty">{{ t('common.none') }}</p>
        </article>
      </div>
      <ContentSelectionMenu
        v-if="readingSelection && !loading && !error && previewContentRef"
        :key="noteId"
        :workspace="readingPaneRef"
        :viewport="previewScrollRef"
        :content="previewContentRef"
        :source="{ type: 'note', id: noteId }"
      />
    </div>

    <BModal
      v-model:visible="resourcePreviewVisible"
      :title="t('note.resourceMention.resourceActionsTitle')"
      width="var(--ui-layout-360, 360px)"
      :show-footer="false"
      @close="closeResourcePreview"
    >
      <div v-if="resourcePreview" class="note-readonly-preview__resource-preview">
        <ResourceReferenceSummary
          :type="resourcePreview.ref.type"
          :type-label="resourcePreviewType"
          :title="resourcePreviewTitle"
          :status="resourcePreviewStatus"
          :unavailable="resourcePreviewState?.available === false"
        />
        <div class="note-readonly-preview__resource-actions">
          <template v-if="resourcePreview.ref.type === 'file'">
            <BButton
              type="primary"
              :loading="inlineFilePreviewLoading"
              :disabled="!resourcePreviewCanOpen"
              @click="openReferencedFileInlinePreview"
            >
              {{ t('note.resourceMention.previewHere') }}
            </BButton>
            <BButton :disabled="!resourcePreviewCanOpen || inlineFilePreviewLoading" @click="openResourcePreviewTarget">
              {{ t('note.resourceMention.openInCloudSpace') }}
            </BButton>
          </template>
          <BButton v-else type="primary" :disabled="!resourcePreviewCanOpen" @click="openResourcePreviewTarget">
            {{ resourcePreviewOpenLabel }}
          </BButton>
        </div>
      </div>
    </BModal>

    <FilePreview
      v-if="inlineFilePreviewInfo"
      v-model:visible="inlineFilePreviewVisible"
      :file-info="inlineFilePreviewInfo"
      @close="closeReferencedFileInlinePreview"
    />
  </section>
</template>

<script lang="ts" setup>
  import ContentSelectionMenu from '@/components/ContentSelectionMenu.vue';
  import ResourceReferenceSummary from '@/components/resourcePicker/ResourceReferenceSummary.vue';
  import { bookmarkStore } from '@/store';
  import NoteFormatBadge from './NoteFormatBadge.vue';
  import NoteInlineTags from '@/components/noteLibrary/NoteInlineTags.vue';
  import { useNoteTags } from '@/composables/useNoteTags';
  import { resolveResourceRoute } from '@/utils/resourceNavigation';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDropdown from '@/components/base/BasicComponents/BDropdown.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import InboxPendingBadge from '@/components/inbox/InboxPendingBadge.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { apiBasePost } from '@/http/request';
  import { ensureDrawingThumbnail } from '@/api/drawingThumbnail';
  import { consumeNoteDetail, invalidateNoteDetailPrefetch } from '@/api/noteDetailPrefetch';
  import { resolveNoteResourceRefs, type ResolvedResourceReference } from '@/api/noteReferences';
  import { openBookmarkUrl } from '@/utils/openBookmark';
  import { useUserStore } from '@/store';
  import { useNoteCodeHighlight } from '@/composables/useNoteCodeHighlight';
  import { normalizeNoteContentResourceUrls, noteContentToHtml } from '@/utils/common';
  import {
    collectResourceRefsFromHtml,
    parseResourceHref,
    presentResourceReferenceChips,
    readResourceHrefPage,
    resourceRefKey,
    type ResourceRef,
  } from '@/utils/noteResourceRefs';
  import { rememberPdfPage } from '@/utils/pdfExcerptHandoff';
  import { handleNoteContentImagePreviewEvent, prepareNoteContentPreviewImages } from '@/utils/noteImagePreview';
  import { normalizeReferencedFilePreviewInfo, type ReferencedFilePreviewInfo } from '@/utils/noteResourceNavigation';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { scrollCenterIntoContainer, scrollIntoContainer } from '@/utils/scrolling';
  import { openContentLinkInNewWindow } from '@/utils/contentLinks';
  import { handleNoteAnchorActivation } from '@/utils/noteAnchors';
  import { resolveAiSourceNavigation, type AiSource, type AiSourceTarget } from '@/utils/aiSourceNavigation';

  const FilePreview = defineAsyncComponent(() => import('@/components/FilePreview.vue'));
  const DrawingNoteEditor = defineAsyncComponent(
    () => import('@/components/noteLibrary/drawing/DrawingNoteEditor.vue'),
  );

  interface PreviewBreadcrumbItem {
    id: string;
    title?: string;
  }

  interface PreviewMenuOption {
    key?: string;
    label?: string;
    icon?: string;
    danger?: boolean;
    divider?: boolean;
    function?: () => void;
  }

  interface NoteOutlineItem {
    id?: string;
    text: string;
    level: number;
  }

  interface PreviewOutlineTarget {
    id: string;
    requestId: number;
  }

  const props = withDefaults(
    defineProps<{
      noteId: string;
      returnLabel?: string;
      returnIconOnly?: boolean;
      readingSelection?: boolean;
      batchMode?: boolean;
      selected?: boolean;
      selectionDisabled?: boolean;
      seed?: Record<string, any> | null;
      breadcrumb?: PreviewBreadcrumbItem[];
      childCount?: number;
      menuOptions?: PreviewMenuOption[];
      outlineTarget?: PreviewOutlineTarget | null;
      /** reference：编辑页参考栏，只保留正文；正文里的笔记与文件链接交给参考栏切换。 */
      variant?: 'library' | 'reference';
    }>(),
    {
      seed: null,
      breadcrumb: () => [],
      childCount: 0,
      menuOptions: () => [],
      outlineTarget: null,
      variant: 'library',
    },
  );
  const emit = defineEmits<{
    selectNote: [checked: boolean];
    closePreview: [];
    openPage: [page: PreviewBreadcrumbItem];
    edit: [];
    browseChildren: [];
    breadcrumbResolved: [payload: { noteId: string; items: PreviewBreadcrumbItem[] }];
    detailResolved: [payload: { noteId: string; detail: Record<string, any> }];
    unavailable: [noteId: string];
    pendingState: [pending: boolean];
    outlineChange: [headings: NoteOutlineItem[]];
    outlineActiveChange: [id: string | null];
    openReference: [ref: { type: 'note' | 'file'; id: string }];
  }>();
  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const detail = ref<Record<string, any>>({});
  const previewHtml = ref('');
  const previewSourceHtml = ref('');
  const previewContentRef = ref<HTMLElement | null>(null);
  useNoteCodeHighlight(previewContentRef, previewHtml);
  const readingPaneRef = ref<HTMLElement | null>(null);
  const previewScrollRef = ref<HTMLElement | null>(null);
  const resolvedResourceRefs = ref<ResolvedResourceReference[]>([]);
  const resourcePreviewVisible = ref(false);
  const resourcePreview = ref<{ ref: ResourceRef; title: string } | null>(null);
  const inlineFilePreviewVisible = ref(false);
  const inlineFilePreviewLoading = ref(false);
  const inlineFilePreviewInfo = ref<ReferencedFilePreviewInfo | null>(null);
  const loading = ref(false);
  const error = ref(false);
  let requestSeq = 0;
  let resourceResolveSeq = 0;
  let inlineFilePreviewRequestId = 0;
  const previewHeadingElements = new Map<string, HTMLElement>();
  let outlineSpyRoot: HTMLElement | null = null;
  let outlineSpyFrame = 0;
  let outlineNavigationActive = false;
  let outlineNavigationTimer = 0;

  function releaseOutlineNavigation() {
    outlineNavigationActive = false;
    window.clearTimeout(outlineNavigationTimer);
  }

  function handleOutlineNavigationKey(event: KeyboardEvent) {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
      releaseOutlineNavigation();
    }
  }

  function deferOutlineNavigationRelease() {
    window.clearTimeout(outlineNavigationTimer);
    // 滚动停止后解除锁定；兼容没有 scrollend 的 WebView。
    outlineNavigationTimer = window.setTimeout(releaseOutlineNavigation, 200);
  }
  let drawingCenterFrame = 0;

  const { tags: previewTags } = useNoteTags(
    () => props.noteId,
    () => props.seed?.tags ?? props.seed?.tagList,
  );
  const displayNote = computed(() => ({ ...(props.seed || {}), ...detail.value }));
  // 操作成功后父级会立即更新 seed；优先使用它，避免刚加载的详情副本把新状态覆盖回去。
  const previewPending = computed(() => Boolean(props.seed?.isPending ?? detail.value.isPending));
  const parentBreadcrumb = computed(() => props.breadcrumb.filter((item) => item.id !== props.noteId));
  const displayTime = computed(() => String(displayNote.value.updateTime || displayNote.value.createTime || '').trim());

  function resolvedResourceRef(ref: ResourceRef) {
    return resolvedResourceRefs.value.find((item) => item.type === ref.type && item.id === ref.id);
  }

  const resourcePreviewState = computed(() => {
    const preview = resourcePreview.value;
    return preview ? resolvedResourceRef(preview.ref) || null : null;
  });
  const resourcePreviewTitle = computed(() => {
    const preview = resourcePreview.value;
    if (!preview) return '';
    return resourcePreviewState.value?.title || preview.title || preview.ref.id;
  });
  const resourcePreviewType = computed(() => {
    const type = resourcePreview.value?.ref.type;
    return type ? t(`ai.sourceTypes.${type}`) : '';
  });
  const resourcePreviewCanOpen = computed(() => {
    const preview = resourcePreview.value;
    const state = resourcePreviewState.value;
    if (!preview || !state?.available) return false;
    return preview.ref.type !== 'bookmark' || Boolean(state.url);
  });
  const resourcePreviewStatus = computed(() => {
    const preview = resourcePreview.value;
    const state = resourcePreviewState.value;
    if (!preview || !state || (preview.ref.type === 'bookmark' && !state.url)) {
      return t('note.resourceMention.checkingResource');
    }
    return state.available ? t('note.resourceMention.resourceReady') : t('note.resourceMention.resourceUnavailable');
  });
  const resourcePreviewOpenLabel = computed(() => {
    const type = resourcePreview.value?.ref.type;
    if (type === 'bookmark') return t('note.resourceMention.openWebsite');
    if (type === 'file') return t('note.resourceMention.openFile');
    if (type === 'todo') return t('note.resourceMention.openTodo');
    if (type === 'tag') return t('note.resourceMention.openTag');
    return t('note.resourceMention.openNote');
  });

  function handlePreviewImageActivation(event: MouseEvent | KeyboardEvent) {
    if (handlePreviewAnchorActivation(event)) return;
    handleNoteContentImagePreviewEvent(event);
  }

  function handlePreviewAnchorActivation(event: Event) {
    return handleNoteAnchorActivation(event, previewContentRef.value, (destination) => {
      if (previewScrollRef.value) scrollIntoContainer(previewScrollRef.value, destination, 8);
    });
  }

  function handlePreviewContentActivation(event: MouseEvent) {
    if (handlePreviewAnchorActivation(event)) return;
    if (handleNoteContentImagePreviewEvent(event)) return;
    const target = event.target;
    const anchor = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href]') : null;
    const ref = anchor ? parseResourceHref(anchor.getAttribute('href')) : null;
    if (!ref || !anchor) return openContentLinkInNewWindow(event);
    event.preventDefault();
    event.stopPropagation();
    if (props.variant === 'reference' && (ref.type === 'note' || ref.type === 'file')) {
      // PDF 摘录的来源链接带页码：换到这个文件时从摘录所在页开始。
      const page = ref.type === 'file' ? readResourceHrefPage(anchor.getAttribute('href')) : null;
      if (page) rememberPdfPage(ref.id, page);
      emit('openReference', { type: ref.type, id: ref.id });
      return;
    }
    resourcePreview.value = {
      ref,
      title: String(anchor.textContent || '').trim() || ref.id,
    };
    resourcePreviewVisible.value = true;
  }

  function closeResourcePreview() {
    inlineFilePreviewRequestId += 1;
    inlineFilePreviewLoading.value = false;
    resourcePreviewVisible.value = false;
    resourcePreview.value = null;
  }

  async function navigateResourceRef(ref: ResourceRef) {
    const state = resolvedResourceRef(ref);
    if (!state?.available || (ref.type === 'bookmark' && !state.url)) {
      message.warning(t('note.resourceMention.resourceUnavailable'));
      return;
    }
    if (ref.type === 'todo' || ref.type === 'tag') {
      const target = resolveResourceRoute(ref);
      if (target) await router.push(target);
      return;
    }
    const source: AiSource = {
      type: ref.type,
      id: ref.id,
      title: state.title || ref.id,
      url: state.url,
      target: state.navigation?.target as AiSourceTarget | undefined,
      fileId: state.navigation?.fileId,
    };
    const navigation = resolveAiSourceNavigation(source);
    if (navigation.kind === 'external') {
      if (ref.type === 'bookmark') openBookmarkUrl(navigation.url, { resourceId: ref.id, forceNewTab: true });
      else window.open(navigation.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (navigation.kind === 'internal') await router.push(navigation.target);
  }

  async function openResourcePreviewTarget() {
    const preview = resourcePreview.value;
    if (!preview) return;
    if (!resourcePreviewCanOpen.value) {
      message.warning(resourcePreviewStatus.value);
      return;
    }
    await closeCurrentMobileOverlayThen(closeResourcePreview, () => navigateResourceRef(preview.ref));
  }

  async function openReferencedFileInlinePreview() {
    const preview = resourcePreview.value;
    if (!preview || preview.ref.type !== 'file' || inlineFilePreviewLoading.value) return;
    if (!resourcePreviewCanOpen.value) {
      message.warning(resourcePreviewStatus.value);
      return;
    }
    const expectedRefKey = resourceRefKey(preview.ref);
    const requestId = ++inlineFilePreviewRequestId;
    inlineFilePreviewLoading.value = true;
    try {
      const res = await apiBasePost('/api/file/getFileInfo', { id: preview.ref.id }, { silent: true });
      const currentPreview = resourcePreview.value;
      if (
        requestId !== inlineFilePreviewRequestId ||
        !resourcePreviewVisible.value ||
        !currentPreview ||
        resourceRefKey(currentPreview.ref) !== expectedRefKey
      ) {
        return;
      }
      const fileInfo =
        res?.status === 200 ? normalizeReferencedFilePreviewInfo(res.data, { id: preview.ref.id }) : null;
      if (!fileInfo) {
        message.warning(t('note.resourceMention.resourceUnavailable'));
        return;
      }
      await closeCurrentMobileOverlayThen(closeResourcePreview, () => {
        inlineFilePreviewInfo.value = fileInfo;
        inlineFilePreviewVisible.value = true;
      });
    } catch {
      if (requestId === inlineFilePreviewRequestId) {
        message.warning(t('note.resourceMention.resourceUnavailable'));
      }
    } finally {
      if (requestId === inlineFilePreviewRequestId) inlineFilePreviewLoading.value = false;
    }
  }

  function closeReferencedFileInlinePreview() {
    inlineFilePreviewVisible.value = false;
    inlineFilePreviewInfo.value = null;
  }

  function clearPreviewOutline() {
    releaseOutlineNavigation();
    previewHeadingElements.clear();
    emit('outlineChange', []);
    emit('outlineActiveChange', null);
  }

  function updateActivePreviewHeading() {
    if (outlineNavigationActive) return;
    const root = previewScrollRef.value;
    if (!root || !previewHeadingElements.size) {
      emit('outlineActiveChange', null);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const anchor = rootRect.top + Math.min(80, Math.max(16, rootRect.height * 0.16));
    let activeId: string | null = null;
    for (const [id, element] of previewHeadingElements) {
      if (element.getBoundingClientRect().top <= anchor) activeId = id;
      else break;
    }
    emit('outlineActiveChange', activeId || previewHeadingElements.keys().next().value || null);
  }

  function scheduleActivePreviewHeading() {
    if (outlineNavigationActive) {
      deferOutlineNavigationRelease();
      return;
    }
    if (outlineSpyFrame) return;
    outlineSpyFrame = window.requestAnimationFrame(() => {
      outlineSpyFrame = 0;
      updateActivePreviewHeading();
    });
  }

  function setupPreviewOutlineSpy() {
    const root = previewScrollRef.value;
    if (outlineSpyRoot === root) return;
    outlineSpyRoot?.removeEventListener('scroll', scheduleActivePreviewHeading);
    window.removeEventListener('resize', scheduleActivePreviewHeading);
    outlineSpyRoot = root;
    outlineSpyRoot?.addEventListener('scroll', scheduleActivePreviewHeading, { passive: true });
    if (outlineSpyRoot) window.addEventListener('resize', scheduleActivePreviewHeading, { passive: true });
  }

  function preparePreviewContentTables(root: HTMLElement | null) {
    if (!root) return;
    root.querySelectorAll<HTMLTableElement>('table').forEach((table) => {
      if (table.parentElement?.classList.contains('ln-rich-table-scroll')) return;
      const scrollContainer = document.createElement('div');
      scrollContainer.className = 'ln-rich-table-scroll';
      table.before(scrollContainer);
      scrollContainer.append(table);
    });
  }

  async function decoratePreviewContent(parentRequestSeq: number) {
    await nextTick();
    if (parentRequestSeq !== requestSeq) return;
    preparePreviewContentTables(previewContentRef.value);
    prepareNoteContentPreviewImages(previewContentRef.value, t('noteDetail.editor.imagePreview'));
    setupPreviewOutlineSpy();
    previewHeadingElements.clear();
    const headings = previewContentRef.value
      ? Array.from(previewContentRef.value.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')).filter((heading) =>
          Boolean(String(heading.textContent || '').trim()),
        )
      : [];
    const outline = headings.map((heading, index) => {
      const id = `preview:${props.noteId}:${index}`;
      previewHeadingElements.set(id, heading);
      return {
        id,
        text: String(heading.textContent || '').trim(),
        level: Number(heading.tagName.slice(1)) || 1,
      };
    });
    emit('outlineChange', outline);
    updateActivePreviewHeading();
  }

  function centerDrawingPreview() {
    const seq = requestSeq;
    if (drawingCenterFrame) window.cancelAnimationFrame(drawingCenterFrame);
    void nextTick(() => {
      if (seq !== requestSeq) return;
      drawingCenterFrame = window.requestAnimationFrame(() => {
        drawingCenterFrame = 0;
        if (seq !== requestSeq || displayNote.value.type !== 'drawing') return;
        const root = previewScrollRef.value;
        const page = root?.querySelector<HTMLElement>('.drawing-page');
        if (!root || !page) return;
        scrollCenterIntoContainer(root, page, 'auto');
      });
    });
  }

  async function resolvePreviewResourceRefs(html: string, parentRequestSeq: number) {
    const refs = collectResourceRefsFromHtml(html).slice(0, 100);
    const seq = ++resourceResolveSeq;
    resolvedResourceRefs.value = [];
    if (!refs.length) return;
    try {
      const resolved = await resolveNoteResourceRefs(refs);
      if (seq !== resourceResolveSeq || parentRequestSeq !== requestSeq || html !== previewSourceHtml.value) return;
      resolvedResourceRefs.value = resolved;
      previewHtml.value = presentResourceReferenceChips(html, resolved, {
        unavailableLabel: (snapshotTitle) => t('note.resourceRefUnavailable', { title: snapshotTitle }),
      });
      void decoratePreviewContent(parentRequestSeq);
    } catch {
      // 引用解析失败时保留正文，但不允许未经归属校验的链接直接导航。
    }
  }

  async function loadPreview() {
    const noteId = String(props.noteId || '').trim();
    if (!noteId) return;
    const seq = ++requestSeq;
    if (drawingCenterFrame) {
      window.cancelAnimationFrame(drawingCenterFrame);
      drawingCenterFrame = 0;
    }
    loading.value = true;
    error.value = false;
    detail.value = {};
    previewHtml.value = '';
    previewSourceHtml.value = '';
    resolvedResourceRefs.value = [];
    resourceResolveSeq += 1;
    clearPreviewOutline();
    closeResourcePreview();
    closeReferencedFileInlinePreview();
    try {
      const detailResult = await consumeNoteDetail(user, noteId);
      if (seq !== requestSeq) return;
      if (detailResult.status !== 200 || !detailResult.data) {
        invalidateNoteDetailPrefetch(user, noteId);
        error.value = true;
        if ([403, 404].includes(Number(detailResult.status))) emit('unavailable', noteId);
        return;
      }
      const { breadcrumb: bundledBreadcrumb, ...detailRecord } = detailResult.data;
      detail.value = detailRecord;
      emit('detailResolved', { noteId, detail: detailRecord });
      emit('breadcrumbResolved', {
        noteId,
        items: Array.isArray(bundledBreadcrumb) ? bundledBreadcrumb : [],
      });
      if (Object.prototype.hasOwnProperty.call(detailRecord, 'isPending')) {
        emit('pendingState', Boolean(detailRecord.isPending));
      }
      if (detailRecord.type === 'drawing') {
        if (String(detailRecord.createBy || '') === String(user.id || '')) {
          // 桌面卡片点击进入的是本组件而非 NoteDetail；这里同样用已经加载的完整 scene
          // 静默补齐准确缩略图，避免旧笔记一直只能回退到会抽样的列表预览。
          void ensureDrawingThumbnail(
            String(detailRecord.id || noteId),
            Math.max(1, Number(detailRecord.revision || 1)),
            String(detailRecord.content || ''),
          ).catch(() => false);
        }
        return;
      }
      const normalizedContent = normalizeNoteContentResourceUrls(String(detailRecord.content || ''));
      const renderedHtml = await noteContentToHtml(normalizedContent, detailRecord.type);
      if (seq !== requestSeq) return;
      previewSourceHtml.value = renderedHtml;
      previewHtml.value = presentResourceReferenceChips(renderedHtml, [], {
        unavailableLabel: (snapshotTitle) => t('note.resourceRefUnavailable', { title: snapshotTitle }),
      });
      void resolvePreviewResourceRefs(renderedHtml, seq);
    } catch (cause: any) {
      if (seq === requestSeq) {
        error.value = true;
        const status = Number(cause?.response?.status ?? cause?.status);
        if ([403, 404].includes(status)) emit('unavailable', noteId);
      }
    } finally {
      if (seq === requestSeq) {
        loading.value = false;
        void decoratePreviewContent(seq);
      }
    }
  }

  watch(() => props.noteId, loadPreview, { immediate: true });
  watch(
    () => props.outlineTarget,
    (target) => {
      if (!target?.id) return;
      const heading = previewHeadingElements.get(target.id);
      const root = previewScrollRef.value;
      if (!heading || !root) return;
      outlineNavigationActive = true;
      deferOutlineNavigationRelease();
      emit('outlineActiveChange', target.id);
      scrollIntoContainer(root, heading, 8);
    },
  );

  onBeforeUnmount(() => {
    releaseOutlineNavigation();
    requestSeq += 1;
    resourceResolveSeq += 1;
    if (outlineSpyFrame) window.cancelAnimationFrame(outlineSpyFrame);
    if (drawingCenterFrame) window.cancelAnimationFrame(drawingCenterFrame);
    outlineSpyRoot?.removeEventListener('scroll', scheduleActivePreviewHeading);
    window.removeEventListener('resize', scheduleActivePreviewHeading);
    previewHeadingElements.clear();
  });
</script>

<style lang="less" scoped>
  .note-readonly-preview {
    min-width: 0;
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--workspace-content, var(--card-background));
  }

  .note-readonly-preview__header {
    flex: 0 0 auto;
    box-sizing: border-box;
    min-height: var(--ui-control-52, 52px);
    padding: var(--ui-space-8, 8px) var(--ui-space-16, 16px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    border-bottom: 1px solid var(--surface-border-color);
  }

  .note-readonly-preview__drawing {
    min-height: 0;
    height: auto;
  }

  .note-readonly-preview__heading {
    flex: 1 1 auto;
    min-width: 0;
  }

  .note-readonly-preview__breadcrumb,
  .note-readonly-preview__meta,
  .note-readonly-preview__title-row,
  .note-readonly-preview__actions {
    display: flex;
    align-items: center;
  }

  .note-readonly-preview__breadcrumb {
    min-width: 0;
    gap: var(--ui-space-7, 7px);
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);

    .note-readonly-preview__return {
      max-width: 42%;
      flex: 0 0 auto;
      gap: var(--ui-space-6, 6px);
      padding: 0 var(--ui-space-6, 6px);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      &:hover { color: var(--primary-color); }
    }
    .note-readonly-preview__divider {
      border-left: 1px solid var(--surface-border-color);
      height: var(--ui-space-16, 16px);
    }
    .note-readonly-preview__current {
      min-width: 0;
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 600;
    }

    .note-readonly-preview__crumb.b_btn {
      min-width: 0;
      max-width: var(--ui-layout-180, 180px);
      min-height: var(--ui-control-26, 26px);
      padding: 0;
      overflow: hidden;
      border: 0 !important;
      color: var(--desc-color);
      background: transparent !important;
      text-overflow: ellipsis;
      white-space: nowrap;

      &:hover,
      &:focus-visible {
        color: var(--resource-note-color, #00a884);
        background: transparent !important;
      }
    }

    .note-readonly-preview__crumb-separator {
      transform: rotate(-90deg);
      flex: 0 0 auto;
    }
  }

  .note-readonly-preview__title-row {
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
    margin-bottom: var(--ui-space-24, 24px);

    h2 {
      width: 100%;
      margin: 0;
      overflow-wrap: anywhere;
      color: var(--text-color);
      font-size: var(--ui-font-24, 24px);
      line-height: 1.4;
    }
  }

  .note-readonly-preview__child-count.b_btn {
    flex: 0 0 auto;
    height: var(--ui-control-30, 30px);
    padding: 0 var(--ui-space-9, 9px);
    gap: var(--ui-space-4, 4px);
    border: 1px solid var(--surface-border-color);
    border-radius: 9px;
    color: var(--resource-note-color, #00a884);
    background: var(--card-background);
    font-size: var(--ui-font-12, 12px);
  }

  .note-readonly-preview__meta {
    min-width: 0;
    flex: 0 1 auto;
    gap: var(--ui-space-10, 10px);
    margin-left: var(--ui-space-2, 2px);
    color: var(--muted-text-color, var(--desc-color));
    font-size: var(--ui-font-11, 11px);
  }

  .note-readonly-preview__meta.is-compact {
    flex: 0 0 auto;
  }

  .note-readonly-preview__time {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .note-readonly-preview__actions {
    flex: 0 0 auto;
    gap: var(--ui-space-8, 8px);
  }

  .note-readonly-preview__select {
    min-height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-10, 10px);
    border: 1px solid var(--card-border-color);
    border-radius: 8px;
    white-space: nowrap;
    box-sizing: border-box;

    &.is-checked {
      border-color: var(--primary-color);
    }
  }

  .note-readonly-preview__edit {
    min-height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-14, 14px);
  }

  .note-readonly-preview__more {
    width: var(--ui-layout-36, 36px);
    min-width: var(--ui-layout-36, 36px);
    min-height: var(--ui-control-36, 36px);
    padding: 0;
  }

  .note-readonly-preview__body {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }

  .note-readonly-preview__scroll {
    min-height: 0;
    flex: 1 1 auto;
    overflow: auto;
    padding: var(--ui-space-28, 28px) clamp(var(--ui-space-24, 24px), 4vw, var(--ui-space-56, 56px)) var(--ui-space-40, 40px);
  }

  // 参考栏宽度与视口无关，不能沿用按 vw 放大的阅读留白。
  .note-readonly-preview.is-reference .note-readonly-preview__scroll {
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px) var(--ui-space-32, 32px);
  }

  .note-readonly-preview__loading {
    min-height: 100%;
    display: grid;
    place-items: center;
  }

  .note-readonly-preview__article {
    width: min(100%, 96ch);
    margin: 0 auto;
    color: var(--text-color);
  }

  .note-readonly-preview__content {
    color: var(--text-color);
    font-size: 15px;
    line-height: 1.85;
    overflow-wrap: anywhere;

    :deep(> :first-child) {
      margin-top: 0;
    }

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4) {
      margin: 1.35em 0 0.55em;
      line-height: 1.42;
    }

    :deep(p),
    :deep(ul),
    :deep(ol),
    :deep(blockquote),
    :deep(pre) {
      margin: 0.8em 0;
    }

    :deep(img) {
      max-width: 100%;
      height: auto;
      border-radius: 8px;
    }

    :deep(img[data-ln-size]) {
      display: block;
      margin-inline: auto;
    }

    :deep(img[data-ln-size='original']) {
      width: auto;
    }

    :deep(img[data-ln-size='small']) {
      width: 40%;
    }

    :deep(img[data-ln-size='medium']) {
      width: 64%;
    }

    :deep(img[data-ln-size='large']) {
      width: 82%;
    }

    :deep(img[data-ln-size='full']) {
      width: 100%;
    }

    :deep(blockquote) {
      padding: 10px 14px;
      border-left: 3px solid var(--primary-color);
      color: var(--desc-color);
      background: var(--menu-body-bg-color);
    }

    :deep(pre) {
      max-width: 100%;
      box-sizing: border-box;
      overflow: auto;
      padding: 14px;
      border-radius: 9px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      tab-size: 4;
    }

    :deep(pre code) {
      padding: 0;
      white-space: inherit;
      overflow-wrap: inherit;
    }
  }

  .note-readonly-preview__resource-preview {
    /* ui-density-fixed: 32px 保留弹窗与视口的安全留白，内容宽度单独响应密度。 */
    min-width: min(var(--ui-layout-300, 300px), calc(90vw - 32px));
    display: grid;
    gap: var(--ui-space-14, 14px);
  }

  .note-readonly-preview__resource-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
  }

  .note-readonly-preview__error,
  .note-readonly-preview__empty {
    min-height: var(--ui-layout-180, 180px);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-12, 12px);
    color: var(--desc-color);
  }
</style>
