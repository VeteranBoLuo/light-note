<template>
  <section class="dl-hero">
    <LandingScene id="dl-hero-scene" />
    <div class="landing-wrap dl-hero__wrap">
      <div class="dl-hero__pitch">
        <div class="dl-hero__head">
          <img class="dl-hero__icon" src="/icon-192.png" :alt="t('download.iconAlt')" width="72" height="72" />
          <div>
            <h1 class="dl-hero-title landing-only-android">{{ t('download.title') }}</h1>
            <!-- iPhone 与 iPad 的标题不进 h1：预渲染 HTML 只应有一个页面标题。 -->
            <div class="dl-hero-title landing-only-ios" role="heading" aria-level="1">
              <span class="landing-only-mobile">{{ t('download.ios.phoneTitle') }}</span>
              <span class="landing-only-desktop">{{ t('download.ios.padTitle') }}</span>
            </div>
            <p class="dl-meta landing-only-mobile landing-only-android">
              <span>{{ release.versionName }}</span
              ><span>{{ APK_SIZE }}</span
              ><span>{{ t('download.free') }}</span>
            </p>
          </div>
        </div>
        <p class="dl-hero__lead landing-only-android">{{ t('download.lead') }}</p>
        <p class="dl-hero__lead landing-only-ios">{{ t('download.ios.lead') }}</p>

        <!-- 电脑：换到手机上下载 -->
        <div class="dl-scan">
          <img :src="pageQr" :alt="t('download.scan.alt')" width="156" height="156" />
          <div>
            <h2>{{ t('download.scan.title') }}</h2>
            <p>{{ t('download.scan.desc') }}</p>
            <p class="dl-meta">
              <span>{{ release.versionName }}</span
              ><span>{{ APK_SIZE }}</span
              ><span>{{ minAndroid }}</span>
            </p>
          </div>
        </div>
        <div class="dl-also">
          <!-- 下载入口都用 <a download>：保留右键另存，不依赖脚本发起下载。 -->
          <a
            v-if="release.released"
            class="landing-link"
            :href="release.downloadPath"
            :download="APK_FILE_NAME"
            @click="emit('download')"
            ><SvgIcon :src="icon.cloudSpace.download" size="18" aria-hidden="true" />{{
              t('download.downloadToComputer')
            }}</a
          >
          <BButton class="landing-link" type="text" @click="copyPageAddress"
            ><SvgIcon :src="icon.infrastructure.copy" size="17" aria-hidden="true" />{{
              t('download.copyAddress')
            }}</BButton
          >
        </div>

        <!-- 安卓与鸿蒙：直接下载 -->
        <div class="dl-get">
          <a
            v-if="release.released"
            class="landing-btn is-primary"
            :href="release.downloadPath"
            :download="APK_FILE_NAME"
            @click="emit('download')"
            ><SvgIcon :src="icon.cloudSpace.download" size="20" aria-hidden="true" />{{ t('download.download') }}</a
          >
          <BButton v-else class="landing-btn is-primary" disabled>{{ t('download.preparing') }}</BButton>
          <p class="dl-meta">
            <span>{{ minAndroid }}</span
            ><span
              ><a href="#install" @click="jumpToSection($event, 'install')">{{ t('download.howToInstall') }}</a></span
            >
          </p>
        </div>

        <!-- 微信会拦截安装包，也没有添加到主屏幕：只给换到浏览器这一步 -->
        <div class="dl-card dl-wechat">
          <strong class="landing-only-android">{{ t('download.wechat.title') }}</strong>
          <strong class="landing-only-ios">{{ t('download.wechat.iosTitle') }}</strong>
          <p class="landing-only-android">{{ t('download.wechat.desc') }}</p>
          <p class="landing-only-ios">{{ t('download.wechat.iosDesc') }}</p>
          <div class="dl-address">
            <span>{{ DOWNLOAD_PAGE_ADDRESS }}</span>
            <BButton class="landing-btn is-outline is-small" @click="copyPageAddress">{{ t('download.copy') }}</BButton>
          </div>
        </div>

        <div class="dl-card dl-installed">
          <SvgIcon :src="icon.pwa.check" size="20" aria-hidden="true" />{{ t('download.inApp') }}
        </div>

        <div class="dl-card landing-only-ios"><InstallSteps platform="ios" /></div>
      </div>

      <!-- 应用里的三个主要画面。截图同为 600×1248，比例写错会拉伸。 -->
      <div class="dl-stage landing-only-android" aria-hidden="true">
        <div v-for="shot in SHOTS" :key="shot.key" class="landing-phone">
          <LandingShots :items="[shot]" :active="shot.key" :width="600" :height="1248" :source="phoneShot" />
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import pageQr from '@/assets/img/install/android-page-qr.svg';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import InstallSteps from '@/components/pwa/InstallSteps.vue';
  import { ANDROID_RELEASE } from '@/config/androidRelease.ts';
  import icon from '@/config/icon';
  import LandingScene from '@/view/landing/components/LandingScene.vue';
  import LandingShots from '@/view/landing/components/LandingShots.vue';
  import { jumpToSection } from '@/view/landing/landingActions.ts';
  import { useLandingShots } from '@/view/landing/landingShots.ts';
  import { APK_FILE_NAME, APK_SIZE, DOWNLOAD_PAGE_ADDRESS, useCopyText } from '../downloadPackage.ts';

  const emit = defineEmits<{ download: [] }>();
  const { t } = useI18n();
  const { phoneShot } = useLandingShots();
  const copyText = useCopyText();
  const release = ANDROID_RELEASE;
  const minAndroid = computed(() => t('download.minAndroid', { version: release.minAndroidVersion }));
  const copyPageAddress = () => copyText(`https://${DOWNLOAD_PAGE_ADDRESS}`);

  const SHOTS = ['library', 'today', 'mtasks'].map((key) => ({ key, alt: '' }));
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .dl-hero {
    position: relative;
    /* 天空延伸到半透明的吸顶栏背后。 */
    margin-top: calc(-1 * var(--ui-space-64, 64px));
    padding-top: .ui-space(64px) [];
    overflow: hidden;
    background: linear-gradient(var(--landing-bg) 90px, var(--landing-sky) 78%);

    &::after {
      content: '';
      position: absolute;
      inset: auto 0 0;
      height: .ui-layout(150px) [];
      background: linear-gradient(transparent, var(--landing-bg));
    }
  }

  .dl-hero__wrap {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: .ui-space(48px) [];
  }

  .dl-hero__pitch {
    padding: .ui-space(66px) [] 0 .ui-space(84px) [];
  }

  .dl-hero__icon {
    width: .ui-layout(72px) [];
    height: .ui-layout(72px) [];
    border-radius: 18px;
    box-shadow: var(--landing-lift);
  }

  .dl-hero-title {
    margin-top: .ui-space(22px) [];
    font-size: clamp(var(--ui-font-34, 34px), 3.75vw, var(--ui-font-60, 60px));
    font-weight: 750;
    letter-spacing: -0.02em;
    line-height: 1.18;
  }

  .dl-hero__lead {
    max-width: .ui-layout(500px) [];
    margin-top: .ui-space(14px) [];
    color: var(--landing-muted);
    font-size: .ui-font(18px) [];
  }

  .dl-meta {
    display: flex;
    flex-wrap: wrap;
    color: var(--landing-muted);
    font-size: .ui-font(14px) [];

    span + span::before {
      content: '·';
      margin: 0 .ui-space(8px) [];
      opacity: 0.6;
    }
  }

  .dl-card,
  .dl-scan {
    border-radius: 22px;
    background: var(--landing-card);
    box-shadow: var(--landing-lift);
  }

  .dl-scan {
    display: flex;
    align-items: center;
    gap: .ui-space(24px) [];
    width: max-content;
    max-width: 100%;
    margin-top: .ui-space(30px) [];
    padding: .ui-space(18px) [] .ui-space(30px) [] .ui-space(18px) [] .ui-space(18px) [];

    > img {
      flex: none;
      width: .ui-layout(156px) [];
      height: auto;
      padding: .ui-space(4px) [];
      border-radius: 12px;
      background: #fff;
    }

    h2 {
      font-size: .ui-font(21px) [];
      white-space: nowrap;
    }

    p {
      margin-top: .ui-space(6px) [];
      color: var(--landing-muted);
      font-size: .ui-font(15px) [];
    }

    .dl-meta {
      font-size: .ui-font(14px) [];
    }
  }

  .dl-also {
    display: flex;
    flex-wrap: wrap;
    gap: 0 .ui-space(26px) [];
    margin-top: .ui-space(12px) [];

    .landing-link {
      gap: .ui-space(6px) [];
      height: auto;
      min-height: .ui-control(44px) [];
      padding: 0;
      background: transparent;
      color: var(--landing-accent);
      font-size: .ui-font(15px) [];
      font-weight: 700;

      &:hover {
        text-decoration: underline;
        text-underline-offset: 4px;
      }
    }
  }

  .dl-get {
    display: none;
    margin-top: .ui-space(28px) [];

    .landing-btn {
      min-height: .ui-control(54px) [];
      padding-inline: .ui-space(40px) [];
      font-size: .ui-font(17px) [];
    }

    p a {
      color: var(--landing-accent);
      font-weight: 700;

      &:hover {
        text-decoration: underline;
        text-underline-offset: 4px;
      }
    }

    p {
      margin-top: .ui-space(10px) [];
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
    }
  }

  .dl-card {
    max-width: .ui-layout(460px) [];
    margin-top: .ui-space(22px) [];
    padding: .ui-space(20px) [];
  }

  .dl-wechat {
    display: none;

    strong {
      display: block;
      font-size: .ui-font(17px) [];
      font-weight: 700;
    }

    p {
      margin-top: .ui-space(4px) [];
      color: var(--landing-muted);
      font-size: .ui-font(15px) [];
    }
  }

  .dl-address {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(10px) [];
    margin-top: .ui-space(14px) [];
    padding: .ui-space(6px) [] .ui-space(6px) [] .ui-space(6px) [] .ui-space(16px) [];
    border: 1px solid var(--landing-line);
    border-radius: 14px;
    background: var(--landing-canvas);
    font-size: .ui-font(15px) [];

    span {
      min-width: 0;
      overflow-wrap: anywhere;
      line-height: 1.4;
    }

    .landing-btn {
      flex: none;
    }
  }

  .dl-installed {
    display: none;
    align-items: center;
    gap: .ui-space(9px) [];
    width: max-content;
    max-width: 100%;
    font-weight: 700;

    > :first-child {
      flex: none;
      color: var(--landing-yes);
    }
  }

  /* ---------- 三台手机：中间在前，两侧同样大小、略低；只叠住外框，不盖住画面里的字 ---------- */
  .dl-stage {
    --dl-phone: var(--ui-layout-205, 205px);
    --dl-phone-front: var(--ui-layout-236, 236px);
    --dl-overlap: var(--ui-space-9, 9px);
    display: flex;
    justify-content: center;
    padding: .ui-space(56px) [] 0 .ui-space(96px) [];

    .landing-phone {
      width: var(--dl-phone);
      margin-top: .ui-space(46px) [];
    }

    .landing-phone:nth-child(2) {
      position: relative;
      z-index: 1;
      width: var(--dl-phone-front);
      margin: 0 calc(-1 * var(--dl-overlap));
    }
  }

  @media (max-width: 1240px) {
    .dl-stage {
      --dl-phone: var(--ui-layout-160, 160px);
      --dl-phone-front: var(--ui-layout-190, 190px);
    }

    /* 一行放不下时让系统要求独占第二行，不把分隔点留在行首。 */
    .dl-scan .dl-meta span:last-child {
      flex-basis: 100%;

      &::before {
        content: none;
      }
    }
  }

  @media (max-width: 1080px) {
    .dl-hero__wrap {
      gap: .ui-space(28px) [];
    }

    .dl-stage {
      --dl-phone: var(--ui-layout-126, 126px);
      --dl-phone-front: var(--ui-layout-150, 150px);
      --dl-overlap: var(--ui-space-6, 6px);
    }

    .dl-scan {
      gap: .ui-space(16px) [];
      padding: .ui-space(14px) [] .ui-space(18px) [] .ui-space(14px) [] .ui-space(14px) [];

      > img {
        width: .ui-layout(124px) [];
      }

      h2 {
        font-size: .ui-font(18px) [];
      }

      p {
        font-size: .ui-font(14px) [];
      }
    }
  }

  @media (max-width: 767px) {
    .dl-hero {
      margin-top: calc(-1 * var(--ui-space-56, 56px));
      padding-top: .ui-space(56px) [];
    }

    .dl-hero__wrap {
      display: block;
    }

    .dl-hero__pitch {
      padding: .ui-space(22px) [] 0 0;
    }

    .dl-hero__head {
      display: flex;
      align-items: center;
      gap: .ui-space(14px) [];
    }

    .dl-hero__icon {
      width: .ui-layout(60px) [];
      height: .ui-layout(60px) [];
      border-radius: 15px;
    }

    .dl-hero-title {
      margin: 0;
      font-size: .ui-font(28px) [];

      &:lang(en) {
        font-size: .ui-font(25px) [];
      }
    }

    .dl-hero__lead {
      margin-top: .ui-space(16px) [];
      font-size: .ui-font(16px) [];
    }

    .dl-scan,
    .dl-also {
      display: none;
    }

    .dl-get {
      display: block;
      margin-top: .ui-space(20px) [];

      .landing-btn {
        width: 100%;
      }
    }

    .dl-card {
      max-width: none;
      margin-top: .ui-space(20px) [];
      padding: .ui-space(18px) [];
    }

    .dl-installed {
      width: auto;
    }

    .dl-stage {
      --dl-phone: 33%;
      --dl-phone-front: 37%;
      --dl-overlap: 1.5%;
      padding: .ui-space(30px) [] 0 .ui-space(40px) [];

      .landing-phone {
        margin-top: .ui-space(24px) [];
      }
    }
  }

  /* ---------- 按设备选择，放在最后优先于上面的 display ---------- */
  html[data-landing-client='android'] .dl-get {
    display: block;
  }

  html[data-landing-os='ios'],
  html[data-landing-client] {
    .dl-scan,
    .dl-also {
      display: none;
    }
  }

  html[data-landing-os='ios'],
  html[data-landing-client='app'],
  html[data-landing-client='wechat'] {
    .dl-get {
      display: none;
    }
  }

  html[data-landing-os='ios'] .dl-hero__pitch {
    padding-bottom: .ui-space(72px) [];
  }

  html[data-landing-client='wechat'] .dl-wechat {
    display: block;
  }

  html[data-landing-client='app'] .dl-installed {
    display: flex;
  }
</style>
