// 每个标签页只保留最近一次交给完整编辑器的草稿。路由仅携带标识，正文不会进入地址或访问日志。
import { generateUUID } from '@/utils/common';
import { recordAiSkillApplied } from '@/api/aiTelemetry';

const storageKey = 'light-note:quick-capture-editor:v1';

export type QuickEditorDraft =
  | { kind: 'bookmark'; url: string; title: string }
  | { kind: 'note'; type: 'markdown'; title: string; content: string; titleRequestId?: string };

type Transfer = { token: string; owner: string; draft: QuickEditorDraft };
let active: Transfer | null = null;

export function quickCaptureOwner(user: {
  id?: unknown;
  adminContext?: { id?: unknown; subjectUserId?: unknown } | null;
}) {
  return JSON.stringify([user.id, user.adminContext?.id, user.adminContext?.subjectUserId]);
}

// 每种草稿独立保留最后一次提交的键。只在同一账号重试相同内容时复用。
export function createQuickCaptureReceipt(kind: 'note' | 'todo') {
  let last: { identity: string; key: string } | undefined;
  return {
    keyFor(owner: string, payload: object) {
      const identity = JSON.stringify([owner, payload]);
      if (last?.identity !== identity) {
        last = { identity, key: kind === 'note' ? `quick-capture:note:${generateUUID()}` : generateUUID() };
      }
      return last.key;
    },
    clear() {
      last = undefined;
    },
  };
}

export function stageQuickEditorDraft(owner: string, draft: QuickEditorDraft) {
  active = { token: generateUUID(), owner, draft };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(active));
  } catch {
    /* 本次导航仍可使用内存草稿。 */
  }
  return active.token;
}

export function readQuickEditorDraft(token: unknown, owner: string) {
  if (typeof token !== 'string' || !token) return null;
  if (!active) {
    try {
      active = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    } catch {
      return null;
    }
  }
  return active?.token === token && active.owner === owner ? active.draft : null;
}

export function discardQuickEditorDraft(token: unknown, owner: string) {
  if (!readQuickEditorDraft(token, owner)) return;
  active = null;
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    /* 浏览器可能禁用会话存储。 */
  }
}

export function recordSavedQuickTitle(requestId?: string) {
  if (requestId)
    void recordAiSkillApplied({
      skillId: 'note.transform_text',
      requestId,
      adoptionKind: 'saved',
      surface: 'quick_capture.note',
      resourceType: 'note',
      resourceCount: 1,
    });
}
