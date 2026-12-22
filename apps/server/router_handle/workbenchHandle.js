import { shouldShowStarter } from '../util/onboardingSeedFilter.js';
import { withTagPaths } from '../util/services/tagHierarchy.js';
import { getVisitorBrief } from '../util/services/visitorBriefService.js';
import pool from '../db/index.js';
import { resultData } from '../util/common.js';
import { buildObjectUrl, createDownloadSignedUrl } from '../util/obsClient.js';
import { getFileExtension, resolveFileCategory } from '../util/fileCategory.js';
import { FILE_COUNT_SQL, FILE_TYPE_COUNTS_SQL, PROFILE_RESOURCE_COUNTS_SQL } from '../util/services/resourceStatsService.js';
import { todoWorkspaceSmartPreview } from '../util/services/todoWorkspaceService.js';
import { listTodoPage, queryTodoAttentionCounts, queryTodoPendingCount } from '../util/services/todoService.js';
import { listInboxResources } from '../util/resourceInbox.js';
import { queryFrequentBookmarks } from '../util/services/frequentBookmarkService.js';
import { ensureNotVisitor } from '../util/auth.js';
import { isDailyBriefFeatureEnabled } from '../util/dailyBriefFeature.js';
import {
  ensureDailyBrief,
  getDailyBrief,
  getDailyBriefPreference,
  refreshDailyBrief,
  updateDailyBriefPreference,
} from '../util/services/dailyBriefService.js';

function workbenchSubject(req) {
  return req.resourceUser || req.user || null;
}

function sendDailyBriefError(res, error) {
  const status = [400, 401, 403, 404, 409, 429, 503].includes(Number(error?.status)) ? Number(error.status) : 500;
  const code = String(error?.code || 'DAILY_BRIEF_SERVICE_FAILED');
  if (status >= 500) {
    // 严格白名单：不得输出 error/message/details 整体，里面可能带待修复的私人草稿。
    const details = error?.details || {};
    const knownReasons = new Set([
      'DRAFT_SHAPE',
      'INSIGHTS_SHAPE',
      'INSIGHT_SHAPE',
      'FACT_IDS_INVALID',
      'TEXT_EMPTY',
      'TEXT_TOO_LONG',
      'TOKEN_SYNTAX',
      'TOKEN_UNKNOWN_FACT',
      'TOKEN_UNDECLARED_FACT',
      'TOKEN_SAMPLE_UNAVAILABLE',
      'CONNECTION_EVIDENCE_REQUIRED',
      'POSITIVE_FACT_REQUIRED',
      'NUMERIC_LITERAL',
    ]);
    const reason = knownReasons.has(details.reason) ? details.reason : 'UNCLASSIFIED';
    const field = /^(?:draft|headline|recommendation|insights(?:\[[0-4]\](?:\.(?:text|factIds))?)?)$/u.test(
      details.field || '',
    )
      ? details.field
      : 'unknown';
    const lengths = ['actualLength', 'maxLength', 'unknownFactCount']
      .filter((key) => Number.isSafeInteger(details[key]) && details[key] >= 0)
      .map((key) => `${key}=${details[key]}`)
      .join(' ');
    console.error('[daily-brief] request failed code=%s reason=%s field=%s %s', code, reason, field, lengths);
    if (reason === 'NUMERIC_LITERAL' && details.numericSummary) {
      const summary = details.numericSummary;
      console.error(
        '[daily-brief] numeric classification sourceLiteral=%s countLiteral=%s englishNumberWord=%s literalCount=%s',
        summary.sourceLiteral === true,
        summary.countLiteral === true,
        summary.englishNumberWord === true,
        Number.isSafeInteger(summary.literalCount) ? summary.literalCount : 0,
      );
    }
  }
  return res
    .status(status)
    .send(resultData({ code }, status, status >= 500 ? '每日简报暂时不可用，请稍后重试' : error.message));
}

function dayLabel(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}-${day}`;
}

function getRecentDays(totalDays = 30) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = [];
  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    days.push(dayLabel(d));
  }
  return days;
}

function getWeekDaysElapsed() {
  const today = new Date();
  const dayOfWeek = today.getDay();
  return dayOfWeek === 0 ? 7 : dayOfWeek;
}

function buildDayCountMap(rows) {
  const map = {};
  rows.forEach((item) => {
    map[item.day] = Number(item.count || 0);
  });
  return map;
}

function formatFileRecord(file) {
  const category = resolveFileCategory({
    fileName: file.file_name,
    fileType: file.file_type,
  });
  const fileUrl = file.obs_key
    ? createDownloadSignedUrl({ objectKey: file.obs_key, expires: 600 }).url || buildObjectUrl(file.obs_key)
    : file.directory + file.file_name;

  return {
    id: file.id,
    fileName: file.file_name,
    fileType: file.file_type,
    ext: getFileExtension(file.file_name),
    category,
    fileSize: file.file_size,
    fileSizeMB: Number(((file.file_size || 0) / 1024 / 1024).toFixed(2)),
    fileUrl,
    uploadTime: file.create_time,
    folderId: file.folder_id,
    folderName: file.folderName,
    obsKey: file.obs_key,
  };
}

async function queryCounts(userId) {
  const [rows] = await pool.query(
    `
      SELECT
        ${PROFILE_RESOURCE_COUNTS_SQL}, ${FILE_COUNT_SQL},
        COALESCE((SELECT ROUND(SUM(file_size) / 1048576, 2) FROM files WHERE create_by = ? AND del_flag IN (0, 1)), 0) AS usedSpace,
        COALESCE((SELECT ROUND(SUM(file_size) / 1048576, 2) FROM files WHERE create_by = ? AND del_flag = 1), 0) AS trashFileSize
    `,
    [userId, userId, userId, userId, userId, userId],
  );
  return rows[0] || {};
}

async function queryWeeklyStats(userId) {
  const [rows] = await pool.query(
    `
      SELECT
        (SELECT COUNT(*) FROM bookmark WHERE user_id = ? AND del_flag = 0 AND create_time >= DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)) AS bookmark,
        (SELECT COUNT(*) FROM note WHERE create_by = ? AND del_flag = 0 AND COALESCE(update_time, create_time) >= DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)) AS note,
        (SELECT COUNT(*) FROM files WHERE create_by = ? AND del_flag = 0 AND create_time >= DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)) AS file,
        (SELECT COUNT(*) FROM tag WHERE user_id = ? AND del_flag = 0 AND create_time >= DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)) AS tag
    `,
    [userId, userId, userId, userId],
  );
  return rows[0] || { bookmark: 0, note: 0, file: 0, tag: 0 };
}

// 今日行动条目仅取有限数量,完整列表仍由 /inbox 页面承担;
// 任一子查询失败都降级为空数组,不拖垮工作台其余统计。
async function queryTodayActionItems(userId, limits = {}) {
  if (limits.desk) {
    const [smartTodos, counts] = await Promise.all([
      todoWorkspaceSmartPreview(pool, userId).catch(() => []),
      limits.includeTotal ? queryTodoAttentionCounts(pool, userId).catch(() => null) : null,
    ]);
    return {
      smartTodos,
      overdueTotal: counts?.todoOverdueTotal ?? null,
      dueTodayTotal: counts?.todoDueTodayTotal ?? null,
    };
  }

  const {
    overdue: overdueLimit = 3,
    dueToday: dueTodayLimit = 5,
    inbox: inboxLimit = 5,
    // 今日页的摘要要显示真实数量，不能把「最多取 3 条」当成「只有 3 条逾期」
    includeTotal = false,
  } = limits;
  const [overdue, dueToday, inbox] = await Promise.all([
    listTodoPage(pool, userId, {
      organization: true,
      status: 'pending',
      due: 'overdue',
      sort: 'due',
      limit: overdueLimit,
      includeTotal,
    }).catch(() => null),
    listTodoPage(pool, userId, {
      organization: true,
      status: 'pending',
      due: 'today',
      sort: 'due',
      limit: dueTodayLimit,
      includeTotal,
    }).catch(() => null),
    inboxLimit ? listInboxResources(pool, { userId, limit: inboxLimit, view: 'summary', includeTotal: false }).catch(() => null) : null,
  ]);
  return {
    overdueTodos: overdue?.items || [],
    dueTodayTodos: dueToday?.items || [],
    inboxItems: inbox?.items || [],
    // includeTotal=false 时 listTodoPage 用返回条数兜底，此处只在显式请求时才当作权威总数
    overdueTotal: includeTotal ? Number(overdue?.total || 0) : null,
    dueTodayTotal: includeTotal ? Number(dueToday?.total || 0) : null,
  };
}

async function queryTodaySummary(userId, actionLimits) {
  const [[rows], todoPendingTotal, actionItems] = await Promise.all([
    pool.query(
      `
        SELECT
          (SELECT COUNT(*) FROM notification
           WHERE user_id = ? AND is_read = 0 AND del_flag = 0) AS unreadNotificationTotal,
          (SELECT COUNT(*) FROM resource_inbox
           WHERE user_id = ? AND status = 'pending') AS inboxPendingTotal
      `,
      [userId, userId],
    ),
    queryTodoPendingCount(pool, userId),
    queryTodayActionItems(userId, actionLimits),
  ]);
  const row = rows[0] || {};
  const inboxPendingTotal = Number(row.inboxPendingTotal || 0);
  return {
    actionTotal: inboxPendingTotal + Number(todoPendingTotal || 0),
    todoPendingTotal: Number(todoPendingTotal || 0),
    unreadNotificationTotal: Number(row.unreadNotificationTotal || 0),
    inboxPendingTotal,
    ...actionItems,
  };
}

async function queryTrend(userId) {
  const days = getRecentDays(30);
  const [bookmarkRows, noteRows, fileRows] = await Promise.all([
    pool.query(
      `
        SELECT DATE_FORMAT(create_time, '%m-%d') AS day, COUNT(*) AS count
        FROM bookmark
        WHERE user_id = ? AND del_flag = 0
          AND create_time >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
          AND create_time < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
        GROUP BY day
      `,
      [userId],
    ),
    pool.query(
      `
        SELECT DATE_FORMAT(COALESCE(update_time, create_time), '%m-%d') AS day, COUNT(*) AS count
        FROM note
        WHERE create_by = ? AND del_flag = 0
          AND COALESCE(update_time, create_time) >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
          AND COALESCE(update_time, create_time) < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
        GROUP BY day
      `,
      [userId],
    ),
    pool.query(
      `
        SELECT DATE_FORMAT(create_time, '%m-%d') AS day, COUNT(*) AS count
        FROM files
        WHERE create_by = ? AND del_flag = 0
          AND create_time >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
          AND create_time < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
        GROUP BY day
      `,
      [userId],
    ),
  ]);

  const bookmarkMap = buildDayCountMap(bookmarkRows[0]);
  const noteMap = buildDayCountMap(noteRows[0]);
  const fileMap = buildDayCountMap(fileRows[0]);

  return days.map((day) => ({
    date: day,
    bookmark: bookmarkMap[day] || 0,
    note: noteMap[day] || 0,
    file: fileMap[day] || 0,
  }));
}

async function queryFileTypeStats(userId) {
  const [rows] = await pool.query(FILE_TYPE_COUNTS_SQL, [userId]);
  return rows;
}

async function queryCommonBookmarks(userId) {
  const rows = await queryFrequentBookmarks(userId);
  return rows.map((item, index) => ({ ...item, index: index + 1 }));
}

async function queryHotTags(userId) {
  const [rows] = await pool.query(
    `
      SELECT
        t.id,
        t.name,
        (
          SELECT COUNT(*)
          FROM resource_tag_relations tb
          INNER JOIN bookmark b ON tb.resource_id = b.id AND b.del_flag = 0
          WHERE tb.tag_id = t.id AND tb.resource_type = 'bookmark'
        ) AS bookmarkCount,
        (
          SELECT COUNT(*)
          FROM resource_tag_relations tn
          INNER JOIN note n ON tn.resource_id = n.id AND n.del_flag = 0
          WHERE tn.tag_id = t.id AND tn.resource_type = 'note'
        ) AS noteCount,
        (
          SELECT COUNT(*)
          FROM resource_tag_relations tf
          INNER JOIN files f ON tf.resource_id = f.id AND f.del_flag = 0
          WHERE tf.tag_id = t.id AND tf.resource_type = 'file'
        ) AS fileCount
      FROM tag t
      WHERE t.user_id = ? AND t.del_flag = 0
      ORDER BY (bookmarkCount + noteCount + fileCount) DESC, t.sort, t.create_time DESC
      LIMIT 10
    `,
    [userId],
  );
  const tags = await withTagPaths(pool, userId, rows);
  return tags.map((item, index) => ({
    ...item,
    resourceTotal: Number(item.bookmarkCount || 0) + Number(item.noteCount || 0) + Number(item.fileCount || 0),
    index: index + 1,
  }));
}

async function queryRecentNotes(userId) {
  // UUID IDs: convert the bounded lookup side for the legacy relation index,
  // then retain the common-collation equality check used across resource domains.
  const [rows] = await pool.query(
    `
      SELECT
        n.id,
        n.title,
        n.updateTime,
        COUNT(ntr.tag_id) AS tagCount
      FROM (
        SELECT id, title, COALESCE(update_time, create_time) AS updateTime
        FROM note
        WHERE create_by = ? AND del_flag = 0
        ORDER BY COALESCE(update_time, create_time) DESC, id DESC
        LIMIT 10
      ) n
      LEFT JOIN resource_tag_relations ntr
        ON ntr.resource_type = 'note'
        AND ntr.resource_id = CONVERT(n.id USING utf8)
        AND n.id = CONVERT(ntr.resource_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
      GROUP BY n.id, n.title, n.updateTime
      ORDER BY n.updateTime DESC, n.id DESC
    `,
    [userId],
  );
  return rows;
}

async function queryRecentFiles(userId) {
  const [rows] = await pool.query(
    `
      SELECT files.*, folders.name AS folderName
      FROM files
      LEFT JOIN folders ON files.folder_id = folders.id
      WHERE files.create_by = ? AND files.del_flag = 0
      ORDER BY files.create_time DESC
      LIMIT 10
    `,
    [userId],
  );
  return rows.map(formatFileRecord);
}

/**
 * 今日页「继续处理」：最近编辑的笔记与最近上传的文件，按活跃时间合并后取前几条。
 *
 * 不复用桌面工作台的近期列表——那两个查询各取 10 条并 JOIN 标签、生成文件签名地址，
 * 而今日页只需要标题和一个可跳转的 ID。高频书签依赖 operation_logs 的 LIKE 聚合，
 * 成本高且语义上属于「常用」而不是「上次做到哪」，第一版不纳入。
 */
async function queryTodayContinueItems(userId, limit = 2) {
  const [noteRows, fileRows] = await Promise.all([
    pool
      .query(
        `SELECT id, title, COALESCE(update_time, create_time) AS activeAt
         FROM note
         WHERE create_by = ? AND del_flag = 0
         ORDER BY COALESCE(update_time, create_time) DESC
         LIMIT ?`,
        [userId, limit],
      )
      .catch(() => [[]]),
    pool
      .query(
        `SELECT id, file_name AS fileName, create_time AS activeAt
         FROM files
         WHERE create_by = ? AND del_flag = 0
         ORDER BY create_time DESC
         LIMIT ?`,
        [userId, limit],
      )
      .catch(() => [[]]),
  ]);

  const notes = (noteRows[0] || []).map((item) => ({
    type: 'note',
    id: String(item.id || ''),
    title: String(item.title || ''),
    activeAt: item.activeAt,
    route: `/noteLibrary/${item.id}`,
  }));
  const files = (fileRows[0] || []).map((item) => ({
    type: 'file',
    id: String(item.id || ''),
    title: String(item.fileName || ''),
    activeAt: item.activeAt,
    route: `/cloudSpace?fileId=${encodeURIComponent(String(item.id || ''))}`,
  }));

  return [...notes, ...files]
    .filter((item) => item.id && item.title)
    .sort((a, b) => new Date(b.activeAt || 0).getTime() - new Date(a.activeAt || 0).getTime())
    .slice(0, limit);
}

/**
 * 移动端「今日」轻量聚合。
 *
 * 移动端今日只回答「我今天先做什么、有哪些资料还没整理」，不展示资源总量、
 * 增长趋势、文件类型分布、常用标签和最近更新，所以不能复用完整工作台接口——
 * 那个接口会额外跑趋势、饼图、排行和最近列表共 8 组查询。
 */
export const getWorkbenchToday = async (req, res) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.send(resultData(null, 400, '缺少用户信息'));

    if (Array.isArray(req.body?.deskKeys)) return await sendDesk(req, res, userId, true);
    const [today, continueItems] = await Promise.all([
      queryTodaySummary(userId, { overdue: 3, dueToday: 4, inbox: 3, includeTotal: true }),
      queryTodayContinueItems(userId, 2),
    ]);

    res.send(
      resultData({
        generatedAt: new Date().toISOString(),
        counts: {
          overdue: Number(today.overdueTotal || 0),
          dueToday: Number(today.dueTodayTotal || 0),
          todoPending: today.todoPendingTotal,
          inbox: today.inboxPendingTotal,
          unreadNotification: today.unreadNotificationTotal,
          action: today.actionTotal,
        },
        overdueTodos: today.overdueTodos,
        dueTodayTodos: today.dueTodayTodos,
        inboxItems: today.inboxItems,
        continueItems,
      }),
    );
  } catch (error) {
    console.error('获取今日聚合数据失败:', error);
    res.send(resultData(null, 500, '获取今日数据失败'));
  }
};

// 仅接收工作台保存的资源标识。每次从当前用户的有效资源重新取标题、地址和文件签名。
async function queryDeskResources(userId, keys) {
  const safe = Array.isArray(keys) ? keys.slice(0, 15).filter(key => typeof key === 'string' && /^(note|bookmark|file)-[a-zA-Z0-9_-]{1,64}$/.test(key)) : [];
  const ids = type => safe.filter(key => key.startsWith(type + '-')).map(key => key.slice(type.length + 1));
  const load = async (type, sql) => {
    const selected = ids(type);
    if (!selected.length) return [];
    const [rows] = await pool.query(sql, [userId, selected]);
    return rows;
  };
  const [notes, files, bookmarks] = await Promise.all([
    load('note', 'SELECT id, title, COALESCE(update_time,create_time) AS updateTime FROM note WHERE create_by = ? AND del_flag = 0 AND id IN (?)'),
    load('file', 'SELECT * FROM files WHERE create_by = ? AND del_flag = 0 AND id IN (?)'),
    load('bookmark', 'SELECT id, name, url FROM bookmark WHERE user_id = ? AND del_flag = 0 AND id IN (?)'),
  ]);
  return { notes, files: files.map(formatFileRecord), bookmarks };
}

// 新工作台仅在打开统计或常用书签时运行趋势、文件分布和访问日志聚合。
// 手机复用「今日」的轻量标题查询，文件详情交给云空间按需加载。
async function sendDesk(req, res, userId, mobile) {
  const [today, desk, [recentBookmarks], hotTags, notes, files, showStarter] = await Promise.all([
    queryTodaySummary(userId, { desk: true, includeTotal: mobile }),
    queryDeskResources(userId, req.body.deskKeys),
    pool.query(
      'SELECT id, name, url, create_time AS savedAt FROM bookmark WHERE user_id = ? AND del_flag = 0 ORDER BY create_time DESC, id DESC LIMIT 10',
      [userId],
    ),
    queryHotTags(userId),
    mobile ? queryTodayContinueItems(userId, 10) : queryRecentNotes(userId),
    mobile ? [] : queryRecentFiles(userId),
    req.user.role === 'visitor' || req.user.adminContext
      ? false
      : shouldShowStarter(pool, userId).catch(() => false),
  ]);
  const recentNotes = mobile ? notes.filter(item => item.type === 'note').map(item => ({ ...item, updateTime: item.activeAt })) : notes;
  const recentFiles = mobile ? notes.filter(item => item.type === 'file').map(item => ({ ...item, fileName: item.title, uploadTime: item.activeAt })) : files;
  let emptyWorkspace = !recentNotes.length && !recentFiles.length && !recentBookmarks.length;
  // 手机近期列表允许部分失败，故不能只依据空数组判断。
  if (mobile && emptyWorkspace) {
    const [rows] = await pool.query(
      `SELECT NOT EXISTS(SELECT 1 FROM note WHERE create_by = ? AND del_flag = 0)
         AND NOT EXISTS(SELECT 1 FROM files WHERE create_by = ? AND del_flag = 0) AS emptyWorkspace`,
      [userId, userId],
    ).catch(() => [[]]);
    emptyWorkspace = Number(rows[0]?.emptyWorkspace) === 1;
  }
  return res.send(resultData({
    generatedAt: new Date().toISOString(), today, desk, recentBookmarks, hotTags, recentNotes, recentFiles, emptyWorkspace, showStarter,
  }));
}

export const getWorkbenchSummary = async (req, res) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.send(resultData(null, 400, '缺少用户信息'));

    if (Array.isArray(req.body?.deskKeys)) return await sendDesk(req, res, userId, false);
    if (req.body?.section === 'bookmarks') {
      return res.send(resultData({ commonBookmarks: await queryCommonBookmarks(userId) }));
    }
    if (req.body?.section === 'stats') {
      const [counts, trend, fileTypeStats] = await Promise.all([queryCounts(userId), queryTrend(userId), queryFileTypeStats(userId)]);
      return res.send(resultData({ counts, trend, fileTypeStats }));
    }
    const [counts, weeklyStats, today, trend, fileTypeStats, commonBookmarks, hotTags, recentNotes, recentFiles] =
      await Promise.all([
        queryCounts(userId),
        queryWeeklyStats(userId),
        queryTodaySummary(userId),
        queryTrend(userId),
        queryFileTypeStats(userId),
        queryCommonBookmarks(userId),
        queryHotTags(userId),
        queryRecentNotes(userId),
        queryRecentFiles(userId),
      ]);

    res.send(
      resultData({
        counts: {
          bookmarkTotal: Number(counts.bookmarkTotal || 0),
          tagTotal: Number(counts.tagTotal || 0),
          noteTotal: Number(counts.noteTotal || 0),
          fileTotal: Number(counts.fileTotal || 0),
          usedSpace: Number(counts.usedSpace || 0),
          trashFileSize: Number(counts.trashFileSize || 0),
        },
        weeklyStats,
        today,
        generatedAt: new Date().toISOString(),
        weekDays: getWeekDaysElapsed(),
        trend,
        fileTypeStats,
        commonBookmarks,
        hotTags,
        recentNotes,
        recentFiles,
      }),
    );
  } catch (error) {
    console.error('获取工作台聚合数据失败:', error);
    res.send(resultData(null, 500, '获取工作台聚合数据失败'));
  }
};

/** 只读查询：不会创建简报，也不会访问 AI Provider。 */
export const getWorkbenchDailyBrief = async (req, res) => {
  const current = workbenchSubject(req);
  if (!current?.id)
    return res.status(401).send(resultData({ code: 'DAILY_BRIEF_AUTH_REQUIRED' }, 401, '登录后才能查看每日简报'));
  try {
    return res.send(resultData(await getDailyBrief(pool, { userId: current.id, check: req.query?.check === '1' })));
  } catch (error) {
    return sendDailyBriefError(res, error);
  }
};

/** 根据账号当日事实新鲜度自动生成，冷却与幂等由服务端统一裁决。 */
export const ensureWorkbenchDailyBrief = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  const current = req.user;
  try {
    return res.send(resultData(await ensureDailyBrief(pool, { userId: current.id, req })));
  } catch (error) {
    return sendDailyBriefError(res, error);
  }
};

/** 用户明确触发的当日 AI 简报更新；仍受 AI 限频与服务端生成租约约束。 */
export const refreshWorkbenchDailyBrief = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    return res.send(resultData(await refreshDailyBrief(pool, { userId: req.user.id, req })));
  } catch (error) {
    return sendDailyBriefError(res, error);
  }
};

export const getWorkbenchDailyBriefPreference = async (req, res) => {
  const current = workbenchSubject(req);
  if (!current?.id)
    return res.status(401).send(resultData({ code: 'DAILY_BRIEF_AUTH_REQUIRED' }, 401, '登录后才能查看每日简报设置'));
  try {
    const preference = await getDailyBriefPreference(pool, current.id);
    return res.send(
      resultData({
        featureEnabled: isDailyBriefFeatureEnabled(),
        enabled: preference.enabled,
        autoUpdate: preference.autoUpdate,
      }),
    );
  } catch (error) {
    return sendDailyBriefError(res, error);
  }
};

export const putWorkbenchDailyBriefPreference = async (req, res) => {
  if (!ensureNotVisitor(req, res)) return;
  try {
    const preference = await updateDailyBriefPreference(pool, req.user.id, req.body?.enabled, req.body?.autoUpdate);
    return res.send(resultData({ featureEnabled: isDailyBriefFeatureEnabled(), ...preference }));
  } catch (error) {
    return sendDailyBriefError(res, error);
  }
};

export const getWorkbenchVisitorBrief = async (req, res) => {
  const current = workbenchSubject(req);
  if (!current?.id || current.role !== 'visitor')
    return res.status(403).send(resultData({ code: 'VISITOR_OWNER_INVALID' }, 403, '仅可查看游客示例'));
  try {
    return res.send(
      resultData(
        await getVisitorBrief(pool, { userId: current.id, locale: req.query?.locale === 'en-US' ? 'en-US' : 'zh-CN' }),
      ),
    );
  } catch (error) {
    return sendDailyBriefError(res, error);
  }
};
