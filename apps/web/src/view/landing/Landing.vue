<template>
  <div id="top" class="landing" tabindex="-1">
    <LandingNav />
    <main>
      <LandingHero />
      <LandingGather />
      <LandingCapture />
      <LandingAgent />
      <LandingDevices />
      <LandingCompare />
      <LandingFaq />
      <LandingEnd />
    </main>
    <LandingFooter />

    <Transition name="landing-navigation-status">
      <div v-if="feedbackVisible" class="landing-navigation-feedback" role="status" aria-live="polite">
        <SvgIcon
          class="landing-navigation-feedback__spinner"
          :src="icon.message.loading"
          size="22"
          aria-hidden="true"
        />
        <div>
          <strong>{{ feedbackTitle }}</strong>
          <span v-if="feedbackDetailed">{{ t('landing.navigation.hint') }}</span>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
  // 共用样式必须先于各区块组件加载，区块内的同级规则才能覆盖它。
  import './landing.less';
  import { onMounted } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useDocumentScrollRestore } from '@/composables/useDocumentScrollRestore';
  import { bookmarkStore } from '@/store';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { applyLandingPlatform } from '@/config/landingPlatform.ts';
  import { resolveLightNoteRuntime } from '@/utils/appRuntime.ts';
  import { markMobileLandingVisited } from '@/utils/mobileLandingVisit.ts';
  import LandingAgent from './components/LandingAgent.vue';
  import LandingCapture from './components/LandingCapture.vue';
  import LandingCompare from './components/LandingCompare.vue';
  import LandingDevices from './components/LandingDevices.vue';
  import LandingEnd from './components/LandingEnd.vue';
  import LandingFaq from './components/LandingFaq.vue';
  import LandingFooter from './components/LandingFooter.vue';
  import LandingGather from './components/LandingGather.vue';
  import LandingHero from './components/LandingHero.vue';
  import LandingNav from './components/LandingNav.vue';
  import { provideLandingActions } from './landingActions.ts';

  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const { feedbackVisible, feedbackDetailed, feedbackTitle } = provideLandingActions();

  // 首次访问由 head 内联脚本提前写入；开发环境与应用内跳转到官网时在这里补上。
  applyLandingPlatform();

  useDocumentScrollRestore();

  onMounted(() => {
    // 首次访问完整官网后，再次输入官网首页会由应用入口直达今日。
    if (bookmark.isMobile && resolveLightNoteRuntime() === 'browser') markMobileLandingVisited();
  });
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-navigation-feedback {
    position: fixed;
    bottom: max(24px, calc(env(safe-area-inset-bottom) + 16px));
    left: 50%;
    z-index: 120;
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    width: max-content;
    max-width: min(var(--ui-layout-430, 430px), calc(100vw - var(--ui-layout-32, 32px)));
    min-height: .ui-control(56px) [];
    padding: .ui-space(10px) [] .ui-space(20px) [] .ui-space(10px) [] .ui-space(16px) [];
    border: 1px solid var(--landing-line);
    border-radius: 16px;
    background: var(--landing-card);
    box-shadow: var(--landing-float);
    line-height: 1.5;
    transform: translateX(-50%);
    pointer-events: none;

    strong,
    span {
      display: block;
    }

    strong {
      font-size: .ui-font(14px) [];
    }

    span {
      color: var(--landing-muted);
      font-size: .ui-font(12px) [];
    }
  }

  .landing-navigation-feedback__spinner {
    flex: none;
    color: var(--landing-accent);
    animation: landing-spin 0.8s linear infinite;
  }

  .landing-navigation-status-enter-active,
  .landing-navigation-status-leave-active {
    transition:
      opacity 0.18s,
      transform 0.18s;
  }

  .landing-navigation-status-enter-from,
  .landing-navigation-status-leave-to {
    opacity: 0;
    transform: translate(-50%, 8px);
  }
</style>
