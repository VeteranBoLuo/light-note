/**
 * 本机启动时把帮助文章更新成当前代码的内容，只写本机测试库。
 * 线上不走这里，仍按发布规范用 syncUserHelpKnowledge.mjs 预览，取得授权后再写。
 */
import pool from '../db/index.js';
import { readHelpKnowledgeFacts } from '../util/helpKnowledgeFacts.js';
import { buildHelpKnowledgeRefreshEntries } from '../util/helpKnowledgeRefreshContent.js';
import { knowledgeMaintenanceHash, knowledgeMatches, knowledgePatch } from '../util/knowledgeMaintenancePlan.js';
import { updateKnowledgeBaseById, upsertKnowledgeBase } from '../util/services/knowledgeBaseService.js';
import { ENTRIES as annualReport } from './seedAnnualReportKnowledge.js';
import { ENTRIES as dataBackup } from './seedDataBackupKnowledge.js';
import { ENTRIES as knowledgeManor } from './seedKnowledgeManorKnowledge.js';
import { ENTRIES as pointsLeaderboard } from './seedPointsLeaderboardKnowledge.js';

// 正文里的站内链接写的是正式网址，在本机点开会进到线上旧版，因此换成本机地址。
// 公开文档页和线上图片本机没有，继续指向正式站。
const SITE_LINK = /https:\/\/boluo66\.top(?=\/(?!helpCenter|uploads))/g;

export async function localHelpEntries(siteUrl) {
  const separate = [annualReport, dataBackup, knowledgeManor, pointsLeaderboard].flat();
  return [
    ...buildHelpKnowledgeRefreshEntries(await readHelpKnowledgeFacts()),
    ...separate.map((entry) => ({ ...entry, key: entry.title, matchTitles: [entry.title] })),
  ].map((entry) => ({ ...entry, content: entry.content.replace(SITE_LINK, siteUrl) }));
}

/** 记下每篇写入时的内容哈希，代码没变就不再写，本机后台里改过的文章不会在重启后被盖掉。 */
export async function syncLocalHelpKnowledge(entries) {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS local_test_help_articles (entry_key VARCHAR(191) NOT NULL PRIMARY KEY, content_hash CHAR(64) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
  );
  const [written] = await pool.query('SELECT entry_key, content_hash FROM local_test_help_articles');
  const writtenHash = new Map(written.map((row) => [row.entry_key, row.content_hash]));
  const [[root]] = await pool.query(
    "SELECT id FROM user WHERE role = 'root' AND del_flag = 0 ORDER BY create_time LIMIT 1",
  );
  const result = { created: 0, updated: 0, archived: 0 };
  for (const entry of entries) {
    const input = knowledgePatch(entry);
    const hash = knowledgeMaintenanceHash(input);
    if (writtenHash.get(entry.key) === hash) continue;
    const [rows] = await pool.query('SELECT * FROM knowledge_base WHERE title IN (?)', [entry.matchTitles]);
    const active = rows.filter((row) => !Number(row.admin_archived));
    // 换过标题的文章按旧标题认，保留原来的 ID 和链接。
    const current = active.find((row) => row.title === entry.title) || active[0];
    if (!current && rows.length) {
      result.archived += 1;
      continue;
    }
    if (!current) {
      await upsertKnowledgeBase({ userId: root.id, input, createOnly: true });
      result.created += 1;
    } else if (!knowledgeMatches(current, input)) {
      await updateKnowledgeBaseById({ userId: root.id, id: current.id, patch: input });
      result.updated += 1;
    }
    await pool.query('REPLACE INTO local_test_help_articles (entry_key, content_hash) VALUES (?, ?)', [
      entry.key,
      hash,
    ]);
  }
  return result;
}
