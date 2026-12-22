import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  COMMUNITY_CHAT_ATTACHMENT_MAX_COUNT,
  COMMUNITY_CHAT_ATTACHMENT_PENDING_HOURS,
  COMMUNITY_CHAT_ATTACHMENT_MAX_TOTAL_BYTES,
} from '@lightnote/shared/community-chat-attachments';
import {
  COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE,
  communityChatInlineEmojiLogicalLength,
  countCommunityChatInlineEmojis,
} from '@lightnote/shared/community-chat-inline-emojis';
import {
  discardCommunityChatFile,
  uploadCommunityChatFile,
  type CommunityChatAttachment,
  type CommunityChatMessageReply,
  type CommunityChatPendingAttachment,
  type CommunityChatSticker,
} from '@/api/communityChatApi';
import Alert from '@/components/base/BasicComponents/BModal/Alert';
import message from '@/components/base/BasicComponents/BMessage/BMessage';
import { COMMUNITY_CHAT_REEDIT_WINDOW_MS, useChatReeditImages } from './useChatReeditImages';
import { getDirectMessages, recallDirectMessage, sendDirectMessage, type DirectMessage, type DirectRecall } from '@/api/communityDirectApi';
import { requestUuid } from '@/utils/requestUuid';
import { useCommunityChatUnread } from './useCommunityChatUnread';

type StickerSelection = Pick<CommunityChatSticker, 'source' | 'key'>;

interface Draft {
  content: string;
  files: (CommunityChatAttachment & { failed?: boolean })[];
  requestId: string;
  reply?: CommunityChatMessageReply;
  stickerRequest?: StickerSelection & { requestId: string; replyToPublicId?: string };
}

interface DraftSession {
  key: string;
  peerId: string;
  draft: Draft;
  sending: boolean;
  uploading: boolean;
  error: string;
}

const emptyDraft = (): Draft => ({ content: '', files: [], requestId: '' });

function restoreDraft(key: string): Draft {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null');
    return data && typeof data.content === 'string' && Array.isArray(data.files) ? data : emptyDraft();
  } catch {
    return emptyDraft();
  }
}

function persistDraft(session: DraftSession) {
  try {
    if (session.draft.content || session.draft.files.length || session.draft.reply || session.draft.stickerRequest) {
      sessionStorage.setItem(session.key, JSON.stringify(session.draft));
    } else {
      sessionStorage.removeItem(session.key);
    }
  } catch {
    // Storage can be disabled. The active draft still works in memory.
  }
}

export function useDirectChatComposer(options: {
  owner: Readonly<Ref<string>>;
  peerId: Readonly<Ref<string>>;
  canPost: Readonly<Ref<boolean>>;
  filesEnabled: Readonly<Ref<boolean>>;
  mobile: Readonly<Ref<boolean>>;
  onRecalled?: (recall: DirectRecall) => void;
  onRestored?: () => void;
  onSending?: () => void;
  onSent: (peerId: string, messages: DirectMessage[]) => void;
}) {
  const { t } = useI18n();
  const unread = useCommunityChatUnread();
  const active = shallowRef<DraftSession>();
  const pending = new Map<string, DraftSession>();
  // Uploads and sends retain their initiating draft while the shared input switches to another conversation.
  const uploads = new Set<AbortController>();
  const dragDepth = shallowRef(0);
  let mounted = true;
  const recallingId = ref('');
  let restoring = false;
  let clockOffset = 0;
  function syncClock(time: number) {
    clockOffset = time - Date.now();
  }
  const { sentImages, cacheReeditImages, pruneImages } = useChatReeditImages();
  const recalled = ref(new Map<string, {
    key: string; text: string; reply?: CommunityChatMessageReply; imageIds: string[]; expiresAt: number;
  }>());
  function pruneRecalled() {
    const now = Date.now();
    pruneImages(now);
    for (const [id, snapshot] of recalled.value) {
      if (snapshot.expiresAt <= now) recalled.value.delete(id);
    }
  }
  const clock = window.setInterval(pruneRecalled, 5000);
  watch(options.owner, () => {
    sentImages.value.clear();
    recalled.value.clear();
  }, { flush: 'sync' });

  function recall(item: DirectMessage) {
    const session = active.value;
    if (!item.isOwn || item.recalledAt || !session || recallingId.value) return;
    if (item.recallDeadlineAt && Date.parse(item.recallDeadlineAt) < Date.now() + clockOffset) {
      message.warning(t('communityChat.recall.expiredHint'));
      return;
    }
    Alert.alert({
      title: t('communityChat.recall.confirmTitle'),
      content: t('communityChat.recall.confirmDescription'),
      okText: t('communityChat.recall.confirmAction'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => {
        if (mounted && active.value === session && !recallingId.value) void confirmRecall(item, session);
      },
    });
  }

  async function confirmRecall(item: DirectMessage, session: DraftSession) {
    recallingId.value = item.publicId;
    const owner = options.owner.value;
    const imageIds = item.attachments.filter((a) => a.kind === 'image').map((a) => a.publicId);
    const originals = imageIds.map((publicId) => ({ publicId, sourceFile: sentImages.value.get(publicId)?.file }));
    try {
      const { status, data } = await recallDirectMessage(session.peerId, item.publicId);
      if (!mounted || owner !== options.owner.value) return;
      if (status !== 200 || data?.publicId !== item.publicId || !data.recalledAt) {
        message.error(t(data?.code === 'MESSAGE_RECALL_EXPIRED' ? 'communityChat.recall.expiredHint' : 'communityChat.recall.failed'));
        return;
      }
      const expiresAt = Date.now() + COMMUNITY_CHAT_REEDIT_WINDOW_MS + Date.parse(data.recalledAt) - Date.parse(data.serverTime);
      if (expiresAt > Date.now() && (item.content || originals.some((image) => image.sourceFile))) {
        cacheReeditImages(originals, expiresAt);
        recalled.value.set(item.publicId, {
          key: session.key, text: item.content, imageIds, expiresAt,
          reply: item.reply ? { ...item.reply } : undefined,
        });
      }
      if (active.value?.key === session.key) {
        options.onRecalled?.(data);
        message.success(t('communityChat.recall.success'));
      }
      void unread.refresh({ afterCurrent: true });
    } catch (error: any) {
      if (!mounted || active.value !== session) return;
      const code = error?.response?.data?.data?.code || error?.data?.code;
      message.error(t(code === 'MESSAGE_RECALL_EXPIRED' ? 'communityChat.recall.expiredHint' : 'communityChat.recall.failed'));
    } finally {
      recallingId.value = '';
    }
  }

  function canReedit(item: DirectMessage) {
    const snapshot = recalled.value.get(item.publicId);
    return Boolean(snapshot && snapshot.key === active.value?.key && snapshot.expiresAt > Date.now() &&
      (snapshot.text || snapshot.imageIds.some((id) => sentImages.value.has(id))));
  }

  function reedit(item: DirectMessage) {
    pruneRecalled();
    const session = active.value;
    const snapshot = recalled.value.get(item.publicId);
    if (!session || !snapshot || !canReedit(item) || !options.canPost.value || restoring) return;
    const { draft } = session;
    if (session.sending || session.uploading || (snapshot.imageIds.length && (draft.files.length || !options.filesEnabled.value))) {
      message.warning(t('communityChat.recall.finishDraft'));
      return;
    }
    const previous = JSON.stringify(draft);
    const current = () => mounted && active.value === session && session.draft === draft &&
      options.canPost.value && (!snapshot.imageIds.length || options.filesEnabled.value) &&
      !session.sending && !session.uploading && JSON.stringify(draft) === previous && canReedit(item);
    const restore = async () => {
      if (restoring || !current()) return;
      let reply = snapshot.reply;
      if (reply?.status === 'active') {
        restoring = true;
        try {
          const response = await getDirectMessages(session.peerId, { around: reply.publicId });
          if (response.status !== 200) throw Object.assign(new Error(), { status: response.status });
          const target = response.data?.items?.find((m: DirectMessage) => m.publicId === reply?.publicId);
          if (!target || target.recalledAt) reply = undefined;
        } catch (error: any) {
          if (![400, 404].includes(error?.response?.status || error?.status)) {
            if (current()) message.error(t('communityChat.messagesLoadFailed'));
            return;
          }
          reply = undefined;
        } finally {
          restoring = false;
        }
      } else reply = undefined;
      if (!current()) return;
      if (!reply && snapshot.reply) message.warning(t('communityChat.replyUnavailable'));
      const images = snapshot.imageIds.flatMap((id) => {
        const file = sentImages.value.get(id)?.file;
        return file ? [file] : [];
      });
      if (images.length !== snapshot.imageIds.length) message.warning(t('communityChat.recall.missingImages'));
      if (!images.length && !snapshot.text) return;
      draft.content = snapshot.text;
      draft.reply = reply;
      draft.requestId = '';
      delete draft.stickerRequest;
      session.error = '';
      persistDraft(session);
      if (images.length) void upload(images);
      options.onRestored?.();
    };
    if (!draft.content && !draft.reply) return void restore();
    Alert.alert({
      title: t('communityChat.recall.replaceTitle'),
      content: t('communityChat.recall.replaceDescription'),
      okText: t('communityChat.recall.replaceAction'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => void restore(),
    });
  }
  watch(
    [options.owner, options.peerId],
    ([owner, peerId]) => {
      dragDepth.value = 0;
      if (!owner || !peerId) {
        active.value = undefined;
        return;
      }
      const key = 'community:direct:draft:' + owner + ':' + peerId;
      active.value = pending.get(key) ?? reactive({
        key, peerId, draft: restoreDraft(key), sending: false, uploading: false, error: '',
      });
    },
    { immediate: true, flush: 'sync' },
  );

  const content = computed(() => active.value?.draft.content || '');
  const reply = computed(() => active.value?.draft.reply);
  const sending = computed(() => Boolean(active.value?.sending));
  const uploading = computed(() => Boolean(active.value?.uploading));
  const error = computed(() => active.value?.error || '');
  const length = computed(() => communityChatInlineEmojiLogicalLength(content.value));
  const inlineEmojiCount = computed(() => countCommunityChatInlineEmojis(content.value));
  // 仅当前输入框持有预览 URL，草稿持久化不包含 File 或本地地址。
  const previews = ref(new Map<string, string>());
  watch(() => active.value?.draft.files.map((file) => file.publicId), (ids, _, onCleanup) => {
    const urls = new Map<string, string>();
    for (const id of ids || []) {
      const source = sentImages.value.get(id)?.file;
      if (source && /^image\/(jpeg|png|webp|gif|avif|bmp)$/i.test(source.type) && URL.createObjectURL) {
        urls.set(id, URL.createObjectURL(source));
      }
    }
    previews.value = urls;
    onCleanup(() => urls.forEach((url) => URL.revokeObjectURL(url)));
  });
  const files = computed<CommunityChatPendingAttachment[]>(() =>
    (active.value?.draft.files || []).map((file) => ({
      ...file, localId: file.publicId, state: file.failed ? 'failed' : 'ready', progress: file.failed ? 0 : 100,
      ...(!file.failed && previews.value.has(file.publicId) && { kind: 'image', url: previews.value.get(file.publicId) }),
    })),
  );
  const canSend = computed(() =>
    options.canPost.value && !sending.value && !uploading.value && length.value <= 2000 &&
    inlineEmojiCount.value <= COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE &&
    files.value.every((file) => file.state === 'ready') &&
    Boolean(content.value.trim() || files.value.length) && (!files.value.length || options.filesEnabled.value),
  );
  const uploadOptions = computed(() =>
    options.filesEnabled.value
      ? {
          label: t('communityChat.attachment.add'),
          hint: t(options.mobile.value ? 'communityChat.attachment.inputHintMobile' : 'communityChat.attachment.inputHint'),
          dropHint: t('communityChat.attachment.dropHint'),
          disabled: !options.canPost.value || sending.value || uploading.value,
          loading: uploading.value,
        }
      : undefined,
  );
  watch(options.canPost, (canPost) => {
    if (!canPost) dragDepth.value = 0;
  });

  function changeText(value: string) {
    const session = active.value;
    if (!session || session.sending || !options.canPost.value || session.draft.content === value) return;
    session.draft.content = value;
    session.draft.requestId = '';
    session.error = '';
    persistDraft(session);
  }

  function setReply(target?: CommunityChatMessageReply) {
    const session = active.value;
    if (!session || session.sending || (target && !options.canPost.value)) return;
    if (session.draft.reply?.publicId === target?.publicId) return;
    session.draft.reply = target;
    delete session.draft.stickerRequest;
    session.draft.requestId = '';
    persistDraft(session);
  }

  function removeFile(id: string) {
    const session = active.value;
    if (!session || session.sending || !options.canPost.value) return;
    const file = session.draft.files.find((item) => item.publicId === id);
    if (!file) return;
    sentImages.value.delete(id);
    session.draft.files = session.draft.files.filter((file) => file.publicId !== id);
    session.draft.requestId = '';
    persistDraft(session);
    if (!file.failed) void discardCommunityChatFile(id).catch(() => undefined);
  }

  function retryFile(id: string) {
    const source = sentImages.value.get(id)?.file;
    if (!source) return message.warning(t('communityChat.recall.missingImages'));
    void upload([source], id);
  }

  async function upload(selected: File[], retryId?: string) {
    const session = active.value;
    if (!session || !selected.length || uploadOptions.value?.disabled !== false) return;
    if (retryId && !session.draft.files.some((file) => file.failed && file.publicId === retryId)) return;
    const bytes = session.draft.files.reduce((total, file) => total + file.fileSize, 0) +
      selected.reduce((total, file) => total + file.size, 0);
    if (!retryId && (session.draft.files.length + selected.length > COMMUNITY_CHAT_ATTACHMENT_MAX_COUNT ||
        bytes > COMMUNITY_CHAT_ATTACHMENT_MAX_TOTAL_BYTES)) {
      session.error = t('communityDirect.filesTooLarge');
      return;
    }
    const owner = options.owner.value;
    const controller = new AbortController();
    uploads.add(controller);
    pending.set(session.key, session);
    session.uploading = true;
    session.error = '';
    try {
      for (const file of selected) {
        let attachment: CommunityChatAttachment & { failed?: boolean };
        try {
          attachment = await uploadCommunityChatFile('general', file, { signal: controller.signal });
        } catch {
          if (controller.signal.aborted || owner !== options.owner.value) break;
          session.error = t('communityDirect.fileFailed');
          if (retryId) break;
          attachment = {
            publicId: requestUuid(), kind: 'file', fileName: file.name, fileType: file.type, fileSize: file.size,
            availability: 'available', expiresAt: null, failed: true,
          };
        }
        const index = retryId ? session.draft.files.findIndex((item) => item.publicId === retryId) : session.draft.files.length;
        if (controller.signal.aborted || owner !== options.owner.value || index < 0) {
          if (!attachment.failed) await discardCommunityChatFile(attachment.publicId).catch(() => undefined);
          break;
        }
        if (retryId) sentImages.value.delete(retryId);
        if (attachment.failed || file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name)) {
          cacheReeditImages([{ publicId: attachment.publicId, sourceFile: file }], Date.now() + COMMUNITY_CHAT_ATTACHMENT_PENDING_HOURS * 3600_000);
        }
        session.draft.files[index] = attachment;
        session.draft.requestId = '';
        persistDraft(session);
      }
    } finally {
      session.uploading = false;
      pending.delete(session.key);
      uploads.delete(controller);
    }
  }

  async function send(sticker?: StickerSelection) {
    const session = active.value;
    if (!session || !options.canPost.value || session.sending || session.uploading) return;
    if (!sticker && !canSend.value) return;
    const owner = options.owner.value;
    const replyToPublicId = session.draft.reply?.publicId;
    let requestId: string;
    if (sticker) {
      const previous = session.draft.stickerRequest;
      requestId = previous?.source === sticker.source && previous.key === sticker.key && previous.replyToPublicId === replyToPublicId
        ? previous.requestId
        : requestUuid();
      session.draft.stickerRequest = { source: sticker.source, key: sticker.key, requestId, replyToPublicId };
    } else {
      requestId = session.draft.requestId || requestUuid();
      session.draft.requestId = requestId;
    }
    // 普通消息和表情各有重试号，但共享引用。重进会话后，两者都可能已换成新请求。
    const textId = session.draft.requestId;
    const stickerId = session.draft.stickerRequest?.requestId;
    const matchingDraft = () => {
      const draft = mounted ? session.draft : restoreDraft(session.key);
      if (draft.requestId !== textId || draft.stickerRequest?.requestId !== stickerId) return;
      return draft;
    };
    persistDraft(session);
    pending.set(session.key, session);
    session.sending = true;
    session.error = '';
    try {
      options.onSending?.();
      const content = sticker ? '' : session.draft.content;
      const fileIds = sticker ? [] : session.draft.files.map((file) => file.publicId);
      const hasText = Boolean(content.trim());
      const splitAttachments = fileIds.length + Number(hasText) > 1;
      const response = await sendDirectMessage(session.peerId, {
        content,
        clientRequestId: requestId,
        fileIds,
        ...(splitAttachments ? { splitAttachments: true } : {}),
        ...(hasText && fileIds.length ? { groupTextWithImages: true } : {}),
        replyToPublicId,
        ...(sticker ? { messageKind: 'sticker', stickerSource: sticker.source, stickerKey: sticker.key } : {}),
      });
      const sentMessages = Array.isArray(response.data?.messages)
        ? (response.data.messages as DirectMessage[])
        : response.data?.publicId ? [response.data as DirectMessage] : null;
      if (response.status !== 200 || !sentMessages) throw new Error();
      if (mounted && owner === options.owner.value && fileIds.length) {
        for (const item of sentMessages) {
          const images = (item.attachments || []).filter((a) => a.kind === 'image').map(({ publicId }) => ({
            publicId, sourceFile: sentImages.value.get(publicId)?.file,
          }));
          const deadline = Date.parse(item.recallDeadlineAt || '');
          cacheReeditImages(images, Number.isFinite(deadline) ? deadline - clockOffset : Date.now() + COMMUNITY_CHAT_REEDIT_WINDOW_MS);
        }
      }
      const draft = matchingDraft();
      if (sticker && draft) {
        delete draft.stickerRequest;
        if (replyToPublicId && draft.reply?.publicId === replyToPublicId) {
          delete draft.reply;
          draft.requestId = '';
        }
        persistDraft({ ...session, draft });
      } else if (draft) {
        const cleared = { ...emptyDraft(), stickerRequest: draft.stickerRequest };
        if (mounted) session.draft = cleared;
        persistDraft({ ...session, draft: cleared });
      }
      if (mounted) {
        if (active.value === session) options.onSent(session.peerId, sentMessages);
        void unread.refresh({ afterCurrent: true });
      }
    } catch (error: any) {
      const code = error?.response?.data?.data?.code || error?.data?.code;
      const draft = matchingDraft();
      if (code === 'DIRECT_REPLY_UNAVAILABLE' && replyToPublicId && draft?.reply?.publicId === replyToPublicId) {
        delete draft.reply;
        draft.requestId = '';
        delete draft.stickerRequest;
        persistDraft({ ...session, draft });
        session.error = t('communityChat.replyUnavailable');
      } else {
        session.error = t('communityDirect.failed');
      }
    } finally {
      session.sending = false;
      pending.delete(session.key);
    }
  }

  function onDragEnter(event: DragEvent) {
    if (uploadOptions.value?.disabled === false && event.dataTransfer?.types.includes('Files')) dragDepth.value++;
  }
  function onDragLeave() {
    dragDepth.value = Math.max(0, dragDepth.value - 1);
  }
  function onDragOver(event: DragEvent) {
    if (dragDepth.value && event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }
  function onDrop(event: DragEvent) {
    dragDepth.value = 0;
    if (event.dataTransfer) void upload(Array.from(event.dataTransfer.files));
  }
  function onPaste(event: ClipboardEvent) {
    if (event.clipboardData?.files.length && options.filesEnabled.value) {
      event.preventDefault();
      void upload(Array.from(event.clipboardData.files));
    }
  }

  onBeforeUnmount(() => {
    mounted = false;
    window.clearInterval(clock);
    recalled.value.clear();
    sentImages.value.clear();
    uploads.forEach((controller) => controller.abort());
  });
  return {
    content, reply, setReply, sending, uploading, error, length, inlineEmojiCount, files, canSend, uploadOptions,
    dragging: computed(() => dragDepth.value > 0),
    recall, recallingId, reedit, canReedit, retryFile, syncClock,
    changeText, removeFile, upload, send, onDragEnter, onDragLeave, onDragOver, onDrop, onPaste,
  };
}
