import { describe, it, expect, vi, afterEach } from 'vitest';
import { createApp, defineComponent, ref, nextTick, type Component } from 'vue';
import { useImagePreview, renewPreviewUrl } from './useImagePreview';
import { resolveImagePreviews } from '@/api/imagePreview';
vi.mock('@/api/imagePreview', () => ({ resolveImagePreviews: vi.fn() }));
function mount(component: Component) {
  const el = document.createElement('div');
  document.body.append(el);
  const app = createApp(component);
  app.mount(el);
  return {
    text: () => el.textContent,
    unmount: () => {
      app.unmount();
      el.remove();
    },
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});
describe('shared visible-image scheduler', () => {
  it('复用回访时尚未完成的图片查询，最后一个订阅离开后停止轮询', async () => {
    vi.useFakeTimers();
    const source = ref({ sourceType: 'note' as const, sourceId: 'return' });
    let reply!: () => void;
    vi.mocked(resolveImagePreviews).mockImplementationOnce((items) => new Promise((resolve) => {
      reply = () => resolve(items.map((i) => ({ ...i, status: 'processing' })));
    }));
    const component = defineComponent({
      setup: () => ({ state: useImagePreview(source, ref(true)) }),
      template: '<span>{{state?.status}}</span>',
    });
    const first = mount(component);
    await vi.advanceTimersByTimeAsync(1);
    first.unmount();
    const second = mount(component);
    await vi.advanceTimersByTimeAsync(1);
    reply();
    await vi.advanceTimersByTimeAsync(1);
    expect(second.text()).toBe('processing');
    second.unmount();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(resolveImagePreviews).toHaveBeenCalledTimes(1);
  });

  it('同一图片自动换签只共享在途请求，失败后可以再试', async () => {
    const source = { sourceId: 'url', sourceType: 'note' as const };
    vi.mocked(resolveImagePreviews).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ ...source, status: 'ready', url: '/preview' }]);
    const first = renewPreviewUrl(source);
    expect(renewPreviewUrl(source)).toBe(first);
    await expect(first).rejects.toThrow('offline');
    await expect(renewPreviewUrl(source)).resolves.toMatchObject({ url: '/preview' });
    expect(resolveImagePreviews).toHaveBeenCalledTimes(2);
  });

  it('retains a resolved preview when its parent recreates the same source object', async () => {
    vi.useFakeTimers();
    const source = ref({ sourceType: 'cloud_file' as const, sourceId: 'stable' });
    vi.mocked(resolveImagePreviews).mockImplementation(async (items) =>
      items.map((item) => ({ ...item, status: 'ready', url: '/verified.webp', expiresAt: Date.now() + 600000 })),
    );
    const view = mount(
      defineComponent({
        setup: () => ({ state: useImagePreview(source, ref(true)) }),
        template: '<span>{{state?.status}}</span>',
      }),
    );
    await vi.advanceTimersByTimeAsync(0);
    await nextTick();
    expect(view.text()).toBe('ready');
    source.value = { ...source.value };
    await nextTick();
    expect(view.text()).toBe('ready');
    await vi.advanceTimersByTimeAsync(0);
    expect(resolveImagePreviews).toHaveBeenCalledTimes(1);
    view.unmount();
  });
  it('batches visible cards and never requests an original source URL', async () => {
    vi.useFakeTimers();
    vi.mocked(resolveImagePreviews).mockImplementation(async (items) =>
      items.map((i) => ({
        ...i,
        status: 'ready',
        url: 'https://preview.invalid/small.webp',
        expiresAt: Date.now() + 600000,
      })),
    );
    const make = (id: string) =>
      defineComponent({
        setup() {
          const state = useImagePreview(ref({ sourceType: 'note' as const, sourceId: id }), ref(true));
          return { state };
        },
        template: '<span>{{state?.status}}</span>',
      });
    const a = mount(make('a')),
      b = mount(make('b'));
    await vi.advanceTimersByTimeAsync(0);
    await nextTick();
    expect(resolveImagePreviews).toHaveBeenCalledTimes(1);
    expect(vi.mocked(resolveImagePreviews).mock.calls[0][0]).toEqual([
      { sourceType: 'note', sourceId: 'a' },
      { sourceType: 'note', sourceId: 'b' },
    ]);
    expect(a.text()).toBe('ready');
    a.unmount();
    b.unmount();
    await vi.advanceTimersByTimeAsync(600000);
    expect(resolveImagePreviews).toHaveBeenCalledTimes(1);
  });
  it('keeps checking slow uploads and displays their thumbnail without a page refresh', async () => {
    vi.useFakeTimers();
    vi.mocked(resolveImagePreviews).mockImplementation(async (items) =>
      items.map((i) => ({ ...i, status: 'processing' })),
    );
    const c = mount(
      defineComponent({
        setup() {
          return { state: useImagePreview(ref({ sourceType: 'cloud_file' as const, sourceId: '1' }), ref(true)) };
        },
        template: '<div>{{state?.status}}</div>',
      }),
    );
    await vi.advanceTimersByTimeAsync(70000);
    const count = vi.mocked(resolveImagePreviews).mock.calls.length;
    expect(c.text()).toBe('processing');
    await vi.advanceTimersByTimeAsync(30000);
    expect(resolveImagePreviews).toHaveBeenCalledTimes(count + 1);
    vi.mocked(resolveImagePreviews).mockImplementation(async (items) =>
      items.map((i) => ({ ...i, status: 'ready', url: 'https://preview.invalid/new.webp' })),
    );
    await vi.advanceTimersByTimeAsync(30000);
    expect(c.text()).toBe('ready');
    c.unmount();
    const finalCount = vi.mocked(resolveImagePreviews).mock.calls.length;
    await vi.advanceTimersByTimeAsync(120000);
    expect(resolveImagePreviews).toHaveBeenCalledTimes(finalCount);
  });
  it('pauses offscreen polling and resumes when the upload card becomes visible', async () => {
    vi.useFakeTimers();
    const visible = ref(true);
    vi.mocked(resolveImagePreviews).mockImplementation(async (items) => items.map((i) => ({ ...i, status: 'queued' })));
    const c = mount(
      defineComponent({
        setup() {
          return { state: useImagePreview(ref({ sourceType: 'cloud_file' as const, sourceId: 'new' }), visible) };
        },
        template: '<div>{{state?.status}}</div>',
      }),
    );
    await vi.advanceTimersByTimeAsync(0);
    visible.value = false;
    await nextTick();
    await vi.advanceTimersByTimeAsync(120000);
    expect(resolveImagePreviews).toHaveBeenCalledTimes(1);
    visible.value = true;
    await nextTick();
    await vi.advanceTimersByTimeAsync(0);
    expect(resolveImagePreviews).toHaveBeenCalledTimes(2);
    c.unmount();
  });
});
