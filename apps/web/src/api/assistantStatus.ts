import { watch, type WatchStopHandle } from 'vue';
import useUserStore from '@/store/useUser';
import { getAdminContextToken } from '@/utils/authStorage';

// 与服务端字符串长度校验一致。禁止用原生 maxlength 截去用户末尾的限制语。
export const assistantTextLimits = { message: 8000, memory: 1000, instruction: 256, title: 200 } as const;

export type MaterialKey = { type: 'note' | 'bookmark' | 'file'; id: string };
type MaterialHit = MaterialKey & { title: string; excerpt?: string; revision?: number; point?: string };
export type Material = { title: string; ref: MaterialKey & { version: string; revision?: number } };

type Reminder = { local: string; timezone: string; offset: string };
const deliveries = ['pending', 'processing', 'skipped', 'paused', 'sent', 'failed', 'unknown', 'cancelled'] as const;
export type ReviewItem = {
  id: string;
  position: number;
  title: string;
  selected: false;
  beforeTitle?: string;
  shortenLimit?: 2048;
} & (
  | {
      kind: 'todo';
      list?: { id: string; name: string };
      dueAt?: string;
      timezone?: string;
      reminder?: Reminder;
      evidence?: { quote: string; source: number };
    }
  | { kind: 'bookmark'; url: string; saved: boolean; count: number; similar: boolean; source?: number | 'file' }
);
export interface Review {
  kind: 'review';
  decisionId: string;
  modeVersion: number;
  reviewHash: string;
  expiresAt: number;
  items: ReviewItem[];
  requireSelection?: true;
  previewOnly?: true;
  emptyGroup?: 'todos' | 'bookmarks';
  choice?: { title: string | null; targetIds: [string, string] };
}
export type ReviewAction =
  | { action: 'approve'; selectedIds: string[] }
  | { action: 'reject' }
  | { action: 'revise'; enableSelection: true }
  | { action: 'revise'; instruction: string }
  | { action: 'revise'; targetId: string }
  | { action: 'revise_ai'; itemId: string; personalTokenLimit: 2048 }
  | { action: 'revise'; itemId: string; listId: string | null }
  | { action: 'revise'; itemId: string; title: string }
  | { action: 'revise'; itemId: string; reminderQuote: string }
  | { action: 'retry_save' };
export interface ReviewForm {
  selected: string[];
  editing: string;
  instruction?: string;
  newTime?: string;
  title: string;
}
export interface AssistantSnapshot {
  requestId: string;
  taskId: string;
  taskVersion: number;
  stateVersion: number;
  state: 'running' | 'paused' | 'waiting' | 'completed' | 'stopped' | 'expired';
  usage: { charged: number; held: number; pending: boolean; memberUses?: number };
  retry?: Review;
  reason?: string;
  automatic?: true;
  reconciling?: true;
  excluded?: Array<{ position: number; reason: 'unselected' | 'already_saved' }>;
  receipts?: Array<{
    position: number;
    id: string;
    kind: 'todo' | 'bookmark';
    status: 'pending' | 'created' | 'duplicate' | 'name_conflict' | 'stopped';
    resourceId?: string;
    reminder?: Partial<Reminder> & { status: (typeof deliveries)[number] };
  }>;
  pending?:
    | Review
    | {
        kind: 'clarification';
        reason: 'scope' | 'time';
        pendingId: string;
        candidates?: MaterialHit[];
        supplement?: string;
      };
  result?:
    | { kind: 'answer'; text: string; memoryPreviewVersion?: number }
    | {
        kind: 'suggestions';
        team?: true;
        links?: Array<{ title: string; source: number; url: string }>;
        items: Array<{ title: string; quote: string; source: number; other?: true }>;
      }
    | {
        kind: 'materials';
        replySource?: Material['ref'];
        coverage: 'passages' | 'excerpts' | 'candidates';
        more: boolean;
        unresolved: boolean;
        items: MaterialHit[];
      }
    | {
        kind: 'todos';
        listId: string;
        listName: string;
        date: string;
        timeZone: string;
        refreshed: boolean;
        items: Array<{ id: string; title: string; dueAt: string }>;
      };
}

export function currentAccount() {
  const user = useUserStore();
  if (
    !user.id ||
    user.role === 'visitor' ||
    user.adminPreview ||
    user.visitorWorkspace ||
    user.adminContext?.id ||
    getAdminContextToken()
  )
    return '';
  return user.id;
}

function assistantHeaders(format: 'json' | 'stream' = 'json') {
  const headers: Record<string, string> = { Accept: format === 'stream' ? 'text/event-stream' : 'application/json' };
  try {
    const sid = localStorage.getItem('rememberedSid');
    if (sid) headers['X-Session-Id'] = sid;
  } catch {
    /* Cookie 会话仍可用 */
  }
  return headers;
}

// 只展示当前端能完整说明的影响。未识别的版本或条目不可降级为普通的“继续”。
const itemKeys = ['id', 'position', 'kind', 'title', 'selected', 'timezone', 'beforeTitle', 'shortenLimit'];
const todoKeys = [...itemKeys, 'reminder', 'evidence', 'dueAt', 'list'];
const bookmarkKeys = [...itemKeys, 'url', 'saved', 'count', 'similar', 'source'];
function validReminder(item: Partial<Reminder>) {
  return (
    !!item &&
    typeof item.local === 'string' &&
    /^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d:00$/.test(item.local) &&
    typeof item.offset === 'string' &&
    /^[+-]\d{2}:[0-5]\d$/.test(item.offset) &&
    typeof item.timezone === 'string' &&
    /^[A-Za-z][A-Za-z0-9_+./-]{0,63}$/.test(item.timezone)
  );
}
function orderedPosition(items: { position: number }[], index: number) {
  const n = items[index].position;
  return Number.isInteger(n) && n <= 120 && n > (index ? items[index - 1].position : 0);
}
function validReview(v: Review, retry = false) {
  return (
    v?.kind === 'review' &&
    typeof v.decisionId === 'string' &&
    !!v.decisionId &&
    /^[a-f0-9]{64}$/.test(v.reviewHash) &&
    Number.isSafeInteger(v.modeVersion) &&
    v.modeVersion > 0 &&
    Number.isSafeInteger(v.expiresAt) &&
    Array.isArray(v.items) &&
    v.items.length > 0 &&
    v.items.length <= 120 &&
    v.items.every(
      (i, index) =>
        i &&
        (retry ? orderedPosition(v.items, index) : i.position === index + 1) &&
        /^[a-f0-9]{64}$/.test(i.id) &&
        Object.keys(i).every((key) => (i.kind === 'todo' ? todoKeys : bookmarkKeys).includes(key)) &&
        i.selected === false &&
        typeof i.title === 'string' &&
        i.title.trim() &&
        (i.beforeTitle === undefined ||
          (typeof i.beforeTitle === 'string' &&
            i.beforeTitle.trim().length > 0 &&
            i.beforeTitle.length <= 200 &&
            v.requireSelection === true)) &&
        (i.shortenLimit === undefined ||
          (!retry &&
            !v.choice &&
            i.shortenLimit === 2048 &&
            (i.kind === 'todo' || (!i.saved && i.source !== 'file')))) &&
        ((i.kind === 'todo' &&
          (i.list === undefined ||
            (v.requireSelection === true &&
              i.list &&
              Object.keys(i.list).length === 2 &&
              typeof i.list.id === 'string' &&
              /^[a-zA-Z0-9_-]{1,36}$/.test(i.list.id) &&
              typeof i.list.name === 'string' &&
              i.list.name.trim().length > 0 &&
              i.list.name.length <= 80)) &&
          (i.dueAt === undefined ||
            (v.requireSelection === true &&
              i.reminder === undefined &&
              i.evidence === undefined &&
              typeof i.timezone === 'string' &&
              i.timezone.trim() &&
              typeof i.dueAt === 'string' &&
              /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]) 23:59:00$/.test(i.dueAt))) &&
          (i.evidence === undefined ||
            (!i.reminder &&
              i.evidence &&
              Object.keys(i.evidence).length === 2 &&
              Number.isSafeInteger(i.evidence.source) &&
              i.evidence.source >= 0 &&
              i.evidence.source <= 10 &&
              typeof i.evidence.quote === 'string' &&
              i.evidence.quote.trim().length > 0 &&
              i.evidence.quote.length <= 300)) &&
          (i.reminder === undefined ||
            (i.position === 1 &&
              v.items.slice(1).every((next) => next?.kind === 'bookmark' && next.source === undefined) &&
              validReminder(i.reminder) &&
              Object.keys(i.reminder).length === 3))) ||
          (i.kind === 'bookmark' &&
            (i.source === undefined ||
              i.source === 'file' ||
              (Number.isSafeInteger(i.source) && i.source >= 1 && i.source <= 10)) &&
            typeof i.saved === 'boolean' &&
            typeof i.similar === 'boolean' &&
            typeof i.url === 'string' &&
            /^https?:\/\//i.test(i.url) &&
            Number.isInteger(i.count) &&
            i.count > 0)),
    ) &&
    new Set(v.items.map((i) => i.id)).size === v.items.length &&
    (v.previewOnly === undefined || (!retry && v.previewOnly === true)) &&
    (v.emptyGroup === undefined || v.emptyGroup === 'todos' || v.emptyGroup === 'bookmarks') &&
    (v.requireSelection === undefined || v.requireSelection === true) &&
    (v.choice === undefined ||
      (!retry &&
        v.requireSelection === true &&
        v.choice &&
        Object.keys(v.choice).length === 2 &&
        (v.choice.title === null ||
          (typeof v.choice.title === 'string' && v.choice.title.trim().length > 0 && v.choice.title.length <= 200)) &&
        Array.isArray(v.choice.targetIds) &&
        v.choice.targetIds.length === 2 &&
        new Set(v.choice.targetIds).size === 2 &&
        v.choice.targetIds.every((id) => v.items.some((i) => i.id === id))))
  );
}
function validReplySource(ref: Material['ref'], coverage: string, items: MaterialHit[]) {
  return (
    coverage === 'passages' &&
    items.length > 0 &&
    ref.type === 'note' &&
    typeof ref.id === 'string' &&
    !!ref.id &&
    Number.isSafeInteger(ref.revision) &&
    typeof ref.version === 'string' &&
    Number.isFinite(Date.parse(ref.version)) &&
    items.every((i) => i.type === 'note' && i.id === ref.id && i.revision === ref.revision)
  );
}
function validClarification(p: Extract<AssistantSnapshot['pending'], { kind: 'clarification' }>) {
  if (typeof p.pendingId !== 'string' || !p.pendingId || !['scope', 'time'].includes(p.reason)) return false;
  if (!p.candidates) return p.candidates === undefined && p.supplement === undefined;
  return (
    p.reason === 'scope' &&
    Array.isArray(p.candidates) &&
    p.candidates.length > 0 &&
    p.candidates.length <= 16 &&
    p.candidates.every(
      (c) =>
        c && ['note', 'bookmark'].includes(c.type) && typeof c.id === 'string' && c.id && typeof c.title === 'string',
    ) &&
    new Set(p.candidates.map((c) => c.type + ':' + c.id)).size === p.candidates.length &&
    (p.supplement === undefined ||
      (typeof p.supplement === 'string' && !!p.supplement.trim() && p.supplement.length <= assistantTextLimits.message))
  );
}

function valid(value: unknown): value is AssistantSnapshot {
  const view = value as AssistantSnapshot;
  return (
    !!view &&
    typeof view.taskId === 'string' &&
    !!view.taskId &&
    Number.isSafeInteger(view.taskVersion) &&
    view.taskVersion > 0 &&
    Number.isSafeInteger(view.stateVersion) &&
    view.stateVersion > 0 &&
    ['running', 'paused', 'waiting', 'completed', 'stopped', 'expired'].includes(view.state) &&
    (view.usage?.memberUses === undefined ||
      (Number.isSafeInteger(view.usage.memberUses) && view.usage.memberUses >= 0)) &&
    (view.result === undefined || view.state === 'completed') &&
    (view.result?.kind !== 'materials' ||
      (Array.isArray(view.result.items) &&
        view.result.items.every(
          (i) =>
            i &&
            typeof i.title === 'string' &&
            (i.point === undefined ||
              (typeof i.point === 'string' &&
                i.point.trim() &&
                i.point.length <= 200 &&
                typeof i.excerpt === 'string' &&
                i.excerpt.trim())),
        ) &&
        (!view.result.replySource ||
          validReplySource(view.result.replySource, view.result.coverage, view.result.items)))) &&
    (view.result?.kind !== 'suggestions' ||
      (Array.isArray(view.result.items) &&
        view.result.items.length <= 20 &&
        (view.result.links === undefined ||
          (Array.isArray(view.result.links) &&
            view.result.links.length <= 100 &&
            view.result.links.every(
              (link) =>
                link &&
                Object.keys(link).length === 3 &&
                typeof link.title === 'string' &&
                link.title.trim() &&
                link.title.length <= 255 &&
                typeof link.url === 'string' &&
                /^https?:\/\//i.test(link.url) &&
                link.url.length <= 255 &&
                Number.isInteger(link.source) &&
                link.source >= 1 &&
                link.source <= 10,
            ))) &&
        view.result.items.every(
          (i) =>
            i &&
            Number.isInteger(i.source) &&
            (i.other === undefined || i.other === true) &&
            i.source >= 0 &&
            i.source <= 10 &&
            typeof i.quote === 'string' &&
            i.quote.trim() &&
            i.quote.length <= 300 &&
            typeof i.title === 'string' &&
            i.title.trim() &&
            i.title.length <= 200,
        ))) &&
    (view.pending === undefined ||
      (view.state === 'waiting' &&
        (view.pending?.kind === 'clarification' ? validClarification(view.pending) : validReview(view.pending)))) &&
    (view.automatic === undefined ||
      (view.automatic === true &&
        ['completed', 'stopped'].includes(view.state) &&
        view.receipts?.length === 1 &&
        ['created', 'duplicate', 'name_conflict'].includes(view.receipts[0]?.status))) &&
    (view.reconciling === undefined ||
      (view.reconciling === true && !view.pending && !view.result && !view.retry && !view.receipts)) &&
    (view.excluded === undefined ||
      (Array.isArray(view.excluded) &&
        Array.isArray(view.receipts) &&
        !view.automatic &&
        view.excluded.every(
          (entry, index, items) =>
            entry &&
            orderedPosition(items, index) &&
            ['already_saved', 'unselected'].includes(entry.reason) &&
            !view.receipts?.some((r) => r?.position === entry.position),
        ))) &&
    (view.receipts === undefined ||
      (Array.isArray(view.receipts) &&
        view.receipts.length > 0 &&
        !view.pending &&
        !view.result &&
        view.receipts.every(
          (item, index, items) =>
            item &&
            orderedPosition(items, index) &&
            ['bookmark', 'todo'].includes(item.kind) &&
            (item.reminder === undefined ||
              (item.kind === 'todo' &&
                item.status === 'created' &&
                item.reminder &&
                deliveries.includes(item.reminder.status) &&
                (item.reminder.status === 'unknown' || validReminder(item.reminder)))) &&
            (['created', 'pending', 'stopped'].includes(item.status) ||
              (item.kind === 'bookmark' && ['duplicate', 'name_conflict'].includes(item.status) && !item.resourceId)),
        ))) &&
    (view.retry === undefined ||
      (view.state === 'paused' &&
        validReview(view.retry, true) &&
        !!view.receipts &&
        view.receipts.filter((i) => i.status === 'pending').length === view.retry.items.length &&
        view.retry.items.every((i) =>
          view.receipts?.some(
            (r) => r.status === 'pending' && r.id === i.id && r.kind === i.kind && r.position === i.position,
          ),
        )))
  );
}

// 每个窗口持有一个观察者。切号、离开和重新订阅先清空旧内容，旧代次的结果和错误都不能影响新窗口。
export function createAssistantObserver(display: (view: AssistantSnapshot | null) => void) {
  let active: AbortController | undefined;
  let unwatch: WatchStopHandle | undefined;
  function stop() {
    unwatch?.();
    unwatch = undefined;
    active?.abort();
    active = undefined;
    document.removeEventListener('visibilitychange', visibility);
    display(null);
  }
  function visibility() {
    if (document.visibilityState === 'hidden') stop();
  }
  async function observe(requestId: string, format: 'json' | 'stream' = 'json', since?: number) {
    stop();
    const account = currentAccount();
    if (!account || document.visibilityState === 'hidden' || !/^[a-zA-Z0-9_-]{1,64}$/.test(requestId)) return;
    const controller = new AbortController();
    active = controller;
    unwatch = watch(currentAccount, stop, { flush: 'sync' });
    document.addEventListener('visibilitychange', visibility);
    const { signal } = controller;
    let last = 0;
    let taskId = '';
    function accept(raw: unknown, id?: string) {
      if (signal.aborted) return;
      if (
        currentAccount() !== account ||
        !valid(raw) ||
        raw.requestId !== requestId ||
        (taskId && taskId !== raw.taskId) ||
        (id !== undefined && id !== String(raw.stateVersion))
      )
        throw Error('ASSISTANT_SNAPSHOT_INVALID');
      if (raw.stateVersion <= last) return;
      // 请求返回的是全量，下发 7、7、6、9 时用 9 直接替换 7，不重放缺失的事件。
      taskId = raw.taskId;
      last = raw.stateVersion;
      display(raw);
    }
    try {
      const headers = assistantHeaders(format);
      const params = new URLSearchParams({ requestId, protocolVersion: '2' });
      if (since !== undefined && Number.isSafeInteger(since) && since > 0) params.set('since', String(since));
      const response = await fetch('/api/assistant/status?' + params, {
        signal,
        headers,
        credentials: 'include',
        cache: 'no-store',
      });
      if (signal.aborted) return;
      if (!response.ok) throw Error('ASSISTANT_UNAVAILABLE');
      if (format === 'json') return accept(await response.json());
      if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream'))
        throw Error('ASSISTANT_NO_STREAM');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (!signal.aborted) {
          const { value, done } = await reader.read();
          if (done || signal.aborted) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r/g, '');
          if (buffer.length > 256_000) throw Error('ASSISTANT_FRAME_INVALID');
          const frames = buffer.split('\n\n');
          buffer = frames.pop()!;
          for (const frame of frames) {
            if (frame.startsWith(':')) continue;
            const match = /^id: (\d+)\nevent: snapshot\ndata: (.+)$/.exec(frame);
            if (!match) throw Error('ASSISTANT_UNAVAILABLE');
            accept(JSON.parse(match[2]), match[1]);
          }
        }
        if (!last || buffer.trim()) throw Error('ASSISTANT_FRAME_INVALID');
      } finally {
        await reader.cancel().catch(() => {});
      }
    } catch {
      if (signal.aborted) return;
      stop();
      throw Error('ASSISTANT_UNAVAILABLE');
    }
  }
  return { observe, stop };
}

export type Mode = 'view_only' | 'request_approval' | 'auto_execute';
interface Basis {
  policyRevision: number;
  modeVersion: number;
  memoryVersion: number;
  topicVersion: number;
}
export interface AssistantWindow extends Basis {
  mode: Mode;
  effectiveMode?: Mode;
  automaticAvailable?: true;
  memory: string | null;
  before: number | null;
  turns: Array<
    Pick<AssistantSnapshot, 'requestId' | 'taskId' | 'taskVersion' | 'stateVersion' | 'state'> & {
      seq: number;
      messages: string[];
      modeVersion: number;
      memoryVersion: number | null;
      topicVersion: number;
    }
  >;
}
export type Setting =
  | { action: 'mode'; mode: Mode }
  | { action: 'save'; confirmed: true; text: string }
  | { action: 'delete' }
  | { action: 'forget'; taskId: string; taskVersion: number };

type Target = Pick<AssistantSnapshot, 'requestId' | 'taskId' | 'taskVersion'>;
export type ExtractionQuote = { unit: 'workshop' | 'tokens'; limit: number; ref: string };
export class ExtractionConfirmation extends Error {
  constructor(readonly quote: ExtractionQuote) {
    super('ASSISTANT_EXTRACTION_CONFIRM');
  }
}
type Command =
  | {
      path: 'turns';
      body: {
        requestId: string;
        text: string;
        timeZone: string;
        protocolVersion: 2;
        extractTodos?: true;
        extractionApproval?: ExtractionQuote;
        window: Basis & {
          intent: 'new' | 'reply' | 'switch';
          ignoreMemory: boolean;
          supportsAutomatic?: true;
          replyTo?: Omit<Target, 'requestId'>;
        };
        resources?: Material['ref'][];
        listIds?: string[];
      };
    }
  | {
      path: 'respond';
      body: Target & { commandId: string } & (
          | (ReviewAction & Pick<Review, 'decisionId' | 'reviewHash'> & { protocolVersion: 2 })
          | { action: 'continue' }
          | {
              action: 'clarify';
              pendingId: string;
              text: string;
              listId?: string;
              supportsAutomatic?: true;
            }
          | {
              action: 'clarify';
              pendingId: string;
              selection: MaterialKey;
              position: number;
              confirmSupplement?: true;
              allowContent?: true;
            }
          | { action: 'amend'; text: string; listId?: string }
        );
    }
  | { path: 'stop'; body: { requestId: string; commandId: string } & Partial<Target> };

// Commands are sent exactly once. The caller resolves a lost response via /status.
async function request(path: Command['path'] | 'entry' | 'material' | 'guide', signal: AbortSignal, body?: unknown) {
  const owner = currentAccount();
  if (!owner || signal.aborted || document.visibilityState === 'hidden') throw Error('ASSISTANT_UNAVAILABLE');
  const res = await fetch('/api/assistant/' + path, {
    method: body ? 'POST' : 'GET',
    signal,
    credentials: 'include',
    cache: 'no-store',
    headers: { ...assistantHeaders(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 429) throw Error('ASSISTANT_QUOTA');
  const data = await res.json();
  if (signal.aborted || currentAccount() !== owner) throw Error('ASSISTANT_UNAVAILABLE');
  if (path === 'turns' && res.status === 409 && data?.code === 'ASSISTANT_EXTRACTION_CONFIRM') {
    const q = data.quote;
    if (
      !q ||
      !Number.isSafeInteger(q.limit) ||
      q.limit <= 0 ||
      !(q.unit === 'tokens' || (q.unit === 'workshop' && q.limit === 1)) ||
      typeof q.ref !== 'string' ||
      !/^[a-f0-9]{64}$/u.test(q.ref)
    )
      throw Error('ASSISTANT_CONFLICT');
    throw new ExtractionConfirmation({ unit: q.unit, limit: q.limit, ref: q.ref });
  }
  if (!res.ok)
    throw Error(
      [400, 403, 404, 409].includes(res.status) || (res.status === 503 && data?.code === 'ASSISTANT_INVALID_RESULT')
        ? String(data?.code || 'ASSISTANT_UNAVAILABLE')
        : 'ASSISTANT_INTERRUPTED',
    );
  return data;
}

export const guideKeys = ['extract', 'today', 'links', 'explain', 'title'] as const;
export type GuideKey = (typeof guideKeys)[number];
export type GuideScene = { key: GuideKey; entry: 'assistant' | 'page'; confirm: boolean };
export async function assistantGuide(signal: AbortSignal): Promise<GuideScene[]> {
  const value = await request('guide', signal);
  if (!Array.isArray(value?.scenes)) throw Error('ASSISTANT_UNAVAILABLE');
  return guideKeys.flatMap((key) => {
    const entry = key === 'title' || key === 'explain' ? 'page' : 'assistant';
    const matches = value.scenes.filter((s: GuideScene) => s?.key === key);
    if (matches.length !== 1 || matches[0].entry !== entry || typeof matches[0].confirm !== 'boolean') return [];
    return [{ key, entry, confirm: matches[0].confirm } satisfies GuideScene];
  });
}

export async function assistantAvailable(signal: AbortSignal) {
  return (await request('entry', signal))?.available === true;
}

export async function selectMaterial(key: MaterialKey, policyRevision: number, signal: AbortSignal): Promise<Material> {
  const value = await request('material', signal, { type: key.type, id: key.id, policyRevision });
  if (
    value?.ref?.id !== key.id ||
    value.ref.type !== key.type ||
    !value.ref.version ||
    typeof value.title !== 'string' ||
    (key.type === 'file' && !/^[a-f0-9]{64}$/u.test(value.ref.version)) ||
    (key.type === 'note' && !Number.isSafeInteger(value.ref.revision))
  )
    throw Error('ASSISTANT_UNAVAILABLE');
  return value;
}

export async function sendAssistant(command: Command, signal: AbortSignal) {
  const view = await request(command.path, signal, command.body);
  if (
    !valid(view) ||
    view.requestId !== command.body.requestId ||
    ('taskId' in command.body && command.body.taskId && command.body.taskId !== view.taskId)
  )
    throw Error('ASSISTANT_INTERRUPTED');
  return view;
}

// 仅在窗口可见期间持有版本和身份，原话、历史、偏好不写浏览器缓存。变更只使用本次读取的版本。
export function createAssistantWindow(display: (value: AssistantWindow | null) => void) {
  let active: AbortController | undefined, unwatch: WatchStopHandle | undefined;
  let basis: Basis | undefined;
  let owner = '';
  function close() {
    unwatch?.();
    unwatch = undefined;
    active?.abort();
    active = undefined;
    basis = undefined;
    owner = '';
    document.removeEventListener('visibilitychange', visibility);
    display(null);
  }
  function visibility() {
    if (document.visibilityState === 'hidden') close();
  }
  async function load(before?: number) {
    close();
    const account = currentAccount();
    if (!account || document.visibilityState === 'hidden') return;
    owner = account;
    active = new AbortController();
    const signal = active.signal;
    unwatch = watch(currentAccount, close, { flush: 'sync' });
    document.addEventListener('visibilitychange', visibility);
    try {
      const res = await fetch('/api/assistant/window' + (before ? '?before=' + encodeURIComponent(before) : ''), {
        credentials: 'include',
        cache: 'no-store',
        headers: assistantHeaders(),
        signal,
      });
      if ([401, 403, 404].includes(res.status)) throw Error('ASSISTANT_DENIED');
      if (!res.ok) throw Error();
      const view: AssistantWindow = await res.json();
      if (signal.aborted) return;
      const { policyRevision, modeVersion, memoryVersion, topicVersion } = view;
      const received = { policyRevision, modeVersion, memoryVersion, topicVersion };
      if (
        currentAccount() !== account ||
        !Object.values(received).every((v) => Number.isSafeInteger(v) && v > 0) ||
        !['request_approval', 'view_only', 'auto_execute'].includes(view.mode) ||
        (view.automaticAvailable !== undefined && view.automaticAvailable !== true) ||
        (view.effectiveMode === 'auto_execute' && (view.mode !== 'auto_execute' || !view.automaticAvailable)) ||
        !Array.isArray(view.turns)
      )
        throw Error();
      basis = received;
      display(view);
    } catch (error) {
      if (signal.aborted) return;
      close();
      if (error instanceof Error && error.message === 'ASSISTANT_DENIED') throw error;
      throw Error('ASSISTANT_UNAVAILABLE');
    }
  }
  async function update(change: Setting) {
    if (!basis || !active || !owner || currentAccount() !== owner || document.visibilityState === 'hidden') {
      close();
      throw Error('ASSISTANT_UNAVAILABLE');
    }
    const body = JSON.stringify({ ...change, ...basis });
    const signal = active.signal;
    basis = undefined;
    display(null);
    try {
      const res = await fetch('/api/assistant/preferences', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { ...assistantHeaders(), 'Content-Type': 'application/json' },
        body,
        signal,
      });
      if (signal.aborted) return;
      if (!res.ok || (await res.json()).updated !== true)
        throw Error(res.status === 409 ? 'ASSISTANT_CONFLICT' : 'ASSISTANT_UNAVAILABLE');
    } catch (error) {
      if (signal.aborted) return;
      close();
      throw error;
    }
    if (!signal.aborted && owner === currentAccount()) await load();
  }
  return { load, update, close };
}
