import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import TodoSimpleEditorForm from './TodoSimpleEditorForm.vue';
import type { TodoEditorSubmission, TodoItem } from '@/api/todoApi';
import zhCN from '@/i18n/locales/zh-CN';
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { success: vi.fn(), warning: vi.fn() } }));
const mocks = vi.hoisted(() => ({ preview: vi.fn() }));
vi.mock('@/api/todoApi', async (original) => ({
  ...(await original<typeof import('@/api/todoApi')>()),
  previewTodoPlanV2: mocks.preview,
  previewTodoPlanUpdateV2: mocks.preview,
  getTodoLists: vi.fn().mockResolvedValue({ status: 200, data: { items: [] } }),
}));
vi.mock('@/api/tagSpace', async (original) => ({
  ...(await original<typeof import('@/api/tagSpace')>()),
  fetchSelectableTags: vi.fn().mockResolvedValue([]),
}));
let cleanup: (() => void) | undefined;
const response = (hash: string, requiredChoices: string[] = []) => ({
  status: 200,
  data: {
    previewHash: hash,
    requiredChoices,
    occurrenceCount: 1,
    generatedNowCount: 1,
    reminderJobCount: 0,
    displaySummary: { title: '单条待办', range: '无日期', timing: '', reminder: '不提醒' },
  },
});
function mount(item?: TodoItem, mobile = false) {
  const saving = ref(false);
  const submissions: TodoEditorSubmission[] = [];
  const form = ref<{
    submit: () => void;
    compareLatest: (item: TodoItem) => void;
    refreshPreview: () => void;
    isDirty: () => boolean;
    revealChecklist: () => Promise<void>;
    revealSection: (section: 'time') => Promise<void>;
  }>();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(TodoSimpleEditorForm, {
        item,
        mobile,
        ref: form,
        saving: saving.value,
        onSubmit: (value: TodoEditorSubmission) => submissions.push(value),
      }),
  });
  app.use(createPinia());
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN }, missingWarn: false }));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return {
    form,
    host,
    saving,
    submissions,
    setTitle: async (value: string) => {
      const input = host.querySelector<HTMLTextAreaElement>('.title textarea')!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await nextTick();
    },
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  mocks.preview.mockReset();
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
});
describe('simple todo editor submission', () => {
  it.each([false, true])('切换安排保持焦点，展开规则后切回原来的单条计划（移动端 %s）', async (mobile) => {
    mocks.preview.mockResolvedValue(response('toggle'));
    const { host, form } = mount({
      id: 'one', title: '每周复盘', priority: 1, status: 'pending', planVersion: 2,
      dueAt: '2026-12-29 14:15:00', createdAt: '', updatedAt: '',
    }, mobile);
    const findSwitch = () => host.querySelector<HTMLElement>('.arrangement [role="group"] button:last-child')!;
    const toggle = findSwitch();
    toggle.focus();
    toggle.click();
    await vi.advanceTimersByTimeAsync(300);
    expect(findSwitch()).toBe(toggle);
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.todo-independent-plan__timing')?.getAttribute('style')).toContain('display: none');
    expect(host.querySelector('.todo-independent-plan__step')?.getAttribute('style')).toContain('display: none');
    expect(host.querySelector('.todo-independent-plan > button')?.getAttribute('aria-expanded')).toBe('false');
    expect(mocks.preview.mock.lastCall?.[2]).toMatchObject({
      taskMode: 'independent', timing: { anchorDate: '2026-12-29', dueTime: '14:15' },
    });
    if (mobile) {
      host.querySelector<HTMLButtonElement>('footer .check-changes')!.click();
      await nextTick();
    }
    const delta = document.querySelector('.todo-changes')!;
    expect(delta.textContent).toContain('重复');
    expect(delta.textContent).not.toContain('提醒时间');
    if (mobile) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await vi.advanceTimersByTimeAsync(350);
    }
    host.querySelector<HTMLButtonElement>('.todo-independent-plan > button')!.click();
    await nextTick();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    host.querySelector<HTMLButtonElement>('.arrangement [role="group"] button')!.click();
    await vi.advanceTimersByTimeAsync(300);
    expect(findSwitch()).toBe(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(host.querySelector('.todo-independent-plan__step')).toBeNull();
    expect(mocks.preview.mock.lastCall?.[2]).toMatchObject({
      taskMode: 'single', title: '每周复盘', plan: { type: 'once' },
      timing: { anchorDate: '2026-12-29', dueTime: '14:15' },
    });
    expect(host.querySelector('.todo-changes')).toBeNull();
    expect(form.value!.isDirty()).toBe(false);
  });

  it('标题保留单行语义，输入法确认不抢焦点，回车进入能换行的说明', async () => {
    const { host, setTitle } = mount();
    const title = host.querySelector<HTMLTextAreaElement>('.title textarea')!;
    const description = host.querySelector<HTMLTextAreaElement>('.description textarea')!;
    title.focus();
    await setTitle('周报\n初稿');
    expect(title.value).toBe('周报 初稿');
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    expect(document.activeElement).toBe(title);
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(document.activeElement).toBe(description);
    description.value = '第一行\n第二行';
    description.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    host.querySelector<HTMLButtonElement>('.arrangement [role="group"] button:last-child')!.click();
    await nextTick();
    expect(description.value).toBe('第一行\n第二行');
  });

  it('新建时收起可选字段，直接编辑时间会定位并展开日期，切换不影响草稿', async () => {
    const { form, host } = mount();
    const time = host.querySelector<HTMLButtonElement>('.todo-simple-editor__time button')!;
    const extras = host.querySelector<HTMLButtonElement>('.todo-simple-editor__extras button')!;
    expect(time.getAttribute('aria-expanded')).toBe('false');
    expect(extras.getAttribute('aria-expanded')).toBe('false');
    await form.value!.revealSection('time');
    expect(time.getAttribute('aria-expanded')).toBe('true');
    extras.click();
    await nextTick();
    expect(extras.getAttribute('aria-expanded')).toBe('true');
    expect(form.value!.isDirty()).toBe(false);
  });

  it('空白待办也能查看拆解说明，收起子事项后同时关闭说明', async () => {
    const { form, host } = mount();
    const toggle = host.querySelector<HTMLButtonElement>('.todo-checklist-editor__toggle')!;
    toggle.click();
    await nextTick();
    const help = host.querySelector<HTMLButtonElement>('.breakdown-help')!;
    expect(host.querySelector<HTMLButtonElement>('.breakdown-trigger')!.disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(250);
    help.click();
    await nextTick();
    const id = help.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)?.getAttribute('role')).toBe('tooltip');
    expect(form.value!.isDirty()).toBe(false);
    toggle.click();
    await nextTick();
    expect(help.getAttribute('aria-expanded')).toBe('false');
    expect(form.value!.isDirty()).toBe(false);
  });

  it('子事项编辑入口展开区域并定位，不修改草稿', async () => {
    const { form, host } = mount();
    const heading = host.querySelector<HTMLElement>('.todo-checklist-editor__toggle')!;
    heading.scrollIntoView = vi.fn();
    const panel = host.querySelector<HTMLElement>('.todo-checklist-editor__panel')!;
    expect(panel.hasAttribute('inert')).toBe(true);
    await form.value!.revealChecklist();
    expect(panel.hasAttribute('inert')).toBe(false);
    expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
    expect(form.value!.isDirty()).toBe(false);
  });

  it('草稿变更立即使旧预览失效，慢响应不能覆盖新标题；同稿重试复用幂等键', async () => {
    let first!: (v: unknown) => void, second!: (v: unknown) => void;
    mocks.preview
      .mockImplementationOnce(() => new Promise((resolve) => (first = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (second = resolve)));
    const { form, setTitle, submissions } = mount();
    expect(form.value!.isDirty()).toBe(false);
    await setTitle('旧标题');
    await vi.advanceTimersByTimeAsync(300);
    await setTitle('最新标题');
    form.value!.submit();
    expect(submissions).toHaveLength(0);
    first(response('old'));
    await vi.advanceTimersByTimeAsync(300);
    form.value!.submit();
    expect(submissions).toHaveLength(0);
    second(response('new'));
    await vi.advanceTimersByTimeAsync(0);
    await nextTick();
    form.value!.submit();
    form.value!.submit();
    expect(submissions).toHaveLength(2);
    expect(submissions[0]).toMatchObject({ kind: 'v2', payload: { title: '最新标题', previewHash: 'new' } });
    if (submissions[0].kind === 'v2' && submissions[1].kind === 'v2')
      expect(submissions[0].payload.idempotencyKey).toBe(submissions[1].payload.idempotencyKey);
    expect(form.value!.isDirty()).toBe(true);
  });
  it('重算预览和重复保存都绑定最初打开的编辑版本', async () => {
    const item = {
      id: 'a',
      title: '改签',
      status: 'pending',
      planVersion: 2,
      priority: 1,
      checklist: [],
      createdAt: '',
      updatedAt: '',
      editVersion: 'original',
    } as TodoItem;
    mocks.preview.mockResolvedValue(response('ready'));
    const { form, setTitle, submissions } = mount(item);
    await vi.advanceTimersByTimeAsync(300);
    item.editVersion = 'remote';
    await setTitle('改签去南站');
    await vi.advanceTimersByTimeAsync(300);
    expect(mocks.preview).toHaveBeenLastCalledWith(
      'a',
      'current',
      expect.objectContaining({ editVersion: 'original' }),
    );
    form.value!.submit();
    form.value!.submit();
    expect(submissions).toHaveLength(2);
    for (const submission of submissions) {
      expect(submission.payload).toMatchObject({ title: '改签去南站', editVersion: 'original', previewHash: 'ready' });
    }
  });

  it('保存时锁定标题和说明，保存失败后同一份草稿可继续编辑', async () => {
    mocks.preview.mockResolvedValue(response('ready'));
    const { host, form, saving, setTitle, submissions } = mount();
    await setTitle('核对计划');
    await vi.advanceTimersByTimeAsync(300);
    const title = host.querySelector<HTMLTextAreaElement>('.todo-simple-editor__content .title textarea')!;
    const notes = host.querySelector<HTMLTextAreaElement>('.todo-simple-editor__content .description textarea')!;
    saving.value = true;
    await nextTick();
    expect(title.disabled && notes.disabled).toBe(true);
    form.value!.submit();
    expect(submissions).toHaveLength(0);
    saving.value = false;
    await nextTick();
    expect(title.disabled || notes.disabled).toBe(false);
    expect(title.value).toBe('核对计划');
    form.value!.submit();
    expect(submissions).toHaveLength(1);
  });

  it('没有改动或撤销全部改动后不提交编辑', async () => {
    mocks.preview.mockResolvedValue(response('ready'));
    const { form, host, setTitle, submissions } = mount({
      id: '1', title: '校对', priority: 1, status: 'pending', planVersion: 2, createdAt: '', updatedAt: '',
    } as TodoItem);
    await vi.advanceTimersByTimeAsync(300);
    form.value!.submit();
    await setTitle('校对文稿');
    expect(form.value!.isDirty()).toBe(true);
    expect(host.querySelector('.todo-changes del')?.textContent).toBe('校对');
    expect(host.querySelector('.todo-changes strong')?.textContent).toBe('校对文稿');
    await setTitle('校对');
    expect(host.querySelector('.todo-changes')).toBeNull();
    await vi.advanceTimersByTimeAsync(300);
    expect(form.value!.isDirty()).toBe(false);
    form.value!.submit();
    expect(submissions).toHaveLength(0);
  });

  it.each([false, true])('单条待办预览常驻，关闭提醒后清除上次提醒时间（移动端 %s）', async (mobile) => {
    const ok = response('one');
    mocks.preview.mockResolvedValue({ ...ok, data: { ...ok.data, nextReminderAt: '2027-02-02 16:37:00' } });
    const { host, setTitle } = mount(undefined, mobile);
    await setTitle('交报名表');
    const row = host.querySelector<HTMLButtonElement>('.reminder .todo-editor-row')!;
    const choose = async (text: string) => {
      row.click();
      await nextTick();
      const options = host.querySelectorAll<HTMLButtonElement>('.todo-reminder-editor-v3__mode button');
      Array.from(options).find(button => button.textContent?.includes(text))!.click();
      await nextTick();
      row.click();
      await vi.advanceTimersByTimeAsync(300);
    };
    await choose('按周期提醒');
    const preview = host.querySelector(mobile ? 'footer .todo-simple-editor__mobile-preview' : '.todo-simple-editor__preview')!;
    expect(preview.textContent).toContain('16:37');
    await choose('不提醒');
    expect(preview.isConnected).toBe(true);
    expect(preview.textContent).not.toContain('16:37');
  });

  it.each([false, true])('未设置时间也能查看标题、说明和安排，切换重复后不丢草稿（移动端 %s）', async (mobile) => {
    mocks.preview.mockResolvedValue(response('draft'));
    const { host, setTitle, submissions } = mount(undefined, mobile);
    const sidebar = host.querySelector('.todo-simple-editor__preview');
    if (mobile) expect(host.querySelector('footer .todo-simple-editor__mobile-preview')).not.toBeNull();
    else expect(sidebar?.textContent).toContain('待办标题');
    await setTitle('整理反馈');
    const input = host.querySelector<HTMLTextAreaElement>('.description textarea')!;
    input.value = '核对本周反馈';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const modes = host.querySelectorAll<HTMLButtonElement>('.arrangement [role="group"] button');
    modes[1].click();
    await nextTick();
    expect(host.querySelector('.todo-simple-editor__preview')).toBe(sidebar);
    modes[0].click();
    await vi.advanceTimersByTimeAsync(300);
    if (mobile) {
      host.querySelector<HTMLButtonElement>('footer .todo-simple-editor__mobile-preview')!.click();
      await nextTick();
    }
    const preview = document.querySelector('.todo-plan-preview')!;
    for (const text of ['整理反馈', '核对本周反馈', '不提醒']) expect(preview.textContent).toContain(text);
    expect(submissions).toHaveLength(0);
  });

  it('手机编辑从底部核对修改，可继续查看完整预览，草稿保持原样', async () => {
    mocks.preview.mockResolvedValue(response('review'));
    const { host, setTitle, submissions } = mount({
      id: 'edit', title: '初稿', priority: 1, status: 'pending', planVersion: 2, createdAt: '', updatedAt: '',
    }, true);
    await setTitle('定稿');
    await vi.advanceTimersByTimeAsync(300);
    expect(host.querySelector('.todo-edit-review')).toBeNull();
    const review = host.querySelector<HTMLButtonElement>('footer .check-changes')!;
    expect(review.textContent).toContain('1 项');
    review.click();
    await nextTick();
    expect(document.querySelector('.todo-changes del')?.textContent).toBe('初稿');
    expect(document.querySelector('.todo-changes strong')?.textContent).toBe('定稿');
    document.querySelector<HTMLButtonElement>('.todo-edit-review button')!.click();
    await nextTick();
    expect(document.querySelector('.todo-plan-preview')).not.toBeNull();
    expect(host.querySelector<HTMLTextAreaElement>('.title textarea')?.value).toBe('定稿');
    expect(submissions).toHaveLength(0);
  });

  it('重算失败清除旧计划，原稿重试成功后使用新的校验结果', async () => {
    mocks.preview.mockResolvedValueOnce(response('old')).mockRejectedValueOnce(new Error('预览中断'))
      .mockResolvedValueOnce(response('new'));
    const { host, form, setTitle, submissions } = mount();
    await setTitle('初稿');
    await vi.advanceTimersByTimeAsync(300);
    expect(host.querySelector('.todo-plan-preview__schedule')).not.toBeNull();
    await setTitle('定稿');
    await vi.advanceTimersByTimeAsync(300);
    expect(host.querySelector('.todo-plan-preview__schedule')).toBeNull();
    expect(host.querySelector('.todo-simple-editor__footer-status')?.textContent).toContain('预览中断');
    form.value!.submit();
    expect(submissions).toHaveLength(0);
    host.querySelector<HTMLButtonElement>('.todo-simple-editor__footer-status button')!.click();
    await vi.advanceTimersByTimeAsync(0);
    form.value!.submit();
    expect(submissions[0]).toMatchObject({ payload: { title: '定稿', previewHash: 'new' } });
  });

  it('内容修改原位更新，保留既有计划展示但旧校验不可提交', async () => {
    mocks.preview.mockResolvedValueOnce(response('ready')).mockImplementation(() => new Promise(() => {}));
    const { host, form, setTitle, submissions } = mount();
    host.querySelector<HTMLButtonElement>('.arrangement [role="group"] button:last-child')!.click();
    await nextTick();
    await setTitle('原标题');
    await vi.advanceTimersByTimeAsync(300);
    await nextTick();
    const schedule = host.querySelector('.todo-plan-preview__schedule');
    expect(schedule).not.toBeNull();
    await setTitle('更新标题');
    expect(host.querySelector('.todo-plan-preview__schedule')).toBe(schedule);
    expect(host.querySelector('.todo-plan-preview__task')?.textContent).toContain('更新标题');
    form.value!.submit();
    expect(submissions).toHaveLength(0);
  });
  it('需要过去日期选择的服务端预览不能提交', async () => {
    mocks.preview.mockResolvedValue(response('needs-choice', ['pastPolicy']));
    const { form, setTitle, submissions } = mount();
    await setTitle('需要确认');
    await vi.advanceTimersByTimeAsync(300);
    form.value!.submit();
    expect(submissions).toHaveLength(0);
  });
  it.each([false, true])('补录开始时间直接保存，错过的提醒只作说明（移动端 %s）', async (mobile) => {
    const ready = response('started');
    mocks.preview.mockResolvedValue({
      ...ready, data: { ...ready.data, reminderMoments: [{ occurrenceNo: 1, moments: [
        { scheduledAtLocal: '2026-12-15 19:30:00', deliverable: false },
      ] }] },
    });
    const { host, form, setTitle, submissions } = mount({
      id: 'one', title: '记录', priority: 1, status: 'pending', planVersion: 2,
      startAt: '2026-12-15 19:30:00', createdAt: '', updatedAt: '',
      reminder: { version: 1, mode: 'once', once: { type: 'at_start' }, channels: ['in_app'] },
    }, mobile);
    await setTitle('记录已开始的工作');
    await vi.advanceTimersByTimeAsync(300);
    expect(host.textContent).toContain('已过的提醒时刻不会补发');
    expect(host.textContent).not.toContain('保留原时间');
    form.value!.submit();
    expect(submissions[0].payload).toMatchObject({
      timing: { startTime: '19:30', dueTime: null }, previewHash: 'started',
    });
    expect(submissions[0].payload.plan.pastPolicy).toBeUndefined();
  });
  it.each([false, true])('单条待办允许确认已过的截止时间，使用新预览保存（移动端 %s）', async (mobile) => {
    mocks.preview.mockResolvedValueOnce(response('past', ['pastPolicy'])).mockResolvedValue(response('confirmed'));
    const { host, form, setTitle, submissions } = mount({
      id: 'one', title: '记录', priority: 1, status: 'pending', planVersion: 2,
      dueAt: '2026-12-30 19:30:00', createdAt: '', updatedAt: '',
    }, mobile);
    await setTitle('记录今天的进度');
    await vi.advanceTimersByTimeAsync(300);
    const notice = host.querySelector(mobile ? '.todo-simple-editor__footer-status' : '.todo-simple-editor__notice')!;
    expect(notice.textContent).toContain('截止时间已过');
    expect(mocks.preview.mock.lastCall?.[2].plan.pastPolicy).toBeUndefined();
    notice.querySelector<HTMLButtonElement>('button')!.click();
    form.value!.submit();
    expect(submissions).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(300);
    expect(mocks.preview.mock.lastCall?.[2].plan.pastPolicy).toBe('keep_overdue');
    expect(host.textContent).not.toContain('截止时间已过');
    form.value!.submit();
    expect(submissions[0].payload).toMatchObject({
      plan: { type: 'once', pastPolicy: 'keep_overdue' },
      timing: { startTime: null, dueTime: '19:30' },
      previewHash: 'confirmed',
    });
  });
  it('已过的截止时间单独说明逾期后果，预览失败时显示实际原因', async () => {
    mocks.preview.mockResolvedValueOnce(response('past', ['pastPolicy']))
      .mockResolvedValueOnce({ status: 400, msg: '截止时间不能早于开始时间' });
    const { host, setTitle } = mount({
      id: 'one', title: '记录', priority: 1, status: 'pending', planVersion: 2,
      dueAt: '2026-12-30 19:30:00', createdAt: '', updatedAt: '',
    });
    await setTitle('更新记录');
    await vi.advanceTimersByTimeAsync(300);
    expect(host.querySelector('.todo-simple-editor__notice')?.textContent).toContain('截止时间已过');
    await setTitle('修改记录');
    await vi.advanceTimersByTimeAsync(300);
    expect(host.querySelector('.todo-simple-editor__notice')?.textContent).toContain('截止时间不能早于开始时间');
    expect(host.querySelector('.todo-simple-editor__notice button')).toBeNull();
    expect(host.querySelector('.todo-simple-editor__footer-status button')).toBeNull();
  });
});

it('过去计划默认保留为逾期，提醒默认关闭；刷新及切换处理方式保留选项，无截止时刻也能创建', async () => {
  const pastResponse = (hash: string, code = 'PAST_OCCURRENCE') => ({
    ...response(hash), data: { ...response(hash).data, warnings: [{ code }] },
  });
  mocks.preview.mockResolvedValue(pastResponse('past'));
  const { host, form, setTitle, submissions } = mount();
  await setTitle('无截止时间');
  const toggle = host.querySelector<HTMLElement>('.arrangement [role="group"] button:last-child')!;
  toggle.click();
  await nextTick();
  await vi.advanceTimersByTimeAsync(300);
  const section = host.querySelector<HTMLElement>('.todo-independent-plan__past')!;
  expect(section).not.toBeNull();
  expect(section.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
  expect(mocks.preview.mock.lastCall?.[0]).toMatchObject({
    plan: { pastPolicy: 'keep_overdue' }, reminder: { mode: 'none' }, timing: { dueTime: null },
  });
  let finish!: (value: unknown) => void;
  mocks.preview.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const clickButton = async (text: string) => {
    [...host.querySelectorAll<HTMLButtonElement>('.todo-independent-plan__choices button')]
      .find(button => button.textContent?.trim() === text)!.click();
    await nextTick();
  };
  for (const label of ['每条一次', '多次催办', '每条一次', '不提醒']) {
    await clickButton(label);
    expect(host.querySelector('.todo-independent-plan__past')).toBe(section);
    await vi.advanceTimersByTimeAsync(300);
    form.value!.submit();
    expect(submissions).toHaveLength(0);
    finish(pastResponse('still-past'));
    await vi.advanceTimersByTimeAsync(0);
    expect(host.querySelector('.todo-independent-plan__past')).toBe(section);
  }
  for (const [index, policy, code] of [
    [1, 'restart_today_keep_count', 'PAST_SCHEDULE_RESTARTED'],
    [2, 'skip_missed', 'PAST_OCCURRENCE'],
    [0, 'keep_overdue', 'PAST_OCCURRENCE'],
  ] as const) {
    section.querySelectorAll<HTMLButtonElement>('button')[index].click();
    await nextTick();
    await vi.advanceTimersByTimeAsync(300);
    expect(mocks.preview.mock.lastCall?.[0].plan.pastPolicy).toBe(policy);
    form.value!.submit();
    expect(submissions).toHaveLength(0);
    finish(pastResponse(policy, code));
    await vi.advanceTimersByTimeAsync(0);
    expect(host.querySelector('.todo-independent-plan__past')).toBe(section);
    expect(section.querySelectorAll('button')[index].getAttribute('aria-pressed')).toBe('true');
  }
  for (const label of ['完成后再次安排', '按日程重复']) {
    await clickButton(label);
    await vi.advanceTimersByTimeAsync(300);
    expect(mocks.preview.mock.lastCall?.[0].plan.pastPolicy).toBe('keep_overdue');
    finish(pastResponse('same-policy'));
    await vi.advanceTimersByTimeAsync(0);
  }
  form.value!.submit();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ kind: 'v2', payload: { timing: { dueTime: null }, plan: { pastPolicy: 'keep_overdue' } } });
  await clickButton('每条一次');
  host.querySelector<HTMLButtonElement>('.arrangement [role="group"] button')!.click();
  await nextTick();
  toggle.click();
  await nextTick();
  await vi.advanceTimersByTimeAsync(300);
  expect(mocks.preview.mock.lastCall?.[0].reminder.mode).toBe('once_per_instance');
  finish(response('future'));
  await vi.advanceTimersByTimeAsync(0);
  expect(host.querySelector('.todo-independent-plan__past')).toBeNull();
});


it('重复待办共用表单，默认仅本次并保留提醒；切换范围后使用原系列规则', async () => {
  mocks.preview.mockResolvedValue(response('edit-series'));
  const item: TodoItem = {
    id: 'instance', title: '编辑系列', status: 'pending', priority: 1, checklist: [{id:'c',text:'已完成子项',done:true}],
    planVersion: 2, seriesId: 'series', occurrenceDate:'2026-09-10', startAt:'2026-09-10 09:00:00', dueAt:'2026-09-10 11:00:00',
    instanceTimezone:'Asia/Shanghai', createdAt:'', updatedAt:'',
    reminder:{mode:'once_per_instance',trigger:{type:'at_start'},channels:['in_app'],quietPolicy:'skip'},
    series:{id:'series',repeatMode:'scheduled',status:'active',timezone:'Asia/Shanghai',version:1,
      plan:{type:'scheduled',frequency:'weekly',weekdays:[2,4],interval:2,end:{mode:'count',count:12}},
      timing:{timezone:'Asia/Shanghai',anchorDate:'2026-09-01',startTime:'09:00',dueTime:'11:00',dueDayOffset:0},
      progress:{completed:0,skipped:0,generated:12,total:12}},
  };
  const { host, form, submissions, setTitle } = mount(item);
  await vi.advanceTimersByTimeAsync(300);
  expect(mocks.preview.mock.lastCall).toEqual(['instance', 'current', expect.objectContaining({
    plan:expect.objectContaining({type:'once'}), reminder:item.reminder,
    timing:expect.objectContaining({anchorDate:'2026-09-10',startTime:'09:00',dueTime:'11:00'}),
  })]);
  expect(form.value!.isDirty()).toBe(false);
  expect(host.querySelector('.todo-edit-review')?.textContent).toContain('11:00');
  expect(host.querySelector('.todo-changes')).toBeNull();
  await setTitle('系列修改');
  await vi.advanceTimersByTimeAsync(300);
  form.value!.submit();
  expect(submissions[0]).toMatchObject({scope:'current',payload:{checklist:[{id:'c',done:true}]}});
  const choices = [...host.querySelectorAll<HTMLButtonElement>('.todo-simple-editor__scope button')];
  expect(choices[0].getAttribute('aria-pressed')).toBe('true');
  choices.find(button => button.textContent?.trim() === '整个系列')!.click();
  await vi.advanceTimersByTimeAsync(300);
  expect(mocks.preview.mock.lastCall).toEqual(['instance','series',expect.objectContaining({plan:item.series!.plan,reminder:item.reminder})]);
  form.value!.submit();
  expect(submissions[1]).toMatchObject({scope:'series'});
  await setTitle(item.title);
  await vi.advanceTimersByTimeAsync(300);
  expect(form.value!.isDirty()).toBe(false);
  form.value!.submit();
  expect(submissions).toHaveLength(2);
  expect(submissions[0].kind === 'v2' && submissions[1].kind === 'v2' && submissions[0].payload.idempotencyKey !== submissions[1].payload.idempotencyKey).toBe(true);
});

it('停止已有重复计划需要明确选择范围，换范围后恢复规则，确认后才提交单次计划', async () => {
  mocks.preview.mockResolvedValue(response('stop'));
  const { host, form, submissions } = mount({
    id: 'scheduled', title: '复盘', priority: 1, status: 'pending', planVersion: 2, createdAt: '', updatedAt: '',
    seriesId: 's', occurrenceDate: '2026-12-29', dueAt: '2026-12-29 14:15:00',
    series: { id: 's', repeatMode: 'scheduled', status: 'active', timezone: 'Asia/Shanghai', version: 1,
      plan: { type: 'scheduled', frequency: 'daily', interval: 1, end: { mode: 'count', count: 10 } },
      timing: { timezone: 'Asia/Shanghai', anchorDate: '2026-12-25', dueTime: '14:15' },
      progress: { completed: 1, skipped: 0, generated: 10, total: 10 } },
  });
  const toggle = () => host.querySelector<HTMLElement>('.arrangement button');
  const saveLabel = () => host.querySelector('footer .primary_btn')?.textContent?.trim();
  expect(saveLabel()).toBe('仅保存本次');
  expect(toggle()).toBeNull();
  const scopes = host.querySelectorAll<HTMLButtonElement>('.todo-simple-editor__scope button');
  scopes[2].click();
  await nextTick();
  expect(saveLabel()).toBe('保存整个系列');
  expect(toggle()?.textContent).toContain('停止重复');
  toggle()!.click();
  await nextTick();
  expect(toggle()?.textContent).toContain('撤销停止');
  toggle()!.click();
  await nextTick();
  expect(form.value!.isDirty()).toBe(false);
  toggle()!.click();
  await nextTick();
  expect(host.querySelector('.stop-warning')?.textContent).toContain('整个系列');
  scopes[1].click();
  await nextTick();
  expect(saveLabel()).toBe('保存本次及以后');
  expect(toggle()?.textContent).toContain('停止重复');
  expect(form.value!.isDirty()).toBe(false);
  toggle()!.click();
  await vi.advanceTimersByTimeAsync(300);
  const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
  try {
    form.value!.submit();
    expect(submissions).toHaveLength(0);
    expect(alert.mock.calls[0][0].content).toContain('本次及以后');
    alert.mock.calls[0][0].onOk();
    expect(submissions[0]).toMatchObject({
      scope: 'future', payload: { plan: { type: 'once' }, timing: { anchorDate: '2026-12-29', dueTime: '14:15' } },
    });
  } finally {
    alert.mockRestore();
  }
});

it.each([false, true])('周期提醒切换后必须确认，确认只复用时刻，切回保留原计划（移动端 %s）', async mobile => {
  mocks.preview.mockResolvedValue(response('switch'));
  const { host, form, submissions } = mount({
    id: 'periodic', title: '整理反馈', priority: 1, status: 'pending', planVersion: 2, createdAt: '', updatedAt: '',
    reminder: {
      version: 1, mode: 'repeat', channels: ['in_app'],
      repeat: { kind: 'interval', startAt: '2027-01-04T10:15', intervalMinutes: 1440, stop: { type: 'max_count', maxCount: 7 } },
    },
  }, mobile);
  const click = async (selector: string) => {
    host.querySelector<HTMLButtonElement>(selector)!.click();
    await vi.advanceTimersByTimeAsync(300);
  };
  await click('.arrangement [role="group"] button:last-child');
  expect(host.querySelector('.review')?.textContent).toContain('10:15');
  form.value!.submit();
  expect(submissions).toHaveLength(0);
  await click('.review .primary_btn');
  form.value!.submit();
  expect(submissions[0]).toMatchObject({ payload: { taskMode: 'independent', reminder: {
    mode: 'once_per_instance', trigger: { type: 'fixed_time', fixedTime: '10:15' },
  } } });
  expect(submissions[0].payload).not.toHaveProperty('singleTaskReminder');
  await click('.arrangement [role="group"] button');
  expect(form.value!.isDirty()).toBe(false);
  expect(mocks.preview.mock.lastCall?.[2].singleTaskReminder.repeat).toMatchObject({
    startAt: '2027-01-04T10:15', stop: { type: 'max_count', maxCount: 7 },
  });
});

it('多个固定提醒重新设置时必须明确选择，空窗口阻止提交，主动选择催办仅限当天', async () => {
  mocks.preview.mockResolvedValue(response('review'));
  const { host, form, submissions } = mount({
    id: 'fixed', title: '跟进反馈', priority: 1, status: 'pending', planVersion: 2, createdAt: '', updatedAt: '',
    reminder: { version: 1, mode: 'once', channels: ['in_app'], once: {
      type: 'fixed_at', fixedAts: ['2027-01-04T10:00','2027-01-05T16:00'],
    } },
  });
  const click = async (selector: string) => {
    host.querySelector<HTMLButtonElement>(selector)!.click();
    await vi.advanceTimersByTimeAsync(300);
  };
  await click('.arrangement [role="group"] button:last-child');
  await click('.review button:last-child');
  expect(host.querySelector('.reminder-step [aria-pressed="true"]')).toBeNull();
  form.value!.submit();
  expect(submissions).toHaveLength(0);
  mocks.preview.mockResolvedValue(response('conflict', ['reminderWindow']));
  await click('.reminder-step .todo-independent-plan__choices button:last-child');
  expect(host.querySelector('.notice.warning')).not.toBeNull();
  form.value!.submit();
  expect(submissions).toHaveLength(0);
  mocks.preview.mockResolvedValue(response('valid'));
  await click('.reminder-step .todo-independent-plan__choices button');
  await click('.reminder-step .todo-independent-plan__choices button:last-child');
  form.value!.submit();
  expect(submissions[0]).toMatchObject({payload: {reminder: {
    mode: 'nudge', nudge: {stop: 'same_day', intervalMinutes: 120, maxCount: 3},
  }}});
});

it('先查看重复创建，再为单条新增周期提醒，仍需确认后才能应用到每条', async () => {
  mocks.preview.mockResolvedValue(response('new-reminder'));
  const { host, setTitle } = mount();
  await setTitle('检查邮件');
  for (const selector of [
    '.arrangement [role="group"] button:last-child',
    '.arrangement [role="group"] button',
    '.reminder .todo-editor-row',
    '.todo-reminder-editor-v3__mode button:last-child',
    '.arrangement [role="group"] button:last-child',
  ]) {
    host.querySelector<HTMLButtonElement>(selector)!.click();
    await nextTick();
  }
  expect(host.querySelector('.review')?.textContent).toContain('09:00');
});

it.each([false, true])('多端并发时保留草稿，双方都修改过的字段需要选择，应用后再次预览和手动保存 (mobile=%s)', async (mobile) => {
  mocks.preview.mockResolvedValue(response('original'));
  const item: TodoItem = {
    id:'edit',title:'原始标题',priority:1,status:'pending',planVersion:2,createdAt:'',updatedAt:'',
    checklist:[], editVersion:'v1',
  };
  const latest = {...item,title:'手机标题',description:'手机说明',editVersion:'v2'};
  const { form, setTitle, submissions, host } = mount(item,mobile);
  await setTitle('电脑标题');
  await vi.advanceTimersByTimeAsync(300);
  form.value!.compareLatest(latest);
  await nextTick();
  const dialog = () => document.querySelector('.resolution')!;
  const apply = () => dialog().querySelector<HTMLButtonElement>('footer .primary_btn')!;
  expect(apply().disabled).toBe(true);
  dialog().querySelector<HTMLButtonElement>('footer button')!.click();
  await nextTick();
  expect(host.querySelector<HTMLTextAreaElement>('.title textarea')!.value).toBe('电脑标题');
  form.value!.submit();
  expect(submissions[0].payload.editVersion).toBe('v1');
  form.value!.compareLatest(latest);
  await nextTick();
  const mine = dialog().querySelector<HTMLButtonElement>('section button')!;
  expect(mine.textContent).toContain('电脑标题');
  mine.click();
  await nextTick();
  expect(apply().disabled).toBe(false);
  mocks.preview.mockResolvedValue(response('rebased'));
  apply().click();
  await nextTick();
  form.value!.submit();
  expect(submissions).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(300);
  expect(submissions).toHaveLength(1);
  form.value!.submit();
  expect(submissions[1].payload).toMatchObject({title:'电脑标题',description:'手机说明',editVersion:'v2',previewHash:'rebased'});
  if (submissions[1].kind === 'v2' && submissions[0].kind === 'v2')
    expect(submissions[1].payload.idempotencyKey).not.toBe(submissions[0].payload.idempotencyKey);
});

it('预览失效后重新计算，旧预览不能继续保存', async () => {
  mocks.preview.mockResolvedValueOnce(response('stale')).mockResolvedValue(response('refreshed'));
  const {form, setTitle, submissions} = mount();
  await setTitle('开会');
  await vi.advanceTimersByTimeAsync(300);
  form.value!.refreshPreview();
  form.value!.submit();
  expect(submissions).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(300);
  form.value!.submit();
  expect(submissions[0].payload).toMatchObject({previewHash:'refreshed'});
});

it('同一任务在另一端修改了提醒与说明时，保留本地标题并完整采用新安排', async () => {
  const item: TodoItem = {
    id: 'plan', title: '初稿', priority: 1, status: 'pending', planVersion: 2,
    createdAt: '', updatedAt: '', checklist: [], editVersion: 'v1',
  };
  mocks.preview.mockResolvedValue(response('updated'));
  const { form, setTitle, submissions } = mount(item);
  await setTitle('提交方案');
  form.value!.compareLatest({
    ...item, editVersion: 'v2', description: '附报价单', dueAt: '2027-01-15 12:00:00',
    reminder: { version: 1, mode: 'once', channels: ['in_app'], once: { type: 'before_due', offsetMinutes: 30 } },
  });
  await nextTick();
  const panel = document.querySelector('.resolution')!;
  expect(panel.textContent).toContain('提前 30 分钟');
  panel.querySelector<HTMLButtonElement>('footer .primary_btn')!.click();
  await vi.advanceTimersByTimeAsync(300);
  form.value!.submit();
  expect(submissions[0].payload).toMatchObject({
    title:'提交方案', description:'附报价单', editVersion:'v2',
    timing:{anchorDate:'2027-01-15',dueTime:'12:00'},
    singleTaskReminder:{mode:'once',once:{type:'before_due',offsetMinutes:30}},
  });
});
