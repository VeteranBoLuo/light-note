import { describe, expect, it } from 'vitest';
import type { SearchResultItem } from '@/api/search.ts';
import { createI18n } from 'vue-i18n';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import { buildVisibleGroups, inspectorTime, mapDisplayItems } from './searchUtils.ts';

describe('resource center search grouping', () => {
  it('文件大小区分未知和空文件，后缀不会暴露 MIME 或截取长标题', () => {
    const { t } = createI18n({ legacy: false, locale: 'zh', messages: { zh } }).global;
    const rows = mapDisplayItems([
      { id: 'a', type: 'file', title: '清单.xls', description: '', raw: { file_type: 'application/vnd.ms-excel', file_size: '356' } },
      { id: 'b', type: 'file', title: 'Draft', description: '', raw: { fileType: 'text/plain', fileSize: 0 } },
      { id: 'c', type: 'file', title: 'report.' + 'a'.repeat(200), description: '', raw: { fileSize: null } },
      { id: 'd', type: 'file', title: 'Report', description: '', raw: { ext: '.pdf', fileSize: 1024 ** 2 } },
      { id: 'e', type: 'file', title: '试读.txt', description: '', raw: { fileType: 'text/plain', fileSize: '50' } },
      { id: 'f', type: 'file', title: 'img', description: '', raw: { file_type: 'image/png', file_size: 1024 } },
    ], '', t);
    expect(rows.map((item) => item.fileMeta)).toEqual([
      'XLS · 356 B', '文本 · 0 B', '其他 · 大小未知', 'PDF · 1.0 MB', 'TXT · 50 B', '图片 · 1 KB',
    ]);
    const english = createI18n({ legacy: false, locale: 'en', messages: { en } });
    expect(mapDisplayItems([{ ...rows[4], raw: {} }], '', english.global.t)[0].fileMeta).toBe('TXT · Size unknown');
  });

  it('详情区分收藏、上传、创建和更新时间，不改变排序用时间，也不用摘要补日期', () => {
    const created = '2026-11-01 10:00:00';
    const updated = '2026-12-01 10:00:00';
    const base = { id: 'item', title: '资料', description: '', extra: '摘要' };
    const items = mapDisplayItems([
      { ...base, type: 'bookmark', raw: { create_time: created, update_time: updated } },
      { ...base, type: 'file', raw: { createTime: created, updateTime: updated } },
      { ...base, type: 'file', raw: { uploadTime: created } },
      { ...base, type: 'note', raw: { createTime: created } },
      { ...base, type: 'note', raw: { create_time: created, update_time: updated } },
      { ...base, type: 'todo', raw: { update_time: updated } },
      { ...base, type: 'tag' },
    ], '');
    expect(items.map(inspectorTime)).toEqual([
      { key: 'resourceCenter.bookmarkedAt', value: created },
      { key: 'resourceCenter.uploadedAt', value: created },
      { key: 'resourceCenter.uploadedAt', value: created },
      { key: 'resourceCenter.createdAt', value: created },
      { key: 'resourceCenter.updatedAt', value: updated },
      { key: 'resourceCenter.updatedAt', value: updated },
      { key: 'resourceCenter.createdAt', value: undefined },
    ]);
    expect(items.slice(0, 2).map((item) => item.updatedAtMs)).toEqual([Date.parse(updated), Date.parse(updated)]);
  });

  it('keeps resource type groups when keyword relevance sorting is active', () => {
    const items: SearchResultItem[] = [
      { id: 'bookmark-1', type: 'bookmark', title: '飞机书签', description: '', raw: {} },
      { id: 'note-1', type: 'note', title: '飞机笔记', description: '', raw: {} },
      { id: 'file-1', type: 'file', title: '飞机资料', description: '', raw: {} },
    ];

    const groups = buildVisibleGroups(mapDisplayItems(items, '飞机'), ['bookmark', 'note', 'file', 'tag']);

    expect(groups.map((group) => group.type)).toEqual(['bookmark', 'note', 'file']);
    expect(groups.map((group) => group.items.map((item) => item.id))).toEqual([['bookmark-1'], ['note-1'], ['file-1']]);
  });
});

describe('待办展示字段', () => {
  it('读取待办更新时间与标签，不把状态摘要当作时间', () => {
    const [todo] = mapDisplayItems(
      [
        {
          id: 't',
          type: 'todo',
          title: '任务',
          description: '',
          extra: '未完成 · 无截止时间',
          tags: [{ id: 'tag', name: '工作' }],
          raw: { update_time: '2026-09-10 12:00:00' },
        },
      ],
      '',
    );
    expect(todo.updatedAtText).toBe('2026-09-10 12:00:00');
    expect(todo.tagNames).toEqual(['工作']);
    expect(todo.updatedAtMs).toBeGreaterThan(0);
    const [missing] = mapDisplayItems([{ id: 't', type: 'todo', title: '', description: '', extra: '2026-09-10' }], '');
    expect(missing.updatedAtMs).toBe(0);
  });
});
