export const limits = Object.freeze({ rules: 50, conditions: 10, tags: 5 });
export function site(value) {
  if (typeof value !== "string" || !value.trim() || /\s/.test(value.trim()))
    return null;
  try {
    const url = new URL(
      /^[a-z][\w+.-]*:\/\//i.test(value.trim())
        ? value.trim()
        : "https://" + value.trim(),
    );
    const host = url.hostname.replace(/\.$/, "");
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      !host.includes(".") ||
      host.length > 253 ||
      host
        .split(".")
        .some((part) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
    )
      return null;
    url.hostname = host;
    return { host, url: url.href };
  } catch {
    return null;
  }
}
function clean({ field, op, value }) {
  if (typeof value !== "string" || !value.trim() || value.length > 2048)
    return null;
  const v = value.trim();
  if (field === "host") {
    const host = site(v)?.host;
    return host && ["equal", "sub"].includes(op)
      ? { field, op, value: host }
      : null;
  }
  if (
    !["title", "url", "description"].includes(field) ||
    !["equal", "contains"].includes(op)
  )
    return null;
  if (field === "url" && op === "equal") {
    const url = /^https?:\/\//i.test(v) && site(v)?.url;
    return url ? { field, op, value: url } : null;
  }
  return { field, op, value: v };
}
const key = (c) =>
  ["host", "url"].includes(c.field) ? c.value : c.value.toLowerCase();
const sig = (c) => JSON.stringify([c.field, c.op, key(c)]);
const signature = (rule) =>
  JSON.stringify([
    rule.conditions.length > 1 && rule.mode,
    rule.conditions.map(sig).sort(),
  ]);
export function checkRule(input, rules = []) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (
    !["all", "any"].includes(input?.mode) ||
    typeof input.on !== "boolean" ||
    !Array.isArray(input.conditions) ||
    !input.conditions.length ||
    input.conditions.length > limits.conditions
  )
    return { error: "conditions" };
  const conditions = input.conditions.map((c) => c && clean(c));
  if (conditions.some((c) => !c)) return { error: "value" };
  if (new Set(conditions.map(sig)).size !== conditions.length)
    return { error: "repeat" };
  if (input.mode === "all")
    for (const a of conditions)
      for (const b of conditions) {
        if (
          a.field === "host" &&
          b.field === "url" &&
          b.op === "equal" &&
          !hostMatches(a, site(b.value).host)
        )
          return { error: "conflict" };
        if (a.field !== b.field || a === b) continue;
        if (a.field === "host") {
          if (
            a.value !== b.value &&
            !(a.op === "sub" && b.value.endsWith("." + a.value)) &&
            !(b.op === "sub" && a.value.endsWith("." + b.value))
          )
            return { error: "conflict" };
        } else if (
          a.op === "equal" &&
          (b.op === "equal" ? key(a) !== key(b) : !key(a).includes(key(b)))
        )
          return { error: "conflict" };
      }
  if (
    !Array.isArray(input.tags) ||
    !input.tags.length ||
    input.tags.length > limits.tags ||
    input.tags.some((t) => typeof t !== "string" || !t || t.length > 255)
  )
    return { error: "tags" };
  const rule = {
    id: input.id || "",
    name,
    conditions,
    tags: [...new Set(input.tags)],
    mode: input.mode,
    on: input.on,
  };
  const others = rules.filter((r) => r.id !== rule.id);
  const same = others.filter((r) => signature(r) === signature(rule));
  const duplicate = same.find(
    (r) =>
      JSON.stringify([...r.tags].sort()) ===
      JSON.stringify([...rule.tags].sort()),
  );
  if (duplicate) return { error: "duplicate", related: duplicate.id };
  if (!name || name.length > 32) return { error: "name" };
  if (
    ["智能识别", "smart recognition"].includes(name.toLowerCase()) ||
    others.some((r) => r.name.toLowerCase() === name.toLowerCase())
  )
    return { error: "taken" };
  if (!rule.id && rules.length >= limits.rules) return { error: "limit" };
  return { rule, related: same[0]?.id };
}
function hostMatches(condition, host) {
  return (
    host === condition.value ||
    Boolean(condition.op === "sub" && host?.endsWith("." + condition.value))
  );
}
export function matches(rule, bookmark) {
  return rule.conditions[rule.mode === "any" ? "some" : "every"]((c) => {
    if (c.field === "host") {
      const host = site(bookmark.url)?.host;
      return hostMatches(c, host);
    }
    const actual =
      c.field === "url"
        ? site(bookmark.url)?.url || ""
        : String(bookmark[c.field] || "").toLowerCase();
    return c.op === "equal" ? actual === key(c) : actual.includes(key(c));
  });
}
export function matchRules(rules, bookmark) {
  const hits = rules.filter((r) => r.on && matches(r, bookmark));
  return {
    ids: hits.map((r) => r.id),
    tags: [...new Set(hits.flatMap((r) => r.tags))],
  };
}
