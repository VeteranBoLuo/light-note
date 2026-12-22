<template>
  <article class="ai-guide">
    <div class="origin"><SvgIcon :src="icon.organize.spark" :size="18" />{{ l('heading') }}</div>
    <h1 id="help-heading-0">{{ guide.title }}</h1>
    <p class="intro">{{ guide.purpose }}</p>
    <h2 id="help-heading-1">{{ l(guide.scene.key + 'Source') }}</h2>
    <div v-for="([title, body], i) in guide.steps" :key="title" class="step">
      <span>{{ i + 1 }}</span
      ><div
        ><b>{{ title }}</b
        >{{ body }}</div
      >
    </div>
    <div class="fee">
      <SvgIcon :src="icon.organize.manual" :size="19" />
      <div
        ><h2 id="help-heading-2">{{ l('fee') }}</h2
        >{{ guide.fee }}</div
      >
    </div>
    <BButton class="guide-action" type="primary" size="small" @click="openEntry">
      {{ l(guide.scene.key + 'Action') }}
    </BButton>
  </article>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import useInboxStore from '@/store/inbox';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { GuideArticle } from './guideArticles';
  const props = defineProps<{ guide: GuideArticle }>();
  const emit = defineEmits<{ ask: [] }>();
  const router = useRouter();
  const inbox = useInboxStore();
  function openEntry() {
    const { target } = props.guide.scene;
    if (target === 'quick-note') return inbox.openQuickCapture('note');
    if (target === 'help-ask') return emit('ask');
    void router.push(target);
  }
  const { t } = useI18n();
  const l = (key: string) => t('aiGuide.' + key);
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .guide-action {
    margin-top: .ui-space(18px) [];
  }
  .ai-guide {
    max-width: .ui-layout(860px) [];
    margin: auto;
    color: var(--text-color);
    font-size: .ui-font(15px) [];
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  h1,
  h2,
  p {
    margin: 0;
  }
  h1 {
    font-size: .ui-font(28px) [];
    line-height: 1.4;
    margin: .ui-space(12px) [] 0 .ui-space(6px) [];
  }
  h2 {
    font-size: .ui-font(18px) [];
    margin-top: .ui-space(22px) [];
  }
  .origin,
  .step,
  .fee {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
  }
  .origin {
    font-weight: 600;
    color: var(--workspace-purple-text);
    font-size: .ui-font(13px) [];
  }
  .intro,
  .step,
  .fee {
    color: var(--desc-color);
  }
  .step,
  .fee {
    margin-top: .ui-space(12px) [];
    align-items: start;
    gap: .ui-space(12px) [];
    font-size: .ui-font(14px) [];
  }
  .step span {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    border-radius: 50%;
    flex: none;
    width: .ui-layout(24px) [];
    line-height: .ui-layout(24px) [];
    text-align: center;
    font-size: .ui-font(13px) [];
    font-weight: 620;
  }
  .fee {
    border-top: 1px solid var(--surface-divider-color);
    padding-top: .ui-space(18px) [];
    margin-top: .ui-space(20px) [];
  }
  .fee > :first-child {
    flex: none;
    color: var(--workspace-purple-text);
  }
  b,
  .fee h2 {
    margin: 0 .ui-space(12px) [] 0 0;
    display: inline;
    color: var(--text-color);
    font-size: inherit;
  }
  @media (max-width: 760px) {
    .ai-guide {
      font-size: .ui-font(14px) [];
    }
    h1 {
      font-size: .ui-font(22px) [];
      margin-top: .ui-space(8px) [];
    }
    h2 {
      font-size: .ui-font(16px) [];
      margin-top: .ui-space(14px) [];
    }
    .origin {
      font-size: .ui-font(12px) [];
    }
    .step,
    .fee {
      font-size: .ui-font(13px) [];
      gap: .ui-space(8px) [];
      margin-top: .ui-space(8px) [];
    }
    .fee {
      margin-top: .ui-space(14px) [];
      padding-top: .ui-space(12px) [];
    }
    b,
    .fee h2 {
      margin-right: .ui-space(8px) [];
    }
  }
</style>
