import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, type App } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia, setActivePinia } from 'pinia';
import ContentSelectionMenu from './ContentSelectionMenu.vue';
import zhCN from '@/i18n/locales/zh-CN';
import useUserStore from '@/store/useUser';
import { MOBILE_LAYOUT_CONTEXT } from '@/composables/useMobileLayout';
import type { ExcerptSourceType } from '@/utils/pdfExcerpt';

type PanelRun = { skillId: string; surface: string; input: Record<string, unknown> };
const runs = vi.hoisted(() => [] as PanelRun[]);
const applied = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('@/api/aiTelemetry', () => ({ recordAiSkillApplied: applied }));
vi.mock('@/utils/clipboard', () => ({ copyTextToClipboard: vi.fn(async () => true) }));
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal<object>()), useRouter: () => ({}) }));
// 面板自身另有测试；这里只记录每次挂载发出的请求，并立即给出结果。
vi.mock('@/components/aiSkills/AiSkillPanel.vue', () => ({
  default: defineComponent({
    props: ['skillId', 'surface', 'initialInput'],
    emits: ['result'],
    mounted() {
      runs.push({ skillId: this.skillId, surface: this.surface, input: this.initialInput });
      const label = this.initialInput.targetLanguage || 'explain';
      this.$emit('result', { skillId: this.skillId, requestId: `r${runs.length}`, result: { content: `结果 ${label}` } });
    },
    render: () => h('div', { class: 'panel-stub' }),
  }),
}));

let app: App | undefined;
let root: HTMLElement;

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  }
}

async function mount(type: ExcerptSourceType, { role = 'user', text = 'Read before you save', mobile = true } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  Object.assign(useUserStore(), { id: 'u1', role });
  root.innerHTML = `<div class="workspace"><p class="content">${text}</p><div class="menu"></div></div><p class="elsewhere">别处</p>`;
  const workspace = root.querySelector<HTMLElement>('.workspace')!;
  const content = root.querySelector<HTMLElement>('.content')!;
  app = createApp({
    render: () =>
      h(ContentSelectionMenu, {
        workspace,
        viewport: content,
        content,
        source: { type, id: 's1' },
        readSelection: () => {
          const range = document.createRange();
          range.selectNodeContents(content);
          return { range, excerpt: { text } };
        },
      }),
  });
  app.provide(MOBILE_LAYOUT_CONTEXT, { value: mobile } as never);
  app.use(pinia).use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.component('svg-icon', { render: () => null });
  app.mount(root.querySelector('.menu')!);
  await flush();
  document.dispatchEvent(new Event('selectionchange'));
  await flush();
}

const actions = () =>
  [...root.querySelectorAll<HTMLElement>('.pdf-excerpt-bar__action')].map((item) => item.textContent?.trim());
const click = async (selector: string) => {
  document.querySelector<HTMLElement>(selector)!.click();
  await flush();
};
const answer = () => document.querySelector('.pdf-explanation__answer')?.textContent;

async function pickLanguage(label: string) {
  await click('.pdf-explanation__language .select-trigger');
  const option = [...document.querySelectorAll<HTMLElement>('.select-dropdown .select-option')].find((item) =>
    item.textContent?.includes(label),
  )!;
  option.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  option.click();
  await flush();
}

// 卡片按需加载，先载好再逐项验证。
beforeAll(() => import('./cloudSpace/PdfExcerptExplanation.vue'));

beforeEach(() => {
  runs.length = 0;
  applied.mockClear();
  localStorage.clear();
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => setTimeout(() => run(0), 0));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('正文选区菜单', () => {
  it.each([
    ['note', 'note.preview'],
    ['file', 'file.preview'],
    ['bookmark', 'bookmark.archive'],
  ] as const)('%s 正文的翻译只发送选段和目标语言，并计入对应模块', async (type, surface) => {
    await mount(type);
    expect(actions()).toEqual(['解释这段', '翻译', '复制']);
    await click('.pdf-excerpt-bar__translate');
    expect(runs).toEqual([
      {
        skillId: `${type}.translate_excerpt`,
        surface,
        input: { text: 'Read before you save', targetLanguage: 'zh-CN' },
      },
    ]);
    expect(answer()).toBe('结果 zh-CN');
  });

  it('解释沿用原来的请求，不带语言选择', async () => {
    await mount('note');
    await click('.pdf-excerpt-bar__explain');
    expect(runs).toEqual([
      { skillId: 'note.explain_excerpt', surface: 'note.preview', input: { text: 'Read before you save' } },
    ]);
    expect(document.querySelector('.pdf-explanation__language')).toBeNull();
  });

  it('换语言重新翻译，切回看过的语言直接复用', async () => {
    await mount('file');
    await click('.pdf-excerpt-bar__translate');
    await pickLanguage('日语');
    expect(runs.map((run) => run.input.targetLanguage)).toEqual(['zh-CN', 'ja']);
    expect(answer()).toBe('结果 ja');
    await pickLanguage('简体中文');
    expect(answer()).toBe('结果 zh-CN');
    expect(runs).toHaveLength(2);
  });

  it('超过长度上限时只提示缩短选区，不发请求', async () => {
    await mount('note', { text: 'a'.repeat(4001) });
    await click('.pdf-excerpt-bar__translate');
    expect(runs).toEqual([]);
    expect(document.querySelector('.pdf-explanation__body [role="status"]')?.textContent).toContain('请缩短选区');
    expect(document.querySelector('.pdf-explanation__language')).toBeNull();
  });

  it('正文列放不下整行按钮时靠右对齐，右侧按钮不会被切掉', async () => {
    const box = (left: number, width: number) => () => new DOMRect(left, 100, width, 400);
    const selected = Object.getOwnPropertyDescriptor(Range.prototype, 'getBoundingClientRect');
    Range.prototype.getBoundingClientRect = () => new DOMRect(1180, 300, 180, 20);
    const element = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(box(1135, 305));
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(345);
    try {
      await mount('file', { mobile: false });
      const left = parseFloat(root.querySelector<HTMLElement>('.pdf-excerpt-bar')!.style.left);
      expect(left + 345).toBeLessThanOrEqual(305);
    } finally {
      element.mockRestore();
      width.mockRestore();
      if (selected) Object.defineProperty(Range.prototype, 'getBoundingClientRect', selected);
      else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
    }
  });

  it('游客只能复制', async () => {
    await mount('note', { role: 'visitor' });
    expect(actions()).toEqual(['复制']);
  });
});
