import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ query: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock('../db/index.js', () => ({ default: { query: mocks.query } }));
vi.mock('../util/services/knowledgeBaseService.js', () => ({
  upsertKnowledgeBase: mocks.create,
  updateKnowledgeBaseById: mocks.update,
}));

import { localHelpEntries, syncLocalHelpKnowledge } from './localTestKnowledge.js';

const entry = {
  key: 'guide',
  title: '新标题',
  content: '新内容',
  category: '帮助中心',
  helpSection: '快速上手',
  status: 'public',
  type: 'markdown',
  matchTitles: ['新标题', '旧标题'],
};
const row = {
  id: 'kept-id',
  title: '旧标题',
  content: '旧内容',
  category: '帮助中心',
  help_section: '快速上手',
  status: 'public',
  type: 'html',
  admin_archived: 0,
};

/** 只认这几条语句；写入结果回到 rows，便于模拟多次启动。 */
function useDatabase(rows) {
  const written = new Map();
  mocks.query.mockImplementation(async (sql, params) => {
    if (sql.startsWith('CREATE TABLE')) return [{}];
    if (sql.includes('FROM local_test_help_articles'))
      return [[...written].map(([entry_key, content_hash]) => ({ entry_key, content_hash }))];
    if (sql.includes('FROM user')) return [[{ id: 'root-id' }]];
    if (sql.includes('FROM knowledge_base')) return [rows.filter((item) => params[0].includes(item.title))];
    if (sql.startsWith('REPLACE INTO local_test_help_articles')) return [written.set(...params)];
    throw new Error(`未预期的查询：${sql}`);
  });
  const save = (target, { helpSection, ...input }) => Object.assign(target, input, { help_section: helpSection });
  mocks.create.mockImplementation(async ({ input }) => rows.push(save({ id: 'new-id', admin_archived: 0 }, input)));
  mocks.update.mockImplementation(async ({ id, patch }) =>
    save(
      rows.find((item) => item.id === id),
      patch,
    ),
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe('本机启动时更新帮助', () => {
  it('旧文章改名后保留 ID，缺的补上，再次启动不重复写', async () => {
    const rows = [{ ...row }];
    useDatabase(rows);
    const entries = [entry, { ...entry, key: 'fresh', title: '新教程', matchTitles: ['新教程'] }];
    expect(await syncLocalHelpKnowledge(entries)).toEqual({ created: 1, updated: 1, archived: 0 });
    expect(rows.map(({ id, title, content }) => [id, title, content])).toEqual([
      ['kept-id', '新标题', '新内容'],
      ['new-id', '新教程', '新内容'],
    ]);
    expect(await syncLocalHelpKnowledge(entries)).toEqual({ created: 0, updated: 0, archived: 0 });
  });

  it('保留本机改过的文章，直到代码里的这一篇有变化', async () => {
    const rows = [{ ...row }];
    useDatabase(rows);
    await syncLocalHelpKnowledge([entry]);
    rows[0].content = '在本机后台改过';
    await syncLocalHelpKnowledge([entry]);
    expect(rows[0].content).toBe('在本机后台改过');
    await syncLocalHelpKnowledge([{ ...entry, content: '下一版内容' }]);
    expect(rows[0].content).toBe('下一版内容');
  });

  it('不恢复本机已归档的文章', async () => {
    useDatabase([{ ...row, admin_archived: 1 }]);
    expect(await syncLocalHelpKnowledge([entry])).toEqual({ created: 0, updated: 0, archived: 1 });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('按本机默认配置生成全部文章，站内链接指向本机，公开文档仍指向正式站', async () => {
    vi.stubEnv('AI_LEVEL_GIFT_MODE', 'on');
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'off');
    const entries = await localHelpEntries('http://localhost:15173');
    for (const values of [entries.map((item) => item.key), entries.flatMap((item) => item.matchTitles)])
      expect(new Set(values).size).toBe(values.length);
    const text = entries.map((item) => item.content).join('\n');
    expect(text).toContain('http://localhost:15173/toolbox');
    expect(text).toContain('https://boluo66.top/helpCenter');
    expect(text).not.toMatch(/https:\/\/boluo66\.top\/(?!helpCenter)/);
    expect(entries.map((item) => item.title)).toEqual(
      expect.arrayContaining(['积分排行榜怎样计分和发奖', '数据与备份：一键备份包含什么、保留多久']),
    );
  });
});
