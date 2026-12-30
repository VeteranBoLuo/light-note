<template>
  <BDrawer
    :open="drawerOpen"
    full-screen
    panel-class="community-editor-drawer"
    :title="t(post ? 'community.feed.editPost' : 'community.feed.newPost')"
    :mobile-full-screen="isHtml"
    :mobile-page-header="isHtml"
    :close-disabled="busy || uploading || pickingResource || htmlEditor?.busy"
    :mask-closable="false"
    :keyboard="false"
    body-padding="0"
    @close="requestClose"
  >
    <template #header-leading>
      <BButton
        type="text"
        tone="muted"
        icon-only
        class="editor-back"
        :disabled="busy || uploading || pickingResource || htmlEditor?.busy"
        :aria-label="t('community.feed.back')"
        @click="requestClose()"
        ><SvgIcon :src="icon.arrow_left" size="20" aria-hidden="true"
      /></BButton>
      <BTabs
        v-if="isHtml && !post"
        variant="line"
        class="html-header-tabs"
        :options="modes"
        :active-tab="editorMode"
        @change="changeEditorMode"
      />
    </template>
    <template v-if="isHtml" #header-actions>
      <span v-if="!isMobile && htmlEditor?.hasFile && htmlEditor.hasLocalChanges" class="draft-save-state">
        {{ t(htmlEditor.saveFailed ? 'community.feed.htmlSaveFailed' :
          htmlEditor.saved ? 'community.feed.draftSaved' : 'community.feed.htmlDraftSaving') }}
      </span>
      <BButton v-if="htmlEditor?.hasFile" :type="isMobile ? 'text' : 'ghost'"
        :leading-icon="isMobile ? undefined : icon.noteDetail.toolbar.viewPreview" :disabled="htmlEditor.busy"
        @click="htmlEditor.openReader()">{{ t('community.feed.htmlFull') }}</BButton>
      <BButton v-if="!isMobile" type="primary" :disabled="!htmlEditor?.valid" @click="htmlEditor?.confirm()">
        {{ t('community.feed.publishNext') }}
      </BButton>
    </template>
    <template v-else #header-actions>
      <span v-if="!isMobile" class="draft-save-state" :class="{ 'is-problem': draftState === 'failed' }" role="status">{{
        draftHint
      }}</span>
      <BButton type="text" tone="muted" :disabled="busy" :aria-pressed="preview" @click="preview = !preview">{{
        t(preview ? 'community.feed.continueEditing' : 'community.feed.preview')
      }}</BButton>
      <BButton type="primary" class="editor-submit" :loading="busy" :disabled="Boolean(blocker)" @click="submit">{{
        t(canPublishImmediately ? 'community.feed.publishDirect' : 'community.feed.submit')
      }}</BButton>
    </template>
    <div v-if="isHtml && directPublish" class="html-workspace">
      <BTabs v-if="isMobile && !post" variant="line" :options="modes" :active-tab="editorMode" @change="changeEditorMode" />
      <CommunityHtmlEditor :key="owner" ref="htmlEditor" :mobile="isMobile" :post="post" :template-post="previewPost"
        :topics="topics" :initial-topic="initialTopic" @saved="finishHtml" />
    </div>
    <section
      v-else-if="!post?.htmlRevision"
      class="community-writing"
      :style="keyboardInset ? { paddingBottom: keyboardInset + 'px' } : undefined"
      @paste="pasteImages"
      @dragover="allowFileDrop"
      @drop="dropImages"
      @keydown.capture="historyKey"
    >
      <div
        class="writing-workspace"
        :class="{ 'is-preview': preview, 'is-split': !preview && editorMode === 'markdown' && split }"
      >
        <div class="writing-paper">
          <template v-if="!preview">
            <div class="writing-toolbar">
              <EditorToolbarV2
                minimal
                :show-image="inlineImagesEnabled"
                compact
                :mobile="isMobile"
                :ariaLabel="t('community.feed.formatToolbar')"
                v-bind="richToolbarProps"
                @action="runEditorAction"
                ><template #trailing>
                  <div class="writing-modes">
                    <BTooltip v-if="editorMode === 'markdown'" :title="t('note.mdEditPreview')">
                      <BButton
                        type="text"
                        tone="muted"
                        class="writing-split"
                        :aria-label="t('note.mdEditPreview')"
                        :aria-pressed="split"
                        @click="split = !split"
                        ><SvgIcon :src="icon.noteDetail.toolbar.viewSplit" size="17" aria-hidden="true"
                      /></BButton>
                    </BTooltip>
                    <BTabs variant="pill" :active-tab="editorMode" :options="modes" @change="changeEditorMode" />
                  </div> </template
              ></EditorToolbarV2>
            </div>
            <div v-if="inlineImagesEnabled && failedImage" class="inline-image-error" role="status">
              <span>{{
                t(
                  imageFiles.has(failedImage.publicId)
                    ? 'community.feed.imageUploadFailedShort'
                    : 'community.feed.imageReselect',
                )
              }}</span>
              <BButton
                v-if="imageFiles.has(failedImage.publicId)"
                size="small"
                :disabled="busy"
                @click="retryImage(failedImage)"
                >{{ t('community.feed.retry') }}</BButton
              >
              <BButton size="small" :disabled="busy" @click="removeInlineImage(failedImage.publicId)">{{
                t('community.feed.removeImage')
              }}</BButton>
            </div>
            <BInput
              id="feed-title"
              ref="titleInput"
              v-model:value="draft.title"
              type="textarea"
              :rows="1"
              submit-on-enter
              class="writing-title"
              :disabled="busy"
              :aria-label="t('community.feed.titleLabel')"
              :placeholder="t('community.feed.titlePlaceholder')"
              @enter="focusBody"
            />
            <div
              class="writing-body"
              @focusin="bodyCaretActive = true"
              @paste.capture="pasteBodyImages"
              @drop.capture="dropBodyImages"
            >
              <div v-if="editorMode === 'markdown'" key="markdown" class="writing-md-panes">
                <div class="writing-md-source"
                  ><MarkdownCodeMirror
                    ref="markdownEditor"
                    v-model="draft.body"
                    :readonly="busy"
                    :mobile="isMobile"
                    :locale="locale"
                    :placeholder="t('community.feed.bodyPlaceholder')"
                    @history-change="markdownHistory = $event"
                    @selection-change="refreshMarkdownState"
                    @input="refreshMarkdownState"
                    @ready="refreshMarkdownState"
                    @command="runMarkdownAction" /></div
                ><div v-if="split && !isMobile" class="writing-md-preview"
                  ><CommunityPostBody
                    v-if="inlineImagesEnabled"
                    :body="draft.body"
                    :images="activeImages"
                    hide-attachments /><CommunityMarkdown v-else :body="draft.body" /></div></div
              ><div v-else :key="'rich-' + user.currentTheme + locale"
                ><TinyMceEditorRuntime
                  license-key="gpl"
                  :model-value="richHtml"
                  :disabled="busy"
                  :init="richConfig"
                  @update:model-value="updateRichBody"
              /></div>
            </div>
            <div v-if="isMobile" class="writing-mobile-set">
              <BButton :class="{ 'is-on': topicLabel }" @click="mobileSettings = true"
                ># {{ topicLabel || t('community.feed.chooseTopic') }}</BButton
              >
              <BButton
                v-if="resourcesEnabled || attachmentImages.length"
                @click="
                  draft.resources.length || attachmentImages.length ? (mobileSettings = true) : (pickingResource = true)
                "
                ><SvgIcon :src="icon.resource.note" size="15" aria-hidden="true" />{{
                  draft.resources.length
                    ? t('community.feed.resourcesAttached', { count: draft.resources.length })
                    : t('community.feed.attachResource')
                }}</BButton
              >
            </div>
          </template>
          <div v-else class="writing-preview"><CommunityPostCard :post="previewPost" preview /></div>
          <div class="writing-status">
            <span v-if="problem" class="is-problem" role="alert">{{ t('community.feed.' + problem) }}</span>
            <span v-else-if="blocker" :class="{ 'is-problem': !uploading }" role="status">{{
              t('community.feed.' + blocker)
            }}</span>
            <span v-else-if="isMobile" :class="{ 'is-problem': draftState === 'failed' }" role="status">{{ draftHint }}</span>
            <span v-else-if="!preview && inlineImagesEnabled">{{ t('community.feed.editorImageHint') }}</span>
            <span class="writing-count" :class="{ 'is-problem': bodyLength > 4000 }">{{ bodyLength }} / 4000</span>
          </div>
        </div>
        <aside v-if="!isMobile && !preview" class="writing-materials"
          ><CommunityPublishMaterials v-bind="materialProps" v-on="materialEvents"
        /></aside>
      </div>
    </section>
    <BDrawer
      v-if="isMobile"
      :open="mobileSettings"
      placement="bottom"
      show-handle
      height="min(64dvh, 460px)"
      :title="t('community.feed.publishSettings')"
      :close-disabled="busy || uploading || pickingResource"
      @close="mobileSettings = false"
    >
      <CommunityPublishMaterials v-bind="materialProps" v-on="materialEvents" />
    </BDrawer>
    <BUpload
      v-if="inlineImagesEnabled"
      ref="inlineUpload"
      triggerless
      raw-file
      multiple
      accept="image/jpeg,image/png,image/webp"
      :max-total-size="45 * 1024 * 1024"
      :disabled="richToolbarProps.imageAction.disabled"
      @change="addInlineImages"
    />
    <CommunityResourcePicker
      v-if="pickingResource"
      @close="pickingResource = false"
      @add="draft.resources.push($event)"
    />
    <BImageViewer
      v-if="imageViewerOpen"
      v-model:visible="imageViewerOpen"
      :images="viewerImages"
      :initial-id="selectedImage"
    />
  </BDrawer>
</template>
<script setup lang="ts">
  import EditorToolbarV2, { type EditorToolbarAction } from '@/components/noteLibrary/detail/EditorToolbarV2.vue';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import CommunityPostCard from './CommunityPostCard.vue';
  import CommunityPostBody from './CommunityPostBody.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import {
    parseCommunityPostDocument,
    mapCommunityImageIds,
    communityImageMarkdown,
    communityImageInsertion,
  } from '@lightnote/shared/community-feed';
  import { communityRichPostHtml } from '@/utils/communityPostEditing';
  import { useCommunityDocumentHistory } from '@/composables/useCommunityDocumentHistory';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { getCommunityChatOwnProfile } from '@/api/communityChatApi';
  import {
    wrapSelection,
    setLinePrefix,
    toggleLinePrefix,
    insertMarkdownLink,
    insertBlock,
    buildCodeBlock,
  } from '@/utils/markdownEditing';
  import type { Editor as RichEditor } from 'tinymce';
  import type { MarkdownCodeMirrorExpose } from '@/components/noteLibrary/detail/MarkdownCodeMirror.vue';
  import { renderCommunityMarkdown } from '@/utils/communityMarkdown';
  import {
    communityHtmlToMarkdown,
    communityRichContentStyle,
    communityRichValidElements,
    sanitizeCommunityHtml,
  } from '@/utils/communityContent';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import CommunityResourcePicker from './CommunityResourcePicker.vue';
  import { discardFeedResource, type FeedResource } from '@/api/communityFeedApi';
  import { uploadFeedImage, discardFeedImage, type FeedImage } from '@/api/communityFeedApi';
  import CommunityPublishMaterials from './CommunityPublishMaterials.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import CommunityMarkdown from './CommunityMarkdown.vue';
  import { defineAsyncComponent, computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import { feedOperation, type FeedPost } from '@/api/communityFeedApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import { onBeforeRouteLeave } from 'vue-router';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import {
    discardCommunityPostDraft,
    readCommunityPostDraft,
    writeCommunityPostDraft,
    removeCommunityPostDraft,
  } from '@/utils/communityPostDraftStorage';
  const props = defineProps<{
    post?: FeedPost | null;
    resumeHtml?: boolean;
    initialTopic?: string;
    initialImage?: File;
    imagesEnabled?: boolean;
    inlineImagesEnabled?: boolean;
    resourcesEnabled?: boolean;
    topics: { value: string; label: string }[];
    profileEnabled: boolean;
  }>();
  const emit = defineEmits<{ close: []; saved: [result: { status: string }] }>();
  const { t, locale } = useI18n();
  const BImageViewer = defineAsyncComponent(() => import('@/components/base/Viewer/BImageViewer.vue'));
  const mobileSettings = ref(false);
  /** 草稿只在这台设备：empty 还没写，saved 已保存，failed 浏览器拒绝写入。 */
  const draftState = ref<'empty' | 'saved' | 'failed'>('empty');
  const draftHint = computed(() =>
    t('community.feed.' + { empty: 'localDraft', saved: 'draftSaved', failed: 'draftFailed' }[draftState.value]),
  );
  const imageViewerOpen = ref(false),
    selectedImage = ref('');
  const viewerImages = computed(() =>
    activeImages.value
      .filter((item) => item.url)
      .map((item) => ({
        id: item.publicId,
        src: item.url,
        width: item.width,
        height: item.height,
        alt: t('community.feed.imagePreview', { index: draft.images.indexOf(item) + 1 }),
      })),
  );
  const MarkdownCodeMirror = defineAsyncComponent(() =>
    import('@/components/noteLibrary/detail/MarkdownCodeMirror.vue').then((module) => module.default),
  );
  const TinyMceEditorRuntime = defineAsyncComponent(
    () => import('@/components/noteLibrary/detail/TinyMceEditorRuntime.vue'),
  );
  const markdownEditor = ref<MarkdownCodeMirrorExpose>();
  const CommunityHtmlEditor = defineAsyncComponent(() => import('./CommunityHtmlEditor.vue'));
  const htmlEditor = ref<InstanceType<typeof CommunityHtmlEditor>>();
  const editorMode = ref('rich');
  const isHtml = computed(() => editorMode.value === 'html');
  defineExpose({ canResumeHtml: computed(() => isHtml.value && !!htmlEditor.value && !htmlEditor.value.busy) });
  const modes = computed(() => [
    { key: 'rich', label: t('community.feed.richText') },
    { key: 'markdown', label: 'Markdown' },
    ...(directPublish.value && !props.post && props.imagesEnabled
      ? [{ key: 'html', label: t('community.feed.htmlMode'), disabled: uploading.value }]
      : []),
  ]);
  async function finishHtml(result: { status: string }) {
    submitted = true;
    const current = generation;
    await closeCurrentMobileOverlayThen(() => { drawerOpen.value = false; }, () => {
      if (current === generation) emit('saved', result);
    });
  }
  const richHtml = ref('');
  function changeEditorMode(mode: string) {
    if (busy.value || htmlEditor.value?.busy || mode === editorMode.value || props.post?.htmlRevision) return;
    if (mode === 'html' && (!directPublish.value || uploading.value || props.post)) return;
    if (mode === 'rich') richHtml.value = renderBody();
    editorMode.value = mode;
    bodyCaretActive = false;
  }
  function updateRichBody(html: string) {
    if (busy.value || editorMode.value !== 'rich' || html === richHtml.value) return;
    richHtml.value = html;
    draft.body = communityHtmlToMarkdown(html, props.inlineImagesEnabled ? draft.images : undefined);
  }
  const isMobile = useMobileLayout();
  const richEditor = shallowRef<RichEditor | null>(null);
  const { density } = useUiDensity();
  // 富文本正文在 iframe 里，密度和左右留白要单独带进去。
  function syncRichMetrics(editor = richEditor.value) {
    if (!editor?.initialized || editor.removed) return;
    const theme = getComputedStyle(window.document.documentElement);
    const target = editor.getDoc().documentElement.style;
    for (const token of ['--ui-space-16', '--ui-layout-120'])
      target.setProperty(token, theme.getPropertyValue(token));
    target.setProperty('--writing-inset', isMobile.value ? '20px' : theme.getPropertyValue('--ui-space-32') || '32px');
    editor.nodeChanged();
  }
  watch([density, isMobile], () => syncRichMetrics(), { flush: 'post' });
  const richState = ref({
    block: 'p',
    canUndo: false,
    canRedo: false,
    bold: false,
    italic: false,
    strike: false,
    quote: false,
    bulletList: false,
    orderedList: false,
  });
  const markdownHistory = ref({ canUndo: false, canRedo: false });
  const markdownBlock = ref('p');
  function refreshMarkdownState() {
    const editor = markdownEditor.value;
    if (!editor) return;
    const { from } = editor.getSelection();
    const block = document.value.blocks.find((b) => b.kind === 'image' && from >= b.from && from <= b.to);
    selectedInlineImage.value = block?.kind === 'image' ? block.id : '';
    const value = editor.getValue();
    const line = value.slice(value.lastIndexOf('\n', from - 1) + 1).split('\n')[0];
    const level = line.match(/^(#{1,6})\s/);
    markdownBlock.value = level ? `h${level[1].length}` : 'p';
  }
  const richToolbarProps = computed(() => {
    const isMarkdown = editorMode.value === 'markdown';
    const state = isMarkdown
      ? {
          ...richState.value,
          ...markdownHistory.value,
          block: markdownBlock.value,
          bold: false,
          italic: false,
          strike: false,
          quote: false,
          bulletList: false,
          orderedList: false,
        }
      : richState.value;
    const glyph = icon.noteDetail.toolbar;
    const action = (
      key: string,
      glyphKey: keyof typeof glyph = key as keyof typeof glyph,
      selected = false,
    ): EditorToolbarAction => ({
      key,
      label: t(`noteDetail.editor.${key === 'more' ? 'moreFormatting' : key}`),
      icon: glyph[glyphKey],
      selected,
      disabled:
        busy.value ||
        !(isMarkdown ? markdownEditor.value : richEditor.value),
    });
    const headingActions = [
      action('paragraph', 'paragraph', state.block === 'p'),
      ...Array.from({ length: 6 }, (_, index) =>
        action(`heading${index + 1}`, `heading${index + 1}` as 'heading1', state.block === `h${index + 1}`),
      ),
      action('codeBlock', 'codeBlock', state.block === 'pre'),
    ];
    const blockLabel = headingActions.find((a) => a.selected)?.label || t('noteDetail.editor.paragraph');
    const unused = action('more');
    // 手机工具栏放不下编辑方式，收进「更多」。
    const modeActions: EditorToolbarAction[] = !isMobile.value
      ? []
      : modes.value
          .filter((mode) => mode.key !== editorMode.value)
          .map((mode, index) => ({
            key: 'mode:' + mode.key,
            label: t('community.feed.switchMode', { mode: mode.label }),
            icon: glyph.viewEdit,
            dividerBefore: index === 0,
            disabled: busy.value || ('disabled' in mode && Boolean(mode.disabled)),
          }));
    return {
      undoAction: {
        ...action('undo'),
        disabled: busy.value || !(props.inlineImagesEnabled ? documentHistory.canUndo.value : state.canUndo),
      },
      redoAction: {
        ...action('redo'),
        disabled: busy.value || !(props.inlineImagesEnabled ? documentHistory.canRedo.value : state.canRedo),
      },
      headingAction: {
        ...action(
          'paragraph',
          state.block === 'p'
            ? 'paragraph'
            : /^h[1-6]$/.test(state.block)
              ? (`heading${state.block[1]}` as 'heading1')
              : 'codeBlock',
          state.block !== 'p',
        ),
        label: blockLabel,
        // 桌面直接写出当前段落样式；手机工具栏只留图标。
        valueLabel: isMobile.value ? undefined : blockLabel,
      },
      boldAction: action('bold', 'bold', state.bold),
      italicAction: action('italic', 'italic', state.italic),
      listAction: action('bulletList', 'bulletList', state.bulletList || state.orderedList),
      linkAction: action('link'),
      moreAction: unused,
      headingActions,
      listActions: [
        action('bulletList', 'bulletList', state.bulletList),
        action('orderedList', 'orderedList', state.orderedList),
      ],
      desktopFormatActions: [action('quote', 'quote', state.quote)],
      moreActions: [
        ...(isMobile.value ? [action('italic', 'italic', state.italic), action('link')] : []),
        action('strike', 'strike', state.strike),
        action('quote', 'quote', state.quote),
        action('codeBlock'),
        ...(!isMarkdown ? [action('clearFormatting', 'clearFormat')] : []),
        ...modeActions,
      ],
      repeatAction: unused,
      imageAction: {
        key: 'communityImage',
        icon: glyph.image,
        label: t('community.feed.insertImage'),
        disabled:
          busy.value ||
          activeImages.value.length >= 9 ||
          !(isMarkdown ? markdownEditor.value : richEditor.value),
      },
      insertAction: unused,
      shortcutsAction: unused,
      insertActions: [],
    };
  });
  function runEditorAction(action: EditorToolbarAction) {
    if (busy.value) return;
    if (action.key.startsWith('mode:')) {
      changeEditorMode(action.key.slice(5));
      return;
    }
    if (action.key === 'communityImage') {
      rememberInsertion();
      inlineUpload.value?.open();
      return;
    }
    if (props.inlineImagesEnabled && ['undo', 'redo'].includes(action.key)) {
      documentHistory[action.key as 'undo' | 'redo']();
      return;
    }
    if (editorMode.value === 'markdown') {
      runMarkdownAction(action.key);
      return;
    }
    runRichAction(action);
  }
  function runMarkdownAction(key: string) {
    if (busy.value) return;
    if (props.inlineImagesEnabled && ['undo', 'redo'].includes(key)) {
      documentHistory[key as 'undo' | 'redo']();
      return;
    }
    const editor = markdownEditor.value;
    if (!editor || busy.value) return;
    if (key === 'undo' || key === 'redo') {
      editor[key]();
      editor.focus();
      return;
    }
    const { from, to } = editor.getSelection();
    const input = { value: editor.getValue(), selectionStart: from, selectionEnd: to };
    let edit;
    if (key === 'paragraph' || /^heading[1-6]$/.test(key))
      edit = setLinePrefix(input, key === 'paragraph' ? '' : '#'.repeat(Number(key.slice(-1))) + ' ', /^#{1,6}\s+/);
    else if (key === 'bold' || key === 'italic' || key === 'strike' || key === 'inlineCode')
      edit = wrapSelection(input, { bold: '**', italic: '*', strike: '~~', inlineCode: '`' }[key]!);
    else if (key === 'bulletList' || key === 'orderedList' || key === 'quote')
      edit = toggleLinePrefix(input, { bulletList: '- ', orderedList: '1. ', quote: '> ' }[key]!);
    else if (key === 'link') edit = insertMarkdownLink(input);
    else if (key === 'codeBlock') edit = insertBlock(input, buildCodeBlock('', input.value.slice(from, to)));
    if (edit) editor.applyEdit(edit);
    editor.focus();
    refreshMarkdownState();
  }
  function runRichAction(action: EditorToolbarAction) {
    const editor = richEditor.value;
    if (!editor || busy.value || action.disabled) return;
    editor.focus();
    const blocks: Record<string, string> = {
      paragraph: 'p',
      heading1: 'h1',
      heading2: 'h2',
      heading3: 'h3',
      heading4: 'h4',
      heading5: 'h5',
      heading6: 'h6',
      codeBlock: 'pre',
    };
    if (blocks[action.key]) editor.execCommand('FormatBlock', false, blocks[action.key]);
    else {
      const commands: Record<string, string> = {
        undo: 'Undo',
        redo: 'Redo',
        bold: 'Bold',
        italic: 'Italic',
        strike: 'Strikethrough',
        bulletList: 'InsertUnorderedList',
        orderedList: 'InsertOrderedList',
        quote: 'mceBlockQuote',
        link: 'mceLink',
        clearFormatting: 'RemoveFormat',
      };
      if (commands[action.key]) editor.execCommand(commands[action.key]);
    }
    editor.nodeChanged();
  }
  const richConfig = computed(() => ({
    license_key: 'gpl',
    base_url: '/node_modules/tinymce',
    readonly: false,
    menubar: false,
    branding: false,
    promotion: false,
    statusbar: false,
    language: locale.value.startsWith('zh') ? 'zh_CN' : 'en',
    language_url: locale.value.startsWith('zh') ? '/tinymce/langs/zh_CN.js' : undefined,
    skin_url: user.currentTheme === 'night' ? '/tinymce/skins/ui/oxide-dark' : '/tinymce/skins/ui/oxide',
    content_css: false,
    height: 400,
    min_height: 180,
    resize: false,
    autoresize_bottom_margin: 24,
    plugins: 'autolink lists link',
    placeholder: t('community.feed.bodyPlaceholder'),
    setup: (editor: RichEditor) => {
      bodyCaretActive = false;
      const refresh = () => {
        if (!editor.initialized || editor.removed) return;
        richEditor.value = editor;
        const node = editor.selection.getNode();
        selectedInlineImage.value = node.nodeName === 'IMG' ? node.getAttribute('data-community-image') || '' : '';
        const block = editor.dom.getParent(node, 'p,h1,h2,h3,h4,h5,h6,pre');
        richState.value = {
          block: block?.nodeName.toLowerCase() || 'p',
          canUndo: editor.undoManager.hasUndo(),
          canRedo: editor.undoManager.hasRedo(),
          bold: editor.queryCommandState('Bold'),
          italic: editor.queryCommandState('Italic'),
          strike: editor.queryCommandState('Strikethrough'),
          quote: editor.queryCommandState('mceBlockQuote'),
          bulletList: editor.queryCommandState('InsertUnorderedList'),
          orderedList: editor.queryCommandState('InsertOrderedList'),
        };
      };
      editor.on('focus', () => {
        bodyCaretActive = true;
      });
      editor.on('init focus NodeChange SelectionChange Undo Redo change SetContent', refresh);
      editor.on('PastePreProcess', (event) => {
        if (props.inlineImagesEnabled) event.content = sanitizeCommunityHtml(event.content, draft.images);
      });
      editor.on('keydown', historyKey);
      editor.on('BeforeExecCommand', (event) => {
        if (props.inlineImagesEnabled && /^(Undo|Redo)$/i.test(event.command)) {
          event.preventDefault();
          documentHistory[event.command.toLowerCase() as 'undo' | 'redo']();
        }
      });
      const editorPaste = (event: ClipboardEvent) => {
        if (props.inlineImagesEnabled) pasteBodyImages(event);
      };
      const editorDrop = (event: DragEvent) => {
        if (!props.inlineImagesEnabled || !event.dataTransfer?.files.length) return;
        const range = editor.getDoc().caretRangeFromPoint?.(event.clientX, event.clientY);
        if (range) editor.selection.setRng(range);
        dropBodyImages(event);
      };
      editor.on('init', () => {
        editor.getDoc().addEventListener('paste', editorPaste, true);
        editor.getDoc().addEventListener('drop', editorDrop, true);
        editor.getDoc().addEventListener('dragover', allowFileDrop, true);
        syncRichMetrics(editor);
      });
      editor.on('remove', () => {
        editor.getDoc()?.removeEventListener('paste', editorPaste, true);
        editor.getDoc()?.removeEventListener('drop', editorDrop, true);
        editor.getDoc()?.removeEventListener('dragover', allowFileDrop, true);
        if (richEditor.value === editor) richEditor.value = null;
      });
    },
    toolbar: false,
    body_class: 'community-markdown',
    visual: false,
    valid_elements:
      communityRichValidElements +
      (props.inlineImagesEnabled
        ? ',img[src|alt|data-community-image|data-community-state|data-community-placeholder|width|height]'
        : ''),
    object_resizing: false,
    paste_data_images: false,
    automatic_uploads: false,
    content_style: communityRichContentStyle(),
  }));
  const user = useUserStore();
  type DraftImage = FeedImage & { status: 'uploading' | 'ready' | 'error'; errorCode?: string; uploadId?: string };
  const draft = reactive({
    kind: 'share',
    title: '',
    body: '',
    topics: [] as string[],
    images: [] as DraftImage[],
    attachmentIds: [] as string[],
    resources: [] as FeedResource[],
  });
  const document = computed(() => parseCommunityPostDocument(draft.body));
  const imageReferencesValid = computed(
    () =>
      !document.value.invalid &&
      document.value.imageIds.every((id) => draft.images.some((image) => image.publicId === id)),
  );
  const activeImages = computed(() =>
    props.inlineImagesEnabled
      ? [
          ...new Set([
            ...draft.attachmentIds.filter((id) => !document.value.imageIds.includes(id)),
            ...document.value.imageIds,
          ]),
        ]
          .map((id) => draft.images.find((i) => i.publicId === id))
          .filter((i): i is DraftImage => Boolean(i))
      : draft.images,
  );
  const attachmentImages = computed(() =>
    activeImages.value.filter((i) => !document.value.imageIds.includes(i.publicId)),
  );
  const materialDraft = computed(() => ({ ...draft, images: attachmentImages.value }));
  const selectedInlineImage = ref('');
  const inlineUpload = ref<InstanceType<typeof BUpload>>();
  let bodyCaretActive = false;
  // 上传失败的图优先处理光标所在的那张，没有选中时也要能直接重试或移除。
  const failedImage = computed(() => {
    const failed = activeImages.value.filter(
      (item) => item.status === 'error' && document.value.imageIds.includes(item.publicId),
    );
    return failed.find((item) => item.publicId === selectedInlineImage.value) || failed[0];
  });
  function renderBody() {
    return props.inlineImagesEnabled
      ? communityRichPostHtml(draft.body, draft.images)
      : renderCommunityMarkdown(draft.body);
  }
  const pickingResource = ref(false);
  const imageFiles = new Map<string, File>();
  const uploading = computed(() => activeImages.value.some((i) => i.status === 'uploading'));
  const imagesReady = computed(() => activeImages.value.every((i) => i.status === 'ready'));
  const drawerOpen = ref(true);
  /** Markdown 左边写、右边看，只在电脑上提供。 */
  const split = ref(false);
  const preview = ref(false);
  const busy = ref(false);
  /** 提交或加图失败后的说明，继续编辑就收起。 */
  const problem = ref<'' | 'bodyRequired' | 'imageFailure' | 'attachmentChanged' | 'error'>('');
  let submitted = false,
    editorDisposed = false;
  let pristine = '';
  let generation = 0,
    operation: (() => Promise<any>) | null = null,
    fingerprint = '';
  const directPublish = computed(() => user.role === 'root' && !user.adminContext);
  const canPublishImmediately = computed(
    () => directPublish.value && !draft.resources.some((item) => item.mode !== 'public'),
  );
  const hasContent = computed(() =>
    Boolean(draft.title.trim() || draft.body.trim() || draft.images.length || draft.resources.length),
  );
  const draftContent = () =>
    JSON.stringify([
      draft.title,
      draft.body,
      draft.topics,
      activeImages.value.map((item) => item.publicId),
      draft.resources.map((item) => item.publicId),
    ]);
  const owner = computed(() => `${user.id}|${user.role}|${user.adminContext?.id || ''}`);
  const key = () => `community-post-draft:${owner.value}:${props.post?.publicId || 'new'}`;
  const historyEnabled = computed(() => Boolean(props.inlineImagesEnabled));
  const documentHistory = useCommunityDocumentHistory(
    draft,
    (value) => {
      Object.assign(draft, value);
      richHtml.value = renderBody();
      markdownEditor.value?.replaceAll(draft.body, false);
      selectedInlineImage.value = '';
    },
    historyEnabled,
  );
  function historyKey(event: KeyboardEvent) {
    if (
      busy.value ||
      !props.inlineImagesEnabled ||
      !(event.ctrlKey || event.metaKey) ||
      event.altKey ||
      event.isComposing
    )
      return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    event.stopPropagation();
    if (key === 'y' || event.shiftKey) documentHistory.redo();
    else documentHistory.undo();
  }
  watch(
    [owner, () => props.post?.publicId],
    () => {
      generation++;
      submitted = false;
      editorMode.value = props.post?.htmlRevision || (props.resumeHtml && directPublish.value) ? 'html' : 'rich';
      richHtml.value = '';
      pickingResource.value = false;
      for (const item of draft.images) if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
      imageFiles.clear();
      bodyCaretActive = false;
      selectedInlineImage.value = '';
      problem.value = '';
      draftState.value = 'empty';
      busy.value = preview.value = mobileSettings.value = split.value = false;
      operation = null;
      fingerprint = '';
      Object.assign(draft, {
        kind: props.post?.kind || 'share',
        title: props.post?.title || '',
        body: props.post?.body || '',
        topics: (props.post?.topics || []).map((topic: any) => (typeof topic === 'string' ? topic : topic.slug)),
        resources: [...(props.post?.resources || [])],
        images: (props.post?.images || []).map((i) => ({ ...i, status: 'ready' })),
        attachmentIds: [],
      });
      let restored = false,
        restoredDraftV2 = false;
      try {
        const saved = JSON.parse(readCommunityPostDraft(key()) || 'null');
        if (
          saved?.draft &&
          typeof saved.draft.body === 'string' &&
          saved.revision === props.post?.revision &&
          (!saved.draft.images || Array.isArray(saved.draft.images)) &&
          (!saved.draft.resources || Array.isArray(saved.draft.resources))
        ) {
          Object.assign(draft, {
            body: saved.draft.body,
            title: typeof saved.draft.title === 'string' ? saved.draft.title : draft.title,
            topics: Array.isArray(saved.draft.topics) ? saved.draft.topics : draft.topics,
            attachmentIds: Array.isArray(saved.draft.attachmentIds) ? saved.draft.attachmentIds : [],
            resources: saved.draft.resources || draft.resources,
            images: (saved.draft.images || draft.images).map((i: DraftImage) => ({
              ...i,
              url: i.status === 'ready' ? i.url : '',
              status: i.status === 'ready' ? 'ready' : 'error',
            })),
          });
          restored = true;
          restoredDraftV2 = saved.version === 2 && Array.isArray(saved.draft.attachmentIds);
        }
      } catch {}
      if (!props.post && props.initialTopic && props.topics.some((t) => t.value === props.initialTopic))
        draft.topics = [props.initialTopic];
      const restoredInline = parseCommunityPostDocument(draft.body).imageIds;
      draft.attachmentIds = Array.isArray(draft.attachmentIds) ? draft.attachmentIds : [];
      if (!restoredDraftV2)
        draft.attachmentIds = draft.images.filter((i) => !restoredInline.includes(i.publicId)).map((i) => i.publicId);
      richHtml.value = renderBody();
      documentHistory.reset();
      draft.topics = Array.isArray(draft.topics) ? draft.topics.slice(0, 1) : [];
      pristine = restored ? '' : draftContent();
      if (restored && hasContent.value) draftState.value = 'saved';
    },
    { immediate: true },
  );
  watch(
    draft,
    () => {
      if (props.post?.htmlRevision) return;
      problem.value = '';
      // 打开后没有改动，或内容已经删空，就不留草稿。
      if (!hasContent.value || draftContent() === pristine) {
        removeCommunityPostDraft(key());
        draftState.value = 'empty';
        return;
      }
      try {
        writeCommunityPostDraft(
          key(),
          JSON.stringify({
            version: 2,
            draft: {
              ...draft,
              images: activeImages.value.map((i) => ({ ...i, url: i.status === 'ready' ? i.url : '' })),
            },
            revision: props.post?.revision,
            savedAt: Date.now(),
          }),
        );
        draftState.value = 'saved';
      } catch {
        draftState.value = 'failed';
      }
    },
    { deep: true },
  );
  let exitPromptOpen = false;
  function finishClose(clear: boolean, onExit: () => void) {
    exitPromptOpen = false;
    if (isHtml.value) {
      if (htmlEditor.value?.hasFile) void htmlEditor.value.exit(clear).then(onExit);
      else onExit();
      return;
    }
    if (clear) {
      for (const image of draft.images) void discardFeedImage(image.uploadId || image.publicId).catch(() => {});
      try {
        discardCommunityPostDraft(key(), draft.resources);
      } catch {}
    }
    onExit();
  }
  function requestClose(onExit = () => emit('close'), onStay = () => {}) {
    // 保存结果触发的路由跳转可能早于组件卸载，不再拦截已提交内容。
    if (submitted) {
      onExit();
      return;
    }
    if (busy.value || htmlEditor.value?.busy || uploading.value || pickingResource.value || exitPromptOpen) {
      onStay();
      return;
    }
    if (!(isHtml.value ? htmlEditor.value?.hasFile : hasContent.value)) {
      finishClose(true, onExit);
      return;
    }
    if (!isHtml.value && draftContent() === pristine) {
      finishClose(false, onExit);
      return;
    }
    exitPromptOpen = true;
    Alert.alert({
      title: t('community.feed.exitDraftTitle'),
      keyboard: true,
      content: t('community.feed.exitDraftHint'),
      onCancel: () => {
        exitPromptOpen = false;
        onStay();
      },
      cancelText: t('community.feed.continueEditing'),
      okText: t('community.feed.exitEditor'),
      defaultChoice: 'keep',
      choices: [
        { value: 'keep', label: t('community.feed.keepDraft'), description: t('community.feed.keepDraftHint') },
        { value: 'clear', label: t('community.feed.clearDraft'), description: t('community.feed.clearDraftHint') },
      ],
      onOk: (choice: string) => finishClose(choice === 'clear', onExit),
    });
  }
  onBeforeRouteLeave(
    () =>
      new Promise<boolean>((resolve) =>
        requestClose(
          () => resolve(true),
          () => resolve(false),
        ),
      ),
  );
  const previewAuthor = ref<FeedPost['author'] | null>(null);
  watch(() => preview.value || isHtml.value, async (open) => {
    if (!open || previewAuthor.value || props.post?.author) return;
    try {
      const response = await getCommunityChatOwnProfile();
      if (response.status === 200) previewAuthor.value = response.data.publicPreview;
    } catch {
      /* Keep the local draft preview available while offline. */
    }
  }, { immediate: true });
  const previewPost = computed<FeedPost>(() => ({
    publicId: '',
    kind: 'share',
    title: draft.title,
    body: draft.body,
    revision: 0,
    status: 'published',
    pending: false,
    locked: false,
    resolved: false,
    publishedAt: props.post?.publishedAt || new Date().toISOString(),
    topics: draft.topics.map((slug) => ({
      slug,
      nameZh: props.topics.find((topic) => topic.value === slug)?.label || slug,
      nameEn: props.topics.find((topic) => topic.value === slug)?.label || slug,
    })),
    mentions: [],
    likeCount: 0,
    commentCount: 0,
    liked: false,
    subscription: 'disabled',
    isOwn: true,
    author: props.post?.author || previewAuthor.value || { userPublicId: '', name: user.alias || user.userName || '' },
    resources: draft.resources,
    images: activeImages.value,
  }));
  const topicLabel = computed(() => props.topics.find((topic) => topic.value === draft.topics[0])?.label || '');
  const bodyLength = computed(() => Array.from(draft.body.trim()).length);
  /** 不能提交的原因，直接写在正文下方；没写正文等点了提交再提醒。 */
  const blocker = computed(() => {
    if (uploading.value) return 'imagesUploading';
    if (!imagesReady.value) return 'imagePublishBlocked';
    if (!imageReferencesValid.value) return 'invalidInlineImage';
    if (bodyLength.value > 4000) return 'bodyTooLong';
    return Array.from(draft.title.trim()).length > 80 ? 'titleTooLong' : '';
  });
  const materialProps = computed(() => ({
    draft: materialDraft.value,
    topics: props.topics,
    busy: busy.value,
    uploading: uploading.value,
    pickingResource: pickingResource.value,
    imagesEnabled: props.imagesEnabled,
    resourcesEnabled: props.resourcesEnabled,
    retryableIds: [...imageFiles.keys()],
    imageCount: activeImages.value.length,
    inlineEnabled: props.inlineImagesEnabled,
    publishHint: canPublishImmediately.value
      ? 'publishDirectHint'
      : props.post?.hasPublishedVersion || props.post?.status === 'published'
        ? 'publishEditHint'
        : 'publishReviewHint',
  }));
  const materialEvents = {
    topic: (value: string[]) => (draft.topics = value),
    'pick-resource': () => (pickingResource.value = true),
    'add-images': (files: File[]) => void addImages(files),
    'retry-image': (item: DraftImage) => void retryImage(item),
    'remove-image': (item: DraftImage) => removeImage(item),
    'remove-resource': (item: FeedResource) => removeResource(item),
    'preview-image': (id: string) => {
      selectedImage.value = id;
      imageViewerOpen.value = true;
    },
  };
  const titleInput = ref<InstanceType<typeof BInput>>();
  // 标题写多行时跟着变高；粘贴进来的换行并成一行。
  function fitTitle() {
    const input = titleInput.value?.inputEl;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
  }
  watch(
    () => draft.title,
    (title) => {
      if (/[\r\n]/.test(title)) draft.title = title.replace(/\s*[\r\n]+\s*/g, ' ');
    },
  );
  watch([() => draft.title, isMobile, density, preview, titleInput], fitTitle, { flush: 'post' });
  function focusBody() {
    if (preview.value) preview.value = false;
    void nextTick(() => (editorMode.value === 'markdown' ? markdownEditor.value : richEditor.value)?.focus());
  }
  // iOS 的软键盘盖在页面上面，给底部工具栏让出位置。
  const keyboardInset = ref(0);
  function syncKeyboard() {
    const viewport = window.visualViewport;
    keyboardInset.value =
      isMobile.value && viewport
        ? Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))
        : 0;
  }
  async function submit() {
    if (busy.value || pickingResource.value || blocker.value) return;
    if (!draft.body.trim()) {
      problem.value = 'bodyRequired';
      focusBody();
      return;
    }
    const current = generation;
    busy.value = true;
    problem.value = '';
    const body = {
      topics: draft.topics,
      mentions: [],
      body: props.inlineImagesEnabled
        ? mapCommunityImageIds(draft.body, (id) => draft.images.find((i) => i.publicId === id)?.uploadId || id)
        : draft.body,
      images: activeImages.value.map((i) => i.uploadId || i.publicId),
      ...(props.inlineImagesEnabled ? { contentVersion: 2 } : {}),
      resources: draft.resources.map((r) => r.publicId),
      kind: 'share',
      title: draft.title,
      ...(props.post ? { postId: props.post.publicId, expectedRevision: props.post.revision } : {}),
    };
    const next = JSON.stringify(body);
    if (next !== fingerprint) {
      operation = feedOperation('posts', body);
      fingerprint = next;
    }
    try {
      const result = await operation!();
      if (current !== generation) return;
      submitted = true;
      for (const image of draft.images.filter((image) => !activeImages.value.includes(image)))
        void discardFeedImage(image.uploadId || image.publicId).catch(() => {});
      try {
        removeCommunityPostDraft(key());
      } catch {}
      await closeCurrentMobileOverlayThen(
        () => {
          drawerOpen.value = false;
        },
        () => {
          if (current === generation) emit('saved', result);
        },
      );
    } catch (error: any) {
      if (current === generation)
        problem.value = (error?.code || error?.response?.data?.data?.code) === 'COMMUNITY_RESOURCE_UNAVAILABLE'
          ? 'attachmentChanged'
          : 'error';
    } finally {
      if (current === generation) busy.value = false;
    }
  }
  async function uploadOne(item: DraftImage, file: File) {
    const current = generation;
    item.status = 'uploading';
    item.errorCode = undefined;
    const editorImage = () =>
      richEditor.value?.getBody().querySelector<HTMLImageElement>(`img[data-community-image="${item.publicId}"]`);
    editorImage()?.setAttribute('data-community-state', 'uploading');
    try {
      const result = await uploadFeedImage(file, item.uploadId || item.publicId);
      if (current !== generation) {
        void discardFeedImage(result.publicId).catch(() => {});
        return;
      }
      const oldUrl = item.url;
      Object.assign(item, result, { publicId: item.publicId, uploadId: result.publicId, status: 'ready' });
      if (props.inlineImagesEnabled) {
        const editor = richEditor.value;
        const node = editorImage();
        if (node) {
          node.src = result.url;
          node.removeAttribute('data-community-placeholder');
          node.setAttribute('data-community-state', 'ready');
          if (result.width && result.height) {
            node.width = result.width;
            node.height = result.height;
          }
        } else if (!editor && editorMode.value === 'rich') {
          // 图片先传完、编辑器后就绪时，换掉已经失效的本地预览地址。
          richHtml.value = renderBody();
        }
      }
      if (oldUrl.startsWith('blob:')) URL.revokeObjectURL(oldUrl);
      imageFiles.delete(item.publicId);
    } catch (error: any) {
      if (current === generation) {
        item.status = 'error';
        editorImage()?.setAttribute('data-community-state', 'error');
        item.errorCode = error?.response?.data?.data?.code || error?.code || error?.message;
      }
    }
  }
  // 入口只提供一张图片，放在正文末尾，走同一套草稿恢复、上传和预览。
  onMounted(() => {
    if (props.initialImage && !props.post) addImagesAtEnd([props.initialImage]);
    window.visualViewport?.addEventListener('resize', syncKeyboard);
    window.visualViewport?.addEventListener('scroll', syncKeyboard);
  });

  async function addImages(files: File[], inline = false) {
    if (editorDisposed || !props.imagesEnabled || busy.value || (!inline && uploading.value)) return;
    if (inline && insertionTarget?.generation !== generation) return;
    problem.value = '';
    if (
      activeImages.value.length + files.length > 9 ||
      files.some(
        (f) => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 5 * 1024 * 1024 || !f.size,
      )
    ) {
      problem.value = 'imageFailure';
      return;
    }
    const selected = files.map((file) => ({
      file,
      item: {
        publicId: crypto.randomUUID(),
        url: URL.createObjectURL(file),
        width: 0,
        height: 0,
        fileSize: file.size,
        contentType: file.type,
        status: 'uploading',
      } as DraftImage,
    }));
    draft.images.push(...selected.map((x) => x.item));
    if (inline) insertImageReferences(selected.map((x) => x.item.publicId));
    else draft.attachmentIds.push(...selected.map((x) => x.item.publicId));
    documentHistory.record(true);
    const current = generation;
    for (const { file, item } of selected) {
      if (current !== generation) break;
      imageFiles.set(item.publicId, file);
      await uploadOne(
        draft.images.find((i) => i.publicId === item.publicId)!,
        file,
      );
    }
  }
  let insertionTarget: {
    generation: number;
    mode: string;
    body: string;
    caret: number;
    bookmark?: ReturnType<RichEditor['selection']['getBookmark']>;
  } | null = null;
  function rememberInsertion(atCursor = bodyCaretActive) {
    if (editorMode.value === 'rich' && richEditor.value) updateRichBody(richEditor.value.getContent());
    insertionTarget = {
      generation,
      mode: editorMode.value,
      body: draft.body,
      caret: atCursor ? (markdownEditor.value?.getSelection().to ?? draft.body.length) : draft.body.length,
      bookmark: atCursor ? richEditor.value?.selection.getBookmark(2, true) : undefined,
    };
  }
  function insertImageReferences(ids: string[]) {
    const target = insertionTarget;
    if (!target || target.generation !== generation || target.mode !== editorMode.value || target.body !== draft.body) {
      appendImageReferences(ids);
      return;
    }
    const markdown = ids.map((id) => communityImageMarkdown(id)).join('\n\n');
    if (editorMode.value === 'markdown') {
      const edit = communityImageInsertion(draft.body, target.caret, markdown);
      markdownEditor.value?.replaceRange(edit.position, edit.position, edit.insert, edit.caret);
      draft.body = edit.body;
    } else {
      const editor = richEditor.value;
      if (!editor) {
        appendImageReferences(ids);
        return;
      }
      editor.focus();
      if (target.bookmark) editor.selection.moveToBookmark(target.bookmark);
      else editor.selection.select(editor.getBody(), true);
      editor.selection.collapse(false);
      const root = editor.getBody();
      let top = editor.selection.getNode();
      while (top.parentElement && top.parentElement !== root) top = top.parentElement;
      const html = communityRichPostHtml(markdown, draft.images) + '<p><br></p>';
      if (top !== root && top.nodeName !== 'P') {
        const fragment = editor.dom.create('div', {}, html);
        const nodes = Array.from(fragment.childNodes);
        let previous: Node = top;
        for (const node of nodes) {
          previous.parentNode!.insertBefore(node, previous.nextSibling);
          previous = node;
        }
        editor.selection.setCursorLocation(previous, 0);
        editor.nodeChanged();
      } else editor.insertContent(html);
      richHtml.value = editor.getContent();
      draft.body = communityHtmlToMarkdown(richHtml.value, draft.images);
    }
    draft.attachmentIds = draft.attachmentIds.filter((id) => !ids.includes(id));
    selectedInlineImage.value = '';
    documentHistory.record(true);
  }
  // 编辑器还没就绪或位置已经变化时，图片接在正文末尾，不丢失也不另存一份附图。
  function appendImageReferences(ids: string[]) {
    replaceDocumentBody([draft.body.trimEnd(), ...ids.map((id) => communityImageMarkdown(id))].filter(Boolean).join('\n\n'));
    documentHistory.record(true);
  }
  function addImagesAtEnd(files: File[]) {
    if (!props.inlineImagesEnabled) {
      void addImages(files);
      return;
    }
    rememberInsertion(false);
    void addInlineImages(files);
  }
  async function addInlineImages(files: File[]) {
    await addImages(files, true);
  }
  function replaceDocumentBody(body: string) {
    draft.body = body;
    richHtml.value = renderBody();
    markdownEditor.value?.replaceAll(body, false);
    selectedInlineImage.value = '';
  }
  function removeInlineImage(id: string) {
    if (busy.value) return;
    replaceDocumentBody(mapCommunityImageIds(draft.body, (current) => (current === id ? null : current)));
    draft.attachmentIds = draft.attachmentIds.filter((current) => current !== id);
    documentHistory.record(true);
  }
  function pasteBodyImages(event: ClipboardEvent) {
    if (!props.inlineImagesEnabled || event.defaultPrevented) return;
    const files = Array.from(event.clipboardData?.files || []).filter((file) => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    const text = event.clipboardData?.getData('text/plain');
    if (text) {
      if (editorMode.value === 'rich' && richEditor.value) {
        const node = window.document.createElement('p');
        node.textContent = text;
        richEditor.value.insertContent(node.outerHTML);
        updateRichBody(richEditor.value.getContent());
      } else if (markdownEditor.value) {
        const range = markdownEditor.value.getSelection();
        markdownEditor.value.replaceRange(range.to, range.to, text);
        draft.body = markdownEditor.value.getValue();
      }
    }
    rememberInsertion(true);
    void addInlineImages(files);
  }
  function allowFileDrop(event: DragEvent) {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  }
  function dropBodyImages(event: DragEvent) {
    if (!props.inlineImagesEnabled || event.defaultPrevented) return;
    const files = Array.from(event.dataTransfer?.files || []).filter((file) => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    if (editorMode.value === 'markdown') {
      const position = markdownEditor.value?.positionAtCoords(event.clientX, event.clientY);
      if (position != null) markdownEditor.value?.setSelection(position);
    }
    rememberInsertion(true);
    void addInlineImages(files);
  }
  function pasteImages(event: ClipboardEvent) {
    if (event.defaultPrevented) return;
    const files = Array.from(event.clipboardData?.files || []);
    if (files.length && props.imagesEnabled) {
      event.preventDefault();
      addImagesAtEnd(files);
    }
  }
  function dropImages(event: DragEvent) {
    if (event.defaultPrevented || !event.dataTransfer?.files.length) return;
    event.preventDefault();
    addImagesAtEnd(Array.from(event.dataTransfer?.files || []));
  }
  async function retryImage(item: DraftImage) {
    const file = imageFiles.get(item.publicId);
    if (!file) return;
    void discardFeedImage(item.uploadId || item.publicId).catch(() => {});
    item.uploadId = crypto.randomUUID();
    imageFiles.set(item.publicId, file);
    await uploadOne(item, file);
  }
  function removeResource(item: FeedResource) {
    draft.resources = draft.resources.filter((r) => r.publicId !== item.publicId);
    void discardFeedResource(item.publicId).catch(() => {});
  }
  function removeImage(item: DraftImage) {
    if (props.inlineImagesEnabled) {
      removeInlineImage(item.publicId);
      return;
    }
    draft.images = draft.images.filter((i) => i.publicId !== item.publicId);
    imageFiles.delete(item.publicId);
    if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
    void discardFeedImage(item.publicId).catch(() => {});
  }
  onBeforeUnmount(() => {
    window.visualViewport?.removeEventListener('resize', syncKeyboard);
    window.visualViewport?.removeEventListener('scroll', syncKeyboard);
    editorDisposed = true;
    generation++;
    for (const item of draft.images) if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
  });
</script>

<style scoped lang="less">
  .community-writing {
    height: 100%;
    box-sizing: border-box;
    overflow: hidden;
    background: var(--workspace-canvas);
    color: var(--text-color);
  }
  .writing-workspace {
    display: grid;
    grid-template-columns: minmax(0, var(--ui-layout-740, 740px)) var(--ui-layout-264, 264px);
    justify-content: center;
    gap: var(--ui-space-32, 32px);
    height: 100%;
    min-height: 0;
    padding: var(--ui-space-24, 24px);
    box-sizing: border-box;
  }
  .writing-workspace.is-preview {
    grid-template-columns: minmax(0, var(--ui-layout-740, 740px));
  }
  // 左右对照时放宽正文，否则两栏都太窄。
  .writing-workspace.is-split {
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-264, 264px);
    max-width: var(--ui-layout-1400, 1400px);
    margin: 0 auto;
  }
  .writing-paper {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    border: 1px solid var(--workspace-border);
    border-radius: 16px;
    background: var(--workspace-content);
  }
  .writing-toolbar {
    flex: none;
    border-bottom: 1px solid var(--workspace-divider);
  }
  // 左右内边距各档保持一致：共用工具栏按内容区宽度分档，内边距随档位变化会在临界宽度来回切换。
  .writing-toolbar :deep(.editor-toolbar-v2) {
    min-height: var(--ui-layout-52, 52px);
    padding: 0 var(--ui-space-16, 16px) 0 var(--ui-space-24, 24px);
    border: 0;
    background: transparent;
  }
  .writing-toolbar :deep(.is-narrow-840 .editor-toolbar-v2__desktop-formats) {
    display: inline-flex;
  }
  .writing-toolbar :deep(.is-narrow-840 .is-value + .editor-toolbar-v2__chevron) {
    display: inline;
  }
  .writing-toolbar :deep(.is-narrow-680 .editor-toolbar-v2__desktop-formats),
  .writing-toolbar :deep(.is-narrow-680 .editor-toolbar-v2__button > span:not(.is-value)) {
    display: none;
  }
  .writing-modes {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .writing-modes :deep(.tab-container) {
    margin: 0;
    padding: var(--ui-space-3, 3px);
    gap: 0;
    border: 0;
    border-radius: 8px;
    background: var(--workspace-canvas);
  }
  .writing-modes :deep(.tab) {
    min-width: 0;
    height: var(--ui-control-26, 26px);
    min-height: 0;
    margin: 0;
    padding: 0 var(--ui-space-10, 10px);
    border: 0;
    border-radius: 6px;
    background: transparent;
    box-shadow: none;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .writing-modes :deep(.tab.is-active) {
    background: var(--workspace-content);
    color: var(--text-color);
    font-weight: 600;
  }
  .writing-toolbar :deep(.editor-toolbar-v2__button) {
    gap: var(--ui-space-5, 5px);
  }
  .writing-split.b_btn {
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
    padding: 0;
  }
  .writing-split.b_btn[aria-pressed='true'] {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
  .inline-image-error {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-32, 32px);
    border-bottom: 1px solid var(--workspace-divider);
    color: var(--danger-color);
    font-size: var(--ui-font-13, 13px);
  }
  .writing-title {
    flex: none;
    width: auto;
    margin: var(--ui-space-24, 24px) var(--ui-space-32, 32px) 0;
  }
  .writing-title :deep(textarea),
  .writing-title :deep(textarea:is(:focus, :hover, :disabled)) {
    display: block;
    max-height: var(--ui-layout-120, 120px);
    padding: 0 !important;
    overflow: auto;
    border: 0;
    outline: none;
    background: transparent;
    box-shadow: none;
    font-size: var(--ui-font-26, 26px);
    font-weight: 700;
    line-height: 1.45;
    resize: none;
    scrollbar-width: none;
  }
  .writing-body {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    cursor: text;
  }
  .writing-body > div,
  .writing-body :deep(.tox-tinymce) {
    height: 100% !important;
    min-height: 0;
  }
  .writing-body :deep(.tox-tinymce) {
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }
  .writing-body :deep(.tox-edit-area::before) {
    border: 0;
  }
  .writing-body :deep(.tox-edit-area__iframe) {
    background: var(--workspace-content);
  }
  .writing-md-panes {
    display: flex;
    min-width: 0;
  }
  .writing-md-source,
  .writing-md-preview {
    flex: 1;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: auto;
  }
  .writing-md-preview {
    padding: var(--ui-space-16, 16px) var(--ui-space-32, 32px);
    border-inline-start: 1px solid var(--workspace-divider);
    box-sizing: border-box;
    overflow-wrap: anywhere;
  }
  .writing-body :deep(.cm-editor) {
    height: 100%;
    min-height: 0;
    background: transparent;
    cursor: text;
  }
  .writing-body :deep(.cm-scroller) {
    overflow: auto;
    font-size: var(--ui-font-16, 16px);
    line-height: 1.85;
  }
  .writing-body :deep(.cm-content) {
    padding: var(--ui-space-16, 16px) var(--ui-space-32, 32px);
  }
  .writing-body :deep(.cm-line) {
    padding: 0;
    line-height: 1.85;
  }
  .writing-body :deep(.cm-focused) {
    outline: none;
  }
  .writing-preview {
    flex: 1;
    min-height: 0;
    padding: var(--ui-space-24, 24px) var(--ui-space-32, 32px);
    overflow: auto;
    overscroll-behavior: contain;
  }
  .writing-status {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    min-height: var(--ui-layout-44, 44px);
    padding: var(--ui-space-6, 6px) var(--ui-space-32, 32px);
    box-sizing: border-box;
    border-top: 1px solid var(--workspace-divider);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .writing-count {
    margin-inline-start: auto;
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .is-problem {
    color: var(--danger-color);
  }
  .writing-materials {
    min-width: 0;
    min-height: 0;
    padding-block: var(--ui-space-6, 6px);
    box-sizing: border-box;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .draft-save-state:not(.is-problem) {
    color: var(--desc-color);
  }
  .draft-save-state {
    margin-inline-end: auto;
    overflow: hidden;
    font-size: var(--ui-font-12, 12px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .writing-mobile-set {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    gap: 8px;
    padding: var(--ui-space-8, 8px) var(--ui-space-20, 20px) var(--ui-space-4, 4px);
  }
  .writing-mobile-set .b_btn {
    height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-12, 12px);
    gap: var(--ui-space-6, 6px);
    border: 1px solid var(--workspace-border);
    border-radius: 18px;
    background: transparent;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }
  .writing-mobile-set .b_btn.is-on {
    border-color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-weight: 700;
  }
  .html-workspace {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    > .tab-container {
      flex: none;
      margin: 0;
      height: var(--ui-control-44, 44px);
      padding: 0 var(--ui-space-16, 16px);
      border-bottom: 1px solid var(--workspace-divider);
      overflow-x: auto;
    }
  }
  .html-header-tabs :deep(.tab.is-active),
  .html-workspace > .tab-container :deep(.tab.is-active) {
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .html-header-tabs {
    order: 2;
    margin: 0 0 0 var(--ui-space-12, 12px);
    padding: 0 0 0 var(--ui-space-20, 20px);
    border: 0;
    border-inline-start: 1px solid var(--workspace-border);
  }
  @media (max-width: 1199px) {
    .writing-workspace {
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-240, 240px);
      gap: var(--ui-space-24, 24px);
      padding: var(--ui-space-20, 20px);
    }
  }
  @media (max-width: 899px) {
    .writing-workspace:not(.is-preview) {
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-200, 200px);
      gap: var(--ui-space-16, 16px);
    }
  }
  @media (max-width: 767px) {
    .writing-workspace {
      display: block;
      padding: 0;
    }
    .writing-paper {
      height: 100%;
      border: 0;
      border-radius: 0;
    }
    // 格式按钮放到底部，离拇指和键盘近。
    .writing-toolbar {
      order: 1;
      padding-bottom: env(safe-area-inset-bottom);
      border-top: 1px solid var(--workspace-divider);
      border-bottom: 0;
    }
    .writing-toolbar :deep(.editor-toolbar-v2.is-mobile) {
      min-height: var(--ui-control-52, 52px);
      padding: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    }
    .writing-toolbar :deep(.editor-toolbar-v2__mobile-button) {
      height: var(--ui-control-44, 44px);
      min-height: var(--ui-control-44, 44px);
      border-color: transparent !important;
    }
    .writing-toolbar :deep(.editor-toolbar-v2__mobile-button.is-active) {
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
    }
    .writing-toolbar :deep(.editor-toolbar-v2__mobile-button > span) {
      display: none;
    }
    .inline-image-error {
      padding: var(--ui-space-10, 10px) var(--ui-space-20, 20px);
    }
    .writing-title {
      margin: var(--ui-space-18, 18px) var(--ui-space-20, 20px) 0;
    }
    .writing-title :deep(textarea),
    .writing-title :deep(textarea:is(:focus, :hover, :disabled)) {
      font-size: var(--ui-font-22, 22px);
    }
    .writing-body :deep(.cm-content) {
      padding: 12px 20px;
    }
    .writing-preview {
      padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px);
    }
    .writing-status {
      min-height: var(--ui-control-32, 32px);
      padding: var(--ui-space-4, 4px) var(--ui-space-20, 20px);
      border-top: 0;
    }
  }
</style>
<style lang="less">
  // 抽屉内容被移到 body 下，页头的排法只能从面板类名进入。
  .community-editor-drawer {
    .b-drawer-header {
      justify-content: flex-start;
      gap: var(--ui-space-8, 8px);
      min-height: var(--ui-layout-56, 56px);
      padding: var(--ui-space-8, 8px) var(--ui-space-20, 20px) var(--ui-space-8, 8px) var(--ui-space-12, 12px);
      box-sizing: border-box;
      background: var(--workspace-open-canvas);
    }
    .editor-back.b_btn {
      flex: none;
      width: var(--ui-control-36, 36px);
      height: var(--ui-control-36, 36px);
    }
    .b-drawer-title {
      flex: none;
      order: 1;
    }
    .b-drawer-header-actions {
      flex: 1;
      order: 3;
      justify-content: flex-end;
    }
    // 返回按钮已经在左边。
    .b-drawer-header-actions > .b-drawer-close {
      display: none;
    }
  }
  @media (max-width: 767px) {
    .community-editor-drawer {
      .b-drawer-header {
        gap: 0;
        padding: calc(var(--ui-space-6, 6px) + env(safe-area-inset-top)) var(--ui-space-12, 12px) var(--ui-space-6, 6px) var(--ui-space-4, 4px);
      }
      .editor-back.b_btn {
        width: var(--ui-control-44, 44px);
        height: var(--ui-control-44, 44px);
      }
      .b-drawer-title {
        flex: 0 1 auto;
      }
    }
  }
</style>
