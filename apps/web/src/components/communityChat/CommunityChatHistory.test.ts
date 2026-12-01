import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import CommunityChatHistory from './CommunityChatHistory.vue';

const search = vi.hoisted(() => vi.fn());
vi.mock('@/api/communityChatApi', () => ({ searchCommunityChatMessages: search }));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { template: '<span />' } }));

function response(publicId: string) {
  return {
    data: {
      nextBefore: null,
      items: [
        { publicId, authorName: '成员', createdAt: '2026-12-01T01:00:00Z', snippet: { before: '', match: publicId, after: '' } },
      ],
    },
  };
}

let cleanup: (() => void) | undefined;

function mountHistory() {
  const props = reactive({ active: true, scope: 'user/general', roomSlug: 'general', visibilityRevision: 0 });
  const locate = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({ render: () => h(CommunityChatHistory, { ...props, onLocate: locate }) });
  app.use(
    createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': {} }, missingWarn: false, fallbackWarn: false }),
  );
  app.directive('auto-scrollbar', {});
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  const input = host.querySelector('input')!;
  async function type(value: string) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
  }
  return { host, input, type, props, locate };
}

async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await nextTick();
}

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset().mockImplementation((_room, { query }) => Promise.resolve(response(query)));
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
});

describe('CommunityChatHistory', () => {
  it('连续输入结束 500ms 后只搜索最终关键词，点击结果仍定位原消息', async () => {
    const { host, type, locate } = mountHistory();
    expect(host.querySelector('[role="search"] button')).toBeNull();
    await type(' chat');
    await advance(400);
    await type(' chat history ');
    await advance(499);
    expect(search).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain('communityChat.history.empty');

    await advance(1);
    expect(search).toHaveBeenCalledExactlyOnceWith('general', { query: 'chat history' }, expect.any(Object));
    host.querySelector<HTMLButtonElement>('.chat-history__result')?.click();
    expect(locate).toHaveBeenCalledWith('chat history');
  });

  it('中文输入法选词期间等待，确认后才开始计时', async () => {
    const { input, type } = mountHistory();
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
    expect(search).toHaveBeenCalledExactlyOnceWith('general', { query: '聊天记录' }, expect.any(Object));
  });

  it('改词中止旧请求，晚到的结果不会覆盖新结果，清空后不发送搜索', async () => {
    let finishPrevious!: (value: ReturnType<typeof response>) => void;
    search.mockImplementationOnce(() => new Promise((resolve) => {
      finishPrevious = resolve;
    }));
    const { host, type } = mountHistory();
    await type('旧词');
    await advance(500);
    const { signal } = search.mock.calls[0][2];
    await type('新词');
    expect(signal.aborted).toBe(true);
    await advance(500);

    finishPrevious(response('旧结果'));
    await advance(0);
    expect(host.querySelector('.chat-history__list')?.textContent).toContain('新词');
    expect(host.textContent).not.toContain('旧结果');
    host.querySelector<HTMLElement>('.input-clear-btn')?.click();
    await advance(500);
    expect(host.querySelector('.chat-history__list')).toBeNull();
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('关闭面板和切换房间会取消待执行的搜索', async () => {
    const { input, type, props } = mountHistory();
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
    expect(search).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('');
    await type('新房间');
    await advance(500);
    expect(search).toHaveBeenLastCalledWith('new-room', { query: '新房间' }, expect.any(Object));
  });

  it('消息可见性更新会刷新当前结果，正在输入时仍等新词完成防抖', async () => {
    const { type, props } = mountHistory();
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
    expect(search).toHaveBeenLastCalledWith('general', { query: '新词' }, expect.any(Object));
  });
});
