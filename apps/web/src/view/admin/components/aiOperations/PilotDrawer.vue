<template>
  <BDrawer
    :open="open"
    :title="label(action === 'members' ? (review ? 'review' : 'adjust') : action)"
    :close-disabled="saving"
    :width="dimension(480, 'layout') + 'px'"
    mobile-full-screen
    body-padding="0"
    @close="emit('close')"
    @after-close="emit('closed')"
  >
    <div class="pilot-form">
      <div class="pilot-body">
        <p>{{ label('assistant') }} · {{ label('revision') }} {{ data.revision }}</p>
        <template v-if="!review">
          <p>{{ label('allowed') }}</p>
          <BInput v-model:value="search" :placeholder="label('searchUser')" allow-clear />
          <p>{{ label('selected', { n: selected.length }) }}</p>
          <BCheckbox
            v-for="account in filtered"
            :key="account.id"
            :checked="selected.includes(account.id)"
            :disabled="!account.eligible && !selected.includes(account.id)"
            @update:checked="toggle(account.id, $event)"
          >
            <span class="identity"
              ><strong>{{ account.name }}</strong
              ><small>{{ account.id }}</small></span
            >
            <BChip v-if="!account.eligible" tone="pending">{{ label('removed') }}</BChip>
          </BCheckbox>
          <p v-if="!filtered.length">{{ label('noMatches') }}</p>
          <p v-if="delta.blocked" class="warning">{{ label('ineligible') }}</p>
        </template>
        <template v-else>
          <template v-for="group in groups" :key="group.key">
            <h3 v-if="group.people.length">{{ label(group.key, { n: group.people.length }) }}</h3>
            <div v-for="person in group.people" :key="person.id" class="person">
              <BChip :tone="group.key === 'add' ? 'success' : 'pending'">{{ Array.from(person.name)[0] }}</BChip>
              <span class="identity"
                ><strong>{{ person.name }}</strong
                ><small>{{ person.id }}</small></span
              >
            </div>
          </template>
          <p class="warning">{{ label(action === 'members' ? 'impact' : action + 'Impact') }}</p>
          <p v-if="action === 'members' && data.writeState !== 'unavailable' && delta.added.length" class="warning">
            {{ label('expandImpact') }}
          </p>
          <label for="pilot-reason">{{
            label(action === 'resume_writes' || action === 'resume_auto' ? 'evidence' : 'reason')
          }}</label>
          <BInput
            id="pilot-reason"
            v-model:value="reason"
            :maxlength="100"
            :disabled="saving || !!error"
            :placeholder="label('placeholder')"
          />
        </template>
        <p v-if="error" role="alert" class="warning">{{ label(error) }}</p>
      </div>
      <footer>
        <BButton :disabled="saving" @click="back">{{
          label(uncertain ? 'reload' : review && action === 'members' && !conflict ? 'back' : 'cancel')
        }}</BButton>
        <BButton v-if="conflict" type="primary" @click="emit('reload')">{{ label('reload') }}</BButton>
        <BButton
          v-else-if="!review"
          type="primary"
          :disabled="delta.blocked || !(delta.added.length + delta.removed.length)"
          @click="review = true"
          >{{ label('next') }}</BButton
        >
        <BButton v-else type="primary" :loading="saving" :disabled="!validReason" @click="submit">{{
          label(uncertain ? 'retry' : 'confirm')
        }}</BButton>
      </footer>
    </div>
  </BDrawer>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { randomRequestId } from '@/utils/randomRequestId';
  import { useI18n } from 'vue-i18n';
  import { useUiDensity } from '@/composables/useUiDensity';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import { changes, roster, changePilot, type Pilot, type Action } from './pilot';

  const props = defineProps<{ open: boolean; action: Action; data: Pilot }>();
  const emit = defineEmits<{ close: []; closed: []; reload: []; saved: [] }>();
  const { dimension } = useUiDensity();
  const { t } = useI18n();
  const label = (key: string, values: Record<string, number> = {}) => t('assistantAdmin.' + key, values);
  const selected = ref<string[]>([]),
    search = ref(''),
    reason = ref(''),
    error = ref('');
  const review = ref(false),
    saving = ref(false);
  let operationId = '';
  const validReason = computed(() => reason.value.trim().length >= 6);
  const uncertain = computed(() => error.value === 'saveError');
  const conflict = computed(() => error.value === 'conflict');
  const filtered = computed(() =>
    roster(props.data).filter((a) => (a.name + ' ' + a.id).toLowerCase().includes(search.value.trim().toLowerCase())),
  );
  const delta = computed(() => changes(props.data, selected.value));
  const groups = computed(() =>
    props.action === 'members'
      ? [
          { key: 'add', people: delta.value.added },
          { key: 'remove', people: delta.value.removed },
        ]
      : [],
  );
  watch(
    () => props.open,
    (open) => {
      if (!open) return;
      operationId = randomRequestId();
      review.value = props.action !== 'members';
      selected.value = [...props.data.members];
      error.value = reason.value = search.value = '';
    },
    { immediate: true },
  );
  function toggle(id: string, yes: boolean) {
    selected.value = yes ? [...new Set([...selected.value, id])] : selected.value.filter((item) => item !== id);
  }
  function back() {
    if (uncertain.value) return emit('reload');
    if (review.value && props.action === 'members' && !conflict.value) review.value = false;
    else emit('close');
  }
  async function submit() {
    if (saving.value || !review.value || !validReason.value || conflict.value) return;
    saving.value = true;
    try {
      await changePilot(props.action, props.data.revision, reason.value.trim(), selected.value, operationId);
      emit('saved');
    } catch (e: any) {
      const status = e?.status ?? e?.response?.status;
      if (status === 400 || status === 403) return emit('reload');
      error.value = status === 409 ? 'conflict' : 'saveError';
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .pilot-form {
    display: flex;
    flex-direction: column;
    height: 100%;
    color: var(--text-color);
    font-size: .ui-font(14px) [];
  }
  .pilot-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    scroll-padding-block: .ui-space(16px) [];
    padding: .ui-space(20px) [];
    overflow-wrap: anywhere;
  }
  p {
    color: var(--desc-color);
    margin: 0 0 .ui-space(14px) [];
    line-height: 1.6;
  }
  h3,
  label {
    display: block;
    font-size: .ui-font(14px) [];
    margin: .ui-space(16px) [] 0 .ui-space(10px) [];
  }
  .person,
  .b-checkbox {
    display: flex;
    gap: .ui-space(12px) [];
    align-items: center;
    padding: .ui-space(12px) [] 0;
    border-bottom: 1px solid var(--surface-divider-color);
    margin: 0;
  }
  :deep(.b-checkbox__label) {
    min-width: 0;
    white-space: normal;
  }
  .identity,
  small {
    display: block;
    overflow-wrap: anywhere;
  }
  small {
    margin-top: .ui-space(4px) [];
    color: var(--desc-color);
  }
  .warning {
    margin-top: .ui-space(16px) [];
    padding: .ui-space(12px) [];
    color: var(--warning-color);
    border: 1px solid currentColor;
    border-radius: 8px;
  }
  footer {
    display: flex;
    gap: .ui-space(10px) [];
    justify-content: flex-end;
    border-top: 1px solid var(--surface-border-color);
    padding: .ui-space(16px) [];
    padding-bottom: calc(var(--ui-space-16, 16px) + env(safe-area-inset-bottom, 0px));
  }
  @media (max-width: 640px) {
    footer > * {
      flex: 1;
    }
  }
</style>
