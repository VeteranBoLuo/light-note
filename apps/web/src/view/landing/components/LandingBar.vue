<template>
  <header :class="['landing-nav', { 'is-scrolled': scrolled }]">
    <div class="landing-wrap landing-nav__row">
      <slot name="before" />
      <a class="landing-nav__brand" :href="home" @click="jumpToSection($event, home.slice(1))">
        <img src="/favicon.svg" alt="" width="28" height="28" />{{ t('landing.brandShort') }}
      </a>
      <slot />
      <div class="landing-nav__tools">
        <slot name="tools" />
        <BButton
          class="landing-nav__tool"
          icon-only
          :aria-label="t('landing.nav.switchLanguage')"
          @click="switchLanguage"
        >
          {{ isChinese ? 'EN' : '中' }}
        </BButton>
        <BButton class="landing-nav__tool" icon-only :aria-label="t(themeLabel)" @click="switchTheme">
          <SvgIcon class="landing-only-day" :src="icon.navigation.moon" size="18" />
          <SvgIcon class="landing-only-night" :src="icon.navigation.sun" size="18" />
        </BButton>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { isPreferenceSaveCancelled, updatePreference } from '@/utils/savePreference';
  import { jumpToSection } from '../landingActions.ts';

  /** 官网与下载页共用的吸顶栏：品牌、语言和主题。home 写锚点时在页内跳转，写路径时按普通链接打开。 */
  defineProps<{ home: string }>();

  const { t, locale } = useI18n();
  const user = useUserStore();
  const isChinese = computed(() => locale.value.toLowerCase().startsWith('zh'));
  const themeLabel = computed(() => (user.currentTheme === 'night' ? 'landing.nav.toDay' : 'landing.nav.toNight'));

  function savePreference(patch: Record<string, string>) {
    updatePreference(patch).catch((error) => {
      if (!isPreferenceSaveCancelled(error)) message.warning(t('landing.navigation.unavailable'));
    });
  }
  const switchLanguage = () => savePreference({ lang: isChinese.value ? 'en-US' : 'zh-CN' });
  const switchTheme = () => savePreference({ theme: user.currentTheme === 'night' ? 'day' : 'night' });

  const scrolled = ref(false);
  const syncScrolled = () => (scrolled.value = window.scrollY > 8);
  onMounted(() => {
    syncScrolled();
    window.addEventListener('scroll', syncScrolled, { passive: true });
  });
  onBeforeUnmount(() => window.removeEventListener('scroll', syncScrolled));
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-nav {
    position: sticky;
    top: 0;
    z-index: 20;
    border-bottom: 1px solid transparent;
    background: var(--landing-nav);
    backdrop-filter: blur(14px);
    transition: border-color 0.2s;

    &.is-scrolled {
      border-color: var(--landing-line);
    }
  }

  .landing-nav__row {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    height: .ui-control(64px) [];
  }

  .landing-nav__brand {
    display: flex;
    align-items: center;
    gap: .ui-space(9px) [];
    min-height: .ui-control(44px) [];
    font-size: .ui-font(20px) [];
    font-weight: 700;
    white-space: nowrap;
  }

  .landing-nav__tools {
    display: flex;
    align-items: center;
    gap: .ui-space(4px) [];
    margin-left: auto;
  }

  .landing-nav__tool.b_btn {
    display: grid;
    place-items: center;
    width: .ui-layout(38px) [];
    height: .ui-control(38px) [];
    border-radius: 10px;
    background: transparent;
    color: var(--landing-muted);
    font-size: .ui-font(14px) [];
    font-weight: 700;

    &:hover {
      background: var(--landing-hover);
      color: var(--landing-ink);
    }
  }

  @media (max-width: 767px) {
    .landing-nav__row {
      height: .ui-control(56px) [];
    }

    .landing-nav__brand {
      font-size: .ui-font(18px) [];
    }

    .landing-nav__tool.b_btn {
      width: .ui-layout(40px) [];
      height: .ui-control(40px) [];
    }
  }

  @media (max-width: 374px) {
    .landing-nav__row {
      gap: .ui-space(4px) [];
    }

    .landing-nav__brand {
      gap: .ui-space(7px) [];
      font-size: .ui-font(16px) [];
    }

    .landing-nav__tools {
      gap: 0;
    }
  }
</style>
