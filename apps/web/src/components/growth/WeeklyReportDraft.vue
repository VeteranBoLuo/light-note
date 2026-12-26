<template>
  <div class="wr-draft" :class="{ 'is-mobile': isMobile, 'has-rail': groups.length }">
    <BButton
      v-if="isMobile && groups.length"
      class="wr-rail-toggle"
      type="text"
      :aria-expanded="railOpen"
      @click="railOpen = !railOpen"
    >
      <span>{{ t('growth.wrRailToggle', { sources: sourceLabel }) }}</span>
      <SvgIcon :src="icon.pagination.chevron" size="10" aria-hidden="true" :class="{ 'is-up': railOpen }" />
    </BButton>

    <div class="wr-paper">
      <AiSkillPanel
        v-if="generating"
        v-auto-scrollbar
        class="wr-generating"
        :title="t('growth.wrAnalyze')"
        skill-id="routine.weekly_report"
        surface="weekly_report"
        :initial-input="{ period: report.kind, start: report.start, dataEnd: report.dataEnd }"
        :actions="[{ id: 'analyze', label: t('growth.wrAnalyze') }]"
        auto-run-action-id="analyze"
        explicit-run
        streaming
        plain-stream
        :format-stream="weeklyReportDraftText"
        :show-header="false"
        :show-grounding="false"
        :show-result-actions="false"
        @busy="emit('busy', $event)"
        @result="receive"
      />
      <template v-else>
        <p v-if="generated?.unverified.length" class="wr-unverified" role="status">
          {{ t('growth.wrUnverified', { numbers: listOf(generated.unverified) }) }}
        </p>
        <label class="wr-paper-label" :for="editorId">{{ t('growth.wrDraft') }}</label>
        <BInput
          :id="editorId"
          v-model:value="text"
          class="wr-editor"
          type="textarea"
          :maxlength="TEXT_LIMIT"
          :placeholder="t('growth.wrDraftPlaceholder')"
          :disabled="saving"
        />
      </template>
    </div>

    <aside v-if="groups.length && (!isMobile || railOpen)" v-auto-scrollbar class="wr-rail">
      <p>{{ t(cited ? 'growth.wrRailHint' : 'growth.wrRailPending') }}</p>
      <section v-for="group in groups" :key="group.title">
        <h3>{{ group.title }}</h3>
        <WeeklyReportItemList :items="group.items" @open="emit('open', $event)" />
      </section>
    </aside>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import {
    readWeeklyReportDraft,
    weeklyReportDraftSources,
    weeklyReportDraftText,
    weeklyReportSourceLabel,
    type NormalizedWeeklyReport,
    type WeeklyReportEntry,
    type WeeklyReportGenerated,
  } from '@/utils/weeklyReport';
  import WeeklyReportItemList from './WeeklyReportItemList.vue';

  const TEXT_LIMIT = 12000;

  const props = defineProps<{
    report: NormalizedWeeklyReport;
    /** 当前草稿由 AI 写出时的原始结果。 */
    generated?: WeeklyReportGenerated;
    generating: boolean;
    saving: boolean;
  }>();
  const text = defineModel<string>('text', { required: true });
  const emit = defineEmits<{
    busy: [active: boolean];
    generated: [draft: WeeklyReportGenerated];
    open: [item: WeeklyReportEntry];
  }>();
  const { t, locale } = useI18n();
  const isMobile = useMobileLayout();
  const editorId = useId();
  const railOpen = ref(false);

  // 写完后只列正文真正用到的素材；重新生成期间回到全部素材。
  const cited = computed(() => (!props.generating && props.generated?.sources.length ? props.generated.sources : null));
  const sources = computed(() =>
    cited.value
      ? {
          notes: cited.value.filter(({ type }) => type === 'note'),
          todos: cited.value.filter(({ type }) => type === 'todo'),
          others: cited.value.filter(({ type }) => type === 'bookmark' || type === 'file'),
        }
      : weeklyReportDraftSources(props.report),
  );
  const sourceLabel = computed(() => weeklyReportSourceLabel(sources.value, t, locale.value));
  const groups = computed(() => {
    const { notes, todos, others } = sources.value;
    return [
      { title: t('growth.wrTypeNote'), items: notes },
      { title: t('growth.wrDoneTodos'), items: todos },
      { title: t('growth.wrNewItems'), items: others },
    ].filter((group) => group.items.length);
  });

  function listOf(values: string[]) {
    return values.join(locale.value === 'en-US' ? ', ' : '、');
  }

  function receive(response: AiSkillResponse) {
    if (response.result?.kind !== 'grounded_markdown' || typeof response.result.content !== 'string') return;
    emit(
      'generated',
      readWeeklyReportDraft(response.result.content, response.sources, response.result.unverifiedNumbers),
    );
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';

  .wr-draft {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
    --wr-paper-y: var(--ui-space-24, 24px);
    --wr-paper-x: var(--ui-space-28, 28px);
  }
  .wr-draft.has-rail {
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-272, 272px);
  }

  .wr-paper {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  // 整个左栏就是稿纸，用内描边表示焦点，不再画一层输入框。
  .wr-paper:focus-within {
    box-shadow: inset 0 0 0 1px var(--bl-input-focus-border-color);
  }
  .wr-paper-label {
    position: absolute;
    /* ui-density-fixed: 仅供读屏识别的隐藏标签 */
    width: 1px;
    /* ui-density-fixed: 仅供读屏识别的隐藏标签 */
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .wr-unverified {
    margin: 0;
    padding: var(--ui-space-10, 10px) var(--wr-paper-x);
    border-bottom: 1px solid var(--surface-divider-color);
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }
  .wr-editor,
  .wr-generating {
    flex: 1;
    min-height: 0;
  }
  .wr-editor :deep(.b-textarea) {
    display: block;
    height: 100%;
    .workspace-bare-input();
    resize: none;
    border-radius: 0;
    padding-block: var(--wr-paper-y);
    // BInput 内联预留前后缀空间，正文按阅读区留白。
    padding-inline: var(--wr-paper-x) !important;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.9;
    // 正文按词换行，不沿用输入框的逐字断开。
    word-break: normal;
    caret-color: var(--primary-color);
  }

  // 生成中的文字与编辑时落在同一位置，完成后切换不跳动；停止入口在底栏。
  .wr-generating.ai-skill-panel {
    border: 0;
    border-radius: 0;
    background: transparent;
    overflow-y: auto;
    padding: var(--wr-paper-y) var(--wr-paper-x);
  }
  .wr-generating :deep(.ai-skill-panel__preview) {
    padding: 0;
    background: transparent;
  }
  .wr-generating :deep(.ai-skill-panel__preview-bar .ai-skill-panel__stop),
  .wr-generating :deep(.ai-skill-panel__preview-bar:not(:last-child)) {
    display: none;
  }
  .wr-generating :deep(.ai-skill-panel__plain-stream) {
    padding: 0;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.9;
  }
  .wr-generating :deep(.ai-skill-panel__plain-stream)::after {
    content: '';
    display: inline-block;
    /* ui-density-fixed: 光标线宽，不随密度变化 */
    width: 2px;
    /* ui-density-fixed: 光标高度跟随字号 */
    height: 1.1em;
    /* ui-density-fixed: 光标与文字的细小间隔 */
    margin-left: 2px;
    background: var(--primary-color);
    vertical-align: -0.15em;
  }

  .wr-rail {
    min-height: 0;
    padding: var(--ui-space-20, 20px);
    border-left: 1px solid var(--surface-divider-color);
    background: var(--surface-panel-bg);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .wr-rail p {
    margin: 0 0 var(--ui-space-12, 12px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }
  .wr-rail h3 {
    margin: 0 0 var(--ui-space-2, 2px);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
  }
  .wr-rail section + section {
    margin-top: var(--ui-space-18, 18px);
  }

  .wr-draft.is-mobile {
    display: flex;
    flex-direction: column;
    /* ui-density-fixed: 移动端固定标准密度 */
    --wr-paper-y: 16px;
    /* ui-density-fixed: 移动端固定标准密度 */
    --wr-paper-x: 20px;
  }
  .is-mobile .wr-paper {
    flex: 1;
    order: 2;
    background: var(--background-color);
  }
  .is-mobile .wr-editor :deep(.b-textarea),
  .is-mobile .wr-generating :deep(.ai-skill-panel__plain-stream) {
    /* ui-density-fixed: 移动端正文不小于 16px，避免聚焦时页面放大 */
    font-size: 16px;
    line-height: 1.8;
  }
  .is-mobile .wr-rail-toggle.b_btn {
    flex: none;
    justify-content: space-between;
    width: 100%;
    /* ui-density-fixed: 移动端固定触控高度 */
    height: 46px;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 0 20px;
    border-radius: 0;
    background: var(--surface-panel-bg);
    color: var(--desc-color);
    /* ui-density-fixed: 移动端固定标准密度 */
    font-size: 13px;
  }
  .wr-rail-toggle span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wr-rail-toggle .is-up {
    transform: rotate(180deg);
  }
  .is-mobile .wr-rail {
    flex: 0 1 auto;
    max-height: 45%;
    /* ui-density-fixed: 移动端固定标准密度 */
    padding: 4px 20px 14px;
    border: 0;
    border-bottom: 1px solid var(--surface-divider-color);
  }
</style>
