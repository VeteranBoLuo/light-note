import { describe, expect, it } from 'vitest';
import icon from '@/config/icon';
import {
  arrangeHelpGroups,
  groupHelpArticles,
  helpTopicLook,
  normalizeHelpSection,
  type HelpArticle,
} from './helpCatalog';

const article = (id: string, helpSection?: string | null): HelpArticle => ({
  id,
  title: `文章 ${id}`,
  content: '',
  helpSection,
});

describe('帮助中心栏目数据源', () => {
  it('按服务端 helpSection 分组，并保持文章首次出现的栏目顺序', () => {
    expect(
      groupHelpArticles([article('1', '笔记与编辑'), article('2', '云空间'), article('3', '笔记与编辑')], '其他帮助'),
    ).toEqual([
      { id: '笔记与编辑', name: '笔记与编辑', items: [article('1', '笔记与编辑'), article('3', '笔记与编辑')] },
      { id: '云空间', name: '云空间', items: [article('2', '云空间')] },
    ]);
  });

  it('新增栏目随文章出现、最后一篇删除后自然消失', () => {
    const before = groupHelpArticles([article('1', '笔记与编辑')], '其他帮助');
    const afterAdd = groupHelpArticles([...before[0].items, article('2', '新栏目')], '其他帮助');
    const afterDelete = groupHelpArticles(
      afterAdd.flatMap((group) => group.items).filter((item) => item.id !== '2'),
      '其他帮助',
    );

    expect(afterAdd.map((group) => group.name)).toEqual(['笔记与编辑', '新栏目']);
    expect(afterDelete.map((group) => group.name)).toEqual(['笔记与编辑']);
  });

  it('兼容迁移前或未填写栏目的文章，并规范首尾与连续空白', () => {
    expect(normalizeHelpSection('  AI   与权益  ', '其他帮助')).toBe('AI 与权益');
    expect(groupHelpArticles([article('1'), article('2', '   ')], '其他帮助')[0]).toEqual({
      id: '其他帮助',
      name: '其他帮助',
      items: [article('1'), article('2', '   ')],
    });
  });

  it('AI 指南排在第一个正式栏目之后，缺少任一方时其余顺序不变', () => {
    const published = [article('1', '快速上手'), article('2', '云空间'), article('3', '快速上手')];
    const guides = [article('ai-guide-a', 'AI 能力指南')];
    const names = (groups: ReturnType<typeof arrangeHelpGroups>) => groups.map((group) => group.name);

    expect(names(arrangeHelpGroups(published, guides, '其他帮助'))).toEqual(['快速上手', 'AI 能力指南', '云空间']);
    expect(names(arrangeHelpGroups(published, [], '其他帮助'))).toEqual(['快速上手', '云空间']);
    expect(names(arrangeHelpGroups([], guides, '其他帮助'))).toEqual(['AI 能力指南']);
    expect(arrangeHelpGroups([], [], '其他帮助')).toEqual([]);
  });

  it('登记过的栏目和指南有专属图标，新栏目退回通用文档图标', () => {
    const look = (name: string, id = '1') => helpTopicLook({ id: name, name, items: [article(id, name)] });
    const known = ['快速上手', '收集与整理', '笔记与编辑', '云空间', '待办与提醒', 'AI 与权益', '账号与设置'];
    const looks = [
      ...known.map((name) => look(name)),
      look('社区与支持'),
      look('其他帮助'),
      look('指南', 'ai-guide-a'),
    ];

    for (const { icon: src } of looks) {
      expect(src).toBeTruthy();
      expect(src).not.toBe(icon.nullImg);
    }
    expect(new Set(looks.map((item) => item.icon)).size).toBe(looks.length);
    expect(look('新栏目')).toEqual({ icon: icon.help_document });
  });
});
