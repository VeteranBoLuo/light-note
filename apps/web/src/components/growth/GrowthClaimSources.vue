<template>
  <span class="claim-sources">
    <span v-for="(label, index) in labels" :key="index">{{ label }}{{ index + 1 < labels.length ? separator : '' }}</span>
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';

  const props = defineProps<{ sources: string }>();
  const { t } = useI18n();
  const separator = computed(() => t('growth.claimSourceSeparator'));
  const labels = computed(() => props.sources.split(separator.value));
</script>

<style scoped>
  .claim-sources {
    min-width: 0;
    text-wrap: balance;
  }
  .claim-sources > span {
    display: inline-block;
    max-width: 100%;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
