/* Confirmed manor renderer. Account mutations go through manor-live.js and the authenticated host. */
// An already-open page may request this UI after a release, with the previous
// classic runtime still in memory. Keep that page's artwork adapter compatible.
if(!FarmArt.html)FarmArt.html=markup=>typeof GardenStartup!=="undefined"&&GardenStartup.html?GardenStartup.html(markup):markup;
// 跨版本打开的旧场景可能还没有住客模块，不影响其他功能或自动改变住客。
const residentPanel = typeof GardenResidents === "undefined" ? null : GardenResidents;
function openResidents(incoming, slot) {
  if (residentPanel) residentPanel.open(incoming, slot);
  else toast("养鱼舱已更新，请刷新庄园后再管理住客");
}
const M = GardenModel,
  R = M.RULES;
const $ = (s) => document.querySelector(s);
const esc = (s) =>
String(s).replace(
  /[&<>"']/g,
  (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
  c]

);
let state = M.create("garden", FISH),
  scene = "garden",
  view = "tree",
  // 轻笺自身的深浅主题；庄园是沉浸式白天场景，进庄园时固定浅色，离开后恢复
  userTheme = "light",
  previousFocus = null,
  previousAction = null,
  toastTimer,
  exitArmedUntil = 0,
  atlasFilter = "all",
  catchResult = null,
  fishingPhase = "idle",
  productionTab = "farm",
  productionOpener = null;
const atlasPositions = new Map();
const manorIcons = document.getElementById("manor-icon-assets") ? JSON.parse(document.getElementById("manor-icon-assets").textContent) : null;
// Preferred bait is restored from the authenticated account save.
// 场景标定与舞台在 farm-calibration.js、farm-stage.js
const farmFish = (slot) => M.farmFish(state, slot);
const fertilizerArt = (kind = "eco") => FarmArt.fertilizer(kind);
const duration = (h) => {
  const m = Math.max(0, Math.ceil(h * 60));
  return m === 0 ?
  "已成熟" :
  m < 60 ?
  `${m} 分钟` :
  `${Math.floor(m / 60)}h${m % 60 ? " " + m % 60 + "m" : ""}`;
};
const shortDuration = (h) => {
  const m = Math.max(1, Math.round(h * 60));
  return m < 60 ? `${m} 分钟` : m % 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m / 60} 小时`;
};
const clockTime = (hours) => {
  const s = Math.max(0, Math.ceil(hours * 3600));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].
  map((v) => String(v).padStart(2, "0")).
  join(":");
};
const timeLabel = () =>
`第 ${M.day(state)} 天 · ${String(Math.floor(state.now % 24)).padStart(2, "0")}:${String(Math.floor(state.now % 1 * 60)).padStart(2, "0")}`;
const ripeCount = () => FarmUI.plotsIn("ripe").length;
const isMobileView = () => document.documentElement.classList.contains("light-note-mobile-rendering");
function setManorArea(area, { keepAreaTravel = false } = {}) {
  if (!isMobileView()) return;
  if (FarmStage.cal().area === area) return;
  if (state.casting) {toast("收好这一竿，再去另一个区域");return;}
  FarmStage.setArea(area);
  // 切换只重建视图，不重建模型；计时、背包与资源由同一个 state 持有。
  render({ keepAreaTravel });
  announce(area === "bay" ? "已到海湾，海钓与养鱼舱在这里" : "已回到菜园，作物一直在生长");
}
function navigateManorArea(area) {
  if (!isMobileView() || FarmStage.cal().area === area) return;
  if (state.casting) return toast("收好这一竿，再去另一个区域");
  const session = state;
  return GardenArea.travel(FARM_CAL[area === "bay" ? "mobileBay" : "mobileGarden"], {
    valid: () => view === "tree" && isMobileView() && state === session && !state.casting,
    commit: () => setManorArea(area, { keepAreaTravel: true }),
    failed: () => toast("区域图片暂未准备好 · 请再点一次路牌"),
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    focus: `[data-action="area-${area === "bay" ? "garden" : "bay"}"]`
  });
}
const fertTotal = () =>
Object.values(state.fertilizers).reduce((a, b) => a + b, 0);
const farmReady = () =>
state.fishSlots.reduce((n, x) => n + M.production(state, x).ready, 0);
// 已入住（产肥位 + 观赏位）的生物
const activeFishIds = () => [...state.fishSlots, ...state.showSlots].map((x) => x?.fishId);
const isCreature = (kind) => !FISH[kind]?.fertilizer;
const coinSprite = FarmArt.ui("coin", "res-icon");
const remainingCasts = () => Math.max(0, M.dailyCastLimit(state) - state.freeUsed);
const qClass = (q) =>
q === "传说" ?
"legend" :
q === "珍稀" ?
"precious" :
q === "稀有" ?
"rare" :
"";
const fishSize = (k) =>
FISH[k].size >= 100 ? `${FISH[k].size / 100} m` : `${FISH[k].size} cm`;
const TANK_NAMES = { normal: "养鱼舱", large: "养鱼舱", ocean: "养鱼舱" };
const tankLabel = () => TANK_NAMES[M.tankSize(state, FISH)];
// 舱体尺寸由档位决定：CSS 用 --tank-k 放大高度、--tank-aspect 决定宽度，和舱内鱼的缩放同源
function tankStyle() {
  const { k, aspect } = tankShape(M.tankSize(state, FISH));
  return `--tank-k:${k};--tank-aspect:${aspect.toFixed(4)}`;
}
const tankHash = () => activeFishIds().join("-") + "|" + tankShape(M.tankSize(state, FISH)).aspect.toFixed(3);
function toast(text, { duration } = {}) {
  clearTimeout(toastTimer);
  $("#toast").textContent = text;
  $("#toast").hidden = false;
  positionFeedback();
  toastTimer = setTimeout(() => $("#toast").hidden = true, duration || (text.length > 28 ? 3400 : 2200));
}
function confirmManorExit() {
  if (Date.now() > exitArmedUntil) {
    exitArmedUntil = Date.now() + 3000;
    toast("再次返回退出庄园", { duration: 3000 });
    return false;
  }
  exitArmedUntil = 0;
  return true;
}
function requestManorExit(button) {
  if (!confirmManorExit()) return;
  if (button) button.disabled = true;
  toast("正在返回轻笺…");
  GardenLive.exit().catch(() => { if (button?.isConnected) button.disabled = false; toast("暂时未能返回，请再试一次"); });
}
function positionFeedback() {
  const hud = $("#gameHud"),garden = $(".garden-scene"),mode = $("#farmToolMode");
  const top = Math.max(12, (hud?.getBoundingClientRect().bottom || $(".prototype-lab")?.getBoundingClientRect().bottom || 0) + 8);
  if (mode && garden) mode.style.top = `${top - garden.getBoundingClientRect().top}px`;
  // 所有提示统一放在 HUD 下方居中，不随弹框或场景换位；工具模式条出现时排在它下面
  const feedback = $("#toast");
  const density = typeof getComputedStyle === "function" ? parseFloat(getComputedStyle(feedback).getPropertyValue("--d")) || 1 : 1;
  feedback.style.top = `${top + (mode && !mode.hidden ? mode.getBoundingClientRect().height + 6 * density : 0)}px`;
}
function announce(text) {
  $("#announce").textContent = text;
}
function pageHead(
title = "知识庄园",
sub = "每一点知识积累，都在这里慢慢长大。")
{
  return `<div class="page-heading"><div class="page-title"><h1>${title}</h1><p>${sub}</p></div><button class="text-button" data-action="rules">照料说明 ↗</button></div>`;
}

function toolSprite(kind) {
  return `<span class="game-sprite sprite-${kind}" aria-hidden="true"></span>`;
}
function resPill(action, res, icon, value, label) {
  return `<button class="res-pill" data-action="${action}" data-res="${res}" aria-label="${label} ${value}"><span class="res-icon">${icon}</span><b data-res-value="${res}">${value}</b><small>${label}</small></button>`;
}
function tankIcon() {
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="12" width="36" height="26" rx="5" fill="#bfeaf2" stroke="#5aa6b8" stroke-width="2.5"/><path d="M7 20h34" stroke="#ffffff" stroke-width="2" opacity=".7"/><path d="M15 29c3-4 8-4 11 0-3 4-8 4-11 0Zm11 0 5-3v6Z" fill="#f08a3c"/><rect x="10" y="38" width="28" height="4" rx="2" fill="#c9b48c"/></svg>`;
}
// 电脑端快捷键沿用常见游戏键位：B 背包、P 商店、C 图鉴（Collection）、J 任务（Journal）。
// 按物理键位匹配，中文输入法开着也能用；面板开着时同键收起、异键切换。
const HOTKEYS = [
{ code: "KeyB", key: "B", action: "bag", name: "背包", shown: (d) => d.dataset.family === "inventory-dialog", open: () => FarmUI.bagDialog(state.discoveryGuide === "place" ? "fish" : undefined, null) },
{ code: "KeyP", key: "P", action: "stall", name: "商店", shown: (d) => d.dataset.family === "farm-shop-dialog", open: () => FarmUI.shopDialog() },
{ code: "KeyC", key: "C", action: "atlas", name: "图鉴", shown: (d) => d.dataset.family === "atlas-dialog" || !!d.querySelector('.dialog-close[data-dialog-back="atlas"]'), open: () => atlasDialog() },
{ code: "KeyJ", key: "J", action: "daily", name: "每日任务", shown: (d) => d.dataset.syncView === "daily", open: () => dailyDialog() }];

const hotkeyOf = (action) => HOTKEYS.find((h) => h.action === action)?.key;
function manorHotkey(e) {
  const hotkey = HOTKEYS.find((h) => h.code === e.code);
  if (!hotkey || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return false;
  if (view !== "tree" || e.target.closest?.("input,textarea,select,[contenteditable]")) return false;
  // 引导、抛竿和收获展示期间点击也不响应这些入口，按键保持一致
  if (!state.adopted || state.guide || state.casting || $(".catch-reveal")) return false;
  e.preventDefault();
  if (!$("#modal").hidden) {
    const shown = hotkey.shown($("#dialog"));
    closeDialog();
    if (shown) return true;
  }
  hotkey.open();
  return true;
}
function hudHTML() {
  const info = M.levelInfo(state.xp);
  const done = state.dailyDone.filter(Boolean).length;
  const rewardReady = M.availableDailyWater(state) > 0;
  const pending = M.pendingLevelRewards(state).length;
  const pct = info.next ? (state.xp - info.at) / (info.next - info.at) * 100 : 100;
  return `<button class="hud-back" data-action="exit" title="返回轻笺" aria-label="返回轻笺"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="hud-identity"><button class="hud-stage" data-action="level" title="${pending ? pending + " 级奖励待领取" : "查看成长奖励"}" aria-label="庄园 Lv.${info.lv}，查看等级"><span class="hud-stage-name"><span class="hud-garden-badge" aria-hidden="true">${FarmArt.ui("crest")}</span><span id="phaseLabel"><span class="hud-manor-name">庄园 </span>Lv.${info.lv}</span>${pending ? `<span class="level-hud-pending" aria-label="${pending} 级奖励待领取">${pending}</span>` : ""}</span><span class="hud-growth"><span class="hud-growth-bar"><i id="hudGrowthBar" style="width:${pct}%"></i></span><span class="hud-growth-num">${info.next ? `<b id="hudGrowthNum">${state.xp - info.at}</b> / ${info.next - info.at}` : "已满级"}</span></span></button></div><nav class="game-dock" aria-label="庄园操作" id="gameTools">${dockHTML()}</nav><div class="hud-right"><div class="hud-resources" role="group" aria-label="资源"><button class="res-pill water" data-action="daily" aria-label="水滴 ${state.water} / ${R.waterCap}，通过每日任务和海水过滤器补水">${toolSprite("water")}<b id="waterCount">${state.water}</b><small>/ ${R.waterCap}</small></button><button class="res-pill" data-action="ledger" data-res="points" aria-label="积分 ${state.wallet}">${FarmArt.ui("coin", "res-icon")}<b id="wallet">${state.wallet}</b><small>积分</small></button></div><div class="hud-utils"><button class="util-btn ${rewardReady ? "has-reward" : ""}" data-action="daily" title="每日任务（${hotkeyOf("daily")}）" aria-keyshortcuts="${hotkeyOf("daily")}" aria-label="每日任务 ${done}/3${rewardReady ? "，有奖励可领取" : ""}">${toolSprite("daily")}<span>任务</span><b>${done}/3</b></button><button class="util-btn plain" data-action="memories" aria-label="庄园日记，相伴 ${M.day(state)} 天"><span class="util-days"><b id="companionDays">${M.day(state)}</b> 天</span><span>相伴</span></button><button class="util-btn round" data-action="manor-menu" aria-label="更多庄园操作" title="更多庄园操作">···</button></div></div>${document.getElementById("manor-icon-assets") && GardenLive.canTest ? `<button class="hud-reset util-btn round${GardenLive.testing ? " is-testing" : ""}" data-action="reset-test" aria-label="重置测试庄园" title="${GardenLive.testing ? "测试存档：重置或返回正式庄园" : "从初始引导开始测试"}"><img src="${manorIcons.reset}" alt="" draggable="false">${GardenLive.testing ? "<small>测试中</small>" : ""}</button>` : ""}<button class="hud-more" data-action="manor-menu" aria-label="更多庄园操作">${manorIcons?.more ? `<img src="${manorIcons.more}" alt="" draggable="false">` : "···"}${rewardReady ? '<i aria-hidden="true"></i>' : ""}</button>`;
}
// 顶栏快捷入口。养鱼舱入住数写在图标右下角的小牌子上（背包不写数字：种子和仓库两种数会被误读），
// 完整说明在按钮的读屏标签里
const dockArt = (kind) => `<img class="dock-art" src="knowledge-garden-v19/incoming/dock-r3/${kind}.webp" alt="" draggable="false">`;
function dockHTML() {
  const waiting = state.fish.filter((f) => !activeFishIds().includes(f.id) && f.id !== revealPending?.id).length;
  const btn = (action, dock, icon, title, detail, chip = "", dot = false, key = hotkeyOf(action)) =>
  `<button class="dock-btn" data-action="${action}" data-dock="${dock}" title="${title}${key ? `（${key}）` : ""}"${key ? ` aria-keyshortcuts="${key}"` : ""} aria-label="${title}，${detail}${dot ? "，有待处理的内容" : ""}"${dock === "farm" ? ` aria-controls="tankProduction" aria-expanded="${!!$("#tankProduction") && !$("#tankProduction").hidden}" aria-haspopup="dialog"` : ""}><span class="dock-disc">${icon}${chip !== "" ? `<b class="dock-chip" aria-hidden="true">${chip}</b>` : ""}${dot ? '<i class="dock-dot" aria-hidden="true"></i>' : ""}</span><span class="dock-title">${title}</span></button>`;
  const seeds = Object.values(state.seeds).reduce((a, b) => a + b, 0),
    crops = Object.values(state.crops).reduce((a, b) => a + b, 0);
  const dex = Object.keys(state.discoveries).length + Object.keys(state.cropDex).length,
    dexAll = Object.keys(FISH).length + Object.keys(M.CROPS).length;
  const living = activeFishIds().filter(Boolean).length,ready = farmReady(),unread = M.atlasUnreadEntries(state, FISH).filter((item) => !(revealPending && item.type === "fish" && item.key === revealPending.kind)).length;
  return (
    '<div class="farm-destinations">' +
    btn("bag", "bag", dockArt("backpack"), "背包", `种子 ${seeds}${crops ? `，仓库 ${crops}` : ""}${waiting ? `，待养 ${waiting}` : ""}`, "", !!state.rewards.__new) +
    btn("stall", "shop", dockArt("shop"), "商店", "种子和水族用品") +
    btn("tank-manage", "farm", dockArt("aquarium"), "养鱼舱", `入住 ${living} / ${R.farmSlots + R.showSlots}${waiting ? `，待养 ${waiting}` : ""}${ready ? `，${ready} 份肥料可领` : ""}`, `${living}/${R.farmSlots + R.showSlots}`, ready > 0) +
    btn("atlas", "atlas", dockArt("atlas"), "图鉴", `已收集 ${dex} / ${dexAll}${unread ? `，${unread} 个新物种未查看` : ""}`, "", unread > 0) + "</div>");

}

// 播种、浇水后开放自由游玩；首钓与观察用可跳过的轻提示，安置沿用捕获弹框。
function sceneHTML() {
  const cal = FarmStage.cal();
  return `<section class="garden-scene seaside-courtyard farm-staged" data-manor-area="${cal.area || "all"}" aria-label="知识庄园${cal.area === "garden" ? "菜园" : cal.area === "bay" ? "海湾" : ""}"><div class="scene-stage">${cal.skyBleed ? `<img class="scene-sky-bleed" hidden data-sky-src="knowledge-garden-v19/${cal.skyBleed.asset}" style="left:${cal.skyBleed.rect[0]}px;top:${cal.skyBleed.rect[1]}px;width:${cal.skyBleed.rect[2]}px;height:${cal.skyBleed.rect[3]}px" alt="" draggable="false">` : ""}<img class="garden-backdrop" ${cal.assetSources ? `srcset="${FarmStage.sourceSet(cal)}" sizes="100vw" ` : ""}fetchpriority="high" decoding="async" src="knowledge-garden-v19/${cal.asset}" data-water="knowledge-garden-v19/${cal.water}"${cal.preparedWater ? ` data-prepared-water="true" data-smooth="knowledge-garden-v19/${cal.smooth}"` : ""} alt="" draggable="false">${FarmArt.sceneDetails(cal)}${cal.tankAsset ? `<img class="main-tank-scenery" src="knowledge-garden-v19/${cal.tankAsset.asset}" style="left:${cal.tankAsset.rect[0]}px;top:${cal.tankAsset.rect[1]}px;width:${cal.tankAsset.rect[2]}px;height:${cal.tankAsset.rect[3]}px" alt="" draggable="false">` : ""}${FarmUI.layerHTML()}</div><div class="garden-vignette" aria-hidden="true"></div><header class="game-hud${document.getElementById("manor-icon-assets") && GardenLive.canTest ? " has-test-control" : ""}" id="gameHud">${hudHTML()}</header><div class="scene-tank ${M.tankSize(state, FISH)}" id="tankSpot" style="${tankStyle()}" data-residents="${tankHash()}">${cal.area === "garden" ? "" : aquariumArt()}<button class="aquarium-hit" data-action="tank-manage" aria-label="展开养鱼舱管理" aria-expanded="false" aria-controls="tankProduction" aria-haspopup="dialog"></button><div id="tankLabel" class="tank-caption"></div></div><div class="scene-pond" id="pondSpot">${pondArt()}<button class="pond-hit" data-action="cast" aria-label="在海边垂钓区抛竿"></button><span class="pond-hint"></span><div class="garden-catch" id="pondLabel" aria-live="polite"></div></div>${FarmUI.purifierHTML()}${FarmFacilities.sceneHTML()}<div class="production-scrim" data-action="production-close" aria-hidden="true" hidden></div><aside id="tankProduction" class="tank-production" role="dialog" aria-labelledby="productionTitle" hidden><header class="production-header"><h2 class="production-title" id="productionTitle" tabindex="-1">${FarmArt.ui("leaves-left")}养鱼舱${FarmArt.ui("leaves-right")}</h2><button class="production-close" data-action="production-close" title="关闭管理" aria-label="关闭养鱼舱管理">×</button></header><div id="productionBody"></div></aside><div id="gardenGuide">${GardenGuide.markup()}</div><div class="farm-tool-mode" id="farmToolMode" role="status" hidden></div></section>`;
}

function treePage() {
  return `<main class="garden-play"><div class="garden-frame">${sceneHTML()}</div></main>`;
}

function workbenchPage() {
  const ripe = ripeCount(),
    dry = FarmUI.plotsIn("dry").length;
  return `<main class="content">${pageHead("工作台", "把今天的一点收获，留给未来的自己。")}<div class="workbench-grid"><section class="workbench-card"><div class="workbench-art farm-card-art">${FarmArt.cropCard("carrot", 4)}</div><div class="workbench-copy"><div class="row between"><h2>我的知识庄园</h2><span class="chip">庄园 Lv.${M.level(state)}</span></div><p>${ripe ? `${ripe} 块地可以收获了。` : dry ? `${dry} 块地等着浇水。` : "作物正在慢慢长大。"}水滴 ${state.water} 滴，今日免费垂钓还剩 ${remainingCasts()} 次。</p><button class="button primary" data-action="open-tree">回到庄园 ↗</button></div></section><section class="workbench-card workbench-notes"><h2>最近的笔记</h2>${["那些让我重新理解学习的句子", "如何把零散的灵感串起来", "给未来的自己留一份阅读清单"].map((x, i) => `<article><h3>${x}</h3><p>${i ? "昨天" : "今天"} · 学习与思考</p></article>`).join("")}<p class="muted small" style="margin-top:var(--space)">工作台示例内容</p></section></div></main>`;
}
let helpTab = "plant", helpFilter = "";
function rulesContent() {
  return GardenGuide.book(helpTab, helpFilter);
}
function discoveryStep() {
  const step = state.discoveryGuide === "observe" && state.fishSlots.some((slot) => farmFish(slot)) ? "observe" :
    state.fish.some((f) => !M.placed(state, f.id) && FISH[f.kind]?.fertilizer) ? "place" : "fish";
  return step !== "place" && FarmStage.cal().area === "garden" ? "bay" : step;
}
// 庄园是沉浸式的游戏页：隐藏轻笺顶栏，只留左上角的返回按钮；顶栏的庄园入口在有可收获的地或可收肥料时亮一个小点
function syncGuide() {
  const scene = $(".garden-scene");
  if (!scene) return;
  const g = state.adopted ? state.guide : state.guide || "welcome";
  scene.classList.toggle("onboarding", !state.adopted || !!g);
  scene.dataset.guide = g || "";
  scene.classList.toggle("fishing-busy", !!state.casting);
  const box = $("#gardenGuide");
  const step = g || (!state.casting ? `${state.discoveryGuide || ""}:${state.fish.length}:${FarmStage.cal().area || "all"}` : "casting");
  if (box && box.dataset.step !== step) {
    box.innerHTML = FarmArt.html(GardenGuide.markup());
    box.dataset.step = step;
    box.querySelector(".guide-cta")?.focus({ preventScroll: true });
  }
  requestAnimationFrame(GardenGuide.position);
}
function syncShell() {
  document.documentElement.classList.toggle("garden-immersive", view === "tree");
  document.documentElement.dataset.theme = view === "tree" ? "light" : userTheme;
  const themeBtn = $("#themeToggle");
  if (themeBtn) {
    themeBtn.disabled = view === "tree";
    themeBtn.title = view === "tree" ? "庄园固定为白天场景，深色只作用于轻笺页面" : "";
    themeBtn.textContent = userTheme === "dark" ? "浅色" : "深色";
  }
  const crumb = document.querySelector(".breadcrumb");
  if (crumb) crumb.textContent = view === "rules" ? "知识庄园 / 玩法说明" : "工作台";
  const dot = $("#gardenDot");
  if (dot) dot.hidden = !(ripeCount() > 0 || farmReady() > 0);
}
let pendingWildlife = null;
function render({ keepAreaTravel = false, relayout = false } = {}) {
  pendingWildlife = null;
  if (!keepAreaTravel) GardenArea.cancel();
  // 弹框独立于 #app，换构图时保留原节点和业务状态。快捷面板在场景内，需恢复到新场景。
  const keepTank = relayout && $("#tankProduction")?.hidden === false;
  if (!relayout) {
    FarmUI.cancelTool();
    closeDialog(false);
    closeTankManagement(false);
  } else if (keepTank || state.casting) {
    FarmStage.setArea("bay");
  }
  syncShell();
  applyDensity(false);
  $("#app").innerHTML = FarmArt.html(
  view === "tree" ?
  treePage() :
  view === "workbench" ?
  workbenchPage() :
  `<main class="content">${pageHead("庄园玩法", "种一片菜地，养一舱好鱼。")}${rulesContent()}</main>`);
  if (keepTank) $("#tankProduction").hidden = false;
  update();
  if (keepTank) {
    productionOpener = $('[data-dock="farm"]');
    $("#productionTitle").focus({ preventScroll: true });
  }
  FishMotion.mount();
  if (view === "tree") {
    GardenFX.mountAmbient($(".garden-scene"));
    const sceneElement=$(".garden-scene");
    GardenAnimals3D.unmount();
    const enhanceWildlife=()=>{
      if(sceneElement?.isConnected&&sceneElement===$(".garden-scene"))GardenAnimals3D.mount(sceneElement);
    };
    const wildlife=()=>{
      if(!sceneElement?.isConnected||sceneElement!==$(".garden-scene"))return;
      const sharedLayer=GardenCompanions.mount(sceneElement, FarmUI.wildlifePlots);
      GardenCritters.mount(sceneElement, {
        needsSeed: FarmUI.needsBirdSeed, seedReady: M.birdSeedReady(state),
        giftPoint: FarmUI.birdGiftScenePoint, deliverSeed: FarmUI.deliverBirdSeed,
      }, sharedLayer);
      // Let the first user interaction and the painted visitors come first.
      // If a panel was opened immediately, resume on its close.
      if(typeof GardenStartup!=="undefined"&&typeof GardenStartup.afterReady==="function"){
        let yielded = false;
        const enhance=()=>{
          if(!sceneElement?.isConnected)return;
          if(!$("#modal").hidden){pendingWildlife=enhance;return;}
          if(document.hidden){document.addEventListener("visibilitychange",enhance,{once:true});return;}
          // Give the destination artwork one head start on a busy connection.
          // Cached visits and desktops keep the usual timing.
          if(!yielded && (window.GardenLive?.preparingBay || sceneElement.classList.contains("area-changing"))){
            yielded = true;
            setTimeout(enhance,1300);
            return;
          }
          GardenStartup.afterReady(enhanceWildlife);
        };
        setTimeout(enhance,600);
      }else enhanceWildlife();
    };
    // Lightweight, cached visitors appear with the new area. Expensive 3D
    // enhancement stays idle work, with the existing painted sprites as fallback.
    if(typeof GardenStartup!=="undefined"&&typeof GardenStartup.afterReady==="function")GardenStartup.afterReady(wildlife,{idle:false});else wildlife();
  } else {
    GardenFX.unmountAmbient();
    GardenCritters.unmount();
    GardenCompanions.unmount();
    GardenAnimals3D.unmount();
    GardenCourtyard.mount();
  }
}
function update({ keepWallet = false } = {}) {
  if (view !== "tree") return;
  const walletShown = $("#wallet")?.textContent;
  $("#gameHud").innerHTML = FarmArt.html(hudHTML());
  // 积分飞入期间保留旧数字，到达后再滚动
  if (keepWallet && walletShown !== undefined) $("#wallet").textContent = walletShown;
  FarmUI.sync();
  FarmFacilities.sync();
  syncGuide();
  const size = M.tankSize(state, FISH),
    hash = tankHash();
  const tank = $("#tankSpot");
  // 只有换档（大鱼入住或搬走）时播放舱体伸缩，窗口缩放和端型切换直接到位
  const grows = !tank.classList.contains(size);
  tank.className = "scene-tank " + size + (grows || tank.growing ? " tank-growing" : "");
  tank.setAttribute("style", tankStyle());
  if (grows) {
    clearTimeout(tank.growing);
    tank.growing = setTimeout(() => {
      tank.growing = 0;
      tank.classList.remove("tank-growing");
    }, 900);
  }
  // 菜园只保留舱位和入口。隐藏的 SVG 也会触发原画下载，切到海湾时再按最新存档绘制。
  if (FarmStage.cal().area !== "garden" && tank.dataset.residents !== hash) {
    // 住客变了但舱体没变：只换舱里的住客，鱼缸不重画，已有的鱼接着游、新来的投放进去
    const old = tank.querySelector(".aquarium-art"),
      box = document.createElement("div");
    box.innerHTML = aquariumArt();
    const next = box.firstElementChild;
    if (old && old.getAttribute("viewBox") === next.getAttribute("viewBox") && old.dataset.k === next.dataset.k) {
      old.querySelectorAll(".tank-resident").forEach((el) => el.remove());
      const layer = old.querySelector("g[clip-path]");
      next.querySelectorAll(".tank-resident").forEach((el) => layer.insertBefore(el, layer.querySelector(".bubbles")));
    } else if (old) old.replaceWith(next);else
    tank.prepend(next);
    tank.querySelector(".aquarium-hit")?.setAttribute("aria-label", "展开养鱼舱管理");
    tank.dataset.residents = hash;
  }
  $("#tankLabel").innerHTML = "";
  renderProduction();
  GardenCourtyard.mount();
  updatePond();
  positionFeedback();
  $(".garden-scene").dataset.resources = [M.day(state), farmReady(), state.freeUsed, FarmUI.stateKey()].join("|");
  FishMotion.mount();
}
function syncTankManagement() {
  const open = !!$("#tankProduction") && !$("#tankProduction").hidden;
  document.querySelectorAll('[data-action="tank-manage"]').forEach((el) => {
    el.setAttribute("aria-expanded", String(open));
    if (el.classList.contains("aquarium-hit")) el.setAttribute("aria-label", open ? "收起养鱼舱管理" : "展开养鱼舱管理");
  });
  const scrim = $(".production-scrim");
  if (scrim) scrim.hidden = !open || !isMobileView();
  document.dispatchEvent(new Event("manor-overlay-change"));
}
function closeTankManagement(restore = true) {
  const panel = $("#tankProduction");
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  syncTankManagement();
  if (state.discoveryGuide) requestAnimationFrame(GardenGuide.position);
  if (restore) (productionOpener?.isConnected ? productionOpener : $('[data-dock="farm"]') || $(".aquarium-hit"))?.focus({ preventScroll: true });
  productionOpener = null;
}
async function toggleTankManagement(opener) {
  if (opener.closest(".garden-scene") && $("#tankProduction") && !$("#tankProduction").hidden) {
    productionOpener = opener;
    closeTankManagement();
  } else await openTankManagement(opener);
}
async function openTankManagement(opener = document.activeElement) {
  closeDialog(false);
  setManorArea("bay");
  if (view !== "tree") {view = "tree";$("#viewSelect").value = "tree";render();}
  const panel = $("#tankProduction");
  if (!panel) return;
  productionOpener = opener?.isConnected && opener.closest(".garden-scene") ? opener : $('[data-dock="farm"]') || $(".aquarium-hit");
  if (opener?.matches('[data-dock="farm"],.aquarium-hit')) {
    if (farmReady() || !state.showSlots.some(Boolean)) productionTab = "farm";
    else if (!state.fishSlots.some(Boolean)) productionTab = "show";
  }
  panel.hidden = false;
  if (state.discoveryGuide) GardenGuide.position();
  renderProduction();
  FarmStage.positionManagement();
  $("#productionTitle").focus({ preventScroll: true });
  if (state.discoveryGuide === "observe") {await GardenLive.dismissGuide(state);update();}
}
function productionRow(slot, i, producing) {
  const fish = farmFish(slot);
  if (!fish) return "";
  const species = FISH[fish.kind], name = species.name;
  const p = producing ? M.production(state, slot) : null;
  const full = p?.ready === R.storageLimit;
  const status = `production-status-${productionTab}-${i}`;
  const label = full ? `已存满 ${p.ready} 份` : p?.ready ? `可领 ${p.ready} 份` : producing ? "积累中" : species.quality;
  const detail = p ? `<progress class="production-progress" max="1" value="${p.progress}" aria-label="${name}下份肥料进度"></progress>
    <small>每份催熟 ${shortDuration(M.FERT[species.fertilizer].hours)}
      ${full ? " <span>领取后继续</span>" : `<span data-production-clock="${i}">下份 ${clockTime(p.next)}</span>`}
    </small>` : `<small>${species.water === "fresh" ? "淡水" : "海水"} · ${fishSize(fish.kind)}</small>`;
  return `<div class="production-row${full ? " full" : ""}">
    <button type="button" class="production-detail" data-action="fish-detail" data-from="tank" data-kind="${fish.kind}" aria-label="查看${name}详情" aria-describedby="${status}">
      <span class="production-fish${clearBodySpecies.has(fish.kind) ? " transparent" : ""}" aria-hidden="true">${fishArt(fish.kind)}</span>
      <span class="production-info" id="${status}"><strong>${name}</strong>${detail}</span>
    </button>
    ${p?.ready ? `<button type="button" class="production-claim" data-action="collect" data-from="tank" data-slot="${i}" aria-label="收取${name}的 ${p.ready} 份肥料">${label}</button>` : `<span class="production-stock">${label}</span>`}
  </div>`;
}
function renderProduction() {
  syncTankManagement();
  const body = $("#productionBody");
  if (!body || $("#tankProduction").hidden) return;
  const focused = body.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  const producing = productionTab === "farm";
  const selectedTab = producing ? "productionFarmTab" : "productionShowTab";
  const scroll = body.querySelector(`.production-list[aria-labelledby="${selectedTab}"]`)?.scrollTop || 0;
  const ready = farmReady();
  const slots = producing ? state.fishSlots : state.showSlots;
  const rows = slots.map((slot, i) => productionRow(slot, i, producing)).join("");
  const tabs = [
    ["farm", "productionFarmTab", "产肥", state.fishSlots, R.farmSlots, fertilizerArt()],
    ["show", "productionShowTab", "观赏", state.showSlots, R.showSlots, fishArt("starfish")]
  ].map(([key, id, label, list, total, art]) =>
    `<button type="button" id="${id}" role="tab" data-action="production-tab" data-tab="${key}" aria-controls="productionList" tabindex="${id === selectedTab ? 0 : -1}" aria-selected="${id === selectedTab}">${art}${label} <b>${list.filter(Boolean).length}/${total}</b>${key === "farm" && !producing && ready ? '<i class="dock-dot" aria-label="有肥料可领"></i>' : ""}</button>`
  ).join("");
  const note = producing
    ? `每尾鱼每 ${R.productionHours} 小时产 1 份，存满 ${R.storageLimit} 份后暂停`
    : "观赏住客不产肥，不占用产肥位";
  const action = producing
    ? `<button class="production-all" data-action="collect" data-from="tank" ${ready ? "" : "disabled"}>${ready ? fertilizerArt() + "收取肥料 × " + ready : "暂无可领肥料"}</button>`
    : '<button class="production-all" data-action="production-close">观赏鱼舱</button>';
  body.innerHTML = FarmArt.html(`<div class="production-tabs" role="tablist" aria-label="住客类型">${tabs}</div>
    <div class="production-list manor-scrollbar" id="productionList" role="tabpanel" aria-labelledby="${selectedTab}" tabindex="0">
      ${rows || `<div class="production-empty">${dockArt("aquarium")}<strong>${producing ? "还没有鱼入住" : "还没有观赏住客"}</strong>在「管理住客」中安排入住</div>`}
    </div>
    <p class="production-note">${note}</p>
    <footer class="production-actions"><button data-action="farm">管理住客</button>${rows ? action : ""}</footer>`);
  body.querySelector(".production-list").scrollTop = scroll;
  if (focused) {
    const target = [...body.querySelectorAll("button:not(:disabled)")].find((el) => ["action", "slot", "kind", "tab"].every((key) => el.dataset[key] === focused[key]));
    (target || $("#productionTitle")).focus({ preventScroll: true });
  }
}
function refreshProductionClocks() {
  if ($("#tankProduction")?.hidden) return;
  document.querySelectorAll("[data-production-clock]").forEach((el) => {
    const p = M.production(state, state.fishSlots[+el.dataset.productionClock]);
    const text = `下份 ${clockTime(p.next)}`;
    if (el.textContent !== text) {
      el.textContent = text;
      el.closest(".production-info").querySelector("progress").value = p.progress;
    }
  });
}
function refreshClocks() {
  FarmUI.refreshClocks();
  residentPanel?.tick();
  refreshProductionClocks();
}
function animateNumber(el, from, to, ms) {
  if (!el) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = to;
    return;
  }
  const start = performance.now();
  function tick(now) {
    if (!el.isConnected) return;
    const p = Math.min(1, (now - start) / ms);
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
// 弹框向触发它的入口收起。只保存视口坐标，HUD 重绘后无需保留原按钮。
function dialogPivot(rect) {
  const modal = $("#modal");
  const x = (rect?.width ? rect.left + rect.width/2 : innerWidth/2) - innerWidth/2;
  const y = (rect?.height ? rect.top + rect.height/2 : innerHeight/2) - innerHeight/2;
  modal.style.setProperty("--fold-origin",`calc(50% + ${x}px) calc(50% + ${y}px)`);
}
let disposeCatalogImages = () => {};
function showDialog(title, intro, body, foot = "", wide = false, family = "", backTo = "") {
  disposeCatalogImages();
  disposeCatalogImages = () => {};
  body=FarmArt.html(body);foot=FarmArt.html(foot);
  FarmUI.rememberPanel();
  const focused = $("#tankProduction")?.contains(document.activeElement) ? $('[data-dock="farm"]') : document.activeElement;
  closeTankManagement(false);
  rememberAtlasScroll();
  FarmUI.cancelTool();
  const opening = $("#modal").hidden;
  if (opening) {
    const anchor = focused?.getBoundingClientRect();
    dialogPivot(anchor);
    clearTimeout(toastTimer);
    $("#toast").hidden = true;
    previousFocus = focused?.closest(".farm-tools") && document.documentElement.classList.contains("light-note-mobile-rendering") ?
    $('[data-dock="tools"]') :
    focused;
    previousAction = previousFocus?.dataset?.action || null;
    document.body.style.overflow = "hidden";
  }
  const dialog = $("#dialog");
  if (dialog.dataset.family === "care-dialog") FarmCare.dismiss();
  if (family !== "inventory-dialog" && dialog.dataset.family === "inventory-dialog") FarmInventory.dismiss();
  if (family !== "farm-shop-dialog" && dialog.dataset.family === "farm-shop-dialog") FarmMarket.dismiss();
  if (family !== "farm-dialog" && dialog.dataset.family === "farm-dialog") residentPanel?.dismiss();
  if (!opening && family === "farm-shop-dialog" && dialog.dataset.family === "ledger-dialog" && !backTo) backTo = "ledger";
  const sameFamily = !opening && family && dialog.dataset.family === family;
  dialog.className = "dialog" + (wide ? " wide" : "") + (family ? ` tabbed-dialog ${family}` : "");
  dialog.classList.toggle("journal-dialog", family === "diary-dialog" || family === "ledger-dialog");
  dialog.dataset.family = family;
  delete dialog.dataset.syncView;
  delete dialog.dataset.baitPurchase;
  delete dialog.dataset.panelKey;
  if (!sameFamily) GardenFX.clearPanel();
  if (sameFamily) {
    // Tab 切换保留弹框外壳与页签节点，只换内容；避免入场重播和焦点跳动。
    $("#dialogTitle").textContent = title;
    const heading = dialog.querySelector(".dialog-head > div");
    const subtitle = heading.querySelector("p");
    if (intro) {
      const introNode = subtitle || heading.appendChild(document.createElement("p"));
      introNode.textContent = intro;
    } else subtitle?.remove();
    const content = dialog.querySelector(".dialog-body"),next = document.createElement("div");
    // Fixed category navigation is a sibling of the dialog body. Move it back only
    // while reconciling so the existing tab buttons/focus can be reused, then pin it again.
    const navigation = dialog.querySelector(":scope > .panel-navigation");
    if (navigation) content.prepend(navigation);
    const scrollTop = content.scrollTop;
    next.innerHTML = body;
    const tabsSelector = ".fish-tabs,.workshop-tabs,.spec-tabs,.growth-tabs,.book-tabs";
    const tabs = content.querySelector(tabsSelector),nextTabs = next.querySelector(tabsSelector);
    if (tabs && nextTabs && tabs.children.length === nextTabs.children.length) {
      const buttons = [...nextTabs.children];
      [...tabs.children].forEach((button, i) => {
        button.className = buttons[i].className;
        button.innerHTML = buttons[i].innerHTML;
        for (const attribute of ["aria-pressed", "aria-selected", "aria-label"]) {
          if (buttons[i].hasAttribute(attribute)) button.setAttribute(attribute, buttons[i].getAttribute(attribute));else
          button.removeAttribute(attribute);
        }
      });
      nextTabs.replaceWith(tabs);
    }
    content.replaceChildren(...next.childNodes);
    content.scrollTop = scrollTop;
    const footer = dialog.querySelector(".dialog-foot");
    if (footer && footer.innerHTML !== foot) footer.innerHTML = foot;
  } else {
    dialog.innerHTML = `<div class="dialog-head"><div><div class="game-title">${FarmArt.ui("leaves-left", "title-leaves")}<h2 id="dialogTitle">${title}</h2>${FarmArt.ui("leaves-right", "title-leaves")}</div>${intro ? `<p>${intro}</p>` : ""}</div><button class="dialog-close" data-action="close" aria-label="关闭弹窗">×</button></div><div class="dialog-body manor-scrollbar">${body}</div>${foot ? `<div class="dialog-foot">${foot}</div>` : ""}`;
  }
  const close = dialog.querySelector(".dialog-close");
  close.dataset.action = backTo ? "dialog-back" : "close";
  const backLabels = { guide: "返回庄园指南", inventory: "返回背包", ledger: "返回账本", atlas: "返回图鉴", "seed-picker": "返回选种子" };
  close.setAttribute("aria-label", backLabels[backTo] || "关闭弹窗");
  if (backTo) close.dataset.dialogBack = backTo;else delete close.dataset.dialogBack;
  FarmArt.decorateActions(dialog);
  $("#modal").hidden = false;
  if (family === "atlas-dialog") disposeCatalogImages = FarmArt.mountCatalogImages(dialog.querySelector(".atlas-grid"));
  if (sameFamily && focused?.isConnected) focused.focus({ preventScroll: true });else
  dialog.focus({ preventScroll: true });
  requestAnimationFrame(GardenGuide.position);
}
function backFromDialog(nested = false) {
  if (typeof FarmMarket !== "undefined" && FarmMarket.back()) return;
  if (residentPanel?.back()) return;
  if (typeof FarmCare !== "undefined" && FarmCare.back()) return;
  if (nested && GardenJournal.turnBack()) return;
  const diaryBack = nested ? $("#dialog .diary-layout[data-entry-open='true'] .diary-back") : null;
  if (diaryBack?.getClientRects().length) {
    diaryBack.click();
    return;
  }
  const backTarget = $("#dialog .dialog-close")?.dataset.dialogBack;
  if (backTarget === "guide") rulesDialog();
  else if (backTarget === "inventory") FarmUI.bagDialog("seeds");
  else if (nested && $("#dialog").matches(".help-dialog") && helpFilter) rulesDialog();
  else if (backTarget === "atlas" || nested && $('[data-dialog-back="atlas"]')) atlasDialog();
  else if (backTarget === "ledger") ledgerDialog();
  else if (backTarget === "seed-picker") {
    if (!FarmUI.back()) closeDialog();
  } else if (!nested || !FarmFacilities.back() && !FarmUI.back()) closeDialog();
}
function closeDialog(restore = true) {
  GardenJournal.reset();
  rememberAtlasScroll();
  disposeCatalogImages();
  disposeCatalogImages = () => {};
  FarmUI.rememberPanel();
  FarmUI.dismissDialog();
  if (typeof FarmMarket !== "undefined") FarmMarket.dismiss();
  FarmFacilities.dismiss();
  residentPanel?.dismiss();
  if ($("#modal").hidden) return;
  GardenFX.clearPanel();
  $("#modal").hidden = true;
  if(pendingWildlife){const resume=pendingWildlife;pendingWildlife=null;resume();}
  // Scroll and selection are already recorded. Drop the list's loaded SVGs
  // and decoded frames instead of keeping hundreds of hidden nodes alive.
  const dialog = $("#dialog");
  if (["atlas-dialog","inventory-dialog","farm-shop-dialog","farm-dialog"].includes(dialog.dataset.family))
    dialog.replaceChildren();
  document.body.style.overflow = "";
  if (restore) {
    const focus = previousFocus?.isConnected ?
    previousFocus :
    previousAction ?
    document.querySelector(`[data-action="${previousAction}"]`) :
    null;
    focus?.focus({ preventScroll: true });
  }
  previousFocus = null;
  previousAction = null;
  requestAnimationFrame(GardenGuide.position);
}
function rulesDialog(filter = "") {
  helpFilter = filter;
  showDialog("庄园指南", "", rulesContent(), "", true, "help-dialog");
}
function supplyDialog(backTo = $("#dialog .dialog-close")?.dataset.dialogBack) {
  const scroll = $("#dialog.supply-dialog .book-scroll")?.scrollTop || 0;
  showDialog("稀有种子来源", "", FarmUI.rewardsHTML(), "", false, "supply-dialog", backTo);
  $("#dialog .book-scroll").scrollTop = scroll;
}
function manorMenuSummary() {
  return {
    done: state.dailyDone.filter(Boolean).length, total: R.dailyWaterTiers.length,
    waterReady: M.availableDailyWater(state) > 0, waterPending: M.pendingDailyWater(state) > 0,
    growthReady: M.pendingLevelRewards(state).length > 0, level: M.level(state), days: M.day(state),
  };
}

// Background calibration may replace inventory. Refresh display panels, but
// retire confirmations and material selections so they cannot describe old assets.
function refreshSynchronizedView() {
  if($("#modal").hidden)return;
  const dialog=$("#dialog"),family=dialog.dataset.family;
  const top=dialog.querySelector('.dialog-body')?.scrollTop||0;
  const changed=()=>toast(GardenLive.snapshot?.copy?.panelUpdated||'庄园数据已更新，请重新打开操作面板');
  if(family==='inventory-dialog')FarmUI.refreshInventory();
  else if(family==='farm-shop-dialog')FarmUI.shopDialog();
  else if(family==='farm-dialog')residentPanel?.sync();
  else if(dialog.dataset.syncView==='daily')dailyDialog();
  else if(family==='ledger-dialog')ledgerDialog();
  else if(family==='bait-dialog')baitDialog();
  else if(family==='atlas-dialog')atlasDialog();
  else if(family==='diary-dialog')memoriesDialog();
  else if(family==='growth-dialog')growthDialog(dialog.dataset.syncView);
  else if(family==='supply-dialog')supplyDialog();
  else if(family==='help-dialog')return;
  else {
    closeDialog();
    changed();
    return;
  }
  if($("#modal").hidden) {changed();return;}
  const body=dialog.querySelector('.dialog-body');if(body)body.scrollTop=top;
}

const wait = (ms) => new Promise((r) => setTimeout(r, matchMedia("(prefers-reduced-motion: reduce)").matches ? Math.min(ms, 60) : ms));

// 预览留在弹框内。只有明确装备或消耗该鱼饵时才更新存档偏好。
const baitExamples = {
  bait: ["clown", "neon", "starfish"], rainbow: ["arowana", "ray", "nautilus"],
  fruit: ["tang", "clown", "hammer"], herb: ["starfish", "octopus", "nautilus"]
};
function baitDialog(kind = state.preferredBait || "bait", quantity = 0) {
  const selected = state.preferredBait || "bait", free = remainingCasts();
  const { name, count, art } = FarmFacilities.baitInfo(kind);
  const action = (id, text, style = "", disabled = false) =>
    `<button type="button" class="${style}" data-action="${id}" data-kind="${kind}" ${disabled ? "disabled" : ""}><strong>${text}</strong></button>`;
  const slots = ["bait","rainbow",...Object.keys(M.BAIT_RECIPES)].map(key => {
    const item = FarmFacilities.baitInfo(key);
    return `<button type="button" class="choice" data-action="preview-bait" data-kind="${key}" aria-pressed="${key === kind}">
      ${item.art}<strong>${item.name}</strong><small class="${item.count ? "" : "empty"}">余 ${item.count} 份</small>
      ${key === selected ? '<span class="equipped">已装备</span>' : ""}</button>`;
  }).join("");
  const status = free ? `<b>免费余 ${free} 次</b>本竿不耗饵` :
    `<b>下一竿</b>${count ? name + " × 1" : "需补充鱼饵"}`;
  const workshop = action("bait-workshop","去工坊 ›","bait-source");
  let top, note, preview, buttons;
  if (quantity) {
    const total = M.baitPrice(quantity);
    const step = (n, label, glyph) => `<button data-action="purchase-quantity" data-count="${n}" aria-label="${label}购买数量" ${n < 1 || n > R.baitBundleCount ? "disabled" : ""}>${glyph}</button>`;
    top = `<span>单价 ${R.baitCost} 积分 / 份</span>${action("purchase-cancel","返回鱼饵箱","bait-source")}`;
    note = state.wallet < total ? `还差 ${total - state.wallet} 积分` : `购买后剩余 ${state.wallet - total} 积分`;
    preview = `<div class="bait-qty">数量${step(quantity - 1,"减少","−")}<b>${quantity}</b>${step(quantity + 1,"增加","＋")}</div>`;
    buttons = action("bait-workshop","去制作") + action("purchase-confirm",`买 ${quantity} 份 · ${total} 积分`,"go",state.wallet < total);
  } else {
    const ordinary = kind === "bait";
    const supply = ordinary ? action("buy-bait","去购买 ›","bait-source") : workshop;
    top = `<span>${free ? "免费竿不触发鱼饵效果" : count ? "每竿消耗 1 份" : "已用完，不会自动换饵"}</span>${count || free ? supply : ""}`;
    note = ordinary ? "适合日常垂钓" : kind === "rainbow" ? "必定上钩，仍需及时收线" : `更容易遇见${M.BAIT_RECIPES[kind].preference}`;
    preview = `<div class="bait-samples">可能钓到${(baitExamples[kind] || []).map(k => fishArt(k)).join("")}</div>`;
    const back = action("close","回海湾");
    buttons = !count && !free
      ? ordinary ? action("bait-workshop","去制作") + action("buy-bait","去购买","go") : back + action("bait-workshop","去工坊制作","go")
      : (selected === kind || !count ? back : action("select-bait",free ? "预先装备" : "仅装备")) +
        action("cast-bait",free ? "免费抛竿" : selected === kind ? "抛竿 · 1 份" : "装备并抛竿","go");
  }
  const focus = document.activeElement;
  showDialog("鱼饵箱", "", `<div class="bait-layout">
    <div class="bait-summary"><span>${status}</span><b>${FarmArt.ui("coin")}${state.wallet} 积分</b></div>
    <div class="studio bait-slots">${slots}</div>
    <div class="paper bait-paper">
      <div class="bait-meta">${top}</div>
      <div class="bait-hero">${art}</div>
      <h3 class="caption">${name}</h3><span class="bait-note">${note}</span>
      ${preview}<div class="bait-actions">${buttons}</div>
    </div></div>`, "", false, "bait-dialog");
  const dialog = $("#dialog");
  dialog.classList.add("workshop-dialog");
  if (focus?.dataset.action === "preview-bait") dialog.querySelector('.choice[aria-pressed="true"]').focus({preventScroll:true});
  else if (focus?.dataset.action === "purchase-quantity") {
    const selector = `[aria-label="${focus.getAttribute("aria-label")}"]:enabled`;
    (dialog.querySelector(selector) || dialog.querySelector(".bait-qty button:enabled"))?.focus({preventScroll:true});
  }
}
const castText = () => remainingCasts() ? `免费 ${remainingCasts()} 次` : state.preferredBait === "rainbow" ? `彩虹鱼饵 ${state.rainbowBait} 份` : M.BAIT_RECIPES[state.preferredBait] ? `${M.BAIT_RECIPES[state.preferredBait].name} ${state.craftedBait?.[state.preferredBait] || 0} 份` : `普通鱼饵 ${state.bait} 份`;
function updatePond() {
  const pond = $("#pondSpot");
  if (!pond) return;
  pond.dataset.phase = fishingPhase;
  pond.classList.toggle("casting", fishingPhase !== "idle");
  const hit = pond.querySelector(".pond-hit");
  const prompt = fishingPhase === "bite" || fishingPhase === "rest" ? "鱼漂下沉，点击收线" :
    fishingPhase === "run" ? "鱼正在挣扎，等它停下" : state.casting ? "正在垂钓" : `在钓鱼区抛竿，可遇见淡水与海水伙伴，${castText()}`;
  hit.setAttribute("aria-label", prompt);
  $(".pier-sign")?.setAttribute("aria-label", state.casting ? prompt : `钓鱼区，${castText()}`);
  pond.querySelector(".pond-hint").textContent = "";
  GardenCourtyard.updateFishing(fishingPhase);
  const label = $("#pondLabel");
  label.innerHTML = "";
  label.hidden = true;
  pond.classList.toggle("has-result", false);
}
function focusFishing() {
  closeDialog();
  setManorArea("bay");
  if (view !== "tree") {
    view = "tree";
    $("#viewSelect").value = "tree";
    render();
  }
  $("#pondSpot")?.scrollIntoView({ behavior: "smooth", block: "center" });
  $(".pond-hit")?.focus({ preventScroll: true });
}
// 抛竿动画期间仍可在场景里点一下就完成的操作：收菜、浇水、捡礼物、领过滤器的水、领养鱼舱肥料。
// 会弹框的操作等收竿后再做，避免挡住水面和钓获揭晓。
const CAST_FREE_ACTIONS = new Set(["plot", "bird-seed", "poop", "purifier-collect", "tank-manage", "production-tab", "production-close", "collect"]);
const fishingBusy = () => state.casting || fishingPhase !== "idle";
// 动画结束前不让角标透露这一竿钓到了什么。
let revealPending = null;
function castFreeAction(a, b) {
  if (!CAST_FREE_ACTIONS.has(a)) return false;
  // 点地块只放行直接收菜和浇水；空地选种、看生长详情都会弹框。
  return a !== "plot" || ["ripe", "dry"].includes(M.plotState(state, +b.dataset.plot));
}
async function cast(event, choice = null) {
  if (fishingBusy()) return;
  // 在 click 阶段再锁定一次落点，避免 focus 顺序、触控或悬停位置不同步。
  if (event?.detail > 0 && event.target.closest(".pond-hit")) GardenCourtyard.aimAtPointer(event);
  const selected = choice || state.preferredBait || "bait";
  if (!remainingCasts() && !FarmFacilities.baitInfo(selected).count) {
    baitDialog(selected);
    return;
  }
  const source = await M.beginCast(state, selected);
  if (!source) {baitDialog();toast("上次选用的鱼饵用完了，补充或换一种吧");return;}
  closeDialog();
  announce(source === "member_free" ? "消耗一次会员垂钓机会，已抛竿" : source === "free" ? "消耗一次免费机会，已抛竿" : source === "rainbow" ? "用了一份彩虹鱼饵，已抛竿" : "消耗一份鱼饵，已抛竿");
  await playCast();
}
// 抛竿与刷新共用服务端的轮次和时间。客户端只决定如何演出，不能延长窗口或补发收线。
async function playCast() {
  if (fishingPhase !== "idle" || !state.casting || !state.castRound) return;
  if (FarmStage.cal().area === "garden") render({ relayout: true });
  const session = state, pond = () => $("#pondSpot");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let result, finish = null;
  const heavy = session.castRound.count > 1;
  const motion = FishingMotion.create(pond(), session.castRound);
  GardenCritters.act("cast");
  const step = (phase, ms, elapsed = 0) => {
    fishingPhase = phase;
    updatePond();
    motion.play(phase, ms, elapsed);
  };
  const animate = (phase, ms) => { step(phase, ms); return sleep(ms); };
  const input = FishingInput.start({
    target: $("#app"),
    canReel: () => state === session && (!!finish || fishingPhase === "run"),
    onReel: () => fishingPhase === "run" ? motion.resist() : finish?.(true),
    passThrough: el => {
      const b = el.closest?.("[data-action]");
      return !!b && b.dataset.action !== "cast";
    }
  });
  catchResult = null;
  lockToolbar(true);
  syncGuide();
  try {
    while (session === state && session.castRound) {
      const { opensAt, index } = session.castRound;
      const id = session.castId;
      const opens = performance.now() + opensAt - GardenLive.serverNow();
      const remaining = () => opens - performance.now();
      if (index === 1 && remaining() > 1600) {
        step("cast", R.castWaitMs - 1600, Math.max(0, R.castWaitMs - remaining()));
        await sleep(remaining() - 1600);
      }
      if (state !== session || session.castId !== id) return;
      if (remaining() > 0) {
        if (index === 1) step("wait", 1600, Math.max(0, 1600 - remaining()));
        else {
          announce("鱼在挣扎，等它停下再收线");
          const runMs = result?.runMs || remaining();
          step("run", runMs, Math.max(0, runMs - remaining()));
        }
        await sleep(remaining() + 5);
      }
      if (state !== session || session.castId !== id) return;
      const left = R.reelWindowMs + remaining();
      let pulled = false;
      if (left > 0) {
        step(index === 1 ? "bite" : "rest", R.reelWindowMs, R.reelWindowMs - left);
        announce(index === 1 ? "鱼儿咬钩了，点击水面或按空格收线" : "鱼停下了，再收一次线");
        pulled = await new Promise(resolve => {
          const timer = setTimeout(() => finish(false), left + 5);
          finish = clicked => {
            clearTimeout(timer);
            finish = null;
            resolve(clicked);
          };
        });
      }
      if (state !== session || session.castId !== id) return;
      result = await (pulled ? M.resolveCast(session) : M.resolveCast(session, "expire"));
      if (state !== session) return;
      if (!result.running) break;
      if (session.castRound?.index !== index + 1) return;
    }
    if (!result || result.running || state !== session) return;
    if (result.escaped) {
      await animate("escape", reduced ? 240 : 1050);
    } else {
      if (result.fish) revealPending = { id: result.fish.id, kind: result.fish.kind };
      await animate("pull", reduced ? 100 : heavy ? 690 : 430);
      if (state !== session) return;
      if (result.fish) {
        GardenFX.leapFrom(pond(), () => fishArt(result.fish.kind));
        GardenCritters.act("catch");
        step("land", reduced ? 80 : 600);
        await sleep(reduced ? 90 : 1480);
      } else {
        await animate("breakaway", reduced ? 920 : 1520);
      }
    }
  } finally {
    FishingInput.stop(input);
    motion.stop();
    if (state === session) {
      state.casting = !!session.castId;
      revealPending = null;
      fishingPhase = "idle";
      lockToolbar(false);
      update();
    }
  }
  if (state !== session) return;
  if (!result.fish) {
    const free = remainingCasts();
    const hint = free ? `今日免费剩余 ${free} 次` : "今日免费次数已用完";
    const title = result.escaped ? "鱼跑了" : "差一点，脱钩了";
    GardenFX.miss(pond(), title, hint);
    announce(`${title}，${hint}`);
    return;
  }
  const again = await revealCaught(result, pond(), { session, jumped: true });
  if (state === session) await continueFishing(again);
}
// 续竿必须与玩家确认时显示的免费次数或鱼饵匹配。
async function continueFishing(kind) {
  if (!kind) return;
  if (kind === "supply" || kind !== nextCastKind()) baitDialog();
  else await cast(null);
}
function nextCastKind() {
  if (remainingCasts()) return "free";
  const kind = state.preferredBait || "bait";
  return FarmFacilities.baitInfo(kind).count ? kind : "supply";
}
// 揭晓一位新住客：钓鱼上钩、拆淡水鱼苗袋共用。首钓只可放进养鱼舱，其后可卖出或先收着
async function revealCaught(result, anchorEl, { session = state, source = "fish", jumped = false } = {}) {
  const caught = result.fish;
  announce(`${source === "fry" ? "鱼苗袋里是" : "钓到"}${FISH[caught.kind].name}`);
  const creature = isCreature(caught.kind),
    slots = creature ? state.showSlots : state.fishSlots,
    freeSlot = slots.findIndex((x) => !x),
    price = M.sellPrice(caught.kind, FISH);
  const amount = state.fish.filter(f => f.kind === caught.kind).length;
  const next = source === "fish" && !result.firstCatch ? nextCastKind() : null;
  const againLabel = !next ? "" : next === "free" ? `收好再钓 · 免费余 ${remainingCasts()} 次` :
    next === "supply" ? "收好，去补饵" : `收好再钓 · ${FarmFacilities.baitInfo(next).name} × 1`;
  let launch;
  const choice = await GardenFX.revealCatch(jumped ? null : anchorEl, {
    onClose: rect => { launch = rect; },
    art: () => fishArt(caught.kind),
    name: FISH[caught.kind].name,
    quality: FISH[caught.kind].quality,
    qualityClass: qClass(FISH[caught.kind].quality) || "common",
    size: `${FISH[caught.kind].water === "fresh" ? "淡水" : "海水"} · ${fishSize(caught.kind)}${amount > 1 ? ` · 已有 ${amount} ${creature ? "位" : "尾"}` : ""}`,
    discovered: result.discovered,
    fromFry: source === "fry",
    deepWater: clearBodySpecies.has(caught.kind),
    detail: aquaticUse(caught.kind),
    firstCatch: result.firstCatch,
    guidePlace: state.discoveryGuide === "place" && !creature,
    actions: [
    { key: "place", label: creature ? freeSlot >= 0 ? "放进观赏位" : "换进观赏位" : freeSlot >= 0 ? "放进养鱼舱" : "换进养鱼舱", primary: true },
    ...(!result.firstCatch ? [{ key: "sell", label: `卖出 +${price} 积分` }, { key: "keep", label: "先收着" },
    ...(next ? [{ key: "again", label: againLabel }] : [])] : [])]

  });
  if (state !== session) return;
  if (choice === "atlas") {
    atlasFilter = creature ? "creature" : "fish";
    atlasRank = "";
    atlasDialog("fish:" + caught.kind);
  } else if (choice === "place") {
    const ok = freeSlot >= 0 && (creature ? await M.placeShow(state, caught.id, freeSlot, FISH) : await M.place(state, caught.id, freeSlot, FISH));
    if (ok) {
      // 鱼舱会为新住客播放一次落水和入舱动画。
      update();
      toast(`${FISH[caught.kind].name}已入住${creature ? "观赏位" : `，${R.productionHours} 小时后可收肥`}`);
    } else openResidents(caught);
  } else if (choice === "sell") await sellFlow(caught.id, anchorEl);else {
    update();
    GardenFX.receive(launch, [{ art: fishArt(caught.kind) }]);
  }
  return choice === "again" ? next : null;
}
const fishLabel = (f) => FISH[f.kind].name;
// 卖出：珍稀、传说先确认，避免手滑
async function sellFlow(id, from) {
  const fish = state.fish.find((x) => x.id === id);
  if (!fish) return;
  const info = FISH[fish.kind],
    price = M.sellPrice(fish.kind, FISH);
  if (["珍稀", "传说"].includes(info.quality)) {
    showDialog(
      `卖出${fishLabel(fish)}？`,
      `${info.quality}，卖出后得 ${price} 积分，${R.buybackHours} 小时内可花 ${M.buybackPrice(price)} 积分赎回（含手续费）。图鉴记录保留。`,
      `<div class="fish-detail-art">${fishArt(fish.kind)}</div>`,
      `<button class="button" data-action="close">再想想</button><button class="button primary" data-action="sell-confirm" data-fish="${id}">确认卖出</button>`
    );
    $("#dialog").classList.add("species-preview-dialog");
    return;
  }
  await doSell(id, from);
}
async function doSell(id, from) {
  const fish = state.fish.find((x) => x.id === id);
  if (!fish) return;
  const label = fishLabel(fish);
  if (M.placed(state, id)) return toast("住客已入住，请在养鱼舱操作");
  const n = await M.sell(state, id, FISH);
  if (n) {
    update();
    closeDialog();
    GardenFX.receive(from || $("#pondSpot"), [{ key:"coin", art:coinSprite, count:n }]);
    toast(`卖出${label} · +${n} 积分`);
  } else {
    update();
    toast("暂时无法卖出，请重新查看待养区");
  }
}
const WILDLIFE_ATLAS = {
  rabbit: { name: "野兔", habitat: "草地邻居", text: "喜欢小路旁的草地，先停下观察，再用后脚蹬地跳向下一处。", actions: ["小跳回应"], gift: "rabbit" },
  sparrow: { name: "麻雀", habitat: "田边邻居", text: "常在菜地两侧的小路上啄食，轻轻招呼便飞去另一处歇脚。", actions: ["跳跃啄食", "拍翅换个落点"], gift: "radish" },
  frog: { name: "青蛙", habitat: "池塘邻居", text: "守着码头的一小片岸边。轻触后跃入水中，过一会儿再跳回栈桥。", actions: ["跃入水中", "返回岸边"] },
  butterfly: { name: "凤蝶", habitat: "花丛邻居", text: "在两侧花丛间盘旋，停下来合拢翅膀，再向另一朵花飞去。", actions: ["绕花飞行", "原地振翅"] },
  ladybird: { name: "瓢虫", habitat: "植株邻居", text: "起飞前先抬起红色鞘翅，再展开薄薄的膜翅，落地后慢慢合上。", actions: ["展开鞘翅", "掠过花丛"] },
  dragonfly: { name: "蜻蜓", habitat: "水边邻居", text: "在水边和花丛上方悬停。点击后缓慢跟随鼠标 5 秒，之后恢复自然飞行；再次点击重新计时。", actions: ["跟随鼠标 5 秒"] }
};
function wildlifeEntries() {
  return Object.keys(WILDLIFE_ATLAS).filter((key) => !isMobileView() || !["frog", "dragonfly"].includes(key)).map((key) => ({ type: "wildlife", key }));
}
function wildlifeArt(kind) {
  return FarmArt.wildlife(kind);
}
function wildlifeGift(kind) {
  if (kind === "rabbit") return { art: FarmArt.fertilizer("rabbit"), name: M.FERT.rabbit.name, daily: `每日 1 份${M.FERT.rabbit.name}`, effect: `作物加速 ${M.FERT.rabbit.hours * 60} 分钟`, pickup: "拾取小路上的肥料袋，收进背包", status: M.poopReady(state) ? "草地有礼物" : "今日已拾取" };
  if (kind === "sparrow") return { art: FarmArt.packet("radish"), name: "小萝卜种子", daily: "每日 1 包小萝卜种子", effect: `种下后浇水，${M.CROPS.radish.first} 小时首收`, pickup: "留意麻雀停留的小路，拾取落下的种子", status: M.birdSeedReady(state) ? "种子待拾取" : M.birdCanDeliver(state) ? "等待麻雀送来" : "今日已拾取" };
  return null;
}
// 与共享模型的产肥位、观赏位和过滤器材料规则对应，不改变捕获概率或消耗条件。
function aquaticUse(key) {
  const f = FISH[key];
  if (f.fertilizer) return `每 ${R.productionHours} 小时产肥 1 份 · 催熟 ${shortDuration(M.FERT[f.fertilizer].hours)}`;
  const level = f.water === "sea" && f.group === "creature" && f.habitat === "bottom" &&
    R.purifierLevels.find(t => t.material?.quality === f.quality);
  return level ? `可住观赏位 · 可用于过滤器升至 Lv.${level.level}` : "可住观赏位 · 不产肥";
}
function rememberAtlasScroll() {
  const dialog = $("#dialog");
  if (!$("#modal").hidden && dialog.dataset.family === "atlas-dialog")
    atlasPositions.set(dialog.dataset.atlasFilter, dialog.querySelector(".atlas-grid").scrollTop);
}
// 半透明原画在浅纸或金色光芒上容易丢失轮廓，仅调整展示区的水色。
const clearBodySpecies = new Set(["immortal","moonjelly","peachjelly","combjelly","seaangel","glasssquid","glasscat","siphonophore"]);
const atlasRanks = ["常见", "稀有", "珍稀", "传说"];
let atlasRank = "", atlasSelection = "";
const atlasId = ({ type, key }) => type + ":" + key;
const atlasFound = ({ type, key }) => type === "wildlife" || (type === "crop" ? !!state.cropDex[key] : state.discoveries[key] !== undefined);
function atlasItems() {
  if (atlasFilter === "wildlife") return wildlifeEntries();
  return M.collectionEntries(FISH).filter((item) => {
    if (atlasFilter === "missing") return !atlasFound(item);
    if (atlasFilter === "crops") return item.type === "crop";
    if (atlasFilter === "all") return true;
    return item.type === "fish" && isCreature(item.key) === (atlasFilter === "creature");
  });
}
const atlasVisible = item => atlasRank === "" || item.rank === Number(atlasRank);
const atlasBadge = label => `<span class="spec-badge">${label}</span>`;
function atlasCard(item, owned) {
  const { type, key } = item, found = atlasFound(item), unread = M.atlasEntryUnread(state, type, key);
  const crop = type === "crop", wild = type === "wildlife";
  const data = wild ? WILDLIFE_ATLAS[key] : crop ? M.CROPS[key] : FISH[key];
  const label = wild ? data.habitat : crop ? FarmUI.TIER_TEXT[data.tier] : data.quality;
  const art = wild ? wildlifeArt(key) : crop ? FarmArt.icon(key) : fishArt(key, !found, true);
  const name = found ? data.name : "???";
  const count = type === "fish" && owned.get(key) > 1 ? `<small>×${owned.get(key)}</small>` : "";
  return FarmArt.deferCatalogImages(`<button class="atlas-card ${found ? "discovered" : "unseen"}" data-rank="${item.rank || 0}"
    data-action="${type}-detail" data-atlas-entry="${type}" data-species="${atlasId(item)}" data-${crop ? "crop" : "kind"}="${key}"
    aria-label="${found ? name : "未发现"}，${label}${unread ? "，新收录" : ""}">
    <span class="spec-well${found && type === "fish" && clearBodySpecies.has(key) ? " deep-water" : ""}">${art}${atlasBadge(label)}${unread ? '<b class="spec-new">新</b>' : ""}</span>
    <strong>${name}${count}</strong></button>`);
}
function atlasTabUnread(unread, filter) {
  return unread.some(({type,key}) => filter === "all" || (type === "crop" ? filter === "crops" :
    filter === (isCreature(key) ? "creature" : "fish")));
}
async function readAtlasEntry(type, key) {
  if (!M.atlasEntryUnread(state, type, key)) return;
  try {
    if (await M.readAtlasEntry(state, type, key)) {
      $("#gameTools").innerHTML = FarmArt.html(dockHTML());
      // 快速返回时只更新未读标记，避免重建整个网格和重新观察原画。
      const grid = $("#modal:not([hidden]) .atlas-grid");
      if (!grid) return;
      const card = [...grid.children].find(el => el.dataset.species === type + ":" + key);
      if (card) {
        card.querySelector(".spec-new")?.remove();
        card.setAttribute("aria-label", card.getAttribute("aria-label").replace("，新收录",""));
      }
      const unread = M.atlasUnreadEntries(state, FISH);
      for (const tab of document.querySelectorAll("#dialog .spec-tabs button")) {
        if (atlasTabUnread(unread, tab.dataset.kind)) continue;
        tab.querySelector(".atlas-tab-dot")?.remove();
        tab.setAttribute("aria-label", tab.getAttribute("aria-label").replace("，有新收录",""));
      }
    }
  } catch { /* 已读失败不打断翻阅，下次查看重试。 */ }
}
function atlasDialog(arrival = "") {
  const restore = !$("#modal").hidden && $("#dialog").dataset.family === "atlas-page";
  const rankFocus = document.activeElement?.closest(".spec-ranks button")?.dataset.rank;
  const unread = M.atlasUnreadEntries(state, FISH);
  const hasNew = filter => atlasTabUnread(unread, filter);
  const base = atlasItems(), items = base.filter(atlasVisible), wild = atlasFilter === "wildlife";
  const scope = atlasFilter === "missing" ? M.collectionEntries(FISH) : base;
  const owned = new Map();
  for (const f of state.fish) owned.set(f.kind, (owned.get(f.kind) || 0) + 1);
  const labels = atlasFilter === "crops" ? Object.values(FarmUI.TIER_TEXT) : ["fish","creature"].includes(atlasFilter) ? atlasRanks : [];
  const tabs = [["all","全部",dockArt("atlas")],["fish","鱼类",fishArt("clown", false, true)],["creature","观赏水族",fishArt("purplejelly", false, true)],
    ["crops","作物",FarmArt.ui("sprout")],["wildlife","庄园邻居",wildlifeArt("rabbit")],["missing","未发现",FarmArt.ui("lock")]];
  const navigation = tabs.map(([key,title,icon]) => `<button data-action="atlas-filter" data-kind="${key}" aria-pressed="${atlasFilter === key}"
    aria-label="${title}${hasNew(key) ? "，有新收录" : ""}">${icon}${title}${hasNew(key) ? '<i class="atlas-tab-dot" aria-hidden="true"></i>' : ""}</button>`).join("");
  const ranks = labels.length ? `<div class="spec-ranks" role="group" aria-label="品质筛选">
    <button data-action="atlas-filter" data-rank="" aria-pressed="${atlasRank === ""}">全部</button>${labels.map((label, i) => {
      const group = base.filter(item => item.rank === i);
      return `<button data-action="atlas-filter" data-rank="${i}" aria-pressed="${atlasRank === String(i)}">${atlasBadge(label)}<span>${group.filter(atlasFound).length}/${group.length}</span></button>`;
    }).join("")}</div>` : `<span class="spec-summary">${wild ? "查看邻居的动作与每日礼物" : atlasFilter === "missing" ? "还差 " + base.length + " 种 · 轻触剪影查看线索" : "鱼类 · 观赏水族 · 作物"}</span>`;
  const have = scope.filter(atlasFound).length;
  const progress = wild ? `庄园邻居 · ${base.length} 位` :
    `<span>已收录 <b>${have}</b> / ${scope.length}</span><progress value="${have}" max="${scope.length}" aria-label="收录进度"></progress>`;
  showDialog("庄园图鉴", "", `<div class="spec-tabs" role="group" aria-label="图鉴分类">${navigation}</div>
    <div class="spec-paper"><div class="spec-head"><div>${progress}</div>${ranks}</div>
    <div class="atlas-grid manor-scrollbar">${items.map(item => atlasCard(item, owned)).join("") || '<p class="farm-empty">全部收录啦！</p>'}</div></div>`,
    `<button class="button" data-action="collections">${FarmArt.ui("crate")}庄园成就</button>${wild ?
      '<button class="button primary" data-action="close">回到庄园</button>' : atlasFilter === "crops" ?
      `<button class="button primary" data-action="atlas-garden">${FarmArt.ui("sprout")}去菜园</button>` :
      '<button class="button primary" data-action="fishing">去钓鱼</button>'}`, true, "atlas-dialog");
  const dialog = $("#dialog"), grid = dialog.querySelector(".atlas-grid");
  dialog.dataset.atlasFilter = atlasFilter + ":" + atlasRank;
  grid.scrollTop = atlasPositions.get(dialog.dataset.atlasFilter) || 0;
  if (rankFocus !== undefined)
    grid.parentElement.querySelector(`.spec-ranks [data-rank="${rankFocus}"]`)?.focus({preventScroll:true});
  if (arrival || restore) {
    const card = [...grid.children].find(el => el.dataset.species === (arrival || atlasSelection));
    if (!card) return;
    if (arrival || card.offsetTop + card.offsetHeight <= grid.scrollTop || card.offsetTop >= grid.scrollTop + grid.clientHeight)
      grid.scrollTop = card.offsetTop - (grid.clientHeight - card.offsetHeight) / 2;
    card.focus({ preventScroll:true });
    if (arrival) card.classList.add("spec-arrival");
  }
}
function atlasPage({type,key,title,art,name,badge,meta,notes,action,tank=false,land=false}) {
  const items = tank ? [] : atlasItems().filter(atlasVisible);
  atlasSelection = atlasId({type,key});
  const i = items.findIndex(item => atlasId(item) === atlasSelection);
  const steps = i < 0 ? "" : `<div class="spec-steps">${[-1,1].map(delta => {
    const entry = items[i+delta];
    return (delta === 1 ? `<span>${i+1} / ${items.length}</span>` : "") +
      `<button class="button" aria-label="${delta < 0 ? "上一项" : "下一项"}" ${entry ?
        `data-action="${entry.type}-detail" data-atlas-entry="${entry.type}" data-${entry.type === "crop" ? "crop" : "kind"}="${entry.key}"` : "disabled"}>${delta < 0 ? "‹" : "›"}</button>`;
  }).join("")}</div>`;
  const back = tank ? '<button class="button" data-action="tank-manage" data-dialog-back="tank-manage">返回养鱼舱</button>' :
    '<button class="button" data-action="atlas" data-dialog-back="atlas">返回图鉴</button>';
  showDialog(title, "", `<div class="spec-layout" data-rank="${items[i]?.rank ?? Math.max(0, atlasRanks.indexOf(badge))}">
    <div class="spec-portrait"><div class="spec-pool ${land ? "land" : clearBodySpecies.has(key) && atlasFound({type,key}) ? "deep-water" : ""}">${art}</div>
    <div class="spec-paper"><strong>${atlasBadge(badge)} ${name}</strong><small>${meta}</small></div></div>
    <section class="spec-paper spec-notes manor-scrollbar">${notes}</section></div>`,
    back + steps + action, true, "atlas-page", tank ? "" : "atlas");
}
function wildlifeDetail(key) {
  const item = WILDLIFE_ATLAS[key], gift = wildlifeGift(key);
  atlasPage({type:"wildlife",key,title:"庄园邻居",land:true,art:wildlifeArt(key),name:item.name,badge:item.habitat,
    meta:item.actions.join(" · "),notes:`<h3>邻居日记</h3><p>${item.text}</p>${gift ?
      `<div class="spec-note">${gift.daily} · ${gift.effect}<br>${gift.pickup}，每天最多 1 份，未拾取不累积。<br>${gift.status}</div>` : ""}
      <button class="button" data-action="wildlife-greet">和它打招呼</button>`,
    action:'<button class="button primary" data-action="close">回到庄园</button>'});
}
function fishDetail(key, from = "atlas") {
  const f = FISH[key], first = state.discoveries[key], found = first !== undefined;
  const owned = state.fish.filter(fish => fish.kind === key).length;
  const fresh = f.water === "fresh";
  const bait = f.fertilizer ? M.BAIT_RECIPES.fruit : f.habitat === "bottom" ? M.BAIT_RECIPES.herb : null;
  const source = (fresh ? "垂钓或开启淡水鱼苗袋时有机会遇见。" : "在钓鱼区垂钓时有机会遇见。") +
    (bait ? `${bait.name}更容易钓到${bait.preference}。` : "");
  const resident = f.fertilizer ? `${M.FERT[f.fertilizer].name} · 每份催熟 ${shortDuration(M.FERT[f.fertilizer].hours)}<br>每 ${R.productionHours} 小时产 1 份，每个产肥位最多暂存 ${R.storageLimit} 份` : aquaticUse(key);
  atlasPage({type:"fish",key,title:"水族图鉴",tank:from === "tank",art:fishArt(key,!found),name:found ? f.name : "???",badge:f.quality,
    meta:`${fresh ? "淡水" : "海水"} · ${found ? fishSize(key) : "尚未收录"}`,
    notes:`<h3>${found ? "相遇记录" : "发现线索"}</h3>${found ? `<p>${f.description}</p>
      <div>${FarmArt.ui("clock")}首次相遇<b>第 ${first} 天</b></div><div>${FarmArt.ui("house")}目前拥有<b>${owned} ${f.fertilizer ? "尾" : "位"}</b></div>
      <div>${FarmArt.ui("coin")}卖出价<b>${M.sellPrice(key,FISH)} 积分</b></div><p class="spec-note">${resident}</p>` : `
      <div>${FarmArt.ui("fish")}分类<b>${f.fertilizer ? "鱼类" : "观赏水族"}</b></div>
      <div>${FarmArt.ui("water")}水域<b>${fresh ? "淡水" : "海水"}</b></div>`}
      <p class="${found ? "" : "spec-note"}">${source}</p>${fresh ? '<button class="button" data-action="shop-tab" data-tab="aquatic" data-product="fry">淡水鱼苗袋</button>' : ""}`,
    action:'<button class="button primary" data-action="fishing">去钓鱼</button>'});
}

function memoriesDialog() { GardenJournal.diary(); }
function ledgerDialog() { GardenJournal.ledger(); }

// 成长路线和领取结果共用物品图、名称及用途。
function levelRewardItems(reward) {
  const items = Object.entries(reward.seeds || {}).map(([key, count]) => {
    const crop = M.CROPS[key];
    const use = crop.bait ? `收获后可换${crop.bait === "rainbowBait" ? "彩虹" : "普通"}鱼饵`
      : crop.fertilizer ? `剪花可得${M.FERT[crop.fertilizer].name}`
      : crop.sell === null ? "开花观赏、点亮图鉴" : "在背包选种播种";
    return { key: `seed:${key}`, art: FarmArt.packet(key), name: `${crop.name}种子`, count, use };
  });
  for (const [key, count] of Object.entries(reward.fertilizers || {})) {
    const f = M.FERT[key];
    items.push({ key: `fert:${key}`, art: fertilizerArt(key), name: f.name, count, use: `每份缩短 ${shortDuration(f.hours)}` });
  }
  if (reward.water) items.push({ key: "water", art: toolSprite("water"), name: "水滴", count: reward.water, use: `播种后首浇，复收可补 ${R.regrowthWater} 滴` });
  if (reward.bait) items.push({ key: "bait", art: '<img src="knowledge-garden-v19/incoming/farm-r2/sprites/icon-bait.webp" alt="">', name: "普通鱼饵", count: reward.bait, use: "免费次数用完后使用" });
  if (reward.rainbowBait) items.push({ key: "rainbowBait", art: '<img src="knowledge-garden-v19/incoming/farm-r2/sprites/icon-bait-rainbow.webp" alt="">', name: "彩虹鱼饵", count: reward.rainbowBait, use: "选用后保证上钩" });
  return items;
}

function levelFacilityUnlocks(lv) {
  const names = Object.values(M.FACILITIES).filter(f => f.gardenLevel === lv).map(f => f.name);
  for (const tier of R.purifierLevels) {
    if (tier.gardenLevel === lv) names.push(`海水过滤器${tier.level > 1 ? ` Lv.${tier.level}` : ""}`);
  }
  M.COMPOST_RULES.levels.forEach((tier, i) => {
    if (i && tier.gardenLevel === lv) names.push(`堆肥箱 Lv.${i+1}`);
  });
  return names;
}
function levelUnlockItems(lv) {
  const {plots, crops} = M.unlocksAt(lv);
  const items = levelFacilityUnlocks(lv);
  if (plots) items.push(`新增 ${plots} 块地`);
  return items.concat(crops.map(key => M.CROPS[key].name));
}

// 三个入口共享一副画框。只保留本次打开期间的浏览位置，奖励和进度始终从存档重算。
const growthTabs = [["daily", "每日任务", "receipt"], ["level", "等级奖励", "crate"], ["collections", "庄园成就", "coin"]];
const growthTrack = (value, max, label, start = 0) =>
  `<div class="gr-track" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuenow="${value}" aria-valuemax="${max}"><i style="width:${max > start ? Math.max(0, value - start) / (max - start) * 100 : 0}%"></i></div>`;
const growthDot = '<i class="gr-dot" aria-label="有奖励待领"></i>';
const growthTick = '<i class="gr-tick" aria-hidden="true">✓</i>';

function dailyDialog() {
  growthDialog("daily");
}
function growthDialog(tab, choice) {
  const dialog = $("#dialog");
  const continuing = !$("#modal").hidden && dialog.dataset.family === "growth-dialog";
  if (continuing && dialog.dataset.syncView !== tab) GardenFX.clearPanel();
  const back = continuing ? dialog.querySelector(".dialog-close").dataset.dialogBack :
    !$("#modal").hidden && dialog.dataset.family === "atlas-dialog" ? "atlas" : "";
  const pending = M.pendingLevelRewards(state);
  const medals = Object.entries(M.COLLECTIONS).map(([key, item]) => {
    const p = M.collectionProgress(state, key, FISH);
    return { key, ...item, award:item.count, ...p, ready: !p.claimed && p.unlocked && p.count >= p.target };
  });
  const ready = medals.find(m => m.ready);
  const view = continuing ? dialog.dataset : {};
  const level = (tab === "level" && choice) || Number(view.growthLevel) || pending[0] || M.level(state);
  const key = (tab === "collections" && choice) || view.growthMedal || ready?.key || medals.find(m => !m.claimed)?.key || medals[0].key;
  const due = {daily: M.availableDailyWater(state) > 0, level: pending.length > 0, collections: !!ready};
  const nav = growthTabs.map(([id, name, art]) =>
    `<button type="button" data-action="growth-tab" data-tab="${id}" aria-pressed="${tab === id}">${FarmArt.ui(art)}${name}${due[id] ? growthDot : ""}</button>`).join("");
  const {body, foot} = tab === "daily" ? dailyGrowthPanel() : tab === "level" ? levelGrowthPanel(level, pending) : achievementPanel(medals, key);
  showDialog("庄园成长", "", `<nav class="growth-tabs" aria-label="庄园成长">${nav}</nav>
    <div class="gr-paper manor-scrollbar">${body}</div>`, foot, false, "growth-dialog", back);
  Object.assign(dialog.dataset, {syncView:tab, growthLevel:level, growthMedal:key});
  if (choice) dialog.querySelector('.gr-page [aria-pressed="true"]')?.focus({preventScroll:true});
}

function dailyGrowthPanel() {
  const done = state.dailyDone.filter(Boolean).length, claimed = M.dailyWaterClaimed(state);
  const pending = M.pendingDailyWater(state);
  const available = M.availableDailyWater(state);
  const { done: targets, spent } = M.quoteWater(state, FarmUI.plotsIn("dry"));
  const plots = available ? 0 : targets.length;
  // 旧存档当天可能已按旧规则领取更多，提示下一次实际可增加的水量。
  const earned = claimed + pending, next = R.dailyWaterTiers.findIndex(w => w > earned);
  const hint = next < 0 ? (done === R.dailyWaterTiers.length ? "今日任务全部完成" : "今日水滴已达上限") :
    !done && !claimed ? `完成任意 1 项可领 ${R.dailyWaterTiers[0]} 滴` : `再完成 ${next + 1 - done} 项，多领 ${R.dailyWaterTiers[next] - earned} 滴`;
  const steps = R.dailyWaterTiers.map((water,i) => `<div class="gr-step ${i < done ? "reached" : ""}">
    <span>${FarmArt.ui("water")}${i < done ? growthTick : ""}</span><b>${i+1} 项 <em>累计 ${water} 滴</em></b></div>`).join("");
  const arts = {
    checkin: `<span class="gr-calendar">${FarmArt.ui("coin")}</span>`,
    daily_note: '<span class="gr-notebook"></span>',
    daily_bookmark: dockArt("atlas")
  };
  // 仅在当前任务页从待办变为完成时盖章，重开、切页和跨天不重播。
  const previous = $("#modal").hidden ? null : $("#dialog .gr-tasks");
  const pendingKeys = previous && previous.dataset.day === state.dayKey && !document.hidden
    ? new Set([...previous.querySelectorAll("button[data-quest]")].map(button => button.dataset.quest)) : null;
  const tasks = GardenLive.quests.map((q, i) => {
    const name = esc(q.label || q.key);
    const status = state.dailyDone[i] ?
      `<b class="gr-done${pendingKeys?.has(q.key) ? " stamped" : ""}"><span class="gr-badge" aria-hidden="true">${growthTick}${FarmArt.ui("leaves-left")}</span><span class="gr-label">已完成</span></b>` :
      `<button class="button" data-action="complete-daily" data-index="${i}" data-quest="${esc(q.key)}" aria-label="去完成：${name}">去完成</button>`;
    return `<article><div class="gr-illustration" aria-hidden="true">${arts[q.key] || FarmArt.ui("receipt")}</div><h3>${name}</h3>${status}</article>`;
  }).join("");
  const label = plots ? `浇灌 ${plots} 块地` : available ? `领取 ${available} 滴` : pending ? "水桶已满" : claimed ? "已领取" : "待完成";
  const note = plots ? `将消耗 ${spent} 滴${pending ? ` · 待领 ${pending} 滴` : ""}` :
    pending > available ? `另有 ${pending - available} 滴今天可再领` : `储水桶 ${state.water} / ${R.waterCap} 滴`;
  return {
    body: `<div class="gr-page gr-daily"><div class="gr-summary"><div><h3>今日进度 <b>${done} / ${R.dailyWaterTiers.length}</b></h3><small>${hint}</small></div>
      <div class="gr-steps">${growthTrack(done, R.dailyWaterTiers.length, "已完成任务", 1)}${steps}</div></div>
      <div class="gr-tasks" data-day="${esc(state.dayKey)}">${tasks}</div></div>`,
    foot: `<div class="gr-note" aria-live="polite"><strong>${available ? `可领取 ${available} 滴` : pending ? "储水桶已满" : `今日已领 ${claimed} 滴`}</strong><small>${note}</small></div>
      <button class="button primary" data-action="${plots ? pending ? "growth-water" : "pour-dry" : "claim-all-daily-water"}" ${available || plots ? "" : "disabled"}>${FarmArt.ui("water")}${label}</button>`
  };
}

function levelGrowthPanel(level, pending) {
  const info = M.levelInfo(state.xp), special = level % 5 === 0;
  const current = info.next ? state.xp - info.at : 1, max = info.next ? info.next - info.at : 1;
  const start = Math.floor((level - 1) / 5) * 5 + 1, end = Math.min(start + 4, R.levels.length);
  const arrow = (n, label, text) => `<button class="button gr-arrow" data-action="level-select" data-level="${n}" aria-label="${label}" ${n < 1 || n > R.levels.length ? "disabled" : ""}>${text}</button>`;
  const stops = Array.from({length:end - start + 1}, (_,i) => {
    const n = start + i, ready = pending.includes(n), locked = n > info.lv;
    const art = locked ? FarmArt.ui("lock") : n % 5 === 0 ? FarmArt.ui("crate") : levelRewardItems(M.LEVEL_REWARDS[n])[0].art;
    return `<button class="gr-stop${ready ? " ready" : ""}" data-action="level-select" data-level="${n}" aria-pressed="${n === level}">
      <span class="gr-art">${art}</span><b>Lv.${n}</b><small>${locked ? "未解锁" : ready ? "可领取" : "已领取"}</small>${ready ? growthDot : ""}</button>`;
  }).join("");
  const ready = pending.includes(level), locked = level > info.lv;
  const label = level === 1 ? "见面礼" : special ? "里程碑礼包" : "成长补给";
  const unlocks = levelUnlockItems(level).join("、");
  const infoText = locked ? `还差 ${R.levels[level-1] - state.xp} 经验` : ready ? `有 ${pending.length} 级奖励待领` : "奖励已入账";
  const loot = levelRewardItems(M.LEVEL_REWARDS[level]).map(({art,name,count,use}) =>
    `<div class="gr-item" aria-label="${name} ×${count}，${use}"><span class="gr-art">${art}</span>${name}<b>×${count}</b></div>`).join("");
  const gift = !locked && !ready ? dockArt("backpack") : special ?
    `<span class="gr-chest"><i></i>${FarmArt.ui("coin")}</span>` : FarmArt.ui("house");
  const action = ready ? `<button class="button primary" data-action="level-claim" data-level="${level}">领取 Lv.${level} ${special ? "礼包" : "奖励"}</button>` :
    pending.length ? `<button class="button primary" data-action="level-select" data-level="${pending[0]}">查看待领奖励</button>` :
    `<button class="button primary" data-action="bag">${dockArt("backpack")}查看背包</button>`;
  return {
    body: `<div class="gr-page gr-level"><div class="gr-xp"><h3>庄园 Lv.${info.lv}</h3>${growthTrack(current,max,"本级经验")}<small>${info.next ? `${current} / ${max} 经验` : "已满级"}</small></div>
      <nav class="gr-route" aria-label="等级奖励路线">${arrow(start-1,"前 5 级","‹")}${stops}${arrow(end+1,"后 5 级","›")}</nav>
      <section class="gr-reward"><div class="gr-shine" aria-hidden="true">${gift}</div>
      <div class="gr-loot"><h3>Lv.${level} · ${label}</h3><div class="gr-items">${loot}</div>
      <small>${locked ? infoText+" · " : ""}${unlocks ? "解锁 "+unlocks : "升级奖励"}</small></div></section></div>`,
    foot: `<strong class="gr-level-note" aria-live="polite">${infoText}</strong>
      ${pending.length > 1 ? `<button class="button" data-action="level-claim-all">全部领取 (${pending.length})</button>` : ""}${action}`
  };
}

function achievementPanel(medals, key) {
  const selected = medals.find(m => m.key === key);
  const { name, title, type, count, target, unlocked, ready, claimed, level, seed, award } = selected;
  const goals = {crop:"收获或盛开",rare:"收获或盛开",sea:"发现",fresh:"发现",fish:"集齐鱼类图鉴",creature:"集齐观赏水族图鉴",allcrop:"集齐作物图鉴",all:"集齐作物和水族图鉴"};
  const kinds = {crop:"作物",rare:"稀有作物",sea:"海水生物",fresh:"淡水生物"};
  const goal = goals[type] + (kinds[type] ? ` ${target} 种${kinds[type]}` : "");
  const art = {crop:"strawberry",allcrop:"sunflower",rare:"moonorchid",sea:"clown",fresh:"guppy",fish:"arowana",creature:"starfish"};
  const badge = m => {
    const icon = art[m.type];
    const picture = !icon ? FarmArt.ui("house") : FISH[icon] ? fishArt(icon) : FarmArt.icon(icon);
    const status = m.claimed ? growthTick : m.ready ? growthDot : !m.unlocked ? FarmArt.ui("lock","gr-lock") : "";
    return `<span class="gr-medal ${!m.claimed && !m.ready ? "dim" : ""}"><span class="gr-art">${picture}</span>${status}</span>`;
  };
  const seals = medals.map(m => `<button data-action="growth-medal" data-collection="${m.key}" aria-pressed="${m.key === key}"
    aria-label="${m.name}，${m.claimed ? "已领取" : m.ready ? "可领取" : m.unlocked ? "收集中" : "未解锁"}">${badge(m)}${m.name}</button>`).join("");
  const caption = claimed ? "已收下纪念称号" : ready ? "称号和种子一起领取" : unlocked ? "达成目标后领取" : "可提前积累进度";
  const action = claimed ? "已领取" : ready ? "领取奖励" : unlocked ? "收集中" : `Lv.${level} 解锁`;
  return {
    body: `<div class="gr-page gr-medals"><section><h3>成就徽章 <b>已点亮 ${medals.filter(m => m.claimed).length} / ${medals.length}</b></h3>
      <div class="gr-seals">${seals}</div></section>
      <section class="gr-detail"><div class="gr-shine">${FarmArt.ui("leaves-left")}${badge(selected)}${FarmArt.ui("leaves-right")}</div>
      <h3>${name}</h3><b>称号 · ${title}</b><small>${goal}　${count} / ${target}</small>${growthTrack(count,target,name+"进度")}</section></div>`,
    foot: `<div class="gr-art">${FarmArt.packet(seed)}</div><div class="gr-note" aria-live="polite"><strong>${M.CROPS[seed].name}种子 ×${award}</strong><small>${caption}</small></div>
      <button class="button primary" data-action="collection-claim" data-collection="${key}" ${ready ? "" : "disabled"}>${action}</button>`
  };
}

// 与庄园其他收集动作共用飞入层。只展示服务端确认的实际入账，批量按种类合并。
async function claimGrowth(button) {
  const session = state, dialog = $("#dialog"), tab = dialog.dataset.syncView;
  const action = button.dataset.action, key = button.dataset.collection;
  const level = Number(dialog.dataset.growthLevel), beforeWater = session.water;
  const items = new Map();
  let message = "";
  let panelShowsResult = false;
  button.disabled = true;
  try {
    if (action === "growth-water") {
      const watered = await M.water(session, FarmUI.plotsIn("dry"));
      if (watered.length) message = `浇灌了 ${watered.length} 块地 · 消耗 ${beforeWater - session.water} 滴`;
    } else if (action === "claim-all-daily-water") {
      const reward = await M.claimAllDailyWater(session);
      if (reward) {
        items.set("water", {key:"water", art:FarmArt.ui("water"), count:reward.water});
        message = `水滴 +${reward.water}${reward.pending ? ` · 余下 ${reward.pending} 滴今日可继续领取` : ""}`;
        panelShowsResult = !reward.pending;
      }
    } else if (action === "collection-claim") {
      if (await M.claimCollection(session, key, FISH)) {
        const reward = M.COLLECTIONS[key];
        items.set(key, {art:FarmArt.packet(reward.seed), count:reward.count});
        message = `获得称号「${reward.title}」`;
      }
    } else {
      const levels = action === "level-claim-all" ? await M.claimAllLevelRewards(session) :
        await M.claimLevelReward(session, level) ? [level] : [];
      for (const n of levels) {
        for (const item of levelRewardItems(M.LEVEL_REWARDS[n])) {
          if (item.key === "water") item.count = Math.max(0, session.water - beforeWater);
          if (item.count) items.set(item.key, {...item, count:item.count + (items.get(item.key)?.count || 0)});
        }
      }
      if (levels.length) message = levels.length > 1 ? `已收下 ${levels.length} 级奖励` : `Lv.${levels[0]} 奖励已放进背包`;
      panelShowsResult = true;
    }
    if (state !== session) return;
    update();
    // 请求期间允许关闭、返回图鉴。旧回执不重新打开弹框，也不接管新面板的焦点。
    const current = !$("#modal").hidden && dialog.dataset.family === "growth-dialog" && dialog.dataset.syncView;
    if (current) {
      const animate = message && button.isConnected && tab === current && GardenFX.enabled();
      const chest = animate && dialog.querySelector(".gr-chest");
      growthDialog(current);
      if (animate) {
        const shine = dialog.querySelector(".gr-shine");
        const source = (shine?.offsetWidth ? shine : dialog.querySelector(".gr-items")) ||
          [...dialog.querySelectorAll(".gr-step.reached > span")].pop() || dialog.querySelector(".dialog-foot");
        if (chest && source === shine) {
          source.append(chest);
          chest.classList.add("opening");
          chest.animate([{opacity:1},{opacity:1,offset:.56},{opacity:0}],{duration:530}).finished.then(()=>chest.remove(),()=>chest.remove());
        }
        GardenFX.burst(source, {panel:true, count:10, spread:56, kind:tab === "daily" ? "drop" : "spark"});
        // 快速连领也限制同屏飞行物数量，完整数量由已同步的背包和水桶展示。
        const room = 9 - document.querySelectorAll("#modal .fx-panel .fly-item").length;
        if (items.size && room > 0) GardenFX.receive(source, [...items.values()].slice(0, room));
        GardenFX.bump(source.querySelector(".gr-medal") || source);
      }
    }
    // 切走后仍需告知到账，称号、待领余量和耗水量也单独反馈。
    if (message) {
      if (panelShowsResult && tab === current) announce(message);
      else toast(message);
    }
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

function lockToolbar(locked) {
  document.
  querySelectorAll(".prototype-controls button,.prototype-controls select").
  forEach((x) => x.disabled = locked);
}
function advance(hours) {
  if (!M.advance(state, hours)) return;
  closeDialog();
  if (view === "tree") update();else
  render();
  toast(`已模拟到${timeLabel()}`);
}
function applyDensity(relayout = true) {
  const mobile = manorMobileLayout();
  // Only UI chrome grows on large desktop viewports; calibrated scene geometry stays at --d=1.
  const d = mobile ? 1 : view === "tree" ? Math.max(1, Math.min(1.5, innerWidth / 1600, innerHeight / 900)) :
  { compact: 0.88, standard: 1, comfortable: 1.12 }[
  $("#densitySelect").value];

  const vals = {
    font: 14,
    small: 12,
    space: 16,
    control: 38,
    pad: 24,
    heading: 22,
    large: 32
  };
  if (mobile)
  Object.assign(vals, { pad: 16, space: 14, heading: 20, large: 28 });
  document.documentElement.style.setProperty("--d", view === "tree" ? 1 : d);
  document.documentElement.style.setProperty("--game-ui-d", d);
  Object.entries(vals).forEach(([k, v]) =>
  document.documentElement.style.setProperty("--" + k, v * d + "px")
  );
  const changed =
  document.documentElement.classList.contains("light-note-mobile-rendering") !== mobile;
  document.documentElement.classList.toggle(
    "light-note-mobile-rendering",
    mobile
  );
  const labHeight = $(".prototype-lab > summary").getBoundingClientRect().height;
  document.documentElement.style.setProperty("--garden-chrome", (labHeight ? labHeight + 2 : 0) + "px");
  if (relayout && changed && view === "tree" && $("#tankSpot")) render({ relayout: true });
  requestAnimationFrame(positionFeedback);
}
function init() {
  $(".prototype-lab").addEventListener("toggle", () => requestAnimationFrame(positionFeedback));
  // Scroll events do not bubble. Capture once for dialogs and lists rebuilt during play.
  const scrollbarTimers = new WeakMap();
  document.addEventListener("scroll", ({ target }) => {
    if (!target.classList?.contains("manor-scrollbar")) return;
    clearTimeout(scrollbarTimers.get(target));
    target.classList.add("is-scrolling");
    scrollbarTimers.set(target, setTimeout(() => {
      target.classList.remove("is-scrolling");
      scrollbarTimers.delete(target);
    }, 700));
  }, { capture: true, passive: true });
  // 只有 Tab 键导航才显示焦点框；按下鼠标或触摸即退出键盘模式
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab") document.documentElement.classList.add("kbd-nav");
    },
    true
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      document.documentElement.classList.remove("kbd-nav");
      if (!e.target.closest('#tankProduction,[data-action="tank-manage"],.production-scrim')) closeTankManagement(false);
    },
    true
  );
  document.addEventListener("focusin", (e) => {
    if (!e.target.closest('#tankProduction,[data-action="tank-manage"]')) closeTankManagement(false);
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-action]") || GardenGuide.extraTarget(e);
    if (!b || b.disabled) return;
    const a = b.dataset.action;
    // Leaving never waits for a cast, guide or pending command receipt.
    if (a === "exit") { requestManorExit(b); return; }
    if (a === "reset-test") {
      showDialog("重置测试庄园", "Root 流程测试", '<p>从见面礼和首次引导重新开始。测试进度保留在当前标签页，刷新后继续测试；点击“返回正式庄园”恢复正式进度。测试中的购买、出售和奖励不会写入正式积分与资产。</p>', '<button class="button" data-action="close">取消</button>'+ (GardenLive.testing ? '<button class="button" data-action="restore-formal">返回正式庄园</button>' : '') + '<button class="button primary" data-action="confirm-reset-test">重新开始测试</button>');
      $("#dialog").classList.add("reset-test-dialog");
      return;
    }
    if (a === "confirm-reset-test" || a === "restore-formal") {
      b.disabled = true;
      try { await (a === "restore-formal" ? GardenLive.restoreFormal() : GardenLive.resetTest()); }
      catch { b.disabled = false; toast("暂时无法重置，请稍后重试"); }
      return;
    }
    if (fishingBusy() && a !== "close" && a !== "cast" && !castFreeAction(a, b)) {toast("等这一竿收完再操作");return;}
    if (!["plot", "fert-select", "fert-cancel", "tool-select", "tools-toggle", "tool-cancel"].includes(a)) FarmUI.cancelTool();
    // 引导期间只响应引导里的操作和第 1 块地
    if (state.guide && !["guide-adopt", "plot", "close"].includes(a) && !(state.guide === "plant" && a === "plant-seed")) return;
    switch (a) {
      case "dialog-back":
        backFromDialog();
        break;
      case "close":
        closeDialog();
        break;
      case "rules":
        rulesDialog();
        break;
      case "open-tree":
        view = "tree";
        $("#viewSelect").value = view;
        render();
        break;
      case "guide-skip":
        await GardenLive.dismissGuide(state);
        syncGuide();
        break;
      case "guide-done":
        if (state.discoveryGuide === "observe") {await GardenLive.dismissGuide(state);update();}
        break;
      case "manor-menu":await GardenLive.menu();break;
      case "help-tab":
      case "help-filter": {
        if (a === "help-tab") helpTab = b.dataset.tab;
        helpFilter = a === "help-filter" ? b.dataset.filter || "all" : "";
        if (view === "rules") render();
        else rulesDialog(helpFilter);
        $(helpFilter ? '.book-filter [aria-pressed="true"]' : '.book-tabs [aria-pressed="true"]')?.focus({preventScroll:true});
        break;
      }
      case "guide-adopt":{
          const from = b.getBoundingClientRect();
          // 收下见面礼：30 滴水 + 3 包小萝卜种子，接着引导在第 1 块地播种
          if (!(await M.adopt(state))) break;
          state.guide = "plant";
          update();
          GardenFX.receive(from, levelRewardItems(M.LEVEL_REWARDS[1]));
          break;
        }
      case "level-claim-all":
      case "level-claim":
      case "growth-water":
      case "claim-all-daily-water":
      case "collection-claim":
        await claimGrowth(b);
        break;
      case "growth-tab":
        growthDialog(b.dataset.tab);
        break;
      case "growth-medal":
        growthDialog("collections", b.dataset.collection);
        break;
      case "level-select":
        growthDialog("level", +b.dataset.level);
        break;
      case "collections":
      case "level":
      case "daily":
        growthDialog(a);
        break;
      case "complete-daily":
        GardenLive.tasks(+b.dataset.index);
        break;
      case "bait":
        try {localStorage.setItem("manor-bait-chest-seen", "1");} catch {}
        $(".bait-chest")?.classList.remove("unseen");
        baitDialog();
        break;
      case "preview-bait":
        baitDialog(b.dataset.kind);
        break;
      case "bait-workshop":
        FarmFacilities.openBaitRecipe(b.dataset.kind);
        break;
      case "select-bait":
        if (!(await M.selectBait(state, b.dataset.kind))) break;
        try {localStorage.setItem("manor-preferred-bait", state.preferredBait);} catch {}
        update();
        if (b.isConnected && !$("#modal").hidden) closeDialog();
        toast("已装备" + FarmFacilities.baitInfo(state.preferredBait).name);
        break;
      case "cast-bait":
        setManorArea("bay");
        await cast(null, b.dataset.kind);
        break;
      case "buy-bait":
        FarmUI.purchase("bait", 1);
        break;
      case "fishing":
        focusFishing();
        break;
      case "dismiss-catch":
        catchResult = null;
        updatePond();
        break;
      case "area-garden":
        await navigateManorArea("garden");break;
      case "area-bay":
        await navigateManorArea("bay");break;
      case "cast":
        setManorArea("bay");
        await cast(e);
        break;
      case "tank-manage":
        await toggleTankManagement(b);
        break;
      case "production-tab":
        productionTab = b.dataset.tab === "show" ? "show" : "farm";renderProduction();break;
      case "farm":
        // 从观赏页进入完整管理弹框时，直接定位到观赏位。
        openResidents(null, b.closest("#tankProduction") && productionTab === "show"
          ? R.farmSlots + Math.max(0, state.showSlots.findIndex(Boolean)) : null);
        break;
      case "resident":
        await residentPanel.handle(b);
        break;
      case "production-close":
        closeTankManagement();
        break;
      case "collect":{
          const from = b.getBoundingClientRect();
          const before = { ...state.fertilizers };
          const n = b.dataset.slot === undefined ? await M.collect(state, FISH) : await M.collectSlot(state, +b.dataset.slot, FISH);
          if (n) {
            update();
            GardenFX.receiveFertilizers(from, before, state.fertilizers);
            announce(`收集了 ${n} 份催熟肥`);
          }
          break;
        }
      case "sell-confirm":
        await doSell(+b.dataset.fish, b.getBoundingClientRect());
        break;
      case "sell":
        await sellFlow(+b.dataset.fish, b.getBoundingClientRect());
        break;
      case "wildlife-greet": {
        const animal = $("#dialog .spec-pool > :first-child");
        if (animal?.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          animal.getAnimations().forEach(animation => animation.cancel());
          animal.animate([{translate:"0 0"},{translate:"-5% -10%",rotate:"-5deg"},{translate:"4% 0"},{translate:"0 0"}], {duration:560});
        }
        break;
      }
      case "wildlife-detail":
        wildlifeDetail(b.dataset.kind);break;
      case "atlas":
        atlasDialog();
        break;
      case "atlas-garden":
        closeDialog();
        await navigateManorArea("garden");
        break;
      case "atlas-filter":
        if (b.dataset.kind) atlasFilter = b.dataset.kind;
        atlasRank = b.dataset.rank === atlasRank ? "" : b.dataset.rank || "";
        atlasDialog();
        break;
      case "fish-detail":
        fishDetail(b.dataset.kind, b.dataset.from);
        if (b.dataset.atlasEntry === "fish") void readAtlasEntry("fish", b.dataset.kind);
        break;
      case "memories":
        memoriesDialog();
        break;
      case "enter-garden":{
          view = "tree";
          $("#viewSelect").value = view;
          render();
          break;
        }
      case "ledger":
        ledgerDialog();
        break;
      default:
        if (!(await FarmFacilities.handle(a, b))) await FarmUI.handle(a, b, e);
    }
  });
  $("#modal").addEventListener("click", (e) => {
    if (e.target === $("#modal")) backFromDialog();
  });
  document.addEventListener("keydown", (e) => {
    if (manorHotkey(e)) return;
    if ($("#modal").hidden) {
      if (e.key === "Escape") {
        document.documentElement.classList.remove("kbd-nav");
        if ($("#tankProduction") && !$("#tankProduction").hidden) {e.preventDefault();closeTankManagement();} else
        FarmUI.cancelTool(true);
      }
      if (e.target.matches('.production-tabs [role="tab"]') && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        productionTab = e.key === "Home" ? "farm" : e.key === "End" ? "show" : productionTab === "farm" ? "show" : "farm";
        renderProduction();
        $(`.production-tabs [data-tab="${productionTab}"]`).focus({ preventScroll: true });
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();e.stopPropagation();
      document.documentElement.classList.remove("kbd-nav");
      backFromDialog(true);
    }
    if (e.key === "Tab") {
      const items = [
      ...$("#dialog").querySelectorAll(
        'button:not(:disabled),input,select,[tabindex="0"]'
      )];

      if (!items.length) {
        e.preventDefault();
        return;
      }
      const index = items.indexOf(document.activeElement);
      if (e.shiftKey && index <= 0) {
        e.preventDefault();
        items.at(-1).focus();
      } else if (!e.shiftKey && index === items.length - 1) {
        e.preventDefault();
        items[0].focus();
      }
    }
  });
  const previewCreatures = Object.keys(FISH).filter((k) => FISH[k].group === "creature");
  const longBodyPreview = document.createElement("option");
  longBodyPreview.value = "serpentine";
  longBodyPreview.textContent = "长身游动 · 电鳗 / 皇带鱼";
  $("#sceneSelect").append(longBodyPreview);
  ["新水族 · 溪流与甲壳", "新水族 · 海洋与漂游"].forEach((label, i) => {const option = document.createElement("option");option.value = `newlife-${i}`;option.textContent = label;$("#sceneSelect").append(option);});
  for (let i = 0; i < Math.ceil(previewCreatures.length / 3); i++) {
    const option = document.createElement("option");
    option.value = `motion-${i}`;
    option.textContent = `动作 ${i + 1} · ${previewCreatures.slice(i * 3, i * 3 + 3).map((k) => FISH[k].name).join(" / ")}`;
    $("#sceneSelect").append(option);
  }
  $("#sceneSelect").value = scene;
  $("#sceneSelect").addEventListener("change", (e) => {
    FishingInput.stop();
    scene = e.target.value;
    const rememberedBait = state.preferredBait;
    state = M.create(scene, FISH);
    FarmStage.setArea("garden");
    state.preferredBait = rememberedBait;
    FishMotion.forget();
    catchResult = null;
    fishingPhase = "idle";
    atlasFilter = "all";
    atlasRank = atlasSelection = "";
    atlasPositions.clear();
    render();
  });
  $("#viewSelect").addEventListener("change", (e) => {
    FishingInput.stop();
    view = e.target.value;
    render();
  });
  $("#themeToggle").addEventListener("click", () => {
    userTheme = userTheme === "dark" ? "light" : "dark";
    syncShell();
  });
  $("#deviceToggle").addEventListener("click", () => {
    const on = document.documentElement.classList.toggle("force-mobile");
    $("#shell").classList.toggle("mobile-preview", on);
    $("#deviceToggle").textContent = on ? "桌面预览" : "手机预览";
    applyDensity();
  });
  $("#densitySelect").addEventListener("change", () => applyDensity());
  $("#timeAdvance").addEventListener("click", () => advance(6));
  $("#dayAdvance").addEventListener("click", () => advance(24));
  $("#reset").addEventListener("click", () => {
    FishingInput.stop();
    const rememberedBait = state.preferredBait;
    state = M.create(scene, FISH);
    FarmStage.setArea("garden");
    state.preferredBait = rememberedBait;
    FishMotion.forget();
    catchResult = null;
    fishingPhase = "idle";
    atlasFilter = "all";
    atlasRank = atlasSelection = "";
    atlasPositions.clear();
    render();
    toast("已恢复当前场景的示例数据");
  });
  window.addEventListener("resize", () => {
    applyDensity();
    requestAnimationFrame(() => {
      GardenGuide.position();
      FarmStage.positionManagement();
    });
  });
  applyDensity();
  render();
  let tick = Date.now();
  setInterval(() => {
    const now = Date.now(),
      hours = (now - tick) / 3600000;
    tick = now;
    if (state.casting) return;
    M.advance(state, hours);
    if (document.hidden || view !== "tree") return;
    if ($(".garden-scene").dataset.resources !== [M.day(state), farmReady(), state.freeUsed, FarmUI.stateKey()].join("|")) update();else
    refreshClocks();
  }, 1000);
}
init();
if(typeof GardenStartup!=='undefined'){GardenStartup.mounted();GardenStartup.ready();}
