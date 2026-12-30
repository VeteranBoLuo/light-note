<template>
  <section class="landing-hero">
    <LandingScene id="landing-hero-scene" />
    <div class="landing-wrap landing-hero__wrap">
      <div class="landing-hero__pitch">
        <div>
          <h1 class="hero-title">
            {{ t('landing.hero.title') }}
            <em>{{ t('landing.hero.titleAccent') }}</em>
          </h1>
          <p class="landing-hero__lead landing-phrases">{{ t('landing.hero.lead') }}</p>
        </div>
        <div class="landing-hero__start">
          <LandingCta place="hero" />
          <small class="landing-only-desktop">{{ t('landing.hero.hint') }}</small>
          <small class="landing-phrases landing-only-mobile landing-only-android">
            {{
              t('landing.hero.androidHint', {
                size: formatFileSize(ANDROID_RELEASE.fileSizeBytes),
                version: ANDROID_RELEASE.minAndroidVersion,
              })
            }}
          </small>
          <small class="landing-phrases landing-only-mobile landing-only-ios">{{ t('landing.hero.iosHint') }}</small>
        </div>
      </div>

      <BTabs
        v-model:active-tab="desktopView"
        class="landing-tabs landing-hero__tabs landing-only-desktop"
        variant="solid"
        :options="desktopTabs"
        :aria-label="t('landing.hero.previewLabel')"
        @pointerenter="desktopShots?.preload()"
        @focusin="desktopShots?.preload()"
      >
        <template #label="{ tab }">
          <SvgIcon :src="VIEW_ICONS[tab.key!]" size="28" aria-hidden="true" />
          <span>
            <b>{{ tab.label }}</b>
            <small>{{ tab.key === 'search' ? t('landing.search.desc') : t(`landing.hero.${tab.key}.desc`) }}</small>
          </span>
        </template>
      </BTabs>
      <div v-show="desktopView !== 'search'" class="landing-hero__window landing-only-desktop">
        <LandingShots
          ref="desktopShots"
          :items="desktopViews"
          :active="desktopView"
          :width="1800"
          :height="862"
          :source="desktopShot"
        />
      </div>

      <BTabs
        v-model:active-tab="phoneView"
        class="landing-tabs landing-hero__tabs landing-only-mobile"
        variant="solid"
        :options="phoneTabs"
        :aria-label="t('landing.hero.phonePreviewLabel')"
      />
      <LandingSearch :class="{ 'hide-wide': desktopView !== 'search', 'hide-narrow': phoneView !== 'search' }" />
      <div v-show="phoneView !== 'search'" class="landing-phone landing-hero__phone landing-only-mobile">
        <LandingShots :items="phoneViews" :active="phoneView" :width="600" :height="1248" :source="phoneShot" />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { ANDROID_RELEASE, formatFileSize } from '@/config/androidRelease.ts';
  import icon from '@/config/icon';
  import { useLandingShots } from '../landingShots.ts';
  import LandingSearch from './LandingSearch.vue';
  import LandingCta from './LandingCta.vue';
  import LandingScene from './LandingScene.vue';
  import LandingShots from './LandingShots.vue';

  const { t } = useI18n();
  const { desktopShot, phoneShot } = useLandingShots();
  const VIEW_ICONS: Record<string, string> = {
    search: icon.resource.centerEmblem,
    bookmark: icon.resource.bookmarkEmblem,
    notes: icon.noteTree.libraryEmblem,
    files: icon.resource.cloudEmblem,
    tasks: icon.todoWorkspace.emblem,
  };
  const views = (keys: string[]) =>
    keys.map((key) => ({ key, label: t(`landing.hero.${key}.name`), alt: t(`landing.hero.${key}.alt`) }));
  const desktopViews = computed(() => views(['bookmark', 'notes', 'files', 'tasks']));
  const phoneViews = computed(() => views(['today', 'library', 'mtasks', 'community']));
  const desktopTabs = computed(() => [{ key: 'search', label: t('landing.search.name') }, ...desktopViews.value]);
  const phoneTabs = computed(() => [{ key: 'search', label: t('landing.search.mobile') }, ...phoneViews.value]);
  const desktopView = ref('search');
  const phoneView = ref('search');
  const desktopShots = ref<InstanceType<typeof LandingShots>>();
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-hero {
    position: relative;
    /* 天空延伸到透明的吸顶导航背后。 */
    margin-top: calc(-1 * var(--ui-space-64, 64px));
    padding: .ui-space(116px) [] 0 .ui-space(92px) [];
    overflow: hidden;
    background: linear-gradient(var(--landing-bg) 90px, var(--landing-sky) 74%);

    &::after {
      content: '';
      position: absolute;
      inset: auto 0 0;
      height: .ui-layout(150px) [];
      background: linear-gradient(transparent, var(--landing-bg));
    }
  }

  .landing-hero__wrap {
    position: relative;
    z-index: 1;
  }

  .landing-hero__pitch {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: .ui-space(32px) [] .ui-space(48px) [];
  }

  h1 {
    font-size: clamp(var(--ui-font-36, 36px), 4.3vw, var(--ui-font-60, 60px));
    font-weight: 750;
    letter-spacing: -0.02em;
    line-height: 1.18;
  }

  h1 em {
    color: var(--landing-accent);
    font-style: normal;
  }

  .landing-hero__lead {
    margin-top: .ui-space(14px) [];
    color: var(--landing-muted);
    font-size: .ui-font(18px) [];
  }

  .landing-hero__start {
    display: grid;
    flex: none;
    justify-items: end;
    gap: .ui-space(10px) [];

    small {
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
    }
  }

  .landing-hero__tabs.landing-tabs {
    margin: .ui-space(34px) [] 0 .ui-space(12px) [];
  }

  @media (min-width: 768px) {
    .landing-hero__tabs.landing-tabs {
      padding: .ui-space(5px) [];
      border-radius: 18px;

      :deep(.tab) {
        justify-content: flex-start;
        min-height: .ui-control(60px) [];
        padding: .ui-space(8px) [] .ui-space(16px) [];
        border-radius: 13px;

        > span {
          display: flex;
          align-items: center;
          gap: .ui-space(12px) [];
          min-width: 0;
        }
      }

      b,
      small {
        display: block;
      }

      b {
        color: var(--landing-ink);
        font-size: .ui-font(16px) [];
        font-weight: 700;
        line-height: 1.4;
      }

      small {
        color: var(--landing-muted);
        font-size: .ui-font(13.5px) [];
        font-weight: 400;
        line-height: 1.45;
        white-space: nowrap;
      }

      :deep(.is-active) b {
        color: var(--landing-accent);
      }
    }
  }

  .landing-hero__window {
    padding: .ui-space(7px) [];
    border: 1px solid var(--landing-bezel-line);
    border-radius: 20px;
    background: var(--landing-bezel);
    box-shadow: var(--landing-float);

    .landing-shots {
      border-radius: 14px;
    }
  }

  .landing-hero__phone {
    width: min(66vw, var(--ui-layout-264, 264px));
    margin: auto;
  }

  @media (max-width: 1180px) {
    .landing-hero__tabs.landing-tabs {
      :deep(.tab) {
        padding-inline: .ui-space(12px) [];
      }

      small {
        font-size: .ui-font(13px) [];
      }
    }
  }

  @media (max-width: 1080px) {
    .landing-hero__pitch {
      flex-direction: column;
      align-items: flex-start;
    }

    .landing-hero__start {
      justify-items: start;
    }
  }

  @media (min-width: 768px) and (max-width: 1150px) {
    .landing-hero__tabs.landing-tabs {
      :deep(.tab) {
        justify-content: center;
        min-height: .ui-control(52px) [];
      }

      small {
        display: none;
      }
    }
  }

  @media (max-width: 767px) {
    .landing-hero {
      margin-top: calc(-1 * var(--ui-space-56, 56px));
      padding: .ui-space(84px) [] 0 .ui-space(56px) [];
    }

    .landing-hero__pitch {
      gap: .ui-space(22px) [];
    }

    .landing-hero__lead {
      font-size: .ui-font(16px) [];
    }

    .landing-hero__start {
      width: 100%;

      small {
        line-height: 1.55;
      }
    }

    h1 em {
      display: block;
    }

    .landing-hero__tabs.landing-tabs {
      /* 窄屏英文按文字长短分配宽度。 */
      grid-auto-columns: minmax(0, auto);
      margin: .ui-space(28px) [] 0 .ui-space(14px) [];

      :deep(.tab) {
        padding-inline: .ui-space(4px) [];
      }
    }
  }

  @media (min-width: 768px) {
    .hide-wide {
      display: none;
    }
  }
  @media (max-width: 767px) {
    .hide-narrow {
      display: none;
    }
    .landing-hero__tabs.landing-tabs :deep(.tab) {
      padding-inline: .ui-space(2px) [];
      font-size: .ui-font(13px) [];
    }
  }
  @media (max-width: 380px) {
    .landing-hero__tabs.landing-tabs:lang(en) {
      gap: .ui-space(2px) [];
      grid-template-columns: 1fr 0.9fr 1fr 0.86fr 1.5fr;
    }
    .landing-hero__tabs.landing-tabs:lang(en) :deep(.tab) {
      font-size: .ui-font(11px) [];
    }
    .landing-hero__tabs.landing-tabs :deep(.tab) {
      font-size: .ui-font(12px) [];
      padding-inline: 0;
    }
  }
  .landing-hero__lead.landing-phrases {
    word-break: normal;
    text-wrap: pretty;
  }
  .landing-hero__tabs.landing-tabs small {
    font-size: .ui-font(13px) [];
  }
  @media (min-width: 1151px) {
    .landing-hero__tabs.landing-tabs :deep(.tab) {
      padding-inline: .ui-space(10px) [];
    }
  }
</style>
