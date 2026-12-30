<template>
  <div class="budget-bar">
    <h2><SvgIcon :src="icon.growth.ai" size="18" />{{ l('automationBudget') }}</h2>
    <div v-if="failed" role="alert"
      >{{ l('servicesUnavailable') }} <BButton @click="refresh">{{ l('retry') }}</BButton></div
    >
    <template v-else-if="budget">
      <div class="sources">
        <span :class="{ warn: !free && (!available || waiting) }">{{ source }}</span>
        <span
          >{{ l('creditLabel') }}
          <b v-if="total" :title="l('budgetUsed')">{{ format(budget.spent) }} / {{ format(total) }}</b>
          <b v-else>{{ l('noBudget') }}</b></span
        >
        <span v-if="budget.held">{{ l('budgetHeld', { n: format(budget.held) }) }}</span>
      </div>
      <BButton type="text" @click="edit">{{ l('budgetEdit') }}<SvgIcon :src="icon.arrow_right" size="15" /></BButton>
    </template>
    <BLoading v-else inline loading delayed />
  </div>
  <BModalSheet
    v-model:visible="open"
    :title="l('budgetEdit')"
    :close-disabled="saving"
    width="min(var(--ui-layout-480,480px),92vw)"
    mobile-height="auto"
  >
    <div v-if="budget" class="budget">
      <div class="spread"
        ><span>{{ l('personalBalance') }}</span
        ><b>{{ format(budget.balance) }}</b></div
      >
      <div v-if="total">
        <div class="spread"
          ><span>{{ l('budgetUsed') }}</span
          ><b>{{ format(budget.spent) }} / {{ format(total) }}</b></div
        >
        <BProgress :percent="(100 * budget.spent) / total" :aria-label="l('budgetUsed')" />
      </div>
      <label for="member-budget">{{ l('budgetFromNow') }}</label>
      <div class="field">
        <BInput
          id="member-budget"
          v-model:value="draft"
          :aria-label="l('budgetFromNow')"
          inputmode="numeric"
          :disabled="saving"
          :maxlength="16"
        />
        <BButton :disabled="saving" @click="draft = String(budget.balance)">{{ l('useBalance') }}</BButton>
      </div>
      <small>{{ l('budgetAdvice') }}</small>
      <small>{{ l('budgetNoReset') }}</small>
      <span v-if="error" class="warn" role="alert">{{ error }}</span>
    </div>
    <template #footer
      ><BModalActions>
        <BButton :disabled="saving" @click="open = false">{{ l('cancel') }}</BButton>
        <BButton type="primary" :loading="saving" @click="save">{{ l('saveSettings') }}</BButton>
      </BModalActions></template
    >
  </BModalSheet>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BModalActions from '@/components/base/BasicComponents/BModal/BModalActions.vue';
  import BModalSheet from '@/components/base/BasicComponents/BModal/BModalSheet.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { membershipService as api, type Board } from '@/api/memberServices';
  import { useServiceText } from './serviceUi';
  const props = defineProps<{ board: Board; claimed: boolean }>();
  const emit = defineEmits<{ changed: [] }>();
  const { l } = useServiceText();
  const route = useRoute(),
    router = useRouter();
  type Budget = { spent: number; remaining: number; balance: number; held: number; revision: number };
  const budget = ref<Budget>(),
    draft = ref(''),
    open = ref(false),
    failed = ref(false),
    saving = ref(false),
    error = ref('');
  const free = computed(() => props.board.allowance.remaining > 0);
  const available = computed(() => (budget.value ? Math.min(budget.value.remaining, budget.value.balance) : 0));
  const total = computed(() => (budget.value ? budget.value.remaining + budget.value.spent + budget.value.held : 0));
  const waiting = computed(() => props.board.queue.waiting || props.board.queue.waitingHistory);
  const source = computed(() =>
    l(
      free.value
        ? 'freeFirst'
        : props.board.allowance.pending
          ? 'freePending'
          : !budget.value?.remaining
            ? total.value
              ? 'capReached'
              : 'waitingUses'
            : !budget.value.balance
              ? 'balanceEmpty'
              : waiting.value
                ? 'budgetPending'
                : 'personalSource',
    ),
  );
  const format = (n: number) => n.toLocaleString();
  let seq = 0;
  function edit() {
    if (!budget.value || saving.value) return;
    ++seq;
    draft.value = String(Math.min(budget.value.balance, budget.value.remaining));
    error.value = '';
    open.value = true;
  }
  async function refresh() {
    if (saving.value || open.value) return;
    const n = ++seq;
    try {
      const result = await api<Budget>('budget');
      if (n !== seq) return;
      budget.value = result;
      failed.value = false;
      if (route.query.focus === 'budget') {
        // 在移动弹层写入返回历史之前消费一次性定位参数，避免关闭后重新打开。
        const query = { ...route.query };
        delete query.focus;
        await router.replace({ query });
        if (n === seq) edit();
      }
    } catch {
      if (n === seq) {
        failed.value = true;
        budget.value = undefined;
      }
    }
  }
  async function save() {
    if (saving.value || !budget.value) return;
    const remaining = Number(draft.value);
    if (!/^\d+$/.test(draft.value) || !Number.isSafeInteger(remaining) || remaining > budget.value.balance) {
      error.value = l('invalidBudget', { n: format(budget.value.balance) });
      return;
    }
    saving.value = true;
    const n = ++seq;
    try {
      const next = await api<Budget>('setBudget', {
        remaining,
        revision: budget.value.revision,
        previous: budget.value.remaining,
        consent: true,
      });
      if (n !== seq) return;
      budget.value = next;
      open.value = false;
      message.success(l('settingsSaved'));
      emit('changed');
    } catch {
      if (n !== seq) return;
      error.value = l('budgetRetry');
      try {
        const current = await api<Budget>('budget');
        if (n === seq) budget.value = current;
      } catch {
        /* 保留草稿，服务端仍会校验版本。 */
      }
    } finally {
      if (n === seq) saving.value = false;
    }
  }
  watch(
    () => route.query.focus,
    (focus) => {
      if (focus === 'budget') void refresh();
    },
  );
  watch([() => props.board, () => props.claimed], () => void refresh(), { immediate: true });
  onBeforeUnmount(() => ++seq);
</script>
<style scoped>
  .budget {
    display: grid;
    gap: var(--ui-space-14, 14px);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
  }
  .spread,
  .field {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    justify-content: space-between;
  }
  .spread {
    flex-wrap: wrap;
  }
  .field > :first-child {
    flex: 1;
    min-width: 0;
  }

  .budget-bar,
  .budget-bar h2,
  .sources {
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
  }
  .budget-bar {
    padding: var(--ui-space-14, 14px) var(--ui-space-20, 20px);
    border-top: 1px solid var(--workspace-border);
    background: var(--surface-panel-bg);
  }
  .budget-bar h2 {
    margin: 0;
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-15, 15px);
  }
  .budget-bar :deep(svg),
  .budget-bar .b_btn {
    color: var(--workspace-purple-text);
  }
  .budget-bar .b_btn {
    padding-inline: 0;
    margin-inline-start: auto;
  }
  .sources {
    flex: 1;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px) var(--ui-space-16, 16px);
    font-size: var(--ui-font-13, 13px);
    color: var(--sub-text-color);
  }
  .sources span + span {
    padding-inline-start: var(--ui-space-16, 16px);
    border-inline-start: 1px solid var(--workspace-border);
  }
  .sources b {
    color: var(--text-color);
    font-weight: 500;
    margin-inline-start: var(--ui-space-8, 8px);
  }
  .budget b {
    font-size: var(--ui-font-18, 18px);
  }
  .budget small {
    font-size: var(--ui-font-13, 13px);
    color: var(--sub-text-color);
  }
  .warn {
    color: var(--warning-color);
  }
  @media (max-width: 767px) {
    .budget-bar {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      padding: var(--ui-space-14, 14px);
      gap: var(--ui-space-8, 8px);
    }
    .sources {
      grid-area: 2/1/3/-1;
      display: grid;
    }
    .sources span + span {
      padding: 0;
      border: 0;
    }
  }
</style>
