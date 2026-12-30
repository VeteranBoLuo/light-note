<template>
  <LandingBar home="#top" :class="{ 'is-docked': docked }">
    <nav class="landing-nav__links" :aria-label="t('landing.nav.label')">
      <a
        v-for="section in SECTIONS"
        :key="section.id"
        :href="`#${section.id}`"
        :aria-current="current === section.id || undefined"
        @click="jumpToSection($event, section.id)"
        >{{ t(`landing.nav.${section.label}`) }}</a
      >
      <!-- 后端直出的 SEO 内容页，不走 SPA 路由。路径是 /helpCenter，/help 是应用内的 AI 助手路由。 -->
      <a href="/helpCenter" @click="actions.leaveByLink">{{ t('landing.nav.help') }}</a>
    </nav>
    <template #tools>
      <div class="landing-nav__dock" :inert="!docked">
        <BButton
          class="landing-btn is-outline is-small landing-nav__account landing-only-desktop"
          :disabled="pending"
          :aria-busy="activeAction === 'account' || undefined"
          @pointerdown="actions.prefetchAccount"
          @click="actions.openAccount()"
          >{{ t('landing.cta.account') }}</BButton
        >
        <BButton
          class="landing-btn is-primary is-small landing-nav__start"
          :disabled="pending"
          :aria-busy="activeAction === 'primary' || undefined"
          @pointerdown="actions.prefetchStart"
          @click="actions.start('landing_primary')"
          >{{ t('landing.cta.startShort') }}</BButton
        >
      </div>
      <a
        class="landing-btn is-small landing-nav__app landing-only-android"
        href="/download/android"
        target="_blank"
        rel="noopener noreferrer"
        ><SvgIcon :src="icon.cloudSpace.download" size="16" aria-hidden="true" />{{ t('landing.nav.getApp') }}</a
      >
    </template>
  </LandingBar>
</template>

<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { jumpToSection, useLandingActions } from '../landingActions.ts';
  import LandingBar from './LandingBar.vue';

  const { t } = useI18n();
  const actions = useLandingActions();
  const { activeAction, pending } = actions;

  const SECTIONS = [
    { id: 'gather', label: 'features' },
    { id: 'capture', label: 'extension' },
    { id: 'compare', label: 'compare' },
    { id: 'agent', label: 'agent' },
    { id: 'devices', label: 'download' },
  ];

  const docked = ref(false);
  const current = ref('');
  const observers: IntersectionObserver[] = [];

  onMounted(() => {
    // 首屏与末屏的按钮都滚出视野时才收进顶栏，任何时候只看到一组。
    const visible = new Map<Element, boolean>();
    const calls = document.querySelectorAll('[data-landing-cta]');
    const dockObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => visible.set(entry.target, entry.isIntersecting));
        docked.value = [...calls].every((call) => visible.get(call) === false);
      },
      { rootMargin: '-64px 0px 0px' },
    );
    calls.forEach((call) => dockObserver.observe(call));

    const sectionObserver = new IntersectionObserver(
      (entries) =>
        entries.forEach(({ isIntersecting, target }) => {
          if (isIntersecting) current.value = target.id;
          else if (current.value === target.id) current.value = '';
        }),
      { rootMargin: '-40% 0px -55%' },
    );
    document.querySelectorAll('.landing-block').forEach((section) => sectionObserver.observe(section));
    observers.push(dockObserver, sectionObserver);
  });

  onBeforeUnmount(() => observers.forEach((observer) => observer.disconnect()));
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-nav__links {
    display: flex;
    gap: .ui-space(2px) [];
    margin-left: .ui-space(20px) [];

    a {
      padding: .ui-space(7px) [] .ui-space(13px) [];
      border-radius: 9px;
      color: var(--landing-muted);
      font-size: .ui-font(15px) [];
      font-weight: 500;
      white-space: nowrap;

      &:hover {
        background: var(--landing-hover);
        color: var(--landing-ink);
      }

      &[aria-current] {
        color: var(--landing-accent);
      }
    }
  }

  .landing-nav__dock {
    display: flex;
    gap: .ui-space(8px) [];
    margin-right: .ui-space(10px) [];
    visibility: hidden;
    opacity: 0;
    transform: translateY(-4px);
    transition:
      opacity 0.2s,
      transform 0.2s,
      visibility 0.2s;

    .is-docked & {
      visibility: visible;
      opacity: 1;
      transform: none;
    }
  }

  /* 有链接导航时下载入口在「下载」里；窄屏没有导航，改在顶栏常驻。 */
  .landing-nav__app {
    display: none;
    gap: .ui-space(6px) [];
    padding: 0 .ui-space(13px) [] !important;
    background: var(--landing-soft);
    color: var(--landing-accent);
  }

  @media (max-width: 1080px) {
    .landing-nav__links {
      margin-left: .ui-space(4px) [];

      a {
        padding-inline: .ui-space(9px) [];
      }
    }

    /* 英文导航更长，这个宽度只收进主按钮。 */
    .landing-nav__account:lang(en) {
      display: none;
    }
  }

  @media (max-width: 960px) {
    .landing-nav__links a {
      padding-inline: .ui-space(6px) [];
    }
  }

  @media (max-width: 900px) {
    .landing-nav__links {
      display: none;
    }

    .landing-nav__app {
      display: inline-flex;
    }
  }

  @media (max-width: 767px) {
    /* Android 手机的主操作是下载：滚动后只突出下载入口，不再并排显示「开始使用」。 */
    html:not([data-landing-os='ios']) .landing-nav__dock {
      display: none;
    }

    html:not([data-landing-os='ios']) .is-docked .landing-nav__app {
      background: var(--button-primary-bg);
      color: #fff;
    }
  }

  @media (max-width: 374px) {
    .landing-nav__app {
      padding: 0 .ui-space(10px) [] !important;

      > :first-child {
        display: none;
      }
    }
  }
</style>
