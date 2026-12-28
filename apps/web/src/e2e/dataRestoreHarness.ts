import { createApp, h } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { createI18n } from 'vue-i18n';
import JSZip from 'jszip';
import Settings from '@/view/settings/Settings.vue';
import DataRestoreHost from '@/components/dataRestore/DataRestoreHost.vue';
import request from '@/http/request';
import { bookmarkStore, useUserStore } from '@/store';
import { restoreRequest } from '@/utils/dataRestore/request';
import { contentHash } from '@/utils/dataRestore/content';
import globalDirect from '@/config/globalDirect';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import '@/assets/css/index.less';

// scene：normal / fresh（空账号）/ same（没有差别）/ full（空间不够）/ legacy / unknown / newer / broken；
// fail=1 有一个文件传不上去，fail=many 多项失败，offline=1 断网；hold=compare、run 停在对应的画面；entry=1 只看入口。
const params = new URLSearchParams(location.search);
const scene = params.get('scene') || 'normal';
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN';
document.documentElement.dataset.theme = params.get('theme') === 'night' ? 'night' : 'day';
document.documentElement.classList.toggle('light-note-mobile-rendering', params.get('renderProfile') === 'mobile');

const at = (day: string) => `2026-${day}T02:00:00.000Z`;
const place = new Map<string, string>();
const tree = (kind: string, names: string[]) =>
  names.map((name, sort) => {
    place.set(name, `${kind}-${sort}`);
    return { id: `${kind}-${sort}`, name, parentId: null, sort, createTime: null };
  });
const folders = tree('folder', ['合同', '照片', '健康', '装修', '资料']);
const tags = tree('tag', ['设计', '素材', '工具']);
const note = (title: string, parent = '', type = 'markdown', content = `# ${title}\n\n${title}的正文。`) => ({
  id: `n-${title}`,
  title,
  type,
  content,
  parentId: parent ? `n-${parent}` : null,
  sort: 0,
  top: false,
  tags: [] as string[],
  createTime: at('06-01'),
  updateTime: at('12-18'),
  images: {},
});
const bookmark = (title: string, host: string, tagIds: string[] = []) => ({
  id: `b-${title}`,
  title,
  url: `https://${host}/${encodeURIComponent(title)}`,
  description: '',
  sort: 0,
  top: false,
  tags: tagIds,
  archive: null,
  createTime: at('06-01'),
});
const file = (name: string, folder: string, size: number) => ({
  id: `f-${name}`,
  name,
  type: 'application/octet-stream',
  size: Math.round(size * 1024 * 1024),
  folderId: place.get(folder) || null,
  top: false,
  tags: [],
  path: `文件/${name}`,
  version: `v-${name}`,
  createTime: at('06-01'),
});
const filler = <T>(count: number, make: (index: number) => T) =>
  Array.from({ length: count }, (_, index) => make(index + 1));

const lost = {
  notes: [
    note('洱海环线三天', '旅行'),
    note('《深度工作》读书笔记', '读书'),
    note('租房看房要点'),
    note('每周读一章', '读书'),
    note('面试问题整理', '工作', 'html'),
    note('家庭会议纪要', '', 'html'),
    note('咖啡豆记录', '生活'),
    note('一个特别长的笔记标题，用来确认清单在窄屏里会省略，不会把旁边的位置和大小挤出去', '生活'),
    note('客厅改造草图', '生活', 'drawing', '{"elements":[1]}'),
  ],
  bookmarks: [
    bookmark('CSS 网格布局入门', 'developer.mozilla.org'),
    bookmark('少数派：一份实用的断舍离清单', 'sspai.com'),
    bookmark('大理天气', 'weather.com.cn'),
    bookmark('开源字体合集', 'github.com'),
    bookmark('中国国家图书馆', 'nlc.cn'),
    bookmark('豆瓣读书 Top 250', 'book.douban.com'),
    bookmark('高铁时刻查询', '12306.cn'),
    bookmark('配色灵感', 'coolors.co'),
    bookmark('人像摄影布光基础', 'bilibili.com'),
    bookmark('家常菜做法大全', 'xiachufang.com'),
    bookmark('Excel 函数速查', 'support.microsoft.com'),
    bookmark('骑行路线：洱海西线', 'amap.com'),
    bookmark('租房合同范本', 'gov.cn'),
    bookmark('相机镜头对比', 'dpreview.com'),
  ],
  files: [
    file('租房合同-2026.pdf', '合同', 2.1),
    file('洱海骑行照片.zip', '照片', 8.1),
    file('体检报告.pdf', '健康', 2.9),
  ],
};
const differing = {
  notes: [
    note(
      '2027 年计划',
      '',
      'markdown',
      '把**每周两次**跑步写进日历，坚持到三月再看。读书目标定 24 本，先从书架上的开始。',
    ),
    note('行李清单', '旅行', 'markdown', '随身：身份证、充电宝、降噪耳机、薄外套。托运：换洗衣物、洗漱包、常用药。'),
    note('家常菜谱', '生活', 'html', '<p>番茄牛腩：牛腩焯水后炖 60 分钟，最后放番茄。</p>'),
    note('阳台布置图', '生活', 'drawing', '{"elements":[2]}'),
  ],
  bookmarks: [bookmark('Figma 社区 · 图标和界面模板', 'figma.com', ['tag-0', 'tag-1'])],
  files: [file('装修预算.xlsx', '装修', 0.044)],
};
const nowContent: Record<string, string> = {
  'n-2027 年计划': '把**每周三次**跑步写进日历，坚持到三月再看。读书目标改成 12 本，挑真正想读的。',
  'n-行李清单': '随身：身份证、充电宝。托运：换洗衣物。',
  'n-家常菜谱': '<p>番茄牛腩：牛腩焯水后炖 90 分钟，最后放番茄。</p>',
  'n-阳台布置图': '{"elements":[3]}',
};
const kept = {
  notes: ['旅行', '读书', '工作', '生活']
    .map((title) => note(title))
    .concat(filler(111, (index) => note(`日常记录 ${index}`, '生活'))),
  bookmarks: filler(141, (index) => bookmark(`常用网站 ${index}`, `site${index}.example.com`)),
  files: filler(24, (index) => file(`资料 ${index}.pdf`, '资料', 0.04)),
};
const extra = {
  notes: [
    note('年会流程', '工作', 'html'),
    note('元旦去哪玩'),
    note('新年书单', '读书'),
    note('12 月复盘', '工作'),
    note(''),
  ],
  bookmarks: [
    bookmark('跨年演出安排', 'damai.cn'),
    bookmark('滑雪场开放时间', 'bjski.com.cn'),
    bookmark('年终总结写法', 'zhihu.com'),
    bookmark('手账贴纸', 'xiaohongshu.com'),
    bookmark('Vue 发布说明', 'blog.vuejs.org'),
    bookmark('春运抢票攻略', '12306.cn'),
  ],
  files: [file('年会照片.zip', '照片', 34)],
};
const join = <K extends 'notes' | 'bookmarks' | 'files'>(kind: K, ...groups: any[]) =>
  groups.flatMap((group) => group[kind]);
const saved = {
  notes: join('notes', kept, lost, differing),
  bookmarks: join('bookmarks', kept, lost, differing),
  files: join('files', kept, lost, differing),
};

async function makeBackup() {
  const zip = new JSZip();
  const lines = (rows: unknown[]) => rows.map((row) => JSON.stringify(row)).join('\n');
  if (scene === 'unknown') zip.file('你好.txt', '你好');
  else if (scene === 'legacy') zip.file('笔记/旧备份.html', '<p>旧</p>').file('书签.xlsx', 'x');
  else {
    const manifest = {
      format: 'lightnote-backup',
      version: scene === 'newer' ? 99 : 1,
      createdAt: at('12-20'),
      account: 'a'.repeat(64),
      types: ['notes', 'bookmarks', 'files'],
      missing: [],
    };
    zip.file('恢复数据/manifest.json', JSON.stringify(manifest));
    for (const [name, rows] of Object.entries({ ...saved, tags, folders }))
      zip.file(`恢复数据/${name}.jsonl`, lines(rows));
    for (const item of saved.files) zip.file(item.path, new Uint8Array(item.size));
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return new File([scene === 'broken' ? blob.slice(0, blob.size - 400) : blob], '轻笺备份.zip', {
    type: 'application/zip',
  });
}

// ---------- 假账号：写入后再对比能看到结果 ----------
const account = new Map<string, any>();
const put = (kind: string, item: any, changes = {}) => account.set(`${kind}:${item.id}`, { ...item, ...changes });
if (scene !== 'fresh')
  for (const kind of ['notes', 'bookmarks', 'files'] as const) {
    for (const item of kept[kind]) put(kind, item);
    if (scene === 'same') for (const item of [...lost[kind], ...differing[kind]]) put(kind, item);
    else {
      for (const item of extra[kind]) put(kind, item);
      for (const item of differing[kind])
        put(kind, item, {
          updateTime: at('12-26'),
          ...(kind === 'notes' ? { content: nowContent[item.id] } : {}),
          ...(kind === 'bookmarks' ? { title: 'Figma 社区', tags: ['tag-0'] } : {}),
          ...(kind === 'files' ? { version: 'changed', size: 49152 } : {}),
        });
    }
  }
const rows = (kind: string) => [...account].filter(([key]) => key.startsWith(`${kind}:`)).map(([, item]) => item);
async function inventory() {
  return {
    sameAccount: scene !== 'fresh',
    noteIds: {},
    notes: await Promise.all(
      rows('notes').map(async ({ content, images: _images, createTime: _time, ...item }) => ({
        ...item,
        revision: 1,
        length: content.length,
        hash: await contentHash(content),
      })),
    ),
    bookmarks: rows('bookmarks').map((item) => ({ ...item, archived: false })),
    files: rows('files').map((item) => ({ ...item, trashed: false })),
    tags: scene === 'fresh' ? [] : tags,
    folders: scene === 'fresh' ? [] : folders,
    sharedNoteIds: params.has('share') ? ['n-旅行'] : [],
    space: { quotaBytes: 1024 * 1024 * 512, usedBytes: 1024 * 1024 * (scene === 'full' ? 507 : 188) },
  };
}
const never = new Promise<never>(() => undefined);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let failing = params.get('fail');
let offline = params.has('offline');
let batches = 0;
const calls: string[] = [];
(window as any).restoreHarness = { calls, recover: () => ((failing = null), (offline = false)) };

request.defaults.adapter = async (config) => {
  const url = String(config.url);
  const action = url.split('?')[0].split('/').pop()!;
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};
  let data: any = null;
  if (url.includes('/dataRestore/')) calls.push(action);
  const reply = (value: any, status = 200) => ({
    data: { status, data: value, msg: '' },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  });
  const restore = (kind: string, items: any[]) =>
    items.map((item) => {
      const source = (saved as any)[kind].find((entry: any) => entry.id === item.id);
      if (failing === 'many' && lost[kind as 'notes'].slice(0, 4).some((entry) => entry.id === item.id))
        return { id: item.id, status: 'failed', code: 'RESTORE_FAILED' };
      put(kind, source);
      return { id: item.id, status: item.replace || item.targetId ? 'replaced' : 'added', targetId: item.id };
    });
  if (action === 'summary')
    data = {
      notes: 124,
      bookmarks: 148,
      files: 26,
      fileBytes: 188 * 1024 ** 2,
      filesFit: true,
      lastBackup: {
        at: at('12-20'),
        total: 312,
        types: ['notes', 'bookmarks', 'files'],
        status: 'completed',
        count: 1,
      },
    };
  if (action === 'getUsedSpace') data = { totalSizeMB: 188 };
  if (action === 'compare') {
    if (params.get('hold') === 'compare') return never;
    if (scene === 'request' && !(window as any).restoreHarness.online) throw new Error('offline');
    data = await inventory();
  }
  if (action === 'note-contents')
    data = body.ids.map((id: string) => ({ id, content: account.get(`notes:${id}`).content }));
  if (action === 'structure')
    data = {
      tags: body.tags.map((item: any) => ({ id: item.id, status: 'added', targetId: item.id })),
      folders: body.folders.map((item: any) => ({ id: item.id, status: 'added', targetId: item.id })),
    };
  if (url.includes('/dataRestore/') && ['notes', 'bookmarks'].includes(action)) {
    if (params.get('hold') === 'run' && ++batches > 1) return never;
    await wait(200);
    data = restore(action, body.items);
  }
  // 文件不真的传：换成一个能直接成功或失败的地址。
  if (action === 'prepareManagedUpload') {
    if (offline) throw new Error('offline');
    const broken = failing && body.fileName === '洱海骑行照片.zip';
    data = { uploadUrl: broken ? '/__missing__/upload' : URL.createObjectURL(new Blob()), objectKey: body.fileName };
    if (broken) return reply({ errorCode: 'RESTORE_FAILED' }, 500);
  }
  if (action === 'file') [data] = restore('files', [body.item]);
  if (action === 'trash') {
    const trashed: Record<string, number> = { notes: 0, bookmarks: 0, files: 0 };
    for (const kind of Object.keys(trashed))
      for (const id of body[kind]) if (account.delete(`${kind}:${id}`)) trashed[kind]++;
    data = { trashed };
  }
  return reply(data);
};
// 直传走原生请求，验收页里一律当作成功。
const openRequest = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: any[]) {
  if (String(url).startsWith('blob:')) method = 'GET';
  return (openRequest as any).call(this, method, url, ...rest);
};

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
});
await router.push({ path: '/settings', query: { section: 'export' } });
const app = createApp({
  setup: () => () =>
    h('main', { style: 'width:100%;height:100vh;display:flex;' }, [
      h(Settings, { style: 'width:100%;' }),
      h(DataRestoreHost),
      h('div', {
        id: 'cloud-transfer-downloads',
        style:
          'position:fixed;z-index:20;right:16px;bottom:20px;width:min(372px,calc(100% - 32px));display:grid;gap:10px;',
      }),
    ]),
});
const pinia = createPinia();
app.use(pinia);
app.use(router);
useUserStore(pinia).setUserInfo({
  id: 'restore-acceptance',
  role: 'user',
  preferences: { theme: params.get('theme') || 'day', noteViewMode: 'card' },
});
const bookmarks = bookmarkStore(pinia);
bookmarks.screenWidth = window.innerWidth;
window.addEventListener('resize', () => (bookmarks.screenWidth = window.innerWidth));
app.use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zh, 'en-US': en } }));
app.use(globalDirect);
app.mount('#app');
if (!params.has('entry')) restoreRequest.value = await makeBackup();
document.documentElement.dataset.ready = 'true';
