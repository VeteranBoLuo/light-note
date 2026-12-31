import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch, type Ref } from 'vue';
import {
  getDirectMessages,
  readDirectMessage,
  type DirectMessage,
  type DirectPage,
  type DirectRecall,
  type DirectPeer,
} from '@/api/communityDirectApi';
import { useCommunityChatUnread } from './useCommunityChatUnread';
import {
  getDirectReadingAnchor,
  rememberDirectReadingAnchor,
  type CommunityChatReadingAnchor,
} from './useCommunityChatDraftMemory';
import {
  MESSAGE_PAGINATION_EDGE_PX,
  STRICT_BOTTOM_EPSILON_PX,
  useCommunityChatViewportController,
} from './useCommunityChatViewportController';
import { useChatRestingRead } from './useChatRestingRead';

type Range = { before?: string; after?: string; around?: string };
export function useDirectTimeline(
  identityKey: string,
  peerId: string,
  viewport: Ref<HTMLElement | null>,
  content: Ref<HTMLElement | null>,
  realtime: () => boolean,
  onUnavailable?: (id: string, item: DirectMessage | undefined, deleted: boolean) => void,
) {
  const unread = useCommunityChatUnread();
  const peer = ref<DirectPeer>(),
    items = ref<DirectMessage[]>([]),
    hasOlder = ref(false),
    historical = ref(false);
  const busy = ref(false),
    failed = ref(false),
    selected = ref(''),
    atBottom = ref(true),
    distanceFromBottom = ref(0);
  // 只看最新消息是否已在眼前，不代表用户要跟随后续消息。
  const atLatestEnd = computed(() => !historical.value && distanceFromBottom.value <= STRICT_BOTTOM_EPSILON_PX);
  let active = false,
    mounted = false,
    reading = false,
    lastSeen = '',
    queued = false;
  const recalls = new Map<string, string>();
  const serverTime = ref<number>();
  const deletedMessageIds = new Set<string>();
  let poll: number | undefined, timer: number | undefined, request: AbortController | undefined;
  const visible = () => active && document.visibilityState === 'visible';
  const messageViewport = useCommunityChatViewportController({
    element: viewport,
    contentElement: content,
    messageAttribute: 'data-message',
    isLatestWindow: () => !historical.value,
    onMetrics(metrics) {
      distanceFromBottom.value = metrics.distanceFromBottom;
      atBottom.value = messageViewport.isAtLatestBottom();
      if (atBottom.value) void acknowledge();
    },
  });
  const followingLatest = computed(() => messageViewport.getIntent() === 'follow-latest');
  const { scrollToLatest: scrollEnd, handleUserScrollIntent: onUserScrollIntent } = messageViewport;
  let navigation = 0;
  let sendNavigation = 0;

  function onScroll() {
    const { scrollingUp, scrollingDown, distanceFromBottom } = messageViewport.handleScroll();
    if (scrollingUp && !atBottom.value) navigation++;
    if (scrollingDown && historical.value && !busy.value && distanceFromBottom <= MESSAGE_PAGINATION_EDGE_PX) {
      const after = items.value.at(-1)?.publicId;
      if (after) void load({ after });
    }
  }
  useChatRestingRead(
    () => !busy.value && atLatestEnd.value && !atBottom.value && items.value.length > 0,
    () => void acknowledge(true),
  );
  async function acknowledge(rested = false) {
    if (!visible() || busy.value || reading || !(rested || messageViewport.isAtLatestBottom())) return;
    const through = items.value[items.value.length - 1]?.publicId;
    if (!through || through === lastSeen) return;
    reading = true;
    try {
      const response = await readDirectMessage(peerId, through);
      if (response.status === 200 && response.data?.readThrough === through) {
        lastSeen = through;
        if (visible()) void unread.refreshAfterDirectRead(peerId);
      }
    } catch {
      /* The next synchronization retries the same monotonic cursor. */
    } finally {
      reading = false;
    }
    if (visible() && lastSeen === through && items.value[items.value.length - 1]?.publicId !== through)
      void acknowledge();
  }
  function mergeLatest(page: DirectPage, preserve: boolean) {
    const overlap = items.value.findIndex((m) => m.publicId === page.items[0]?.publicId);
    // 最新一页已越过阅读窗口时走现有历史翻页，不把有缺口的两段拼到一起。
    if (
      preserve && overlap < 0 && page.hasOlder && items.value.length && page.items.length &&
      !page.items.some((item) => item.publicId === items.value[0].publicId)
    ) {
      historical.value = true;
      return;
    }
    if (overlap < 0) {
      items.value = page.items;
      hasOlder.value = page.hasOlder;
    } else {
      items.value = [...items.value.slice(0, overlap), ...page.items];
      if (overlap === 0) hasOlder.value = page.hasOlder;
    }
    const latestRead = items.value.reduce((last, m, i) => (m.isOwn && m.read ? i : last), -1);
    for (let i = 0; i < latestRead; i++) if (items.value[i].isOwn) items.value[i].read = true;
  }
  function visibleMessages(messages: DirectMessage[]) {
    if (!deletedMessageIds.size && !recalls.size) return messages;
    return messages
      .filter((item) => !deletedMessageIds.has(item.publicId))
      .map((item) => {
        const recalledAt = recalls.get(item.publicId);
        if (recalledAt) {
          return {
            publicId: item.publicId, isOwn: item.isOwn, createdAt: item.createdAt, recalledAt,
            content: '', attachments: [], reply: null,
          };
        }
        const reply = item.reply;
        if (!reply || (!deletedMessageIds.has(reply.publicId) && !recalls.has(reply.publicId))) return item;
        return {
          ...item,
          reply: {
            publicId: reply.publicId, status: 'unavailable', content: '', authorName: '', hasImages: false,
          },
        };
      });
  }
  // 后台刷新时也更新已加载的历史页，同时阻止较早的分页响应重新显示原文。
  function applyRecalls(changes: DirectRecall[], deletedIds: string[] = []) {
    const added = changes.filter(({ publicId }) => !recalls.has(publicId));
    const removed = deletedIds.filter((id) => !deletedMessageIds.has(id));
    if (!added.length && !removed.length) return;
    const anchor = messageViewport.shouldFollowLatest() ? null : messageViewport.captureMessageViewportAnchor();
    for (const { publicId, recalledAt } of added) {
      recalls.set(publicId, recalledAt);
      onUnavailable?.(publicId, items.value.find((item) => item.publicId === publicId), false);
    }
    for (const id of removed) {
      deletedMessageIds.add(id);
      if (selected.value === id) selected.value = '';
      onUnavailable?.(id, items.value.find((item) => item.publicId === id), true);
    }
    items.value = visibleMessages(items.value);
    void nextTick(() => {
      if (!active) return;
      if (anchor) messageViewport.restoreReadingAnchor(anchor);
      else messageViewport.reconcileGeometry({ immediateFollow: true });
    });
  }
  function removeMessage(publicId: string) {
    applyRecalls([], [publicId]);
  }
  async function load(
    range: Range = {},
    background = false,
    restore?: CommunityChatReadingAnchor,
  ): Promise<boolean | undefined> {
    if (!active || (background && !visible())) return;
    if (background && request) {
      queued = true;
      return;
    }
    request?.abort();
    const current = new AbortController();
    const navigationAtStart = navigation;
    request = current;
    busy.value = true;
    const el = viewport.value;
    const height = el?.scrollHeight || 0,
      top = el?.scrollTop || 0;
    const previousTail = items.value[items.value.length - 1]?.publicId;
    try {
      const params = serverTime.value ? { ...range, recallsSince: serverTime.value } : range;
      const response = await getDirectMessages(peerId, params, {
        signal: current.signal,
        activity: background ? 'background' : 'incremental',
      });
      if (current.signal.aborted) return;
      const data = response.data as DirectPage;
      if (response.status !== 200 || !data?.peer || !Array.isArray(data.items))
        throw Object.assign(new Error(), { status: response.status });
      if (data.serverTime) serverTime.value = data.serverTime;
      if (data.refreshRequired) {
        const saved = messageViewport.shouldFollowLatest() ? null : messageViewport.captureMessageViewportAnchor();
        serverTime.value = undefined;
        items.value = [];
        return saved ? load({ around: saved.publicId }, false, saved) : load();
      }
      const changes = new Map((data.recalls || []).map((entry) => [entry.publicId, entry]));
      for (const { publicId, recalledAt } of data.items) {
        if (recalledAt) changes.set(publicId, { publicId, recalledAt });
      }
      applyRecalls([...changes.values()], data.deletedIds);
      const page = { ...data, items: visibleMessages(data.items) };
      if (restore && !page.items.some((item) => item.publicId === restore.publicId)) return loadLatestAfterMissingAnchor();
      peer.value = page.peer;
      failed.value = false;
      const latest = !range.around && !range.before && !range.after;
      if (historical.value && items.value.length && (background || (latest && navigationAtStart !== navigation))) return;
      // 恢复阅读位置后，后台刷新可能在当前消息之前补入更早的记录。
      const anchor = background && !messageViewport.shouldFollowLatest()
        ? messageViewport.captureMessageViewportAnchor()
        : null;
      if (range.before) {
        messageViewport.preservePosition();
        const seen = new Set(items.value.map((m) => m.publicId));
        items.value = [...page.items.filter((m) => !seen.has(m.publicId)), ...items.value];
        hasOlder.value = page.hasOlder;
      } else if (range.after) {
        const seen = new Set(items.value.map((m) => m.publicId));
        items.value.push(...page.items.filter((m) => !seen.has(m.publicId)));
        historical.value = page.hasNewer && page.items.length > 0;
      } else if (range.around) {
        messageViewport.preservePosition();
        items.value = page.items;
        hasOlder.value = page.hasOlder;
        historical.value = page.hasNewer;
        selected.value = restore ? '' : range.around;
      } else {
        if (!background) selected.value = '';
        historical.value = false;
        mergeLatest(page, background && !messageViewport.shouldFollowLatest());
      }
      await nextTick();
      if (current.signal.aborted || !active || !viewport.value) return;
      if (range.before) {
        messageViewport.applyScrollTop(top + viewport.value.scrollHeight - height);
      } else if (range.after) {
        messageViewport.syncPosition();
      } else if (restore || anchor) {
        messageViewport.restoreReadingAnchor(restore || anchor);
      } else if (range.around) {
        viewport.value
          .querySelector('[data-message="' + CSS.escape(range.around) + '"]')
          ?.scrollIntoView({ block: 'center' });
        messageViewport.syncPosition();
      } else if (!background || !previousTail) {
        await scrollEnd();
      } else {
        messageViewport.reconcileGeometry({ immediateFollow: true });
      }
      return true;
    } catch (err: any) {
      if (current.signal.aborted) return;
      const status = Number(err?.status || err?.response?.status);
      if (restore && status === 400) return loadLatestAfterMissingAnchor();
      if (range.around && status === 400) return false;
      if ((!background && !range.after) || [401, 403, 404].includes(status)) {
        failed.value = true;
        peer.value = undefined;
        items.value = [];
      }
    } finally {
      if (request === current) {
        request = undefined;
        busy.value = false;
        onScroll();
        if (queued) {
          queued = false;
          schedule();
        }
      }
    }
  }
  function loadLatestAfterMissingAnchor() {
    rememberDirectReadingAnchor(identityKey, peerId, null);
    return load();
  }
  function schedule() {
    if (!visible() || timer !== undefined) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      void load({}, true);
    }, 120);
  }
  function locate(id: string) {
    navigation++;
    return load({ around: id });
  }
  function beginSend() {
    sendNavigation = navigation;
  }
  function sent(messages: DirectMessage[]) {
    if (!active) return;
    const follow = sendNavigation === navigation;
    if (historical.value) {
      if (follow) void load();
      return;
    }
    const currentIds = new Set(items.value.map((item) => item.publicId));
    items.value.push(...visibleMessages(messages).filter((item) => !currentIds.has(item.publicId)));
    if (follow) {
      selected.value = '';
      void scrollEnd();
    }
    schedule();
  }
  function activate() {
    if (active) return;
    active = true;
    messageViewport.start();
    const anchor = getDirectReadingAnchor(identityKey, peerId);
    if (anchor) void load({ around: anchor.publicId }, false, anchor);
    else void load();
    poll = window.setInterval(schedule, realtime() ? 60_000 : 8_000);
  }
  function deactivate() {
    if (!active) return;
    if (peer.value && items.value.length && viewport.value) {
      const anchor = messageViewport.shouldFollowLatest() ? null : messageViewport.captureMessageViewportAnchor();
      rememberDirectReadingAnchor(identityKey, peerId, anchor);
    }
    active = false;
    messageViewport.stop();
    request?.abort();
    queued = false;
    window.clearInterval(poll);
    window.clearTimeout(timer);
    timer = undefined;
  }
  watch(unread.directRevision, schedule);
  onMounted(() => {
    mounted = true;
    activate();
    document.addEventListener('visibilitychange', schedule);
  });
  onActivated(() => {
    if (mounted) activate();
  });
  onDeactivated(deactivate);
  onBeforeUnmount(() => {
    deactivate();
    document.removeEventListener('visibilitychange', schedule);
  });
  return {
    peer, items, busy, failed, hasOlder, historical, atBottom, atLatestEnd, followingLatest, selected, onScroll, onUserScrollIntent,
    scrollEnd, load, locate, beginSend, sent, removeMessage, applyRecalls, serverTime,
  };
}
