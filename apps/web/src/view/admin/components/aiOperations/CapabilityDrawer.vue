<template>
  <BDrawer
    :open="true"
    :title="label(stop ? 'pause' : 'restore')"
    :close-disabled="busy"
    :width="dimension(480, 'layout') + 'px'"
    mobile-full-screen
    body-padding="0"
    @close="cancel"
  >
    <div class="form">
      <div ref="body" class="section stack">
        <div class="note-box">
          <div class="bar"
            ><strong>{{ item.title }}</strong
            ><BChip :tone="tone(item.state)">{{ label(item.state) }}</BChip></div
          >
          <small>{{ label(kind(item)) }} · {{ code(item) }} · {{ label('version', { n: revision }) }}</small>
        </div>
        <h4>{{ label('scope') }}</h4>
        <BRadio
          v-model:value="scope"
          vertical
          variant="card"
          :disabled="locked"
          :options="options"
          :aria-label="label('scope')"
        />
        <div>
          <h4>{{ label('impact') }}</h4>
          <div class="row"
            ><small>{{ label(stop ? 'pauseNow' : 'restoreNow') }}</small
            ><strong>{{ description }}</strong></div
          >
          <div class="row"
            ><small>{{ label('unaffected') }}</small
            ><span>{{ unaffected }}</span></div
          >
          <div class="row"
            ><small>{{ label('pending') }}</small
            ><span>{{ label(stop ? impact + 'Effect' : 'restoreEffect') }}</span></div
          >
        </div>
        <label for="capability-reason">{{ label(stop ? 'reason' : 'evidence') }}</label>
        <BInput
          id="capability-reason"
          v-model:value="reason"
          :placeholder="label('reasonHint')"
          :maxlength="100"
          :disabled="locked"
        />
        <small>{{ label('audit') }}</small>
        <p v-if="error" class="note-box attention" role="alert"
          >{{ label(error) }} <small v-if="error === 'unknown'">{{ operationId }}</small></p
        >
      </div>
      <footer class="bar">
        <BButton :disabled="busy" @click="cancel">{{ label('cancel') }}</BButton>
        <BButton v-if="error === 'conflict'" type="primary" @click="emit('reload')">{{ label('refresh') }}</BButton>
        <BButton v-else-if="error === 'unknown'" type="primary" :loading="busy" @click="submit(true)">{{
          label('lookup')
        }}</BButton>
        <BButton v-else type="primary" :loading="busy" :disabled="!valid" @click="confirm">{{
          label('review')
        }}</BButton>
      </footer>
    </div>
  </BDrawer>
</template>
<script setup lang="ts">
  import { ref, computed, onBeforeUnmount } from 'vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { randomRequestId } from '@/utils/randomRequestId';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import { type Capability, tone, code, kind, choices, useCenterLabel, centerRequest } from './centers';
  const props = defineProps<{ item: Capability; stop: boolean; revision: number }>();
  const emit = defineEmits<{ close: []; reload: []; denied: []; saved: [{ revision: number; operationId: string }] }>();
  const label = useCenterLabel();
  const { dimension } = useUiDensity();
  const impact = computed(() => (props.item.id === 'flow:ai_create_todo' ? 'sharedWrite' : kind(props.item)));
  const options = computed(() =>
    choices(props.item, props.stop).map((entries) => ({
      value: entries.join('+'),
      label: label(entries.length > 1 ? 'both' : entries[0]),
      description: entries.length > 1 ? entries.map((e) => label(e)).join(' · ') : undefined,
    })),
  );
  const scope = ref(options.value[0]?.value ?? ''),
    reason = ref(''),
    error = ref(''),
    busy = ref(false);
  const body = ref<HTMLElement>();
  const locked = computed(() => !!error.value || busy.value);
  const entries = computed(() => scope.value.split('+'));
  const description = computed(() => entries.value.map((e) => label(e)).join(' · '));
  const unaffected = computed(() =>
    [
      ...props.item.scopes.filter((s) => !entries.value.includes(s.entry)).map((s) => label(s.entry)),
      label(impact.value + 'Keep'),
    ].join(' · '),
  );
  const valid = computed(
    () =>
      !locked.value &&
      reason.value.trim().length >= 6 &&
      reason.value.length <= 100 &&
      options.value.some((o) => o.value === scope.value),
  );
  let confirming = false,
    active = true;
  const operationId = randomRequestId();
  onBeforeUnmount(() => {
    active = false;
    if (confirming) Alert.destroy();
  });
  function cancel() {
    if (busy.value) return;
    if (error.value) emit('reload');
    else emit('close');
  }
  function confirm() {
    if (!valid.value || confirming) return;
    confirming = true;
    const title = label(props.stop ? 'confirmStop' : 'confirmRestore');
    Alert.alert({
      title,
      okText: title,
      okType: props.stop ? 'danger' : 'primary',
      cancelText: label('cancel'),
      content: [
        props.item.title,
        description.value,
        label('version', { n: props.revision }),
        label(props.stop ? impact.value + 'Effect' : 'restoreEffect'),
      ].join(' · '),
      onCancel: () => {
        confirming = false;
      },
      onOk: () => {
        confirming = false;
        if (active && valid.value) void submit(false);
      },
    });
  }
  async function submit(lookup: boolean) {
    if (busy.value || !active) return;
    busy.value = true;
    try {
      const result = await centerRequest<{ operationId: string; revision: number }>(
        'capabilities/' + (lookup ? 'receipt' : 'change'),
        lookup
          ? { operationId }
          : {
              operationId,
              id: props.item.id,
              stamp: props.item.stamp,
              revision: props.revision,
              reason: reason.value.trim(),
              entries: entries.value,
              stop: props.stop,
              confirmed: true,
            },
      );
      if (result.operationId !== operationId || result.revision !== props.revision + 1) throw Error();
      if (active) emit('saved', result);
    } catch (e: any) {
      const status = e?.status ?? e?.response?.status;
      if (status === 401 || status === 403) emit('denied');
      else error.value = status === 400 || status === 409 ? 'conflict' : 'unknown';
    } finally {
      busy.value = false;
      if (error.value) requestAnimationFrame(() => body.value?.scrollTo(0, body.value.scrollHeight));
    }
  }
</script>
<style scoped lang="less">
  @import './centers.less';
  .form {
    display: flex;
    flex-direction: column;
    height: 100%;
    color: var(--text-color);
    font-size: .ui-font(14px) [];
  }
  .section {
    flex: 1;
    overflow: auto;
    min-height: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .row {
    align-items: flex-start;
    flex-wrap: nowrap;
  }
  .row small {
    flex: 0 0 25%;
  }
  .row span,
  .row strong {
    flex: 1;
    min-width: 0;
  }
  footer {
    padding: .ui-space(16px) [];
    padding-bottom: calc(var(--ui-space-16, 16px) + env(safe-area-inset-bottom, 0px));
    border-top: 1px solid var(--surface-border-color);
  }
</style>
