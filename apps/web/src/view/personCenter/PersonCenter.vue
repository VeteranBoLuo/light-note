<template>
  <BPopover
    trigger="hover"
    placement="bottom-right"
    overlay-class-name="user-center-popover"
    :get-popup-container="getPopupContainer"
    v-model:open="menuVisible"
  >
    <template #content>
      <div ref="menuCard" class="user-card">
        <div class="user-top" :class="{ 'is-default': !cover, 'dark-cover': cover?.dark }">
          <ProfileBackgroundArt :background-id="identityProfile.backgroundId" />
          <ProfileCoverAction v-if="signedIn" @change="editProfile('background')" />
          <BButton
            class="avatar-ring"
            :class="{ 'avatar-ring--framed': equippedFrameId }"
            :aria-label="t(avatarPreviewSrc ? 'personCenter.viewAvatar' : 'myInfo.title')"
            @click="openAvatar"
          >
            <AvatarFramePreview
              v-if="equippedFrameId"
              :frame-id="equippedFrameId"
              :src="avatarSrc"
              :size="dimension(40, 'icon')"
              :decorative="false"
            />
            <SvgIcon v-else img-id="viewUserImg" size="58" :src="avatarSrc" />
          </BButton>
          <div class="user-meta">
            <div class="user-name-row">
              <span class="user-name">{{
                user.userName ? user.alias || t('personCenter.defaultNickname') : t('personCenter.pleaseLogin')
              }}</span>
              <BButton v-if="growthInfo" class="lv-badge" :title="growthInfo.name" @click="goGrowth">
                Lv.{{ growthInfo.level }}
              </BButton>
              <MembershipBadge
                v-if="signedIn && growthInfo?.memberActive"
                chip
                interactive
                @click="navigateFromProfile('/membership')"
              />
            </div>
            <div class="profile-actions">
              <BButton v-if="showSocial" @click="navigateFromProfile(PERSON_CENTER_ENTRIES.communityProfile.path)">
                {{ t(PERSON_CENTER_ENTRIES.communityProfile.labelKey) }}
                <SvgIcon :src="icon.arrow_right" size="12" />
              </BButton>
              <BButton :aria-label="t('myInfo.title')" @click="editProfile('avatar')">
                <SvgIcon :src="icon.card_edit" size="14" />
                {{ t('personCenter.menu.edit') }}
              </BButton>
            </div>
          </div>
          <div class="profile-asset-grid" role="group" :aria-label="t('personCenter.assetOverview')">
            <PointsBalanceSummary
              layout="inline"
              :points="growthInfo?.points"
              :loading="growthLoading"
              entry-source="桌面个人中心"
              @open-details="goPointsDetails"
            />
            <AiQuotaSummary
              layout="inline"
              :active="menuVisible"
              entry-source="桌面个人中心"
              @open-details="goAiQuotaDetails"
            />
          </div>
        </div>
        <div class="stat-grid">
          <BButton
            v-for="stat in userStats"
            :key="stat.path"
            block
            class="stat-card"
            v-click-log="{ module: '个人中心', operation: stat.label }"
            @click="openStat(stat.path)"
          >
            <span class="stat-value" :title="String(stat.value)">{{ stat.value }}</span>
            {{ stat.label }}
          </BButton>
        </div>
        <div class="menu-grid">
          <BButton
            v-for="menuItem in desktopPrimaryMenuOptions"
            :key="menuItem.name"
            block
            class="menu-entry"
            :class="'menu-entry--' + menuItem.name"
            v-click-log="{ module: '个人中心', operation: t(menuItem.labelKey) }"
            @click="menuItemClick(menuItem)"
          >
            <span class="menu-entry__icon">
              <SvgIcon size="19" :src="menuItem.icon" aria-hidden="true" />
              <span v-if="menuItem.name === 'growth' && growthInfo?.hasUnreadLevelUp" class="update-point" />
            </span>
            {{ t(menuItem.labelKey) }}
          </BButton>
        </div>
        <div class="menu-footer" :class="{ guest: !signedIn }">
          <BButton
            v-if="signedIn"
            v-click-log="{ module: '个人中心', operation: t(trashMenuEntry.labelKey) }"
            @click="menuItemClick(trashMenuEntry)"
          >
            <SvgIcon size="16" :src="trashMenuEntry.icon" />
            {{ t(trashMenuEntry.labelKey) }}
          </BButton>
          <BButton
            :class="{ logout: signedIn }"
            v-click-log="{
              module: '个人中心',
              operation: user.role === 'visitor' ? '登录/注册' : t('personCenter.logout'),
            }"
            @click="handleExitLogin"
          >
            <SvgIcon size="16" :src="user.role === 'visitor' ? icon.navigation.user : icon.userCenter.menu.logout" />
            {{ user.role === 'visitor' ? t('personCenter.loginRegister') : t('personCenter.logout') }}
          </BButton>
        </div>
      </div>
    </template>
    <BButton
      class="navigation-icon"
      :class="{ 'has-frame': equippedFrameId }"
      :aria-label="t('personCenter.title')"
      :aria-expanded="menuVisible"
      @click="openMenu"
    >
      <!-- 外层不裁剪提醒与头像框；普通头像由下方内层单独裁圆。 -->
      <AvatarFramePreview
        v-if="equippedFrameId"
        :frame-id="equippedFrameId"
        :src="avatarSrc"
        :size="dimension(32, 'icon')"
        layout-mode="slot"
      />
      <span v-else class="navigation-avatar-clip">
        <svg-icon size="32" :src="user.headPicture || icon.navigation.user" class="dom-hover" />
      </span>
      <span v-if="growthInfo?.hasUnreadLevelUp" class="nav-avatar-dot"></span>
    </BButton>
  </BPopover>
  <!-- 首次打开才加载，之后保留外壳，让抽屉能播完收起动画。 -->
  <my-info v-if="editorTab" v-model:visible="userVisible" :initial-tab="editorTab" />
</template>

<script setup lang="ts">
  import { useOwnRelations } from '@/composables/useOwnRelations';
  import { useOwnAppearanceProfile } from '@/composables/useOwnAppearanceProfile';
  import type { ProfileEditorTab } from '@/composables/useProfileAppearance';
  import ProfileBackgroundArt from '@/components/growth/ProfileBackgroundArt.vue';
  import ProfileCoverAction from '@/components/personCenter/ProfileCoverAction.vue';
  import type { RouteLocationRaw } from 'vue-router';
  import { inventoryRoute } from '@/utils/inventoryNavigation';
  import { useUiDensity } from '@/composables/useUiDensity';
  import router from '@/router';
  import icon from '@/config/icon.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import PointsBalanceSummary from '@/components/growth/PointsBalanceSummary.vue';
  import AiQuotaSummary from '@/components/aiSkills/AiQuotaSummary.vue';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { bookmarkStore, useNoteWorkspaceStore, useUserStore } from '@/store';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import { formatStorageSize } from '@/utils/common';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import userApi from '@/api/userApi.ts';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import {
    DESKTOP_PERSON_CENTER_GUEST_ENTRIES,
    DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES,
    PERSON_CENTER_ENTRIES,
    type PersonCenterEntry,
  } from '@/config/personCenterEntries';
  import { useI18n } from 'vue-i18n';

  const MyInfo = defineAsyncComponent(() => import('@/components/personCenter/myInfo/MyInfo.vue'));

  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const trashMenuEntry = PERSON_CENTER_ENTRIES.trash;
  const bookmark = bookmarkStore();
  const noteWorkspace = useNoteWorkspaceStore();
  const getPopupContainer = () => document.getElementById('tag-container');
  const menuCard = ref<HTMLElement | null>(null);
  const menuVisible = ref(false);
  const userVisible = ref(false);
  const editorTab = ref<ProfileEditorTab>();

  const user = useUserStore();
  // 公开主页沿用社区的访问限制，桌面菜单不展示关系计数。
  const { showSocial } = useOwnRelations(menuVisible);
  const { isGuest, cover, equippedFrameId, avatarSrc, avatarPreviewSrc, identityProfile } = useOwnAppearanceProfile();
  const signedIn = computed(() => !isGuest.value);
  const { growth: growthInfo, loading: growthLoading, load: loadGrowth } = useGrowth();

  onMounted(() => {
    loadGrowth(); // 游客也拉取(后端返回 Lv.1),让游客也看到等级 → 点击去成长页是转化钩子
    window.addEventListener('light-note:open-profile', editUser);
  });
  // 每次展开个人中心面板都强制拉最新成长:升级是后端异步发生的,确保徽章等级/红点及时刷新
  watch(menuVisible, (open) => {
    if (open) loadGrowth(true);
  });

  function openMenu(event: MouseEvent) {
    menuVisible.value = true;
    if (event.detail === 0) {
      void nextTick(() => menuCard.value?.querySelector<HTMLElement>('button')?.focus());
    }
  }

  function dismissProfilePopover() {
    menuVisible.value = false;
  }

  function navigateFromProfile(path: RouteLocationRaw) {
    dismissProfilePopover();
    return router.push(path);
  }

  function goGrowth() {
    navigateFromProfile('/growth');
  }

  function goAiQuotaDetails() {
    if (user.role === 'visitor') {
      handleExitLogin();
      return;
    }
    navigateFromProfile(inventoryRoute('ai'));
  }

  function goPointsDetails() {
    if (user.role === 'visitor') {
      handleExitLogin();
      return;
    }
    navigateFromProfile(inventoryRoute('points'));
  }

  const desktopPrimaryMenuOptions = computed(() =>
    signedIn.value ? DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES : DESKTOP_PERSON_CENTER_GUEST_ENTRIES,
  );

  const userStats = computed(() => [
    {
      label: t('personCenter.menu.bookmarks'),
      value: user.bookmarkTotal,
      path: '/home',
    },
    {
      label: t('personCenter.menu.notes'),
      value: user.noteTotal,
      path: '/noteLibrary',
    },
    {
      label: t('personCenter.storageUsed'),
      value: formatStorageSize(user.storageUsed),
      path: '/cloudSpace',
    },
  ]);

  // 数字统计的是全部资料，与顶栏导航一样回到完整列表，不停留在标签筛选或子目录。
  async function openStat(path: string) {
    const noteRootToken = path === '/noteLibrary' ? noteWorkspace.beginLibraryRootEntryRequest() : null;
    const navigation = navigateFromProfile(path);
    if (path === '/home') {
      bookmark.type = 'all';
      bookmark.refreshData();
    }
    try {
      await navigation;
    } finally {
      if (noteRootToken !== null) noteWorkspace.finishLibraryRootEntryRequest(noteRootToken);
    }
  }

  function menuItemClick(menuItem: PersonCenterEntry) {
    navigateFromProfile(menuItem.path);
  }

  function handleExitLogin() {
    dismissProfilePopover();
    if (user.role === 'visitor') {
      bookmark.isShowLogin = true;
    } else {
      Alert.alert({
        title: t('common.defaultTitle'),
        content: t('personCenter.logoutConfirm'),
        async onOk() {
          sessionStorage.setItem('manualLogout', '1');
          await userApi.logout();
          window.dispatchEvent(new CustomEvent('light-note:auth-expired'));
        },
      });
    }
  }

  function openAvatar() {
    if (!avatarPreviewSrc.value) return editProfile('avatar');
    bookmark.refreshViewer(avatarPreviewSrc.value);
    dismissProfilePopover();
  }

  function editProfile(tab: ProfileEditorTab) {
    editorTab.value = tab;
    userVisible.value = true;
    dismissProfilePopover();
  }
  const editUser = () => editProfile('avatar');

  onBeforeUnmount(() => {
    window.removeEventListener('light-note:open-profile', editUser);
  });
</script>

<style lang="less" scoped>
  .navigation-icon.b_btn {
    position: relative;
    margin-left: var(--ui-space-5, 5px);
    padding: 0;
    background: transparent;
  }
  .navigation-icon {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    width: var(--ui-layout-40, 40px);
    min-width: 0;
    height: var(--ui-layout-40, 40px);
    min-height: 0;
    flex: 0 0 var(--ui-layout-40, 40px);
    align-items: center;
    overflow: visible;
    cursor: pointer;
  }

  /* 只裁普通头像本身；头像框外饰和成长红点都属于外层入口，不能进入同一个 clip-path。 */
  .navigation-avatar-clip {
    display: grid;
    place-items: center;
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    clip-path: circle(50% at 50% 50%);
  }

  .navigation-icon.has-frame {
    overflow: visible;
  }
  .nav-avatar-dot {
    position: absolute;
    z-index: 1;
    top: 0;
    right: 0;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #ff4d4f;
    border: 2px solid var(--background-color, #fff);
    pointer-events: none;
  }

  :global(.b-popover-panel.user-center-popover) {
    border-radius: 16px;
  }

  .user-card {
    --menu-line: var(--surface-divider-color);
    box-sizing: border-box;
    width: var(--ui-layout-384, 384px);
    max-width: calc(100vw - var(--ui-space-24, 24px));
    max-height: calc(100vh - var(--ui-layout-80, 80px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0 var(--ui-space-18, 18px) var(--ui-space-4, 4px);
    border-radius: inherit;
    background: var(--user-body-bg-color);
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
  }

  .user-top {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    margin: 0 calc(-1 * var(--ui-space-18, 18px));
    padding: var(--ui-space-26, 26px) var(--ui-space-16, 16px) var(--ui-space-4, 4px);
    isolation: isolate;
    --cover-base: #faf9f4;
    --cover-shade: linear-gradient(90deg, #faf9f4, #faf9f4ed 45%, #faf9f4c9 62%, transparent 82%);
    background: var(--cover-base);
    --profile-fg: #22253c;
    color: var(--profile-fg);
    --badge-color: #5248d4;
    --badge-bg: #6e67da20;
    --cover-hover: color-mix(in srgb, var(--badge-color) 12%, transparent);

    &::before {
      content: '';
      position: absolute;
      inset: 0;
      background:
        linear-gradient(0deg, var(--cover-base), transparent 48%),
        var(--cover-shade);
    }
    .profile-background-art {
      z-index: -1;
    }
    // 船和笔尖避开资料操作，背景组件仍按原图比例计算水线和落水点。
    :deep(.profile-background-art__boat) {
      left: 80%;
      width: 12%;
      height: 40%;
    }
    .profile-background-art.is-fountain {
      left: 38%;
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 38%);
      mask-image: linear-gradient(90deg, transparent, #000 38%);
    }
    &:not(.is-default) .user-name {
      max-width: var(--ui-layout-110, 110px);
    }
    &.is-default {
      --cover-base: #f2f0fb;
      --cover-shade: linear-gradient(90deg, #f2f0fb, #f2f0fbe0 56%, transparent 70%);
      --badge-bg: #e1defa;
      // 纸飞机右移，给昵称后的等级标签让出位置。
      :deep(.profile-background-art__scene) {
        background-position-x: 0;
      }
    }
    &.dark-cover {
      --cover-base: #140e23;
      --cover-shade: linear-gradient(90deg, #0f0c21f2, #160d25e0 44%, #13091aab 64%, transparent 80%);
    }
  }

  [data-theme='night'] .user-top.is-default {
    --cover-base: #201f2b;
    --cover-shade: linear-gradient(90deg, #201f2b, #201f2be0 56%, transparent 70%);
  }
  [data-theme='night'] .user-top.is-default,
  .user-top.dark-cover {
    --profile-fg: #fff;
    --badge-color: #f6f3ff;
    --badge-bg: #ffffff20;
  }

  .avatar-ring.b_btn {
    position: relative;
    flex: none;
    width: var(--ui-layout-58, 58px);
    height: var(--ui-layout-58, 58px);
    margin: 0 var(--ui-space-7, 7px);
    padding: 0;
    color: inherit;
    background: transparent;
    border-radius: 50%;
    box-shadow:
      0 0 0 3px #fff,
      0 6px 14px #31277820;
    overflow: hidden;

    &.avatar-ring--framed {
      width: var(--ui-layout-80, 80px);
      height: var(--ui-layout-80, 80px);
      margin: 0;
      box-shadow: none;
      overflow: visible;
    }
  }

  .user-meta {
    position: relative;
    min-width: 0;
    pointer-events: none;
    .b_btn,
    .user-name-row > :not(.user-name) {
      pointer-events: auto;
    }
  }
  .user-name-row,
  .profile-actions {
    display: flex;
    gap: var(--ui-space-7, 7px);
    align-items: center;
  }
  .user-name {
    max-width: var(--ui-layout-144, 144px);
    font-size: var(--ui-font-19, 19px);
    font-weight: 650;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .lv-badge.b_btn {
    flex: none;
    height: auto;
    padding: var(--ui-space-3, 3px) var(--ui-space-7, 7px);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.25;
    font-weight: 650;
    color: var(--badge-color);
    background: var(--badge-bg);
    &:hover {
      background: color-mix(in srgb, var(--badge-color) 24%, var(--badge-bg));
    }
  }
  .profile-actions {
    // 悬停底色两侧留白，外边距抵消后文字仍与昵称左对齐。
    margin: var(--ui-space-6, 6px) 0 0 calc(-1 * var(--ui-space-8, 8px));
    gap: var(--ui-space-9, 9px);
    .b_btn {
      position: relative;
      color: inherit;
      background: transparent;
      gap: var(--ui-space-4, 4px);
      padding: 0 var(--ui-space-8, 8px);
      height: var(--ui-control-26, 26px);
      border-radius: 8px;
      font-size: inherit;
      font-weight: 500;
      white-space: nowrap;
      &:hover {
        background: var(--cover-hover);
      }
    }
    // 分隔线画在两个按钮之间，不进入悬停底色。
    .b_btn + .b_btn::before {
      content: '';
      position: absolute;
      left: calc(-1 * var(--ui-space-5, 5px));
      height: var(--ui-layout-12, 12px);
      border-left: 1px solid currentColor;
      opacity: 0.3;
    }
  }

  .stat-grid .b_btn,
  .menu-grid .b_btn,
  .menu-footer .b_btn {
    gap: var(--ui-space-5, 5px);
    color: inherit;
    padding: 0;
    font-size: inherit;
    font-weight: 500;
    line-height: 1.4;
    // 本区悬停不铺底色，由图标或文字自身反馈。
    &,
    &:hover {
      background: transparent;
    }
  }
  .stat-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: var(--ui-space-16, 16px) 0;
    border-bottom: 1px solid var(--menu-line);
    color: var(--desc-color);
    .stat-card {
      flex-direction: column;
      gap: var(--ui-space-3, 3px);
      min-width: 0;
      height: auto;
      border-radius: 0;
      font-weight: 400;
    }
  }
  .stat-card + .stat-card {
    border-left: 1px solid var(--menu-line);
  }
  .stat-value {
    max-width: 100%;
    color: var(--text-color);
    transition: color 160ms ease-out;
    font-size: var(--ui-font-17, 17px);
    line-height: 1.3;
    font-weight: 650;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .profile-asset-grid {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    --text-color: var(--profile-fg);
    --desc-color: color-mix(in srgb, var(--profile-fg) 72%, transparent);
    --surface-border-color: color-mix(in srgb, var(--profile-fg) 18%, transparent);
    :deep(.is-inline.b_btn) {
      width: auto;
      min-height: var(--ui-control-32, 32px);
      margin: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
      padding-block: 0;
      border-radius: 8px;
      justify-content: center;
      --focus-ring-color: var(--workspace-purple-text);
      @media (hover: hover) and (pointer: fine) {
        &:hover {
          background: var(--cover-hover);
        }
      }
    }
  }
  // 自定义封面的明暗独立于系统主题。
  .profile-asset-grid {
    --person-center-menu-store-fg: #915900;
    --workspace-purple-text: var(--badge-color);
    --warning-color: var(--person-center-menu-store-fg);
  }
  [data-theme='night'] .is-default .profile-asset-grid,
  .dark-cover .profile-asset-grid {
    --person-center-menu-store-fg: #ffc36a;
    --workspace-purple-text: #c4c1ff;
  }
  .profile-asset-grid,
  .menu-footer {
    position: relative;
    &::after {
      position: absolute;
      content: '';
      top: 32%;
      bottom: 32%;
      left: 50%;
      border-left: 1px solid var(--surface-border-color);
      pointer-events: none;
    }
  }

  .menu-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    row-gap: var(--ui-space-16, 16px);
    margin: var(--ui-space-18, 18px) calc(-1 * var(--ui-space-6, 6px)) var(--ui-space-16, 16px);
    .menu-entry {
      flex-direction: column;
      justify-content: flex-start;
      height: auto;
      gap: var(--ui-space-6, 6px);
      white-space: normal;
    }
  }
  // 深色表面上同色投影不可见，改用黑色。
  [data-theme='night'] .menu-grid {
    --entry-lift-shadow: #000;
  }
  .menu-entry__icon {
    display: grid;
    place-items: center;
    position: relative;
    width: var(--ui-layout-35, 35px);
    height: var(--ui-layout-35, 35px);
    border-radius: 12px;
    --entry-lift-motion: 200ms cubic-bezier(0.2, 0.8, 0.3, 1.2);
    transition: transform var(--entry-lift-motion);
    color: var(--person-center-menu-icon-fg);
    background: color-mix(in srgb, var(--person-center-menu-icon-bg) 65%, var(--surface-panel-bg));
    // 含 currentColor 的混色阴影无法渐变，会在过渡结束时才跳出；预先画好，只过渡不透明度，与上浮同步。
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      box-shadow: 0 6px 12px -4px color-mix(in srgb, var(--entry-lift-shadow, currentColor) 38%, transparent);
      opacity: 0;
      transition: opacity var(--entry-lift-motion);
      pointer-events: none;
    }
  }
  .menu-entry--membership .menu-entry__icon {
    color: var(--person-center-menu-store-fg);
    background: var(--person-center-menu-store-bg);
  }
  .menu-entry--growth .menu-entry__icon {
    color: var(--person-center-menu-growth-fg);
    background: var(--person-center-menu-growth-bg);
  }
  .menu-entry--entitlementStore .menu-entry__icon {
    color: var(--person-center-menu-community-fg);
    background: var(--person-center-menu-community-bg);
  }
  .update-point {
    position: absolute;
    top: 0;
    right: 0;
    width: var(--ui-layout-8, 8px);
    height: var(--ui-layout-8, 8px);
    border-radius: 50%;
    background: var(--danger-color);
  }
  .menu-footer {
    display: flex;
    padding-top: var(--ui-space-4, 4px);
    border-top: 1px solid var(--menu-line);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    .b_btn {
      flex: 1;
      height: var(--ui-control-41, 41px);
      gap: var(--ui-space-8, 8px);
    }
  }
  .menu-footer.guest::after {
    display: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .stat-card:hover .stat-value,
    .menu-footer .b_btn:hover {
      color: var(--workspace-purple-text);
    }
    .menu-footer .logout.b_btn:hover {
      color: var(--danger-color);
    }
    .menu-entry:hover .menu-entry__icon {
      transform: translateY(-3px);
      &::before {
        opacity: 1;
      }
    }
    .menu-entry:active .menu-entry__icon {
      transform: translateY(-1px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .stat-value,
    .menu-entry__icon,
    .menu-entry__icon::before {
      transition: none;
    }
    .menu-entry:is(:hover, :active) .menu-entry__icon {
      transform: none;
    }
  }
</style>
