import { randomInt, randomUUID } from 'node:crypto';
import pool from '../db/index.js';
import { levelForExp } from './growth.js';
import { grantItem } from './items.js';
import { dayKeyAtOffset, getGrowthCalendarContext } from './growthPreferences.js';
import {
  ECONOMY_CATALOGS,
  freeDrawsFor as freeDrawsForCatalog,
  getEconomyRuntime,
  LEGACY_POINTS_ECONOMY_VERSION,
} from './pointsEconomyCatalog.js';
import {
  beginPointsEconomyOperation,
  completePointsEconomyOperation,
  PointsEconomyError,
} from './pointsEconomyOperations.js';
import { creditAiBonusTokens } from './aiBonusWallet.js';
import { acquisitionMeta, ACQUISITION_VERSION } from './assetAcquisition.js';

export function freeDrawsFor(level, version) {
  return freeDrawsForCatalog(level, version);
}

function levelOf(exp) {
  return levelForExp(Number(exp) || 0);
}

// 最近日期快照会被时区切换覆盖；逐日额度必须读取不可变流水。
// 写入方已锁住成长账号，current read 避免收据查询建立的 RR 旧快照。
// 行数受当日额度约束，不另设 LIMIT：写死上限会在额度调高后漏计。
async function freeDrawsUsed(db, userId, day, growth, { lock = false } = {}) {
  const [rows] = await db.query(
    `SELECT id FROM points_log WHERE user_id = ? AND reason = 'lottery_free' AND ref = ?${lock ? ' FOR UPDATE' : ''}`,
    [userId, day],
  );
  const snapshot = growth.lottery_free_day === day ? Math.max(0, Number(growth.lottery_free_used) || 0) : 0;
  return Math.max(rows.length, snapshot);
}

function poolWeight(pool) {
  return pool.reduce((sum, item) => sum + Number(item.weight || 0), 0);
}

export function pickWeighted(pool, randomIntFn = randomInt) {
  const totalWeight = poolWeight(pool);
  if (!pool.length || !Number.isSafeInteger(totalWeight) || totalWeight <= 0) {
    throw new Error('LOTTERY_POOL_INVALID');
  }
  let cursor = randomIntFn(totalWeight);
  if (!Number.isSafeInteger(cursor) || cursor < 0 || cursor >= totalWeight) {
    throw new Error('LOTTERY_RANDOM_OUT_OF_RANGE');
  }
  for (const item of pool) {
    cursor -= item.weight;
    if (cursor < 0) return item;
  }
  return pool[pool.length - 1];
}

function prizeRates(pool, pityPool = []) {
  const totalWeight = poolWeight(pool);
  const pityWeight = poolWeight(pityPool);
  return pool.map((item) => ({
    id: item.id,
    kind: item.kind,
    amount: item.amount,
    name: item.name,
    rate: +((item.weight / totalWeight) * 100).toFixed(2),
    normalRate: +((item.weight / totalWeight) * 100).toFixed(2),
    pityRate: item.tier === 'rare' && pityWeight ? +((item.weight / pityWeight) * 100).toFixed(2) : 0,
    rare: item.tier === 'rare',
  }));
}

async function grantReward(conn, userId, prize, { mode, version, operationRef, drawIndex }) {
  const c4 = version !== LEGACY_POINTS_ECONOMY_VERSION;
  const reasonPrefix = mode === 'free' ? 'lottery_free' : 'lottery_paid';
  if (
    mode === 'free' && c4 && ['storage', 'card'].includes(prize.kind)
    && !ECONOMY_CATALOGS[version].freePolicy.allowsAssetRewards
  ) {
    throw new Error('FREE_LOTTERY_ASSET_POLICY_VIOLATION');
  }
  if (prize.kind === 'points') {
    const reason = c4 ? `${reasonPrefix}_win` : 'lottery_win';
    await conn.query('INSERT INTO points_log (user_id, delta, reason, ref) VALUES (?, ?, ?, ?)', [
      userId,
      prize.amount,
      reason,
      prize.id,
    ]);
    await conn.query('UPDATE user_growth SET points = points + ? WHERE user_id = ?', [prize.amount, userId]);
  } else if (prize.kind === 'storage') {
    await conn.query('UPDATE user_growth SET storage_bonus_mb = storage_bonus_mb + ? WHERE user_id = ?', [
      prize.amount,
      userId,
    ]);
    await conn.query('INSERT INTO points_log (user_id, delta, reason, ref, meta) VALUES (?, 0, ?, ?, ?)', [
      userId,
      c4 ? `${reasonPrefix}_asset` : 'lottery_storage',
      prize.id,
      JSON.stringify(acquisitionMeta('storage', prize.amount, reasonPrefix)),
    ]);
  } else if (prize.kind === 'card') {
    const grant = await grantItem(conn, userId, 'makeup_card', prize.amount, {
      sourceType: reasonPrefix,
      sourceRef: `${operationRef}:${drawIndex}`,
    });
    if (!grant?.ok || Number(grant.qty) !== prize.amount) throw new Error('MAKEUP_CARD_GRANT_FAILED');
  } else if (prize.kind === 'ai_pack') {
    await creditAiBonusTokens(conn, {
      userId,
      amountTokens: prize.amount,
      sourceType: reasonPrefix,
      sourceRef: `${operationRef}:${drawIndex}:${prize.id}`,
      idempotencyKey: `lottery:${operationRef}:${drawIndex}:ai`,
      policyVersion: version,
    });
    if (c4) {
      await conn.query('INSERT INTO points_log (user_id, delta, reason, ref, meta) VALUES (?, 0, ?, ?, ?)', [
        userId,
        mode === 'free' ? 'lottery_free_asset' : 'lottery_paid_asset',
        prize.id,
        JSON.stringify({ assetType: 'ai_tokens', assetAmount: prize.amount }),
      ]);
    }
  }
  return {
    id: prize.id,
    kind: prize.kind,
    amount: prize.amount,
    name: prize.name,
    rare: prize.tier === 'rare',
  };
}

export async function drawLottery(
  userId,
  {
    times = 1,
    free = false,
    mode = null,
    userRole = null,
    calendar = null,
    clientRequestId = null,
    economyVersion = null,
    expectedCost = null,
    randomIntFn = randomInt,
  } = {},
) {
  const runtime = getEconomyRuntime();
  const hasWriteProtocol = Boolean(
    clientRequestId && economyVersion && expectedCost !== null && expectedCost !== undefined,
  );
  if (runtime.requireWriteVersion && hasWriteProtocol) {
    if ((mode !== 'free' && mode !== 'paid') || (free === true && mode !== 'free')) {
      throw new PointsEconomyError('INVALID_DRAW_MODE', '抽奖方式无效，请刷新页面后重试');
    }
    const requestedTimes = Number(times);
    if ((mode === 'free' && requestedTimes !== 1) || (mode === 'paid' && ![1, 10].includes(requestedTimes))) {
      throw new PointsEconomyError('INVALID_DRAW_TIMES', '抽奖次数无效，请刷新页面后重试');
    }
  }
  const drawMode = mode === 'free' || free === true ? 'free' : 'paid';
  const n = drawMode === 'free' ? 1 : Number(times) === 10 ? 10 : 1;
  const policy = drawMode === 'free' ? runtime.catalog.freePolicy : runtime.catalog.paidPolicy;
  const cost = drawMode === 'free' ? 0 : n === 10 ? policy.tenCost : policy.singleCost;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const operation = await beginPointsEconomyOperation(conn, {
      userId,
      operationType: `lottery_${drawMode}`,
      payload: { mode: drawMode, times: n },
      clientRequestId,
      economyVersion,
      expectedCost,
      actualCost: cost,
      runtime,
    });
    if (operation.replay) {
      await conn.commit();
      return operation.replay;
    }
    if (drawMode === 'free' && !runtime.freeLotteryEnabled) {
      await conn.rollback();
      return { ok: false, reason: 'maintenance', code: 'POINTS_LOTTERY_FREE_DISABLED', msg: '每日惊喜维护中' };
    }
    if (drawMode === 'paid' && !runtime.paidLotteryEnabled) {
      await conn.rollback();
      return { ok: false, reason: 'maintenance', code: 'POINTS_LOTTERY_PAID_DISABLED', msg: '积分抽奖维护中' };
    }

    const paidStateColumns = drawMode === 'paid' ? ', lottery_paid_count, lottery_paid_pity_progress' : '';
    const [rows] = await conn.query(
      `SELECT points, exp, lottery_count, lottery_free_day, lottery_free_used${paidStateColumns},
              EXISTS(SELECT 1 FROM lifetime_memberships m WHERE m.user_id=BINARY user_growth.user_id) AS member_active
         FROM user_growth WHERE user_id = ? FOR UPDATE`,
      [userId],
    );
    const growth = rows[0];
    if (!growth) {
      await conn.rollback();
      return { ok: false, reason: 'no_growth', msg: '成长数据未初始化，先签到试试' };
    }

    const c4 = runtime.economyVersion !== LEGACY_POINTS_ECONOMY_VERSION;
    const accountCalendar =
      drawMode === 'free' ? calendar || (await getGrowthCalendarContext(userId, { db: conn })) : calendar;
    const today = accountCalendar?.dayKey || dayKeyAtOffset();
    if (drawMode === 'free') {
      const allowance = freeDrawsFor(levelOf(growth.exp), runtime.economyVersion) + Number(growth.member_active || 0);
      const usedToday = await freeDrawsUsed(conn, userId, today, growth, { lock: true });
      if (usedToday >= allowance) {
        await conn.rollback();
        return { ok: false, reason: 'no_free', msg: '今日免费次数已用完' };
      }
      await conn.query('UPDATE user_growth SET lottery_free_day = ?, lottery_free_used = ? WHERE user_id = ?', [
        today,
        usedToday + 1,
        userId,
      ]);
      await conn.query("INSERT INTO points_log (user_id, delta, reason, ref) VALUES (?, 0, 'lottery_free', ?)", [
        userId,
        today,
      ]);
    } else {
      if (Number(growth.points) < cost) {
        await conn.rollback();
        return { ok: false, reason: 'insufficient', msg: '积分不足' };
      }
      await conn.query('UPDATE user_growth SET points = points - ? WHERE user_id = ?', [cost, userId]);
      await conn.query('INSERT INTO points_log (user_id, delta, reason, ref) VALUES (?, ?, ?, ?)', [
        userId,
        -cost,
        c4 ? 'lottery_paid_cost' : 'lottery_cost',
        n === 10 ? 'x10' : 'x1',
      ]);
    }

    const pityEvery = runtime.catalog.paidPolicy.pityEvery;
    const rarePool = policy.pool.filter((item) => item.tier === 'rare');
    const legacyBase = Number(growth.lottery_count) || 0;
    const paidBase = c4
      ? drawMode === 'paid'
        ? Number(growth.lottery_paid_pity_progress) || 0
        : null
      : legacyBase % pityEvery;
    let pityProgress = paidBase ?? 0;
    const results = [];
    const pityHitIndexes = [];
    const operationRef = String(operation.operationId || randomUUID());
    for (let index = 1; index <= n; index++) {
      let guaranteed = false;
      if (drawMode === 'paid' || (!c4 && policy.countsPaidPity)) {
        pityProgress += 1;
        guaranteed = pityProgress >= pityEvery;
        if (guaranteed) pityProgress = 0;
      }
      const prize = pickWeighted(guaranteed ? rarePool : policy.pool, randomIntFn);
      const reward = await grantReward(conn, userId, prize, {
        mode: drawMode,
        version: runtime.economyVersion,
        operationRef,
        drawIndex: index,
      });
      results.push({ index, ...reward, guaranteed });
      if (guaranteed) pityHitIndexes.push(index);
    }

    if (c4 && drawMode === 'paid') {
      await conn.query(
        `UPDATE user_growth
            SET lottery_count = lottery_count + ?,
                lottery_paid_count = lottery_paid_count + ?,
                lottery_paid_pity_progress = ?
          WHERE user_id = ?`,
        [n, n, pityProgress, userId],
      );
    } else if (c4) {
      await conn.query('UPDATE user_growth SET lottery_count = lottery_count + ? WHERE user_id = ?', [n, userId]);
    } else {
      await conn.query('UPDATE user_growth SET lottery_count = lottery_count + ? WHERE user_id = ?', [n, userId]);
    }

    const [balances] = await conn.query(
      'SELECT points, storage_bonus_mb, ai_bonus_tokens, streak_protect_cards FROM user_growth WHERE user_id = ? LIMIT 1',
      [userId],
    );
    const balance = balances[0] || {};
    const result = {
      ok: true,
      idempotent: false,
      acquisitionVersion: ACQUISITION_VERSION,
      economyVersion: runtime.economyVersion,
      mode: drawMode,
      cost,
      free: drawMode === 'free',
      points: Number(balance.points || 0),
      results,
      pityTriggered: pityHitIndexes.length > 0,
      pityHitIndexes,
      ...(paidBase === null
        ? {}
        : {
            pityProgressBefore: paidBase,
            pityProgressAfter: pityProgress,
            nextPityIn: pityEvery - pityProgress || pityEvery,
          }),
      poolVersion: policy.poolVersion,
      assets: {
        storageBonusMb: Number(balance.storage_bonus_mb || 0),
        aiBonusTokens: Number(balance.ai_bonus_tokens || 0),
        protectCards: Number(balance.streak_protect_cards || 0),
      },
    };
    await completePointsEconomyOperation(conn, operation, {
      ...result,
      request: { mode: drawMode, times: n },
    });
    await conn.commit();
    return result;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      // 保留原始错误。
    }
    if (error instanceof PointsEconomyError) throw error;
    throw error;
  } finally {
    conn.release();
  }
}

export async function getLotteryStatus(userId, { userRole = null, calendar = null } = {}) {
  const runtime = getEconomyRuntime();
  let growth = {};
  if (userId && userId !== 'visitor') {
    const [rows] = await pool.query(
      `SELECT points, exp, lottery_count, lottery_paid_count, lottery_paid_pity_progress,
              lottery_free_day, lottery_free_used,
              EXISTS(SELECT 1 FROM lifetime_memberships m WHERE m.user_id=BINARY user_growth.user_id) AS member_active
         FROM user_growth WHERE user_id = ? LIMIT 1`,
      [userId],
    );
    growth = rows[0] || {};
  }
  const accountCalendar =
    userId && userId !== 'visitor' ? calendar || (await getGrowthCalendarContext(userId)) : calendar;
  const today = accountCalendar?.dayKey || dayKeyAtOffset();
  const level = levelOf(growth.exp);
  const freeDaily = freeDrawsFor(level, runtime.economyVersion) + Number(growth.member_active || 0);
  const usedToday = userId && userId !== 'visitor' ? await freeDrawsUsed(pool, userId, today, growth) : 0;
  const freeRemaining = Math.max(0, freeDaily - usedToday);
  const c4 = runtime.economyVersion !== LEGACY_POINTS_ECONOMY_VERSION;
  const pityEvery = runtime.catalog.paidPolicy.pityEvery;
  const pityProgress = c4
    ? Number(growth.lottery_paid_pity_progress) || 0
    : (Number(growth.lottery_count) || 0) % pityEvery;
  const rarePool = runtime.catalog.paidPolicy.pool.filter((item) => item.tier === 'rare');
  // C3 的免费抽仍与付费抽共享奖池并推进同一保底，灰度兼容期必须展示真实保底概率；
  // C4 的每日惊喜不计付费保底，因此只展示普通概率，不能把保底列误带到免费池。
  const freePool = prizeRates(
    runtime.catalog.freePolicy.pool,
    runtime.catalog.freePolicy.countsPaidPity ? rarePool : [],
  );
  const paidPool = prizeRates(runtime.catalog.paidPolicy.pool, rarePool);
  const paid = {
    enabled: runtime.paidLotteryEnabled,
    singleCost: runtime.catalog.paidPolicy.singleCost,
    tenCost: runtime.catalog.paidPolicy.tenCost,
    pityEvery,
    pityProgress,
    toPity: pityEvery - pityProgress || pityEvery,
    poolVersion: runtime.catalog.paidPolicy.poolVersion,
    pool: paidPool,
    overflowPolicy: null,
  };
  const free = {
    enabled: runtime.freeLotteryEnabled,
    daily: freeDaily,
    remaining: freeRemaining,
    countsPaidPity: runtime.catalog.freePolicy.countsPaidPity,
    poolVersion: runtime.catalog.freePolicy.poolVersion,
    pool: freePool,
  };
  return {
    economyVersion: runtime.economyVersion,
    points: Number(growth.points || 0),
    level,
    timezone: accountCalendar?.timezone || 'Asia/Shanghai',
    free,
    paid,
    // 兼容旧前端的只读字段；新版前端只使用 free / paid 分组。
    count: c4 ? Number(growth.lottery_paid_count || 0) : Number(growth.lottery_count || 0),
    toPity: paid.toPity,
    singleCost: paid.singleCost,
    tenCost: paid.tenCost,
    pityEvery,
    pityCountsFreeDraws: free.countsPaidPity,
    overflowPolicy: paid.overflowPolicy,
    freeDaily,
    freeRemaining,
    pool: paidPool,
  };
}
