import { beforeEach, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive, ref } from 'vue';
const mocks = vi.hoisted(() => ({ get: vi.fn(), preview: vi.fn(), scope: {} as any }));
vi.mock('@/api/publicResources', () => ({
  publicGet: (...args: any[]) => mocks.get(...args),
  previewPublication: (...args: any[]) => mocks.preview(...args),
}));
vi.mock('@/store/publicResourceScope', () => ({ usePublicResourceScope: () => mocks.scope }));
import { usePublicationReader } from './usePublicationReader';

const item = (sourceId: string, status = '', extra = {}): any => ({
  kind: 'note',
  sourceId,
  title: sourceId,
  updatedAt: '2026-12-01T00:00:00Z',
  sourceUnavailable: false,
  publication: status ? { publicId: 'p-' + sourceId, version: 1, status } : null,
  ...extra,
});
const settle = async () => {
  for (let i = 0; i < 10; i++) await nextTick();
};
const read = (value: any) => {
  const source = ref(value);
  return { source, reader: effectScope().run(() => usePublicationReader(source))! };
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.scope = reactive({ identity: 'a', eligible: true, caps: { submissionsEnabled: true } });
  mocks.get.mockImplementation(async (path: string) => ({ publicId: path.slice(4), version: 1, revisions: [] }));
  mocks.preview.mockImplementation(async (_kind: string, id: string) => ({ title: id, fingerprint: 'fp-' + id }));
});

it('未提交的内容只读原稿；提交过的内容同时带出提交记录', async () => {
  const { source, reader } = read(item('one'));
  await settle();
  expect(mocks.get).not.toHaveBeenCalled();
  expect(reader.draft.value?.fingerprint).toBe('fp-one');
  source.value = item('two', 'published');
  await settle();
  expect(reader.detail.value?.publicId).toBe('p-two');
  expect(reader.draft.value?.fingerprint).toBe('fp-two');
});
it('切换条目或账号后，旧内容立即清空，迟到的响应不能回填', async () => {
  let resolve!: (value: any) => void;
  mocks.preview.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
  const { source, reader } = read(item('one'));
  source.value = item('two');
  await settle();
  resolve({ title: 'one', fingerprint: 'fp-one' });
  await settle();
  expect(reader.draft.value?.fingerprint).toBe('fp-two');
  mocks.scope.eligible = false;
  mocks.scope.identity = 'b';
  expect(reader.draft.value).toBeNull();
});
it('状态已在别处变化时提示刷新，不用旧状态继续操作', async () => {
  mocks.get.mockResolvedValueOnce({ publicId: 'p-one', version: 2, revisions: [] });
  const { reader } = read(item('one', 'published'));
  await settle();
  expect(reader.error.value).toBe('PUBLIC_RESOURCE_VERSION_CONFLICT');
  expect(reader.draft.value).toBeNull();
});
it('已下架的内容不再读取原稿；投稿关闭时仍能看最近的提交', async () => {
  const { source, reader } = read(item('one', 'removed'));
  await settle();
  expect(reader.detail.value).not.toBeNull();
  mocks.scope.caps.submissionsEnabled = false;
  source.value = item('two', 'published');
  await settle();
  expect(reader.detail.value?.publicId).toBe('p-two');
  expect(reader.error.value).toBe('');
  expect(mocks.preview).not.toHaveBeenCalled();
});
