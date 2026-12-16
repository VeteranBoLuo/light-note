<template>
  <article class="ai-guide">
    <div class="origin"><SvgIcon :src="icon.organize.spark" :size="18" />{{ l('heading') }}</div>
    <h1 id="help-heading-0">{{ guide.title }}</h1>
    <p class="intro">{{ guide.purpose }}</p>
    <div v-if="guide.scene.key === 'extract'" class="example">
      <div class="paper">
        <div class="label"><SvgIcon :src="icon.organize.file" :size="16" />{{ l('minutes') }}</div>
        <div
          >{{ l('me') }}<mark>{{ l('contract') }}</mark
          >{{ l('other') }}</div
        >
        <small>{{ l('later') }}</small>
      </div>
      <SvgIcon class="arrow" :src="icon.ai.sourceArrow" :size="22" />
      <div class="paper">
        <div class="label"
          ><SvgIcon :src="icon.organize.spark" :size="16" />{{ l('result') }}<small>{{ l('unsaved') }}</small></div
        >
        <strong>{{ l('contract') }}</strong>
        <small>{{ l('exclude') }}</small>
      </div>
    </div>
    <div v-if="guide.prompt" class="trial">
      <strong>{{ guide.prompt }}</strong>
      <small>{{ l('hint') }}</small>
      <BButton
        v-if="!restricted"
        type="primary"
        :loading="checking"
        :leading-icon="mobile ? undefined : icon.organize.spark"
        @click="emit('tryIt')"
        >{{ l('tryIt') }}</BButton
      >
      <p v-else role="status">{{ l('blocked') }}</p>
    </div>
    <h2 id="help-heading-1">{{ l(guide.prompt ? 'assistant' : guide.scene.key + 'Source') }}</h2>
    <div v-for="([title, body], i) in guide.steps" :key="title" class="step">
      <span>{{ i + 1 }}</span
      ><div
        ><b>{{ title }}</b
        >{{ body }}</div
      >
    </div>
    <p v-if="guide.scene.key === 'extract' && !guide.scene.confirm">{{ l('readonly') }}</p>
    <div class="fee">
      <SvgIcon :src="icon.organize.manual" :size="19" />
      <div
        ><h2 id="help-heading-2">{{ l('fee') }}</h2
        >{{ guide.fee }}</div
      >
    </div>
  </article>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { GuideArticle } from './guideArticles';
  defineProps<{ guide: GuideArticle; checking: boolean; restricted: boolean }>();
  const emit = defineEmits<{ tryIt: [] }>();
  const mobile = useMobileLayout();
  const { t } = useI18n();
  const l = (key: string) => t('aiGuide.' + key);
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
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
  .label,
  .step,
  .fee {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
  }
  .origin,
  .label {
    font-weight: 600;
    color: var(--workspace-purple-text);
    font-size: .ui-font(13px) [];
  }
  .intro,
  small,
  .step,
  .fee {
    color: var(--desc-color);
  }
  small {
    font-weight: 400;
    font-size: .ui-font(13px) [];
  }
  .example,
  .trial {
    display: grid;
    align-items: center;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    margin-top: .ui-space(22px) [];
  }
  .example {
    grid-template-columns: minmax(0, 1fr) .ui-layout(56px) [] minmax(0, 0.9fr);
    padding: .ui-space(22px) [] .ui-space(26px) [];
    background: var(--workspace-purple-selected);
    background-image:
      radial-gradient(
        circle at 1px 1px,
        color-mix(in srgb, var(--primary-color) 14%, transparent) 1px,
        transparent 1px
      ),
      linear-gradient(110deg, transparent 28%, color-mix(in srgb, var(--success-color) 11%, transparent));
    background-size:
      .ui-layout(15px) [] .ui-layout(15px) [],
      100% 100%;
  }
  .arrow {
    justify-self: center;
    color: var(--workspace-purple-text);
  }
  .paper {
    padding: .ui-space(14px) [] .ui-space(18px) [];
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--surface-card-bg);
    display: grid;
    gap: .ui-space(6px) [];
    box-shadow: var(--surface-card-shadow);
  }
  mark {
    border-radius: 3px;
    background: var(--surface-panel-bg);
    color: var(--success-color);
    font-weight: 600;
    padding: 0 .ui-space(3px) [];
  }
  .paper:last-child .label {
    color: var(--success-color);
  }
  .label small {
    margin-left: auto;
  }
  .paper strong {
    font-size: .ui-font(17px) [];
  }
  .paper strong:before {
    content: '';
    display: inline-block;
    width: .ui-layout(14px) [];
    height: .ui-layout(14px) [];
    vertical-align: middle;
    border: 1px solid var(--desc-color);
    margin-right: .ui-space(8px) [];
    border-radius: 4px;
  }
  .trial {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: .ui-space(4px) [] .ui-space(12px) [];
    padding: .ui-space(14px) [] .ui-space(18px) [];
  }
  .trial .b_btn {
    grid-area: 1/2/3/3;
  }
  .trial p {
    grid-column: 1/-1;
    color: var(--warning-color);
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
    .example,
    .trial {
      padding: .ui-space(10px) [] .ui-space(12px) [];
      margin-top: .ui-space(14px) [];
      gap: .ui-space(8px) [];
    }
    .example {
      grid-template-columns: 1fr;
    }
    .paper {
      padding: .ui-space(8px) [] .ui-space(12px) [];
      gap: .ui-space(4px) [];
    }
    .paper strong {
      font-size: .ui-font(15px) [];
    }
    .arrow,
    .paper > small {
      display: none;
    }
    .origin,
    .label,
    small {
      font-size: .ui-font(12px) [];
    }
    .trial .b_btn {
      grid-area: 1/2;
    }
    .trial small {
      grid-area: 2/1/3/3;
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
