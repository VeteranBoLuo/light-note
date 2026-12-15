<template>
  <div
    class="settings-page auto-scrollbar"
    :class="{
      'is-mobile': bookmark.isMobile,
      'is-tablet': !bookmark.isMobile && !bookmark.isDesktop,
    }"
    ref="pageRef"
    v-auto-scrollbar
  >
    <div
      class="settings-container"
      :class="{
        'is-desktop': !bookmark.isMobile,
        'is-full-desktop': bookmark.isDesktop,
      }"
    >
      <!-- 移动端子页顶栏:只有「返回 + 当前分类」。不重复「设置 / 外观、语言…」那段大标题,
           手机上纵向空间宝贵,标题已由这一行承担。 -->
      <header v-if="isMobileSubPage" class="settings-subhead">
        <BButton class="settings-subhead-back" :aria-label="t('common.back')" @click="goBack">
          <svg-icon :src="icon.arrow_left" size="18" />
        </BButton>
        <h1 class="settings-subhead-title">{{ currentSectionTitle }}</h1>
      </header>
      <SettingsDirectory
        v-if="!isMobileSubPage"
        :mobile="bookmark.isMobile"
        :sections="bookmark.isMobile ? mobileIndexRows : desktopNavigationRows"
        :active="bookmark.isMobile ? undefined : desktopSection"
        :entries="searchEntries"
        @select="selectSetting"
        @back="goBack"
      />

      <header
        v-if="!bookmark.isMobile"
        class="settings-category-heading"
        :class="{ 'has-connection-switch': showConnectionSwitch, 'is-raised': bodyScrolled }"
      >
        <div class="settings-category-copy">
          <h1>{{ activeCategory?.title }}</h1>
          <BTabs
            v-if="showConnectionSwitch"
            class="settings-connection-switch"
            variant="solid"
            :aria-label="t('settings.connectionsTitle')"
            :active-tab="currentConnectionPage"
            :options="connectionPages"
            @change="openConnectionPage"
          />
          <p v-else>{{ categoryDescription }}</p>
        </div>
      </header>
      <div
        v-if="!showMobileIndex"
        ref="bodyRef"
        class="settings-body auto-scrollbar"
        v-auto-scrollbar
        @scroll.passive="onBodyScroll"
        :class="{ 'is-mobile-sub': isMobileSubPage, 'is-privacy': sectionVisible('privacy') }"
      >
        <!-- 外观 -->
        <SettingsAppearanceSection v-if="sectionVisible('appearance')" />

        <!-- 通用 -->
        <SettingsGeneralSection v-if="sectionVisible('general')" />

        <!-- 通知 -->
        <SettingsNotificationSection v-if="sectionVisible('notification')" />

        <!-- 账号与安全(登录用户可见) -->
        <BCard as="section" v-if="!isGuestUser() && sectionVisible('account')" class="settings-card" id="set-account">
          <div class="fields">
            <AccountSecurity @export-data="openDataExport" />
          </div>
        </BCard>

        <template v-if="sectionVisible('agent')">
          <KeepAlive :key="settingsEnv.isGuest ? 'guest' : user.id">
            <SettingsAgentIntegration
              v-if="!browserCaptureOpen"
              :is-guest="settingsEnv.isGuest"
              :is-root="!settingsEnv.isGuest && user.role === 'root'"
            />
          </KeepAlive>
          <SettingsBrowserCapture v-if="browserCaptureOpen" />
        </template>

        <!-- 数据与备份：一键备份与状态，加三条承诺 -->
        <template v-if="sectionVisible('export')">
          <BCard as="section" class="settings-card" id="set-export">
            <div class="data-export-entry">
              <DataExportControl
                ref="dataExportControl"
                :owner="user.adminContext || user.role === 'visitor' ? '' : String(user.id || '')"
                :stacked="bookmark.isMobile"
              />
            </div>
          </BCard>
          <BCard as="section" class="settings-card" id="set-export-promise">
            <div class="data-export-entry">
              <DataBackupPromise :stacked="bookmark.isMobile" @open-legal="openLegalDocument" />
            </div>
          </BCard>
        </template>

        <!-- 隐私与协议 -->
        <BCard as="section" v-if="sectionVisible('privacy')" class="settings-card" id="set-privacy">
          <div class="settings-banner privacy-banner">
            <div
              ><h2>{{ t('dataExport.promise.ownTitle') }}</h2>
              <p>{{ t('dataExport.promise.ownBody') }}</p>
              <BButton v-if="!settingsEnv.isGuest" type="text" @click="selectSetting({ section: 'export' })">
                {{ t('dataExport.navigation') }} <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
              </BButton>
            </div>
            <span class="settings-emblem" aria-hidden="true"><SvgIcon :src="icon.settings.privacy" size="48" /></span>
          </div>
          <div class="fields">
            <div id="set-policy" class="field legal-document-field">
              <span class="settings-symbol"><SvgIcon :src="icon.settings.privacy" size="20" aria-hidden="true" /></span>
              <div class="field-head">
                <span class="field-label">{{ t('settings.privacyPolicy') }}</span>
                <span class="field-desc">{{ t('settings.privacyPolicyDesc') }}</span>
              </div>
              <BButton class="legal-document-link" @click="openLegalDocument('privacy-policy.html')">
                <span>{{ t('settings.viewDocument') }}</span>
                <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
              </BButton>
            </div>
            <div id="set-agreement" class="field legal-document-field">
              <span class="settings-symbol"><SvgIcon :src="icon.resource.file" size="20" aria-hidden="true" /></span>
              <div class="field-head">
                <span class="field-label">{{ t('settings.userAgreement') }}</span>
                <span class="field-desc">{{ t('settings.userAgreementDesc') }}</span>
              </div>
              <BButton class="legal-document-link" @click="openLegalDocument('user-agreement.html')">
                <span>{{ t('settings.viewDocument') }}</span>
                <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
              </BButton>
            </div>
            <!-- App 备案号:工信部要求 App 内显著展示,仅 APK 内显示(浏览器端页脚已有网站 ICP 备案号,两者不同不可混用) -->
            <div v-if="isAndroidApp" class="field legal-document-field">
              <div class="field-head">
                <span class="field-label">{{ t('settings.appFiling') }}</span>
                <span class="field-desc">{{ t('settings.appFilingDesc') }}</span>
              </div>
              <a class="app-filing-link" :href="MIIT_QUERY_URL" target="_blank" rel="noopener noreferrer">
                <span>{{ APP_FILING_NUMBER }}</span>
                <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
              </a>
            </div>
          </div>
        </BCard>

        <!-- 低频开发者资源放在设置页脚，不占普通用户的产品导航。 -->
        <div v-if="!bookmark.isMobile && sectionVisible('privacy')" class="settings-foot">
          <BButton
            class="settings-developer-link"
            :aria-label="t('settings.developerToolboxDesc')"
            @click="openDeveloperToolbox"
          >
            <SvgIcon :src="icon.toolkit" size="13" aria-hidden="true" />
            <span>{{ t('settings.developerToolbox') }}</span>
            <SvgIcon :src="icon.arrow_right" size="12" aria-hidden="true" />
          </BButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { createPageReturn } from '@/utils/pageReturn';
  import SettingsAppearanceSection from './components/SettingsAppearanceSection.vue';
  import SettingsGeneralSection from './components/SettingsGeneralSection.vue';
  import SettingsNotificationSection from './components/SettingsNotificationSection.vue';
  import { browserCaptureSettingsRoute } from '@/router/settingsNavigation';
  import SettingsBrowserCapture from './components/SettingsBrowserCapture.vue';
  import { useBrowserPush } from '@/composables/useBrowserPush';
  import { computed, ref, nextTick, watch } from 'vue';
  import { useSettingsFieldFocus } from './useSettingsFieldFocus';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router';
  import { bookmarkStore, useUserStore } from '@/store';
  import { isGuestUser } from '@/utils/savePreference';
  import { useGrowth } from '@/composables/useGrowth';
  import { canOpenManor } from '@/utils/manorAccess';
  import { recordOperation } from '@/api/commonApi.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { OPERATION_LOG_MAP } from '@/config/logMap.ts';
  import DataExportControl from '@/components/settings/DataExportControl.vue';
  import DataBackupPromise from '@/components/settings/DataBackupPromise.vue';
  import AccountSecurity from '@/components/settings/AccountSecurity.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import {
    isLightNoteAndroidApp,
    postAndroidOpenLegalDocument,
    type AndroidLegalDocument,
  } from '@/utils/androidBridge.ts';
  import { getMobileHomePreference } from '@/utils/preferences.ts';
  import { APP_FILING_NUMBER, MIIT_QUERY_URL } from '@/config/androidRelease.ts';
  import SettingsDirectory, { type SettingsIndexRow } from './SettingsDirectory.vue';
  import { settingsEntries, type SettingsTarget } from './settingsSearch';
  import { useBrowserPushDesktop } from '@/utils/browserPushPlatform';
  import SettingsAgentIntegration from './agentIntegration/SettingsAgentIntegration.vue';
  import {
    countEnabledNotifications,
    parseSettingsSection,
    visibleSettingsSections,
    type SettingsEnv,
    type SettingsIndexSectionId,
  } from './settingsRegistry';

  const { t } = useI18n();
  const router = useRouter();
  const route = useRoute();
  const bookmark = bookmarkStore();
  const returnFromSettings = createPageReturn(router, () => (bookmark.isMobile ? '/personCenter' : '/home'));
  const user = useUserStore();
  const { growth: manorGrowth, load: loadManorGrowth } = useGrowth();
  watch(
    () => [user.id, user.role, user.adminContext?.id],
    () => {
      if (!isGuestUser() && !user.adminContext) void loadManorGrowth(true);
    },
    { immediate: true },
  );
  const dataExportControl = ref<InstanceType<typeof DataExportControl> | null>(null);
  async function openDataExport() {
    await router.push({ query: { ...route.query, section: 'export', focus: undefined, panel: undefined } });
    await nextTick();
    await dataExportControl.value?.open();
  }
  const isAndroidApp = isLightNoteAndroidApp();

  const pageRef = ref<HTMLElement | null>(null);
  const bodyRef = ref<HTMLElement | null>(null);
  const bodyScrolled = ref(false);
  function onBodyScroll() {
    bodyScrolled.value = (bodyRef.value?.scrollTop ?? 0) > 0;
  }
  function resetDesktopScroll() {
    if (bodyRef.value) bodyRef.value.scrollTop = 0;
    bodyScrolled.value = false;
  }
  /*
   * 桌面左侧目录和移动端「目录 + 子页」共用 route.query.section。
   *
   * 唯一状态来源是 route.query.section —— 不另存 expandedSection 之类的组件状态,
   * 否则会出现「URL 指向通知、组件却展开 AI」。这么定下来后刷新、深链接、
   * 浏览器/Android 系统返回全都免费拿到,不必自己维护一套历史。
   *
   *   无 section        → 分组目录(SettingsDirectory)
   *   有合法 section    → 只渲染对应那一个区块
   *
   * 桌面无 section 时默认外观；移动无 section 时仍显示紧凑目录。
   */
  const settingsEnv = computed<SettingsEnv>(() => ({ isGuest: isGuestUser() }));
  const pushDesktop = useBrowserPushDesktop();
  const searchEntries = computed(() =>
    settingsEntries({
      guest: settingsEnv.value.isGuest,
      mobile: bookmark.isMobile,
      desktop: bookmark.isDesktop,
      admin: Boolean(user.adminContext),
      root: user.role === 'root',
      manor: !settingsEnv.value.isGuest && canOpenManor(manorGrowth.value, user.adminContext),
      push: pushDesktop.value && !bookmark.isMobileDevice,
      android: isAndroidApp,
    }),
  );
  const focusRequest = ref(0);
  useSettingsFieldFocus(
    pageRef,
    () => {
      const { section, focus } = route.query;
      if (!focus) return null;
      if (section === 'export' && (focus === 'includes' || focus === 'backup') && !dataExportControl.value?.ready)
        return null;
      return searchEntries.value.find((entry) => entry.section === section && entry.focus === focus)?.selector ?? null;
    },
    focusRequest,
  );
  const parsedSection = computed(() => parseSettingsSection(route.query.section, settingsEnv.value));
  const desktopSection = computed<SettingsIndexSectionId>(
    () => parsedSection.value || visibleSettingsSections(settingsEnv.value)[0]?.id || 'appearance',
  );
  const browserCaptureOpen = computed(
    () => desktopSection.value === 'agent' && !bookmark.isMobile && route.query.panel === 'browser',
  );
  const showConnectionSwitch = computed(() => desktopSection.value === 'agent');
  const connectionPages = computed(() => [
    { key: 'agent', label: t('agentIntegration.title') },
    { key: 'browser', label: t('settings.browserCaptureTitle') },
  ]);
  const currentConnectionPage = computed(() => (browserCaptureOpen.value ? 'browser' : 'agent'));

  function openConnectionPage(page: string) {
    const target =
      page === 'browser' ? browserCaptureSettingsRoute(route.query) : { query: { ...route.query, panel: undefined } };
    void router.replace(target);
  }

  const mobileSection = computed(() => (bookmark.isMobile ? parsedSection.value : null));
  const isMobileSubPage = computed(() => mobileSection.value !== null);
  const showMobileIndex = computed(() => bookmark.isMobile && mobileSection.value === null);

  function sectionIcon(iconKey: string) {
    if (iconKey === 'export') return icon.toolbox.download;
    return (icon.settings as Record<string, string>)[iconKey] || icon.nullImg;
  }

  const desktopNavigationRows = computed(() =>
    visibleSettingsSections(settingsEnv.value).map((meta) => ({
      ...meta,
      icon: sectionIcon(meta.iconKey),
      title: t(meta.titleKey),
    })),
  );

  const activeCategory = computed(() => desktopNavigationRows.value.find((row) => row.id === desktopSection.value));
  const categoryDescription = computed(() => {
    const keys = {
      appearance: bookmark.isDesktop ? 'settingsRefine.settingsAppearance' : 'settings.appearanceDescMobile',
      general: 'settingsRefine.settingsGeneral',
      notification: 'settingsRefine.settingsNotify',
      account: 'settings.accountSecurityDesc',
      agent: browserCaptureOpen.value ? 'settings.browserCaptureDesc' : 'agentIntegration.description',
      export: 'dataExport.description',
      privacy: 'settings.privacyDesc',
    };
    return t(keys[desktopSection.value]);
  });
  /** 两端都只渲染当前分类，桌面右侧不再是超长设置页。 */
  function sectionVisible(id: SettingsIndexSectionId) {
    return bookmark.isMobile ? mobileSection.value === id : desktopSection.value === id;
  }

  function selectSetting({ section, panel, focus }: SettingsTarget) {
    if (focus && route.query.focus === focus && route.query.section === section) focusRequest.value++;
    if (!bookmark.isMobile && !focus && section === desktopSection.value) resetDesktopScroll();
    const query: LocationQueryRaw = { ...route.query, section, panel, focus };
    if (showMobileIndex.value) {
      indexScrollTop.value = pageRef.value?.scrollTop ?? 0;
      enteredFromIndex = true;
      void router.push({ path: '/settings', query });
    } else {
      void router.replace({ path: '/settings', query });
    }
  }

  // 切换桌面分类时将右侧内容回到顶部；选中态始终来自 URL。
  watch(
    [desktopSection, () => route.query.panel, () => bookmark.isMobile],
    () => {
      if (!bookmark.isMobile) resetDesktopScroll();
    },
    { flush: 'post' },
  );

  /*
   * 目录滚动位置恢复。存在组件内 —— 目录与子页只差 query(?section=),
   * 同一路由 + 固定的 router-view key 会复用同一实例,不会被销毁(全站并没有 keep-alive);
   * 不写 localStorage —— 刷新 App 后从顶部开始是合理的,没必要跨会话记住。
   */
  const indexScrollTop = ref(0);
  /** 是否由目录页 push 进来:决定返回用 back() 还是 replace()(深链接进来没有目录可回) */
  let enteredFromIndex = false;

  function backToIndex() {
    // 走 back() 才能让浏览器/Android 的前进后退保持一致;深链接进来时历史里没有目录页,只能 replace
    if (enteredFromIndex) router.back();
    else
      router.replace({
        path: '/settings',
        query: { ...route.query, section: undefined, focus: undefined, panel: undefined },
      });
  }

  // 子页 ↔ 目录切换时的滚动:进子页从顶部开始,回目录恢复到刚才浏览的位置。
  watch(mobileSection, (current, previous) => {
    if (current) {
      nextTick(() => {
        if (pageRef.value) pageRef.value.scrollTop = 0;
      });
      return;
    }
    if (previous) {
      enteredFromIndex = false;
      const top = indexScrollTop.value;
      nextTick(() => {
        if (pageRef.value) pageRef.value.scrollTop = top;
      });
    }
  });
  /*
   * 目录摘要:一行说清当前状态，让人不进子页也知道现在是什么设置。
   * 必须取真实偏好、不能写死 —— 摘要一旦和实际不符，目录就从「帮你定位」变成「骗你一次」。
   */
  const appearanceSummary = computed(() => {
    const theme = themeOpts.value.find((o) => o.v === (user.preferences.theme || 'system'))?.label;
    const lang = langOpts.find((o) => o.v === (user.preferences.lang || 'zh-CN'))?.label;
    return [theme, lang].filter(Boolean).join(' · ');
  });

  // 项数由 settingsRegistry 的清单算出(总数不写死)，免打扰单独作为后缀,原因见该模块注释
  const browserPush = useBrowserPush();
  const notificationSummary = computed(() => {
    const prefs = user.preferences as Record<string, unknown>;
    const base = t(
      'settings.notificationSummary',
      countEnabledNotifications(
        { ...prefs, notificationsBrowser: browserPush.enabled.value },
        {
          browserPush: !bookmark.isMobileDevice,
          guest: isGuestUser(),
          manor: !isGuestUser() && canOpenManor(manorGrowth.value, user.adminContext),
        },
      ),
    );
    return !bookmark.isMobileDevice && prefs.notificationsDnd === true
      ? `${base} · ${t('settings.notificationSummaryDnd')}`
      : base;
  });

  /*
   * 移动端目录行。标题用 mobileIndex.* 那套更完整的名字(目录一行只放一个分类、有横向空间),
   * 桌面锚点继续用短标题。summary 全部来自上面的实时 computed。
   */
  const mobileIndexRows = computed<SettingsIndexRow[]>(() => {
    const summaries: Record<SettingsIndexSectionId, string> = {
      appearance: appearanceSummary.value,
      general: t('settings.mobileIndex.generalSummary'),
      notification: notificationSummary.value,
      account: t('settings.accountSecurityDesc'),
      agent: t('agentIntegration.description'),
      export: t('dataExport.description'),
      privacy: t('settings.mobileIndex.privacySummary'),
    };
    return visibleSettingsSections(settingsEnv.value).map((meta) => ({
      id: meta.id,
      group: meta.group,

      icon: sectionIcon(meta.iconKey),
      title: t(meta.mobileTitleKey),
      summary: summaries[meta.id],
    }));
  });

  /** 子页顶栏标题:与目录行同源，避免两处各写一份而说法不一致 */
  const currentSectionTitle = computed(() => {
    const current = mobileSection.value;
    if (!current) return t('settings.title');
    return mobileIndexRows.value.find((row) => row.id === current)?.title ?? t('settings.title');
  });
  function openLegalDocument(fileName: AndroidLegalDocument) {
    if (isAndroidApp && postAndroidOpenLegalDocument(fileName)) return;
    window.open(`/legal/${fileName}`, '_blank', 'noopener,noreferrer');
  }

  function openDeveloperToolbox() {
    window.open('https://boluo66.top/toolkit/', '_blank', 'noopener,noreferrer');
    recordOperation(OPERATION_LOG_MAP.navigation.toolkit);
  }

  // 选项 label 必须用 computed:语言即时切换(不再整页刷新)后,顶层一次性求值的 t() 不会更新
  const themeOpts = computed(() => [
    { v: 'system', label: t('navigation.followSystem') },
    { v: 'day', label: t('navigation.light') },
    { v: 'night', label: t('navigation.dark') },
  ]);
  const langOpts = [
    { v: 'zh-CN', label: '中文' },
    { v: 'en-US', label: 'English' },
  ];
  function goBack() {
    // 移动端子页的返回终点是设置目录，不是个人中心
    if (isMobileSubPage.value) {
      backToIndex();
      return;
    }
    returnFromSettings();
  }
  useMobileTopBar(['settings'], { ownTopBar: true, onBack: goBack });
</script>

<style lang="less">
  .settings-page {
    --settings-rail: color-mix(in srgb, var(--surface-panel-bg) 72%, var(--card-background));
    --settings-banner: linear-gradient(110deg, var(--workspace-purple-selected), var(--settings-rail));
    --section-gap: clamp(var(--ui-space-16, 16px), 1.45vw, var(--ui-space-25, 25px));
    height: 100%;
    box-sizing: border-box;
    overflow: hidden;
    scrollbar-gutter: auto;
    --settings-inset: clamp(var(--ui-space-16, 16px), min(2vw, 2.5vh), var(--ui-space-36, 36px));
    padding: var(--settings-inset) clamp(var(--ui-space-20, 20px), 4vw, var(--ui-space-74, 74px));
    background: linear-gradient(var(--background-color), var(--surface-panel-bg) var(--ui-layout-220, 220px));
    color: var(--text-color);
    .settings-container {
      min-height: 100%;
      max-width: var(--ui-layout-1520, 1520px);
      margin: auto;
    }
    .settings-container.is-desktop {
      --settings-gutter: var(--ui-space-28, 28px);
      --settings-top: var(--ui-space-24, 24px);
      --settings-bottom: var(--ui-space-32, 32px);
      display: grid;
      height: 100%;
      grid-template-columns: var(--ui-layout-205, 205px) minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      overflow: hidden;
      background: var(--card-background);
      border-radius: 20px;
      box-shadow:
        0 7px 30px #2730610a,
        0 1px 5px #242b5105;
      .settings-desktop-sidebar {
        grid-row: 1/-1;
      }
      .settings-body {
        overflow-y: auto;
        min-height: 0;
        overscroll-behavior-y: none;
        padding: calc(var(--section-gap) / 2) var(--settings-gutter) var(--settings-bottom);
        > * {
          flex-shrink: 0;
        }
      }
      &.is-full-desktop {
        --settings-gutter: clamp(var(--ui-space-30, 30px), 3.5vw, var(--ui-space-60, 60px));
        --settings-top: clamp(var(--ui-space-28, 28px), 2.2vw, var(--ui-space-42, 42px));
        --settings-bottom: var(--ui-space-42, 42px);
        grid-template-columns: clamp(var(--ui-layout-235, 235px), 18.8vw, var(--ui-layout-286, 286px)) minmax(0, 1fr);
      }
    }
    &.is-tablet {
      padding-inline: var(--ui-space-16, 16px);
    }
    .settings-body,
    .settings-section-stack,
    .settings-lane {
      display: flex;
      flex-direction: column;
      gap: var(--section-gap);
      min-width: 0;
    }
    .settings-body {
      box-sizing: border-box;
    }
    .settings-columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, max(46%, var(--ui-layout-320, 320px))), 1fr));
      align-items: start;
      column-gap: clamp(var(--ui-space-30, 30px), 4.6vw, var(--ui-space-80, 80px));
    }
    .settings-lane > .settings-section-card + .settings-section-card,
    #set-appearance .settings-section-card + .settings-section-card,
    #set-export-promise {
      border-top: 1px solid var(--surface-divider-color);
      padding-top: var(--section-gap);
    }
    .settings-category-heading {
      padding: var(--settings-top) var(--settings-gutter) calc(var(--section-gap) / 2);
      &.is-raised {
        box-shadow: inset 0 -1px var(--surface-divider-color);
      }
    }
    .settings-category-copy {
      min-width: 0;
      h1 {
        font-size: var(--ui-font-25, 25px);
        margin: 0;
        font-weight: 650;
        letter-spacing: 0.02em;
        line-height: 1.4;
      }
      p {
        font-size: var(--ui-font-13, 13px);
        color: var(--desc-color);
        margin: var(--ui-space-4, 4px) 0 0;
        line-height: 1.6;
      }
    }
    .has-connection-switch .settings-category-copy {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      min-height: var(--ui-layout-44, 44px);
    }
    .settings-connection-switch.is-solid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      max-width: 100%;
      width: auto;
      padding: var(--ui-space-3, 3px);
      gap: var(--ui-space-2, 2px);
      border-radius: 10px;
      border: 0;
      background: var(--surface-panel-bg);
      > .tab {
        min-height: var(--ui-control-30, 30px);
        padding: var(--ui-space-4, 4px) var(--ui-space-13, 13px);
        border-radius: 8px;
        line-height: 1.4;
        color: var(--desc-color);
        border: 1px solid transparent;
        background: transparent;
        white-space: normal;
        font-size: var(--ui-font-13, 13px);
        &:hover {
          color: var(--workspace-purple-text);
        }
        &.is-active {
          color: var(--workspace-purple-text);
          background: var(--card-background);
          box-shadow: 0 1px 4px #21255419;
          border-color: var(--surface-divider-color);
        }
        &:focus-visible {
          outline-color: var(--focus-ring-color);
        }
      }
    }
    .settings-card {
      padding: 0;
      border: 0;
      background: transparent;
      min-width: 0;
      box-shadow: none;
      border-radius: 0;
    }
    .card-title {
      font-size: var(--ui-font-16, 16px);
      font-weight: 600;
      margin: 0 0 var(--ui-space-12, 12px);
    }
    .field {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-16, 16px);
      padding: var(--ui-space-16, 16px) 0;
      min-height: var(--ui-layout-68, 68px);
      box-sizing: border-box;
    }
    .field + .field {
      border-top: 1px solid var(--surface-divider-color);
    }
    .field-head {
      display: grid;
      gap: var(--ui-space-4, 4px);
      min-width: 0;
      flex: 1;
    }
    .field-label {
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
    }
    .field-desc,
    .settings-banner p {
      font-size: var(--ui-font-13, 13px);
      color: var(--desc-color);
      line-height: 1.65;
      overflow-wrap: anywhere;
    }
    .settings-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-16, 16px);
      padding: var(--ui-space-22, 22px) var(--ui-space-24, 24px);
      background: var(--settings-banner);
      border-radius: 16px;
      h2 {
        font-size: var(--ui-font-18, 18px);
        margin: 0;
      }
      p {
        margin: var(--ui-space-6, 6px) 0;
      }
    }
    .settings-emblem {
      display: grid;
      place-items: center;
      flex: none;
      box-sizing: content-box;
      padding: var(--ui-space-24, 24px);
      background: radial-gradient(circle, var(--card-background), var(--workspace-purple-selected));
      border-radius: 50%;
      color: var(--primary-color);
    }
    .settings-symbol {
      display: grid;
      flex: none;
      place-items: center;
      width: var(--ui-layout-40, 40px);
      height: var(--ui-layout-40, 40px);
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
      border-radius: 12px;
    }
    .privacy-banner {
      margin-bottom: var(--ui-space-16, 16px);
    }
    .legal-document-link.b_btn,
    .settings-developer-link.b_btn {
      color: var(--workspace-purple-text);
      border: 0;
      background: transparent;
      white-space: normal;
      font-size: var(--ui-font-13, 13px);
      max-width: 40%;
      &:hover {
        background: var(--workspace-purple-selected);
      }
    }
    .app-filing-link {
      display: inline-flex;
      align-items: center;
      gap: var(--ui-space-4, 4px);
      text-decoration: none;
      color: var(--workspace-purple-text);
      font-size: var(--ui-font-13, 13px);
      &:hover {
        text-decoration: none;
      }
    }
    .settings-foot {
      padding-top: var(--ui-space-18, 18px);
      border-top: 1px solid var(--surface-divider-color);
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
      flex-wrap: wrap;
    }
    .shortcut-keys {
      display: flex;
      align-items: center;
      gap: var(--ui-space-5, 5px);
    }
    .shortcut-key {
      background: var(--surface-panel-bg);
      padding: var(--ui-space-3, 3px) var(--ui-space-7, 7px);
      font-size: var(--ui-font-12, 12px);
      border-radius: 6px;
    }
    .settings-subhead {
      display: grid;
      grid-template-columns: var(--ui-layout-44, 44px) minmax(0, 1fr) var(--ui-layout-44, 44px);
      align-items: center;
      position: sticky;
      top: 0;
      z-index: 10;
      background: var(--card-background);
      padding: var(--ui-space-8, 8px) 0;
    }
    .settings-subhead-title {
      text-align: center;
      font-size: var(--ui-font-18, 18px);
      margin: 0;
    }
    .settings-subhead-back.b_btn {
      width: var(--ui-layout-44, 44px);
      height: var(--ui-layout-44, 44px);
      border: 0;
      background: transparent;
    }
    &.is-mobile {
      overflow-y: auto;
      scrollbar-gutter: auto;
      padding: 0;
      background: var(--card-background);
      --agent-catalog-sticky-gap: var(--ui-space-8, 8px);
      --settings-connection-sticky-offset: calc(var(--ui-layout-44, 44px) + 2 * var(--ui-space-8, 8px));
      .settings-container {
        min-height: 100%;
        display: flex;
        flex-direction: column;
      }
      .settings-index {
        flex: 1;
      }
      .settings-body {
        padding: var(--ui-space-12, 12px) var(--ui-space-18, 18px) var(--ui-space-32, 32px);
      }
      .settings-columns {
        grid-template-columns: minmax(0, 1fr);
      }
      .settings-banner {
        padding: var(--ui-space-18, 18px);
      }
      .settings-emblem {
        display: none;
      }
      .settings-symbol {
        width: var(--ui-layout-32, 32px);
        height: var(--ui-layout-32, 32px);
      }
      .field {
        gap: var(--ui-space-10, 10px);
        flex-wrap: wrap;
      }
      .field-head {
        flex-basis: 48%;
      }
      .legal-document-field .field-head {
        flex-basis: var(--ui-layout-110, 110px);
      }
      .legal-document-link.b_btn {
        margin-left: auto;
        padding-inline: var(--ui-space-4, 4px);
      }
      .settings-card {
        width: 100%;
      }
    }
  }
  .settings-page .is-settings-focus {
    position: relative;
    isolation: isolate;
  }
  .settings-page .is-settings-focus::before {
    content: '';
    position: absolute;
    inset: 4px -10px;
    z-index: -1;
    pointer-events: none;
    border: 1px solid var(--workspace-purple-text);
    border-radius: 8px;
    background: var(--workspace-purple-selected);
    animation: settings-field-focus 2.4s ease-out;
  }
  @keyframes settings-field-focus {
    0%,
    83% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .settings-page .is-settings-focus::before {
      animation: none;
    }
  }
</style>
