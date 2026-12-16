<template>
  <div class="unified-profile-form" :class="{ 'is-mobile-dialog': mobileDialog }">
    <div class="profile-form-body">
      <div
        class="profile-header"
        :class="{ 'has-cover': cover, 'is-night': cover?.dark, 'is-sail': cover?.animated === 'sail' }"
      >
        <ProfileBackgroundArt v-if="cover" :background-id="identityProfile.backgroundId" />
        <ProfileCoverAction v-if="cover" :disabled="saving" @change="openAppearance('background')" />
        <MobilePageHeader
          v-if="isMobileLayout"
          class="profile-mobile-toolbar"
          :title="t('myInfo.title')"
          :back-disabled="saving"
          @back="requestClose()"
        />
        <div v-else class="profile-toolbar">
          <h1>{{ t('myInfo.title') }}</h1>
          <BButton type="text" icon-only :disabled="saving" :aria-label="t('common.close')" @click="requestClose()">
            <SvgIcon :src="icon.navigation.close" size="18" />
          </BButton>
        </div>
      </div>
      <ProfileEditorIdentity
        :profile="identityProfile"
        :avatar-editable="!saving && !isGuest"
        :membership-disabled="saving"
        @edit-avatar="openAppearance('avatar')"
        @open-membership="navigateFromEditor('/membership')"
      >
        <BButton
          v-if="!isGuest"
          size="small"
          class="profile-appearance-action"
          :disabled="saving"
          @click="openAppearance('avatar')"
        >
          <SvgIcon :src="icon.common.magicWand" size="14" aria-hidden="true" />
          {{ t('profileAppearance.title') }}
        </BButton>
      </ProfileEditorIdentity>
      <section class="profile-public-fields">
        <label class="user-item">
          <span class="user-item-heading">{{ t('myInfo.nickname') }}</span>
          <BInput
            height="40px"
            :disabled="saving || isGuest"
            v-model:value="alias"
            :placeholder="t('myInfo.enterNickname')"
          />
        </label>

        <section class="community-profile-fields" v-if="user.id && user.role !== 'visitor'">
          <div v-if="!bioConflict && profile.ownLoading.value" class="profile-community-state"
            ><BLoading delayed inline loading :title="t('common.loading')"
          /></div>
          <div v-else-if="!bioConflict && profile.ownError.value" class="profile-community-state" role="alert">
            <span>{{ t('communityChat.profile.ownLoadFailed') }}</span>
            <BButton type="text" @click="loadCommunity">{{ t('community.feed.retry') }}</BButton>
          </div>
          <template v-else-if="profile.ownProfile.value">
            <label class="user-item">
              <span class="user-item-heading">{{ t('communityChat.profile.bioLabel') }}</span>
              <BInput
                v-model:value="bio"
                class="profile-bio-input"
                :class="{ 'is-disabled': saving }"
                type="textarea"
                :rows="3"
                @compositionstart="bioComposing = true"
                @compositionend="finishBioInput"
                @input="limitBio"
                :disabled="saving"
                :placeholder="t('communityChat.profile.bioPlaceholder')"
              />
              <small>{{ bioLength }}/60</small>
            </label>
            <div v-if="bioConflict" ref="conflictPanel" class="profile-conflict" role="alert">
              <span v-if="profile.ownLoading.value">{{ profileHint }}</span>
              <template v-else-if="profile.ownError.value">
                <span>{{ t('communityChat.profile.ownLoadFailed') }}</span>
                <BButton type="text" @click="loadCommunity">{{ t('community.feed.retry') }}</BButton>
              </template>
              <template v-else>
                <strong>{{ t('community.bioConflict') }}</strong>
                <p>{{ profile.ownProfile.value.bio || t('community.emptyBio') }}</p>
                <div class="profile-conflict-actions">
                  <BButton type="text" @click="resolveConflict(true)">{{ t('community.useLatestBio') }}</BButton>
                  <BButton type="text" @click="resolveConflict(false)">{{ t('community.keepBioDraft') }}</BButton>
                </div>
              </template>
            </div>
          </template>
        </section>
      </section>
      <ProfileAccountSecurity :saving="saving" />
      <section
        v-if="isGuest"
        class="profile-visitor-hint"
        :class="{ 'is-mobile': isMobileLayout }"
        aria-labelledby="profile-login-heading"
      >
        <div class="profile-visitor-hint__copy">
          <h2 id="profile-login-heading">{{ t('myInfo.visitorAccessTitle') }}</h2>
          <p>{{ t('myInfo.visitorDescription') }}</p>
        </div>
        <BButton type="primary" @click="bookmark.isShowLogin = true">{{ t('myInfo.loginToEdit') }}</BButton>
      </section>
    </div>
    <component
      :is="fixedFooter ? MobileStickyActionBar : 'footer'"
      v-if="!isGuest"
      class="profile-save-footer"
      :above-navigation="fixedFooter ? false : undefined"
    >
      <span v-if="!isMobileLayout" role="status">{{ dirty ? t('accountSettings.profileUnsaved') : '' }}</span>
      <BButton type="text" class="profile-cancel" :disabled="saving" @click="requestClose()">{{ t('common.cancel') }}</BButton>
      <BButton
        type="primary"
        :loading="saving"
        :disabled="bioConflict || !dirty || !alias?.trim() || profile.ownLoading.value || bioLength > 60"
        @click="saveUserInfo"
        >{{ t('myInfo.saveChanges') }}</BButton
      >
    </component>
  </div>
  <ProfileAppearanceStudio
    v-model:open="appearanceOpen"
    :initial-tab="appearanceTab"
    :profile="identityProfile"
    @navigate="handleFrameNavigation"
    @avatar-saved="handleAvatarSaved"
    @saved="emit('saved')"
  />
</template>

<script lang="ts" setup>
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import type { AxiosError } from 'axios';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import { useOwnAppearanceProfile } from '@/composables/useOwnAppearanceProfile';
  import ProfileCoverAction from '../ProfileCoverAction.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import userApi from '@/api/userApi.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import MobileStickyActionBar from '@/components/mobile/MobileStickyActionBar.vue';
  import icon from '@/config/icon.ts';

  import { useI18n } from 'vue-i18n';
  import { recordOperation } from '@/api/commonApi.ts';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import ProfileAppearanceStudio from '@/components/growth/ProfileAppearanceStudio.vue';
  import ProfileBackgroundArt from '@/components/growth/ProfileBackgroundArt.vue';
  import ProfileAccountSecurity from './ProfileAccountSecurity.vue';
  import ProfileEditorIdentity from './ProfileEditorIdentity.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  const user = useUserStore();
  const props = defineProps<{ inDialog?: boolean }>();
  const saving = ref(false);
  let identityGeneration = 0;
  const emit = defineEmits<{ close: []; saved: []; navigate: [path: string] }>();
  const bio = ref('');
  const bioComposing = ref(false);
  function limitBio() {
    if (!bioComposing.value) bio.value = Array.from(bio.value).slice(0, 60).join('');
  }
  function finishBioInput() {
    bioComposing.value = false;
    limitBio();
  }
  const bioLength = computed(() => Array.from(bio.value).length);
  const alias = ref(user.alias);
  const { profile, isGuest, cover, identityProfile } = useOwnAppearanceProfile(() => ({
    alias: alias.value,
    bio: bio.value,
  }));
  const profileHint = useLoadingHint(() => profile.ownLoading.value);
  const savedAlias = ref(user.alias);
  const accountDirty = computed(() => alias.value !== savedAlias.value);
  const bioConflict = ref(false);
  const conflictPanel = ref<HTMLElement | null>(null);
  const communityDirty = computed(() =>
    Boolean(profile.ownProfile.value && bio.value !== profile.ownProfile.value.bio),
  );
  const dirty = computed(() => accountDirty.value || communityDirty.value);
  function resolveConflict(useLatest: boolean) {
    if (useLatest && profile.ownProfile.value) bio.value = profile.ownProfile.value.bio;
    bioConflict.value = false;
  }

  async function loadCommunity() {
    const generation = identityGeneration;
    try {
      const value = await profile.loadOwnProfile({ force: true });
      if (value && generation === identityGeneration) {
        if (!bioConflict.value) bio.value = value.bio;
        else if (bio.value === value.bio) bioConflict.value = false;
      }
    } catch {
      /* Keep account fields usable when community is unavailable. */
    }
  }
  function requestClose(onStay = () => {}) {
    confirmLeave(() => emit('close'), onStay);
  }

  function confirmLeave(leave: () => void, onStay?: () => void) {
    if (saving.value) return;
    if (!dirty.value) {
      leave();
      return;
    }
    Alert.alert({
      title: t('community.feed.discardProfileTitle'),
      content: t('community.feed.discardProfileHint'),
      okText: t('community.feed.discardChanges'),
      cancelText: t('community.feed.continueEditing'),
      onOk: leave,
      onCancel: onStay,
    });
  }
  defineExpose({ requestClose, dirty, saving });

  const bookmark = bookmarkStore();
  const { load: loadGrowth, loadGrowthTasks } = useGrowth();
  const { t } = useI18n();
  const isMobileLayout = useMobileLayout();
  const mobileDialog = computed(() => isMobileLayout.value && props.inDialog);
  const fixedFooter = computed(() => isMobileLayout.value && !props.inDialog);
  const appearanceOpen = ref(false);
  const appearanceTab = ref<'avatar' | 'background'>('avatar');
  function openAppearance(tab: 'avatar' | 'background') {
    if (saving.value || isGuest.value) return;
    appearanceTab.value = tab;
    appearanceOpen.value = true;
  }

  function handleAvatarSaved() {
    void loadGrowthTasks(true);
  }

  async function saveNickname(generation: number) {
    const ownerId = user.id;
    let submitted = false;
    try {
      const result = await userApi.updateUserInfo({ id: ownerId, alias: alias.value });
      if (generation !== identityGeneration) return false;
      if (result.status !== 200) throw new Error('PROFILE_SAVE_FAILED');
      submitted = true;
      const refreshed = await userApi.getUserInfoById({ id: ownerId });
      if (generation !== identityGeneration) return false;
      if (refreshed.status !== 200 || refreshed.data?.id !== ownerId) throw new Error('PROFILE_READ_FAILED');
      user.setUserInfo(refreshed.data);
      if (generation !== identityGeneration) return false;
      savedAlias.value = alias.value;
      return true;
    } catch {
      if (generation === identityGeneration)
        message.warning(t(submitted ? 'community.nicknameRefreshFailed' : 'community.nicknameFailed'));
      return false;
    }
  }

  async function saveBio(generation: number, nicknameSaved: boolean) {
    const current = profile.ownProfile.value;
    if (!current) return false;
    try {
      const result = await profile.saveOwnProfile({
        bio: bio.value,
        showCommunityTenure: current.showCommunityTenure ?? true,
        featuredAchievementKeys: current.featuredAchievementKeys,
        baseRevision: current.revision,
      });
      if (!result) throw new Error('PROFILE_SAVE_FAILED');
      return generation === identityGeneration;
    } catch (error) {
      if (generation !== identityGeneration) return false;
      const response = (error as AxiosError<{ data?: { code?: string } }>)?.response;
      if (response?.status === 409 && response.data?.data?.code === 'COMMUNITY_PROFILE_CONFLICT') {
        // 重新读取版本与精选成就，保留本地草稿，等待用户选择后再写入。
        bioConflict.value = true;
        await loadCommunity();
        if (generation !== identityGeneration) return false;
        if (!bioConflict.value) return true;
        if (nicknameSaved) message.success(t('community.nicknameSaved'));
        await nextTick();
        conflictPanel.value?.scrollIntoView?.({ block: 'nearest' });
      } else {
        message.warning(t(nicknameSaved ? 'community.nicknameOnlySaved' : 'community.bioFailed'));
      }
      if (nicknameSaved && generation === identityGeneration) emit('saved');
      return false;
    }
  }

  async function saveUserInfo() {
    if (saving.value || bioConflict.value || profile.ownLoading.value) return;
    if (isGuest.value) {
      message.warn(t('myInfo.pleaseLogin'));
      return;
    }
    if (!alias.value?.trim()) {
      message.warning(t('myInfo.enterNickname'));
      return;
    }
    saving.value = true;
    const generation = identityGeneration;
    const nicknameChanged = accountDirty.value;
    try {
      if (nicknameChanged && !(await saveNickname(generation))) return;
      if (generation !== identityGeneration) return;
      if (communityDirty.value && !(await saveBio(generation, nicknameChanged))) return;
      if (generation !== identityGeneration) return;
      recordOperation({ module: '我的信息', operation: '保存个人信息成功' });
      message.success(t('myInfo.saveSuccess'));
      void loadGrowthTasks(true);
      emit('saved');
      emit('close');
    } finally {
      saving.value = false;
    }
  }

  watch(
    () => [user.id, user.role, user.adminContext],
    () => {
      identityGeneration++;
      appearanceOpen.value = false;
      profile.closeProfile({ reset: true, clearIdentityCache: true });
      emit('close');
    },
    { flush: 'sync' },
  );
  onBeforeUnmount(() => {
    identityGeneration++;
    profile.closeProfile({ reset: true, clearIdentityCache: true });
  });
  function handleFrameNavigation(destination: 'growth' | 'tasks' | 'achievements') {
    navigateFromEditor(destination === 'growth' ? '/growth' : '/growth?section=' + destination);
  }

  function navigateFromEditor(path: string) {
    confirmLeave(() => {
      appearanceOpen.value = false;
      emit('navigate', path);
    });
  }

  void loadGrowth();
  if (user.id && user.role !== 'visitor') void loadCommunity();
</script>

<style lang="less" scoped>
  .profile-header {
    position: relative;
    margin-inline: calc(-1 * var(--profile-gutter));
  }
  .profile-header.has-cover {
    width: calc(100% + 2 * var(--profile-gutter));
    background: #eef2fb;
    color: #182238;
    --toolbar-tint: rgba(255, 255, 255, 0.9);
  }
  .profile-header.has-cover:not(.is-sail) {
    aspect-ratio: 3;
    min-height: var(--ui-layout-140, 140px);
  }
  .profile-header.is-night {
    background: #211128;
    color: #fff;
    --toolbar-tint: rgba(14, 13, 34, 0.32);
  }
  /* 金舟按原图宽高比占位，旧 WebView 也无需额外补高。 */
  .profile-header.is-sail::before {
    content: '';
    display: block;
    padding-top: calc(100% * 467 / 1400);
  }
  .profile-header.is-sail .profile-mobile-toolbar,
  .profile-header.is-sail .profile-toolbar {
    position: absolute;
    inset: 0 0 auto;
  }
  .profile-toolbar {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-14, 14px) var(--profile-gutter);
  }
  .profile-toolbar h1 {
    margin: 0 auto 0 0;
    font-size: var(--ui-font-18, 18px);
    font-weight: 650;
    line-height: 1.4;
  }
  .has-cover .profile-toolbar {
    pointer-events: none;
    background: linear-gradient(var(--toolbar-tint), transparent);
  }
  .profile-toolbar .b_btn {
    pointer-events: auto;
    color: inherit;
  }
  .profile-public-fields {
    display: grid;
    gap: var(--ui-space-16, 16px);
    padding-block: var(--ui-space-20, 20px) var(--ui-space-12, 12px);
  }
  .user-item {
    position: relative;
    display: grid;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    line-height: 1.5;
  }
  .user-item-heading {
    font-weight: 400;
  }
  .user-item > small {
    position: absolute;
    right: var(--ui-space-12, 12px);
    bottom: var(--ui-space-6, 6px);
    pointer-events: none;
    font-weight: 400;
  }
  .user-item small,
  .profile-save-footer > span {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  /* 独立预留计数行，长简介滚动时不盖住末行。 */
  .profile-bio-input {
    padding-bottom: var(--ui-space-22, 22px);
    border: 1px solid var(--bl-input-border-color);
    border-radius: 8px;
    box-sizing: border-box;
    background: var(--bl-input-bg-color);
  }
  .profile-bio-input.is-disabled {
    background: var(--bl-input-disabled-bg-color);
  }
  @media (hover: hover) and (pointer: fine) {
    .profile-bio-input:hover:not(:focus-within):not(.is-disabled) {
      border-color: var(--bl-input-hover-border-color);
    }
  }
  .profile-bio-input:focus-within {
    border-color: var(--bl-input-focus-border-color);
    box-shadow: var(--bl-input-focus-shadow);
    background: var(--bl-input-focus-bg-color);
  }
  .profile-bio-input :deep(textarea.b-textarea) {
    display: block;
    height: var(--ui-layout-60, 60px);
    padding-block: var(--ui-space-8, 8px) 0;
    border: 0;
    font-size: var(--ui-font-14, 14px);
    resize: none;
  }
  .profile-bio-input :deep(textarea.b-textarea:focus) {
    outline: none;
    box-shadow: none;
  }
  .profile-visitor-hint {
    display: flex;
    align-items: center;
    gap: var(--ui-space-20, 20px);
    margin-top: var(--ui-space-20, 20px);
    padding: var(--ui-space-16, 16px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--surface-panel-bg);

    &__copy {
      flex: 1;
      min-width: 0;
    }

    h2 {
      margin: 0;
      color: var(--text-color);
      font-size: var(--ui-font-14, 14px);
      line-height: 1.5;
    }

    p {
      margin: var(--ui-space-4, 4px) 0 0;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.65;
    }

    > .b_btn {
      flex: 0 0 auto;
      min-width: var(--ui-layout-112, 112px);
      height: var(--ui-control-36, 36px);
      padding-inline: var(--ui-space-16, 16px);
      white-space: nowrap;
    }

    &.is-mobile {
      flex-direction: column;
      align-items: stretch;
      gap: var(--ui-space-12, 12px);

      > .b_btn {
        width: 100%;
        height: var(--ui-control-44, 44px);
      }
    }
  }

  .profile-save-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-16, 16px) var(--ui-space-24, 24px);
    border-top: 1px solid var(--surface-border-color);
  }
  .profile-save-footer .profile-cancel {
    color: var(--text-color);
  }
  .profile-save-footer > .b_btn {
    min-width: var(--ui-layout-80, 80px);
    height: var(--ui-control-36, 36px);
    line-height: var(--ui-control-36, 36px);
  }
  .profile-save-footer > span {
    flex: 1;
    min-width: 0;
    line-height: 1.5;
  }

  .unified-profile-form {
    --profile-gutter: var(--ui-space-24, 24px);
    width: 100%;
    min-height: 0;
    display: flex;
    flex: 1;
    flex-direction: column;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }
  .is-mobile-dialog .profile-form-body {
    flex: 1;
  }
  .profile-form-body {
    min-height: 0;
    overflow-y: auto;
    padding: 0 var(--profile-gutter) var(--ui-space-8, 8px);
  }
  .profile-appearance-action.b_btn {
    flex: none;
    margin-inline-start: auto;
    align-self: center;
    height: var(--ui-control-32, 32px);
    gap: var(--ui-space-5, 5px);
    padding-inline: var(--ui-space-12, 12px);
    font-size: var(--ui-font-13, 13px);
    border: 0;
    background: var(--person-center-menu-growth-bg);
    color: var(--person-center-menu-growth-fg);
    border-radius: 20px;
    &:enabled:hover {
      background: var(--workspace-purple-selected);
    }
  }
  .profile-conflict {
    margin-top: var(--ui-space-10, 10px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .profile-conflict-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .profile-conflict strong {
    color: var(--warning-color);
  }
  .profile-conflict p {
    margin: var(--ui-space-4, 4px) 0;
    white-space: pre-wrap;
  }
  .profile-community-state {
    min-height: var(--ui-layout-108, 108px);
    display: grid;
    align-content: center;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
  }
  .user-item :deep(input) {
    font-size: var(--ui-font-14, 14px);
  }
  .profile-save-footer {
    flex-shrink: 0;
  }
  @media (min-width: 768px) and (max-height: 760px) {
    .profile-public-fields,
    .profile-save-footer {
      padding-block: var(--ui-space-12, 12px);
    }
    .profile-public-fields {
      gap: var(--ui-space-12, 12px);
    }
  }
  html.light-note-mobile-rendering .unified-profile-form {
    --profile-gutter: var(--ui-space-20, 20px);
  }
  .profile-mobile-toolbar {
    position: relative;
    color: inherit;
  }
  .has-cover .profile-mobile-toolbar {
    pointer-events: none;
    :deep(.mobile-page-header__back) {
      pointer-events: auto;
    }
    background: linear-gradient(var(--toolbar-tint), transparent);
  }
  html.light-note-mobile-rendering .unified-profile-form:not(.is-mobile-dialog) .profile-form-body {
    padding-bottom: calc(var(--ui-space-108, 108px) + env(safe-area-inset-bottom));
  }
  .profile-save-footer.mobile-sticky-action-bar {
    left: 0;
    right: 0;
    bottom: 0;
    border-radius: 0;
    border: 0;
    border-top: 1px solid var(--surface-border-color);
    box-shadow: none;
  }
  .profile-save-footer.mobile-sticky-action-bar,
  .is-mobile-dialog .profile-save-footer {
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px);
    padding-bottom: calc(var(--ui-space-16, 16px) + env(safe-area-inset-bottom));

    > .b_btn {
      height: var(--ui-control-44, 44px);
      line-height: var(--ui-control-44, 44px);
      flex: 1;
    }
  }
</style>
