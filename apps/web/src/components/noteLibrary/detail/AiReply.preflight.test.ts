import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import AiReply from './AiReply.vue';

const mocks = vi.hoisted(() => ({ execute: vi.fn(), applied: vi.fn() }));
vi.mock('@/api/aiSkillApi', () => ({
  createAiSkillRequest: (input: unknown) => input,
  executeAiSkillStream: mocks.execute,
}));
vi.mock('@/api/aiTelemetry', () => ({ recordAiSkillApplied: mocks.applied }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage.ts', () => ({
  default: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/components/base/TypewriterOutput.vue', () => ({
  default: { props: ['content'], template: '<div>{{ content }}</div>' },
}));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: {
    props: ['visible'],
    emits: ['update:visible'],
    template:
      '<div v-if="visible" role="dialog"><slot name="title" /><slot /><slot name="footer" :close="() => $emit(\'update:visible\', false)" /></div>',
  },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  localStorage.clear();
  vi.clearAllMocks();
  mocks.execute.mockReset();
  vi.restoreAllMocks();
});

function mount(content: string, type = 'html') {
  const note = reactive({ id: 'note-preflight-fixture', title: '标题', content, type });
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(AiReply) });
  app.provide('note', note);
  app.use(createPinia()).use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      missingWarn: false,
      fallbackWarn: false,
      messages: { 'zh-CN': { ai: { reply: { emptySourceHint: '请先输入要处理的正文，再使用 AI。' } } } },
    }),
  );
  app.directive('click-log', {});
  app.directive('auto-scrollbar', {});
  app.directive('mermaid', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, note, click: () => host.querySelector<HTMLButtonElement>('.action-btn')!.click() };
}

const translateButton = (host: HTMLElement) =>
  Array.from(host.querySelectorAll<HTMLButtonElement>('.action-btn')).find((button) => button.textContent?.includes('translate'))!;

const complete = {
  requestId: 'preflight-request',
  result: { kind: 'grounded_markdown', content: '<p>已有的 AI 建议</p>' },
};

describe('笔记 AI 空内容前置提示', () => {
  it.each([
    ['', 'html'],
    [' \n\t', 'markdown'],
    ['<p><br></p><div>&nbsp;</div>', 'html'],
    ['<!-- empty -->', 'html'],
  ])('空内容 %j (%s) 不请求 AI、不进入加载，并保留用户要求', async (content, type) => {
    const view = mount(content, type);
    const input = view.host.querySelector<HTMLTextAreaElement>('.ai-input textarea')!;
    input.value = '请保留原有结构';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    view.click();
    await vi.waitFor(() => expect(view.host.textContent).toContain('请先输入要处理的正文'));
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.applied).not.toHaveBeenCalled();
    expect(input.value).toBe('请保留原有结构');
    expect(view.host.querySelector('.generation-state')).toBeNull();
    expect(view.host.querySelector('.generation-feedback button')).toBeNull();
  });

  it.each([
    ['<p>有效正文</p>', 'html'],
    ['<pre><code>&lt;div&gt;代码&lt;/div&gt;</code></pre>', 'html'],
    ['<table><tr><td>项目</td><td>金额</td></tr></table>', 'html'],
    ['<img src="https://example.com/fixture.png" alt="图片" />', 'html'],
    ['```html\n<div>代码</div>\n```', 'markdown'],
  ])('正常文字、代码和表格继续按原始格式处理：%s', async (content, type) => {
    mocks.execute.mockResolvedValueOnce(complete);
    const view = mount(content, type);
    view.click();
    await vi.waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(1));
    expect(mocks.execute.mock.calls[0][0].input.text).toBe(content);
    expect(view.host.textContent).not.toContain('请先输入要处理的正文');
    await nextTick();
  });

  it('空正文校验不会清空已有结果，补充正文后提示消失并可再次生成', async () => {
    mocks.execute.mockResolvedValue(complete);
    const view = mount('<p>原正文</p>');
    view.click();
    await vi.waitFor(() => expect(view.host.textContent).toContain('已有的 AI 建议'));
    view.note.content = '<p><br></p>';
    await nextTick();
    view.click();
    await vi.waitFor(() => expect(view.host.textContent).toContain('请先输入要处理的正文'));
    expect(view.host.textContent).toContain('已有的 AI 建议');
    expect(mocks.execute).toHaveBeenCalledTimes(1);
    view.note.content = '<p>补充的正文</p>';
    await nextTick();
    expect(view.host.textContent).not.toContain('请先输入要处理的正文');
    view.click();
    await vi.waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(2));
  });

  it('原笔记清空后仍能以已有 AI 结果追问，不受原文空值影响', async () => {
    mocks.execute.mockResolvedValue(complete);
    const view = mount('<p>原正文</p>');
    view.click();
    await vi.waitFor(() => expect(view.host.textContent).toContain('已有的 AI 建议'));
    view.note.content = '';
    await nextTick();
    view.host.querySelector<HTMLButtonElement>('.output-actions button[title="ai.reply.expand"]')!.click();
    await nextTick();
    const input = view.host.querySelector<HTMLInputElement>('.ai-preview-followup input')!;
    input.value = '再简洁一点';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    view.host.querySelector<HTMLButtonElement>('.ai-preview-followup button')!.click();
    await vi.waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(2));
    expect(mocks.execute.mock.calls[1][0].input.text).toContain('已有的 AI 建议');
  });
});

describe('笔记 AI 流式失败恢复', () => {
  it.each(['', '已经收到的部分正文'])('失败时保留已接收正文 %j，不把内部标记当成结果', async (partial) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.execute.mockImplementationOnce(async (_request, handlers) => {
      if (partial) handlers.onDelta(partial);
      throw new Error('fixture stream failed');
    });
    const view = mount('<p>有效正文</p>');
    view.click();
    await vi.waitFor(() =>
      expect(view.host.querySelector('.generation-feedback')?.textContent).toContain('fixture stream failed'),
    );
    expect(mocks.execute).toHaveBeenCalledTimes(1);
    expect(view.host.textContent).not.toMatch(/【标题】|【正文】/);
    if (partial) expect(view.host.querySelector('.output-body')?.textContent).toContain(partial);
    else expect(view.host.querySelector('.output-actions')).toBeNull();
    expect(view.host.querySelector('.generation-status')).toBeNull();
  });
});

describe('笔记 AI 侧栏与预览操作', () => {
  it('快捷处理不会发送自定义草稿，返回后可单独提交', async () => {
    mocks.execute.mockResolvedValue(complete);
    const view = mount('<p>原正文</p>');
    const input = view.host.querySelector<HTMLTextAreaElement>('.ai-input textarea')!;
    input.value = '请保留原有结构';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    view.click();
    await vi.waitFor(() =>
      expect(view.host.querySelector('.output-footer button')?.hasAttribute('disabled')).toBe(false),
    );
    expect(mocks.execute.mock.calls[0][0].input.instruction).not.toContain('请保留原有结构');
    view.host.querySelector<HTMLButtonElement>('.ai-container > .ai-scope button')!.click();
    await nextTick();
    expect(input.value).toBe('请保留原有结构');
    view.host.querySelector<HTMLButtonElement>('.custom-process-btn')!.click();
    await vi.waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(2));
    expect(mocks.execute.mock.calls[1][0].input.operation).toBe('rewrite');
    expect(mocks.execute.mock.calls[1][0].input.instruction).toContain('请保留原有结构');
    await vi.waitFor(() => expect(view.host.querySelector('.regenerate-btn')).not.toBeNull());
    view.host.querySelector<HTMLButtonElement>('.regenerate-btn')!.click();
    await vi.waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(3));
    expect(mocks.execute.mock.calls[2][0].input.instruction).toBe(mocks.execute.mock.calls[1][0].input.instruction);
    await nextTick();
    view.host.querySelector<HTMLButtonElement>('.ai-container > .ai-scope button')!.click();
    await nextTick();
    expect(input.value).toBe('');
  });

  it.each([
    ['html', '<p>原段</p><p>原段</p>', '<p>甲</p><p>乙</p>', '<p>原段</p><p>乙</p>'],
    ['markdown', '原段\r\n\r\n原段', '甲\n\n乙', '原段\r\n\r\n乙'],
  ])('按位置采用第二段修改，不误改相同的第一段 %s', async (type, original, content, expected) => {
    mocks.execute.mockResolvedValue({ ...complete, result: { ...complete.result, content } });
    const view = mount(original, type);
    view.click();
    await vi.waitFor(() => expect(view.host.querySelectorAll('.paragraph-change')).toHaveLength(2));
    view.host.querySelectorAll<HTMLButtonElement>('.paragraph-change button')[1].click();
    expect(view.note.content).toBe(expected);
  });

  it('段落调序时仅提供全文预览，不按下标局部替换', async () => {
    mocks.execute.mockResolvedValue({ ...complete, result: { ...complete.result, content: '<p>乙</p><p>甲</p>' } });
    const view = mount('<p>甲</p><p>乙</p>');
    view.click();
    await vi.waitFor(() => expect(view.host.querySelector('.output-body')?.textContent).toContain('乙'));
    expect(view.host.querySelector('.paragraph-change')).toBeNull();
  });

  it('生成期间改过的正文不会被旧建议覆盖', async () => {
    mocks.execute.mockResolvedValue(complete);
    const view = mount('<p>原正文</p>');
    view.click();
    view.note.content = '<p>新内容</p>';
    await vi.waitFor(() => expect(view.host.textContent).toContain('已有的 AI 建议'));
    const apply = view.host.querySelector<HTMLButtonElement>('.output-footer button')!;
    expect(apply.disabled).toBe(true);
    apply.click();
    expect(view.note.content).toBe('<p>新内容</p>');
  });

  it.each([['generateSummary', true], ['outline', true], ['continueWrite', false]])('插入 %s 保留原文', async (key, first) => {
    mocks.execute.mockResolvedValue(complete);
    const view = mount('<p>原正文</p>');
    Array.from(view.host.querySelectorAll<HTMLButtonElement>('.action-btn')).find(button => button.textContent?.includes(key))!.click();
    await vi.waitFor(() => expect(view.host.textContent).toContain('已有的 AI 建议'));
    view.host.querySelector<HTMLButtonElement>('.output-footer button')!.click();
    expect(mocks.execute.mock.calls[0][0]).toMatchObject({
      skillId: 'note.transform_text', input: { text: '<p>原正文</p>' },
    });
    const result = complete.result.content;
    expect(view.note.content).toBe(first ? result + '<p>原正文</p>' : '<p>原正文</p>' + result);
  });

  it.each([
    ['中文正文默认译成英文', '<p>先读再存&nbsp;</p>', 'en'],
    ['外文正文默认译成界面语言', '<p>Read before you save</p>', 'zh-CN'],
    ['图片和链接地址不算外文', '# 计划\n\n![图](http://a.test/uploads/import-ab-cd-ef-gh.png)\n\nhttps://a.test/b/c/d', 'en', 'markdown'],
  ])('点一次翻译就开始：%s', async (_name, content, targetLanguage, type = 'html') => {
    mocks.execute.mockResolvedValue(complete);
    const view = mount(content, type);
    translateButton(view.host).click();
    await vi.waitFor(() => expect(mocks.execute).toHaveBeenCalledTimes(1));
    expect(mocks.execute.mock.calls[0][0].input).toMatchObject({ operation: 'translate', targetLanguage });
  });

  it('改目标语言只切换选项，点翻译才开始，并记住这次选择', async () => {
    mocks.execute.mockResolvedValue(complete);
    const first = mount('<p>先读再存</p>');
    first.host.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await nextTick();
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find((item) => item.textContent?.includes('日语'))!.click();
    await nextTick();
    expect(mocks.execute).not.toHaveBeenCalled();
    translateButton(first.host).click();
    await vi.waitFor(() => expect(mocks.execute.mock.calls[0]?.[0].input.targetLanguage).toBe('ja'));
    cleanup!();

    const second = mount('<p>换一篇中文笔记</p>');
    expect(second.host.querySelector('[role="combobox"]')?.textContent).toContain('日语');
  });

  it('仅标题结果展示并应用标题，不出现替换正文操作', async () => {
    mocks.execute.mockResolvedValue({ ...complete, result: { kind: 'grounded_markdown', content: '更清楚的新标题' } });
    const view = mount('<p>保留原正文</p>');
    view.host.querySelectorAll<HTMLButtonElement>('.action-btn')[3].click();
    await vi.waitFor(() =>
      expect(view.host.querySelector('.output-footer button')?.hasAttribute('disabled')).toBe(false),
    );
    const apply = view.host.querySelector<HTMLButtonElement>('.output-footer button')!;
    expect(view.host.querySelectorAll('.output-footer button')).toHaveLength(1);
    expect(apply.textContent).toBe('ai.reply.replaceTitle');
    apply.click();
    await nextTick();
    expect(view.note.title).toBe('更清楚的新标题');
    expect(view.note.content).toBe('<p>保留原正文</p>');
    expect(mocks.applied).toHaveBeenCalledTimes(1);
    view.host.querySelector<HTMLButtonElement>('.output-actions button[title="ai.reply.expand"]')!.click();
    await nextTick();
    const actions = view.host.querySelector('.ai-preview-actions')!;
    expect(actions.textContent).toContain('ai.reply.replaceTitle');
    expect(actions.textContent).not.toContain('ai.reply.replaceContent');
    expect(view.host.querySelector('.ai-preview-col--origin')?.textContent).toContain('更清楚的新标题');
  });

  it('生成中禁用重复处理，放大预览可以停止，结束后恢复追问入口', async () => {
    mocks.execute.mockImplementationOnce(
      (_request, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        }),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const view = mount('<p>有效正文</p>');
    view.click();
    await nextTick();
    expect(
      Array.from(view.host.querySelectorAll<HTMLButtonElement>('.action-btn')).every((button) => button.disabled),
    ).toBe(true);
    expect(view.host.querySelector<HTMLButtonElement>('.custom-process-btn')?.disabled).toBe(true);
    expect(view.host.querySelector<HTMLButtonElement>('.output-footer button')?.disabled).toBe(true);
    view.host.querySelector<HTMLButtonElement>('.output-actions button[title="ai.reply.expand"]')!.click();
    await nextTick();
    const stop = view.host.querySelector<HTMLButtonElement>('.ai-preview-followup button')!;
    expect(stop.textContent).toContain('ai.reply.stop');
    stop.click();
    await vi.waitFor(() =>
      expect(view.host.querySelector('.ai-preview-followup button')?.textContent).toContain('ai.reply.followupSend'),
    );
    expect(view.host.querySelector('.ai-preview-body .generation-feedback')?.textContent).toContain(
      'ai.reply.generationStopped',
    );
    expect(
      Array.from(view.host.querySelectorAll<HTMLButtonElement>('.action-btn')).every((button) => !button.disabled),
    ).toBe(true);
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });

  it('结果正文通过页脚替换，关闭预览保留结果', async () => {
    mocks.execute.mockResolvedValue(complete);
    const view = mount('<p>原正文</p>');
    view.click();
    await vi.waitFor(() =>
      expect(view.host.querySelector('.output-footer button')?.hasAttribute('disabled')).toBe(false),
    );
    view.host.querySelector<HTMLButtonElement>('.output-actions button[title="ai.reply.expand"]')!.click();
    await nextTick();
    view.host.querySelector<HTMLButtonElement>('.ai-preview-actions button')!.click();
    await nextTick();
    expect(view.host.querySelector('[role="dialog"]')).toBeNull();
    expect(view.host.querySelector('.output-body')?.textContent).toContain('已有的 AI 建议');
    view.host.querySelector<HTMLButtonElement>('.output-footer button')!.click();
    await nextTick();
    expect(view.note.content).toBe('<p>已有的 AI 建议</p>');
    expect(mocks.applied).toHaveBeenCalledTimes(1);
  });
});
