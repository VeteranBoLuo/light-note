import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { localSqlStatements } from '../localSqlStatements.js';

const state = vi.hoisted(() => ({ db: null }));
vi.mock('../../db/index.js', () => ({
  default: { query: (...args) => state.db.query(...args), getConnection: () => state.db.getConnection() },
}));
vi.mock('../notificationRealtimeEvents.js', () => ({ queueNotificationChange: vi.fn() }));

import { readLeaderboard, readLeaderboardAvatar, readProfileLeaderboardHonors, readWeeklyLeaderboardRank } from './leaderboardRead.js';
import { assertLeaderboardReady, runLeaderboardSettlement } from './leaderboardSettlement.js';
import { readPodiums } from './leaderboardStreaks.js';
import { earnPoints } from '../points.js';

const socketPath = process.env.LIGHTNOTE_TEST_MYSQL_SOCKET;
const schema = 'leaderboard_' + randomUUID().replaceAll('-', '');
const config = { openWeek: '2026-11-02', firstRewardWeek: '2026-11-09', rewardsEnabled: false };
const current = new Date('2026-11-15T12:00:00+08:00');
const monday = new Date('2026-11-16T00:00:00+08:00');

describe.skipIf(!socketPath)('积分排行榜 · 隔离 MySQL', () => {
  let admin;
  let created = false;
  let serverOffset;
  beforeAll(async () => {
    if (!/^\/(?:private\/)?tmp\//.test(socketPath)) throw new Error('Temporary socket required');
    admin = await mysql.createConnection({ socketPath, user: 'root' });
    const [[server]] = await admin.query('SELECT @@skip_networking AS isolated, TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW()) AS offsetMinutes');
    if (Number(server.isolated) !== 1) throw new Error('Isolated MySQL required');
    serverOffset = Number(server.offsetMinutes);
    await admin.query('CREATE DATABASE ' + schema);
    created = true;
    state.db = mysql.createPool({ socketPath, user: 'root', database: schema, connectionLimit: 6 });
    const ddl = [
      "CREATE TABLE user (id VARCHAR(255) PRIMARY KEY, role VARCHAR(32), del_flag VARCHAR(1) NOT NULL DEFAULT '0', alias VARCHAR(255), head_picture LONGTEXT, preferences JSON) ENGINE=InnoDB DEFAULT CHARSET=utf8",
      'CREATE TABLE security_account_bans (user_id VARCHAR(64) PRIMARY KEY, is_active TINYINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
      'CREATE TABLE community_chat_user_identities (user_id VARCHAR(255) CHARACTER SET utf8 PRIMARY KEY, community_id VARCHAR(11) CHARACTER SET ascii UNIQUE) ENGINE=InnoDB',
      'CREATE TABLE user_growth (user_id VARCHAR(64) PRIMARY KEY, points INT NOT NULL DEFAULT 0, storage_bonus_mb INT NOT NULL DEFAULT 0) ENGINE=InnoDB',
      'CREATE TABLE points_log (id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id VARCHAR(64), delta INT, reason VARCHAR(32), ref VARCHAR(64), policy_version VARCHAR(32), meta JSON, create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY idx_owner_reason (user_id, reason, ref)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci',
      'CREATE TABLE knowledge_manor_operations (id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id VARCHAR(64), action VARCHAR(32), effectful TINYINT, created_at DATETIME) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      "CREATE TABLE points_grant_operations (id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id VARCHAR(64), request_id VARCHAR(96), operation_type VARCHAR(32), operation_hash CHAR(64), points INT, reason VARCHAR(32), ref VARCHAR(64), policy_version VARCHAR(32), status VARCHAR(16) DEFAULT 'pending', result_json JSON, UNIQUE KEY owner_request (user_id, request_id)) ENGINE=InnoDB",
      'CREATE TABLE notification (id CHAR(36) PRIMARY KEY, user_id CHAR(36), type VARCHAR(32), title VARCHAR(255), content TEXT, link VARCHAR(255), meta JSON, batch_id CHAR(36), source_type VARCHAR(32), source_id VARCHAR(64), is_read TINYINT, browser_push_pending TINYINT, browser_push_created_at DATETIME(6), UNIQUE KEY notify_source (user_id, source_type, source_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
    ];
    for (const statement of ddl) await state.db.query(statement);
    const conn = await state.db.getConnection();
    try {
      for (const filename of [
        '20261116_points_leaderboard.sql',
        '20261116_points_leaderboard_freeze_lock.sql',
        '20261202_leaderboard_monthly_storage_reward.sql',
      ]) {
        const migration = await readFile(new URL('../../migrations/' + filename, import.meta.url), 'utf8');
        for (const statement of localSqlStatements(migration)) await conn.query(statement);
      }
    } finally {
      conn.release();
    }
  });
  afterAll(async () => {
    await state.db?.end();
    if (created) await admin.query('DROP DATABASE ' + schema);
    await admin?.end();
  });
  beforeEach(async () => {
    for (const table of ['leaderboard_results', 'leaderboard_periods', 'points_grant_operations', 'user_growth', 'points_log', 'knowledge_manor_operations', 'notification', 'community_chat_user_identities', 'security_account_bans', 'user']) {
      await state.db.query('DELETE FROM ' + table);
    }
  });

  function dbTime(beijingDateTime) {
    const ms = new Date(beijingDateTime.replace(' ', 'T') + '+08:00').getTime() + serverOffset * 60_000;
    return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  }
  async function user(id, nickname, communityId = null, role = 'user', avatar = null) {
    await state.db.query('INSERT INTO user(id, alias, role, head_picture) VALUES (?, ?, ?, ?)', [id, nickname, role, avatar]);
    if (communityId) await state.db.query('INSERT INTO community_chat_user_identities VALUES (?, ?)', [id, communityId]);
  }
  async function point(id, reason, delta, at = '2026-11-09 00:00:00', action = null, meta = {}) {
    await state.db.query('INSERT INTO points_log(user_id, reason, delta, create_time, meta) VALUES (?, ?, ?, ?, ?)',
      [id, reason, delta, dbTime(at), action ? JSON.stringify({ manorAction: action, ...meta }) : null]);
  }
  async function harvest(id, at, effective) {
    await state.db.query("INSERT INTO knowledge_manor_operations(user_id, action, effectful, created_at) VALUES (?, 'harvest', ?, ?)",
      [id, effective, dbTime(at)]);
  }
  async function read(viewer, board = 'week', previous = false, now = current) {
    return readLeaderboard(viewer, board, previous, { db: state.db, config, now });
  }
  async function seedWeek({ skipRank = 3 } = {}) {
    for (let index = 1; index <= 7; index++) {
      const id = 'player-' + index;
      await user(id, '玩家' + index);
      await point(id, 'checkin', 210 - 10 * index);
      if (index === skipRank) continue;
      await harvest(id, '2026-11-10 09:00:00', 1);
      await harvest(id, '2026-11-11 09:00:00', 1);
    }
  }

  it('连续前三按正式周榜相邻周期计算，换名次不断档，未达标后保留历史最佳', async () => {
    await user('podium', 'podium');
    const db = state.db;
    const weeks = ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'];
    for (const [i, slot] of [2, null, 3, 1, 2, 3, null].entries()) {
      await db.query("INSERT INTO leaderboard_periods (board,period_key,period_end,mode,state) VALUES ('week',?,?,'reward','complete')",
        [weeks[i], weeks[i + 1]]);
      await db.query("INSERT INTO leaderboard_results (board,period_key,user_id,position,score,active_days,reward_slot) VALUES ('week',?,'podium',?,150,?,?)",
        [weeks[i], slot ?? 3, slot ? 4 : 1, slot]);
      if (i === 4) expect(await readPodiums(db, 'podium')).toMatchObject({ weeklyPodiums: 4, bestWeeklyPodiumStreak: 3 });
    }
    expect(await readPodiums(db, 'podium')).toMatchObject({ weeklyPodiums: 5, bestWeeklyPodiumStreak: 4, victoryProgress: 1 });
  });

  it('连续三周前三起返回连续前三，两连冠优先，掉出前三或未达标后消失', async () => {
    const db = state.db;
    const env = { POINTS_LEADERBOARD_OPEN_WEEK: config.openWeek };
    const weeks = ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04'];
    await user('steady', 'steady', 'ln_7K2M8A');
    // 名次 2、3、1、1、2、2（未达标）、3，依次覆盖起算、换名次、两连冠、连冠中断和重新计算。
    const cases = [
      [2, true, {}], [3, true, {}], [1, true, { podiumStreak: 3 }], [1, true, { streak: 2 }],
      [2, true, { podiumStreak: 5 }], [2, false, {}], [3, true, {}],
    ];
    for (const [index, [position, qualified, expected]] of cases.entries()) {
      await db.query("INSERT INTO leaderboard_periods (board,period_key,period_end,mode,state) VALUES ('week',?,?,'reward','complete')",
        [weeks[index], weeks[index + 1]]);
      await db.query("INSERT INTO leaderboard_results (board,period_key,user_id,position,score,active_days,reward_slot) VALUES ('week',?,'steady',?,150,?,?)",
        [weeks[index], position, qualified ? 4 : 1, qualified ? position : null]);
      await point('steady', 'checkin', 10, weeks[index + 1] + ' 11:00:00');
      const now = new Date(weeks[index + 1] + 'T12:00:00+08:00');
      const { mine } = await read('steady', 'week', false, now);
      const [honor] = await readProfileLeaderboardHonors('steady', { db, env, now });
      expect(mine.previousWeekRank).toBe(position);
      for (const entry of [mine, honor]) {
        expect({ streak: entry.streak, podiumStreak: entry.podiumStreak })
          .toEqual({ streak: undefined, podiumStreak: undefined, ...expected });
      }
    }
  });

  it('追溯跨年正式连冠，断档、未达标和月榜递补不延续，保留最高纪录', async () => {
    const db = state.db;
    await user('winner', 'winner');
    const add = async (board, start, end, position = 1, slot = 1, mode = 'reward') => {
      await db.query("INSERT INTO leaderboard_periods (board,period_key,period_end,mode,state) VALUES (?,?,?,?,'frozen')",
        [board, start, end, mode]);
      await db.query('INSERT INTO leaderboard_results (board,period_key,user_id,position,score,active_days,reward_slot) VALUES (?,?,?, ?,210,7,?)',
        [board, start, 'winner', position, slot]);
    };
    await add('week', '2026-12-07', '2026-12-14', 1, null, 'observation');
    await add('week', '2026-12-14', '2026-12-21');
    await add('week', '2026-12-21', '2026-12-28');
    await add('week', '2026-12-28', '2027-01-04');
    await add('month', '2026-11-01', '2026-12-01', 2);
    await add('month', '2026-12-01', '2027-01-01');
    expect(await readPodiums(db, 'winner')).toMatchObject({ weeklyPodiums: 3, bestWeeklyPodiumStreak: 3, victoryProgress: 3, best: { week: 3, month: 1 } });
    await add('week', '2027-01-04', '2027-01-11');
    await point('winner', 'checkin', 10, '2027-01-12 11:00:00');
    const january = new Date('2027-01-13T12:00:00+08:00');
    expect((await read('winner', 'week', false, january)).mine).toMatchObject({ streak: 4 });
    await add('week', '2027-01-11', '2027-01-18', 1, null);
    await add('week', '2027-01-25', '2027-02-01');
    await add('month', '2027-01-01', '2027-02-01');
    await point('winner', 'checkin', 10, '2027-02-02 11:00:00');
    const now = new Date('2027-02-03T12:00:00+08:00');
    expect((await read('winner', 'month', false, now)).mine).toMatchObject({ previousMonthChampion: true, streak: 2 });
    expect((await read('winner', 'week', false, now)).mine.streak).toBeUndefined();
    expect(await readPodiums(db, 'winner')).toMatchObject({ weeklyPodiums: 5, victoryProgress: 4, best: { week: 4, month: 2 } });
    expect(await readProfileLeaderboardHonors('winner', { db, now, env: { POINTS_LEADERBOARD_OPEN_WEEK: config.openWeek } }))
      .toContainEqual(expect.objectContaining({ board: 'month', streak: 2 }));
  });

  it('实时周榜按账号显示上周冻结的前三名，即使上周未发奖', async () => {
    await seedWeek();
    for (const [id, score] of [['player-2', 240], ['player-4', 230], ['player-3', 220], ['player-1', 210]]) {
      await point(id, 'checkin', score, '2026-11-16 00:00:00');
    }
    const live = () => read('player-2', 'week', false, monday);
    expect((await live()).rows.every((row) => row.previousWeekRank === null)).toBe(true);

    await runLeaderboardSettlement({ db: state.db, config, now: monday });
    const result = await live();
    expect(result.rows.map(({ nickname, previousWeekRank, champion }) => [nickname, previousWeekRank, champion])).toEqual([
      ['玩家2', 2, false], ['玩家4', null, false], ['玩家3', 3, false], ['玩家1', 1, true],
    ]);
    expect(result.mine).toMatchObject({ rank: 1, previousWeekRank: 2 });
    expect((await read('player-3', 'week', true, monday)).mine).toMatchObject({ rank: 3, rewardState: 'none' });
    expect((await read('player-2', 'month', false, monday)).rows.every((row) => row.previousWeekRank === null)).toBe(true);
  });

  it('名片按北京时间读取上周前三与上月前十的冻结原始名次', async () => {
    const db = state.db;
    const week = { start: '2026-12-28', end: '2027-01-04' };
    const month = { start: '2026-12-01', end: '2027-01-01' };
    const env = { POINTS_LEADERBOARD_OPEN_WEEK: '2026-11-02', POINTS_LEADERBOARD_MONTHLY_REWARD_MONTH: '2026-12' };
    const now = new Date('2027-01-04T00:00:00+08:00');
    for (const id of ['both', 'week-only', 'month-only', 'outside', 'old', 'banned']) await user(id, id);
    await db.query('INSERT INTO security_account_bans VALUES (?, 1)', ['banned']);
    await db.query('INSERT INTO leaderboard_periods (board, period_key, period_end, mode, state) VALUES ?', [[
      ['week', week.start, week.end, 'observation', 'complete'],
      ['month', month.start, month.end, 'reward', 'frozen'],
      ['week', '2026-12-21', week.start, 'observation', 'complete'],
    ]]);
    await db.query(
      `INSERT INTO leaderboard_results (board, period_key, user_id, position, score, active_days, reward_slot) VALUES ?`,
      [[
        ['week', week.start, 'both', 2, 24, 1, null],
        ['week', week.start, 'week-only', 3, 23, 1, null],
        ['week', week.start, 'outside', 4, 22, 1, null],
        ['week', week.start, 'banned', 1, 25, 1, null],
        ['week', '2026-12-21', 'old', 1, 25, 1, null],
        ['month', month.start, 'both', 8, 160, 6, 2],
        ['month', month.start, 'month-only', 10, 10, 1, null],
        ['month', month.start, 'outside', 11, 9, 1, null],
      ]],
    );
    const honors = (id, options = {}) => readProfileLeaderboardHonors(id, { db, env, now, ...options });
    expect(await honors('both')).toEqual([
      { board: 'week', rank: 2, range: week },
      { board: 'month', rank: 8, range: month },
    ]);
    expect(await honors('week-only')).toEqual([{ board: 'week', rank: 3, range: week }]);
    expect(await honors('month-only')).toEqual([{ board: 'month', rank: 10, range: month }]);
    for (const id of ['outside', 'old', 'banned', 'missing']) expect(await honors(id)).toEqual([]);
    expect(await honors('both', { env: {} })).toEqual([]);
    // 开榜周只限制周榜，月榜以已登记的月份为准，与月榜列表一致。
    expect(await honors('both', { env: { POINTS_LEADERBOARD_OPEN_WEEK: week.end } })).toEqual([
      { board: 'month', rank: 8, range: month },
    ]);
    await db.query("UPDATE leaderboard_periods SET state = 'open' WHERE board = 'month'");
    expect(await honors('both')).toEqual([{ board: 'week', rank: 2, range: week }]);
  });

  it('同一周期重新打开实时榜会读到刚到账的签到积分', async () => {
    const id = 'fresh-checkin';
    await user(id, '新签到');
    const boards = ['week', 'month', 'total'];
    const readCurrent = (board) => readLeaderboard(id, board, false, { config, now: current });

    for (const board of boards) {
      expect(await readCurrent(board)).toMatchObject({ total: 0, mine: null, ownDays: 0 });
    }
    await point(id, 'checkin', 15, '2026-11-15 11:59:59');

    for (const board of boards) {
      expect(await readCurrent(board)).toMatchObject({
        total: 1,
        mine: { rank: 1, score: 15, activeDays: 1, sources: { checkin: 15 } },
        ownDays: 1,
      });
    }
  });

  it('自动上榜，按到账累计合规收入，去重有效日并使用最新公开资料', async () => {
    const source = 'data:image/png;base64,YWJj';
    await user('internal-1', '同名', 'ln_7K2M8A', 'user', source);
    await user('internal-2', '同名', 'ln_9N4R6P');
    await user('phone-like', '+86 138-1234-5724', 'ln_6V4T2B');
    await user('internal-root', '内测', null, 'root');
    await user('banned', '封禁');
    await user('harvest-only', '收获');
    await state.db.query("INSERT INTO security_account_bans VALUES ('banned', 1)");

    await point('internal-1', 'checkin', 20);
    await point('internal-1', 'quest', 15);
    await point('internal-1', 'manor_sale', 74, '2026-11-10 08:00:00', 'sellCrop');
    await point('internal-1', 'manor_sale', 10, '2026-11-15 23:59:59', 'sellAllCrops');
    await point('internal-1', 'checkin', 270, '2026-11-08 23:59:59');
    await point('internal-1', 'checkin', 280, '2026-11-16 00:00:00');
    await point('internal-1', 'achievement', 300, '2026-11-09 00:00:00');
    await point('internal-1', 'streak_milestone', 100, '2026-11-09 00:00:00');
    await point('internal-1', 'manor_sale', 999, '2026-11-09 00:00:00', 'sell');
    await point('internal-1', 'manor_sale', 5, '2026-11-12 08:00:00', 'sell', { manorFreeCastFirstSale: true });
    await point('internal-1', 'manor_sale', 999, '2026-11-12 08:00:00', 'sell', { manorFreeCastFirstSale: 'true' });
    await point('internal-1', 'manor_sale', 23, '2026-11-13 08:00:00', 'sellAllWaitingFish', { manorFreeCastFirstSalePoints: 6 });
    await point('internal-1', 'manor_sale', 999, '2026-11-13 08:00:00', 'sellAllWaitingFish');
    await point('internal-1', 'manor_sale', 999, '2026-11-13 08:00:00', 'sellAllWaitingFish', { manorFreeCastFirstSalePoints: '999' });
    await point('internal-1', 'manor_sale', 2, '2026-11-13 08:00:00', 'sellAllWaitingFish', { manorFreeCastFirstSalePoints: 999 });
    await point('internal-1', 'manor_sale', 350);
    for (const reason of ['lottery_free_win', 'lottery_paid_win', 'lottery_paid_compensation', 'leaderboard_reward', 'campaign', 'admin', 'correction', 'toolbox_release']) {
      await point('internal-1', reason, 999);
    }
    await point('internal-1', 'buy', -600);
    await harvest('internal-1', '2026-11-09 01:00:00', 1);
    await harvest('internal-1', '2026-11-10 01:00:00', 1);
    await harvest('internal-1', '2026-11-12 01:00:00', 0);
    await harvest('internal-1', '2026-11-16 00:00:00', 1);
    await harvest('harvest-only', '2026-11-10 08:00:00', 1);
    await point('internal-2', 'weekly', 100);
    await point('phone-like', 'quest', 21);
    await point('internal-root', 'checkin', 9999);
    await point('banned', 'checkin', 8888);

    const weekly = await read('internal-1');
    expect(weekly.rows.map((row) => [row.nickname, row.communityId, row.score])).toEqual([
      ['同名', 'ln_7K2M8A', 130], ['同名', 'ln_9N4R6P', 100], ['138****5724', 'ln_6V4T2B', 21],
    ]);
    expect(weekly.mine).toMatchObject({
      rank: 1, activeDays: 2, qualified: false,
      sources: { checkin: 20, quest: 15, manor_sale: 84, manor_aquarium_sale: 11 },
    });
    expect(weekly.canParticipate).toBe(true);
    for (const id of ['internal-1', 'internal-2', 'phone-like', 'banned', 'harvest-only']) {
      expect(await readWeeklyLeaderboardRank(id, { db: state.db, now: current }))
        .toBe((await read(id)).mine?.rank ?? null);
    }
    expect(await read(null)).toMatchObject({
      canParticipate: false, mine: null, ownDays: 0,
      rows: weekly.rows.map((row) => ({ ...row, isMe: false })),
    });
    expect((await read('harvest-only')).ownDays).toBe(1);
    expect(JSON.stringify(weekly)).not.toContain('internal-1');
    expect(await readLeaderboardAvatar('ln_7K2M8A', state.db)).toBe(source);
    expect((await read('internal-1', 'total')).mine.score).toBe(1080);
    expect((await read('internal-1', 'month')).mine.score).toBe(680);
    await state.db.query("UPDATE user SET alias = '换名' WHERE id = 'internal-1'");
    expect((await read('internal-1')).mine.nickname).toBe('换名');
  });

  it('总榜单独统计普通注册用户，保留上榜人数与排名', async () => {
    await user('scored', '有榜分');
    await user('unscored', '未上榜');
    await user('historical', '历史账号', null, null);
    await user('banned', '封禁');
    await user('disabled', '停用');
    await user('removed', '注销', null, 'deleted');
    await user('staff', '内部', null, 'root');
    await user('test', '测试', null, 'test');
    await user('visitor', '游客');
    await state.db.query("UPDATE user SET del_flag = '1' WHERE id = 'disabled'");
    await state.db.query("INSERT INTO security_account_bans VALUES ('banned', 1)");
    await point('scored', 'checkin', 25);
    await point('banned', 'checkin', 90);

    expect(await read('unscored', 'total')).toMatchObject({
      registeredUserCount: 4, total: 1, mine: null, rows: [{ rank: 1, nickname: '有榜分', score: 25 }],
    });
    for (const board of ['week', 'month']) {
      const period = await read('unscored', board);
      expect(period.total).toBe(1);
      expect(period).not.toHaveProperty('registeredUserCount');
    }
  });

  it('首周明确计奖时仍等到周榜结算，且开榜无通知', async () => {
    await seedWeek({ skipRank: null });
    const launch = { openWeek: '2026-11-09', firstRewardWeek: '2026-11-09', rewardsEnabled: true };
    await runLeaderboardSettlement({ db: state.db, config: launch, now: current });
    const board = await readLeaderboard('player-1', 'week', false, { db: state.db, config: launch, now: current });
    expect(board.weekly).toMatchObject({ mode: 'reward', slots: 3, paidSlots: 0 });
    const [[before]] = await state.db.query('SELECT COUNT(*) AS n FROM notification');
    expect(before.n).toBe(0);

    await runLeaderboardSettlement({ db: state.db, config: launch, now: monday });
    const [notices] = await state.db.query('SELECT source_type FROM notification');
    expect(notices).toEqual(Array.from({ length: 3 }, () => ({ source_type: 'leaderboard_reward' })));
    const [[period]] = await state.db.query("SELECT mode, state, slots FROM leaderboard_periods WHERE period_key = '2026-11-09'");
    expect(period).toMatchObject({ mode: 'reward', state: 'complete', slots: 3 });
  });

  it('观察周无奖励和开榜通知，正式周按冻结结果幂等发奖并跳过封禁玩家', async () => {
    await seedWeek();
    await point('player-1', 'checkin', 999, '2026-11-03 08:00:00');
    const openingDay = new Date('2026-11-03T12:00:00+08:00');
    await runLeaderboardSettlement({ db: state.db, config, now: openingDay });
    const [[openingNotices]] = await state.db.query("SELECT COUNT(*) AS n FROM notification WHERE source_type = 'leaderboard_open'");
    expect(openingNotices.n).toBe(0);
    await runLeaderboardSettlement({ db: state.db, config, now: current });
    expect(await read('player-2', 'week', true, current)).toMatchObject({
      weekly: { mode: 'observation', paidSlots: 0 }, rows: [{ rank: 1, score: 999, rewardState: 'none' }],
    });
    const live = await read('player-2');
    expect(live.mine).toMatchObject({ rank: 2, qualified: true, rewardSlot: 2, rewardPoints: 77 });
    expect(live.rows[2]).toMatchObject({ rank: 3, qualified: false, rewardSlot: null });
    expect(live.rows[3]).toMatchObject({ rank: 4, qualified: true, rewardSlot: null });
    await Promise.all([1, 2].map(() => runLeaderboardSettlement({ db: state.db, config, now: monday })));
    const [frozen] = await state.db.query('SELECT position, reward_points, reward_state FROM leaderboard_results WHERE period_key = ? ORDER BY position', ['2026-11-09']);
    expect(frozen.map((row) => row.reward_points)).toEqual([88, 77, 0, 0, 0, 0, 0]);
    const [[observation]] = await state.db.query("SELECT state, slots FROM leaderboard_periods WHERE period_key = '2026-11-02'");
    expect(observation).toMatchObject({ state: 'complete', slots: 0 });
    await expect(assertLeaderboardReady(state.db, { ...config, openWeek: '2026-11-09' })).rejects.toMatchObject({ code: 'LEADERBOARD_OPEN_WEEK_CHANGED' });

    await point('player-7', 'quest', 555, '2026-11-16 00:00:00');
    await state.db.query("INSERT INTO security_account_bans VALUES ('player-2', 1)");
    const enabled = { ...config, rewardsEnabled: true, firstRewardWeek: '2026-11-02' };
    const run = () => runLeaderboardSettlement({ db: state.db, config: enabled, now: monday });
    await state.db.query(`CREATE TRIGGER fail_test_payout BEFORE UPDATE ON leaderboard_results FOR EACH ROW
      BEGIN IF NEW.user_id = 'player-1' AND NEW.reward_state = 'paid' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'test payout rollback';
      END IF; END`);
    try {
      await run();
      const [[pending]] = await state.db.query(
        "SELECT reward_state FROM leaderboard_results WHERE board = 'week' AND period_key = ? AND user_id = ?",
        ['2026-11-09', 'player-1'],
      );
      const [[uncredited]] = await state.db.query("SELECT COUNT(*) AS n FROM points_log WHERE user_id = 'player-1' AND reason = 'leaderboard_reward'");
      const [[noReceipt]] = await state.db.query("SELECT COUNT(*) AS n FROM points_grant_operations WHERE user_id = 'player-1'");
      const [[balance]] = await state.db.query("SELECT points FROM user_growth WHERE user_id = 'player-1'");
      expect(pending.reward_state).toBe('pending');
      expect(uncredited.n).toBe(0);
      expect(noReceipt.n).toBe(0);
      expect(balance?.points ?? 0).toBe(0);
      const waiting = await read('player-1', 'week', true, monday);
      expect(waiting).toMatchObject({
        mine: { rewardState: 'pending' }, weekly: { slots: 2, paidSlots: 0, pendingSlots: 1 },
      });
      expect(waiting.rows[0]).toMatchObject({ rank: 1, rewardState: 'pending', rewardPoints: 0, rewardSlot: null });
      expect(waiting.rows[1]).toEqual({ rank: 2, unavailable: true });
    } finally {
      await state.db.query('DROP TRIGGER fail_test_payout');
    }
    await Promise.all([run(), run()]);
    const [credits] = await state.db.query("SELECT user_id, delta FROM points_log WHERE reason = 'leaderboard_reward' ORDER BY user_id");
    expect(credits).toEqual([{ user_id: 'player-1', delta: 88 }]);
    const [notices] = await state.db.query("SELECT user_id, browser_push_pending, browser_push_created_at FROM notification WHERE source_type = 'leaderboard_reward' ORDER BY user_id");
    expect(notices).toEqual([
      { user_id: 'player-1', browser_push_pending: 0, browser_push_created_at: null },
    ]);
    await state.db.query("UPDATE leaderboard_results SET notified_at = NULL WHERE reward_state = 'paid'");
    await run();
    const [[count]] = await state.db.query("SELECT COUNT(*) AS n FROM notification WHERE source_type = 'leaderboard_reward'");
    expect(count.n).toBe(1);
    const history = await read('player-1', 'week', true, monday);
    expect(history.rows).toHaveLength(7);
    expect(history.rows[0]).toMatchObject({ rank: 1, score: 200, rewardSlot: 1, rewardState: 'paid', rewardPoints: 88 });
    expect(history.rows[2]).toMatchObject({ rank: 3, qualified: false, rewardState: 'none' });
    expect(history.mine).toMatchObject({ rank: 1, rewardSlot: 1, rewardState: 'paid' });
    expect((await read('player-4', 'week', true, monday)).mine).toMatchObject({ rank: 4, qualified: true, rewardSlot: null, rewardState: 'none' });
    expect(history.weekly).toMatchObject({ qualifiedCount: 6, slots: 2, paidSlots: 1, pendingSlots: 0 });
    expect(await read(null, 'week', true, monday)).toMatchObject({
      canParticipate: false, mine: null, ownDays: 0, weekly: history.weekly,
      rows: history.rows.map((row) => 'unavailable' in row ? row : { ...row, isMe: false }),
    });
    expect((await read('player-1', 'total', false, monday)).mine.score).toBe(1199);
    await state.db.query("INSERT INTO security_account_bans VALUES ('player-1', 1)");
    expect((await read(null, 'week', true, monday)).rows[0]).toEqual({ rank: 1, rewardSlot: 1, unavailable: true });
  });

  it('实时榜公开前 20 名，历史没有赢家时也保留本人实际名次', async () => {
    for (let index = 1; index <= 22; index++) {
      const id = 'extra-' + index;
      await user(id, id);
      await point(id, 'checkin', 25 - index);
    }
    await runLeaderboardSettlement({ db: state.db, config, now: monday });
    for (const board of ['week', 'month', 'total']) {
      const outside = await read('extra-21', board);
      expect(outside.rules.limit).toBe(20);
      expect(outside.rows.map(row => row.rank)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
      expect(outside.rows.some(row => row.isMe)).toBe(false);
      expect(outside.mine).toMatchObject({ rank: 21, isMe: true });
      expect(outside.total).toBe(22);
      if (board === 'total') {
        expect((await read('extra-22', board)).mine.gapToPrevious).toBe(1);
        expect((await read('extra-1', board)).mine).not.toHaveProperty('gapToPrevious');
      } else expect(outside.mine).not.toHaveProperty('gapToPrevious');

      const inside = await read('extra-20', board);
      expect(inside.rows.at(-1)).toMatchObject({ rank: 20, isMe: true });
      expect(inside.mine).toMatchObject({ rank: 20, isMe: true });
    }
    const previous = await read('extra-21', 'week', true, monday);
    expect(previous).toMatchObject({
      mine: { rank: 21, isMe: true }, total: 22, weekly: { paidSlots: 0, pendingSlots: 0 },
    });
    expect(previous.rows.map(row => row.rank)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    expect(previous.rows.some(row => row.isMe)).toBe(false);
    expect((await read('extra-20', 'week', true, monday)).rows.at(-1)).toMatchObject({ rank: 20, isMe: true });
    expect(await readWeeklyLeaderboardRank('extra-21', { db: state.db, now: current })).toBe(21);
    expect(await readWeeklyLeaderboardRank('extra-21', { db: state.db, now: monday })).toBeNull();
    const [[empty]] = await state.db.query("SELECT COUNT(*) AS n FROM leaderboard_periods WHERE period_key = '2026-11-02' AND state = 'complete'");
    expect(empty.n).toBe(1);
  });

  it('完整试行月按达标顺位预估和发奖，快照只结一次且周奖仍可叠加', async () => {
    const trial = {
      ...config, openWeek: '2026-11-30', firstRewardWeek: '2026-11-30', monthlyRewardMonth: '2026-12-01',
    };
    const before = new Date('2026-11-30T23:59:59+08:00');
    const during = new Date('2026-12-15T12:00:00+08:00');
    const close = new Date('2027-01-01T00:00:00+08:00');
    const monthBoard = (viewer, now, previous = false) =>
      readLeaderboard(viewer, 'month', previous, { db: state.db, config: trial, now });
    const run = (now, overrides) => runLeaderboardSettlement({
      db: state.db, config: { ...trial, ...overrides }, now,
    });

    expect((await monthBoard('monthly-2', before)).monthly).toBeNull();
    await run(before);
    expect(await monthBoard('monthly-2', before)).toMatchObject({
      monthly: { mode: 'scheduled', opensOn: '2026-12-01', slots: 0 },
      rules: { minimumScore: 150, minimumDays: 6 },
    });
    for (let rank = 1; rank <= 22; rank++) {
      const id = 'monthly-' + rank;
      await user(id, id);
      await point(id, 'checkin', rank === 1 ? 500 : 190 - rank, '2026-12-01 00:00:00');
      if (rank === 1 || (rank >= 11 && rank <= 20)) continue;
      for (let day = 2; day <= 6; day++) await harvest(id, '2026-12-0' + day + ' 08:00:00', 1);
    }

    const live = await monthBoard('monthly-21', during);
    expect(live).toMatchObject({
      previousAvailable: false,
      monthly: { mode: 'reward', qualifiedCount: 11, slots: 10, paidSlots: 0 },
      mine: { rank: 21, rewardSlot: 10, rewardPoints: 60 },
      scoreAtLastSeat: 169,
    });
    expect(live.rows[0]).toMatchObject({ rank: 1, qualified: false, rewardSlot: null });
    expect(live.rows[1]).toMatchObject({ rank: 2, qualified: true, rewardSlot: 1, rewardPoints: 150 });
    expect(live.rows[11]).toMatchObject({ rank: 12, qualified: false, rewardSlot: null });
    expect((await monthBoard('monthly-21', close, true)).phase).toBe('closing');

    await point('monthly-1', 'checkin', 999, '2027-01-01 00:00:00');
    await Promise.all([run(close), run(close)]);
    const history = await monthBoard('monthly-21', close, true);
    expect(history).toMatchObject({
      phase: 'settled', previousAvailable: true,
      monthly: { mode: 'reward', slots: 10, paidSlots: 0, pendingSlots: 10 },
      mine: { rank: 21, rewardSlot: 10, rewardState: 'pending', rewardPoints: 60 },
    });
    expect(history.rows).toHaveLength(20);
    expect(history.rows[0]).toMatchObject({ rank: 1, score: 500, rewardState: 'none' });
    expect(history.rows[1]).toMatchObject({ rank: 2, rewardState: 'pending', rewardPoints: 0 });
    expect((await monthBoard('monthly-1', close, true)).mine).toMatchObject({ rank: 1, score: 500 });
    const next = await monthBoard('monthly-21', close);
    expect(next.monthly).toMatchObject({ mode: 'reward', slots: 0 });
    expect(next.rules.storagePrizes).toBeUndefined();

    const resume = () => run(close, { rewardsEnabled: true, monthlyRewardMonth: null });
    await Promise.all([resume(), resume()]);
    await resume();
    const awarded = await monthBoard('monthly-21', close, true);
    expect(awarded).toMatchObject({
      monthly: { slots: 10, paidSlots: 10, pendingSlots: 0 }, mine: { rewardState: 'paid', rewardPoints: 60 },
    });
    expect(awarded.rows.map(row => row.rank)).toEqual(Array.from({ length: 21 }, (_, index) => index + 1));
    expect(awarded.rows.filter(row => row.rewardState === 'paid').map(({ rank, rewardSlot }) => [rank, rewardSlot])).toEqual([
      [2, 1], [3, 2], [4, 3], [5, 4], [6, 5], [7, 6], [8, 7], [9, 8], [10, 9], [21, 10],
    ]);
    const [[monthWallet]] = await state.db.query(
      "SELECT COUNT(*) AS n, SUM(delta) AS points FROM points_log WHERE reason = 'leaderboard_reward' AND ref = 'month:2026-12'",
    );
    expect({ n: monthWallet.n, points: Number(monthWallet.points) }).toEqual({ n: 10, points: 850 });
    const [receipts] = await state.db.query(
      "SELECT request_id AS requestId FROM points_grant_operations WHERE user_id = 'monthly-2' ORDER BY request_id",
    );
    expect(receipts.map(({ requestId }) => requestId)).toEqual(['leaderboard:month:2026-12-01', 'leaderboard:week:2026-11-30']);
    const [[alerts]] = await state.db.query(
      "SELECT COUNT(*) AS n FROM notification WHERE source_type = 'leaderboard_reward' AND source_id = 'month:2026-12-01' AND browser_push_pending = 0 AND browser_push_created_at IS NULL",
    );
    expect(alerts.n).toBe(10);
  });

  it('北京时间月初首日登记试行，计入登记前当月榜分且上月无获奖入口', async () => {
    const trial = { ...config, monthlyRewardMonth: '2026-12-01' };
    const now = new Date('2026-12-01T23:59:59+08:00');
    await user('player-1', '本月玩家');
    await point('player-1', 'checkin', 80, '2026-11-30 23:59:59');
    await point('player-1', 'checkin', 30, '2026-12-01 00:00:00');
    const load = () => readLeaderboard('player-1', 'month', false, { db: state.db, config: trial, now });
    expect(await load()).toMatchObject({ monthly: null, mine: { score: 30 } });

    await runLeaderboardSettlement({ db: state.db, config: trial, now });
    expect(await load()).toMatchObject({
      range: { start: '2026-12-01', end: '2027-01-01' },
      monthly: { mode: 'reward', qualifiedCount: 0, slots: 0 },
      previousAvailable: false,
      mine: { rank: 1, score: 30, activeDays: 1 },
    });
  });

  it('扩容试行按达标奖位永久到账，发放失败同步回滚积分，并发重试只发一次', async () => {
    const db = state.db;
    const start = '2027-01-01';
    const before = new Date('2026-12-31T23:59:59+08:00');
    const during = new Date('2027-01-07T00:00:00+08:00');
    const close = new Date('2027-02-01T00:00:00+08:00');
    const trial = { openWeek: '2026-12-28', monthlyRewardMonth: start, rewardsEnabled: false };
    const run = (now, overrides = {}) => runLeaderboardSettlement({ db, config: { ...trial, ...overrides }, now });
    const board = (now, previous = false) => readLeaderboard('storage-2', 'month', previous, { db, config: trial, now });

    await run(before);
    expect((await board(before)).rules.storagePrizes).toBeUndefined();
    await run(before, { monthlyStorageRewardMonth: start });
    expect(await board(before)).toMatchObject({
      monthly: { mode: 'scheduled', opensOn: start }, rules: { storagePrizes: [128, 64, 32] },
    });
    for (let rank = 1; rank <= 5; rank++) {
      const id = 'storage-' + rank;
      await user(id, id);
      await point(id, 'checkin', 200 - rank, start + ' 00:00:00');
      if (rank === 1) continue;
      for (let day = 2; day <= 6; day++) await harvest(id, '2027-01-0' + day + ' 08:00:00', 1);
    }
    const live = await board(during);
    expect(live.rows.map((row) => row.rewardStorageMb)).toEqual([undefined, 128, 64, 32, undefined]);
    expect(live.mine).toMatchObject({ rank: 2, rewardSlot: 1, rewardPoints: 150, rewardStorageMb: 128 });
    await run(close);
    expect((await board(close, true)).mine).toMatchObject({ rewardState: 'pending', rewardStorageMb: 128 });
    expect((await board(close)).rules.storagePrizes).toEqual([128, 64, 32]);

    const resume = () => run(close, { monthlyRewardMonth: null, rewardsEnabled: true });
    await db.query(`CREATE TRIGGER fail_test_storage BEFORE UPDATE ON user_growth FOR EACH ROW
      BEGIN IF NEW.user_id = 'storage-2' AND NEW.storage_bonus_mb > OLD.storage_bonus_mb THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'test storage rollback';
      END IF; END`);
    try {
      await resume();
      expect((await board(close, true)).mine.rewardState).toBe('pending');
      const [[receipts]] = await db.query("SELECT COUNT(*) AS n FROM points_grant_operations WHERE user_id = 'storage-2'");
      const [[credits]] = await db.query("SELECT COUNT(*) AS n FROM points_log WHERE user_id = 'storage-2' AND ref = 'month:2027-01'");
      expect([receipts.n, credits.n]).toEqual([0, 0]);
    } finally {
      await db.query('DROP TRIGGER fail_test_storage');
    }
    await Promise.all([resume(), resume()]);
    const [balances] = await db.query('SELECT points, storage_bonus_mb AS mb FROM user_growth ORDER BY user_id');
    expect(balances).toEqual([{ points: 150, mb: 128 }, { points: 120, mb: 64 }, { points: 100, mb: 32 }, { points: 80, mb: 0 }]);
    const award = await board(close, true);
    expect(award.mine.rewardState).toBe('paid');
    expect(award.rows.filter(row => row.rewardState === 'paid').map((row) => row.rewardStorageMb)).toEqual([128, 64, 32, undefined]);
    const [audit] = await db.query("SELECT meta FROM points_log WHERE reason = 'storage:leaderboard_month' ORDER BY user_id");
    expect(audit.map(({ meta }) => [meta.assetType, meta.assetAmount, meta.sourceType])).toEqual([
      ['storage_mb', 128, 'leaderboard_month'], ['storage_mb', 64, 'leaderboard_month'], ['storage_mb', 32, 'leaderboard_month'],
    ]);
    const [[notice]] = await db.query("SELECT content, meta FROM notification WHERE user_id = 'storage-2'");
    expect(notice.content).toContain('128 MB 永久云空间');
    expect(notice.meta).toMatchObject({ points: 150, storageMb: 128 });
  });

  it('月榜奖励逐月沿用上一期，月末提前登记下月，月中才运行也补登当月，停用后按新的起始月恢复', async () => {
    const db = state.db;
    const at = (day) => new Date(day + 'T12:00:00+08:00');
    const run = (day, overrides = {}) => runLeaderboardSettlement({
      db, config: { ...config, monthlyRewardMonth: '2026-12-01', monthlyStorageRewardMonth: null, ...overrides }, now: at(day),
    });
    const months = async () => {
      const [rows] = await db.query(
        `SELECT DATE_FORMAT(period_key, '%Y-%m') AS month, DATE_FORMAT(period_end, '%Y-%m-%d') AS end,
                mode, storage_reward_version AS version
           FROM leaderboard_periods WHERE board = 'month' ORDER BY period_key`,
      );
      return rows.map((row) => [row.month, row.end, row.mode, row.version]);
    };
    const december = ['2026-12', '2027-01-01', 'reward', 1];
    const january = ['2027-01', '2027-02-01', 'reward', 1];
    await db.query("INSERT INTO leaderboard_periods (board, period_key, period_end, mode, storage_reward_version) VALUES ('month', '2026-12-01', '2027-01-01', 'reward', 1)");
    await run('2026-12-30');
    expect(await months()).toEqual([december]);

    await user('player-1', '一月玩家');
    await point('player-1', 'checkin', 40, '2027-01-01 00:00:00');
    await Promise.all([run('2027-01-05'), run('2027-01-05')]);
    await run('2027-01-20');
    expect(await months()).toEqual([december, january]);
    expect(await readLeaderboard('player-1', 'month', false, { db, config, now: at('2027-01-05') })).toMatchObject({
      monthly: { mode: 'reward' }, mine: { score: 40 }, rules: { storagePrizes: [128, 64, 32] },
    });

    const february = ['2027-02', '2027-03-01', 'reward', 1];
    await run('2027-01-31');
    expect(await months()).toEqual([december, january, february]);

    await run('2027-02-28', { monthlyRewardMonth: null });
    await run('2027-03-10', { monthlyRewardMonth: null });
    expect(await months()).toEqual([december, january, february]);
    const restart = { monthlyRewardMonth: '2027-05-01' };
    await run('2027-04-10', restart);
    await run('2027-05-02', restart);
    await run('2027-06-02', restart);
    expect((await months()).slice(3)).toEqual([
      ['2027-05', '2027-06-01', 'reward', 0], ['2027-06', '2027-07-01', 'reward', 0],
    ]);
  });

  it('北京时间月初次日及以后才配置试行时，不登记该月或补发过去月份', async () => {
    const late = { ...config, monthlyRewardMonth: '2026-12-01', monthlyStorageRewardMonth: '2026-12-01', rewardsEnabled: true };
    for (const start of ['2026-12-02', '2027-01-01']) {
      const now = new Date(start + 'T00:00:00+08:00');
      await runLeaderboardSettlement({ db: state.db, config: late, now });
      expect(await readLeaderboard(null, 'month', false, { db: state.db, config: late, now }))
        .toMatchObject({ monthly: null, previousAvailable: false });
    }
    const [[months]] = await state.db.query("SELECT COUNT(*) AS n FROM leaderboard_periods WHERE board = 'month'");
    expect(months.n).toBe(0);
  });

  it('当周发奖配置可以在冻结前生效，冻结后恢复发放沿用原模式和奖额', async () => {
    await seedWeek({ skipRank: null });
    const observation = { ...config, firstRewardWeek: null };
    await runLeaderboardSettlement({ db: state.db, config: observation, now: current });
    expect(await readLeaderboard('player-1', 'week', false, { db: state.db, config: observation, now: current }))
      .toMatchObject({ weekly: { mode: 'observation', slots: 0 } });
    expect(await read('player-1')).toMatchObject({ weekly: { mode: 'reward', qualifiedCount: 7, slots: 3 } });

    await runLeaderboardSettlement({ db: state.db, config, now: monday });
    expect(await read('player-1', 'week', true, monday)).toMatchObject({
      mine: { rewardState: 'pending', rewardPoints: 88 },
      weekly: { mode: 'reward', qualifiedCount: 7, slots: 3, paidSlots: 0 },
    });

    const resume = () => runLeaderboardSettlement({
      db: state.db, config: { ...observation, rewardsEnabled: true }, now: monday,
    });
    await Promise.all([resume(), resume()]);
    const [credits] = await state.db.query(
      "SELECT delta FROM points_log WHERE reason = 'leaderboard_reward' ORDER BY delta DESC",
    );
    expect(credits.map(({ delta }) => delta)).toEqual([88, 77, 66]);
    expect(await read('player-1', 'week', true, monday)).toMatchObject({
      mine: { rewardState: 'paid' }, weekly: { mode: 'reward', paidSlots: 3 },
    });
  });

  it.each([
    { outcome: 'commit', score: 110, validDays: 3, slots: 2, month: 117, awards: [88, 77] },
    { outcome: 'rollback', score: 90, validDays: 2, slots: 1, month: 97, awards: [88] },
  ])('到期冻结等待截止前的入账事务 $outcome，只按已提交的流水和有效日定奖', async (example) => {
    await user('player-a', '玩家 A');
    await user('player-b', '玩家 B');
    await point('player-a', 'checkin', 90);
    await point('player-b', 'checkin', 105);
    await harvest('player-a', '2026-11-10 08:00:00', 1);
    await harvest('player-b', '2026-11-10 08:00:00', 1);
    await harvest('player-b', '2026-11-11 08:00:00', 1);
    await point('player-a', 'quest', 7, '2026-11-16 00:00:00');
    await runLeaderboardSettlement({ db: state.db, config, now: current });

    const writer = await state.db.getConnection();
    const { promise: settlementThread, resolve: readThreadId } = Promise.withResolvers();
    const observedPool = {
      query: state.db.query.bind(state.db),
      async getConnection() {
        const conn = await state.db.getConnection();
        readThreadId(conn.threadId);
        return conn;
      },
    };
    let settling;
    vi.stubEnv('POINTS_LEADERBOARD_OPEN_WEEK', config.openWeek);
    try {
      await writer.query('SET timestamp = ?', [monday.getTime() / 1000 - 1]);
      await writer.beginTransaction();
      await writer.query("INSERT INTO user_growth (user_id) VALUES ('player-a')");
      expect(await earnPoints('player-a', 20, 'checkin', '20261115', writer)).toBe(true);

      const active = { ...config, rewardsEnabled: true };
      settling = runLeaderboardSettlement({ db: observedPool, config: active, now: monday });
      const threadId = await settlementThread;
      await expect.poll(async () => {
        const [[trx]] = await admin.query(
          'SELECT trx_state AS state FROM information_schema.INNODB_TRX WHERE trx_mysql_thread_id = ?',
          [threadId],
        );
        return trx?.state;
      }, { timeout: 2_000, interval: 150 }).toBe('LOCK WAIT');
      expect(await read('player-a', 'week', true, monday)).toMatchObject({ phase: 'closing' });

      if (example.outcome === 'commit') await writer.commit();
      else await writer.rollback();
      await settling;
      await runLeaderboardSettlement({ db: state.db, config: active, now: monday });
    } finally {
      await writer.rollback();
      await writer.query('SET timestamp = DEFAULT');
      writer.release();
      vi.unstubAllEnvs();
      await settling;
    }

    expect(await read('player-a', 'week', true, monday)).toMatchObject({
      mine: { score: example.score, activeDays: example.validDays }, weekly: { slots: example.slots },
    });
    expect((await read('player-a', 'week', false, monday)).mine.score).toBe(7);
    expect((await read('player-a', 'month', false, monday)).mine.score).toBe(example.month);
    expect((await read('player-a', 'total', false, monday)).mine.score).toBe(example.month);
    const [credits] = await state.db.query("SELECT delta FROM points_log WHERE reason = 'leaderboard_reward' ORDER BY delta DESC");
    expect(credits.map(({ delta }) => delta)).toEqual(example.awards);
  });

  it('回看上周时保留未上榜账号的真实有效日，按北京日期去重并区分本周', async () => {
    await user('only-harvest', '种植玩家');
    await user('ranked', '上榜玩家');
    await point('ranked', 'quest', 20);
    await harvest('only-harvest', '2026-11-10 08:00:00', 1);
    await harvest('only-harvest', '2026-11-10 09:00:00', 1);
    await harvest('only-harvest', '2026-11-12 03:00:00', 0);
    await harvest('only-harvest', '2026-11-15 23:59:59', 1);
    await harvest('only-harvest', '2026-11-16 00:00:00', 1);

    expect(await read('only-harvest')).toMatchObject({ mine: null, ownDays: 2, total: 1 });
    await runLeaderboardSettlement({ db: state.db, config, now: monday });
    expect(await read('only-harvest', 'week', true, monday)).toMatchObject({
      phase: 'settled', mine: null, ownDays: 2, total: 1, rows: [{ rank: 1, score: 20, isMe: false }],
    });
    expect(await read('only-harvest', 'week', false, monday)).toMatchObject({ mine: null, ownDays: 1 });
    expect(await read(null, 'week', true, monday)).toMatchObject({ canParticipate: false, ownDays: 0 });
    await state.db.query("INSERT INTO security_account_bans VALUES ('only-harvest', 1)");
    expect(await read('only-harvest', 'week', true, monday)).toMatchObject({ mine: null, ownDays: 0 });
  });
});
