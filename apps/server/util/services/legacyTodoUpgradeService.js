import { invalidatePersonalKnowledgeCache } from '../personalKnowledgeSearch.js';
import { upgradeTodoInstance } from './todoSingleTaskService.js';
import {
  exampleHash,
  matchesRollingObject,
  parseExampleManifest,
  readRollingObject,
  VISITOR_EXAMPLE_VERSION,
} from './visitorExampleScheduleService.js';

// 仅归档已完成或不可恢复的旧重复记录。原规则、实例时间保留，原系列 ID 等于本行 ID。
// 可继续执行的任务不能因迁移而丢失重复语义，即使结束日期已过也要先人工核对。
function canDetachSeries(row) {
  if (!row.series_id && !row.recurrence_rule) return true;
  if (row.series_id !== row.id || !row.recurrence_rule) return false;
  return row.status === 'completed' || (Number(row.del_flag) === 1 && !row.mcp_trash_id && !row.web_trash_id);
}

async function checkReminders(db, ids, lock) {
  const [unsafe] = await db.query(
    `SELECT todo_id FROM todo_reminders WHERE todo_id IN (?) AND NOT (
      status IN ('sent','cancelled') OR
      (status IN ('paused_complete','paused_delete') AND scheduled_at < NOW()
        AND (repeat_interval_minutes IS NULL OR (repeat_end_at IS NOT NULL AND repeat_end_at < NOW())))
    )${lock}`,
    [ids],
  );
  const blocked = new Set(unsafe.map((row) => row.todo_id));
  for (const table of ['todo_reminder_rules', 'todo_reminder_jobs']) {
    const [rows] = await db.query(`SELECT todo_id FROM ${table} WHERE todo_id IN (?)${lock}`, [ids]);
    for (const row of rows) blocked.add(row.todo_id);
  }
  return blocked;
}

/** 仅在显式迁移或隔离本机初始化运行。任何不支持的实例都会阻止整批提交。 */
export async function upgradeLegacyTodoPlans(database, { apply = false, now = new Date() } = {}) {
  const db = await database.getConnection();
  const lock = apply ? ' FOR UPDATE' : '';
  const result = { scanned: 0, eligible: 0, upgraded: 0, blocked: { plan: 0, reminder: 0, visitor: 0 } };
  try {
    if (apply) await db.beginTransaction();
    const [states] = await db.query(
      `SELECT user_id,manifest_json,version FROM visitor_example_maintenance WHERE enabled=1${lock}`,
    );
    const manifests = new Map(
      states.map((state) => [
        state.user_id,
        state.version === VISITOR_EXAMPLE_VERSION ? parseExampleManifest(state.manifest_json) : null,
      ]),
    );
    const changed = new Set();
    const managed = new Set();
    let cursor = '';
    for (;;) {
      const [rows] = await db.query(
        `SELECT t.* FROM todo_items t JOIN user u ON u.id=t.user_id AND u.del_flag=0
          WHERE t.plan_version=1 AND t.id>? ORDER BY t.id LIMIT 100${lock}`,
        [cursor],
      );
      if (!rows.length) break;
      cursor = rows.at(-1).id;
      const blocked = await checkReminders(
        db,
        rows.map((row) => row.id),
        lock,
      );
      for (const row of rows) {
        result.scanned++;
        const owner = row.user_id;
        const manifest = manifests.get(owner);
        const entry = manifest?.rolling.find((item) => item.type === 'todo' && item.id === row.id);
        if (
          manifest === null ||
          (entry && (!matchesRollingObject(entry, row) || row.series_id || Number(row.del_flag)))
        ) {
          result.blocked.visitor++;
          continue;
        }
        if (
          !['pending', 'completed'].includes(row.status) ||
          row.generated_by_todo_id ||
          Number(row.is_exception) ||
          !canDetachSeries(row)
        ) {
          result.blocked.plan++;
          continue;
        }
        if (blocked.has(row.id)) {
          result.blocked.reminder++;
          continue;
        }
        await upgradeTodoInstance(db, row, { apply, now });
        result.eligible++;
        if (!apply) continue;
        changed.add(owner);
        if (entry) {
          entry.offsets.occurrence_date = entry.offsets.start_at ?? entry.offsets.due_at ?? null;
          entry.expected = exampleHash(await readRollingObject(db, owner, entry));
          managed.add(owner);
        }
      }
    }
    if (apply) {
      if (result.eligible !== result.scanned) {
        throw Object.assign(new Error('TODO_UPGRADE_BLOCKED'), { code: 'TODO_UPGRADE_BLOCKED', result });
      }
      for (const owner of managed) {
        await db.query('UPDATE visitor_example_maintenance SET manifest_json=? WHERE user_id=? AND enabled=1', [
          JSON.stringify(manifests.get(owner)),
          owner,
        ]);
      }
      for (const owner of changed) await invalidatePersonalKnowledgeCache(owner, { database: db });
      await db.commit();
      result.upgraded = result.eligible;
    }
    return result;
  } catch (error) {
    if (apply) await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}
