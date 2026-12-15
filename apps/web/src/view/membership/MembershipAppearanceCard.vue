<template>
  <BCard
    as="section"
    class="appearance-card"
    :class="{ 'appearance-card--featured': featured }"
    :aria-label="t('membership.appearance')"
    :padding="featured ? '0' : 'var(--ui-space-12, 12px)'"
    :radius="featured ? 'var(--ui-space-16, 16px)' : undefined"
  >
    <header class="appearance-heading">
      <h2>{{ t('membership.appearance') }}</h2>
      <span class="appearance-unlock">{{ t('membership.appearanceUnlock') }}</span>
    </header>
    <MembershipAppearanceScene class="appearance-scene" :avatar="avatar" :prominent="featured" />
  </BCard>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import MembershipAppearanceScene from './MembershipAppearanceScene.vue';

  defineProps<{ avatar?: string; featured?: boolean }>();
  const { t } = useI18n();
</script>

<style scoped>
  .appearance-card {
    min-width: 0;
    display: grid;
    grid-template-rows: auto 1fr;
    gap: var(--ui-space-8, 8px);
  }
  .appearance-heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
  }
  h2 {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-17, 17px);
    line-height: 1.4;
  }
  .appearance-unlock {
    padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-4, 4px);
    color: var(--text-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
  }
  .appearance-card--featured {
    --b-card-background: #261325;
    --b-card-border-color: #c3916d90;
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    gap: 0;
    align-content: center;
    overflow: hidden;
  }
  .appearance-card--featured .appearance-scene {
    align-self: center;
    border-radius: 0;
  }
  .appearance-card--featured .appearance-heading {
    position: absolute;
    inset-inline-start: var(--ui-space-16, 16px);
    z-index: 1;
    inset-block-start: var(--ui-space-12, 12px);
    inset-inline-end: var(--ui-space-16, 16px);
  }
  .appearance-card--featured h2 {
    color: #fff0d6;
    text-shadow: 0 1px 4px #1e0c22;
  }
  .appearance-card--featured .appearance-unlock {
    border-color: #8f6865;
    background: #3d2436;
    color: #f0d2a9;
  }
</style>
