<template>
  <div class="help-center" :class="{ 'is-mobile': isMobile, 'is-tablet': isTablet, 'is-reading': reading }">
    <MobilePageHeader v-if="isMobile" :title="(group || topic)?.name || t('help.title')" @back="goBack">
      <BButton type="text" aria-haspopup="dialog" @click="ask">{{ t('help.aiTitle') }}</BButton>
    </MobilePageHeader>

    <HelpHome
      v-if="!isMobile && !reading"
      ref="homeRef"
      v-model="keyword"
      :groups="homeGroups"
      :guide-name="guideName"
      :guide-pending="guidePending"
      :quick="published.length > 0"
      :tablet="isTablet"
      :search="search"
      :href-for="hrefFor"
      @open="openFromHome"
      @topic="openTopic"
      @ask="ask"
      @retry="retrySearch"
      @feedback="reportProblem"
    >
      <HelpState v-if="catalogNotice" class="help-center__state" v-bind="catalogNotice" @action="load" />
      <template #guides>
        <HelpState v-bind="guideNotice" @action="refreshGuides" />
      </template>
    </HelpHome>

    <template v-else>
      <header v-if="!isMobile" class="help-center__header">
        <a class="help-center__home" :href="hrefOf()" @click="followHelpLink($event, () => router.push(helpRoute()))">
          <SvgIcon :src="icon.arrow_left" size="18" aria-hidden="true" />
          {{ t('help.title') }}
        </a>
        <BButton
          v-if="isTablet && group"
          type="secondary"
          :leading-icon="icon.filterPanel.list"
          aria-haspopup="dialog"
          @click="directoryOpen = true"
        >
          {{ t('help.catalog') }}
        </BButton>
        <BButton type="soft" :leading-icon="icon.ai.ask" data-drawer-keep-open aria-haspopup="dialog" @click="ask">
          {{ t('help.aiTitle') }}
        </BButton>
      </header>

      <template v-if="!isMobile && group">
        <BDrawer
          v-if="isTablet"
          :open="directoryOpen"
          placement="left"
          width="min(400px, 88vw)"
          body-padding="var(--ui-space-12, 12px) 0 0 var(--ui-space-10, 10px)"
          :title="t('help.catalog')"
          @close="directoryOpen = false"
        >
          <HelpDirectory v-model="keyword" v-bind="directory" v-on="directoryEvents" />
        </BDrawer>
        <aside v-else class="help-center__side">
          <HelpDirectory v-model="keyword" v-bind="directory" v-on="directoryEvents" />
        </aside>
      </template>

      <main ref="mainRef" v-auto-scrollbar class="help-center__main" :class="{ 'is-single': !group }">
        <HelpArticleView
          v-if="current"
          :key="current.id"
          ref="articleRef"
          :article="current"
          :guide="guide"
          :heading="landing.id === articleId ? landing.heading : ''"
          :previous="group?.items[position - 1]"
          :next="group?.items[position + 1]"
          :mobile="isMobile"
          :href-for="hrefFor"
          @open="openArticle"
          @ask="ask"
          @feedback="reportProblem"
        />
        <HelpState v-else-if="wantsGuide" class="help-center__state" v-bind="guideNotice" @action="refreshGuides" />
        <HelpState
          v-else-if="reading || (sectionName && !topic)"
          class="help-center__state"
          v-bind="catalogNotice"
          @action="load"
        />
        <HelpMobile
          v-else
          v-model="keyword"
          :groups="homeGroups"
          :topic="topic"
          :quick="published.length > 0"
          :search="search"
          :href-for="hrefFor"
          :topic-href="(item) => hrefOf({ section: item.name })"
          @open="openFromHome"
          @topic="openTopic"
          @ask="ask"
          @retry="retrySearch"
          @feedback="reportProblem"
        >
          <HelpState v-if="catalogNotice" class="help-center__state" v-bind="catalogNotice" @action="load" />
          <template #guides>
            <HelpState v-if="failure" v-bind="guideNotice" @action="refreshGuides" />
          </template>
        </HelpMobile>
      </main>
    </template>

    <HelpAssistant ref="assistantRef" @source="showSourceTopic" />
  </div>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref, shallowRef, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import { usePublishedHelp } from './publishedHelp';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';
  import { createPageReturn, returnToPreviousPage } from '@/utils/pageReturn';
  import { restoreScrollTop } from '@/utils/scrollContainer';
  import HelpArticleView from './HelpArticleView.vue';
  import HelpAssistant from './HelpAssistant.vue';
  import HelpDirectory from './HelpDirectory.vue';
  import HelpHome from './HelpHome.vue';
  import HelpMobile from './HelpMobile.vue';
  import HelpState from './HelpState.vue';
  import { useGuideArticles } from './guideArticles';
  import { arrangeHelpGroups, type HelpArticle, type HelpSectionGroup } from './helpCatalog';
  import { followHelpLink } from './helpReading';
  import { useHelpSearch } from './useHelpSearch';

  const { t } = useI18n();
  const route = useRoute();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const isMobile = computed(() => bookmark.isMobile);
  const isTablet = computed(() => bookmark.isTablet);

  // 内容：正式文章来自知识库，AI 能力指南在前端维护并先核实能否使用。
  const reader = usePublishedHelp();
  const cached = reader.peek();
  // 直达新文章或分区时不使用过期目录判断目标是否存在。
  const initial = cached ?? (route.query.article || route.query.section ? undefined : reader.preview());
  const published = shallowRef<HelpArticle[]>(initial ?? []);
  const catalog = ref<'loading' | 'failed' | 'ready'>(initial ? 'ready' : 'loading');
  const { guides, checking, failure, refresh: refreshGuides, owner } = useGuideArticles();
  const guideName = computed(() => t('aiGuide.heading'));
  const guidePending = computed(() => checking.value || Boolean(failure.value));
  const groups = computed(() => arrangeHelpGroups(published.value, guides.value, t('help.uncategorizedSection')));
  // 首页等正式文章到齐再排，避免先出指南再整页重排。
  const homeGroups = computed(() => (catalog.value === 'loading' ? [] : groups.value));

  async function load() {
    if (catalog.value !== 'ready') catalog.value = 'loading';
    try {
      published.value = await reader.load();
      catalog.value = 'ready';
    } catch {
      catalog.value = 'failed';
    }
  }
  if (!cached) onMounted(load);

  const catalogNotice = computed(() => {
    if (catalog.value === 'loading') return { loading: true };
    if (catalog.value === 'failed') return { failed: true, text: t('help.loadFailed'), actionLabel: t('help.retry') };
    return groups.value.length ? undefined : { text: t('help.noArticles') };
  });
  const guideNotice = computed(() => {
    if (checking.value) return { loading: true };
    const actionLabel = owner.value ? t('help.retry') : '';
    return failure.value
      ? { failed: true, text: t('aiGuide.failed'), actionLabel }
      : { text: t('aiGuide.blocked'), actionLabel };
  });

  // 位置：?article= 打开文章；?section= 在手机上是主题列表，电脑和平板直接打开该主题第一篇。
  const queryText = (name: string) => String([route.query[name]].flat()[0] || '');
  const articleId = computed(() => queryText('article'));
  const sectionName = computed(() => (articleId.value ? '' : queryText('section')));
  const reading = computed(() => Boolean(articleId.value || (!isMobile.value && sectionName.value)));
  const topic = computed(() => groups.value.find(({ name }) => name === sectionName.value));
  const group = computed(() =>
    groups.value.find(({ items }) => items.some((article) => String(article.id) === articleId.value)),
  );
  const position = computed(
    () => group.value?.items.findIndex((article) => String(article.id) === articleId.value) ?? -1,
  );
  const current = computed(() => group.value?.items[position.value]);
  const guide = computed(() => guides.value.find(({ id }) => id === articleId.value));
  const wantsGuide = computed(
    () => articleId.value.startsWith('ai-guide-') || (sectionName.value === guideName.value && guidePending.value),
  );

  function helpRoute(target: { article?: string; section?: string } = {}) {
    const { article: _article, section: _section, ...query } = route.query;
    return { name: 'help', query: { ...query, ...target } };
  }
  const hrefOf = (target?: { article?: string; section?: string }) => router.resolve(helpRoute(target)).href;
  const hrefFor = (article: HelpArticle) => hrefOf({ article: String(article.id) });

  let reported = '';
  watch(
    [articleId, sectionName, groups, catalog, guidePending, isMobile],
    () => {
      const target = articleId.value || sectionName.value;
      if (!target) reported = '';
      if (!target || current.value) return;
      if (topic.value) {
        if (!isMobile.value) void router.replace(helpRoute({ article: String(topic.value.items[0].id) }));
        return;
      }
      // 还没加载完、加载失败或指南不可用时就地说明，不当作不存在。
      if (catalog.value !== 'ready' || wantsGuide.value || reported === target) return;
      reported = target;
      message.warning(t(articleId.value ? 'help.articleUnavailable' : 'help.sectionUnavailable'));
      void router.replace(helpRoute());
    },
    { immediate: true },
  );

  // 搜索
  const { keyword, view: search, retry } = useHelpSearch({
    groups: () => groups.value,
    guides: () => guides.value,
    catalog: () => catalog.value,
  });
  function retrySearch() {
    if (catalog.value === 'failed') void load();
    retry();
  }

  // 打开与返回
  const articleRef = ref<InstanceType<typeof HelpArticleView> | null>(null);
  const directoryOpen = ref(false);
  /** 从搜索结果打开时要定位的小节，只对那一篇有效。 */
  const landing = ref({ id: '', heading: '' });

  function openArticle(article: HelpArticle, heading = '') {
    const id = String(article.id);
    landing.value = { id, heading };
    directoryOpen.value = false;
    if (id === articleId.value) {
      // 再点一次正在看的这篇，回到命中处或开头。
      articleRef.value?.reveal(heading);
      return;
    }
    // 手机返回要回到列表或搜索结果，连续翻看不堆积历史。
    const method = isMobile.value && reading.value ? 'replace' : 'push';
    void router[method](helpRoute({ article: id }));
  }
  /** 从主题里点开时结束搜索，左侧显示该主题的文章；从结果点开时（带 heading）保留结果，可以接着看下一条。 */
  function openFromHome(article: HelpArticle, heading?: string) {
    if (heading === undefined) keyword.value = '';
    openArticle(article, heading);
  }
  function openTopic(target: HelpSectionGroup) {
    keyword.value = '';
    if (isMobile.value) void router.push(helpRoute({ section: target.name }));
    else openArticle(target.items[0]);
  }
  watch(reading, (value) => {
    if (!value && !isMobile.value) keyword.value = '';
  });

  const directory = computed(() => ({
    groups: groups.value,
    group: group.value!,
    currentId: articleId.value,
    search: search.value,
    hrefFor,
  }));
  const directoryEvents = { open: openArticle, topic: openTopic, ask, retry: retrySearch };

  const leave = createPageReturn(router, { name: 'personCenter' });
  function goBack() {
    if (articleId.value) returnToPreviousPage(router, helpRoute(group.value ? { section: group.value.name } : {}));
    else if (sectionName.value) returnToPreviousPage(router, helpRoute());
    else leave();
  }
  useMobileTopBar(['help'], { ownTopBar: true, onBack: goBack });

  const assistantRef = ref<InstanceType<typeof HelpAssistant> | null>(null);
  function ask() {
    void assistantRef.value?.ask(keyword.value.trim());
  }
  /** 从回答来源打开文章时，左侧改为显示它所在的主题；手机没有左侧目录，保留搜索以便返回。 */
  function showSourceTopic() {
    if (!isMobile.value) keyword.value = '';
  }
  function reportProblem() {
    void router.push('/opinions');
  }

  // 首页和主题列表的位置要留着，看完文章返回时回到刚才那一行；文章总是从头看起。
  const homeRef = ref<InstanceType<typeof HelpHome> | null>(null);
  const mainRef = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(mainRef);
  const scrollTops = new Map<string, number>();
  const scroller = () => homeRef.value?.scrollRef || mainRef.value;
  watch(
    [articleId, sectionName],
    (_, [article, section]) => {
      if (!article) scrollTops.set(section, scroller()?.scrollTop || 0);
    },
    { flush: 'sync' },
  );
  watch(
    [articleId, sectionName],
    ([article, section]) => {
      const container = scroller();
      if (!article && container) restoreScrollTop(container, scrollTops.get(section) || 0);
    },
    { flush: 'post' },
  );
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) '@/assets/css/ui-density.less';

  .help-center {
    .workspace-open-surface();
    height: 100%;
    overflow: hidden;
    color: var(--workspace-text);
    font-size: .ui-font(14px)[];
  }
  .help-center__state {
    min-height: .ui-layout(240px)[];
  }

  // 目录与正文合起来 1216px，整体居中；两侧各自滚动，正文滚动条留在窗口最右。
  .help-center.is-reading {
    /* ui-density-fixed: 与更新日志同一套阅读框架，总宽 1216px */
    --help-gutter: max(var(--ui-space-48, 48px), calc((100% - 1216px) / 2));
    display: grid;
    grid-template-rows: .ui-layout(68px)[] minmax(0, 1fr);
    /* ui-density-fixed: 与更新日志同一套阅读框架，目录宽 412px */
    grid-template-columns: calc(var(--help-gutter) + 412px) minmax(0, 1fr);
  }
  .help-center__header {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: .ui-space(10px)[];
    padding: 0 var(--help-gutter);
  }
  .help-center__home {
    display: flex;
    align-items: center;
    gap: .ui-space(8px)[];
    // 箭头悬在左侧，标题文字与下方目录对齐。
    margin-right: auto;
    margin-left: calc(-1 * var(--ui-space-26, 26px));
    border-radius: 8px;
    color: inherit;
    font-size: .ui-font(24px)[];
    font-weight: 700;
    text-decoration: none;
    transition: color 160ms ease-out;
  }
  .help-center__home > :first-child {
    color: var(--workspace-muted);
  }
  .help-center__home:focus-visible {
    outline: 2px solid var(--focus-ring-color, var(--primary-color));
    outline-offset: 2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .help-center__home:hover,
    .help-center__home:hover > :first-child {
      color: var(--workspace-purple-text);
    }
  }
  .help-center__side {
    display: flex;
    justify-content: flex-end;
    min-height: 0;
    border-right: 1px solid var(--workspace-divider);
  }
  // 目录行向左外扩一个内边距，文章标题与页面标题对齐。
  .help-center__side > * {
    /* ui-density-fixed: 与上面的目录宽一致 */
    width: calc(412px + var(--ui-space-14, 14px));
  }
  .help-center__main {
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    padding: 0 .ui-space(48px)[] 0 .ui-space(60px)[];
  }
  .help-center__main.is-single {
    grid-column: 1 / -1;
  }

  .help-center.is-reading.is-tablet {
    /* ui-density-fixed: 与正文最大宽度一致 */
    --help-gutter: max(var(--ui-space-32, 32px), calc((100% - 744px) / 2));
    grid-template-columns: minmax(0, 1fr);

    .help-center__home {
      margin-left: 0;
    }
    .help-center__main {
      padding: 0 var(--help-gutter);
    }
  }

  .help-center.is-mobile {
    display: flex;
    flex-direction: column;

    .help-center__main {
      flex: 1;
      padding: 0 .ui-space(16px)[];
      overscroll-behavior-y: contain;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .help-center__home {
      transition: none;
    }
  }
</style>
