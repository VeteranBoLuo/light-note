<template>
  <div class="writing">
    <h4>
      <SvgIcon :src="demoIcons.note" size="22" aria-hidden="true" />
      {{ s('note') }}
      <small>{{ t('landing.demo.sample') }}</small>
    </h4>
    <p class="passage">
      <mark>{{ applied ? s(active + '.text') : s('source') }}</mark>
    </p>
    <BTabs
      v-model:active-tab="active"
      :options="verbs"
      :aria-label="s('name')"
      variant="solid"
      class="landing-tabs verbs"
      @change="applied = false"
    />
    <!-- 同一网格单元按最长的译文或扩写自然撑开，字号、语言和宽度改变时无需测量高度。 -->
    <div class="outputs" aria-live="polite">
      <div
        v-for="{ key } in verbs"
        :key="key"
        class="output"
        :class="{ hidden: key !== active }"
        :inert="key !== active"
        :aria-hidden="key !== active"
      >
        <b>
          <SvgIcon :src="demoIcons.ai" size="17" aria-hidden="true" />
          {{ applied && key === active ? s('changed') : s(key + '.label') }}
        </b>
        <p>{{ applied && key === active ? s('original') + ' · ' + s('source') : s(key + '.text') }}</p>
        <BButton v-if="key !== 'mode0'" type="text" trailing-chevron @click="applied = !applied">
          {{ s(applied ? 'undo' : 'replace') }}
        </BButton>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { demoIcons } from '../landingDemo';

  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  const { t } = useI18n();
  const s = (k: string) => t('landing.demo.selection.' + k);
  const active = ref('mode0'),
    applied = ref(false);
  const verbs = computed(() =>
    Array.from({ length: 5 }, (_, i) => ({ key: 'mode' + i, label: s('mode' + i + '.name') })),
  );
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .passage {
    margin: .ui-space(20px) [] 0;
    font-size: .ui-font(17px) [];
    line-height: 1.85;
  }
  mark {
    color: #6b3f0e;
    background: #ffefb4;
    padding: .ui-space(2px) [];
    border-radius: 4px;
    box-decoration-break: clone;
  }
  html[data-theme='night'] .writing mark {
    color: #ffebbc;
    background: #67491b;
  }
  .verbs.landing-tabs {
    overflow: visible;
    border-radius: 0;
    padding: 0;
    border: 0;
    background: transparent;
    gap: .ui-space(3px) [];
  }
  .verbs.landing-tabs :deep(.tab) {
    min-height: .ui-layout(36px) [];
    font-size: .ui-font(14px) [];
    padding: 0;
    border-radius: 8px;
  }
  .verbs.landing-tabs :deep(.tab.is-active) {
    background: var(--landing-mist);
  }
  .outputs {
    display: grid;
    margin-top: .ui-space(10px) [];
    border-top: .ui-space(1px) [] solid var(--landing-line);
    padding-top: .ui-space(16px) [];
  }
  .output {
    grid-area: 1/1;
    display: flex;
    flex-direction: column;
    gap: .ui-space(8px) [];
    min-width: 0;
  }
  .hidden {
    visibility: hidden;
  }
  .output b {
    display: flex;
    align-items: center;
    gap: .ui-space(6px) [];
    color: var(--landing-accent);
    font-size: .ui-font(14px) [];
  }
  .output p {
    font-size: .ui-font(15px) [];
    line-height: 1.75;
  }
  .output .b_btn {
    align-self: flex-end;
    margin-top: auto;
  }
  @media (max-width: 980px) {
    .passage {
      font-size: .ui-font(15px) [];
      margin: .ui-space(12px) [] 0;
    }
    .output p {
      font-size: .ui-font(14px) [];
    }
    .verbs.landing-tabs :deep(.tab) {
      font-size: .ui-font(13px) [];
    }
  }
  @media (max-width: 560px) {
    .verbs.landing-tabs:lang(en) {
      grid-auto-flow: row;
      grid-template-columns: repeat(3, 1fr);
    }
  }
</style>
