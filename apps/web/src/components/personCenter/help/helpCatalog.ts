import icon from '@/config/icon';

export type HelpArticle = {
  id: string | number;
  title: string;
  content: string;
  helpSection?: string | null;
};

export type HelpSectionGroup = {
  id: string;
  name: string;
  items: HelpArticle[];
};

export function normalizeHelpSection(value: unknown, fallback: string): string {
  return (
    String(value || '')
      .trim()
      .replace(/\s+/gu, ' ') || fallback
  );
}

/**
 * 服务端顺序就是知识库维护顺序；Map 首次出现顺序同时成为栏目顺序。
 * 新栏目随第一篇文章出现，最后一篇文章下线后栏目自然消失。
 */
export function groupHelpArticles(articles: HelpArticle[], fallback: string): HelpSectionGroup[] {
  const groups = new Map<string, HelpArticle[]>();
  for (const article of articles) {
    const section = normalizeHelpSection(article.helpSection, fallback);
    const items = groups.get(section);
    if (items) items.push(article);
    else groups.set(section, [article]);
  }
  return [...groups.entries()].map(([name, items]) => ({ id: name, name, items }));
}

/** AI 能力指南是前端内容，没有服务端排序，固定排在第一个正式栏目之后。 */
export function arrangeHelpGroups(published: HelpArticle[], guides: HelpArticle[], fallback: string) {
  const [first, ...rest] = groupHelpArticles(published, fallback);
  return groupHelpArticles([...(first?.items || []), ...guides, ...rest.flatMap((group) => group.items)], fallback);
}

/** 搜索框下的常见问题，人工挑选。帮助内容只有中文，改这里前先确认每个词都能搜到对应文章。 */
export const HELP_QUICK_QUESTIONS = ['导入书签', '导出笔记', '安装到手机', '批量打标签'];

export type HelpTopicLook = { icon: string; tone?: 'purple' | 'green' | 'orange' | 'blue' };

const GUIDE_LOOK: HelpTopicLook = { icon: icon.organize.spark, tone: 'purple' };
// 只影响图标和颜色。栏目由服务端决定，没登记的新栏目使用通用文档图标，不影响展示和打开。
const TOPIC_LOOKS: Record<string, HelpTopicLook> = {
  快速上手: { icon: icon.growth.ai, tone: 'purple' },
  收集与整理: { icon: icon.resource.bookmark, tone: 'purple' },
  笔记与编辑: { icon: icon.resource.note, tone: 'green' },
  云空间: { icon: icon.resource.cloud, tone: 'orange' },
  待办与提醒: { icon: icon.growth.action, tone: 'blue' },
  'AI 与权益': { icon: icon.growth.reward },
  账号与设置: { icon: icon.userCenter.menu.settings },
  社区与支持: { icon: icon.userCenter.menu.feedback },
  其他帮助: { icon: icon.userCenter.menu.help },
};

export function helpTopicLook(group: HelpSectionGroup): HelpTopicLook {
  if (String(group.items[0]?.id).startsWith('ai-guide-')) return GUIDE_LOOK;
  return TOPIC_LOOKS[group.name] || { icon: icon.help_document };
}
