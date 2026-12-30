<template>
  <section id="compare" class="landing-block" tabindex="-1">
    <div class="landing-wrap">
      <h2>
        {{ c('title') }}
        <em>{{ c('accent') }}</em>
      </h2>
      <p class="landing-lead">{{ c('lead') }}</p>
      <div class="pairs">
        <div class="head" aria-hidden="true">
          <span />
          <div class="before">
            <SvgIcon :src="icon.common.time" size="21" />
            {{ c('before') }}
            <small>{{ c('scattered') }}</small>
          </div>
          <div class="after">
            <img src="/favicon.svg" width="28" height="28" alt="" />
            {{ c('after') }}
            <small>{{ c('together') }}</small>
          </div>
        </div>
        <article v-for="key in rows" :key="key">
          <h3>
            <SvgIcon :src="demoIcons[key]" size="30" aria-hidden="true" />
            {{ c(key + '.name') }}
          </h3>
          <div class="before">
            <strong>{{ c('before') }}</strong>
            <b>{{ c(key + '.problem') }}</b>
            <p>{{ c(key + '.detail') }}</p>
          </div>
          <div class="after">
            <strong>
              <img src="/favicon.svg" width="18" height="18" alt="" />
              {{ c('after') }}
            </strong>
            <b>{{ c(key + '.benefit') }}</b>
            <p>{{ c(key + '.result') }}</p>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { demoIcons } from '../landingDemo';
  import icon from '@/config/icon';
  const { t } = useI18n();
  const c = (key: string) => t('landing.compare.' + key);
  const rows = ['center', 'todo', 'tag', 'bookmark', 'file'] as const;
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  h2 em {
    color: var(--landing-accent);
    font-style: normal;
  }
  .pairs {
    margin-top: .ui-space(32px) [];
  }
  .head,
  article {
    display: grid;
    grid-template-columns: 16% 41% 43%;
  }
  .head > div,
  h3,
  strong {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
  }
  .head > div,
  article > div {
    padding: .ui-space(20px) [] .ui-space(24px) [];
    min-width: 0;
  }
  .head > div {
    font-size: .ui-font(21px) [];
    font-weight: 700;
    border-radius: 20px 20px 0 0;
  }
  .head small {
    font-size: .ui-font(14px) [];
    color: var(--landing-muted);
    font-weight: 400;
  }
  .head .before {
    background: var(--landing-hair);
  }
  .head .after {
    background: var(--landing-track);
  }
  .before {
    background: var(--landing-canvas);
    margin-right: .ui-space(14px) [];
    color: var(--landing-muted);
  }
  .after {
    background: var(--landing-mist);
    color: var(--landing-accent);
  }
  h3,
  b {
    font-size: .ui-font(17px) [];
    line-height: 1.5;
  }
  article > div {
    display: flex;
    flex-direction: column;
    justify-content: center;
    border-top: .ui-space(1px) [] solid var(--landing-line);
  }
  article:last-child > div {
    border-radius: 0 0 20px 20px;
  }
  article p {
    font-size: .ui-font(14px) [];
    color: var(--landing-muted);
    margin-top: .ui-space(5px) [];
    line-height: 1.6;
  }
  @media (min-width: 768px) {
    strong {
      position: absolute;
      clip-path: inset(50%);
    }
  }
  @media (max-width: 1199px) {
    .head small {
      display: none;
    }
    .head > div,
    article > div {
      padding: .ui-space(16px) [];
    }
    h3 {
      flex-direction: column;
      justify-content: center;
      font-size: .ui-font(15px) [];
    }
  }
  @media (max-width: 767px) {
    .pairs {
      margin-top: .ui-space(24px) [];
      display: grid;
      gap: .ui-space(24px) [];
    }
    .head {
      display: none;
    }
    article {
      display: block;
    }
    h3 {
      flex-direction: row;
      justify-content: flex-start;
      margin-bottom: .ui-space(10px) [];
      font-size: .ui-font(17px) [];
    }
    article > div {
      margin: 0;
      padding: .ui-space(14px) [] .ui-space(16px) [];
    }
    article .before,
    article:last-child .before {
      border-radius: 15px 15px 0 0;
      border: none;
    }
    article .after,
    article:last-child .after {
      border-radius: 0 0 15px 15px;
    }
    strong {
      font-size: .ui-font(13px) [];
      gap: .ui-space(6px) [];
      margin-bottom: .ui-space(4px) [];
    }
    b {
      font-size: .ui-font(15px) [];
    }
    article p {
      font-size: .ui-font(13px) [];
    }
  }
</style>
