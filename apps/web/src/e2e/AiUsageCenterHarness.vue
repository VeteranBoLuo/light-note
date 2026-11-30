<template>
  <Settings v-if="view === 'settings'" :data-state="visualState" />
  <main v-else-if="view === 'summary'" class="ai-quota-summary-harness">
    <AiQuotaSummary layout="tile" :density="density" entry-source="桌面个人中心" />
  </main>
  <main v-else class="inventory-ai-harness" :data-state="visualState">
    <InventoryAiUsage @acquire="acquireVisible = true" />
    <EntitlementAcquireModal v-model:visible="acquireVisible" asset="ai" />
  </main>
</template>

<script setup lang="ts">
  import AiQuotaSummary from '@/components/aiSkills/AiQuotaSummary.vue';
  import InventoryAiUsage from '@/components/growth/InventoryAiUsage.vue';
  import EntitlementAcquireModal from '@/components/support/EntitlementAcquireModal.vue';
  import Settings from '@/view/settings/Settings.vue';
  import { ref } from 'vue';

  defineProps<{ visualState: string; view: 'usage' | 'settings' | 'summary'; density?: 'compact' | 'comfortable' }>();
  const acquireVisible = ref(false);
</script>

<style lang="less">
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  html,
  body,
  #app {
    width: 100%;
    min-width: 0;
    height: 100%;
    min-height: 100%;
    margin: 0;
  }

  body {
    display: block;
    overflow: hidden;
    background: var(--background-color);
    color: var(--text-color);
    font-family: var(--app-font-family);
  }

  .ai-quota-summary-harness {
    width: min(320px, calc(100vw - 32px));
    margin: 24px auto;
  }

  .inventory-ai-harness {
    height: 100%;
    max-width: var(--ui-layout-1120, 1120px);
    margin-inline: auto;
    overflow: auto;
    padding: var(--ui-space-16, 16px);
  }
</style>
