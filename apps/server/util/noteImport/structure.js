import { load } from 'cheerio';
import { MAX_NOTE_TREE_DEPTH } from '../noteTreeConstants.js';

const NOTE_LINK = 'https://note-import.invalid/note/';
const NOTE_LINK_PATTERN = /https:\/\/note-import\.invalid\/note\/([0-9a-f-]{36})/g;

/** 只有下面真的有笔记被选中时，文件夹才变成上级页面，不留空壳。 */
export function selectedFolderIds(rows, selectedIds) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const folders = new Set();
  for (const id of selectedIds)
    for (let row = byId.get(byId.get(id)?.parent_item_id); row; row = byId.get(row.parent_item_id)) {
      if (row.type !== 'folder') continue;
      if (folders.has(row.id)) break;
      folders.add(row.id);
    }
  return [...folders];
}

/** 这次一起导入的上级，由近到远；没选中的跳过，接着往上找。 */
function* selectedAncestors(byId, row) {
  for (let parent = byId.get(row.parent_item_id); parent; parent = byId.get(parent.parent_item_id))
    if (Number(parent.selected)) yield parent;
}

/** 已经导好的上级（由近到远），以及和它放在同一处、用来保持先后顺序的同批笔记。 */
export function planPlacement({ rows, item, keepFolders }) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const container = (row) => (keepFolders ? selectedAncestors(byId, row).next().value?.id || null : null);
  const own = container(item);
  return {
    ancestors: keepFolders
      ? [...selectedAncestors(byId, item)].filter((row) => row.status === 'completed').map((row) => row.note_id)
      : [],
    siblings: rows.filter((row) => Number(row.selected) && container(row) === own).map((row) => row.id),
  };
}

/** 选最近一个还在的上级；`trailOf` 返回从最外层到它自己的路径，已删除时为空。 */
export async function resolveParentId({ ancestors, targetId, trailOf }) {
  for (const id of ancestors) {
    const trail = await trailOf(id);
    if (!trail.length) continue;
    // 层级超过上限的内容放到能放下的最深一层，不因为太深就导入失败。
    return trail.length >= MAX_NOTE_TREE_DEPTH ? trail[MAX_NOTE_TREE_DEPTH - 2] : id;
  }
  return targetId;
}

/** 导入包内部的链接换成站内笔记链接；没有一起导入的只保留文字。 */
export function finalizeNoteLinks(content, type, hrefOf) {
  if (!content.includes(NOTE_LINK)) return content;
  if (type === 'html') {
    const $ = load(content, {}, false);
    $(`a[href^="${NOTE_LINK}"]`).each((_, element) => {
      const href = hrefOf($(element).attr('href').slice(NOTE_LINK.length));
      if (href) $(element).attr('href', href).removeAttr('target').removeAttr('rel');
      else $(element).replaceWith($(element).contents());
    });
    return $.html();
  }
  return content
    .replace(
      /\[((?:\\.|[^[\]\\]|\[[^\]]*\])*)\]\(https:\/\/note-import\.invalid\/note\/([0-9a-f-]{36})\)/g,
      (_, label, id) => (hrefOf(id) ? `[${label}](${hrefOf(id)})` : label),
    )
    .replace(NOTE_LINK_PATTERN, (_, id) => hrefOf(id) || '#');
}
