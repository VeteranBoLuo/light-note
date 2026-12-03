export type NetscapeBookmarkExportEntry = {
  name: string;
  url: string;
};

export type NetscapeBookmarkExportGroup = {
  name: string;
  bookmarks: NetscapeBookmarkExportEntry[];
  folders?: NetscapeBookmarkExportGroup[];
};

function escapeBookmarkHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 使用 Chromium 书签导入器认可的 Netscape Bookmark File 格式生成 HTML。
 * 每个结构节点必须独占一行；若根 <DL> 与首个 <DT> 拼在同一行，Chromium
 * 会在第一个子文件夹闭合时停止解析，导致后续标签组丢失。
 */
export function buildNetscapeBookmarkHtml(
  groups: NetscapeBookmarkExportGroup[],
  { timestamp = Math.floor(Date.now() / 1000), rootBookmarks = [] }:
    { timestamp?: number; rootBookmarks?: NetscapeBookmarkExportEntry[] } = {},
) {
  const safeTimestamp = Number.isFinite(Number(timestamp)) ? Math.max(0, Math.floor(Number(timestamp))) : 0;
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file.',
    ' It will be read and overwritten.',
    ' DO NOT EDIT! -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ];

  function appendBookmark(bookmark: NetscapeBookmarkExportEntry, indent: string) {
    lines.push(`${indent}<DT><A HREF="${escapeBookmarkHtml(bookmark.url)}" ADD_DATE="${safeTimestamp}">${escapeBookmarkHtml(bookmark.name)}</A>`);
  }
  function appendFolder(group: NetscapeBookmarkExportGroup, indent: string) {
    lines.push(`${indent}<DT><H3 ADD_DATE="${safeTimestamp}" LAST_MODIFIED="${safeTimestamp}">${escapeBookmarkHtml(group.name)}</H3>`);
    lines.push(`${indent}<DL><p>`);
    const inner = indent + '    ';
    group.bookmarks.forEach(bookmark => appendBookmark(bookmark, inner));
    group.folders?.forEach(folder => appendFolder(folder, inner));
    lines.push(`${indent}</DL><p>`);
  }
  rootBookmarks.forEach(bookmark => appendBookmark(bookmark, '    '));
  groups.forEach(group => appendFolder(group, '    '));

  lines.push('</DL><p>', '');
  return lines.join('\r\n');
}


export function groupBookmarksForHtml(
  bookmarks: Array<NetscapeBookmarkExportEntry & { tagList?: { id: string; name: string; path?: string[] }[] }>,
  tags: ReadonlyArray<{ id: string; path?: string[]; name: string }>,
) {
  const paths = new Map(tags.map(tag => [tag.id, tag.path?.length ? tag.path : [tag.name]]));
  const rootBookmarks: NetscapeBookmarkExportEntry[] = [];
  const folders: NetscapeBookmarkExportGroup[] = [];
  const byPath = new Map<string, NetscapeBookmarkExportGroup>();
  for (const bookmark of bookmarks) {
    if (!bookmark.tagList?.length) {
      rootBookmarks.push(bookmark);
      continue;
    }
    for (const tag of bookmark.tagList) {
      const path = tag.path || paths.get(tag.id) || [tag.name];
      let siblings = folders;
      let node: NetscapeBookmarkExportGroup | undefined;
      for (const [index, name] of path.entries()) {
        const key = JSON.stringify(path.slice(0, index + 1));
        node = byPath.get(key);
        if (!node) {
          node = { name, bookmarks: [], folders: [] };
          byPath.set(key, node);
          siblings.push(node);
        }
        siblings = node.folders!;
      }
      node?.bookmarks.push(bookmark);
    }
  }
  return { rootBookmarks, folders };
}
