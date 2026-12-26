import { createApp, h, onBeforeUnmount, ref } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import '@/assets/css/index.less';
import globalDirect from '@/config/globalDirect';
import { applyUiDensity } from '@/composables/useUiDensity';
import BButton from '@/components/base/BasicComponents/BButton.vue';
import BookmarkShelf from '@/components/home/BookmarkShelf.vue';
import request from '@/http/request';
import { bookmarkStore, useUserStore } from '@/store';
import enUS from '@/i18n/locales/en-US';
import zhCN from '@/i18n/locales/zh-CN';
import BookmarkSnapshotModal from '@/components/manage/bookmarkEditMg/BookmarkSnapshotModal.vue';
import { bindResourceReuseRuntime, createResourceReuseRuntime } from '@/utils/resourceReuseRuntime';

// Isolated browser fixture: every API request is handled locally; no backend or AI is contacted.
const params = new URLSearchParams(location.search);
const state = params.get('state') || 'restricted';
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN';
const theme = params.get('theme') === 'night' ? 'night' : 'day';
const mobile = params.get('renderProfile') === 'mobile' || innerWidth <= 767;
applyUiDensity(params.get('density'), mobile);
document.documentElement.dataset.theme = theme;
document.documentElement.classList.toggle('light-note-mobile-rendering', mobile);
document.documentElement.lang = locale;

const sample = ['summary', 'summary-long', 'summary-failed'].includes(state);
const sampleTitle = '如何让收藏的网页更容易找回来';
const article = `上周要做一个移动端表格，我想起半年前读过一篇比较不同布局的文章。翻了十几条名为「设计灵感」的书签，才找回那张对照图。

现在我会先问自己，下次在什么情况下会想到它？比如把标题改成「窄屏表格怎么放下五列信息」，在描述里记下「第二张图对比了横向滚动和卡片布局」。

文章同时属于「移动设计」和「数据展示」，两个标签都可以加。需要经常查阅的规范可以置顶，等这个项目结束再取消。

有些链接过段时间就会失效。保存网页正文之后，记得打开存档看一眼，尤其是依赖图片和图表的文章。确认还有哪些信息需要回到原网页查看。`;
const abstract = `从下次查找的场景出发，给书签取名、加标签，并为重要文章保存正文。
- 用自己会搜索的关键词命名，描述里标出有用的段落。
- 用标签串起不同主题，把常用入口置顶。
- 存档后检查正文，图表等信息仍需对照原网页。`;
let summary = sample
  ? abstract +
    (state === 'summary-long'
      ? '\n- 项目结束后，取消临时置顶，保留长期有用的资料。\n- 定期合并重复收藏，检查原链接是否仍然可用。'
      : '')
  : '';
let queued = false;
let readsAfterQueue = 0;
let reads = 0;
let submits = 0;
request.defaults.adapter = async (config) => {
  let data: unknown = null;
  if (config.url === '/api/bookmark/snapshot') {
    reads++;
    document.body.dataset.reads = String(reads);
    if (state === 'load-error' && reads === 1) throw new Error('Fixture offline');
    const refreshed = queued && ++readsAfterQueue > 1;
    if (refreshed && readsAfterQueue === 2) summary = '';
    const completed = state === 'success' || (sample && !queued && state !== 'summary-failed') || refreshed;
    const transient = ['transient', 'submit-error', 'old-content', 'summary-failed'].includes(state);
    data = {
      bookmarkUrl: new URL('/e2e/bookmark-archive.html?state=original', location.origin).href,
      title: sample ? sampleTitle : '关于知识管理的阅读笔记',
      summary,
      summaryInputLimit: 6000,
      content:
        sample && !refreshed
          ? article
          : completed
            ? '重新读取成功。\n\n正文内容已保存，可继续阅读。'
            : state === 'old-content'
              ? '这是之前保存的正文。\n\n重新读取失败后，它仍然保留，可继续阅读。'
              : null,
      source: 'static_html',
      update_time: sample || state === 'old-content' || completed ? '2026-10-16 10:30:00' : null,
      archiveTask:
        state === 'empty'
          ? null
          : {
              status: completed ? 'succeeded' : queued ? 'pending' : 'failed',
              attempts: transient ? 3 : 1,
              reason_code: completed || queued ? null : transient ? 'TIMEOUT' : 'AUTH_REQUIRED',
              retryable: transient,
            },
    };
  } else if (config.url === '/api/bookmark/summarize') {
    summary = sample && !queued ? abstract : '网页已重新读取，正文保存在书签中。';
    data = { ok: true, summary };
  } else if (config.url === '/api/ai/skills/config') {
    // 选段解释和翻译的流式结果不走这里，验收脚本需拦截 /api/ai/skills/stream。
    data = {
      kernelEnabled: true,
      skills: { bookmark: true },
      availableSkills: ['bookmark.explain_excerpt', 'bookmark.translate_excerpt'].map((id) => ({
        id,
        version: 1,
        domain: 'bookmark',
        effect: 'read',
      })),
    };
  } else if (config.url === '/api/bookmark/archive') {
    submits++;
    document.body.dataset.submits = String(submits);
    await new Promise((resolve) => setTimeout(resolve, 700));
    if (state === 'submit-error' && submits === 1) throw new Error('Fixture offline');
    readsAfterQueue = 0;
    queued = true;
    data = { ok: true, status: 'pending' };
  } else if (
    !['/api/support/events', '/api/common/recordOperation', '/api/common/recordResourceReuse'].includes(
      config.url || '',
    )
  ) {
    throw new Error(`Unexpected fixture request: ${config.url}`);
  }
  return { data: { status: 200, data }, status: 200, statusText: 'OK', headers: {}, config };
};

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { render: () => null } }],
});
await router.push('/');
const app = createApp({
  setup() {
    const visible = ref(state !== 'original');
    const reuse = createResourceReuseRuntime({
      report: async (target) => {
        document.body.dataset.reuse = `${target.resourceType}:${target.resourceId}`;
        return true;
      },
    });
    reuse.setOwner(user.role === 'visitor' ? '' : user.id);
    bindResourceReuseRuntime(reuse);
    onBeforeUnmount(() => {
      reuse.dispose();
      bindResourceReuseRuntime(null);
    });
    return () => [
      sample &&
        h('main', { style: { padding: 'var(--ui-space-24, 24px)', maxWidth: 'var(--ui-layout-640, 640px)' } }, [
          h(
            BookmarkShelf,
            { style: { padding: 'var(--ui-space-24, 24px)' } },
            {
              default: () => [
                h('p', locale === 'zh-CN' ? '网页存档演示 · 示例数据' : 'Archive demo · Sample data'),
                h('h2', { style: { maxWidth: '62%', lineHeight: '1.5' } }, sampleTitle),
                h(
                  BButton,
                  {
                    type: 'primary',
                    onClick: () => {
                      visible.value = true;
                    },
                  },
                  { default: () => (locale === 'zh-CN' ? '查看网页存档' : 'Open archive') },
                ),
              ],
            },
          ),
        ]),
      state === 'original' &&
        h(
          'article',
          {
            style: {
              padding: 'var(--ui-space-24, 24px)',
              maxWidth: 'var(--ui-layout-640, 640px)',
              whiteSpace: 'pre-wrap',
              lineHeight: '1.8',
            },
          },
          [h('h2', sampleTitle), h('p', article)],
        ),
      h(BookmarkSnapshotModal, {
        visible: visible.value,
        bookmarkId: 'archive-fixture',
        'onUpdate:visible': (value: boolean) => {
          visible.value = value;
        },
      }),
    ];
  },
});
const pinia = createPinia();
app.use(pinia);
const user = useUserStore(pinia);
user.setUserInfo({ id: 'archive-fixture-user', role: params.get('role') === 'visitor' ? 'visitor' : 'user' });
user.preferences = {
  ...user.preferences,
  theme,
  lang: locale,
  openBookmarkIn: params.get('open') === 'current' ? 'current' : 'newTab',
};
bookmarkStore(pinia).screenWidth = innerWidth;
app.use(router);
app.use(createI18n({ legacy: false, locale, fallbackLocale: 'zh-CN', messages: { 'zh-CN': zhCN, 'en-US': enUS } }));
globalDirect(app);
app.mount('#app');
