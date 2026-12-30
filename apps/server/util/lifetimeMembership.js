import { readFile } from 'node:fs/promises';
import { MEMBER_CHAT_BUBBLE_ID, SUMMIT_CHAT_BUBBLE_ID } from '@lightnote/shared';
import { localSqlStatements } from './localSqlStatements.js';
import pool from '../db/index.js';
import { getGrowthCalendarContext } from './growthPreferences.js';
import { grantItem } from './items.js';

export const MEMBER_SKU = 'lifetime-member';
export const MEMBER_PACKAGE = Object.freeze({
  skuId: MEMBER_SKU, category: 'membership', amount: 49.9, firstPurchaseScope: 'none',
  base: Object.freeze({ aiTokens: 0, storageMb: 512 }), firstPurchase: Object.freeze({ aiTokens: 0, storageMb: 512 }),
});

export async function ensureMembershipSchema(db = pool) {
  const migration = await readFile(new URL('../migrations/20261208_lifetime_membership.sql', import.meta.url), 'utf8');
  for (const statement of localSqlStatements(migration)) await db.query(statement);
  const migrations = await Promise.all(
    [
      '20261210_membership_chat_bubble.sql',
      '20261228_chat_bubble_selection.sql',
      '20261215_todo_member_recovery.sql',
      '20261224_membership_auto_check.sql',
      '20261230_membership_services.sql',
      '20261230_membership_history.sql',
      '20261230_membership_budget.sql',
    ].map((name) => readFile(new URL('../migrations/' + name, import.meta.url), 'utf8')),
  );
  const connection = await db.getConnection();
  try {
    for (const sql of migrations) {
      for (const statement of localSqlStatements(sql)) await connection.query(statement);
    }
  } finally {
    connection.release();
  }
}

export async function isLifetimeMember(db, userId) {
  if (!userId || userId === 'visitor') return false;
  const [[row]] = await db.query('SELECT user_id FROM lifetime_memberships WHERE user_id=? LIMIT 1', [userId]);
  return Boolean(row?.user_id);
}

export function resolveChatBubble(id, member) {
  if (id === SUMMIT_CHAT_BUBBLE_ID) return id;
  return member && id === MEMBER_CHAT_BUBBLE_ID ? id : null;
}

export async function equipChatBubble(userId, bubbleId, { db = pool } = {}) {
  if (bubbleId === MEMBER_CHAT_BUBBLE_ID) {
    if (!(await isLifetimeMember(db, userId))) return { ok: false, reason: 'membership_required' };
  } else if (bubbleId === SUMMIT_CHAT_BUBBLE_ID) {
    const [[owned]] = await db.query(
      'SELECT 1 FROM user_cosmetics WHERE user_id=? AND cosmetic_id=?', [userId, bubbleId],
    );
    if (!owned) return { ok: false, reason: 'achievement_required' };
  } else if (bubbleId !== null) return { ok: false, reason: 'invalid_bubble' };
  await db.query(
    'INSERT INTO user_chat_bubbles (user_id,bubble_id) VALUES (?,?) ON DUPLICATE KEY UPDATE bubble_id=VALUES(bubble_id)',
    [userId, bubbleId ?? ''],
  );
  return { ok: true, equipped: bubbleId };
}

export function nextCardMonth(month) {
  const year = Number(month.slice(0, 4)), n = Number(month.slice(4));
  return n === 12 ? String(year + 1) + '01' : String(year) + String(n + 1).padStart(2, '0');
}

// The locked cursor is advanced in the same transaction as each inventory credit.
// A delayed scheduler catches up all missed months from activation onwards.
async function grantDueCards(conn, userId, month, through) {
  while (month <= through) {
    const card = await grantItem(conn, userId, 'makeup_card', 1, { sourceType: 'membership_month', sourceRef: month });
    if (!card.ok) throw new Error('MEMBERSHIP_CARD_CREDIT_FAILED');
    month = nextCardMonth(month);
  }
  await conn.query('UPDATE lifetime_memberships SET next_card_month=? WHERE user_id=?', [month, userId]);
}

export async function activateMembership(conn, userId, orderId) {
  const { dayKey } = await getGrowthCalendarContext(userId, { db: conn });
  const month = dayKey.slice(0, 6);
  try {
    await conn.query('INSERT INTO lifetime_memberships (user_id,support_order_id,next_card_month,auto_check_enabled,auto_archive_enabled,setup_pending) VALUES (?,?,?,0,0,1)', [userId, orderId, month]);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return false;
    throw error;
  }
  await conn.query('INSERT IGNORE INTO user_growth (user_id) VALUES (?)', [userId]);
  await conn.query("INSERT IGNORE INTO user_cosmetics (user_id, cosmetic_id) VALUES (?, 'frame_member_sail'), (?, 'background_member_sail')", [userId, userId]);
  await grantDueCards(conn, userId, month, month);
  return true;
}

export async function distributeMembershipCards(db = pool, now = new Date()) {
  const latestMonth = new Date(now.getTime() + 14 * 3600_000).toISOString().slice(0, 7).replace('-', '');
  let cursor = '';
  let failures = 0;
  while (true) {
    const [rows] = await db.query('SELECT user_id FROM lifetime_memberships WHERE next_card_month<=? AND user_id>? ORDER BY user_id LIMIT 100', [latestMonth, cursor]);
    for (const { user_id: id } of rows) {
      const conn = await db.getConnection();
      try {
        await conn.beginTransaction();
        const [[row]] = await conn.query('SELECT next_card_month FROM lifetime_memberships WHERE user_id=? FOR UPDATE', [id]);
        const { dayKey } = await getGrowthCalendarContext(id, { db: conn, now });
        if (row && row.next_card_month <= dayKey.slice(0, 6)) await grantDueCards(conn, id, row.next_card_month, dayKey.slice(0, 6));
        await conn.commit();
      } catch {
        await conn.rollback();
        failures++;
      } finally { conn.release(); }
      cursor = id;
    }
    if (rows.length < 100) break;
  }
  if (failures) throw new Error('MEMBERSHIP_CARD_BATCH_INCOMPLETE');
}

export function startMembershipCards() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await distributeMembershipCards(); }
    catch { console.error('[membership] monthly card delivery will retry'); }
    finally { running = false; }
  };
  void tick();
  return setInterval(tick, 60_000).unref();
}
