<template>
  <div class="help-guide">
    <h2>{{ l(guide.scene.key + 'Source') }}</h2>
    <ol class="help-guide__steps">
      <li v-for="[title, body] in guide.steps" :key="title">
        <b>{{ title }}</b>
        {{ body }}
      </li>
    </ol>
    <BButton type="primary" @click="openEntry">{{ l(guide.scene.key + 'Action') }}</BButton>
    <h2>{{ l('fee') }}</h2>
    <p class="help-guide__fee">{{ guide.fee }}</p>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import useInboxStore from '@/store/inbox';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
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

  // 标题与正文排版沿用文章页，这里只处理步骤编号。
  .help-guide .help-guide__steps {
    margin: .ui-space(14px)[] 0 0;
    padding: 0;
    counter-reset: help-guide-step;
    list-style: none;
  }
  .help-guide .help-guide__steps li {
    position: relative;
    margin: 0;
    padding: 0 0 .ui-space(18px)[] .ui-layout(42px)[];
  }
  .help-guide__steps li::before {
    counter-increment: help-guide-step;
    content: counter(help-guide-step);
    position: absolute;
    top: 0;
    left: 0;
    width: .ui-layout(28px)[];
    height: .ui-layout(28px)[];
    border-radius: 50%;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    font-size: .ui-font(14px)[];
    font-weight: 600;
    line-height: .ui-layout(28px)[];
    text-align: center;
  }
  .help-guide__steps b {
    display: block;
    line-height: .ui-layout(28px)[];
  }
  .help-guide__fee {
    color: var(--workspace-muted);
  }
</style>
