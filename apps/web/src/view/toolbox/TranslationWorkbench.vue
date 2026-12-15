<template>
  <main class="translation-workbench" data-mobile-resource-scroll>
    <ToolboxPageHeader
      tool-id="translation"
      class="translation-page-header"
      :native-mobile-back="false"
      @back="returnToToolbox"
    >
      <template #actions
        ><BButton class="translation-history-trigger" @click="historyOpen = true">{{
          t('translation.history')
        }}</BButton></template
      >
    </ToolboxPageHeader>
    <aside class="translation-history-desktop"
      ><TranslationHistory
        :selected="activeJobId"
        :disabled="locked"
        :revision="historyRevision"
        @select="openRecord"
        @deleted="onRecordsDeleted"
    /></aside>
    <section class="translation-workspace" :class="{ 'requirements-open': requirementsOpen }">
      <div class="translation-record-loading"
        ><BLoading :loading="recordLoading" inline :title="t('common.loading')"
      /></div>
      <div class="translation-body" :class="{ 'has-result': showResult }">
        <section class="translation-language">
          <BTabs
            variant="pill"
            :active-tab="mode"
            @update:active-tab="!locked && (mode = $event)"
            :options="[
              { key: 'text', label: t('translation.text'), disabled: locked },
              { key: 'resource', label: t('translation.resource'), disabled: locked },
            ]"
          />
          <h2>{{ t('translation.languageLabel') }}</h2>
          <div class="translation-toolbar">
            <BSelect
              variant="default"
              v-model:value="sourceLanguage"
              :aria-label="t('translation.source')"
              :options="sourceOptions"
              :disabled="locked"
            />
            <SvgIcon :src="icon.toolbox.arrow" size="16" />
            <BSelect
              variant="default"
              v-model:value="targetLanguage"
              :aria-label="t('translation.target')"
              :options="languages"
              :disabled="locked"
            />
            <BButton
              class="translation-requirements-toggle"
              type="text"
              :aria-expanded="requirementsOpen"
              @click="toggleRequirements"
              >{{ t('translation.requirementsShort')
              }}<SvgIcon
                :src="icon.noteTree.chevron"
                size="14"
                aria-hidden="true"
                :class="{ 'is-expanded': requirementsOpen }"
            /></BButton>
          </div>
        </section>
        <BInput
          v-if="requirementsOpen"
          ref="requirementsField"
          v-model:value="requirements"
          type="textarea"
          :rows="3"
          :maxlength="1000"
          :disabled="locked"
          :placeholder="t('translation.requirementsHint')"
        />
        <div
          class="translation-editor"
          :class="{
            'has-output': true,
            'is-active': showResult,
          }"
        >
          <section class="translation-source" :class="{ 'source-collapsed': showResult && !sourceOpen }">
            <BButton
              v-if="showResult"
              class="translation-source-toggle"
              :aria-expanded="sourceOpen"
              @click="sourceOpen = !sourceOpen"
            >
              <span class="translation-source-label"
                ><strong>{{ t('translation.original') }}</strong>
                <small>{{ (mode === 'text' ? text.length : originalText.length).toLocaleString() }}</small>
              </span>
              <SvgIcon :src="icon.noteTree.chevron" size="14" :class="{ 'is-expanded': sourceOpen }" />
            </BButton>
            <div class="translation-source-content">
              <strong class="translation-pane-title">{{ t('translation.original') }}</strong>
              <section v-if="mode === 'resource'" class="translation-material">
                <h2>{{ t('translation.materialLabel') }}</h2>
                <div v-if="resources[0]" class="translation-selected">
                  <SvgIcon :src="selectedIcon" size="26" />
                  <div class="translation-selected-copy"
                    ><strong>{{ resources[0].title }}</strong
                    ><span>{{ t(`ai.sourceTypes.${resources[0].type}`) }}</span></div
                  >
                  <BButton type="text" :disabled="locked" @click="openPicker">{{
                    t('translation.changeMaterial')
                  }}</BButton>
                </div>
                <BButton v-else class="translation-choose" :disabled="locked" @click="openPicker"
                  ><SvgIcon :src="icon.resource.note" size="24" /><span
                    ><strong>{{ t('translation.chooseMaterial') }}</strong
                    ><small>{{ t('translation.materialKinds') }}</small></span
                  ><SvgIcon :src="icon.toolbox.arrow" size="16"
                /></BButton>
              </section>
              <template v-if="mode === 'text'">
                <BInput
                  v-model:value="text"
                  type="textarea"
                  :rows="8"
                  :readonly="locked"
                  :placeholder="t('translation.placeholder')"
                />
                <span class="translation-count" :class="{ 'is-error': text.length > 30000 }"
                  >{{ text.length.toLocaleString() }} / 30,000</span
                >
                <ToolboxFeedback v-if="text.length > 30000" state="error">{{
                  t('translation.tooLong')
                }}</ToolboxFeedback>
              </template>
              <article v-else-if="originalText" class="translation-prose" v-html="originalHtml"></article>
              <p v-if="mode === 'resource'" class="translation-source-hint">{{ t('translation.availableText') }}</p>
            </div>
          </section>
          <section class="translation-output" :class="{ 'is-empty': !showResult }" :aria-busy="busy">
            <div class="translation-output-heading"
              ><strong>{{ t('translation.translated') }}</strong
              ><BLoading v-if="busy" inline loading :title="t(reconnecting ? 'translation.reconnecting' : streamedText ? 'translation.translating' : activeJobId ? 'translation.waitingForText' : 'translation.preparing')"
            /></div>
            <div ref="outputScroll" class="translation-output-scroll" @scroll="trackOutputScroll">
              <article v-if="showResult" class="translation-prose" v-html="translatedHtml"></article>
              <div v-else-if="!busy && !recordLoading" class="translation-empty"
                ><span class="drop-art is-translation" aria-hidden="true"><span class="illustration"></span></span><strong>{{ t('translation.emptyTitle') }}</strong
                ><p>{{ t('translation.emptyHint') }}</p></div
              >
            </div>
          </section>
        </div>
        <ToolboxFeedback v-if="error && !historyOpen" state="error">{{ error }}</ToolboxFeedback>
      </div>
      <footer class="translation-footer">
        <span class="translation-footer-spacer"></span>
        <BButton v-if="busy" :disabled="!activeJobId || stopping" :loading="stopping" @click="stop">{{
          t('translation.stop')
        }}</BButton>
        <template v-else-if="artifact">
          <BButton :disabled="!valid || recordLoading" @click="retranslate">{{ t('translation.translate') }}</BButton>
          <BButton :disabled="recordLoading" @click="copyResult">{{ t('translation.copy') }}</BButton>
          <BButton type="primary" :disabled="recordLoading" @click="saveResult">{{ t('translation.save') }}</BButton>
        </template>
        <BButton v-else type="primary" :disabled="!valid || recordLoading" @click="start">{{
          quote?.confirmOrdinaryRate && !uncertain ? '确认使用 AI 额度翻译' : t(uncertain ? 'translation.reconnect' : 'translation.translate')
        }}</BButton>
      </footer>
    </section>
    <BModal
      v-model:visible="historyOpen"
      :title="t('translation.history')"
      :show-footer="false"
      fullscreen-mobile
      width="var(--ui-layout-320, 320px)"
    >
      <div class="translation-history-mobile">
        <ToolboxFeedback v-if="failedRecordId" state="error"
          >{{ t('translation.historyFailed') }}
          <template #actions
            ><BButton :disabled="recordLoading" @click="openRecord(failedRecordId)">{{
              t('common.retry')
            }}</BButton></template
          >
        </ToolboxFeedback>
        <TranslationHistory
          v-if="historyOpen"
          :selected="activeJobId"
          :disabled="busy || uncertain"
          :pending-id="pendingRecordId"
          :revision="historyRevision"
          @select="openRecord"
          @deleted="onRecordsDeleted"
        />
      </div>
    </BModal>
    <BModal
      v-model:visible="pickerOpen"
      :title="t('translation.chooseMaterial')"
      width="var(--ui-layout-680, 680px)"
      fullscreen-mobile
      :show-footer="false"
    >
      <template #mobileHeader="{ close }"
        ><div class="translation-picker-header"
          ><BButton type="text" icon-only :aria-label="t('translation.backToTranslation')" @click="close"
            ><SvgIcon :src="icon.toolbox.back" size="20" /></BButton
          ><strong>{{ t('translation.chooseMaterial') }}</strong></div
        ></template
      >
      <div class="translation-picker">
        <BInput
          v-model:value="pickerKeyword"
          :placeholder="t('toolbox.workbench.resourceSearchPlaceholder')"
          clearable
        />
        <BTabs v-model:active-tab="pickerType" :options="pickerTabs" />
        <ResourcePickerPanel
          v-if="pickerOpen"
          :allowed-types="pickerTypes"
          :keyword="pickerKeyword"
          :show-search="false"
          :auto-focus="false"
          :include-note-scopes="false"
          :page-scroll="false"
          exhaustive
          fill
          @select="chooseMaterial"
          ><template #resource-icon="{ item }"
            ><SvgIcon :src="materialIcon(item.type)" size="24" class="translation-picker-icon" /></template
        ></ResourcePickerPanel>
        <p>{{ t('translation.pickAndReturn') }}</p>
      </div>
    </BModal>
  </main>
</template>
<script setup lang="ts">
  import { requestUuid } from '@/utils/requestUuid';
  import ToolboxFeedback from './components/ToolboxFeedback.vue';
  import ToolboxPageHeader from './components/ToolboxPageHeader.vue';
  import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter, useRoute } from 'vue-router';
  import { useUserStore } from '@/store';
  import { buildNoteDetailRequestScope } from '@/api/noteDetailPrefetch';
  import {
    fetchTranslationRecord,
    fetchToolboxArtifact,
    createToolboxQuote,
    cancelToolboxJob,
    type ToolboxInput,
    type ToolboxQuote,
    type ToolboxArtifact,
  } from '@/api/toolbox';
  import { toolboxErrorMessageKey, toolboxQuoteInvalidated } from '@/utils/toolboxErrorPresentation';
  import { takeTranslation } from '@/utils/translationHandoff';
  import type { ToolboxSelectedResource } from '@/utils/toolboxResourceSelection';
  import { recordAiProductEvent } from '@/api/aiTelemetry';
  import { streamTranslationWithReconnect } from '@/api/translationStream';
  import { saveToolboxNote } from '@/utils/saveToolboxNote';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import type { TranslationPair } from '@/utils/translationResult';
  import { createStreamingMarkdownRenderer } from '@/utils/aiMessageRender';
  import TranslationHistory from './components/TranslationHistory.vue';
  import ResourcePickerPanel from '@/components/resourcePicker/ResourcePickerPanel.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import type { ResourcePickerItem, ResourcePickerType } from '@/composables/useResourcePickerSearch';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { returnFromToolboxPage } from '@/utils/toolboxNavigation';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  const artifact = ref<ToolboxArtifact | null>(null);
  const streamedText = ref(''),
    originalText = ref(''),
    activeJobId = ref(''),
    sourceOpen = ref(false),
    stopping = ref(false);
  const showResult = computed(() => busy.value || !!artifact.value || !!streamedText.value || uncertain.value);
  const renderOriginal = createStreamingMarkdownRenderer();
  const renderTranslation = createStreamingMarkdownRenderer();
  const originalHtml = computed(() => renderOriginal(originalText.value));
  const translatedHtml = computed(() => renderTranslation(artifact.value?.content ?? streamedText.value));
  const outputScroll = ref<HTMLElement | null>(null);
  let followOutput = true;
  function trackOutputScroll() {
    const pane = outputScroll.value;
    if (pane) followOutput = pane.scrollHeight - pane.scrollTop - pane.clientHeight <= 32;
  }
  watch(streamedText, async () => {
    if (!followOutput) return;
    await nextTick();
    const pane = outputScroll.value;
    if (pane) pane.scrollTop = pane.scrollHeight;
  });
  let streamController: AbortController | null = null;
  function retranslate() {
    if (!valid.value || locked.value || !current()) return;
    quote.value = null;
    quoteRequestId = requestUuid();
    jobRequestId = requestUuid();
    void start();
  }
  async function copyResult() {
    if (!artifact.value) return;
    if (!(await copyTextToClipboard(artifact.value.content))) error.value = t('translation.copyFailed');
  }
  async function saveResult() {
    if (!artifact.value) return;
    const result = await saveToolboxNote({
      artifactId: artifact.value.id,
      version: artifact.value.version,
      title: artifact.value.title,
      saveFormat: 'translationOnly',
      description: t('translation.saveForm', { format: t('translation.translationOnly') }),
      isCurrent: current,
    });
    if (current() && result?.openAfterSave) {
      await router.push({
        path: `/noteLibrary/${encodeURIComponent(result.noteId)}`,
        query: {
          from: activeJobId.value
            ? `/toolbox/translation?record=${encodeURIComponent(activeJobId.value)}`
            : '/toolbox/translation',
        },
      });
    }
  }
  async function stop() {
    if (!activeJobId.value || stopping.value) return;
    stopping.value = true;
    try {
      const result = await cancelToolboxJob(activeJobId.value);
      if (current() && result.status === 'cancelled') {
        streamController?.abort();
        uncertain.value = false;
        quote.value = null;
        quoteRequestId = requestUuid();
        jobRequestId = requestUuid();
        error.value = t('translation.stopped');
      }
    } catch {
      if (current()) error.value = t('translation.stopFailed');
    } finally {
      stopping.value = false;
    }
  }
  const historyOpen = ref(false),
    historyRevision = ref(0),
    pendingRecordId = ref(''),
    failedRecordId = ref('');
  const recordLoading = computed(() => Boolean(pendingRecordId.value));
  let recordGeneration = 0;
  function onRecordsDeleted(ids: string[]) {
    if (ids.includes(activeJobId.value)) {
      activeJobId.value = '';
      artifact.value = null;
      streamedText.value = '';
      originalText.value = '';
      text.value = '';
      resources.value = [];
      mode.value = 'text';
      error.value = '';
      quote.value = null;
      preparedInput = null;
      quoteRequestId = requestUuid();
      jobRequestId = requestUuid();
      void router.replace({ path: '/toolbox/translation' });
    }
    historyRevision.value++;
  }
  function rememberRecord(id: string) {
    void router.replace({ path: '/toolbox/translation', query: { record: id } });
  }
  async function openRecord(id: string) {
    if (!id || pendingRecordId.value === id || busy.value || uncertain.value || !current()) return;
    const generation = ++recordGeneration;
    pendingRecordId.value = id;
    failedRecordId.value = '';
    error.value = '';
    try {
      const saved = await fetchTranslationRecord(id);
      if (generation !== recordGeneration || !current()) return;
      const result = saved.job.artifact?.id ? await fetchToolboxArtifact(saved.job.artifact.id) : null;
      if (generation !== recordGeneration || !current()) return;
      mode.value = 'text';
      resources.value = [];
      sourceLanguage.value = saved.options.sourceLanguage;
      targetLanguage.value = saved.options.targetLanguage;
      requirements.value = saved.options.question;
      originalText.value =
        saved.original ||
        (result?.meta?.translation?.segments || []).map((pair: TranslationPair) => pair.original).join('');
      text.value = originalText.value;
      artifact.value = result;
      streamedText.value = result?.content || '';
      activeJobId.value = id;
      sourceOpen.value = false;
      followOutput = true;
      quote.value = null;
      preparedInput = null;
      quoteRequestId = requestUuid();
      jobRequestId = requestUuid();
      await nextTick();
      historyOpen.value = false;
      rememberRecord(id);
      if (['queued', 'processing'].includes(saved.job.status)) {
        quote.value = { id: saved.quoteId } as ToolboxQuote;
        jobRequestId = saved.clientRequestId;
        pendingRecordId.value = '';
        await start();
      } else if (!result) {
        error.value = t(
          saved.job.artifactState === 'expired' ? 'translation.historyExpired' : 'translation.historyNoResult',
        );
      }
    } catch {
      if (current() && generation === recordGeneration) {
        error.value = t('translation.historyFailed');
        failedRecordId.value = id;
      }
    } finally {
      if (generation === recordGeneration) pendingRecordId.value = '';
    }
  }
  onMounted(() => {
    const id = typeof route.query?.record === 'string' ? route.query.record : '';
    if (id) void openRecord(id);
  });
  const requirementsOpen = ref(false);
  const requirementsField = ref<InstanceType<typeof BInput> | null>(null);
  async function toggleRequirements() {
    requirementsOpen.value = !requirementsOpen.value;
    if (!requirementsOpen.value || locked.value) return;
    await nextTick();
    requirementsField.value?.focus();
  }
  const pickerOpen = ref(false);
  const pickerType = ref('all');
  const pickerKeyword = ref('');
  const pickerTypes = computed<ResourcePickerType[]>(() =>
    pickerType.value === 'all' ? ['note', 'bookmark', 'file'] : [pickerType.value as ResourcePickerType],
  );
  const pickerTabs = computed(() => [
    { key: 'all', label: t('translation.allMaterials') },
    ...['note', 'bookmark', 'file'].map((key) => ({ key, label: t(`ai.sourceTypes.${key}`) })),
  ]);
  function chooseMaterial(item: ResourcePickerItem) {
    if (locked.value || !current()) return;
    resources.value = [item];
    pickerOpen.value = false;
  }
  function openPicker() {
    if (locked.value) return;
    pickerKeyword.value = '';
    pickerType.value = 'all';
    pickerOpen.value = true;
  }
  function materialIcon(type: string) {
    return type === 'bookmark' ? icon.resource.bookmark : type === 'file' ? icon.resource.file : icon.resource.note;
  }
  const selectedIcon = computed(() =>
    resources.value[0]?.type === 'bookmark'
      ? icon.resource.bookmark
      : resources.value[0]?.type === 'file'
        ? icon.resource.file
        : icon.resource.note,
  );

  const { t, locale } = useI18n(),
    router = useRouter(),
    route = useRoute(),
    user = useUserStore();
  useMobileTopBar(['toolboxTranslation'], {
    title: () => t('translation.title'),
    onBack: returnToToolbox,
    ownTopBar: true,
  });
  function returnToToolbox() {
    returnFromToolboxPage(router, 'workbench');
  }
  const owner = buildNoteDetailRequestScope(user),
    handoff = takeTranslation();
  const mode = ref('text'),
    text = ref(handoff?.text || ''),
    resources = ref<ToolboxSelectedResource[]>([]);
  const sourceLanguage = ref('auto'),
    targetLanguage = ref(locale.value.startsWith('zh') ? 'zh-CN' : 'en'),
    requirements = ref('');
  const languages = [
    { value: 'zh-CN', label: '简体中文' },
    { value: 'zh-TW', label: '繁體中文' },
    { value: 'en', label: 'English' },
    { value: 'ja', label: '日本語' },
    { value: 'ko', label: '한국어' },
    { value: 'fr', label: 'Français' },
    { value: 'de', label: 'Deutsch' },
    { value: 'es', label: 'Español' },
    { value: 'pt', label: 'Português' },
    { value: 'ru', label: 'Русский' },
  ];
  const sourceOptions = computed(() => [{ value: 'auto', label: t('translation.auto') }, ...languages]);
  const quote = ref<ToolboxQuote | null>(null),
    busy = ref(false),
    reconnecting = ref(false),
    uncertain = ref(false),
    error = ref('');
  let quoteRequestId = requestUuid(),
    disposed = false;
  let jobRequestId: string = requestUuid();
  let preparedInput: ToolboxInput | null = null;
  const current = () => !disposed && owner === buildNoteDetailRequestScope(user);
  const locked = computed(() => busy.value || uncertain.value || recordLoading.value);
  const valid = computed(() =>
    mode.value === 'text' ? !!text.value.trim() && text.value.length <= 30000 : resources.value.length === 1,
  );
  watch(
    [mode, text, resources, sourceLanguage, targetLanguage, requirements],
    () => {
      if (!locked.value) {
        // Editing a draft invalidates its quote, not the last completed result.
        quote.value = null;
        quoteRequestId = requestUuid();
        jobRequestId = requestUuid();
        preparedInput = null;
        error.value = '';
      }
    },
    { deep: true },
  );
  watch(
    () => buildNoteDetailRequestScope(user),
    () => {
      streamController?.abort();
      artifact.value = null;
      streamedText.value = '';
      originalText.value = '';
      pickerOpen.value = false;
      text.value = '';
      resources.value = [];
      quote.value = null;
      preparedInput = null;
      void router.replace('/toolbox');
    },
  );
  onBeforeUnmount(() => {
    disposed = true;
    releaseDisplayObserver?.();
    ++recordGeneration;
    streamController?.abort();
  });
  let releaseDisplayObserver: (() => void) | undefined;
  function trackFirstTranslationText(signal: AbortSignal) {
    let received = false;
    return async (content: string) => {
      const taskId = activeJobId.value;
      if (received || !taskId || !content.trim() || signal.aborted || !current()) return;
      received = true;
      const dimensions = {
        taskId, surface: window.innerWidth < 768 ? 'mobile' as const : 'desktop' as const,
      };
      void recordAiProductEvent('translation_first_received', { ...dimensions, observedAtMs: Date.now() });
      await nextTick();
      const article = outputScroll.value?.querySelector('article');
      if (typeof IntersectionObserver === 'undefined' || !article || !current() || signal.aborted || activeJobId.value !== taskId) return;
      // Two visible frames give the browser a paint opportunity after Vue commits the text.
      let frame = 0;
      let intersecting = false;
      const observer = new IntersectionObserver(([entry]) => {
        intersecting = entry.isIntersecting;
        schedule();
      });
      function schedule() {
        cancelAnimationFrame(frame);
        if (intersecting && !document.hidden) frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (!current() || signal.aborted || activeJobId.value !== taskId || !article?.isConnected) return cleanup();
            if (!document.hidden && intersecting && article.textContent?.trim()) {
              void recordAiProductEvent('translation_first_displayed', { ...dimensions, observedAtMs: Date.now() });
              cleanup();
            }
          });
        });
      }
      function cleanup() {
        cancelAnimationFrame(frame);
        observer.disconnect();
        document.removeEventListener('visibilitychange', schedule);
        signal.removeEventListener('abort', cleanup);
        if (releaseDisplayObserver === cleanup) releaseDisplayObserver = undefined;
      }
      releaseDisplayObserver?.();
      releaseDisplayObserver = cleanup;
      observer.observe(article);
      document.addEventListener('visibilitychange', schedule);
      signal.addEventListener('abort', cleanup, { once: true });
    };
  }
  async function start() {
    if (!valid.value || busy.value || recordLoading.value || !current()) return;
    busy.value = true;
    releaseDisplayObserver?.();
    reconnecting.value = false;
    streamController = null;
    error.value = '';
    let submissionStarted = false;
    try {
      if (!quote.value) {
        followOutput = true;
        sourceOpen.value = false;
        artifact.value = null;
        streamedText.value = '';
        originalText.value = mode.value === 'text' ? text.value : '';
        activeJobId.value = '';
        preparedInput = {
          ...(mode.value === 'text'
            ? { text: text.value }
            : { resourceRefs: resources.value.map(({ type, id }) => ({ type, id })) }),
          options: {
            sourceLanguage: sourceLanguage.value,
            targetLanguage: targetLanguage.value,
            question: requirements.value,
            acceptPartial: true,
            ...(handoff?.title && mode.value === 'text' ? { title: handoff.title.slice(0, 200) } : {}),
          },
        };
        const result = await createToolboxQuote({
          toolId: 'translation',
          input: preparedInput,
          billingMedium: 'ai_quota',
          clientRequestId: quoteRequestId,
        });
        if (!current()) return;
        quote.value = result;
        if (result.confirmOrdinaryRate) {
          error.value = '本次翻译超出会员次数或单次规格。继续将按实际模型用量扣除 AI 额度。';
          return;
        }
      }
      if (!current()) return;
      uncertain.value = true;
      streamController = new AbortController();
      if (!originalText.value) originalText.value = mode.value === 'text' ? text.value : '';
      submissionStarted = true;
      const trackFirstText = trackFirstTranslationText(streamController.signal);
      const result = await streamTranslationWithReconnect(
        { quoteId: quote.value.id, clientRequestId: jobRequestId },
        {
          signal: streamController.signal,
          onReconnect: () => { reconnecting.value = true; },
          onStart: (id) => {
            if (current()) {
              if (activeJobId.value === id) return;
              activeJobId.value = id;
              rememberRecord(id);
              historyRevision.value++;
            }
          },
          onSnapshot: (update) => {
            if (current()) {
              reconnecting.value = false;
              streamedText.value = update.content;
              void trackFirstText(update.content);
              if (typeof update.original === 'string') originalText.value = update.original;
            }
          },
        },
      );
      if (current()) {
        artifact.value = result;
        if (!originalText.value)
          originalText.value = (result.meta?.translation?.segments || [])
            .map((pair: TranslationPair) => pair.original)
            .join('');
        streamedText.value = result.content;
        void trackFirstText(result.content);
        uncertain.value = false;
      }
    } catch (failure: any) {
      const cause = failure?.response?.data?.data?.code
        ? { ...failure.response.data.data, status: failure.response.status }
        : failure;
      if (current()) {
        if (streamController?.signal.aborted) return;
        if (!submissionStarted) uncertain.value = false;
        error.value = t(
          toolboxErrorMessageKey(
            cause,
            !submissionStarted
              ? 'translation.preparationFailed'
              : uncertain.value && !cause.definitive
                ? 'translation.connectionLost'
                : 'translation.interrupted',
          ),
        );
        if (
          cause.definitive || toolboxQuoteInvalidated(cause) ||
          (!submissionStarted &&
            Number(cause?.status) >= 400 &&
            Number(cause?.status) < 500 &&
            ![408, 409].includes(Number(cause?.status)))
        ) {
          uncertain.value = false;
          quote.value = null;
          quoteRequestId = requestUuid();
          jobRequestId = requestUuid();
        }
      }
    } finally {
      busy.value = false;
      if (current()) historyRevision.value++;
    }
  }
</script>
<style scoped lang="less">
  @import (reference) './toolboxPresentation.less';
  .translation-language {
    .toolbox-tabs();
  }
  .toolbox-drop-art();
  .translation-workbench {
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    box-sizing: border-box;
    padding-block: var(--ui-space-16, 16px) var(--ui-space-24, 24px);
    padding-inline: max(var(--ui-space-24, 24px), calc((100% - var(--ui-layout-1260, 1260px)) / 2));
    background: var(--background-color);
    display: grid;
    grid-template-columns: var(--ui-layout-240, 240px) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    gap: var(--ui-space-24, 24px);
    color: var(--text-color);
  }
  .translation-page-header {
    grid-column: 1 / -1;
  }
  .translation-history-desktop {
    min-width: 0;
    min-height: 0;
    border-inline-end: 1px solid var(--workspace-border);
  }
  .translation-history-trigger.b_btn {
    display: none;
  }
  .translation-history-mobile :deep(h2) {
    display: none;
  }
  .translation-history-mobile {
    height: calc(100vh - var(--ui-layout-160, 160px));
    height: calc(100dvh - var(--ui-layout-160, 160px));
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .translation-history-mobile > .translation-history {
    flex: 1;
    min-height: 0;
  }
  .translation-footer-spacer {
    flex: 1;
  }
  .translation-record-loading {
    position: absolute;
    inset-inline-end: var(--ui-space-16, 16px);
    top: var(--ui-space-12, 12px);
    pointer-events: none;
  }
  .translation-workspace {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: var(--ui-layout-540, 540px);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    margin: 0;
    flex: 1;
    min-width: 0;
  }
  .translation-workspace.requirements-open {
    min-height: var(--ui-layout-680, 680px);
  }

  h2 {
    display: none;
    margin: 0 0 var(--ui-space-12, 12px);
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
  }
  .translation-body {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    gap: var(--ui-space-16, 16px);
    padding: 0;
  }
  .translation-selected,
  .translation-choose.b_btn {
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    padding: var(--ui-space-16, 16px);
  }
  .translation-selected > :first-child,
  .translation-choose > :first-child {
    color: var(--primary-color);
    flex-shrink: 0;
  }
  .translation-selected-copy,
  .translation-choose > span {
    display: grid;
    gap: var(--ui-space-4, 4px);
    flex: 1;
    min-width: 0;
    text-align: left;
  }
  .translation-selected strong {
    font-size: var(--ui-font-14, 14px);
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .translation-selected span,
  .translation-choose small {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .translation-choose.b_btn {
    width: 100%;
    height: auto;
    min-height: var(--ui-control-72, 72px);
    background: transparent;
    line-height: 1.6;
  }
  .translation-toolbar {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    color: var(--desc-color);
  }
  .translation-toolbar > :deep(.b-select) {
    width: var(--ui-layout-160, 160px);
  }
  .translation-toolbar > .translation-requirements-toggle {
    margin-left: 0;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
  }
  .translation-toolbar > .translation-requirements-toggle[aria-expanded='true'] {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .translation-toolbar > .translation-requirements-toggle:hover {
    text-decoration: none;
  }
  .is-expanded {
    transform: rotate(180deg);
  }
  p {
    margin: 0;
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    line-height: 1.6;
  }
  .translation-count {
    display: block;
    text-align: right;
    padding-top: var(--ui-space-6, 6px);
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .translation-footer {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-16, 16px) 0;
    border-top: 1px solid var(--surface-border-color);
    background: var(--background-color);
    position: sticky;
    bottom: 0;
    z-index: 2;
  }
  .translation-footer p {
    margin-right: auto;
  }
  .translation-footer > span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .translation-footer .b_btn {
    min-width: var(--ui-layout-120, 120px);
  }
  .is-error {
    color: var(--danger-color);
  }
  .translation-picker-icon {
    color: var(--primary-color);
    flex-shrink: 0;
    margin-right: var(--ui-space-8, 8px);
  }
  .translation-picker {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    gap: var(--ui-space-12, 12px);
    height: min(65vh, var(--ui-layout-540, 540px));
    min-height: 0;
  }
  .translation-picker > p {
    text-align: center;
  }
  .translation-picker-header {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    width: 100%;
  }
  .translation-picker :deep(.resource-picker-panel__item) {
    border-radius: 4px;
  }
  .translation-editor {
    flex: 1;
    min-height: 0;
    min-width: 0;
  }
  .translation-editor.has-output {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
  }
  .translation-source,
  .translation-output {
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
  }
  .has-output .translation-source-content,
  .translation-output {
    padding: var(--ui-space-16, 16px);
  }
  .translation-output {
    border-left: 1px solid var(--surface-border-color);
  }
  .translation-pane-title,
  .translation-output-heading {
    display: flex;
    justify-content: space-between;
    margin-bottom: var(--ui-space-16, 16px);
    font-size: var(--ui-font-14, 14px);
  }
  .translation-output-heading > .b-loading-inline {
    min-height: 0;
    font-size: var(--ui-font-12, 12px);
  }
  .has-output .translation-source-content :deep(textarea) {
    border: 1px solid var(--bl-input-border-color);
    background: var(--bl-input-bg-color);
    padding: var(--ui-space-12, 12px);
    line-height: 1.8;
    font-size: var(--ui-font-14, 14px);
  }
  .translation-source-toggle.b_btn {
    display: none;
  }
  .translation-prose {
    min-height: var(--ui-layout-160, 160px);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.8;
    overflow-wrap: anywhere;
  }
  .translation-prose :deep(pre),
  .translation-prose :deep(table) {
    max-width: 100%;
    overflow: auto;
  }
  .translation-prose :deep(table) {
    display: block;
  }
  .translation-source-content {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    box-sizing: border-box;
  }
  .translation-source-content > .input-container {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .translation-editor :deep(textarea) {
    flex: 1;
    height: auto;
    align-self: stretch;
    min-height: 0;
    resize: none;
    padding-inline: var(--ui-space-12, 12px) !important;
  }
  .translation-output-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-wrap: anywhere;
  }
  .translation-empty {
    height: 100%;
    min-height: var(--ui-layout-160, 160px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-12, 12px);
    color: var(--desc-color);
    text-align: center;
  }
  .translation-empty strong {
    font-weight: 400;
    font-size: var(--ui-font-14, 14px);
  }
  .translation-source-content > .translation-prose {
    min-height: 0;
    overflow-y: auto;
    flex: 1;
  }
  .translation-pane-title,
  .translation-material,
  .translation-count,
  .translation-source-hint {
    flex-shrink: 0;
  }
  .translation-source-hint {
    margin-top: var(--ui-space-12, 12px);
  }
  .translation-material {
    margin-bottom: var(--ui-space-16, 16px);
  }
  .translation-language {
    display:flex;
    align-items:center;
    flex-wrap:wrap;
    justify-content:space-between;
    gap:var(--ui-space-12, 12px);
    flex-shrink: 0;
  }
  @media (min-width: 768px) and (max-width: 1023px) {
    .translation-workbench {
      padding: var(--ui-space-16, 16px);
    }
    .translation-workspace {
      padding-inline: var(--ui-space-16, 16px);
    }
    .translation-toolbar {
      flex-wrap: wrap;
    }
  }

  .translation-prose :deep(h1) {
    font-size: var(--ui-font-18, 18px);
    line-height: 1.4;
  }
  .translation-prose :deep(h2),
  .translation-prose :deep(h3) {
    font-size: var(--ui-font-16, 16px);
    line-height: 1.5;
  }
  .translation-prose :deep(th),
  .translation-prose :deep(td) {
    border: 1px solid var(--surface-border-color);
    padding: var(--ui-space-8, 8px);
  }
  .translation-prose :deep(table) {
    border-collapse: collapse;
  }
  @media (max-width: 767px) {
    .translation-history-mobile {
      height: 100%;
    }
    .translation-history-desktop {
      display: none;
    }
    .translation-history-trigger.b_btn {
      display: flex;
      align-self: flex-end;
      margin-top: 0;
    }
    .translation-footer-spacer {
      display: none;
    }
    .translation-editor.has-output {
      display: flex;
      flex-direction: column;
      border: 0;
      min-height: var(--ui-layout-240, 240px);
    }
    .translation-output.is-empty {
      display: none;
    }
    .translation-editor:not(.is-active) .translation-source {
      flex: 1;
    }
    .translation-output {
      flex: 1;
      min-height: var(--ui-layout-240, 240px);
    }
    .translation-output-scroll {
      overflow-y: auto;
      max-height: max(var(--ui-layout-240, 240px), calc(100vh - var(--ui-layout-320, 320px)));
      max-height: max(var(--ui-layout-240, 240px), calc(100dvh - var(--ui-layout-320, 320px)));
    }
    .translation-editor:not(.is-active) .translation-source-content {
      padding: 0;
    }
    .translation-editor:not(.is-active) .translation-pane-title {
      display: block;
    }
    .translation-workspace.requirements-open {
      min-height: 100%;
    }

    .translation-source-content {
      overflow: visible;
    }
    .translation-editor.is-active {
      flex: none;
    }
    .translation-source-content > .input-container {
      min-height: var(--ui-layout-240, 240px);
    }

    .translation-source-toggle.b_btn {
      display: flex;
      justify-content: space-between;
      width: 100%;
      min-height: var(--ui-control-44, 44px);
      height: auto;
      padding: 0;
      margin-bottom: var(--ui-space-8, 8px);
      border: 0;
      border-radius: 0;
      background: transparent;
      color: var(--text-color);
      box-shadow: none;
      text-decoration: none;
      font-size: var(--ui-font-14, 14px);
      line-height: 1.5;
    }
    .translation-source-toggle.b_btn:hover,
    .translation-source-toggle.b_btn:active {
      background: transparent;
      text-decoration: none;
    }
    .translation-source-label {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }
    .translation-source-label small {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
    .translation-editor.is-active .translation-source {
      border-bottom: 1px solid var(--surface-border-color);
      padding-bottom: var(--ui-space-8, 8px);
      margin-bottom: var(--ui-space-8, 8px);
    }
    .translation-output-heading {
      align-items: center;
      min-height: var(--ui-control-44, 44px);
      line-height: 1.5;
      margin-bottom: var(--ui-space-8, 8px);
    }
    .source-collapsed .translation-source-content {
      display: none;
    }
    .translation-pane-title {
      display: none;
    }
    .has-output .translation-source-content,
    .translation-output {
      padding: 0;
    }
    .translation-output {
      border-left: 0;
    }
    .translation-workbench {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      padding: var(--ui-space-10, 10px) 0 0;
      background: var(--background-color);
    }
    .translation-page-header {
      margin-inline: var(--ui-space-16, 16px);
    }
    .translation-workspace {
      border: 0;
      border-radius: 0;
      height: auto;
      min-height: 100%;
      box-sizing: border-box;
      padding: 0 var(--ui-space-16, 16px);
      display: flex;
      flex-direction: column;
    }

    h2 {
      display: none;
    }
    .translation-language > :deep(.tab-container),
    .translation-toolbar {
      width: 100%;
    }
    .translation-body {
      gap: var(--ui-space-16, 16px);
      flex: 1;
      align-content: start;
      padding-top: var(--ui-space-16, 16px);
    }
    .translation-selected {
      border: 0;
      border-bottom: 1px solid var(--surface-border-color);
      border-radius: 0;
      padding: 0 0 var(--ui-space-20, 20px);
    }
    .translation-toolbar {
      flex-wrap: wrap;
    }
    .translation-toolbar > :deep(.b-select) {
      flex: 1;
      min-width: 0;
    }
    .translation-toolbar > .translation-requirements-toggle {
      flex-basis: 100%;
      justify-content: space-between;
      padding-inline: var(--ui-space-12, 12px);
      min-height: var(--ui-control-40, 40px);
      margin: 0;
    }
    .translation-footer {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ui-space-8, 8px);
      padding-bottom: calc(var(--ui-space-16, 16px) + env(safe-area-inset-bottom, 0px));
    }
    .translation-footer .b_btn {
      width: 100%;
      height: var(--ui-control-44, 44px);
      flex: 1;
      min-width: 0;
    }
    .translation-footer p {
      width: 100%;
    }
    .translation-footer > span {
      text-align: center;
    }
    .translation-picker {
      padding: var(--ui-space-16, 16px);
      height: calc(100vh - var(--ui-layout-100, 100px));
      height: calc(100dvh - var(--ui-layout-100, 100px));
      box-sizing: border-box;
    }
  }
  .translation-toolbar > .translation-requirements-toggle {
    color: var(--workspace-text);
    border: 1px solid var(--workspace-border);
  }
  @media (min-width: 768px) {
    .translation-toolbar {
      flex: 1 1 var(--ui-layout-480, 480px);
      justify-content: flex-start;
      flex-wrap: wrap;
    }
    .translation-toolbar > .translation-requirements-toggle {
      margin-left: auto;
    }
    .translation-editor.has-output {
      background: var(--workspace-content);
      border-radius: 16px;
      box-shadow: var(--surface-card-shadow);
    }
    .translation-editor :deep(textarea) {
      font-size: var(--ui-font-16, 16px);
      line-height: 1.8;
      border: 1px solid transparent;
      background: transparent;
    }
    .translation-editor :deep(textarea:focus-visible) {
      border-color: var(--workspace-purple-text);
    }
    .translation-pane-title,
    .translation-output-heading {
      font-size: var(--ui-font-16, 16px);
      padding: var(--ui-space-4, 4px) 0 var(--ui-space-14, 14px);
      border-bottom: 1px solid var(--workspace-divider);
    }
    .translation-empty strong {
      font-weight: 600;
      color: var(--workspace-text);
    }
  }
  @media (max-width: 767px) {
    .translation-workbench {
      gap: var(--ui-space-12, 12px);
    }
    .translation-language :deep(.tab-container.is-pill) {
      width: 100%;
    }
    .translation-language :deep(.tab) {
      flex: 1;
    }
  }

</style>
