import './manorPerformanceProbe';
import { createApp, h, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createWebHashHistory, createRouter, RouterView } from 'vue-router';
import { createI18n } from 'vue-i18n';
import { createManor, executeManorCommand, MANOR_VERSION, manorModel as M, MANOR_SPECIES, type ManorContext, type ManorState } from '@lightnote/shared/manor';
import request from '@/http/request';
import { bookmarkStore, useUserStore } from '@/store';
import { applyUiDensity } from '@/composables/useUiDensity';
import { setLocale } from '@/i18n';
import zh from '@/i18n/locales/zh-CN';
import en from '@/i18n/locales/en-US';
import KnowledgeManor from '@/view/manor/KnowledgeManor.vue';
import ManorLoadingState from '@/view/manor/ManorLoadingState.vue';
import BButton from '@/components/base/BasicComponents/BButton.vue';
import AppLayout from '@/view/index.vue';
import '@/assets/css/index.less';
import { createStaticPrewarmScheduler } from '@/utils/staticPrewarm';
import { activeRequestCount } from '@/http/requestActivity';

// Every API request in this page is resolved in memory. No credentials, production DB or providers.
const params = new URLSearchParams(location.search), pinia = createPinia();
if (params.get('prewarm') === 'true') performance.setResourceTimingBufferSize(3000);
setActivePinia(pinia);
const user = useUserStore(pinia), bookmark = bookmarkStore(pinia);
user.$patch({ id: 'manor-fixture-a', role: params.get('role') === 'visitor' ? 'visitor' : params.get('role') === 'user' ? 'user' : params.get('role') === 'test' ? 'test' : 'root', adminContext: null });
const preferencesKey = (id: string) => `manor-live-preferences:${params.get('case') || 'default'}:${id}`;
const fixturePreferences = (id: string) => JSON.parse(localStorage.getItem(preferencesKey(id)) || '{}');
user.$patch({ preferences: fixturePreferences(user.id) });
bookmark.screenWidth = innerWidth;
// 隔离页不挂载 App.vue，旋转时也要更新宿主的布局及浮层历史。
window.addEventListener('resize', () => {
  bookmark.screenWidth = innerWidth;
  bookmark.screenHeight = innerHeight;
});
const mobile = params.get('renderProfile') === 'mobile' || bookmark.isMobile;
// Prewarm proof requires a production build, which supplies the entry-bound manifest.
const prewarmScheduler = params.get('prewarm') === 'true'
  ? createStaticPrewarmScheduler({ entryUrl: import.meta.url, mobile: () => mobile }) : undefined;
window.addEventListener('pagehide', () => prewarmScheduler?.dispose(), { once: true });
document.documentElement.classList.toggle('light-note-mobile-rendering', mobile);
document.documentElement.dataset.theme = params.get('theme') === 'night' ? 'night' : 'day';
applyUiDensity(params.get('density') === 'compact' ? 'small' : params.get('density') === 'comfortable' ? 'large' : 'standard', mobile);
const locale = params.get('locale') === 'en-US' ? 'en-US' : 'zh-CN'; setLocale(locale);
const account = ref(user.id), balance = ref(60), requests = ref(0);
const trace = ref('');
let loseResponse = false, concurrentNext = false;
const clock = Date.parse('2026-10-24T02:00:00Z');
// 普通截图使用固定时间。抛竿和设施验收使用连续时间，跨刷新保留进度。
const clockKey = 'manor-cast-clock:' + params.get('scenario');
let castStart = Number(sessionStorage.getItem(clockKey));
function startClock() {
  if (!castStart) sessionStorage.setItem(clockKey, String(castStart = Date.now()));
}
const now = () => new Date(clock + (castStart ? Date.now() - castStart : 0));
const qualityRoll = new Map([['reel-rare', .8], ['reel-epic', .95], ['reel-legend', .999]]).get(params.get('scenario') || '');
const saves = new Map<string, { state: ManorState; revision: number; receipts: Map<string, { result: unknown; hash: string }> }>();
const fixtureKey = () => `manor-fixture:${params.get('scenario') || 'garden'}:${user.id}`;
const persist = () => {
  const save = saves.get(user.id);
  if (save) sessionStorage.setItem(fixtureKey(), JSON.stringify({ ...save, receipts: [...save.receipts] }));
};
const ctx = (points: number): ManorContext & { random: () => number } => ({
  now: now(), points, calendar: { dayKey: '20261024', weekKey: '202643', utcOffsetMinutes: 480 },
  supplyEligibility: params.get('scenario') === 'guide-rewards' ? { 'streak-7': true, 'streak-100': true, 'week-all': true } : {},
  dailyDone: [true, true, params.get('scenario')?.startsWith('daily-') || false], random: () => params.get('scenario') === 'fishing-pity' ? .999 : (qualityRoll ?? 0),
});
const get = () => {
  if (!saves.has(user.id)) {
    const stored = sessionStorage.getItem(fixtureKey());
    if (stored) {
      const save = JSON.parse(stored);
      if (save.state.version === MANOR_VERSION) {
        saves.set(user.id, { ...save, receipts: new Map(save.receipts) });
        return saves.get(user.id)!;
      }
    }
    let state = createManor(ctx(user.id.endsWith('b') ? 20 : 60));
    if (params.get('scenario') !== 'first' && user.id.endsWith('a')) {
      state = executeManorCommand(state, { action: 'adopt', args: [] }, ctx(320)).state;
      state.xp = M.RULES.levels[7] + 40; state.guide = null; state.water = 30;
      state.seeds = { radish: 3, carrot: 2, tomato: 1, corn: 2 };
      for (const kind of ['clown', 'blue', 'moonjelly']) M.addFish(state, kind);
      M.place(state, 1, 0, MANOR_SPECIES);
      M.plant(state, 0, 'carrot'); M.water(state, [0]);
      M.plant(state, 1, 'tomato'); M.water(state, [1]);
      state.plots[0].next = state.now - 1;
      state.plots[1].next = state.now - 1;
      state.wallet = 320;
      if (qualityRoll) { state.firstCastDone = true; state.emptyCastStreak = M.RULES.pityCasts - 1; }
      if (params.get('scenario') === 'cast-pending') {
        startClock();
        state = executeManorCommand(state, { action: 'beginCast', args: ['bait'] }, ctx(320)).state;
      }
      if (params.get('scenario') === 'guide-fish') { state.guide = null; state.discoveryGuide = 'fish'; state.fish = []; state.fishSlots = Array.from({length:M.RULES.farmSlots},()=>null); }
      if (params.get('scenario') === 'guide-observe') { state.discoveryGuide = 'observe'; state.firstCastDone = true; }
      if (params.get('scenario') === 'claimed') { state.xp=M.RULES.levels[1]+38;M.claimAllLevelRewards(state); }
      if (params.get('scenario') === 'journal') {
        // 10 月 24 日为第 48 天，按游戏规则产生收支与设施记录。
        state.startedDayKey = '20260907';
        state.clockOrigin = Number(state.clockOrigin) - 47 * 86_400_000;
        const day = (n: number) => { state.calendarDay = n; state.now = n * 24 + 10; };
        state.wallet = 849;
        state.xp = M.RULES.levels[11] + 40;
        state.crops = { carrot: 12, tomato: 5, radish: 6, pea: 3, blueberry: 2 };
        state.cropDex = {
          carrot: {first:4,count:12}, tomato: {first:9,count:5}, radish: {first:1,count:6},
          pea: {first:48,count:3}, blueberry: {first:48,count:2}, strawberry: {first:48,count:1},
        };
        state.firstCastDone = true;
        state.discoveryGuide = null;
        day(45);
        M.buySeed(state, 'radish', 3);
        day(46);
        M.sellCrop(state, 'carrot', 4);
        M.buyFacility(state, 'beehive');
        day(47);
        M.buyBait(state, 1);
        M.sellCrop(state, 'radish', 6);
        M.buySeed(state, 'strawberry', 1);
        M.claimLevelReward(state, 10);
        day(48);
        M.sellCrop(state, 'tomato', 5);
        M.buyPurifier(state);
        M.sellCrop(state, 'carrot', 8);
        M.addFish(state, 'whale');
      }
      if (params.get('scenario') === 'growth') {
        state.xp = M.RULES.levels[11] + 368;
        state.water = 35;
        for (const level of M.pendingLevelRewards(state)) {
          if (level !== 10 && level !== 12) M.claimLevelReward(state, level);
        }
        const sea = Object.keys(MANOR_SPECIES).filter(key => MANOR_SPECIES[key].water === 'sea');
        const known = state.discoveries as Record<string, number>;
        for (const key of sea.slice(0, M.COLLECTIONS.coast.target)) known[key] ??= M.day(state);
        state.cropDex = Object.fromEntries(['carrot', 'tomato', 'radish', 'corn', 'strawberry'].map(key => [key, {first:1, count:1}]));
        M.claimCollection(state, 'harvest', MANOR_SPECIES);
      }
      if (params.get('scenario') === 'fishing-pity') { state.firstCastDone=true;state.bait=M.RULES.pityCasts-M.RULES.dailyFree; }
      if (params.get('scenario') === 'pickups') { state.birdSeedDay=M.day(state);state.birdSeedPickedDay=null; }
      if (params.get('scenario') === 'wildlife') {
        // 用正式收获规则生成可补水的复收番茄。访客沿用正式场景的时机与概率。
        state.discoveryGuide = null;
        state.firstCastDone = true;
        state.birdSeedDay = M.day(state);
        state.birdSeedPickedDay = null;
        M.harvest(state, [1]);
        state.seeds.sunflower = 1;
        M.plant(state, 2, 'sunflower');
        M.water(state, [2]);
        state.plots[2].next = state.now - 1;
      }
      if (params.get('scenario') === 'sync') {state.birdSeedDay=M.day(state);state.birdSeedPickedDay=null;(state.fertilizers as Record<string,number>).rabbit=1;}
      // 三项都已完成。daily-legacy 用迁移后保留的 v5 已领 25 滴验证降档；daily-partial 只剩 2 滴容量。
      if (params.get('scenario')?.startsWith('daily-')) {
        state.dailyDone=[true,true,true];
        if (params.get('scenario') === 'daily-legacy') {state.water=35;state.dailyWaterClaims=[25,0,0];}
        if (params.get('scenario') === 'daily-partial') state.water = M.RULES.waterCap - 2;
        if (params.get('scenario') === 'daily-claimed') {state.water=10;M.claimAllDailyWater(state);}
      }
      if (params.get('scenario') === 'atlas-empty') {
        state.discoveries={};state.cropDex={};state.fish=[];state.fishSlots=Array.from({length:M.RULES.farmSlots},()=>null);
        state.firstCastDone=true;state.firstCompanionPending=null;state.discoveryGuide=null;
      }
      if (params.get('scenario') === 'atlas-known') state.cropDex={carrot:{first:1,count:1}};
      if (params.get('scenario') === 'hive-pollen') {
        M.buyFacility(state,'beehive');state.crops={lavender:2,sunflower:1,rosemary:2};
        state.plots[1].next=state.now+6;
      }
      if (params.get('scenario') === 'facilities') {
        // 保留正式生产时长，进入时这批鱼饵仅剩 20 秒。刷新后也能检查离线完成的展示。
        const current = state.now;
        state.xp = M.RULES.levels[12] + 40;
        state.wallet = 1200;
        state.discoveryGuide = null;
        state.firstCastDone = true;
        state.now = current - 25;
        M.buyPurifier(state);
        for (const key of ['workshop', 'composter', 'beehive']) M.buyFacility(state, key);
        state.now = current - M.FACILITY_RULES.craftHours + 20 / 3600;
        state.crops = { lavender: 1, tomato: 2 };
        state.bait = 2;
        M.refillPollen(state, 'lavender');
        M.startCraft(state, 'fruit', 2);
        state.now = current;
        state.water = 60;
        state.plots[1].next = current + 5; // 留一株生长期番茄供授粉。
        for (const [i, key] of [[2, 'tomato'], [3, 'lavender']] as const) {
          state.seeds[key] = 1;
          M.plant(state, i, key);
          M.water(state, [i]);
          Object.assign(state.plots[i], { done: M.CROPS[key].harvests - 1, next: current - 1 });
        }
        startClock();
      }
      if (['crops','compost'].includes(params.get('scenario') || '')) {
        state.xp=M.RULES.levels[19]+40;state.water=60;state.plots=M.create().plots;
        const keys=['pea','potato','cucumber','rosemary','watermelon','grape','tea'];
        for(const [i,key] of keys.entries()) {
          state.seeds[key]=3;M.plant(state,i,key);M.water(state,[i]);
          state.plots[i].next=state.now-1;state.cropDex[key]={first:1,count:1};
        }
      }
      if (params.get('scenario') === 'fert-ready') (state.fishSlots as Array<{started:number}>)[0].started-=M.RULES.productionHours;
      if (params.get('scenario') === 'compost') {
        M.buyFacility(state,'composter');
        (state.composter as {stock:number}).stock=1;
      }
      if (params.get('scenario') === 'v8-crops') {
        state.xp = M.RULES.levels[M.RULES.levels.length - 1];
        state.wallet = 1200;
        state.discoveryGuide = null;
        state.firstCastDone = true;
        state.water = M.RULES.waterCap;
        state.plots = M.create().plots;
        const keys = ['rice', 'greenbean', 'okra', 'kumquat', 'redcabbage', 'peanut', 'zucchini', 'dragonfruit', 'pineapple', 'cotton'];
        state.seeds = Object.fromEntries(keys.map(key => [key, 3]));
        for (const [i, key] of keys.slice(0, 6).entries()) {
          M.plant(state, i, key);
          M.water(state, [i]);
          const elapsed = M.CROPS[key].first * (i < 4 ? 1 : 0.6);
          Object.assign(state.plots[i], { planted: state.now - elapsed, watered: state.now - elapsed,
            next: state.now + M.CROPS[key].first - elapsed });
        }
      }
      if (params.get('scenario') === 'market') {
        state.xp = M.RULES.levels[9] + 40;
        state.wallet = 1200;
        state.firstCastDone = true;
        state.discoveryGuide = null;
        state.crops = { radish: 7, tomato: 3, lavender: 2, corn: 5, carrot: 4, strawberry: 6 };
        for (const kind of ['blue', 'pearl', 'guppy', 'neon', 'angel', 'moonjelly']) M.addFish(state, kind);
        for (const kind of ['clown', 'betta']) M.sell(state, M.addFish(state, kind).id, MANOR_SPECIES);
      }
      if (params.get('scenario') === 'art') {
        for (const kind of Object.keys(MANOR_SPECIES)) {
          const fish = M.addFish(state, kind);
          if (kind === 'sanddollar') state.firstCompanionPending = fish.id;
        }
        state.firstCastDone = true;state.discoveryGuide = null;
      }
    }
    saves.set(user.id, { state, revision: 0, receipts: new Map() });
    persist();
  }
  return saves.get(user.id)!;
};
const snapshot = (result?: unknown) => {
  const save = get(); balance.value = save.state.wallet;
  const state = structuredClone(save.state);
  delete state.castDraw;
  if (state.casting || params.get('scenario') === 'facilities') state.now = (now().getTime() - Number(state.clockOrigin)) / 3600000;
  return { version: params.get('serverVersion') || MANOR_VERSION, revision: save.revision, state, result,
    leaderboardAvailable: params.has('leaderboard'),
    runtime: {mode:params.get('maintenance')==='1'?'maintenance':'open',message:'庄园维护中，已有进度与资源保留。',revision:1},
    quests: ['checkin','daily_note','daily_bookmark'].map((key,index)=>({key,done:ctx(balance.value).dailyDone![index]})) };
};
let preferenceWrites = 0;
request.defaults.adapter = async config => {
  requests.value++;
  const requestOwner = user.id;
  const path = new URL(config.url || '', 'http://fixture.invalid').pathname;
  const delay = Number(params.get(path.endsWith('/user/saveUserInfo') ? 'preferenceDelay' : path.endsWith('/manor') ? 'manorDelay' : path.endsWith('/me') || path.endsWith('/inventory') ? 'balanceDelay' : 'apiDelay') || 0);
  if (delay > 0) await new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject({ code: 'ERR_CANCELED', config }); };
    const timer = setTimeout(() => { config.signal?.removeEventListener?.('abort', abort); resolve(); }, Math.min(30_000, delay));
    if (config.signal?.aborted) abort(); else config.signal?.addEventListener?.('abort', abort, { once: true });
  });
  trace.value = path;
  let data: unknown;
  if (path.endsWith('/user/saveUserInfo')) {
    const input = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    preferenceWrites++;
    if (params.has('failPreferenceSave') && preferenceWrites === 1) data = { status: 500, msg: '夹具模拟保存失败' };
    else {
      localStorage.setItem(preferencesKey(requestOwner), input.preferences);
      data = { status: 200, data: {} };
    }
  } else if (path.endsWith('/manor/commands')) {
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    trace.value = `command:${body.action}`;
    const save = get(), prior = save.receipts.get(body.requestId), hash = JSON.stringify([body.action, body.args]);
    if(concurrentNext&&!prior) {
      concurrentNext=false;
      save.state=executeManorCommand(save.state,{action:'pickPoop',args:[]},ctx(save.state.wallet)).state;
      save.revision++;persist();
    }
    if (prior) data = prior.hash === hash ? { status: 200, data: { ...snapshot(prior.result), replayed: true } } : { status: 409, data: { code: 'MANOR_REQUEST_CONFLICT' } };
    else if(params.get('maintenance')==='1'&&body.action!=='resolveCast')data={status:423,data:{code:'MANOR_MAINTENANCE'}};
    else if (body.revision !== save.revision) data = { status: 409, data: { code: 'MANOR_REVISION_CONFLICT' } };
    else {
      if (body.action === 'beginCast') startClock();
      const next = executeManorCommand(save.state, body, ctx(save.state.wallet));
      save.state = next.state; save.revision++; save.receipts.set(body.requestId, { result: next.result, hash });
      persist();
      data = { status: 200, data: snapshot(next.result) };
      if (loseResponse) { loseResponse = false; throw { code: 'ERR_NETWORK', config, message: 'Network Error' }; }
    }
  } else if (path.endsWith('/manor')) data = { status: 200, data: snapshot() };
  else if (path.endsWith('/me')) data = { status: 200, data: { level: 1, points: get().state.wallet, features: { manor: params.get('feature') !== 'off' && ['root', 'test'].includes(user.role) } } };
  else if (path.endsWith('/inventory')) data = { status: 200, data: { assets: { points: get().state.wallet }, items: [] } };
  else data = { status: 200, data: {} };
  return { data, status: 200, statusText: 'OK', headers: {}, config };
};
const originalFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (new URL(url, location.href).pathname.startsWith('/api/'))
    return Promise.resolve(new Response('', { status: 503 }));
  return originalFetch(input, init);
};
const Entry = params.get('entry') === 'true' ? (mobile
  ? (await import('@/components/mobile/MobileTopBar.vue')).default
  : (await import('@/components/home/navigation/RightArea.vue')).default) : null;
const fixtureRoutes = [
  { path: '/knowledge-manor', name: 'knowledgeManor', component: KnowledgeManor },
  { path: '/app', component: { render: () => Entry ? h('div', { style: { position:'relative', minHeight:'var(--ui-control-56, 56px)' } }, [h(Entry)]) : h('section', [h('p', '已返回轻笺 · 隔离夹具'), h(BButton, {onClick:()=>router.push('/knowledge-manor')}, ()=> '进入庄园'), ...(params.has('reminders') ? [h(BButton, {onClick:()=>router.push({path:'/settings',query:{section:'notification'}})}, ()=>'通知设置（夹具）')] : [])]) } },
  { path: '/settings', component: () => import('@/view/settings/Settings.vue') },
  { path: '/growth', component: { render: () => h('p', '成长中心 · 隔离夹具') } },
  { path: '/bookmarks', component: { render: () => h('p', '书签模块已就绪 · 隔离夹具') } },
  { path: '/home', component: { render: () => h('p', '书签模块已就绪 · 隔离夹具') } },
  { path: '/workbenches', component: { render: () => h('p', '工作台已就绪 · 隔离夹具') } },
];
const router = createRouter({ history: params.get('history') === 'browser' ? createWebHashHistory() : createMemoryHistory(), routes: params.get('shell') === 'true'
  ? [{ path: '/', component: AppLayout, children: fixtureRoutes }]
  : fixtureRoutes });
if (params.get('shell') === 'true') {
  // The desktop navigation imports the application router directly. Keep those
  // clicks inside this fixture's memory routes, like the injected scene router.
  const navigationRouter = (await import('@/router')).default;
  navigationRouter.push = router.push.bind(router);
  navigationRouter.replace = router.replace.bind(router);
}
let stopPrewarm: (() => void) | undefined;
const navigationProof = ref('');
async function fixtureNavigate(path: string, event: MouseEvent) {
  const started = event.timeStamp;
  await router.push(path);
  navigationProof.value = JSON.stringify({ path, elapsedMs: Math.max(0, Math.round(performance.now() - started)), activeRequests: activeRequestCount() });
}
router.beforeEach(() => { stopPrewarm?.(); stopPrewarm = undefined; });
if (params.get('prewarm') === 'true') router.afterEach(() => {
  if (!mobile && router.currentRoute.value.path !== '/knowledge-manor' && user.role === 'root' && params.get('feature') !== 'off') stopPrewarm = prewarmScheduler?.submit({ groups: ['manor.desktop'], priority: 4 });
});
if (params.get('history') === 'browser') await router.push('/bookmarks');
await router.push(Entry ? '/app' : params.get('scenario') === 'growth' ? '/knowledge-manor?panel=daily' : '/knowledge-manor');
createApp({ render: () => h('div', { style: { height: '100%', display: 'flex', flexDirection: 'column' } }, [
  params.get('navigation') === 'true' ? h('nav', { 'aria-label': '隔离导航验收' }, [
    h('button', { onClick: (event: MouseEvent) => fixtureNavigate('/app', event) }, '首页'), h('button', { onClick: (event: MouseEvent) => fixtureNavigate('/bookmarks', event) }, '书签'),
  ]) : null,
  params.get('navigation') === 'true' ? h('output', { id: 'manor-navigation-proof', hidden: true }, navigationProof.value) : null,
  params.get('controls') === 'hidden' ? null : h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', background: '#fff', color: '#222' } }, [
    h('strong', `隔离验收 ${account.value} · ${balance.value} 积分 · ${requests.value} 请求`),
    h('span', `${trace.value} · casting:${String(get().state.casting)} · first:${String(get().state.firstCompanionPending)} · guide:${String(get().state.discoveryGuide)}`),
    h('button', { onClick: () => { const id = user.id.endsWith('a') ? 'manor-fixture-b' : 'manor-fixture-a'; user.$patch({ id, preferences: fixturePreferences(id) }); account.value = user.id; } }, '切换账号'),
    h('button', { onClick: () => { loseResponse = true; } }, '下次回包丢失'),
    params.get('sync') === 'true' ? h('button', { onClick: () => {concurrentNext=true;} }, '下一操作模拟并发') : null,
    params.get('sync') === 'true' ? h('button', { onClick: () => {
      // Another device updates the fixture's server save; the scene receives
      // nothing until its normal authenticated GET calibration.
      const save = get();
      const next = executeManorCommand(save.state, { action: 'pickPoop', args: [] }, ctx(save.state.wallet));
      save.state = next.state;save.revision++;persist();
      trace.value = '另一设备已拾取兔子肥料';
    } }, '另一设备拾取兔子肥料') : null,
    params.get('sync') === 'true' ? h('button', { onClick: () => {
      const save=get();save.state=executeManorCommand(save.state,{action:'pickBirdSeed',args:[]},ctx(save.state.wallet)).state;
      save.revision++;persist();trace.value='另一设备已拾取种子';
    } }, '另一设备拾取种子') : null,
    params.get('sync') === 'true' ? h('button', { onClick: () => {
      const save=get();save.state=executeManorCommand(save.state,{action:'buySeed',args:['radish',1]},ctx(save.state.wallet)).state;
      save.revision++;persist();trace.value='另一设备已购买种子';
    } }, '另一设备购买种子') : null,
  ]), h('div', { style: { flex: '1', minHeight: '0' } }, [params.get('loadingPreview') === 'true'
    ? h(ManorLoadingState, { progress: Number(params.get('loadingProgress') || 0) }) : h(RouterView)]),
]) }).use(pinia).use(createI18n({ legacy: false, locale, messages: { 'zh-CN': zh, 'en-US': en } })).use(router).mount('#app');
if (params.get('prewarm') === 'true') {
  const proof = document.createElement('pre'); proof.id = 'manor-prewarm-proof'; proof.hidden = true; document.body.append(proof);
  setInterval(() => {
    const connection=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
    proof.textContent = JSON.stringify({ activeRequests: activeRequestCount(), role:user.role, visibility:document.visibilityState, online:navigator.onLine,
      connection:connection?{saveData:connection.saveData,effectiveType:connection.effectiveType}:null,
      resources: performance.getEntriesByType('resource').filter(entry => entry.name.includes('/manor/')).map(entry => new URL(entry.name).pathname) });
  }, 250);
}
