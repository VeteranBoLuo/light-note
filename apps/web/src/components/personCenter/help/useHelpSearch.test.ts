import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, ref } from 'vue';
import type { GuideArticle } from './guideArticles';
import { groupHelpArticles, type HelpArticle } from './helpCatalog';

const searchHelp = vi.fn();
vi.mock('@/api/helpApi', () => ({ searchHelp: (...args: unknown[]) => searchHelp(...args) }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
const { useHelpSearch } = await import('./useHelpSearch');

const article = (id: string, title: string, helpSection = '笔记与编辑'): HelpArticle => ({
  id,
  title,
  content: '',
  helpSection,
});
const guide = (id: string, title: string, purpose: string) =>
  ({ ...article(id, title, 'AI 能力指南'), purpose }) as unknown as GuideArticle;
const found = (terms: string[], ...ids: string[]) => ({
  status: 200,
  data: { terms, items: ids.map((id) => ({ id, heading: '', excerpt: `摘要 ${id}` })) },
});

const articles = [article('1', '笔记导出'), article('2', '导入书签', '收集与整理')];
const guides = ref<GuideArticle[]>([]);
const catalog = ref<'loading' | 'failed' | 'ready'>('ready');
let app: ReturnType<typeof createApp> | undefined;

function mount() {
  let search!: ReturnType<typeof useHelpSearch>;
  app = createApp({
    setup() {
      search = useHelpSearch({
        groups: () => groupHelpArticles([...articles, ...guides.value], '其他帮助'),
        guides: () => guides.value,
        catalog: () => catalog.value,
      });
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  return search;
}
async function type(search: ReturnType<typeof useHelpSearch>, keyword: string, wait = 200) {
  search.keyword.value = keyword;
  await nextTick();
  await vi.advanceTimersByTimeAsync(wait);
}
const ids = (search: ReturnType<typeof useHelpSearch>) => search.view.value.hits.map((hit) => String(hit.article.id));

beforeEach(() => {
  vi.useFakeTimers();
  guides.value = [];
  catalog.value = 'ready';
});
afterEach(() => {
  app?.unmount();
  searchHelp.mockReset();
  vi.useRealTimers();
});

describe('帮助搜索', () => {
  it('停止输入后才请求，只取最后一个词；相同的词直接用上次结果', async () => {
    searchHelp.mockResolvedValue(found(['导出'], '1'));
    const search = mount();
    await type(search, '导', 100);
    await type(search, ' 导出 ');
    expect(searchHelp).toHaveBeenCalledTimes(1);
    expect(searchHelp.mock.calls[0][0]).toBe('导出');
    expect(search.view.value).toMatchObject({ foundTerm: '导出', pending: false, active: true });
    expect(search.view.value.hits[0]).toMatchObject({ section: '笔记与编辑', excerpt: '摘要 1' });

    await type(search, '');
    expect(search.view.value.active).toBe(false);
    await type(search, '导出', 0);
    expect(ids(search)).toEqual(['1']);
    expect(searchHelp).toHaveBeenCalledTimes(1);
  });

  it('换词时先保留上次结果，过期的响应不会覆盖新结果', async () => {
    const slow = Promise.withResolvers<ReturnType<typeof found>>();
    searchHelp.mockResolvedValueOnce(found(['导出'], '1')).mockReturnValueOnce(slow.promise);
    const search = mount();
    await type(search, '导出');
    await type(search, '导');
    expect(search.view.value).toMatchObject({ foundTerm: '导出', pending: true, active: true });
    expect(ids(search)).toEqual(['1']);

    searchHelp.mockResolvedValueOnce(found(['导入'], '2'));
    await type(search, '导入');
    expect(searchHelp.mock.calls[1][1].aborted).toBe(true);
    slow.resolve(found(['导'], '1'));
    await vi.advanceTimersByTimeAsync(0);
    expect(search.view.value).toMatchObject({ foundTerm: '导入', pending: false });
    expect(ids(search)).toEqual(['2']);
  });

  it('首次搜索稍慢才出现等待说明', async () => {
    searchHelp.mockReturnValue(new Promise(() => {}));
    const search = mount();
    await type(search, '导出');
    expect(search.view.value).toMatchObject({ hint: '', active: false, pending: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(search.view.value).toMatchObject({ hint: 'help.searching', active: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(search.view.value.hint).toBe('common.stillLoading');
  });

  it.each([
    ['请求失败', () => Promise.reject(new Error('offline'))],
    ['响应格式不对', () => Promise.resolve({ status: 200, data: null })],
  ])('%s时提示失败，重试后恢复', async (_, fail) => {
    searchHelp.mockImplementationOnce(fail).mockResolvedValueOnce(found(['导出'], '1'));
    const search = mount();
    await type(search, '导出');
    expect(search.view.value).toMatchObject({ failed: true, pending: false, active: true });

    search.retry();
    await nextTick();
    await vi.advanceTimersByTimeAsync(200);
    expect(search.view.value.failed).toBe(false);
    expect(ids(search)).toEqual(['1']);
  });

  it('文章目录没到齐时继续等待，加载失败时提示失败，都不当作没有找到', async () => {
    catalog.value = 'loading';
    searchHelp.mockResolvedValue(found(['导出'], '1'));
    const search = mount();
    await type(search, '导出');
    expect(search.view.value).toMatchObject({ pending: true, foundTerm: '' });
    catalog.value = 'failed';
    expect(search.view.value).toMatchObject({ pending: false, failed: true });
    catalog.value = 'ready';
    expect(ids(search)).toEqual(['1']);
  });

  it('目录里没有的文章不列出', async () => {
    searchHelp.mockResolvedValue(found(['导出'], '1', '已下线'));
    const search = mount();
    await type(search, '导出');
    expect(ids(search)).toEqual(['1']);
  });

  it('AI 指南按标题命中数插入，只命中一个泛词时不列出', async () => {
    guides.value = [
      guide('ai-guide-title', '为快速笔记生成标题', '让 AI 拟一个标题。'),
      guide('ai-guide-summary', '提炼笔记要点', '把长篇记录整理成重点。'),
    ];
    searchHelp.mockResolvedValueOnce(found(['笔记', '标题'], '1')).mockResolvedValueOnce(found(['笔记', '导出'], '1'));
    const search = mount();
    await type(search, '笔记标题');
    expect(ids(search)).toEqual(['ai-guide-title', '1']);
    await type(search, '笔记导出');
    expect(ids(search)).toEqual(['1']);
  });
});
