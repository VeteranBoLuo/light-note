<template>
  <div class="landing dl-page">
    <LandingBar home="/">
      <template v-if="canGoBack" #before>
        <BButton class="dl-back" type="ghost" icon-only :aria-label="t('download.back')" @click="router.back()">
          <SvgIcon :src="icon.arrow_right" size="20" aria-hidden="true" />
        </BButton>
      </template>
    </LandingBar>

    <main>
      <DownloadHero @download="logDownload" />
      <DownloadFeatures />
      <DownloadSteps />

      <section class="landing-block landing-only-android">
        <div class="landing-wrap">
          <div class="landing-heading">
            <h2>{{ t('download.trouble.title') }}</h2>
            <BButton class="landing-link dl-contact" type="text" @click="contactVisible = true"
              >{{ t('landing.footer.contact')
              }}<SvgIcon class="landing-link__arrow" :src="icon.arrow_right" size="18" aria-hidden="true"
            /></BButton>
          </div>
          <dl class="landing-faq">
            <div v-for="key in TROUBLES" :key="key">
              <dt>{{ t(`download.trouble.${key}.q`) }}</dt>
              <dd
                >{{ t(`download.trouble.${key}.a`)
                }}<BButton
                  v-if="key === 'harmony'"
                  class="dl-home-screen"
                  type="text"
                  @click="startInstall('download-android')"
                  >{{ t('pwa.addToHomeScreen') }}</BButton
                ></dd
              >
            </div>
          </dl>
        </div>
      </section>

      <section class="landing-block landing-only-android">
        <div class="landing-wrap dl-release">
          <div>
            <h2>{{ t('download.changelog.title', { version: release.versionName }) }}</h2>
            <ul>
              <li v-for="item in changelog" :key="item">{{ item }}</li>
            </ul>
          </div>
          <div>
            <h2>{{ t('download.package.title') }}</h2>
            <dl class="dl-facts">
              <div>
                <dt>{{ t('download.package.date') }}</dt>
                <dd>{{ release.releaseDate }}</dd>
              </div>
              <div>
                <dt>{{ t('download.package.name') }}</dt>
                <dd>{{ release.packageName }}</dd>
              </div>
            </dl>
            <!-- 侧载分发按惯例公开哈希与签名：在意的人能查到，其余人不必看。 -->
            <details class="dl-more">
              <summary>
                {{ t('download.package.more')
                }}<SvgIcon :src="icon.arrow_right" size="16" aria-hidden="true" class="dl-more__chevron" />
              </summary>
              <div v-for="hash in HASHES" :key="hash.label" class="dl-hash">
                <div>
                  {{ t(`download.package.${hash.label}`) }}
                  <BButton type="text" @click="copyText(hash.value)">{{ t('download.copy') }}</BButton>
                </div>
                <code>{{ hash.value }}</code>
              </div>
              <div class="dl-hash">
                <div>{{ t('download.package.permissions') }}</div>
                <code v-for="permission in release.permissions" :key="permission">{{ permission }}</code>
              </div>
              <p>{{ t('download.package.permissionNote') }}</p>
            </details>
          </div>
        </div>
      </section>
    </main>

    <footer class="dl-foot">
      <div class="landing-wrap">
        <nav>
          <a v-for="[path, label] in DOCUMENTS" :key="path" :href="path">{{ t(`landing.footer.${label}`) }}</a>
          <a ref="contactLink" href="#" @click.prevent="contactVisible = true">{{ t('landing.footer.contact') }}</a>
        </nav>
        <!-- App 备案号与网站 ICP 备案号是两个不同的号，分别标注，不能互相冒充。 -->
        <div class="dl-foot__filing">
          <a :href="MIIT_QUERY_URL" target="_blank" rel="noopener noreferrer">{{
            t('download.appFiling', { number: APP_FILING_NUMBER })
          }}</a>
          <span>{{ t('landing.footer.filingName', { name: WEBSITE_FILING_NAME }) }}</span>
          <a :href="MIIT_QUERY_URL" target="_blank" rel="noopener noreferrer">{{ WEBSITE_ICP_NUMBER }}</a>
          <a v-if="hasPublicSecurityFiling" :href="PUBLIC_SECURITY_QUERY_URL" target="_blank" rel="noreferrer"
            ><img :src="PUBLIC_SECURITY_BADGE_PATH" alt="" width="18" height="18" />{{
              PUBLIC_SECURITY_FILING_NUMBER
            }}</a
          >
        </div>
      </div>
    </footer>
    <LandingContact v-model:visible="contactVisible" @sent="contactLink?.focus({ preventScroll: true })" />
  </div>
</template>

<script setup lang="ts">
  // 与官网共用配色、版心、按钮和问答格；必须先于组件样式加载。
  import '@/view/landing/landing.less';
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { recordOperation } from '@/api/commonApi.ts';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useDocumentScrollRestore } from '@/composables/useDocumentScrollRestore';
  import { usePwaInstall } from '@/composables/usePwaInstall';
  import {
    ANDROID_RELEASE,
    APP_FILING_NUMBER,
    MIIT_QUERY_URL,
    WEBSITE_FILING_NAME,
    WEBSITE_ICP_NUMBER,
  } from '@/config/androidRelease.ts';
  import icon from '@/config/icon';
  import { applyLandingPlatform } from '@/config/landingPlatform.ts';
  import {
    PUBLIC_SECURITY_BADGE_PATH,
    PUBLIC_SECURITY_FILING_NUMBER,
    PUBLIC_SECURITY_QUERY_URL,
    hasPublicSecurityFiling,
  } from '@/config/siteCompliance.ts';
  import { isLightNoteAndroidApp } from '@/utils/androidBridge.ts';
  import LandingBar from '@/view/landing/components/LandingBar.vue';
  import LandingContact from '@/view/landing/components/LandingContact.vue';
  import DownloadFeatures from './components/DownloadFeatures.vue';
  import DownloadHero from './components/DownloadHero.vue';
  import DownloadSteps from './components/DownloadSteps.vue';
  import { useCopyText } from './downloadPackage.ts';

  const OPERATION_MODULE = 'Android 下载页';
  const TROUBLES = ['blocked', 'broken', 'signature', 'harmony', 'update', 'uninstall'];
  const DOCUMENTS = [
    ['/about.html', 'aboutUs'],
    ['/legal/privacy-policy.html', 'privacy'],
    ['/legal/user-agreement.html', 'agreement'],
  ];
  const HASHES = [
    { label: 'apkHash', value: ANDROID_RELEASE.sha256 },
    { label: 'certHash', value: ANDROID_RELEASE.certificateSha256 },
  ];

  const { t, tm, rt } = useI18n();
  const router = useRouter();
  const release = ANDROID_RELEASE;
  const copyText = useCopyText();
  const { detectedPlatform, startInstall } = usePwaInstall();
  const contactVisible = ref(false);
  const contactLink = ref<HTMLAnchorElement | null>(null);

  // 只在应用内跳转过来时给「返回」。从官网、扫码或搜索整页打开时没有这条记录，靠品牌链接和浏览器自己的返回。
  const canGoBack = typeof router.options.history.state.back === 'string';

  // 首次访问由 head 内联脚本提前写入；应用内跳转过来时在这里补上。
  applyLandingPlatform(isLightNoteAndroidApp());
  useDocumentScrollRestore();

  // tm() 拿到的数组元素是编译后的消息对象，经 rt() 才是可渲染文字。
  const changelog = computed(() =>
    (tm('download.changelog.items') as Parameters<typeof rt>[0][]).map((item) => rt(item)),
  );

  function logDownload() {
    void recordOperation({ module: OPERATION_MODULE, operation: `下载 APK ${release.versionName}` });
  }

  // 路由 meta.title 没有被守卫消费，这里自己设标题，离开时还原。
  const previousTitle = document.title;
  watch(
    () => t('download.pageTitle'),
    (title) => (document.title = title),
    { immediate: true },
  );
  onMounted(() => {
    void recordOperation({ module: OPERATION_MODULE, operation: `访问【${detectedPlatform.value}】` });
  });
  onBeforeUnmount(() => (document.title = previousTitle));
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  /* iPhone 与 App 内的内容较短：页脚仍贴住屏幕底部。 */
  .dl-page {
    display: flex;
    flex-direction: column;
    min-height: 100vh;

    > main {
      flex: 1 0 auto;
    }
  }

  .dl-back.b_btn {
    width: .ui-layout(38px) [];
    height: .ui-control(38px) [];
    margin-left: calc(-1 * var(--ui-space-10, 10px));
    border-radius: 10px;
    color: var(--landing-muted);

    > :first-child {
      transform: rotate(180deg);
    }
  }

  .dl-contact.b_btn,
  .dl-home-screen.b_btn,
  .dl-hash .b_btn {
    height: auto;
    padding: 0;
    background: transparent;
    color: var(--landing-accent);
    font-weight: 700;

    &:hover {
      text-decoration: underline;
      text-underline-offset: 4px;
    }
  }

  .dl-contact.b_btn {
    display: inline-flex;
    font-size: .ui-font(16px) [];
    line-height: 1.7;
  }

  .dl-home-screen.b_btn {
    display: none;
    min-height: .ui-control(40px) [];
    font-size: .ui-font(15px) [];
  }

  html[data-landing-client='android'] .dl-home-screen.b_btn {
    display: flex;
  }

  .dl-release {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: .ui-space(40px) [] .ui-space(72px) [];

    h2 {
      font-size: .ui-font(22px) [];
    }

    ul {
      margin-top: .ui-space(14px) [];
    }

    li {
      position: relative;
      padding: .ui-space(5px) [] 0 .ui-space(5px) [] .ui-space(20px) [];
      color: var(--landing-muted);
      font-size: .ui-font(15px) [];

      &::before {
        content: '';
        position: absolute;
        top: calc(0.85em + 2px);
        left: 3px;
        width: .ui-layout(6px) [];
        height: .ui-layout(6px) [];
        border-radius: 50%;
        background: var(--landing-accent);
      }
    }
  }

  .dl-facts {
    margin-top: .ui-space(10px) [];
    font-size: .ui-font(15px) [];

    > div {
      display: flex;
      justify-content: space-between;
      gap: .ui-space(20px) [];
      padding: .ui-space(10px) [] 0;
      border-bottom: 1px solid var(--landing-line);
    }

    dt {
      flex: none;
      color: var(--landing-muted);
    }

    dd {
      min-width: 0;
      overflow-wrap: anywhere;
      text-align: right;
    }
  }

  .dl-more {
    border-bottom: 1px solid var(--landing-line);

    summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: .ui-control(48px) [];
      color: var(--landing-accent);
      font-size: .ui-font(15px) [];
      font-weight: 700;
      cursor: pointer;
      list-style: none;

      &::-webkit-details-marker {
        display: none;
      }
    }

    > p {
      margin-bottom: .ui-space(16px) [];
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
    }

    &[open] .dl-more__chevron {
      transform: rotate(-90deg);
    }
  }

  .dl-more__chevron {
    transform: rotate(90deg);
    transition: transform 0.18s;
  }

  .dl-hash {
    margin-bottom: .ui-space(14px) [];

    > div {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: .ui-control(32px) [];
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
    }

    .b_btn {
      min-height: .ui-control(32px) [];
      font-size: .ui-font(14px) [];
    }

    code {
      display: block;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: .ui-font(13px) [];
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
  }

  .dl-foot {
    margin-top: clamp(var(--ui-space-76, 76px), 8vw, var(--ui-space-112, 112px));
    padding: .ui-space(28px) [] 0 .ui-space(30px) [];
    background: var(--landing-deep);
    color: #e9e8ff;
    font-size: .ui-font(14px) [];

    nav,
    .dl-foot__filing {
      display: flex;
      flex-wrap: wrap;
      gap: 0 .ui-space(26px) [];
    }

    a,
    span {
      display: inline-flex;
      align-items: center;
      gap: .ui-space(6px) [];
      min-height: .ui-control(34px) [];
    }

    a:hover {
      text-decoration: underline;
      text-underline-offset: 4px;
    }

    a:focus-visible {
      outline-color: #fff;
    }
  }

  .dl-foot__filing {
    color: #d5d3fb;
    font-size: .ui-font(13px) [];
  }

  @media (max-width: 767px) {
    .dl-release {
      grid-template-columns: minmax(0, 1fr);
    }

    .dl-foot a {
      min-height: .ui-control(40px) [];
    }
  }
</style>
