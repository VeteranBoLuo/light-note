/**
 * 同步「年度报告」的帮助中心与 AI 知识库条目。
 *
 * 按标题幂等：已存在则更新正文，不存在才新建，可重复执行。
 * 时间与口径以 packages/shared/annualReport.js 和 util/annualReport/rules.js 为准，调整时同步本文件。
 * 用法：node scripts/seedAnnualReportKnowledge.js（随年度报告上线执行）
 */
import { pathToFileURL } from 'node:url';
import pool from '../db/index.js';
import { upsertKnowledgeBase } from '../util/services/knowledgeBaseService.js';

export const ENTRIES = [
  {
    title: '年度报告：在哪里看、分享与统计口径',
    category: '帮助中心',
    helpSection: '账号与设置',
    status: 'public',
    type: 'markdown',
    content: `# 年度报告

年度报告回顾你这一年在轻笺留下的记录：收藏的书签、写下的笔记、上传的文件、完成的待办和整理过的资料，最后生成一张可以保存或分享的年度海报。

## 什么时候能看

- 2026 年度报告将于 2027 年 1 月 1 日 00:00（UTC+8）向普通账号开放。
- 年度数据按账号时区统计，跨年后定稿。

## 在哪里打开

- 成长中心：「2026 年度报告」按钮（手机端在成长中心页头下方），没看过时带红点。
- 手机「今日」页顶部：没看过时显示一行入口，看过或点「不再显示」后不再出现。
- 报告开放后，入口显示到 2027 年 1 月 31 日。

## 统计口径

- 按你的账号时区划分自然年。
- 已删除的内容和新手示例资料不计入。
- 批量导入不计入：同一类记录在 10 分钟内达到 30 条及以上视为批量导入（例如一次导入浏览器书签），报告会注明「另有 N 条批量导入未计入」。
- 待办按完成时间统计，整理按处理完成的时间统计。
- 成长记录从 2026 年 7 月 8 日开始，等级变化从这一天算起。
- 各章独立展示。至少有 3 篇笔记、5 个书签、7 天有记录、30 条记录时，分别展示笔记、书签、记录节奏、记录时刻。至少 3 个标签各用过 2 次才展示年度关键词。完成过待办或签过到就展示行动与成长。没有有效记录时不生成报告。

## 隐私

- 报告只给本人看，游客没有年度报告；管理员代管账号时也无法查看。
- 海报不含资料标题和正文。分享前可以关闭昵称与头像。年度关键词默认关闭，开启后海报会显示前 3 个标签名。

## 保存与分享

- 点击「保存到云空间」，海报会存入「年度报告」文件夹。同一统计截止日保存过的相同图片会复用，定稿后可另存一份。
- 分享的是当前海报图片。分享到公共聊天室需要确认发送。分享到社区会将图片带入发帖草稿，确认发布后才会公开。也可用系统分享或下载图片。

## 纪念成就

看完最后一页会解锁纪念成就「年度回望 · 2026」。纪念成就不发积分，解锁后才会出现在成就墙上。`,
  },
];

async function main() {
  const [[root]] = await pool.query(
    "SELECT id FROM user WHERE role = 'root' AND del_flag = 0 ORDER BY create_time LIMIT 1",
  );
  if (!root?.id) throw new Error('未找到 root 用户，无法写入知识库');

  for (const entry of ENTRIES) {
    const result = await upsertKnowledgeBase({ userId: root.id, input: entry });
    console.log(`[knowledge] ${result.action} → ${result.title}`);
  }
  console.log(`[knowledge] 完成，共 ${ENTRIES.length} 条`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then(() => pool.end())
    .catch(async (error) => {
      console.error('[knowledge] 写入失败:', error?.message || error);
      await pool.end().catch(() => {});
      process.exitCode = 1;
    });
}
