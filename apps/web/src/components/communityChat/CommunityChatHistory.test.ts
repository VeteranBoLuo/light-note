import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import { acquireTopLayerEscapeLock } from '@/utils/topLayerEscape';
import CommunityChatHistory from './CommunityChatHistory.vue';

const { search, searchSenders, searchDirect } = vi.hoisted(() => ({
  search: vi.fn(),
  searchSenders: vi.fn(),
  searchDirect: vi.fn(),
}));
vi.mock('@/api/communityChatApi', () => ({
  searchCommunityChatMessages: search,
  searchCommunityChatHistorySenders: searchSenders,
}));
vi.mock('@/api/communityDirectApi', () => ({ searchDirectMessages: searchDirect }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));

function response(publicId: string) {
  return {
    data: {
      nextBefore: null,
      items: [
        {
          publicId,
          authorName: '成员',
          createdAt: '2026-12-01T01:00:00Z',
          snippet: { before: '', match: publicId, after: '' },
        },
      ],
    },
  };
}

let cleanup: (() => void) | undefined;

async function mountHistory({ peerPublicId }: { peerPublicId?: string } = {}) {
  const props = reactive({
    active: true,
    scope: peerPublicId || 'user/general',
    roomSlug: peerPublicId ? undefined : 'general',
    peerPublicId,
    visibilityRevision: 0,
    canFilterSelf: true,
  });
  const locate = vi.fn();
  const close = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () => h(CommunityChatHistory, { ...props, onLocate: locate, onClose: close }),
  });
  app.use(
    createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': {} }, missingWarn: false, fallbackWarn: false }),
  );
  app.directive('auto-scrollbar', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  await advance(0);
  const input = host.querySelector('input')!;
  async function type(value: string) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
  }
  return { host, input, type, props, locate, close };
}

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await nextTick();
}

beforeEach(() => {
  vi.useFakeTimers();
  const recent = (_scope: string, { query }: { query: string }) => Promise.resolve(response(query || 'recent'));
  search.mockReset().mockImplementation(recent);
  searchDirect.mockReset().mockImplementation(recent);
  searchSenders.mockReset().mockResolvedValue({ data: { items: [] } });
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
});

describe('CommunityChatHistory', () => {
  it('预览在上层时，Escape 只交给预览处理', async () => {
    const { host, close } = await mountHistory();
    const panel = host.querySelector('.chat-history')!;
    const pressEscape = () => panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const release = acquireTopLayerEscapeLock();
    try {
      pressEscape();
      expect(close).not.toHaveBeenCalled();
    } finally {
      release();
    }
    pressEscape();
    expect(close).toHaveBeenCalledOnce();
  });

  it('连续输入结束 500ms 后只搜索最终关键词，点击结果仍定位原消息', async () => {
    const { host, type, locate } = await mountHistory();
    expect(search).toHaveBeenCalledExactlyOnceWith('general', { kind: 'all', query: '' }, expect.any(Object));
    search.mockClear();
    await type(' chat');
    await advance(400);
    await type(' chat history ');
    await advance(499);
    expect(search).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain('communityChat.history.empty');

    await advance(1);
    expect(search).toHaveBeenCalledExactlyOnceWith(
      'general',
      { kind: 'all', query: 'chat history' },
      expect.any(Object),
    );
    host.querySelector<HTMLButtonElement>('.history-results__message')?.click();
    expect(locate).toHaveBeenCalledWith('chat history');
  });

  it('中文输入法选词期间等待，确认后才开始计时', async () => {
    const { input, type } = await mountHistory();
    search.mockClear();
    await type('聊天');
    await advance(250);
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    await type('聊天ji');
    await advance(750);
    expect(search).not.toHaveBeenCalled();

    input.value = '聊天记录';
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await nextTick();
    await advance(499);
    expect(search).not.toHaveBeenCalled();
    await advance(1);
    expect(search).toHaveBeenCalledExactlyOnceWith('general', { kind: 'all', query: '聊天记录' }, expect.any(Object));
  });

  it('改词中止旧请求，晚到的结果不会覆盖新结果，清空后重新加载最近记录', async () => {
    let finishPrevious!: (value: ReturnType<typeof response>) => void;
    const { host, type } = await mountHistory();
    search.mockClear();
    search.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishPrevious = resolve;
        }),
    );
    await type('旧词');
    await advance(500);
    const { signal } = search.mock.calls[0][2];
    await type('新词');
    expect(signal.aborted).toBe(true);
    await advance(500);

    finishPrevious(response('旧结果'));
    await advance(0);
    expect(host.querySelector('.history-results')?.textContent).toContain('新词');
    expect(host.textContent).not.toContain('旧结果');
    host.querySelector<HTMLElement>('.input-clear-btn')?.click();
    await advance(500);
    expect(host.querySelector('.history-results')?.textContent).toContain('recent');
    expect(search).toHaveBeenCalledTimes(3);
    expect(search).toHaveBeenLastCalledWith('general', { query: '', kind: 'all' }, expect.any(Object));
  });

  it('关闭面板和切换房间会取消待执行的搜索', async () => {
    const { input, type, props } = await mountHistory();
    search.mockClear();
    await type('暂停查询');
    props.active = false;
    await nextTick();
    await advance(500);
    expect(search).not.toHaveBeenCalled();

    props.active = true;
    await nextTick();
    await advance(500);
    expect(search).toHaveBeenCalledTimes(1);

    await type('仅在当前房间查询');
    Object.assign(props, { scope: 'user/new-room', roomSlug: 'new-room' });
    await nextTick();
    await advance(500);
    expect(search).toHaveBeenCalledTimes(2);
    expect(search).toHaveBeenLastCalledWith('new-room', { query: '', kind: 'all' }, expect.any(Object));
    expect(input.value).toBe('');
    await type('新房间');
    await advance(500);
    expect(search).toHaveBeenLastCalledWith('new-room', { kind: 'all', query: '新房间' }, expect.any(Object));
  });

  it('消息可见性更新会刷新当前结果，正在输入时仍等新词完成防抖', async () => {
    const { type, props } = await mountHistory();
    search.mockClear();
    await type('旧词');
    await advance(500);
    await type('新词');
    props.visibilityRevision++;
    await nextTick();
    await advance(499);
    expect(search).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(search).toHaveBeenCalledTimes(2);

    props.visibilityRevision++;
    await nextTick();
    expect(search).toHaveBeenCalledTimes(3);
    expect(search).toHaveBeenLastCalledWith('general', { kind: 'all', query: '新词' }, expect.any(Object));
  });

  it('私聊可在没有关键词时组合对方、时间和文件，点击整条文件结果定位原消息', async () => {
    const { host, locate } = await mountHistory({ peerPublicId: 'peer-id' });
    const pick = async (control: string, label: string) => {
      host.querySelector<HTMLElement>('[role="combobox"][aria-label="communityChat.history.' + control + '"]')!.click();
      await advance(0);
      const options = [
        ...document.querySelectorAll<HTMLElement>(
          '.select-dropdown[style]:not([style*="display: none"]) [role="option"]',
        ),
      ];
      options.find((option) => option.textContent?.trim() === 'communityChat.history.' + label)!.click();
      await advance(0);
    };
    await pick('sender', 'peer');
    await pick('time', 'periods.week');
    const attachment = {
      publicId: 'file-id',
      kind: 'file',
      fileName: '说明.txt',
      fileType: 'text/plain',
      fileSize: 24,
      availability: 'available',
    };
    const fileResult = response('source-message');
    searchDirect.mockResolvedValueOnce({
      data: { ...fileResult.data, items: [{ ...fileResult.data.items[0], attachments: [attachment] }] },
    });
    [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find((tab) => tab.textContent === 'communityChat.history.kind.file')!
      .click();
    await advance(0);
    expect(search).not.toHaveBeenCalled();
    expect(searchDirect).toHaveBeenLastCalledWith(
      'peer-id',
      {
        kind: 'file',
        query: '',
        sender: 'peer',
        startAt: expect.any(String),
        endBefore: expect.any(String),
      },
      expect.any(Object),
    );
    const actions = host.querySelectorAll<HTMLButtonElement>('.history-results__asset button');
    expect(actions).toHaveLength(1);
    actions[0].click();
    expect(locate).toHaveBeenCalledExactlyOnceWith('source-message');
  });

  it.each([
    { kind: 'image', fileName: '截图.png', fileType: 'image/png' },
    { kind: 'file', fileName: '文档.txt', fileType: 'text/plain' },
  ])('过期结果保留文件名和状态，仍可定位原消息（$kind）', async (attachment) => {
    const { host, locate } = await mountHistory();
    const result = response('expired-source');
    search.mockResolvedValueOnce({
      data: {
        nextBefore: null,
        items: [
          {
            ...result.data.items[0],
            attachments: [{ ...attachment, publicId: 'expired-asset', fileSize: 24, availability: 'expired' }],
          },
        ],
      },
    });
    [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find((tab) => tab.textContent === 'communityChat.history.kind.' + attachment.kind)!
      .click();
    await advance(0);
    const button = host.querySelector<HTMLButtonElement>('.history-results__asset-button')!;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain(attachment.fileName);
    expect(button.textContent).toContain('communityChat.attachment.resourceExpired');
    expect(button.querySelector('img')).toBeNull();
    button.click();
    expect(locate).toHaveBeenCalledExactlyOnceWith('expired-source');
  });
});
