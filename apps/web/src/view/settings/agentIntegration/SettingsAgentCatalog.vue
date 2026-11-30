<template>
  <div class="agent-stack agent-tool-catalog">
    <BCard as="section" class="agent-card">
      <header class="agent-heading agent-between agent-filter-heading">
        <div>
          <h2>{{ t('agentIntegration.tabs.tools') }}</h2>
          <p>{{ t('agentIntegration.catalogDescription') }}</p>
        </div>
        <BInput v-model:value="keyword" class="agent-search" :placeholder="t('agentIntegration.search')" clearable />
      </header>
      <BTabs
        v-model:active-tab="group"
        class="agent-category-tabs"
        variant="line"
        :aria-label="t('agentIntegration.toolCategories')"
        :options="categoryTabs"
      />
    </BCard>

    <p v-if="!matches.length" class="agent-state" role="status">{{ t('agentIntegration.emptyTools') }}</p>
    <div v-for="{ key, items } in matches" :key="key" class="agent-stack">
      <h3 class="agent-group-heading">{{ t('agentIntegration.groups.' + key) }}</h3>
      <div class="agent-tool-grid">
        <BCard v-for="tool in items" :key="tool.name" as="article" class="agent-card agent-tool-card">
          <div class="agent-between">
            <h4>{{ tool.title }}</h4>
            <BChip :tone="agentActionTones[tool.action]">{{ t('agentIntegration.actions.' + tool.action) }}</BChip>
          </div>
          <p>{{ tool.description }}</p>
          <p class="agent-muted">{{
            t('agentIntegration.toolScope', { resource: t('agentIntegration.groups.' + tool.group) })
          }}</p>
          <div class="agent-example">
            <p>{{ tool.examplePrompt }}</p>
            <BButton size="small" type="text" @click="copyExample(tool)">
              {{
                copyResult?.name === tool.name && copyResult.copied
                  ? t('agentIntegration.copied')
                  : t('agentIntegration.copyExample')
              }}
            </BButton>
          </div>
          <p v-if="copyResult?.name === tool.name && !copyResult.copied" class="agent-error" role="status">
            {{ t('agentIntegration.copyFailed') }}
          </p>
        </BCard>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AgentTool } from '@/api/agentIntegrationApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { agentActionTones, agentResourceGroups } from './agentSettings';

  const props = defineProps<{ tools: AgentTool[] }>();
  const { t } = useI18n();
  const group = ref('all');
  const categoryTabs = computed(() => [
    { key: 'all', label: t('agentIntegration.all') },
    ...agentResourceGroups.map((key) => ({ key, label: t('agentIntegration.groups.' + key) })),
  ]);
  const keyword = ref('');
  const copyResult = ref<{ name: string; copied: boolean }>();

  const matches = computed(() => {
    const query = keyword.value.trim().toLocaleLowerCase();
    return agentResourceGroups
      .filter((key) => group.value === 'all' || key === group.value)
      .map((key) => ({
        key,
        items: props.tools.filter(
          (tool) =>
            tool.group === key &&
            [
              tool.name,
              tool.title,
              tool.description,
              tool.examplePrompt,
              t('agentIntegration.actions.' + tool.action),
            ].some((text) => text.toLocaleLowerCase().includes(query)),
        ),
      }))
      .filter(({ items }) => items.length);
  });

  async function copyExample(tool: AgentTool) {
    copyResult.value = { name: tool.name, copied: await copyTextToClipboard(tool.examplePrompt) };
  }
</script>
