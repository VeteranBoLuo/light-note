<template>
  <section id="install" class="landing-block landing-only-android dl-steps" tabindex="-1">
    <div class="landing-wrap">
      <h2>{{ t('download.steps.title') }}</h2>
      <ol>
        <li v-for="(step, index) in STEPS" :key="step">
          <div class="dl-steps__picture" aria-hidden="true">
            <div v-if="step === 'open'" class="dl-steps__card dl-steps__file">
              <i><SvgIcon :src="icon.pwa.android" size="22" /></i>
              <div>
                <b>light-note-{{ ANDROID_RELEASE.versionName }}.apk</b>
                <small>{{ t('download.steps.open.done', { size: APK_SIZE }) }}</small>
              </div>
              <SvgIcon class="dl-steps__done" :src="icon.pwa.check" size="22" />
            </div>
            <div v-else-if="step === 'allow'" class="dl-steps__card dl-steps__allow">
              <small>{{ t('download.steps.allow.setting') }}</small>
              <div>{{ t('download.steps.allow.option') }}<i></i></div>
            </div>
            <div v-else class="dl-steps__desk">
              <span v-for="cell in 8" :key="cell"
                ><img v-if="cell === 2" src="/icon-192.png" alt="" width="50" height="50"
              /></span>
            </div>
          </div>
          <h3
            ><span>{{ index + 1 }}</span
            >{{ t(`download.steps.${step}.title`) }}</h3
          >
          <p>{{ t(`download.steps.${step}.desc`) }}</p>
        </li>
      </ol>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { ANDROID_RELEASE } from '@/config/androidRelease.ts';
  import icon from '@/config/icon';
  import { APK_SIZE } from '../downloadPackage.ts';

  const { t } = useI18n();
  const STEPS = ['open', 'allow', 'launch'] as const;
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  ol {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: .ui-space(24px) [];
    margin: .ui-space(30px) [] 0 0;
    padding: 0;
    list-style: none;
  }

  h3 {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
    margin-top: .ui-space(18px) [];
    font-size: .ui-font(18px) [];
    font-weight: 700;

    > span {
      display: grid;
      flex: none;
      place-items: center;
      width: .ui-layout(26px) [];
      height: .ui-layout(26px) [];
      border-radius: 50%;
      background: var(--landing-soft);
      color: var(--landing-accent);
      font-size: .ui-font(14px) [];
      letter-spacing: 0;
    }
  }

  li > p {
    margin-top: .ui-space(6px) [];
    color: var(--landing-muted);
    font-size: .ui-font(15px) [];
  }

  small {
    display: block;
    color: var(--landing-muted);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
  }

  .dl-steps__picture {
    display: grid;
    place-items: center;
    height: .ui-layout(188px) [];
    padding: 0 .ui-space(24px) [];
    border-radius: 20px;
    background: linear-gradient(160deg, var(--landing-sky), var(--landing-canvas));
  }

  .dl-steps__card {
    width: 100%;
    max-width: .ui-layout(290px) [];
    padding: .ui-space(15px) [] .ui-space(16px) [];
    border-radius: 14px;
    background: var(--landing-card);
    box-shadow: var(--landing-lift);
  }

  .dl-steps__file {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: .ui-space(12px) [];

    i {
      display: grid;
      place-items: center;
      width: .ui-layout(38px) [];
      height: .ui-layout(38px) [];
      border-radius: 10px;
      background: var(--landing-yes-bg);
      color: var(--landing-yes);
    }

    b {
      display: block;
      overflow: hidden;
      font-size: .ui-font(14px) [];
      font-weight: 700;
      line-height: 1.5;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .dl-steps__done {
    color: var(--landing-yes);
  }

  .dl-steps__allow {
    div {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .ui-space(12px) [];
      margin-top: .ui-space(3px) [];
      font-size: .ui-font(15px) [];
      font-weight: 700;
      line-height: 1.4;
    }

    i {
      position: relative;
      flex: none;
      width: .ui-layout(44px) [];
      height: .ui-layout(26px) [];
      border-radius: 13px;
      background: var(--button-primary-bg);

      &::after {
        content: '';
        position: absolute;
        top: 3px;
        right: 3px;
        width: .ui-layout(20px) [];
        height: .ui-layout(20px) [];
        border-radius: 50%;
        background: #fff;
      }
    }
  }

  .dl-steps__desk {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, .ui-layout(50px) []));
    justify-content: center;
    gap: .ui-space(14px) [] .ui-space(18px) [];
    width: 100%;

    span {
      aspect-ratio: 1;
      border-radius: 14px;
      background: var(--landing-card);
      opacity: 0.62;
    }

    span:nth-child(2) {
      box-shadow:
        0 0 0 3px var(--landing-tab-line),
        var(--landing-lift);
      opacity: 1;
    }

    img {
      width: 100%;
      height: 100%;
      border-radius: 14px;
    }
  }

  html[data-landing-client='app'] .dl-steps {
    display: none;
  }

  @media (max-width: 767px) {
    ol {
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(26px) [];
      margin-top: .ui-space(22px) [];
    }

    /* 先看标题和说明，示意图放在下面，与文字左对齐。 */
    li {
      display: flex;
      flex-direction: column;
    }

    h3 {
      gap: .ui-space(14px) [];
      margin: 0;
      font-size: .ui-font(17px) [];
    }

    li > p {
      margin-top: .ui-space(4px) [];
    }

    li > p,
    .dl-steps__picture {
      margin-left: .ui-space(40px) [];
    }

    .dl-steps__picture {
      order: 1;
      height: .ui-layout(128px) [];
      margin-top: .ui-space(12px) [];
      padding: 0 .ui-space(16px) [];
    }

    .dl-steps__desk {
      grid-template-columns: repeat(4, minmax(0, .ui-layout(44px) []));
      gap: .ui-space(12px) [] .ui-space(16px) [];
    }
  }
</style>
