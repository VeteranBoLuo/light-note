<template>
  <section class="preferences">
    <div class="line">
      <strong>{{ t(preview ? 'assistant.previewMemory' : 'assistant.preferences') }}</strong>
      <BButton type="text" @click="emit('close')">{{ t('assistant.back') }}</BButton>
    </div>
    <template v-if="!preview">
      <p>{{ t('assistant.trial') }}</p>
      <p v-if="value.mode !== (value.effectiveMode ?? 'view_only')">{{
        t('assistant.effectiveMode', { mode: t('assistant.' + (value.effectiveMode ?? 'view_only')) })
      }}</p>
      <BButton
        v-for="mode in modes"
        :key="mode"
        class="choice"
        :type="mode === value.mode ? 'soft' : 'text'"
        :aria-pressed="mode === value.mode"
        :disabled="mode === 'auto_execute' && !value.automaticAvailable"
        @click="change(mode)"
      >
        <span>{{ t('assistant.' + mode) }}</span>
        <small>{{
          t(
            mode === 'auto_execute' && value.automaticAvailable
              ? 'assistant.automaticHint'
              : 'assistant.' + mode + 'Hint',
          )
        }}</small>
      </BButton>
    </template>
    <p v-else>{{ t('assistant.previewMemoryHint') }}</p>
    <div class="line">
      <strong>{{ t('assistant.memory') }}</strong>
      <span v-if="excess > 0" role="alert" class="length-error">{{ t('assistant.overLimit', { n: excess }) }}</span>
      <span v-else>{{ memo.length }} / {{ assistantTextLimits.memory }}</span>
    </div>
    <p>{{ t('assistant.memoryHint') }}</p>
    <BInput
      v-model:value="memo"
      type="textarea"
      :rows="4"
      :aria-invalid="excess > 0"
      autocomplete="off"
      :placeholder="t('assistant.exampleMemory')"
    />
    <div class="line">
      <BButton v-if="value.memory && !preview" type="text" class="danger" @click="remove">{{
        t('assistant.deleteMemory')
      }}</BButton>
      <BButton
        type="primary"
        :disabled="excess > 0 || !memo.trim() || memo.trim() === value.memory"
        @click="emit('update', { action: 'save', text: memo.trim(), confirmed: true })"
      >
        {{ t('assistant.saveMemory') }}
      </BButton>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, onBeforeUnmount } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import { assistantTextLimits, type AssistantWindow, type Mode, type Setting } from '@/api/assistantStatus';
  const props = defineProps<{ value: AssistantWindow; preview?: string }>();
  const emit = defineEmits<{ close: []; update: [setting: Setting] }>();
  const { t } = useI18n();
  const memo = ref(props.preview ?? props.value.memory ?? '');
  const excess = computed(() => memo.value.length - assistantTextLimits.memory);
  const modes: Mode[] = ['view_only', 'request_approval', 'auto_execute'];
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  function remove() {
    Alert.alert({
      title: t('assistant.deleteMemory'),
      content: t('assistant.deleteHint'),
      okType: 'danger',
      okText: t('assistant.deleteMemory'),
      onOk: () => {
        if (active) emit('update', { action: 'delete' });
      },
    });
  }
  function change(mode: Mode) {
    if (mode !== props.value.mode && (mode !== 'auto_execute' || props.value.automaticAvailable))
      emit('update', { action: 'mode', mode });
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .preferences {
    height: 100%;
    overflow: auto;
    padding: .ui-space(20px) [] 0;
    box-sizing: border-box;
  }
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(10px) [];
    margin: .ui-space(10px) [] 0;
    flex-wrap: wrap;
  }
  .line span,
  p,
  small {
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
    line-height: 1.7;
  }
  .choice.b_btn {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    width: 100%;
    height: auto;
    text-align: left;
    padding: .ui-space(10px) [];
    white-space: normal;
    line-height: 1.8;
    margin-bottom: .ui-space(8px) [];
  }
  .danger.b_btn {
    color: var(--button-danger-fg);
  }
</style>
