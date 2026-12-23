import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';

const executeAiSkillStream = vi.hoisted(() => vi.fn());
vi.mock('@/api/aiSkillApi', () => ({
  createAiSkillRequest: (value: Record<string, unknown>) => value,
  executeAiSkill: vi.fn(),
  executeAiSkillStream,
}));
vi.mock('@/api/aiTelemetry', () => ({
  aiResourceCountBucket: () => '0',
  recordAiProductEvent: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/composables/useAiSkillAvailability', () => ({
  loadFeatureState: () => Promise.resolve(),
  useAiSkillAvailability: () => ({ available: { value: true }, loading: { value: false } }),
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('vue-router', async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: vi.fn() }) }));

const { bookmarkStore, useUserStore } = await import('@/store');
const { default: HelpAssistant } = await import('./HelpAssistant.vue');

const reply = {
  requestId: '1',
  skillId: 'help.answer',
  status: 'completed',
  threadId: 'thread-1',
  result: { kind: 'grounded_markdown', content: '先导出再导入' },
  sources: [],
  coverage: null,
  availableActions: [],
};
let cleanup = () => {};

async function settle() {
  for (let i = 0; i < 6; i++) await nextTick();
}

async function mount(width: number) {
  const host = document.createElement('div');
  document.body.append(host);
  const assistant = ref<{ ask: (text: string) => Promise<void> } | null>(null);
  const app = createApp({ render: () => h(HelpAssistant, { ref: assistant }) });
  app.use(createPinia());
  app.use(createI18n({ legacy: false, locale: 'zh-CN', missingWarn: false, fallbackWarn: false, messages: { 'zh-CN': {} } }));
  bookmarkStore().screenWidth = width;
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await assistant.value!.ask('怎么导入书签');
  await settle();
  return {
    ask: async (text: string) => {
      await assistant.value!.ask(text);
      await settle();
    },
    input: () => document.querySelector<HTMLTextAreaElement>('.help-assistant textarea')!,
    questions: () => Array.from(document.querySelectorAll('.ai-skill-panel__question')).map((item) => item.textContent),
  };
}

function pressEnter(input: HTMLTextAreaElement) {
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}

beforeEach(() => {
  localStorage.clear();
  executeAiSkillStream.mockReset();
  executeAiSkillStream.mockResolvedValue(reply);
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('HelpAssistant', () => {
  it('带着搜索内容打开并等用户确认，同一个词再带一次也能填入，之前的问答保留', async () => {
    const panel = await mount(1440);
    expect(panel.input().value).toBe('怎么导入书签');
    expect(executeAiSkillStream).not.toHaveBeenCalled();

    pressEnter(panel.input());
    await settle();
    expect(panel.input().value).toBe('');
    expect(document.activeElement).toBe(panel.input());

    await panel.ask('怎么导入书签');
    expect(panel.input().value).toBe('怎么导入书签');
    expect(panel.questions()).toEqual(['怎么导入书签']);

    await panel.ask('');
    expect(panel.input().value).toBe('怎么导入书签');
  });

  it('有问答时才出现「新对话」，清空后不再恢复，写到一半的问题保留', async () => {
    const newChat = () =>
      Array.from(document.querySelectorAll('button')).find((item) => item.textContent?.trim() === 'help.aiNew');
    const saved = () => localStorage.getItem('ai-conversation:help.answer:account-a');
    const panel = await mount(1440);
    Object.assign(useUserStore(), { id: 'account-a', role: 'user' });
    await settle();
    expect(newChat()).toBeUndefined();
    pressEnter(panel.input());
    await settle();
    expect(saved()).toContain('怎么导入书签');

    executeAiSkillStream.mockImplementation(() => new Promise(() => {}));
    await panel.ask('还在回答的问题');
    pressEnter(panel.input());
    await panel.ask('写到一半');
    newChat()!.click();
    await settle();
    expect(panel.questions()).toEqual([]);
    expect(panel.input().value).toBe('写到一半');
    expect(document.activeElement).toBe(panel.input());
    expect(saved()).toBeNull();
    expect(newChat()).toBeUndefined();

    executeAiSkillStream.mockResolvedValue(reply);
    pressEnter(panel.input());
    await settle();
    expect(executeAiSkillStream.mock.lastCall![0]).toMatchObject({ threadId: null, input: { question: '写到一半' } });
    expect(executeAiSkillStream.mock.lastCall![0].input.previousQuestions).toBeUndefined();
  });

  it('电脑端停止后光标回到输入框，手机发送后收起键盘', async () => {
    executeAiSkillStream.mockImplementation(() => new Promise(() => {}));
    const desktop = await mount(1440);
    pressEnter(desktop.input());
    await settle();
    const stop = document.querySelector<HTMLButtonElement>('.ai-skill-panel__composer-action')!;
    stop.focus();
    stop.click();
    await settle();
    expect(document.activeElement).toBe(desktop.input());
    expect(desktop.input().value).toBe('怎么导入书签');
    cleanup();
    document.body.innerHTML = '';

    const mobile = await mount(390);
    mobile.input().focus();
    pressEnter(mobile.input());
    await settle();
    expect(mobile.questions()).toEqual(['怎么导入书签']);
    expect(document.activeElement).not.toBe(mobile.input());
  });
});
