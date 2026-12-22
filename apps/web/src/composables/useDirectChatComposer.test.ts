import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, ref } from 'vue';
import { uploadCommunityChatFile } from '@/api/communityChatApi';
import { sendDirectMessage, recallDirectMessage, type DirectMessage } from '@/api/communityDirectApi';
import { useDirectChatComposer } from './useDirectChatComposer';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({
  default: { alert: ({ onOk }: { onOk: () => void }) => onOk() },
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock('@/api/communityDirectApi', () => ({ sendDirectMessage: vi.fn(), recallDirectMessage: vi.fn() }));
vi.mock('@/api/communityChatApi', () => ({ discardCommunityChatFile: vi.fn(), uploadCommunityChatFile: vi.fn() }));
vi.mock('./useCommunityChatUnread', () => ({ useCommunityChatUnread: () => ({ refresh: vi.fn() }) }));

const draftKey = 'community:direct:draft:owner:developer';
let app: ReturnType<typeof createApp> | undefined;

function mountComposer() {
  const owner = ref('owner');
  const peerId = ref('developer');
  let composer!: ReturnType<typeof useDirectChatComposer>;
  app = createApp({
    setup() {
      composer = useDirectChatComposer({
        owner,
        peerId,
        canPost: ref(true),
        filesEnabled: ref(true),
        mobile: ref(false),
        onSent: vi.fn(),
      });
      return () => null;
    },
  });
  app.mount(document.createElement('div'));
  return { composer, owner, peerId };
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

afterEach(() => {
  app?.unmount();
  sessionStorage.clear();
});

describe('私聊草稿', () => {
  const reply = { publicId: 'reply', content: '原消息', authorName: '对方', status: 'active', hasImages: false };
  const unavailable = { response: { data: { data: { code: 'DIRECT_REPLY_UNAVAILABLE' } } } };

  it.each(['success', 'unavailable'])('重进后换引用并添加附件，旧请求 %s 不改变现有草稿', async (outcome) => {
    const { composer } = mountComposer();
    composer.changeText('旧内容');
    composer.setReply(reply);
    if (outcome === 'success') vi.mocked(sendDirectMessage).mockResolvedValueOnce({
      status: 200, msg: '', data: { publicId: 'sent', content: '旧内容', isOwn: true, createdAt: '2026-12-15', attachments: [] },
    });
    else vi.mocked(sendDirectMessage).mockRejectedValueOnce(unavailable);
    const pending = composer.send();
    app!.unmount();
    const next = mountComposer().composer;
    next.changeText('新内容');
    next.setReply({ ...reply, publicId: 'new' });
    vi.mocked(uploadCommunityChatFile).mockResolvedValueOnce({
      publicId: 'image', kind: 'image', fileName: 'new.png', fileSize: 1, fileType: 'image/png',
      availability: 'available', expiresAt: null,
    });
    await next.upload([new File(['a'], 'new.png', { type: 'image/png' })]);
    await pending;
    expect(JSON.parse(sessionStorage.getItem(draftKey)!)).toMatchObject({
      content: '新内容', reply: { publicId: 'new' }, files: [{ publicId: 'image' }],
    });
  });

  it.each([false, true])('重进后改写并重发，旧引用失效不覆盖新草稿和重试号（表情=%s）', async (sticker) => {
    const { composer } = mountComposer();
    composer.changeText('旧内容');
    composer.setReply(reply);
    vi.mocked(sendDirectMessage).mockRejectedValueOnce(unavailable).mockRejectedValueOnce(new Error('timeout'));
    const pending = composer.send(sticker ? { source: 'official', key: 'smile' } : undefined);
    app!.unmount();
    const next = mountComposer().composer;
    next.changeText('新内容');
    const retry = next.send();
    const requestId = vi.mocked(sendDirectMessage).mock.calls[1][1].clientRequestId;
    await Promise.all([pending, retry]);
    expect(JSON.parse(sessionStorage.getItem(draftKey)!)).toMatchObject({ content: '新内容', requestId, reply });
    app!.unmount();
    expect(mountComposer().composer.content.value).toBe('新内容');
  });

  it.each([false, true])('当前请求引用失效只移除引用，保留内容（表情=%s）', async (sticker) => {
    const { composer } = mountComposer();
    composer.changeText('留给重试');
    composer.setReply(reply);
    vi.mocked(sendDirectMessage).mockRejectedValueOnce(unavailable);
    await composer.send(sticker ? { source: 'official', key: 'smile' } : undefined);
    expect(composer.reply.value).toBeUndefined();
    expect(JSON.parse(sessionStorage.getItem(draftKey)!)).toEqual({ content: '留给重试', files: [], requestId: '' });
  });

  it('编辑内容随账号和会话保存', () => {
    const { composer, owner, peerId } = mountComposer();
    composer.changeText('尚未发送的消息');
    peerId.value = 'another-peer';
    expect(composer.content.value).toBe('');
    peerId.value = 'developer';
    owner.value = 'another-owner';
    expect(composer.content.value).toBe('');
    owner.value = 'owner';
    expect(composer.content.value).toBe('尚未发送的消息');
    expect(sendDirectMessage).not.toHaveBeenCalled();
  });
});

describe('私聊图文发送', () => {
  it('撤回后按会话恢复原图，失败项重试不改变顺序，重发使用新的上传标识', async () => {
    const { composer, peerId } = mountComposer();
    const images = ['a.png', 'b.png'].map((name) => new File([name], name, { type: 'image/png' }));
    const attachment = (publicId: string) => ({
      publicId, kind: 'image' as const, fileName: publicId + '.png', fileSize: 5, fileType: 'image/png',
      availability: 'available' as const, expiresAt: null,
    });
    const item: DirectMessage = {
      publicId: 'sent', content: '图文 🌿', isOwn: true, createdAt: new Date().toISOString(),
      attachments: [attachment('a'), attachment('b')],
    };
    vi.mocked(uploadCommunityChatFile).mockResolvedValueOnce(item.attachments[0]).mockResolvedValueOnce(item.attachments[1])
      .mockRejectedValueOnce(new Error()).mockResolvedValueOnce(attachment('new-b')).mockResolvedValueOnce(attachment('new-a'));
    vi.mocked(sendDirectMessage).mockResolvedValue({ status: 200, data: item, msg: '' });
    const now = new Date().toISOString();
    vi.mocked(recallDirectMessage).mockResolvedValue({ status: 200, msg: '', data: {
      publicId: item.publicId, serverTime: now, recalledAt: now,
    } });
    composer.changeText(item.content);
    await composer.upload(images);
    await composer.send();
    composer.recall(item);
    await vi.waitFor(() => expect(composer.canReedit(item)).toBe(true));
    peerId.value = 'another';
    expect(composer.canReedit(item)).toBe(false);
    peerId.value = 'developer';
    composer.reedit(item);
    await vi.waitFor(() => expect(composer.files.value.map((f) => f.state)).toEqual(['failed', 'ready']));
    expect(composer.content.value).toBe(item.content);
    expect(composer.canSend.value).toBe(false);
    composer.retryFile(composer.files.value[0].publicId);
    await vi.waitFor(() => expect(composer.canSend.value).toBe(true));
    await composer.send();
    expect(vi.mocked(sendDirectMessage).mock.calls[1][1].fileIds).toEqual(['new-a', 'new-b']);
    expect(vi.mocked(uploadCommunityChatFile).mock.calls.map(([, file]) => file.name))
      .toEqual(['a.png', 'b.png', 'a.png', 'b.png', 'a.png']);
  });

  it.each(['配图说明', ''])('按正文决定是否合发图片 %j', async (content) => {
    const files = [{ publicId: 'first-photo' }, { publicId: 'second-photo' }];
    sessionStorage.setItem(draftKey, JSON.stringify({ content, files, requestId: '' }));
    vi.mocked(sendDirectMessage).mockResolvedValue({ status: 200, msg: '', data: { publicId: 'sent-message' } });
    const { composer } = mountComposer();
    await composer.send();
    expect(sendDirectMessage).toHaveBeenCalledWith('developer', {
      content,
      fileIds: files.map((file) => file.publicId),
      clientRequestId: expect.any(String),
      replyToPublicId: undefined,
      splitAttachments: true,
      ...(content ? { groupTextWithImages: true } : {}),
    });
  });
});
