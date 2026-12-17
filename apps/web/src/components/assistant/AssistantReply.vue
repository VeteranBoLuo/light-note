<template>
  <div class="response">
    <p v-if="value.reconciling" role="status">{{ t('assistant.reconcileOnly') }}</p>
    <template v-else-if="value.receipts">
      <strong>{{ t(value.automatic ? 'assistant.automaticReceipt' : 'assistant.receiptTitle') }}</strong>
      <div v-for="item in value.receipts" :key="item.id" class="row">
        <div class="receipt">
          <span>{{ item.position }} · {{ t('assistant.' + item.kind) }}</span>
          <strong>{{ t('assistant.saveStatus.' + item.status) }}</strong>
        </div>
        <small v-if="item.reminder">
          {{ t('assistant.delivery.' + item.reminder.status) }}
          <template v-if="item.reminder.local">
            · {{ item.reminder.local.slice(0, 16) }} · {{ item.reminder.timezone }} (UTC{{
              item.reminder.offset
            }})</template
          >
        </small>
      </div>
      <small v-for="entry in value.excluded" :key="entry.position">
        #{{ entry.position }} · {{ t('assistant.saveStatus.' + entry.reason) }}
      </small>
      <small
        v-if="value.reason && ['reminder_past', 'reminder_off', 'channel_off', 'schedule_error'].includes(value.reason)"
        role="status"
      >
        {{ t('assistant.' + value.reason) }}
        <template v-if="value.reason === 'reminder_past' && !value.retry">{{ t('assistant.cannotRetry') }}</template>
      </small>
      <small v-else-if="value.state === 'paused'">{{
        t(value.retry ? 'assistant.savePaused' : 'assistant.cannotRetry')
      }}</small>
    </template>
    <p v-else-if="value.pending?.kind === 'review'">{{
      value.pending.choice
        ? t('assistant.choiceHint')
        : t(value.pending.previewOnly ? 'assistant.previewCount' : 'assistant.reviewHint', {
            n: value.pending.items.length,
          })
    }}</p>
    <template v-else-if="value.pending?.kind === 'clarification'">
      <template v-if="value.pending.supplement">
        <p class="copy">{{ value.pending.supplement }}</p>
        <p>{{ t('assistant.reselect') }}</p>
      </template>
      <p v-else>{{
        t(value.pending.candidates?.length ? 'assistant.chooseOne' : 'assistant.' + value.pending.reason)
      }}</p>
      <template v-if="active">
        <BButton
          v-for="(item, index) in value.pending.candidates"
          :key="item.type + item.id"
          type="soft"
          class="candidate"
          :aria-pressed="selected?.type === item.type && selected.id === item.id"
          @click="emit('choose', { id: item.id, type: item.type }, index + 1)"
        >
          {{ index + 1 }} · {{ t('assistant.' + item.type) }} · {{ item.title }}
        </BButton>
      </template>
    </template>
    <p v-else-if="result?.kind === 'answer'" class="copy">{{ result.text }}</p>
    <template v-else-if="result?.kind === 'suggestions'">
      <template v-if="result.links">
        <p>{{ t('assistant.readOnlySummary', { links: result.links.length, todos: result.items.length }) }}</p>
        <div v-for="(link, index) in result.links" :key="link.url" class="row">
          <strong
            >{{ index + 1 }} · {{ t('assistant.bookmark') }} · <bdi>{{ link.title }}</bdi></strong
          >
          <small>{{ t('assistant.noteLink', { n: link.source }) }}</small>
          <small v-if="link.title !== link.url"
            ><bdi>{{ link.url }}</bdi></small
          >
        </div>
      </template>
      <p v-else>{{
        t(
          result.items.length
            ? 'assistant.suggestions'
            : result.team
              ? 'assistant.noAssignments'
              : 'assistant.noSuggestions',
        )
      }}</p>
      <div v-for="(item, index) in result.items" :key="index" class="row">
        <strong
          >{{ index + 1 }} · {{ t('assistant.todo') }} · <bdi>{{ item.title }}</bdi></strong
        >
        <small
          >{{ t(item.other ? 'assistant.assigneeOther' : 'assistant.assigneeSelf') }} ·
          {{ item.source ? t('assistant.noteQuote', { n: item.source }) : t('assistant.messageQuote') }} ·
          <bdi>{{ item.quote }}</bdi></small
        >
      </div>
    </template>
    <template v-else-if="result?.kind === 'todos'">
      <strong>{{ result.listName }} · {{ result.date }}</strong>
      <small>{{ result.timeZone }} · {{ t('assistant.today', { n: result.items.length }) }}</small>
      <small v-if="result.refreshed">{{ t('assistant.refreshed') }}</small>
      <div v-for="item in result.items" :key="item.id" class="row">{{ item.title }}</div>
    </template>
    <template v-else-if="result?.kind === 'materials'">
      <div v-for="(item, index) in result.items" :key="index" class="row">
        <template v-if="item.point">
          <p class="copy">{{ item.point }}</p>
          <small
            ><bdi>{{ item.title }}</bdi> · <bdi>{{ item.excerpt }}</bdi></small
          >
        </template>
        <template v-else
          ><strong>{{ item.title }}</strong
          ><p v-if="item.excerpt" class="copy">{{ item.excerpt }}</p></template
        >
      </div>
      <p v-if="!result.items.length">{{ t('assistant.none') }}</p>
      <small v-if="result.more || result.unresolved">{{ t('assistant.partial') }}</small>
    </template>
    <p v-else>{{
      t(value.state === 'completed' || value.state === 'waiting' ? 'assistant.hidden' : 'assistant.' + value.state)
    }}</p>
    <small v-if="value.usage">
      <template v-if="value.usage.memberUses !== undefined">{{
        t('assistant.workshopUses', { n: value.usage.memberUses })
      }}</template>
      <template v-if="value.usage.memberUses === undefined || value.usage.charged"
        >{{ value.usage.memberUses === undefined ? '' : ' · '
        }}{{ t('assistant.usage', { n: value.usage.charged }) }}</template
      >
      <template v-if="value.usage.held"> · {{ t('assistant.held', { n: value.usage.held }) }}</template>
      <template v-if="value.usage.pending"> · {{ t('assistant.settling') }}</template>
    </small>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import type { AssistantSnapshot, MaterialKey } from '@/api/assistantStatus';
  const { t } = useI18n();
  const props = defineProps<{ value: AssistantSnapshot; active: boolean; selected?: MaterialKey }>();
  const result = computed(() => props.value.result);
  const emit = defineEmits<{ choose: [key: MaterialKey, index: number] }>();
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .response {
    line-height: 1.75;
    overflow-wrap: anywhere;
  }
  p {
    margin: 0;
  }
  .copy {
    white-space: pre-wrap;
  }
  small {
    display: block;
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
    margin-top: .ui-space(6px) [];
  }
  .row {
    padding: .ui-space(8px) [] 0;
    border-bottom: 1px solid var(--surface-divider-color);
  }
  .receipt {
    display: flex;
    justify-content: space-between;
    gap: .ui-space(8px) [];
  }
  .candidate.b_btn {
    height: auto;
    max-width: 100%;
    padding: .ui-space(8px) [];
    margin-top: .ui-space(6px) [];
    line-height: 1.6;
    white-space: normal;
    text-align: left;
    border: 1px solid transparent;
  }
  .candidate[aria-pressed='true'] {
    border-color: var(--primary-color);
  }
</style>
