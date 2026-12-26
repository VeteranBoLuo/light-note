<template>
  <section class="landing-end">
    <LandingScene id="landing-end-scene" class="landing-end__scene" sun />
    <div class="landing-end__water" aria-hidden="true"></div>
    <div class="landing-wrap landing-end__wrap">
      <div>
        <h2>{{ t('landing.end.title') }}</h2>
        <p class="landing-lead">{{ t('landing.end.lead') }}</p>
        <LandingCta place="final" />
      </div>
      <LandingBoat class="landing-end__boat" />
    </div>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import LandingBoat from './LandingBoat.vue';
  import LandingCta from './LandingCta.vue';
  import LandingScene from './LandingScene.vue';

  const { t } = useI18n();
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  /* 山、湖和纸船，湖水一直延伸到页脚。 */
  .landing-end {
    position: relative;
    margin-top: clamp(var(--ui-space-84, 84px), 10vw, var(--ui-space-128, 128px));
    overflow: hidden;
    background: linear-gradient(var(--landing-bg), var(--landing-sky) 60%);
  }

  .landing-end__scene {
    bottom: 150px;
    height: .ui-layout(400px) [];
  }

  .landing-end__water {
    position: absolute;
    inset: auto 0 0;
    height: .ui-layout(150px) [];
    background: linear-gradient(var(--landing-water), var(--landing-deep));
  }

  .landing-end__wrap {
    position: relative;
    z-index: 1;
    min-height: .ui-layout(560px) [];
    padding-top: .ui-space(88px) [];
  }

  h2 {
    font-size: clamp(var(--ui-font-32, 32px), 3.7vw, var(--ui-font-60, 60px));
    white-space: pre-line;
  }

  .landing-lead {
    margin: .ui-space(16px) [] 0 .ui-space(30px) [];
    /* 文字压在山形上，次要色在浅色主题里看不清。 */
    color: var(--landing-ink);
    font-size: .ui-font(18px) [];
  }

  .landing-end__boat {
    position: absolute;
    right: max(var(--landing-gutter), 4%);
    bottom: 44px;
    width: clamp(var(--ui-layout-300, 300px), 31vw, var(--ui-layout-430, 430px));
  }

  /* 平板宽度时标题会压到太阳，把远景左移。 */
  @media (min-width: 768px) and (max-width: 1100px) {
    .landing-end__scene {
      transform: translateX(-61%);
    }
  }

  @media (max-width: 767px) {
    .landing-end__wrap {
      min-height: .ui-layout(640px) [];
      padding-top: .ui-space(64px) [];
    }

    .landing-end__boat {
      right: auto;
      bottom: 56px;
      left: 50%;
      width: min(74vw, var(--ui-layout-300, 300px));
      transform: translateX(-50%);
    }
  }
</style>
