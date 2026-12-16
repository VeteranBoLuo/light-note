<template>
  <BCard as="section" class="agent-card agent-contract-card">
    <header class="agent-heading agent-between agent-filter-heading">
      <div>
        <h2>{{ t('agentIntegration.tabs.contract') }}</h2>
        <p>{{ t('agentIntegration.contractDescription') }}</p>
      </div>
      <BInput v-model:value="keyword" class="agent-search" :placeholder="t('agentIntegration.search')" clearable />
    </header>
    <div class="agent-contract">
      <nav class="agent-contract-nav" :aria-label="t('agentIntegration.tabs.tools')">
        <p v-if="!filtered.length" class="agent-muted" role="status">{{ t('agentIntegration.emptyTools') }}</p>
        <div v-for="{ group, items } in filtered" :key="group" class="agent-contract-group">
          <h3>{{ t('agentIntegration.groups.' + group) }}</h3>
          <BButton
            v-for="item in items"
            :key="item.name"
            size="small"
            type="text"
            class="agent-contract-choice"
            :class="{ 'is-current': active === item.name }"
            :aria-pressed="active === item.name"
            @click="select(item.name)"
          >
            {{ item.title }}
          </BButton>
        </div>
      </nav>
      <nav class="agent-contract-mobile-nav" :aria-label="t('agentIntegration.tabs.tools')">
        <p v-if="!mobileChoices.length" class="agent-muted" role="status">{{ t('agentIntegration.emptyTools') }}</p>
        <BButton
          v-for="item in mobileChoices"
          :key="item.name"
          size="small"
          class="agent-contract-choice"
          :class="{ 'is-current': active === item.name }"
          :aria-pressed="active === item.name"
          @click="select(item.name)"
        >
          <code>{{ item.name }}</code>
        </BButton>
      </nav>
      <div class="agent-contract-detail">
        <div v-if="loading" class="agent-state">
          <BLoading delayed :loading="true" inline :title="t('agentIntegration.loading')" />
        </div>
        <div v-else-if="failed" class="agent-state" role="status">
          <p>{{ t('agentIntegration.loadFailed') }}</p>
          <BButton size="small" @click="load(active)">{{ t('agentIntegration.retry') }}</BButton>
        </div>
        <template v-else-if="contract">
          <div class="agent-heading">
            <div>
              <h3>{{ contract.title }}</h3>
              <code class="agent-tool-name">{{ contract.name }}</code>
              <p>{{ contract.description }}</p>
            </div>
          </div>
          <div class="agent-permission">
            <span>{{ t('agentIntegration.permission') }}</span>
            <code>{{ contract.permission }}</code>
          </div>
          <section
            v-for="[label, schema] in [
              ['inputs', contract.inputSchema],
              ['outputs', contract.outputSchema],
            ] as const"
            :key="label"
            class="agent-contract-section"
          >
            <h4>{{ t('agentIntegration.' + label) }}</h4>
            <AgentSchemaTable :label="t('agentIntegration.' + label)" :schema="schema" />
          </section>
          <section
            v-for="[label, example] in [
              ['exampleInput', contract.exampleInput],
              ['exampleOutput', contract.exampleOutput],
            ] as const"
            :key="label"
            class="agent-contract-section"
          >
            <div class="agent-between">
              <h4>{{ t('agentIntegration.' + label) }}</h4>
              <BButton size="small" type="text" @click="copyExample(label, example)">
                {{
                  t(
                    copyResult?.label === label && copyResult.copied
                      ? 'agentIntegration.copied'
                      : 'agentIntegration.copyExample',
                  )
                }}
              </BButton>
            </div>
            <pre><code>{{ JSON.stringify(example, null, 2) }}</code></pre>
            <p v-if="copyResult?.label === label && !copyResult.copied" class="agent-error" role="status">
              {{ t('agentIntegration.copyFailed') }}
            </p>
          </section>
          <section class="agent-contract-section">
            <h4>{{ t('agentIntegration.commonErrors') }}</h4>
            <dl class="agent-errors">
              <div v-for="error in contract.errors" :key="error.code">
                <dt
                  ><code>{{ error.code }}</code></dt
                >
                <dd>{{ error.message }}</dd>
              </div>
            </dl>
          </section>
        </template>
      </div>
    </div>
  </BCard>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { getAgentToolContract, type AgentTool, type AgentToolContract } from '@/api/agentIntegrationApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { copyTextToClipboard } from '@/utils/clipboard';
  import { agentResourceGroups } from './agentSettings';
  import AgentSchemaTable from './AgentSchemaTable.vue';

  const props = defineProps<{ tools: AgentTool[] }>();
  const { t } = useI18n();
  const keyword = ref('');
  const active = ref(props.tools.find((tool) => tool.name === 'create_note')?.name ?? props.tools[0]?.name ?? '');
  const contract = ref<AgentToolContract>();
  const loading = ref(false);
  const failed = ref(false);
  const copyResult = ref<{ label: string; copied: boolean }>();
  let request = 0;

  const filtered = computed(() => {
    const query = keyword.value.trim().toLocaleLowerCase();
    return (['connection', ...agentResourceGroups] as const)
      .map((group) => ({
        group,
        items: props.tools.filter(
          (tool) =>
            tool.group === group &&
            [tool.name, tool.title, tool.description].some((text) => text.toLocaleLowerCase().includes(query)),
        ),
      }))
      .filter(({ items }) => items.length);
  });
  const mobileChoices = computed(() => {
    const items = filtered.value.flatMap((group) => group.items);
    const defaults = ['create_note', 'search_resources', 'create_todo', 'query_cloud_files'];
    const shown = defaults.flatMap((name) => items.filter((item) => item.name === name));
    return [...shown, ...items.filter((item) => !defaults.includes(item.name))];
  });

  function select(name: string) {
    if (active.value !== name) active.value = name;
  }

  async function load(name: string) {
    if (!name) return;
    const id = ++request;
    loading.value = true;
    failed.value = false;
    contract.value = undefined;
    copyResult.value = undefined;
    try {
      const result = await getAgentToolContract(name);
      if (id === request) contract.value = result;
    } catch {
      if (id === request) failed.value = true;
    } finally {
      if (id === request) loading.value = false;
    }
  }

  async function copyExample(label: string, example: Record<string, unknown>) {
    const id = request;
    const copied = await copyTextToClipboard(JSON.stringify(example, null, 2));
    if (id === request) copyResult.value = { label, copied };
  }

  watch(active, load, { immediate: true });
</script>
