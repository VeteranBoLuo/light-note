<template>
  <section id="devices" class="landing-block" tabindex="-1">
    <div class="landing-wrap landing-devices">
      <div class="landing-devices__phones landing-only-desktop">
        <div v-for="phone in phones" :key="phone.key" class="landing-phone">
          <LandingShots :items="[phone]" :active="phone.key" :width="600" :height="1248" :source="phoneShot" />
        </div>
      </div>
      <div>
        <h2>{{ t('landing.devices.title') }}</h2>
        <p class="landing-lead">{{ t('landing.devices.lead') }}</p>
        <ul class="landing-devices__ways">
          <li class="landing-only-desktop">
            <SvgIcon class="landing-devices__icon" :src="icon.pwa.desktop" size="22" aria-hidden="true" />
            <div>
              <b>{{ t('landing.devices.desktop.title') }}</b>
              <p>{{ t('landing.devices.desktop.desc') }}</p>
            </div>
            <BButton class="landing-link" type="text" @click="startInstall('landing')">{{
              t('landing.devices.desktop.action')
            }}</BButton>
          </li>
          <li>
            <SvgIcon class="landing-devices__icon" :src="icon.pwa.android" size="22" aria-hidden="true" />
            <div>
              <b>{{ t('landing.devices.android.title') }}</b>
              <p>{{ t('landing.devices.android.desc', { version: ANDROID_RELEASE.minAndroidVersion }) }}</p>
            </div>
            <a class="landing-link" href="/download/android" @click="actions.leaveByLink">{{
              t('landing.devices.android.action')
            }}</a>
          </li>
          <li class="landing-devices__ios">
            <SvgIcon class="landing-devices__icon" :src="icon.pwa.ios" size="22" aria-hidden="true" />
            <div>
              <b>{{ t('landing.devices.ios.title') }}</b>
              <p>{{ t('landing.devices.ios.desc') }}</p>
            </div>
            <BButton class="landing-link" type="text" @click="openGuide('landing', 'ios')">{{
              t('landing.devices.ios.action')
            }}</BButton>
          </li>
          <li>
            <SvgIcon
              class="landing-devices__icon"
              :src="icon.navigation.browserExtension"
              size="22"
              aria-hidden="true"
            />
            <div>
              <b>{{ t('landing.devices.extension.title') }}</b>
              <p>{{ t('landing.devices.extension.desc') }}</p>
            </div>
            <a
              class="landing-link"
              :href="BROWSER_EXTENSION_LANDING_PATH"
              target="_blank"
              rel="noopener noreferrer"
              @click="actions.log('查看浏览器扩展完整介绍')"
              >{{ t('landing.devices.extension.action') }}</a
            >
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { usePwaInstall } from '@/composables/usePwaInstall';
  import { ANDROID_RELEASE } from '@/config/androidRelease.ts';
  import { BROWSER_EXTENSION_LANDING_PATH } from '@/config/browserExtension.ts';
  import icon from '@/config/icon';
  import { useLandingActions } from '../landingActions.ts';
  import { useLandingShots } from '../landingShots.ts';
  import LandingShots from './LandingShots.vue';

  const { t } = useI18n();
  const { openGuide, startInstall } = usePwaInstall();
  const { phoneShot } = useLandingShots();
  const actions = useLandingActions();
  const phones = computed(() => ['today', 'library'].map((key) => ({ key, alt: t(`landing.hero.${key}.alt`) })));
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-devices {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: center;
    gap: clamp(var(--ui-space-32, 32px), 6vw, var(--ui-space-88, 88px));
  }

  .landing-devices__phones {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .ui-space(28px) [];
    height: .ui-layout(510px) [];
    border-radius: 24px;
    background: linear-gradient(160deg, var(--landing-sky), var(--landing-canvas));

    .landing-phone {
      width: min(42%, var(--ui-layout-216, 216px));

      &:first-child {
        transform: translateY(-16px);
      }

      &:last-child {
        transform: translateY(16px);
      }
    }
  }

  .landing-devices__ways {
    display: flex;
    flex-direction: column;
    margin-top: .ui-space(26px) [];
    border-top: 1px solid var(--landing-line);

    li {
      display: grid;
      grid-template-columns: .ui-layout(26px) [] 1fr auto;
      align-items: center;
      gap: 0 .ui-space(14px) [];
      padding: .ui-space(15px) [] 0;
      border-bottom: 1px solid var(--landing-line);

      > .landing-devices__icon {
        color: var(--landing-accent);
      }
    }

    b {
      display: block;
      font-size: .ui-font(16px) [];
    }

    p {
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
      line-height: 1.6;
    }

    .landing-link {
      justify-content: flex-end;
      height: auto;
      min-width: .ui-layout(44px) [];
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

  @media (max-width: 900px) {
    .landing-devices {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 767px) {
    html[data-landing-os='ios'] .landing-devices__ios {
      order: -1;
    }
  }
</style>
