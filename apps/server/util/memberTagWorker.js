import { randomUUID } from 'node:crypto';
import { matchRules } from '@lightnote/shared/auto-tags';
import pool from '../db/index.js';
import { executeAiSkill } from './aiSkill/runtime.js';
import { ensureTag } from './services/tagService.js';
import { invalidatePersonalKnowledgeCache } from './personalKnowledgeSearch.js';
import { transaction, effect, batchId } from './memberEvents.js';
import { config, catalog, append, exclusions } from './memberTags.js';
import * as quota from './aiQuota.js';
import { readBudget } from './memberBudget.js';
import { AI_QUOTA_ERROR_CODES } from '@lightnote/shared/ai-quota-protocol';
import { reserveMemberSkill } from './membershipToolUsage.js';

export async function recognize(book, user, source, job, execute = executeAiSkill) {
  let billing = null;
  let budgetRevision;
  let cost = null;
  const wait = () => Object.assign(new Error('自动整理等待可用额度'), { code: 'MEMBERSHIP_DAILY_LIMIT' });
  let charged = false;
  const response = await execute(
    {
      protocolVersion: 1,
      requestId: randomUUID(),
      skillId: 'bookmark.parse_url',
      skillVersion: 1,
      threadId: null,
      input: { url: book.url },
      scope: { resourceRefs: [] },
      client: { locale: 'zh-CN', timezone: 'Asia/Shanghai', surface: 'membership' },
    },
    { user: { id: user.id, role: user.role, isAuthenticated: true }, headers: {} },
    {
      async reserveMemberSkill(actor, kind, id) {
        if (actor !== user.id || kind !== 'bookmark') throw wait();
        try {
          const ok = await reserveMemberSkill(actor, kind, id, pool, source);
          if (!ok) throw wait();
          billing = 'free';
          return true;
        } catch (error) {
          if (error.code !== 'MEMBERSHIP_DAILY_LIMIT' || !error.consumed) throw error;
          const budget = await readBudget(pool, actor);
          if (!budget.remaining || !budget.balance) throw wait();
          budgetRevision = budget.revision;
          billing = 'personal';
          return false;
        }
      },
      execution: {
        quota: {
          ...quota,
          async reserve(req, ctx) {
            if (billing === 'free' && ctx.userId === 'system:membership_bookmark') return quota.reserve(req, ctx);
            if (billing !== 'personal' || ctx.userId !== user.id) throw wait();
            const handle = await quota.reserve(req, { ...ctx, automation: { ...job, budgetRevision } });
            if (handle.blocked) throw wait();
            return handle;
          },
          async reconcile(handle, actual, options) {
            if (actual > 0) charged = true;
            const done = await quota.reconcile(handle, actual, options);
            if (done && billing === 'personal') cost = actual;
            return done;
          },
        },
      },
    },
  ).catch((error) => {
    // 已经外发且产生费用时，不能按未派发的额度等待任务重试。
    if (charged)
      throw Object.assign(new Error('Automatic recognition failed after dispatch'), {
        usage: billing === 'personal' ? { billing, cost } : undefined,
      });
    throw error;
  });
  return {
    ...response.result.fields,
    fetchReason: response.result.fetchReason,
    usage: response.receipt?.modelCalled ? { billing, cost } : undefined,
  };
}
async function read(conn, job, lock) {
  const suffix = lock ? ' FOR UPDATE' : '';
  const [[account]] = await conn.query('SELECT id,role FROM user WHERE id=? AND del_flag=0' + suffix, [job.user_id]);
  const [[m]] = await conn.query(
    'SELECT auto_tag_config,auto_tag_create,tag_revision FROM lifetime_memberships WHERE user_id=? AND auto_tag_enabled=1' +
      suffix,
    [job.user_id],
  );
  const [[book]] = await conn.query(
    'SELECT id,url,name AS title,description FROM bookmark WHERE id=? AND user_id=? AND del_flag=0 AND url_exact_hash=?' +
      suffix,
    [job.bookmark_id, job.user_id, job.url_hash],
  );
  if (!account || !['root', 'user', 'test'].includes(account.role) || !book || !m) return null;
  if (m.tag_revision !== job.revision) {
    // 只有同一租约的任务随建标签权限一起更新版本时，才可继续复用识别结果。
    const [[updated]] = await conn.query(
      'SELECT revision FROM membership_tag_jobs WHERE user_id=? AND bookmark_id=? AND lease=?' + suffix,
      [job.user_id, job.bookmark_id, job.lease],
    );
    if (updated?.revision !== m.tag_revision) return null;
    job.revision = m.tag_revision;
  }
  const tags = await catalog(conn, job.user_id, lock);
  const { rules } = config(m, tags);
  const hits = matchRules(rules, book);
  const [relations] = await conn.query(
    "SELECT tag_id FROM resource_tag_relations WHERE resource_type='bookmark' AND user_id=? AND resource_id=? ORDER BY tag_id" +
      suffix,
    [job.user_id, job.bookmark_id],
  );
  return {
    m,
    account,
    book,
    tags,
    hits,
    tagged: relations.length > 0,
    signature: JSON.stringify([book, hits, relations, tags.map((t) => t.id).sort()]),
  };
}
export async function processMemberTags(db = pool, analyze = recognize) {
  const lease = randomUUID();
  const [[candidate]] = await db.query(`SELECT j.bookmark_id,j.history_id,j.user_id FROM membership_tag_jobs j
    LEFT JOIN membership_history_runs h ON h.user_id=j.user_id AND h.batch_id=j.history_id
    WHERE j.available_at<=NOW(3) AND (j.history_id IS NULL OR h.state='running')
    ORDER BY j.history_id IS NOT NULL,j.available_at,j.bookmark_id LIMIT 1`);
  if (!candidate) return false;
  const job = await transaction(db, async (conn) => {
    if (candidate.history_id) {
      const [[run]] = await conn.query(
        'SELECT state FROM membership_history_runs WHERE user_id=? AND batch_id=? FOR UPDATE',
        [candidate.user_id, candidate.history_id],
      );
      if (run?.state !== 'running') return;
    }
    const [[next]] = await conn.query(
      'SELECT * FROM membership_tag_jobs WHERE bookmark_id=? AND user_id=? AND history_id<=>? AND available_at<=NOW(3) FOR UPDATE',
      [candidate.bookmark_id, candidate.user_id, candidate.history_id],
    );
    if (!next) return;
    await conn.query(
      'UPDATE membership_tag_jobs SET lease=?,attempts=attempts+1,available_at=NOW()+INTERVAL 5 MINUTE WHERE bookmark_id=?',
      [lease, next.bookmark_id],
    );
    return { ...next, lease };
  });
  if (!job) return false;
  const user = job.user_id,
    id = job.bookmark_id;
  const before = await read(db, job, false);
  if (job.history_id) {
    const [[run]] = await db.query('SELECT state FROM membership_history_runs WHERE user_id=? AND batch_id=?', [
      user,
      job.history_id,
    ]);
    if (run?.state !== 'running') {
      await db.query(
        'UPDATE membership_tag_jobs SET lease=NULL, attempts=attempts-1,available_at=NOW(3) WHERE bookmark_id=? AND lease=?',
        [id, lease],
      );
      return true;
    }
  }
  let fields, error, failedUsage;
  // 没有可用标签且未允许创建时，避免无意义的读取和计次。
  const filled = before?.tagged && (job.history_id || job.quota_wait);
  if (before && !before.tagged && !before.hits.ids.length && (before.tags.length || before.m.auto_tag_create)) {
    // 领取后可能已外发。中断后不重放未知计费结果。
    if (job.attempts) error = 'interrupted';
    else {
      try {
        fields = await analyze(before.book, before.account, job.history_id ? 'history' : 'fresh', { ...job, lease });
      } catch (e) {
        failedUsage = e.usage;
        error = ['MEMBERSHIP_DAILY_LIMIT', AI_QUOTA_ERROR_CODES.INSUFFICIENT_FOR_REQUEST].includes(e.code)
          ? 'limit'
          : 'failed';
      }
    }
  }
  const batch = batchId();
  const changed = await transaction(db, async (conn) => {
    const current = await read(conn, job, true);
    const unchanged = current && current.signature === before?.signature;
    let run;
    if (job.history_id) {
      [[run]] = await conn.query(
        'SELECT state FROM membership_history_runs WHERE user_id=? AND batch_id=? FOR UPDATE',
        [user, job.history_id],
      );
    }
    if (error === 'limit' && unchanged) {
      // 未派发模型的请求可以重试。定时重验实际次数，兼容预占释放和账号日界线。
      await conn.query(
        `UPDATE membership_tag_jobs SET lease=NULL,attempts=0,quota_wait=1,
        available_at=NOW(3)+INTERVAL 15 MINUTE WHERE bookmark_id=? AND user_id=? AND lease=?`,
        [id, user, lease],
      );
      return;
    }
    const [owned] = await conn.query(
      'DELETE FROM membership_tag_jobs WHERE bookmark_id=? AND user_id=? AND lease=? AND available_at>NOW(3)',
      [id, user, lease],
    );
    if (!owned.affectedRows) return;
    const skip = filled || !unchanged || (job.history_id && run?.state !== 'running');
    if (job.history_id) {
      await conn.query(
        `UPDATE membership_history_runs SET
        state=IF(state='running' AND scan_done=1 AND processed+1=discovered,'completed',state),
        next_at=IF(processed+1=discovered,NOW(3),next_at),processed=processed+1,skipped=skipped+?
        WHERE user_id=? AND batch_id=?`,
        [Number(!!skip), user, job.history_id],
      );
    }
    if (skip) {
      if (fields?.usage || failedUsage)
        await effect(conn, user, 'tags', batch, id, 'skipped', {
          origins: ['smart'],
          added: [],
          revision: job.revision,
          usage: fields?.usage || failedUsage,
        });
      return;
    }
    const { m, hits, tags } = current;
    const choices = [...hits.tags];
    if (fields) {
      if (fields.fetchReason) error = 'unreadable';
      const nameCounts = new Map();
      for (const t of tags) nameCounts.set(t.name, 1 + (nameCounts.get(t.name) || 0));
      const unique = new Set(tags.filter((t) => nameCounts.get(t.name) === 1).map((t) => t.id));
      choices.push(...fields.matchedTagIds.filter((tag) => unique.has(tag)));
      if (m.auto_tag_create && before.m.auto_tag_create)
        for (const name of fields.newTags.slice(0, 5)) {
          if (name.trim() && name.length <= 255 && !tags.some((t) => t.name === name))
            choices.push((await ensureTag({ userId: user, connection: conn, name })).id);
        }
    }
    const blocked = (await exclusions(conn, user, [id])).get(id);
    const origins = hits.ids.length ? hits.ids : ['smart'];
    const added = await append(
      conn,
      user,
      id,
      choices.filter((t) => !blocked?.has(t)),
      batch,
      origins,
      job.revision,
      fields?.usage,
    );
    if (!added.length && job.history_id)
      await conn.query('UPDATE membership_history_runs SET skipped=skipped+1 WHERE user_id=? AND batch_id=?', [
        user,
        job.history_id,
      ]);
    if (!added.length)
      await effect(conn, user, 'tags', batch, id, error || 'skipped', {
        origins,
        added: [],
        revision: job.revision,
        usage: fields?.usage || failedUsage,
      });
    return added.length > 0;
  });
  if (changed) await invalidatePersonalKnowledgeCache(user).catch(() => {});
  return true;
}
