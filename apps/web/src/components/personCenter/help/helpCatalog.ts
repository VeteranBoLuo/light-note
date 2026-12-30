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
export const HELP_QUICK_QUESTIONS = ['导入书签', '导出笔记', '安装到手机', '批量修改标签'];

// 只在已发布的栏目内挑选首页入口。不同环境的文章 ID 不同，用完整标题精确匹配，改名后回退到原目录。
const HOME_PICKS = new Map([
  [
    '收集与整理',
    new Map([
      ['书签首页使用指南', '书签首页使用指南'],
      ['如何把浏览器书签导入轻笺，并做好备份？', '导入浏览器书签'],
      ['快捷收藏(浏览器一键存)', '快捷收藏网页'],
      ['链接体检：怎么批量检查失效书签，避免误删', '检查失效书签'],
    ]),
  ],
  [
    '笔记与编辑',
    new Map([
      ['笔记库怎么用：新建、编辑、标签、置顶、版本和导出', '新建与编辑笔记'],
      ['怎么把笔记分享给别人：只读链接、有效期和访问码', '分享笔记与访问权限'],
      ['笔记导出', '导出笔记'],
      ['笔记库入门：新建、自动保存、手动保存和版本恢复', '保存与恢复笔记版本'],
    ]),
  ],
  [
    '云空间',
    new Map([
      ['云空间', '云空间使用指南'],
      ['上传方式与限制', '上传方式与限制'],
      ['文件分享与下载', '文件分享与下载'],
      ['文件预览支持范围', '文件预览支持范围'],
    ]),
  ],
  [
    '待办与提醒',
    new Map([
      ['待办工作区：清单、标签与子事项', '待办使用指南'],
      ['待办分组、重复任务、提醒与撤销', '重复任务与提醒'],
      ['待办怎么关联参考资料：输入 @ 或点「@ 添加资源」', '为待办关联参考资料'],
      ['如何把轻笺待办加入系统日历', '添加到系统日历'],
    ]),
  ],
]);

const HOME_LABELS = new Map([
  ['轻笺官网、应用入口与移动端资料导航', '官网与应用入口'],
  ['今日简报何时更新，如何控制自动生成', '今日简报与自动生成'],
  ['如何把轻笺安装到桌面或主屏幕', '安装到桌面或主屏幕'],
  ['如何下载安装轻笺 Android（安卓）App 安装包', '下载与安装 Android App'],
  ['移动端和电脑端入口差异：快速添加、帮助和头像框', '移动端与电脑端入口差异'],
  ['笔记如何 @ 提及书签、笔记和文件，以及查看反向引用', '@ 提及与反向引用'],
  ['轻笺官网与常用页面地址：工作台、帮助中心、共建轻笺', '官网与常用页面地址'],
]);

export function homeArticles(group: HelpSectionGroup, count: number) {
  const chosen = new Map<HelpArticle, string>();
  for (const [title, label] of HOME_PICKS.get(group.name) || []) {
    const match = group.items.find((article) => article.title === title);
    if (match) chosen.set(match, label);
  }
  for (const article of group.items) {
    if (chosen.size >= count) break;
    if (!chosen.has(article)) chosen.set(article, HOME_LABELS.get(article.title) || article.title);
  }
  return Array.from(chosen, ([article, label]) => ({ article, label })).slice(0, count);
}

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
