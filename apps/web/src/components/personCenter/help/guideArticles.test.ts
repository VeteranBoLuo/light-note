import { afterEach, expect, it, vi } from 'vitest';
import { createApp, nextTick, ref, shallowRef } from 'vue';
import { guideArticle, useGuideArticles } from './guideArticles';
import type { GuideScene } from '@/api/assistantStatus';

const owner = ref('A'),
  read = vi.fn(),
  launch = vi.fn(() => true);
vi.mock('@/api/assistantStatus', () => ({ assistantGuide: (signal: AbortSignal) => read(signal) }));
vi.mock('@/components/assistant/guide', () => ({ useGuideBridge: () => ({ owner, launch: shallowRef(launch) }) }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
const scene: GuideScene = { key: 'extract', entry: 'assistant', confirm: true };
let app: ReturnType<typeof createApp>;
async function mount() {
  let view!: ReturnType<typeof useGuideArticles>;
  read.mockResolvedValueOnce([scene]);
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
  owner.value = 'A';
  read.mockReset();
  launch.mockClear();
  vi.restoreAllMocks();
});

it('D6 切号取消在途试用，旧响应不能带回问法或重新展示目录', async () => {
  const pending = Promise.withResolvers<GuideScene[]>();
  const view = await mount();
  read.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([]);
  const trial = view.check(view.guides.value[0]);
  owner.value = 'B';
  expect(view.guides.value).toEqual([]);
  expect(read.mock.calls[1][0].aborted).toBe(true);
  pending.resolve([scene]);
  await trial;
  expect(view.guides.value).toEqual([]);
  expect(launch).not.toHaveBeenCalled();
});
it('D6 断网不发请求，重试只传场景标识。关闭写入后旧试用失效', async () => {
  const view = await mount(),
    example = view.guides.value[0];
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await view.check(example);
  expect(read).toHaveBeenCalledTimes(1);
  expect(view.failure.value).toBeTruthy();
  online.mockReturnValue(true);
  read.mockResolvedValueOnce([scene]).mockResolvedValueOnce([{ ...scene, confirm: false }]);
  await view.check(example);
  expect(launch).toHaveBeenCalledWith('extract');
  await view.check(example);
  expect(launch).toHaveBeenCalledTimes(1);
  expect(view.denied.value).toBe(example.id);
  expect(view.guides.value[0].steps).toHaveLength(2);
  expect(view.guides.value[0].fee).not.toContain('saveFee');
});
it('页面专项只说明原有入口，助手场景已离开时不打开', async () => {
  const view = await mount();
  read.mockResolvedValueOnce([scene]);
  await view.check(view.guides.value[0], () => false);
  expect(launch).not.toHaveBeenCalled();
  expect(guideArticle({ key: 'title', entry: 'page', confirm: false }, (k) => k).prompt).toBe('');
});
