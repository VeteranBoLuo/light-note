import icon from '@/config/icon';
import { normalizeTagIconValue } from '@/utils/tagIcon';
import { applyTagIconColor } from './tagIconColor';

const palette = {
  indigo: { color: '#6254E9', night: 'var(--workspace-purple-text)' },
  sky: { color: '#008BE0', night: 'var(--info-color)' },
  green: { color: '#009D80', night: 'var(--workspace-note-text)' },
  orange: { color: '#ED870E', night: 'var(--workspace-file-text)' },
  pink: { color: '#E73989', night: 'var(--workspace-tag-text)' },
};
// 本地按标签名优先展示匹配项。打开面板不请求模型，保存后仍使用通用的标签图片格式。
const symbols = [
  {
    key: 'globe',
    svg: icon.cloudSpace.preview.globe,
    tone: palette.indigo,
    match: /网络|网站|网址|网页|互联网|web|url/i,
  },
  { key: 'search', svg: icon.navigation.phone_search, tone: palette.sky, match: /搜索|检索|搜索引擎|search/i },
  { key: 'research', svg: icon.toolbox.research, tone: palette.green, match: /研究|论文|科研|research/i },
  { key: 'spark', svg: icon.organize.spark, tone: palette.orange, match: /创意|灵感|设计|idea|design/i },
  { key: 'star', svg: icon.todoWorkspace.star, tone: palette.pink, match: /收藏|星标|最爱|favou?rite/i },
  { key: 'bookmark', svg: icon.resource.bookmark, tone: palette.indigo, match: /书签|稍后读|bookmark/i },
  { key: 'study', svg: icon.toolbox.study, tone: palette.sky, match: /学习|课程|阅读|读书|study|read|class/i },
  { key: 'folder', svg: icon.common.folderOutline, tone: palette.orange, match: /资料|文件|档案|file|folder/i },
  { key: 'tag', svg: icon.resource.tag, tone: palette.pink, match: /标签|分类|tag/i },
  { key: 'home', svg: icon.toolbox.home, tone: palette.green, match: /家庭|生活|居家|life|home/i },
  { key: 'pen', svg: icon.drawingNote.pen, tone: palette.indigo, match: /写作|笔记|文章|文案|writ|note/i },
  {
    key: 'calendar',
    svg: icon.todoWorkspace.calendar,
    tone: palette.sky,
    match: /计划|工作|日程|任务|待办|plan|work|task|todo/i,
  },
  { key: 'quick', svg: icon.todoWorkspace.quick, tone: palette.orange, match: /快捷|快速|quick/i },
  { key: 'image', svg: icon.toolbox.image, tone: palette.pink, match: /图片|照片|摄影|相册|photo|image/i },
  { key: 'link', svg: icon.noteDetail.toolbar.link, tone: palette.indigo, match: /链接|外链|link/i },
  { key: 'focus', svg: icon.todoWorkspace.focus, tone: palette.green, match: /专注|目标|focus|goal/i },
  { key: 'desktop', svg: icon.pwa.desktop, tone: palette.sky, match: /开发|电脑|编程|程序|软件|dev|code|computer/i },
  { key: 'clock', svg: icon.todoWorkspace.clock, tone: palette.orange, match: /时间|计时|提醒|time|clock/i },
].map((item) => ({ ...item, url: normalizeTagIconValue(applyTagIconColor(item.svg, item.tone.color)) }));

export function recommendTagIcons(name: string) {
  const first = symbols.find((item) => item.match.test(name));
  return first ? [first, ...symbols.filter((item) => item !== first)] : symbols;
}
