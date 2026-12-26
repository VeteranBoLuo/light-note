<template>
  <CommonContainer :show-back="false" header-in-content embedded-mobile>
    <div class="person-center-layout" :class="{ 'person-center-layout--mobile': bookmark.isMobile }">
      <MobilePageHeader
        class="profile-header"
        :class="{ 'on-dark': cover?.dark && !scrolled, 'is-scrolled': scrolled }"
        :title="t('personCenter.title')"
        @back="goBack"
      >
        <div v-if="user.role !== 'visitor'" class="profile-bell"><NotificationBell /></div>
      </MobilePageHeader>
      <div
        ref="menuScrollElement"
        @scroll.passive="syncHeader"
        class="person-menu-scroll"
        :class="{ 'person-menu-scroll--mobile': bookmark.isMobile, 'no-scrollbar': bookmark.isMobile }"
      >
        <div class="profile-cover" :class="{ 'is-default': !cover, 'is-light': cover && !cover.dark }">
          <ProfileBackgroundArt
            v-if="cover"
            :background-id="identityProfile.backgroundId"
            :paused="appearanceOpen === true"
          />
          <ProfileCoverAction v-if="!isGuest" @change="openBackground" />
        </div>
        <section class="profile-card">
          <div class="profile-card__identity">
            <BButton
              class="profile-card__avatar"
              :class="{ 'profile-card__avatar--framed': equippedFrameId }"
              :aria-label="t('personCenter.viewAvatar')"
              @click="zoomImage"
            >
              <AvatarFramePreview
                v-if="equippedFrameId"
                :frame-id="equippedFrameId"
                :src="user.headPicture || icon.navigation.user"
                :size="dimension(48, 'icon')"
                :decorative="false"
              />
              <svg-icon v-else img-id="viewUserImg" size="68" :src="user.headPicture || icon.navigation.user" />
            </BButton>
            <div class="profile-card__copy">
              <div class="profile-card__name">
                <strong>{{ user.alias || t('personCenter.defaultNickname') }}</strong>
                <MembershipBadge
                  v-if="isLifetimeMember"
                  chip
                  interactive
                  @click="goToProfileModule('/membership')"
                />
              </div>
              <span v-if="user.email">{{ user.email }}</span>
            </div>
            <BButton class="profile-card__edit" @click="goToProfileModule('/myInfo')">
              <SvgIcon :src="icon.card_edit" size="15" aria-hidden="true" />
              {{ t('personCenter.editProfile') }}
            </BButton>
          </div>

          <ProfileSocialLinks
            v-if="showSocial"
            :counts="counts"
            @open="relationKind = $event"
            @profile="goToProfileModule(PERSON_CENTER_ENTRIES.communityProfile.path)"
          />

          <div class="profile-benefits" :class="{ 'is-member': isLifetimeMember }">
            <BButton
              class="profile-card__growth"
              @click="goGrowth"
              v-click-log="{ module: '个人中心', operation: '打开成长中心' }"
            >
              <span class="growth-title">
                <SvgIcon :src="icon.userCenter.menu.growth" size="19" aria-hidden="true" />
                <strong v-if="growthInfo">Lv.{{ growthInfo.level }} {{ growthInfo.name }}</strong>
                <strong v-else>{{ growthLoading ? t('common.loading') : t('personCenter.growthUnavailable') }}</strong>
                <span>{{ t('growth.entry') }}<SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" /></span>
              </span>
              <span v-if="growthInfo" class="growth-progress">
                <BProgress
                  size="small"
                  :percent="growthInfo.progress"
                  :aria-label="t('personCenter.growthProgress')"
                  trail-color="var(--surface-border-color)"
                />
                <span
                  >{{ growthInfo.exp
                  }}<template v-if="growthInfo.nextLevelExp"> / {{ growthInfo.nextLevelExp }}</template> EXP</span
                >
              </span>
            </BButton>
            <div class="profile-card__assets" :aria-label="t('personCenter.assetOverview')">
              <PointsBalanceSummary
                layout="inline"
                :points="growthInfo?.points"
                :loading="growthLoading"
                entry-source="移动个人中心"
                @open-details="goPointsDetails"
              />
              <AiQuotaSummary layout="inline" entry-source="移动个人中心" @open-details="goAiQuotaDetails" />
            </div>
          </div>
        </section>

        <section :aria-label="t('personCenter.quickAccess')">
          <div class="profile-quick-grid">
            <BButton
              v-for="entry in mobileQuickEntries"
              :key="entry.name"
              class="profile-quick-item"
              :class="`profile-quick-item--${entry.name}`"
              @click="goToProfileModule(entry.mobilePath || entry.path)"
            >
              <span class="profile-entry-icon"><SvgIcon :src="entry.icon" size="25" /></span>
              <span>{{ t(entry.labelKey) }}</span>
            </BButton>
          </div>
        </section>
        <section class="profile-section profile-resources">
          <div class="profile-resources__heading">
            <h2>{{ t('personCenter.myResources') }}</h2>
            <BButton v-if="!isGuest" type="text" size="small" trailing-chevron @click="router.push(inventoryRoute('overview'))">
              {{ t('growth.inventoryTitle') }}
            </BButton>
          </div>
          <div class="profile-card__stats" :aria-label="t('personCenter.resourceOverview')">
            <div class="profile-card__stat">
              <strong>{{ formatCompactNumber(user.bookmarkTotal) }}</strong>
              <span>{{ t('navigation.bookmark') }}</span>
            </div>
            <div class="profile-card__stat">
              <strong>{{ formatCompactNumber(user.noteTotal) }}</strong>
              <span>{{ t('navigation.note') }}</span>
            </div>
            <div class="profile-card__stat">
              <strong>{{ formatStorageSize(user.storageUsed) }}</strong>
              <span>{{ t('personCenter.storageUsed') }}</span>
            </div>
          </div>
        </section>
        <section class="profile-section">
          <h2>{{ t('personCenter.appAndAccount') }}</h2>
          <MobileListSurface>
            <!-- 主题与语言已统一收敛到设置页，移动端个人中心只保留设置入口。 -->
            <MobileListRow v-if="!isAndroidApp" class="installation-row" interactive @click="handlePwaEntry">
              <template #leading
                ><span class="profile-entry-icon"><SvgIcon :src="icon.pwa.install" size="20" /></span
              ></template>
              <template #title>{{ t('pwa.install') }}</template>
              <template #subtitle>{{ pwaEntryDescription }}</template>
              <template #trailing><SvgIcon class="profile-row-arrow" :src="icon.arrow_right" size="17" /></template>
            </MobileListRow>
            <!--
            App 内复用「安装 App」这一格:浏览器里是装 App、App 里是更新 App,同一位置的两种形态。
            不另开入口是刻意的 —— settingsRegistry 里已经写明安装类入口只保留这一处。
          -->
            <MobileListRow v-else class="installation-row" interactive @click="handleAppUpdateEntry">
              <template #leading
                ><span class="profile-entry-icon"><SvgIcon :src="icon.pwa.android" size="20" /></span
              ></template>
              <template #title>
                {{ t('appUpdate.entry')
                }}<span v-if="showUpdateBadge" class="profile-update-dot" aria-hidden="true"></span>
              </template>
              <template #subtitle>{{ appUpdateDescription }}</template>
              <template #trailing><SvgIcon class="profile-row-arrow" :src="icon.arrow_right" size="17" /></template>
            </MobileListRow>
            <MobileListRow interactive @click="goToProfileModule('/settings')">
              <template #leading
                ><span class="profile-entry-icon"><SvgIcon :src="icon.userCenter.menu.settings" size="20" /></span
              ></template>
              <template #title>{{ t('settings.title') }}</template>
              <template #trailing><SvgIcon class="profile-row-arrow" :src="icon.arrow_right" size="17" /></template>
            </MobileListRow>
          </MobileListSurface>
        </section>

        <section class="profile-section">
          <h2>{{ t('personCenter.communicationAndSupport') }}</h2>
          <MobileListSurface>
            <MobileListRow
              v-for="entry in mobileCommunicationEntries"
              :class="{ 'profile-cobuild': entry.name === 'coBuild' }"
              :key="entry.name"
              interactive
              @click="goToProfileModule(entry.path)"
            >
              <template #leading
                ><span class="profile-entry-icon"><SvgIcon :src="entry.icon" size="20" /></span
              ></template>
              <template #title>{{ t(entry.labelKey) }}</template>
              <template v-if="entry.descriptionKey" #subtitle>{{
                t(entry.name === 'coBuild' ? 'communityDirect.coBuildHint' : entry.descriptionKey)
              }}</template>
              <template #trailing><SvgIcon class="profile-row-arrow" :src="icon.arrow_right" size="17" /></template>
            </MobileListRow>
          </MobileListSurface>
        </section>

        <section class="profile-section">
          <h2>{{ t('personCenter.managementTools') }}</h2>
          <MobileListSurface>
            <MobileListRow
              v-for="entry in mobileManagementEntries"
              :key="entry.name"
              interactive
              @click="goToProfileModule(entry.mobilePath || entry.path)"
            >
              <template #leading
                ><span class="profile-entry-icon"><SvgIcon :src="entry.icon" size="20" /></span
              ></template>
              <template #title>{{ t(entry.labelKey) }}</template>
              <template #trailing><SvgIcon class="profile-row-arrow" :src="icon.arrow_right" size="17" /></template>
            </MobileListRow>
            <MobileListRow v-if="user.role === 'root'" interactive @click="goToProfileModule('/admin')">
              <template #leading
                ><span class="profile-entry-icon"><SvgIcon :src="icon.user_admin" size="20" /></span
              ></template>
              <template #title>{{ t('personCenter.admin') }}</template>
              <template #subtitle>{{ t('personCenter.logs_user_mg') }}</template>
              <template #trailing><SvgIcon class="profile-row-arrow" :src="icon.arrow_right" size="17" /></template>
            </MobileListRow>
            <MobileListRow v-if="user.role === 'root'" interactive @click="goToProfileModule('/serverManagement')">
              <template #leading
                ><span class="profile-entry-icon"><SvgIcon :src="icon.infrastructure.server" size="20" /></span
              ></template>
              <template #title>{{ t('personCenter.serverManagement') }}</template>
              <template #subtitle>{{ t('personCenter.serverManagementDescription') }}</template>
              <template #trailing><SvgIcon class="profile-row-arrow" :src="icon.arrow_right" size="17" /></template>
            </MobileListRow>
          </MobileListSurface>
        </section>

        <BButton
          class="profile-session-action"
          :class="{ 'profile-session-action--login': user.role === 'visitor' }"
          @click="handleExitLogin"
        >
          <SvgIcon :src="user.role === 'visitor' ? icon.navigation.user : icon.navigation.exit" size="19" />
          {{ user.role === 'visitor' ? t('personCenter.loginRegister') : t('personCenter.logout') }}
        </BButton>
      </div>
    </div>
    <ProfileAppearanceStudio
      v-if="appearanceOpen !== null && !isGuest"
      v-model:open="appearanceOpen"
      :profile="identityProfile"
      initial-tab="background"
      @navigate="(destination) => goToProfileModule(destination === 'growth' ? '/growth' : '/growth?section=' + destination)"
      @avatar-saved="loadGrowthTasks(true)"
    />
    <CommunityRelations v-if="relationKind" :kind="relationKind" :counts="counts" own @close="relationKind = null" />
    <ActionCardModal
      v-if="updateModalVisible"
      v-model:visible="updateModalVisible"
      :title="$t(appUpdate.updateAvailable.value ? 'appUpdate.modalTitle' : 'appUpdate.reinstallTitle')"
      :sections="updateSections"
      :note="$t('appUpdate.modalNote')"
    />
  </CommonContainer>
</template>

<script setup lang="ts">
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { useOwnRelations } from '@/composables/useOwnRelations';
  import ProfileSocialLinks from '@/components/personCenter/ProfileSocialLinks.vue';
  import NotificationBell from '@/components/notification/NotificationBell.vue';
  import ProfileBackgroundArt from '@/components/growth/ProfileBackgroundArt.vue';
  import ProfileCoverAction from '@/components/personCenter/ProfileCoverAction.vue';
  import { useProfileCoverStudio } from '@/composables/useOwnAppearanceProfile';
  import { useCampaignEntry } from '@/composables/useCampaignEntry';
  import { PERSON_CENTER_ENTRIES } from '@/config/personCenterEntries';
  import router from '@/router';
  import icon from '@/config/icon.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import PointsBalanceSummary from '@/components/growth/PointsBalanceSummary.vue';
  import AiQuotaSummary from '@/components/aiSkills/AiQuotaSummary.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import MobileListSurface from '@/components/mobile/MobileListSurface.vue';
  import MobileListRow from '@/components/mobile/MobileListRow.vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import { formatStorageSize } from '@/utils/common';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import { computed, defineAsyncComponent, onMounted, ref } from 'vue';
  import userApi from '@/api/userApi.ts';
  import CommonContainer from '@/components/base/BasicComponents/CommonContainer.vue';
  import { useI18n } from 'vue-i18n';
  import { recordOperation } from '@/api/commonApi';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import { MOBILE_TODAY_PATH } from '@/config/mobileNavigation';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { inventoryRoute } from '@/utils/inventoryNavigation';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useHistoryScrollMemory } from '@/composables/useHistoryScrollMemory';
  import { usePwaInstall } from '@/composables/usePwaInstall';
  import { useUiDensity } from '@/composables/useUiDensity';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { isLightNoteAndroidApp } from '@/utils/androidBridge';
  import { useAndroidAppUpdate } from '@/composables/useAndroidAppUpdate';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import {
    MOBILE_PERSON_CENTER_COMMUNICATION_ENTRIES,
    MOBILE_PERSON_CENTER_MANAGEMENT_ENTRIES,
    MOBILE_PERSON_CENTER_QUICK_ENTRIES,
    type PersonCenterEntry,
  } from '@/config/personCenterEntries';

  const ProfileAppearanceStudio = defineAsyncComponent(() => import('@/components/growth/ProfileAppearanceStudio.vue'));
  const CommunityRelations = defineAsyncComponent(() => import('@/components/community/CommunityRelations.vue'));
  const ActionCardModal = defineAsyncComponent(() => import('@/components/base/ActionCardModal.vue'));

  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const bookmark = bookmarkStore();
  // 点菜单进入模块再返回时回到刚才的位置；从头像重新进入仍从顶部开始。
  const menuScrollElement = ref<HTMLElement | null>(null);
  useHistoryScrollMemory('personCenter', menuScrollElement);

  const user = useUserStore();
  const mobileQuickEntries = computed<readonly PersonCenterEntry[]>(() =>
    !user.id || user.role === 'visitor'
      ? MOBILE_PERSON_CENTER_QUICK_ENTRIES.map((entry) =>
          entry.name === 'membership' ? PERSON_CENTER_ENTRIES.growth : entry,
        )
      : MOBILE_PERSON_CENTER_QUICK_ENTRIES,
  );
  const { entry: campaignEntry, path: campaignPath } = useCampaignEntry();
  const mobileManagementEntries = computed<readonly PersonCenterEntry[]>(() =>
    campaignEntry.value
      ? [{ ...PERSON_CENTER_ENTRIES.campaign, path: campaignPath.value }, ...MOBILE_PERSON_CENTER_MANAGEMENT_ENTRIES]
      : MOBILE_PERSON_CENTER_MANAGEMENT_ENTRIES,
  );
  const mobileCommunicationEntries: readonly PersonCenterEntry[] = MOBILE_PERSON_CENTER_COMMUNICATION_ENTRIES;
  const { counts, kind: relationKind, showSocial } = useOwnRelations();
  const scrolled = ref(false);
  function syncHeader() {
    scrolled.value = (menuScrollElement.value?.scrollTop || 0) > dimension(32, 'layout');
  }
  const { growth: growthInfo, loading: growthLoading, load: loadGrowth, loadGrowthTasks } = useGrowth();
  const { isGuest, cover, equippedFrameId, identityProfile, appearanceOpen, openBackground } =
    useProfileCoverStudio();
  const isLifetimeMember = computed(() => !isGuest.value && growthInfo.value?.memberActive);
  const isAndroidApp = isLightNoteAndroidApp();
  const appUpdate = useAndroidAppUpdate();
  const updateModalVisible = ref(false);
  const showUpdateBadge = computed(() => appUpdate.showBadge.value);
  /** 摘要直接把版本号说清楚，省得用户点进去才知道是不是白跑一趟 */
  const appUpdateDescription = computed(() =>
    appUpdate.updateAvailable.value
      ? t('appUpdate.newVersionShort', { version: appUpdate.latestVersion.value })
      : t('appUpdate.currentVersionShort', { version: appUpdate.installedVersion.value }),
  );
  const { canPrompt, detectedPlatform, isStandalone, startInstall } = usePwaInstall();
  // 安卓与鸿蒙手机装 App，去下载页；iPhone 和电脑窄窗口装的是网页版。
  const usesAndroidPackage = computed(() => ['android', 'harmony'].includes(detectedPlatform.value));
  const pwaEntryDescription = computed(() =>
    isStandalone.value
      ? t('pwa.installed')
      : usesAndroidPackage.value
        ? t('pwa.downloadApp')
        : canPrompt.value
          ? t('pwa.directAvailableShort')
          : t('pwa.addToHomeScreen'),
  );
  useMobileTopBar(['personCenter'], {
    title: () => t('personCenter.title'),
    onBack: goBack,
    ownTopBar: true,
  });

  function goBack() {
    returnToPreviousPage(router, MOBILE_TODAY_PATH);
  }
  onMounted(() => {
    loadGrowth();
  });

  function goToProfileModule(path: string) {
    router.push(path);
  }

  function goGrowth() {
    goToProfileModule('/growth');
  }

  function goAiQuotaDetails() {
    if (user.role === 'visitor') {
      handleExitLogin();
      return;
    }
    router.push(inventoryRoute('ai'));
  }

  function goPointsDetails() {
    if (user.role === 'visitor') {
      handleExitLogin();
      return;
    }
    router.push(inventoryRoute('points'));
  }

  function formatCompactNumber(value: number | string | null | undefined) {
    const amount = Number(value || 0);
    if (!Number.isFinite(amount)) return '0';
    if (amount >= 1000)
      return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(amount);
    return amount.toLocaleString();
  }

  function handlePwaEntry() {
    if (usesAndroidPackage.value) void router.push('/download/android');
    else void startInstall('person-center');
  }

  /**
   * 所有账号都可主动重新下载同版本官网包；Root 保留直接下载的快捷行为。
   */
  function handleAppUpdateEntry() {
    if (user.role === 'root') {
      if (appUpdate.startUpdate({ forceDownload: true })) {
        recordOperation({ module: '个人中心', operation: `重新下载官网 APK【${appUpdate.latestVersion.value}】` });
      } else {
        updateModalVisible.value = true;
      }
      return;
    }
    updateModalVisible.value = true;
    recordOperation({ module: '个人中心', operation: `打开更新面板【${appUpdate.latestVersion.value}】` });
  }

  const updateSections = computed(() => [
    {
      key: 'update',
      title: '',
      actions: [
        {
          key: 'download',
          label: t(appUpdate.updateAvailable.value ? 'appUpdate.actionDownload' : 'appUpdate.reinstallTitle'),
          description: t('appUpdate.actionDownloadDesc'),
          onClick: () => {
            updateModalVisible.value = false;
            if (appUpdate.startUpdate({ forceDownload: true })) {
              recordOperation({
                module: '个人中心',
                operation: `下载官网 APK【${appUpdate.latestVersion.value}】`,
              });
            }
          },
        },
        {
          key: 'browser',
          label: t('appUpdate.actionBrowser'),
          description: t('appUpdate.actionBrowserDesc'),
          onClick: async () => {
            updateModalVisible.value = false;
            await appUpdate.copyDownloadPageUrl();
          },
        },
      ],
    },
  ]);

  function handleExitLogin() {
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

  function zoomImage() {
    bookmark.refreshViewer(user.headPicture || icon.navigation.user);
  }
</script>

<style lang="less" scoped>
  .person-center-layout {
    position: relative;
    background: var(--card-background);
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .person-menu-scroll {
    min-height: 0;
    padding: 0 0 calc(var(--ui-space-24, 24px) + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior-y: contain;
    flex: 1 1 auto;
  }

  :deep(.phone-container--embedded .phone-body) {
    overflow: hidden;
  }
  .profile-header {
    position: absolute;
    inset: 0 0 auto;
    z-index: 2;
    &.on-dark {
      color: white;
    }
    &.is-scrolled {
      background: var(--card-background);
      box-shadow: inset 0 -1px var(--surface-divider-color);
    }
    .profile-bell {
      border-radius: 50%;
      background: color-mix(in srgb, var(--card-background) 70%, transparent);
    }
    &.on-dark .profile-bell {
      background: rgba(20, 12, 25, 0.38);
    }
    :deep(.nt-bell) {
      color: inherit;
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
    }
  }
  .profile-cover {
    position: relative;
    height: clamp(var(--ui-layout-144, 144px), 39vw, var(--ui-layout-200, 200px));
    isolation: isolate;
    background-color: var(--card-background);
    .profile-background-art {
      z-index: -1;
      --sail-position: 100% center;
    }
    &::after {
      content: '';
      display: block;
      height: 100%;
      pointer-events: none;
      background: linear-gradient(180deg, rgba(20, 10, 25, 0.55), transparent 48%);
    }
    &.is-light::after {
      background:
        linear-gradient(90deg, var(--card-background), transparent 90%),
        linear-gradient(0deg, var(--card-background), transparent 52%);
    }
  }
  // 未装备时只展示基础底纹，避免把积分商店的装扮当作默认封面。
  .profile-cover.is-default {
    height: var(--ui-layout-120, 120px);
    overflow: hidden;
    background: linear-gradient(115deg, var(--surface-panel-bg), var(--workspace-purple-selected));
    &::before,
    &::after {
      content: '';
      position: absolute;
      pointer-events: none;
      top: 40%;
      right: -8%;
      width: 65%;
      height: 125%;
      border-radius: 24px;
      background: var(--card-background);
      opacity: 0.38;
      transform: rotate(-21deg);
    }
    &::after {
      top: 65%;
      right: 15%;
      transform: rotate(15deg);
    }
  }
  [data-theme='night'] .profile-cover.is-light::after {
    background:
      linear-gradient(0deg, var(--card-background), transparent 75%),
      color-mix(in srgb, var(--card-background) 67%, transparent);
  }
  .profile-card {
    position: relative;
    margin-top: calc(-1 * var(--ui-space-11, 11px));
    padding: 0 var(--ui-space-22, 22px);
    border-radius: 19px 19px 0 0;
    background: var(--card-background);
  }
  .profile-card__identity {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    min-height: var(--ui-layout-70, 70px);
    & + .profile-benefits {
      margin-top: var(--ui-space-14, 14px);
    }
  }
  .profile-card__avatar {
    margin-top: calc(-1 * var(--ui-space-40, 40px));
    width: var(--ui-layout-72, 72px);
    min-width: var(--ui-layout-72, 72px);
    height: var(--ui-layout-72, 72px);
    flex: 0 0 var(--ui-layout-72, 72px);
    padding: 0;
    overflow: visible;
    border: 0;
    border-radius: 50%;
    color: var(--workspace-purple-text);
    background: var(--card-background);
  }

  // 头像框组件会按 outerSize 输出真实外径；佩戴态必须让按钮按子元素自然占位，
  // 不能继续用头像直径 72px 裁布局，否则传说框会侵入昵称并被滚动容器削掉外饰。
  .profile-card__avatar.profile-card__avatar--framed {
    width: auto;
    min-width: 0;
    height: auto;
    flex: 0 0 auto;
    background: transparent;
  }

  .profile-card__avatar :deep(img),
  .profile-card__avatar :deep(.icon-base64),
  .profile-card__avatar :deep(.icon-fixed-base64) {
    border-radius: 50%;
    object-fit: cover;
  }

  .profile-card__copy {
    line-height: 1.25;
    min-width: 0;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
  }

  .profile-card__name {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    min-width: 0;
  }

  .profile-card__name > strong,
  .profile-card__copy > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .profile-card__name > strong {
    color: var(--text-color);
    font-size: var(--ui-font-20, 20px);
    line-height: 1.25;
  }

  .profile-card__copy > span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
  }

  .profile-card__edit {
    height: var(--ui-control-32, 32px);
    flex: none;
    gap: var(--ui-space-4, 4px);
    padding: 0 var(--ui-space-12, 12px);
    border-radius: 24px;
    color: var(--person-center-menu-icon-fg);
    background: var(--surface-panel-bg);
    font-size: var(--ui-font-12, 12px);
  }
  .profile-card__stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding-bottom: var(--ui-space-12, 12px);
  }
  .profile-benefits {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    border-radius: 17px;
    margin: 0 calc(-1 * var(--ui-space-4, 4px));
    background: var(--person-center-menu-growth-bg);
    &:not(.is-member) {
      background-image: linear-gradient(110deg, var(--person-center-menu-growth-bg), var(--surface-panel-bg));
    }
    &.is-member::before {
      content: '';
      position: absolute;
      inset: 0 0 var(--ui-space-28, 28px);
      z-index: -1;
      background:
        linear-gradient(90deg, var(--person-center-menu-growth-bg) 10%, transparent),
        linear-gradient(0deg, var(--person-center-menu-growth-bg), transparent 60%),
        url('@/assets/profile-backgrounds/member-card.webp') center 62% / cover;
      opacity: 0.38;
    }
  }
  [data-theme='night'] .profile-benefits.is-member::before {
    opacity: 0.2;
  }
  .profile-card__growth.b_btn {
    line-height: 1.35;
    display: block;
    width: 100%;
    height: auto;
    padding: var(--ui-space-15, 15px) var(--ui-space-17, 17px) var(--ui-space-12, 12px);
    text-align: left;
    background: transparent;
    color: var(--text-color);
  }
  .growth-title,
  .growth-title > span,
  .growth-progress {
    display: flex;
    align-items: center;
  }
  .growth-title {
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-15, 15px);
    > :first-child {
      color: var(--workspace-purple-text);
    }
    strong {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    > span {
      margin-left: auto;
      font-size: var(--ui-font-12, 12px);
      white-space: nowrap;
    }
  }
  .growth-progress {
    gap: var(--ui-space-11, 11px);
    margin-top: var(--ui-space-10, 10px);
    font-size: var(--ui-font-11, 11px);
    white-space: nowrap;
    color: var(--person-center-menu-icon-fg);
  }
  .growth-progress .b-progress {
    width: 43%;
  }
  .profile-card__assets {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 0 var(--ui-space-16, 16px);
    border-top: 1px solid var(--surface-border-color);
    position: relative;
    &::before {
      content: '';
      position: absolute;
      left: 47%;
      height: var(--ui-layout-18, 18px);
      top: 50%;
      transform: translateY(-50%);
      border-left: 1px solid var(--surface-border-color);
    }
  }
  .profile-card__stat {
    min-width: 0;
    min-height: var(--ui-layout-58, 58px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-3, 3px);
    padding: var(--ui-space-7, 7px) var(--ui-space-4, 4px);
    box-sizing: border-box;
  }

  .profile-card__stat + .profile-card__stat {
    position: relative;
    &::before {
      content: '';
      position: absolute;
      left: 0;
      height: var(--ui-layout-26, 26px);
      border-left: 1px solid var(--surface-divider-color);
    }
  }

  .profile-card__stat strong,
  .profile-card__stat span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .profile-card__stat strong {
    font-size: var(--ui-font-18, 18px);
    line-height: 1.25;
  }
  .profile-card__stat span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .profile-section {
    --mobile-row-min-height: var(--ui-layout-54, 54px);
    --mobile-row-padding-y: var(--ui-space-8, 8px);
    --mobile-row-padding-x: 0;
    padding: var(--ui-space-18, 18px) var(--ui-space-20, 20px) 0;
    border-top: var(--ui-space-8, 8px) solid var(--surface-panel-bg);
    h2 {
      margin: 0 0 var(--ui-space-5, 5px);
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 500;
    }
    .profile-resources__heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-8, 8px);
      .b_btn {
        min-height: var(--ui-control-36, 36px);
        padding-inline: 0;
        color: var(--workspace-purple-text);
      }
    }
    &.profile-resources h2 {
      margin: 0;
      font-size: var(--ui-font-16, 16px);
      color: var(--text-color);
      font-weight: 600;
    }
    :deep(.mobile-list-surface) {
      border: 0;
      border-radius: 0;
    }
    :deep(.mobile-list-row__leading) {
      width: var(--ui-layout-20, 20px);
    }
    .installation-row :deep(.mobile-list-row__body) {
      flex-flow: row wrap;
      align-items: center;
      justify-content: space-between;
    }
    :deep(.mobile-list-row__title) {
      font-weight: 500;
    }
  }
  .profile-quick-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    padding: var(--ui-space-16, 16px) var(--ui-space-8, 8px) var(--ui-space-14, 14px);
  }
  .profile-quick-item {
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-control-66, 66px);
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    padding: 0 var(--ui-space-2, 2px);
    color: var(--text-color);
    background: transparent;
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    white-space: normal;
    line-height: 1.3;
  }
  .profile-entry-icon {
    display: flex;
    color: var(--person-center-menu-icon-fg);
  }
  .profile-quick-item .profile-entry-icon {
    color: var(--workspace-purple-text);
  }
  .profile-quick-item--membership .profile-entry-icon {
    color: var(--person-center-menu-store-fg);
  }
  .profile-quick-item--organize .profile-entry-icon,
  .profile-cobuild .profile-entry-icon {
    color: var(--person-center-menu-community-fg);
  }
  .profile-row-arrow {
    color: var(--desc-color);
  }
  .profile-update-dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: var(--ui-space-6, 6px);
    border-radius: 50%;
    background: #dc2626;
    vertical-align: middle;
  }

  .profile-session-action {
    width: calc(100% - var(--ui-space-40, 40px));
    margin-inline: var(--ui-space-20, 20px);
    min-height: var(--ui-layout-46, 46px);
    margin-top: var(--ui-space-18, 18px);
    gap: var(--ui-space-8, 8px);
    border: 1px solid #fecaca;
    border-radius: 14px;
    color: #b91c1c;
    background: var(--card-background);
  }

  .profile-session-action--login {
    border-color: var(--workspace-purple-text);
    color: var(--workspace-purple-text);
  }

  @media (max-width: 360px) {
    .profile-card {
      padding-inline: var(--ui-space-20, 20px) var(--ui-space-16, 16px);
    }
    .profile-card__identity {
      gap: var(--ui-space-6, 6px);
    }
    .profile-card__edit {
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
      padding: 0;
      font-size: 0;
      gap: 0;
    }
    .profile-card__assets {
      margin-inline: var(--ui-space-9, 9px);
    }
  }
</style>
