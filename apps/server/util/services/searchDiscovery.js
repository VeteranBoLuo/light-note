import { SEARCH_QUERY_BY_TYPE, querySearchTagOptions } from './resourceSearchService.js';

const types = ['bookmark', 'note', 'file', 'todo'];
const keyOf = (item) => item.type + '-' + item.id;
const time = (item) => new Date(item.raw?.update_time || item.raw?.create_time || 0).getTime() || 0;

// Discovery is a bounded personal shelf. Never merge it into paginated search or its totals.
export async function querySearchDiscovery(userId, lang, opened) {
  const keys = Array.isArray(opened)
    ? [
        ...new Set(
          opened
            .slice(0, 12)
            .filter((key) => typeof key === 'string' && /^(bookmark|note|file|todo)-[\w-]{1,64}$/.test(key)),
        ),
      ]
    : [];
  const options = { keyword: '', sort: 'updated', date: 'all', offset: 0, pageSize: 7, tagNames: [] };
  const load = (type, extra) => SEARCH_QUERY_BY_TYPE[type](userId, { ...options, ...extra }, lang, true, false);
  const [tagOptions, ...pages] = await Promise.all([querySearchTagOptions(userId), ...types.map((type) => load(type))]);
  const latest = pages.flatMap((page) => page.items).sort((a, b) => time(b) - time(a));
  const candidates = new Map(latest.map((item) => [keyOf(item), item]));
  // Recheck older IDs through the same owner/soft-delete filters as normal results.
  await Promise.all(
    types.map(async (type) => {
      const ids = keys
        .filter((key) => key.startsWith(type + '-') && !candidates.has(key))
        .map((key) => key.slice(type.length + 1));
      if (!ids.length) return;
      const page = await load(type, { materialIds: ids, pageSize: ids.length });
      for (const item of page.items) candidates.set(keyOf(item), item);
    }),
  );
  const history = keys
    .map((key) => candidates.get(key))
    .filter(Boolean)
    .slice(0, 4);
  // Show the latest update in each collection before filling spare slots by time.
  const newest = latest.filter((item, index) => latest.findIndex((other) => other.type === item.type) === index);
  const featured = history.length
    ? history
    : [...new Set([...newest, ...latest])].slice(0, 4).sort((a, b) => time(b) - time(a));
  const tags = new Map();
  for (const item of featured) {
    for (const tag of item.tags || []) tags.set(tag.name, (tags.get(tag.name) || 0) + 1);
  }
  const score = (item) => (item.tags || []).reduce((sum, tag) => sum + (tags.get(tag.name) || 0), 0);
  const suggestions = latest
    .filter((item) => !featured.includes(item))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 3);
  const usage = new Map();
  for (const item of candidates.values()) {
    for (const { name } of item.tags || []) if (name) usage.set(name, (usage.get(name) || 0) + 1);
  }
  const popularTags = [...usage.keys()].sort((a, b) => usage.get(b) - usage.get(a)).slice(0, 3);
  return { items: [...featured, ...suggestions], tagOptions, popularTags, historyCount: history.length };
}
