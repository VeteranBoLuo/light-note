<template>
  <section class="ln-extension-view ln-extension-note-view">
    <div class="ln-row">
      <BSelect
        :value="draft.type"
        :options="formats"
        :disabled="formBusy || importingPageText"
        :aria-label="t('browserExtension.note.format')"
        @update:value="requestType"
      />
      <BTabs v-if="draft.type === 'markdown'" v-model:active-tab="editorMode" variant="segment" :options="editorTabs" />
    </div>
    <div class="ln-card notepad">
      <div class="ln-extension-note-title-field ln-row">
        <BInput
          id="extension-note-title"
          v-model:value="draft.title"
          height="38px"
          :maxlength="255"
          :disabled="formBusy"
          :placeholder="t('browserExtension.note.titlePlaceholder')"
        />
        <BButton
          v-if="draft.type === 'markdown' && editorMode === 'edit'"
          type="text"
          size="inline"
          :disabled="formBusy || !hasBody"
          :title="t('browserExtension.panel.suggestHelp')"
          @click="suggestTitle"
        >
          <SvgIcon :src="icon.organize.spark" size="15" />
          {{ t('browserExtension.panel.suggest') }}
        </BButton>
      </div>
      <div v-if="draft.type === 'html' || editorMode === 'edit'" class="ln-extension-note-editor" :inert="formBusy">
        <BInput
          v-if="draft.type === 'markdown'"
          v-model:value="draft.content"
          type="textarea"
          :rows="18"
          :placeholder="t('browserExtension.note.markdownPlaceholder')"
        />
        <ExtensionRichTextEditor
          v-else
          v-model="draft.content"
          :aria-label="t('browserExtension.note.richTextPlaceholder')"
        />
      </div>
      <article
        v-else
        class="ln-extension-note-preview"
        :class="{ 'is-empty': !hasBody }"
        v-html="safePreview"
      ></article>

      <div v-for="(source, index) in draft.sources" :key="source.url" class="source ln-row">
        <span :title="source.url">{{ t('browserExtension.panel.source') }} · {{ source.title || source.url }}</span>
        <BButton
          icon-only
          class="ln-icon-button"
          :disabled="formBusy"
          :aria-label="t('browserExtension.panel.removeSource')"
          @click="draft.sources?.splice(index, 1)"
        >
          <SvgIcon :src="icon.common.close" size="14" />
        </BButton>
      </div>
    </div>
    <div class="ln-row import-tools">
      <BButton
        size="small"
        :disabled="formBusy || importingPageText"
        @pointerenter="refreshPageCaptureTarget"
        @focus="refreshPageCaptureTarget"
        @click="importCurrentPageText(true)"
      >
        {{ t('browserExtension.panel.excerpt') }}
      </BButton>
      <BButton
        type="text"
        size="small"
        :disabled="formBusy || importingPageText"
        :title="t('browserExtension.note.pageImportDescription')"
        @pointerenter="refreshPageCaptureTarget"
        @focus="refreshPageCaptureTarget"
        @click="importCurrentPageText()"
      >
        {{ t('browserExtension.panel.pageText') }}
      </BButton>
    </div>
    <p v-if="pageImportError" class="ln-extension-inline-error ln-extension-page-import-error" role="alert">{{
      pageImportError
    }}</p>
    <p v-else-if="pageImportStatus" class="ln-hint" role="status">{{ pageImportStatus }}</p>
    <div class="ln-row ln-hint">
      <span>{{
        t(
          importingPageText
            ? 'browserExtension.bookmark.readingPage'
            : ownerId
              ? 'browserExtension.panel.auto'
              : 'browserExtension.panel.temporary',
        )
      }}</span>
      <BButton
        v-if="!isUntouchedDraft()"
        type="text"
        size="inline"
        :disabled="formBusy || importingPageText"
        @click="clearNote"
      >
        {{ t('browserExtension.panel.clearDraft') }}
      </BButton>
      <span>{{ t('browserExtension.panel.chars', { count: characterCount }) }}</span>
    </div>
    <p v-if="draftStateError || errorMessage" class="ln-extension-inline-error" role="alert">
      {{ draftStateError ? t('browserExtension.draft.' + draftStateError) : errorMessage }}
    </p>
    <footer class="ln-actions">
      <BCheckbox v-model:checked="draft.addToInbox" :disabled="formBusy">{{
        t('browserExtension.batch.save')
      }}</BCheckbox>
      <BButton
        type="primary"
        aria-keyshortcuts="Meta+Enter Control+Enter"
        :loading="saving"
        :disabled="formBusy || importingPageText || (!draft.title.trim() && !hasBody)"
        @click="saveNote"
      >
        <SvgIcon :src="icon.organize.check" size="16" />{{ t('browserExtension.note.save') }}
        <kbd aria-hidden="true" class="ln-save-keys"></kbd>
      </BButton>
    </footer>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import DOMPurify from 'dompurify';
  import { marked } from 'marked';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import { buildMarkdownNotePayload } from '@/utils/inboxCapture';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import ExtensionRichTextEditor from './ExtensionRichTextEditor.vue';
  import { extensionRequest, isExtensionAuthError } from '../api';
  import { captureCurrentPageText, prepareCurrentPageTextCapture } from '../capture';
  import { appendNoteSources, appendPageTextToHtml, appendPageTextToMarkdown } from '../pageTextImport';
  import { useExtensionAccountDraft } from '../useAccountDraft';
  import { resolveExtensionOperationReceipt } from '../operationIdempotency';
  import type { ExtensionSuccess, NoteDraft, PreparedPageTextCapture } from '../types';

  const props = defineProps<{ ownerId: string; draftOwnerId: string; draftId: string; active: boolean }>();
  const emit = defineEmits<{ 'auth-required': []; busy: [value: boolean]; success: [result: ExtensionSuccess] }>();
  const { t } = useI18n();
  const draft = reactive<NoteDraft>({ title: '', content: '', type: 'markdown', addToInbox: true });
  const editorMode = ref<'edit' | 'preview'>('edit');
  const saving = ref(false);
  const importingPageText = ref(false);
  const pageImportStatus = ref('');
  const pageImportError = ref('');
  const errorMessage = ref('');
  const pageCaptureTarget = ref<PreparedPageTextCapture | null>(null);
  let pageCaptureTargetRequest = 0;
  const requests = new AbortController();
  const draftState = useExtensionAccountDraft<NoteDraft>(
    'note',
    props.draftId,
    () => props.draftOwnerId,
    () => (isUntouchedDraft() ? null : noteDraftSnapshot()),
    (stored) => {
      if (isUntouchedDraft()) Object.assign(draft, stored);
      else if (
        stored.title === draft.title &&
        stored.content === draft.content &&
        stored.type === draft.type &&
        stored.addToInbox === draft.addToInbox
      )
        draft.operation = stored.operation;
    },
  );
  const { loading: draftLoading, error: draftStateError } = draftState;
  const formBusy = computed(() => saving.value || draftLoading.value);

  function isUntouchedDraft() {
    return !draft.title && !draft.content && !draft.sources?.length;
  }

  function clearNote() {
    Alert.alert({
      title: t('browserExtension.panel.clearDraft'),
      content: t('browserExtension.panel.clearNote'),
      okText: t('browserExtension.panel.clear'),
      cancelText: t('common.cancel'),
      okType: 'danger',
      onOk: () => {
        if (formBusy.value || importingPageText.value || requests.signal.aborted) return;
        Object.assign(draft, { title: '', content: '', sources: [], operation: undefined });
        editorMode.value = 'edit';
        pageImportError.value = pageImportStatus.value = errorMessage.value = '';
      },
    });
  }

  function noteDraftSnapshot(): NoteDraft {
    return {
      title: draft.title,
      content: draft.content,
      type: draft.type,
      addToInbox: draft.addToInbox,
      sources: draft.sources?.map((source) => ({ ...source })),
      ...(draft.operation ? { operation: { ...draft.operation } } : {}),
    };
  }

  const formats = computed(() => [
    { value: 'markdown', label: 'Markdown' },
    { value: 'html', label: t('browserExtension.note.richText') },
  ]);
  function suggestTitle() {
    draft.title = buildMarkdownNotePayload(draft.content, t('browserExtension.note.untitled')).title.slice(0, 255);
  }
  const editorTabs = computed(() => [
    { key: 'edit', label: t('browserExtension.note.edit') },
    { key: 'preview', label: t('browserExtension.note.preview') },
  ]);
  const richBody = computed(() => {
    const container = document.createElement('div');
    container.innerHTML = DOMPurify.sanitize(draft.content);
    return container;
  });
  const characterCount = computed(
    () => (draft.type === 'markdown' ? draft.content : richBody.value.textContent || '').trim().length,
  );
  const hasBody = computed(() => {
    if (draft.type === 'markdown') return Boolean(draft.content.trim());
    const container = richBody.value;
    return Boolean(container.textContent?.trim() || container.querySelector('img,table,hr'));
  });
  const safePreview = computed(() => {
    if (!hasBody.value) return `<p>${t('browserExtension.note.previewEmpty')}</p>`;
    return DOMPurify.sanitize(String(marked.parse(draft.content, { async: false })));
  });

  function requestType(type: 'markdown' | 'html') {
    if (formBusy.value || importingPageText.value) return;
    if (draft.type === type) return;
    const apply = () => {
      draft.content = '';
      draft.sources = [];
      draft.type = type;
      editorMode.value = 'edit';
      pageImportStatus.value = '';
      pageImportError.value = '';
      errorMessage.value = '';
    };
    if (!hasBody.value) return apply();
    Alert.alert({
      title: t('browserExtension.note.switchConfirmTitle'),
      content: t('browserExtension.note.switchConfirmDescription'),
      okText: t('browserExtension.note.clearAndSwitch'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: apply,
    });
  }

  function appendImportedText(value: string) {
    if (draft.type === 'markdown') {
      draft.content = appendPageTextToMarkdown(draft.content, value);
      editorMode.value = 'edit';
      return;
    }
    draft.content = appendPageTextToHtml(draft.content, value, hasBody.value);
  }

  async function refreshPageCaptureTarget() {
    const requestId = ++pageCaptureTargetRequest;
    try {
      const target = await prepareCurrentPageTextCapture();
      if (requestId === pageCaptureTargetRequest) pageCaptureTarget.value = target;
    } catch {
      if (requestId === pageCaptureTargetRequest) pageCaptureTarget.value = null;
    }
  }

  function pageImportErrorMessage(error: unknown): string {
    const name = error instanceof Error ? error.name : '';
    if (name === 'CAPTURE_PERMISSION_DENIED') return t('browserExtension.note.pageImportPermissionDenied');
    if (name === 'CAPTURE_PAGE_CHANGED') return t('browserExtension.note.pageImportPageChanged');
    if (name === 'CAPTURE_RESTRICTED_PAGE') return t('browserExtension.note.pageImportRestricted');
    return t('browserExtension.note.pageImportFailed');
  }

  function importCurrentPageText(selectionOnly = false) {
    if (formBusy.value || importingPageText.value) return;
    const target = pageCaptureTarget.value;
    if (!target) {
      pageImportStatus.value = '';
      pageImportError.value = t('browserExtension.note.pageImportPrepareFailed');
      void refreshPageCaptureTarget();
      return;
    }
    importingPageText.value = true;
    pageImportStatus.value = '';
    pageImportError.value = '';
    errorMessage.value = '';
    let capturePromise: ReturnType<typeof captureCurrentPageText>;
    try {
      // 保持在按钮点击的同步调用栈内发起当前域名权限请求。
      capturePromise = selectionOnly ? captureCurrentPageText(target, 2_000, true) : captureCurrentPageText(target);
    } catch (error: unknown) {
      importingPageText.value = false;
      pageImportError.value = pageImportErrorMessage(error);
      void refreshPageCaptureTarget();
      return;
    }
    void capturePromise
      .then((page) => {
        if (requests.signal.aborted || !props.active) return;
        if (!page.text) {
          pageImportError.value = t(
            selectionOnly ? 'browserExtension.panel.emptySelection' : 'browserExtension.note.pageImportEmpty',
          );
          return;
        }
        if (!draft.title.trim() && page.title) draft.title = page.title.slice(0, 255);
        if (selectionOnly && draft.type === 'markdown') appendImportedText(page.text.replace(/^/gm, '> '));
        else appendImportedText(page.text);
        const sources = draft.sources ?? [];
        if (!sources.some((item) => item.url === page.url)) {
          draft.sources = [...sources, { title: page.title, url: page.url }];
        }
        pageImportStatus.value = t(
          selectionOnly
            ? page.truncated
              ? 'browserExtension.panel.cutExcerpt'
              : 'browserExtension.panel.addedExcerpt'
            : page.truncated
              ? 'browserExtension.note.pageImportTruncated'
              : 'browserExtension.note.pageImportSuccess',
        );
      })
      .catch((error: unknown) => {
        pageImportError.value = pageImportErrorMessage(error);
        void refreshPageCaptureTarget();
      })
      .finally(() => {
        importingPageText.value = false;
      });
  }

  async function saveNote() {
    const owner = props.ownerId;
    if (formBusy.value || importingPageText.value) return;
    if (!owner || owner !== props.draftOwnerId) return emit('auth-required');
    if (!draft.title.trim() && !hasBody.value) {
      errorMessage.value = t('browserExtension.note.emptyError');
      return;
    }
    saving.value = true;
    emit('busy', true);
    errorMessage.value = '';
    const payload = {
      title: draft.title.trim(),
      content: appendNoteSources(draft.content, draft.type, draft.sources),
      type: draft.type,
      addToInbox: draft.addToInbox,
      inboxSource: 'browser_extension',
    };
    try {
      const operation = await resolveExtensionOperationReceipt({
        current: draft.operation,
        scope: 'note',
        payload,
      });
      draft.operation = operation;
      // 请求响应丢失或侧栏被关闭时，重新打开仍能用同一载荷和同一幂等键恢复。
      await draftState.save();
      const result = await extensionRequest('/api/note/addNote', {
        body: { ...payload, idempotencyKey: operation.key },
        requireAuth: true,
        expectedUserId: owner,
        signal: requests.signal,
      });
      if (!result?.id) throw new Error(t('browserExtension.note.saveFailed'));
      const title = draft.title.trim() || t('browserExtension.note.untitled');
      await draftState.discard()?.catch(() => undefined);
      if (!requests.signal.aborted && props.ownerId === owner) {
        emit('success', { type: 'note', resourceId: String(result.id), title });
      }
    } catch (error: any) {
      if (requests.signal.aborted) return;
      if (isExtensionAuthError(error)) emit('auth-required');
      else errorMessage.value = error?.message || t('browserExtension.note.saveFailed');
    } finally {
      saving.value = false;
      if (!requests.signal.aborted) emit('busy', false);
    }
  }

  watch(
    () => props.active,
    (active) => {
      if (active) void refreshPageCaptureTarget();
    },
    { immediate: true },
  );
  onBeforeUnmount(() => requests.abort());
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .ln-row.ln-hint {
    flex-wrap: wrap;
    .b_btn {
      font-size: .ui-font(12px) [];
    }
  }
  .ln-extension-note-view {
    gap: .ui-space(10px) [];
  }
  :deep(.is-segment) {
    border-radius: 8px;
    overflow: hidden;
    .tab {
      border-bottom: 0;
      font-size: .ui-font(12px) [];
    }
  }
  .b-select {
    width: .ui-layout(120px) [];
  }
  .notepad {
    display: flex;
    flex-direction: column;
    flex: 1 0 auto;
    min-height: .ui-layout(220px) [];
    &:focus-within {
      border-color: var(--primary-color);
      box-shadow: inset 0 0 0 1px var(--primary-color);
    }
  }
  .ln-extension-note-title-field {
    margin-inline: .ui-space(12px) [];
    padding-block: .ui-space(4px) [];
    border-bottom: 1px solid var(--workspace-border);
    :deep(.b-input) {
      border: 0 !important;
      background: transparent;
      box-shadow: none !important;
      font-size: .ui-font(16px) [];
      font-weight: 650;
      padding: 0 !important;
    }
    .b_btn {
      flex: none;
      gap: .ui-space(4px) [];
      font-size: .ui-font(12px) [];
    }
  }
  .ln-extension-note-editor,
  .ln-extension-note-preview {
    flex: 1 0 auto;
    height: .ui-layout(180px) [];
    overflow: hidden;
  }
  .ln-extension-note-editor {
    :deep(.input-container),
    :deep(.b-textarea) {
      width: 100%;
      height: 100%;
      min-height: 0;
      box-sizing: border-box;
    }
    :deep(.b-textarea) {
      resize: none;
      overflow-y: auto;
      padding: .ui-space(12px) [];
      border: 0 !important;
      box-shadow: none !important;
      background: transparent;
      line-height: 1.75;
      font-size: .ui-font(14px) [];
      scrollbar-gutter: stable;
    }
  }
  .ln-extension-note-preview {
    box-sizing: border-box;
    padding: .ui-space(12px) [];
    overflow-y: auto;
    overflow-wrap: anywhere;
    line-height: 1.75;
    :deep(img) {
      max-width: 100%;
    }
    :deep(pre) {
      overflow: auto;
    }
    &.is-empty {
      color: var(--workspace-muted);
    }
  }
  .source {
    margin: 0 .ui-space(12px) [] .ui-space(8px) [];
    border-radius: 8px;
    padding-left: .ui-space(10px) [];
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: .ui-font(12px) [];
    span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  .import-tools {
    justify-content: flex-start;
    flex-wrap: wrap;
    .b_btn {
      font-size: .ui-font(12px) [];
    }
  }
  .import-tools .b_btn:first-child:enabled {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
  }
</style>
