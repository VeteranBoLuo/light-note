import { invalid, transaction } from './memberEvents.js';
import { lockAiBonusWallet } from './aiBonusWallet.js';
import { getGrowthCalendarContext } from './growthPreferences.js';
import { MEMBER_TOOL_LIMITS } from '@lightnote/shared';

export async function readBudget(db, user) {
  const [[row]] = await db.query(
    `SELECT m.auto_ai_remaining AS remaining,m.auto_ai_spent AS spent,m.auto_ai_held AS held,
     m.auto_ai_revision AS revision,COALESCE(g.ai_bonus_tokens,0) AS balance
     FROM lifetime_memberships m LEFT JOIN user_growth g ON g.user_id=? WHERE m.user_id=?`,
    [user, user],
  );
  if (!row) invalid('MEMBERSHIP_REQUIRED', 403);
  return Object.fromEntries(Object.entries(row).map(([key, n]) => [key, Number(n)]));
}

export async function setBudget(db, user, { remaining, revision, previous, consent }) {
  if (
    !Number.isSafeInteger(remaining) ||
    remaining < 0 ||
    !Number.isSafeInteger(revision) ||
    !Number.isSafeInteger(previous)
  )
    invalid();
  if (remaining > 0 && consent !== true) invalid('CONSENT_REQUIRED');
  await transaction(db, async (conn) => {
    const balance = await lockAiBonusWallet(conn, user);
    if (remaining > balance) invalid('BUDGET_CHANGED', 409);
    // 编辑的是从现在起还可用多少。已占用的部分仍按原授权结算，不会退到新授权。
    const [update] = await conn.query(
      `UPDATE lifetime_memberships SET auto_ai_revision=auto_ai_revision+1,auto_ai_remaining=?
       WHERE user_id=? AND auto_ai_revision=? AND (auto_ai_remaining=? OR ?=0)`,
      [remaining, user, revision, previous, remaining],
    );
    if (update.affectedRows !== 1) invalid('BUDGET_CHANGED', 409);
    if (remaining)
      await conn.query(
        'UPDATE membership_tag_jobs SET available_at=NOW(3) WHERE user_id=? AND quota_wait=1 AND lease IS NULL',
        [user],
      );
  });
}

// 仅在 AI 网关首次调用前、个人钱包预占事务中执行。等待任务在下一轮重新读资料。
export async function holdBudget(conn, user, job, tokens) {
  const blocked = () => invalid('MEMBERSHIP_DAILY_LIMIT', 409);
  if (job.user_id !== user || !job.lease || !Number.isSafeInteger(tokens) || tokens <= 0) blocked();
  const [[member]] = await conn.query(
    `SELECT auto_ai_revision,auto_ai_remaining FROM lifetime_memberships
     WHERE user_id=? AND tag_revision=? AND auto_tag_enabled=1 FOR UPDATE`,
    [user, job.revision],
  );
  if (!member || member.auto_ai_revision !== job.budgetRevision || Number(member.auto_ai_remaining) < tokens) blocked();
  const { dayKey } = await getGrowthCalendarContext(user, { db: conn });
  const [consumed] = await conn.query(
    "SELECT request_id FROM membership_tool_uses WHERE user_id=? AND day_key=? AND kind='bookmark' AND status='consumed' FOR UPDATE",
    [user, dayKey],
  );
  if (consumed.length < MEMBER_TOOL_LIMITS.bookmark) blocked();
  if (job.history_id) {
    const [[run]] = await conn.query(
      'SELECT state FROM membership_history_runs WHERE user_id=? AND batch_id=? FOR UPDATE',
      [user, job.history_id],
    );
    if (run?.state !== 'running') blocked();
  }
  const [[current]] = await conn.query(
    `SELECT j.bookmark_id FROM membership_tag_jobs j JOIN bookmark b ON b.user_id=j.user_id AND b.id=j.bookmark_id
     WHERE j.user_id=? AND j.bookmark_id=? AND j.lease=? AND j.available_at>NOW(3)
     AND j.history_id<=>? AND j.revision=? AND b.del_flag=0 AND b.url_exact_hash=j.url_hash
     AND NOT EXISTS (SELECT 1 FROM resource_tag_relations r WHERE r.user_id=b.user_id
       AND r.resource_type='bookmark' AND r.resource_id=b.id) FOR UPDATE`,
    [user, job.bookmark_id, job.lease, job.history_id, job.revision],
  );
  if (!current) blocked();
  await conn.query(
    'UPDATE lifetime_memberships SET auto_ai_remaining=auto_ai_remaining-?,auto_ai_held=auto_ai_held+? WHERE user_id=?',
    [tokens, tokens, user],
  );
  return member.auto_ai_revision;
}

export async function settleBudget(conn, subject, held, actual) {
  if (subject.automationRevision == null) return;
  if (held < 0 || actual > held || subject.type !== 'user' || !subject.walletEnforced || subject.dailyReserved !== 0)
    throw new Error('Invalid automation reservation');
  const [r] = await conn.query(
    `UPDATE lifetime_memberships SET auto_ai_held=auto_ai_held-?,
     auto_ai_spent=auto_ai_spent+?,auto_ai_remaining=auto_ai_remaining+IF(auto_ai_revision=?, ?, 0)
     WHERE user_id=? AND auto_ai_held>=? AND auto_ai_spent>=?`,
    [held, actual, subject.automationRevision, held - actual, subject.key, held, Math.max(0, -actual)],
  );
  if (r.affectedRows !== 1) throw new Error('Automation settlement mismatch');
}
