import { z } from 'zod';

// 离线核验构建快照。原注册表仍控制调用，此处的公开说明不能授予权限。
const code = z.string().regex(/^[a-zA-Z0-9_.-]{1,128}$/u);
const text = z.string().trim().min(1);
const reference = z.object({
  entry: z.enum(['assistant', 'mcp', 'page']),
  kind: z.enum(['tool', 'skill', 'flow', 'policy']),
  id: code,
  version: code,
});
const definition = reference.extend({
  operation: code,
  state: z.enum(['registered', 'connected', 'enabled', 'disabled']),
  internalOnly: z.boolean(),
});
const description = z.object({ title: text, purpose: text, example: text, limits: text });
const publication = reference.extend({ fee: text, confirmation: text });
const key = ({ entry, kind, id, version }) => `${entry}:${kind}:${id}@${version}`;

export function indexCapabilities(snapshot) {
  const records = new Map();
  const active = new Set();
  for (const source of snapshot) {
    const row = definition.parse(source);
    const id = key(row);
    if (records.has(id)) throw Error('重复的能力版本');
    if (row.state === 'enabled') {
      const name = id.split('@')[0];
      if (active.has(name)) throw Error('同一批次重复启用');
      active.add(name);
    }
    records.set(id, Object.freeze(row));
  }

  function lookup(ref) {
    const checked = reference.safeParse(ref);
    return checked.success ? records.get(key(checked.data)) : undefined;
  }

  function publicScenario(reviewed) {
    const details = description.parse(reviewed);
    const entries = z
      .array(publication)
      .min(1)
      .parse(reviewed.entries)
      .map((item) => {
        const row = lookup(item);
        if (!row || row.operation !== reviewed.operation || row.internalOnly || row.state !== 'enabled')
          throw Error('未找到已开放的公开入口');
        return { entry: row.entry, fee: item.fee, confirmation: item.confirmation };
      });
    return { ...details, entries };
  }
  return { lookup, publicScenario };
}

// 同一次构建只投影仍公开的入口。链接、搜索、问答资料和站点地图共用同一份投影。
export function publicChannels(snapshot, scenarios) {
  const catalog = indexCapabilities(snapshot);
  const pages = [];
  for (const scenario of scenarios) {
    const entries = scenario.entries.filter((ref) => {
      const row = catalog.lookup(ref);
      return row && row.operation === scenario.operation && row.state === 'enabled' && !row.internalOnly;
    });
    if (!entries.length) continue;
    const slug = code.parse(scenario.slug);
    pages.push({ slug, ...catalog.publicScenario({ ...scenario, entries }) });
  }
  return {
    pages,
    search: pages.map(({ slug, title, purpose }) => ({ slug, title, purpose })),
    answers: pages.map(({ slug, purpose, limits, entries }) => ({ slug, purpose, limits, entries })),
    sitemap: pages.map((p) => p.slug),
  };
}
