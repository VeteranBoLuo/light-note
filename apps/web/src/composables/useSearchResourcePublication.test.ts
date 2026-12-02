import { createApp, nextTick, reactive, ref } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PublicationCandidate } from '@lightnote/shared/public-resources';

const mocks = vi.hoisted(() => ({
  scope: {} as { identity: string; eligible: boolean; caps: { enabled: boolean; submissionsEnabled: boolean } },
  state: vi.fn(),
  preview: vi.fn(),
  send: vi.fn(),
  alert: vi.fn(),
  destroy: vi.fn(),
}));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/api/publicResources', () => ({
  fetchOwnPublicationState: mocks.state,
  previewPublication: mocks.preview,
  sendPublicResourceBatch: mocks.send,
  publicOperation: vi.fn(),
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({
  default: { alert: mocks.alert, destroy: mocks.destroy },
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: {} }));
vi.mock('@/store/publicResourceScope', () => ({ usePublicResourceScope: () => mocks.scope }));
vi.mock('@/utils/publicResourceOperationLog', () => ({
  logPublicResourceOperation: vi.fn(),
  publicResourceWriteLabel: vi.fn(),
}));

import { useSearchResourcePublication } from './useSearchResourcePublication';

const bookmark: PublicationCandidate = { kind: 'bookmark', sourceId: 'b', title: 'Search summary' };
const note: PublicationCandidate = { kind: 'note', sourceId: 'n', title: 'Another resource' };
const material = {
  kind: 'bookmark',
  title: 'Complete title',
  body: '',
  url: 'https://example.org/bookmark',
  description: '<img src=x>',
  fingerprint: 'previewed-fingerprint',
  expectedVersion: 3,
};
let app: ReturnType<typeof createApp>;

function mount() {
  const candidate = ref<PublicationCandidate | null>(bookmark);
  let publication!: ReturnType<typeof useSearchResourcePublication>;
  app = createApp({
    setup: () => {
      publication = useSearchResourcePublication(candidate);
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  return { candidate, publication };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.scope = reactive({ identity: 'owner', eligible: true, caps: { enabled: true, submissionsEnabled: true } });
  mocks.state.mockResolvedValue({ publication: null });
  mocks.preview.mockResolvedValue(material);
  mocks.send.mockImplementation(async ([entry]) => ({
    items: [{ requestId: entry.requestId, state: 'success', result: { publicId: 'p', version: 4, revision: 1 } }],
  }));
});
afterEach(() => app.unmount());

it('submits the exact preview only after consent and displays pending review in place', async () => {
  const { publication } = mount();
  await nextTick();
  expect(publication.action.value).toBe('publish');
  expect(mocks.preview).not.toHaveBeenCalled();
  await publication.activate();
  expect(mocks.send).not.toHaveBeenCalled();
  const confirmation = mocks.alert.mock.calls[0][0];
  expect(confirmation.content).toContain(material.url);
  expect(confirmation.content).toContain('&lt;img src=x&gt;');
  confirmation.onOk();
  await vi.waitFor(() => expect(publication.action.value).toBe('reviewing'));
  expect(mocks.send.mock.calls[0][0][0].body).toEqual({
    kind: 'bookmark',
    sourceId: 'b',
    expectedVersion: 3,
    fingerprint: material.fingerprint,
    confirmed: true,
  });
});

it('ignores a late preview for a previously inspected resource', async () => {
  let finish!: (value: typeof material) => void;
  mocks.preview.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { publication, candidate } = mount();
  await nextTick();
  const opening = publication.activate();
  candidate.value = note;
  expect(mocks.preview.mock.calls[0][2].aborted).toBe(true);
  finish(material);
  await opening;
  expect(mocks.alert).not.toHaveBeenCalled();
  expect(mocks.send).not.toHaveBeenCalled();
});

it('invalidates open consent when identity changes', async () => {
  const { publication } = mount();
  await nextTick();
  await publication.activate();
  mocks.scope.identity = 'different owner';
  await nextTick();
  mocks.alert.mock.calls[0][0].onOk();
  expect(mocks.destroy).toHaveBeenCalledOnce();
  expect(mocks.send).not.toHaveBeenCalled();
});
