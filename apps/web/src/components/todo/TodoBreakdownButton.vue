<template>
  <BButton class="breakdown-trigger" type="soft" size="small" aria-haspopup="dialog" :disabled="disabled || !hasTask" @click="openDialog">
    <SvgIcon :src="icon.organize.spark" size="15" aria-hidden="true" />
    {{ t('aiSkills.todo.breakdownAction') }}
  </BButton>
  <component
    :is="sheet ? BDrawer : BModal"
    v-if="visible"
    v-bind="
      sheet
        ? {
            open: true,
            placement: 'bottom',
            height: failed ? 'auto' : 'min(80vh, var(--ui-layout-680, 680px))',
            panelClass: failed ? 'todo-breakdown-failure-sheet' : undefined,
            bodyPadding: failed ? '0 0 env(safe-area-inset-bottom)' : undefined,
            zIndex: 960,
            showHandle: true,
          }
        : {
            visible: true,
            width: failed ? 'min(var(--ui-layout-540, 540px), 92vw)' : 'min(var(--ui-layout-580, 580px), 92vw)',
            modalClass: failed ? 'todo-breakdown-failure-modal' : undefined,
            showFooter: false,
          }
    "
    :title="t('aiSkills.todo.breakdownDialogTitle')"
    @close="close"
  >
    <div class="breakdown" :class="{ 'breakdown--review': rewrite && rewrites.length > 0, 'is-failed': failed }">
      <div v-if="!failed" class="breakdown__group breakdown__task">
        <small>{{ t('aiSkills.todo.taskLabel') }}</small>
        <strong>{{ title.trim() || description.trim() || originals[0]?.text }}</strong>
      </div>
      <TodoBreakdownOriginal
        v-if="!failed && originals.length && !(rewrite && input)"
        v-model:expanded="expanded"
        :items="originals"
      />
      <template v-if="!input">
        <BRadio
          v-if="originals.length"
          v-model:value="purpose"
          class="breakdown__purpose"
          variant="segment"
          :aria-label="t('aiSkills.todo.stepAction')"
          :options="purposeOptions"
        />
        <div class="breakdown__mode-slot">
          <div class="breakdown__group" :inert="rewrite">
            <strong>{{ t('aiSkills.todo.mode') }}</strong>
            <div class="breakdown__modes breakdown__levels" role="group" :aria-label="t('aiSkills.todo.mode')">
              <BButton
                v-for="option in modes"
                :key="option"
                size="small"
                :aria-pressed="mode === option"
                @click="mode = option"
              >
                {{ t(modeLabels[option]) }}
              </BButton>
            </div>
          </div>
          <div v-if="originals.length" class="breakdown__group" :inert="!rewrite">
            <strong>{{ t('aiSkills.todo.commonRequirements') }}</strong>
            <div class="breakdown__modes" role="group" :aria-label="t('aiSkills.todo.commonRequirements')">
              <BButton
                v-for="key in shortcutKeys"
                :key="key"
                size="small"
                :disabled="!canAppend(t('aiSkills.todo.' + key))"
                @click="appendRequirement(t('aiSkills.todo.' + key))"
              >
                {{ t('aiSkills.todo.' + key) }}
              </BButton>
            </div>
          </div>
        </div>
        <div class="breakdown__group">
          <label :for="requirementsId">{{ t('aiSkills.todo.requirements') }}</label>
          <BInput
            ref="requirementsField"
            :id="requirementsId"
            v-model:value="requirements"
            type="textarea"
            :rows="2"
            :maxlength="200"
            :aria-label="t('aiSkills.todo.requirements')"
            :placeholder="t(rewrite ? 'aiSkills.todo.rewriteHint' : 'aiSkills.todo.requirementsHint')"
          />
        </div>
        <footer>
          <small>{{ t('aiSkills.todo.quotaHint') }}</small>
          <BButton type="primary" :disabled="!hasTask || (!rewrite && !room) || disabled" @click="generate">
            <span class="breakdown__mode-slot">
              <span :inert="rewrite">{{ t('aiSkills.todo.generate') }}</span>
              <span v-if="originals.length" :inert="!rewrite">{{ t('aiSkills.todo.generateRewrite') }}</span>
            </span>
          </BButton>
        </footer>
      </template>
      <template v-else>
        <AiSkillPanel
          ref="panel"
          :title="t('aiSkills.todo.breakdownDialogTitle')"
          skill-id="todo.breakdown"
          surface="todo_editor"
          :actions="[{ id: 'generate', label: t('aiSkills.todo.generate') }]"
          auto-run-action-id="generate"
          explicit-run
          :initial-input="input"
          :show-header="false"
          :show-result-actions="false"
          :show-grounding="false"
          @result="receive"
        >
          <template #error="{ error, retry, acquire }">
            <div class="breakdown-recovery">
              <div role="alert" class="breakdown-recovery__message">
                <span class="breakdown-recovery__symbol" aria-hidden="true">
                  <SvgIcon :src="icon.message.warning" size="27" />
                </span>
                <h3>{{ error.title || t('aiSkills.todo.generationFailed') }}</h3>
                <p>{{ error.message }}</p>
              </div>
              <div class="breakdown-recovery__actions">
                <BButton v-if="retry" type="primary" @click="retry">
                  <SvgIcon :src="icon.infrastructure.refresh" size="16" aria-hidden="true" />
                  {{ t('aiSkills.retry') }}
                </BButton>
                <BButton v-if="acquire" type="primary" @click="acquire">{{ t('entitlementJourney.acquire') }}</BButton>
                <BButton class="breakdown-recovery__adjust" type="text" @click="adjustRequirements">
                  <SvgIcon :src="icon.table_edit" size="16" aria-hidden="true" />
                  {{ t('aiSkills.todo.adjust') }}
                </BButton>
              </div>
            </div>
          </template>
          <template #result>
            <div class="breakdown__group">
              <div class="breakdown__heading">
                <strong>{{
                  t(rewrite ? 'aiSkills.todo.rewriteCount' : 'aiSkills.todo.suggestions', { count: candidateCount })
                }}</strong>
                <BButton class="breakdown__adjust" type="text" size="small" @click="adjustRequirements">
                  <SvgIcon :src="icon.table_edit" size="14" aria-hidden="true" />
                  {{ t('aiSkills.todo.adjust') }}
                </BButton>
              </div>
              <p v-if="input.instruction" class="submitted"
                >{{ t('aiSkills.todo.currentRequirement') }} · {{ input.instruction }}</p
              >
              <div v-if="rewrite && rewrites.length" class="rewrite-compare">
                <div class="rewrite-compare__head">
                  <BCheckbox
                    controlled
                    :aria-label="t('aiSkills.todo.selectRewrites')"
                    :checked="selectableRewrites.length > 0 && picked.length === selectableRewrites.length"
                    :disabled="!selectableRewrites.length"
                    :indeterminate="picked.length > 0 && picked.length < selectableRewrites.length"
                    @update:checked="chosen = $event ? selectableRewrites.map((row) => row.id) : []"
                  >
                    {{ t('common.selectAll') }}
                  </BCheckbox>
                  <span aria-hidden="true">{{ t('aiSkills.todo.before') }}</span>
                  <span aria-hidden="true">{{ t('aiSkills.todo.after') }}</span>
                </div>
                <BCheckbox
                  v-for="row in rewrites"
                  :key="row.id"
                  class="rewrite-compare__row"
                  controlled
                  :checked="chosen.includes(row.id)"
                  :disabled="tooLong(row.text)"
                  @update:checked="toggle(row.id, $event)"
                >
                  <span class="rewrite-compare__before">
                    <span class="rewrite-compare__field">{{ t('aiSkills.todo.before') }}</span>
                    <span>{{ row.original }}</span>
                    <small v-if="row.done">✓ {{ t('aiSkills.todo.stepDone') }}</small>
                  </span>
                  <span class="rewrite-compare__after">
                    <span class="rewrite-compare__field">{{ t('aiSkills.todo.after') }}</span>
                    <span>{{ row.text }}</span>
                    <small v-if="tooLong(row.text)" class="length-warning">
                      {{ t('aiSkills.todo.lengthWarning', { actual: [...row.text].length, limit: lengthLimit }) }}
                    </small>
                  </span>
                </BCheckbox>
              </div>
              <small v-else-if="candidates.length">{{ t('aiSkills.todo.pickSteps') }}</small>
              <p v-else>{{ t(rewrite ? 'aiSkills.todo.noRewrites' : 'aiSkills.todo.noSuggestions') }}</p>
              <BCheckbox
                v-for="text in candidates"
                :key="text"
                :checked="chosen.includes(text)"
                controlled
                :disabled="!chosen.includes(text) && picked.length >= room"
                @update:checked="toggle(text, $event)"
              >
                {{ text }}
              </BCheckbox>
            </div>
          </template>
        </AiSkillPanel>
        <TodoBreakdownOriginal
          v-if="failed && originals.length"
          v-model:expanded="expanded"
          :items="originals"
          reference
        />
        <footer v-if="response && candidateCount">
          <small
            >{{ t('aiSkills.todo.selectedCount', { count: picked.length }) }}
            <template v-if="!rewrite && room < candidates.length">
              · {{ t('aiSkills.todo.remaining', { count: room }) }}</template
            >
          </small>
          <BButton
            type="primary"
            :disabled="disabled || !picked.length || (!rewrite && picked.length > room)"
            @click="apply"
          >
            {{ t(rewrite ? 'aiSkills.todo.applyRewrites' : 'aiSkills.todo.append', { count: picked.length }) }}
          </BButton>
        </footer>
        <footer v-else-if="!failed">
          <BButton @click="close">{{ t(response ? 'aiSkills.todo.backToForm' : 'common.close') }}</BButton>
        </footer>
      </template>
    </div>
  </component>
</template>

<script setup lang="ts">
  import TodoBreakdownOriginal from './TodoBreakdownOriginal.vue';
  import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { todoRewriteCharacterLimit, type AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
  import type { TodoChecklistItem } from '@/api/todoApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import { recordAiSkillApplied } from '@/api/aiTelemetry';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useUserStore } from '@/store';
  import {
    existingTodoRows,
    mergeTodoBreakdownChecklist,
    newTodoSteps,
    todoRewriteSuggestions,
    applyTodoRewrites,
  } from './todoBreakdown';

  const props = withDefaults(
    defineProps<{
      todoId?: string | null;
      title?: string;
      description?: string;
      checklist?: readonly TodoChecklistItem[];
      disabled?: boolean;
    }>(),
    { title: '', description: '', checklist: () => [], disabled: false },
  );
  const emit = defineEmits<{ apply: [items: TodoChecklistItem[]] }>();
  const { t, locale } = useI18n();
  const mobile = useMobileLayout();
  const user = useUserStore();
  const requirementsId = useId();
  const requirementsField = ref<InstanceType<typeof BInput> | null>(null);
  const visible = ref(false);
  const sheet = ref(false);
  const expanded = ref(true);
  const modeLabels = {
    missing: 'aiSkills.todo.missing',
    concise: 'aiSkills.todo.breakdownConcise',
    detailed: 'aiSkills.todo.breakdownDetailed',
  } as const;
  type Mode = keyof typeof modeLabels;
  const mode = ref<Mode>('concise');
  const purpose = ref<'add' | 'rewrite'>('add');
  const rewrite = computed(() => purpose.value === 'rewrite');
  const drafts = ref({ add: '', rewrite: '' });
  const requirements = computed({
    get: () => drafts.value[purpose.value],
    set: (value) => {
      drafts.value[purpose.value] = value;
    },
  });
  const shortcutKeys = ['conciseText', 'specificText', 'completionText'];
  const joinedRequirement = (text: string) =>
    [requirements.value.trimEnd(), text].filter(Boolean).join(locale.value.startsWith('zh') ? '；' : '. ');
  const canAppend = (text: string) => !requirements.value.includes(text) && joinedRequirement(text).length <= 200;
  function appendRequirement(text: string) {
    if (canAppend(text)) requirements.value = joinedRequirement(text);
  }
  const snapshot = shallowRef<TodoChecklistItem[]>([]);
  const originals = computed(() => props.checklist.filter((item) => item.text.trim()));
  const modes = computed<Mode[]>(() =>
    originals.value.length ? ['missing', 'concise', 'detailed'] : ['concise', 'detailed'],
  );
  const room = computed(() => Math.max(0, 50 - existingTodoRows(props.checklist).length));
  const purposeOptions = computed(() => [
    { value: 'add', label: t('aiSkills.todo.add'), disabled: !room.value },
    { value: 'rewrite', label: t('aiSkills.todo.rewrite') },
  ]);
  const hasTask = computed(() => Boolean(props.title.trim() || props.description.trim() || originals.value.length));
  const input = shallowRef<Record<string, unknown> | null>(null);
  const response = shallowRef<AiSkillResponse | null>(null);
  const panel = ref<InstanceType<typeof AiSkillPanel> | null>(null);
  const failed = computed(() => Boolean(panel.value?.showingError));
  const chosen = ref<string[]>([]);
  const candidates = computed(() => {
    const result = response.value?.result;
    return result?.draftType === 'todo_breakdown' && Array.isArray(result.checklist)
      ? newTodoSteps(props.checklist, result.checklist)
      : [];
  });
  const rewrites = computed(() =>
    todoRewriteSuggestions(snapshot.value, props.checklist, response.value?.result?.edits),
  );
  const lengthLimit = computed(() => todoRewriteCharacterLimit(String(input.value?.instruction || '')));
  const tooLong = (text: string) => lengthLimit.value !== null && [...text].length > lengthLimit.value;
  const selectableRewrites = computed(() => rewrites.value.filter((row) => !tooLong(row.text)));
  const candidateCount = computed(() => (rewrite.value ? rewrites.value.length : candidates.value.length));
  const picked = computed(() =>
    (rewrite.value ? selectableRewrites.value.map((row) => row.id) : candidates.value).filter((key) =>
      chosen.value.includes(key),
    ),
  );

  function configure() {
    input.value = null;
    response.value = null;
    chosen.value = [];
  }

  async function adjustRequirements() {
    configure();
    await nextTick();
    requirementsField.value?.focus();
  }

  function openDialog() {
    configure();
    sheet.value = mobile.value;
    mode.value = originals.value.length ? 'missing' : 'concise';
    purpose.value = room.value ? 'add' : 'rewrite';
    drafts.value = { add: '', rewrite: '' };
    expanded.value = true;
    visible.value = true;
  }

  function close() {
    visible.value = false;
    configure();
  }
  watch([() => props.todoId, () => user.id, () => user.adminContext?.id], close);

  function generate() {
    if (input.value || props.disabled || (!rewrite.value && !room.value) || !hasTask.value) return;
    snapshot.value = originals.value.map((row) => ({ ...row }));
    input.value = {
      detailLevel: rewrite.value ? 'rewrite' : mode.value,
      instruction: requirements.value.trim(),
      draft: {
        title: props.title.trim(),
        description: props.description.trim(),
        checklist: originals.value.map(({ text, done }) => ({ text: text.trim(), done })),
      },
    };
  }

  function receive(value: AiSkillResponse) {
    response.value = value;
    chosen.value = [];
  }

  function toggle(text: string, checked: boolean) {
    if (checked && (rewrite.value || picked.value.length < room.value)) chosen.value.push(text);
    if (!checked) chosen.value = chosen.value.filter((entry) => entry !== text);
  }

  function apply() {
    if (
      !response.value ||
      props.disabled ||
      !picked.value.length ||
      (!rewrite.value && picked.value.length > room.value)
    )
      return;
    emit(
      'apply',
      rewrite.value
        ? applyTodoRewrites(
            props.checklist,
            selectableRewrites.value.filter((row) => chosen.value.includes(row.id)),
          )
        : mergeTodoBreakdownChecklist(props.checklist, picked.value),
    );
    void recordAiSkillApplied({
      skillId: response.value.skillId,
      requestId: response.value.requestId,
      adoptionKind: 'draft',
      surface: 'todo_editor',
      resourceType: 'todo',
    });
    close();
  }
</script>

<style scoped lang="less">
  .breakdown-trigger.b_btn {
    min-height: var(--ui-control-32, 32px);
    gap: var(--ui-space-5, 5px);
    padding-inline: var(--ui-space-10, 10px);
    font-weight: 600;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border: 1px solid transparent;
  }
  @media (hover: hover) and (pointer: fine) {
    .breakdown-trigger.b_btn:not(:disabled):hover {
      opacity: 1;
      border-color: currentColor;
    }
  }
  .breakdown__levels .b_btn[aria-pressed='true'] {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border: 1px solid currentColor;
  }
  /* BButton 的全属性过渡会延迟隐藏上一组按钮。模式与选中态需在同一帧切换。 */
  .breakdown__mode-slot .b_btn,
  .breakdown__purpose :deep(.b-radio-option) {
    transition: none;
  }
  .breakdown__adjust.b_btn {
    gap: var(--ui-space-5, 5px);
    min-height: var(--ui-control-32, 32px);
    padding-inline: var(--ui-space-6, 6px);
    color: var(--workspace-purple-text);
  }
  .breakdown__heading .breakdown__adjust {
    margin-inline-start: auto;
  }
  @media (hover: hover) and (pointer: fine) {
    .breakdown__adjust.b_btn:hover {
      background: var(--workspace-purple-selected);
      opacity: 1;
    }
  }
  @media (max-width: 767px) {
    .breakdown__purpose.b-radio-options {
      width: 100%;
    }
  }
  .breakdown,
  .breakdown__group {
    display: grid;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .breakdown {
    gap: var(--ui-space-16, 16px);
    color: var(--text-color);
  }
  /* Both modes contribute their wrapped size so the shared input and footer stay in place. */
  .breakdown__mode-slot {
    display: grid;
    min-width: 0;
  }
  .breakdown__mode-slot > * {
    grid-area: 1 / 1;
    align-self: start;
  }
  .breakdown__mode-slot > [inert] {
    visibility: hidden;
  }
  .breakdown small {
    color: var(--desc-color);
  }
  .breakdown__modes,
  .breakdown__heading,
  footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .breakdown__heading,
  footer {
    justify-content: space-between;
  }
  footer {
    border-top: 1px solid var(--surface-border-color);
    padding-top: var(--ui-space-12, 12px);
  }
  footer > :last-child {
    margin-inline-start: auto;
  }
  .breakdown :deep(.ai-skill-panel) {
    padding: 0;
    border: 0;
    background: transparent;
  }
  .breakdown :deep(.b-checkbox) {
    padding-block: var(--ui-space-5, 5px);
  }
  .submitted {
    margin: 0;
    white-space: pre-wrap;
    color: var(--desc-color);
  }
  .breakdown--review .breakdown__task {
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: baseline;
  }
  .breakdown--review .breakdown__task strong {
    font-size: var(--ui-font-14, 14px);
    font-weight: 500;
  }
  .breakdown--review :deep(.ai-skill-panel__result) {
    border: 0;
    padding: 0;
    background: transparent;
  }
  .breakdown--review .submitted {
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .rewrite-compare {
    --pick-width: var(--ui-layout-64, 64px);
    --compare-gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-4, 4px);
    overflow: hidden;
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
    border-radius: 8px;
    font-size: var(--ui-font-12, 12px);
  }
  .rewrite-compare__head,
  .rewrite-compare .rewrite-compare__row {
    display: grid;
    grid-template-columns: var(--pick-width) repeat(2, minmax(0, 1fr));
    column-gap: var(--compare-gap);
    padding-inline: var(--ui-space-12, 12px);
  }
  .rewrite-compare__head {
    align-items: center;
    min-height: var(--ui-control-36, 36px);
    background: var(--workspace-panel-bg-color);
    color: var(--desc-color);
    font-weight: 600;
  }
  .rewrite-compare__head > :last-child {
    color: var(--text-color);
  }
  .rewrite-compare__head .b-checkbox {
    padding-inline: 0;
  }
  .rewrite-compare__head :deep(.b-checkbox__label) {
    font-size: inherit;
    font-weight: 500;
  }
  .rewrite-compare .rewrite-compare__row {
    align-items: start;
    padding-block: var(--ui-space-12, 12px);
    border-top: 1px solid var(--surface-border-color);
  }
  .rewrite-compare__row :deep(.b-checkbox__input) {
    justify-self: start;
    margin-block-start: var(--ui-space-3, 3px);
  }
  .rewrite-compare__row :deep(.b-checkbox__label) {
    grid-column: 2 / -1;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--compare-gap);
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .rewrite-compare__before { color: var(--desc-color); }
  .rewrite-compare__after { font-weight: 600; }
  .rewrite-compare__row small {
    display: block;
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
  }
  .rewrite-compare__field {
    position: absolute;
    clip-path: inset(50%);
  }
  .rewrite-compare__row.is-checked { background: var(--workspace-purple-selected); }
  .rewrite-compare__row.is-disabled { opacity: 1; }
  .rewrite-compare__row.is-disabled :deep(.b-checkbox__input) { opacity: 0.5; }
  .rewrite-compare__row.is-disabled .rewrite-compare__after { color: var(--desc-color); }
  .rewrite-compare__row .length-warning { color: var(--error-color); }
  .rewrite-compare .b-checkbox:focus-visible {
    outline: 2px solid var(--workspace-purple-text);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .rewrite-compare__row:not(.is-checked, .is-disabled):hover { background: var(--workspace-panel-bg-color); }
  }
  @media (max-width: 600px) {
    .rewrite-compare { --pick-width: var(--ui-layout-16, 16px); }
    .rewrite-compare__head { grid-template-columns: 1fr; }
    .rewrite-compare__head .b-checkbox { justify-self: start; }
    .rewrite-compare__head > span { display: none; }
    .rewrite-compare__row :deep(.b-checkbox__label) { grid-template-columns: 1fr; gap: var(--ui-space-6, 6px); }
    .rewrite-compare__before,
    .rewrite-compare__after {
      display: grid;
      grid-template-columns: var(--ui-layout-48, 48px) minmax(0, 1fr);
      column-gap: var(--ui-space-6, 6px);
    }
    .rewrite-compare__field {
      position: static;
      clip-path: none;
      font-size: var(--ui-font-12, 12px);
      font-weight: 500;
      line-height: inherit;
      align-self: baseline;
    }
    .rewrite-compare__after .rewrite-compare__field { font-weight: 600; }
    .rewrite-compare__row small { grid-column: 2; }
  }
  .breakdown :deep(.b-checkbox__label) {
    flex: 1;
    min-width: 0;
  }
  .breakdown-recovery {
    padding: var(--ui-space-12, 12px) var(--ui-space-24, 24px) var(--ui-space-30, 30px);
    text-align: center;
  }
  .breakdown-recovery__message {
    display: grid;
    justify-items: center;
  }
  .breakdown-recovery__symbol {
    display: grid;
    place-items: center;
    width: var(--ui-control-44, 44px);
    height: var(--ui-control-44, 44px);
    border-radius: 50%;
    color: var(--todo-recovery-symbol-color);
    background: var(--todo-recovery-symbol-bg);
  }
  .breakdown-recovery h3 {
    margin: var(--ui-space-12, 12px) 0 0;
    font-size: var(--ui-font-23, 23px);
    font-weight: 650;
    line-height: 1.4;
  }
  .breakdown-recovery p {
    margin: var(--ui-space-5, 5px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.6;
  }
  .breakdown-recovery__actions {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-18, 18px);
  }
  .breakdown-recovery__actions .b_btn {
    min-height: var(--ui-control-36, 36px);
    padding-inline: var(--ui-space-16, 16px);
    gap: var(--ui-space-6, 6px);
    font-weight: 600;
  }
  .breakdown-recovery__adjust.b_btn {
    border: 1px solid currentColor;
    color: var(--workspace-purple-text);
    background: transparent;
  }
  @media (hover: hover) and (pointer: fine) {
    .breakdown-recovery__adjust.b_btn:hover {
      opacity: 1;
      background: var(--workspace-purple-selected);
    }
  }
  :global(.todo-breakdown-failure-modal .modal-content) {
    padding: 0;
    border-radius: 0 0 12px 12px;
  }
  :global(.todo-breakdown-failure-modal .modal-header) {
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px) 0 var(--ui-space-24, 24px);
    border-bottom: 0;
  }
  :global(.todo-breakdown-failure-modal .modal-title) {
    font-size: var(--ui-font-15, 15px);
  }
  :global(.todo-breakdown-failure-sheet.b-drawer-panel .b-drawer-header) {
    border-bottom: 0;
  }
  :global(.todo-breakdown-failure-sheet .b-drawer-header-actions .b-drawer-close.b_btn) {
    background: transparent;
    color: var(--desc-color);
  }
  .breakdown.is-failed {
    gap: 0;
  }
  @media (max-width: 767px) {
    .breakdown-recovery {
      padding: var(--ui-space-8, 8px) var(--ui-space-20, 20px) var(--ui-space-26, 26px);
    }
    .breakdown-recovery h3 { font-size: var(--ui-font-21, 21px); }
    .breakdown-recovery__actions .b_btn { min-height: var(--ui-control-44, 44px); }
  }
</style>
