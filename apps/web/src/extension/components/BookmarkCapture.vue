<template>
  <section class="ln-extension-view ln-extension-form-view ln-extension-bookmark-view">
    <section v-if="otherPage" class="ln-card switch-page" role="status">
      <strong>{{ t('browserExtension.panel.changedPage') }}</strong>
      <p>{{ t('browserExtension.panel.keepBoth') }}</p>
      <small>{{ draft.name || draft.url }} → {{ otherPage.title || otherPage.url }}</small>
      <div class="ln-row">
        <BButton @click="otherPage = null">{{ t('browserExtension.panel.keep') }}</BButton>
        <BButton type="primary" @click="switchPage">{{ t('browserExtension.panel.useCurrent') }}</BButton>
      </div>
    </section>
    <div class="ln-extension-bookmark-mode" role="group" :aria-label="t('browserExtension.bookmark.modeLabel')">
      <BButton
        block
        :class="{ 'is-active': draft.mode === 'inbox' }"
        :aria-pressed="draft.mode === 'inbox'"
        :disabled="busy"
        @click="selectMode('inbox')"
      >
        <strong>{{ t('browserExtension.bookmark.modeInbox') }}</strong>
      </BButton>
      <BButton
        block
        :class="{ 'is-active': draft.mode === 'formal' }"
        :aria-pressed="draft.mode === 'formal'"
        :disabled="busy"
        @click="selectMode('formal')"
      >
        <strong>{{ t('browserExtension.bookmark.modeFormal') }}</strong>
      </BButton>
    </div>
    <div v-if="capturing" class="ln-extension-inline-state">
      <BLoading :loading="true" inline :title="t('browserExtension.bookmark.readingPage')" />
    </div>
    <p v-else-if="captureWarning" class="ln-extension-notice is-warning" role="status">{{ captureWarning }}</p>

    <div class="ln-extension-field">
      <div class="ln-row">
        <label for="extension-bookmark-url">{{ t('browserExtension.bookmark.url') }}</label>
        <BButton
          type="text"
          size="inline"
          :disabled="busy"
          :loading="refillingPage"
          :title="t('browserExtension.bookmark.fillCurrentPageHint')"
          @click="fillCurrentPage"
        >
          {{ t('browserExtension.panel.fill') }}
        </BButton>
      </div>
      <BInput
        id="extension-bookmark-url"
        ref="urlInput"
        :disabled="busy"
        v-model:value="draft.url"
        :placeholder="t('browserExtension.bookmark.urlPlaceholder')"
      />
    </div>
    <div class="ln-extension-field">
      <label for="extension-bookmark-name">{{ t('browserExtension.bookmark.name') }}</label>
      <BInput
        id="extension-bookmark-name"
        :disabled="busy"
        v-model:value="draft.name"
        :placeholder="t('browserExtension.bookmark.namePlaceholder')"
      />
    </div>
    <div class="ln-extension-field">
      <div class="ln-row">
        <label for="extension-bookmark-description">{{ t('browserExtension.bookmark.descriptionLabel') }}</label>
        <BButton
          v-if="draft.mode === 'formal'"
          type="text"
          size="inline"
          :loading="aiLoading"
          :disabled="busy"
          :title="t('browserExtension.bookmark.aiDescription')"
          @click="generateWithAi()"
        >
          <SvgIcon :src="icon.common.magicWand" size="15" />
          {{ t(aiGenerated ? 'browserExtension.bookmark.aiRegenerate' : 'browserExtension.bookmark.aiGenerate') }}
        </BButton>
      </div>
      <BInput
        id="extension-bookmark-description"
        :disabled="busy"
        v-model:value="draft.description"
        type="textarea"
        :rows="3"
        :placeholder="t('browserExtension.bookmark.descriptionPlaceholder')"
      />
    </div>

    <div v-if="draft.mode === 'formal'" class="ln-extension-field">
      <div class="ln-row">
        <label id="extension-bookmark-tags">{{ t('browserExtension.bookmark.tags') }}</label>
        <small>{{ draft.selectedTagIds.length + draft.selectedNewTags.length }} / 4</small>
      </div>
      <BSelect
        :value="draft.selectedTagIds"
        @update:value="updateSelectedTagIds"
        mode="multiple"
        chip-tone="tag"
        :max-tag-count="4"
        :options="tagOptions"
        :loading="tagsLoading"
        :show-search="true"
        :aria-labelledby="'extension-bookmark-tags'"
        :placeholder="
          authenticated ? t('browserExtension.bookmark.tagsPlaceholder') : t('browserExtension.bookmark.tagsAfterLogin')
        "
        :disabled="!authenticated || busy"
      />
      <div v-if="suggestedNewTags.length" class="ln-extension-suggested-tags">
        <span>{{ t('browserExtension.bookmark.newTags') }}</span>
        <BCheckbox
          v-for="tag in suggestedNewTags"
          :key="tag"
          :disabled="busy"
          :checked="draft.selectedNewTags.includes(tag)"
          @change="toggleNewTag(tag, $event)"
        >
          {{ tag }}
        </BCheckbox>
      </div>
    </div>

    <p v-if="errorMessage" class="ln-extension-inline-error" role="alert">{{ errorMessage }}</p>

    <p class="ln-hint">
      {{
        t(draft.mode === 'formal' ? 'browserExtension.bookmark.aiDescription' : 'browserExtension.bookmark.inboxHint')
      }}
      <MemberToolAllowanceLink
        v-if="draft.mode === 'formal' && remaining !== null"
        tool="bookmark"
        :remaining="remaining"
        :external-href="membershipUrl"
      />
    </p>
    <footer class="ln-actions">
      <span>{{ t(draft.mode === 'formal' ? 'browserExtension.bookmark.title' : 'browserExtension.panel.inbox') }}</span>
      <BButton
        type="primary"
        aria-keyshortcuts="Meta+Enter Control+Enter"
        :loading="saving"
        :disabled="busy"
        @click="saveSelectedMode"
      >
        <SvgIcon :src="icon.organize.check" size="16" />
        {{ t(draft.mode === 'formal' ? 'browserExtension.bookmark.saveFormal' : 'browserExtension.batch.save') }}
        <kbd aria-hidden="true" class="ln-save-keys"></kbd>
      </BButton>
    </footer>
  </section>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import {
    captureCurrentPageText,
    captureCurrentTabAddress,
    captureTriggeredPage,
    isWebPageUrl,
    prepareCurrentPageTextCapture,
  } from '../capture';
  import { extensionResourceUrl } from '../success';
  import MemberToolAllowanceLink from '@/view/membership/MemberToolAllowanceLink.vue';
  import { useAccountToolRemaining } from '@/composables/useAccountToolRemaining';
  import type { MembershipCenterData } from '@/api/membershipApi';
  import { EXTENSION_APP_ORIGIN, ExtensionApiError, extensionRequest, isExtensionAuthError } from '../api';
  import { resolveExtensionOperationReceipt } from '../operationIdempotency';
  import type { ExtensionBookmarkAiAdoption } from '../bookmarkAiAdoption';
  import type {
    BookmarkDraft,
    CapturedPage,
    CapturedPageText,
    ExtensionOperationReceipt,
    ExtensionSuccess,
    PreparedPageTextCapture,
  } from '../types';
  import { buildBookmarkCapturePayload } from '@/utils/bookmarkCapture.ts';
  import { getAiQuotaErrorPresentation } from '@/utils/aiQuotaErrorPresentation';
  import { validateAiSkillResponse } from '@lightnote/shared/ai-skill-protocol';

  const props = defineProps<{
    ownerId: string;
    initialDraft: BookmarkDraft | null;
    resume?: boolean;
    manual?: boolean;
    aiAdoption: ExtensionBookmarkAiAdoption;
  }>();
  const emit = defineEmits<{
    'page-changed': [url: string];
    separate: [];
    'auth-required': [];
    busy: [value: boolean];
    draft: [value: BookmarkDraft];
    success: [result: ExtensionSuccess];
  }>();
  const { t } = useI18n();
  const draft = reactive<BookmarkDraft>({
    mode: 'formal',
    url: '',
    name: '',
    description: '',
    selectedTagIds: [],
    selectedNewTags: [],
    ...(props.initialDraft ? structuredClone(props.initialDraft) : {}),
  });
  const capturing = ref(true);
  const urlInput = ref<InstanceType<typeof BInput>>();
  let edited = Boolean(props.initialDraft);
  let replacing = false;
  const refillingPage = ref(false);
  const captureWarning = ref('');
  const errorMessage = ref('');
  const tagsLoading = ref(false);
  const aiLoading = ref(false);
  const aiGenerated = ref(false);
  const savingMode = ref<'formal' | 'inbox' | ''>('');
  const tagOptions = ref<Array<{ label: string; value: string }>>([]);
  const suggestedNewTags = ref<string[]>(props.initialDraft?.suggestedNewTags || []);
  const otherPage = ref<CapturedPage | null>(null);
  const busy = computed(
    () => saving.value || capturing.value || refillingPage.value || aiLoading.value || Boolean(otherPage.value),
  );

  function replacePage(page: CapturedPage) {
    replacing = true;
    edited = false;
    draft.url = page.url;
    draft.name = page.title.slice(0, 255);
    draft.description = page.selection;
    draft.selectedTagIds = [];
    draft.selectedNewTags = [];
    suggestedNewTags.value = [];
    draft.operations = {};
    replacing = false;
    aiGenerated.value = false;
    captureWarning.value = '';
  }

  function switchPage() {
    if (!otherPage.value) return;
    emit('separate');
    props.aiAdoption.reset();
    replacePage(otherPage.value);
    otherPage.value = null;
    errorMessage.value = '';
    void refreshPageCaptureTarget();
  }
  const pageCaptureTarget = ref<PreparedPageTextCapture | null>(null);
  let pageCaptureTargetRequest = 0;
  const requests = new AbortController();
  const membershipUrl = `${EXTENSION_APP_ORIGIN}/membership`;
  const { remaining, refresh: refreshAllowance } = useAccountToolRemaining(
    'bookmark',
    () => (draft.mode === 'formal' ? props.ownerId : ''),
    () =>
      extensionRequest<MembershipCenterData>('/api/support/membership', {
        expectedUserId: props.ownerId,
        signal: requests.signal,
        silentAuthFailure: true,
      }),
  );
  const authenticated = computed(() => Boolean(props.ownerId));
  const saving = computed(() => Boolean(savingMode.value));

  function bookmarkDraftSnapshot(): BookmarkDraft {
    const operations: Partial<Record<'formal' | 'inbox', ExtensionOperationReceipt>> = {};
    if (draft.operations?.formal) operations.formal = { ...draft.operations.formal };
    if (draft.operations?.inbox) operations.inbox = { ...draft.operations.inbox };
    return {
      mode: draft.mode,
      url: draft.url,
      name: draft.name,
      description: draft.description,
      selectedTagIds: [...draft.selectedTagIds],
      selectedNewTags: [...draft.selectedNewTags],
      suggestedNewTags: [...suggestedNewTags.value],
      ...(Object.keys(operations).length ? { operations } : {}),
    };
  }

  function selectMode(mode: 'formal' | 'inbox') {
    if (draft.mode === mode) return;
    draft.mode = mode;
    errorMessage.value = '';
    if (mode === 'formal' && authenticated.value) void loadTags();
  }

  function normalizeUrl(value: string): string | null {
    try {
      const withProtocol = /^[a-z][a-z\d+.-]*:/iu.test(value.trim()) ? value.trim() : `https://${value.trim()}`;
      const url = new URL(withProtocol);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
    } catch {
      return null;
    }
  }

  function isSamePageUrl(left: string, right: string) {
    try {
      const leftUrl = new URL(left);
      const rightUrl = new URL(right);
      leftUrl.hash = '';
      rightUrl.hash = '';
      return leftUrl.href === rightUrl.href;
    } catch {
      return false;
    }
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

  async function fillCurrentPage() {
    if (capturing.value || refillingPage.value || saving.value || aiLoading.value) return;
    refillingPage.value = true;
    captureWarning.value = '';
    errorMessage.value = '';
    try {
      const page = await captureCurrentTabAddress();
      if (!isWebPageUrl(page.url)) {
        captureWarning.value = t('browserExtension.panel.restrictedManual');
        return;
      }
      if (edited && page.url !== draft.url) {
        otherPage.value = { ...page, selection: '' };
        return;
      }
      if (draft.url !== page.url) {
        replacePage({ ...page, selection: '' });
        props.aiAdoption.reset();
        void refreshPageCaptureTarget();
        return;
      }
      draft.url = page.url;
      draft.name = page.title.slice(0, 255);
      void refreshPageCaptureTarget();
    } catch {
      captureWarning.value = t('browserExtension.bookmark.captureFailed');
    } finally {
      refillingPage.value = false;
    }
  }

  async function loadTags() {
    const owner = props.ownerId;
    if (!owner || tagsLoading.value) return;
    tagsLoading.value = true;
    try {
      const data = await extensionRequest('/api/bookmark/queryTagList', {
        body: { filters: {} },
        requireAuth: true,
        expectedUserId: owner,
        signal: requests.signal,
      });
      if (requests.signal.aborted || props.ownerId !== owner) return;
      tagOptions.value = (Array.isArray(data) ? data : []).map((tag: any) => ({
        label: String(tag.name || ''),
        value: String(tag.id || ''),
      }));
    } catch (error) {
      if (isExtensionAuthError(error)) emit('auth-required');
    } finally {
      tagsLoading.value = false;
    }
  }

  function toggleNewTag(tag: string, checked: boolean) {
    if (checked) {
      if (draft.selectedTagIds.length + draft.selectedNewTags.length >= 4) {
        errorMessage.value = t('browserExtension.bookmark.tooManyTags');
        return;
      }
      if (!draft.selectedNewTags.includes(tag)) {
        draft.selectedNewTags.push(tag);
        props.aiAdoption.selectNewTag(tag);
      }
    } else {
      draft.selectedNewTags = draft.selectedNewTags.filter((item) => item !== tag);
    }
  }

  function updateSelectedTagIds(value: unknown) {
    const tagIds = [...new Set((Array.isArray(value) ? value : []).map(String).filter(Boolean))];
    if (tagIds.length + draft.selectedNewTags.length > 4) {
      errorMessage.value = t('browserExtension.bookmark.tooManyTags');
      return;
    }
    draft.selectedTagIds = tagIds;
  }

  async function generateWithAi(paidConfirmed = false) {
    const owner = props.ownerId;
    if (!owner) return emit('auth-required');
    const url = normalizeUrl(draft.url);
    if (!url) {
      errorMessage.value = t('browserExtension.bookmark.invalidUrl');
      return;
    }
    draft.url = url;
    props.aiAdoption.setUrl(url);
    const attribution = props.aiAdoption.begin();
    // 权限申请必须直接发生在按钮点击的同步调用栈里；失败时仅退回服务端公开网页读取。
    let pageTextPromise: Promise<CapturedPageText | null> | null = null;
    const captureTarget = pageCaptureTarget.value;
    if (captureTarget && isSamePageUrl(captureTarget.url, url)) {
      try {
        pageTextPromise = captureCurrentPageText(captureTarget, 12_000).catch(() => {
          void refreshPageCaptureTarget();
          return null;
        });
      } catch {
        pageTextPromise = null;
        void refreshPageCaptureTarget();
      }
    }
    aiLoading.value = true;
    errorMessage.value = '';
    try {
      await loadTags();
      const capturedPage = await pageTextPromise;
      const pageContext =
        capturedPage && isSamePageUrl(capturedPage.url, url) && (capturedPage.title || capturedPage.text)
          ? {
              url,
              title: String(capturedPage.title || '').slice(0, 500),
              text: String(capturedPage.text || '').slice(0, 12_000),
            }
          : null;
      const data = await extensionRequest('/api/ai/skills/execute', {
        membershipPaidConfirmed: paidConfirmed,
        requireAuth: true,
        expectedUserId: owner,
        signal: requests.signal,
        body: {
          protocolVersion: 1,
          requestId: crypto.randomUUID(),
          skillId: 'bookmark.parse_url',
          skillVersion: 1,
          threadId: null,
          input: { url, ...(pageContext ? { pageContext } : {}) },
          scope: { resourceRefs: [] },
          client: {
            locale: navigator.language || 'zh-CN',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Singapore',
            surface: 'browser_extension.bookmark',
          },
        },
      });
      if (requests.signal.aborted || props.ownerId !== owner || !attribution.current()) return;
      const result = validateAiSkillResponse(data);
      if (!['completed', 'preview_ready'].includes(result.status)) {
        throw new Error(t('browserExtension.bookmark.aiFailed'));
      }
      const before = adoptionFields();
      const fields = (result.result?.fields || {}) as Record<string, unknown>;
      if (fields.name) draft.name = String(fields.name);
      if (fields.description) draft.description = String(fields.description);
      const validIds = new Set(tagOptions.value.map((option) => option.value));
      draft.selectedTagIds = [
        ...new Set<string>(
          (Array.isArray(fields.matchedTagIds) ? fields.matchedTagIds : [])
            .map(String)
            .filter((id: string) => validIds.has(id)),
        ),
      ].slice(0, 4);
      suggestedNewTags.value = [
        ...new Set<string>(
          (Array.isArray(fields.newTags) ? fields.newTags : [])
            .map((tag: unknown) => String(tag || '').trim())
            .filter(Boolean),
        ),
      ].slice(0, 4);
      draft.selectedNewTags = draft.selectedNewTags.filter((tag) => suggestedNewTags.value.includes(tag));
      attribution.filled(result.requestId, before, adoptionFields(), suggestedNewTags.value);
      aiGenerated.value = true;
    } catch (error: any) {
      if (error?.code === 'MEMBERSHIP_DAILY_LIMIT' && !paidConfirmed) {
        Alert.alert({
          title: '今日书签识别次数已用完',
          content: '继续将按实际用量扣除 AI 额度。',
          okText: '使用 AI 额度',
          onOk: () => {
            if (owner === props.ownerId && !requests.signal.aborted) void generateWithAi(true);
          },
        });
      } else if (isExtensionAuthError(error)) emit('auth-required');
      else {
        const quotaFailure = getAiQuotaErrorPresentation(error, (key, params) => t(key, params));
        errorMessage.value =
          quotaFailure?.message ||
          (error?.code === 'AI_SKILL_OUTPUT_EMPTY' ? t('browserExtension.bookmark.aiFailed') : error?.message) ||
          t('browserExtension.bookmark.aiFailed');
      }
    } finally {
      if (!requests.signal.aborted && owner === props.ownerId) void refreshAllowance();
      aiLoading.value = false;
    }
  }

  function showDuplicate(id: string, inbox: boolean) {
    const href = extensionResourceUrl({ type: 'bookmark', resourceId: id, title: draft.name });
    Alert.alert({
      title: t('browserExtension.panel.duplicate'),
      content: t(inbox ? 'browserExtension.panel.duplicateInboxDraft' : 'browserExtension.panel.duplicateDraft'),
      okText: t('browserExtension.panel.view_bookmark'),
      cancelText: t('browserExtension.panel.continueEditing'),
      onOk: () => {
        if (!requests.signal.aborted) window.open(href, '_blank', 'noopener,noreferrer');
      },
    });
  }

  async function save(mode: 'formal' | 'inbox') {
    const owner = props.ownerId;
    if (!owner) return emit('auth-required');
    if (mode === 'formal' && draft.selectedTagIds.length + draft.selectedNewTags.length > 4) {
      errorMessage.value = t('browserExtension.bookmark.tooManyTags');
      return;
    }
    const url = normalizeUrl(draft.url);
    if (!url) {
      errorMessage.value = t('browserExtension.bookmark.invalidUrl');
      return;
    }
    const hostname = new URL(url).hostname;
    const name = draft.name.trim() || hostname;
    savingMode.value = mode;
    emit('busy', true);
    errorMessage.value = '';
    const payload = buildBookmarkCapturePayload({
      mode,
      source: 'browser_extension',
      url,
      name,
      description: draft.description.trim(),
      relatedTags: draft.selectedTagIds,
      relatedTagNames: draft.selectedNewTags,
    });
    const recordSaved = props.aiAdoption.prepareSave({
      name: payload.name,
      description: payload.description,
      relatedTags: [
        ...(payload.relatedTags || []).map((id) => `id:${id}`),
        ...(payload.relatedTagNames || []).map((tag) => `name:${tag}`),
      ],
    });
    try {
      const operation = await resolveExtensionOperationReceipt({
        current: draft.operations?.[mode],
        scope: `bookmark:${mode}`,
        payload,
      });
      draft.operations = { ...(draft.operations || {}), [mode]: operation };
      const result = await extensionRequest('/api/bookmark/addBookmark', {
        body: { ...payload, idempotencyKey: operation.key },
        requireAuth: true,
        expectedUserId: owner,
        signal: requests.signal,
      });
      if (requests.signal.aborted || props.ownerId !== owner) return;
      if (result.duplicate && edited) {
        showDuplicate(String(result.id), Boolean(result.addedToInbox));
        return;
      }
      if (!result.duplicate) recordSaved();
      props.aiAdoption.reset();
      emit('success', {
        type: 'bookmark',
        resourceId: String(result.id || ''),
        hostname,
        title: String(result.name || name),
        duplicate: Boolean(result.duplicate),
        inbox: mode === 'inbox' && Boolean(result.addedToInbox),
      });
    } catch (error: any) {
      if (requests.signal.aborted || props.ownerId !== owner) return;
      if (isExtensionAuthError(error)) emit('auth-required');
      else if (error instanceof ExtensionApiError && error.code === 'DUPLICATE_URL' && error.data?.duplicate) {
        showDuplicate(String(error.data.duplicate.id), false);
      } else errorMessage.value = error?.message || t('browserExtension.bookmark.saveFailed');
    } finally {
      savingMode.value = '';
      if (!requests.signal.aborted) emit('busy', false);
    }
  }

  function saveFormal() {
    return save('formal');
  }
  function saveToInbox() {
    return save('inbox');
  }
  function saveSelectedMode() {
    return draft.mode === 'inbox' ? saveToInbox() : saveFormal();
  }

  function adoptionFields() {
    return {
      name: draft.name,
      description: draft.description,
      relatedTags: [
        ...draft.selectedTagIds.map((id) => `id:${id}`),
        ...draft.selectedNewTags.map((tag) => `name:${tag}`),
      ],
    };
  }

  // Only changes to editable fields turn an automatic preview into a draft.
  watch(
    () => [
      draft.url,
      draft.name,
      draft.description,
      draft.selectedTagIds,
      draft.selectedNewTags,
      suggestedNewTags.value,
    ],
    () => {
      if (!capturing.value && !replacing && !refillingPage.value) edited = true;
    },
    { deep: true, flush: 'sync' },
  );
  watch(
    [draft, suggestedNewTags],
    () => {
      if (edited && !replacing) emit('draft', bookmarkDraftSnapshot());
    },
    { deep: true, flush: 'sync' },
  );
  watch(
    () => draft.url,
    () => {
      if (draft.url) captureWarning.value = '';
      aiGenerated.value = false;
      if (!capturing.value) props.aiAdoption.setUrl(normalizeUrl(draft.url) || draft.url);
    },
    { flush: 'sync' },
  );
  watch(
    () => props.ownerId,
    (value) => {
      if (value && draft.mode === 'formal') void loadTags();
    },
  );

  onMounted(async () => {
    void refreshPageCaptureTarget();
    try {
      if (props.manual) {
        captureWarning.value = t('browserExtension.panel.restrictedManual');
      } else if (!props.resume || !props.initialDraft) {
        const page = await captureTriggeredPage();
        if (requests.signal.aborted) return;
        if (!isWebPageUrl(page.url)) {
          if (props.initialDraft) {
            emit('separate');
            replacePage({ ...page, url: '', title: '', selection: '' });
          }
          captureWarning.value = t('browserExtension.panel.restrictedManual');
        } else if (!props.initialDraft) replacePage(page);
        else if (draft.url !== page.url) {
          otherPage.value = page;
          emit('page-changed', page.url);
        }
      }
    } catch {
      captureWarning.value = t('browserExtension.bookmark.captureFailed');
    } finally {
      if (!requests.signal.aborted) props.aiAdoption.setUrl(normalizeUrl(draft.url) || draft.url);
      capturing.value = false;
      if (captureWarning.value && !draft.url) void nextTick(() => urlInput.value?.focus());
    }
    if (authenticated.value && draft.mode === 'formal' && !requests.signal.aborted) void loadTags();
  });
  onBeforeUnmount(() => requests.abort());
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .ln-extension-bookmark-mode {
    display: flex;
    gap: .ui-space(4px) [];
    background: var(--workspace-hover);
    padding: .ui-space(4px) [];
    border-radius: 10px;
    .b_btn {
      background: transparent;
      height: auto;
      min-height: .ui-control(32px) [];
      padding: .ui-space(4px) [];
      white-space: normal;
      line-height: 1.25;
      color: var(--workspace-muted);
      font-size: .ui-font(13px) [];
    }
    .is-active {
      background: var(--workspace-content);
      box-shadow: 0 1px 4px #23215410;
      color: var(--workspace-purple-text);
    }
  }
  .ln-extension-suggested-tags {
    display: flex;
    flex-wrap: wrap;
    gap: .ui-space(8px) [];
    > span {
      width: 100%;
      color: var(--workspace-muted);
    }
  }
  .ln-extension-notice {
    margin: 0;
    font-size: .ui-font(12px) [];
    color: var(--workspace-muted);
  }
  .switch-page {
    color: var(--workspace-muted);
    padding: .ui-space(12px) [];
    overflow-wrap: anywhere;
    border-color: var(--workspace-purple-text);
    .ln-row {
      margin-top: .ui-space(12px) [];
      flex-wrap: wrap;
    }
  }
  .ln-extension-field {
    :deep(.b-textarea) {
      resize: vertical;
    }
    .b_btn {
      gap: .ui-space(4px) [];
      font-size: .ui-font(12px) [];
    }
  }
  small {
    color: var(--workspace-muted);
  }
</style>
