<template>
  <div
    class="settings-page auto-scrollbar"
    :class="{ 'is-mobile': bookmark.isMobile, 'is-appearance': sectionVisible('appearance') }"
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
      <header v-else-if="bookmark.isMobile" class="settings-hero">
        <BButton class="settings-back" @click="goBack">
          <svg-icon :src="icon.arrow_left" size="16" />
          <span>{{ t('common.back') }}</span>
        </BButton>
        <h1 class="settings-title">{{ t('settings.title') }}</h1>
        <p class="settings-subtitle">{{ t('settings.subtitle') }}</p>
      </header>

      <SettingsMobileIndex v-if="showMobileIndex" :sections="mobileIndexRows" @select="openSection" />

      <aside v-if="!bookmark.isMobile" class="settings-desktop-sidebar">
        <BButton class="settings-back" @click="goBack">
          <SvgIcon :src="icon.arrow_left" size="16" aria-hidden="true" />
          <span>{{ t('common.back') }}</span>
        </BButton>
        <h1 class="settings-title">{{ t('settings.title') }}</h1>
        <nav class="settings-desktop-nav" :aria-label="t('settings.title')">
          <BButton
            v-for="section in desktopNavigationRows"
            :key="section.id"
            class="settings-desktop-nav__item"
            :class="{ active: desktopSection === section.id }"
            :aria-current="desktopSection === section.id ? 'page' : undefined"
            @click="openDesktopSection(section.id)"
          >
            <span class="settings-desktop-nav__icon" :class="`is-${section.tone}`" aria-hidden="true">
              <SvgIcon :src="section.icon" size="17" />
            </span>
            <span>{{ section.title }}</span>
            <SvgIcon class="settings-desktop-nav__arrow" :src="icon.arrow_right" size="13" aria-hidden="true" />
          </BButton>
        </nav>
        <p class="settings-sidebar-note">
          {{ t('settingsRefine.automatic') }}<br />{{ t('settingsRefine.deviceScope') }}
        </p>
      </aside>

      <div
        v-if="!showMobileIndex"
        class="settings-body"
        :class="{ 'is-mobile-sub': isMobileSubPage, 'is-privacy': sectionVisible('privacy') }"
      >
        <header
          v-if="!bookmark.isMobile"
          class="settings-category-heading"
          :class="{ 'has-connection-switch': showConnectionSwitch }"
        >
          <span class="card-icon" :class="'is-' + activeCategory?.tone">
            <SvgIcon :src="activeCategory?.icon" size="22" />
          </span>
          <div class="settings-category-copy">
            <h1 :class="{ 'settings-category-title--visually-hidden': showConnectionSwitch }">{{ categoryTitle }}</h1>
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
          <KeepAlive v-if="!settingsEnv.isGuest">
            <SettingsAgentIntegration
              v-if="!browserCaptureOpen"
              :key="user.id"
              :is-root="user.role === 'root'"
            />
          </KeepAlive>
          <SettingsBrowserCapture v-if="browserCaptureOpen" />
        </template>

        <!-- 数据与备份：一键备份与状态，加三条承诺 -->
        <template v-if="sectionVisible('export')">
          <BCard as="section" class="settings-card" id="set-export">
            <div class="card-head"
              ><h2 class="card-title">{{ t('dataExport.backupTitle') }}</h2></div
            >
            <div class="data-export-entry">
              <DataExportControl
                ref="dataExportControl"
                :owner="user.adminContext || user.role === 'visitor' ? '' : String(user.id || '')"
                :stacked="bookmark.isMobile"
              />
            </div>
          </BCard>
          <BCard as="section" class="settings-card" id="set-export-promise">
            <div class="card-head"
              ><h2 class="card-title">{{ t('dataExport.promiseTitle') }}</h2></div
            >
            <div class="data-export-entry">
              <DataBackupPromise :stacked="bookmark.isMobile" @open-legal="openLegalDocument" />
            </div>
          </BCard>
        </template>

        <!-- 隐私与协议 -->
        <BCard as="section" v-if="sectionVisible('privacy')" class="settings-card" id="set-privacy">
          <div class="card-head"
            ><h2 class="card-title">{{ t('settings.privacyTitle') }}</h2></div
          >
          <div class="fields">
            <div class="field legal-document-field">
              <div class="field-head">
                <span class="field-label">{{ t('settings.privacyPolicy') }}</span>
                <span class="field-desc">{{ t('settings.privacyPolicyDesc') }}</span>
              </div>
              <BButton class="legal-document-link" @click="openLegalDocument('privacy-policy.html')">
                <span>{{ t('settings.viewDocument') }}</span>
                <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
              </BButton>
            </div>
            <div class="field legal-document-field">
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
          <span>{{ t('settings.footHint') }}</span>
          <span aria-hidden="true">·</span>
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
  import { browserCaptureSettingsRoute, DAILY_BRIEF_SETTINGS_FOCUS } from '@/router/settingsNavigation';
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
  import SettingsMobileIndex, { type SettingsIndexRow } from './SettingsMobileIndex.vue';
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
  watch(() => [user.id, user.role, user.adminContext?.id], () => {
    if (!isGuestUser() && !user.adminContext) void loadManorGrowth(true);
  }, { immediate: true });
  const dataExportControl = ref<InstanceType<typeof DataExportControl> | null>(null);
  async function openDataExport() {
    await router.push({ query: { ...route.query, section: 'export' } });
    await nextTick();
    await dataExportControl.value?.open();
  }
  const isAndroidApp = isLightNoteAndroidApp();

  const pageRef = ref<HTMLElement | null>(null);
  // 深链接只接受白名单字段，不把 URL 内容当作选择器；功能直达也走这里定位主题、密度等设置项。
  const SETTINGS_FOCUS_TARGETS: Partial<Record<string, Record<string, string>>> = {
    general: {
      'todo-subitems': '#todo-subitems-preference',
      [DAILY_BRIEF_SETTINGS_FOCUS]: '#daily-brief-preference',
      install: '#set-install',
      shortcuts: '#set-install .shortcut-field',
    },
    appearance: { theme: '#set-theme', density: '#set-ui-density' },
  };
  useSettingsFieldFocus(
    pageRef,
    () => SETTINGS_FOCUS_TARGETS[String(route.query.section || '')]?.[String(route.query.focus || '')] || null,
  );
  /*
   * 桌面左侧目录和移动端「目录 + 子页」共用 route.query.section。
   *
   * 唯一状态来源是 route.query.section —— 不另存 expandedSection 之类的组件状态,
   * 否则会出现「URL 指向通知、组件却展开 AI」。这么定下来后刷新、深链接、
   * 浏览器/Android 系统返回全都免费拿到,不必自己维护一套历史。
   *
   *   无 section        → 紧凑目录(SettingsMobileIndex)
   *   有合法 section    → 只渲染对应那一个区块
   *
   * 桌面无 section 时默认外观；移动无 section 时仍显示紧凑目录。
   */
  const settingsEnv = computed<SettingsEnv>(() => ({ isGuest: isGuestUser(), browserCapture: !bookmark.isMobile }));
  const parsedSection = computed(() => parseSettingsSection(route.query.section, settingsEnv.value));
  const desktopSection = computed<SettingsIndexSectionId>(
    () => parsedSection.value || visibleSettingsSections(settingsEnv.value)[0]?.id || 'appearance',
  );
  const browserCaptureOpen = computed(() =>
    desktopSection.value === 'agent' &&
    settingsEnv.value.browserCapture &&
    (settingsEnv.value.isGuest || route.query.panel === 'browser'),
  );
  const showConnectionSwitch = computed(() => desktopSection.value === 'agent' && !settingsEnv.value.isGuest);
  const connectionPages = computed(() => [
    { key: 'agent', label: t('agentIntegration.title') },
    { key: 'browser', label: t('settings.browserCaptureTitle') },
  ]);
  const currentConnectionPage = computed(() => browserCaptureOpen.value ? 'browser' : 'agent');

  function openConnectionPage(page: string) {
    const target = page === 'browser'
      ? browserCaptureSettingsRoute(route.query)
      : { query: { ...route.query, panel: undefined } };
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
      title: t(meta.id === 'agent' && settingsEnv.value.isGuest ? 'settings.browserCaptureTitle' : meta.titleKey),
    })),
  );

  const activeCategory = computed(() => desktopNavigationRows.value.find((row) => row.id === desktopSection.value));
  const categoryTitle = computed(() =>
    desktopSection.value === 'agent'
      ? t(browserCaptureOpen.value ? 'settings.browserCaptureTitle' : 'agentIntegration.title')
      : activeCategory.value?.title,
  );
  const categoryDescription = computed(() => {
    const keys = {
      appearance: 'settings.appearanceDesc',
      general: 'settings.generalDesc',
      notification: 'settings.notificationDesc',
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

  function openDesktopSection(id: SettingsIndexSectionId) {
    if (desktopSection.value === id && route.query.section === id && !route.query.focus) return;
    const panel = id === 'agent' && settingsEnv.value.isGuest ? 'browser' : undefined;
    const query: LocationQueryRaw = { ...route.query, section: id, panel, focus: undefined };
    void router.replace({ path: '/settings', query });
  }

  // 切换桌面分类时将右侧内容回到顶部；选中态始终来自 URL。
  watch([desktopSection, browserCaptureOpen], () => {
    if (bookmark.isMobile) return;
    nextTick(() => {
      if (pageRef.value) pageRef.value.scrollTop = 0;
    });
  });

  /*
   * 目录滚动位置恢复。存在组件内 —— 目录与子页只差 query(?section=),
   * 同一路由 + 固定的 router-view key 会复用同一实例,不会被销毁(全站并没有 keep-alive);
   * 不写 localStorage —— 刷新 App 后从顶部开始是合理的,没必要跨会话记住。
   */
  const indexScrollTop = ref(0);
  /** 是否由目录页 push 进来:决定返回用 back() 还是 replace()(深链接进来没有目录可回) */
  let enteredFromIndex = false;

  function openSection(id: SettingsIndexSectionId) {
    indexScrollTop.value = pageRef.value?.scrollTop ?? 0;
    enteredFromIndex = true;
    void router.push({ path: '/settings', query: { ...route.query, section: id, panel: undefined, focus: undefined } });
  }

  function backToIndex() {
    // 走 back() 才能让浏览器/Android 的前进后退保持一致;深链接进来时历史里没有目录页,只能 replace
    if (enteredFromIndex) router.back();
    else router.replace({ path: '/settings' });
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
        { browserPush: !bookmark.isMobileDevice, guest: isGuestUser(), manor: !isGuestUser() && canOpenManor(manorGrowth.value, user.adminContext) },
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
      tone: meta.tone,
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
  .settings-page .data-export-entry { padding: var(--ui-space-18, 18px) 0; }
  .settings-page {
    --settings-connection-sticky-offset: var(--ui-layout-36, 36px);
    height: 100%;
    overflow-y: auto;
    scrollbar-gutter: stable;
    box-sizing: border-box;
    padding: var(--ui-space-20, 20px) var(--ui-space-32, 32px) var(--ui-space-48, 48px);
    background: var(--background-color);
    color: var(--text-color);
    .settings-container {
      max-width: var(--ui-layout-680, 680px);
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-18, 18px);
    }
    .settings-container.is-desktop {
      max-width: var(--ui-layout-1610, 1610px);
      display: grid;
      grid-template-columns: var(--ui-layout-210, 210px) minmax(0, 1fr);
      gap: var(--ui-space-22, 22px);
      align-items: start;
    }
    .settings-container.is-full-desktop {
      grid-template-columns: var(--ui-layout-244, 244px) minmax(0, 1fr);
      gap: var(--ui-space-26, 26px);
    }
    .settings-desktop-sidebar {
      position: sticky;
      top: 0;
      min-width: 0;
      min-height: var(--ui-layout-520, 520px);
      border: 1px solid var(--surface-border-color);
      border-radius: 14px;
      padding: var(--ui-space-18, 18px) var(--ui-space-14, 14px);
      background: var(--card-background);
    }
    .settings-title {
      font-size: var(--ui-font-24, 24px);
      margin: var(--ui-space-16, 16px) var(--ui-space-8, 8px);
    }
    .settings-back.b_btn {
      border-radius: 24px;
      color: var(--desc-color);
      background: transparent;
      margin-left: var(--ui-space-4, 4px);
    }
    .settings-desktop-nav {
      display: grid;
      gap: var(--ui-space-4, 4px);
    }
    .settings-desktop-nav__item.b_btn {
      width: 100%;
      min-height: var(--ui-layout-44, 44px);
      height: auto;
      padding: var(--ui-space-8, 8px) var(--ui-space-9, 9px);
      display: flex;
      justify-content: flex-start;
      gap: var(--ui-space-10, 10px);
      border: 1px solid transparent;
      border-radius: 10px;
      background: transparent;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
      white-space: normal;
      text-align: left;
    }
    .settings-desktop-nav__item.active.b_btn {
      color: var(--primary-color);
      border-color: var(--primary-color);
      background: var(--card-background);
      background: color-mix(in srgb, var(--primary-color) 10%, var(--card-background));
    }
    .settings-desktop-nav__item:hover {
      background: var(--card-background);
      background: color-mix(in srgb, var(--primary-color) 10%, var(--card-background));
    }
    .settings-desktop-nav__icon {
      width: var(--ui-layout-28, 28px);
      height: var(--ui-layout-28, 28px);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      border: 1px solid var(--primary-color);
      border-color: color-mix(in srgb, var(--primary-color) 25%, var(--surface-border-color));
      border-radius: 8px;
      color: var(--primary-color);
      background: var(--card-background);
      background: color-mix(in srgb, var(--primary-color) 10%, var(--card-background));
    }
    .settings-desktop-nav__icon.is-green,
    .card-icon.is-green {
      color: var(--resource-note-color);
      background: var(--card-background);
      background: color-mix(in srgb, var(--resource-note-color) 9%, var(--card-background));
      border-color: var(--resource-note-color);
      border-color: color-mix(in srgb, var(--resource-note-color) 30%, var(--surface-border-color));
    }
    .settings-desktop-nav__arrow {
      margin-left: auto;
      opacity: 0;
      flex-shrink: 0;
    }
    .active .settings-desktop-nav__arrow {
      opacity: 1;
    }
    .settings-sidebar-note {
      margin: var(--ui-space-24, 24px) var(--ui-space-8, 8px) var(--ui-space-4, 4px);
      font-size: var(--ui-font-11, 11px);
      line-height: 1.8;
      color: var(--desc-color);
    }
    .settings-body,
    .settings-section-stack {
      display: flex;
      flex-direction: column;
      gap: var(--ui-space-18, 18px);
      min-width: 0;
    }
    .settings-body {
      gap: var(--ui-space-14, 14px);
    }
    .settings-category-heading {
      position: sticky;
      top: 0;
      z-index: 10;
      flex-shrink: 0;
      background: var(--background-color);
      box-shadow: 0 -24px 0 var(--background-color);
      display: flex;
      gap: var(--ui-space-12, 12px);
      align-items: center;
      min-height: var(--ui-layout-62, 62px);
      margin-bottom: var(--ui-space-2, 2px);
    }
    .settings-category-heading h1 {
      font-size: var(--ui-font-22, 22px);
      margin: 0;
    }
    .settings-category-heading p {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      margin: var(--ui-space-5, 5px) 0 0;
      line-height: 1.6;
    }
    .settings-category-copy {
      flex: 1;
      min-width: 0;
    }
    .settings-category-heading.has-connection-switch {
      min-height: var(--settings-connection-sticky-offset);
    }
    .settings-category-title--visually-hidden {
      position: absolute;
      /* ui-density-fixed: 读屏标题的裁切区域固定为一个像素。 */
      width: 1px;
      /* ui-density-fixed: 读屏标题的裁切区域固定为一个像素。 */
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .settings-category-copy .settings-connection-switch.is-solid {
      box-sizing: border-box;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: stretch;
      gap: var(--ui-space-2, 2px);
      padding: var(--ui-space-2, 2px);
      border-radius: 10px;

      > .tab {
        min-width: 0;
        min-height: var(--ui-control-28, 28px);
        padding-inline: var(--ui-space-10, 10px);
        border: 1px solid transparent;
        border-radius: 7px;
        font-size: var(--ui-font-13, 13px);
        font-weight: 600;
        white-space: normal;
        text-align: center;
      }
      > .tab.is-active {
        color: var(--workspace-purple-text);
        border-color: var(--workspace-purple-text);
        background: var(--workspace-purple-selected);
      }
      > .tab:focus-visible {
        outline-color: var(--focus-ring-color);
        outline-offset: -2px;
      }
    }
    .settings-category-heading > .settings-save-status {
      margin-left: auto;
    }
    .card-icon {
      width: var(--ui-layout-36, 36px);
      height: var(--ui-layout-36, 36px);
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: var(--primary-color);
      background: var(--card-background);
      background: color-mix(in srgb, var(--primary-color) 10%, var(--card-background));
    }
    .settings-card {
      padding: var(--ui-space-18, 18px) var(--ui-space-22, 22px) var(--ui-space-4, 4px);
      border: 1px solid var(--surface-border-color);
      border-radius: 14px;
      background: var(--card-background);
      min-width: 0;
      box-shadow: none;
    }
    .card-head {
      display: flex;
      gap: var(--ui-space-10, 10px);
      align-items: center;
      padding-bottom: var(--ui-space-14, 14px);
      border-bottom: 1px solid var(--surface-divider-color, var(--border-color));
    }
    .card-head > .card-icon {
      display: none;
    }
    .card-title {
      font-size: var(--ui-font-16, 16px);
      margin: 0;
      font-weight: 600;
    }
    .card-sub {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      margin: var(--ui-space-5, 5px) 0 0;
      line-height: 1.7;
    }
    .fields {
      display: flex;
      flex-direction: column;
    }
    .field {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-24, 24px);
      padding: var(--ui-space-18, 18px) 0;
      min-height: var(--ui-layout-76, 76px);
      border-bottom: 1px solid var(--surface-divider-color, var(--border-color));
    }
    .settings-body.is-privacy {
      gap: var(--ui-space-14, 14px);
    }
    #set-export,
    #set-privacy {
      .card-head {
        padding-bottom: var(--ui-space-10, 10px);
      }
      .field {
        box-sizing: border-box;
        min-height: var(--ui-layout-64, 64px);
        padding: var(--ui-space-12, 12px) 0;
        gap: var(--ui-space-20, 20px);
      }
      .field-head {
        gap: var(--ui-space-4, 4px);
        max-width: var(--ui-layout-820, 820px);
      }
    }
    .field:last-child {
      border-bottom: 0;
    }
    .field-head {
      display: grid;
      gap: var(--ui-space-6, 6px);
      min-width: 0;
      flex: 1;
      max-width: var(--ui-layout-660, 660px);
    }
    .field-label {
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
    }
    .field-desc {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
      line-height: 1.7;
      overflow-wrap: anywhere;
    }
    .field-desc.is-error {
      color: var(--error-color);
    }
    #set-account {
      padding: 0;
      background: transparent;
      border: 0;
      box-shadow: none;
    }
    .shortcut-keys {
      display: flex;
      align-items: center;
      gap: var(--ui-space-7, 7px);
    }
    .shortcut-key {
      padding: var(--ui-space-7, 7px) var(--ui-space-12, 12px);
      border: 1px solid var(--surface-border-color);
      border-radius: 7px;
      background: var(--card-background);
      background: color-mix(in srgb, var(--primary-color) 10%, var(--card-background));
    }
    .legal-document-link.b_btn {
      color: var(--primary-color);
      border: 0;
      background: transparent;
    }
    .settings-foot {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ui-space-7, 7px);
      color: var(--desc-color);
      font-size: var(--ui-font-11, 11px);
      margin-top: var(--ui-space-8, 8px);
    }
    .settings-developer-link.b_btn {
      font-size: var(--ui-font-11, 11px);
      color: var(--desc-color);
      border: 0;
      background: transparent;
    }
    .settings-subhead {
      display: grid;
      grid-template-columns: var(--ui-layout-44, 44px) minmax(0, 1fr) var(--ui-layout-44, 44px);
      align-items: center;
      position: sticky;
      top: 0;
      flex-shrink: 0;
      z-index: 100;
      box-shadow: 0 -14px 0 var(--workspace-panel-bg-color);
      margin: -14px -14px 0;
      padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
      background: var(--workspace-panel-bg-color);
      border-bottom: 0;
    }
    .settings-hero {
      position: sticky;
      top: 0;
      z-index: 10;
      flex-shrink: 0;
      box-shadow: 0 -14px 0 var(--workspace-panel-bg-color);
      margin: -14px -14px 0;
      padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
      background: var(--workspace-panel-bg-color);
      border-bottom: 0;
    }
    .settings-subhead-title {
      font-size: var(--ui-font-18, 18px);
      text-align: center;
      margin: 0;
    }
    .settings-subhead-back.b_btn {
      width: var(--ui-layout-44, 44px);
      height: var(--ui-layout-44, 44px);
      border: 0;
      background: transparent;
    }
    .settings-subtitle {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
    }
    .settings-container:not(.is-desktop) {
      gap: var(--ui-space-14, 14px);
    }
    .is-mobile-sub {
      gap: var(--ui-space-14, 14px);
    }
    .is-mobile-sub .settings-section-stack {
      gap: var(--ui-space-14, 14px);
    }
    .is-mobile-sub .settings-card,
    .is-mobile-sub .settings-section-card {
      padding: var(--ui-space-16, 16px) var(--ui-space-16, 16px) var(--ui-space-3, 3px);
      border-radius: 12px;
    }
    .is-mobile-sub .settings-card--ai,
    .is-mobile-sub .settings-card--points,
    .is-mobile-sub #set-account {
      padding: 0;
    }
    .is-mobile-sub .settings-field-row.is-stacked {
      flex-direction: column;
      align-items: stretch;
    }
    .is-mobile-sub .settings-field-row.is-stacked .settings-field-row__control {
      max-width: 100%;
      width: 100%;
    }
    .is-mobile-sub .settings-field-row {
      gap: var(--ui-space-12, 12px);
      padding: var(--ui-space-14, 14px) 0;
    }
    .is-mobile-sub .field {
      padding: var(--ui-space-14, 14px) 0;
      gap: var(--ui-space-12, 12px);
      flex-wrap: wrap;
    }
    .is-mobile-sub .field-head {
      flex-basis: 65%;
    }
    .is-mobile-sub .b_btn {
      min-height: var(--ui-layout-44, 44px);
    }
  }
  // Only section headings inside settings receive this treatment; shared pages keep their own styles.
  .settings-page
    .settings-body
    :is(
      .settings-section-card__head,
      .card-head,
      .browser-push-settings__head,
      .community-notification-settings__head,
      .acc-sec .field-head--row
    ) {
    position: relative;
    box-sizing: border-box;
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px) var(--ui-space-8, 8px) var(--ui-space-20, 20px);
    margin-top: -8px;
    border-bottom: 1px solid var(--surface-divider-color, var(--border-color));
    border-radius: 8px 8px 0 0;
    background: var(--card-background);
    background: color-mix(in srgb, var(--primary-color) 4%, var(--card-background));

    &::before {
      content: '';
      position: absolute;
      left: 8px;
      top: 12px;
      width: 3px;
      height: 16px;
      border-radius: 2px;
      background: var(--primary-color);
    }
    h2,
    h3,
    .field-label,
    .community-notification-settings__head-copy > strong {
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
      line-height: var(--ui-layout-24, 24px);
    }
  }
  .settings-page .settings-body .community-notification-settings__head-icon {
    display: none;
  }
  .settings-page:not(.is-mobile) {
    overflow-y: scroll;
  }
  .settings-page.is-appearance:not(.is-mobile) {
    padding-bottom: var(--ui-space-16, 16px);
    .settings-field-row {
      min-height: var(--ui-layout-64, 64px);
      padding-top: var(--ui-space-11, 11px);
      padding-bottom: var(--ui-space-11, 11px);
    }
    .settings-body {
      gap: var(--ui-space-14, 14px);
    }
  }
  .settings-page.is-mobile {
    --settings-connection-sticky-offset: calc(var(--ui-layout-44, 44px) + 2 * var(--ui-space-8, 8px));
    padding: var(--ui-space-14, 14px) var(--ui-space-14, 14px) var(--ui-space-32, 32px);
    background: var(--workspace-panel-bg-color);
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
    0%, 83% { opacity: 1; }
    100% { opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .settings-page .is-settings-focus::before { animation: none; }
  }
</style>
