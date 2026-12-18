import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive } from 'vue';
import { useGuideArticles } from './guideArticles';

const user = reactive({ id: 'A', role: 'user', adminPreview: false });
const read = vi.fn();
vi.mock('@/store/useUser', () => ({ default: () => user }));
vi.mock('@/utils/authStorage', () => ({ getAdminContextToken: () => '' }));
vi.mock('@/composables/useAiSkillAvailability', () => ({ loadFeatureState: () => read() }));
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

it('按已启用的页面能力提供指南、目录和搜索正文', async () => {
  read
    .mockResolvedValueOnce(state)
    .mockResolvedValueOnce({ ...state, availableSkills: state.availableSkills.slice(1) });
  const view = await mount();
  expect(view.guides.value.map((g) => g.id)).toEqual(['ai-guide-explain', 'ai-guide-title']);
  expect(view.guides.value[0].content).toContain('aiGuide.explainRun');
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
