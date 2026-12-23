import { computed, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { searchHelp, type HelpSearchData } from '@/api/helpApi';
import { useLoadingPhase } from '@/composables/useLoadingHint';
import type { GuideArticle } from './guideArticles';
import type { HelpArticle, HelpSectionGroup } from './helpCatalog';

/** 与服务端声明的长度一致，超出会被拒绝。 */
export const HELP_SEARCH_MAX_LENGTH = 100;
const SEARCH_DELAY = 200;

export interface HelpSearchHit {
  article: HelpArticle;
  section: string;
  /** 命中的小节，打开后直接定位；命中标题时为空。 */
  heading: string;
  excerpt: string;
}

export interface HelpSearchView {
  term: string;
  /** hits 对应的关键词。新结果回来前沿用上一次的，不闪空。 */
  foundTerm: string;
  hits: HelpSearchHit[];
  terms: string[];
  pending: boolean;
  failed: boolean;
  /** 等待说明：首次搜索稍慢时出现；已有结果时只在很慢时补充，不随每次输入闪动。 */
  hint: string;
  /** 已有结果、说明或失败提示可展示；为 false 时保持搜索前的内容。 */
  active: boolean;
}

const countHits = (text: string, terms: string[]) => {
  const source = text.toLowerCase();
  return terms.filter((term) => source.includes(term)).length;
};

/** AI 指南只在前端语言包里，服务端检索不到：命中整句或两个以上的词才列出，按标题命中数插入。 */
function withGuides(hits: HelpSearchHit[], guides: HelpSearchHit[], term: string, terms: string[]) {
  const merged = [...hits];
  const needed = Math.max(1, Math.min(2, terms.length));
  for (const guide of guides) {
    const { title } = guide.article;
    const text = `${title} ${guide.excerpt}`;
    if (!text.toLowerCase().includes(term.toLowerCase()) && countHits(text, terms) < needed) continue;
    const inTitle = countHits(title, terms);
    const weaker = merged.findIndex((hit) => countHits(hit.article.title, terms) < inTitle);
    merged.splice(weaker < 0 ? merged.length : weaker, 0, guide);
  }
  return merged;
}

interface HelpSearchSource {
  groups: () => HelpSectionGroup[];
  guides: () => GuideArticle[];
  /** 文章目录的加载结果。目录到齐之前，检索结果对应不到文章，不能当作没有找到。 */
  catalog: () => 'loading' | 'failed' | 'ready';
}

export function useHelpSearch({ groups, guides, catalog }: HelpSearchSource) {
  const { t } = useI18n();
  const keyword = ref('');
  const term = computed(() => keyword.value.trim());
  const found = shallowRef<(HelpSearchData & { term: string }) | null>(null);
  const requesting = ref(false);
  const requestFailed = ref(false);
  const attempt = ref(0);
  const cache = new Map<string, HelpSearchData>();

  watch([term, attempt], ([value], _, onCleanup) => {
    requestFailed.value = false;
    const cached = cache.get(value);
    if (!value || cached) {
      found.value = cached ? { ...cached, term: value } : null;
      return;
    }
    const request = new AbortController();
    const timer = setTimeout(async () => {
      requesting.value = true;
      try {
        const { status, data } = await searchHelp(value, request.signal);
        if (request.signal.aborted) return;
        if (status !== 200 || !Array.isArray(data?.items)) throw new Error('INVALID_HELP_SEARCH_RESPONSE');
        cache.set(value, data);
        found.value = { ...data, term: value };
      } catch {
        if (!request.signal.aborted) requestFailed.value = true;
      } finally {
        if (!request.signal.aborted) requesting.value = false;
      }
    }, SEARCH_DELAY);
    onCleanup(() => {
      clearTimeout(timer);
      request.abort();
      requesting.value = false;
    });
  });

  const result = computed(() => (catalog() === 'ready' ? found.value : null));
  const failed = computed(() => requestFailed.value || catalog() === 'failed');
  const pending = computed(() => Boolean(term.value) && !failed.value && result.value?.term !== term.value);
  const phase = useLoadingPhase(() => pending.value && (requesting.value || catalog() === 'loading'));
  const hint = computed(() => {
    if (phase.value === 'slow') return t('common.stillLoading');
    return phase.value === 'loading' && !result.value ? t('help.searching') : '';
  });

  const hits = computed(() => {
    if (!result.value) return [];
    const { items, terms, term: foundTerm } = result.value;
    const sections = new Map<string, { article: HelpArticle; section: string }>();
    for (const { name, items: articles } of groups()) {
      for (const article of articles) sections.set(String(article.id), { article, section: name });
    }
    const toHit = (id: string, heading: string, excerpt: string): HelpSearchHit[] => {
      const entry = sections.get(id);
      return entry ? [{ ...entry, heading, excerpt }] : [];
    };
    return withGuides(
      items.flatMap((item) => toHit(item.id, item.heading, item.excerpt)),
      guides().flatMap((guide) => toHit(String(guide.id), '', guide.purpose)),
      foundTerm,
      terms,
    );
  });

  const view = computed<HelpSearchView>(() => {
    const foundTerm = result.value?.term || '';
    return {
      term: term.value,
      foundTerm,
      hits: hits.value,
      terms: result.value?.terms || [],
      pending: pending.value,
      failed: failed.value,
      hint: hint.value,
      active: Boolean(term.value && (foundTerm || failed.value || hint.value)),
    };
  });

  return { keyword, view, retry: () => void (attempt.value += 1) };
}
