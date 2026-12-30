<template>
  <div class="agent-stack agent-tool-catalog">
    <div ref="categoryBar" class="agent-catalog-category-bar">
      <BSelect
        v-if="bookmark.isMobile"
        v-model:value="group"
        variant="row"
        :row-label="t('agentIntegration.toolCategories')"
        :options="categoryTabs.map(({ key, label }) => ({ value: key, label }))"
        @change="returnToResults"
      />
      <BTabs
        v-else
        v-model:active-tab="group"
        class="agent-category-tabs"
        variant="line"
        :aria-label="t('agentIntegration.toolCategories')"
        :options="categoryTabs"
        @change="returnToResults"
      />
      <BInput
        v-model:value="keyword"
        class="agent-search"
        :aria-label="t('agentIntegration.search')"
        :placeholder="t('agentIntegration.search')"
        clearable
        @update:value="returnToResults"
      />
    </div>

    <div ref="results" class="agent-stack">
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
            <p v-if="tool.hint" class="agent-muted">{{ tool.hint }}</p>
            <div class="agent-example">
              <p>{{ tool.examplePrompt }}</p>
              <BButton size="small" type="text" @click="copyExample(tool)">
                {{
                  copyResult?.name === tool.name && copyResult.prompt === tool.examplePrompt && copyResult.copied
                    ? t('agentIntegration.copied')
                    : t('agentIntegration.copyExample')
                }}
              </BButton>
            </div>
            <p v-if="copyResult?.name === tool.name && copyResult.prompt === tool.examplePrompt && !copyResult.copied" class="agent-error" role="status">
              {{ t('agentIntegration.copyFailed') }}
            </p>
          </BCard>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { agentToolScenarios } from '@/i18n/locales/agentToolScenarios';
  import type { AgentTool } from '@/api/agentIntegrationApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import { bookmarkStore } from '@/store';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { findVerticalScrollContainer, scrollIntoContainer } from '@/utils/scrolling';
  import { agentActionTones, agentResourceGroups } from './agentSettings';

  const props = defineProps<{ tools: AgentTool[] }>();
  const bookmark = bookmarkStore();
  const { t, locale } = useI18n();
  const catalogGroups = computed(() =>
    ([...agentResourceGroups, 'connection'] as const).filter((key) => props.tools.some((tool) => tool.group === key)),
  );
  const cards = computed(() => {
    const scenarios = agentToolScenarios[locale.value === 'en-US' ? 'en-US' : 'zh-CN'];
    // 以服务端实际开放的工具为准；新版工具没有页面文案时使用服务端摘要。
    return props.tools.map((tool) => ({ ...tool, ...scenarios[tool.name] }));
  });
  const group = ref('all');
  const categoryBar = ref<HTMLElement | null>(null);
  const results = ref<HTMLElement | null>(null);
  const categoryTabs = computed(() => [
    { key: 'all', label: t('agentIntegration.all') },
    ...catalogGroups.value.map((key) => ({ key, label: t('agentIntegration.groups.' + key) })),
  ]);
  const keyword = ref('');
  const copyResult = ref<{ name: string; prompt: string; copied: boolean }>();

  const matches = computed(() => {
    const query = keyword.value.trim().toLocaleLowerCase();
    return catalogGroups.value
      .filter((key) => group.value === 'all' || key === group.value)
      .map((key) => ({
        key,
        items: cards.value.filter(
          (tool) =>
            tool.group === key &&
            [
              tool.name,
              tool.title,
              tool.description,
              tool.examplePrompt,
              tool.hint ?? '',
              t('agentIntegration.actions.' + tool.action),
            ].some((text) => text.toLocaleLowerCase().includes(query)),
        ),
      }))
      .filter(({ items }) => items.length);
  });

  async function copyExample(tool: AgentTool) {
    copyResult.value = { name: tool.name, prompt: tool.examplePrompt, copied: await copyTextToClipboard(tool.examplePrompt) };
  }

  async function returnToResults() {
    const bar = categoryBar.value;
    const target = results.value;
    if (!bar || !target) return;
    const barBottom = bar.getBoundingClientRect().bottom;
    if (target.getBoundingClientRect().top >= barBottom) return;
    const container = findVerticalScrollContainer(target);
    if (!container) return;
    const offset = barBottom - container.getBoundingClientRect().top;
    await nextTick();
    scrollIntoContainer(container, target, offset, 'auto');
  }
</script>
