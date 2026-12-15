import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, ref, type App } from 'vue';
import { useTagDeletion } from './useTagDeletion';

const mocks = vi.hoisted(() => ({
  preview: vi.fn(), remove: vi.fn(), alert: vi.fn(), warning: vi.fn(),
  user: { id: 'owner', role: 'user' },
}));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/api/tagSpace', () => ({ previewTagDeletion: mocks.preview, deleteTags: mocks.remove }));
vi.mock('@/store', () => ({ useUserStore: () => mocks.user }));
vi.mock('@/composables/useGuestGuard', () => ({ blockGuestWrite: () => false }));
vi.mock('@/api/commonApi', () => ({ recordOperation: vi.fn() }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: mocks.alert } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: vi.fn(), warning: mocks.warning, error: vi.fn() },
}));

let app: App;
async function open() {
  const busy = ref(false);
  let request!: ReturnType<typeof useTagDeletion>;
  app = createApp({
    setup() {
      request = useTagDeletion(busy);
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  const tags = [{ id: 'parent', name: '搜索引擎' }];
  const child = { id: 'child', name: '<b>资料</b>' };
  mocks.preview.mockResolvedValue({
    tags, counts: { bookmark: 1 }, fingerprint: 'keep', descendantCount: 1,
    moves: [{ id: child.id, name: child.name, from: child.name, to: '资料（2）', parentId: null, renamed: true }],
    withDescendants: { tags: [...tags, child], counts: { bookmark: 2 }, fingerprint: 'cascade', moves: [] },
  });
  const onDeleted = vi.fn(), onChanged = vi.fn();
  await request({ ids: ['parent'], isCurrent: () => true, onDeleted, onChanged });
  expect(busy.value).toBe(false);
  expect(mocks.remove).not.toHaveBeenCalled();
  return { ...mocks.alert.mock.calls[0][0], onDeleted, onChanged, busy };
}

afterEach(() => {
  app.unmount();
  mocks.user.id = 'owner';
  vi.clearAllMocks();
});

describe('标签删除确认', () => {
  it.each([
    [undefined, ['parent'], 'keep'],
    ['descendants', ['parent', 'child'], 'cascade'],
  ] as const)('只提交确认过的范围与对应指纹 %s', async (option, ids, fingerprint) => {
    const dialog = await open();
    expect(dialog.content).toContain('资料（2）');
    expect(dialog.checkbox.content).toContain('&lt;b&gt;资料&lt;/b&gt;');
    expect(dialog.checkbox.content).not.toContain('资料（2）');
    mocks.remove.mockResolvedValue({ affectedRows: ids.length });
    await dialog.onOk(option);
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(ids, fingerprint);
    expect(dialog.onDeleted).toHaveBeenCalledWith(ids);
  });

  it('账号切换后旧的确认失效', async () => {
    const dialog = await open();
    mocks.user.id = 'other';
    await dialog.onOk('descendants');
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('目录变化时结束提交并刷新，不发出删除完成事件', async () => {
    const dialog = await open();
    mocks.remove.mockRejectedValueOnce({ status: 409 });
    await dialog.onOk();
    expect(dialog.busy.value).toBe(false);
    expect(dialog.onChanged).toHaveBeenCalledOnce();
    expect(dialog.onDeleted).not.toHaveBeenCalled();
  });
});
