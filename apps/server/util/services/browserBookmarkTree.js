import { Parser } from 'htmlparser2';
import { MAX_TAG_DEPTH } from './tagHierarchy.js';

const MAX_IMPORT_ITEMS = 10000;

function importError(code, message) {
  return Object.assign(new Error(message), { code, status: 400 });
}

function limitName(value, length = 255) {
  return value.trim().slice(0, length).replace(/[\uD800-\uDBFF]$/u, '');
}

export function parseBrowserBookmarkTree(html) {
  const root = { folders: [], bookmarks: [] };
  const stack = [root];
  let pendingFolder = null;
  let capture = null;
  let itemCount = 0;
  const countItem = () => {
    if (++itemCount > MAX_IMPORT_ITEMS * 2) throw importError('BOOKMARK_IMPORT_TOO_LARGE', '导入内容过多，请拆分文件');
  };

  new Parser({
    onopentag(name, attrs) {
      if (name === 'h3' || name === 'a') {
        capture = { kind: name, href: attrs.href, text: '' };
      } else if (name === 'dl') {
        const parent = stack[stack.length - 1];
        stack.push(pendingFolder || parent);
        pendingFolder = null;
        if (stack.length > MAX_TAG_DEPTH + 2) {
          throw importError('BOOKMARK_IMPORT_TOO_DEEP', `最多支持 ${MAX_TAG_DEPTH} 层标签`);
        }
      }
    },
    ontext(value) {
      if (capture) capture.text += value;
    },
    onclosetag(name) {
      if (capture?.kind === name) {
        const parent = stack[stack.length - 1];
        if (name === 'h3') {
          countItem();
          pendingFolder = { name: limitName(capture.text) || '未命名', folders: [], bookmarks: [] };
          parent.folders.push(pendingFolder);
        } else if (capture.href) {
          countItem();
          pendingFolder = null;
          parent.bookmarks.push({ name: limitName(capture.text), url: capture.href });
        }
        capture = null;
      } else if (name === 'dl' && stack.length > 1) {
        stack.pop();
        pendingFolder = null;
      }
    },
  }, { decodeEntities: true }).end(html);

  const conflicts = [];
  const items = [];
  let folderCount = 0;
  // Keep original sibling names reserved, so a real "Folder (2)" is never
  // absorbed into the synthetic name assigned to a duplicate.
  const key = name => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  function visit(node, path) {
    for (const bookmark of node.bookmarks) items.push({ ...bookmark, folderPath: path });
    const reserved = new Set(node.folders.map(folder => key(folder.name)));
    const assigned = new Set();
    const nextSuffix = new Map();
    for (const folder of node.folders) {
      let name = folder.name;
      const originalKey = key(name);
      if (assigned.has(originalKey)) {
        let number = nextSuffix.get(originalKey) || 2;
        do {
          const suffix = `（${number++}）`;
          name = limitName(folder.name, 255 - suffix.length) + suffix;
        } while (assigned.has(key(name)) || reserved.has(key(name)));
        nextSuffix.set(originalKey, number);
        conflicts.push({ from: [...path, folder.name], to: [...path, name] });
      }
      assigned.add(key(name));
      folder.name = name;
      folderCount++;
      folder.bookmarkCount = folder.bookmarks.length;
      visit(folder, [...path, name]);
    }
  }
  visit(root, []);
  if (items.length > MAX_IMPORT_ITEMS || folderCount > MAX_IMPORT_ITEMS) {
    throw importError('BOOKMARK_IMPORT_TOO_LARGE', '单次最多导入 10000 条书签及 10000 个文件夹');
  }
  return { folders: root.folders, folderCount, items, conflicts };
}

export function bookmarkImportPreview({ folders, folderCount, items, conflicts }) {
  function summarize(folder) {
    return { name: folder.name, bookmarkCount: folder.bookmarkCount, folders: folder.folders.map(summarize) };
  }
  return { folders: folders.map(summarize), folderCount, bookmarkCount: items.length, conflicts };
}
