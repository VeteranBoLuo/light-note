import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive } from 'vue';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import { guideArticle, useGuideArticles } from './guideArticles';

const user = reactive({ id: 'A', role: 'user', adminPreview: false });
const read = vi.fn();
vi.mock('@/store/useUser', () => ({ default: () => user }));
vi.mock('@/utils/authStorage', () => ({ getAdminContextToken: () => '' }));
vi.mock('@/api/aiSkillApi', () => ({ getAiSkillsConfig: vi.fn() }));
vi.mock(import('@/composables/useAiSkillAvailability'), async (original) => ({
  ...(await original()),
  loadFeatureState: () => read(),
}));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
const state = {
  kernelEnabled: true,
  skills: { note: true },
  availableSkills: [{ id: 'note.explain_excerpt' }, { id: 'note.transform_text' }],
};
let app: ReturnType<typeof createApp>;
async function mount() {
  let view!: ReturnType<typeof useGuideArticles>;
  app = createApp({
    setup() {
      view = useGuideArticles();
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  await nextTick();
  return view;
}
afterEach(() => {
  app?.unmount();
  Object.assign(user, { id: 'A', role: 'user', adminPreview: false });
  read.mockReset();
  vi.restoreAllMocks();
});

it('按已启用的页面能力提供指南和目录', async () => {
  read
    .mockResolvedValueOnce(state)
    .mockResolvedValueOnce({ ...state, availableSkills: state.availableSkills.slice(1) });
  const view = await mount();
  expect(view.guides.value.map((g) => g.id)).toEqual(['ai-guide-explain', 'ai-guide-title']);
  expect(view.guides.value[0].steps[1]).toEqual(['aiGuide.run', 'aiGuide.explainRun']);
  view.refresh();
  await nextTick();
  expect(view.guides.value.map((g) => g.id)).toEqual(['ai-guide-title']);
});
it.each([{ kernelEnabled: false }, { skills: { note: false } }])('全局或领域关闭时隐藏指南 %o', async (flags) => {
  read.mockResolvedValue({ ...state, ...flags });
  expect((await mount()).guides.value).toEqual([]);
});
it('切号后旧响应不能恢复目录，预览、访客和未登录不发请求', async () => {
  const pending = Promise.withResolvers<typeof state>();
  read.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(null);
  const view = await mount();
  user.id = 'B';
  pending.resolve(state);
  await nextTick();
  expect(view.guides.value).toEqual([]);
  expect(view.failure.value).toBe('failed');
  user.adminPreview = true;
  user.role = 'visitor';
  user.adminPreview = false;
  user.id = '';
  user.role = 'user';
  view.refresh();
  expect(read).toHaveBeenCalledTimes(2);
  expect(view.failure.value).toBe('');
});
it('断网不发请求，恢复后可重新加载', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const view = await mount();
  expect(view.failure.value).toBe('failed');
  expect(read).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  read.mockResolvedValue(state);
  window.dispatchEvent(new Event('online'));
  await nextTick();
  expect(view.guides.value).toHaveLength(2);
});

it('切到后台不清空指南，回到前台静默核实', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  read.mockResolvedValue(state);
  const view = await mount();
  expect(view.guides.value).toHaveLength(2);

  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(view.guides.value).toHaveLength(2);
  expect(read).toHaveBeenCalledTimes(1);

  const pending = Promise.withResolvers<typeof state>();
  read.mockReturnValueOnce(pending.promise);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(read).toHaveBeenCalledTimes(2);
  expect(view.guides.value).toHaveLength(2);
  expect(view.checking.value).toBe(false);
  pending.resolve({ ...state, availableSkills: state.availableSkills.slice(1) });
  await nextTick();
  expect(view.guides.value.map((g) => g.id)).toEqual(['ai-guide-title']);
});

it('静默核实失败时保留上一次的结果，不提示失败', async () => {
  read.mockResolvedValueOnce(state).mockResolvedValueOnce(null);
  const view = await mount();
  view.refresh();
  await nextTick();
  expect(read).toHaveBeenCalledTimes(2);
  expect(view.guides.value).toHaveLength(2);
  expect(view.failure.value).toBe('');
});

it('在后台标签页打开时也完成首次核实', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  read.mockResolvedValue(state);
  const view = await mount();
  expect(view.guides.value).toHaveLength(2);
  expect(view.checking.value).toBe(false);
});

it('笔记关闭不影响其他领域，未开放的能力不出现在目录中', async () => {
  const ids = ['note.explain_excerpt', 'tag.ask', 'search.compare_selected', 'search.summarize_selected', 'file.summarize', 'todo.breakdown'];
  read.mockResolvedValue({
    kernelEnabled: true,
    skills: { note: false, tag: true, search: true, file: true, bookmark: true },
    availableSkills: ids.map(id => ({ id })),
  });
  const { guides } = await mount();
  expect(guides.value.map(g => g.scene.target)).toEqual(['/search', '/manage/tagMg', '/cloudSpace']);
  expect(guides.value[0].fee).toBe('aiGuide.resourceFee');
  expect(guides.value[1].fee).toBe('aiGuide.resourceFee');
  expect(guides.value[2].fee).toBe('aiGuide.pageFee');
});

it.each(['search.summarize_selected', 'search.compare_selected'])('仅开启 %s 时不引导用户进入不可用的对比操作', async (id) => {
  read.mockResolvedValue({ kernelEnabled: true, skills: { search: true }, availableSkills: [{ id }] });
  const { guides } = await mount();
  expect(guides.value).toHaveLength(0);
});

it('中英文指南都有入口、用途、操作说明和对应计费规则', async () => {
  const ids = ['note.transform_text', 'note.explain_excerpt', 'note.batch_summarize', 'bookmark.parse_url',
    'file.summarize', 'tag.ask', 'todo.breakdown', 'search.compare_selected', 'help.answer'];
  read.mockResolvedValue({
    kernelEnabled: true,
    skills: Object.fromEntries(ids.map(id => [id.split('.')[0], true])),
    availableSkills: [...ids, 'search.summarize_selected'].map(id => ({ id })),
  });
  const { guides } = await mount();
  expect(guides.value.map(g => g.scene.skillId).sort()).toEqual(ids.sort());
  for (const { scene } of guides.value) {
    for (const strings of [zh.aiGuide, en.aiGuide]) {
      const article = guideArticle(scene, key => strings[key as keyof typeof strings]);
      expect(strings[`${scene.key}Action`]).toBeTruthy();
      expect(article.steps.flat().every(Boolean)).toBe(true);
      expect(article.title && article.purpose).toBeTruthy();
      expect(article.fee).toBe(strings[scene.fee]);
    }
  }
});
