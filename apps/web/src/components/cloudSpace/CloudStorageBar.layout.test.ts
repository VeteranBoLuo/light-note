import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import CloudStorageBar from './CloudStorageBar.vue';

vi.mock('@/store', () => ({
  cloudSpaceStore: () => ({ usedSpace: 102, maxSpace: 1024, activeSpace: 80, trashSpace: 22 }),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: { capacity?: string }) => params?.capacity ?? key }),
}));
vi.mock('@/composables/useGrowth', async () => {
  const { ref } = await import('vue');
  return {
    useGrowth: () => ({ growth: ref(null), ranks: ref([]), loading: ref(false), load: vi.fn(), loadRanks: vi.fn() }),
  };
});
vi.mock('@/utils/common', () => ({ formatStorageSize: (mb: number) => mb + ' MB' }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: () => null }));
vi.mock('@/components/base/BasicComponents/BLoading.vue', () => ({ default: () => null }));
vi.mock('@/components/base/BasicComponents/BButton.vue', () => ({
  default: { template: '<button><slot /></button>' },
}));
vi.mock('@/components/base/BasicComponents/BModal/BModal.vue', () => ({
  default: { props: ['visible'], template: '<section v-if="visible" role="dialog"><slot /></section>' },
}));
vi.mock('@/components/support/EntitlementAcquireModal.vue', () => ({
  default: { props: ['visible', 'asset'], template: '<div v-if="visible">{{ asset }}</div>' },
}));
vi.mock('@/utils/mobileOverlayHistory', () => ({
  closeCurrentMobileOverlayThen: (close: () => void, next: () => void) => {
    close();
    next();
  },
}));

function mountStorage(mobile: boolean) {
  const host = document.createElement('div');
  const app = createApp(CloudStorageBar, { mobile });
  const storage = app.mount(host) as InstanceType<typeof CloudStorageBar>;
  return { host, storage, app };
}

describe('云空间容量入口', () => {
  let mounted: ReturnType<typeof mountStorage>;
  afterEach(() => mounted.app.unmount());

  it('桌面仅显示一个用量入口，按需展示共享容量、回收站与扩容操作', async () => {
    mounted = mountStorage(false);
    const { host } = mounted;
    expect(host.querySelectorAll('[role=progressbar]')).toHaveLength(1);
    expect(host.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('10');
    expect(host.querySelector('[role=dialog]')).toBeNull();
    host.querySelector('button')!.click();
    await nextTick();
    const panel = host.querySelector('[role=dialog]')!;
    expect(panel.textContent).toContain('cloudSpace.storageSharedHint');
    expect(panel.textContent).toContain('cloudSpace.storageActiveFiles80 MB');
    expect(panel.textContent).toContain('cloudSpace.storageTrashFiles22 MB');
    expect(panel.textContent).toContain('cloudSpace.storageRemaining922 MB');
    const acquire = Array.from(panel.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('cloudSpace.storageAcquireTitle'),
    );
    acquire!.click();
    await nextTick();
    expect(host.querySelector('[role=dialog]')).toBeNull();
    expect(host.textContent).toContain('storage');
  });

  it('移动端不重复展示用量，可直接打开详情并显示本次上传的空间缺口', async () => {
    mounted = mountStorage(true);
    const { host, storage } = mounted;
    expect(host.querySelector('button')).toBeNull();
    storage.openDetails(12);
    await nextTick();
    expect(host.querySelector('[role=dialog]')?.textContent).toContain('12 MB');
  });
});
