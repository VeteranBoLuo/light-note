<template>
  <div
    v-auto-scrollbar
    class="browser-extension-page"
    role="region"
    :aria-label="t('browserExtensionLanding.pageTitle')"
    tabindex="0"
  >
    <header>
      <div class="wrap row">
        <BButton type="text" class="brand" :aria-label="t('browserExtensionLanding.backHome')" @click="goHome">
          <img src="/favicon.svg?v=7" alt="" />{{ t('browserExtensionLanding.brand') }}
        </BButton>
        <strong class="product">{{ t('browserExtensionLanding.product') }}</strong>
        <nav>
          <BButton v-for="section in sections" :key="section" type="text" @click="jump(section)">{{
            t('browserExtensionLanding.' + section)
          }}</BButton>
        </nav>
        <BButton type="text" icon-only :aria-label="t('browserExtensionLanding.theme')" @click="toggleTheme">
          <SvgIcon :src="night ? icon.navigation.sun : icon.navigation.moon" size="18" />
        </BButton>
        <BButton class="open" @click="router.push('/app')"
          >{{ t('browserExtensionLanding.openLightNote') }} <SvgIcon :src="icon.noteTree.openPage" size="15"
        /></BButton>
      </div>
    </header>
    <main>
      <div class="first">
        <div class="wrap">
          <section class="pitch row">
            <div>
              <h1 class="browser-extension-hero__title"
                >{{ t('browserExtensionLanding.title') }}<em>{{ t('browserExtensionLanding.accent') }}</em></h1
              >
              <p>{{ t('browserExtensionLanding.subtitle') }}</p>
            </div>
            <div class="calls">
              <div class="row">
                <BButton v-if="bookmark.isMobile" type="primary" size="large" @click="copyLandingAddress">{{
                  t('browserExtensionLanding.mobileAction')
                }}</BButton>
                <a
                  v-else
                  class="browser-extension-store-link"
                  :href="CHROME_WEB_STORE_URL"
                  target="_blank"
                  rel="noopener noreferrer"
                  @click="trackStoreOpen"
                >
                  <SvgIcon :src="icon.support.store" size="17" />{{ t('browserExtensionLanding.install') }}
                  <SvgIcon :src="icon.noteTree.openPage" size="14" />
                </a>
                <BButton class="try" size="large" @click="tryCapture"
                  ><SvgIcon :src="icon.ai.play" size="16" />{{
                    t(demo?.saved ? 'browserExtensionLanding.retry' : 'browserExtensionLanding.try')
                  }}</BButton
                >
              </div>
              <small :class="{ 'browser-extension-mobile-notice': bookmark.isMobile }">
                <SvgIcon v-if="!bookmark.isMobile" :src="icon.pwa.desktop" size="15" />{{
                  t(bookmark.isMobile ? 'browserExtensionLanding.mobileNotice' : 'browserExtensionLanding.installHint')
                }}</small
              >
            </div>
          </section>
          <section ref="preview">
            <ExtensionDemo ref="demo" :night="night" @toggle-theme="toggleTheme" />
          </section>
        </div>
      </div>
      <section class="wrap guide" ref="guide">
        <h2>{{ t('browserExtensionLanding.setupTitle') }}</h2>
        <ol>
          <li v-for="step of [1, 2, 3]" :key="step">
            <div class="illustration" aria-hidden="true">
              <div v-if="step === 2" class="toolbar row"
                ><SvgIcon :src="icon.navigation.browserExtension" size="18" /><img src="/favicon.svg?v=7" alt="" />{{
                  t('browserExtensionLanding.brand')
                }}<SvgIcon :src="icon.contextMenu.pin" size="17"
              /></div>
              <div v-else class="mini">
                <strong class="row"
                  ><img src="/favicon.svg?v=7" alt="" />{{
                    t(step === 1 ? 'browserExtensionLanding.pageTitle' : 'browserExtensionLanding.login')
                  }}</strong
                >
                <span>{{
                  t(step === 1 ? 'browserExtensionLanding.addChrome' : 'browserExtensionLanding.loginWeb')
                }}</span>
              </div>
            </div>
            <h3 class="row"
              ><b>{{ step }}</b
              >{{ t('browserExtensionLanding.setupStep' + step + 'Title') }}</h3
            >
            <p>{{ t('browserExtensionLanding.setupStep' + step + 'Desc') }}</p>
            <a
              v-if="step === 1 && !bookmark.isMobile"
              :href="CHROME_WEB_STORE_URL"
              target="_blank"
              rel="noopener noreferrer"
              @click="trackStoreOpen"
              >{{ t('browserExtensionLanding.install') }} <SvgIcon :src="icon.noteTree.openPage" size="13"
            /></a>
          </li>
        </ol>
      </section>
      <section class="wrap questions" ref="faq">
        <div
          ><h2>{{ t('browserExtensionLanding.faq') }}</h2>
          <a :href="BROWSER_EXTENSION_SUPPORT_URL" target="_blank" rel="noopener noreferrer"
            >{{ t('browserExtensionLanding.support') }} <SvgIcon :src="icon.noteTree.openPage" size="14"
          /></a>
        </div>
        <div>
          <div v-for="key in questions" :key="key" class="question">
            <BButton
              type="text"
              block
              :aria-expanded="opened === key"
              :aria-controls="'answer-' + key"
              @click="opened = opened === key ? '' : key"
              >{{ t('browserExtensionLanding.' + key + 'Q') }}
              <SvgIcon :class="{ rotate: opened === key }" :src="icon.common.plus" size="18"
            /></BButton>
            <div v-show="opened === key" :id="'answer-' + key">
              <p>{{ t('browserExtensionLanding.' + key + 'A') }}</p>
              <BButton
                v-if="key === 'bookmarklet'"
                size="inline"
                type="text"
                @click="bookmark.isMobile ? copyLandingAddress() : openBrowserCaptureSettings()"
                >{{
                  t(
                    bookmark.isMobile
                      ? 'browserExtensionLanding.bookmarkletMobileAction'
                      : 'browserExtensionLanding.openBookmarkletSettings',
                  )
                }}</BButton
              >
              <BButton v-if="key === 'phone'" size="inline" type="text" @click="copyLandingAddress">{{
                t('browserExtensionLanding.mobileAction')
              }}</BButton>
            </div>
          </div>
        </div>
      </section>
    </main>
    <footer class="wrap row">
      <BButton type="text" @click="goHome"
        ><img src="/favicon.svg?v=7" alt="" />{{ t('browserExtensionLanding.backHome') }}</BButton
      >
      <a :href="BROWSER_EXTENSION_PRIVACY_PATH" target="_blank" rel="noopener noreferrer">{{
        t('browserExtensionLanding.privacyPolicy')
      }}</a>
    </footer>
  </div>
</template>
<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { bookmarkStore } from '@/store';
  import { recordOperation } from '@/api/commonApi.ts';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { vAutoScrollbar } from '@/directives/autoScrollbar';
  import {
    BROWSER_EXTENSION_LANDING_PATH,
    BROWSER_EXTENSION_PRIVACY_PATH,
    BROWSER_EXTENSION_SUPPORT_URL,
    CHROME_WEB_STORE_URL,
  } from '@/config/browserExtension.ts';
  import { copyTextToClipboard } from '@/utils/clipboard.ts';
  import { browserCaptureSettingsRoute } from '@/router/settingsNavigation';
  import { applyDocumentTheme, normalizeResolvedTheme } from '@/utils/theme';
  import ExtensionDemo from './ExtensionDemo.vue';
  const { t, locale } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const previousTitle = document.title;
  const initialTheme = normalizeResolvedTheme(document.documentElement.dataset.theme);
  const night = ref(initialTheme === 'night');
  const demo = ref<InstanceType<typeof ExtensionDemo>>();
  const sections = ['preview', 'guide', 'faq'] as const;
  const preview = ref<HTMLElement>(),
    guide = ref<HTMLElement>(),
    faq = ref<HTMLElement>();
  const questions = ['privacy', 'find', 'bookmarklet', 'phone'];
  const opened = ref('privacy');
  function toggleTheme() {
    night.value = !night.value;
    applyDocumentTheme(night.value ? 'night' : 'day');
  }
  function jump(section: (typeof sections)[number]) {
    const target = { preview, guide, faq }[section].value;
    target?.scrollIntoView?.({
      block: 'start',
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  function tryCapture() {
    demo.value?.tryCapture();
    jump('preview');
  }
  function goHome() {
    void router.push('/');
  }
  function trackStoreOpen() {
    void recordOperation({ module: '浏览器扩展官网', operation: '打开 Chrome 扩展商店' });
  }
  async function copyLandingAddress() {
    const copied = await copyTextToClipboard(window.location.origin + BROWSER_EXTENSION_LANDING_PATH);
    if (!copied) return message.warning(t('browserExtensionLanding.copyFailed'));
    message.success(t('browserExtensionLanding.copySuccess'));
    void recordOperation({
      module: '浏览器扩展官网',
      operation: bookmark.isMobile ? '移动端复制扩展介绍页地址' : '复制扩展介绍页地址',
    });
  }
  function openBrowserCaptureSettings() {
    void router.push(browserCaptureSettingsRoute());
    void recordOperation({ module: '浏览器扩展官网', operation: '查看书签栏收藏设置' });
  }
  function title() {
    document.title = t('browserExtensionLanding.pageTitle');
  }
  onMounted(title);
  watch(locale, title);
  onBeforeUnmount(() => {
    if (previousTitle) document.title = previousTitle;
    if (night.value !== (initialTheme === 'night')) applyDocumentTheme(initialTheme);
  });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .browser-extension-page {
    --accent: var(--workspace-purple-text);
    --edge: var(--workspace-border);
    --surface: var(--workspace-content);
    --muted: var(--button-ghost-fg);
    --lift: 0 0.2rem 0.7rem var(--workbench-shadow-color);
    height: 100%;
    overflow: auto;
    background: var(--surface);
    color: var(--text-color);
    font-family: var(--app-font-family);
  }
  .wrap {
    width: 92%;
    max-width: .ui-layout(1280px) [];
    margin: auto;
  }
  .row,
  nav,
  a {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
  }
  a {
    display: inline-flex;
    text-decoration: none;
    color: var(--accent);
    font-weight: 600;
    font-size: .ui-font(14px) [];
  }
  a:hover {
    color: var(--resource-bookmark-color);
    text-decoration: none;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 200;
    background: var(--surface);
    border-bottom: 1px solid var(--edge);
  }
  header > .row {
    min-height: .ui-layout(64px) [];
  }
  .brand.b_btn {
    font-size: .ui-font(22px) [];
    font-weight: 700;
    padding: 0;
    color: inherit;
  }
  .brand img {
    width: .ui-layout(26px) [];
  }
  .product {
    font-size: .ui-font(15px) [];
    padding-left: .ui-space(16px) [];
    border-left: 1px solid var(--edge);
    margin-right: auto;
  }
  .b_btn {
    gap: .ui-space(6px) [];
  }
  nav {
    gap: 0;
    margin-left: auto;
  }
  nav .b_btn {
    color: var(--muted);
  }
  .open.b_btn,
  .mini span {
    color: var(--accent);
    background: var(--button-soft-bg);
  }
  .open.b_btn:hover {
    background: var(--button-soft-hover);
  }
  .first {
    position: relative;
    isolation: isolate;
    background:
      radial-gradient(ellipse at 80% 42%, var(--workspace-purple-selected), transparent 65%),
      linear-gradient(var(--surface), var(--workspace-canvas));
    padding-bottom: .ui-space(40px) [];
  }
  .first:before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: radial-gradient(var(--resource-bookmark-color) 0.7px, transparent 1px) 0 0/1.25rem 1.25rem;
    opacity: 0.16;
    mask-image: linear-gradient(110deg, transparent 35%, black);
  }
  section {
    scroll-margin-top: .ui-layout(76px) [];
  }
  .pitch {
    justify-content: space-between;
    padding: .ui-space(44px) [] 0 .ui-space(32px) [];
    gap: .ui-space(24px) [];
  }
  h1,
  h2,
  h3,
  p,
  ol {
    margin: 0;
    padding: 0;
  }
  h1 {
    font-size: clamp(.ui-font(28px) [], 3.3vw, .ui-font(46px) []);
    font-weight: 750;
    letter-spacing: -0.035em;
    line-height: 1.25;
    text-wrap: balance;
  }
  em {
    font-style: normal;
    color: var(--accent);
    white-space: nowrap;
  }
  p {
    color: var(--muted);
    line-height: 1.8;
    font-size: .ui-font(15px) [];
    margin-top: .ui-space(10px) [];
  }
  .calls {
    text-align: center;
    flex-shrink: 0;
  }
  .calls > .row {
    justify-content: center;
    flex-wrap: wrap;
  }
  .calls .b_btn,
  .browser-extension-store-link {
    border-radius: 12px;
    box-shadow: var(--lift);
    height: .ui-control(46px) [];
    padding: 0 .ui-space(16px) [];
    font-size: .ui-font(15px) [];
    font-weight: 600;
  }
  .browser-extension-store-link {
    background: var(--button-primary-bg);
    color: white;
  }
  .browser-extension-store-link:hover {
    background: var(--button-primary-hover);
    color: white;
  }
  .try.b_btn {
    background: var(--surface);
    color: inherit;
    border: 1px solid var(--edge);
  }
  .try.b_btn:hover {
    color: var(--accent);
    border-color: currentColor;
  }
  small {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .ui-space(6px) [];
    color: var(--muted);
    margin-top: .ui-space(10px) [];
    font-size: .ui-font(13px) [];
  }
  .guide,
  .questions {
    padding: .ui-space(64px) [] 0;
  }
  h2 {
    font-size: clamp(.ui-font(24px) [], 2.5vw, .ui-font(32px) []);
    line-height: 1.3;
    margin-bottom: .ui-space(18px) [];
  }
  .guide h2 {
    text-align: center;
    margin-bottom: .ui-space(32px) [];
  }
  ol {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: .ui-space(28px) [];
    list-style: none;
  }
  .illustration {
    display: grid;
    place-items: center;
    background: linear-gradient(130deg, var(--workspace-canvas), var(--workspace-purple-selected));
    height: .ui-layout(160px) [];
    border-radius: 18px;
  }
  .illustration img,
  footer img {
    width: .ui-layout(22px) [];
  }
  .mini,
  .toolbar {
    background: var(--surface);
    padding: .ui-space(14px) [] .ui-space(18px) [];
    border-radius: 12px;
    box-shadow: var(--lift);
    font-size: .ui-font(14px) [];
  }
  .toolbar {
    gap: .ui-space(20px) [];
  }
  .mini span {
    display: block;
    text-align: center;
    padding: .ui-space(6px) [];
    margin-top: .ui-space(10px) [];
    border-radius: 6px;
    font-size: .ui-font(12px) [];
  }
  h3 {
    margin-top: .ui-space(20px) [];
    font-size: .ui-font(18px) [];
  }
  b {
    color: var(--accent);
    background: var(--workspace-purple-selected);
    border-radius: 50%;
    display: grid;
    place-items: center;
    width: .ui-layout(28px) [];
    height: .ui-layout(28px) [];
  }
  li a {
    margin-top: .ui-space(8px) [];
  }
  .questions,
  footer {
    border-top: 1px solid var(--edge);
  }
  .questions {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: .ui-space(20px) [];
  }
  .question {
    border-bottom: 1px solid var(--edge);
    padding: .ui-space(10px) [] 0;
  }
  .question > .b_btn {
    justify-content: space-between;
    font-size: .ui-font(17px) [];
    font-weight: 600;
    text-align: left;
    white-space: normal;
    min-height: .ui-control(44px) [];
    height: auto;
    color: inherit;
    padding: .ui-space(6px) [] 0;
  }
  .question p {
    margin: 0 0 .ui-space(12px) [];
  }
  .rotate {
    transform: rotate(45deg);
  }
  footer {
    justify-content: space-between;
    padding: .ui-space(20px) [] 0;
  }
  @media (max-width: 960px) {
    nav {
      display: none;
    }
    .pitch {
      flex-direction: column;
      text-align: center;
      padding: .ui-space(28px) [] 0;
    }
    .guide,
    .questions {
      padding: .ui-space(36px) [] 0;
    }
  }
  @media (max-width: 740px) {
    .brand.b_btn {
      font-size: .ui-font(17px) [];
    }
    .product {
      font-size: .ui-font(12px) [];
      padding-left: .ui-space(8px) [];
    }
    header > .row {
      gap: .ui-space(6px) [];
    }
    .open.b_btn {
      padding: 0 .ui-space(8px) [];
      font-size: .ui-font(13px) [];
    }
    .open :deep(.icon-base64) {
      display: none;
    }
    .calls .b_btn {
      padding: 0 .ui-space(12px) [];
      font-size: .ui-font(14px) [];
    }
    .questions,
    ol {
      grid-template-columns: 1fr;
    }
    .pitch p {
      font-size: .ui-font(14px) [];
      text-wrap: balance;
    }
  }
  @media (max-width: 460px) {
    .product {
      display: none;
    }
    .brand.b_btn {
      margin-right: auto;
    }
    h1 {
      font-size: clamp(.ui-font(22px) [], 6.6vw, .ui-font(28px) []);
    }
  }
</style>
