import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createRouter, createWebHistory } from 'vue-router';
import zhCN from '@/i18n/locales/zh-CN-core';
import type { GuideArticle } from './guideArticles';

const { guideArticle } = await vi.importActual<typeof import('./guideArticles')>('./guideArticles');

const mocks = vi.hoisted(() => ({
  getHelpConfig: vi.fn(),
  searchHelp: vi.fn(),
  warning: vi.fn(),
  ask: vi.fn(),
  refreshGuides: vi.fn(),
}));
const bookmark = reactive({ isMobile: false, isTablet: false, isDesktop: true, isMobileDevice: false });
const guides = ref<GuideArticle[]>([]);
const checking = ref(false);
const failure = ref('');
const owner = ref('user-1');

vi.mock('@/store', () => ({ bookmarkStore: () => bookmark, useUserStore: () => ({ id: 'user-1', role: 'user' }) }));
vi.mock('@/api/helpApi', () => ({ getHelpConfig: mocks.getHelpConfig, searchHelp: mocks.searchHelp }));
vi.mock('./guideArticles', () => ({
  useGuideArticles: () => ({ guides, checking, failure, owner, refresh: mocks.refreshGuides }),
}));
vi.mock('./HelpAssistant.vue', () => ({
  default: {
    setup(_: unknown, { expose }: { expose: (methods: { ask: typeof mocks.ask }) => void }) {
      expose({ ask: mocks.ask });
      return () => null;
    },
  },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { warning: mocks.warning } }));
const { default: Help } = await import('./Help.vue');

// jsdom 没有实现元素滚动。
Element.prototype.scrollTo = vi.fn();

const article = (id: string, title: string, helpSection: string, content = `<p>${title} 的正文</p>`) => ({
  id,
  title,
  helpSection,
  content,
});
const ARTICLES = [
  article('start', '工作台使用指南', '快速上手'),
  article('app', '移动端使用指南', '快速上手'),
  article('export', '笔记导出', '笔记与编辑', '<h1>导出</h1><h2>格式</h2><h2>子页面</h2><h2>备份</h2>'),
  article('manage', '笔记管理', '笔记与编辑'),
  article('cloud', '云空间', '云空间'),
];
const GUIDE = guideArticle(
  { key: 'summary', skillId: 'note.batch_summarize', target: '/noteLibrary', fee: 'resourceFee' },
  (key) => zhCN.aiGuide[key as keyof typeof zhCN.aiGuide],
);
const found = (terms: string[], ...items: Array<[id: string, heading?: string]>) => ({
  status: 200,
  data: { terms, items: items.map(([id, heading = '']) => ({ id, heading, excerpt: `摘要 ${id}` })) },
});

let app: ReturnType<typeof createApp> | undefined;
let host: HTMLDivElement;
let router: ReturnType<typeof createRouter>;

async function open(path = '/help', device: 'desktop' | 'tablet' | 'mobile' = 'desktop') {
  Object.assign(bookmark, {
    isMobile: device === 'mobile',
    isTablet: device === 'tablet',
    isDesktop: device === 'desktop',
  });
  const page = { template: '<i />' };
  // 用例共用同一个浏览历史，先清掉上一条的来源记录，模拟直接打开链接。
  window.history.replaceState(null, '', '/');
  router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/help', name: 'help', component: Help },
      { path: '/personCenter', name: 'personCenter', component: page },
      { path: '/opinions', name: 'opinions', component: page },
    ],
  });
  await router.replace(path);
  host = document.createElement('div');
  document.body.append(host);
  app = createApp({ template: '<RouterView />' });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.use(createPinia());
  app.use(router);
  app.directive('auto-scrollbar', {});
  app.directive('click-log', {});
  app.mount(host);
  await nextTick();
  await nextTick();
}

const query = () => router.currentRoute.value.query;
const text = (selector: string) => host.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
const texts = (selector: string) =>
  Array.from(host.querySelectorAll(selector), (node) => node.textContent?.replace(/\s+/g, ' ').trim());
const byText = (selector: string, label: string) =>
  Array.from(host.querySelectorAll<HTMLElement>(selector)).find((node) => node.textContent?.includes(label))!;
const input = () => host.querySelector<HTMLInputElement>('input')!;
function type(value: string) {
  input().dispatchEvent(new FocusEvent('focus'));
  input().value = value;
  input().dispatchEvent(new Event('input', { bubbles: true }));
}
const press = (key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  input().dispatchEvent(event);
  return event;
};
const see = (selector: string, count = 1) =>
  vi.waitFor(() => expect(host.querySelectorAll(selector).length).toBe(count));

beforeEach(() => {
  guides.value = [GUIDE];
  checking.value = false;
  failure.value = '';
  mocks.getHelpConfig.mockResolvedValue({ status: 200, data: ARTICLES });
  mocks.searchHelp.mockResolvedValue(found(['导出', '笔记'], ['export'], ['manage', '导出页面']));
});
afterEach(() => {
  app?.unmount();
  host.remove();
  vi.resetAllMocks();
});

describe('电脑首页', () => {
  it('首页推荐按栏目补齐，短标题打开原文，阅读目录仍按原始顺序显示完整标题', async () => {
    const title = '如何把浏览器书签导入轻笺，并做好备份？';
    mocks.getHelpConfig.mockResolvedValueOnce({
      status: 200,
      data: [
        ARTICLES[0],
        ...['标签管理', '书签管理', '网页快照', '标签图谱', title, '书签首页使用指南'].map((name, i) =>
          article(String(i), name, '收集与整理'),
        ),
      ],
    });
    await open();
    await see('.help-topic', 3);
    expect(texts('.help-topic:last-child li')).toEqual(['书签首页使用指南', '导入浏览器书签', '标签管理', '书签管理']);
    const link = byText('.help-topic li a', '导入浏览器书签');
    expect(link.title).toBe(title);
    link.click();
    await see('.help-article');
    expect(text('.help-article__title')).toBe(title);
    expect(texts('.help-directory__row')).toEqual([
      '标签管理',
      '书签管理',
      '网页快照',
      '标签图谱',
      title,
      '书签首页使用指南',
    ]);
  });

  it('第一个正式栏目与 AI 指南排在最前，其余栏目沿用服务端顺序', async () => {
    await open();
    await see('.help-topic', 4);
    expect(texts('.help-topic h2')).toEqual(['快速上手', 'AI 能力指南', '笔记与编辑', '云空间']);
    expect(texts('.help-topic__head small')).toEqual(['2 篇', '1 篇', '2 篇', '1 篇']);
    expect(byText('.help-topic a', '笔记管理').getAttribute('href')).toBe('/help?article=manage');
  });

  it('指南还在核实时先占住位置，核实后不挤动其他栏目', async () => {
    guides.value = [];
    checking.value = true;
    await open();
    await see('.help-topic', 4);
    expect(texts('.help-topic h2')[1]).toBe('AI 能力指南');
    expect(host.querySelector('.help-topic.is-wide')).toBeNull();

    checking.value = false;
    await nextTick();
    expect(texts('.help-topic h2')).toEqual(['快速上手', '笔记与编辑', '云空间']);
  });

  it('加载失败时说明原因并可重试，不展示搜不到结果的常见问题', async () => {
    guides.value = [];
    mocks.getHelpConfig.mockRejectedValueOnce(new Error('offline'));
    await open();
    await vi.waitFor(() => expect(text('[role="alert"]')).toContain('帮助内容暂时加载失败'));
    expect(host.querySelector('.help-home__quick')).toBeNull();
    byText('button', '重试').click();
    await see('.help-topic', 3);
    expect(host.querySelector('.help-home__quick')).not.toBeNull();
  });
});

describe('打开链接', () => {
  it('电脑打开栏目链接时直接进入第一篇，并保留其他参数', async () => {
    await open('/help?section=笔记与编辑&from=note');
    await see('.help-article');
    expect(query()).toEqual({ article: 'export', from: 'note' });
    expect(text('.help-article__title')).toBe('笔记导出');
    expect(texts('.help-directory__row')).toEqual(['笔记导出', '笔记管理']);
    expect(texts('.help-article__sections button')).toEqual(['格式', '子页面', '备份']);
  });

  it.each([
    ['article=gone', zhCN.help.articleUnavailable],
    ['section=旧栏目', zhCN.help.sectionUnavailable],
  ])('%s 不存在时提示一次并回到首页', async (search, notice) => {
    await open(`/help?${search}`);
    await vi.waitFor(() => expect(query()).toEqual({}));
    await see('.help-topic', 4);
    expect(mocks.warning.mock.calls).toEqual([[notice]]);
  });

  it('加载失败时留在原链接等待重试，不说文章不存在', async () => {
    mocks.getHelpConfig.mockRejectedValueOnce(new Error('offline'));
    await open('/help?article=export');
    await vi.waitFor(() => expect(text('[role="alert"]')).toContain('帮助内容暂时加载失败'));
    expect(mocks.warning).not.toHaveBeenCalled();
    byText('button', '重试').click();
    await see('.help-article');
    expect(query()).toEqual({ article: 'export' });
  });

  it.each(['article=ai-guide-summary', `section=${zhCN.aiGuide.heading}`])(
    '核实指南期间打开 %s 会等待结果，失败可重试，不说不存在',
    async (search) => {
      guides.value = [];
      checking.value = true;
      await open(`/help?${search}`);
      await vi.waitFor(() => expect(mocks.getHelpConfig).toHaveBeenCalled());
      checking.value = false;
      failure.value = 'failed';
      await vi.waitFor(() => expect(text('[role="alert"]')).toContain(zhCN.aiGuide.failed));
      byText('button', '重试').click();
      expect(mocks.refreshGuides).toHaveBeenCalledTimes(1);

      failure.value = '';
      guides.value = [GUIDE];
      await see('.help-article');
      expect(text('.help-article__title')).toBe('提炼笔记要点');
      expect(mocks.warning).not.toHaveBeenCalled();
    },
  );
});

describe('搜索', () => {
  it('键盘展开本次全部命中，接着打开第七篇，左侧保留完整结果', async () => {
    const entries = Array.from({ length: 8 }, (_, i) => article(String(i), '文章' + i, '快速上手'));
    mocks.getHelpConfig.mockResolvedValueOnce({ status: 200, data: entries });
    mocks.searchHelp.mockResolvedValueOnce(found(['文章'], ...entries.map((item): [string] => [item.id])));
    await open();
    await see('.help-topic', 2);
    type('文章');
    await see('a.help-ask__row', 6);
    press('ArrowUp');
    press('ArrowUp');
    await nextTick();
    expect(text('[aria-selected="true"]')).toBe('查看全部 8 条结果');
    press('Enter');
    await see('a.help-ask__row', 8);
    expect(text('[aria-selected="true"] strong')).toBe('文章6');
    press('Enter');
    await see('.help-article');
    expect(query()).toEqual({ article: '6' });
    expect(text('.help-directory [role="status"]')).toBe('找到 8 篇');
    expect(mocks.searchHelp).toHaveBeenCalledTimes(1);
    expect(mocks.ask).not.toHaveBeenCalled();
  });

  it('回车打开第一条，左侧保留结果；清空后回到所在栏目', async () => {
    await open();
    await see('.help-topic', 4);
    type('导出笔记');
    await see('a.help-ask__row', 2);
    expect(input().getAttribute('aria-expanded')).toBe('true');
    press('Enter');
    await see('.help-article');
    expect(query()).toEqual({ article: 'export' });
    expect(text('.help-directory [role="status"]')).toBe('找到 2 篇');
    expect(host.querySelectorAll('.help-directory__row.is-result')).toHaveLength(2);

    byText('.help-directory__row', '笔记管理').click();
    await vi.waitFor(() => expect(text('.help-article__title')).toBe('笔记管理'));
    expect(input().value).toBe('导出笔记');

    host.querySelector<HTMLElement>('.help-field__clear')!.click();
    await see('.help-directory__topic');
    expect(text('.help-directory__row.is-selected')).toBe('笔记管理');
    expect(texts('.help-directory__row')).toEqual(['笔记导出', '笔记管理']);
  });

  it('方向键在结果和提问之间循环，Esc 先收起再清空', async () => {
    await open();
    await see('.help-topic', 4);
    type('导出笔记');
    await see('a.help-ask__row', 2);
    const active = () => text('.help-ask__row.is-active');
    press('ArrowUp');
    await nextTick();
    expect(active()).toContain('导出笔记');
    press('ArrowDown');
    await nextTick();
    expect(active()).toContain('笔记导出');
    expect(input().getAttribute('aria-activedescendant')).toBe(host.querySelector('.is-active')!.id);

    press('Escape');
    await nextTick();
    expect(host.querySelector('.help-ask__panel')).toBeNull();
    expect(input().value).toBe('导出笔记');
    press('Escape');
    await nextTick();
    expect(input().value).toBe('');
  });

  it('没有结果时回车转去提问，问题一并带过去，且这次回车不再输入', async () => {
    mocks.searchHelp.mockResolvedValue(found(['量子']));
    await open();
    await see('.help-topic', 4);
    type('量子纠缠');
    await vi.waitFor(() => expect(text('.help-search-notice')).toContain('没有找到「量子纠缠」'));
    expect(press('Enter').defaultPrevented).toBe(true);
    expect(mocks.ask).toHaveBeenCalledExactlyOnceWith('量子纠缠');
    expect(query()).toEqual({});
  });

  it('结果没回来就回车时等结果，不打开上一次的结果', async () => {
    const pending = Promise.withResolvers<ReturnType<typeof found>>();
    mocks.searchHelp.mockReturnValue(pending.promise);
    await open();
    await see('.help-topic', 4);
    type('云空间');
    await nextTick();
    press('Enter');
    await vi.waitFor(() => expect(mocks.searchHelp).toHaveBeenCalledTimes(1));
    expect(query()).toEqual({});
    pending.resolve(found(['云空间'], ['cloud']));
    await vi.waitFor(() => expect(query()).toEqual({ article: 'cloud' }));
  });

  it('搜索失败时可重试，不说没有找到', async () => {
    mocks.searchHelp.mockRejectedValueOnce(new Error('offline'));
    await open();
    await see('.help-topic', 4);
    type('导出笔记');
    await vi.waitFor(() => expect(text('.help-search-notice')).toContain(zhCN.help.searchFailed));
    expect(text('.help-ask__panel')).not.toContain('没有找到');
    byText('.help-search-notice button', '重试').click();
    await see('a.help-ask__row', 2);
  });

  it('拼音输入期间的字母不参与搜索', async () => {
    await open();
    await see('.help-topic', 4);
    input().dispatchEvent(new CompositionEvent('compositionstart'));
    type('dao');
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(mocks.searchHelp).not.toHaveBeenCalled();
    type('导出');
    input().dispatchEvent(new CompositionEvent('compositionend'));
    await see('a.help-ask__row', 2);
    expect(mocks.searchHelp.mock.calls.map(([keyword]) => keyword)).toEqual(['导出']);
  });

  it('电脑回到首页时结束搜索', async () => {
    await open('/help?article=manage');
    await see('.help-article');
    type('导出笔记');
    await see('.help-directory__row.is-result', 2);
    host.querySelector<HTMLElement>('.help-center__home')!.click();
    await see('.help-topic', 4);
    expect(input().value).toBe('');
  });
});

describe('手机', () => {
  it('未命中时注明额度，进入问答只带入问题', async () => {
    mocks.searchHelp.mockResolvedValueOnce(found(['未知操作']));
    await open('/help', 'mobile');
    await see('.help-mobile__row', 4);
    type('未知操作');
    await see('.help-search-notice');
    expect(text('.help-mobile__foot')).toContain(zhCN.help.askCost);
    expect(mocks.ask).not.toHaveBeenCalled();
    byText('.help-mobile__foot button', zhCN.help.askAssistant).click();
    expect(mocks.ask).toHaveBeenCalledExactlyOnceWith('未知操作');
  });

  it('从结果打开文章后返回，关键词和结果都还在', async () => {
    await open('/help', 'mobile');
    await see('.help-mobile__row', 4);
    expect(host.querySelectorAll('.help-mobile__row.is-lead')).toHaveLength(2);
    expect(host.querySelector('.help-field__clear')).toBeNull();
    type('导出笔记');
    await see('.help-field__clear');
    await see('.help-mobile__row.is-article', 2);
    byText('.help-mobile__row', '笔记管理').click();
    await see('.help-article');
    expect(text('.mobile-page-header__title')).toBe('笔记与编辑');

    host.querySelector<HTMLElement>('.mobile-page-header__back')!.click();
    await see('.help-mobile__row.is-article', 2);
    expect(input().value).toBe('导出笔记');
    expect(mocks.searchHelp).toHaveBeenCalledTimes(1);
  });

  it('栏目链接打开文章列表；直接打开的文章先返回所在栏目，再回首页', async () => {
    await open('/help?article=manage', 'mobile');
    await see('.help-article');
    const back = () => host.querySelector<HTMLElement>('.mobile-page-header__back')!.click();
    back();
    await see('.help-mobile__row.is-article', 2);
    expect(query()).toEqual({ section: '笔记与编辑' });
    back();
    await see('.help-mobile__row.is-lead', 2);
    expect(query()).toEqual({});
  });

  it('连续看上一篇、下一篇不堆积历史，一次返回回到列表', async () => {
    await open('/help?section=笔记与编辑', 'mobile');
    await see('.help-mobile__row.is-article', 2);
    byText('.help-mobile__row', '笔记导出').click();
    await see('.help-article');
    byText('.help-article__siblings a', '笔记管理').click();
    await vi.waitFor(() => expect(text('.help-article__title')).toBe('笔记管理'));
    host.querySelector<HTMLElement>('.mobile-page-header__back')!.click();
    await see('.help-mobile__row.is-article', 2);
    expect(query()).toEqual({ section: '笔记与编辑' });
  });
});

it('平板的目录收进抽屉，选中文章后收起', async () => {
  await open('/help?article=export', 'tablet');
  await see('.help-article');
  expect(host.querySelector('.help-directory')).toBeNull();
  const drawer = () => document.querySelector('.b-drawer-wrapper:not([aria-hidden])');
  byText('.help-center__header button', '目录').click();
  await vi.waitFor(() => expect(drawer()?.querySelectorAll('.help-directory__row')).toHaveLength(2));
  Array.from(drawer()!.querySelectorAll<HTMLElement>('.help-directory__row'))
    .find((row) => row.textContent?.includes('笔记管理'))!
    .click();
  await vi.waitFor(() => expect(text('.help-article__title')).toBe('笔记管理'));
  expect(drawer()).toBeNull();
});
