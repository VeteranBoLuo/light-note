export interface ResourceNameHint {
  short: string;
  full: string;
}

interface NamedItem {
  type: string;
  title: string;
  origin?: string;
  url?: string;
  raw?: { tagPath?: string[]; url?: string };
}

function bookmarkLocation(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
    // 不把凭据、查询串或锚点引入提示和悬停标题。
    return { host: parsed.host, path: parsed.pathname.split('/').filter(Boolean), full: parsed.host + parsed.pathname };
  } catch {
    return;
  }
}

// 同名项从最靠近名称的一层开始比较，父级仍相同时才向上补。书签先比较站点。
export function withNameHints<T extends NamedItem>(items: T[]): Array<T & { nameHint?: ResourceNameHint }> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    if (item.origin === 'public' || (item.type !== 'tag' && item.type !== 'bookmark')) continue;
    const title = item.title?.trim();
    if (!title) continue;
    const key = item.type + ':' + title;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  const hints = new Map<T, ResourceNameHint>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const locations = group.map((item) => {
      if (item.type === 'bookmark') return bookmarkLocation(item.url || item.raw?.url || '');
      const path = item.raw?.tagPath;
      if (Array.isArray(path)) return { host: '', path: path.slice(0, -1), full: path.join(' / ') };
    });
    // 同一组只比较仍有冲突的项，每次向上取一层，避免每项都扫描全部同名结果。
    let pending = locations.flatMap((location, index) =>
      location ? [{ ...location, item: group[index], key: location.host }] : [],
    );
    for (let depth = 0; pending.length; depth++) {
      const counts = new Map<string, number>();
      for (const { key } of pending) counts.set(key, (counts.get(key) || 0) + 1);
      const next: typeof pending = [];
      for (const row of pending) {
        const { item, host, path, full, key } = row;
        if (depth < path.length && (counts.get(key) ?? 0) > 1) {
          row.key += '\0' + path[path.length - depth - 1];
          next.push(row);
          continue;
        }
        const suffix = depth ? path.slice(-depth).join(host ? '/' : ' / ') : '';
        const short = [suffix, host].filter(Boolean).join(' · ');
        if (short) hints.set(item, { short, full });
      }
      pending = next;
    }
  }
  return items.map((item) => hints.has(item) ? { ...item, nameHint: hints.get(item) } : item);
}
