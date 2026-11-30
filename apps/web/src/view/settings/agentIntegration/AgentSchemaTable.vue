<template>
  <div v-if="fields.length" class="agent-table-wrap">
    <table class="agent-table" :aria-label="label">
      <thead>
        <tr>
          <th scope="col">{{ t('agentIntegration.field') }}</th>
          <th scope="col">{{ t('agentIntegration.type') }}</th>
          <th scope="col">{{ t('agentIntegration.required') }}</th>
          <th scope="col">{{ t('agentIntegration.limits') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="field in fields" :key="field.path">
          <th scope="row"
            ><code>{{ field.path }}</code></th
          >
          <td
            ><code>{{ field.type }}</code></td
          >
          <td>{{ t(field.required ? 'agentIntegration.yes' : 'agentIntegration.optional') }}</td>
          <td>
            <span v-if="field.schema.description">{{ field.schema.description }}</span>
            <ul v-if="limits(field.schema).length" class="agent-limits">
              <li v-for="limit in limits(field.schema)" :key="limit">{{ limit }}</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-else class="agent-muted">{{ t('agentIntegration.noFields') }}</p>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AgentSchema } from '@/api/agentIntegrationApi';
  import { agentSchemaFields } from './agentSettings';

  const props = defineProps<{ schema: AgentSchema; label: string }>();
  const { t } = useI18n();
  const fields = computed(() => agentSchemaFields(props.schema));

  function limits(schema: AgentSchema): string[] {
    const descriptors = (['maxLength', 'minLength', 'maximum', 'minimum', 'maxItems'] as const).flatMap((key) =>
      schema[key] === undefined ? [] : [t('agentIntegration.' + key, { count: schema[key] })],
    );
    const validValues =
      schema.enum ?? schema.anyOf?.flatMap((option) => (option.const === undefined ? [] : [option.const]));
    if (validValues?.length) descriptors.push(validValues.map((value) => JSON.stringify(value)).join(' / '));
    else if (schema.const !== undefined) descriptors.push(JSON.stringify(schema.const));
    if (schema.format) descriptors.push(schema.format);
    if (schema.pattern) descriptors.push(schema.pattern);
    return descriptors;
  }
</script>
