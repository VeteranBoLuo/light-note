<template>
  <div class="story">
    <h3>{{ s('title') }}</h3>
    <p>{{ s('body') }}</p>
    <p class="aside">{{ s('aside') }}</p>
  </div>
  <div class="panel">
    <h4>
      <SvgIcon :src="demoIcons.tag" size="23" />
      {{ s('tag') }}
      <small>{{ t('landing.demo.sample') }}</small>
    </h4>
    <div aria-live="polite">
      <p class="bubble">{{ s('q' + q) }}</p>
      <p class="answer">
        <SvgIcon :src="demoIcons.ai" size="18" />
        {{ s('a' + q) }}
      </p>
    </div>
    <details v-for="index in q ? [1] : [0, 1]" :key="q + '-' + index">
      <summary>
        <SvgIcon :src="index ? demoIcons.file : demoIcons.note" size="18" />
        {{ s('ref' + index) }}
        <SvgIcon :src="icon.arrow_right" size="16" />
      </summary>
      <p>{{ s('quote' + index) }}</p>
    </details>
    <BButton type="text" trailing-chevron @click="q = 1 - q">{{ s('follow') }}　{{ s('q' + (1 - q)) }}</BButton>
  </div>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { demoIcons } from '../landingDemo';
  import icon from '@/config/icon';
  const { t } = useI18n();
  const s = (key: string) => t('landing.demo.ask.' + key);
  const q = ref(0);
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .panel {
    font-size: .ui-font(15px) [];
    line-height: 1.7;
  }
  .bubble {
    width: fit-content;
    background: var(--landing-mist);
    border-radius: 14px 14px 3px 14px;
    padding: .ui-space(10px) [] .ui-space(15px) [];
    margin: .ui-space(18px) [] 0 0 auto;
  }
  .answer,
  summary {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
  }
  .answer {
    align-items: flex-start;
    padding: .ui-space(18px) [] 0;
  }
  .answer :first-child {
    margin-top: .ui-space(4px) [];
    color: var(--landing-accent);
    flex: none;
  }
  details {
    margin-bottom: .ui-space(8px) [];
    font-size: .ui-font(14px) [];
  }
  summary {
    list-style: none;
    cursor: pointer;
    padding: .ui-space(10px) [];
    border-radius: 10px;
    background: var(--landing-canvas);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary :last-child {
    margin-left: auto;
  }
  details[open] summary :last-child {
    transform: rotate(90deg);
  }
  details p {
    padding: .ui-space(8px) [];
    color: var(--landing-muted);
  }
  .panel .b_btn {
    text-align: left;
    margin-top: .ui-space(6px) [];
  }
</style>
