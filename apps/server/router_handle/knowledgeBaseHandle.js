import { z } from 'zod';
import { ensureRootRole } from '../util/rootRole.js';
import { readHelpEffects, probePublicHelp, helpExamples } from '../util/services/helpEffects.js';
import { resultData } from '../util/common.js';
import pool from '../db/index.js';
import { validateQueryParams } from '../util/request.js';
import { knowledgeSnapshotHash, upsertKnowledgeBase, updateKnowledgeBaseById } from '../util/services/knowledgeBaseService.js';
import { helpVersion, invalidateKnowledgeCache } from '../util/knowledgeService.js';
import { stableAgentErrorCode } from '../util/agent/logSafety.js';
import { adminActionErrorResponse, beginAdminAction, finishAdminAction } from '../util/adminActionExecution.js';
import { DEFAULT_HELP_SECTION, HELP_KNOWLEDGE_CATEGORY } from '../util/helpKnowledge.js';

const KNOWLEDGE_CLIENT_ERRORS = new Set([
  'CONTENT_TOO_LONG',
  'DUPLICATE_TITLE',
  'EMPTY_PATCH',
  'ID_REQUIRED',
  'HELP_SECTION_TOO_LONG',
  'INVALID_STATUS',
  'INVALID_TYPE',
  'TITLE_REQUIRED',
  'TITLE_TOO_LONG',
]);

const changed = (res) => res.send(resultData({ code: 'KNOWLEDGE_CHANGED' }, 409, '条目已变化，请重新核对后再更新'));

const sendKnowledgeError = (res, error) => {
  if (error?.code === 'KNOWLEDGE_CHANGED') return changed(res);
  const adminResponse = adminActionErrorResponse(error, '知识库操作失败');
  if (adminResponse.code !== 'ADMIN_ACTION_FAILED') {
    return res.send(resultData({ code: adminResponse.code }, adminResponse.status, adminResponse.message));
  }
  const raw = String(error?.message || error || '');
  const match = /^([A-Z][A-Z0-9_]+):\s*(.+)$/.exec(raw);
  if (match?.[1] === 'NOT_FOUND') return res.send(resultData(null, 404, match[2]));
  if (match && KNOWLEDGE_CLIENT_ERRORS.has(match[1])) return res.send(resultData(null, 400, match[2]));
  return res.send(resultData(null, 500, '服务器内部错误'));
};

async function appendKnowledgeFailureAudit(context, error) {
  if (!context) return;
  try {
    await finishAdminAction(context, {
      outcome: 'failed',
      metadata: { errorCode: stableAgentErrorCode(error) },
    });
  } catch {
    // 审计工具已记录安全错误码。
  }
}

function readKnowledge(schema, read) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!(await ensureRootRole(req, res))) return;
    const input = schema.safeParse(req.body);
    if (!input.success) return res.send(resultData(null, 400, '查询条件无效'));
    try {
      return res.send(resultData(await read(input.data)));
    } catch {
      return res.send(resultData(null, 503, '知识效果暂不可用'));
    }
  };
}

export const knowledgeEffects = readKnowledge(
  z.strictObject({ days: z.union([z.literal(7), z.literal(30)]) }), ({ days }) => readHelpEffects(days),
);
export const probeKnowledge = readKnowledge(
  z.strictObject({ example: z.enum(helpExamples) }), ({ example }) => probePublicHelp(example),
);

/** 查询知识库列表（带分类/状态筛选 + 分页） */
export const listKnowledgeBase = async (req, res) => {
  try {
    const userId = await ensureRootRole(req, res);
    if (!userId) return;
    const { filters, pageSize, currentPage, order } = validateQueryParams(req.body);

    const conditions = ['COALESCE(admin_archived, 0) = 0'];
    const params = [];
    if (filters?.category) {
      conditions.push('category = ?');
      params.push(filters.category);
    }
    if (filters?.status) {
      conditions.push('status = ?');
      params.push(filters.status);
    }
    const where = 'WHERE ' + conditions.join(' AND ');
    const offset = pageSize * (currentPage - 1);

    const results = await Promise.allSettled([
      pool.query(
        `SELECT id, title, category, help_section, status, type, sort, created_at, updated_at FROM knowledge_base ${where} ORDER BY ${order || 'sort ASC, created_at DESC'} LIMIT ? OFFSET ?`,
        [...params, pageSize, offset],
      ),
      pool.query(`SELECT COUNT(*) as total FROM knowledge_base ${where}`, params),
    ]);
    // 保持原错误优先级，不因计数先失败而改变错误响应。
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
    const [[rows], [countRes]] = results.map((result) => result.value);
    res.send(resultData({ items: rows, total: countRes[0].total }));
  } catch (e) {
    res.send(resultData(null, 500, '服务器内部错误: ' + e.message));
  }
};

/** 获取单条知识 */
export const getKnowledgeBaseItem = async (req, res) => {
  try {
    const userId = await ensureRootRole(req, res);
    if (!userId) return;
    const { id } = req.body;
    const [rows] = await pool.query(
      `SELECT *, ${helpVersion} AS version FROM knowledge_base WHERE id = ? AND COALESCE(admin_archived, 0) = 0 LIMIT 1`,
      [id],
    );
    if (!rows.length) return res.send(resultData(null, 404, '条目不存在'));
    res.send(resultData({ ...rows[0], snapshot: knowledgeSnapshotHash(rows[0]) }));
  } catch (e) {
    res.send(resultData(null, 500, '服务器内部错误: ' + e.message));
  }
};

/** 搜索知识库（标题+正文） */
export const searchKnowledgeBase = async (req, res) => {
  try {
    const userId = await ensureRootRole(req, res);
    if (!userId) return;
    const { keyword, category, status } = req.body;
    if (!keyword?.trim()) return res.send(resultData({ items: [], total: 0 }));

    const conditions = ['COALESCE(admin_archived, 0) = 0'];
    const params = ['%' + keyword.trim() + '%', '%' + keyword.trim() + '%'];
    conditions.push('(title LIKE ? OR content LIKE ?)');
    if (category) {
      conditions.push('category = ?');
      params.push(category);
    }
    if (status) {
      conditions.push('status = ?');
      params.push(status);
    }
    const where = 'WHERE ' + conditions.join(' AND ');

    const [rows] = await pool.query(
      `SELECT id, title, content, status, category, help_section FROM knowledge_base ${where} ORDER BY CASE WHEN title LIKE ? THEN 0 ELSE 1 END, sort ASC LIMIT 50`,
      [...params, '%' + keyword.trim() + '%'],
    );

    // 在 JS 中提取关键字周围的上下文片段
    const kwLower = keyword.trim().toLowerCase();
    const items = rows.map((r) => {
      const plainText = (r.content || '')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const lower = plainText.toLowerCase();
      const pos = lower.indexOf(kwLower);
      let snippet = '';
      if (pos >= 0) {
        const start = Math.max(0, pos - 60);
        const end = Math.min(plainText.length, pos + kwLower.length + 120);
        snippet = plainText.slice(start, end);
        if (start > 0) snippet = '…' + snippet;
        if (end < plainText.length) snippet = snippet + '…';
      } else {
        snippet = plainText.slice(0, 150);
        if (plainText.length > 150) snippet += '…';
      }
      return {
        id: r.id,
        title: r.title,
        contentPreview: snippet,
        status: r.status || 'internal',
        category: r.category || '',
        helpSection: r.help_section || '',
      };
    });

    res.send(resultData({ items, total: items.length }));
  } catch (e) {
    res.send(resultData(null, 500, '服务器内部错误: ' + e.message));
  }
};

/** 新建知识条目 */
export const createKnowledgeBase = async (req, res) => {
  let actionContext = null;
  try {
    const userId = await ensureRootRole(req, res);
    if (!userId) return;
    const { title, content, category, helpSection, status, type } = req.body;
    if (status !== undefined && !['internal', 'public'].includes(status)) return res.send(resultData(null, 400, '状态无效'));
    const publishing = status === 'public';
    actionContext = await beginAdminAction(req, {
      action: publishing ? 'knowledge_base.publish' : 'knowledge_base.create',
      targetId: 'new',
      expectedConfirmText: publishing ? '确认发布知识' : null,
      metadata: {
        operation: 'create',
        resultingStatus: status || 'internal',
        contentLength: String(content || '').length,
      },
    });
    const result = await upsertKnowledgeBase({
      userId,
      createOnly: true,
      input: {
        title,
        content,
        category: category || 'internal',
        helpSection,
        status: status || 'internal',
        type: type || 'html',
      },
      actionContext,
    });
    return res.send(resultData({ id: result.id, auditId: result.auditId, requestId: result.requestId }));
  } catch (e) {
    await appendKnowledgeFailureAudit(actionContext, e);
    return sendKnowledgeError(res, e);
  }
};

/** 更新知识条目 */
export const updateKnowledgeBase = async (req, res) => {
  let actionContext = null;
  try {
    const userId = await ensureRootRole(req, res);
    if (!userId) return;
    const { id, snapshot, ...patch } = req.body;
    if (!id) return res.send(resultData(null, 400, '缺少 ID'));
    const [rows] = await pool.query(
      'SELECT * FROM knowledge_base WHERE id = ? AND COALESCE(admin_archived, 0) = 0 LIMIT 1',
      [id],
    );
    if (!rows.length) return res.send(resultData(null, 404, '条目不存在'));
    const expectedSnapshot = knowledgeSnapshotHash(rows[0]);
    if (snapshot !== undefined && snapshot !== expectedSnapshot) return changed(res);
    if (patch.status !== undefined && !['public', 'internal'].includes(patch.status)) {
      return res.send(resultData(null, 400, '状态无效'));
    }
    const effectiveCategory = patch.category === undefined ? rows[0].category : String(patch.category || '').trim();
    if (effectiveCategory === HELP_KNOWLEDGE_CATEGORY && patch.helpSection === undefined) {
      patch.helpSection = rows[0].help_section;
    }
    if (patch.helpSection !== undefined && patch.category === undefined) {
      patch.category = rows[0].category;
    }
    const entersHelp = effectiveCategory === HELP_KNOWLEDGE_CATEGORY && rows[0].category !== HELP_KNOWLEDGE_CATEGORY;
    const publishing = (patch.status ?? rows[0].status) === 'public' && (rows[0].status !== 'public' || entersHelp);
    actionContext = await beginAdminAction(req, {
      action: publishing ? 'knowledge_base.publish' : 'knowledge_base.update',
      targetId: id,
      expectedConfirmText: publishing ? '确认发布知识' : null,
      metadata: {
        operation: 'update',
        previousStatus: rows[0].status,
        resultingStatus: patch.status || rows[0].status,
        contentLength: patch.content === undefined ? null : String(patch.content || '').length,
      },
    });
    const result = await updateKnowledgeBaseById({ userId, id, patch, actionContext, expectedSnapshot });
    return res.send(resultData({ auditId: result.auditId, requestId: result.requestId }));
  } catch (e) {
    await appendKnowledgeFailureAudit(actionContext, e);
    return sendKnowledgeError(res, e);
  }
};

/** 删除知识条目 */
export const deleteKnowledgeBase = async (req, res) => {
  let actionContext = null;
  let connection = null;
  try {
    if (!(await ensureRootRole(req, res))) return;
    const { id } = req.body;
    if (!id) return res.send(resultData(null, 400, '缺少 ID'));
    actionContext = await beginAdminAction(req, {
      action: 'knowledge_base.archive',
      targetId: id,
      expectedConfirmText: '确认归档知识',
    });
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [result] = await connection.query(
      "UPDATE knowledge_base SET status = 'internal', admin_archived = 1, updated_by = ? WHERE id = ? AND COALESCE(admin_archived, 0) = 0",
      [req.user.id, id],
    );
    if (!result.affectedRows) throw Object.assign(new Error('知识条目不存在'), { status: 404 });
    const receipt = await finishAdminAction(actionContext, {
      outcome: 'succeeded',
      metadata: { affectedRows: Number(result.affectedRows || 0), archived: true },
      db: connection,
    });
    await connection.commit();
    invalidateKnowledgeCache();
    return res.send(resultData({ archived: Number(result.affectedRows || 0), ...receipt }));
  } catch (e) {
    if (connection) {
      try {
        await connection.rollback();
      } catch {}
    }
    await appendKnowledgeFailureAudit(actionContext, e);
    return sendKnowledgeError(res, e);
  } finally {
    connection?.release();
  }
};

/** 批量更新状态 */
export const batchUpdateKnowledgeStatus = async (req, res) => {
  let actionContext = null;
  let connection = null;
  try {
    if (!(await ensureRootRole(req, res))) return;
    const { ids, status } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.send(resultData(null, 400, '请选择条目'));
    if (!['public', 'internal'].includes(status)) return res.send(resultData(null, 400, '状态无效'));
    actionContext = await beginAdminAction(req, {
      action: status === 'public' ? 'knowledge_base.publish' : 'knowledge_base.update',
      targetId: `batch:${ids.length}`,
      expectedConfirmText: status === 'public' ? '确认发布知识' : null,
      metadata: { operation: 'batch_status', itemCount: ids.length, resultingStatus: status },
    });
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [result] = await connection.query(
      'UPDATE knowledge_base SET status = ?, updated_by = ? WHERE id IN (?) AND COALESCE(admin_archived, 0) = 0',
      [status, req.user.id, ids],
    );
    const receipt = await finishAdminAction(actionContext, {
      outcome: 'succeeded',
      metadata: { affectedRows: Number(result.affectedRows || 0) },
      db: connection,
    });
    await connection.commit();
    invalidateKnowledgeCache();
    return res.send(resultData({ updated: Number(result.affectedRows || 0), ...receipt }));
  } catch (e) {
    if (connection) {
      try {
        await connection.rollback();
      } catch {}
    }
    await appendKnowledgeFailureAudit(actionContext, e);
    return sendKnowledgeError(res, e);
  } finally {
    connection?.release();
  }
};

/** 批量更新分类 */
export const batchUpdateKnowledgeCategory = async (req, res) => {
  let actionContext = null;
  let connection = null;
  try {
    if (!(await ensureRootRole(req, res))) return;
    const { ids, category } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.send(resultData(null, 400, '请选择条目'));
    const normalizedCategory = typeof category === 'string' ? category.trim() : '';
    if (!normalizedCategory || normalizedCategory.length > 50) return res.send(resultData(null, 400, '分类无效'));
    const entersHelp = normalizedCategory === HELP_KNOWLEDGE_CATEGORY;
    actionContext = await beginAdminAction(req, {
      action: entersHelp ? 'knowledge_base.publish' : 'knowledge_base.update',
      expectedConfirmText: entersHelp ? '确认发布知识' : null,
      targetId: `batch:${ids.length}`,
      metadata: { operation: 'batch_category', itemCount: ids.length },
    });
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [result] = await connection.query(
      `UPDATE knowledge_base
       SET category = ?,
           help_section = CASE
             WHEN ? = '帮助中心' THEN COALESCE(NULLIF(TRIM(help_section), ''), ?)
             ELSE NULL
           END,
           updated_by = ?
       WHERE id IN (?) AND COALESCE(admin_archived, 0) = 0`,
      [normalizedCategory, normalizedCategory, DEFAULT_HELP_SECTION, req.user.id, ids],
    );
    const receipt = await finishAdminAction(actionContext, {
      outcome: 'succeeded',
      metadata: { affectedRows: Number(result.affectedRows || 0) },
      db: connection,
    });
    await connection.commit();
    invalidateKnowledgeCache();
    return res.send(resultData({ updated: Number(result.affectedRows || 0), ...receipt }));
  } catch (e) {
    if (connection) {
      try {
        await connection.rollback();
      } catch {}
    }
    await appendKnowledgeFailureAudit(actionContext, e);
    return sendKnowledgeError(res, e);
  } finally {
    connection?.release();
  }
};

/** 批量删除 */
export const batchDeleteKnowledgeBase = async (req, res) => {
  let actionContext = null;
  let connection = null;
  try {
    if (!(await ensureRootRole(req, res))) return;
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.send(resultData(null, 400, '请选择条目'));
    actionContext = await beginAdminAction(req, {
      action: 'knowledge_base.archive',
      targetId: `batch:${ids.length}`,
      expectedConfirmText: '确认归档知识',
      metadata: { operation: 'batch_archive', itemCount: ids.length },
    });
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [result] = await connection.query(
      "UPDATE knowledge_base SET status = 'internal', admin_archived = 1, updated_by = ? WHERE id IN (?) AND COALESCE(admin_archived, 0) = 0",
      [req.user.id, ids],
    );
    const receipt = await finishAdminAction(actionContext, {
      outcome: 'succeeded',
      metadata: { affectedRows: Number(result.affectedRows || 0), archived: true },
      db: connection,
    });
    await connection.commit();
    invalidateKnowledgeCache();
    return res.send(
      resultData({ archived: Number(result.affectedRows || 0), deleted: Number(result.affectedRows || 0), ...receipt }),
    );
  } catch (e) {
    if (connection) {
      try {
        await connection.rollback();
      } catch {}
    }
    await appendKnowledgeFailureAudit(actionContext, e);
    return sendKnowledgeError(res, e);
  } finally {
    connection?.release();
  }
};

/** 获取所有分类 */
export const getKnowledgeCategories = async (req, res) => {
  try {
    const userId = await ensureRootRole(req, res);
    if (!userId) return;
    const [rows] = await pool.query(
      'SELECT DISTINCT category FROM knowledge_base WHERE COALESCE(admin_archived, 0) = 0 ORDER BY category ASC',
    );
    const categories = rows.map((r) => r.category);
    // Always include 帮助中心 as default
    if (!categories.includes(HELP_KNOWLEDGE_CATEGORY)) categories.unshift(HELP_KNOWLEDGE_CATEGORY);
    res.send(resultData(categories));
  } catch (e) {
    res.send(resultData(null, 500, '服务器内部错误: ' + e.message));
  }
};
