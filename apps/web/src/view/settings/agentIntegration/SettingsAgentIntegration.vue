<template>
  <section class="agent-integration" :aria-label="t('agentIntegration.title')">
    <BTabs
      class="agent-panel-tabs"
      variant="line"
      :aria-label="t('agentIntegration.title')"
      :active-tab="panel"
      :options="tabs"
      @update:active-tab="selectPanel"
    />
    <KeepAlive>
      <SettingsAgentAccess
        v-if="panel === 'access'"
        :is-guest="isGuest"
        :grants-scope="scope"
        :actions="actions"
        :catalog-loading="catalogLoading"
        @reload-catalog="loadCatalog"
      />
    </KeepAlive>
    <template v-if="panel !== 'access'">
      <div v-if="catalogLoading" class="agent-state">
        <BLoading delayed :loading="true" inline :title="t('agentIntegration.loading')" />
      </div>
      <div v-else-if="catalogError" class="agent-state" role="status">
        <p>{{ t('agentIntegration.loadFailed') }}</p>
        <BButton size="small" @click="loadCatalog">{{ t('agentIntegration.retry') }}</BButton>
      </div>
      <SettingsAgentCatalog v-else-if="panel === 'tools'" :tools="catalog" />
      <SettingsAgentContract v-else-if="isRoot" :tools="catalog" />
    </template>
  </section>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import { listAgentTools, type AgentTool } from '@/api/agentIntegrationApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import SettingsAgentAccess from './SettingsAgentAccess.vue';
  import SettingsAgentCatalog from './SettingsAgentCatalog.vue';
  import SettingsAgentContract from './SettingsAgentContract.vue';
  import { agentResourceGroups } from './agentSettings';

  const props = defineProps<{ isRoot: boolean; isGuest: boolean }>();
  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const catalog = ref<AgentTool[]>([]);
  const catalogLoading = ref(true);
  const catalogError = ref(false);
  const panel = computed(() => {
    if (route.query.panel === 'tools') return 'tools';
    if (route.query.panel === 'contract' && props.isRoot) return 'contract';
    return 'access';
  });
  const tabs = computed(() =>
    (props.isRoot ? ['access', 'tools', 'contract'] : ['access', 'tools']).map((key) => ({
      key,
      label: t('agentIntegration.tabs.' + key),
    })),
  );
  const scope = computed(() =>
    agentResourceGroups.filter((group) => catalog.value.some((tool) => tool.group === group)),
  );
  const actions = computed(() =>
    (['read', 'create', 'update', 'delete'] as const).filter((action) =>
      catalog.value.some((tool) => tool.action === action),
    ),
  );

  function selectPanel(next: string | undefined) {
    if (!next || !tabs.value.some((tab) => tab.key === next)) return;
    void router.replace({ query: { ...route.query, panel: next } });
    if (catalogError.value) void loadCatalog();
  }

  async function loadCatalog() {
    catalogLoading.value = true;
    catalogError.value = false;
    try {
      catalog.value = (await listAgentTools()).items;
    } catch {
      catalogError.value = true;
    } finally {
      catalogLoading.value = false;
    }
  }

  watch(
    () => [props.isRoot, route.query.section, route.query.panel],
    () => {
      if (!props.isRoot && route.query.section === 'agent' && route.query.panel === 'contract') selectPanel('access');
    },
    { immediate: true },
  );

  onMounted(loadCatalog);
</script>

<style lang="less" src="./settingsAgent.less"></style>
