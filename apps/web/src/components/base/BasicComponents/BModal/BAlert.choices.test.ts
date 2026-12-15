import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import Alert from './Alert';

vi.mock('@/i18n', () => ({ default: { global: { t: (key: string) => key } } }));
const choices = [
  { value: 'current', label: '仅本次', description: '保留系列', confirmText: '删除本次' },
  { value: 'future', label: '本次及以后', description: '停止后续生成', confirmText: '删除本次及以后' },
  { value: 'series', label: '整个系列', confirmText: '删除整个系列' },
];
function open(onOk = vi.fn()) {
  Alert.alert({
    title: '删除待办',
    content: '<b>用户标题</b>',
    choices,
    defaultChoice: 'current',
    choiceLabel: '删除范围',
    okType: 'danger',
    cancelText: '取消',
    onOk,
  });
  return onOk;
}
afterEach(() => {
  Alert.destroy();
  vi.unstubAllGlobals();
});

describe.each([1440, 390])('确认框内容与操作（视口 %i）', (width) => {
  it('保留安全富文本并剥离脚本、事件属性与危险链接', () => {
    vi.stubGlobal('innerWidth', width);
    Alert.alert({
      title: '确认操作',
      content:
        '<strong>保留的重点</strong><script>alert(1)</script><img src="fixture.png" onerror="alert(1)"><a href="javascript:alert(1)">链接</a>',
    });
    const dialog = document.querySelector('.bAlert')!;
    expect(dialog.querySelector('strong')?.textContent).toBe('保留的重点');
    expect(dialog.querySelector('script, [onerror], a[href^="javascript:"]')).toBeNull();
  });

  it('多项操作保留全部按钮与危险操作语义', () => {
    vi.stubGlobal('innerWidth', width);
    Alert.alert({
      title: '处理资料',
      content: '请选择操作',
      footer: [{ label: '保留', type: 'primary' }, { label: '删除', type: 'danger' }, { label: '取消' }],
    });
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.bAlert button')];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(['保留', '删除', '取消']);
    expect(buttons[1].classList.contains('danger_btn')).toBe(true);
    expect(document.querySelector('.bAlert button button')).toBeNull();
  });
});

describe('选择范围后统一确认', () => {
  it('默认仅本次，标题作为文本展示，选项不会立即执行删除', async () => {
    const onOk = open();
    const radios = document.querySelectorAll<HTMLButtonElement>('[role=radio]');
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(document.querySelector('.bAlert-choice-task')?.textContent).toBe('<b>用户标题</b>');
    expect(document.querySelector('.bAlert-choice-task b')).toBeNull();
    radios[1].click();
    await nextTick();
    expect(onOk).not.toHaveBeenCalled();
    const confirm = document.querySelector<HTMLButtonElement>('.bAlert-footer .danger_btn')!;
    expect(confirm.textContent).toContain('删除本次及以后');
    confirm.click();
    expect(onOk).toHaveBeenCalledWith('future');
  });
  it('方向键更新选择和焦点，取消不提交，重新打开恢复默认', async () => {
    const onOk = open();
    const radios = document.querySelectorAll<HTMLButtonElement>('[role=radio]');
    radios[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await nextTick();
    expect(radios[2].getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(radios[2]);
    const cancel = [...document.querySelectorAll<HTMLButtonElement>('.bAlert-footer button')].find(
      (button) => button.textContent?.trim() === '取消',
    );
    expect(cancel).toBeDefined();
    cancel!.click();
    expect(onOk).not.toHaveBeenCalled();
    open();
    expect(document.querySelector('[role=radio]')?.getAttribute('aria-checked')).toBe('true');
  });
  it('普通确认框仍传递无参数确认', () => {
    const onOk = vi.fn();
    Alert.alert({ title: '普通确认', content: '正文', onOk });
    expect(document.querySelector('[role=radio]')).toBeNull();
    document.querySelector<HTMLButtonElement>('.bAlert-footer .primary_btn')!.click();
    expect(onOk).toHaveBeenCalledWith(undefined);
  });
});

it('Escape cancels an opted-in confirmation without confirming or reaching background handlers', () => {
  const onCancel = vi.fn(),
    onOk = vi.fn(),
    background = vi.fn();
  Alert.alert({ title: '退出发布', content: '保留草稿', keyboard: true, onCancel, onOk });
  document.addEventListener('keydown', background);
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  document.dispatchEvent(event);
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onOk).not.toHaveBeenCalled();
  expect(background).not.toHaveBeenCalled();
  expect(event.defaultPrevented).toBe(true);
  expect(document.querySelector('.bAlert')).toBeNull();
  document.removeEventListener('keydown', background);
  Alert.alert({ title: '默认确认', content: '正文', onCancel });
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(document.querySelector('.bAlert')).not.toBeNull();
  expect(onCancel).toHaveBeenCalledOnce();
});

it('可选范围默认不勾选，切换时同步更新标题、净化后的正文与提交值', async () => {
  const onOk = vi.fn();
  const show = () => Alert.alert({
    title: '删除 1 个标签？', content: '保留子标签', onOk,
    checkbox: { value: 'all', label: '同时删除所有子标签', title: '删除 3 个标签？', content: '含两个子标签<script>bad()</script>' },
  });
  const toggle = () => document.querySelector<HTMLElement>('.bAlert-checkbox')!.click();
  const submit = () => document.querySelector<HTMLButtonElement>('.bAlert-footer .primary_btn')!.click();
  show();
  expect(document.querySelector('.bAlert-checkbox')?.getAttribute('aria-checked')).toBe('false');
  toggle();
  await nextTick();
  expect(document.querySelector('.bAlert-title')?.textContent).toBe('删除 3 个标签？');
  expect(document.querySelector('.bAlert-content')?.textContent).toBe('含两个子标签');
  submit();
  expect(onOk).toHaveBeenLastCalledWith('all');
  show();
  toggle();
  await nextTick();
  toggle();
  await nextTick();
  expect(document.querySelector('.bAlert-content')?.textContent).toBe('保留子标签');
  submit();
  expect(onOk).toHaveBeenLastCalledWith(undefined);
});
