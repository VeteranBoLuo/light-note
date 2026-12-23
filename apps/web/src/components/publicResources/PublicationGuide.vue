<template>
  <section v-auto-scrollbar class="publication-guide">
    <div class="publication-guide__content">
      <h2 class="publication-guide__hero">{{ t('publicResources.guide.title') }}</h2>
      <ul>
        <li v-for="step in steps" :key="step">
          <h3>{{ t('publicResources.guide.' + step) }}</h3>
          <p>{{ t('publicResources.guide.' + step + 'Hint', { scope: t('publicResources.include') }) }}</p>
        </li>
      </ul>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  const { t } = useI18n();
  const steps = ['choose', 'review', 'cancel'];
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-guide {
    height: 100%;
    overflow: auto;
    color: var(--text-color);
  }
  .publication-guide__content {
    max-width: .ui-layout(800px) [];
    box-sizing: border-box;
    margin: 0 auto;
    padding: .ui-space(28px) [] .ui-space(40px) [] .ui-space(40px) [];
  }
  .publication-guide__hero {
    display: flex;
    align-items: center;
    min-height: .ui-layout(208px) [];
    box-sizing: border-box;
    margin: 0;
    padding: .ui-space(20px) [] 52% .ui-space(20px) [] .ui-space(32px) [];
    border-radius: 18px;
    font-size: .ui-font(24px) [];
    line-height: 1.45;
    white-space: pre-line;
    background:
      linear-gradient(90deg, var(--workspace-purple-selected) 34%, transparent 76%),
      url('@/assets/profile-backgrounds/sky.webp') right 42% / auto 170% no-repeat,
      var(--workspace-purple-selected);
  }
  ul {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: .ui-space(28px) [];
    margin: .ui-space(26px) [] 0 0;
    padding: 0;
    list-style: none;
  }
  h3 {
    margin: 0 0 .ui-space(4px) [];
    font-size: .ui-font(15px) [];
    line-height: 1.6;
  }
  p {
    margin: 0;
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.75;
  }
  @media (max-width: 767px) {
    .publication-guide__content {
      padding: .ui-space(8px) [] .ui-space(16px) [] .ui-space(32px) [];
    }
    .publication-guide__hero {
      min-height: .ui-layout(150px) [];
      padding-inline: .ui-space(20px) [] 40%;
      font-size: .ui-font(20px) [];
    }
    ul {
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(18px) [];
    }
  }
</style>
