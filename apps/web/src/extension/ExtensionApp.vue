<template>
  <div class="ln-extension-shell">
    <header class="ln-extension-header" :inert="authVisible">
      <div class="ln-extension-header__inner">
        <BButton
          v-if="view !== 'home'"
          class="ln-icon-button"
          icon-only
          :disabled="saving"
          :aria-label="t('browserExtension.back')"
          @click="goHome"
        >
          <SvgIcon :src="icon.arrow_left" size="18" aria-hidden="true" />
        </BButton>
        <strong class="ln-extension-header__title">{{ t('browserExtension.' + headings[view]) }}</strong>
        <a
          v-if="view === 'home'"
          class="ln-link"
          :href="EXTENSION_APP_ORIGIN + '/app'"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ t('browserExtension.panel.open') }} <SvgIcon :src="icon.noteTree.openPage" size="13" aria-hidden="true" />
        </a>
        <span class="ln-spacer"></span>
        <BButton
          class="ln-icon-button"
          icon-only
          :aria-label="t('browserExtension.toggleTheme')"
          :title="t('browserExtension.toggleTheme')"
          @click="toggleTheme"
        >
          <SvgIcon :src="theme === 'day' ? icon.navigation.moon : icon.navigation.sun" size="17" aria-hidden="true" />
        </BButton>
        <template v-if="!sessionLoading">
          <BActionMenu
            v-if="authenticated"
            :items="accountActions"
            :disabled="saving || loggingOut"
            :aria-label="t('browserExtension.account')"
            placement="bottom-right"
            @select="handleAccountAction"
          >
            <template #default="{ open }">
              <BButton
                class="ln-extension-account"
                :disabled="saving || loggingOut"
                :aria-label="t('browserExtension.account') + ' · ' + sessionLabel"
                :aria-expanded="open"
                :title="sessionLabel"
              >
                <span class="ln-extension-account__initial" aria-hidden="true">{{ sessionInitial }}</span>
                <span class="ln-extension-account__name">{{ sessionLabel }}</span>
                <SvgIcon :src="icon.pagination.chevron" size="10" aria-hidden="true" />
              </BButton>
            </template>
          </BActionMenu>
          <BButton v-else size="small" @click="openAuth">{{ t('browserExtension.login.action') }}</BButton>
        </template>
      </div>
    </header>

    <main ref="mainRef" class="ln-extension-main" :class="{ 'is-mac': isMac }" :inert="authVisible">
      <section v-if="sessionLoading" class="ln-extension-centered">
        <BLoading :loading="true" inline :title="t('browserExtension.restoringSession')" />
      </section>

      <ExtensionHome
        v-else-if="view === 'home'"
        :owner-id="ownerId"
        :drafts="drafts"
        :bookmarks="bookmarks"
        :key="ownerId"
        @select="selectResource"
        @manual="openManualBookmark"
        @discard="discardDraft"
        @auth-required="openAuth"
        @busy="saving = $event"
        @success="showSuccess"
      />
      <BatchBookmarkCapture
        v-else-if="view === 'batch'"
        v-show="!captureLocked"
        :owner-id="ownerId"
        :draft-owner-id="captureOwnerId"
        @auth-required="openAuth"
        @busy="saving = $event"
        v-model:excluded="batchExcluded"
        @continue="goHome"
      />
      <BookmarkCapture
        v-else-if="view === 'bookmark'"
        v-show="!captureLocked"
        :key="resumeBookmark ? bookmarkIndex : 'current'"
        :owner-id="ownerId"
        :initial-draft="bookmarks[bookmarkIndex] ?? null"
        :resume="resumeBookmark"
        :manual="manualBookmark"
        @page-changed="resumeMatchingBookmark"
        @separate="startNewBookmark"
        :ai-adoption="bookmarkAiAdoption"
        @draft="rememberBookmarkDraft"
        @auth-required="openAuth"
        @busy="saving = $event"
        @success="showSuccess"
      />
      <ExtensionSuccessView
        v-else-if="view === 'success' && success"
        v-show="!captureLocked"
        :result="success"
        @select="selectResource"
        @continue="goHome"
      />
      <component
        :is="forms[view]"
        v-if="view === 'note' || view === 'todo'"
        v-show="!captureLocked"
        :owner-id="ownerId"
        :draft-id="draftId"
        :draft-owner-id="captureOwnerId"
        :active="!authVisible && !captureLocked"
        @auth-required="openAuth"
        @busy="saving = $event"
        @success="showSuccess"
      />
      <FileCapture
        v-if="view === 'file' || drafts.file"
        v-show="view === 'file' && !captureLocked"
        :owner-id="ownerId"
        :active="view === 'file' && !authVisible && !captureLocked"
        @summary="drafts.file = $event"
        @auth-required="openAuth"
        @busy="saving = $event"
        @success="showSuccess"
      />
      <div v-if="captureLocked" class="ln-extension-centered" role="status">
        {{ t('browserExtension.login.resumeAfterSignIn') }}
      </div>
    </main>

    <ExtensionLogin
      v-if="authVisible"
      :expired="captureLocked"
      @close="closeAuth"
      @authenticated="handleAuthenticated"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { applyDocumentTheme } from '@/utils/theme';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import ExtensionHome from './components/ExtensionHome.vue';
  import BatchBookmarkCapture from './components/BatchBookmarkCapture.vue';
  import TodoCapture from './components/TodoCapture.vue';
  import BookmarkCapture from './components/BookmarkCapture.vue';
  import NoteCapture from './components/NoteCapture.vue';
  import FileCapture from './components/FileCapture.vue';
  import ExtensionLogin from './components/ExtensionLogin.vue';
  import ExtensionSuccessView from './components/ExtensionSuccessView.vue';
  import { forgetGuestDrafts } from './useAccountDraft';
  import { EXTENSION_APP_ORIGIN } from './api';
  import { EXTENSION_HELP_URL } from './success';
  import { logoutExtension, restoreExtensionSession } from './auth';
  import { createExtensionBookmarkAiAdoption } from './bookmarkAiAdoption';
  import { getExtensionSession, saveExtensionTheme, watchExtensionSession } from './storage';
  import type { BookmarkDraft, ExtensionEntry, ExtensionSession, ExtensionSuccess } from './types';

  type View = 'home' | ExtensionEntry | 'success';
  const { t } = useI18n();
  const view = ref<View>('home');
  const session = shallowRef<ExtensionSession | null>(null);
  const sessionLoading = ref(true);
  const authVisible = ref(false);
  const saving = ref(false);
  const loggingOut = ref(false);
  const success = ref<ExtensionSuccess | null>(null);
  const captureOwnerId = ref('');
  const headings = {
    home: 'title',
    batch: 'batch.title',
    todo: 'todo.title',
    bookmark: 'home.currentPage',
    note: 'home.newNote',
    file: 'home.uploadFile',
    success: 'panel.result',
  } as const;
  const forms = { note: NoteCapture, todo: TodoCapture };
  const draftId = ref('');

  const drafts = ref<Partial<Record<ExtensionEntry, string>>>({});
  const bookmarks = shallowRef<BookmarkDraft[]>([]);
  const bookmarkIndex = ref(0);
  const resumeBookmark = ref(false);
  const manualBookmark = ref(false);
  const batchExcluded = ref<string[]>([]);
  const bookmarkAiAdoption = createExtensionBookmarkAiAdoption();
  watch(
    () => session.value?.user?.id || '',
    (owner) => bookmarkAiAdoption.setOwner(owner),
    { immediate: true, flush: 'sync' },
  );
  const mainRef = ref<HTMLElement | null>(null);
  let authTrigger: HTMLElement | null = null;
  const theme = ref<'day' | 'night'>(document.documentElement.getAttribute('data-theme') === 'night' ? 'night' : 'day');

  const ownerId = computed(() => (session.value?.sid ? session.value.user.id : ''));
  const authenticated = computed(() => Boolean(ownerId.value));
  const captureLocked = computed(() => Boolean(captureOwnerId.value && !ownerId.value));
  const sessionLabel = computed(
    () => session.value?.user.alias || session.value?.user.email || t('browserExtension.signedIn'),
  );
  const sessionInitial = computed(() => Array.from(sessionLabel.value.trim())[0]?.toLocaleUpperCase() || '');
  const isMac = navigator.platform.startsWith('Mac');
  const accountActions = computed(() => [
    { key: 'app', label: t('browserExtension.panel.open'), icon: icon.noteTree.openPage },
    { key: 'help', label: t('browserExtension.panel.help'), icon: icon.drawingNote.help },
    { key: 'logout', label: t('browserExtension.login.logout'), danger: true },
  ]);

  function handleAccountAction(key: string) {
    if (key === 'logout') return logout();
    if (key === 'app' || key === 'help')
      window.open(key === 'app' ? EXTENSION_APP_ORIGIN + '/app' : EXTENSION_HELP_URL, '_blank', 'noopener,noreferrer');
  }

  function handleSaveShortcut(event: KeyboardEvent) {
    if (
      event.key !== 'Enter' ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.shiftKey ||
      event.defaultPrevented ||
      event.isComposing ||
      event.repeat ||
      authVisible.value ||
      captureLocked.value ||
      !(event.target instanceof HTMLElement) ||
      (event.target !== document.body && !mainRef.value?.contains(event.target)) ||
      document.querySelector('.bAlert, [role="dialog"], [role="alertdialog"], [aria-expanded="true"]')
    )
      return;
    const save = mainRef.value?.querySelector<HTMLButtonElement>('footer button[aria-keyshortcuts]');
    if (!save || !save.getClientRects().length) return;
    event.preventDefault();
    event.stopPropagation();
    if (!save.disabled) save.click();
  }
  let sessionRevision = 0;
  let stopSessionWatch: (() => void) | undefined;
  let disposed = false;

  function applySession(value: ExtensionSession | null) {
    const previousSid = session.value?.sid;
    const nextOwner = value?.user.id || '';
    if (previousSid && !nextOwner) {
      forgetGuestDrafts();
      // Preserve only the visible locked form until reauthentication.
      drafts.value = {};
      if (view.value !== 'bookmark') bookmarks.value = [];
      if (view.value !== 'batch') batchExcluded.value = [];
    }
    if (nextOwner) {
      if (
        (ownerId.value && ownerId.value !== nextOwner) ||
        (captureOwnerId.value && captureOwnerId.value !== nextOwner)
      ) {
        clearWorkspace();
      }
      if (view.value !== 'home') captureOwnerId.value = nextOwner;
    }
    session.value = value;
    if (nextOwner && previousSid !== value?.sid && authVisible.value) closeAuth();
  }

  async function syncSession() {
    const revision = sessionRevision;
    const value = await getExtensionSession();
    if (!disposed && revision === sessionRevision) applySession(value);
  }

  function selectResource(type: ExtensionEntry, index?: number | string) {
    if (saving.value || loggingOut.value) return;
    manualBookmark.value = false;
    resumeBookmark.value = typeof index === 'number';
    bookmarkIndex.value = typeof index === 'number' ? index : 0;
    if (type === 'note' || type === 'todo') draftId.value = typeof index === 'string' ? index : crypto.randomUUID();
    success.value = null;
    captureOwnerId.value = ownerId.value;
    view.value = type;
  }

  function openManualBookmark() {
    if (saving.value || loggingOut.value) return;
    selectResource('bookmark', bookmarks.value.length);
    manualBookmark.value = true;
  }

  function discardDraft(kind: ExtensionEntry, index?: number) {
    if (kind === 'bookmark') {
      bookmarks.value = bookmarks.value.filter((_, i) => i !== index);
    } else {
      if (kind === 'batch') batchExcluded.value = [];
      delete drafts.value[kind];
    }
  }

  function resetHome() {
    saving.value = false;
    success.value = null;
    captureOwnerId.value = '';
    view.value = 'home';
  }

  function clearWorkspace() {
    forgetGuestDrafts();
    drafts.value = {};
    bookmarks.value = [];
    batchExcluded.value = [];
    resetHome();
  }

  function goHome() {
    if (saving.value) return;
    if (captureLocked.value) clearWorkspace();
    else resetHome();
  }

  function resumeMatchingBookmark(url: string) {
    const index = bookmarks.value.findIndex((item) => item.url === url);
    if (index >= 0) selectResource('bookmark', index);
  }

  function startNewBookmark() {
    bookmarkIndex.value = bookmarks.value.length;
  }

  function rememberBookmarkDraft(value: BookmarkDraft) {
    if (view.value !== 'bookmark') return;
    const next = [...bookmarks.value];
    next[bookmarkIndex.value] = value;
    bookmarks.value = next;
  }

  function openAuth() {
    if (authVisible.value || authenticated.value) return;
    authTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    authVisible.value = true;
  }

  function closeAuth() {
    authVisible.value = false;
    const trigger = authTrigger;
    authTrigger = null;
    void nextTick(() => {
      if (trigger?.isConnected) trigger.focus();
    });
  }

  async function handleAuthenticated() {
    await syncSession();
    if (authVisible.value && authenticated.value) closeAuth();
    if (authenticated.value) message.success(t('browserExtension.login.success'));
  }

  function showSuccess(value: ExtensionSuccess) {
    if (!ownerId.value) return;
    if (view.value === 'home' && value.type === 'bookmark') captureOwnerId.value = ownerId.value;
    else if (view.value !== value.type) return;
    else if (value.type === 'bookmark')
      bookmarks.value = bookmarks.value.filter((_, index) => index !== bookmarkIndex.value);
    delete drafts.value[value.type];
    saving.value = false;
    success.value = value;
    view.value = 'success';
  }

  async function logout() {
    const active = session.value;
    if (!active || saving.value || loggingOut.value) return;
    loggingOut.value = true;
    try {
      await logoutExtension(active);
      await syncSession();
      if (!authenticated.value) {
        clearWorkspace();
        message.success(t('browserExtension.login.loggedOut'));
      }
    } finally {
      loggingOut.value = false;
    }
  }

  async function toggleTheme() {
    theme.value = theme.value === 'day' ? 'night' : 'day';
    applyDocumentTheme(theme.value);
    await saveExtensionTheme(theme.value);
  }

  async function handleAuthExpired() {
    await syncSession();
    if (disposed || authenticated.value) return;
    openAuth();
    message.info(t('browserExtension.login.expired'));
  }

  watch(view, async () => {
    await nextTick();
    if (mainRef.value) mainRef.value.scrollTop = 0;
  });

  onMounted(async () => {
    window.addEventListener('keydown', handleSaveShortcut, true);
    window.addEventListener('light-note-extension-auth-expired', handleAuthExpired);
    stopSessionWatch = watchExtensionSession((value) => {
      sessionRevision++;
      applySession(value);
      sessionLoading.value = false;
    });
    const revision = sessionRevision;
    try {
      const value = await restoreExtensionSession();
      if (!disposed && revision === sessionRevision) applySession(value);
    } finally {
      sessionLoading.value = false;
    }
  });

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleSaveShortcut, true);
    disposed = true;
    stopSessionWatch?.();
    window.removeEventListener('light-note-extension-auth-expired', handleAuthExpired);
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .ln-extension-header {
    position: relative;
    z-index: 20;
    border-bottom: 1px solid var(--workspace-border);
    background: var(--workspace-content);
  }

  .ln-extension-header__inner {
    box-sizing: border-box;
    width: min(100%, var(--ln-extension-content-width));
    min-height: .ui-control(50px) [];
    margin-inline: auto;
    padding: .ui-space(6px) [] var(--ln-extension-gutter);
    display: flex;
    align-items: center;
    gap: .ui-space(7px) [];
  }

  .ln-spacer {
    flex: 1;
  }
  @media (max-width: 439px) {
    .ln-extension-account__name {
      display: none;
    }
  }

  .ln-extension-header__title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: .ui-font(16px) [];
  }

  .ln-extension-account.b_btn {
    gap: .ui-space(6px) [];
    padding-inline: .ui-space(4px) [];
    background: transparent;
    transition: none;
    font-size: .ui-font(12px) [];
    font-weight: 620;

    &:hover {
      background: var(--workspace-hover);
    }
  }

  .ln-extension-account__initial {
    width: .ui-layout(22px) [];
    height: .ui-layout(22px) [];
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: .ui-font(11px) [];
    line-height: 1;
  }

  .ln-extension-account__name {
    max-width: .ui-layout(112px) [];
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
