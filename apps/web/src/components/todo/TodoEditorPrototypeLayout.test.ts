import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { suggestTodoPlanEndDate } from './todoDraftNormalizer';

// Layout contracts describe the standard size; other densities are checked in the browser.
const readSource = (file: string) =>
  readFileSync(resolve(process.cwd(), `src/components/todo/${file}`), 'utf8').replace(
    /var\(--ui-[\w-]+,\s*([\d.]+px)\)/g,
    '$1',
  );
const modalSource = readSource('TodoEditorModal.vue');
const simpleSource = readSource('TodoSimpleEditorForm.vue');
const mentionInputSource = readSource('TodoResourceMentionInput.vue');
const reminderSource = readSource('TodoReminderEditor.vue');
const repeatReminderSource = readSource('TodoReminderRepeatEditor.vue');
const independentSource = readSource('TodoIndependentTaskPlanEditor.vue');
const independentTemplate = independentSource.split('<script setup')[0];
const draftSource = readSource('useTodoCreateDraft.ts');
const mobileCreateSource = readFileSync(resolve(process.cwd(), 'src/view/todo/TodoCreate.vue'), 'utf8');
const todoCreateRouteSource = readFileSync(resolve(process.cwd(), 'src/router/modules/todoCreate.ts'), 'utf8');
const quickCaptureSource = readFileSync(resolve(process.cwd(), 'src/components/inbox/QuickCaptureModal.vue'), 'utf8');

describe('待办创建页原型布局', () => {
  it('PC 新建与编辑共用宽幅抽屉和独立滚动的右栏', () => {
    expect(modalSource).toContain('min(1060px, 94vw)');
    expect(simpleSource).toContain('class="todo-simple-editor__preview"');
    expect(simpleSource).toMatch(/\.todo-simple-editor__body[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\) min\(38%, 350px\)/);
    expect(simpleSource).toMatch(/\.todo-simple-editor__preview\s*\{[^}]*overflow-y:\s*auto/);
    expect(simpleSource).toContain('<TodoEditChanges');
    expect(simpleSource).toMatch(/todo-simple-editor__preview[\s\S]*?workspace-panel-bg-color/);
  });

  it('PC 长表单仅滚动内容区，紧凑操作栏始终固定在抽屉底部', () => {
    expect(modalSource).toMatch(
      /\.todo-editor-shell:not\(\.is-mobile\)[\s\S]*?height:\s*100%[\s\S]*?overflow:\s*hidden/,
    );
    expect(simpleSource).toMatch(
      /\.todo-simple-editor\s*\{[\s\S]*?grid-template-rows:\s*minmax\(0, 1fr\) auto[\s\S]*?overflow:\s*hidden/,
    );
    expect(simpleSource).toMatch(/\.todo-simple-editor__main\s*\{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/);
    expect(simpleSource).toMatch(/\.todo-simple-editor__footer[\s\S]*?position:\s*relative[\s\S]*?min-height:\s*70px/);
  });

  it('修改范围和提醒模式用分段按钮，优先级收进选择器', () => {
    expect(simpleSource).toMatch(/todo-simple-editor__priority[\s\S]*?:options="priorityOptions"/);
    expect(reminderSource).toMatch(/todo-reminder-editor-v3__mode[\s\S]*?v-for="option in modeOptions"/);
  });

  it('直接输入 @ 复用光标浮层，共用关联资料入口', () => {
    expect(simpleSource).toContain('<TodoResourceMentionInput');
    expect(mentionInputSource).toContain('<BPopover');
    expect(mentionInputSource).toContain('getTextareaCaretRect');
    expect(mentionInputSource).toContain('toAnchorOffset');
    expect(mentionInputSource).toContain(':show-search="false"');
    expect(mentionInputSource).toContain('inline');
    expect(simpleSource).toContain('<TodoRelatedResources');
  });

  it('提醒方式与周期类型都是三等分整区可点击，移动端保留足够触控高度', () => {
    expect(reminderSource).toMatch(
      /\.todo-reminder-editor-v3__mode\s*\{[\s\S]*?grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/,
    );
    expect(reminderSource).toMatch(
      /\.todo-reminder-editor-v3__mode :deep\(\.b_btn\)\s*\{[\s\S]*?width:\s*100%[\s\S]*?min-width:\s*0/,
    );
    expect(reminderSource).toContain("t('inbox.todoReminderOnceCompact')");
    expect(reminderSource).toContain("t('inbox.todoReminderRepeatCompact')");
    expect(repeatReminderSource).toMatch(
      /\.todo-reminder-repeat__segment\s*\{[\s\S]*?grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/,
    );
    expect(repeatReminderSource).toMatch(
      /\.todo-reminder-repeat__segment :deep\(\.b_btn\)\s*\{[\s\S]*?width:\s*100%[\s\S]*?min-width:\s*0/,
    );
    expect(reminderSource).toMatch(/@media \(max-width: 767px\)[\s\S]*?height:\s*44px[\s\S]*?white-space:\s*nowrap/);
    expect(repeatReminderSource).toMatch(/@media \(max-width: 767px\)[\s\S]*?min-height:\s*44px/);
  });

  it('移动端新建使用通知页式独立路由，保留一页渐进披露和固定底部动作', () => {
    expect(todoCreateRouteSource).toContain("path: '/todo/new'");
    expect(mobileCreateSource).toContain('class="todo-create-page__header"');
    expect(mobileCreateSource).toContain('<TodoSimpleEditorForm');
    expect(mobileCreateSource).toContain('mobile');
    expect(simpleSource).toContain('todo-simple-editor__mobile-preview');
    expect(simpleSource).toContain('todo-simple-editor__footer');
    expect(simpleSource).toMatch(/\.is-mobile \.todo-simple-editor__footer[\s\S]*?position:\s*fixed/);
    expect(simpleSource).not.toContain('mobileStep ===');
    expect(quickCaptureSource).toContain("router.push({ name: 'todoCreate'");
    expect(quickCaptureSource).toContain('state: { todoInitialValues }');
    expect(quickCaptureSource).not.toContain('state: { todoInitialValues: todoDraft.value }');
  });

  it('移动端编辑抽屉只保留底部主保存按钮，不在标题栏重复提交入口', () => {
    expect(modalSource).not.toContain('#header-actions');
    expect(modalSource).not.toContain('simpleEditorRef?.submit()');
    expect(simpleSource).toMatch(
      /\.is-mobile \.todo-simple-editor__footer[\s\S]*?position:\s*fixed[\s\S]*?\.b_btn[\s\S]*?min-height:\s*48px/,
    );
  });

  it('提醒间隔单位不放在同时包裹数字输入的 label 内，避免下拉刚打开就被关闭', () => {
    expect(repeatReminderSource).toContain('class="todo-reminder-repeat__field"');
    expect(repeatReminderSource).toContain(':aria-label="t(\'inbox.todoReminderIntervalUnit\')"');
    expect(repeatReminderSource).not.toContain("<label>\n        <span>{{ t('inbox.todoReminderEvery') }}");
  });

  it('过去日期必须用三个解释清楚的显式选项确认', () => {
    expect(independentSource).toContain("value: 'keep_overdue'");
    expect(independentSource).toContain("value: 'restart_today_keep_count'");
    expect(independentSource).toContain("value: 'skip_missed'");
    expect(independentSource).toContain('v-if="needsPastPolicy"');
    expect(independentSource).toContain("t('inbox.todoGuidedPastTitle')");
    expect(independentSource).toContain('pastPolicyHint(option.value)');
    expect(simpleSource).toContain("displayedPreview.value?.requiredChoices?.includes('pastPolicy')");
  });

  it('高级计划的重复与结束项相邻，提醒和时间可单独展开', () => {
    expect(independentTemplate.indexOf("t('inbox.todoGuidedRepeatTitle')")).toBeLessThan(
      independentTemplate.indexOf("t('inbox.todoGuidedEndTitle')"),
    );
    expect(independentTemplate).toContain('v-show="showReminder"');
    expect(independentTemplate).toContain('v-show="showTime"');
    expect(independentSource).toContain('todo-independent-plan__choices--two');
    expect(independentSource).toContain(':aria-pressed="planType === option.value"');
    expect(independentSource).toContain(':aria-pressed="endMode === option.value"');
    expect(independentSource).toContain(':aria-pressed="!pendingChoice && reminderMode === option.value"');
    expect(independentSource).not.toContain('.b_btn.is-active::before');
    expect(independentSource).toContain('moreSettingsOpen');
    expect(independentSource).toContain('todo-independent-plan-more-fields');
    expect(independentSource).toMatch(
      /\.todo-independent-plan label:not\(\.b-checkbox\),[\s\S]*?\.todo-independent-plan__field[\s\S]*?align-content:\s*start/,
    );
  });

  it('所有待办固定时刻入口都复用共享时间组件，不再回退旧输入框', () => {
    expect(independentSource).toContain('<BTimePicker v-model:value="fixedTime" block');
    expect(independentSource).not.toContain('type="time"');
  });

  it('每条提醒保留催办间隔、次数和历史停止条件控件', () => {
    expect(independentSource).toContain('v-model:value="nudgeIntervalValue"');
    expect(independentSource).toContain('v-model:value="nudgeMaxCount"');
    expect(independentSource).toContain('v-model:value="nudgeStop"');
    expect(independentSource).toContain("'inbox.todoNudgeConfigHint'");
  });

  it('标题和说明共享内容区焦点边框，两端保留主题色', () => {
    expect(simpleSource).toMatch(/todo-simple-editor__content[\s\S]*?focus-within[\s\S]*?var\(--workspace-purple-text\)/);
    expect(simpleSource).toContain('todoEditor.description');
  });

  it('开始和截止按结束方式与提醒时机防呆，并就近解释每个时间字段', () => {
    expect(simpleSource).toMatch(/todoStartAt[\s\S]*?v-model:value="startAt"/);
    expect(independentSource).toContain('todoWorkspace.reminderUsesStart');

    expect(simpleSource).not.toMatch(/v-model:value="startAt"[\s\S]{0,120}todoStartAtOptional/);
    expect(independentSource).toContain('todoWorkspace.reminderUsesDue');
    expect(independentSource).toContain('reminderTriggerHint');
    expect(independentSource).toContain("t('inbox.todoPlanTimezoneHint')");
    expect(independentTemplate.indexOf("triggerType === 'fixed_time'")).toBeLessThan(
      independentTemplate.indexOf("triggerType === 'at_start'"),
    );
    expect(independentSource).not.toContain("t('inbox.todoPlanEndDate')");
  });
});
