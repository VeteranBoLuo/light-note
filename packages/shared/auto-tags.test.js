import { describe, expect, it } from "vitest";
import { site, checkRule, matchRules, matches } from "./auto-tags.js";
const host = { field: "host", op: "equal", value: "github.com" };
const title = { field: "title", op: "contains", value: "Vue" };
const spec = {
  name: "GitHub",
  id: "one",
  mode: "all",
  on: true,
  conditions: [host, title],
  tags: ["a", "b"],
};
describe("自动标签", () => {
  it("整站、子域名和精确页面有独立的边界", () => {
    const base = { ...spec, conditions: [host] };
    expect(matches(base, { url: "http://GitHub.com.:8080/a?b=2" })).toBe(true);
    expect(matches(base, { url: "https://docs.github.com/a" })).toBe(false);
    const children = { ...base, conditions: [{ ...host, op: "sub" }] };
    expect(matches(children, { url: "https://docs.github.com/a" })).toBe(true);
    expect(matches(children, { url: "https://fakegithub.com/a" })).toBe(false);
    const page = {
      ...base,
      conditions: [
        { field: "url", op: "equal", value: "https://github.com/Vue?p=2" },
      ],
    };
    expect(matches(page, { url: "https://GITHUB.COM./Vue?p=2" })).toBe(true);
    expect(matches(page, { url: "https://github.com/vue?p=2" })).toBe(false);
    expect(matches(page, { url: "https://github.com/Vue?p=3" })).toBe(false);
    expect(site("例子.测试").host).toMatch(/^xn--/);
    for (const value of [
      "ftp://example.org",
      "https://user@example.org",
      "github com",
      "https://bad..com",
    ])
      expect(site(value)).toBeNull();
  });
  it("查重忽略名称、启停、顺序和单条件的组合方式", () => {
    const same = {
      ...spec,
      id: "",
      name: "other",
      on: false,
      tags: ["b", "a"],
      conditions: [
        { ...title, value: " vue " },
        { ...host, value: "HTTPS://GITHUB.com/vue" },
      ],
    };
    expect(checkRule(same, [spec])).toEqual({
      error: "duplicate",
      related: "one",
    });
    expect(checkRule({ ...same, tags: ["b"] }, [spec])).toMatchObject({
      related: "one",
      rule: { tags: ["b"] },
    });
    expect(
      checkRule({ ...same, conditions: [host], mode: "any" }, [
        { ...spec, conditions: [host] },
      ]),
    ).toMatchObject({ error: "duplicate" });
    expect(checkRule(spec, [spec]).rule).toEqual(spec);
  });
  it("区分可合并、重复和矛盾条件", () => {
    const conflict = [host, { ...host, value: "example.org" }];
    expect(checkRule({ ...spec, conditions: conflict }).error).toBe("conflict");
    expect(
      checkRule({ ...spec, conditions: conflict, mode: "any" }).rule,
    ).toBeDefined();
    expect(
      checkRule({
        ...spec,
        conditions: [
          host,
          { field: "url", op: "equal", value: "https://example.org/x" },
        ],
      }).error,
    ).toBe("conflict");
    expect(checkRule({ ...spec, conditions: [host, host] }).error).toBe(
      "repeat",
    );
    expect(checkRule({ ...spec, name: "智能识别" }).error).toBe("taken");
  });
  it("汇总启用规则，整次结果可以超过单条上限", () => {
    const all = [
      spec,
      { ...spec, id: "two", tags: ["a", "c", "d", "e", "f"] },
      { ...spec, id: "three", on: false, tags: ["g"] },
    ];
    expect(
      matchRules(all, { url: "https://github.com/", title: "vue" }),
    ).toEqual({ ids: ["one", "two"], tags: ["a", "b", "c", "d", "e", "f"] });
  });
});
