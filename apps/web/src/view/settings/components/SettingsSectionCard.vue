<template>
  <BCard as="section" class="settings-section-card" variant="card" padding="0" radius="0">
    <header v-if="title || $slots.title" class="settings-section-card__head">
      <div
        ><h2
          ><slot name="title">{{ title }}</slot></h2
        ><p v-if="description">{{ description }}</p></div
      >
      <slot name="extra" />
    </header>
    <slot />
  </BCard>
</template>
<script setup lang="ts">
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  defineProps<{ title?: string; description?: string }>();
</script>
<style scoped lang="less">
  .settings-section-card {
    min-width: 0;
    --b-card-shadow: none;
    border: 0;
    overflow: visible;
    background: transparent;
  }
  .settings-section-card__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
    margin-bottom: var(--ui-space-10, 10px);
  }
  h2 {
    margin: 0;
    font-size: var(--ui-font-16, 16px);
    font-weight: 600;
    color: var(--text-color);
  }
  p {
    margin: var(--ui-space-5, 5px) 0 0;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.7;
    color: var(--desc-color);
  }
</style>
