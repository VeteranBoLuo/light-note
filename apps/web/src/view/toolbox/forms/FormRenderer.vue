<template>
  <form class="collection-renderer" novalidate @submit.prevent="submit">
    <header>
      <span v-if="!preview" class="is-forms" aria-hidden="true"><span class="illustration"></span></span>
      <h1>{{ definition.title }}</h1
      ><p class="collection-description">{{ definition.description }}</p>
    </header>
    <section
      v-for="(q, index) in definition.questions"
      :key="q.id"
      :ref="
        (el) => {
          if (el) fields[q.id] = el as HTMLElement;
        }
      "
      class="collection-question"
      :class="{ 'has-error': fieldError === q.id }"
      tabindex="-1"
      :aria-label="q.title"
    >
      <h3
        ><label
          :for="
            q.allowOther && selectedOptions(q.id).includes(OTHER_OPTION_ID)
              ? `collection-other-${q.id}`
              : `collection-question-${q.id}`
          "
          >{{ index + 1 }}. {{ q.title }}</label
        >
        <span v-if="q.required" class="collection-required">{{ t('collectionForms.requiredSuffix') }}</span></h3
      >
      <BRadio
        v-if="q.type === 'single' || q.type === 'rating'"
        :value="q.type === 'rating' ? String(answers[q.id] ?? '') : selectedOptions(q.id)[0] || ''"
        :options="q.type === 'rating' ? ratings : choiceOptions(q)"
        :variant="q.type === 'rating' ? 'segment' : 'default'"
        vertical
        :aria-label="q.title"
        @update:value="q.type === 'rating' ? (answers[q.id] = $event) : setChoice(q, [$event])"
      />
      <div v-else-if="q.type === 'multiple'" class="collection-options"
        ><BCheckbox
          v-for="o in choiceOptions(q)"
          :key="o.value"
          :model-value="selectedOptions(q.id).includes(o.value)"
          @update:model-value="toggle(q, o.value, $event)"
          >{{ o.label }}</BCheckbox
        ></div
      >
      <BDateTimePicker
        v-else-if="q.type === 'date'"
        :value="String(answers[q.id] ?? '')"
        :aria-label="q.title"
        :show-time="true"
        @update:value="answers[q.id] = $event"
      />
      <BInput
        v-else
        :id="`collection-question-${q.id}`"
        :value="answers[q.id] as string | number"
        :type="q.type === 'long' ? 'textarea' : q.type === 'number' ? 'number' : 'text'"
        :aria-label="q.title"
        :maxlength="q.type === 'long' ? 5000 : 500"
        @update:value="answers[q.id] = $event ?? ''"
      />
      <BInput
        v-if="q.allowOther && selectedOptions(q.id).includes(OTHER_OPTION_ID)"
        :id="`collection-other-${q.id}`"
        :value="choiceAnswerParts(answers[q.id]).otherText || ''"
        :maxlength="FORM_LIMITS.short"
        :aria-label="t('collectionForms.otherAnswerFor', { title: q.title })"
        :placeholder="t('collectionForms.otherPlaceholder')"
        @update:value="updateOther(q, String($event ?? ''))"
      />
      <p v-if="fieldError === q.id" class="collection-error" role="alert">{{ error }}</p>
    </section>
    <p v-if="error && !fieldError" class="collection-error" role="alert">{{ error }}</p>
    <p v-if="preview" class="collection-muted">{{ t('collectionForms.previewHint') }}</p>
    <BButton v-else type="primary" :loading="busy" native-type="submit">{{
      busy ? t('collectionForms.submitting') : submitLabel || t('collectionForms.submit')
    }}</BButton>
  </form>
</template>
<script setup lang="ts">
  import './forms.css';
  import { useI18n } from 'vue-i18n';
  const { t } = useI18n();
  import { reactive, ref } from 'vue';
  import {
    validateAnswers,
    FormError,
    type FormDefinition,
    type FormAnswers,
    type FormQuestion,
    choiceAnswerParts,
    OTHER_OPTION_ID,
    FORM_LIMITS,
  } from '@lightnote/shared/collection-forms';
  import BDateTimePicker from '@/components/base/BasicComponents/BDateTimePicker.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  const props = defineProps<{
    definition: FormDefinition;
    preview?: boolean;
    busy?: boolean;
    initialAnswers?: FormAnswers;
    submitLabel?: string;
  }>();
  const emit = defineEmits<{ submit: [answers: FormAnswers] }>();
  const answers = reactive<FormAnswers>(
      props.preview
        ? {}
        : (Object.fromEntries(
            Object.entries(JSON.parse(JSON.stringify(props.initialAnswers || {}))).filter(([id]) =>
              props.definition.questions.some((q) => q.id === id),
            ),
          ) as FormAnswers),
    ),
    error = ref(''),
    fieldError = ref(''),
    fields: Record<string, HTMLElement> = {};
  defineExpose({ getAnswers: (): FormAnswers => JSON.parse(JSON.stringify(answers)) });
  const ratings = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: t('collectionForms.score', { score: n }) }));
  function choiceOptions(q: FormQuestion) {
    return [
      ...q.options.map((o) => ({ value: o.id, label: o.label })),
      ...(q.allowOther ? [{ value: OTHER_OPTION_ID, label: t('collectionForms.otherOption') }] : []),
    ];
  }
  function selectedOptions(id: string) {
    const { optionIds, otherText } = choiceAnswerParts(answers[id]);
    return [...optionIds, ...(otherText !== null ? [OTHER_OPTION_ID] : [])];
  }
  function setChoice(q: FormQuestion, selected: string[]) {
    const otherSelected = q.allowOther && selected.includes(OTHER_OPTION_ID);
    const optionIds = q.allowOther ? selected.filter((id) => id !== OTHER_OPTION_ID) : selected;
    answers[q.id] = otherSelected
      ? { optionIds, otherText: choiceAnswerParts(answers[q.id]).otherText || '' }
      : q.type === 'single'
        ? optionIds[0] || ''
        : optionIds;
    refreshError(q);
  }
  function updateOther(q: FormQuestion, otherText: string) {
    answers[q.id] = { optionIds: choiceAnswerParts(answers[q.id]).optionIds, otherText };
    refreshError(q);
  }
  function showError(e: unknown) {
    const code = (e as FormError).code;
    error.value =
      code === 'otherRequired' || code === 'otherTooLong' ? t('collectionForms.' + code) : (e as Error).message;
    fieldError.value = (e as FormError).field || '';
  }
  function refreshError(q: FormQuestion) {
    if (fieldError.value !== q.id) return;
    try {
      validateAnswers({ ...props.definition, questions: [q] }, { [q.id]: answers[q.id] });
      error.value = '';
      fieldError.value = '';
    } catch (e) {
      showError(e);
    }
  }
  function toggle(q: FormQuestion, option: string, checked: boolean) {
    const values = selectedOptions(q.id);
    setChoice(q, checked ? [...values, option] : values.filter((v) => v !== option));
  }
  function submit() {
    if (props.preview || props.busy) return;
    error.value = '';
    fieldError.value = '';
    try {
      emit('submit', validateAnswers(props.definition, answers));
    } catch (e) {
      showError(e);
      fields[fieldError.value]?.focus();
    }
  }
</script>

<style scoped lang="less">
  @import (reference) '../toolboxPresentation.less';
  .toolbox-artwork();
  .collection-renderer,
  .collection-question {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .collection-renderer {
    gap: var(--ui-space-28, 28px);
  }
  .collection-renderer header .is-forms {
    float: right;
    width: var(--ui-layout-80, 80px);
    margin-left: var(--ui-space-12, 12px);
  }
  .collection-renderer header h1,
  .collection-renderer header h2 {
    margin: 0 0 var(--ui-space-8, 8px);
    overflow-wrap: anywhere;
    line-height: 1.35;
    font-size: var(--ui-font-22, 22px);
  }
  .collection-description {
    font-size: var(--ui-font-14, 14px);
    line-height: 1.75;
    color: var(--workspace-muted);
    margin: 0;
  }
  .collection-question {
    box-sizing: border-box;
    gap: var(--ui-space-14, 14px);
    border-radius: 8px;
    scroll-margin-block: var(--ui-space-24, 24px);
  }
  .collection-question.has-error {
    outline: 1px solid var(--danger-color);
    outline-offset: var(--ui-space-6, 6px);
  }
  .collection-question h3 {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    overflow-wrap: anywhere;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.6;
    margin: 0;
  }
  .collection-required {
    flex: none;
    color: var(--danger-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
  }
  .collection-options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px) var(--ui-space-24, 24px);
    align-items: center;
  }
  .collection-options :deep(.b-checkbox) {
    max-width: 100%;
    overflow-wrap: anywhere;
    white-space: normal;
    min-height: var(--ui-control-32, 32px);
  }
  .collection-question :deep(.b-radio-options.is-segment) {
    width: 100%;
    padding: 0;
    gap: var(--ui-space-6, 6px);
    border: 0;
    background: transparent;
  }
  .collection-question :deep(.is-segment .b-radio-option.b_btn) {
    min-height: var(--ui-control-40, 40px);
    padding-inline: var(--ui-space-2, 2px);
    border: 1px solid var(--workspace-border);
    border-radius: 9px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .collection-question :deep(.is-segment .b-radio-option.b_btn.is-selected) {
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--white-color, #fff);
  }
  .collection-question :deep(.b-datetime-trigger) {
    width: 100%;
    justify-content: flex-start;
  }
  .collection-renderer > .b_btn {
    width: 100%;
    min-height: var(--ui-control-44, 44px);
  }
  @media (max-width: 767px) {
    .collection-renderer {
      gap: var(--ui-space-22, 22px);
    }
    .collection-renderer header .is-forms {
      width: var(--ui-layout-56, 56px);
    }
    .collection-question :deep(.is-segment .b-radio-option.b_btn),
    .collection-options :deep(.b-checkbox) {
      min-height: var(--mobile-touch-size);
    }
    .collection-options {
      gap: var(--ui-space-6, 6px) var(--ui-space-14, 14px);
    }
  }
</style>
