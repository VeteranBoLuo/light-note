<template>
  <footer class="landing-footer">
    <div class="landing-wrap">
      <div class="landing-footer__links">
        <div>
          <a class="landing-footer__brand" href="#top" @click="jumpToSection($event, 'top')">
            <img src="/favicon.svg" alt="" width="28" height="28" />{{ t('landing.brandShort') }}
          </a>
          <p>{{ t('landing.footer.slogan') }}</p>
        </div>
        <div>
          <h3>{{ t('landing.footer.product') }}</h3>
          <ul>
            <li>
              <a
                :href="BROWSER_EXTENSION_LANDING_PATH"
                target="_blank"
                rel="noopener noreferrer"
                @click="actions.log('从官网页脚查看浏览器扩展介绍')"
                >{{ t('landing.footer.extension') }}</a
              >
            </li>
            <li>
              <a href="/download/android" @click="actions.leaveByLink">{{ t('landing.footer.android') }}</a>
            </li>
            <li>
              <a
                class="footer-store-link"
                href="/store"
                @pointerdown="actions.prefetchStore"
                @focus="actions.prefetchStore"
                @click="actions.openStore"
                >{{ t('entitlementStore.pageTitle') }}</a
              >
            </li>
          </ul>
        </div>
        <div>
          <h3>{{ t('landing.footer.support') }}</h3>
          <ul>
            <li>
              <a href="/helpCenter" @click="actions.leaveByLink">{{ t('landing.footer.help') }}</a>
            </li>
            <li>
              <a ref="contactLink" href="#" @click.prevent="contactVisible = true">{{ t('landing.footer.contact') }}</a>
            </li>
            <li><a href="https://github.com/VeteranBoLuo" target="_blank" rel="noopener noreferrer">GitHub</a></li>
          </ul>
        </div>
        <div>
          <h3>{{ t('landing.footer.about') }}</h3>
          <ul>
            <li v-for="[path, label] in DOCUMENTS" :key="path">
              <a :href="path" @click="actions.leaveByLink">{{ t(`landing.footer.${label}`) }}</a>
            </li>
          </ul>
        </div>
      </div>
      <div class="landing-footer__legal">
        <span>{{ t('landing.footer.copyright', { years: `2024–${new Date().getFullYear()}` }) }}</span>
        <span>{{ t('landing.footer.filingName', { name: WEBSITE_FILING_NAME }) }}</span>
        <a :href="MIIT_QUERY_URL" target="_blank" rel="noopener noreferrer">{{ WEBSITE_ICP_NUMBER }}</a>
        <a
          v-if="hasPublicSecurityFiling"
          class="public-security-filing-link"
          :href="PUBLIC_SECURITY_QUERY_URL"
          target="_blank"
          rel="noreferrer"
        >
          <img class="public-security-filing-badge" :src="PUBLIC_SECURITY_BADGE_PATH" alt="" width="18" height="18" />{{
            PUBLIC_SECURITY_FILING_NUMBER
          }}
        </a>
      </div>
    </div>
    <LandingContact v-model:visible="contactVisible" @sent="contactLink?.focus({ preventScroll: true })" />
  </footer>
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { BROWSER_EXTENSION_LANDING_PATH } from '@/config/browserExtension.ts';
  import {
    hasPublicSecurityFiling,
    MIIT_QUERY_URL,
    PUBLIC_SECURITY_BADGE_PATH,
    PUBLIC_SECURITY_FILING_NUMBER,
    PUBLIC_SECURITY_QUERY_URL,
    WEBSITE_FILING_NAME,
    WEBSITE_ICP_NUMBER,
  } from '@/config/siteCompliance.ts';
  import { jumpToSection, useLandingActions } from '../landingActions.ts';
  import LandingContact from './LandingContact.vue';

  const DOCUMENTS = [
    ['/about.html', 'aboutUs'],
    ['/legal/privacy-policy.html', 'privacy'],
    ['/legal/user-agreement.html', 'agreement'],
  ];
  const { t } = useI18n();
  const actions = useLandingActions();
  const contactVisible = ref(false);
  const contactLink = ref<HTMLAnchorElement | null>(null);
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-footer {
    position: relative;
    margin-top: calc(-1 * var(--ui-space-1, 1px));
    padding: .ui-space(44px) [] 0 .ui-space(34px) [];
    background: var(--landing-deep);
    color: #e9e8ff;
    font-size: .ui-font(15px) [];
  }

  .landing-footer__links {
    display: grid;
    grid-template-columns: 1.5fr repeat(3, 1fr);
    gap: .ui-space(28px) [] .ui-space(40px) [];

    p {
      margin-top: .ui-space(10px) [];
      color: #d5d3fb;
    }

    h3 {
      margin-bottom: .ui-space(8px) [];
      color: #c9c6fa;
      font-size: .ui-font(14px) [];
      font-weight: 700;
      letter-spacing: 0;
    }

    li a {
      display: inline-block;
      padding: .ui-space(4px) [] 0;
    }
  }

  a:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }

  a:focus-visible {
    outline-color: #fff;
  }

  .landing-footer__links .landing-footer__brand {
    display: inline-flex;
    align-items: center;
    gap: .ui-space(9px) [];
    color: #fff;
    font-size: .ui-font(20px) [];
    font-weight: 700;
    text-decoration: none;

    img {
      padding: .ui-space(3px) [];
      border-radius: 8px;
      background: #fff;
    }
  }

  .landing-footer__legal {
    display: flex;
    flex-wrap: wrap;
    gap: .ui-space(6px) [] .ui-space(22px) [];
    margin-top: .ui-space(34px) [];
    padding-top: .ui-space(20px) [];
    border-top: 1px solid rgba(255, 255, 255, 0.18);
    color: #d5d3fb;
    font-size: .ui-font(13.5px) [];

    a {
      display: inline-flex;
      align-items: center;
      gap: .ui-space(6px) [];
    }
  }

  @media (max-width: 900px) {
    .landing-footer__links {
      grid-template-columns: repeat(3, 1fr);

      > :first-child {
        grid-column: 1 / -1;
      }
    }
  }

  @media (max-width: 767px) {
    .landing-footer__links {
      gap: .ui-space(26px) [] .ui-space(16px) [];
    }

    .landing-footer__legal a {
      min-height: .ui-control(36px) [];
    }
  }
</style>
