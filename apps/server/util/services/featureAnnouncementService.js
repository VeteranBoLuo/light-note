import { getFeatureAnnouncement, isFeatureAnnouncementActive } from '@lightnote/shared';
import pool from '../../db/index.js';

export class FeatureAnnouncementError extends Error {
  constructor(code, status) {
    super(code);
    this.name = 'FeatureAnnouncementError';
    this.code = code;
    this.status = status;
  }
}

function parsePreferences(value) {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return { ...value };
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function announcementReads(preferences) {
  const reads = parsePreferences(preferences).featureAnnouncements;
  return reads && typeof reads === 'object' && !Array.isArray(reads) ? reads : {};
}

export function preserveFeatureAnnouncementReads(incomingPreferences, persistedPreferences) {
  const next = parsePreferences(incomingPreferences);
  const persistedReads = announcementReads(persistedPreferences);

  // 已读版本只允许由专用幂等接口推进。普通偏好保存不得清空，也不得伪造该服务端事实。
  if (Object.keys(persistedReads).length) {
    next.featureAnnouncements = { ...persistedReads };
  } else {
    delete next.featureAnnouncements;
  }
  delete next.feature_announcements;
  return JSON.stringify(next);
}

export async function markFeatureAnnouncementSeen({
  userId,
  announcementId,
  version,
  opened = false,
  now = Date.now(),
  db = pool,
}) {
  if (!String(userId || '').trim()) {
    throw new FeatureAnnouncementError('FEATURE_ANNOUNCEMENT_USER_REQUIRED', 401);
  }
  const announcement = getFeatureAnnouncement(announcementId);
  if (!announcement) throw new FeatureAnnouncementError('FEATURE_ANNOUNCEMENT_UNKNOWN', 400);
  if (String(version || '') !== announcement.version) {
    throw new FeatureAnnouncementError('FEATURE_ANNOUNCEMENT_VERSION_STALE', 409);
  }

  if (!isFeatureAnnouncementActive(announcement, now)) {
    return {
      announcementId: announcement.id,
      version: announcement.version,
      active: false,
      persisted: false,
    };
  }

  // 关闭入口只更新提示版本。打开时原子写入两项，迟到的关闭请求不会撤销已打开记录。
  const keys = [announcement.id];
  if (opened === true && announcement.openedKey) keys.push(announcement.openedKey);
  const entries = keys.flatMap((key) => [`$.featureAnnouncements."${key}"`, announcement.version]);
  // MySQL 不会为嵌套的 JSON_SET 自动创建父对象，首次已读也要能跨设备保存。
  const [result] = await db.query(
    `UPDATE user
        SET preferences = JSON_SET(
          JSON_INSERT(COALESCE(preferences, JSON_OBJECT()), '$.featureAnnouncements', JSON_OBJECT()),
          ${keys.map(() => '?, ?').join(', ')}
        )
      WHERE id = ? AND del_flag = 0`,
    [...entries, userId],
  );
  if (Number(result?.affectedRows || 0) !== 1) {
    throw new FeatureAnnouncementError('FEATURE_ANNOUNCEMENT_USER_NOT_FOUND', 404);
  }

  return {
    announcementId: announcement.id,
    version: announcement.version,
    active: true,
    persisted: true,
  };
}
