import type { AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';

export interface SkillTurn {
  question: string;
  response: Pick<AiSkillResponse, 'result' | 'sources' | 'coverage'>;
}

export interface SkillConversation {
  turns: SkillTurn[];
  threadId: string | null;
}

const MAX_TURNS = 10;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const storageKey = (skillId: string, userId: string) => `ai-conversation:${skillId}:${userId}`;

/** 每个账号只保留最近一段问答，最后一次提问 7 天后不再恢复。 */
export function readSkillConversation(skillId: string, userId: string): SkillConversation | null {
  if (!userId) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(skillId, userId)) || 'null');
    if (!saved) return null;
    const valid =
      Date.now() - saved.savedAt < KEEP_MS &&
      saved.turns.length > 0 &&
      saved.turns.every(
        (turn: SkillTurn) =>
          typeof turn.question === 'string' &&
          typeof turn.response.result?.content === 'string' &&
          Array.isArray(turn.response.sources),
      );
    if (valid) return { turns: saved.turns, threadId: saved.threadId || null };
  } catch {
    // 内容损坏或浏览器禁用存储时，当作没有保存过。
  }
  removeSkillConversation(skillId, userId);
  return null;
}

export function writeSkillConversation(skillId: string, userId: string, { turns, threadId }: SkillConversation): void {
  if (!userId) return;
  const kept = turns.slice(-MAX_TURNS).map(({ question, response }) => ({
    question,
    response: {
      result: response.result,
      // 来源摘录是整篇文章，回看时用不到。
      sources: response.sources.map((source) => ({ ...source, excerpt: undefined })),
      coverage: response.coverage,
    },
  }));
  try {
    localStorage.setItem(storageKey(skillId, userId), JSON.stringify({ savedAt: Date.now(), threadId, turns: kept }));
  } catch {
    // 空间不足或浏览器禁用存储时，本次打开期间仍可回看。
  }
}

export function removeSkillConversation(skillId: string, userId: string): void {
  try {
    localStorage.removeItem(storageKey(skillId, userId));
  } catch {
    // 存储不可用时本来就没有保存。
  }
}
