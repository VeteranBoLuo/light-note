import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMUNITY_CHAT_INLINE_EMOJIS } from '@lightnote/shared/community-chat-inline-emojis';
import { createApp, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import zhCN from '@/i18n/locales/zh-CN';
import icon from '@/config/icon';
import rawComposerSource from '@/components/communityChat/CommunityChatComposer.vue?raw';
import rawWorkspaceSource from './CommunityChatWorkspace.vue?raw';
const workspaceSource = rawWorkspaceSource.replace(
  /var\(--ui-(?:space|control|layout|font|card)-\d+, (\d+px)\)/g,
  '$1',
);
import { clearCommunityChatDraftMemory, getCommunityChatDraftSession } from '@/composables/useCommunityChatDraftMemory';
import { useCommunityChatUnread } from '@/composables/useCommunityChatUnread';

const mocks = vi.hoisted(() => ({
  getMessages: vi.fn(),
  getMessage: vi.fn(),
  getReadReceiptCounts: vi.fn(),
  getReadReceiptReaders: vi.fn(),
  getPollVoters: vi.fn(),
  getPinnedMessage: vi.fn(),
  getAuthorProfile: vi.fn(),
  uploadImage: vi.fn(),
  uploadFile: vi.fn(),
  discardImage: vi.fn(),
  discardFile: vi.fn(),
  downloadFile: vi.fn(),
  downloadImage: vi.fn(),
  deleteMessage: vi.fn(),
  markRead: vi.fn(),
  sendMessage: vi.fn(),
  getRooms: vi.fn(),
  ensureIdentity: vi.fn(),
  searchMembers: vi.fn(),
  getCustomStickers: vi.fn(),
  uploadCustomSticker: vi.fn(),
  removeCustomSticker: vi.fn(),
  saveMessageSticker: vi.fn(),
  prepareSticker: vi.fn(),
  reportMessage: vi.fn(),
  toggleLike: vi.fn(),
  votePoll: vi.fn(),
  closePoll: vi.fn(),
  recordReadReceipts: vi.fn(),
  createClientRequestId: vi.fn(),
  recallMessage: vi.fn(),
  pinMessage: vi.fn(),
  unpinMessage: vi.fn(),
  blockAuthor: vi.fn(),
  getBlocks: vi.fn(),
  unblockUser: vi.fn(),
  recordOperation: vi.fn(),
  alert: vi.fn(),
  alertDestroy: vi.fn(),
  messageSuccess: vi.fn(),
  messageWarning: vi.fn(),
  messageError: vi.fn(),
  routerReplace: vi.fn(),
  scrollIntoContainer: vi.fn(),
  route: { query: {} as Record<string, unknown>, fullPath: '/community/chat' },
  bookmark: {
    authModalTab: '登录',
    authModalSource: '',
    isShowLogin: false,
    isMobile: false,
    openAuthModal: vi.fn(),
  },
  user: {
    id: 'user-1',
    role: 'user',
    userName: '薄荷账号',
    alias: '薄荷',
    headPicture: '',
  },
}));
const sharedGrowth = ref<{ equippedFrame?: string | null } | null>(null);

vi.mock('@/api/communityChatApi', () => ({
  createCommunityChatClientRequestId: mocks.createClientRequestId,
  getCommunityChatMessages: mocks.getMessages,
  getCommunityChatMessage: mocks.getMessage,
  getCommunityChatReadReceiptCounts: mocks.getReadReceiptCounts,
  getCommunityChatReadReceiptReaders: mocks.getReadReceiptReaders,
  getCommunityChatPollOptionVoters: mocks.getPollVoters,
  getCommunityChatPinnedMessage: mocks.getPinnedMessage,
  getCommunityChatMessageAuthorProfile: mocks.getAuthorProfile,
  uploadCommunityChatImage: mocks.uploadImage,
  uploadCommunityChatFile: mocks.uploadFile,
  discardCommunityChatImage: mocks.discardImage,
  discardCommunityChatFile: mocks.discardFile,
  getCommunityChatFileDownload: mocks.downloadFile,
  getCommunityChatImageDownload: mocks.downloadImage,
  markCommunityChatRoomRead: mocks.markRead,
  sendCommunityChatMessage: mocks.sendMessage,
  getCommunityChatRooms: mocks.getRooms,
  ensureCommunityChatIdentity: mocks.ensureIdentity,
  searchCommunityChatMembers: mocks.searchMembers,
  getCommunityChatCustomStickers: mocks.getCustomStickers,
  uploadCommunityChatCustomSticker: mocks.uploadCustomSticker,
  removeCommunityChatCustomSticker: mocks.removeCustomSticker,
  saveCommunityChatMessageSticker: mocks.saveMessageSticker,
  reportCommunityChatMessage: mocks.reportMessage,
  toggleCommunityChatMessageLike: mocks.toggleLike,
  voteCommunityChatPoll: mocks.votePoll,
  closeCommunityChatPoll: mocks.closePoll,
  recordCommunityChatReadReceipts: mocks.recordReadReceipts,
  recallCommunityChatMessage: mocks.recallMessage,
  pinCommunityChatMessage: mocks.pinMessage,
  unpinCommunityChatMessage: mocks.unpinMessage,
  deleteCommunityChatMessage: mocks.deleteMessage,
  blockCommunityChatMessageAuthor: mocks.blockAuthor,
  getCommunityChatBlocks: mocks.getBlocks,
  unblockCommunityChatUser: mocks.unblockUser,
}));
vi.mock('@/api/commonApi', () => ({ recordOperation: mocks.recordOperation }));
vi.mock('@/http/common.ts', () => ({ requestAndroidDownload: vi.fn(() => false), getFileShareDownload: vi.fn() }));
vi.mock('@/composables/useAndroidDownloadProgress', () => ({ announceNativeDownloadStart: vi.fn() }));
vi.mock('@/utils/prepareCommunityChatSticker', () => ({
  prepareCommunityChatSticker: mocks.prepareSticker,
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({
  default: { alert: mocks.alert, destroy: mocks.alertDestroy },
}));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: { success: mocks.messageSuccess, warning: mocks.messageWarning, error: mocks.messageError },
}));
vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: {
    name: 'SvgIconStub',
    props: ['src'],
    template: '<span class="svg-icon-stub" :data-src="src" />',
  },
}));
vi.mock('@/store', () => ({ bookmarkStore: () => mocks.bookmark, useUserStore: () => mocks.user }));
vi.mock('@/composables/useGrowth', () => ({
  useGrowth: () => ({ growth: sharedGrowth }),
}));
vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ refreshUnread: vi.fn(async () => {}) }),
}));
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRoute: () => mocks.route,
  onBeforeRouteLeave: vi.fn(),
  useRouter: () => ({ replace: mocks.routerReplace, afterEach: () => () => {} }),
}));
vi.mock('@/utils/scrolling', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  scrollIntoContainer: mocks.scrollIntoContainer,
}));

const { default: CommunityChatWorkspace } = await import('./CommunityChatWorkspace.vue');

const access = {
  accessMode: 'public',
  waitlistEnabled: false,
  messagingEnabled: true,
  filesEnabled: true,
  pollsEnabled: false,
  readReceiptsEnabled: false,
  realtimeEnabled: false,
  postingEnabled: true,
  emergencyReadOnly: false,
  environmentReadOnly: false,
  notificationsDefaultEnabled: true,
  imageAttachmentLimit: 4,
  rulesVersion: 'rules-v1',
  authenticated: true,
  canManage: false,
  canRead: true,
  canPost: true,
  canEnter: true,
  canRequest: false,
  canAcceptRules: false,
  status: 'active',
  requestStatus: 'approved',
  memberRole: 'member',
  notificationsEnabled: false,
  notificationLevel: 'mentions',
} as const;

const rooms = [
  {
    slug: 'general',
    name: '轻笺聊天室',
    description: '聊使用问题、实用技巧、功能想法和日常见闻。',
    type: 'text',
    status: 'active',
    notificationLevel: 'mentions',
    slowModeSeconds: 0,
    sortOrder: 10,
    unreadCount: 1,
    mentionCount: 0,
  },
] as const;

function chatMessage(overrides = {}) {
  return {
    publicId: 'message-1',
    content: '欢迎来到社区',
    status: 'active',
    createdAt: '2026-08-09T10:00:00.000Z',
    editedAt: null,
    recalledAt: null,
    recalledByAdmin: false,
    canViewRecalledContent: false,
    canRecall: false,
    recallExpired: false,
    canDelete: false,
    recallDeadlineAt: null,
    isOwn: false,
    images: [],
    mentions: [],
    likeCount: 0,
    likedByMe: false,
    likePreview: [],
    author: {
      name: '薄荷',
      role: 'member',
      avatar: 'data:image/webp;base64,member-avatar',
      frameId: 'frame_mint',
      level: 3,
      levelName: '秀才',
      title: null,
    },
    reply: null,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolver, rejecter) => {
    resolve = resolver;
    reject = rejecter;
  });
  return { promise, resolve, reject };
}

class WorkspaceRealtimeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static instances: WorkspaceRealtimeSocket[] = [];

  readyState = WorkspaceRealtimeSocket.CONNECTING;
  sent: string[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(public url: string) {
    WorkspaceRealtimeSocket.instances.push(this);
  }

  send(payload: string) {
    this.sent.push(payload);
  }

  open() {
    this.readyState = WorkspaceRealtimeSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  message(type: string, payload: Record<string, unknown>, eventId = `${type}-0001`, requestId = '') {
    this.onmessage?.(
      new MessageEvent('message', {
        data: JSON.stringify({
          protocolVersion: 1,
          type,
          eventId,
          serverTime: '2026-08-09T10:00:00.000Z',
          ...(requestId ? { requestId } : {}),
          payload,
        }),
      }),
    );
  }

  close(code = 1000, reason = '') {
    this.readyState = WorkspaceRealtimeSocket.CLOSED;
    this.onclose?.(new CloseEvent('close', { code, reason }));
  }
}

let cleanup: (() => void) | undefined;

async function flushAsync() {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

async function flushAnimationFrame() {
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  await flushAsync();
}

async function mountWorkspace(options: { rooms?: any[]; access?: any } = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(CommunityChatWorkspace, {
    access: options.access || access,
    rooms: options.rooms || rooms,
  });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: { 'zh-CN': zhCN },
      missingWarn: false,
      fallbackWarn: false,
    }),
  );
  app.directive('auto-scrollbar', {});
  app.mount(host);
  await flushAsync();
  await flushAsync();
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

beforeEach(() => {
  vi.clearAllMocks();
  useCommunityChatUnread().reset();
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  mocks.createClientRequestId.mockReturnValue('request-fixed-0001');
  clearCommunityChatDraftMemory();
  sharedGrowth.value = null;
  mocks.bookmark.authModalTab = '登录';
  mocks.bookmark.authModalSource = '';
  mocks.bookmark.isShowLogin = false;
  mocks.bookmark.isMobile = false;
  mocks.user.id = 'user-1';
  mocks.user.role = 'user';
  mocks.route.query = {};
  mocks.routerReplace.mockResolvedValue(undefined);
  mocks.markRead.mockResolvedValue({ status: 200, data: { unreadCount: 0 } });
  mocks.getRooms.mockResolvedValue({ data: { messagingEnabled: true, items: rooms } });
  mocks.ensureIdentity.mockResolvedValue({
    status: 200,
    data: { userPublicId: 'a4ba256c-12fe-4aad-8f83-4f68bccac989', communityId: 'ln_8K2M7A' },
  });
  mocks.searchMembers.mockResolvedValue({ status: 200, data: { items: [] } });
  mocks.getCustomStickers.mockResolvedValue({
    status: 200,
    data: { items: [], maxCount: 40, maxBytes: 2 * 1024 * 1024, maxEdge: 4096, maxPixels: 8_000_000 },
  });
  mocks.prepareSticker.mockImplementation(async (file: File) => ({ file, compressed: false }));
  mocks.uploadCustomSticker.mockResolvedValue({ status: 200, data: {} });
  mocks.removeCustomSticker.mockResolvedValue({ status: 200, data: { removed: true } });
  mocks.saveMessageSticker.mockResolvedValue({ status: 200, data: { duplicate: false, restored: false } });
  mocks.reportMessage.mockResolvedValue({ status: 200, data: { id: 'report-1', status: 'pending' } });
  mocks.toggleLike.mockResolvedValue({
    status: 200,
    data: { publicId: 'message-1', likedByMe: true, likeCount: 1, likePreview: ['薄荷'] },
  });
  mocks.getMessage.mockResolvedValue({ status: 200, data: { message: chatMessage() } });
  mocks.getReadReceiptCounts.mockResolvedValue({
    status: 200,
    data: { roomSlug: 'general', items: [] },
  });
  mocks.getReadReceiptReaders.mockResolvedValue({
    status: 200,
    data: {
      messagePublicId: 'message-1',
      items: [],
      total: 0,
      page: 1,
      pageSize: 50,
      hasMore: false,
    },
  });
  mocks.getPollVoters.mockResolvedValue({
    status: 200,
    data: {
      messagePublicId: 'message-1',
      selectionMode: 'single',
      option: { publicId: 'option-a', label: '体验', voteCount: 0 },
      items: [],
      total: 0,
      page: 1,
      pageSize: 50,
      hasMore: false,
    },
  });
  mocks.votePoll.mockResolvedValue({
    status: 200,
    data: {
      messagePublicId: 'message-1',
      poll: {
        endsAt: '2026-08-27T10:00:00.000Z',
        closedAt: null,
        closed: false,
        closeReason: null,
        resultsVisible: true,
        selectionMode: 'single',
        maxSelections: 1,
        selectedOptionPublicIds: ['option-a'],
        selectedOptionPublicId: 'option-a',
        totalVoterCount: 1,
        canVote: true,
        canClose: false,
        options: [
          { publicId: 'option-a', label: '体验', voteCount: 1 },
          { publicId: 'option-b', label: '性能', voteCount: 0 },
        ],
      },
    },
  });
  mocks.closePoll.mockResolvedValue({ status: 200, data: { messagePublicId: 'message-1', poll: null } });
  mocks.recordReadReceipts.mockResolvedValue({
    status: 200,
    data: { roomSlug: 'general', acceptedMessagePublicIds: ['message-1'], recorded: 1 },
  });
  mocks.recallMessage.mockResolvedValue({ status: 200, data: { publicId: 'message-1', status: 'recalled' } });
  mocks.deleteMessage.mockResolvedValue({ status: 200, data: { publicId: 'message-1', status: 'deleted_for_me' } });
  mocks.getPinnedMessage.mockResolvedValue({ status: 200, data: { roomSlug: 'general', message: null } });
  mocks.pinMessage.mockResolvedValue({
    status: 200,
    data: { roomSlug: 'general', message: chatMessage(), alreadyPinned: false },
  });
  mocks.unpinMessage.mockResolvedValue({
    status: 200,
    data: { roomSlug: 'general', publicId: 'message-1', alreadyUnpinned: false },
  });
  mocks.blockAuthor.mockResolvedValue({ status: 200, data: { id: 'block-1', displayName: '薄荷' } });
  mocks.getBlocks.mockResolvedValue({ status: 200, data: { items: [] } });
  mocks.unblockUser.mockResolvedValue({ status: 200, data: { id: 'block-1', unblocked: true } });
  mocks.downloadImage.mockImplementation(async (publicId: string) => ({
    status: 200,
    data: { downloadUrl: `/api/community-chat/images/${publicId}` },
  }));
  mocks.getMessages.mockResolvedValue({
    data: {
      roomSlug: 'general',
      items: [chatMessage()],
      hasMore: false,
      nextBefore: null,
      focusPublicId: null,
      hasNewer: false,
      realtimeEnabled: false,
      pollingAfterMs: 8000,
      serverTime: '2026-08-09T10:00:00.000Z',
    },
  });
  mocks.getAuthorProfile.mockResolvedValue({
    data: {
      name: '薄荷',
      role: 'member',
      avatar: 'data:image/webp;base64,member-avatar',
      frameId: 'frame_mint',
      level: 3,
      levelName: '秀才',
      title: null,
      achievements: [{ key: 'streak_7', group: 'checkin' }],
      achievementCount: 1,
    },
  });
  mocks.uploadImage.mockResolvedValue({
    status: 200,
    data: {
      publicId: 'image-1',
      url: '/api/community-chat/images/image-1',
      contentType: 'image/png',
      fileSize: 12,
      width: 640,
      height: 480,
    },
  });
  mocks.uploadFile.mockResolvedValue({
    publicId: 'file-1',
    kind: 'file',
    fileName: 'notes.txt',
    fileType: 'text/plain',
    fileSize: 12,
    availability: 'available',
    expiresAt: '2026-08-10T10:00:00.000Z',
  });
  mocks.discardImage.mockResolvedValue({ status: 200, data: { publicId: 'image-1', discarded: true } });
  mocks.discardFile.mockResolvedValue({ status: 200, data: { publicId: 'file-1', discarded: true } });
  mocks.downloadFile.mockResolvedValue({
    status: 200,
    data: { downloadUrl: 'https://download.example/file-1', fileName: 'notes.txt' },
  });
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('CommunityChatWorkspace', () => {
  it.each(['messages-first', 'pin-first'] as const)(
    '首屏结构按 %s 返回时都保持骨架，直到消息与置顶信息完成后一次展示',
    async (resolveOrder) => {
      const messageRequest = deferred<any>();
      const pinRequest = deferred<any>();
      const pinned = chatMessage({ publicId: 'message-pinned-bootstrap', content: '首屏置顶信息' });
      mocks.getMessages.mockReturnValueOnce(messageRequest.promise);
      mocks.getPinnedMessage.mockReturnValueOnce(pinRequest.promise);

      const host = await mountWorkspace();
      expect(host.querySelector('.community-message-skeleton')).not.toBeNull();
      expect(host.querySelector('.community-pinned-message')).toBeNull();
      expect(host.textContent).not.toContain('首屏置顶信息');

      const resolveMessages = () =>
        messageRequest.resolve({
          data: {
            roomSlug: 'general',
            items: [pinned],
            hasMore: false,
            nextBefore: null,
            focusPublicId: null,
            hasNewer: false,
          },
        });
      const resolvePin = () => pinRequest.resolve({ status: 200, data: { roomSlug: 'general', message: pinned } });

      if (resolveOrder === 'messages-first') resolveMessages();
      else resolvePin();
      await flushAsync();

      expect(host.querySelector('.community-message-skeleton')).not.toBeNull();
      expect(host.querySelector('.community-pinned-message')).toBeNull();

      if (resolveOrder === 'messages-first') resolvePin();
      else resolveMessages();
      await flushAsync();
      await flushAsync();

      expect(host.querySelector('.community-message-skeleton')).toBeNull();
      expect(host.querySelector('.community-pinned-message')?.textContent).toContain('首屏置顶信息');
      expect(host.querySelector('[data-message-public-id="message-pinned-bootstrap"]')).not.toBeNull();
    },
  );

  it('实时事件只作为变化信号，并通过 REST 权威窗口补齐消息', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const socket = WorkspaceRealtimeSocket.instances[0];
    expect(socket.url).toContain('/realtime/chat');
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general', onlineCount: 6 });
    await vi.waitFor(() => expect(host.querySelector('.community-message-skeleton')).toBeNull());

    mocks.getMessages.mockClear();
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage(), chatMessage({ publicId: 'message-2', content: '实时补齐的新消息' })],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    socket.message('message.created', { roomSlug: 'general', messagePublicId: 'message-2' }, 'event-0002');
    await flushAsync();

    expect(mocks.getMessages).toHaveBeenCalledWith('general', { limit: 30 }, { activity: 'foreground' });
    expect(host.textContent).toContain('实时补齐的新消息');
    expect(host.querySelector('.community-conversation-header__delivery')?.getAttribute('aria-label')).toBe(
      zhCN.communityChat.realtimeConnected,
    );
    expect(host.textContent).not.toContain('在线人数 6');

    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ likedByMe: true, likeCount: 1 }), chatMessage({ publicId: 'message-2' })],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    socket.message(
      'message.updated',
      { roomSlug: 'general', messagePublicId: 'message-1', reason: 'like' },
      'event-0003',
    );
    await flushAsync();

    expect(host.querySelector('[data-message-public-id="message-1"]')).not.toBeNull();
    expect(host.querySelector('[data-message-public-id="message-1"] .community-message__like')?.textContent).toContain(
      '1',
    );
  });

  it('普通成员投票前看不到汇总，投票响应立即展示各选项人数但不开放成员名单', async () => {
    const poll = {
      endsAt: '2026-08-27T10:00:00.000Z',
      closedAt: null,
      closed: false,
      closeReason: null,
      resultsVisible: false,
      selectionMode: 'single',
      maxSelections: 1,
      selectedOptionPublicIds: [],
      selectedOptionPublicId: null,
      canVote: true,
      canClose: false,
      options: [
        { publicId: 'option-a', label: '体验' },
        { publicId: 'option-b', label: '性能' },
      ],
    };
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ messageKind: 'poll', content: '下一项优先做什么？', poll })],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    mocks.votePoll.mockResolvedValueOnce({
      status: 200,
      data: {
        messagePublicId: 'message-1',
        poll: {
          ...poll,
          resultsVisible: true,
          selectedOptionPublicIds: ['option-b'],
          selectedOptionPublicId: 'option-b',
          totalVoterCount: 3,
          options: [
            { publicId: 'option-a', label: '体验', voteCount: 1 },
            { publicId: 'option-b', label: '性能', voteCount: 2 },
          ],
        },
      },
    });

    const host = await mountWorkspace({ access: { ...access, pollsEnabled: true } });
    expect(host.textContent).toContain('下一项优先做什么？');
    expect(host.textContent).toContain(zhCN.communityChat.poll.resultsAfterVote);
    expect(host.querySelectorAll('.chat-poll-card__count')).toHaveLength(0);
    expect(
      Array.from(host.querySelectorAll<HTMLButtonElement>('.community-composer__attach')).some(
        (button) => button.getAttribute('aria-label') === zhCN.communityChat.poll.createAction,
      ),
    ).toBe(false);

    host.querySelectorAll<HTMLButtonElement>('.chat-poll-card__option')[1]?.click();
    await flushAsync();

    expect(mocks.votePoll).toHaveBeenCalledWith('message-1', ['option-b'], 'single');
    expect(host.querySelectorAll('.chat-poll-card__option')[1]?.classList.contains('is-selected')).toBe(true);
    expect(host.querySelectorAll('.chat-poll-card__count')).toHaveLength(2);
    expect(host.textContent).toContain('67% · 2 票');
    expect(host.textContent).not.toContain(zhCN.communityChat.poll.voters.action);
    expect(mocks.messageSuccess).toHaveBeenCalledWith(zhCN.communityChat.poll.voteSuccess);
  });

  it('普通成员为多选投票一次提交完整选择集，响应后保留全部已选项', async () => {
    const poll = {
      endsAt: '2026-08-27T10:00:00.000Z',
      closedAt: null,
      closed: false,
      closeReason: null,
      resultsVisible: false,
      selectionMode: 'multiple' as const,
      maxSelections: 2,
      selectedOptionPublicIds: [],
      selectedOptionPublicId: null,
      canVote: true,
      canClose: false,
      options: [
        { publicId: 'option-a', label: '体验' },
        { publicId: 'option-b', label: '性能' },
        { publicId: 'option-c', label: '可靠性' },
      ],
    };
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ messageKind: 'poll', content: '可同时推进哪些方向？', poll })],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    mocks.votePoll.mockResolvedValueOnce({
      status: 200,
      data: {
        messagePublicId: 'message-1',
        poll: {
          ...poll,
          resultsVisible: true,
          selectedOptionPublicIds: ['option-a', 'option-b'],
          selectedOptionPublicId: 'option-a',
          totalVoterCount: 2,
          options: [
            { publicId: 'option-a', label: '体验', voteCount: 2 },
            { publicId: 'option-b', label: '性能', voteCount: 1 },
            { publicId: 'option-c', label: '可靠性', voteCount: 0 },
          ],
        },
      },
    });

    const host = await mountWorkspace({ access: { ...access, pollsEnabled: true } });
    const options = host.querySelectorAll<HTMLButtonElement>('.chat-poll-card__option');
    options[0]?.click();
    options[1]?.click();
    await flushAsync();
    expect(mocks.votePoll).not.toHaveBeenCalled();

    host.querySelector<HTMLButtonElement>('.chat-poll-card__multiple-actions button')?.click();
    await flushAsync();

    expect(mocks.votePoll).toHaveBeenCalledWith('message-1', ['option-a', 'option-b'], 'multiple');
    expect(
      Array.from(host.querySelectorAll('.chat-poll-card__option.is-selected')).map((option) => option.textContent),
    ).toEqual(expect.arrayContaining([expect.stringContaining('体验'), expect.stringContaining('性能')]));
    expect(host.textContent).toContain('100% · 2 票');
  });

  it('Root 从投票卡片按需打开选项成员名单，普通消息响应不携带名单', async () => {
    mocks.user.id = 'root-1';
    mocks.user.role = 'root';
    const poll = {
      endsAt: '2026-08-28T10:00:00.000Z',
      closedAt: null,
      closed: false,
      closeReason: null,
      resultsVisible: true,
      selectionMode: 'single' as const,
      maxSelections: 1,
      selectedOptionPublicIds: [],
      selectedOptionPublicId: null,
      totalVoterCount: 2,
      canVote: true,
      canClose: true,
      options: [
        { publicId: 'option-a', label: '体验', voteCount: 2 },
        { publicId: 'option-b', label: '性能', voteCount: 0 },
      ],
    };
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ messageKind: 'poll', content: '下一项优先做什么？', poll, isOwn: true })],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-27T10:00:00.000Z',
      },
    });
    mocks.getPollVoters.mockResolvedValueOnce({
      status: 200,
      data: {
        messagePublicId: 'message-1',
        selectionMode: 'single',
        option: { publicId: 'option-a', label: '体验', voteCount: 2 },
        items: [
          {
            userPublicId: '11111111-1111-4111-8111-111111111111',
            communityId: 'ln_8K2M7A',
            displayName: '薄荷',
            avatar: '',
            frameId: null,
          },
        ],
        total: 2,
        page: 1,
        pageSize: 50,
        hasMore: true,
      },
    });

    const host = await mountWorkspace({
      access: { ...access, pollsEnabled: true, canManage: true, memberRole: 'admin' },
    });
    expect(mocks.getPollVoters).not.toHaveBeenCalled();
    const detailsButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === zhCN.communityChat.poll.voters.action,
    );
    expect(detailsButton).toBeTruthy();
    detailsButton?.click();
    await flushAsync();

    expect(mocks.getPollVoters).toHaveBeenCalledWith('message-1', 'option-a', { page: 1, pageSize: 50 });
    expect(document.body.textContent).toContain(zhCN.communityChat.poll.voters.title);
    expect(document.body.textContent).toContain('薄荷');
    expect(document.body.textContent).toContain('@ln_8K2M7A');
  });

  it('Root 打开投票名单时合并在途实时刷新，并在请求结束后补读最新成员', async () => {
    vi.useFakeTimers();
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    mocks.user.id = 'root-1';
    mocks.user.role = 'root';
    const pollMessage = chatMessage({
      messageKind: 'poll',
      content: '下一项优先做什么？',
      poll: {
        endsAt: '2026-08-28T10:00:00.000Z',
        closedAt: null,
        closed: false,
        closeReason: null,
        resultsVisible: true,
        selectionMode: 'single',
        maxSelections: 1,
        selectedOptionPublicIds: [],
        selectedOptionPublicId: null,
        totalVoterCount: 1,
        canVote: true,
        canClose: true,
        options: [{ publicId: 'option-a', label: '体验', voteCount: 1 }],
      },
    });
    mocks.getMessages.mockResolvedValue({
      data: {
        roomSlug: 'general',
        items: [pollMessage],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-27T10:00:00.000Z',
      },
    });
    mocks.getMessage.mockResolvedValue({ status: 200, data: { message: pollMessage } });
    const firstVoters = deferred<any>();
    const voterPage = {
      status: 200,
      data: {
        messagePublicId: 'message-1',
        selectionMode: 'single',
        option: { publicId: 'option-a', label: '体验', voteCount: 1 },
        items: [],
        total: 1,
        page: 1,
        pageSize: 50,
        hasMore: false,
      },
    };
    mocks.getPollVoters.mockReturnValueOnce(firstVoters.promise).mockResolvedValueOnce(voterPage);

    const host = await mountWorkspace({
      access: { ...access, pollsEnabled: true, realtimeEnabled: true, canManage: true, memberRole: 'admin' },
    });
    await vi.advanceTimersByTimeAsync(120);
    const detailsButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === zhCN.communityChat.poll.voters.action,
    );
    expect(detailsButton).toBeTruthy();
    detailsButton?.click();
    await flushAsync();
    expect(mocks.getPollVoters).toHaveBeenCalledTimes(1);

    const socket = WorkspaceRealtimeSocket.instances[0];
    expect(socket).toBeTruthy();
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    await flushAsync();

    socket.message(
      'message.updated',
      { roomSlug: 'general', messagePublicId: 'message-1', reason: 'poll_vote' },
      'poll-voter-list-event-1',
    );
    await flushAsync();
    expect(mocks.getMessage).toHaveBeenCalledTimes(1);
    expect(mocks.getPollVoters).toHaveBeenCalledTimes(1);

    firstVoters.resolve(voterPage);
    await flushAsync();
    await flushAsync();
    expect(mocks.getPollVoters).toHaveBeenCalledTimes(2);
  });

  it('Root 才显示投票入口和聚合已读数，点击后按需读取成员名单并同步最新数量', async () => {
    mocks.user.id = 'root-1';
    mocks.user.role = 'root';
    const rootMessage = chatMessage({
      isOwn: true,
      author: { ...chatMessage().author, role: 'official', name: '轻笺 Root' },
      readReceiptEnabled: true,
      readCount: 4,
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [rootMessage],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    mocks.getReadReceiptReaders.mockResolvedValueOnce({
      status: 200,
      data: {
        messagePublicId: 'message-1',
        items: [
          {
            userPublicId: '11111111-1111-4111-8111-111111111111',
            communityId: 'ln_8K2M7A',
            displayName: '薄荷',
            avatar: '',
            frameId: null,
            firstSeenAt: '2026-08-27T10:01:02.000Z',
          },
        ],
        total: 5,
        page: 1,
        pageSize: 50,
        hasMore: false,
      },
    });

    const host = await mountWorkspace({
      access: {
        ...access,
        pollsEnabled: true,
        readReceiptsEnabled: true,
        canManage: true,
        memberRole: 'admin',
      },
    });
    const createPollButton = Array.from(host.querySelectorAll<HTMLButtonElement>('.community-composer__attach')).find(
      (button) => button.getAttribute('aria-label') === zhCN.communityChat.poll.createAction,
    );
    expect(createPollButton).toBeTruthy();
    const receiptButton = host.querySelector<HTMLButtonElement>('.community-message__read-receipt');
    expect(receiptButton?.textContent).toContain('已读 4');
    expect(receiptButton?.disabled).toBe(false);

    receiptButton?.click();
    await flushAsync();

    expect(mocks.getReadReceiptReaders).toHaveBeenCalledWith('message-1', { page: 1, pageSize: 50 });
    expect(host.querySelector('.community-message__read-receipt')?.textContent).toContain('已读 5');
    expect(document.body.textContent).toContain('薄荷');
    expect(document.body.textContent).toContain('@ln_8K2M7A');
  });

  it('Root 持续停留在前台时每 8 秒轻量校准已读数，不需要点击徽标', async () => {
    vi.useFakeTimers();
    mocks.user.id = 'root-1';
    mocks.user.role = 'root';
    const rootMessage = chatMessage({
      isOwn: true,
      author: { ...chatMessage().author, role: 'official', name: '轻笺 Root' },
      readReceiptEnabled: true,
      readCount: 1,
    });
    mocks.getMessages.mockResolvedValue({
      data: {
        roomSlug: 'general',
        items: [rootMessage],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: '2026-08-27T10:00:00.000Z',
      },
    });
    mocks.getReadReceiptCounts.mockResolvedValue({
      status: 200,
      data: {
        roomSlug: 'general',
        items: [{ messagePublicId: 'message-1', readCount: 2 }],
      },
    });

    const host = await mountWorkspace({
      access: { ...access, readReceiptsEnabled: true, canManage: true, memberRole: 'admin' },
    });
    expect(host.querySelector('.community-message__read-receipt')?.textContent).toContain('已读 1');
    expect(mocks.getReadReceiptCounts).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(7999);
    expect(mocks.getReadReceiptCounts).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flushAsync();

    expect(mocks.getReadReceiptCounts).toHaveBeenCalledWith('general', ['message-1']);
    expect(mocks.getReadReceiptReaders).not.toHaveBeenCalled();
    expect(host.querySelector('.community-message__read-receipt')?.textContent).toContain('已读 2');
  });

  it('投票响应丢失后原样重试复用同一 clientRequestId，避免重复创建', async () => {
    mocks.user.id = 'root-1';
    mocks.user.role = 'root';
    mocks.createClientRequestId.mockReset();
    mocks.createClientRequestId.mockReturnValueOnce('poll-request-stable-1').mockReturnValueOnce('poll-request-new-2');
    const createdPollMessage = chatMessage({
      publicId: 'poll-message-created',
      isOwn: true,
      messageKind: 'poll',
      content: '下一项优先做什么？',
      poll: {
        endsAt: '2026-08-27T10:00:00.000Z',
        closedAt: null,
        closed: false,
        closeReason: null,
        resultsVisible: true,
        selectionMode: 'single',
        maxSelections: 1,
        selectedOptionPublicIds: [],
        selectedOptionPublicId: null,
        totalVoterCount: 0,
        canVote: true,
        canClose: true,
        options: [
          { publicId: 'option-a', label: '体验', voteCount: 0 },
          { publicId: 'option-b', label: '性能', voteCount: 0 },
        ],
      },
    });
    mocks.sendMessage
      .mockRejectedValueOnce(new Error('network response lost'))
      .mockResolvedValueOnce({ status: 200, data: { message: createdPollMessage, idempotent: true } });

    const host = await mountWorkspace({
      access: { ...access, pollsEnabled: true, readReceiptsEnabled: true, canManage: true, memberRole: 'admin' },
    });
    const createPollButton = Array.from(host.querySelectorAll<HTMLButtonElement>('.community-composer__attach')).find(
      (button) => button.getAttribute('aria-label') === zhCN.communityChat.poll.createAction,
    );
    createPollButton?.click();
    await flushAsync();

    const composer = document.body.querySelector<HTMLElement>('.chat-poll-composer')!;
    const setValue = (input: HTMLInputElement | HTMLTextAreaElement | null, value: string) => {
      if (!input) throw new Error('投票测试输入框不存在');
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    setValue(composer.querySelector('textarea'), '下一项优先做什么？');
    const optionInputs = composer.querySelectorAll<HTMLInputElement>('.chat-poll-composer__options input');
    setValue(optionInputs[0] || null, '体验');
    setValue(optionInputs[1] || null, '性能');
    await flushAsync();
    const submitButton = composer.querySelectorAll<HTMLButtonElement>('footer button')[1]!;

    submitButton.click();
    await flushAsync();
    submitButton.click();
    await flushAsync();

    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);
    expect(mocks.sendMessage.mock.calls.map((call) => call[1].clientRequestId)).toEqual([
      'poll-request-stable-1',
      'poll-request-stable-1',
    ]);
    expect(mocks.sendMessage.mock.calls[0]?.[1]?.poll).toMatchObject({
      options: ['体验', '性能'],
      selectionMode: 'single',
      maxSelections: 1,
    });
    expect(mocks.createClientRequestId).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-message-public-id="poll-message-created"]')).not.toBeNull();
  });

  it('消息气泡在前台稳定可见 800ms 后批量上报一次已读，多次滚动由本地集合去重', async () => {
    vi.useFakeTimers();
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            author: { ...chatMessage().author, role: 'official', name: '轻笺 Root' },
            readReceiptEnabled: true,
            isOwn: false,
          }),
        ],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    const host = await mountWorkspace({ access: { ...access, readReceiptsEnabled: true } });
    expect(host.querySelector('.community-message__read-receipt')).toBeNull();
    const messageList = host.querySelector<HTMLElement>('.community-message-list')!;
    const article = host.querySelector<HTMLElement>('[data-message-public-id="message-1"]')!;
    const messageBubble = article.querySelector<HTMLElement>('.community-message__primary')!;
    vi.spyOn(messageList, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 400,
      left: 0,
      right: 600,
      width: 600,
      height: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(messageBubble, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 200,
      left: 0,
      right: 500,
      width: 500,
      height: 100,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });

    messageList.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(900);
    await flushAsync();
    expect(mocks.recordReadReceipts).toHaveBeenCalledWith('general', ['message-1']);

    messageList.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(900);
    await flushAsync();
    expect(mocks.recordReadReceipts).toHaveBeenCalledTimes(1);
  });

  it('滚动或切到后台会重置逐消息连续可见计时，不会把快速掠过累计成 800ms', async () => {
    vi.useFakeTimers();
    let visibilityState: DocumentVisibilityState = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilityState);
    const receiptPage = {
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            author: { ...chatMessage().author, role: 'official', name: '轻笺 Root' },
            readReceiptEnabled: true,
            isOwn: false,
          }),
        ],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    };
    mocks.getMessages.mockResolvedValue(receiptPage);
    const host = await mountWorkspace({ access: { ...access, readReceiptsEnabled: true } });
    const messageList = host.querySelector<HTMLElement>('.community-message-list')!;
    const messageBubble = host.querySelector<HTMLElement>('.community-message__primary')!;
    vi.spyOn(messageList, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 400,
      left: 0,
      right: 600,
      width: 600,
      height: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(messageBubble, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 200,
      left: 0,
      right: 500,
      width: 500,
      height: 100,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });

    messageList.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(500);
    messageList.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(500);
    expect(mocks.recordReadReceipts).not.toHaveBeenCalled();

    visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.recordReadReceipts).not.toHaveBeenCalled();

    visibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(799);
    expect(mocks.recordReadReceipts).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flushAsync();
    expect(mocks.recordReadReceipts).toHaveBeenCalledWith('general', ['message-1']);
  });

  it('页面可见但浏览器尚未聚焦时不计已读，获得焦点后才重新开始连续可见计时', async () => {
    vi.useFakeTimers();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            author: { ...chatMessage().author, role: 'official', name: '轻笺 Root' },
            readReceiptEnabled: true,
            isOwn: false,
          }),
        ],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    const host = await mountWorkspace({ access: { ...access, readReceiptsEnabled: true } });
    const messageList = host.querySelector<HTMLElement>('.community-message-list')!;
    const messageBubble = host.querySelector<HTMLElement>('.community-message__primary')!;
    vi.spyOn(messageList, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 400,
      left: 0,
      right: 600,
      width: 600,
      height: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(messageBubble, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 200,
      left: 0,
      right: 500,
      width: 500,
      height: 100,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });

    messageList.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(1600);
    expect(mocks.recordReadReceipts).not.toHaveBeenCalled();

    vi.mocked(document.hasFocus).mockReturnValue(true);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(799);
    expect(mocks.recordReadReceipts).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flushAsync();
    expect(mocks.recordReadReceipts).toHaveBeenCalledWith('general', ['message-1']);
  });

  it('已读回执弱网失败后保持静默，并在气泡仍持续可见时低频重试', async () => {
    vi.useFakeTimers();
    mocks.recordReadReceipts.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
      status: 200,
      data: { roomSlug: 'general', acceptedMessagePublicIds: ['message-1'], recorded: 1 },
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ readReceiptEnabled: true, isOwn: false })],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    const host = await mountWorkspace({ access: { ...access, readReceiptsEnabled: true } });
    const messageList = host.querySelector<HTMLElement>('.community-message-list')!;
    const messageBubble = host.querySelector<HTMLElement>('.community-message__primary')!;
    vi.spyOn(messageList, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 400,
      left: 0,
      right: 600,
      width: 600,
      height: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(messageBubble, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 200,
      left: 0,
      right: 500,
      width: 500,
      height: 100,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });

    messageList.dispatchEvent(new Event('scroll'));
    // 滚动几何检查先经过一帧 rAF，再开始 800ms 连续可见计时。
    await vi.advanceTimersByTimeAsync(900);
    await flushAsync();
    expect(mocks.recordReadReceipts).toHaveBeenCalledTimes(1);

    // 首次请求在 rAF + 800ms 边界触发；从当前时刻再推进 4 秒仍不应形成快速重试。
    await vi.advanceTimersByTimeAsync(4000);
    expect(mocks.recordReadReceipts).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await flushAsync();
    expect(mocks.recordReadReceipts).toHaveBeenCalledTimes(2);
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('自动截止跨过服务端时钟后立即刷新投票详情，不等待 30 秒安全轮询', async () => {
    vi.useFakeTimers();
    // 模拟设备时钟错误六天；截止状态仍必须完全跟随服务端时钟，不能因偏差超过 24 小时退回本地时间。
    vi.setSystemTime(new Date('2026-08-20T10:00:00.000Z'));
    const openPoll = {
      endsAt: '2026-08-26T10:00:03.000Z',
      closedAt: null,
      closed: false,
      closeReason: null,
      resultsVisible: false,
      selectionMode: 'single',
      maxSelections: 1,
      selectedOptionPublicIds: [],
      selectedOptionPublicId: null,
      canVote: true,
      canClose: false,
      options: [
        { publicId: 'option-a', label: '体验' },
        { publicId: 'option-b', label: '性能' },
      ],
    };
    const pollMessage = chatMessage({ messageKind: 'poll', content: '截止测试', poll: openPoll });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [pollMessage],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    mocks.getMessage.mockResolvedValueOnce({
      status: 200,
      data: {
        message: {
          ...pollMessage,
          poll: {
            ...openPoll,
            closed: true,
            closeReason: 'deadline',
            resultsVisible: true,
            canVote: false,
            totalVoterCount: 0,
            options: openPoll.options.map((option) => ({ ...option, voteCount: 0 })),
          },
        },
      },
    });

    const host = await mountWorkspace({ access: { ...access, pollsEnabled: true } });
    expect(mocks.getMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
    await flushAsync();

    expect(mocks.getMessage).toHaveBeenCalledWith('message-1');
    expect(host.textContent).toContain(zhCN.communityChat.poll.closed);
    expect(host.textContent).toContain('共 0 人参与');
  });

  it('自动截止详情失败后不随每秒时钟重复放大请求', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-20T10:00:00.000Z'));
    const pollMessage = chatMessage({
      messageKind: 'poll',
      content: '截止失败重试测试',
      poll: {
        endsAt: '2026-08-26T10:00:03.000Z',
        closedAt: null,
        closed: false,
        closeReason: null,
        resultsVisible: false,
        selectionMode: 'single',
        maxSelections: 1,
        selectedOptionPublicIds: [],
        selectedOptionPublicId: null,
        canVote: true,
        canClose: false,
        options: [
          { publicId: 'option-a', label: '体验' },
          { publicId: 'option-b', label: '性能' },
        ],
      },
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [pollMessage],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    mocks.getMessage.mockRejectedValue(new Error('offline'));

    await mountWorkspace({ access: { ...access, pollsEnabled: true } });
    await vi.advanceTimersByTimeAsync(7000);
    await flushAsync();

    expect(mocks.getMessage).toHaveBeenCalledTimes(1);
    expect(mocks.messageError).not.toHaveBeenCalled();
  });

  it('密集投票实时事件在详情请求进行中合并为一次尾随刷新，避免旧响应乱序覆盖', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    mocks.user.id = 'root-1';
    mocks.user.role = 'root';
    const pollMessage = chatMessage({
      messageKind: 'poll',
      content: '并发投票',
      poll: {
        endsAt: '2026-08-27T10:00:00.000Z',
        closedAt: null,
        closed: false,
        closeReason: null,
        resultsVisible: true,
        selectionMode: 'single',
        maxSelections: 1,
        selectedOptionPublicIds: [],
        selectedOptionPublicId: null,
        totalVoterCount: 0,
        canVote: true,
        canClose: true,
        options: [{ publicId: 'option-a', label: '体验', voteCount: 0 }],
      },
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [pollMessage],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    const firstDetail = deferred<any>();
    mocks.getMessage.mockReturnValueOnce(firstDetail.promise).mockResolvedValueOnce({
      status: 200,
      data: { message: pollMessage },
    });
    await mountWorkspace({
      access: { ...access, pollsEnabled: true, realtimeEnabled: true, canManage: true, memberRole: 'admin' },
    });
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    socket.message(
      'message.updated',
      { roomSlug: 'general', messagePublicId: 'message-1', reason: 'poll_vote' },
      'poll-event-0001',
    );
    socket.message(
      'message.updated',
      { roomSlug: 'general', messagePublicId: 'message-1', reason: 'poll_vote' },
      'poll-event-0002',
    );
    await flushAsync();
    expect(mocks.getMessage).toHaveBeenCalledTimes(1);

    firstDetail.resolve({ status: 200, data: { message: pollMessage } });
    await flushAsync();
    await flushAsync();
    expect(mocks.getMessage).toHaveBeenCalledTimes(2);
  });

  it('只有 Root 从标题在线人数打开诊断后才按需读取成员名单', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    mocks.user.id = 'root-user';
    mocks.user.role = 'root';
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true, memberRole: 'admin' } });
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general', onlineCount: 2 });
    await flushAsync();

    expect(host.querySelector('.community-conversation-header__online')?.textContent).toContain('在线人数 2');
    expect(socket.sent.some((raw) => JSON.parse(raw).type === 'presence.members.request')).toBe(false);
    host.querySelector<HTMLButtonElement>('.community-conversation-header__online')!.click();
    await flushAsync();
    const request = JSON.parse(socket.sent.at(-1) || '{}');
    expect(request).toMatchObject({ type: 'presence.members.request', payload: {} });
    expect(document.body.textContent).toContain('当前在线');

    socket.message(
      'presence.members',
      {
        onlineCount: 2,
        memberCount: 1,
        guestCount: 1,
        members: [
          {
            alias: '菠萝',
            role: 'root',
            avatar: '/api/community-chat/presence/members/v1.opaque-token/avatar',
            frameId: 'frame-celestial',
          },
        ],
      },
      'presence-members-workspace-0001',
      request.requestId,
    );
    await flushAsync();

    expect(document.body.textContent).toContain('菠萝');
    expect(document.body.textContent).toContain('游客 1 人');
    expect(document.body.querySelector('.chat-online-members-modal__avatar [data-src]')?.getAttribute('data-src')).toBe(
      '/api/community-chat/presence/members/v1.opaque-token/avatar',
    );
    expect(mocks.recordOperation).toHaveBeenCalledWith({
      module: '公共聊天室',
      operation: 'Root 查看当前在线成员',
    });
  });

  it('普通用户不显示在线人数，也不能读取或展示成员名单', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general', onlineCount: 2 });
    await flushAsync();

    expect(host.querySelector('.community-conversation-header__online')).toBeNull();
    expect(host.textContent).not.toContain('在线人数 2');
    expect(document.body.textContent).not.toContain('当前在线');
  });

  it('首屏读取前订阅已就绪时只查一轮消息和公告，重新订阅仍会校准', async () => {
    vi.useFakeTimers();
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const socket = WorkspaceRealtimeSocket.instances[0];
    expect(mocks.getMessages).not.toHaveBeenCalled();
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    await vi.advanceTimersByTimeAsync(150);
    expect(mocks.getMessages).toHaveBeenCalledTimes(1);
    expect(mocks.getPinnedMessage).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.community-message-skeleton')).toBeNull();
    socket.message('room.subscribed', { roomSlug: 'general' }, 'subscription-2');
    await flushAsync();
    expect(mocks.getMessages).toHaveBeenCalledTimes(2);
    expect(mocks.getPinnedMessage).toHaveBeenCalledTimes(2);
  });

  it('实际握手启动的后续布局请求完成前，不能撤下首屏骨架', async () => {
    vi.useFakeTimers();
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const firstPage = deferred<any>();
    const laterLayout = deferred<any>();
    mocks.getMessages.mockReturnValueOnce(firstPage.promise);
    mocks.getPinnedMessage.mockResolvedValueOnce({ data: { message: null } }).mockReturnValueOnce(laterLayout.promise);
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    await vi.advanceTimersByTimeAsync(120);
    expect(mocks.getMessages).toHaveBeenCalledTimes(1);
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    await flushAsync();
    firstPage.resolve({ data: { items: [chatMessage()], hasMore: true } });
    await flushAsync();
    await flushAsync();
    expect(mocks.getPinnedMessage).toHaveBeenCalledTimes(2);
    expect(host.querySelector('.community-message-skeleton')).not.toBeNull();
    laterLayout.resolve({ data: { message: chatMessage({ content: '完成后的公告' }) } });
    await flushAsync();
    await flushAsync();
    await flushAsync();
    expect(host.querySelector('.community-message-skeleton')).toBeNull();
    expect(host.querySelector('.community-pinned-message')?.textContent).toContain('完成后的公告');
  });

  it('首屏历史仍在加载时完成实时订阅，会在首屏落定后再补一次权威窗口', async () => {
    vi.useFakeTimers();
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const firstPage = deferred<any>();
    mocks.getMessages.mockReturnValueOnce(firstPage.promise).mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage(), chatMessage({ publicId: 'message-2', content: '订阅缝隙内的新消息' })],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });

    const mounting = mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    await flushAsync();
    await vi.advanceTimersByTimeAsync(120);
    expect(mocks.getMessages).toHaveBeenCalledTimes(1);
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    firstPage.resolve({
      data: {
        roomSlug: 'general',
        items: [chatMessage()],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    const host = await mounting;
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.getMessages).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('订阅缝隙内的新消息');
  });

  it('通知深链定位在首次实时补读后保持可视锚点，补入的旧消息不计为新消息', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    mocks.route.query = { message: 'message-focus' };
    const firstPage = deferred<any>();
    const latestPage = deferred<any>();
    mocks.getMessages.mockReturnValueOnce(firstPage.promise).mockReturnValueOnce(latestPage.promise);
    mocks.scrollIntoContainer.mockImplementationOnce((container: HTMLElement) => {
      container.scrollTop = 80;
    });

    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const messageList = host.querySelector<HTMLElement>('.community-message-list');
    expect(messageList).not.toBeNull();
    if (!messageList) return;
    let scrollTop = 0;
    Object.defineProperties(messageList, {
      scrollHeight: {
        configurable: true,
        get: () => (host.querySelector('[data-message-public-id="message-backfill"]') ? 800 : 600),
      },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: {
        configurable: true,
        get: () => scrollTop,
        set: (value: number) => {
          scrollTop = value;
        },
      },
    });

    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    firstPage.resolve({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({ publicId: 'message-before', content: '目标前消息', createdAt: '2026-08-09T09:58:00.000Z' }),
          chatMessage({ publicId: 'message-focus', content: '通知目标', createdAt: '2026-08-09T10:00:00.000Z' }),
          chatMessage({ publicId: 'message-known-latest', content: '已知最新', createdAt: '2026-08-09T10:01:00.000Z' }),
        ],
        hasMore: true,
        nextBefore: 'message-before',
        nextAfter: null,
        focusPublicId: 'message-focus',
        hasNewer: false,
      },
    });
    await vi.waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(2));
    await flushAsync();
    expect(scrollTop).toBe(80);

    const rect = (top: number, bottom: number): DOMRect =>
      ({
        x: 0,
        y: top,
        width: 600,
        height: bottom - top,
        top,
        right: 600,
        bottom,
        left: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    vi.spyOn(messageList, 'getBoundingClientRect').mockReturnValue(rect(100, 500));
    const messageBefore = host.querySelector<HTMLElement>('[data-message-public-id="message-before"]');
    const focusedMessage = host.querySelector<HTMLElement>('[data-message-public-id="message-focus"]');
    expect(messageBefore).not.toBeNull();
    expect(focusedMessage).not.toBeNull();
    if (!messageBefore || !focusedMessage) return;
    vi.spyOn(messageBefore, 'getBoundingClientRect').mockReturnValue(rect(0, 50));
    vi.spyOn(focusedMessage, 'getBoundingClientRect').mockImplementation(() =>
      host.querySelector('[data-message-public-id="message-backfill"]') ? rect(320, 380) : rect(120, 180),
    );

    latestPage.resolve({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            publicId: 'message-backfill',
            content: '最新页补入的旧消息',
            createdAt: '2026-08-09T09:57:00.000Z',
          }),
          chatMessage({ publicId: 'message-before', content: '目标前消息', createdAt: '2026-08-09T09:58:00.000Z' }),
          chatMessage({ publicId: 'message-focus', content: '通知目标', createdAt: '2026-08-09T10:00:00.000Z' }),
          chatMessage({ publicId: 'message-known-latest', content: '已知最新', createdAt: '2026-08-09T10:01:00.000Z' }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    await flushAsync();
    await flushAsync();

    expect(scrollTop).toBe(280);
    expect(host.querySelector('[data-message-public-id="message-focus"]')?.classList.contains('is-focused')).toBe(true);
    expect(host.textContent).toContain('最新页补入的旧消息');
    expect(host.querySelector('.community-message-list__new')).toBeNull();
  });

  it('相同标记仍在请求时，滚动触发的已读同步不重复写入', async () => {
    vi.useFakeTimers();
    const pending = deferred<any>();
    mocks.markRead.mockReturnValue(pending.promise);
    const host = await mountWorkspace();
    expect(mocks.markRead).toHaveBeenCalledTimes(1);
    host.querySelector('.community-message-list')!.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(200);
    expect(mocks.markRead).toHaveBeenCalledTimes(1);
    pending.resolve({ status: 200, data: { unreadCount: 0 } });
    await flushAsync();
  });

  it('慢已读响应不阻塞连续新消息刷新，最新标记不会被旧标记吞掉', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const pending = deferred<any>();
    mocks.markRead.mockReturnValue(pending.promise);
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    await flushAsync();
    await flushAsync();
    for (const id of ['message-2', 'message-3']) {
      mocks.getMessages.mockResolvedValueOnce({
        data: {
          roomSlug: 'general',
          items: [chatMessage(), chatMessage({ publicId: id, content: id })],
          hasMore: false,
          nextBefore: null,
        },
      });
      socket.message('message.created', { roomSlug: 'general', messagePublicId: id }, `event-${id}`);
      await flushAsync();
      await flushAsync();
      expect(host.querySelector(`[data-message-public-id="${id}"]`)).not.toBeNull();
    }
    expect(mocks.markRead.mock.calls.map(([, marker]) => marker)).toEqual(['message-1', 'message-2', 'message-3']);
    pending.resolve({ status: 200, data: { unreadCount: 0 } });
    await flushAsync();
  });

  it('进入真实频道后读取消息并推进已读，用户文本始终按纯文本渲染', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ content: '<img src=x onerror=alert(1)>纯文本' })],
        hasMore: false,
        nextBefore: null,
      },
    });

    const host = await mountWorkspace();

    expect(mocks.getMessages).toHaveBeenCalledWith('general', { limit: 30 });
    expect(mocks.markRead).toHaveBeenCalledWith(
      'general',
      'message-1',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(host.querySelector('.community-workspace__rooms')).toBeNull();
    expect(host.textContent).toContain('<img src=x onerror=alert(1)>纯文本');
    expect(host.querySelector('.community-message__content img')).toBeNull();
    expect(host.querySelector('.avatar-frame--mint')).not.toBeNull();
    expect(host.querySelector<HTMLElement>('.avatar-frame--mint .svg-icon-stub')?.dataset.src).toBe(
      'data:image/webp;base64,member-avatar',
    );
    expect(host.textContent).toContain('Lv.3 秀才');
  });

  it('最后一条消息已撤回时使用前一条有效消息推进已读，避免底栏角标残留', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({ publicId: 'message-active' }),
          chatMessage({
            publicId: 'message-recalled',
            status: 'recalled',
            content: '',
            recalledAt: '2026-08-14T10:00:00.000Z',
          }),
        ],
        hasMore: false,
        nextBefore: null,
      },
    });

    await mountWorkspace();

    expect(mocks.markRead).toHaveBeenCalledWith(
      'general',
      'message-active',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(mocks.markRead.mock.calls.some(([, marker]) => marker === 'message-recalled')).toBe(false);
  });

  it('当前窗口只有撤回消息时让服务端选择最后一条有效消息作为已读位置', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            publicId: 'message-recalled',
            status: 'recalled',
            content: '',
            recalledAt: '2026-08-14T10:00:00.000Z',
          }),
        ],
        hasMore: false,
        nextBefore: null,
      },
    });

    await mountWorkspace();

    expect(mocks.markRead).toHaveBeenCalledWith(
      'general',
      null,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('本人消息随共享成长状态即时更新头像框，其他用户继续使用消息快照', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({ publicId: 'message-own', isOwn: true }),
          chatMessage({
            publicId: 'message-other',
            author: { ...chatMessage().author, name: '远山', frameId: 'frame_mint' },
          }),
        ],
        hasMore: false,
        nextBefore: null,
      },
    });
    const host = await mountWorkspace();
    const ownMessage = host.querySelector('[data-message-public-id="message-own"]');
    const otherMessage = host.querySelector('[data-message-public-id="message-other"]');

    expect(ownMessage?.querySelector('.avatar-frame--mint')).not.toBeNull();
    expect(otherMessage?.querySelector('.avatar-frame--mint')).not.toBeNull();

    sharedGrowth.value = {};
    await flushAsync();
    expect(ownMessage?.querySelector('.avatar-frame--mint')).not.toBeNull();

    sharedGrowth.value = { equippedFrame: 'frame_celestial' };
    await flushAsync();

    expect(ownMessage?.querySelector('.avatar-frame--celestial')).not.toBeNull();
    expect(ownMessage?.querySelector('.avatar-frame--mint')).toBeNull();
    expect(otherMessage?.querySelector('.avatar-frame--mint')).not.toBeNull();

    sharedGrowth.value = { equippedFrame: 'frame_member_sail' };
    await flushAsync();
    expect(ownMessage?.classList.contains('has-sail-frame')).toBe(true);
    expect(otherMessage?.classList.contains('has-sail-frame')).toBe(false);
    expect(ownMessage?.querySelector('.avatar-frame--member-sail .avatar-frame__art')).not.toBeNull();

    sharedGrowth.value = { equippedFrame: null };
    await flushAsync();

    expect(ownMessage?.classList.contains('has-sail-frame')).toBe(false);
    expect(ownMessage?.querySelector('[class*="avatar-frame--"]')).toBeNull();
    expect(otherMessage?.querySelector('.avatar-frame--mint')).not.toBeNull();
  });

  it('点击头像读取公开名片，展示等级与成就但不传内部账号 ID', async () => {
    const host = await mountWorkspace();

    host.querySelector<HTMLButtonElement>('.community-message__avatar')?.click();
    await flushAsync();

    expect(mocks.getAuthorProfile).toHaveBeenCalledWith('message-1');
    expect(document.body.textContent).toContain('用户名片');
    expect(document.body.textContent).toContain('Lv.3 秀才');
    expect(document.body.textContent).toContain('七日不辍');
    expect(document.body.textContent).not.toContain('user-2');
  });

  it('新用户没有上传头像时展示稳定的聊天室默认头像', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ author: { ...chatMessage().author, avatar: '', frameId: null } })],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    const host = await mountWorkspace();

    expect(host.querySelector('.community-message__avatar-image')?.getAttribute('data-src')).toBe(
      icon.communityChat.defaultAvatar,
    );
  });

  it('快速切换两个头像时以最后点击的用户名片为准', async () => {
    const firstProfile = deferred<any>();
    const secondProfile = deferred<any>();
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage(),
          chatMessage({
            publicId: 'message-2',
            content: '第二条消息',
            author: {
              name: '菠萝',
              role: 'member',
              avatar: 'data:image/webp;base64,pineapple-avatar',
              frameId: null,
              level: 8,
              levelName: '贡士',
              title: null,
            },
          }),
        ],
        hasMore: false,
        nextBefore: null,
      },
    });
    mocks.getAuthorProfile.mockImplementation((messagePublicId: string) =>
      messagePublicId === 'message-1' ? firstProfile.promise : secondProfile.promise,
    );

    const host = await mountWorkspace();
    const avatarButtons = host.querySelectorAll<HTMLButtonElement>('.community-message__avatar');
    avatarButtons[0].click();
    await flushAsync();
    avatarButtons[1].click();
    await flushAsync();

    expect(mocks.getAuthorProfile).toHaveBeenNthCalledWith(1, 'message-1');
    expect(mocks.getAuthorProfile).toHaveBeenNthCalledWith(2, 'message-2');

    secondProfile.resolve({
      data: {
        name: '菠萝',
        role: 'member',
        avatar: 'data:image/webp;base64,pineapple-avatar',
        frameId: null,
        level: 8,
        levelName: '贡士',
        title: null,
        achievements: [],
        achievementCount: 0,
      },
    });
    await flushAsync();
    expect(document.body.textContent).toContain('菠萝');
    expect(document.body.textContent).toContain('Lv.8 贡士');

    firstProfile.resolve({
      data: {
        name: '薄荷',
        role: 'member',
        avatar: 'data:image/webp;base64,member-avatar',
        frameId: 'frame_mint',
        level: 3,
        levelName: '秀才',
        title: null,
        achievements: [],
        achievementCount: 0,
      },
    });
    await flushAsync();
    expect(document.body.textContent).toContain('菠萝');
    expect(document.body.textContent).toContain('Lv.8 贡士');
  });

  it('从通知深链进入时定位并高亮原消息，可一键回到最新消息', async () => {
    mocks.route.query = { message: 'message-1', from: 'note' };
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ publicId: 'message-before', content: '较早消息' }), chatMessage()],
        hasMore: true,
        nextBefore: 'message-before',
        nextAfter: 'message-1',
        focusPublicId: 'message-1',
        hasNewer: true,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: '2026-08-09T10:00:00.000Z',
      },
    });

    const host = await mountWorkspace();
    await vi.waitFor(() => expect(host.querySelector('.community-message-stream')?.getAttribute('aria-busy')).toBe('false'));

    expect(mocks.getMessages).toHaveBeenNthCalledWith(1, 'general', { focus: 'message-1', limit: 30 });
    expect(host.querySelector('[data-message-public-id="message-1"]')?.classList.contains('is-focused')).toBe(true);
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    await flushAsync();
    expect(host.querySelector('.community-message.is-focused')).toBeNull();
    expect(mocks.scrollIntoContainer).toHaveBeenCalledTimes(1);
    const latestButton = host.querySelector<HTMLButtonElement>('.community-message-list__new');
    expect(latestButton?.textContent).toContain('回到最新消息');

    latestButton?.click();
    await flushAsync();
    await flushAsync();

    expect(mocks.routerReplace).toHaveBeenCalledWith({ query: { from: 'note' } });
    expect(mocks.getMessages).toHaveBeenNthCalledWith(2, 'general', { limit: 30 });
    expect(host.querySelector('.community-message-list__new')).toBeNull();
  });

  it('图文消息定位使用带稳定留白的消息行背景，不显示定位条或给子内容套框', async () => {
    mocks.route.query = { message: 'message-1' };
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            content: '正文与图片属于同一条消息',
            images: [
              {
                publicId: 'image-focus-1',
                url: '/api/community-chat/images/image-focus-1',
                contentType: 'image/png',
                fileSize: 12,
                width: 640,
                height: 480,
              },
            ],
          }),
        ],
        hasMore: false,
        nextBefore: null,
        nextAfter: 'message-1',
        focusPublicId: 'message-1',
        hasNewer: true,
      },
    });

    const host = await mountWorkspace();
    const focusedMessage = host.querySelector<HTMLElement>('[data-message-public-id="message-1"]');
    const payload = focusedMessage?.querySelector<HTMLElement>('.community-message__payload');

    expect(focusedMessage?.classList.contains('is-focused')).toBe(true);
    expect(payload?.closest('.community-message')).toBe(focusedMessage);
    expect(payload?.querySelector('.community-message__content')).not.toBeNull();
    expect(payload?.querySelector('.community-message__images')).not.toBeNull();
    expect(workspaceSource).toMatch(
      /\.community-message\.is-focused\s*\{[^}]*background-color:\s*var\(--mobile-selected-bg,\s*var\(--workspace-panel-bg-color\)\);/u,
    );
    expect(workspaceSource).toMatch(
      /\.community-message\s*\{[^}]*box-sizing:\s*border-box;[^}]*margin-bottom:\s*2px;[^}]*padding-block:\s*8px;/u,
    );
    expect(workspaceSource).toMatch(
      /@media \(max-width:\s*767px\)\s*\{[\s\S]*?\.community-message\s*\{[^}]*margin-bottom:\s*2px;[^}]*padding:\s*6px;/u,
    );
    expect(workspaceSource).not.toMatch(/\.community-message\.is-focused\s*\{[^}]*padding:/u);
    expect(workspaceSource).not.toMatch(/\.community-message(?:\.is-focused)?::(?:before|after)/u);
    expect(workspaceSource).not.toMatch(
      /\.community-message\.is-focused \.community-message__(?:content|images|recalled|recall-line)\s*\{[^}]*outline:/u,
    );
    expect(workspaceSource).not.toMatch(/\.community-message\.is-focused :deep\(\.chat-poll-card\)\s*\{[^}]*outline:/u);
  });

  it('定位历史消息后向下滚动会连续加载更新消息，不必整页跳回最新消息', async () => {
    mocks.route.query = { message: 'message-focus' };
    mocks.getMessages
      .mockResolvedValueOnce({
        data: {
          roomSlug: 'general',
          items: [
            chatMessage({ publicId: 'message-before', content: '较早消息' }),
            chatMessage({ publicId: 'message-focus', content: '来源消息' }),
            chatMessage({ publicId: 'message-after-1', content: '后续消息一' }),
          ],
          hasMore: true,
          nextBefore: 'message-before',
          nextAfter: 'message-after-1',
          focusPublicId: 'message-focus',
          hasNewer: true,
          realtimeEnabled: false,
          pollingAfterMs: 8000,
          serverTime: '2026-08-09T10:00:00.000Z',
        },
      })
      .mockResolvedValueOnce({
        data: {
          roomSlug: 'general',
          items: [chatMessage({ publicId: 'message-after-2', content: '后续消息二' })],
          hasMore: false,
          nextBefore: null,
          nextAfter: null,
          focusPublicId: null,
          hasNewer: false,
          realtimeEnabled: false,
          pollingAfterMs: 8000,
          serverTime: '2026-08-09T10:01:00.000Z',
        },
      });

    const host = await mountWorkspace();
    // 历史消息定位会保持两帧“程序化导航中”，显式等待该边界，避免全仓并发测试时
    // 固定 30ms 定时器先于 requestAnimationFrame 执行而误判为用户滚动。
    await flushAnimationFrame();
    await flushAnimationFrame();
    await flushAnimationFrame();
    expect(mocks.markRead).not.toHaveBeenCalled();
    const messageList = host.querySelector<HTMLElement>('.community-message-list');
    expect(messageList).not.toBeNull();
    if (!messageList) return;
    Object.defineProperties(messageList, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 500 },
    });

    messageList.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    await flushAsync();

    expect(mocks.getMessages).toHaveBeenNthCalledWith(2, 'general', {
      after: 'message-after-1',
      limit: 30,
    }, { activity: 'incremental' });
    expect(host.querySelector('[data-message-public-id="message-after-2"]')?.textContent).toContain('后续消息二');
    expect(host.querySelector('.community-message-list__new')).toBeNull();
  });

  it('来源消息已删除或被屏蔽时自动回退最新消息，不把整页变成错误态', async () => {
    mocks.route.query = { message: 'message-missing' };
    mocks.getMessages.mockRejectedValueOnce(new Error('not visible'));

    const host = await mountWorkspace();

    expect(mocks.getMessages).toHaveBeenNthCalledWith(1, 'general', { focus: 'message-missing', limit: 30 });
    expect(mocks.getMessages).toHaveBeenNthCalledWith(2, 'general', { limit: 30 });
    expect(mocks.routerReplace).toHaveBeenCalledWith({ query: {} });
    expect(mocks.messageWarning).toHaveBeenCalledWith(zhCN.communityChat.sourceMessageUnavailable);
    expect(host.textContent).toContain('欢迎来到社区');
    expect(host.textContent).not.toContain(zhCN.communityChat.messagesLoadFailed);
  });

  it('恢复历史位置和切回前台都不推进已读，只有稳定滚到最新页底部才确认', async () => {
    vi.useFakeTimers();
    const session = getCommunityChatDraftSession('user-1:user', 'general');
    session.readingAnchor = { publicId: 'message-1', offsetTop: 0, scrollTop: 120, scrollHeight: 1000 };
    mocks.getMessages.mockResolvedValue({
      data: { items: [chatMessage(), chatMessage({ publicId: 'message-2' })], focusPublicId: 'message-1', hasNewer: false },
    });
    const host = await mountWorkspace();
    const list = host.querySelector<HTMLElement>('.community-message-list')!;
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 120 },
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(250);
    expect(mocks.markRead).not.toHaveBeenCalled();

    const scrollTo = async (top: number, delay = 250) => {
      list.scrollTop = top;
      list.dispatchEvent(new Event('scroll'));
      await vi.advanceTimersByTimeAsync(delay);
    };
    await scrollTo(595);
    expect(mocks.markRead).not.toHaveBeenCalled();
    await scrollTo(600, 40);
    await scrollTo(550);
    expect(mocks.markRead).not.toHaveBeenCalled();
    await scrollTo(596);
    expect(mocks.markRead).toHaveBeenCalledTimes(1);
    expect(mocks.markRead).toHaveBeenCalledWith('general', 'message-2', expect.anything());
  });

  it('历史窗口按当前会话的未读数提示，收到推送和撤回后与目录同步', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const directory = (unreadCount: number) => ({
      access, messagingEnabled: true,
      items: [{ ...rooms[0], unreadCount }, { ...rooms[0], slug: 'other', unreadCount: 20 }],
    });
    useCommunityChatUnread().syncDirectory(directory(45));
    getCommunityChatDraftSession('user-1:user', 'general').readingAnchor =
      { publicId: 'message-1', offsetTop: -12, scrollTop: 120, scrollHeight: 1000 };
    mocks.getMessages.mockResolvedValueOnce({
      data: { items: [chatMessage()], focusPublicId: 'message-1', hasNewer: true },
    });
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const button = () => host.querySelector('.community-message-list__new');
    expect(button()?.textContent).toContain('45 条新消息');
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    await flushAsync();
    mocks.getRooms.mockResolvedValueOnce({ data: directory(105) });
    socket.message('message.created', { roomSlug: 'general', messagePublicId: 'new' }, 'new-event');
    await flushAsync();
    await flushAsync();
    expect(button()?.textContent).toContain('99+ 条新消息');
    expect(button()?.getAttribute('aria-label')).toBe('105 条新消息');
    mocks.getRooms.mockResolvedValueOnce({ data: directory(0) });
    socket.message('message.updated', { roomSlug: 'general', messagePublicId: 'new', reason: 'recall' }, 'recall-event');
    await flushAsync();
    await flushAsync();
    expect(button()?.textContent).toContain('回到最新消息');
    expect(mocks.markRead).not.toHaveBeenCalled();
  });

  it('从通知定位到最后一条、已经停在底部时不显示新消息提示，稳定可见 800ms 后确认已读', async () => {
    vi.useFakeTimers();
    let visibilityState: DocumentVisibilityState = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilityState);
    mocks.route.query = { message: 'message-2' };
    useCommunityChatUnread().syncDirectory({ access, messagingEnabled: true, items: [{ ...rooms[0], unreadCount: 1 }] });
    mocks.markRead.mockResolvedValue({ status: 200, data: { unreadCount: 0 } });
    mocks.getMessages.mockResolvedValue({
      data: { items: [chatMessage(), chatMessage({ publicId: 'message-2' })], focusPublicId: 'message-2', hasNewer: false },
    });
    const host = await mountWorkspace();
    await vi.advanceTimersByTimeAsync(700);
    expect(host.querySelector('.community-message-list__new')).toBeNull();
    expect(mocks.markRead).not.toHaveBeenCalled();

    visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.markRead).not.toHaveBeenCalled();

    visibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(799);
    expect(mocks.markRead).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.markRead).toHaveBeenCalledTimes(1);
    expect(mocks.markRead).toHaveBeenCalledWith('general', 'message-2', expect.anything());
    expect(useCommunityChatUnread().totalUnread.value).toBe(0);
  });

  it.each(['重连补拉', '实时推送'])('定位窗口已接到最新时，%s的新消息接在末尾，滚到底即清除提示', async (source) => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const directory = (unreadCount: number) => ({
      access, messagingEnabled: true, items: [{ ...rooms[0], unreadCount }],
    });
    useCommunityChatUnread().syncDirectory(directory(0));
    mocks.route.query = { message: 'message-1' };
    mocks.getMessages.mockResolvedValueOnce({
      data: { items: [chatMessage()], focusPublicId: 'message-1', hasMore: true, hasNewer: false },
    });
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const list = host.querySelector<HTMLElement>('.community-message-list')!;
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, get: () => host.querySelector('[data-message-public-id="message-2"]') ? 1200 : 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 600 },
    });
    await vi.waitFor(() => expect(host.querySelector('.community-message-skeleton')).toBeNull());
    await flushAnimationFrame();
    await flushAnimationFrame();
    await flushAnimationFrame();

    mocks.getRooms.mockResolvedValue({ data: directory(1) });
    mocks.getMessages.mockResolvedValue({
      data: { items: [chatMessage(), chatMessage({ publicId: 'message-2' })], hasMore: true },
    });
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    if (source === '实时推送') socket.message('message.created', { roomSlug: 'general', messagePublicId: 'message-2' });
    await vi.waitFor(() => expect(host.querySelector('[data-message-public-id="message-2"]')).not.toBeNull());
    await useCommunityChatUnread().refresh();
    await flushAsync();
    expect(list.scrollTop).toBe(600);
    expect(host.querySelector('.community-message-list__new')?.textContent).toContain('1 条新消息');

    const requests = mocks.getMessages.mock.calls.length;
    list.scrollTop = 800;
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    expect(host.querySelector('.community-message-list__new')).toBeNull();
    expect(mocks.routerReplace).toHaveBeenCalledWith({ query: {} });
    expect(mocks.getMessages).toHaveBeenCalledTimes(requests);
  });

  it('定位窗口与最新页隔着未加载的消息时不拼接，向下滚动从断点继续加载', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    mocks.route.query = { message: 'message-1' };
    mocks.getMessages.mockResolvedValueOnce({
      data: { items: [chatMessage()], focusPublicId: 'message-1', hasMore: true, hasNewer: false },
    });
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    await vi.waitFor(() => expect(host.querySelector('.community-message-skeleton')).toBeNull());
    await flushAnimationFrame();
    await flushAnimationFrame();
    await flushAnimationFrame();
    mocks.getMessages.mockResolvedValueOnce({
      data: { items: [chatMessage({ publicId: 'message-99', createdAt: '2026-08-09T12:00:00.000Z' })], hasMore: true },
    });
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    await vi.waitFor(() => expect(host.querySelector('.community-message-list__new')?.textContent).toContain('回到最新消息'));
    expect(host.querySelector('[data-message-public-id="message-99"]')).toBeNull();

    const list = host.querySelector<HTMLElement>('.community-message-list')!;
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 500 },
    });
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    expect(mocks.getMessages).toHaveBeenLastCalledWith('general', { after: 'message-1', limit: 30 }, { activity: 'incremental' });
  });

  it('浏览历史时新消息不抢滚动，点击提示后到底部并推进已读', async () => {
    vi.useFakeTimers();
    const host = await mountWorkspace();
    const messageList = host.querySelector<HTMLElement>('.community-message-list');
    expect(messageList).not.toBeNull();
    if (!messageList) return;
    Object.defineProperties(messageList, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 120 },
    });
    messageList.dispatchEvent(new WheelEvent('wheel'));
    messageList.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(16);
    await flushAsync();
    mocks.markRead.mockClear();
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage(), chatMessage({ publicId: 'message-2', content: '新消息' })],
        hasMore: false,
        nextBefore: null,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: '2026-08-09T10:01:00.000Z',
      },
    });

    await vi.advanceTimersByTimeAsync(8000);
    await useCommunityChatUnread().refresh();
    await flushAsync();

    expect(mocks.getMessages).toHaveBeenLastCalledWith('general', { limit: 30 }, { activity: 'background' });
    expect(messageList.scrollTop).toBe(120);
    const newMessagesButton = host.querySelector<HTMLButtonElement>('.community-message-list__new');
    expect(newMessagesButton?.textContent).toContain('1 条新消息');
    expect(newMessagesButton?.classList.contains('community-message-list__new--unread')).toBe(true);
    messageList.scrollTop = 550;
    messageList.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(250);
    expect(host.querySelector('.community-message-list__new')?.textContent).toContain('1 条新消息');
    expect(mocks.markRead).not.toHaveBeenCalled();

    newMessagesButton?.click();
    await flushAsync();

    expect(messageList.scrollTop).toBe(1000);
    expect(host.querySelector('.community-message-list__new')).toBeNull();
    expect(mocks.markRead).toHaveBeenCalledWith(
      'general',
      'message-2',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('仅切换模块导致组件重建时恢复文字、回复、提及和待发送图片', async () => {
    const mentionedUserPublicId = '22222222-2222-4222-8222-222222222222';
    const firstHost = await mountWorkspace();
    const firstTextarea = firstHost.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    expect(firstTextarea).not.toBeNull();
    if (!firstTextarea) return;

    firstHost
      .querySelector<HTMLButtonElement>(
        `.community-message__actions button[aria-label="${zhCN.communityChat.replyAction}"]`,
      )
      ?.click();
    const session = getCommunityChatDraftSession('user-1:user', 'general');
    session.mentionTargets = [
      {
        key: `user:${mentionedUserPublicId}`,
        name: '薄荷糖',
        communityId: 'ln_M2D9KF',
        userPublicId: mentionedUserPublicId,
      },
    ];
    await flushAsync();

    firstTextarea.value = '切到资料模块后还要继续输入';
    firstTextarea.dispatchEvent(new Event('input', { bubbles: true }));
    const file = new File(['draft-image'], 'draft.png', { type: 'image/png' });
    const fileInput = document.body.querySelector<HTMLInputElement>('.b-upload-native-input');
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput?.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    expect(firstHost.querySelector('.community-composer__reply')?.textContent).toContain('薄荷');
    expect(firstHost.querySelector('.community-composer__mentions')?.textContent).toContain('@薄荷糖');
    expect(firstHost.querySelector('.community-composer__image img')).not.toBeNull();

    cleanup?.();
    cleanup = undefined;
    const secondHost = await mountWorkspace();
    const secondTextarea = secondHost.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    expect(secondTextarea?.value).toBe('切到资料模块后还要继续输入');
    expect(secondHost.querySelector('.community-composer__reply')?.textContent).toContain('薄荷');
    expect(secondHost.querySelector('.community-composer__mentions')?.textContent).toContain('@薄荷糖');
    expect(secondHost.querySelector<HTMLImageElement>('.community-composer__image img')?.src).toContain(
      '/api/community-chat/images/image-1',
    );
    expect(mocks.discardImage).not.toHaveBeenCalled();
  });

  it('图片仍在上传时切换模块，上传结果继续回填原聊天室草稿', async () => {
    const uploadRequest = deferred<any>();
    mocks.uploadImage.mockReturnValueOnce(uploadRequest.promise);
    const firstHost = await mountWorkspace();
    const file = new File(['slow-image'], 'slow.png', { type: 'image/png' });
    const fileInput = document.body.querySelector<HTMLInputElement>('.b-upload-native-input');
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput?.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();
    expect(firstHost.textContent).toContain('正在上传 0%');

    cleanup?.();
    cleanup = undefined;
    uploadRequest.resolve({
      status: 200,
      data: {
        publicId: 'image-slow-1',
        url: '/api/community-chat/images/image-slow-1',
        contentType: 'image/png',
        fileSize: 18,
        width: 720,
        height: 1280,
      },
    });
    await flushAsync();

    const secondHost = await mountWorkspace();
    expect(secondHost.querySelector<HTMLImageElement>('.community-composer__image img')?.src).toContain(
      '/api/community-chat/images/image-slow-1',
    );
    expect(mocks.discardImage).not.toHaveBeenCalled();
  });

  it('PC 上滑一小段显示回到底部，移动端需要更大的离底距离', async () => {
    const desktopHost = await mountWorkspace();
    const desktopList = desktopHost.querySelector<HTMLElement>('.community-message-list');
    expect(desktopList).not.toBeNull();
    if (!desktopList) return;
    Object.defineProperties(desktopList, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 450 },
    });
    desktopList.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    const desktopButton = desktopHost.querySelector<HTMLButtonElement>('.community-message-list__new');
    expect(desktopButton?.textContent).toContain('回到底部');
    expect(desktopButton?.classList.contains('community-message-list__new--unread')).toBe(false);
    desktopButton?.click();
    await flushAsync();
    expect(desktopList.scrollTop).toBe(1000);

    cleanup?.();
    cleanup = undefined;
    mocks.bookmark.isMobile = true;
    const mobileHost = await mountWorkspace();
    const mobileList = mobileHost.querySelector<HTMLElement>('.community-message-list');
    expect(mobileList).not.toBeNull();
    if (!mobileList) return;
    Object.defineProperties(mobileList, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 360 },
    });
    mobileList.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    expect(mobileHost.querySelector('.community-message-list__new')).toBeNull();
    mobileList.scrollTop = 260;
    mobileList.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    expect(mobileHost.querySelector('.community-message-list__new')?.textContent).toContain('回到底部');
  });

  it('定位窗口已包含最新消息时，回到底部会退出定位并直接贴底', async () => {
    mocks.route.query = { message: 'message-1', filter: 'keep' };
    mocks.getMessages.mockResolvedValue({
      status: 200,
      data: {
        items: [chatMessage(), chatMessage({ publicId: 'message-2' })],
        hasMore: false,
        hasNewer: false,
        focusPublicId: 'message-1',
      },
    });
    const host = await mountWorkspace();
    await vi.waitFor(() => expect(host.querySelector('.community-message-skeleton')).toBeNull());
    const list = host.querySelector<HTMLElement>('.community-message-list')!;
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 200 },
    });
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    const button = host.querySelector<HTMLButtonElement>('.community-message-list__new');
    expect(button?.textContent).toContain('回到底部');
    const requests = mocks.getMessages.mock.calls.length;

    button!.click();
    await flushAsync();

    expect(list.scrollTop).toBe(1000);
    expect(mocks.routerReplace).toHaveBeenCalledWith({ query: { filter: 'keep' } });
    expect(mocks.getMessages).toHaveBeenCalledTimes(requests);
  });

  it('恢复阅读位置后手动滚到最新一条，下一次实时推送自动贴底', async () => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const session = getCommunityChatDraftSession('user-1:user', 'general');
    session.readingAnchor = { publicId: 'message-1', offsetTop: 0, scrollTop: 100, scrollHeight: 1000 };
    mocks.getMessages.mockResolvedValueOnce({
      data: { items: [chatMessage()], focusPublicId: 'message-1', hasNewer: false },
    });
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    await flushAsync();
    await flushAsync();
    const list = host.querySelector<HTMLElement>('.community-message-list')!;
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, get: () => host.querySelector('[data-message-public-id="message-2"]') ? 1200 : 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 550 },
    });
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    expect(session.readingAnchor).not.toBeNull();
    expect(list.scrollTop).toBe(550);

    list.dispatchEvent(new WheelEvent('wheel'));
    list.scrollTop = 600;
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    expect(session.readingAnchor).toBeNull();
    mocks.getMessages.mockResolvedValueOnce({
      data: { items: [chatMessage(), chatMessage({ publicId: 'message-2' })] },
    });
    socket.message('message.created', { roomSlug: 'general', messagePublicId: 'message-2' });
    await flushAsync();
    await flushAsync();
    expect(list.scrollTop).toBe(1200);
    expect(host.querySelector('.community-message-list__new')).toBeNull();
  });

  it('PC 添加提及导致输入区增高时跟随最新，失焦再聚焦本身不产生第二次滚动', async () => {
    let resizeCallback: ResizeObserverCallback | null = null;
    class ComposerResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ComposerResizeObserver);
    const host = await mountWorkspace();
    const list = host.querySelector<HTMLElement>('.community-message-list');
    const textarea = host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    expect(list).not.toBeNull();
    expect(textarea).not.toBeNull();
    if (!list || !textarea || !resizeCallback) return;

    let clientHeight = 400;
    let scrollTop = 600;
    const scrollWrites: number[] = [];
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, get: () => clientHeight },
      scrollTop: {
        configurable: true,
        get: () => scrollTop,
        set: (value: number) => {
          scrollTop = value;
          scrollWrites.push(value);
        },
      },
    });
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    scrollWrites.length = 0;

    const session = getCommunityChatDraftSession('user-1:user', 'general');
    session.mentionTargets = [
      {
        key: 'user:mention-user-1',
        name: '小树',
        communityId: 'ln_TREE01',
        userPublicId: 'mention-user-1',
      },
    ];
    await flushAsync();
    expect(host.querySelector('.community-composer__mentions')?.textContent).toContain('@小树');
    clientHeight = 330;
    resizeCallback([], {} as ResizeObserver);
    await flushAnimationFrame();
    expect(scrollTop).toBe(1000);
    expect(scrollWrites).toEqual([1000]);

    textarea.focus();
    textarea.blur();
    textarea.focus();
    await flushAsync();
    expect(scrollWrites).toEqual([1000]);

    list.dispatchEvent(new WheelEvent('wheel'));
    scrollTop = 260;
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    clientHeight = 400;
    resizeCallback([], {} as ResizeObserver);
    await flushAnimationFrame();
    expect(scrollTop).toBe(260);

    textarea.blur();
    textarea.focus();
    await flushAsync();
    expect(scrollTop).toBe(260);
  });

  it('移动端键盘改变消息区高度时只为正在浏览最新消息的用户保持底部锚定', async () => {
    let resizeCallback: ResizeObserverCallback | null = null;
    class KeyboardResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', KeyboardResizeObserver);
    mocks.bookmark.isMobile = true;
    const host = await mountWorkspace();
    const list = host.querySelector<HTMLElement>('.community-message-list');
    const textarea = host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    expect(list).not.toBeNull();
    expect(textarea).not.toBeNull();
    if (!list || !textarea || !resizeCallback) return;

    Object.defineProperties(list, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 600 },
    });
    textarea.focus();
    await flushAsync();
    list.scrollTop = 540;
    resizeCallback([], {} as ResizeObserver);
    await flushAnimationFrame();
    expect(list.scrollTop).toBe(1000);

    list.dispatchEvent(new Event('touchmove'));
    list.scrollTop = 500;
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    resizeCallback([], {} as ResizeObserver);
    await flushAnimationFrame();
    expect(list.scrollTop).toBe(500);

    textarea.blur();
    await flushAsync();
    list.scrollTop = 240;
    textarea.focus();
    await flushAsync();
    resizeCallback([], {} as ResizeObserver);
    await flushAnimationFrame();
    expect(list.scrollTop).toBe(240);
  });

  it('首屏只取最新 30 条，上滑接近顶部时用游标自动加载更早消息', async () => {
    const pendingOlder = deferred<any>();
    mocks.getMessages
      .mockResolvedValueOnce({
        data: {
          roomSlug: 'general',
          items: [chatMessage({ publicId: 'message-2', content: '最新消息' })],
          hasMore: true,
          nextBefore: 'message-2',
          focusPublicId: null,
          hasNewer: false,
        },
      })
      .mockReturnValueOnce(pendingOlder.promise);
    const host = await mountWorkspace();
    expect(host.querySelector('.community-message-list__older button')).toBeNull();
    const messageList = host.querySelector<HTMLElement>('.community-message-list');
    expect(messageList).not.toBeNull();
    if (!messageList) return;
    Object.defineProperty(messageList, 'scrollTop', { configurable: true, writable: true, value: 320 });

    messageList.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    messageList.scrollTop = 120;

    messageList.dispatchEvent(new Event('scroll'));
    await vi.waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(2));
    await flushAsync();
    expect(host.querySelector('.community-message-list__older [role="status"]')?.textContent).toContain('加载中');
    expect(host.querySelector('.community-message-list__older button')).toBeNull();
    pendingOlder.resolve({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ publicId: 'message-1', content: '更早消息' })],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    await flushAsync();
    expect(host.querySelector('.community-message-list__older')).toBeNull();

    expect(mocks.getMessages).toHaveBeenNthCalledWith(1, 'general', { limit: 30 });
    expect(mocks.getMessages).toHaveBeenNthCalledWith(2, 'general', { before: 'message-2', limit: 30 }, { activity: 'incremental' });
    expect(host.textContent).toContain('更早消息');
    expect(host.textContent).toContain('最新消息');
  });

  it('回到最新后迟到的更早一页不拼进新窗口，避免历史断档', async () => {
    mocks.route.query = { message: 'message-focus' };
    const pendingOlder = deferred<any>();
    mocks.getMessages
      .mockResolvedValueOnce({
        data: {
          roomSlug: 'general',
          items: [
            chatMessage({ publicId: 'message-before', content: '定位前消息' }),
            chatMessage({ publicId: 'message-focus', content: '定位消息' }),
          ],
          hasMore: true,
          nextBefore: 'message-before',
          nextAfter: 'message-focus',
          focusPublicId: 'message-focus',
          hasNewer: true,
        },
      })
      .mockReturnValueOnce(pendingOlder.promise)
      .mockResolvedValueOnce({
        data: {
          roomSlug: 'general',
          items: [chatMessage({ publicId: 'message-latest', content: '最新窗口消息' })],
          hasMore: true,
          nextBefore: 'message-latest',
          focusPublicId: null,
          hasNewer: false,
        },
      });
    const host = await mountWorkspace();
    // 定位历史消息会保持两帧“程序化导航中”，等过该边界再模拟用户上滑。
    await flushAnimationFrame();
    await flushAnimationFrame();
    await flushAnimationFrame();
    const messageList = host.querySelector<HTMLElement>('.community-message-list')!;
    Object.defineProperties(messageList, {
      scrollHeight: { configurable: true, value: 2000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 1000 },
    });
    messageList.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    messageList.scrollTop = 120;
    messageList.dispatchEvent(new Event('scroll'));
    await vi.waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(2));
    expect(mocks.getMessages).toHaveBeenNthCalledWith(2, 'general', { before: 'message-before', limit: 30 }, { activity: 'incremental' });

    host.querySelector<HTMLButtonElement>('.community-message-list__new')!.click();
    await vi.waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(3));
    await vi.waitFor(() => expect(host.textContent).toContain('最新窗口消息'));
    expect(host.textContent).not.toContain('定位消息');
    pendingOlder.resolve({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ publicId: 'message-ancient', content: '旧游标取回的消息' })],
        hasMore: true,
        nextBefore: 'message-ancient',
        focusPublicId: null,
        hasNewer: false,
      },
    });
    await flushAsync();

    expect(host.textContent).toContain('最新窗口消息');
    expect(host.textContent).not.toContain('旧游标取回的消息');
  });

  it('上滑加载更早消息后，可以在通用预览里翻到历史图片', async () => {
    const latestImage = {
      publicId: 'image-latest',
      url: '/api/community-chat/images/image-latest',
      contentType: 'image/png' as const,
      fileSize: 12,
      width: 640,
      height: 480,
    };
    const olderImage = {
      publicId: 'image-older',
      url: '/api/community-chat/images/image-older',
      contentType: 'image/webp' as const,
      fileSize: 16,
      width: 720,
      height: 1280,
    };
    mocks.getMessages
      .mockResolvedValueOnce({
        data: {
          roomSlug: 'general',
          items: [chatMessage({ publicId: 'message-latest', images: [latestImage] })],
          hasMore: true,
          nextBefore: 'message-latest',
          focusPublicId: null,
          hasNewer: false,
        },
      })
      .mockResolvedValueOnce({
        data: {
          roomSlug: 'general',
          items: [chatMessage({ publicId: 'message-older', images: [olderImage] })],
          hasMore: false,
          nextBefore: null,
          focusPublicId: null,
          hasNewer: false,
        },
      });

    const host = await mountWorkspace();
    const messageList = host.querySelector<HTMLElement>('.community-message-list');
    expect(messageList).not.toBeNull();
    if (!messageList) return;
    Object.defineProperty(messageList, 'scrollTop', { configurable: true, writable: true, value: 320 });
    messageList.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    messageList.scrollTop = 120;
    messageList.dispatchEvent(new Event('scroll'));
    await vi.waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(2));
    await flushAsync();

    const imageButtons = host.querySelectorAll<HTMLButtonElement>('.community-message__image');
    expect(imageButtons).toHaveLength(2);
    imageButtons[1]?.click();
    await flushAsync();

    expect(document.body.querySelector<HTMLImageElement>('.fullscreen-preview .preview-image')?.src).toContain(
      '/api/community-chat/images/image-latest',
    );
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await flushAsync();
    expect(document.body.querySelector<HTMLImageElement>('.fullscreen-preview .preview-image')?.src).toContain(
      '/api/community-chat/images/image-older',
    );
  });

  it('首屏按图片元数据预留尺寸，图片异步解码只替换占位而不二次改写滚动位置', async () => {
    const pendingMessages = deferred<any>();
    mocks.getMessages.mockReturnValueOnce(pendingMessages.promise);
    const host = await mountWorkspace();
    const messageList = host.querySelector<HTMLElement>('.community-message-list');
    expect(messageList).not.toBeNull();
    if (!messageList) return;
    let scrollHeight = 600;
    Object.defineProperties(messageList, {
      scrollHeight: { configurable: true, get: () => scrollHeight },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 0 },
    });

    pendingMessages.resolve({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            images: [
              {
                publicId: 'image-delayed',
                url: '/api/community-chat/images/image-delayed',
                contentType: 'image/png',
                fileSize: 12,
                width: 640,
                height: 480,
              },
            ],
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    await flushAsync();

    const imageButton = host.querySelector<HTMLButtonElement>('.community-message__image');
    const image = imageButton?.querySelector<HTMLImageElement>('img');
    expect(imageButton?.style.aspectRatio).toBe('640 / 480');
    expect(imageButton?.style.getPropertyValue('--community-message-image-padding')).toBe('75%');
    expect(imageButton?.querySelector('.community-message__image-sizer')).not.toBeNull();
    expect(imageButton?.classList.contains('is-ready')).toBe(false);
    expect(imageButton?.querySelector('.community-message__image-placeholder')).not.toBeNull();
    expect(image?.getAttribute('width')).toBe('640');
    expect(image?.getAttribute('height')).toBe('480');
    expect(image?.getAttribute('loading')).toBe('eager');
    expect(image?.getAttribute('fetchpriority')).toBe('high');
    expect(messageList.scrollTop).toBe(600);

    const imageDecode = deferred<void>();
    Object.defineProperty(image, 'decode', { configurable: true, value: vi.fn(() => imageDecode.promise) });
    scrollHeight = 900;
    image?.dispatchEvent(new Event('load'));
    await flushAnimationFrame();
    expect(messageList.scrollTop).toBe(600);
    expect(imageButton?.classList.contains('is-ready')).toBe(false);

    imageDecode.resolve();
    await flushAsync();
    expect(imageButton?.classList.contains('is-ready')).toBe(true);
    expect(imageButton?.querySelector('.community-message__image-placeholder')).toBeNull();

    messageList.dispatchEvent(new WheelEvent('wheel'));
    scrollHeight = 1200;
    image?.dispatchEvent(new Event('load'));
    await flushAnimationFrame();
    expect(messageList.scrollTop).toBe(600);
  });

  it('首屏末尾个人表情预留稳定画布，慢网加载完成后仍兜底保持在最新消息', async () => {
    const pendingMessages = deferred<any>();
    mocks.getMessages.mockReturnValueOnce(pendingMessages.promise);
    const host = await mountWorkspace();
    const messageList = host.querySelector<HTMLElement>('.community-message-list');
    expect(messageList).not.toBeNull();
    if (!messageList) return;
    let scrollHeight = 600;
    Object.defineProperties(messageList, {
      scrollHeight: { configurable: true, get: () => scrollHeight },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 0 },
    });

    pendingMessages.resolve({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            publicId: 'message-sticker-latest',
            content: '',
            messageKind: 'sticker',
            stickerSource: 'custom',
            stickerKey: 'sticker-latest',
            sticker: {
              source: 'custom',
              key: 'sticker-latest',
              url: '/api/community-chat/stickers/sticker-latest/content',
            },
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    await flushAsync();

    const sticker = host.querySelector<HTMLImageElement>('.community-message__sticker.has-image img');
    expect(sticker?.getAttribute('width')).toBe('128');
    expect(sticker?.getAttribute('height')).toBe('128');
    expect(workspaceSource).toMatch(/\.community-message__sticker\.has-image\s*\{[\s\S]*?aspect-ratio:\s*1\s*\/\s*1;/u);
    expect(messageList.scrollTop).toBe(600);

    scrollHeight = 900;
    sticker?.dispatchEvent(new Event('load'));
    await flushAsync();
    expect(messageList.scrollTop).toBe(900);

    messageList.dispatchEvent(new WheelEvent('wheel'));
    scrollHeight = 1200;
    sticker?.dispatchEvent(new Event('load'));
    await flushAsync();
    expect(messageList.scrollTop).toBe(900);
  });

  it('首屏只优先预热底部最多四张图片，历史图片继续懒加载且不抢占网络', async () => {
    const items = Array.from({ length: 6 }, (_, index) => {
      const sequence = index + 1;
      return chatMessage({
        publicId: `message-image-priority-${sequence}`,
        images: [
          {
            publicId: `image-priority-${sequence}`,
            url: `/api/community-chat/images/image-priority-${sequence}`,
            contentType: 'image/png',
            fileSize: 12,
            width: 640,
            height: 480,
          },
        ],
      });
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items,
        hasMore: true,
        nextBefore: 'message-image-priority-1',
        focusPublicId: null,
        hasNewer: false,
      },
    });

    const host = await mountWorkspace();
    const images = [...host.querySelectorAll<HTMLImageElement>('.community-message__image img')];

    expect(images).toHaveLength(6);
    expect(images.slice(0, 2).map((image) => image.getAttribute('loading'))).toEqual(['lazy', 'lazy']);
    expect(images.slice(2).map((image) => image.getAttribute('loading'))).toEqual(['eager', 'eager', 'eager', 'eager']);
    expect(images.slice(0, 2).map((image) => image.getAttribute('fetchpriority'))).toEqual(['auto', 'auto']);
    expect(images.slice(2).map((image) => image.getAttribute('fetchpriority'))).toEqual([
      'high',
      'high',
      'high',
      'high',
    ]);
  });

  it('回复发送复用稳定 clientRequestId，并把引用消息公有 ID 交给后端', async () => {
    mocks.sendMessage.mockResolvedValue({
      data: { message: chatMessage({ publicId: 'message-2', content: '收到', isOwn: true }), idempotent: false },
    });
    const host = await mountWorkspace();
    const replyButton = host.querySelector<HTMLButtonElement>(
      `.community-message__actions button[aria-label="${zhCN.communityChat.replyAction}"]`,
    );
    replyButton?.click();
    await nextTick();
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea');
    expect(textarea).not.toBeNull();
    if (textarea) {
      textarea.value = '收到';
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await nextTick();
    const sendButton = host.querySelector<HTMLButtonElement>('.community-composer__send');
    sendButton?.click();
    await flushAsync();

    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '收到',
      replyToPublicId: 'message-1',
    });
    expect(host.textContent).toContain('收到');
    expect(document.activeElement).toBe(textarea);
  });

  it('点击弱化引用条会在当前消息窗口定位并短暂高亮原消息', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({ publicId: 'message-source', content: '原消息内容' }),
          chatMessage({
            publicId: 'message-reply',
            content: '回复内容',
            reply: {
              publicId: 'message-source',
              content: '原消息内容',
              status: 'active',
              authorName: '薄荷',
              hasImages: false,
            },
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    const host = await mountWorkspace();

    const replyReference = host.querySelector<HTMLButtonElement>('.community-message__reply');
    expect(replyReference?.textContent).toContain('回复 薄荷：');
    expect(replyReference?.textContent).toContain('原消息内容');
    const replyArticle = host.querySelector<HTMLElement>('[data-message-public-id="message-reply"]');
    const replyPrimary = replyArticle?.querySelector<HTMLElement>('.community-message__primary');
    expect(replyReference?.parentElement?.classList.contains('community-message__surface')).toBe(true);
    expect(replyPrimary?.previousElementSibling).toBe(replyReference);
    expect(replyPrimary?.querySelector('.community-message__content')?.textContent).toContain('回复内容');
    expect(replyPrimary?.querySelector('.community-message__actions')).not.toBeNull();
    expect(replyReference?.querySelector('.community-message__actions')).toBeNull();
    replyReference?.click();
    await flushAsync();

    expect(mocks.scrollIntoContainer).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-message-public-id="message-source"]')?.classList.contains('is-focused')).toBe(
      true,
    );
    expect(workspaceSource).toMatch(
      /\.community-message__reply\s*\{[^}]*border-left:\s*2px solid var\(--surface-border-color\)[^}]*background:\s*transparent/u,
    );
    expect(workspaceSource).not.toMatch(/\.community-message__reply\s*\{[^}]*padding:\s*7px 9px/u);
  });

  it('置顶栏对所有成员可见并可定位原消息，管理员可从栏内取消置顶', async () => {
    const pinned = chatMessage({ publicId: 'message-pinned', content: '请先阅读这条置顶消息' });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [pinned],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    mocks.getPinnedMessage.mockResolvedValueOnce({
      status: 200,
      data: { roomSlug: 'general', message: pinned },
    });
    const host = await mountWorkspace({ access: { ...access, memberRole: 'admin', canManage: true } });

    const banner = host.querySelector<HTMLElement>('.community-pinned-message');
    expect(banner?.textContent).toContain(zhCN.communityChat.pin.banner);
    expect(banner?.textContent).toContain('请先阅读这条置顶消息');
    host.querySelector<HTMLButtonElement>('.community-pinned-message__jump')?.click();
    await flushAsync();
    expect(mocks.scrollIntoContainer).toHaveBeenCalledTimes(1);

    host.querySelector<HTMLButtonElement>('.community-pinned-message__unpin')?.click();
    const alertOptions = mocks.alert.mock.calls.at(-1)?.[0];
    expect(alertOptions?.title).toBe(zhCN.communityChat.pin.unpinTitle);
    alertOptions?.footer?.[1]?.function?.();
    await flushAsync();
    expect(mocks.unpinMessage).toHaveBeenCalledWith('message-pinned');
    expect(host.querySelector('.community-pinned-message')).toBeNull();
  });

  it('置顶消息一次精准定位，不被延迟图片贴底或顶部自动分页打断', async () => {
    const pinned = chatMessage({
      publicId: 'message-pinned-image',
      content: '一次定位到这条置顶消息',
      images: [
        {
          publicId: 'image-pinned',
          url: '/api/community-chat/images/image-pinned',
          contentType: 'image/png',
          fileSize: 12,
          width: 640,
          height: 480,
        },
      ],
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [pinned, chatMessage({ publicId: 'message-latest', content: '最新消息' })],
        hasMore: true,
        nextBefore: 'message-pinned-image',
        focusPublicId: null,
        hasNewer: false,
      },
    });
    mocks.getPinnedMessage.mockResolvedValueOnce({
      status: 200,
      data: { roomSlug: 'general', message: pinned },
    });
    mocks.scrollIntoContainer.mockImplementation((container: HTMLElement, _target, _offset, behavior) => {
      expect(behavior).toBe('auto');
      container.scrollTop = 80;
      container.dispatchEvent(new Event('scroll'));
    });

    const host = await mountWorkspace();
    const messageList = host.querySelector<HTMLElement>('.community-message-list');
    expect(messageList).not.toBeNull();
    if (!messageList) return;
    Object.defineProperties(messageList, {
      scrollHeight: { configurable: true, value: 1200 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 1200 },
    });

    mocks.getMessages.mockClear();
    host.querySelector<HTMLButtonElement>('.community-pinned-message__jump')?.click();
    await flushAnimationFrame();
    await flushAnimationFrame();

    expect(messageList.scrollTop).toBe(80);
    expect(mocks.scrollIntoContainer).toHaveBeenCalledTimes(1);
    expect(mocks.getMessages).not.toHaveBeenCalled();

    // 首屏自动贴底每 120ms 检查一次。明确跳转后即使没有手动滚动，也不能被下一轮检查抢回底部。
    await new Promise<void>((resolve) => window.setTimeout(resolve, 180));
    await flushAsync();
    expect(messageList.scrollTop).toBe(80);

    host.querySelector<HTMLImageElement>('.community-message__image img')?.dispatchEvent(new Event('load'));
    await flushAnimationFrame();
    expect(messageList.scrollTop).toBe(80);
  });

  it('恢复阅读位置不高亮消息', async () => {
    const session = getCommunityChatDraftSession('user-1:user', 'general');
    session.readingAnchor = { publicId: 'message-1', offsetTop: 0, scrollTop: 100, scrollHeight: 1000 };
    mocks.getMessages.mockResolvedValue({
      status: 200,
      data: { items: [chatMessage()], hasMore: false, hasNewer: true, focusPublicId: 'message-1' },
    });
    const host = await mountWorkspace();
    expect(mocks.getMessages).toHaveBeenCalledWith('general', expect.objectContaining({ focus: 'message-1' }));
    expect(host.querySelector('.community-message.is-focused')).toBeNull();
  });

  it.each([false, true])('恢复阅读后发送，自己的推送先于回执到达仍贴底，历史有缺口=%s', async (hasNewer) => {
    WorkspaceRealtimeSocket.instances = [];
    vi.stubGlobal('WebSocket', WorkspaceRealtimeSocket);
    const session = getCommunityChatDraftSession('user-1:user', 'general');
    session.readingAnchor = { publicId: 'message-1', offsetTop: 0, scrollTop: 100, scrollHeight: 1000 };
    mocks.getMessages.mockResolvedValueOnce({
      data: { items: [chatMessage()], focusPublicId: 'message-1', hasNewer },
    });
    const request = deferred<any>();
    mocks.sendMessage.mockReturnValueOnce(request.promise);
    const host = await mountWorkspace({ access: { ...access, realtimeEnabled: true } });
    const socket = WorkspaceRealtimeSocket.instances[0];
    socket.open();
    socket.message('room.subscribed', { roomSlug: 'general' });
    await flushAsync();
    await flushAsync();
    const list = host.querySelector<HTMLElement>('.community-message-list')!;
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 100 },
    });
    const sent = chatMessage({ publicId: 'message-sent', content: '重新测试', isOwn: true });
    const middle = chatMessage({ publicId: 'message-middle', content: '中间消息' });
    mocks.getMessages.mockClear().mockResolvedValue({ data: { items: [chatMessage(), middle, sent] } });
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea')!;
    textarea.value = sent.content;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    host.querySelector<HTMLButtonElement>('.community-composer__send')!.click();
    await flushAsync();
    socket.message('message.created', { roomSlug: 'general', messagePublicId: sent.publicId }, 'event-self');
    await flushAsync();
    if (!hasNewer) expect(host.querySelector('.community-message-list__new')).toBeNull();
    request.resolve({ data: { message: sent } });
    await vi.waitFor(() => expect(host.querySelectorAll('[data-message-public-id="message-sent"]')).toHaveLength(1));
    await flushAsync();
    expect(mocks.getMessages).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('中间消息');
    expect(session.readingAnchor).toBeNull();
    expect(host.querySelector('.community-message-list__new')).toBeNull();
    expect(list.scrollTop).toBe(1000);
  });

  it('提及在输入框上方用 tag 编辑，发送后在气泡内展示昵称且提交稳定消息公有 ID', async () => {
    vi.useFakeTimers();
    mocks.bookmark.isMobile = true;
    const request = deferred<any>();
    mocks.sendMessage.mockReturnValueOnce(request.promise);
    const host = await mountWorkspace();
    const avatar = host.querySelector<HTMLButtonElement>('.community-message__avatar');
    avatar?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 12, clientY: 12 }));
    await vi.advanceTimersByTimeAsync(500);
    await flushAsync();

    const textarea = host.querySelector<HTMLTextAreaElement>('textarea');
    expect(host.querySelector('.community-composer__mentions')?.textContent).toContain('@薄荷');
    expect(textarea?.value).toBe('');

    avatar?.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }));
    avatar?.click();
    expect(mocks.getAuthorProfile).not.toHaveBeenCalled();

    if (textarea) {
      textarea.value = '请看一下';
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await nextTick();
    host.querySelector<HTMLButtonElement>('.community-composer__send')?.click();
    await flushAsync();

    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '请看一下',
      mentionMessagePublicIds: ['message-1'],
    });
    const optimisticBubble = host.querySelector('.community-message.is-sending');
    expect(optimisticBubble?.textContent).toContain('@薄荷');
    expect(optimisticBubble?.textContent).toContain('请看一下');

    request.resolve({
      data: {
        message: chatMessage({
          publicId: 'message-mention-sent',
          content: '请看一下',
          mentions: ['薄荷'],
          isOwn: true,
        }),
      },
    });
    await flushAsync();
    const sentBubble = host.querySelector('[data-message-public-id="message-mention-sent"]');
    expect(sentBubble?.textContent).toContain('@薄荷');
    expect(sentBubble?.textContent).toContain('请看一下');
  });

  it('发送请求未返回时先显示本地气泡，加载圈替换发送图标并在响应后对账', async () => {
    const request = deferred<any>();
    mocks.sendMessage.mockReturnValueOnce(request.promise);
    const host = await mountWorkspace();
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea');
    if (textarea) {
      textarea.value = '网络慢时也立即出现';
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await nextTick();
    host.querySelector<HTMLButtonElement>('.community-composer__send')?.click();
    await flushAsync();

    const optimistic = host.querySelector('.community-message.is-sending');
    expect(optimistic?.textContent).toContain('网络慢时也立即出现');
    expect(host.querySelector('.community-composer__send .btn-spinner')).not.toBeNull();
    expect(host.querySelector('.community-composer__send .btn-leading-hidden')).not.toBeNull();
    expect(host.querySelector('.community-composer__send')?.textContent?.trim()).toBe(zhCN.communityChat.sendAction);

    request.resolve({
      data: {
        message: chatMessage({
          publicId: 'message-sent',
          content: '网络慢时也立即出现',
          isOwn: true,
          canRecall: true,
        }),
      },
    });
    await flushAsync();

    expect(host.querySelector('.community-message.is-sending')).toBeNull();
    expect(host.querySelector('[data-message-public-id="message-sent"]')?.textContent).toContain('网络慢时也立即出现');
  });

  it('发送中输入框保持可编辑，失败时原消息放回草稿前部且保留期间新输入', async () => {
    const request = deferred<any>();
    mocks.sendMessage.mockReturnValueOnce(request.promise);
    const host = await mountWorkspace();
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea')!;
    textarea.value = '第一条';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    host.querySelector<HTMLButtonElement>('.community-composer__send')?.click();
    await flushAsync();

    expect(host.querySelector('.community-message.is-sending')?.textContent).toContain('第一条');
    expect(textarea.disabled).toBe(false);
    textarea.value = '发送中继续写';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    request.reject(new Error('网络中断'));
    await flushAsync();

    expect(host.querySelector('.community-message.is-sending')).toBeNull();
    expect(textarea.value).toBe('第一条\n发送中继续写');
    expect(mocks.messageError).toHaveBeenCalledWith('网络中断');
  });

  it('弱网发送失败后原样重试沿用同一请求号，改过草稿才换新请求号', async () => {
    mocks.createClientRequestId.mockReset();
    mocks.createClientRequestId.mockReturnValueOnce('request-stable-1').mockReturnValueOnce('request-new-2');
    mocks.sendMessage
      .mockRejectedValueOnce(new Error('network response lost'))
      .mockRejectedValueOnce(new Error('still offline'))
      .mockResolvedValueOnce({ data: { message: chatMessage({ publicId: 'message-sent', content: '改过的内容', isOwn: true }) } });
    const host = await mountWorkspace();
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea')!;
    const type = async (value: string) => {
      textarea.value = value;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      await nextTick();
    };
    const send = async () => {
      host.querySelector<HTMLButtonElement>('.community-composer__send')!.click();
      await flushAsync();
    };

    await type('弱网里的消息');
    await send();
    await vi.waitFor(() => expect(textarea.value).toBe('弱网里的消息'));
    await send();
    await vi.waitFor(() => expect(mocks.messageError).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(textarea.value).toBe('弱网里的消息'));
    await type('改过的内容');
    await send();

    expect(mocks.sendMessage.mock.calls.map((call) => [call[1].clientRequestId, call[1].content])).toEqual([
      ['request-stable-1', '弱网里的消息'],
      ['request-stable-1', '弱网里的消息'],
      ['request-new-2', '改过的内容'],
    ]);
  });

  it('发送后主动浏览历史时，迟到的服务端回执只对账消息而不抢回底部', async () => {
    const request = deferred<any>();
    mocks.sendMessage.mockReturnValueOnce(request.promise);
    const host = await mountWorkspace();
    const list = host.querySelector<HTMLElement>('.community-message-list');
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea');
    expect(list).not.toBeNull();
    expect(textarea).not.toBeNull();
    if (!list || !textarea) return;
    Object.defineProperties(list, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, writable: true, value: 600 },
    });
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();

    textarea.value = '发完后先看上面的记录';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    host.querySelector<HTMLButtonElement>('.community-composer__send')?.click();
    await flushAsync();
    expect(list.scrollTop).toBe(1000);

    list.dispatchEvent(new WheelEvent('wheel'));
    list.scrollTop = 220;
    list.dispatchEvent(new Event('scroll'));
    await flushAnimationFrame();
    request.resolve({
      data: {
        message: chatMessage({
          publicId: 'message-late-ack',
          content: '发完后先看上面的记录',
          isOwn: true,
        }),
      },
    });
    await flushAsync();

    expect(host.querySelector('[data-message-public-id="message-late-ack"]')).not.toBeNull();
    expect(list.scrollTop).toBe(220);
  });

  it('普通成员进入公告频道时只有阅读能力，不渲染消息输入控件', async () => {
    const host = await mountWorkspace({
      rooms: [{ ...rooms[0], slug: 'announcements', name: '公告', type: 'announcement' }],
    });

    expect(host.textContent).toContain('公告频道仅允许轻笺团队和社区管理员发布');
    expect(host.querySelector('textarea')).toBeNull();
  });

  it('紧急只读保留历史和治理操作，仅移除回复与新消息输入', async () => {
    const host = await mountWorkspace({
      access: {
        ...access,
        postingEnabled: false,
        emergencyReadOnly: true,
        canPost: false,
      },
    });

    expect(host.textContent).toContain(zhCN.communityChat.emergencyReadOnlyTitle);
    expect(host.textContent).toContain(zhCN.communityChat.emergencyReadOnlyDescription);
    expect(host.textContent).toContain(zhCN.communityChat.emergencyReadOnlyComposer);
    expect(host.textContent).toContain('欢迎来到社区');
    expect(host.querySelector('textarea')).toBeNull();
    expect(
      Array.from(host.querySelectorAll<HTMLButtonElement>('button')).some(
        (button) => button.textContent?.trim() === zhCN.communityChat.replyAction,
      ),
    ).toBe(false);
    expect(host.querySelector('.community-message__more')).not.toBeNull();
  });

  it('游客可读公开消息但没有写操作，输入区引导登录或注册', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ readReceiptEnabled: true })],
        hasMore: false,
        nextBefore: null,
        serverTime: '2026-08-26T10:00:00.000Z',
      },
    });
    const host = await mountWorkspace({
      access: {
        ...access,
        authenticated: false,
        canPost: false,
        status: 'read_only',
        memberRole: null,
      },
    });

    expect(host.textContent).toContain('正在以游客身份浏览');
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.querySelector('.community-message__actions')).toBeNull();
    expect(host.querySelector('.community-message__read-receipt')).toBeNull();
    expect(mocks.markRead).not.toHaveBeenCalled();
    const loginButton = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
      button.textContent?.includes('登录 / 注册后参与'),
    );
    loginButton?.click();
    expect(mocks.bookmark.openAuthModal).toHaveBeenCalledWith('登录', 'community_chat', '/community/chat');
  });

  it('他人消息可提交举报，客户端只发送消息公有 ID、原因和说明', async () => {
    const host = await mountWorkspace();
    host.querySelector<HTMLButtonElement>('.community-message__more')!.click();
    await flushAsync();

    const reportButton = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('.b-action-menu-panel button'),
    ).find((button) => button.textContent?.includes('举报消息'));
    reportButton?.click();
    await flushAsync();
    const submitButton = document.body.querySelector<HTMLButtonElement>('.chat-report-modal__actions .danger_btn');
    expect(submitButton).not.toBeNull();
    submitButton?.click();
    await flushAsync();

    expect(mocks.reportMessage).toHaveBeenCalledWith('message-1', { reasonCode: 'spam', detail: '' });
    expect(mocks.messageSuccess).toHaveBeenCalledWith(zhCN.communityChat.report.success);
  });

  it('PC 消息轻操作条直达点赞与回复，@、举报与屏蔽收进更多菜单且没有保存笔记', async () => {
    const host = await mountWorkspace();
    const actionArea = host.querySelector('.community-message__actions');
    expect(actionArea?.parentElement?.classList.contains('community-message__primary')).toBe(true);
    expect(workspaceSource).toMatch(
      /\.community-message__primary\s*\{[\s\S]*?width:\s*fit-content;[\s\S]*?display:\s*flex;[\s\S]*?gap:\s*6px;/u,
    );
    expect(workspaceSource).toMatch(
      /\.community-message\.is-own\s+\.community-message__primary\s*\{[\s\S]*?flex-direction:\s*row-reverse;/u,
    );
    expect(actionArea?.classList.contains('chat-message-actions')).toBe(true);
    expect(workspaceSource).toMatch(
      /\.community-message__surface\s*\{[\s\S]*?flex-direction:\s*column;[\s\S]*?align-items:\s*flex-start;/u,
    );
    expect(workspaceSource).not.toContain('left: calc(100% + 6px)');
    expect(workspaceSource).not.toMatch(
      /\.community-message-list__new--unread\s*\{(?:(?!\n\s*\}).)*(?:right:\s*\d|left:\s*auto|transform:\s*none)/su,
    );
    expect(actionArea?.querySelector(`[aria-label="${zhCN.communityChat.replyAction}"]`)).not.toBeNull();
    expect(actionArea?.querySelector('[aria-label^="点赞"]')).not.toBeNull();
    expect(actionArea?.querySelector('[title]')).toBeNull();
    expect(actionArea?.textContent).not.toContain('@');
    expect(document.body.textContent).not.toContain('保存为笔记');
    const tooltipText = Array.from(document.body.querySelectorAll('.b-tooltip-popup'))
      .map((item) => item.textContent)
      .join('|');
    expect(tooltipText).toContain(zhCN.communityChat.replyAction);
    expect(tooltipText).toContain(zhCN.communityChat.moreActions);

    host.querySelector<HTMLButtonElement>('.community-message__more')!.click();
    await flushAsync();
    const menuText = document.body.querySelector('.b-action-menu-panel')?.textContent || '';
    expect(menuText).toContain('提及该成员');
    expect(menuText).toContain('举报消息');
    expect(menuText).toContain('屏蔽该成员');
    expect(menuText).not.toContain('保存为笔记');
  });

  it('点赞按钮更新服务端关系后立即刷新当前计数和选中态', async () => {
    const host = await mountWorkspace();
    const likeButton = host.querySelector<HTMLButtonElement>('.community-message__like');
    likeButton?.click();
    await flushAsync();

    expect(mocks.toggleLike).toHaveBeenCalledWith('message-1');
    expect(host.querySelector('.community-message__like')?.textContent).toContain('1');
    expect(host.querySelector('.community-message__like')?.classList.contains('is-selected')).toBe(true);
    expect(host.querySelector('.community-message__reactions')?.textContent).toContain('薄荷');
  });

  it('普通用户在两分钟内可撤回自己的消息，并在确认后只提交消息公有 ID', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            isOwn: true,
            canRecall: true,
            recallDeadlineAt: new Date(Date.now() + 60_000).toISOString(),
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: new Date().toISOString(),
      },
    });
    const host = await mountWorkspace();
    expect(
      host.querySelector(`.community-message__actions button[aria-label="${zhCN.communityChat.replyAction}"]`),
    ).not.toBeNull();
    host
      .querySelector<HTMLButtonElement>(
        `.community-message__actions button[aria-label="${zhCN.communityChat.recall.action}"]`,
      )
      ?.click();

    expect(mocks.alert).toHaveBeenCalledWith(
      expect.objectContaining({ title: zhCN.communityChat.recall.confirmTitle }),
    );
    mocks.alert.mock.calls[0][0].footer[1].function();
    await flushAsync();

    expect(mocks.recallMessage).toHaveBeenCalledWith('message-1');
    expect(mocks.messageSuccess).toHaveBeenCalledWith(zhCN.communityChat.recall.success);
  });

  it('本人撤回纯文字后在五分钟内可回填 Emoji、提及和回复，并保留当前附件', async () => {
    const now = new Date();
    const content = `修正这句🙂${COMMUNITY_CHAT_INLINE_EMOJIS[0].token}`;
    const reply = {
      publicId: 'message-reply',
      content: '原回复内容',
      status: 'active',
      authorName: '菠萝',
      hasImages: false,
    };
    const activeMessage = chatMessage({
      content,
      messageKind: 'text',
      isOwn: true,
      canRecall: true,
      recallDeadlineAt: new Date(now.getTime() + 60_000).toISOString(),
      mentions: ['薄荷'],
      mentionItems: [
        {
          userPublicId: '11111111-1111-4111-8111-111111111111',
          communityId: 'ln_MINT01',
          displayName: '薄荷',
        },
      ],
      reply,
    });
    const recalledResponse = {
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            content: '',
            messageKind: 'text',
            status: 'recalled',
            isOwn: true,
            recalledAt: now.toISOString(),
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: now.toISOString(),
      },
    };
    mocks.getMessages.mockResolvedValue(recalledResponse);
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        ...recalledResponse.data,
        items: [activeMessage],
      },
    });
    mocks.recallMessage.mockResolvedValueOnce({
      status: 200,
      data: { publicId: 'message-1', status: 'recalled', recalledAt: now.toISOString() },
    });

    const host = await mountWorkspace();
    const draftSession = getCommunityChatDraftSession('user-1:user', 'general');
    const pendingAttachment = {
      localId: 'local-file-1',
      publicId: 'file-1',
      kind: 'file' as const,
      fileName: 'draft.txt',
      fileType: 'text/plain',
      fileSize: 12,
      availability: 'available' as const,
      expiresAt: null,
      state: 'ready' as const,
      progress: 100,
    };
    draftSession.text = '当前草稿';
    draftSession.mentionTargets = [{ key: 'user:old', name: '旧提及', userPublicId: 'old' }];
    draftSession.pendingAttachments = [pendingAttachment];
    await flushAsync();

    const recallButton = host.querySelector<HTMLButtonElement>(
      `.community-message__actions button[aria-label="${zhCN.communityChat.recall.action}"]`,
    );
    expect(recallButton).not.toBeNull();
    expect(recallButton?.disabled).toBe(false);
    recallButton?.click();
    mocks.alert.mock.calls[0][0].footer[1].function();
    await flushAsync();

    const reeditButton = host.querySelector<HTMLButtonElement>('.community-message__recall-reedit');
    expect(reeditButton?.textContent).toContain(zhCN.communityChat.recall.reedit);
    reeditButton?.click();
    await flushAsync();

    expect(draftSession.text).toBe('当前草稿');
    expect(mocks.alert.mock.calls.at(-1)[0].title).toBe(zhCN.communityChat.recall.replaceTitle);
    const lookup = deferred<any>();
    mocks.getMessage.mockReturnValueOnce(lookup.promise);
    mocks.alert.mock.calls.at(-1)[0].footer[1].function();
    draftSession.text = '等待回复校验时输入的新内容';
    lookup.resolve({ data: { message: chatMessage({ publicId: reply.publicId }) } });
    await flushAsync();
    expect(draftSession.text).toBe('等待回复校验时输入的新内容');
    reeditButton?.click();
    mocks.alert.mock.calls.at(-1)[0].footer[1].function();
    await flushAsync();
    expect(draftSession.text).toBe(content);
    expect(draftSession.replyTarget).toEqual(reply);
    expect(draftSession.mentionTargets).toEqual([
      {
        key: 'user:11111111-1111-4111-8111-111111111111',
        userPublicId: '11111111-1111-4111-8111-111111111111',
        communityId: 'ln_MINT01',
        name: '薄荷',
      },
    ]);
    expect(draftSession.pendingAttachments).toEqual([pendingAttachment]);
  });

  it.each(['图文回复', '纯图片分条', '引用已撤回'])('%s重新编辑时仅重新上传对应图片，重发使用新附件 ID', async (kind) => {
    const split = kind === '纯图片分条';
    const now = new Date().toISOString();
    const files = ['a.png', 'b.png'].map((name) => new File([name], name, { type: 'image/png' }));
    const images = files.map((sourceFile, i) => ({
      kind: 'image' as const, localId: 'local-' + i, publicId: 'sent-' + i, sourceFile,
      fileName: sourceFile.name, fileSize: sourceFile.size, fileType: sourceFile.type,
      state: 'ready' as const, progress: 100, availability: 'available' as const,
      url: '/image-' + i, expiresAt: null, width: 100, height: 100,
    }));
    const reply = split ? null : { publicId: 'original', authorName: '薄荷', content: '原文', status: 'active', hasImages: false };
    const content = split ? '' : '请看图片';
    const sent = (split ? [[images[0]], [images[1]]] : [images]).map((attachments, i) =>
      chatMessage({ publicId: 'mine-' + i, isOwn: true, canRecall: true, content, reply, createdAt: now,
        attachments: attachments.map(({ sourceFile, ...attachment }) => attachment) }));
    const target = sent.at(-1)!;
    mocks.getMessages.mockResolvedValueOnce({ data: { items: [], serverTime: now } });
    mocks.sendMessage.mockResolvedValue({ data: { messages: sent } });
    mocks.recallMessage.mockResolvedValueOnce({ status: 200, data: { recalledAt: now } });
    if (reply) mocks.getMessage.mockResolvedValueOnce({ data: { message: chatMessage({
      publicId: 'original', status: kind === '引用已撤回' ? 'recalled' : 'active',
    }) } });
    const host = await mountWorkspace();
    const draft = getCommunityChatDraftSession('user-1:user', 'general');
    draft.text = content;
    draft.replyTarget = reply;
    draft.pendingAttachments = images;
    await flushAsync();
    const send = () => host.querySelector<HTMLButtonElement>('.community-composer__send')!.click();
    send();
    const recallSelector = `[data-message-public-id="${target.publicId}"] button[aria-label="${zhCN.communityChat.recall.action}"]`;
    await vi.waitFor(() => expect(host.querySelector(recallSelector)).not.toBeNull());
    mocks.getMessages.mockResolvedValueOnce({ data: { items: [
      chatMessage({ publicId: target.publicId, isOwn: true, status: 'recalled', recalledAt: now, content: '' }),
    ], serverTime: now } });
    host.querySelector<HTMLButtonElement>(recallSelector)!.click();
    mocks.alert.mock.calls.at(-1)[0].footer[1].function();
    await flushAsync();
    await flushAsync();
    expect(mocks.uploadImage).not.toHaveBeenCalled();
    let seq = 0;
    mocks.createClientRequestId.mockImplementation(() => 'restored-' + ++seq);
    mocks.uploadImage.mockImplementation(async (_room, file: File) => ({
      status: 200, data: { publicId: 'new-' + file.name, url: '/new-' + file.name },
    }));
    const reedit = host.querySelector<HTMLButtonElement>('.community-message__recall-reedit')!;
    if (split) {
      draft.pendingAttachments = [images[0]];
      reedit.click();
      expect(draft.pendingAttachments).toHaveLength(1);
      expect(mocks.uploadImage).not.toHaveBeenCalled();
      draft.pendingAttachments = [];
      mocks.uploadImage.mockRejectedValueOnce(new Error('upload failed'));
    }
    reedit.click();
    if (split) {
      await vi.waitFor(() => expect(draft.pendingAttachments[0]?.state).toBe('failed'));
      expect(host.querySelector<HTMLButtonElement>('.community-composer__send')?.disabled).toBe(true);
      host.querySelector<HTMLButtonElement>('.chat-pending-attachment__retry')!.click();
    }
    const expectedFiles = split ? files.slice(1) : files;
    const ids = expectedFiles.map((file) => 'new-' + file.name);
    await vi.waitFor(() => expect(draft.pendingAttachments.map((item) => item.publicId)).toEqual(ids));
    expect(mocks.uploadImage.mock.calls.map(([, file]) => file.name)).toEqual(
      split ? ['b.png', 'b.png'] : ['a.png', 'b.png'],
    );
    expect(draft.text).toBe(content);
    expect(draft.replyTarget).toEqual(kind === '引用已撤回' ? null : reply);
    if (kind === '引用已撤回') expect(mocks.messageWarning).toHaveBeenCalledWith(zhCN.communityChat.replyUnavailable);
    send();
    await vi.waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(2));
    const payload = mocks.sendMessage.mock.calls[1][1];
    expect(payload.imagePublicIds).toEqual(ids);
    expect(payload.replyToPublicId).toBe(kind === '图文回复' ? 'original' : undefined);
    expect(payload.clientRequestId).not.toBe(mocks.sendMessage.mock.calls[0][1].clientRequestId);
  });

  it('重新编辑可恢复 @所有人', async () => {
    const now = new Date();
    const activeMessage = chatMessage({
      content: '请大家查看',
      messageKind: 'text',
      isOwn: true,
      canRecall: true,
      mentionEveryone: true,
      recallDeadlineAt: new Date(now.getTime() + 60_000).toISOString(),
    });
    const recalledMessage = {
      ...activeMessage,
      content: '',
      status: 'recalled',
      recalledAt: now.toISOString(),
      canRecall: false,
    };
    mocks.getMessages.mockResolvedValue({
      data: {
        roomSlug: 'general',
        items: [recalledMessage],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        serverTime: now.toISOString(),
      },
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [activeMessage],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        serverTime: now.toISOString(),
      },
    });
    mocks.recallMessage.mockResolvedValue({
      status: 200,
      data: { status: 'recalled', recalledAt: now.toISOString() },
    });

    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-message__actions button[aria-label="${zhCN.communityChat.recall.action}"]`,
      )
      ?.click();
    mocks.alert.mock.calls.at(-1)[0].footer[1].function();
    await flushAsync();
    host.querySelector<HTMLButtonElement>('.community-message__recall-reedit')?.click();
    await flushAsync();
    expect(getCommunityChatDraftSession('user-1:user', 'general').mentionEveryone).toBe(true);

    cleanup?.();
    cleanup = undefined;
    const remountedHost = await mountWorkspace();
    expect(remountedHost.querySelector('.community-message__recall-reedit')).toBeNull();
  });

  it('撤回请求失败时不保留重新编辑快照', async () => {
    const now = new Date();
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            content: '撤回失败内容',
            messageKind: 'text',
            isOwn: true,
            canRecall: true,
            recallDeadlineAt: new Date(now.getTime() + 60_000).toISOString(),
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        serverTime: now.toISOString(),
      },
    });
    mocks.recallMessage.mockRejectedValueOnce(new Error('recall failed'));

    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-message__actions button[aria-label="${zhCN.communityChat.recall.action}"]`,
      )
      ?.click();
    mocks.alert.mock.calls.at(-1)[0].footer[1].function();
    await flushAsync();

    expect(host.querySelector('.community-message__recall-reedit')).toBeNull();
    expect(mocks.messageError).toHaveBeenCalled();
  });

  it('服务端撤回时间已超过五分钟时不显示重新编辑', async () => {
    const now = new Date();
    const activeMessage = chatMessage({
      content: '已过期内容',
      messageKind: 'text',
      isOwn: true,
      canRecall: true,
      recallDeadlineAt: new Date(now.getTime() + 60_000).toISOString(),
    });
    mocks.getMessages.mockResolvedValue({
      data: {
        roomSlug: 'general',
        items: [{ ...activeMessage, content: '', status: 'recalled', canRecall: false }],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        serverTime: now.toISOString(),
      },
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [activeMessage],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        serverTime: now.toISOString(),
      },
    });
    mocks.recallMessage.mockResolvedValueOnce({
      status: 200,
      data: {
        status: 'recalled',
        recalledAt: new Date(now.getTime() - 6 * 60 * 1000).toISOString(),
      },
    });

    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-message__actions button[aria-label="${zhCN.communityChat.recall.action}"]`,
      )
      ?.click();
    mocks.alert.mock.calls.at(-1)[0].footer[1].function();
    await flushAsync();

    expect(host.querySelector('.community-message__recall-reedit')).toBeNull();
  });

  it.each([
    {
      label: '附件消息',
      overrides: {
        images: [
          {
            publicId: 'image-1',
            url: '/api/community-chat/images/image-1',
            contentType: 'image/png',
            fileSize: 12,
            width: 16,
            height: 16,
          },
        ],
      },
    },
    {
      label: '无文字附件消息',
      overrides: {
        content: '',
        attachments: [
          {
            publicId: 'file-1',
            kind: 'file',
            fileName: 'example.txt',
            fileType: 'text/plain',
            fileSize: 12,
            url: '/file-1',
          },
        ],
      },
    },
    {
      label: '文件消息',
      overrides: {
        attachments: [
          {
            publicId: 'file-1',
            kind: 'file',
            fileName: 'example.txt',
            fileType: 'text/plain',
            fileSize: 12,
            url: '/file-1',
          },
        ],
      },
    },
    {
      label: '贴图消息',
      overrides: { messageKind: 'sticker', sticker: { source: 'official', key: 'hello', url: '/hello.png' } },
    },
    {
      label: '投票消息',
      overrides: { messageKind: 'poll', poll: { options: [] } },
    },
    {
      label: '提及身份不完整的旧消息',
      overrides: { mentions: ['旧成员'] },
    },
  ])('$label无本地原图时仅回填文字和可用提及', async ({ overrides }) => {
    const now = new Date();
    const activeMessage = chatMessage({
      content: '待撤回内容',
      messageKind: 'text',
      isOwn: true,
      canRecall: true,
      recallDeadlineAt: new Date(now.getTime() + 60_000).toISOString(),
      ...overrides,
    });
    mocks.getMessages.mockResolvedValue({
      data: {
        roomSlug: 'general',
        items: [{ ...activeMessage, content: '', status: 'recalled', canRecall: false }],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        serverTime: now.toISOString(),
      },
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [activeMessage],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        serverTime: now.toISOString(),
      },
    });

    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-message__actions button[aria-label="${zhCN.communityChat.recall.action}"]`,
      )
      ?.click();
    mocks.alert.mock.calls.at(-1)[0].footer[1].function();
    await flushAsync();

    const button = host.querySelector<HTMLButtonElement>('.community-message__recall-reedit');
    if (!activeMessage.content.trim()) {
      expect(button).toBeNull();
      return;
    }
    expect(button).not.toBeNull();
    button?.click();
    await flushAsync();
    const draftSession = getCommunityChatDraftSession('user-1:user', 'general');
    expect(draftSession.text).toBe('待撤回内容');
    expect(draftSession.pendingAttachments).toEqual([]);
    expect(draftSession.mentionTargets).toEqual([]);
  });

  it('超过两分钟仍显示撤回入口，点击后解释时间限制且不请求服务端', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            isOwn: true,
            canRecall: true,
            recallExpired: true,
            recallDeadlineAt: new Date(Date.now() - 60_000).toISOString(),
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    const host = await mountWorkspace();
    const recallButton = host.querySelector<HTMLButtonElement>(
      `.community-message__actions button[aria-label="${zhCN.communityChat.recall.action}"]`,
    );

    expect(recallButton).not.toBeNull();
    recallButton?.click();

    expect(mocks.messageWarning).toHaveBeenCalledWith(zhCN.communityChat.recall.expiredHint);
    expect(mocks.alert).not.toHaveBeenCalled();
    expect(mocks.recallMessage).not.toHaveBeenCalled();
  });

  it('删除对普通成员也可用，确认文案说明只从自己的聊天记录移除', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ canDelete: true })],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: new Date().toISOString(),
      },
    });
    const host = await mountWorkspace();
    const actions = host.querySelector('.community-message__actions');
    expect(actions?.querySelector(`[aria-label="${zhCN.communityChat.replyAction}"]`)).not.toBeNull();
    actions?.querySelector<HTMLButtonElement>(`[aria-label="${zhCN.communityChat.delete.action}"]`)?.click();

    expect(mocks.alert).toHaveBeenCalledWith(
      expect.objectContaining({
        title: zhCN.communityChat.delete.confirmTitle,
        content: zhCN.communityChat.delete.confirmDescription,
      }),
    );
    mocks.alert.mock.calls[0][0].footer[1].function();
    await flushAsync();

    expect(mocks.deleteMessage).toHaveBeenCalledWith('message-1');
    expect(host.querySelector('[data-message-public-id="message-1"]')).toBeNull();
    expect(mocks.messageSuccess).toHaveBeenCalledWith(zhCN.communityChat.delete.success);
  });

  it('撤回消息默认压缩成系统行，Root 只有主动展开后才看到审核原文', async () => {
    const recalled = chatMessage({
      status: 'recalled',
      content: '',
      recalledAt: '2026-08-10T10:00:00.000Z',
      canViewRecalledContent: false,
    });
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [recalled],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: new Date().toISOString(),
      },
    });
    const memberHost = await mountWorkspace();
    const memberArticle = memberHost.querySelector<HTMLElement>('[data-message-public-id="message-1"]')!;
    expect(memberArticle.textContent).toContain(zhCN.communityChat.recall.memberPlaceholder.replace('{name}', '薄荷'));
    expect(memberArticle.querySelector('.community-message__recall-line')).not.toBeNull();
    expect(memberArticle.querySelector('.community-message__avatar')).toBeNull();
    expect(memberArticle.querySelector('.community-message__meta')).toBeNull();
    expect(memberArticle.querySelector('.community-message__recalled')).toBeNull();
    cleanup?.();
    cleanup = undefined;

    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [{ ...recalled, content: '管理员可见的原文', canViewRecalledContent: true }],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: new Date().toISOString(),
      },
    });
    const adminHost = await mountWorkspace({ access: { ...access, memberRole: 'admin', canManage: true } });
    expect(adminHost.textContent).toContain(zhCN.communityChat.recall.viewOriginal);
    expect(adminHost.textContent).not.toContain('管理员可见的原文');
    adminHost.querySelector<HTMLButtonElement>('.community-message__recall-audit-action')?.click();
    await flushAsync();
    expect(adminHost.textContent).toContain(zhCN.communityChat.recall.adminVisible);
    expect(adminHost.textContent).toContain('管理员可见的原文');
    expect(adminHost.textContent).toContain(zhCN.communityChat.recall.hideOriginal);
  });

  it('移动端紧凑撤回行不再打开删除操作面板', async () => {
    mocks.bookmark.isMobile = true;
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            status: 'recalled',
            content: '',
            recalledAt: '2026-08-10T10:00:00.000Z',
            canViewRecalledContent: false,
            canDelete: true,
          }),
        ],
        hasMore: false,
        nextBefore: null,
        serverTime: new Date().toISOString(),
      },
    });
    const host = await mountWorkspace();
    host.querySelector<HTMLElement>('.community-message__recall-line')?.click();
    await flushAsync();

    expect(document.body.querySelector('.mobile-page-actions')).toBeNull();
    expect(host.querySelector('.community-message__recall-more')).toBeNull();
  });

  it('移动端点击消息正文打开紧凑操作面板，提供点赞、回复和治理入口', async () => {
    mocks.bookmark.isMobile = true;
    const host = await mountWorkspace();
    host.querySelector<HTMLElement>('.community-message__content')?.click();
    await flushAsync();

    expect(document.body.textContent).toContain(zhCN.communityChat.like.action);
    expect(document.body.textContent).toContain(zhCN.communityChat.replyAction);
    expect(document.body.textContent).toContain(zhCN.communityChat.report.action);
    expect(host.querySelector('.community-message__mobile-actions')).toBeNull();
    expect(host.querySelector('.community-message__actions')).toBeNull();
  });

  it('移动端选择正文不打开操作面板，取消选区后可以用键盘打开', async () => {
    mocks.bookmark.isMobile = true;
    const host = await mountWorkspace();
    const bubble = host.querySelector<HTMLElement>('.community-message__content')!;
    const selection = window.getSelection()!;
    selection.selectAllChildren(bubble);
    try {
      bubble.click();
      await flushAsync();
      expect(document.body.querySelector('.mobile-page-actions')).toBeNull();
    } finally {
      selection.removeAllRanges();
    }
    bubble.focus();
    bubble.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushAsync();
    expect(document.body.querySelector('.mobile-page-actions')?.textContent).toContain(zhCN.communityChat.replyAction);
  });

  it('移动端只允许点击消息气泡打开操作面板，消息行空白与用户信息不触发', async () => {
    mocks.bookmark.isMobile = true;
    const host = await mountWorkspace();

    host.querySelector<HTMLElement>('.community-message__meta')?.click();
    await flushAsync();
    expect(document.body.querySelector('.mobile-page-actions')).toBeNull();

    host.querySelector<HTMLElement>('.community-message')?.click();
    await flushAsync();
    expect(document.body.querySelector('.mobile-page-actions')).toBeNull();

    host.querySelector<HTMLElement>('.community-message__content')?.click();
    await flushAsync();
    expect(document.body.querySelector('.mobile-page-actions')).not.toBeNull();
  });

  it('消息流用无脚本滚动条和被动帧节流监听，并在共享移动基线隐藏滚动条', () => {
    expect(workspaceSource).toMatch(
      /\.community-message-list\s*\{[\s\S]*?overflow-x:\s*hidden;[\s\S]*?overflow-y:\s*auto;/u,
    );
    expect(workspaceSource).toContain('@scroll.passive="handleMessageListScroll"');
    expect(workspaceSource).toContain('@wheel.passive="handleMessageListUserScrollIntent"');
    expect(workspaceSource).toContain('@touchmove.passive="handleMessageListUserScrollIntent"');
    expect(workspaceSource).toContain('pauseAvatarMotionForScroll();');
    expect(workspaceSource).not.toMatch(/ref="messageListEl"\s+v-auto-scrollbar/u);
    expect(workspaceSource).toContain('messageScrollFrame = window.requestAnimationFrame(processMessageListScroll)');
    expect(workspaceSource).toContain('current && isEqual(current, item) ? current : item');
    expect(workspaceSource).toContain('pause-when-offscreen');
    expect(workspaceSource).toContain('motion-profile="chat"');
    expect(workspaceSource).toContain("element.classList.add('is-actively-scrolling')");
    expect(workspaceSource).toContain('--avatar-frame-scroll-secondary-play-state: running;');
    expect(workspaceSource).toContain('--avatar-frame-scroll-secondary-play-state: paused;');
    expect(workspaceSource).not.toContain(':deep(.avatar-frame__');
    expect(workspaceSource).not.toContain('filter: none !important;');
    expect(workspaceSource).not.toContain('content-visibility: auto;');
    expect(workspaceSource).not.toContain('contain: layout style;');
    expect(workspaceSource).toMatch(/\.community-message__avatar\s*\{[\s\S]*?overflow:\s*visible\s*!important;/u);
    expect(workspaceSource).toContain('-webkit-overflow-scrolling: touch;');
    expect(workspaceSource).toContain(':global(html.light-note-mobile-rendering .community-message-list)');
    expect(workspaceSource).toContain(
      ':global(html.light-note-mobile-rendering .community-message-list::-webkit-scrollbar)',
    );
  });

  it('移动端抽屉先关闭后仍保留目标消息并执行所选操作', async () => {
    vi.useFakeTimers();
    mocks.bookmark.isMobile = true;
    const host = await mountWorkspace();
    host.querySelector<HTMLElement>('.community-message__content')?.click();
    await flushAsync();

    const replyAction = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === zhCN.communityChat.replyAction,
    );
    expect(replyAction).not.toBeNull();
    replyAction?.click();
    await vi.advanceTimersByTimeAsync(500);
    await flushAsync();

    expect(host.querySelector('.community-composer__reply')?.textContent).toContain('薄荷');
  });

  it('移动端管理员操作面板同时提供点赞、引用、撤回和删除', async () => {
    mocks.bookmark.isMobile = true;
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [chatMessage({ isOwn: true, canRecall: true, canDelete: true })],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
        realtimeEnabled: false,
        pollingAfterMs: 8000,
        serverTime: new Date().toISOString(),
      },
    });
    const host = await mountWorkspace({ access: { ...access, memberRole: 'admin', canManage: true } });
    host.querySelector<HTMLElement>('.community-message__content')?.click();
    await flushAsync();

    const drawerText = document.body.textContent || '';
    expect(drawerText).toContain(zhCN.communityChat.like.action);
    expect(drawerText).toContain(zhCN.communityChat.replyAction);
    expect(drawerText).toContain(zhCN.communityChat.recall.action);
    expect(drawerText).toContain(zhCN.communityChat.delete.action);
  });

  it('已有内容后输入 @ 可选择成员并保留前文，发送时不依赖历史消息 ID', async () => {
    vi.useFakeTimers();
    const userPublicId = '22222222-2222-4222-8222-222222222222';
    mocks.searchMembers.mockResolvedValue({
      status: 200,
      data: {
        items: [
          {
            userPublicId,
            communityId: 'ln_M2D9KF',
            displayName: '薄荷糖',
            avatar: '',
            frameId: null,
            level: 3,
            levelName: '秀才',
            role: 'member',
            reason: 'recent',
          },
        ],
      },
    });
    mocks.sendMessage.mockResolvedValue({
      status: 200,
      data: { message: chatMessage({ publicId: 'message-mentioned', content: '你好', isOwn: true }) },
    });
    const host = await mountWorkspace();
    const textarea = host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    if (!textarea) throw new Error('missing community chat composer');

    textarea.value = '123@';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();
    await vi.advanceTimersByTimeAsync(230);
    await flushAsync();
    expect(mocks.searchMembers).toHaveBeenCalledWith({ roomSlug: 'general', q: '', limit: 10 });

    textarea.value = '123@薄';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();
    await vi.advanceTimersByTimeAsync(230);
    await flushAsync();

    expect(mocks.searchMembers).toHaveBeenCalledWith({ roomSlug: 'general', q: '薄', limit: 10 });
    expect(host.querySelector('.chat-mention-suggestions')).toBeNull();
    const suggestion = document.body.querySelector<HTMLButtonElement>('.chat-mention-suggestions__item');
    expect(suggestion?.textContent).toContain('薄荷糖');
    expect(document.body.querySelector('.chat-mention-suggestions__everyone')).toBeNull();
    suggestion?.click();
    await flushAsync();
    expect(host.querySelector('.community-composer__mentions')?.textContent).toContain('@薄荷糖');
    await vi.advanceTimersByTimeAsync(200);
    await flushAsync();
    expect(document.body.querySelector('.chat-mention-suggestions')).toBeNull();
    expect(textarea.value).toBe('123');

    textarea.value = '你好';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();
    host.querySelector<HTMLButtonElement>('.community-composer__send')?.click();
    await flushAsync();

    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '你好',
      mentionUserPublicIds: [userPublicId],
    });
  });

  it('Root 可在独立浮层选择所有人，普通提及字段保持为空并发送服务端权威标记', async () => {
    vi.useFakeTimers();
    mocks.user.role = 'root';
    mocks.sendMessage.mockResolvedValue({
      status: 200,
      data: {
        message: chatMessage({
          publicId: 'message-everyone',
          content: '请大家查看',
          isOwn: true,
          mentionEveryone: true,
        }),
      },
    });
    const host = await mountWorkspace({ access: { ...access, memberRole: 'admin', canManage: true } });
    const textarea = host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    if (!textarea) throw new Error('missing community chat composer');

    textarea.value = '@';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();

    const everyone = document.body.querySelector<HTMLButtonElement>('.chat-mention-suggestions__everyone');
    expect(everyone?.textContent).toContain('所有人');
    expect(everyone?.classList.contains('is-active')).toBe(false);
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await flushAsync();
    expect(everyone?.classList.contains('is-active')).toBe(true);
    everyone?.click();
    await flushAsync();
    expect(host.querySelector('.community-composer__mentions')?.textContent).toContain('@所有人');
    await vi.advanceTimersByTimeAsync(200);
    await flushAsync();
    expect(document.body.querySelector('.chat-mention-suggestions')).toBeNull();
    expect(textarea.value).toBe('');

    textarea.value = '请大家查看';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();
    host.querySelector<HTMLButtonElement>('.community-composer__send')?.click();
    await flushAsync();

    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '请大家查看',
      mentionEveryone: true,
    });
  });

  it('提及浮层首帧进入稳定加载态，搜索完成时不重建浮层', async () => {
    expect(workspaceSource).toContain(':global(.community-composer__mention-popover.b-popover-fade-enter-from)');
    expect(workspaceSource).toMatch(
      /\.community-composer__mention-popover\.b-popover-fade-leave-to\)[\s\S]*?transform:\s*none;/u,
    );
    vi.useFakeTimers();
    mocks.user.role = 'root';
    const request = deferred<{ status: number; data: { items: never[] } }>();
    mocks.searchMembers.mockReturnValueOnce(request.promise);
    const host = await mountWorkspace({ access: { ...access, memberRole: 'admin', canManage: true } });
    const textarea = host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    if (!textarea) throw new Error('missing community chat composer');

    textarea.value = '@';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();

    const panel = document.body.querySelector<HTMLElement>('.community-composer__mention-popover');
    expect(panel).not.toBeNull();
    expect(panel?.querySelector('.chat-mention-suggestions__loading')).not.toBeNull();

    await vi.advanceTimersByTimeAsync(220);
    await flushAsync();
    expect(mocks.searchMembers).toHaveBeenCalledWith({ roomSlug: 'general', q: '', limit: 10 });
    expect(document.body.querySelector('.community-composer__mention-popover')).toBe(panel);

    request.resolve({ status: 200, data: { items: [] } });
    await flushAsync();
    expect(document.body.querySelector('.community-composer__mention-popover')).toBe(panel);
    expect(panel?.querySelector('.chat-mention-suggestions__loading')).toBeNull();
    expect(panel?.querySelector('.chat-mention-suggestions__everyone')).not.toBeNull();
  });

  it('桌面表情浮层使用确定宽度，不被上传后的个人表情网格撑满视口', () => {
    expect(rawComposerSource).toContain('overlay-class-name="community-composer__expression-popover"');
    expect(rawComposerSource).toMatch(
      /\.community-composer__expression-popover\)\s*\{[\s\S]*?width:\s*var\(--ui-layout-360, 360px\);[\s\S]*?max-width:\s*calc\(100% - var\(--ui-space-16, 16px\)\);[\s\S]*?box-sizing:\s*border-box;/u,
    );
  });

  it.each(['success', 'failure'])('收藏表情只显示一个加载图标，%s 后恢复操作', async (outcome) => {
    const pending = deferred<void>();
    mocks.saveMessageSticker.mockImplementationOnce(async () => {
      await pending.promise;
      if (outcome === 'failure') throw new Error('fixture save failure');
      return { status: 200, data: { duplicate: false } };
    });
    mocks.getMessages.mockResolvedValue({
      data: {
        items: [
          chatMessage({
            messageKind: 'sticker',
            stickerSource: 'custom',
            canDelete: true,
            sticker: { source: 'custom', key: 'sticker-1', url: '/sticker.gif' },
          }),
        ],
        hasMore: false,
      },
    });
    const host = await mountWorkspace();
    const toolbar = host.querySelector<HTMLElement>('.community-message__actions')!;
    toolbar.querySelector<HTMLButtonElement>('.community-message__more')!.click();
    await flushAsync();
    const save = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find((button) =>
      button.textContent?.includes(zhCN.communityChat.sticker.saveAction),
    )!;
    expect(save).toBeTruthy();
    save.click();
    await flushAsync();
    expect(mocks.saveMessageSticker).toHaveBeenCalledTimes(1);
    expect(toolbar.querySelectorAll('.btn-spinner')).toHaveLength(1);
    expect(toolbar.querySelector('.community-message__more .btn-spinner')).not.toBeNull();
    expect(toolbar.querySelector('.community-message__like .btn-spinner')).toBeNull();
    expect(Array.from(toolbar.querySelectorAll('button')).every((button) => button.disabled)).toBe(true);
    pending.resolve();
    await flushAsync();
    expect(toolbar.querySelectorAll('.btn-spinner')).toHaveLength(0);
    expect(Array.from(toolbar.querySelectorAll('button')).every((button) => !button.disabled)).toBe(true);
  });

  it('点赞时只在点赞按钮显示加载图标', async () => {
    const pending = deferred<any>();
    mocks.toggleLike.mockReturnValueOnce(pending.promise);
    mocks.getMessages.mockResolvedValue({ data: { items: [chatMessage()], hasMore: false } });
    const host = await mountWorkspace();
    const toolbar = host.querySelector<HTMLElement>('.community-message__actions')!;
    toolbar.querySelector<HTMLButtonElement>('.community-message__like')!.click();
    await flushAsync();
    expect(toolbar.querySelectorAll('.btn-spinner')).toHaveLength(1);
    expect(toolbar.querySelector('.community-message__like .btn-spinner')).not.toBeNull();
    expect(toolbar.querySelector('.community-message__more .btn-spinner')).toBeNull();
    pending.resolve({ status: 200, data: { likedByMe: true, likeCount: 1 } });
    await flushAsync();
    expect(toolbar.querySelectorAll('.btn-spinner')).toHaveLength(0);
  });

  it('他人的自定义表情可从统一操作菜单收藏，纯表情操作栏锚定表情中部', () => {
    expect(workspaceSource).toContain("key: 'save-sticker'");
    expect(workspaceSource).toContain("chatMessage.messageKind === 'sticker'");
    expect(workspaceSource).toContain("chatMessage.stickerSource === 'custom'");
    expect(workspaceSource).toContain("action === 'save-sticker'");
    expect(workspaceSource).toContain("'is-sticker-only': messageIsStickerOnly(chatMessage)");
    expect(workspaceSource).toMatch(
      /\.community-message__primary\.is-sticker-only\s*\{[\s\S]*?align-items:\s*center;/u,
    );
  });

  it('提及关键词变化时立即废弃旧请求，防抖期间不回填旧成员', async () => {
    vi.useFakeTimers();
    const firstRequest = deferred<unknown>();
    const secondRequest = deferred<unknown>();
    mocks.searchMembers.mockReturnValueOnce(firstRequest.promise).mockReturnValueOnce(secondRequest.promise);
    const host = await mountWorkspace();
    const textarea = host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    if (!textarea) throw new Error('missing community chat composer');

    textarea.value = '@旧';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();
    await vi.advanceTimersByTimeAsync(220);
    await flushAsync();
    expect(mocks.searchMembers).toHaveBeenLastCalledWith({ roomSlug: 'general', q: '旧', limit: 10 });

    textarea.value = '@新';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();
    firstRequest.resolve({
      status: 200,
      data: {
        items: [
          {
            userPublicId: '11111111-1111-4111-8111-111111111111',
            communityId: 'ln_OLD222',
            displayName: '旧成员',
            avatar: '',
            frameId: null,
            level: 1,
            levelName: '新芽',
            role: 'member',
            reason: 'search',
          },
        ],
      },
    });
    await flushAsync();
    expect(document.body.textContent).not.toContain('旧成员');
    expect(document.body.querySelector('.chat-mention-suggestions__loading')).not.toBeNull();

    await vi.advanceTimersByTimeAsync(220);
    await flushAsync();
    expect(mocks.searchMembers).toHaveBeenLastCalledWith({ roomSlug: 'general', q: '新', limit: 10 });
    secondRequest.resolve({
      status: 200,
      data: {
        items: [
          {
            userPublicId: '22222222-2222-4222-8222-222222222222',
            communityId: 'ln_NEW222',
            displayName: '新成员',
            avatar: '',
            frameId: null,
            level: 2,
            levelName: '学徒',
            role: 'member',
            reason: 'search',
          },
        ],
      },
    });
    await flushAsync();
    expect(document.body.querySelector('.chat-mention-suggestions__item')?.textContent).toContain('新成员');
  });

  it('移动端个人表情库发送独立的自定义表情消息，草稿不混入图片或文字', async () => {
    mocks.bookmark.isMobile = true;
    const stickerPublicId = 'd9fa2cc6-d314-4709-a37f-05937916842b';
    mocks.getCustomStickers.mockResolvedValue({
      status: 200,
      data: {
        items: [
          {
            publicId: stickerPublicId,
            name: '我的表情',
            url: `/api/community-chat/stickers/${stickerPublicId}/content`,
            contentType: 'image/png',
            fileSize: 1024,
            width: 320,
            height: 240,
            createdAt: '2026-08-13T10:00:00.000Z',
          },
        ],
        maxCount: 40,
        maxBytes: 2 * 1024 * 1024,
        maxEdge: 4096,
        maxPixels: 8_000_000,
      },
    });
    mocks.sendMessage.mockResolvedValue({
      status: 200,
      data: {
        message: chatMessage({
          publicId: 'message-sticker',
          content: '',
          isOwn: true,
          messageKind: 'sticker',
          stickerSource: 'custom',
          stickerKey: stickerPublicId,
          sticker: {
            source: 'custom',
            key: stickerPublicId,
            url: `/api/community-chat/stickers/${stickerPublicId}/content`,
          },
        }),
      },
    });
    const host = await mountWorkspace();

    host
      .querySelector<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      )
      ?.click();
    await flushAsync();
    expect(
      host.querySelectorAll<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      ),
    ).toHaveLength(1);
    expect(host.querySelector('.chat-emoji-panel')).not.toBeNull();
    expect(host.querySelectorAll('.chat-expression-panel__tab')).toHaveLength(3);
    host
      .querySelector<HTMLButtonElement>(
        `.chat-expression-panel__tab[aria-label="${zhCN.communityChat.expression.customTab}"]`,
      )
      ?.click();
    await flushAsync();
    expect(mocks.getCustomStickers).toHaveBeenCalledTimes(1);
    host.querySelector<HTMLButtonElement>('.chat-sticker-panel__image')?.click();
    await flushAsync();

    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '',
      messageKind: 'sticker',
      stickerSource: 'custom',
      stickerKey: stickerPublicId,
    });
    expect(host.querySelector('.community-message__sticker.has-image img')).not.toBeNull();
    expect(host.querySelector('.chat-expression-panel')).toBeNull();
  });

  it('移动端纸灵面板发送版本化官方表情消息，不读取个人表情库', async () => {
    mocks.bookmark.isMobile = true;
    mocks.sendMessage.mockResolvedValue({
      status: 200,
      data: {
        message: chatMessage({
          publicId: 'message-official-sticker',
          content: '',
          isOwn: true,
          messageKind: 'sticker',
          stickerSource: 'official',
          stickerKey: 'paper-spirit-v3:laughing_tears',
          sticker: {
            source: 'official',
            key: 'paper-spirit-v3:laughing_tears',
            url: '/community-chat/stickers/paper-spirit-v3/laughing-tears.png',
          },
        }),
      },
    });
    const host = await mountWorkspace();

    host
      .querySelector<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      )
      ?.click();
    await flushAsync();
    host
      .querySelector<HTMLButtonElement>(
        `.chat-expression-panel__tab[aria-label="${zhCN.communityChat.expression.officialTab}"]`,
      )
      ?.click();
    await flushAsync();
    expect(host.querySelectorAll('.chat-official-sticker-panel__item')).toHaveLength(24);
    expect(mocks.getCustomStickers).not.toHaveBeenCalled();
    host.querySelector<HTMLButtonElement>('.chat-official-sticker-panel__item')?.click();
    await flushAsync();

    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '',
      messageKind: 'sticker',
      stickerSource: 'official',
      stickerKey: 'paper-spirit-v3:laughing_tears',
    });
    // 消息仍保存 PNG 规范地址，展示使用同名 WebP 副本。
    expect(host.querySelector<HTMLImageElement>('.community-message__sticker.has-image img')?.src).toContain(
      '/community-chat/stickers/paper-spirit-v3/laughing-tears.webp',
    );
    expect(host.querySelector('.chat-expression-panel')).toBeNull();
  });

  it('从 Emoji 内的笺团分类选择小表情后写入统一编辑事务，并支持撤销重做', async () => {
    mocks.bookmark.isMobile = true;
    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      )
      ?.click();
    await flushAsync();

    const emojiButton = host.querySelector<HTMLButtonElement>('.chat-emoji-panel__grid .b_btn');
    expect(emojiButton?.querySelector('img')?.getAttribute('src')).toBe(
      COMMUNITY_CHAT_INLINE_EMOJIS[0].assetPath.replace(/\.png$/, '.webp'),
    );
    emojiButton?.click();
    await flushAsync();

    expect(host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea')).toBeNull();
    expect(host.querySelector<HTMLImageElement>('.chat-composer-input__rich img')?.dataset.inlineEmojiToken).toBe(
      COMMUNITY_CHAT_INLINE_EMOJIS[0].token,
    );
    expect(host.querySelector('.chat-expression-panel')).toBeNull();

    host
      .querySelector<HTMLElement>('.chat-composer-input__rich')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }));
    await flushAsync();
    expect(host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea')?.value).toBe('');

    host
      .querySelector<HTMLTextAreaElement>('.community-composer__input textarea')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true, bubbles: true, cancelable: true }),
      );
    await flushAsync();
    expect(host.querySelector<HTMLImageElement>('.chat-composer-input__rich img')?.dataset.inlineEmojiToken).toBe(
      COMMUNITY_CHAT_INLINE_EMOJIS[0].token,
    );
  });

  it('个人表情面板可上传用户自己的图片，并立即加入账号表情库', async () => {
    mocks.bookmark.isMobile = true;
    const stickerPublicId = 'd9fa2cc6-d314-4709-a37f-05937916842b';
    mocks.uploadCustomSticker.mockResolvedValue({
      status: 200,
      data: {
        duplicate: false,
        sticker: {
          publicId: stickerPublicId,
          name: '',
          url: `/api/community-chat/stickers/${stickerPublicId}/content`,
          contentType: 'image/png',
          fileSize: 1024,
          width: 320,
          height: 240,
          createdAt: '2026-08-13T10:00:00.000Z',
        },
      },
    });
    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      )
      ?.click();
    await flushAsync();
    host
      .querySelector<HTMLButtonElement>(
        `.chat-expression-panel__tab[aria-label="${zhCN.communityChat.expression.customTab}"]`,
      )
      ?.click();
    await flushAsync();

    const customStickerInput = Array.from(
      document.body.querySelectorAll<HTMLInputElement>('.b-upload-native-input'),
    ).find((input) => !input.multiple);
    expect(customStickerInput).not.toBeNull();
    const file = new File(['sticker-bytes'], 'my-sticker.png', { type: 'image/png' });
    Object.defineProperty(customStickerInput, 'files', { configurable: true, value: [file] });
    customStickerInput?.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    expect(mocks.uploadCustomSticker).toHaveBeenCalledWith(file);
    expect(host.querySelector<HTMLImageElement>('.chat-sticker-panel__image img')?.src).toContain(stickerPublicId);
    expect(mocks.messageSuccess).toHaveBeenCalledWith(zhCN.communityChat.sticker.uploaded);
  });

  it('重复添加已有表情时保持原位置，不制造刷新前后的排序跳变', async () => {
    mocks.bookmark.isMobile = true;
    const firstPublicId = '91a8e525-aa42-4ad5-9d56-e60363f6068a';
    const duplicatePublicId = 'd9fa2cc6-d314-4709-a37f-05937916842b';
    const sticker = (publicId: string, name: string) => ({
      publicId,
      name,
      url: `/api/community-chat/stickers/${publicId}/content`,
      contentType: 'image/png',
      fileSize: 1024,
      width: 320,
      height: 240,
      createdAt: '2026-08-13T10:00:00.000Z',
    });
    mocks.getCustomStickers.mockResolvedValue({
      status: 200,
      data: {
        items: [sticker(firstPublicId, '最新'), sticker(duplicatePublicId, '已有')],
        maxCount: 40,
        maxBytes: 2 * 1024 * 1024,
        maxEdge: 4096,
        maxPixels: 8_000_000,
      },
    });
    mocks.uploadCustomSticker.mockResolvedValue({
      status: 200,
      data: { duplicate: true, sticker: sticker(duplicatePublicId, '已有') },
    });
    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      )
      ?.click();
    await flushAsync();
    host
      .querySelector<HTMLButtonElement>(
        `.chat-expression-panel__tab[aria-label="${zhCN.communityChat.expression.customTab}"]`,
      )
      ?.click();
    await flushAsync();

    const input = Array.from(document.body.querySelectorAll<HTMLInputElement>('.b-upload-native-input')).find(
      (item) => !item.multiple,
    );
    if (!input) throw new Error('missing custom sticker input');
    const original = new File(['duplicate'], 'duplicate.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { configurable: true, value: [original] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    const stickerPaths = Array.from(host.querySelectorAll<HTMLImageElement>('.chat-sticker-panel__image img')).map(
      (image) => image.getAttribute('src'),
    );
    expect(stickerPaths).toEqual([
      `/api/community-chat/stickers/${firstPublicId}/content`,
      `/api/community-chat/stickers/${duplicatePublicId}/content`,
    ]);
    expect(mocks.messageSuccess).toHaveBeenCalledWith(zhCN.communityChat.sticker.duplicate);
  });

  it('个人表情原图超限时先上传浏览器压缩后的文件', async () => {
    mocks.bookmark.isMobile = true;
    const stickerPublicId = 'd9fa2cc6-d314-4709-a37f-05937916842b';
    const compressed = new File(['compressed'], 'my-sticker.webp', { type: 'image/webp' });
    mocks.prepareSticker.mockResolvedValue({ file: compressed, compressed: true });
    mocks.uploadCustomSticker.mockResolvedValue({
      status: 200,
      data: {
        duplicate: false,
        sticker: {
          publicId: stickerPublicId,
          name: '',
          url: `/api/community-chat/stickers/${stickerPublicId}/content`,
          contentType: 'image/webp',
          fileSize: compressed.size,
          width: 320,
          height: 240,
          createdAt: '2026-08-13T10:00:00.000Z',
        },
      },
    });
    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      )
      ?.click();
    await flushAsync();
    host
      .querySelector<HTMLButtonElement>(
        `.chat-expression-panel__tab[aria-label="${zhCN.communityChat.expression.customTab}"]`,
      )
      ?.click();
    await flushAsync();

    const input = Array.from(document.body.querySelectorAll<HTMLInputElement>('.b-upload-native-input')).find(
      (item) => !item.multiple,
    );
    if (!input) throw new Error('missing custom sticker input');
    const original = new File(['original'], 'my-sticker.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { configurable: true, value: [original] });
    input?.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    expect(mocks.prepareSticker).toHaveBeenCalledWith(original, {
      maxBytes: 2 * 1024 * 1024,
      maxEdge: 4096,
      maxPixels: 8_000_000,
    });
    expect(mocks.uploadCustomSticker).toHaveBeenCalledWith(compressed);
    expect(mocks.messageSuccess).toHaveBeenCalledWith(zhCN.communityChat.sticker.compressedAndUploaded);
  });

  it('个人表情压缩后仍超过 2MB 时停止上传并给出明确提示', async () => {
    mocks.bookmark.isMobile = true;
    const stillTooLarge = new File(['compressed'], 'still-large.webp', { type: 'image/webp' });
    Object.defineProperty(stillTooLarge, 'size', { configurable: true, value: 2 * 1024 * 1024 + 1 });
    mocks.prepareSticker.mockResolvedValue({ file: stillTooLarge, compressed: true });
    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      )
      ?.click();
    await flushAsync();
    host
      .querySelector<HTMLButtonElement>(
        `.chat-expression-panel__tab[aria-label="${zhCN.communityChat.expression.customTab}"]`,
      )
      ?.click();
    await flushAsync();

    const input = Array.from(document.body.querySelectorAll<HTMLInputElement>('.b-upload-native-input')).find(
      (item) => !item.multiple,
    );
    if (!input) throw new Error('missing custom sticker input');
    const original = new File(['original'], 'large.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { configurable: true, value: [original] });
    input?.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    expect(mocks.uploadCustomSticker).not.toHaveBeenCalled();
    expect(mocks.messageWarning).toHaveBeenCalledWith(zhCN.communityChat.sticker.compressedTooLarge);
  });

  it.each([
    [
      '服务端拒绝图片画面尺寸时显示用户可执行的提示',
      {
        code: 'ERR_BAD_REQUEST',
        response: {
          status: 400,
          data: {
            status: 400,
            msg: '自定义表情尺寸过大，请压缩后重试',
            data: { code: 'CUSTOM_STICKER_DIMENSIONS_INVALID' },
          },
        },
      },
      zhCN.communityChat.sticker.dimensionsTooLarge,
    ],
    [
      '网关拒绝上传且没有说明时显示表情上传失败，不用请求层的通用兜底',
      { code: 'ERR_BAD_REQUEST', message: zhCN.http.status423, response: { status: 413, data: '<html>413</html>' } },
      zhCN.communityChat.sticker.uploadFailed,
    ],
    [
      '没有响应时沿用请求层的网络提示',
      { code: 'NETWORK_ERROR', message: zhCN.http.networkUnstable },
      zhCN.http.networkUnstable,
    ],
  ])('个人表情上传失败：%s', async (_label, failure, expected) => {
    mocks.bookmark.isMobile = true;
    mocks.uploadCustomSticker.mockRejectedValue(failure);
    const host = await mountWorkspace();
    host
      .querySelector<HTMLButtonElement>(
        `.community-composer__attach[aria-label="${zhCN.communityChat.expression.action}"]`,
      )
      ?.click();
    await flushAsync();
    host
      .querySelector<HTMLButtonElement>(
        `.chat-expression-panel__tab[aria-label="${zhCN.communityChat.expression.customTab}"]`,
      )
      ?.click();
    await flushAsync();

    const input = Array.from(document.body.querySelectorAll<HTMLInputElement>('.b-upload-native-input')).find(
      (item) => !item.multiple,
    );
    if (!input) throw new Error('missing custom sticker input');
    const original = new File(['photo'], 'photo.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { configurable: true, value: [original] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    expect(mocks.messageError.mock.calls).toEqual([[expected]]);
  });

  it('支持上传安全图片并发送纯图片消息，同时提交新旧附件契约', async () => {
    mocks.sendMessage.mockResolvedValue({
      data: {
        message: chatMessage({
          publicId: 'message-image-1',
          content: '',
          isOwn: true,
          images: [
            {
              publicId: 'image-1',
              url: '/api/community-chat/images/image-1',
              contentType: 'image/png',
              fileSize: 12,
              width: 640,
              height: 480,
            },
          ],
        }),
      },
    });
    const host = await mountWorkspace();
    expect(host.querySelector('.community-composer__surface .community-composer__input')).not.toBeNull();
    expect(host.querySelector('.community-composer__surface .community-composer__toolbar')).not.toBeNull();
    const imageButton = host.querySelector<HTMLButtonElement>(
      `.community-composer__attach[aria-label="${zhCN.communityChat.attachment.add}"]`,
    );
    expect(imageButton?.textContent?.trim()).toBe('');
    expect(imageButton?.getAttribute('aria-label')).toBe(zhCN.communityChat.attachment.add);
    const file = new File(['image-bytes'], 'photo.png', { type: 'image/png' });
    const fileInput = document.body.querySelector<HTMLInputElement>('.b-upload-native-input');
    expect(fileInput).not.toBeNull();
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput?.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    expect(mocks.uploadImage).toHaveBeenCalledWith(
      'general',
      file,
      expect.objectContaining({ signal: expect.any(AbortSignal), onProgress: expect.any(Function) }),
    );
    expect(host.querySelector('.community-composer__image img')).not.toBeNull();
    const sendButton = host.querySelector<HTMLButtonElement>('.community-composer__send');
    expect(sendButton?.textContent?.trim()).toBe(zhCN.communityChat.sendAction);
    expect(sendButton?.getAttribute('aria-label')).toBe(zhCN.communityChat.sendAction);
    expect(sendButton?.disabled).toBe(false);
    sendButton?.click();
    await flushAsync();

    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '',
      imagePublicIds: ['image-1'],
      attachmentRefs: [{ kind: 'image', publicId: 'image-1' }],
    });
    await vi.waitFor(() =>
      expect(
        host.querySelector('[data-message-public-id="message-image-1"] .community-message__image img'),
      ).not.toBeNull(),
    );
  });

  it.each([false, true])('图文在发送中和确认后共用同一条消息，另带普通文件=%s', async (withFile) => {
    const request = deferred<any>();
    mocks.sendMessage.mockReturnValueOnce(request.promise);
    const images = ['one', 'two'].map((name) => ({
      localId: `image-${name}`,
      publicId: `image-${name}`,
      kind: 'image' as const,
      fileName: `${name}.png`,
      fileType: 'image/png',
      fileSize: 12,
      url: `/api/community-chat/images/${name}`,
      availability: 'available' as const,
      expiresAt: null,
      state: 'ready' as const,
      progress: 100,
    }));
    const file = {
      localId: 'file-1',
      publicId: 'file-1',
      kind: 'file' as const,
      fileName: 'notes.txt',
      fileType: 'text/plain',
      fileSize: 12,
      availability: 'available' as const,
      expiresAt: null,
      state: 'ready' as const,
      progress: 100,
    };
    const host = await mountWorkspace();
    const draft = getCommunityChatDraftSession('user-1:user', 'general');
    draft.text = '这是两张截图的说明';
    draft.pendingAttachments = withFile ? [images[0], file, images[1]] : images;
    await flushAsync();
    host.querySelector<HTMLButtonElement>('.community-composer__send')?.click();

    await vi.waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledOnce());
    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '这是两张截图的说明',
      imagePublicIds: images.map((image) => image.publicId),
      attachmentRefs: (withFile ? [images[0], file, images[1]] : images).map(({ kind, publicId }) => ({ kind, publicId })),
      ...(withFile ? { splitAttachments: true, groupTextWithImages: true } : {}),
    });
    const pending = host.querySelectorAll('[data-message-public-id^="pending-"]');
    expect(pending).toHaveLength(withFile ? 2 : 1);
    expect(pending[0].textContent).toContain('这是两张截图的说明');
    expect(pending[0].querySelectorAll('.chat-attachments__image')).toHaveLength(2);
    if (withFile) expect(pending[1].textContent).toContain('notes.txt');

    const message = chatMessage({
      publicId: 'confirmed-combined',
      content: '这是两张截图的说明',
      isOwn: true,
      attachments: images,
      ...(withFile ? { batchId: 'confirmed-combined' } : {}),
    });
    request.resolve({ data: withFile ? {
      messages: [message, chatMessage({
        publicId: 'confirmed-file',
        content: '',
        isOwn: true,
        batchId: 'confirmed-combined',
        attachments: [file],
      })],
    } : { message } });
    await vi.waitFor(() => {
      const confirmed = host.querySelector('[data-message-public-id="confirmed-combined"]');
      expect(confirmed?.textContent).toContain('这是两张截图的说明');
      expect(confirmed?.querySelectorAll('.chat-attachments__image')).toHaveLength(2);
      expect(host.querySelectorAll('[data-message-public-id^="pending-"]')).toHaveLength(0);
    });
  });

  it('普通文件进入统一队列并只通过 attachmentRefs 发送，保留名称、类型和大小', async () => {
    mocks.sendMessage.mockResolvedValue({
      data: {
        message: chatMessage({
          publicId: 'message-file-1',
          content: '',
          isOwn: true,
          attachments: [
            {
              publicId: 'file-1',
              kind: 'file',
              fileName: 'notes.txt',
              fileType: 'text/plain',
              fileSize: 12,
              availability: 'available',
              expiresAt: '2099-09-04T10:00:00.000Z',
            },
          ],
        }),
      },
    });
    const host = await mountWorkspace();
    const file = new File(['plain-notes'], 'notes.txt', { type: 'text/plain' });
    const fileInput = document.body.querySelector<HTMLInputElement>('.b-upload-native-input[multiple]');
    if (!fileInput) throw new Error('missing attachment input');
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    expect(mocks.uploadFile).toHaveBeenCalledWith(
      'general',
      file,
      expect.objectContaining({ signal: expect.any(AbortSignal), onProgress: expect.any(Function) }),
    );
    expect(host.textContent).toContain('notes.txt');
    expect(host.querySelector('.chat-pending-attachment.is-ready')).not.toBeNull();

    host.querySelector<HTMLButtonElement>('.community-composer__send')?.click();
    await flushAsync();
    expect(mocks.sendMessage).toHaveBeenCalledWith('general', {
      clientRequestId: 'request-fixed-0001',
      content: '',
      attachmentRefs: [{ kind: 'file', publicId: 'file-1' }],
    });
    await vi.waitFor(() => expect(host.textContent).toContain('notes.txt'));
  });

  it('待发送附件正在移除时禁用发送，避免绑定和丢弃请求竞争', async () => {
    const discardRequest = deferred<any>();
    mocks.discardFile.mockReturnValueOnce(discardRequest.promise);
    const host = await mountWorkspace();
    const file = new File(['plain-notes'], 'remove-me.txt', { type: 'text/plain' });
    const fileInput = document.body.querySelector<HTMLInputElement>('.b-upload-native-input[multiple]');
    if (!fileInput) throw new Error('missing attachment input');
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    const sendButton = host.querySelector<HTMLButtonElement>('.community-composer__send');
    expect(sendButton?.disabled).toBe(false);
    host
      .querySelector<HTMLButtonElement>('.chat-pending-attachment.is-ready .chat-pending-attachment__remove')
      ?.click();
    await nextTick();

    expect(mocks.discardFile).toHaveBeenCalledWith('file-1');
    expect(sendButton?.disabled).toBe(true);
    sendButton?.click();
    expect(mocks.sendMessage).not.toHaveBeenCalled();

    discardRequest.resolve({ status: 200, data: { publicId: 'file-1', discarded: true } });
    await flushAsync();
    expect(host.textContent).not.toContain('remove-me.txt');
    expect(sendButton?.disabled).toBe(true);
  });

  it('上传中的附件可取消；迟到的上传结果会立即丢弃而不会重新进入草稿', async () => {
    const uploadRequest = deferred<any>();
    mocks.uploadFile.mockReturnValueOnce(uploadRequest.promise);
    const host = await mountWorkspace();
    const file = new File(['plain-notes'], 'cancel-me.txt', { type: 'text/plain' });
    const fileInput = document.body.querySelector<HTMLInputElement>('.b-upload-native-input[multiple]');
    if (!fileInput) throw new Error('missing attachment input');
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await flushAsync();

    const uploadOptions = mocks.uploadFile.mock.calls[0][2];
    expect(uploadOptions.signal.aborted).toBe(false);
    host
      .querySelector<HTMLButtonElement>('.chat-pending-attachment.is-uploading .chat-pending-attachment__remove')
      ?.click();
    await flushAsync();
    expect(uploadOptions.signal.aborted).toBe(true);
    expect(host.textContent).not.toContain('cancel-me.txt');

    uploadRequest.resolve({
      publicId: 'file-cancelled',
      kind: 'file',
      fileName: 'cancel-me.txt',
      fileType: 'text/plain',
      fileSize: file.size,
      availability: 'available',
      expiresAt: '2099-09-04T10:00:00.000Z',
    });
    await flushAsync();
    expect(mocks.discardFile).toHaveBeenCalledWith('file-cancelled');
    expect(host.textContent).not.toContain('cancel-me.txt');
  });

  it('普通账号仍只接收前 4 张图片，Root 可一次添加更多图片', async () => {
    let sequence = 0;
    mocks.uploadImage.mockImplementation(async () => {
      sequence += 1;
      return {
        status: 200,
        data: {
          publicId: `image-limit-${sequence}`,
          url: `/api/community-chat/images/image-limit-${sequence}`,
          contentType: 'image/png',
          fileSize: 12,
          width: 640,
          height: 480,
        },
      };
    });
    const files = Array.from(
      { length: 5 },
      (_, index) => new File([`image-${index}`], `photo-${index}.png`, { type: 'image/png' }),
    );

    const memberHost = await mountWorkspace({ access: { ...access, filesEnabled: false } });
    const uploadSelector = `.community-composer__attach[aria-label="${zhCN.communityChat.image.add}"]`;
    expect(memberHost.querySelector(uploadSelector)?.getAttribute('aria-description')).toContain('最多 4 张');
    const memberFileInput = Array.from(document.body.querySelectorAll<HTMLInputElement>('.b-upload-native-input')).find(
      (item) => item.multiple,
    );
    if (!memberFileInput) throw new Error('missing member chat image input');
    Object.defineProperty(memberFileInput, 'files', { configurable: true, value: files });
    memberFileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(mocks.uploadImage).toHaveBeenCalledTimes(4));
    await flushAsync();

    expect(memberHost.querySelectorAll('.chat-pending-attachment')).toHaveLength(4);
    expect(mocks.messageWarning).toHaveBeenCalledWith('每条消息最多发送 4 张图片');

    cleanup?.();
    cleanup = undefined;
    clearCommunityChatDraftMemory();
    mocks.user.id = 'root-1';
    mocks.user.role = 'root';
    mocks.uploadImage.mockClear();
    sequence = 0;
    const rootHost = await mountWorkspace({
      access: { ...access, filesEnabled: false, canManage: true, memberRole: 'admin', imageAttachmentLimit: null },
    });
    const rootUpload = rootHost.querySelector<HTMLButtonElement>(uploadSelector);
    expect(rootUpload?.getAttribute('aria-description')).toContain('张数不限');
    const rootFileInput = Array.from(document.body.querySelectorAll<HTMLInputElement>('.b-upload-native-input')).find(
      (item) => item.multiple,
    );
    if (!rootFileInput) throw new Error('missing root chat image input');
    Object.defineProperty(rootFileInput, 'files', { configurable: true, value: files });
    rootFileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(mocks.uploadImage).toHaveBeenCalledTimes(5));
    await flushAsync();

    expect(rootHost.querySelectorAll('.chat-pending-attachment')).toHaveLength(5);
    expect(rootUpload?.disabled).toBe(false);
  });

  it.each(['', '一起看看'])('移动端点图片预览，按是否有文字选择消息操作入口（%s）', async (content) => {
    mocks.bookmark.isMobile = true;
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            content,
            images: [
              {
                publicId: 'image-mobile-viewer-1',
                url: '/api/community-chat/images/image-mobile-viewer-1',
                contentType: 'image/png',
                fileSize: 12,
                width: 640,
                height: 480,
              },
            ],
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    const host = await mountWorkspace();

    host.querySelector<HTMLButtonElement>('.community-message__image')?.click();
    await flushAsync();

    expect(document.body.querySelector('.mobile-page-actions')).toBeNull();
    expect(document.body.querySelector<HTMLImageElement>('.fullscreen-preview .preview-image')?.src).toContain(
      '/api/community-chat/images/image-mobile-viewer-1',
    );
    document.body.querySelector<HTMLButtonElement>('.header-close-btn')?.click();
    await vi.waitFor(() => expect(document.body.querySelector('.fullscreen-preview')).toBeNull());
    const more = host.querySelector<HTMLButtonElement>('.community-message__mobile-actions');
    expect(Boolean(more)).toBe(!content);
    const trigger = content ? host.querySelector<HTMLElement>('.community-message__content') : more;
    trigger?.click();
    await flushAsync();
    expect(document.body.querySelector('.mobile-page-actions')?.textContent).toContain(zhCN.communityChat.replyAction);
    if (!content) expect(document.body.querySelector('.mobile-page-actions')?.textContent).toContain('下载 image-1.png');
  });

  it('PC 端点击聊天图片直接进入统一查看器，并启用缩放、旋转和下载能力', async () => {
    mocks.getMessages.mockResolvedValueOnce({
      data: {
        roomSlug: 'general',
        items: [
          chatMessage({
            images: [
              {
                publicId: 'image-viewer-1',
                url: '/api/community-chat/images/image-viewer-1',
                contentType: 'image/png',
                fileSize: 12,
                width: 640,
                height: 480,
              },
              {
                publicId: 'image-viewer-2',
                url: '/api/community-chat/images/image-viewer-2',
                contentType: 'image/webp',
                fileSize: 16,
                width: 720,
                height: 1280,
              },
            ],
          }),
        ],
        hasMore: false,
        nextBefore: null,
        focusPublicId: null,
        hasNewer: false,
      },
    });
    const host = await mountWorkspace();

    host.querySelector<HTMLButtonElement>('.community-message__image')?.click();
    await flushAsync();

    expect(document.body.querySelector('.fullscreen-preview')).not.toBeNull();
    expect(document.body.querySelector<HTMLImageElement>('.fullscreen-preview .preview-image')?.src).toContain(
      '/api/community-chat/images/image-viewer-1',
    );
    expect(document.body.textContent).not.toContain('使用方向键切换图片');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await flushAsync();
    expect(document.body.querySelector<HTMLImageElement>('.fullscreen-preview .preview-image')?.src).toContain(
      '/api/community-chat/images/image-viewer-2',
    );
  });

  it('可在输入框直接粘贴图片并保留普通文本粘贴的浏览器默认行为', async () => {
    const host = await mountWorkspace();
    const textarea = host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    const file = new File(['clipboard-image'], 'clipboard.png', { type: 'image/png' });
    const imagePaste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(imagePaste, 'clipboardData', {
      configurable: true,
      value: {
        getData: () => '',
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }],
        files: [file],
      },
    });
    textarea?.dispatchEvent(imagePaste);
    await flushAsync();

    expect(imagePaste.defaultPrevented).toBe(true);
    expect(mocks.uploadImage).toHaveBeenCalledWith(
      'general',
      file,
      expect.objectContaining({ signal: expect.any(AbortSignal), onProgress: expect.any(Function) }),
    );
    expect(host.querySelector('.community-composer__image img')).not.toBeNull();

    const textPaste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(textPaste, 'clipboardData', {
      configurable: true,
      value: { items: [], files: [], getData: () => '' },
    });
    textarea?.dispatchEvent(textPaste);
    expect(textPaste.defaultPrevented).toBe(false);
  });

  it('空草稿保持单行紧凑高度，多行内容只在上限内自动增长', async () => {
    const host = await mountWorkspace();
    const textarea = host.querySelector<HTMLTextAreaElement>('.community-composer__input textarea');
    expect(textarea).not.toBeNull();
    if (!textarea) throw new Error('missing community chat composer');
    expect(textarea.rows).toBe(1);
    expect(textarea.style.height).toBe('42px');

    Object.defineProperty(textarea, 'scrollHeight', { configurable: true, value: 88 });
    textarea.value = '第一行\n第二行\n第三行';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();
    expect(textarea.style.height).toBe('88px');
    expect(textarea.style.overflowY).toBe('hidden');

    Object.defineProperty(textarea, 'scrollHeight', { configurable: true, value: 180 });
    textarea.value += '\n第四行';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await flushAsync();
    expect(textarea.style.height).toBe('112px');
    expect(textarea.style.overflowY).toBe('auto');
  });

  it('拖入图片时显示明确投放态，松开后进入同一安全上传链路', async () => {
    const host = await mountWorkspace();
    const surface = host.querySelector<HTMLElement>('.community-composer__surface');
    const file = new File(['dropped-image'], 'dropped.webp', { type: 'image/webp' });
    const dataTransfer = { types: ['Files'], files: [file], dropEffect: 'none' };
    const dragEnter = new Event('dragenter', { bubbles: true, cancelable: true });
    Object.defineProperty(dragEnter, 'dataTransfer', { configurable: true, value: dataTransfer });
    surface?.dispatchEvent(dragEnter);
    await nextTick();

    expect(host.textContent).toContain(zhCN.communityChat.attachment.dropHint);
    expect(surface?.classList.contains('is-drag-active')).toBe(true);

    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { configurable: true, value: dataTransfer });
    surface?.dispatchEvent(drop);
    await flushAsync();

    expect(drop.defaultPrevented).toBe(true);
    expect(mocks.uploadImage).toHaveBeenCalledWith(
      'general',
      file,
      expect.objectContaining({ signal: expect.any(AbortSignal), onProgress: expect.any(Function) }),
    );
    expect(surface?.classList.contains('is-drag-active')).toBe(false);
    expect(host.textContent).not.toContain(zhCN.communityChat.attachment.dropHint);
  });

  it('屏蔽操作先展示明确确认，确认后按消息公有 ID 屏蔽作者', async () => {
    const host = await mountWorkspace();
    host.querySelector<HTMLButtonElement>('.community-message__more')!.click();
    await flushAsync();

    const blockButton = Array.from(document.body.querySelectorAll<HTMLButtonElement>('.b-action-menu-panel button'))
      .filter((button) => button.textContent?.includes('屏蔽该成员'))
      .at(-1);
    expect(blockButton, document.body.textContent || '').toBeTruthy();
    blockButton?.click();
    await flushAsync();

    expect(mocks.alert).toHaveBeenCalledTimes(1);
    const alertConfig = mocks.alert.mock.calls[0][0];
    expect(alertConfig.content).toContain('薄荷');
    const confirm = alertConfig.footer.find((item: any) => item.type === 'danger');
    confirm.function();
    await flushAsync();

    expect(mocks.blockAuthor).toHaveBeenCalledWith('message-1');
    expect(mocks.messageSuccess).toHaveBeenCalledWith('已屏蔽 薄荷');
  });
});
