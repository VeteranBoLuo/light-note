import { apiBasePost } from '@/http/request.ts';

export interface HelpSearchItem {
  id: string;
  /** 命中的小节标题；标题本身已说明命中原因时为空。 */
  heading: string;
  excerpt: string;
}

export interface HelpSearchData {
  /** 需要标亮的词，含同义词，均为小写。 */
  terms: string[];
  items: HelpSearchItem[];
}

/** 失败由帮助中心就地说明并提供重试，不弹全局提示。 */
export function getHelpConfig() {
  return apiBasePost('/api/common/getHelpConfig', undefined, { silent: true });
}

/** 只检索公开帮助，不消耗 AI 额度。边输入边请求，失败由搜索框就地说明，不弹全局提示。 */
export function searchHelp(keyword: string, signal?: AbortSignal) {
  return apiBasePost('/api/common/searchHelp', { keyword }, { silent: true, signal });
}

export function resolveHelpSources(titles: string[]) {
  return apiBasePost('/api/common/resolveHelpSources', { titles });
}
