import { createHash } from 'node:crypto';
import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';

const hash = (data) => createHash('sha256').update(JSON.stringify(data)).digest();
const conflict = () =>
  Object.assign(new Error('操作内容已变化或原始回执无法核实，请先核对书签。'), {
    code: 'BOOKMARK_IDEMPOTENCY_CONFLICT',
    httpStatus: 409,
  });

// 使用规范化后的用户意图，不把后来抓取的网页标题、实际避让的名称或权限状态写进指纹。
export function bookmarkOperation(userId, key, input) {
  const operationHash = hash(['create_bookmark', String(userId), key]);
  const legacyId = actionIdempotencyUuid(key, 'bookmark');
  // 社区的“已保存”查询按账号和帖子推导副本编号。普通客户端可能在不同账号复用同一操作号。
  const id = key.startsWith('community-save:' + userId + ':')
    ? legacyId
    : actionIdempotencyUuid(operationHash.toString('hex'), 'bookmark');
  return { userId, operationHash, legacyId, id, requestHash: hash(input) };
}

// 一条语句核对回执、历史编号和当前归属。内容是否相同只根据首次请求摘要判断。
export async function replayBookmark(db, op, locked = false) {
  const [[row]] = await db.query(
    `SELECT r.request_hash,r.is_duplicate,b.id,b.name,b.url,b.del_flag,orphan.id AS orphan_id
       FROM (SELECT 1) base
       LEFT JOIN bookmark_create_receipts r ON r.operation_hash=? AND r.user_id=?
       LEFT JOIN bookmark b ON b.id=COALESCE(r.bookmark_id,?) AND b.user_id=?
       LEFT JOIN bookmark orphan ON r.operation_hash IS NULL AND orphan.id=? AND orphan.user_id=?
       ${locked ? 'LOCK IN SHARE MODE' : ''}`,
    [op.operationHash, op.userId, op.legacyId, op.userId, op.id, op.userId],
  );
  if (!row.request_hash && !row.id && !row.orphan_id && !locked) return null;
  if (
    !Buffer.isBuffer(row.request_hash) ||
    !op.requestHash.equals(row.request_hash) ||
    !row.id ||
    Number(row.del_flag) !== 0
  )
    throw conflict();
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    tags: [],
    duplicate: Boolean(row.is_duplicate),
    idempotentReplay: true,
    snapshotScheduled: false,
  };
}

// 唯一键分出赢家。旧事务可能已有一致性快照，输家必须当前读，不能按旧快照再次创建。
export async function claimBookmark(db, op, bookmarkId, duplicate) {
  try {
    await db.query(
      'INSERT INTO bookmark_create_receipts(operation_hash,user_id,request_hash,bookmark_id,is_duplicate) VALUES(?,?,?,?,?)',
      [op.operationHash, op.userId, op.requestHash, bookmarkId, duplicate],
    );
    return null;
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    return replayBookmark(db, op, true);
  }
}
