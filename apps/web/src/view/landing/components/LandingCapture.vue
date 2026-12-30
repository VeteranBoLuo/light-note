<template>
  <section id="capture" class="landing-block" tabindex="-1">
    <div class="landing-wrap landing-capture">
      <div>
        <h2>{{ t('landing.capture.title') }}</h2>
        <p class="landing-lead landing-only-desktop">{{ t('landing.capture.lead') }}</p>
        <p class="landing-lead landing-only-mobile landing-only-android">{{ t('landing.capture.androidLead') }}</p>
        <p class="landing-lead landing-only-mobile landing-only-ios">{{ t('landing.capture.iosLead') }}</p>
        <div class="landing-capture__acts landing-only-desktop" @pointerenter="sideShots?.preload()">
          <BButton
            v-for="act in acts"
            :key="act.key"
            :class="['landing-capture__act', `is-${act.key}`]"
            :aria-pressed="active === act.key"
            @focus="sideShots?.preload()"
            @click="active = act.key"
          >
            <SvgIcon class="landing-capture__icon" :src="act.icon" size="22" aria-hidden="true" />
            <b>{{ act.title }}</b>
            <span>{{ act.desc }}</span>
          </BButton>
        </div>
        <div class="landing-capture__install landing-only-desktop">
          <a
            class="landing-btn is-primary landing-extension-store-link"
            :href="CHROME_WEB_STORE_URL"
            target="_blank"
            rel="noopener noreferrer"
            @click="actions.log('打开 Chrome 扩展商店')"
            >{{ t('landing.capture.install') }}</a
          >
          <a
            class="landing-link"
            :href="BROWSER_EXTENSION_LANDING_PATH"
            target="_blank"
            rel="noopener noreferrer"
            @click="actions.log('查看浏览器扩展完整介绍')"
            >{{ t('landing.capture.learnMore')
            }}<SvgIcon class="landing-link__arrow" :src="icon.arrow_right" size="18" aria-hidden="true"
          /></a>
        </div>
        <div class="landing-capture__privacy landing-only-desktop">
          <SvgIcon class="landing-capture__icon" :src="icon.settings.privacy" size="16" aria-hidden="true" />{{
            t('landing.capture.privacy')
          }}
        </div>
      </div>

      <figure class="landing-capture__browser landing-only-desktop">
        <div class="landing-capture__bar">
          <span>journal.example/reading</span><img src="/favicon.svg" alt="" width="18" height="18" />
        </div>
        <div class="landing-capture__page">
          <div class="landing-capture__article">
            <h3>{{ t('landing.capture.articleTitle') }}</h3>
            <img loading="lazy" :src="lakeImage" alt="" draggable="false" />
            <p>
              <mark>{{ t('landing.capture.articleMark') }}</mark
              >{{ t('landing.capture.articleText1') }}
            </p>
            <p>{{ t('landing.capture.articleText2') }}</p>
          </div>
          <div class="landing-capture__side">
            <LandingShots
              ref="sideShots"
              :items="acts"
              :active="active"
              :width="720"
              :height="1320"
              :source="extensionShot"
            />
          </div>
        </div>
      </figure>

      <figure class="landing-capture__share landing-only-mobile">
        <div class="landing-capture__sheet landing-only-android" aria-hidden="true">
          <p>
            <b>{{ t('landing.capture.sharePage') }}</b
            >openstreetmap.org
          </p>
          <small>{{ t('landing.capture.shareTo') }}</small>
          <ul>
            <li>
              <span><SvgIcon :src="icon.account.mail" size="21" /></span>{{ t('landing.capture.shareMail') }}
            </li>
            <li class="is-target">
              <span><img src="/favicon.svg" alt="" width="27" height="27" /></span>{{ t('landing.brandShort') }}
            </li>
            <li>
              <span><SvgIcon :src="icon.toolbox.copy" size="21" /></span>{{ t('landing.capture.shareCopy') }}
            </li>
            <li>
              <span><SvgIcon :src="icon.common.more" size="21" /></span>{{ t('landing.capture.shareMore') }}
            </li>
          </ul>
        </div>
        <div v-for="phone in phones" :key="phone.key" :class="['landing-phone', `landing-only-${phone.os}`]">
          <LandingShots :items="[phone]" :active="phone.key" :width="600" :height="1024" :source="phoneShot" />
        </div>
      </figure>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import lakeImage from '@/assets/img/browser-extension/demo/lake.webp';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { BROWSER_EXTENSION_LANDING_PATH, CHROME_WEB_STORE_URL } from '@/config/browserExtension.ts';
  import icon from '@/config/icon';
  import { useLandingActions } from '../landingActions.ts';
  import { useLandingShots } from '../landingShots.ts';
  import LandingShots from './LandingShots.vue';

  const { t } = useI18n();
  const actions = useLandingActions();
  const { extensionShot, phoneShot } = useLandingShots();
  const acts = computed(() =>
    (['bookmark', 'note', 'file'] as const).map((key) => ({
      key,
      icon: icon.resource[key],
      title: t(`landing.capture.${key}.title`),
      desc: t(`landing.capture.${key}.desc`),
      alt: t(`landing.capture.${key}.alt`),
    })),
  );
  const phones = computed(() => [
    { key: 'share', os: 'android', alt: t('landing.capture.shareAlt') },
    { key: 'quick', os: 'ios', alt: t('landing.capture.quickAddAlt') },
  ]);
  const active = ref('bookmark');
  const sideShots = ref<InstanceType<typeof LandingShots>>();
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-capture {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    align-items: center;
    gap: clamp(var(--ui-space-32, 32px), 5vw, var(--ui-space-72, 72px));
  }

  .landing-capture__acts {
    margin: .ui-space(28px) [] 0 .ui-space(26px) [];
    border-top: 1px solid var(--landing-line);
  }

  .landing-capture__act.b_btn {
    --landing-act: var(--landing-bookmark);

    display: grid;
    grid-template-columns: .ui-layout(30px) [] 1fr;
    gap: .ui-space(2px) [] .ui-space(14px) [];
    width: 100%;
    height: auto;
    padding: .ui-space(15px) [] .ui-space(12px) [];
    border: 0;
    border-bottom: 1px solid var(--landing-line);
    border-radius: 0;
    background: transparent;
    color: var(--landing-muted);
    text-align: left;
    white-space: normal;
    transition: background-color 0.16s;

    &.is-note {
      --landing-act: var(--landing-note);
    }

    &.is-file {
      --landing-act: var(--landing-file);
    }

    > .landing-capture__icon {
      grid-row: 1 / 3;
      margin-top: .ui-space(3px) [];
    }

    > b {
      font-size: .ui-font(17px) [];
      line-height: 1.7;
      transition: color 0.16s;
    }

    > span:last-child {
      grid-column: 2;
      font-size: .ui-font(15px) [];
      line-height: 1.6;
    }

    &:hover b {
      color: var(--landing-ink);
    }

    &[aria-pressed='true'] {
      background: var(--landing-canvas);
      box-shadow: inset 3px 0 0 var(--landing-act);

      > b {
        color: var(--landing-ink);
      }

      > .landing-capture__icon {
        color: var(--landing-act);
      }
    }
  }

  .landing-capture__install {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(12px) [] .ui-space(20px) [];
  }

  .landing-capture__privacy {
    display: flex;
    align-items: flex-start;
    gap: .ui-space(7px) [];
    margin-top: .ui-space(18px) [];
    color: var(--landing-muted);
    font-size: .ui-font(14px) [];
    line-height: 1.6;

    .landing-capture__icon {
      flex: none;
      margin-top: .ui-space(3px) [];
    }
  }

  .landing-capture__browser {
    overflow: hidden;
    border: 1px solid var(--landing-line);
    border-radius: 16px;
    background: var(--landing-card);
    box-shadow: var(--landing-float);
  }

  .landing-capture__bar {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
    height: .ui-control(42px) [];
    padding: 0 .ui-space(14px) [];
    border-bottom: 1px solid var(--landing-line);
    background: var(--landing-canvas);
    color: var(--landing-muted);
    font-size: .ui-font(13px) [];

    span {
      flex: 1;
      padding: .ui-space(3px) [] .ui-space(12px) [];
      border-radius: 8px;
      background: var(--landing-card);
    }
  }

  .landing-capture__page {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, var(--ui-layout-300, 300px));
  }

  .landing-capture__article {
    min-width: 0;
    padding: .ui-space(26px) [] .ui-space(24px) [];
    overflow: hidden;

    h3 {
      margin-bottom: .ui-space(16px) [];
      font-size: .ui-font(23px) [];
    }

    img {
      width: 100%;
      aspect-ratio: 16 / 9;
      border-radius: 10px;
      object-fit: cover;
    }

    p {
      margin-top: .ui-space(14px) [];
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
    }

    mark {
      padding: .ui-space(1px) [] 0;
      border-radius: 3px;
      background: rgba(91, 84, 229, 0.22);
      color: var(--landing-ink);
    }
  }

  .landing-capture__side {
    border-left: 1px solid var(--landing-line);
  }

  .landing-capture__share {
    padding: .ui-space(20px) [] .ui-space(18px) [] .ui-space(26px) [];
    border-radius: 24px;
    background: linear-gradient(160deg, var(--landing-sky), var(--landing-canvas));

    .landing-phone {
      width: min(82%, var(--ui-layout-272, 272px));
      margin: auto;
    }
  }

  /* 系统分享面板叠在手机上沿，表示「在别的应用里点分享，轻笺随即收到」。 */
  .landing-capture__sheet {
    position: relative;
    z-index: 1;
    margin-bottom: calc(-1 * var(--ui-space-34, 34px));
    padding: .ui-space(14px) [] .ui-space(16px) [] .ui-space(13px) [];
    border: 1px solid var(--landing-line);
    border-radius: 18px;
    background: var(--landing-card);
    box-shadow: var(--landing-lift);
    color: var(--landing-muted);
    font-size: .ui-font(13px) [];
    line-height: 1.5;

    p {
      padding-bottom: .ui-space(10px) [];
      border-bottom: 1px solid var(--landing-hair);
    }

    b {
      display: block;
      color: var(--landing-ink);
      font-size: .ui-font(15px) [];
    }

    small {
      display: block;
      margin: .ui-space(9px) [] 0 .ui-space(8px) [];
      font-size: .ui-font(13px) [];
    }

    ul {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      font-size: .ui-font(12.5px) [];
      text-align: center;
    }

    span {
      display: grid;
      place-items: center;
      width: .ui-layout(44px) [];
      height: .ui-control(44px) [];
      margin: 0 auto .ui-space(5px) [];
      border-radius: 13px;
      background: var(--landing-canvas);
    }

    .is-target {
      color: var(--landing-accent);
      font-weight: 700;

      span {
        background: var(--landing-soft);
        box-shadow:
          0 0 0 2px var(--landing-card),
          0 0 0 4px var(--button-primary-bg);
      }
    }
  }

  @media (max-width: 1080px) {
    .landing-capture__page {
      grid-template-columns: minmax(0, 1fr) minmax(0, var(--ui-layout-250, 250px));
    }
  }

  @media (max-width: 900px) {
    .landing-capture {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 767px) {
    .landing-capture {
      gap: .ui-space(24px) [];
    }
  }
</style>
