import { featureShortcuts, featureShortcutItemsZh } from '@lightnote/shared/feature-navigation';
import pool from '../../db/index.js';
import { resolveOwnedResourceRefSummaries } from '../services/noteReferenceService.js';
import { cloudUrl, folderUrl, lightNoteUrl, noteUrl, unavailable } from './resources.js';

const platforms = ['desktop', 'mobile'];
const nextSteps = {
  theme: '在「主题」中选择深色、浅色或跟随系统。',
  trash: '在回收站查看已删除的资料，选择目标可恢复。',
  'bookmark-import': '在书签管理中打开「导入导出」，选择书签文件。',
  'note-import': '在笔记库打开「导入」，选择要导入的文件。',
};
const pages = featureShortcuts.map((entry) => {
  const label = featureShortcutItemsZh[entry.key];
  return { ...entry, ...label, nextStep: nextSteps[entry.id] || label.hint || label.description };
});

function page(id, title, path, aliases, nextStep, query, requiresLogin = true) {
  return { id, title, location: title, route: { path, query }, aliases, platforms, requiresLogin, nextStep };
}
function setting(id, title, section, aliases, nextStep, focus, requiresLogin = false) {
  return { ...page(id, title, '/settings', aliases, nextStep, { section, ...(focus && { focus }) }, requiresLogin),
    location: '设置 › ' + title };
}
pages.push(
  setting('language', '语言', 'appearance', ['切换语言', '语言设置'], '在外观的「语言」中选择显示语言。'),
  setting('notifications', '通知设置', 'notification', ['提醒设置', '通知偏好'], '在通知设置中调整提醒偏好。'),
  setting('account', '账号与安全', 'account', ['账户安全', '账号安全'], '在账号与安全中选择对应设置。', undefined, true),
  setting('privacy', '隐私', 'privacy', ['隐私设置', '隐私规则'], '查看隐私说明。'),
  setting('daily-brief', '每日简报', 'general', ['每日简报设置'], '在通用设置中调整每日简报偏好。', 'daily-brief', true),
  setting('todo-subitems', '待办子项', 'general', ['子待办设置', '待办子项设置'], '在通用设置中调整待办子项偏好。', 'todo-subitems'),
  page('workbench', '工作台', '/workbenches', ['首页工作台'], '在工作台查看常用入口。'),
  page('search', '资源搜索', '/search', ['搜索', '资源中心'], '输入关键词或选择资源类型。'),
  page('bookmarks', '书签管理', '/manage/bookmarkMg', ['书签', '我的书签'], '在列表中选择书签。'),
  page('notes', '笔记库', '/noteLibrary', ['笔记', '我的笔记'], '在页面树中选择笔记。'),
  page('files', '云空间', '/cloudSpace', ['云文件', '文件管理'], '选择文件或进入文件夹。'),
  page('tags', '标签空间', '/manage/tagMg', ['标签', '标签管理'], '选择要查看的标签。'),
  page('todos', '待办', '/inbox', ['待办列表', '我的待办'], '在待办列表中选择任务。', { tab: 'todo' }),
  page('help', '帮助', '/help', ['帮助中心', '使用指南'], '选择要了解的主题。', undefined, false),
);

const normalize = (s) => s.normalize('NFKC').toLowerCase().replace(/[\s？?。]/gu, '');
function result(items) {
  return { status: items.length === 0 ? 'not_found' : items.length === 1 ? 'found' : 'multiple', items };
}
export function findWebsitePages({ query, platform }) {
  const term = normalize(query).replace(/^(?:请)?(?:帮我)?(?:打开|切换到|改成|切换|修改|查看)?/u, '')
    .replace(/(?:在哪里|在哪儿|在哪|的页面|的地址)$/u, '');
  if (!term) return result([]);
  const matches = [];
  for (const entry of pages) {
    if (platform && !entry.platforms.includes(platform)) continue;
    const primary = [entry.id, entry.title].map(normalize);
    const terms = [...primary, ...entry.aliases.map(normalize)];
    const rank = primary.includes(term) ? 3 : terms.includes(term) ? 2 :
      term.length >= 2 && terms.some((t) => t.includes(term)) ? 1 : 0;
    if (rank) matches.push({ entry, rank });
  }
  if (!matches.length) return result([]);
  const bestRank = Math.max(...matches.map(({ rank }) => rank));
  const best = matches.filter(({ rank }) => rank === bestRank).slice(0, 3);
  return result(best.map(({ entry }) => {
    const { id, title, route, location, platforms, requiresLogin, nextStep } = entry;
    const mobileCapture = platform === 'mobile' && id === 'browser-capture';
    return { id, title, location: mobileCapture ? entry.mobileLocation : location, platforms, requiresLogin,
      url: mobileCapture ? lightNoteUrl('/browser-extension') : lightNoteUrl(route.path, route.query), nextStep };
  }));
}

export async function getWebsiteLink(input, { userId }) {
  if (input.query !== undefined) return findWebsitePages(input);
  const { resourceType, id } = input;
  let title;
  if (resourceType === 'folder') {
    const [[folder]] = await pool.query('SELECT name FROM folders WHERE id=? AND create_by=? AND del_flag=0', [id, userId]);
    if (!folder) throw unavailable();
    title = folder.name;
  } else {
    const [item] = await resolveOwnedResourceRefSummaries(pool, { userId, refs: [{ type: resourceType, id }] });
    if (!item.available) throw unavailable();
    title = item.title;
  }
  const note = resourceType === 'note';
  const folder = resourceType === 'folder';
  return result([{ id, title: title || (note ? '未命名笔记' : '未命名'), location: note ? '笔记库' : '云空间',
    url: note ? noteUrl(id) : folder ? folderUrl(id) : cloudUrl(id),
    nextStep: folder ? '打开此文件夹查看内容和目录操作。' : '打开资料后，可在菜单中选择分享。',
    platforms, requiresLogin: true }]);
}
