import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { requestUuid } from '@/utils/requestUuid';
import {
  assistantTextLimits,
  createAssistantWindow,
  createAssistantObserver,
  sendAssistant,
  ExtractionConfirmation,
  type AssistantWindow,
  type AssistantSnapshot,
  type Material,
  type MaterialKey,
  type Setting,
  type ReviewAction,
  type ReviewForm,
} from '@/api/assistantStatus';

export function withExample(draft: string, example: string) {
  const separator = draft && !draft.endsWith('\n') ? '\n' : '';
  const next = draft + separator + example;
  return next.length <= assistantTextLimits.message ? next : null;
}

type Turn = AssistantWindow['turns'][number];
type Command = Parameters<typeof sendAssistant>[0];
export type Source =
  | { kind: 'list'; id: string; title: string }
  | ({ kind: 'material'; parent?: { taskId: string; taskVersion: number } } & Material);

const commandErrors = new Map([
  ['ASSISTANT_QUOTA', 'quota'],
  ['ASSISTANT_CONFLICT', 'conflict'],
  ['ASSISTANT_CONTEXT_LIMIT', 'tooLong'],
  ['ASSISTANT_TODO_INCOMPLETE', 'incomplete'],
  ['ASSISTANT_TODO_SCOPE', 'todoScope'],
  ['ASSISTANT_INVALID_RESULT', 'invalidResult'],
  ['ASSISTANT_MATERIAL_STALE', 'materialStale'],
  ['ASSISTANT_MATERIAL_STEP', 'invalidMaterialStep'],
  ['ASSISTANT_INVALID_INPUT', 'invalid'],
  ['MEMBERSHIP_DAILY_LIMIT', 'memberExhausted'],
  ['ASSISTANT_MEMBER_SCOPE', 'memberScope'],
  ['ASSISTANT_VIEW_ONLY', 'readOnlyCreate'],
  ['ASSISTANT_INDEPENDENT_ONLY', 'independentOnly'],
  ['ASSISTANT_EXTRACTION_UNAVAILABLE', 'extractScope'],
  ['ASSISTANT_FILE_SCOPE', 'fileScope'],
  ['ASSISTANT_REMINDER_PAST', 'reminder_past'],
  ['ASSISTANT_REMINDER_OFF', 'reminder_off'],
  ['ASSISTANT_CHANNEL_OFF', 'channel_off'],
  ['ASSISTANT_SCHEDULE_ERROR', 'schedule_error'],
]);

function target({ requestId, taskId, taskVersion }: AssistantSnapshot) {
  return { requestId, taskId, taskVersion };
}

export function useAssistant() {
  const visible = ref(false);
  const loading = ref(false);
  const sending = ref(false);
  const stopping = ref(false);
  const windowData = shallowRef<AssistantWindow | null>(null);
  const turns = shallowRef<Turn[]>([]);
  const snapshots = shallowRef<Record<string, AssistantSnapshot>>({});
  const activeId = ref('');
  const unresolved = ref('');
  const current = computed(() => snapshots.value[activeId.value]);
  const emptyForm = (): ReviewForm => ({ selected: [], editing: '', title: '' });
  const reviewForm = ref(emptyForm());
  const card = computed(() => {
    const task = current.value;
    const choice = task?.pending?.kind === 'review' ? task.pending : task?.retry;
    const meta = windowData.value;
    if (
      !choice ||
      (meta?.effectiveMode !== 'request_approval' && meta?.effectiveMode !== 'auto_execute') ||
      meta.mode === 'view_only' ||
      meta.modeVersion !== choice.modeVersion
    )
      return;
    return choice;
  });
  watch(
    () => card.value?.decisionId,
    () => {
      reviewForm.value = emptyForm();
    },
    { flush: 'sync' },
  );
  const error = ref('');
  const text = ref('');
  const pendingText = ref('');
  const sources = ref<Source[]>([]);
  const ignoreMemory = ref(false);
  const newTopic = ref(false);
  const awaiting = ref(false);
  const supplementTarget = shallowRef<{ taskId: string; taskVersion: number; pendingId?: string }>();
  const supplement = computed(() => !!supplementTarget.value);
  const selection = ref<MaterialKey>();
  const canExtract = computed(
    () =>
      !supplement.value &&
      sources.value.length <= 10 &&
      sources.value.every((s) => s.kind === 'material' && s.ref.type === 'note' && !s.parent),
  );
  // 只认本地点击事件。即使编辑后又输入相同的显示文案，也属于手写补充。
  const pickedPosition = ref<number>();
  watch(
    text,
    () => {
      pickedPosition.value = undefined;
    },
    { flush: 'sync' },
  );
  const lifetime = new AbortController();
  let originalVersion = 0;
  let resolvingText = false;
  let generation = 0;
  let commandVersion = 0;
  let watching = 0;
  let policy = 0;
  // A collapsed drawer has no active reads. Its POST may still be completing on the server.
  const history = createAssistantWindow((v) => {
    windowData.value = v;
  });
  const observer = createAssistantObserver((v) => {
    if (!v || !visible.value || v.requestId !== activeId.value) return;
    const previous = snapshots.value[v.requestId];
    if (previous && previous.stateVersion > v.stateVersion) return;
    if (unresolved.value === v.requestId) {
      // A follow-up may have failed before it was accepted. Never infer acceptance
      // just because its parent request already exists.
      if (resolvingText && v.taskVersion > originalVersion) clearDraft();
      unresolved.value = '';
    }
    if (supplement.value && !matchesSupplement(v)) {
      cancelReply();
      error.value = 'conflict';
    }
    snapshots.value = { ...snapshots.value, [v.requestId]: v };
    turns.value = turns.value.map((t) =>
      t.taskId === v.taskId ? { ...t, state: v.state, stateVersion: v.stateVersion, taskVersion: v.taskVersion } : t,
    );
    awaiting.value = turns.value.some((t) => t.state === 'waiting');
  });

  // 只在本人点选时绑定补充对象。收起会丢弃快照，不能用重开时的新版本替换原选择。
  function matchesSupplement(task: AssistantSnapshot) {
    const bound = supplementTarget.value;
    return (
      !task.reconciling &&
      !task.receipts &&
      task.pending?.kind !== 'review' &&
      bound?.taskId === task.taskId &&
      bound.taskVersion === task.taskVersion &&
      (task.pending ? bound.pendingId === task.pending.pendingId : !bound.pendingId && task.state === 'paused')
    );
  }
  function beginSupplement(item?: MaterialKey, message?: string) {
    const task = current.value;
    if (
      !task ||
      task.reconciling ||
      task.receipts ||
      task.pending?.kind === 'review' ||
      (!task.pending && task.state !== 'paused')
    )
      return;
    supplementTarget.value = { taskId: task.taskId, taskVersion: task.taskVersion, pendingId: task.pending?.pendingId };
    selection.value = item;
    if (item && message && (pickedPosition.value || !text.value.trim())) {
      text.value = message;
      pickedPosition.value =
        (task.pending?.candidates?.findIndex((c) => c.type === item.type && c.id === item.id) ?? -1) + 1;
    } else pickedPosition.value = undefined;
    sources.value = [];
    newTopic.value = false;
  }
  function cancelReply() {
    if (selection.value) text.value = '';
    selection.value = undefined;
    pickedPosition.value = undefined;
    supplementTarget.value = undefined;
    sources.value = [];
  }
  function clearDraft() {
    text.value = '';
    cancelReply();
    ignoreMemory.value = false;
    newTopic.value = false;
  }
  function clearRead() {
    generation++;
    watching++;
    history.close();
    observer.stop();
    snapshots.value = {};
    turns.value = [];
    loading.value = false;
    error.value = '';
  }
  function close() {
    visible.value = false;
    clearRead();
  }
  onScopeDispose(() => {
    lifetime.abort();
    commandVersion++;
    close();
    clearDraft();
  });

  async function inspect(id: string) {
    if (!visible.value || !id || sending.value || (unresolved.value && unresolved.value !== id)) return;
    const ticket = ++watching;
    if (id !== activeId.value && supplement.value) cancelReply();
    activeId.value = id;
    error.value = '';
    try {
      await observer.observe(id);
      if (ticket === watching && current.value?.state === 'running') {
        // Keep Stop usable while the subscription is open.
        void observer
          .observe(id, 'stream', current.value.stateVersion)
          .then(() => {
            if (ticket === watching && current.value?.state === 'running') error.value = 'interrupted';
          })
          .catch(() => {
            if (ticket === watching) error.value = 'interrupted';
          });
      }
    } catch {
      if (ticket !== watching) return;
      const remaining = { ...snapshots.value };
      delete remaining[id];
      snapshots.value = remaining;
      error.value = 'interrupted';
    }
  }

  async function refresh(id = '', older = false) {
    if (!visible.value || document.visibilityState === 'hidden') return;
    const basis = windowData.value;
    const before = older ? basis?.before : undefined;
    if (older && (!before || loading.value)) return;
    const ticket = ++generation;
    loading.value = true;
    error.value = '';
    try {
      await history.load(before || undefined);
      const value = windowData.value;
      if (ticket !== generation || !value) return;
      const changed = policy && value.policyRevision !== policy;
      const stalePage =
        older &&
        basis &&
        (basis.modeVersion !== value.modeVersion ||
          basis.memoryVersion !== value.memoryVersion ||
          basis.topicVersion !== value.topicVersion);
      if (changed || stalePage) {
        policy = value.policyRevision;
        if (changed) {
          clearDraft();
          unresolved.value = '';
        } else if (supplement.value) cancelReply();
        watching++;
        observer.stop();
        turns.value = [];
        snapshots.value = {};
        activeId.value = '';
        if (older) return await refresh();
      }
      policy = value.policyRevision;
      if (older) {
        turns.value = [...value.turns, ...turns.value];
        awaiting.value = turns.value.some((t) => t.state === 'waiting');
        return;
      }
      turns.value = value.turns;
      awaiting.value = value.turns.some((t) => t.state === 'waiting');
      const previous = snapshots.value;
      snapshots.value = Object.fromEntries(
        value.turns
          .filter((t) => previous[t.requestId]?.stateVersion === t.stateVersion)
          .map((t) => [t.requestId, previous[t.requestId]]),
      );
      const wanted =
        unresolved.value ||
        (value.turns.some((turn) => turn.requestId === id) ? id : value.turns.at(-1)?.requestId) ||
        '';
      if (!wanted) {
        activeId.value = '';
        if (supplement.value) cancelReply();
      } else if (!sending.value) await inspect(wanted);
    } catch (reason) {
      if (ticket !== generation) return;
      clearRead();
      error.value = reason instanceof Error && reason.message === 'ASSISTANT_DENIED' ? 'denied' : 'unavailable';
    } finally {
      if (ticket === generation) loading.value = false;
    }
  }
  function open() {
    visible.value = true;
    return refresh(supplement.value ? activeId.value : '');
  }
  function visibility() {
    if (document.visibilityState === 'hidden') clearRead();
    else if (visible.value) void refresh(supplement.value ? activeId.value : '');
  }
  document.addEventListener('visibilitychange', visibility);
  onScopeDispose(() => document.removeEventListener('visibilitychange', visibility));

  async function setPreference(change: Setting) {
    if (sending.value || loading.value || unresolved.value || !windowData.value) return;
    if (change.action === 'save' && (!change.text.trim() || change.text.length > assistantTextLimits.memory)) return;
    const ticket = ++generation;
    loading.value = true;
    observer.stop();
    watching++;
    snapshots.value = {};
    turns.value = [];
    try {
      await history.update(change);
      if (ticket !== generation || !windowData.value) return;
      activeId.value = '';
      if (supplement.value) cancelReply();
      if (change.action === 'delete') ignoreMemory.value = false;
      turns.value = windowData.value.turns;
      awaiting.value = turns.value.some((t) => t.state === 'waiting');
      await inspect(turns.value.at(-1)?.requestId || '');
    } catch {
      if (ticket === generation) error.value = 'conflict';
    } finally {
      if (ticket === generation) loading.value = false;
    }
  }

  async function execute(
    command: Command,
    originalText = '',
  ): Promise<{ quote: ExtractionConfirmation['quote']; start: () => Promise<void> } | void> {
    if (sending.value || loading.value || stopping.value || unresolved.value || !windowData.value || !visible.value)
      return;
    const ticket = ++commandVersion;
    const id = command.body.requestId;
    const parent = activeId.value;
    const basis = windowData.value;
    const inputs = () =>
      JSON.stringify([text.value, sources.value, newTopic.value, ignoreMemory.value, supplementTarget.value]);
    const initial = inputs();
    watching++;
    observer.stop();
    activeId.value = id;
    sending.value = true;
    error.value = '';
    pendingText.value = originalText;
    let failure = '';
    try {
      const next = await sendAssistant(command, lifetime.signal);
      if (ticket !== commandVersion) return;
      awaiting.value = next.state === 'waiting';
      if (originalText) clearDraft();
    } catch (e) {
      if (ticket !== commandVersion) return;
      if (e instanceof ExtractionConfirmation && command.path === 'turns' && !command.body.extractionApproval) {
        activeId.value = parent;
        if (!visible.value || windowData.value !== basis || inputs() !== initial) return;
        // 费用提示不登记任务。仅本次本人确认可发出原请求，关闭、换端、编辑、恢复均不续发。
        return {
          quote: e.quote,
          start: async () => {
            if (
              ticket !== commandVersion ||
              !visible.value ||
              document.visibilityState === 'hidden' ||
              windowData.value !== basis ||
              activeId.value !== parent ||
              inputs() !== initial
            )
              return;
            await execute({ path: 'turns', body: { ...command.body, extractionApproval: e.quote } }, originalText);
          },
        };
      }
      const code = (e as Error).message;
      if (code === 'ASSISTANT_REMINDER_TIME' || code === 'ASSISTANT_DRAFT_INSTRUCTION') {
        error.value = code === 'ASSISTANT_REMINDER_TIME' ? 'invalidReminder' : 'invalidInstruction';
        return;
      }
      failure = commandErrors.get(code) ?? 'interrupted';
      if (
        failure === 'interrupted' &&
        command.path === 'turns' &&
        command.body.extractTodos &&
        !command.body.extractionApproval
      ) {
        // 显式询价在服务端不产生执行。回包丢失时可重新询价，不能把草稿卡在不存在的任务上。
        activeId.value = parent;
        error.value = failure;
        return;
      }
    } finally {
      if (ticket === commandVersion) {
        sending.value = false;
        pendingText.value = '';
      }
    }
    if (failure === 'interrupted') {
      unresolved.value = id;
      resolvingText = !!originalText;
      originalVersion = command.path === 'respond' ? command.body.taskVersion : 0;
    }
    if (ticket !== commandVersion || !visible.value || document.visibilityState === 'hidden') return;
    // 历史卡片可能不在第一页。确认和编辑只更新目标，不把另一条最新任务显示成它的结果。
    if (command.path === 'respond' && 'protocolVersion' in command.body && (!failure || failure === 'interrupted')) {
      const read = ++generation;
      loading.value = true;
      try {
        await inspect(id);
      } finally {
        if (read === generation) loading.value = false;
      }
    } else await refresh(failure && failure !== 'interrupted' ? '' : id);
    if (ticket !== commandVersion || !visible.value) return;
    if (failure && failure !== 'interrupted' && !error.value) error.value = failure;
  }

  const compatible = computed(() => {
    const meta = windowData.value;
    const last = turns.value.at(-1);
    return (
      !newTopic.value &&
      !!meta &&
      last?.taskId === current.value?.taskId &&
      current.value?.state === 'completed' &&
      last?.topicVersion === meta.topicVersion &&
      last.modeVersion === meta.modeVersion &&
      last.memoryVersion === (meta.memory && !ignoreMemory.value ? meta.memoryVersion : null)
    );
  });
  // 预览只取本人最近一条原话。即使当时没有手写记忆，也要校验版本，防止删除后重新带出。
  const memoryPreview = computed(() => {
    const meta = windowData.value;
    const last = turns.value.at(-1);
    const result = current.value?.result;
    if (
      !compatible.value ||
      !meta ||
      !['request_approval', 'auto_execute'].includes(meta.effectiveMode ?? '') ||
      ignoreMemory.value ||
      last?.messages.length !== 1 ||
      result?.kind !== 'answer' ||
      result.memoryPreviewVersion !== meta.memoryVersion
    )
      return;
    const text = last.messages[0].trim();
    if (!text || text === meta.memory) return;
    return meta.memory ? meta.memory + '\n' + text : text;
  });
  // 只有本人点“追问这篇笔记”才带上原引用。普通输入和手选材料都不会隐式复用资料。
  const replyNote = computed(() => {
    const task = current.value;
    const result = task?.result;
    if (!compatible.value || result?.kind !== 'materials' || !result.replySource) return;
    const { id, type, version, revision } = result.replySource;
    return {
      kind: 'material' as const,
      ref: { id, type, version, revision },
      title: result.items[0].title,
      parent: { taskId: task.taskId, taskVersion: task.taskVersion },
    };
  });
  const replying = computed(() => {
    if (!compatible.value) return false;
    if (!sources.value.length) return current.value?.result?.kind === 'answer';
    const source = sources.value[0];
    const note = replyNote.value;
    return (
      sources.value.length === 1 &&
      source.kind === 'material' &&
      !!note &&
      source.parent?.taskId === note.parent.taskId &&
      source.parent.taskVersion === note.parent.taskVersion &&
      source.ref.id === note.ref.id &&
      source.ref.version === note.ref.version &&
      source.ref.revision === note.ref.revision
    );
  });
  async function submit(action?: 'extractTodos' | 'read') {
    const extractTodos = action === 'extractTodos';
    if (action === 'read' && (!pickedPosition.value || selection.value?.type !== 'note')) return;
    const meta = windowData.value;
    const message = text.value.trim();
    if (!meta || !message || text.value.length > assistantTextLimits.message) return;
    if (extractTodos && !canExtract.value) return;
    const automatic =
      meta.effectiveMode === 'auto_execute' && meta.automaticAvailable ? { supportsAutomatic: true as const } : {};
    if (
      !newTopic.value &&
      sources.value.length === 1 &&
      sources.value[0].kind === 'material' &&
      sources.value[0].parent &&
      !replying.value
    ) {
      error.value = 'conflict';
      return;
    }
    const list = sources.value.find((s) => s.kind === 'list');
    const task = current.value;
    if (supplement.value) {
      if (!task || !matchesSupplement(task) || sources.value.some((s) => s.kind === 'material')) return;
      const base = { ...target(task), commandId: requestUuid(), text: message, ...(list ? { listId: list.id } : {}) };
      if (task.pending?.kind === 'clarification') {
        const { pendingId, candidates, supplement: extra } = task.pending;
        if (candidates?.length) {
          const choice = selection.value;
          if (list) return;
          const position = pickedPosition.value;
          const item = position && candidates[position - 1];
          if (position !== undefined && (!item || item.type !== choice?.type || item.id !== choice.id)) return;
          const details =
            position && choice
              ? {
                  selection: choice,
                  position,
                  ...(extra && { confirmSupplement: true as const }),
                  ...(action === 'read' && { allowContent: true as const }),
                }
              : { text: message };
          return execute(
            {
              path: 'respond',
              body: { ...target(task), commandId: base.commandId, action: 'clarify', pendingId, ...details },
            },
            message,
          );
        }
        return execute({ path: 'respond', body: { ...base, ...automatic, action: 'clarify', pendingId } }, message);
      }
      if (task.state === 'paused') return execute({ path: 'respond', body: { ...base, action: 'amend' } }, message);
      return;
    }
    const { policyRevision, modeVersion, memoryVersion, topicVersion } = meta;
    const resources = sources.value.flatMap((s) => (s.kind === 'material' ? [s.ref] : []));
    return execute(
      {
        path: 'turns',
        body: {
          requestId: requestUuid(),
          protocolVersion: 2,
          ...(extractTodos && { extractTodos: true as const }),
          text: message,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          window: {
            policyRevision,
            modeVersion,
            memoryVersion,
            topicVersion,
            ignoreMemory: ignoreMemory.value,
            ...automatic,
            intent: newTopic.value ? 'switch' : replying.value && !extractTodos ? 'reply' : 'new',
            ...(replying.value && !extractTodos && task
              ? { replyTo: { taskId: task.taskId, taskVersion: task.taskVersion } }
              : {}),
          },
          ...(list ? { listIds: [list.id] } : resources.length ? { resources } : {}),
        },
      },
      message,
    );
  }
  function decide(choice: ReviewAction, decision: string) {
    const snapshot = current.value;
    const review = card.value;
    if (!snapshot || !review || decision !== review.decisionId || Date.now() >= review.expiresAt || supplement.value)
      return;
    if (review.previewOnly && choice.action === 'approve') return;
    if (choice.action === 'revise' && 'enableSelection' in choice && !review.previewOnly) return;
    const reschedule = choice.action === 'revise' && 'reminderQuote' in choice;
    if (snapshot.retry) {
      if (snapshot.reason === 'reminder_past' ? !reschedule : choice.action !== 'retry_save') return;
    } else if (choice.action === 'retry_save') return;
    if (choice.action === 'revise' && 'targetId' in choice) {
      if (!review.choice || (choice.targetId !== 'cancel' && !review.choice.targetIds.includes(choice.targetId)))
        return;
    } else if (review.choice && choice.action !== 'reject') return;
    if (
      choice.action === 'revise' &&
      'instruction' in choice &&
      (!choice.instruction.trim() || choice.instruction.length > assistantTextLimits.instruction)
    )
      return;
    const eligible = review.items.filter((i) => i.kind === 'todo' || !i.saved);
    if (
      choice.action === 'approve' &&
      (!choice.selectedIds.length ||
        new Set(choice.selectedIds).size !== choice.selectedIds.length ||
        choice.selectedIds.some((id) => !eligible.some((i) => i.id === id)))
    )
      return;
    if (choice.action === 'revise_ai') {
      const item = eligible.find((i) => i.id === choice.itemId);
      if (
        !item?.shortenLimit ||
        item.shortenLimit !== choice.personalTokenLimit ||
        reviewForm.value.editing !== item.id ||
        reviewForm.value.title !== item.title
      )
        return;
    }
    if (choice.action === 'revise' && 'itemId' in choice) {
      const item = eligible.find((i) => i.id === choice.itemId);
      if (!item) return;
      if ('listId' in choice) {
        if (
          item.kind !== 'todo' ||
          (item.list?.id ?? null) === choice.listId ||
          (choice.listId !== null && !/^[a-zA-Z0-9_-]{1,36}$/.test(choice.listId))
        )
          return;
      } else if ('reminderQuote' in choice) {
        if (item.kind !== 'todo' || !item.reminder || !choice.reminderQuote.trim()) return;
      } else if (!choice.title.trim() || choice.title.length > assistantTextLimits.title) return;
    }
    const { decisionId, reviewHash } = review;
    return execute({
      path: 'respond',
      body: { ...target(snapshot), ...choice, protocolVersion: 2, commandId: requestUuid(), decisionId, reviewHash },
    });
  }
  function resume() {
    const task = current.value;
    if (task?.state === 'paused' && !task.reconciling && !task.receipts)
      return execute({ path: 'respond', body: { ...target(task), action: 'continue', commandId: requestUuid() } });
  }
  async function stop() {
    const id = unresolved.value || activeId.value;
    if (!id || stopping.value) return;
    const task = current.value?.requestId === id ? current.value : undefined;
    // An in-flight follow-up has a new version. Resolve it before attempting a stop.
    stopping.value = true;
    try {
      let latest = task;
      if (sending.value && task) {
        await observer.observe(id);
        latest = current.value;
        if (!latest || latest.taskVersion <= task.taskVersion) throw Error();
      }
      if (lifetime.signal.aborted || activeId.value !== id) return;
      await sendAssistant(
        { path: 'stop', body: { ...(latest ? target(latest) : { requestId: id }), commandId: requestUuid() } },
        lifetime.signal,
      );
      commandVersion++;
      sending.value = false;
      pendingText.value = '';
      unresolved.value = '';
      clearDraft();
      await refresh(id);
    } catch {
      if (visible.value && !lifetime.signal.aborted) error.value = 'interrupted';
    } finally {
      stopping.value = false;
    }
  }
  return {
    visible,
    loading,
    sending,
    stopping,
    windowData,
    turns,
    snapshots,
    current,
    card,
    reviewForm,
    decide,
    unresolved,
    error,
    text,
    pendingText,
    sources,
    ignoreMemory,
    newTopic,
    awaiting,
    supplement,
    canExtract,
    pickedPosition,
    selection,
    beginSupplement,
    cancelReply,
    replying,
    memoryPreview,
    replyNote,
    open,
    close,
    inspect,
    refresh,
    setPreference,
    submit,
    resume,
    stop,
  };
}
