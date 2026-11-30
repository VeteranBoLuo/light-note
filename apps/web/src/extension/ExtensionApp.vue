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
        <img v-else class="ln-extension-logo" :src="extensionLogoUrl" alt="" />
        <strong class="ln-extension-header__title">{{ t('browserExtension.title') }}</strong>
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
            @select="logout"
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
              </BButton>
            </template>
          </BActionMenu>
          <BButton v-else size="small" @click="openAuth">{{ t('browserExtension.login.action') }}</BButton>
        </template>
      </div>
    </header>

    <main ref="mainRef" class="ln-extension-main" :inert="authVisible">
      <section v-if="sessionLoading" class="ln-extension-centered">
        <BLoading :loading="true" inline :title="t('browserExtension.restoringSession')" />
      </section>

      <ExtensionHome v-else-if="view === 'home'" @select="selectResource" />
      <BatchBookmarkCapture
        v-else-if="view === 'batch'"
        v-show="!captureLocked"
        :owner-id="ownerId"
        :draft-owner-id="captureOwnerId"
        @auth-required="openAuth"
        @busy="saving = $event"
        @continue="goHome"
      />
      <TodoCapture
        v-else-if="view === 'todo'"
        v-show="!captureLocked"
        :owner-id="ownerId"
        :draft-owner-id="captureOwnerId"
        @auth-required="openAuth"
        @busy="saving = $event"
        @success="showSuccess"
      />
      <BookmarkCapture
        v-else-if="view === 'bookmark'"
        v-show="!captureLocked"
        :owner-id="ownerId"
        :initial-draft="bookmarkDraft?.ownerId === captureOwnerId ? bookmarkDraft.value : null"
        :ai-adoption="bookmarkAiAdoption"
        @draft="rememberBookmarkDraft"
        @auth-required="openAuth"
        @busy="saving = $event"
        @success="showSuccess"
      />
      <NoteCapture
        v-else-if="view === 'note'"
        v-show="!captureLocked"
        :owner-id="ownerId"
        :draft-owner-id="captureOwnerId"
        @auth-required="openAuth"
        @busy="saving = $event"
        @success="showSuccess"
      />
      <FileCapture
        v-else-if="view === 'file'"
        v-show="!captureLocked"
        :owner-id="ownerId"
        @auth-required="openAuth"
        @busy="saving = $event"
        @success="showSuccess"
      />
      <ExtensionSuccessView
        v-else-if="view === 'success' && success"
        v-show="!captureLocked"
        :result="success"
        @continue="goHome"
      />
      <div v-if="captureLocked" class="ln-extension-centered" role="status">
        {{ t('browserExtension.login.resumeAfterSignIn') }}
      </div>
    </main>

    <ExtensionLogin v-if="authVisible" @close="closeAuth" @authenticated="handleAuthenticated" />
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
  const bookmarkDraft = shallowRef<{ ownerId: string; value: BookmarkDraft } | null>(null);
  const bookmarkAiAdoption = createExtensionBookmarkAiAdoption();
  watch(
    () => session.value?.user?.id || '',
    (owner) => bookmarkAiAdoption.setOwner(owner),
    { immediate: true, flush: 'sync' },
  );
  const mainRef = ref<HTMLElement | null>(null);
  let authTrigger: HTMLElement | null = null;
  const theme = ref<'day' | 'night'>(document.documentElement.getAttribute('data-theme') === 'night' ? 'night' : 'day');
  const extensionLogoUrl = chrome.runtime.getURL('icons/icon-32.png');

  const ownerId = computed(() => (session.value?.sid ? session.value.user.id : ''));
  const authenticated = computed(() => Boolean(ownerId.value));
  const captureLocked = computed(() => Boolean(captureOwnerId.value && !ownerId.value));
  const sessionLabel = computed(() => session.value?.user.alias || session.value?.user.email || t('browserExtension.signedIn'));
  const sessionInitial = computed(() => Array.from(sessionLabel.value.trim())[0]?.toLocaleUpperCase() || '');
  const accountActions = computed(() => [{ key: 'logout', label: t('browserExtension.login.logout') }]);
  let sessionRevision = 0;
  let stopSessionWatch: (() => void) | undefined;
  let disposed = false;

  function applySession(value: ExtensionSession | null) {
    const previousSid = session.value?.sid;
    const nextOwner = value?.user.id || '';
    if (nextOwner) {
      if (captureOwnerId.value && captureOwnerId.value !== nextOwner) resetHome();
      if (bookmarkDraft.value?.ownerId && bookmarkDraft.value.ownerId !== nextOwner) bookmarkDraft.value = null;
      if (bookmarkDraft.value && !bookmarkDraft.value.ownerId) {
        bookmarkDraft.value = { ...bookmarkDraft.value, ownerId: nextOwner };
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

  function selectResource(type: ExtensionEntry) {
    success.value = null;
    captureOwnerId.value = ownerId.value;
    view.value = type;
  }

  function resetHome() {
    saving.value = false;
    success.value = null;
    captureOwnerId.value = '';
    view.value = 'home';
  }

  function goHome() {
    if (!saving.value) resetHome();
  }

  function rememberBookmarkDraft(value: BookmarkDraft) {
    if (view.value === 'bookmark') bookmarkDraft.value = { ownerId: captureOwnerId.value, value };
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
    if (view.value !== value.type) return;
    if (value.type === 'bookmark') bookmarkDraft.value = null;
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
        resetHome();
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
    min-height: .ui-control(53px)[];
    margin-inline: auto;
    padding: .ui-space(6px)[] var(--ln-extension-gutter);
    display: flex;
    align-items: center;
    gap: .ui-space(7px)[];
  }

  .ln-extension-logo {
    display: block;
    width: .ui-layout(29px)[];
    height: .ui-layout(29px)[];
    flex: none;
  }

  .ln-extension-header__title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: .ui-font(14px)[];
  }

  .ln-extension-account.b_btn {
    gap: .ui-space(6px)[];
    padding-inline: .ui-space(4px)[];
    background: transparent;
    transition: none;
    font-size: .ui-font(12px)[];
    font-weight: 620;

    &:hover { background: var(--workspace-hover); }
  }

  .ln-extension-account__initial {
    width: .ui-layout(22px)[];
    height: .ui-layout(22px)[];
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-size: .ui-font(11px)[];
    line-height: 1;
  }

  .ln-extension-account__name {
    max-width: .ui-layout(112px)[];
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
