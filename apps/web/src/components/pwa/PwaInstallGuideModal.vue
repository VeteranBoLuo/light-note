<template>
  <BModal
    v-model:visible="guideVisible"
    :title="title"
    :show-header="false"
    :show-footer="false"
    mask-class="install-guide-mask"
    :modal-class="showCode ? 'install-guide is-wide' : 'install-guide'"
  >
    <div v-if="showCode" class="install-guide__code">
      <img :src="homeQr" :alt="t('pwa.guide.qrAlt')" width="156" height="156" />
      <p>{{ t('pwa.guide.scan') }}<br />{{ t('pwa.guide.scanThen') }}</p>
    </div>
    <div class="install-guide__main">
      <div class="install-guide__head">
        <h2>{{ title }}</h2>
        <BButton
          class="install-guide__close"
          type="ghost"
          icon-only
          :aria-label="t('common.close')"
          @click="guideVisible = false"
        >
          <SvgIcon :src="icon.navigation.close" size="18" aria-hidden="true" />
        </BButton>
      </div>

      <template v-if="guide === 'ios' || guide === 'phone'">
        <p v-if="inWechat" class="install-guide__hint">{{ t('pwa.guide.wechat') }}</p>
        <InstallSteps :platform="guide" />
      </template>

      <template v-else>
        <div v-if="guide !== 'other'" class="install-guide__picture" aria-hidden="true">
          <div v-if="guide === 'safari'" class="install-guide__menu">
            <div
              ><span>{{ t('pwa.guide.menu.app') }}</span
              ><b>{{ t('pwa.guide.menu.file') }}</b
              ><span>{{ t('pwa.guide.menu.edit') }}</span></div
            >
            <ul>
              <li>{{ t('pwa.guide.menu.newWindow') }}</li>
              <li class="is-target">{{ t('pwa.guide.menu.dock') }}</li>
              <li>{{ t('pwa.guide.menu.share') }}</li>
            </ul>
          </div>
          <div v-else class="install-guide__browser">
            <div class="install-guide__tabs"><i></i><i></i><i></i></div>
            <div class="install-guide__address"
              >{{ OFFICIAL_HOST }}<span><SvgIcon :src="icon.pwa.installDesktop" size="19" /></span
            ></div>
          </div>
        </div>
        <p class="install-guide__action">{{ t(`pwa.guide.${guide}.action`) }}</p>
        <p class="install-guide__hint">{{ t(`pwa.guide.${guide}.hint`) }}</p>
        <div v-if="guide === 'other'" class="install-guide__copy">
          <span>{{ siteUrl }}</span>
          <BButton type="secondary" @click="copySiteUrl">{{ t('pwa.guide.copy') }}</BButton>
        </div>
      </template>
    </div>
  </BModal>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import homeQr from '@/assets/img/install/home-qr.svg';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { usePwaInstall } from '@/composables/usePwaInstall';
  import { OFFICIAL_HOST } from '@/config/androidRelease';
  import icon from '@/config/icon';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import InstallSteps from './InstallSteps.vue';

  /**
   * 浏览器弹不出自己的安装窗口时的说明，一次只讲当前设备要做的事。
   * Android 的安装包有单独的下载页，不在这里；这里的 phone 只说明怎么把网页版添加到主屏幕。
   */
  const { t } = useI18n();
  const { detectedBrowser, detectedPlatform, guidePlatform, guideVisible } = usePwaInstall();
  const siteUrl = `https://${OFFICIAL_HOST}`;
  const onIos = computed(() => detectedPlatform.value === 'ios');
  /** 在电脑等其他设备上看 iPhone 的装法：给二维码，换到手机上接着做。手机窄屏由样式收起。 */
  const showCode = computed(() => guidePlatform.value === 'ios' && !onIos.value);
  /** 只在说的就是手上这台设备时提醒，看别的设备的装法不需要先离开微信。 */
  const inWechat = computed(() => detectedBrowser.value === 'wechat' && !showCode.value);

  const guide = computed(() => {
    if (guidePlatform.value === 'ios') return 'ios';
    if (guidePlatform.value !== 'desktop') return 'phone';
    const browser = detectedBrowser.value;
    return browser === 'chrome' || browser === 'edge' || browser === 'safari' ? browser : 'other';
  });
  const title = computed(() => {
    if (guide.value === 'phone' || (guide.value === 'ios' && onIos.value)) return t('pwa.addToHomeScreen');
    return t(guide.value === 'ios' ? 'pwa.guide.iosTitle' : 'pwa.guide.desktopTitle');
  });

  async function copySiteUrl() {
    if (await copyTextToClipboard(siteUrl)) message.success(t('pwa.guide.copied'));
    else message.warning(t('pwa.guide.copyFailed'));
  }
</script>

<style lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  /* 弹窗外壳：电脑居中，手机贴底。内容自带标题，外壳不留内边距。 */
  .install-guide.modal-view {
    --install-muted: #5b5f70;
    --install-wash: linear-gradient(160deg, #efedff, var(--workspace-canvas));
    --install-card: var(--workspace-content);
    --install-lift: 0 1px 2px rgba(38, 49, 95, 0.05), 0 8px 24px -12px rgba(38, 49, 95, 0.18);

    width: min(var(--ui-layout-500, 500px), calc(100vw - var(--ui-space-32, 32px)));
    max-width: none;
    border: 1px solid var(--workspace-border);
    border-radius: 24px;
    background: var(--workspace-content);
    overflow: hidden;

    html[data-theme='night'] & {
      --install-muted: var(--desc-color);
      --install-wash: linear-gradient(160deg, #292a45, var(--workspace-canvas));
      --install-lift: 0 1px 2px rgba(0, 0, 0, 0.2), 0 10px 26px -14px rgba(0, 0, 0, 0.6);
    }

    &.is-wide {
      width: min(var(--ui-layout-740, 740px), calc(100vw - var(--ui-space-32, 32px)));
    }

    > .modal-content {
      display: flex;
      padding: 0;
    }
  }

  @media (max-width: 767px) {
    .install-guide-mask.mask-container {
      align-items: flex-end;
    }

    .install-guide.modal-view {
      width: 100%;
      max-height: 88%;
      border: 0;
      border-radius: 24px 24px 0 0;
    }
  }
</style>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .install-guide__code {
    display: grid;
    flex: none;
    align-content: center;
    justify-items: center;
    gap: .ui-space(14px) [];
    width: .ui-layout(230px) [];
    padding: .ui-space(24px) [];
    background: var(--install-wash);
    color: var(--install-muted);
    font-size: .ui-font(15px) [];
    line-height: 1.55;
    text-align: center;

    img {
      width: .ui-layout(156px) [];
      height: auto;
      padding: .ui-space(8px) [];
      border-radius: 12px;
      background: #fff;
      box-shadow: var(--install-lift);
    }

    p {
      margin: 0;
    }
  }

  .install-guide__main {
    flex: 1;
    min-width: 0;
    padding: .ui-space(24px) [] .ui-space(28px) [] .ui-space(30px) [];
    color: var(--text-color);

    > p {
      margin: 0;
    }
  }

  .install-guide__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(12px) [];
    margin-bottom: .ui-space(18px) [];

    h2 {
      margin: 0;
      font-size: .ui-font(22px) [];
      font-weight: 700;
      line-height: 1.3;
    }
  }

  .install-guide__close {
    flex: none;
    width: .ui-layout(40px) [];
    height: .ui-control(40px) [];
    margin-right: calc(-1 * var(--ui-space-10, 10px));
    border-radius: 10px;
  }

  .install-guide__picture {
    display: grid;
    place-items: center;
    min-height: .ui-layout(168px) [];
    margin-bottom: .ui-space(20px) [];
    padding: .ui-space(14px) [] .ui-space(30px) [];
    border-radius: 18px;
    background: var(--install-wash);
  }

  .install-guide__action {
    font-size: .ui-font(17px) [];
    font-weight: 700;
    line-height: 1.6;
  }

  .install-guide__hint {
    color: var(--install-muted);
    font-size: .ui-font(15px) [];
    line-height: 1.7;

    .install-guide__action + & {
      margin-top: .ui-space(4px) [];
    }

    & + .install-steps {
      margin-top: .ui-space(14px) [];
    }
  }

  .install-guide__copy {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(10px) [];
    margin-top: .ui-space(18px) [];
    padding: .ui-space(6px) [] .ui-space(6px) [] .ui-space(6px) [] .ui-space(16px) [];
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    background: var(--workspace-canvas);
    font-size: .ui-font(15px) [];

    span {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .b_btn {
      flex: none;
      height: .ui-control(36px) [];
    }
  }

  /* ---------- 示意图：浏览器地址栏 ---------- */
  .install-guide__browser {
    width: 100%;
    overflow: hidden;
    border-radius: 14px;
    background: var(--install-card);
    box-shadow: var(--install-lift);
  }

  .install-guide__tabs {
    display: flex;
    gap: .ui-space(6px) [];
    padding: .ui-space(11px) [] .ui-space(14px) [];
    background: var(--workspace-hover);

    i {
      width: .ui-layout(8px) [];
      height: .ui-layout(8px) [];
      border-radius: 50%;
      background: #aeabf6;
    }
  }

  .install-guide__address {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: .ui-space(11px) [] .ui-space(14px) [] .ui-space(13px) [];
    padding: .ui-space(5px) [] .ui-space(7px) [] .ui-space(5px) [] .ui-space(15px) [];
    border-radius: 20px;
    background: var(--workspace-canvas);
    font-size: .ui-font(14px) [];

    span {
      position: relative;
      display: grid;
      place-items: center;
      width: .ui-layout(30px) [];
      height: .ui-layout(30px) [];
      border-radius: 9px;
      background: var(--button-primary-bg);
      color: #fff;

      &::after {
        content: '';
        position: absolute;
        inset: -4px;
        border: 2px solid var(--workspace-purple-text);
        border-radius: 12px;
      }
    }
  }

  /* ---------- 示意图：Mac 菜单栏 ---------- */
  .install-guide__menu {
    width: .ui-layout(250px) [];
    max-width: 100%;
    color: var(--install-muted);
    font-size: .ui-font(14px) [];

    > div {
      display: flex;
      gap: .ui-space(16px) [];
      margin-bottom: .ui-space(6px) [];
      padding-left: .ui-space(10px) [];
    }

    b {
      color: var(--text-color);
      font-weight: 700;
    }

    ul {
      margin: 0;
      padding: .ui-space(7px) [];
      border-radius: 12px;
      background: var(--install-card);
      box-shadow: var(--install-lift);
      list-style: none;
    }

    li {
      padding: .ui-space(5px) [] .ui-space(11px) [];
      border-radius: 7px;
      line-height: 1.6;
    }

    .is-target {
      background: var(--button-primary-bg);
      color: #fff;
      font-weight: 700;
    }
  }

  @media (max-width: 767px) {
    .install-guide__code {
      display: none;
    }

    .install-guide__main {
      padding: .ui-space(20px) [] .ui-space(20px) [] calc(var(--ui-space-28, 28px) + env(safe-area-inset-bottom));
    }

    .install-guide__picture {
      padding-inline: .ui-space(18px) [];
    }
  }
</style>
