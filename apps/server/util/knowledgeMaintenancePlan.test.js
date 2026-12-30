import { describe, expect, it } from 'vitest';
import {
  assertKnowledgePlanCurrent,
  buildKnowledgeMaintenancePlan,
  knowledgeMatches,
  knowledgeSnapshotHash,
} from './knowledgeMaintenancePlan.js';
import { SHARE_ALLOWED_DAYS, SHARE_DEFAULT_DAYS } from './sharePolicy.js';
import { buildHelpKnowledgeRefreshEntries } from './helpKnowledgeRefreshContent.js';
import { FREE_OCR_POLICY } from './toolbox/freeOcr.js';

const row = {
  id: 'existing-id',
  title: '旧标题',
  content: '旧内容',
  category: '帮助中心',
  help_section: '快速上手',
  status: 'public',
  type: 'markdown',
  sort: 3,
  admin_archived: 0,
};
const entry = {
  key: 'guide',
  title: '新标题',
  content: '新内容',
  category: '帮助中心',
  helpSection: '快速上手',
  status: 'public',
  type: 'markdown',
  required: true,
  matchTitles: ['旧标题', '新标题'],
};
const resultRow = (item, id = row.id) => ({ ...row, id, ...item.input, help_section: item.input.helpSection });

describe('knowledge maintenance review boundary', () => {
  it('renames and updates an existing article without changing its link or unrelated archived articles', () => {
    const archived = { ...row, id: 'archived', title: '旧助手', status: 'internal', admin_archived: 1 };
    const plan = buildKnowledgeMaintenancePlan([row, archived], [entry]);
    expect(plan.items[0]).toMatchObject({
      action: 'update',
      before: { id: row.id },
      expectedSnapshot: knowledgeSnapshotHash(row),
    });
    expect(plan.untouched).toEqual([{ id: archived.id, hash: knowledgeSnapshotHash(archived), archived: 1 }]);
    expect(knowledgeMatches(resultRow(plan.items[0]), entry)).toBe(true);
  });
  it('rerunning the same content is unchanged, including a renamed article', () => {
    const plan = buildKnowledgeMaintenancePlan([row], [entry]);
    const current = resultRow(plan.items[0]);
    expect(buildKnowledgeMaintenancePlan([current], [entry]).items[0].action).toBe('unchanged');
    expect(() => assertKnowledgePlanCurrent(plan, [current])).not.toThrow();
  });
  it('never recreates archived matches, publishes an internal match, or guesses among duplicate titles', () => {
    expect(() =>
      buildKnowledgeMaintenancePlan([{ ...row, admin_archived: 1 }], [{ ...entry, required: false }]),
    ).toThrow('KNOWLEDGE_TARGET_ARCHIVED');
    expect(() => buildKnowledgeMaintenancePlan([{ ...row, status: 'internal' }], [entry])).toThrow(
      'KNOWLEDGE_VISIBILITY_CHANGED',
    );
    expect(() => buildKnowledgeMaintenancePlan([row, { ...row, id: 'another' }], [entry])).toThrow(
      'KNOWLEDGE_TARGET_AMBIGUOUS',
    );
    expect(() => buildKnowledgeMaintenancePlan([], [entry])).toThrow('KNOWLEDGE_TARGET_MISSING');
  });
  it('detects changed or missing rows and new title collisions before applying any item', () => {
    const fresh = { ...entry, key: 'fresh', title: '新教程', matchTitles: ['新教程'], required: false };
    const plan = buildKnowledgeMaintenancePlan([row], [entry, fresh]);
    for (const changed of [[{ ...row, content: '另一次编辑' }], [], [row, { ...row, id: 'new', title: fresh.title }]])
      expect(() => assertKnowledgePlanCurrent(plan, changed)).toThrow('KNOWLEDGE_CHANGED');
    expect(() => assertKnowledgePlanCurrent(plan, [row, resultRow(plan.items[1], 'new')])).not.toThrow();
  });
  it('does not allow manifest aliases to overwrite the same row twice', () => {
    expect(() => buildKnowledgeMaintenancePlan([row], [entry, { ...entry, key: 'alias', title: '另一标题' }])).toThrow(
      'KNOWLEDGE_TARGET_REPEATED',
    );
  });
});

describe('product help content manifest', () => {
  const facts = {
    ranks: Array.from({ length: 15 }, (_, index) => ({
      level: index + 1,
      aiTokenDaily: 100000 + index * 10000,
      spaceMb: 1024 + index * 256,
      trashDays: index < 4 ? 30 : 60,
    })),
    guestQuota: 50000,
    makeupWindowDays: 30,
    galaxyFrame: { cost: 9000, minLevel: 4 },
  };
  it('creates the new sharing, import and membership guides once while preserving existing links', () => {
    const keys = ['note-share', 'notes-import', 'lifetime-membership'];
    const guides = buildHelpKnowledgeRefreshEntries(facts).filter(({ key }) => keys.includes(key));
    expect(guides).toHaveLength(keys.length);
    const initial = buildKnowledgeMaintenancePlan([], guides);
    expect(initial.items.map(({ action }) => action)).toEqual(['create', 'create', 'create']);
    const rows = initial.items.map((item, i) => resultRow(item, `guide-${i}`));
    const rerun = buildKnowledgeMaintenancePlan(rows, guides);
    rerun.items.forEach((item, i) => expect(item).toMatchObject({ action: 'unchanged', before: { id: rows[i].id } }));
  });
  it('has unique targets, visible help sections, and renderable content with no missing runtime values', () => {
    const entries = buildHelpKnowledgeRefreshEntries(facts);
    expect(new Set(entries.map((item) => item.key)).size).toBe(entries.length);
    expect(new Set(entries.flatMap((item) => item.matchTitles)).size).toBe(
      entries.flatMap((item) => item.matchTitles).length,
    );
    for (const item of entries) {
      expect(item.content.length).toBeGreaterThan(50);
      expect(item.content).not.toMatch(/undefined|NaN/);
      if (item.category === '帮助中心') expect(item.helpSection).toBeTruthy();
      if (item.status === 'internal') expect(item.category).not.toBe('帮助中心');
    }
  });
  it('笔记分享文章写的有效期与实际可选项一致', () => {
    const { content } = buildHelpKnowledgeRefreshEntries(facts).find((item) => item.key === 'note-share');
    expect([...content.matchAll(/(\d+) 天/gu)].map((match) => Number(match[1]))).toEqual([
      ...SHARE_ALLOWED_DAYS,
      SHARE_DEFAULT_DAYS,
    ]);
  });
  it('预览新版选字指南时沿用原 PDF 文章，两个标题同时存在时禁止覆盖', () => {
    const target = buildHelpKnowledgeRefreshEntries(facts).find((item) => item.key === 'pdf-excerpt');
    const prior = { ...row, title: 'PDF 怎么选字、复制和摘录到笔记' };
    const plan = buildKnowledgeMaintenancePlan([prior], [target]);
    expect(plan.items[0]).toMatchObject({ action: 'update', before: { id: prior.id } });
    expect(() => buildKnowledgeMaintenancePlan([prior, { ...row, id: 'second', title: target.title }], [target]))
      .toThrow('KNOWLEDGE_TARGET_AMBIGUOUS');
  });
  it('工坊文章沿用原来的条目，写的识别上限与实际规则一致', () => {
    const target = buildHelpKnowledgeRefreshEntries(facts).find((item) => item.key === 'workshop');
    const prior = { ...row, title: '如何使用知识工坊，以及积分和 AI 额度怎样计算' };
    expect(buildKnowledgeMaintenancePlan([prior], [target]).items[0]).toMatchObject({
      action: 'update',
      before: { id: prior.id },
    });
    const { maxFiles, maxPages, maxBytes, dailyPages } = FREE_OCR_POLICY;
    expect(target.content).toContain(`扫描件转文字：最多 ${maxFiles} 个文件`);
    expect(target.content).toContain(`每次合计 ${maxPages} 页、${maxBytes / 1024 / 1024} MB，每天 ${dailyPages} 页`);
  });
  it('fails closed when runtime entitlements or product catalog facts are unavailable', () => {
    expect(() => buildHelpKnowledgeRefreshEntries({ ...facts, galaxyFrame: null })).toThrow('HELP_FACTS_INVALID');
    expect(() => buildHelpKnowledgeRefreshEntries({ ...facts, ranks: facts.ranks.slice(1) })).toThrow(
      'HELP_FACTS_INVALID',
    );
  });
});
