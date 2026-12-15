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
        <div class="user-top" :class="{ 'has-cover': cover, 'dark-cover': cover?.dark }">
          <ProfileBackgroundArt v-if="cover" :background-id="identityProfile.backgroundId" />
          <ProfileCoverAction v-if="signedIn" @change="editBackground" />
          <BButton
            class="avatar-ring"
            :class="{ 'avatar-ring--framed': equippedFrameId }"
            :aria-label="t('personCenter.viewAvatar')"
            @click="zoomImage"
          >
            <AvatarFramePreview
              v-if="equippedFrameId"
              :frame-id="equippedFrameId"
              :src="user.headPicture || icon.navigation.user"
              :size="dimension(40, 'icon')"
              :decorative="false"
            />
            <SvgIcon v-else img-id="viewUserImg" size="58" :src="user.headPicture || icon.navigation.user" />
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
              <BButton :aria-label="t('myInfo.title')" @click="editUser">
                <SvgIcon :src="icon.card_edit" size="14" />
                {{ t('personCenter.menu.edit') }}
              </BButton>
            </div>
          </div>
        </div>
        <div class="preferences">
          <div class="theme-options" role="group" :aria-label="t('personCenter.themeMode')">
            <BButton
              v-for="option in themeMenuOptions"
              :key="option.value"
              block
              :aria-pressed="(user.preferences.theme || 'system') === option.value"
              @click="changeTheme(option.value)"
            >
              <SvgIcon size="16" :src="option.icon" />
              {{ option.label }}
            </BButton>
          </div>
          <BPopover
            v-model:open="languageOpen"
            placement="bottom-right"
            :get-popup-container="getSettingPopupContainer"
          >
            <BButton
              class="language-switch"
              :aria-label="t('personCenter.language') + ' ' + currentLanguage.label"
              :aria-expanded="languageOpen"
            >
              <SvgIcon size="16" :src="icon.language" />
              {{ currentLanguage.label }}
              <SvgIcon class="chevron" size="12" :src="icon.arrow_right" />
            </BButton>
            <template #content>
              <div class="language-options" role="group" :aria-label="t('personCenter.language')">
                <BButton
                  v-for="option in languages"
                  :key="option.code"
                  :aria-pressed="currentLanguage.code === option.code"
                  @click="changeLanguage(option.code)"
                >
                  {{ option.label }}
                  <SvgIcon v-if="currentLanguage.code === option.code" size="16" :src="icon.pwa.check" />
                </BButton>
              </div>
            </template>
          </BPopover>
        </div>
        <div class="stat-grid">
          <div v-for="stat in userStats" :key="stat.label" class="stat-card">
            <div class="stat-value" :title="String(stat.value)">{{ stat.value }}</div>
            {{ stat.label }}
          </div>
        </div>
        <div class="profile-asset-grid" :aria-label="t('personCenter.assetOverview')">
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
        :src="user.headPicture || icon.navigation.user"
        :size="dimension(32, 'icon')"
        layout-mode="slot"
      />
      <span v-else class="navigation-avatar-clip">
        <svg-icon size="32" :src="user.headPicture || icon.navigation.user" class="dom-hover" />
      </span>
      <span v-if="growthInfo?.hasUnreadLevelUp" class="nav-avatar-dot"></span>
    </BButton>
  </BPopover>
  <ProfileAppearanceStudio
    v-if="appearanceOpen !== null && signedIn"
    v-model:open="appearanceOpen"
    :profile="identityProfile"
    initial-tab="background"
    @navigate="
      (destination) => navigateFromProfile(destination === 'growth' ? '/growth' : '/growth?section=' + destination)
    "
    @avatar-saved="loadGrowthTasks(true)"
  />
  <my-info v-if="userVisible" v-model:visible="userVisible" />
</template>

<script setup lang="ts">
  import { useOwnRelations } from '@/composables/useOwnRelations';
  import { useProfileCoverStudio } from '@/composables/useOwnAppearanceProfile';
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
  import { bookmarkStore, useUserStore } from '@/store';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import { formatStorageSize } from '@/utils/common';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import userApi from '@/api/userApi.ts';
  import { updatePreference, usePreferenceSaveState } from '@/utils/savePreference';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import {
    DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES,
    PERSON_CENTER_ENTRIES,
    type PersonCenterEntry,
  } from '@/config/personCenterEntries';
  import { useI18n } from 'vue-i18n';

  const ProfileAppearanceStudio = defineAsyncComponent(() => import('@/components/growth/ProfileAppearanceStudio.vue'));
  const MyInfo = defineAsyncComponent(() => import('@/components/personCenter/myInfo/MyInfo.vue'));

  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const trashMenuEntry = PERSON_CENTER_ENTRIES.trash;
  const bookmark = bookmarkStore();
  const getPopupContainer = () => document.getElementById('tag-container');
  const menuCard = ref<HTMLElement | null>(null);
  const menuVisible = ref(false);
  const languageOpen = ref(false);
  const userVisible = ref(false);

  const user = useUserStore();
  // 公开主页沿用社区的访问限制，桌面菜单不展示关系计数。
  const { showSocial } = useOwnRelations(menuVisible);
  const { isGuest, cover, equippedFrameId, identityProfile, appearanceOpen, openBackground } =
    useProfileCoverStudio();
  const signedIn = computed(() => !isGuest.value);
  const { growth: growthInfo, loading: growthLoading, load: loadGrowth, loadGrowthTasks } = useGrowth();

  function editBackground() {
    dismissProfilePopover();
    openBackground();
  }

  onMounted(() => {
    loadGrowth(); // 游客也拉取(后端返回 Lv.1),让游客也看到等级 → 点击去成长页是转化钩子
    window.addEventListener('light-note:open-profile', editUser);
  });
  // 每次展开个人中心面板都强制拉最新成长:升级是后端异步发生的,确保徽章等级/红点及时刷新
  watch(menuVisible, (open) => {
    if (open) loadGrowth(true);
    else languageOpen.value = false;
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
    router.push(path);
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

  function getSettingPopupContainer(trigger: HTMLElement) {
    return trigger.closest<HTMLElement>('.preferences') || getPopupContainer();
  }

  const { pending } = usePreferenceSaveState();
  const themeMenuOptions = computed(() => [
    { value: 'system', label: t('personCenter.systemTheme'), icon: icon.pwa.desktop },
    { value: 'day', label: t('navigation.light'), icon: icon.navigation.sun },
    { value: 'night', label: t('navigation.dark'), icon: icon.navigation.moon },
  ]);
  const languages = [
    { code: 'zh-CN', label: '中文' },
    { code: 'en-US', label: 'English' },
  ] as const;
  const currentLanguage = computed(() => languages.find(({ code }) => code === user.preferences.lang) ?? languages[0]);

  const desktopPrimaryMenuOptions = computed(() =>
    signedIn.value
      ? DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES
      : DESKTOP_PERSON_CENTER_PRIMARY_ENTRIES.map((entry) => (entry.name === 'membership' ? trashMenuEntry : entry)),
  );

  const userStats = computed(() => [
    {
      label: t('personCenter.menu.bookmarks'),
      value: user.bookmarkTotal,
    },
    {
      label: t('personCenter.menu.notes'),
      value: user.noteTotal,
    },
    {
      label: t('personCenter.storageUsed'),
      value: formatStorageSize(user.storageUsed),
    },
  ]);

  function menuItemClick(menuItem: PersonCenterEntry) {
    navigateFromProfile(menuItem.path);
  }

  function handleExitLogin() {
    dismissProfilePopover();
    if (user.role === 'visitor') {
      bookmark.isShowLogin = true;
    } else {
      Alert.alert({
        title: '提示',
        content: '此操作将退出登录, 是否继续?',
        async onOk() {
          sessionStorage.setItem('manualLogout', '1');
          await userApi.logout();
          window.dispatchEvent(new CustomEvent('light-note:auth-expired'));
        },
      });
    }
  }

  function changeTheme(theme: string) {
    if (pending('theme') || theme === (user.preferences.theme || 'system')) return;
    updatePreference({ theme }).catch((err) => {
      console.error('后台错误：' + err);
    });
  }

  function changeLanguage(lang: 'zh-CN' | 'en-US') {
    languageOpen.value = false;
    menuCard.value?.querySelector<HTMLElement>('.language-switch')?.focus({ preventScroll: true });
    if (pending('lang') || lang === currentLanguage.value.code) return;
    updatePreference({ lang }).catch((err) => {
      console.error('后台错误：' + err);
    });
  }

  function zoomImage() {
    bookmark.refreshViewer(user.headPicture || icon.navigation.user);
    dismissProfilePopover();
  }

  function editUser() {
    userVisible.value = true;
    dismissProfilePopover();
  }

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
    --menu-soft: color-mix(in srgb, var(--primary-btn-bg-color) 55%, var(--surface-panel-bg));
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
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0 calc(-1 * var(--ui-space-18, 18px));
    padding: 0 var(--ui-space-16, 16px);
    min-height: var(--ui-layout-112, 112px);
    background:
      linear-gradient(95deg, #f2f3ff 6%, #f6f6ff66 64%, transparent),
      linear-gradient(153deg, transparent 66%, #ffffff84 66.5% 79%, #ffffff2a 79.5%),
      linear-gradient(19deg, #dfe0ff 40%, #ecebff 40.3%, #e3e2ff 82%, #d5d5fe 82.3%);
    color: #22253c;
    --badge-color: #5248d4;
    --badge-bg: #6e67da20;

    &.has-cover {
      .user-name {
        max-width: var(--ui-layout-110, 110px);
      }
      min-height: var(--ui-layout-122, 122px);
      isolation: isolate;
      background: #faf9f4;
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
      &::before {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(90deg, #faf9f4, #faf9f4ed 45%, #faf9f4c9 62%, transparent 82%);
      }
    }
    &.dark-cover {
      background-color: #140e23;
      &::before {
        background: linear-gradient(90deg, #0f0c21f2, #160d25e0 44%, #13091aab 64%, transparent 80%);
      }
    }
  }

  [data-theme='night'] .user-top:not(.has-cover) {
    background:
      linear-gradient(153deg, transparent 66%, #ffffff09 66.5% 79%, transparent 79.5%),
      linear-gradient(19deg, #292a40 40%, #30304b 40.3%, #343455 82%, #3c3964 82.3%);
  }
  [data-theme='night'] .user-top:not(.has-cover),
  .user-top.dark-cover {
    color: #fff;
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
  }
  .profile-actions {
    margin-top: var(--ui-space-6, 6px);
    gap: var(--ui-space-12, 12px);
    .b_btn {
      color: inherit;
      background: transparent;
      gap: var(--ui-space-4, 4px);
      padding: 0;
      height: var(--ui-control-26, 26px);
      font-size: inherit;
      font-weight: 500;
      white-space: nowrap;
      &:hover {
        background: color-mix(in srgb, currentColor 9%, transparent);
      }
    }
    .b_btn + .b_btn::before {
      content: '';
      height: var(--ui-layout-12, 12px);
      margin-right: var(--ui-space-8, 8px);
      border-left: 1px solid currentColor;
      opacity: 0.3;
    }
  }

  .preferences {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--ui-space-11, 11px) 0;
    border-bottom: 1px solid var(--menu-line);
  }
  .preferences .b_btn,
  .language-options .b_btn,
  .menu-grid .b_btn,
  .menu-footer .b_btn {
    gap: var(--ui-space-5, 5px);
    background: transparent;
    color: inherit;
    padding: 0;
    font-size: inherit;
    font-weight: 500;
    line-height: 1.4;
    &:hover {
      color: var(--workspace-purple-text);
    }
  }
  .theme-options {
    display: grid;
    width: 66%;
    grid-template-columns: 1.36fr 1fr 1fr;
    padding: var(--ui-space-3, 3px);
    gap: var(--ui-space-2, 2px);
    color: var(--desc-color);
    background: var(--menu-soft);
    border-radius: 10px;
    box-sizing: border-box;
    .b_btn {
      height: var(--ui-control-30, 30px);
      white-space: nowrap;
      &[aria-pressed='true'] {
        background: var(--user-body-bg-color);
        color: var(--workspace-purple-text);
        font-weight: 600;
        box-shadow:
          0 1px 4px #282f5320,
          0 0 0 1px #6a65bd22;
      }
    }
  }
  .preferences .language-switch {
    font-size: var(--ui-font-13, 13px);
    padding: 0 var(--ui-space-8, 8px);
    gap: var(--ui-space-8, 8px);
    height: var(--ui-control-34, 34px);
    .chevron {
      color: var(--desc-color);
      transform: rotate(90deg);
    }
    &:hover,
    &[aria-expanded='true'] {
      background: var(--menu-soft);
    }
    &[aria-expanded='true'] .chevron {
      transform: rotate(-90deg);
    }
  }
  .language-options {
    width: var(--ui-layout-144, 144px);
    padding: var(--ui-space-5, 5px);
    box-sizing: border-box;
    font-size: var(--ui-font-13, 13px);
    .b_btn {
      width: 100%;
      height: var(--ui-control-35, 35px);
      padding: 0 var(--ui-space-11, 11px);
      justify-content: space-between;
      &:hover {
        background: var(--menu-soft);
      }
      &[aria-pressed='true'] {
        color: var(--workspace-purple-text);
        background: var(--workspace-purple-selected);
      }
    }
  }

  .stat-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin: var(--ui-space-15, 15px) 0 var(--ui-space-13, 13px);
    text-align: center;
    line-height: 1.4;
    color: var(--desc-color);
  }
  .stat-card + .stat-card {
    border-left: 1px solid var(--menu-line);
  }
  .stat-value {
    margin-bottom: var(--ui-space-3, 3px);
    color: var(--text-color);
    font-size: var(--ui-font-17, 17px);
    line-height: 1.3;
    font-weight: 650;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .profile-asset-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border-radius: 11px;
    background: var(--menu-soft);
    :deep(.is-inline.b_btn) {
      min-height: var(--ui-control-43, 43px);
      justify-content: center;
      &:hover {
        background: var(--menu-item-h-bg-color);
      }
    }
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
    row-gap: var(--ui-space-13, 13px);
    margin: var(--ui-space-17, 17px) calc(-1 * var(--ui-space-6, 6px)) var(--ui-space-16, 16px);
    .menu-entry {
      flex-direction: column;
      justify-content: flex-start;
      height: auto;
      gap: var(--ui-space-6, 6px);
      white-space: normal;
      &:hover .menu-entry__icon {
        box-shadow: 0 0 0 1px currentColor;
      }
    }
  }
  .menu-entry__icon {
    display: grid;
    place-items: center;
    position: relative;
    width: var(--ui-layout-35, 35px);
    height: var(--ui-layout-35, 35px);
    border-radius: 12px;
    color: var(--person-center-menu-icon-fg);
    background: color-mix(in srgb, var(--person-center-menu-icon-bg) 65%, var(--surface-panel-bg));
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
      &:hover {
        background: var(--menu-soft);
      }
    }
    .logout {
      color: color-mix(in srgb, var(--danger-color) 80%, var(--desc-color));
    }
  }
  .menu-footer.guest::after {
    display: none;
  }
</style>
