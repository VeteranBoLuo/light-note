import { withSearchName } from '@lightnote/shared/search-pinyin';
import { pruneNoteVersions, DRAWING_VERSION_KEEP, NOTE_VERSION_KEEP } from './noteVersionRestoreService.js';
import { insertResourceTagRelations, validateUserTags, RESOURCE_TYPE } from '../resourceTags.js';
import { insertNoteVersion } from '../insertNoteVersion.js';
import { registerAsset, syncNoteImageReferences, syncContentReferences } from '../imagePreview/references.js';
import pool from '../../db/index.js';
import { insertData } from '../agent/data.js';
import { normalizeMarkdownBlockquoteEntities, normalizeNoteType } from '@lightnote/shared';
import { createEmptyDrawingScene, serializeDrawingScene } from '@lightnote/shared/drawing-note';
import { enqueueResources } from '../resourceInbox.js';
import { triggerResourceCreateEffects } from './resourceCreateEffects.js';
import { extractNoteImageUrls, filterOwnedImageUrls } from '../noteImages.js';
import { actionIdempotencyUuid } from '../agent/actionIdempotency.js';
import { extractOwnedResourceRefs, syncNoteResourceRefs } from './noteReferenceService.js';
import { prepareOwnedNotePlacement } from './noteTreeService.js';
import { sanitizePersistedNoteContent } from '../noteHtmlSanitizer.js';
import { NOTE_CONTENT_MAX_LENGTH } from '../contentLimits.js';

// 助手与外部工具各自验证入口和选材。取正文时始终在同一条查询中绑定本人、未删除和可选版本。
export async function readOwnedNoteRow(database, userId, id, revision) {
  const [[row]] = await database.query(
    'SELECT id, title, type, content, revision FROM note WHERE id = ? AND create_by = ? AND del_flag = 0' +
      (revision === undefined ? '' : ' AND revision = ?'),
    revision === undefined ? [id, userId] : [id, userId, revision],
  );
  return row || null;
}

export function noteContentPage(row, offset, limit) {
  const type = normalizeNoteType(row.type);
  const text = type === 'markdown' || type === 'html' ? row.content || '' : '';
  let end = Math.min(text.length, offset + limit);
  // 不在代理对中间截断，续读位置仍使用 JavaScript UTF-16 偏移。
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
  return {
    id: String(row.id), title: row.title || '', type,
    revision: Math.max(1, Number(row.revision || 1)),
    content: text.slice(offset, end),
    nextContentOffset: end < text.length ? end : null,
  };
}

/**
 * 无论请求来自当前页面、旧版缓存页面还是内部调用，正文均在持久化边界收口，
 * 防止旧客户端把引用语法 `>` 经 DOM 序列化成 `&gt;` 后永久写入数据库。
 */
export function persistedNoteContent(type, content, source) {
  if (type === 'drawing') return serializeDrawingScene(content || createEmptyDrawingScene());
  return type === 'markdown'
    ? normalizeMarkdownBlockquoteEntities(content)
    : sanitizePersistedNoteContent(content, type, source);
}

/** 只登记当前用户确实拥有的本站图片，防止把他人图片锚定为自己的引用。 */
export async function registerNoteContentImages(connection, { userId, noteId, content }) {
  const imageUrls = extractNoteImageUrls(content);
  if (!imageUrls.length) return;
  // 单个 mysql2 connection 上串行执行，避免同一事务连接的并发查询互相排队时产生不确定顺序。
  const [registeredRows] = await connection.query('SELECT url FROM note_images WHERE note_id = ?', [String(noteId)]);
  const ownedUrls = await filterOwnedImageUrls({ urls: imageUrls, userId: String(userId), connection });
  const registered = new Set(registeredRows.map((row) => String(row.url)));
  for (const url of ownedUrls) {
    if (registered.has(url)) continue;
    await connection.query('INSERT INTO note_images SET ?', [insertData({ noteId: String(noteId), url })]);
    registered.add(url);
  }
}

const CREATABLE_NOTE_TYPES = new Set(['html', 'markdown', 'drawing']);
const AI_EDITABLE_NOTE_TYPES = new Set(['html', 'markdown']);

/**
 * 在当前事务内强制保存一份笔记旧态。用于 AI 写入/撤销等低频但高风险路径；
 * 普通自动保存的时间合并策略仍由 noteLibraryHandle 负责。
 */
export async function snapshotOwnedNoteVersion(
  connection,
  { userId, noteId, currentNote = null, reason = 'manual' } = {},
) {
  let current = currentNote;
  if (!current) {
    const [rows] = await connection.query(
      'SELECT title, content, type, revision FROM note WHERE id = ? AND create_by = ? AND del_flag = 0',
      [String(noteId), String(userId)],
    );
    current = rows[0] || null;
  }
  if (!current) return false;
  const currentType = normalizeNoteType(current.type || 'html');
  const currentContent =
    currentType === 'drawing'
      ? serializeDrawingScene(current.content || createEmptyDrawingScene())
      : currentType === 'markdown'
        ? normalizeMarkdownBlockquoteEntities(current.content || '')
        : sanitizePersistedNoteContent(current.content || '', 'html', 'snapshot-owned-note-version');
  const imageVersionId = await insertNoteVersion(connection, insertData({
      noteId: String(noteId),
      title: String(current.title || ''),
      content: currentContent,
      type: currentType,
      sourceRevision: Math.max(1, Number(current.revision || 1)),
      reason: String(reason || 'manual').slice(0, 32),
      createBy: String(userId),
    }));

  const baseLimit = currentType === 'drawing' ? DRAWING_VERSION_KEEP : NOTE_VERSION_KEEP;
  await syncContentReferences(connection,{owner:userId,refType:'note_version',refId:imageVersionId,content:currentContent,type:currentType});
  await pruneNoteVersions(connection, String(noteId), baseLimit, userId);
  return true;
}

function noteServiceError(code, message, status = 400) {
  const error = new Error(`${code}: ${message}`);
  error.code = code;
  error.status = status;
  return error;
}

function markCommitOutcomeUnknown(error) {
  if (error && (typeof error === 'object' || typeof error === 'function')) {
    try {
      error.commitOutcomeUnknown = true;
      if (error.commitOutcomeUnknown) return error;
    } catch {
      // 冻结对象或只读异常会在下方包装，避免标记动作本身覆盖原始故障。
    }
  }
  const wrapped = new Error(error instanceof Error ? error.message : '提交结果暂时无法核验');
  wrapped.cause = error;
  wrapped.commitOutcomeUnknown = true;
  return wrapped;
}

async function findOwnedNoteById({ userId, noteId, database = pool }) {
  const [rows] = await database.query(
    'SELECT id, title, type, parent_id, revision FROM note WHERE id = ? AND create_by = ? LIMIT 1',
    [noteId, userId],
  );
  return rows[0] || null;
}

export async function createNote({
  userId,
  userRole,
  note = {},
  initialTagIds = [],
  addToInbox = false,
  inboxSource = 'quick_capture',
  request,
  suppressUserRewards = false,
  maxContentLength = NOTE_CONTENT_MAX_LENGTH,
  trustedImageUrls = [],
  managedImportImages = [],
  beforeCreate = null,
  idempotencyKey = null,
  shareExposureAcknowledged = false,
  placementBatchNoteIds = [],
  transactionConnection = null,
  afterCommit = null,
} = {}) {
  if (transactionConnection && typeof afterCommit !== 'function') throw new Error('AFTER_COMMIT_REQUIRED');
  if (!userId) throw new Error('USER_REQUIRED: 缺少用户');
  const type = normalizeNoteType(note.type || 'html');
  if (!CREATABLE_NOTE_TYPES.has(type)) throw new Error('INVALID_NOTE_TYPE: 笔记类型无效');
  const title = String(note.title || '').trim() || '未命名文档';
  if (title.length > 255) throw new Error('TITLE_TOO_LONG: 笔记标题不能超过 255 个字符');
  const content = persistedNoteContent(type, String(note.content || ''), 'create-note');
  if (content.length > maxContentLength) {
    throw new Error(`CONTENT_TOO_LONG: 笔记正文不能超过 ${maxContentLength} 个字符`);
  }
  const idempotentNoteId = actionIdempotencyUuid(idempotencyKey, 'note');
  if (idempotentNoteId) {
    const existing = await findOwnedNoteById({ userId, noteId: idempotentNoteId, database: transactionConnection || pool });
    if (existing) {
      return {
        id: existing.id,
        title: existing.title || title,
        type: existing.type || type,
        parentId: existing.parent_id ?? null,
        revision: Math.max(1, Number(existing.revision || 1)),
        addedToInbox: false,
        replayed: true,
      };
    }
  }
  // 创建接口只接受业务字段，ID、归属、删除状态和排序均由服务端生成或使用数据库默认值。
  const data = insertData({
    ...(idempotentNoteId ? { id: idempotentNoteId } : {}),
    title,
    content,
    type,
    createBy: userId,
  });

  const connection = transactionConnection || await pool.getConnection();
  let transactionStarted = false;
  let commitAttempted = false;
  let transactionError = null;
  try {
    if (!transactionConnection) await connection.beginTransaction();
    transactionStarted = !transactionConnection;
    const placement = await prepareOwnedNotePlacement(connection, {
      userId,
      parentId: note.parentId ?? null,
      ...(placementBatchNoteIds.length ? { batchNoteIds: placementBatchNoteIds, noteId: data.id } : {}),
      ...(shareExposureAcknowledged ? { shareExposureAcknowledged: true } : {}),
    });
    if (beforeCreate) await beforeCreate(connection);
    for (const image of managedImportImages) {
      await registerAsset(connection, { owner: userId, sourceType: "note_image", sourceId: image.filename, locator: image.filename, storage: "local", size: image.size, reconciled: true });
    }
    data.parent_id = placement.parentId;
    data.sort = placement.sort;
    await connection.query('INSERT INTO note SET ?', [withSearchName(data, 'title')]);
    if (initialTagIds.length) {
      const tagIds = await validateUserTags(connection, { tagIds: initialTagIds, userId });
      await insertResourceTagRelations(connection, { userId, tagIds, resourceType: RESOURCE_TYPE.NOTE, resourceId: data.id });
    }
    // 正文引用本站上传图片时登记引用(引用计数语义,见 util/noteImages.js):
    // 模板实例化/粘贴复用等路径创建的笔记也成为图片合法引用者,原笔记删除时不误删共享文件。
    // 只登记确属当前用户的图片,防止把他人图片锚定为自己的引用。
    const imageUrls = type === 'drawing' ? [] : extractNoteImageUrls(content);
    if (imageUrls.length) {
      const ownedUrls = await filterOwnedImageUrls({ urls: imageUrls, userId, connection });
      // trustedImageUrls 仅供已经完成原文件归属校验、并刚写入本站图片目录的内部服务使用。
      // 仍与正文实际引用取交集，避免登记正文未使用的图片或任意外部 URL。
      const trusted = new Set((Array.isArray(trustedImageUrls) ? trustedImageUrls : []).map(String));
      const registeredUrls = [...new Set([...ownedUrls, ...imageUrls.filter((url) => trusted.has(url))])];
      for (const url of registeredUrls) {
        await connection.query('INSERT INTO note_images SET ?', [insertData({ noteId: data.id, url })]);
      }
    }
    if (addToInbox) {
      await enqueueResources(connection, {
        userId,
        items: [{ resourceType: 'note', resourceId: data.id }],
        source: inboxSource,
      });
    }
    // 笔记内联提及(N0):在同一事务内把正文的站内引用同步到 note_resource_refs。
    // 新建笔记旧集合为空,等价于为正文中的有效站内链接建立引用;解析/校验/同步失败则整个创建回滚(§4.4)。
    const createdRefs = extractOwnedResourceRefs({ content, type });
    if (createdRefs.length) {
      await syncNoteResourceRefs(connection, { userId, noteId: data.id, refs: createdRefs });
      await syncNoteImageReferences(connection,data.id);
    }
    if (managedImportImages.length) await syncNoteImageReferences(connection, data.id);
    commitAttempted = !transactionConnection;
    if (!transactionConnection) await connection.commit();
  } catch (error) {
    transactionError = error;
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch {
        // 保留最初的业务/提交异常；最终提交状态由事务外查询判定。
      }
    }
  } finally {
    if (!transactionConnection) connection.release();
  }

  if (transactionError && transactionConnection) throw transactionError;
  let recoveredExisting = false;
  if (transactionError && idempotentNoteId) {
    try {
      const existing = await findOwnedNoteById({ userId, noteId: idempotentNoteId });
      if (existing) {
        // 提交回包不明时，或并发重复确认触发唯一键冲突时，均可由固定笔记 ID 恢复结果。
        recoveredExisting = !commitAttempted;
        transactionError = null;
      }
    } catch {
      if (commitAttempted) throw markCommitOutcomeUnknown(transactionError);
    }
  }

  if (transactionError) {
    if (!commitAttempted) throw transactionError;
    let committed = false;
    try {
      const [rows] = await pool.query('SELECT id FROM note WHERE id = ? AND create_by = ? LIMIT 1', [data.id, userId]);
      committed = rows.length > 0;
    } catch {
      // 无法核验时向上游标记提交结果不明；图片笔记调用方据此保留可能已被笔记引用的文件。
      throw markCommitOutcomeUnknown(transactionError);
    }
    if (!committed) throw transactionError;
  }

  const runAfterCommit = async () => {
    if (!recoveredExisting) {
      try {
        await triggerResourceCreateEffects({
          request,
          userId,
          userRole,
          resourceType: 'note',
          resourceId: data.id,
          suppressUserRewards,
        });
      } catch {
        // 资源已提交；成长与转化是旁路副作用，任何同步异常都不能反向伪装成创建失败。
      }
    }
  };
  if (transactionConnection) afterCommit(runAfterCommit);
  else await runAfterCommit();
  return {
    id: data.id,
    title,
    type,
    parentId: data.parent_id,
    revision: 1,
    addedToInbox: Boolean(addToInbox),
    ...(recoveredExisting ? { replayed: true } : {}),
  };
}

/**
 * 在调用方已经开启的事务内更新一篇归属明确的笔记正文。
 *
 * AI Change Set 使用它把“版本校验后的补偿式写入”落到普通笔记领域服务：
 * - 再次校验 owner 与当前正文，避免未来调用方遗漏归属或拿陈旧快照写入；
 * - 写入前强制保存历史版本，保留笔记库自己的恢复入口；
 * - 新增的本站图片只登记当前用户确实拥有的引用。
 */
export async function applyOwnedNoteContentChange(
  connection,
  {
    userId,
    actorUserId,
    noteId,
    before,
    after,
    title,
    expectedRevision,
    maxContentLength = NOTE_CONTENT_MAX_LENGTH,
    snapshotReason = 'ai_change',
  } = {},
) {
  if (!connection?.query) throw noteServiceError('CONNECTION_REQUIRED', '缺少事务连接', 500);
  if (!userId || !noteId) throw noteServiceError('NOTE_OWNER_REQUIRED', '缺少笔记归属信息');

  const nextType = normalizeNoteType(after?.type || '');
  if (!AI_EDITABLE_NOTE_TYPES.has(nextType)) {
    throw noteServiceError('INVALID_NOTE_TYPE', 'AI 仅支持富文本或 Markdown 笔记');
  }
  const rawNextContent = String(after?.content ?? '');
  const nextContent =
    nextType === 'markdown'
      ? normalizeMarkdownBlockquoteEntities(rawNextContent)
      : sanitizePersistedNoteContent(rawNextContent, nextType, 'ai-note-content');
  if (nextContent.length > maxContentLength) {
    throw noteServiceError('CONTENT_TOO_LONG', `笔记正文不能超过 ${maxContentLength} 个字符`);
  }

  const [rows] = await connection.query(
    'SELECT title, content, type, revision FROM note WHERE id = ? AND create_by = ? AND del_flag = 0 FOR UPDATE',
    [String(noteId), String(userId)],
  );
  if (!rows.length) throw noteServiceError('RESOURCE_NOT_FOUND', '笔记不存在或无权操作', 404);

  const currentType = normalizeNoteType(rows[0].type || 'html');
  const current = {
    title: rows[0].title || '',
    content:
      currentType === 'markdown' ? normalizeMarkdownBlockquoteEntities(rows[0].content || '') : rows[0].content || '',
    type: currentType,
    revision: Math.max(1, Number(rows[0].revision || 1)),
  };
  const expectedType = normalizeNoteType(before?.type || 'html');
  const expected = {
    title: String(before?.title || ''),
    content:
      expectedType === 'markdown'
        ? normalizeMarkdownBlockquoteEntities(before?.content ?? '')
        : String(before?.content ?? ''),
    type: expectedType,
  };
  if (
    (expectedRevision !== undefined && current.revision !== expectedRevision) ||
    current.title !== expected.title || current.content !== expected.content || current.type !== expected.type
  ) {
    throw noteServiceError('NOTE_VERSION_CONFLICT', '笔记在预览后已发生变化，请重新生成差异', 409);
  }
  const nextTitle = title === undefined ? current.title : String(title).trim();
  if (title !== undefined && (!nextTitle || nextTitle.length > 255)) {
    throw noteServiceError('INVALID_NOTE_TITLE', '笔记标题不能为空且不能超过 255 个字符');
  }

  await snapshotOwnedNoteVersion(connection, {
    userId,
    noteId,
    currentNote: current,
    reason: snapshotReason,
  });

  const titleClause = title === undefined ? '' : '?, ';
  const titleParams = title === undefined ? [] : [withSearchName({ title: nextTitle }, 'title')];
  const [updateResult] = await connection.query(
    `UPDATE note SET ${titleClause}content = ?, type = ?, update_by = ?, revision = revision + 1 WHERE id = ? AND create_by = ? AND del_flag = 0`,
    [...titleParams, nextContent, nextType, String(actorUserId || userId), String(noteId), String(userId)],
  );
  if (Number(updateResult?.affectedRows || 0) !== 1) {
    throw noteServiceError('NOTE_UPDATE_FAILED', '笔记更新失败，请重新加载后再试', 409);
  }

  await registerNoteContentImages(connection, { userId, noteId, content: nextContent });

  // 笔记内联提及(N0):UPDATE 落库后、调用方 commit 前,把正文站内引用差异同步到 note_resource_refs。
  // apply 是更新语义,正文可能从"有链接"变为"无链接",故无条件 sync(差异同步会正确删除旧引用)。
  const nextRefs = extractOwnedResourceRefs({ content: nextContent, type: nextType });
  await syncNoteResourceRefs(connection, { userId: String(userId), noteId: String(noteId), refs: nextRefs });
  await syncNoteImageReferences(connection,noteId);

  return { title: nextTitle, content: nextContent, type: nextType, revision: current.revision + 1 };
}
