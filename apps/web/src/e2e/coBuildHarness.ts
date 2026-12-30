// 隔离夹具：所有共建请求都在发出前拦下，数据只在内存里。
import { AxiosError, type AxiosResponse } from 'axios';
import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import { createRouter, createWebHashHistory, RouterView } from 'vue-router';
import type {
  FeatureRequestCategory,
  FeatureRequestDetail,
  FeatureRequestModerationStatus,
  FeatureRequestProgressStatus,
} from '@/api/featureRequestApi';
import { applyUiDensity } from '@/composables/useUiDensity';
import globalDirect from '@/config/globalDirect';
import request from '@/http/request';
import en from '@/i18n/locales/en-US';
import zh from '@/i18n/locales/zh-CN';
import { bookmarkStore, useUserStore } from '@/store';
import '@/assets/css/index.less';

// 热更新可能换掉已拦截的请求实例，直接整页重载。
import.meta.hot?.on('vite:beforeUpdate', () => location.reload());

const params = new URLSearchParams(location.search);
const role = ['visitor', 'root'].find((item) => item === params.get('role')) || 'user';
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN';
const state = params.get('state') || 'default';
const ACCOUNT = 'co-build-fixture';

let sequence = 0;
const nextId = (prefix: string) => `${prefix}-${++sequence}`;
interface Seed {
  id?: string;
  title: string;
  content?: string;
  category?: FeatureRequestCategory;
  official?: boolean;
  mine?: boolean;
  votes?: number;
  voted?: boolean;
  moderation?: FeatureRequestModerationStatus;
  progress?: FeatureRequestProgressStatus;
  created?: string;
  /** 依次经过的阶段和时间。 */
  steps?: [FeatureRequestProgressStatus, string][];
  replies?: [string, string][];
  scenes?: [string, string][];
}
function seed(input: Seed): FeatureRequestDetail {
  const created = input.created || '2026-11-02T10:00:00.000Z';
  const steps = input.steps || [];
  const last = steps[steps.length - 1];
  const progressStatus = input.progress || last?.[0] || 'evaluating';
  const releasedAt = steps.find(([status]) => status === 'released')?.[1];
  const updateTime = last?.[1] || input.replies?.[input.replies.length - 1]?.[1] || created;
  return {
    id: input.id || nextId('request'),
    title: input.title,
    content: input.content || '整理资料时经常要用到，希望能少点几步，也不容易漏掉。',
    category: input.category || 'experience',
    sourceType: input.official ? 'official' : 'user',
    showIdentity: false,
    moderationStatus: input.moderation || 'published',
    progressStatus,
    developerReply: input.replies?.[input.replies.length - 1]?.[0],
    releaseUrl: releasedAt ? '/updateLogs' : '',
    voteCount: input.votes ?? 0,
    viewerVoted: Boolean(input.voted) && role !== 'visitor',
    viewerIsOwner: Boolean(input.mine) && role === 'user',
    createTime: created,
    updateTime,
    releasedAt,
    updates: [
      {
        id: nextId('update'),
        type: input.official ? 'official_created' : 'submitted',
        actorType: 'submitter' as const,
        createTime: created,
      },
      ...steps.map(([status, time]) => ({
        id: nextId('update'),
        type: status === 'released' ? 'release' : 'status_change',
        toStatus: status,
        actorType: 'developer' as const,
        createTime: time,
      })),
      ...(input.replies || []).map(([content, time]) => ({
        id: nextId('update'),
        type: 'developer_reply',
        actorType: 'developer' as const,
        content,
        createTime: time,
      })),
    ].sort((a, b) => a.createTime.localeCompare(b.createTime)),
    sceneNotes: (input.scenes || []).map(([content, time], index) => ({
      id: nextId('scene'),
      content,
      createTime: time,
      alias: `体验用户 ${index + 1}`,
    })),
  };
}

const released = (title: string, day: string, votes: number, extra: Partial<Seed> = {}) =>
  seed({
    title,
    votes,
    category: 'note',
    official: true,
    created: '2026-05-18T02:00:00.000Z',
    steps: [['released', `${day}T08:00:00.000Z`]],
    ...extra,
  });
let entries: FeatureRequestDetail[] = [
  seed({
    id: 'search-body',
    title: '搜索能找到 PDF 正文和书签保存的网页正文',
    content:
      '现在搜索只能匹配标题和笔记内容，记得文件里的一句话却找不到文件。\n\n### 希望做到\n\n- 云空间里的 PDF 按正文搜索，并显示命中的那一段；\n- 书签保存过的网页正文也能搜到；\n- 结果里标明是标题命中还是正文命中。\n\n第一次整理需要一些时间，可以在后台慢慢完成。',
    category: 'cloud',
    official: true,
    votes: 12,
    created: '2026-11-12T09:39:00.000Z',
    replies: [
      ['先看清楚大家在什么情况下需要，再决定从哪一种文件开始。', '2026-11-20T02:00:00.000Z'],
      ['已经在评估，会先做带文字的 PDF，扫描件放到后面。', '2026-12-08T02:00:00.000Z'],
    ],
    scenes: [
      ['合同都是 PDF 存在云空间，只记得条款里的词，每次要一个个打开找。', '2026-12-09T02:00:00.000Z'],
      ['收藏过一篇讲索引的文章，标题忘了，只记得里面提到「覆盖索引」。', '2026-12-03T02:00:00.000Z'],
    ],
  }),
  seed({
    id: 'tag-batch',
    title: '书签支持一次给多条添加标签',
    content: '集中整理收藏时，要逐条打开书签改标签。希望能先看清会影响哪些书签，再一次改完。',
    category: 'bookmark',
    votes: 9,
    voted: true,
    steps: [['planned', '2026-11-26T02:00:00.000Z']],
  }),
  seed({
    id: 'android-upload',
    title: 'Android App：上传不中断，桌面能直接新建',
    content: '切到后台时上传会停。希望在后台也能传完，并能从桌面直接新建笔记和待办。',
    category: 'other',
    official: true,
    votes: 4,
    steps: [
      ['planned', '2026-11-18T02:00:00.000Z'],
      ['in_progress', '2026-12-10T02:00:00.000Z'],
    ],
  }),
  seed({
    id: 'long-article',
    title: '一键生成公众号长文',
    category: 'ai',
    votes: 3,
    created: '2026-08-07T08:27:00.000Z',
    steps: [['declined', '2026-11-12T09:39:00.000Z']],
    replies: [
      ['评估后暂不考虑。这类功能等待时间较长，效果也不够稳定，近期先把整理和检索做好。', '2026-11-12T09:39:00.000Z'],
    ],
  }),
  released('笔记可以只读分享，也能一次分享整个目录', '2026-12-16', 6, { id: 'released-share' }),
  released('整理中心：重复、失效和未分类的内容集中处理', '2026-12-09', 5, { category: 'experience' }),
  released('浏览器扩展：选中文字直接保存', '2026-11-30', 10, { category: 'bookmark' }),
  released('云空间文件预览支持更多格式和交互模式', '2026-11-12', 6, {
    id: 'released-mine',
    category: 'cloud',
    official: false,
    mine: true,
    voted: true,
    created: '2026-08-10T01:04:00.000Z',
    steps: [
      ['planned', '2026-08-20T02:00:00.000Z'],
      ['in_progress', '2026-09-28T02:00:00.000Z'],
      ['released', '2026-11-12T09:39:00.000Z'],
    ],
    replies: [
      ['先补充 Excel 和代码文件，其余格式按使用情况安排。', '2026-08-20T02:00:00.000Z'],
      ['已经上线，打开文件就能看到新的预览方式。', '2026-11-12T09:39:00.000Z'],
    ],
  }),
  released('标签空间：一个标签下的内容放在一起看', '2026-11-12', 3, { category: 'tag' }),
  released('每日回顾：重新看见以前保存的内容', '2026-10-30', 3, { voted: true }),
  released('笔记支持导出', '2026-10-15', 3, { official: false }),
  released('AI 助手可以完成更多整理操作', '2026-09-20', 5, { category: 'ai' }),
  released('移动端 App 上线', '2026-09-02', 10, { category: 'other' }),
  released('创建笔记时可以选择模板', '2026-07-17', 7),
  released('书签、笔记和文件共用一个回收站', '2026-07-16', 6, { category: 'experience' }),
  released('待处理与待办放在同一处', '2026-06-10', 0, { category: 'experience' }),
];
let privateEntries: FeatureRequestDetail[] = [
  seed({
    id: 'pending-mine',
    title: '笔记里可以直接画流程图',
    content: '整理项目笔记时，经常要在旁边配一张流程图。现在得先在别的工具里画好、截图再贴进来，改一次就要重新截一次。',
    category: 'note',
    mine: true,
    moderation: 'pending_review',
    created: '2026-12-11T07:20:00.000Z',
  }),
  seed({ id: 'hidden-one', title: '测试一下提交', moderation: 'hidden', created: '2026-10-08T07:20:00.000Z' }),
];
if (state === 'long') {
  entries[0].title =
    '希望在手机端、平板和桌面连续整理资料时，能够保留当前分类、筛选条件与阅读位置，返回列表后继续处理还没有完成的内容';
  entries[0].content = 'LongUnbrokenTitleAndLink'.repeat(20);
  entries[4].title = entries[0].title;
}
if (state === 'many') {
  const more = (count: number, build: (index: number) => FeatureRequestDetail) =>
    Array.from({ length: count }, (_, i) => build(i + 1));
  entries.push(
    ...more(6, (i) =>
      seed({
        title: `进行中的建议 ${i}`,
        votes: 20 - i,
        category: 'tag',
        steps: [['planned', '2026-12-01T02:00:00.000Z']],
      }),
    ),
    ...more(45, (i) => released(`更早上线的功能 ${i}`, `2025-${String(12 - (i % 6)).padStart(2, '0')}-10`, i)),
  );
  privateEntries.push(...more(45, (i) => seed({ title: `待审核建议 ${i}`, mine: true, moderation: 'pending_review' })));
}
if (state === 'released') entries = entries.filter((entry) => entry.progressStatus === 'released');
if (state === 'few') entries = entries.slice(0, 1);
if (state === 'empty') entries = [];
if (['few', 'empty'].includes(state)) privateEntries = [];

const calls: { url: string; data: Record<string, any> }[] = [];
const failures = new Set(state === 'error' ? ['/board', '/getPublicDetail'] : []);
const ORDER = ['in_progress', 'planned', 'evaluating', 'released', 'declined'];
const matches = (entry: FeatureRequestDetail, keyword = '') =>
  `${entry.title}${entry.content}${entry.developerReply || ''}`.toLowerCase().includes(keyword.trim().toLowerCase());
const page = (rows: FeatureRequestDetail[], body: Record<string, any>) => {
  const size = body.pageSize || 12;
  const start = ((body.currentPage || 1) - 1) * size;
  return { items: rows.slice(start, start + size), total: rows.length };
};
const GROUPS: Record<string, string[]> = {
  pending: ['pending_review'],
  public: ['published'],
  closed: ['rejected', 'merged', 'hidden'],
};

class Rejection extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function handle(action: string, body: Record<string, any>) {
  const everything = [...entries, ...privateEntries];
  const target = everything.find((entry) => entry.id === body.id);
  const now = new Date().toISOString();
  const add = (type: string, extra: object = {}) =>
    target!.updates.push({ id: nextId('update'), type, actorType: 'developer', createTime: now, ...extra });
  if (action === 'board') {
    const items = entries
      .filter((entry) => entry.moderationStatus === 'published' && matches(entry, body.keyword))
      .sort(
        (a, b) =>
          ORDER.indexOf(a.progressStatus) - ORDER.indexOf(b.progressStatus) ||
          String(b.releasedAt || '').localeCompare(String(a.releasedAt || '')) ||
          b.voteCount - a.voteCount,
      );
    const term = body.keyword?.toLowerCase();
    return {
      items: items.map((item) => {
        if (!term || item.title.toLowerCase().includes(term)) return item;
        const matchReply = !item.content.toLowerCase().includes(term);
        const text = (matchReply ? item.developerReply : item.content) || '';
        return { ...item, matchReply, matchText: text.slice(Math.max(0, text.toLowerCase().indexOf(term) - 10)) };
      }),
    };
  }
  if (action === 'listMine') {
    const mine = [...privateEntries, ...entries].filter((entry) => entry.viewerIsOwner);
    const supported = entries.filter((entry) => entry.viewerVoted && entry.moderationStatus === 'published');
    return {
      ...page(body.scope === 'supported' ? supported : mine, body),
      counts: { mine: mine.length, supported: supported.length },
    };
  }
  if (action === 'admin/list') {
    const rows = everything.filter((entry) => matches(entry, body.filters?.keyword));
    const inGroup = (group: string) => rows.filter((entry) => GROUPS[group].includes(entry.moderationStatus));
    return {
      ...page(inGroup(body.filters.group), body),
      counts: Object.fromEntries(Object.keys(GROUPS).map((group) => [group, inGroup(group).length])),
    };
  }
  if (action === 'create' || action === 'admin/create') {
    const official = action === 'admin/create';
    const entry = seed({
      ...(body as Seed),
      official,
      mine: !official,
      moderation: official ? 'published' : 'pending_review',
      created: now,
    });
    (official ? entries : privateEntries).unshift(entry);
    return { id: entry.id };
  }
  const visible =
    target && (role === 'root' || target.viewerIsOwner || ['published', 'merged'].includes(target.moderationStatus));
  if (!visible) throw new Rejection(404, '建议不存在或尚未公开');
  if (action === 'getPublicDetail')
    return {
      ...target,
      sceneNotes: role === 'root' ? target.sceneNotes : target.sceneNotes.filter((note) => note.alias === ACCOUNT),
      ...(role === 'root' ? { followerCount: target.voteCount } : {}),
    };
  if (action === 'toggleVote') {
    if (['released', 'declined'].includes(target.progressStatus)) throw new Rejection(409, '这条建议已经上线了');
    target.viewerVoted = !target.viewerVoted;
    target.voteCount += target.viewerVoted ? 1 : -1;
    return { voted: target.viewerVoted, voteCount: target.voteCount };
  }
  if (action === 'addSceneNote')
    target.sceneNotes.unshift({ id: nextId('scene'), content: body.content, createTime: now, alias: ACCOUNT });
  else if (action === 'addSubmitterUpdate')
    add('submitter_addition', { content: body.content, actorType: 'submitter' });
  else if (role !== 'root') throw new Rejection(403, '没有操作权限');
  else if (action === 'admin/updateStatus') {
    if (body.reply) add('developer_reply', { content: body.reply });
    if (body.progressStatus !== target.progressStatus)
      add(body.progressStatus === 'released' ? 'release' : 'status_change', { toStatus: body.progressStatus });
    target.progressStatus = body.progressStatus;
    if (body.progressStatus === 'released') target.releasedAt = now;
    if ('releaseUrl' in body) target.releaseUrl = body.releaseUrl;
  } else if (action === 'admin/review') {
    target.moderationStatus = body.moderationStatus;
    add('moderation', { toStatus: body.moderationStatus, content: body.reply });
  } else if (action === 'admin/edit')
    Object.assign(target, { title: body.title, content: body.content, category: body.category });
  else if (action === 'admin/deleteUpdate')
    target.updates = target.updates.filter((update) => update.id !== body.updateId);
  else if (action === 'admin/merge') {
    const merged = entries.find((entry) => entry.id === body.targetRequestId)!;
    Object.assign(target, { moderationStatus: 'merged', mergedTo: { id: merged.id, title: merged.title } });
    add('merged', { toStatus: 'merged' });
  }
  target.updateTime = now;
  return {};
}

request.defaults.adapter = async (config) => {
  const url = config.url || '';
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  calls.push({ url, data: body });
  const respond = (status: number, data: unknown, msg = ''): AxiosResponse => ({
    // 时间与真实接口的格式一致：2026-12-23 19:57:16。
    data: { status, data: JSON.parse(JSON.stringify(data).replace(/T(\d\d:\d\d:\d\d)\.\d{3}Z/g, ' $1')), msg },
    status,
    statusText: '',
    headers: {},
    config,
  });
  const action = url.split('/featureRequest/')[1];
  // 开发者就是 Root 自己时没有可联系的对象。
  if (!action) return respond(200, { userPublicId: role === 'root' ? null : 'developer' });
  // 先取快照再等待，和真实服务一样：响应反映请求到达时的数据。
  const failed = [...failures].find((suffix) => url.endsWith(suffix));
  let result: AxiosResponse;
  if (failed) {
    failures.delete(failed);
    result = respond(500, null, '服务暂时不可用');
  } else
    try {
      result = respond(200, handle(action, body) ?? {});
    } catch (error) {
      if (!(error instanceof Rejection)) throw error;
      result = respond(error.status, null, error.message);
    }
  if (params.has('slow')) await new Promise((resolve) => setTimeout(resolve, Number(params.get('slow')) || 700));
  if (result.status !== 200) throw new AxiosError('fixture', 'ERR_BAD_RESPONSE', config, null, result);
  return result;
};

const pinia = createPinia();
const user = useUserStore(pinia);
user.$patch({ id: role === 'visitor' ? 'visitor-fixture' : ACCOUNT, role, alias: '隔离验收' });
const bookmark = bookmarkStore(pinia);
function syncViewport() {
  bookmark.screenWidth = innerWidth;
  applyUiDensity(params.get('density'), bookmark.isMobileDevice);
  document.documentElement.classList.toggle(
    'light-note-mobile-rendering',
    params.get('renderProfile') === 'mobile' || bookmark.isMobileDevice,
  );
}
document.documentElement.dataset.theme = params.get('theme') === 'night' ? 'night' : 'day';
syncViewport();
window.addEventListener('resize', syncViewport);

const placeholder = (name: string) => ({ render: () => h('p', { 'data-page': name }, name) });
const router = createRouter({
  // 真实的浏览器历史，才能验证返回时恢复位置。
  history: createWebHashHistory(),
  routes: [
    { path: '/co-build', name: 'coBuild', component: () => import('@/view/coBuild/CoBuildPage.vue') },
    { path: '/co-build/:id', name: 'coBuildDetail', component: () => import('@/view/coBuild/CoBuildDetail.vue') },
    ...['/', '/home', '/personCenter', '/updateLogs', '/opinions', '/settings', '/community/chat'].map((path) => ({
      path,
      component: placeholder(path),
    })),
  ],
});
// 桌面留出共享顶部导航的位置，与正式页面的可用高度一致。
const app = createApp({
  render: () =>
    h(
      'div',
      {
        style: {
          height: '100%',
          boxSizing: 'border-box',
          paddingTop: bookmark.isMobile ? 0 : 'var(--ui-layout-60, 60px)',
        },
      },
      h(RouterView),
    ),
});
app.use(pinia);
app.use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zh, 'en-US': en } }));
app.use(router);
globalDirect(app);
const view = params.get('view') || 'board';
if (!location.hash.startsWith('#/co-build'))
  await router.replace(
    view === 'detail'
      ? `/co-build/${params.get('id') || 'search-body'}`
      : `/co-build${view === 'board' ? '' : `?view=${view}`}`,
  );
await router.isReady();
app.mount('#app');
Object.assign(window, {
  coBuildFixture: {
    calls,
    failures,
    router,
    user,
    bookmark,
    entries: () => [...entries, ...privateEntries],
    setDensity: (value: string) => applyUiDensity(value, bookmark.isMobileDevice),
  },
});
