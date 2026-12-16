import { createHash, randomUUID } from 'node:crypto';
import pool from '../../../db/index.js';
import redisClient from '../../redisClient.js';
import { resolveAiIdentity } from '../../aiIdentity.js';
import { AI_SKILL_AUTHENTICATED_ROLES } from '../../aiSkill/accessPolicy.js';
import { aiSkillError } from '../../aiSkill/errors.js';
import { resolvePersonalKnowledgeResourceMetadata } from '../../personalKnowledgeSearch.js';
import { reviewContent, parse } from './contract.js';

export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const TTL = 3600;
const LEASE_MS = 120000;
const replace = `
  if redis.call('GET',KEYS[1]) ~= ARGV[1] then return 0 end
  if ARGV[2] == '' then return redis.call('DEL',KEYS[1]) end
  redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3])
  return 1`;

export const stale = () => aiSkillError('CAPTURE_STALE', '草稿已变化，请重新查看后确认', 409);
const busy = () => aiSkillError('CAPTURE_BUSY', '草稿正在处理，请稍后读取', 409);

export function identity({ req, scopeId } = {}) {
  const { actorUserId, subjectUserId, actorRole } = resolveAiIdentity(req);
  if (
    req?.user?.isAuthenticated !== true ||
    req.adminContext ||
    !AI_SKILL_AUTHENTICATED_ROLES.includes(actorRole) ||
    actorUserId === 'visitor' ||
    actorUserId !== String(req.user.id) ||
    actorUserId !== subjectUserId ||
    actorRole !== req.user.role ||
    typeof scopeId !== 'string' ||
    !scopeId.trim()
  ) {
    throw aiSkillError('CAPTURE_FORBIDDEN', '当前身份不能操作此草稿', 403);
  }
  return { userId: actorUserId, role: actorRole, scopeId };
}

export async function resolveCaptureVersions(options) {
  const rows = await resolvePersonalKnowledgeResourceMetadata({ ...options, requireFileVersion: true });
  return rows.map(({ type, id, version }) => ({ type, id, version }));
}

export async function checkSources(userId, refs, deps, connection) {
  if (!refs.length) return [];
  const versions = await (deps.resolveVersions || resolveCaptureVersions)({
    userId,
    resourceRefs: refs,
    database: connection || deps.database || pool,
    lockForShare: !!connection,
  });
  if (
    refs.length !== versions.length ||
    refs.some(
      ({ id, type, version }, i) =>
        id !== versions[i].id ||
        type !== versions[i].type ||
        !versions[i].version ||
        (version && version !== versions[i].version),
    )
  ) {
    throw aiSkillError('CAPTURE_SOURCE_STALE', '资料已更新或不可用，请重新选择', 409);
  }
  return versions;
}

// Each mutation compares the entire last snapshot, including the in-flight claim.
// A timed-out caller cannot publish over a later revision or delete another request's result.
export async function openDraft(owner, draftId, deps, fingerprint) {
  const redis = deps.redis || redisClient;
  const key = 'capture:v1:' + digest([owner.userId, owner.scopeId, draftId]);
  let raw = await redis.get(key);
  let state;
  if (!raw && fingerprint) {
    state = { fingerprint, claimId: randomUUID() };
    const claim = JSON.stringify(state);
    if (await redis.set(key, claim, { NX: true, EX: TTL })) raw = claim;
    else throw busy();
  } else if (!raw) {
    throw aiSkillError('CAPTURE_NOT_FOUND', '草稿不存在或已过期', 404);
  } else {
    state = JSON.parse(raw);
    if (fingerprint && fingerprint !== state.fingerprint)
      throw aiSkillError('CAPTURE_REQUEST_CONFLICT', '同一请求标识不能用于不同内容', 409);
    if (!state.draft) throw busy();
    const { reviewHash, ...content } = state.draft;
    if (reviewHash !== digest([key, content])) throw stale();
    await checkSources(owner.userId, state.draft.resourceRefs, deps);
  }
  async function save(next) {
    const value = next ? JSON.stringify(next) : '';
    const ok = await redis.eval(replace, { keys: [key], arguments: [raw, value, String(TTL)] });
    if (!ok) throw stale();
    raw = value;
    state = next;
  }

  return {
    read(revision) {
      if (
        state.pending &&
        (state.pending.until > Date.now() || (revision !== undefined && state.pending.action === 'submit'))
      )
        throw busy();
      if (revision !== undefined && state.draft.revision !== revision) throw stale();
      return state.draft;
    },
    async discardClaim() {
      if (!state.draft) await save(null);
    },
    get basis() {
      return state.basis ?? 0;
    },
    async publish({ reviewHash: _oldHash, ...content }, lastConfirmation, basis = state.basis) {
      const revision = (state.draft?.revision || 0) + 1;
      const normalized = parse(reviewContent, { ...content, draftId, revision });
      const draft = { ...normalized, reviewHash: digest([key, normalized]) };
      await save({ fingerprint: state.fingerprint, draft, lastConfirmation, operations: state.operations, basis });
      return draft;
    },
    replay(revision, hash) {
      return state.draft.revision === revision + 1 && state.lastConfirmation === hash ? this.read() : null;
    },
    // A disconnected submit can only resume the same confirmed payload, using domain idempotency.
    forSubmission(revision, hash) {
      if (state.pending && state.pending.until > Date.now()) throw busy();
      if (state.draft.revision !== revision || state.draft.reviewHash !== hash) throw stale();
      return state.draft;
    },
    async claim(action, selected = []) {
      // 在授权后、首次写入前原子记录操作号。编辑或勾选只改变草稿，不能提前获得执行资格。
      const recovering = state.pending?.action === 'submit';
      const operations = { ...state.operations };
      for (const row of selected) {
        const hash = digest([state.draft.tool, row.url, row.fields]);
        const previous = operations[row.itemId];
        if (previous?.hash === hash) continue;
        if (recovering && previous) throw stale();
        // 升级时仍在等待提交结果的旧版草稿只可用原号核对。
        const id = !previous && (recovering || row.receipt?.status === 'failed')
          ? digest([owner.userId, draftId, row.itemId])
          : randomUUID();
        operations[row.itemId] = { hash, id };
      }
      await save({ ...state, operations, pending: { action, until: Date.now() + LEASE_MS } });
      return { operations, recovering };
    },
    async release() {
      if (state.pending) await save({ ...state, pending: undefined });
    },
  };
}
