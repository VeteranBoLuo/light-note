export type Condition = {
  field: "host" | "url" | "title" | "description";
  op: "equal" | "sub" | "contains";
  value: string;
};
export interface TagRule {
  broken?: boolean;
  id: string;
  name: string;
  conditions: Condition[];
  mode: "all" | "any";
  tags: string[];
  on: boolean;
}
export interface MatchItem {
  url: string;
  title: string;
  description: string;
}
export const limits: Readonly<{
  rules: number;
  conditions: number;
  tags: number;
}>;
export function site(value: string): { host: string; url: string } | null;
export function checkRule(
  input: TagRule,
  rules?: TagRule[],
): { rule?: TagRule; error?: string; related?: string };
export function matches(rule: TagRule, bookmark: MatchItem): boolean;
export function matchRules(
  rules: TagRule[],
  bookmark: MatchItem,
): { ids: string[]; tags: string[] };
