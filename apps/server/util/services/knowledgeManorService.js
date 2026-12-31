import { createHash, randomInt, randomUUID } from 'node:crypto';
import pool from '../../db/index.js';
import { createManor, executeManorCommand, projectManor, ManorError, MANOR_VERSION, MANOR_SPECIES, manorModel } from '@lightnote/shared/manor';
import { getGrowth, getDailyQuestState, lockGrowthAccount } from '../growth.js';
import { earnPoints } from '../points.js';
import { getGrowthCalendarContext } from '../growthPreferences.js';
import { getWeeklyChallenges } from '../weeklyChallenge.js';
import { readManorRuntime, allowManorCommand } from './knowledgeManorRuntime.js';
import { summarizeManorOperation } from './knowledgeManorOperation.js';
import { canEnterManor, knowledgeManorEnabled } from './knowledgeManorAccess.js';
import { lockLeaderboardFacts } from '../leaderboardSettlementLock.js';

const random = () => randomInt(0, 0x1_0000_0000) / 0x1_0000_0000;
const parsed = value => typeof value === 'string' ? JSON.parse(value) : value;
const commandDigest = input => createHash('sha256').update(JSON.stringify({ version: input.version, action: input.action, args: input.args })).digest('hex');

async function accountContext(db, userId, now) {
  const [[account]] = await db.query('SELECT role, del_flag FROM user WHERE id=? LIMIT 1', [userId]);
  if (!account || Number(account.del_flag) !== 0 || !canEnterManor(account.role)) {
    throw new ManorError('MANOR_ACCOUNT_UNAVAILABLE', 403);
  }
  const calendar = await getGrowthCalendarContext(userId, { db, now });
  const growth = await getGrowth(userId, { userRole: account.role, db, calendar });
  const daily = await getDailyQuestState(userId, growth, { db, calendar });
  const weekly = await getWeeklyChallenges(userId, { db, calendar });
  const [milestones] = await db.query("SELECT ref FROM points_log WHERE user_id=? AND reason='streak_milestone' AND ref IN ('7','30','100')", [userId]);
  const bestKnownStreak = Math.max(Number(growth.streak) || 0, ...milestones.map(row => Number(row.ref)));
  const supplyEligibility = {
    'streak-7': bestKnownStreak >= 7, 'streak-30': bestKnownStreak >= 30, 'streak-100': bestKnownStreak >= 100,
    'week-all': weekly.challenges.length > 0 && weekly.challenges.every(c => c.done),
  };
  return { now, calendar, memberActive: growth.memberActive, points: growth.points, dailyDone: daily.quests.map(q => Boolean(q.done)), quests: daily.quests, supplyEligibility };
}

function checkRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some(k => !['requestId', 'revision', 'version', 'action', 'args'].includes(k))
    || typeof input.requestId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(input.requestId)
    || !Number.isSafeInteger(input.revision) || input.revision < 0
    || typeof input.version !== 'string' || input.version.length > 32
    || typeof input.action !== 'string' || input.action.length > 48
    || !Array.isArray(input.args) || JSON.stringify(input.args).length > 2048) {
    throw new ManorError('MANOR_COMMAND_INVALID', 400);
  }
}

async function freeCastFirstSalePoints(conn, userId, before, after) {
  const remaining = new Set(after.fish.map(fish => fish.id));
  const sold = new Map(before.fish.filter(fish => !remaining.has(fish.id)).map(fish => [String(fish.id), fish.kind]));
  if (!sold.size) return 0;
  const ids = [...sold.keys()];
  // Atlas reads and daily water claims can occur during a cast. Legacy buybacks may lack an action.
  const [origins] = await conn.query(
    `SELECT o.action,
            CASE WHEN o.action = 'resolveCast' THEN JSON_UNQUOTE(JSON_EXTRACT(o.result_json, '$.result.fish.id'))
              ELSE JSON_UNQUOTE(JSON_EXTRACT(o.result_json, '$.result.id')) END AS fishId,
            CASE WHEN o.action = 'resolveCast' THEN JSON_UNQUOTE(JSON_EXTRACT(o.result_json, '$.result.fish.kind'))
              ELSE JSON_UNQUOTE(JSON_EXTRACT(o.result_json, '$.result.kind')) END AS fishKind,
            CASE WHEN o.action = 'resolveCast' THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(o.result_json, '$.castSource')), (
              SELECT CASE WHEN prior_op.action = 'beginCast' THEN JSON_UNQUOTE(JSON_EXTRACT(prior_op.result_json, '$.result')) END
                FROM knowledge_manor_operations prior_op
               WHERE prior_op.user_id = o.user_id AND prior_op.revision < o.revision
                 AND (prior_op.action NOT IN ('readAtlasEntry', 'claimAllDailyWater') OR prior_op.action IS NULL)
               ORDER BY prior_op.revision DESC LIMIT 1
            )) END AS baitSource
       FROM knowledge_manor_operations o
      WHERE o.user_id = ? AND (
        (o.action = 'resolveCast' AND JSON_UNQUOTE(JSON_EXTRACT(o.result_json, '$.result.fish.id')) IN (?))
        OR ((o.action = 'buyback' OR o.action IS NULL) AND JSON_UNQUOTE(JSON_EXTRACT(o.result_json, '$.result.id')) IN (?))
      ) ORDER BY o.revision DESC`,
    [userId, ids, ids],
  );
  let points = 0;
  for (const { action, fishId, fishKind, baitSource } of origins) {
    if (sold.get(fishId) !== fishKind) continue;
    sold.delete(fishId);
    if (action === 'resolveCast' && baitSource === 'free') points += manorModel.sellPrice(fishKind, MANOR_SPECIES);
    if (!sold.size) break;
  }
  return points;
}

/** The account growth lock serializes manor points with shop, lottery and growth rewards. */
export function createKnowledgeManorService({ db = pool, context = accountContext, rng = random, lockAccount = lockGrowthAccount, creditPoints = earnPoints, now = () => new Date(), runtimeReader = readManorRuntime } = {}) {
  async function readState(connection, userId, ctx) {
    const [[row]] = await connection.query('SELECT revision,state_json FROM knowledge_manors WHERE user_id=?', [userId]);
    const state = row ? parsed(row.state_json) : createManor(ctx);
    // 旧存档只保留 60 条明细。首次从真实出售流水恢复累计值，随下一次成功操作一并保存。
    if (!Number.isSafeInteger(state.lifetimeIncome) || state.lifetimeIncome < 0) {
      const [[sale]] = await connection.query(
        "SELECT COALESCE(SUM(delta), 0) AS income FROM points_log WHERE user_id=? AND reason='manor_sale' AND delta>0",
        [userId],
      );
      state.lifetimeIncome = Number(sale.income);
    }
    return { revision: Number(row?.revision || 0), state: projectManor(state, ctx) };
  }
  async function get(userId) {
    const conn = await db.getConnection();
    try {
      // Read points and inventory from one snapshot while purchases may be committing.
      await conn.beginTransaction();
      const ctx = await context(conn, userId, now());
      const value = { version: MANOR_VERSION, ...(await readState(conn, userId, ctx)), quests: ctx.quests || [], runtime:await runtimeReader(conn) };
      await conn.commit();
      return value;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  }
  async function writeCommand(conn, userId, ctx, input, current) {
    const digest = commandDigest(input);
    const next = executeManorCommand(current.state, input, { ...ctx, random: rng });
    const revision = current.revision + 1;
    if (!Number.isSafeInteger(revision)) throw new ManorError('MANOR_REVISION_INVALID');
    const meta = { manorVersion: MANOR_VERSION, manorAction: input.action };
    const ref = createHash('sha256').update(input.requestId).digest('hex');
    if (next.pointsDelta > 0) {
      if (input.action === 'sell' || input.action === 'sellAllWaitingFish') {
        const rankedPoints = await freeCastFirstSalePoints(conn, userId, current.state, next.state);
        if (rankedPoints > 0) {
          if (input.action === 'sell') meta.manorFreeCastFirstSale = true;
          else meta.manorFreeCastFirstSalePoints = rankedPoints;
        }
      }
      const credited = await creditPoints(userId, next.pointsDelta, 'manor_sale', ref, conn, { policyVersion: MANOR_VERSION, meta });
      if (!credited) throw new ManorError('MANOR_LEDGER_CONFLICT');
    } else if (next.pointsDelta < 0) {
      const cost = -next.pointsDelta;
      const [spent] = await conn.query('UPDATE user_growth SET points=points-? WHERE user_id=? AND points>=?', [cost, userId, cost]);
      if (spent.affectedRows !== 1) throw new ManorError('MANOR_POINTS_INSUFFICIENT');
      await conn.query('INSERT INTO points_log (user_id,delta,reason,ref,policy_version,meta) VALUES (?, ?, ?, ?, ?, ?)', [userId, -cost, 'manor_cost', ref, MANOR_VERSION, JSON.stringify(meta)]);
    }
    const stored = { ...next.state };
    delete stored.wallet; // user_growth.points remains the only balance.
    await conn.query(`INSERT INTO knowledge_manors (user_id,revision,state_json) VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE revision=VALUES(revision),state_json=VALUES(state_json)`, [userId, revision, JSON.stringify(stored)]);
    const summary = summarizeManorOperation(current.state,next.state,input.action,next.result);
    if (input.action === 'harvest' && summary.effectful) await lockLeaderboardFacts(conn);
    const receipt = { result: next.result ?? null };
    if (input.action === 'resolveCast' && next.result && current.state.castSource) receipt.castSource = current.state.castSource;
    await conn.query('INSERT INTO knowledge_manor_operations (user_id,request_id,command_hash,model_version,revision,result_json,points_delta,action,effectful,resource_delta_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [userId, input.requestId, digest, MANOR_VERSION, revision, JSON.stringify(receipt), next.pointsDelta,input.action,summary.effectful ? 1 : 0,JSON.stringify(summary.deltas)]);
    return { version: MANOR_VERSION, revision, state: next.state, result: next.result, replayed: false, quests: ctx.quests || [] };
  }
  async function execute(userId, input) {
    checkRequest(input);
    const digest = commandDigest(input);
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      await lockAccount(conn, userId);
      const ctx = await context(conn, userId, now());
      const [[receipt]] = await conn.query('SELECT command_hash,result_json FROM knowledge_manor_operations WHERE user_id=? AND request_id=? FOR UPDATE', [userId, input.requestId]);
      if (receipt) {
        if (receipt.command_hash !== digest) throw new ManorError('MANOR_REQUEST_CONFLICT');
        const current = await readState(conn, userId, ctx);
        const runtime = await runtimeReader(conn);
        await conn.commit();
        return { version: MANOR_VERSION, ...current, result: parsed(receipt.result_json).result, replayed: true, quests: ctx.quests || [], runtime };
      }
      // Recover a prior receipt before checking new-version gates or revision.
      if (input.version !== MANOR_VERSION) throw new ManorError('MANOR_VERSION_UNSUPPORTED');
      const runtime = await allowManorCommand(conn,input.action);
      const current = await readState(conn, userId, ctx);
      if (current.revision !== input.revision) throw new ManorError('MANOR_REVISION_CONFLICT');
      const value = await writeCommand(conn, userId, ctx, input, current);
      await conn.commit();
      return { ...value, runtime };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }
  /**
   * 主站只领取已开通庄园的每日任务水滴。调用方传入服务端任务事实与账号日历；
   * claim 时须已持有成长账号锁，存档、修订号及庄园审计收据随外部事务提交。
   */
  async function dailyWater(userId, { connection = db, calendar, quests, claim = false } = {}) {
    const empty = { available: false, water: 0, pending: 0, bucketFull: false };
    if (!knowledgeManorEnabled()) return empty;
    // 分别按同一账号命中主键，避免历史 user.id 与庄园 user_id 的排序规则互相比较。
    const [[row]] = await connection.query(`SELECT m.revision,m.state_json,u.role,u.del_flag
      FROM knowledge_manors m JOIN user u ON u.id=? WHERE m.user_id=? LIMIT 1`, [userId, userId]);
    if (!row?.state_json || Number(row.del_flag) !== 0 || !canEnterManor(row.role)) return empty;
    const saved = parsed(row.state_json);
    if (!saved.adopted) return empty;
    const runtime = await runtimeReader(connection, claim);
    if (runtime.mode !== 'open') return empty;
    // 水滴命令不会消费或发放积分；余额不参与此次投影，也不写入存档。
    const ctx = { now: now(), calendar, points: 0, dailyDone: quests.map((quest) => Boolean(quest.done)),
      supplyEligibility: saved.supplyEligibility || {} };
    const current = { revision: Number(row.revision), state: projectManor(saved, ctx) };
    const pending = manorModel.pendingDailyWater(current.state);
    const water = manorModel.availableDailyWater(current.state);
    if (claim && water > 0) {
      const value = await writeCommand(connection, userId, ctx,
        { version: MANOR_VERSION, revision: current.revision, requestId: randomUUID(), action: 'claimAllDailyWater', args: [] }, current);
      return { available: true, water: value.result.water, pending: value.result.pending,
        bucketFull: value.result.pending > 0 && value.state.water >= manorModel.RULES.waterCap };
    }
    return { available: true, water, pending, bucketFull: pending > 0 && water === 0 };
  }
  /**
   * Entry badge summary. It only counts what a returning player can collect right now:
   * earned daily water that fits, awaited harvests/crafts, stopped full storage and gifts.
   * Unfilled production and free daily supplies stay out so the badge does not glow all day.
   */
  async function attention(userId) {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[row]] = await conn.query('SELECT state_json FROM knowledge_manors WHERE user_id=?', [userId]);
      const saved = row ? parsed(row.state_json) : null;
      // The daily-task card explains the water rule with these numbers instead of copying it.
      const rule = { waterTiers: [...manorModel.RULES.dailyWaterTiers], dailyWater: manorModel.RULES.dailyWater };
      if (!saved?.adopted) {
        await conn.commit();
        return { fresh: true, water: 0, ripe: 0, rewards: 0, tankFull: 0, compostFull: false, crafted: false, ...rule };
      }
      const s = projectManor(saved, await context(conn, userId, now()));
      await conn.commit();
      return {
        fresh: false,
        water: manorModel.availableDailyWater(s),
        ripe: s.plots.filter((_, i) => manorModel.plotState(s, i) === 'ripe').length,
        rewards: manorModel.pendingLevelRewards(s).length,
        tankFull: s.fishSlots.filter(slot => manorModel.production(s, slot).ready >= manorModel.RULES.storageLimit).length,
        compostFull: manorModel.composterStatus(s).phase === 'full',
        crafted: manorModel.workshopStatus(s).phase === 'ready',
        ...rule,
      };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  }
  // 响应只提供鱼影和本轮窗口，具体鱼种及是否空竿留在事务存档中。
  function publicSnapshot(snapshot) {
    delete snapshot.state.castDraw;
    return snapshot;
  }
  return {
    get: async userId => publicSnapshot(await get(userId)),
    execute: async (userId, input) => publicSnapshot(await execute(userId, input)),
    attention, dailyWater,
  };
}

export const knowledgeManorService = createKnowledgeManorService();
