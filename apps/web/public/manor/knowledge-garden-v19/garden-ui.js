/* Confirmed manor renderer. Account mutations go through manor-live.js and the authenticated host. */
// An already-open page may request this UI after a release, with the previous
// classic runtime still in memory. Keep that page's artwork adapter compatible.
if(!FarmArt.html)FarmArt.html=markup=>typeof GardenStartup!=="undefined"&&GardenStartup.html?GardenStartup.html(markup):markup;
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
  fishingSpot = "sea",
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
  const rewardReady = M.pendingDailyWater(state) > 0;
  const pending = M.pendingLevelRewards(state).length;
  const pct = info.next ? (state.xp - info.at) / (info.next - info.at) * 100 : 100;
  return `<button class="hud-back" data-action="exit" title="返回轻笺" aria-label="返回轻笺"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="hud-identity"><button class="hud-stage" data-action="level" title="${pending ? pending + " 级奖励待领取" : "查看成长奖励"}" aria-label="庄园 Lv.${info.lv}，查看等级"><span class="hud-stage-name"><span class="hud-garden-badge" aria-hidden="true">${FarmArt.ui("crest")}</span><span id="phaseLabel"><span class="hud-manor-name">庄园 </span>Lv.${info.lv}</span>${pending ? `<span class="level-hud-pending" aria-label="${pending} 级奖励待领取">${pending}</span>` : ""}</span><span class="hud-growth"><span class="hud-growth-bar"><i id="hudGrowthBar" style="width:${pct}%"></i></span><span class="hud-growth-num">${info.next ? `<b id="hudGrowthNum">${state.xp - info.at}</b> / ${info.next - info.at}` : "已满级"}</span></span></button></div>${!isMobileView() ? `<nav class="game-dock" aria-label="庄园操作" id="gameTools">${dockHTML()}</nav>` : ""}<div class="hud-right"><div class="hud-resources" role="group" aria-label="资源"><button class="res-pill water" data-action="daily" aria-label="水滴 ${state.water} / ${R.waterCap}，通过每日任务和海水过滤器补水">${toolSprite("water")}<b id="waterCount">${state.water}</b><small>/ ${R.waterCap}</small></button><button class="res-pill" data-action="ledger" data-res="points" aria-label="积分 ${state.wallet}">${FarmArt.ui("coin", "res-icon")}<b id="wallet">${state.wallet}</b><small>积分</small></button></div><div class="hud-utils"><button class="util-btn ${rewardReady ? "has-reward" : ""}" data-action="daily" title="每日任务（${hotkeyOf("daily")}）" aria-keyshortcuts="${hotkeyOf("daily")}" aria-label="每日任务 ${done}/3${rewardReady ? "，有奖励可领取" : ""}">${toolSprite("daily")}<span>任务</span><b>${done}/3</b></button><button class="util-btn plain" data-action="memories" aria-label="庄园日记，相伴 ${M.day(state)} 天"><span class="util-days"><b id="companionDays">${M.day(state)}</b> 天</span><span>相伴</span></button><button class="util-btn round" data-action="manor-menu" aria-label="更多庄园操作" title="更多庄园操作">···</button></div></div>${document.getElementById("manor-icon-assets") && GardenLive.canTest ? `<button class="hud-reset util-btn round${GardenLive.testing ? " is-testing" : ""}" data-action="reset-test" aria-label="重置测试庄园" title="${GardenLive.testing ? "测试存档：重置或返回正式庄园" : "从初始引导开始测试"}"><img src="${manorIcons.reset}" alt="" draggable="false">${GardenLive.testing ? "<small>测试中</small>" : ""}</button>` : ""}<button class="hud-more" data-action="manor-menu" aria-label="更多庄园操作">${manorIcons?.more ? `<img src="${manorIcons.more}" alt="" draggable="false">` : "···"}${rewardReady ? '<i aria-hidden="true"></i>' : ""}</button>`;
}
// 底栏：图标 + 名称两层；养鱼舱入住数写在图标右下角的小牌子上（背包不写数字：种子和仓库两种数会被误读），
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
    '<div class="farm-destinations">' + (
    isMobileView() && FarmStage.cal().area === "garden" ? btn("area-garden", "garden", FarmArt.packet("radish"), "菜园", "当前区域") : "") +
    btn("bag", "bag", dockArt("backpack"), "背包", `种子 ${seeds}${crops ? `，仓库 ${crops}` : ""}${waiting ? `，待养 ${waiting}` : ""}`, "", !!state.rewards.__new) +
    btn("stall", "shop", dockArt("shop"), "商店", "种子和水族用品") + (
    isMobileView() && FarmStage.cal().area === "garden" ? "" : btn("tank-manage", "farm", dockArt("aquarium"), "养鱼舱", `入住 ${living} / ${R.farmSlots + R.showSlots}${waiting ? `，待养 ${waiting}` : ""}${ready ? `，${ready} 份肥料可领` : ""}`, `${living}/${R.farmSlots + R.showSlots}`, ready > 0)) +
    btn("atlas", "atlas", dockArt("atlas"), "图鉴", `已收集 ${dex} / ${dexAll}${unread ? `，${unread} 个新物种未查看` : ""}`, "", unread > 0) + "</div>");

}

// 播种、浇水后开放自由游玩；首钓与观察用可跳过的轻提示，安置沿用捕获弹框。
const WELCOME_GIFT_ART = `<div class="welcome-gift-art" aria-hidden="true">${FarmArt.ui("crate", "gift-crate")}<span class="gift-water">${toolSprite("water")}</span><span class="gift-seeds">${FarmArt.packet("radish")}</span></div>`;
function guideHTML() {
  const g = state.adopted ? state.guide : state.guide || "welcome";
  if (g === "welcome")
  return `<div class="guide-veil"></div><section class="guide-card" role="dialog" aria-modal="true" aria-labelledby="guideTitle"><h2 id="guideTitle">欢迎来到知识庄园</h2><div class="guide-card-content manor-scrollbar">${WELCOME_GIFT_ART}<p>在轻笺完成每日任务得到<strong>水滴</strong>，水滴用来浇灌你的菜地。<br>种子可以在商店买，最珍贵的种子只能靠坚持使用轻笺赢得。</p><div class="guide-gift">${toolSprite("water")}<span>见面礼 · 30 滴水 + 3 颗小萝卜种子</span></div></div><button class="guide-cta" data-action="guide-adopt">收下见面礼</button></section>`;
  const tip = (title, text) => `<div class="guide-tip" role="note"><strong>${title}</strong><span>${text}</span></div>`;
  if (g === "plant") return tip("第一步 · 播种", "点击亮起的土地，从背包选一颗小萝卜种子");
  if (g === "water") return tip("第二步 · 浇水", "再点一下这块地，用 5 滴水浇灌种子");
  if (!g && state.discoveryGuide && !state.casting) {
    const step = discoveryStep();
    if (step === "place") return "";
    const copy = {
      bay: ["点击路牌，前往海湾", "钓鱼和养鱼舱在海湾，作物会继续生长。"],
      fish: ["点击亮起的水面，抛出第一竿", "作物会继续生长，无需等待。"],
      observe: ["点击亮起的鱼舱，看看新伙伴", "展开管理面板，可以看到产肥倒计时。"]
    }[step];
    return `<canvas class="discovery-area" aria-hidden="true"></canvas><aside class="discovery-guide" role="note"><span class="guide-pointer" aria-hidden="true">↓</span><span class="guide-short">${{ bay: "点路牌去海湾", fish: "点水面钓鱼", observe: "点鱼舱看看" }[step]}</span><strong>${copy[0]}</strong><p>${copy[1]}</p><button class="guide-dismiss" data-action="guide-skip">稍后探索</button></aside>`;
  }
  return "";
}
function sceneHTML() {
  const cal = FarmStage.cal();
  return `<section class="garden-scene seaside-courtyard farm-staged" data-manor-area="${cal.area || "all"}" aria-label="知识庄园${cal.area === "garden" ? "菜园" : cal.area === "bay" ? "海湾" : ""}"><div class="scene-stage">${cal.skyBleed ? `<img class="scene-sky-bleed" src="knowledge-garden-v19/${cal.skyBleed.asset}" style="left:${cal.skyBleed.rect[0]}px;top:${cal.skyBleed.rect[1]}px;width:${cal.skyBleed.rect[2]}px;height:${cal.skyBleed.rect[3]}px" alt="" draggable="false">` : ""}<img class="garden-backdrop" ${cal.assetSources ? `srcset="${FarmStage.sourceSet(cal)}" sizes="100vw" ` : ""}fetchpriority="high" decoding="async" src="knowledge-garden-v19/${cal.asset}" data-water="knowledge-garden-v19/${cal.water}"${cal.preparedWater ? ` data-prepared-water="true" data-smooth="knowledge-garden-v19/${cal.smooth}"` : ""} alt="" draggable="false">${FarmArt.sceneDetails(cal)}${cal.tankAsset ? `<img class="main-tank-scenery" src="knowledge-garden-v19/${cal.tankAsset.asset}" style="left:${cal.tankAsset.rect[0]}px;top:${cal.tankAsset.rect[1]}px;width:${cal.tankAsset.rect[2]}px;height:${cal.tankAsset.rect[3]}px" alt="" draggable="false">` : ""}${FarmUI.layerHTML()}</div><div class="garden-vignette" aria-hidden="true"></div><header class="game-hud${document.getElementById("manor-icon-assets") && GardenLive.canTest ? " has-test-control" : ""}" id="gameHud">${hudHTML()}</header><div class="scene-tank ${M.tankSize(state, FISH)}" id="tankSpot" style="${tankStyle()}" data-residents="${tankHash()}">${aquariumArt()}<button class="aquarium-hit" data-action="tank-manage" aria-label="展开养鱼舱管理" aria-expanded="false" aria-controls="tankProduction" aria-haspopup="dialog"></button><div id="tankLabel" class="tank-caption"></div></div><div class="scene-pond" id="pondSpot">${pondArt()}<button class="pond-hit" data-action="cast" aria-label="在海边垂钓区抛竿"></button><span class="pond-hint"></span><div class="garden-catch" id="pondLabel" aria-live="polite"></div></div>${FarmUI.purifierHTML()}${FarmFacilities.sceneHTML()}<div class="production-scrim" data-action="production-close" aria-hidden="true" hidden></div><aside id="tankProduction" class="tank-production" role="dialog" aria-labelledby="productionTitle" hidden><header class="production-header"><h2 class="production-title" id="productionTitle" tabindex="-1">${dockArt("aquarium")}<span>养鱼舱 <small id="productionCount"></small></span></h2><button class="production-close" data-action="production-close" title="关闭管理" aria-label="关闭养鱼舱管理">×</button></header><div id="productionBody"></div></aside>${isMobileView() ? `<nav class="game-dock" aria-label="庄园操作" id="gameTools">${dockHTML()}</nav>` : ""}<div id="gardenGuide">${guideHTML()}</div><div class="tool-cursor" id="toolCursor" aria-hidden="true"></div><div class="farm-tool-mode" id="farmToolMode" role="status" hidden></div></section>`;
}

function treePage() {
  return `<main class="garden-play"><div class="garden-frame">${sceneHTML()}</div></main>`;
}

function workbenchPage() {
  const ripe = ripeCount(),
    dry = FarmUI.plotsIn("dry").length;
  return `<main class="content">${pageHead("工作台", "把今天的一点收获，留给未来的自己。")}<div class="workbench-grid"><section class="workbench-card"><div class="workbench-art farm-card-art">${FarmArt.cropCard("carrot", 4)}</div><div class="workbench-copy"><div class="row between"><h2>我的知识庄园</h2><span class="chip">庄园 Lv.${M.level(state)}</span></div><p>${ripe ? `${ripe} 块地可以收获了。` : dry ? `${dry} 块地等着浇水。` : "作物正在慢慢长大。"}水滴 ${state.water} 滴，今日免费垂钓还剩 ${remainingCasts()} 次。</p><button class="button primary" data-action="open-tree">回到庄园 ↗</button></div></section><section class="workbench-card workbench-notes"><h2>最近的笔记</h2>${["那些让我重新理解学习的句子", "如何把零散的灵感串起来", "给未来的自己留一份阅读清单"].map((x, i) => `<article><h3>${x}</h3><p>${i ? "昨天" : "今天"} · 学习与思考</p></article>`).join("")}<p class="muted small" style="margin-top:var(--space)">工作台示例内容</p></section></div></main>`;
}
let helpTab = "plant";
function rulesContent() {
  // 手机没有实体键盘，按键页只在电脑端出现
  const tabs = [["plant", "种植"], ["fish", "钓鱼"], ["tank", "养鱼"], ["facilities", "设施"], ["points", "积分"], ["collection", "收藏"], ...(isMobileView() ? [] : [["keys", "按键"]])];
  const tab = tabs.some(([key]) => key === helpTab) ? helpTab : "plant";
  const card = (n, title, body) => `<section class="help-step"><span>${n}</span><div><h3>${title}</h3><p>${body}</p></div></section>`;
  const cropCards = Object.values(M.CROPS).map((c) => `<article class="help-crop"><strong>${c.name}</strong><span>${c.first} 小时${c.sell === null ? "盛开" : "首收"}${c.harvests > 1 ? ` · 每 ${c.every} 小时再收，共 ${c.harvests} 轮` : ""}</span><small>${c.price === null ? "奖励种子" : `种子 ${c.price} 积分 · Lv.${c.unlock}`} · ${c.sell === null ? "长久观赏" : `每份卖 ${c.sell} 积分`}</small></article>`).join("");
  const pages = {
    plant: card("1", "选种子", "点空地选种子；也可以从背包选好，再连续点空地。") + card("2", "浇一次水，安心等成长", `每块地用 ${R.plantWater} 滴水开始生长。此后可以钓鱼、养鱼或离开，作物不会枯萎。`) + card("3", "成熟后点一下收获", `收获放进背包，可留作工坊和蜂箱材料，也可前往商店出售。复收作物会自然进入下一轮，每轮可花 ${R.regrowthWater} 滴补水加速，施肥额度单独计算。花朵采过后仍可观赏。`) + `<p class="help-note">开局 4 块田 · Lv.${Object.keys(R.plotsAt).slice(1).join(" / ")} 各开垦 1 块。</p><details class="help-details"><summary>查看作物时长与价格</summary><div class="help-crops">${cropCards}</div></details>`,
    fish: card("1", "到钓鱼区抛竿", `每天 ${M.dailyCastLimit(state)} 次免费，之后每竿用 1 份鱼饵。普通鱼饵 ${R.baitCost} 积分，也能用玉米换。`) + card("2", "咬钩后收竿", `点钓点收竿，也可以等自动收竿；反应快慢不改变结果。新用户仅首次固定获得珊瑚小丑鱼，此后基础上钩率 ${R.success * 100}%。连续空 ${R.pityCasts - 1} 竿后，第 ${R.pityCasts} 竿必得；成功后重新累计，跨日保留。`) + card("3", "决定新伙伴的去向", "首钓伙伴先放进养鱼舱；之后可以入住、收进背包或卖出。淡水与海水伙伴都能通过垂钓遇见，鱼苗袋还可必得一位淡水伙伴。") + `<details class="help-details"><summary>鱼饵与鱼苗袋</summary><p>免费、普通和定向鱼饵共用连续空竿进度。彩虹鱼饵可保证上钩，成功也会清空进度；保底不保证稀有度或新品种。</p><p>淡水鱼苗袋 ${R.fryPrice} 积分，每天最多 ${R.fryDaily} 袋，必得一位淡水生物。</p></details>`,
    tank: card("1", "安排入住", `${R.farmSlots} 个产肥位住鱼，${R.showSlots} 个观赏位住其他水族。每个产肥位每 ${R.productionHours} 小时产 1 份，最多暂存 ${R.storageLimit} 份，存满暂停。`) + card("2", "打开养鱼管理", "点菜单或场景中的养鱼舱展开管理面板，查看产肥进度并领取；再点一次即可收起。") + card("3", "把肥料撒在正在长的作物上", "常见 / 稀有 / 珍稀 / 传说鱼分别产 1 / 2 / 3 / 4 小时催熟肥。每轮最多缩短一半生长时间；换鱼会重置该位进度。") + `<p class="help-note">兔子每天留一份有机肥，可催熟 30 分钟；麻雀每天带一颗小萝卜种子。点小路上的礼物拾取，未领取的天数不累积。</p>`,
    points: card("1", "日常任务补水", `轻笺每日任务完成任意 1 项可领 ${R.dailyWaterTiers[0]} 滴水，2 项共 ${R.dailyWaterTiers[1]} 滴，3 项共 ${R.dailyWaterTiers[2]} 滴。水滴不单独出售，最多存 ${R.waterCap} 滴；装不下的部分可在当日稍后领取。商店可建造一台海水过滤器，随等级每天另收 ${R.purifierWater}–${R.purifierLevels[2].water} 滴水，未领的旧水不跨天累积。`) + card("2", "种子花积分，收获赚积分", "商店出售基础和进阶种子。稀有种子来自等级、连签、挑战、收藏等奖励；收获后的作物和多余水族可卖积分。") + card("3", "按自己的节奏经营", "没有每日、每周积分上限。收益受土地、水滴、生长与产肥时间约束；多照看可以多收一些。玉米也能留着换鱼饵。") + `<p class="help-note">当前 ${state.wallet} 积分 · 具体收支可点顶部积分查看。</p>`,
    facilities: card("1", "诱饵工坊 · Lv.6", `180 积分建造。每份普通鱼饵加一份小番茄或生菜，分别制作果香引鱼饵或草木觅贝饵，偏向鱼类或底栖水族，基础上钩率仍为 ${R.success * 100}%，参与连续空竿保底。每批 1–3 份，用时 2 小时，完成后留在工坊等你收好。`) + card("2", "花园蜂箱 · Lv.6", `160 积分建造。薰衣草一束补 ${M.FACILITY_RULES.flowerPollen.lavender} 份花粉，向日葵 ${M.FACILITY_RULES.flowerPollen.sunflower} 份，迷迭香 ${M.FACILITY_RULES.flowerPollen.rosemary} 份，最多存 ${M.FACILITY_RULES.pollenCapacity} 份。每天最多给 ${M.FACILITY_RULES.pollinationDailyLimit} 株浇过水、正在生长的普通复收作物授粉，每次消耗 1 份花粉，让下一次收获多 1 份；每株仅一次，不额外增加经验。`) + card("3", "海水过滤器 · Lv.8", "240 积分建造，每天收 6 滴水。Lv.12 可花 180 积分并消耗 4 只常见海水底栖水族，升为每天 8 滴；Lv.18 再花 360 积分并消耗 2 只稀有海水底栖水族，升为每天 10 滴。材料从待养区手动选择，可混种，图鉴保留。") + '<p class="help-note">每种设施限建一台，未建时封存。制作鱼饵和补充花粉会消耗材料；每天先用免费垂钓次数，之后才消耗选定的鱼饵。</p>',
    collection: card("1", "认识作物和水族", "首次收获作物、发现水族会点亮图鉴，也会增加庄园经验。买种子、浇水和铲除不增加经验。") + card("2", "每升一级都有礼物", "每级一份成长补给，每 5 级一份丰盛礼包。点顶部等级看奖励用途，再去背包使用。") + card("3", "留意庄园的小伙伴", "轻触兔子会回应，点附近草地可以引它跳过去；码头的青蛙也能互动。图鉴的庄园成就还有种子与称号奖励。"),
    keys: `<div class="help-keys">${HOTKEYS.map((h) => `<div><kbd>${h.key}</kbd><span>打开${h.name}</span></div>`).join("")}<div class="wide"><kbd>Esc</kbd><span>关闭弹窗，或放下手里的工具</span></div></div><p class="help-note">面板开着时再按同一个键收起，按其他键直接切换。鼠标停在顶部的背包、商店、图鉴和任务按钮上，也会显示对应按键。</p>`
  };
  return `<nav class="help-tabs" aria-label="玩法分类">${tabs.map(([key, label]) => `<button data-action="help-tab" data-tab="${key}" aria-pressed="${tab === key}">${label}</button>`).join("")}</nav><div class="help-content">${pages[tab]}</div><p class="help-demo">${GardenLive.testing ? "测试庄园使用独立积分和库存，可随时返回正式庄园。" : "庄园与轻笺共用积分，购买与出售实时记账。"}</p>`;
}
function discoveryStep() {
  const step = state.discoveryGuide === "observe" && state.fishSlots.some((slot) => farmFish(slot)) ? "observe" :
    state.fish.some((f) => !M.placed(state, f.id) && FISH[f.kind]?.fertilizer) ? "place" : "fish";
  return step !== "place" && FarmStage.cal().area === "garden" ? "bay" : step;
}
function positionDiscoveryGuide() {
  document.querySelectorAll(".guide-target").forEach((el) => el.classList.remove("guide-target"));
  const scene = $(".garden-scene"),tip = $(".discovery-guide"),area = $(".discovery-area");
  if (area) area.hidden = true;
  if (!scene || !tip || state.casting) return;
  const step = discoveryStep();
  if (step === "place" || !$("#modal").hidden || $(".catch-reveal")) {
    tip.hidden = true;
    return;
  }
  const viaSign = FarmStage.cal().area === "garden";
  const target = $(viaSign ? '[data-action="area-bay"]' : step === "fish" ? ".pond-hit" : ".aquarium-hit");
  if (!target) {tip.hidden = true;return;}
  tip.hidden = false;
  const r = target.getBoundingClientRect(),s = scene.getBoundingClientRect();
  let pointerContext;
  if (area) {
    const dpi = Math.min(devicePixelRatio || 1, 2);area.width = Math.round(s.width * dpi);area.height = Math.round(s.height * dpi);
    const ctx = area.getContext("2d");ctx.scale(dpi, dpi);pointerContext = ctx;
    if (viaSign) {
      ctx.strokeStyle = "#fff";ctx.lineWidth = 1.25;ctx.setLineDash([5, 4]);ctx.strokeRect(r.left - s.left, r.top - s.top, r.width, r.height);
      tip.querySelector(".guide-short").textContent = "点路牌去海湾";
    } else {
      // The hit area and guide share the same calibrated water contour.
      const d = FarmStage.cal(),region = step === "fish" ? d.pier.castRegion : d.aquarium.glassPolygon;
      const points = region.map((p) => FarmStage.toScene(...p));
      ctx.beginPath();points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));ctx.closePath();
      ctx.fillStyle = "rgba(225,253,255,.22)";ctx.fill();
      // The painting's outer edge is a crop, not an artificial shoreline.
      ctx.beginPath();
      points.forEach((p,i) => {
        const next = (i + 1) % points.length,a = region[i],b = region[next];
        if(step === "fish" && ((a[1] >= d.image[1] - .5 && b[1] >= d.image[1] - .5) || (a[0] <= .5 && b[0] <= .5)))return;
        ctx.moveTo(...p);ctx.lineTo(...points[next]);
      });
      ctx.strokeStyle = "rgba(255,255,255,.96)";ctx.lineWidth = 1.25;ctx.setLineDash([6, 5]);ctx.lineJoin = "round";ctx.stroke();
    }
    area.hidden = false;
  }
  const width = tip.offsetWidth,height = tip.offsetHeight;
  let anchorX = r.left - s.left + r.width / 2;
  let anchorY = viaSign ? r.top + r.height / 2 : r.top;
  if (!viaSign && step === "observe") {
    const polygon=FarmStage.cal().aquarium.swimPolygon;
    const point=polygon.reduce((sum,p)=>[sum[0]+p[0]/polygon.length,sum[1]+p[1]/polygon.length],[0,0]);
    const [x,y]=FarmStage.toScene(...point);anchorX=x;anchorY=s.top+y;
  }
  // 抛竿区采用不规则裁切，外接矩形的中心可能是天空；指向实际落水点。
  if (!viaSign && step === "fish" && typeof FarmStage !== "undefined") {
    const g = FarmStage.pier(),unit = g?.box ? (g.box[2] - g.box[0]) / 1000 : 0;
    const point = unit ? [g.box[0] + g.center[0] * unit, g.box[1] + g.center[1] * unit] : FarmStage.cal().pier.castWater.center;
    const [x, y] = FarmStage.toScene(...point);
    anchorX = x;anchorY = s.top + y;
  }
  const left = Math.max(8, Math.min(s.width - width - 8, anchorX - width / 2));
  const above = anchorY - s.top - height - 10;
  const top = above > 64 ? above : anchorY - s.top + 12;
  const actualTop = Math.max(62, Math.min(s.height - height - 100, top));
  const below = actualTop > anchorY - s.top;
  const tailX = Math.max(20, Math.min(width - 20, anchorX - left));
  tip.style.left = `${left}px`;
  tip.style.top = `${actualTop}px`;
  tip.style.setProperty("--tip-x", `${tailX}px`);
  tip.classList.toggle("below", below);
  // 气泡因边缘或底栏避让而离开目标时，用细连接箭头补齐间隔。
  if (pointerContext) {
    const ctx = pointerContext,start = [left + tailX, actualTop + (below ? -9 : height + 9)],end = [anchorX, anchorY - s.top];
    const dx = end[0] - start[0],dy = end[1] - start[1],length = Math.hypot(dx, dy);
    if (length > 12) {
      const ux = dx / length,uy = dy / length,neck = [end[0] - ux * 7, end[1] - uy * 7];
      ctx.setLineDash([]);ctx.lineCap = "round";ctx.lineJoin = "round";
      ctx.beginPath();ctx.moveTo(...start);ctx.lineTo(...neck);
      ctx.strokeStyle = "#947341";ctx.lineWidth = 4;ctx.stroke();ctx.strokeStyle = "#fff8e8";ctx.lineWidth = 2;ctx.stroke();
      ctx.beginPath();ctx.moveTo(...end);ctx.lineTo(neck[0] - uy * 4, neck[1] + ux * 4);ctx.lineTo(neck[0] + uy * 4, neck[1] - ux * 4);ctx.closePath();
      ctx.fillStyle = "#fff8e8";ctx.fill();ctx.strokeStyle = "#947341";ctx.lineWidth = 1;ctx.stroke();
    }
  }
}
// 庄园是沉浸式的游戏页：隐藏轻笺顶栏，只留左上角的返回按钮；顶栏的庄园入口在有可收获的地或可收肥料时亮一个小点
function syncGuide() {
  const scene = $(".garden-scene");
  if (!scene) return;
  const g = state.adopted ? state.guide : state.guide || "welcome";
  scene.classList.toggle("onboarding", !state.adopted || !!g);
  scene.dataset.guide = g || "";
  const box = $("#gardenGuide");
  const step = g || (!state.casting ? `${state.discoveryGuide || ""}:${state.fish.length}:${FarmStage.cal().area || "all"}` : "casting");
  if (box && box.dataset.step !== step) {
    box.innerHTML = FarmArt.html(guideHTML());
    box.dataset.step = step;
    box.querySelector(".guide-cta")?.focus({ preventScroll: true });
  }
  requestAnimationFrame(positionDiscoveryGuide);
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
function render({ keepAreaTravel = false } = {}) {
  if (!keepAreaTravel) GardenArea.cancel();
  FarmUI.cancelTool();
  closeDialog(false);
  closeTankManagement(false);
  syncShell();
  applyDensity(false);
  $("#app").innerHTML = FarmArt.html(
  view === "tree" ?
  treePage() :
  view === "workbench" ?
  workbenchPage() :
  `<main class="content">${pageHead("庄园玩法", "种一片菜地，养一舱好鱼。")}${rulesContent()}</main>`);
  update();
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
      if(sceneElement.dataset.manorArea==="bay")GardenCritters.unmount();
      else GardenCritters.mount(sceneElement, { needsSeed: FarmUI.needsBirdSeed, giftPoint: FarmUI.birdGiftScenePoint, deliverSeed: FarmUI.deliverBirdSeed });
      GardenCompanions.mount(sceneElement);
      if(typeof GardenStartup!=="undefined"&&typeof GardenStartup.afterReady==="function")GardenStartup.afterReady(enhanceWildlife);else enhanceWildlife();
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
  $("#gameTools").innerHTML = FarmArt.html(dockHTML());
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
  if (tank.dataset.residents !== hash) {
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
  panel.hidden = false;
  renderProduction();
  FarmStage.positionManagement();
  $("#productionTitle").focus({ preventScroll: true });
  if (state.discoveryGuide === "observe") {await GardenLive.dismissGuide(state);update();}
}
function renderProduction() {
  syncTankManagement();
  const body = $("#productionBody");
  if (!body || $("#tankProduction").hidden) return;
  const focused = body.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  const producing = productionTab === "farm";
  const selectedTab = producing ? "productionFarmTab" : "productionShowTab";
  const scroll = body.querySelector(`.production-list[aria-labelledby="${selectedTab}"]`)?.scrollTop || 0;
  const farm = state.fishSlots.map((slot, i) => ({ slot, fish: farmFish(slot), i })).filter((row) => row.fish);
  const show = state.showSlots.map((slot, i) => ({ slot, fish: farmFish(slot), i })).filter((row) => row.fish);
  const all = activeFishIds().filter(Boolean).length, ready = farmReady();
  $("#productionCount").textContent = `入住 ${all} / ${R.farmSlots + R.showSlots}`;
  const rows = (producing ? farm : show).map(({ slot, fish, i }) => {
    const p = producing ? M.production(state, slot) : null;
    const full = p?.ready === R.storageLimit;
    const name = FISH[fish.kind].name, status = `production-status-${productionTab}-${i}`;
    return `<div class="production-row${p?.ready ? " ready" : ""}${full ? " full" : ""}">
      <button type="button" class="production-detail" data-action="fish-detail" data-from="tank" data-kind="${fish.kind}" aria-label="查看${name}详情" aria-describedby="${status}">
        <span class="production-fish" aria-hidden="true">${fishArt(fish.kind)}</span>
        <span class="production-info">
          <strong>${name}</strong>
          ${p ? `<span id="${status}" data-production-clock="${i}"></span>
            ${full ? "" : `<progress class="production-progress" max="${R.productionHours}" value="${R.productionHours - p.next}" aria-label="${name}下份肥料进度"></progress>`}`
            : `<small id="${status}">观赏伙伴</small>`}
        </span>
      </button>
      ${p?.ready ? `<button type="button" class="production-claim" data-action="collect" data-from="tank" data-slot="${i}" aria-label="收取${name}的 ${p.ready} 份肥料">领取</button>` : ""}
    </div>`;
  });
  const tabs = [
    ["farm", "productionFarmTab", "产肥", farm.length, R.farmSlots],
    ["show", "productionShowTab", "观赏", show.length, R.showSlots]
  ].map(([key, id, label, count, total]) =>
    `<button type="button" id="${id}" role="tab" data-action="production-tab" data-tab="${key}" aria-controls="productionList" tabindex="${id === selectedTab ? 0 : -1}" aria-selected="${id === selectedTab}">${label} <b>${count}/${total}</b></button>`
  ).join("");
  const note = producing
    ? `<strong>单个产肥位最多暂存 ${R.storageLimit} 份</strong><span>每 ${R.productionHours} 小时产 1 份，存满暂停</span>`
    : "<strong>观赏伙伴入住专属观赏位</strong>";
  body.innerHTML = `<div class="production-tabs" role="tablist" aria-label="住客类型">${tabs}</div>
    <div class="production-list manor-scrollbar" id="productionList" role="tabpanel" aria-labelledby="${selectedTab}" tabindex="0">
      ${rows.length ? rows.join("") : `<p class="production-empty">${producing ? "还没有产肥的鱼儿" : "还没有观赏伙伴"}<br>在「管理住客」安排入住</p>`}
    </div>
    <p class="production-note">${producing ? fertilizerArt("eco") : FarmArt.ui("fish")}<span>${note}</span></p>
    <footer class="production-actions"><button data-action="farm">管理住客</button><button class="production-all" data-action="collect" data-from="tank" ${ready ? "" : "disabled"}>${ready ? `收取全部 · ${ready} 份` : "暂无可领肥料"}</button></footer>`;
  body.querySelector(".production-list").scrollTop = scroll;
  if (focused) {
    const target = [...body.querySelectorAll("button:not(:disabled)")].find((el) => ["action", "slot", "kind", "tab"].every((key) => el.dataset[key] === focused[key]));
    (target || $("#productionTitle")).focus({ preventScroll: true });
  }
  refreshProductionClocks();
}
function refreshProductionClocks() {
  document.querySelectorAll("[data-production-clock]").forEach((el) => {
    const p = M.production(state, state.fishSlots[+el.dataset.productionClock]);
    const stock = `暂存 ${p.ready} / ${R.storageLimit} 份`;
    const text = p.next === 0 ? `${stock} · 已满` : `下份还需 ${clockTime(p.next)} · ${stock}`;
    if (el.textContent !== text) el.textContent = text;
    const progress = el.nextElementSibling;
    if (progress) progress.value = R.productionHours - p.next;
  });
}
function refreshClocks() {
  FarmUI.refreshClocks();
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
let disposeCatalogImages = () => {};
function showDialog(title, intro, body, foot = "", wide = false, family = "", backTo = "") {
  disposeCatalogImages();
  disposeCatalogImages = () => {};
  body=FarmArt.html(body);foot=FarmArt.html(foot);
  FarmUI.rememberPanel();
  const focused = $("#tankProduction")?.contains(document.activeElement) ? $('[data-dock="farm"]') : document.activeElement;
  closeTankManagement(false);
  const oldDialog = $("#dialog");
  if (!$("#modal").hidden && oldDialog.dataset.family === "atlas-dialog") {
    const item = focused?.closest(".atlas-card");
    atlasPositions.set(oldDialog.dataset.atlasFilter || "all", {
      top: oldDialog.querySelector(".dialog-body").scrollTop,
      key: item?.dataset.kind || item?.dataset.crop
    });
  }
  FarmUI.cancelTool();
  const opening = $("#modal").hidden;
  if (opening) {
    clearTimeout(toastTimer);
    $("#toast").hidden = true;
    previousFocus = focused?.closest(".farm-tools") && document.documentElement.classList.contains("light-note-mobile-rendering") ?
    $('[data-dock="tools"]') :
    focused;
    previousAction = previousFocus?.dataset?.action || null;
    document.body.style.overflow = "hidden";
  }
  const dialog = $("#dialog");
  const sameFamily = !opening && family && dialog.dataset.family === family;
  dialog.className = "dialog" + (wide ? " wide" : "") + (family ? ` tabbed-dialog ${family}` : "");
  dialog.dataset.family = family;
  delete dialog.dataset.syncView;
  delete dialog.dataset.panelKey;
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
    const panelScroll = [...content.querySelectorAll(".tank-panel")].map((panel) => panel.scrollTop);
    next.innerHTML = body;
    const tabsSelector = ".fish-tabs,.bag-tabs,.workshop-tabs";
    const tabs = content.querySelector(tabsSelector),nextTabs = next.querySelector(tabsSelector);
    if (tabs && nextTabs && tabs.children.length === nextTabs.children.length) {
      const buttons = [...nextTabs.children];
      [...tabs.children].forEach((button, i) => {
        button.className = buttons[i].className;
        button.innerHTML = buttons[i].innerHTML;
        for (const attribute of ["aria-pressed", "aria-selected"]) {
          if (buttons[i].hasAttribute(attribute)) button.setAttribute(attribute, buttons[i].getAttribute(attribute));else
          button.removeAttribute(attribute);
        }
      });
      nextTabs.replaceWith(tabs);
    }
    content.replaceChildren(...next.childNodes);
    content.scrollTop = scrollTop;
    content.querySelectorAll(".tank-panel").forEach((panel, i) => {panel.scrollTop = panelScroll[i] || 0;});
    const footer = dialog.querySelector(".dialog-foot");
    if (footer && footer.innerHTML !== foot) footer.innerHTML = foot;
  } else {
    dialog.innerHTML = `<div class="dialog-head"><div><div class="game-title">${FarmArt.ui("leaves-left", "title-leaves")}<h2 id="dialogTitle">${title}</h2>${FarmArt.ui("leaves-right", "title-leaves")}</div>${intro ? `<p>${intro}</p>` : ""}</div><button class="dialog-close" data-action="close" aria-label="关闭弹窗">×</button></div><div class="dialog-body manor-scrollbar">${body}</div>${foot ? `<div class="dialog-foot">${foot}</div>` : ""}`;
  }
  const close = dialog.querySelector(".dialog-close");
  close.dataset.action = backTo ? "dialog-back" : "close";
  const backLabels = { atlas: "返回图鉴", "seed-picker": "返回选种子", "seed-shop": "返回种子商店" };
  close.setAttribute("aria-label", backLabels[backTo] || "关闭弹窗");
  if (backTo) close.dataset.dialogBack = backTo;else delete close.dataset.dialogBack;
  FarmArt.decorateActions(dialog);
  $("#modal").hidden = false;
  if (family === "atlas-dialog") disposeCatalogImages = FarmArt.mountCatalogImages(dialog.querySelector(".dialog-body"));
  if (sameFamily && focused?.isConnected) focused.focus({ preventScroll: true });else
  dialog.focus({ preventScroll: true });
  requestAnimationFrame(positionDiscoveryGuide);
}
function backFromDialog(nested = false) {
  if (FarmUI.closeWaterOverlay()) return;
  const diaryBack = nested ? $("#dialog .diary-layout[data-entry-open='true'] .diary-back") : null;
  if (diaryBack?.getClientRects().length) {
    diaryBack.click();
    return;
  }
  const backTarget = $("#dialog .dialog-close")?.dataset.dialogBack;
  if (backTarget === "atlas" || nested && $('[data-dialog-back="atlas"]')) atlasDialog();
  else if (backTarget === "seed-picker" || backTarget === "seed-shop") {
    if (!FarmUI.back()) closeDialog();
  } else if (!nested || !FarmFacilities.back() && !FarmUI.back()) closeDialog();
}
function closeDialog(restore = true) {
  disposeCatalogImages();
  disposeCatalogImages = () => {};
  FarmUI.rememberPanel();
  FarmUI.dismissDialog();
  FarmFacilities.dismiss();
  pendingPlacement = null;
  if ($("#modal").hidden) return;
  $("#modal").hidden = true;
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
  requestAnimationFrame(positionDiscoveryGuide);
}
function rulesDialog() {
  showDialog(
    "庄园指南",
    "",
    rulesContent(),
    '<button class="button primary" data-action="close">回到庄园</button>',
    true, "help-dialog"
  );
}

function manorMenu() {
  const done = state.dailyDone.filter(Boolean).length;
  const total = R.dailyWaterTiers.length;
  const waterPending = M.pendingDailyWater(state) > 0;
  const waterReady = waterPending && state.water < R.waterCap;
  const growthReady = M.pendingLevelRewards(state).length > 0;
  const days = M.day(state);
  const dailyStatus = waterReady ? "可领取" : waterPending ? "水桶已满" : "";
  const meter = R.dailyWaterTiers.map((_, index) =>
    `<i${index < done ? ' class="filled"' : ""}></i>`).join("");
  const daily = `<button type="button" class="manor-menu-daily" data-action="daily">
    <span class="manor-menu-task-art">${FarmArt.ui("receipt")}${FarmArt.ui("water")}</span>
    <span class="manor-menu-task-copy"><strong>每日任务</strong><span><b>${done}</b> / ${total} 已完成</span></span>
    <span class="manor-menu-progress">
      ${dailyStatus ? `<span class="manor-menu-status${waterReady ? "" : " is-full-bucket"}">${dailyStatus}</span>` : ""}
      <span class="manor-menu-meter" aria-hidden="true">${meter}</span>
    </span><span class="manor-menu-chevron" aria-hidden="true">›</span>
  </button>`;
  const growth = `<button type="button" data-action="level">${FarmArt.giftPack()}<strong>成长奖励</strong>
    <span class="manor-menu-level">Lv.${M.level(state)}${growthReady ? '<span class="manor-menu-status">可领取</span>' : ""}</span>
  </button>`;
  const leaderboard = GardenLive.snapshot?.leaderboardAvailable
    ? `<button type="button" data-action="leaderboard">${FarmArt.ui("coin")}<strong>积分排行榜</strong></button>` : "";
  const utility = (action, label) => {
    const iconUrl = manorIcons?.journal?.[action];
    return `<button type="button" data-action="${action}">${iconUrl ? `<img src="${iconUrl}" alt="" draggable="false">` : ""}<span>${esc(label)}</span></button>`;
  };
  const reminders = typeof GardenLive.reminders === "function"
    ? utility("reminder-settings", "提醒设置") : "";
  const copy = GardenLive.snapshot?.copy;
  const music = copy?.musicTitle && typeof GardenLive.music === "function"
    ? utility("music-settings", copy.musicTitle) : "";
  showDialog("庄园小记", `相伴 ${days} 天`, `<div class="manor-menu">
    ${daily}<nav class="manor-menu-links" aria-label="奖励与庄园记录">
      ${growth}<button type="button" data-action="memories">${dockArt("atlas")}<strong>庄园日记</strong></button>${leaderboard}
    </nav>
  </div>`, `<nav class="manor-menu-utilities" aria-label="帮助和设置">
    ${utility("rules", "玩法帮助")}${reminders}${music}
  </nav>`, false, "manor-menu-dialog");
  const heading = $("#dialog .game-title");
  if (!heading.querySelector(".manor-menu-mark"))
    heading.insertAdjacentHTML("afterbegin", FarmArt.ui("sprout", "manor-menu-mark"));
  $("#dialog .dialog-head p").innerHTML = `相伴 <strong>${days}</strong> 天`;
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
  else if(dialog.dataset.syncView==='daily')dailyDialog();
  else if(family==='ledger-dialog')ledgerDialog();
  else if(family==='bait-dialog')baitDialog();
  else if(family==='atlas-dialog')atlasDialog();
  else if(family==='diary-dialog')memoriesDialog(true);
  else if(family==='level-dialog')levelDialog(+dialog.querySelector(".level-stop[aria-pressed='true']")?.dataset.level);
  else if(family==='help-dialog'||family==='level-receipt-dialog')return;
  else {
    closeDialog();
    changed();
    return;
  }
  if($("#modal").hidden) {changed();return;}
  const body=dialog.querySelector('.dialog-body');if(body)body.scrollTop=top;
}

const wait = (ms) => new Promise((r) => setTimeout(r, matchMedia("(prefers-reduced-motion: reduce)").matches ? Math.min(ms, 60) : ms));

function dailyWaterFooter(done, claimed) {
  const pending = M.pendingDailyWater(state);
  const available = Math.min(pending, Math.max(0, R.waterCap - state.water));
  const plots = pending ? 0 : Math.min(FarmUI.plotsIn("dry").length, Math.floor(state.water / R.plantWater));
  // 旧存档可能已领过更高的额度，只提示下一次实际能增加的水量。
  const earned = claimed + pending;
  const next = R.dailyWaterTiers.findIndex(water => water > earned);
  let hint = "今日水滴已领完";
  if (pending > available) {
    hint = available ? `另有 ${pending - available} 滴今天可再领` : `还有 ${pending} 滴，浇水后可领`;
  } else if (next >= 0) {
    hint = !done && !claimed ? `完成任意 1 项可领 ${R.dailyWaterTiers[0]} 滴` :
      `再完成 ${next + 1 - done} 项，可多领 ${R.dailyWaterTiers[next] - earned} 滴`;
  }
  const action = plots ? "pour-dry" : "claim-all-daily-water";
  const label = plots ? `浇灌 ${plots} 块地` : available ? `领取 ${available} 滴` :
    pending ? "水桶已满" : claimed ? "已领取" : "待完成";
  return `${toolSprite("water")}
    <span class="quest-water" aria-live="polite"><strong>储水桶 <b>${state.water}</b> / ${R.waterCap} 滴</strong><small>${hint}</small></span>
    <button class="button primary quest-claim-all" data-action="${action}" ${available || plots ? "" : "disabled"}>${plots ? FarmArt.ui("water") : ""}${label}</button>`;
}

function dailyDialog() {
  const done = state.dailyDone.filter(Boolean).length, claimed = M.dailyWaterClaimed(state);
  const tiers = R.dailyWaterTiers.map((water, i) =>
    `<li class="${done > i ? "reached" : ""}"><span>${done > i ? "✓ " : ""}${i + 1} 项</span><b>共 ${water} 滴</b></li>`).join("");
  const arts = [toolSprite("daily"), `<img src="knowledge-garden-v19/incoming/dock-r3/atlas.webp" alt="">`, `<img src="knowledge-garden-v19/incoming/dock-r3/backpack.webp" alt="">`];
  const tasks = GardenLive.quests.map((q, i) => {
    const name = esc(q.label || q.key);
    const status = state.dailyDone[i] ? '<b class="quest-done">✓ 已完成</b>' :
      `<button class="tile-btn quest-go" data-action="complete-daily" data-index="${i}" aria-label="去完成：${name}">去完成</button>`;
    return `<article class="manor-quest ${state.dailyDone[i] ? "done" : "todo"}"><div class="quest-art">${arts[i]}</div><h3>${name}</h3>${status}</article>`;
  }).join("");
  showDialog("每日任务", "", `
    <div class="quest-summary">
      <div class="quest-summary-head"><strong>今日进度 <b>${done} / ${R.dailyWaterTiers.length}</b></strong><span>今日已领 ${claimed} 滴</span></div>
      <ol class="quest-tiers">${tiers}</ol>
    </div>
    <div class="quest-heading"><strong>在轻笺完成任务</strong>
      <button class="quest-achievements" data-action="collections">${FarmArt.ui("crest")}庄园成就 ›</button>
    </div>
    <div class="manor-quests">${tasks}</div>`, dailyWaterFooter(done, claimed), false, "daily-dialog");
  $("#dialog").dataset.syncView = "daily";
}

function baitDialog() {
  const free = remainingCasts(),selected = state.preferredBait || "bait";
  const option = (kind, name, count, effect) => `<article class="bait-choice ${selected === kind ? "selected" : ""}">${M.BAIT_RECIPES[kind] ? FarmFacilities.baitArt(kind) : `<img src="knowledge-garden-v19/incoming/farm-r2/sprites/icon-bait${kind === "rainbow" ? "-rainbow" : ""}.webp" alt="">`}<div><h3>${name} <small>× ${count}</small></h3><p>${effect}</p></div><button class="tile-btn ${selected === kind ? "" : "primary"}" data-action="select-bait" data-kind="${kind}" aria-pressed="${selected === kind}" ${selected === kind ? "disabled" : ""}>${selected === kind ? "✓ 已选用" : "选用"}</button></article>`;
  const crafted = state.workshop || M.BAIT_RECIPES[selected] || Object.values(state.craftedBait || {}).some(Boolean) ? Object.entries(M.BAIT_RECIPES).map(([key, r]) => option(key, r.name, state.craftedBait?.[key] || 0, `更易遇见${r.preference}`)).join("") : "";
  showDialog("鱼饵箱", free ? `今日免费垂钓剩余 ${free} / ${M.dailyCastLimit(state)} 次，暂不消耗鱼饵。` : "今日免费次数已用完，点水面抛竿会使用选用的鱼饵。",
  option("bait", "普通鱼饵", state.bait, "每竿使用 1 份") + option("rainbow", "彩虹鱼饵", state.rainbowBait, "必定上钩") + crafted + `<p class="bait-memory-note">${crafted && free ? "免费次数优先，之后才消耗特制鱼饵。" : ""}用完时再提醒更换，不会自动消耗另一种鱼饵。</p>${state.workshop ? '<button class="tile-btn" data-action="facility-open" data-facility="workshop">去工坊制作</button>' : ""}`,
  `<button class="button" data-action="buy-bait" data-count="1" ${state.wallet < R.baitCost ? "disabled" : ""}>买普通鱼饵 · ${R.baitCost} 积分</button><button class="button primary" data-action="close">选好了</button>`, false, "bait-dialog");
}
let finishReel = null;
const castText = () => remainingCasts() ? `免费 ${remainingCasts()} 次` : state.preferredBait === "rainbow" ? `彩虹鱼饵 ${state.rainbowBait} 份` : M.BAIT_RECIPES[state.preferredBait] ? `${M.BAIT_RECIPES[state.preferredBait].name} ${state.craftedBait?.[state.preferredBait] || 0} 份` : `普通鱼饵 ${state.bait} 份`;
function updatePond() {
  const pond = $("#pondSpot");
  if (!pond) return;
  const seaPhase = fishingSpot === "sea" ? fishingPhase : "idle";
  pond.dataset.phase = seaPhase;
  pond.classList.toggle("casting", state.casting && fishingSpot === "sea");
  const hit = pond.querySelector(".pond-hit");
  hit.disabled = state.casting && seaPhase !== "bite";
  hit.setAttribute("aria-label", seaPhase === "bite" ? "鱼儿咬钩了，点击收竿" : state.casting ? "正在垂钓" : `在钓鱼区抛竿，可遇见淡水与海水伙伴，${castText()}`);
  const sign = $(".pier-sign");
  if (sign) {sign.disabled = hit.disabled;sign.setAttribute("aria-label", `钓鱼区，${castText()}`);}
  pond.querySelector(".pond-hint").textContent = "";
  GardenCourtyard.updateFishing(seaPhase);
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
// 动画结束前不让角标透露这一竿钓到了什么（服务端在抛竿时已结算并写进存档）。
let revealPending = null;
function castFreeAction(a, b) {
  if (!CAST_FREE_ACTIONS.has(a)) return false;
  // 点地块只放行直接收菜和浇水；空地选种、看生长详情都会弹框。
  return a !== "plot" || ["ripe", "dry"].includes(M.plotState(state, +b.dataset.plot));
}
async function cast(event, choice = null) {
  if (fishingBusy()) {if (fishingPhase === "bite") finishReel?.();return;}
  // 在 click 阶段再锁定一次落点，避免 focus 顺序、触控或悬停位置不同步。
  if (event?.detail > 0) GardenCourtyard.aimAtPointer(event);
  const selected = choice || state.preferredBait || "bait";
  const source = await M.beginCast(state, selected);
  if (!source) {baitDialog();toast("上次选用的鱼饵用完了，补充或换一种吧");return;}
  closeDialog();
  const session = state,
    forced = $("#castResult").value;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pondEl = $("#pondSpot");
  // 抛竿时就确定结果：只有真的上钩才播放咬钩，空竿只有轻轻一碰
  const result = await M.resolveCast(state, FISH, Math.random, forced === "random" ? null : forced);
  revealPending = result.fish ? { id: result.fish.id, kind: result.fish.kind } : null;
  state.casting = true;
  catchResult = null;
  fishingPhase = "cast";
  const inputSession = FishingInput.start({
    target: $(".garden-scene"),
    canReel: () => state === session && fishingPhase === "bite",
    onReel: () => finishReel?.(),
    // 点到可操作的东西就交给它处理（放行或提示稍后），只有空地、水面和空格算收竿。
    passThrough: (el) => {const b = el.closest?.("[data-action]");return !!b && b.dataset.action !== "cast";}
  });
  updatePond();
  lockToolbar(true);
  syncGuide();
  announce(source === "member_free" ? "消耗一次会员垂钓机会，已抛竿" : source === "free" ? "消耗一次免费机会，已抛竿" : source === "rainbow" ? "用了一份彩虹鱼饵，已抛竿" : "消耗一份鱼饵，已抛竿");
  let releaseReel = null,castAgain = false;
  const step = (phase, ms) => {
    fishingPhase = phase;
    updatePond();
    return new Promise((r) => setTimeout(r, reduced ? 50 : ms));
  };
  try {
    await new Promise((r) => setTimeout(r, reduced ? 50 : 900));
    if (state !== session) return;
    await step("wait", 1600);
    if (state !== session) return;
    if (result.fish) {
      // 咬钩：浮漂被猛地拽下水、竿梢连抽几下，然后收线
      fishingPhase = "bite";
      updatePond();
      GardenFX.bite(pondEl);
      announce("鱼儿咬钩了，点击庄园任意位置或按空格收竿，也可以等自动收竿");
      await new Promise((resolve) => {
        let timer;
        const finish = () => {clearTimeout(timer);if (finishReel === finish) finishReel = null;resolve();};
        releaseReel = finish;
        finishReel = finish;
        timer = setTimeout(finish, reduced ? 60 : 2400);
      });
      if (state !== session) return;
      await step("retrieve", 700);
    } else {
      await step("nibble", 1000);
      if (state !== session) return;
      await step("retrieve", 500);
    }
    if (state !== session) return;
    state.casting = false;
    FishingInput.stop(inputSession);
    fishingPhase = "idle";
    fishingSpot = "sea";
    const caught = result.fish;
    revealPending = null;
    update();
    if (!caught) {
      // 保底仍由服务端结算，水面只提示今天还剩几次免费
      const free = remainingCasts();
      const hint = free ? `今日免费剩余 ${free} 次` : "今日免费次数已用完";
      GardenFX.miss(pondEl, "空竿", hint);
      announce(`这次空竿，${hint}`);
      return;
    }
    castAgain = await revealCaught(result, pondEl, { session });
  } finally {
    releaseReel?.();
    FishingInput.stop(inputSession);
    // 重置演示场景后，旧动画不得清除新一轮垂钓的收竿回调或操作锁。
    if (state === session) {
      state.casting = false;
      revealPending = null;
      fishingPhase = "idle";
      fishingSpot = "sea";
      updatePond();
      lockToolbar(false);
    }
  }
  // 明确点选后才续竿；每日免费用完就停，不自动消耗任何鱼饵。
  if (castAgain === true && state === session && remainingCasts() > 0) await cast(null);
}
// 揭晓一位新住客：钓鱼上钩、拆淡水鱼苗袋共用。首钓只可放进养鱼舱，其后可卖出或先收着
async function revealCaught(result, anchorEl, { session = state, source = "fish" } = {}) {
  const caught = result.fish;
  announce(`${source === "fry" ? "鱼苗袋里是" : "钓到"}${FISH[caught.kind].name}`);
  const creature = isCreature(caught.kind),
    slots = creature ? state.showSlots : state.fishSlots,
    freeSlot = slots.findIndex((x) => !x),
    price = M.sellPrice(caught.kind, FISH);
  const choice = await GardenFX.revealCatch(anchorEl, {
    art: fishArt(caught.kind),
    name: FISH[caught.kind].name,
    quality: FISH[caught.kind].quality,
    qualityClass: qClass(FISH[caught.kind].quality) || "common",
    size: `${FISH[caught.kind].water === "fresh" ? "淡水" : "海水"} · ${creature ? `${fishSize(caught.kind)} · 不产肥，可观赏` : fishSize(caught.kind)}`,
    discovered: result.discovered,
    detail: `${state.fish.filter((f) => f.kind === caught.kind).length > 1 ? `已拥有 ${state.fish.filter((f) => f.kind === caught.kind).length} ${creature ? "位" : "尾"} · ` : ""}${creature ? "住进观赏位，让水舱热闹一点" : `入住后每 ${R.productionHours} 小时产肥 · 每份催熟 ${M.FERT[FISH[caught.kind].fertilizer].hours} 小时`}`,
    firstCatch: result.firstCatch,
    guidePlace: state.discoveryGuide === "place" && !creature,
    actions: [
    { key: "place", label: creature ? freeSlot >= 0 ? "放进观赏位" : "换进观赏位" : freeSlot >= 0 ? "放进养鱼舱" : "换进养鱼舱", primary: true },
    ...(!result.firstCatch ? [{ key: "sell", label: `卖出 · +${price} 积分` }, { key: "keep", label: "先收着" },
    ...(source === "fish" && remainingCasts() > 0 ? [{ key: "again", label: `收好，再免费钓一次 · 余 ${remainingCasts()} 次` }] : [])] : [])]

  });
  if (state !== session) return;
  if (choice === "place") {
    const ok = freeSlot >= 0 && (creature ? await M.placeShow(state, caught.id, freeSlot, FISH) : await M.place(state, caught.id, freeSlot, FISH));
    if (ok) {
      update();
      toast(`${FISH[caught.kind].name}已入住${creature ? "观赏位" : `，${R.productionHours} 小时后可收肥`}`);
    } else chooseDialog(null, caught.id, creature ? "show" : "farm");
  } else if (choice === "sell") await sellFlow(caught.id, anchorEl, false);else
  update();
  return choice === "again";
}
// 稀有度小圆点
const qualityDot = (kind) => `<i class="q-dot ${qClass(FISH[kind].quality) || "common"}" title="${FISH[kind].quality}"></i>`;
const fishLabel = (f) => FISH[f.kind].name;
const sellBtn = (f, from = "farm") => {
  const price = M.sellPrice(f.kind, FISH);
  return `<button class="tile-btn sell" data-action="sell" data-fish="${f.id}" data-from="${from}" aria-label="卖出${fishLabel(f)}，得 ${price} 积分"><span>卖出</span>${FarmArt.ui("coin", "resident-coin")}<b>${price}</b></button>`;
};
// 舱里的一格：住客或空位
function slotTile(slot, i, area) {
  const f = farmFish(slot);
  const chooseAction = area === "show" ? "choose-show" : "choose";
  if (!f)
  return `<button class="tank-tile empty" data-action="${chooseAction}" data-slot="${i}"><span class="tile-plus" aria-hidden="true">＋</span><span class="tile-empty-text">${area === "show" ? "放一位水族" : "放一尾鱼"}</span></button>`;
  const info = FISH[f.kind];
  const p = area === "show" ? null : M.production(state, slot);
  const status = p ?
  p.ready === R.storageLimit ?
  "肥料已存满" :
  p.ready ?
  `可收 ${p.ready} 份` :
  `${duration(p.next)} 后产肥` :
  `${info.quality} · ${fishSize(f.kind)}`;
  return `<div class="tank-tile filled ${qClass(info.quality) || "common"}"><div class="tile-art">${fishArt(f.kind)}</div><div class="tile-name">${qualityDot(f.kind)}<span>${info.name}</span></div><div class="tile-status${p && p.ready ? " ready" : ""}">${status}</div>${p ? `<small class="resident-yield">每份催熟 ${M.FERT[info.fertilizer].hours} 小时</small><div class="tile-progress"><span style="width:${p.progress * 100}%"></span></div>` : ""}<div class="tile-actions resident-actions">${sellBtn(f)}<button class="tile-btn" data-action="unplace" data-fish="${f.id}">收回</button><button class="tile-btn" data-action="${chooseAction}" data-slot="${i}">更换</button></div></div>`;
}
// 待养区的一格：卖出、放生（仅鱼）、入住
function storedTile(f) {
  const info = FISH[f.kind],
    creature = isCreature(f.kind);
  const release = creature ? "" : `<button class="tile-btn" data-action="release" data-fish="${f.id}" data-from="farm" aria-label="放生${fishLabel(f)}，得 1 份${M.FERT[info.fertilizer].name}">放生</button>`;
  return `<div class="tank-tile filled stored ${qClass(info.quality) || "common"}"><div class="tile-art">${fishArt(f.kind)}</div><div class="tile-name">${qualityDot(f.kind)}<span>${info.name}</span></div><div class="tile-status">${creature ? "观赏 · 不产肥" : `每份催熟 ${M.FERT[info.fertilizer].hours} 小时`} · ${fishSize(f.kind)}</div><div class="tile-actions resident-actions">${sellBtn(f)}${release}<button class="tile-btn primary" data-action="${creature ? "assign-show" : "assign"}" data-fish="${f.id}">${creature ? "观赏" : "入住"}</button></div></div>`;
}
let storedFilter = "all";
function farmDialog() {
  const active = activeFishIds();
  const storedAll = state.fish.filter((f) => !active.includes(f.id));
  const stored = storedAll.filter((f) => storedFilter === "all" || storedFilter === "creature" === isCreature(f.kind));
  const vacancies = M.residentPlan(state, FISH).length;
  const farmed = state.fishSlots.filter(Boolean).length,
    shown = state.showSlots.filter(Boolean).length;
  const tabs = [
  ["all", "全部"],
  ["fish", "鱼"],
  ["creature", "水族"]].

  map(([k, t]) => `<button data-action="stored-filter" data-kind="${k}" class="${storedFilter === k ? "active" : ""}">${t}</button>`).
  join("");
  showDialog(
    tankLabel(),
    "",
    `<div class="farm-board"><section class="tank-panel manor-scrollbar"><div class="panel-head"><h3>产肥位 <b>${farmed} / ${R.farmSlots}</b></h3><button class="collect-chip" data-action="collect" data-from="farm" ${farmReady() ? "" : "disabled"}>${fertilizerArt()}${farmReady() ? `收集 ${farmReady()} 份` : "肥料积累中"}</button></div><div class="tile-grid">${state.fishSlots.map((slot, i) => slotTile(slot, i, "farm")).join("")}</div><div class="panel-head show-head"><h3>观赏位 <b>${shown} / ${R.showSlots}</b></h3><span>不产肥，只为好看</span></div><div class="tile-grid">${state.showSlots.map((slot, i) => slotTile(slot, i, "show")).join("")}</div></section><section class="tank-panel stored-panel"><div class="panel-head"><h3>待养区 <b>${storedAll.length}</b></h3><div class="fish-tabs mini">${tabs}</div></div><div class="resident-plan"><span>产肥优先肥效，观赏优先稀有度。已有住客不动。</span><button class="tile-btn" data-action="fill-residents" ${vacancies ? "" : "disabled"}>${vacancies ? `安排 ${vacancies} 位入住空位` : "暂无可安排的住客"}</button></div><div class="stored-scroll manor-scrollbar">${stored.length ? `<div class="tile-grid">${stored.map(storedTile).join("")}</div>` : `<div class="farm-empty">${storedAll.length ? "这一类还没有" : "待养区空空的<br>去海边钓场遇见下一位朋友吧"}</div>`}</div></section></div>`,
    `<span class="foot-info">鱼住产肥位，每尾 ${R.productionHours} 小时产 1 份催熟肥；水族住观赏位。待养水族可随时卖出，图鉴记录保留。</span><button class="button" data-action="fishing">去钓鱼</button><button class="button primary" data-action="tank-manage">回到养鱼舱</button>`,
    true,
    "farm-dialog"
  );
}
// 卖出：珍稀、传说先确认，避免手滑
async function sellFlow(id, from, reopen) {
  const fish = state.fish.find((x) => x.id === id);
  if (!fish) return;
  const info = FISH[fish.kind],
    price = M.sellPrice(fish.kind, FISH);
  const back = reopen === "shop" ? "shop" : reopen ? "farm" : "";
  if (["珍稀", "传说"].includes(info.quality)) {
    showDialog(
      `卖出${fishLabel(fish)}？`,
      `${info.quality}，卖出后得 ${price} 积分，${R.buybackHours} 小时内可花 ${M.buybackPrice(price)} 积分赎回（含手续费）。图鉴记录保留。`,
      `<div class="fish-detail-art">${fishArt(fish.kind)}</div>`,
      `<button class="button" data-action="${back === "shop" ? "shop-mode" : back || "close"}" data-mode="sell">再想想</button><button class="button primary" data-action="sell-confirm" data-fish="${id}" data-from="${back}">确认卖出</button>`
    );
    $("#dialog").classList.add("species-preview-dialog");
    return;
  }
  await doSell(id, from, reopen);
}
async function doSell(id, from, reopen) {
  const fish = state.fish.find((x) => x.id === id);
  if (!fish) return;
  const label = fishLabel(fish);
  const wasPlaced = M.placed(state, id);
  if (wasPlaced) await M.unplace(state, id, FISH);
  const n = await M.sell(state, id, FISH);
  if (n) {
    update();
    if (reopen === "shop") FarmUI.shopDialog("sell-fish");else
    if (reopen) farmDialog();else
    closeDialog();
    GardenFX.flyTo(from || $("#pondSpot"), $("#wallet"), coinSprite, { size: 34 });
    toast(`卖出${label} · +${n} 积分`);
  } else {
    update();
    if (reopen === "shop") FarmUI.shopDialog("sell-fish");else if (reopen) farmDialog();
    toast(wasPlaced ? "暂时无法卖出，已收回待养区" : "暂时无法卖出，请重新查看待养区");
  }
}
// 选位置：area 为 farm（产肥位，只放鱼）或 show（观赏位，只放其他水族）
let pendingPlacement = null;
async function placeResident(id, index, area = "farm", confirmed = false) {
  const slots = area === "show" ? state.showSlots : state.fishSlots;
  const incoming = state.fish.find((f) => f.id === id),old = farmFish(slots[index]);
  if (!incoming || M.placed(state, id) || !Number.isInteger(index) || index < 0 || index >= slots.length) return;
  if (old && !confirmed) {
    const p = area === "farm" ? M.production(state, slots[index]) : null;
    pendingPlacement = { id, index, area, previous: old.id, session: state };
    showDialog("换一位新住客", "原来的住客会回到待养区，图鉴记录保留。",
    `<div class="resident-comparison"><div>${fishArt(old.kind)}<b>${FISH[old.kind].name}</b><small>${area === "farm" ? `每 ${R.productionHours} 小时产 1 份 · 催熟 −${M.FERT[FISH[old.kind].fertilizer].hours} 小时` : "回到待养区"}</small></div><span aria-hidden="true">→</span><div>${fishArt(incoming.kind)}<b>${FISH[incoming.kind].name}</b><small>${area === "farm" ? `每 ${R.productionHours} 小时产 1 份 · 催熟 −${M.FERT[FISH[incoming.kind].fertilizer].hours} 小时` : "入住观赏位"}</small></div></div>${p ? `<p class="info-box">已产 ${p.ready} 份肥料会自动收好。${p.next === 0 ? "储存已满。" : `这一份已积累 ${shortDuration(R.productionHours - p.next)}，换鱼后重新计时。`}新住客 ${R.productionHours} 小时后产出第一份。</p>` : ""}`,
    '<button class="button" data-action="farm">保留原住客</button><button class="button primary" data-action="place-confirm">确认更换</button>');
    $("#dialog").classList.add("resident-dialog");
    return;
  }
  const ok = area === "show" ? await M.placeShow(state, id, index, FISH) : await M.place(state, id, index, FISH);
  if (ok) {catchResult = null;update();farmDialog();toast(area === "show" ? "新朋友已住进观赏位" : "鱼儿已入住 · 开始积累催熟肥");}
}
function chooseDialog(slot, fishId = null, area = "farm") {
  const slots = area === "show" ? state.showSlots : state.fishSlots,
    unit = area === "show" ? "观赏位" : "产肥位";
  if (fishId !== null) {
    showDialog(
      "选一个位置",
      area === "show" ? "原来的住客会回到待养区。" : "已产出的肥料自动收集，原来的鱼回到待养区。",
      `<div class="tile-grid">${slots.
      map((s, i) => {
        const f = farmFish(s);
        return `<button class="tank-tile ${f ? "filled pick" : "empty"}" data-action="${area === "show" ? "place-show" : "place"}" data-fish="${fishId}" data-slot="${i}">${f ? `<div class="tile-art">${fishArt(f.kind)}</div><div class="tile-name"><span>${FISH[f.kind].name}</span></div><div class="tile-status">换下这${area === "show" ? "位" : "尾"}</div>` : `<span class="tile-plus" aria-hidden="true">＋</span><span class="tile-empty-text">第 ${i + 1} 个${unit}</span>`}</button>`;
      }).
      join("")}</div>`,
      '<button class="button" data-action="farm">返回养鱼舱</button>',
      true
    );
    $("#dialog").classList.add("resident-picker-dialog");
    return;
  }
  const stored = state.fish.filter((f) => !activeFishIds().includes(f.id) && isCreature(f.kind) === (area === "show"));
  showDialog(
    `放进第 ${slot + 1} 个${unit}`,
    area === "show" ? "选一位待养区里的水族朋友。" : "选一尾待养的鱼。更换时自动收好已产肥料，未完成进度重新开始。",
    stored.length ?
    `<div class="tile-grid">${stored.
    map(
      (f) =>
      `<button class="tank-tile filled pick ${qClass(FISH[f.kind].quality) || "common"}" data-action="${area === "show" ? "place-show" : "place"}" data-fish="${f.id}" data-slot="${slot}"><div class="tile-art">${fishArt(f.kind)}</div><div class="tile-name">${qualityDot(f.kind)}<span>${FISH[f.kind].name}</span></div><div class="tile-status">${area === "farm" ? `每份催熟 ${M.FERT[FISH[f.kind].fertilizer].hours} 小时` : FISH[f.kind].quality + " · " + fishSize(f.kind)}</div></button>`
    ).
    join("")}</div>` :
    `<div class="farm-empty">待养区里还没有${area === "show" ? "其他水族" : "鱼"}，去钓鱼认识新朋友吧。</div>`,
    '<button class="button" data-action="farm">返回养鱼舱</button><button class="button soft" data-action="fishing">去钓鱼</button>',
    true
  );
  $("#dialog").classList.add("resident-picker-dialog");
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
  if (kind === "sparrow") return { art: FarmArt.packet("radish"), name: "小萝卜种子", daily: "每日 1 颗小萝卜种子", effect: `种下后浇水，${M.CROPS.radish.first} 小时首收`, pickup: "留意麻雀停留的小路，拾取落下的种子", status: M.birdSeedReady(state) ? "种子待拾取" : M.birdCanDeliver(state) ? "等待麻雀送来" : "今日已拾取" };
  return null;
}
function wildlifeCard(kind) {
  const item = WILDLIFE_ATLAS[kind],gift = wildlifeGift(kind);
  const interaction = kind === "dragonfly" ? "点击后跟随鼠标 5 秒" : "轻触看随机动作";
  return `<button class="atlas-card discovered wildlife-card" data-action="wildlife-detail" data-kind="${kind}" aria-label="${item.name}，${gift ? gift.daily : interaction}"><strong>${item.name}</strong><small class="wildlife-habitat">${item.habitat}</small><span class="wildlife-card-art">${wildlifeArt(kind)}</span><span class="wildlife-card-story">${item.text}</span><span class="wildlife-card-gift ${gift ? "has-gift" : ""}">${gift ? `<span>${gift.art}</span><b>${gift.daily}</b>` : interaction}</span></button>`;
}
function wildlifeDetail(kind) {
  const item = WILDLIFE_ATLAS[kind];if (!item) return;
  const gift = wildlifeGift(kind);
  const giftHTML = gift ? `<section class="wildlife-gift-panel"><h3>每天的小礼物</h3><div class="wildlife-gift-content"><span class="wildlife-gift-art">${gift.art}</span><div><strong>${gift.name} <b>×1</b></strong><p>${gift.effect}</p><small>${gift.status}</small></div></div><p class="wildlife-pickup">${gift.pickup}</p></section>` : `<p class="wildlife-companion-note">在庄园陪伴你的小邻居，${kind === "dragonfly" ? "点击后会缓慢跟随鼠标 5 秒" : "轻触会有随机动作"}。</p>`;
  const actions = item.actions.map((label) => `<li>${kind === "rabbit" ? '<img src="knowledge-garden-v19/farm/wildlife-rabbit-action-3-r14.webp" alt="" draggable="false">' : ""}<span>${label}</span></li>`).join("");
  showDialog(item.name, item.habitat, `<div class="wildlife-sheet"><div class="wildlife-detail-art">${wildlifeArt(kind)}</div><p class="wildlife-story">${item.text}</p>${giftHTML}<section class="wildlife-actions-panel"><h3>轻触时的动作</h3><ul>${actions}</ul></section>${gift ? '<p class="wildlife-daily-note">每天最多 1 份，未拾取不累积；互动不会增加产量。</p>' : ""}</div>`, '<button class="button primary" data-action="close">回到庄园</button>', false, "wildlife-detail-dialog", "atlas");
}
async function readAtlasEntry(type, key) {
  try {
    if (await M.readAtlasEntry(state, type, key)) $("#gameTools").innerHTML = FarmArt.html(dockHTML());
  } catch { /* Reading metadata must never close or block a species detail. Retry on the next visit. */ }
}
function atlasDialog() {
  const restoreFocus = !$("#modal").hidden && $("#dialog").dataset.family !== "atlas-dialog";
  const unread = M.atlasUnreadEntries(state, FISH);
  const hasNew = (filter) => unread.some((item) => filter === "all" || (filter === "crops" ? item.type === "crop" :
  item.type === "fish" && (filter === "fish" ? !isCreature(item.key) : filter === "creature" && isCreature(item.key))));
  const entries = atlasFilter === "wildlife" ? wildlifeEntries() : M.collectionEntries(FISH);
  const got = (item) => item.type === "wildlife" || (item.type === "crop" ? !!state.cropDex[item.key] : state.discoveries[item.key] !== undefined);
  const items = entries.filter((item) => atlasFilter === "fish" ? item.type === "fish" && !isCreature(item.key) :
  atlasFilter === "creature" ? item.type === "fish" && isCreature(item.key) :
  atlasFilter === "crops" ? item.type === "crop" : atlasFilter === "missing" ? !got(item) : true);
  const progressItems = atlasFilter === "missing" ? entries : items;
  const have = progressItems.filter(got).length,total = progressItems.length;
  const pct = total ? Math.round(have / total * 100) : 0;
  showDialog(atlasFilter === "wildlife" ? "庄园邻居" : "图鉴", "",
  `${atlasFilter === "wildlife" ? "" : `<div class="atlas-progress"><span>已收录 <b>${have} / ${total}</b></span><div class="atlas-bar"><span style="width:${pct}%"></span></div><small>常见 → 稀有</small></div>`}<div class="fish-tabs" role="group" aria-label="图鉴分类">${[
  ["all", "全部"], ["fish", "鱼类"], ["creature", "其他生物"], ["crops", "作物"], ["wildlife", "场景生物"], ["missing", "未发现"]].
  map(([k, t]) => `<button data-action="atlas-filter" data-kind="${k}" class="${atlasFilter === k ? "active" : ""}" aria-pressed="${atlasFilter === k}" aria-label="${t}${hasNew(k) ? "，有新物种未查看" : ""}">${t}${hasNew(k) ? '<i class="atlas-tab-dot" aria-hidden="true"></i>' : ""}</button>`).join("")}</div><div class="atlas-grid${atlasFilter === "wildlife" ? " wildlife-grid" : ""}">${items.map((item) => {
    const k = item.key,found = got(item);
    if (item.type === "wildlife") return FarmArt.deferCatalogImages(wildlifeCard(k));
    if (item.type === "crop") return FarmArt.deferCatalogImages(FarmUI.cropAtlasCard(k));
    return FarmArt.deferCatalogImages(`<button class="atlas-card ${found ? "discovered" : ""}" data-action="fish-detail" data-kind="${k}" data-atlas-entry="fish" aria-label="${found ? FISH[k].name : "尚未遇见的生物"}${M.atlasEntryUnread(state, "fish", k) ? "，新物种未查看" : ""}">${M.atlasEntryUnread(state, "fish", k) ? '<i class="atlas-unread-dot" aria-hidden="true"></i>' : ""}${fishArt(k, !found).replace('class="fish-art', `class="fish-art ${found ? "" : "silhouette"}`)}</button>`);
  }).join("")}</div>${!items.length ? '<div class="farm-empty">这一页已经收集齐了，去看看其他收藏吧。</div>' : ""}`,
  `<button class="button" data-action="collections">庄园成就</button>${atlasFilter === "wildlife" ? '<button class="button primary" data-action="close">回到庄园</button>' : '<button class="button primary" data-action="fishing">去钓鱼 ↗</button>'}`, true, "atlas-dialog");
  $("#dialog").dataset.atlasFilter = atlasFilter;
  const position = atlasPositions.get(atlasFilter);
  const content = $("#dialog .dialog-body");
  content.scrollTop = position?.top || 0;
  if (restoreFocus && position?.key) {
    const card = [...content.querySelectorAll(".atlas-card")].find((el) => (el.dataset.kind || el.dataset.crop) === position.key);
    card?.focus({ preventScroll: true });
  }
}
function fishDetail(k, from = "atlas") {
  const f = FISH[k], found = state.discoveries[k];
  const acquisition = f.water === "fresh" ? "垂钓可遇见，也可从商店的淡水鱼苗袋获得。" : "在钓鱼区垂钓时有机会遇见。";
  const returnToTank = from === "tank";
  const destination = `${returnToTank ? '<button class="button" data-action="tank-manage" data-dialog-back="tank-manage">返回养鱼舱</button>' : ""}${f.water === "fresh" ? '<button class="button" data-action="shop-tab" data-tab="aquatic">淡水鱼苗袋</button>' : ""}<button class="button primary" data-action="fishing">去钓鱼区</button>`;
  if (found === undefined) {
    showDialog("尚未遇见", acquisition, `<div class="fish-detail-art">${fishArt(k, true)}</div>`, destination, false, "", returnToTank ? "" : "atlas");
    $("#dialog").classList.add("atlas-specimen-dialog", "species-preview-dialog");
    return;
  }
  const owned = state.fish.filter((fish) => fish.kind === k).length;
  const resident = f.fertilizer
    ? `${fertilizerArt(f.fertilizer)}<div><strong>${M.FERT[f.fertilizer].name}</strong>
      <small>每份缩短 ${shortDuration(M.FERT[f.fertilizer].hours)}</small>
      <small class="atlas-production-rule"><span>每 ${R.productionHours} 小时产 1 份</span><span>单个产肥位最多暂存 ${R.storageLimit} 份</span></small></div>`
    : `${dockArt("aquarium")}<div><strong>入住观赏位</strong><small>住在养鱼舱的观赏位里</small></div>`;
  showDialog(f.name, "", `<div class="atlas-specimen-layout">
    <div class="atlas-specimen-portrait">
      <div class="fish-detail-art" role="img" aria-label="${f.name}">${fishArt(k)}</div>
      <div class="atlas-specimen-meta"><span>${f.quality} · 已发现</span><span>第 ${found} 天初遇 · 拥有 ${owned} ${f.fertilizer ? "尾" : "位"}</span></div>
    </div>
    <section class="atlas-specimen-details" aria-label="${f.name}资料">
      <p>${f.description}</p>
      <dl class="atlas-specimen-facts">
        <div><dt>体长</dt><dd>${fishSize(k)}</dd></div>
        <div><dt>卖出价</dt><dd>${M.sellPrice(k, FISH)} 积分</dd></div>
      </dl>
      <div class="atlas-specimen-resident">${resident}</div>
      <div class="atlas-specimen-source"><h3>获取方式</h3><p>${acquisition}</p></div>
    </section>
  </div>`, destination, false, "", returnToTank ? "" : "atlas");
  $("#dialog").classList.add("atlas-specimen-dialog");
}

function collectionDialog() {
  const cards = Object.entries(M.COLLECTIONS).map(([key, c]) => {
    const p = M.collectionProgress(state, key, FISH);
    const goal = c.type === "fish" ? "鱼类全图鉴" : c.type === "creature" ? "其他水族全图鉴" : c.type === "allcrop" ? "作物全图鉴（收获或盛开）" : c.type === "all" ? "完成鱼类、水族与作物全图鉴" : c.type === "crop" ? "收获 5 种作物" : c.type === "rare" ? "收获 3 种稀有作物" : `发现 12 种${c.type === "sea" ? "海水" : "淡水"}生物`;
    const action = p.claimed ? "" : p.unlocked && p.count >= p.target ? `<button class="tile-btn primary" data-action="collection-claim" data-collection="${key}">领取成就奖励</button>` : `<button class="tile-btn" data-action="${["fish", "creature", "all"].includes(c.type) ? "atlas" : c.type === "sea" ? "fishing" : c.type === "fresh" ? "fishing" : c.type === "rare" ? "level" : "bag"}" data-tab="aquatic">${["fish", "creature", "all"].includes(c.type) ? "查看图鉴" : c.type === "sea" ? "去海钓" : c.type === "fresh" ? "去钓鱼" : c.type === "rare" ? "找稀有种子" : "去播种"}</button>`;
    return `<article class="collection-card ${p.claimed ? "complete" : ""}"><div class="collection-art">${FarmArt.packet(c.seed)}</div><h3>${c.name}</h3><p>${goal} · ${p.count} / ${p.target}</p><progress value="${p.count}" max="${p.target}" aria-label="${c.name}收藏进度"></progress><small>${p.claimed ? "✓ 成就奖励已领取" : p.unlocked ? "收集完成即可领奖" : `Lv.${c.level} 可领奖 · 现在也能积累进度`}</small><p>奖励：${M.CROPS[c.seed].name}种子 × ${c.count}</p><small>成就纪念「${c.title}」</small>${action}</article>`;
  }).join("");
  showDialog("庄园成就", "记录每一次收集，领取种子装点庄园。",
  `<div class="collection-grid">${cards}</div>`, '<button class="button" data-action="atlas" data-dialog-back="atlas">返回图鉴</button><button class="button primary" data-action="bag">去播种</button><button class="button" data-action="close">回到庄园</button>', false, "collections-dialog");
}
const diaryWelcome = "来到庄园，收到见面礼";
const diaryDayRecorded = (day) => Number.isSafeInteger(day) && day >= 0;
const diaryLootCount = ({ key, count }) => key === "water" ? `${count} 滴` : `×${count}`;

function diaryRecords(crops, fish) {
  const memories = state.memories.filter((entry) =>
    diaryDayRecorded(entry?.day) && typeof entry.text === "string" && entry.text.trim());
  const welcomeDays = new Set(memories.filter(({ text }) => text === diaryWelcome).map(({ day }) => day));
  const cropsByText = new Map(crops.map((entry) => [`${entry.day}:${entry.title}`, entry]));
  const records = new Map();
  // Keep the log's order within each day. The indexes also retain first encounters
  // after older entries have rolled off the bounded memory log.
  for (const { day, text } of memories.reverse()) {
    const crop = cropsByText.get(`${day}:${text}`);
    if (crop) {
      records.set(crop.id, crop);
      continue;
    }
    if (text === "领取 Lv.1 成长奖励" && welcomeDays.has(day)) continue;
    const id = `memory:${day}:${text}`;
    const welcome = text === diaryWelcome;
    const level = welcome ? 1 : Number(text.match(/^领取 Lv\.(\d+) 成长奖励$/)?.[1]);
    if (M.LEVEL_REWARDS[level]) {
      const items = levelRewardItems(M.LEVEL_REWARDS[level]);
      const caption = items.length > 2
        ? `${items[0].name} ${diaryLootCount(items[0])} 等 ${items.length} 项`
        : items.map((item) => `${item.name} ${diaryLootCount(item)}`).join(" · ");
      records.set(id, { id, day, title: text, kind: "reward", group: welcome ? "庄园见面礼" : "成长奖励", caption, level, welcome, items });
    } else {
      records.set(id, { id, day, title: text, kind: "memory", group: "庄园记事" });
    }
  }
  for (const entry of [...crops, ...fish]) {
    if (!records.has(entry.id)) records.set(entry.id, entry);
  }
  return [...records.values()].sort((a, b) => b.day - a.day);
}

function diaryArt(entry) {
  if (entry.kind === "fish") return fishArt(entry.key);
  if (entry.kind === "crop") return FarmArt.icon(entry.key);
  if (entry.kind === "reward") return FarmArt.giftPack();
  return dockArt("atlas");
}

function diaryFacts(facts) {
  return `<dl class="diary-facts">${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;
}

function diaryEntryDetail(entry, expanded = false) {
  let description = "", facts = [], catalogue = [];
  const { key, kind } = entry;
  if (kind === "crop") {
    const crop = M.CROPS[key];
    description = `${crop.name}已收录到作物图鉴，之后的采收会继续累计。`;
    facts = [["累计收获", `${state.cropDex[key].count} 次`], ["基础成熟时间", shortDuration(crop.first)]];
    catalogue = [
      ["收获轮次", `${crop.harvests} 轮`],
      ["卖出价", crop.sell === null ? "不可出售" : `${crop.sell} 积分 / ${crop.fertilizer ? "束" : "份"}`],
      ["种子价", crop.price === null ? "不可购买" : `${crop.price} 积分 / 颗`]
    ];
  } else if (kind === "fish") {
    const fish = FISH[key];
    description = fish.description;
    facts = [["稀有度", fish.quality], ["体长", fishSize(key)]];
    catalogue = [
      ["卖出价", `${M.sellPrice(key, FISH)} 积分`],
      fish.fertilizer ? ["产出肥料", M.FERT[fish.fertilizer].name] : ["入住位置", "观赏位"]
    ];
  } else if (kind === "reward" && !entry.welcome) {
    const lv = entry.level, { plots, crops } = M.unlocksAt(lv);
    const facilities = levelFacilityUnlocks(lv).map(({ name }) => name);
    const unlocks = [];
    if (plots === 1) unlocks.push(`第 ${M.plotsOpen(lv)} 块地自动开放`);
    else if (plots > 1) unlocks.push(`自动开放 ${plots} 块地`);
    if (crops.length) unlocks.push(`商店上新${crops.map((crop) => M.CROPS[crop].name).join("和")}种子`);
    if (facilities.length) unlocks.push(`开放${facilities.join("、")}`);
    if (unlocks.length) description = `升到 Lv.${lv} 时，${unlocks.join("，")}。`;
  }
  return `<div class="diary-detail-art" data-kind="${kind}" aria-hidden="true">${diaryArt(entry)}</div>
    <header class="diary-detail-heading"><small>第 ${entry.day} 天 · ${entry.group}</small><h3 id="diaryEntryTitle">${esc(entry.title)}</h3></header>
    ${description ? `<p class="diary-description">${esc(description)}</p>` : ""}
    ${entry.items ? `<ul class="diary-loot">${entry.items.map((item) => `<li>
      <span aria-hidden="true">${item.art}</span><strong>${item.name}</strong><b>${diaryLootCount(item)}</b>
    </li>`).join("")}</ul>` : ""}
    ${facts.length ? diaryFacts(facts) : ""}
    ${catalogue.length ? `<details class="diary-catalogue"${expanded ? " open" : ""}><summary>查看图鉴资料</summary>${diaryFacts(catalogue)}</details>` : ""}`;
}

function memoriesDialog(preserve = false) {
  const today = M.day(state);
  const crops = Object.entries(state.cropDex).flatMap(([key, found]) =>
    Object.hasOwn(M.CROPS, key) && diaryDayRecorded(found?.first) ? [{
      id: `crop:${key}`, key, day: found.first, kind: "crop", group: "首次收获",
      title: `第一次收获「${M.CROPS[key].name}」`, caption: "已收录作物图鉴"
    }] : []);
  const fish = Object.entries(state.discoveries).flatMap(([key, day]) => {
    if (!Object.hasOwn(FISH, key) || !diaryDayRecorded(day)) return [];
    const f = FISH[key], water = f.water === "fresh" ? "淡水" : "海水";
    return [{
      id: `fish:${key}`, key, day, kind: "fish", group: "初次相遇",
      title: `初次遇见「${f.name}」`, caption: `${f.quality} · ${water}${f.group === "creature" ? "水族" : "鱼"}`
    }];
  });
  const records = diaryRecords(crops, fish);
  const oldLayout = preserve ? $(".diary-layout") : null;
  const oldList = oldLayout?.querySelector(".diary-list");
  const oldDetail = oldLayout?.querySelector(".diary-detail");
  const detailScroll = oldDetail?.scrollTop || 0;
  const focused = oldLayout?.contains(document.activeElement) ? document.activeElement : null;
  const storedId = oldLayout?.dataset.selected;
  const stored = records.find((entry) => entry.id === storedId);
  const open = !!stored && oldLayout?.dataset.entryOpen === "true";
  const listScroll = oldList?.getClientRects().length ? oldList.scrollTop : Number(oldLayout?.dataset.listScroll || 0);
  let selected = stored || records[0];

  const groups = new Map();
  for (const entry of records) {
    if (!groups.has(entry.day)) groups.set(entry.day, []);
    groups.get(entry.day).push(entry);
  }
  const list = [...groups].map(([day, entries]) => `<section class="diary-day">
    <h3 class="diary-day-heading"${day === today ? ' data-today' : ""}><span>第 <b>${day}</b> 天</span>${day === today ? "<small>· 今天</small>" : ""}</h3>
    <ul>${entries.map((entry) => `<li><button type="button" class="diary-record" data-diary-entry="${esc(entry.id)}"
      data-kind="${entry.kind}" aria-pressed="${entry === selected}" aria-controls="diaryEntry">
      <span class="diary-record-art" aria-hidden="true">${FarmArt.deferCatalogImages(diaryArt(entry))}</span>
      <span class="diary-record-label"><strong>${esc(entry.title)}</strong>${entry.caption ? `<small>${esc(entry.caption)}</small>` : ""}</span>
      <span class="diary-chevron" aria-hidden="true">›</span>
    </button></li>`).join("")}</ul>
  </section>`).join("");
  const cover = `<div class="diary-cover">
    <p class="diary-days"><span>相伴第</span><strong>${today}</strong><span>天</span></p>
    <p class="diary-coverage"><span>${FarmArt.ui("sprout")}<span>收录作物 <b>${crops.length}</b> 种</span></span>
      <span>${FarmArt.ui("fish")}<span>相遇水族 <b>${fish.length}</b> 种</span></span></p>
  </div>`;
  showDialog("庄园日记", "", `${cover}${selected ? `<div class="diary-layout" data-entry-open="${open}" data-selected="${esc(selected.id)}">
    <div class="diary-list manor-scrollbar" role="region" aria-label="日记记录">${list}</div>
    <section class="diary-detail manor-scrollbar" id="diaryEntry" aria-labelledby="diaryEntryTitle">
      <button type="button" class="diary-back">${FarmArt.ui("back")}返回记录</button>
      <div class="diary-detail-content">${diaryEntryDetail(selected, !!stored && !!oldDetail?.querySelector("details[open]"))}</div>
    </section>
  </div>` : '<p class="diary-empty">还没有记录。首次收获作物和遇见水族会记在这里。</p>'}`,
    '<button class="button primary" data-action="close">回到庄园</button>', false, "diary-dialog");
  if (!selected) return;

  const layout = $(".diary-layout"), diaryList = layout.querySelector(".diary-list");
  const detail = layout.querySelector(".diary-detail"), back = detail.querySelector(".diary-back");
  const content = detail.querySelector(".diary-detail-content");
  const buttons = [...diaryList.querySelectorAll(".diary-record")];
  const recordButton = (id) => buttons.find((button) => button.dataset.diaryEntry === id);
  layout.dataset.listScroll = listScroll;
  diaryList.scrollTop = listScroll;
  if (stored) detail.scrollTop = detailScroll;
  disposeCatalogImages = FarmArt.mountCatalogImages(diaryList, ".diary-record");
  if (focused) {
    const target = focused === oldDetail?.querySelector(".diary-back") ? back
      : focused.matches("summary") ? content.querySelector("summary") : recordButton(focused.dataset.diaryEntry);
    if (target?.getClientRects().length) target.focus({ preventScroll: true });
  }

  layout.addEventListener("click", (event) => {
    const summary = event.target.closest(".diary-catalogue > summary");
    if (summary) {
      const catalogue = summary.parentElement;
      requestAnimationFrame(() => {
        if (catalogue.open) catalogue.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
      return;
    }
    const button = event.target.closest(".diary-record, .diary-back");
    if (!button) return;
    if (button === back) {
      layout.dataset.entryOpen = "false";
      diaryList.scrollTop = Number(layout.dataset.listScroll);
      recordButton(selected.id)?.focus({ preventScroll: true });
      return;
    }
    const next = records.find((entry) => entry.id === button.dataset.diaryEntry);
    if (!next) return;
    if (next !== selected) {
      recordButton(selected.id)?.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      selected = next;
      layout.dataset.selected = next.id;
      content.innerHTML = FarmArt.html(diaryEntryDetail(next));
    }
    layout.dataset.listScroll = diaryList.scrollTop;
    layout.dataset.entryOpen = "true";
    detail.scrollTop = 0;
    if (back.getClientRects().length) back.focus({ preventScroll: true });
  });
}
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
  if (reward.water) items.push({ key: "water", art: toolSprite("water"), name: "水滴", count: reward.water, use: `每块地浇水用 ${R.plantWater} 滴` });
  if (reward.bait) items.push({ key: "bait", art: '<img src="knowledge-garden-v19/incoming/farm-r2/sprites/icon-bait.webp" alt="">', name: "普通鱼饵", count: reward.bait, use: "免费次数用完后使用" });
  if (reward.rainbowBait) items.push({ key: "rainbowBait", art: '<img src="knowledge-garden-v19/incoming/farm-r2/sprites/icon-bait-rainbow.webp" alt="">', name: "彩虹鱼饵", count: reward.rainbowBait, use: "选用后保证上钩" });
  return items;
}

function levelLoot(items, showUse = false) {
  return `<ul class="level-loot">${items.map(({ art, name, count, use }) => `<li>
    <span class="level-gift-art" aria-hidden="true">${art}</span>
    <strong>${name}</strong><b>×${count}</b>${showUse ? `<small>${use}</small>` : ""}
  </li>`).join("")}</ul>`;
}
function levelFacilityUnlocks(lv) {
  const items=Object.entries(M.FACILITIES).filter(([,f])=>f.gardenLevel===lv).map(([key,f])=>({
    art:FarmFacilities.art(key),name:f.name,use:`达到 Lv.${lv} 后，可在场景中查看建造条件。`
  }));
  for(const tier of R.purifierLevels.filter(t=>t.gardenLevel===lv)) items.push({
    art:FarmFacilities.purifierArt(tier.level),name:`海水过滤器${tier.level>1?` Lv.${tier.level}`:""}`,
    use:tier.level===1?"解锁海水过滤器的建造资格，每日可收清水。":"解锁设备升级资格，可前往海水过滤器查看材料。"
  });
  for(const [i,tier] of M.COMPOST_RULES.levels.entries())if(i>0&&tier.gardenLevel===lv)items.push({
    art:FarmFacilities.art("composter",false,i+1),name:`堆肥箱 Lv.${i+1}`,
    use:`解锁积分升级，产出${M.FERT[tier.fertilizer].name}；每份缩短生长 ${M.FERT[tier.fertilizer].hours} 小时。`
  });
  return items;
}
function levelUnlockItems(lv) {
  const unlocks = M.unlocksAt(lv);
  const items = levelFacilityUnlocks(lv);
  if (unlocks.plots) items.push({ art: FarmArt.ui("sprout"), name: `新增 ${unlocks.plots} 块地`, use: "升级后自动开放" });
  for (const key of unlocks.crops) {
    items.push({ art: FarmArt.packet(key), name: M.CROPS[key].name, use: "在商店购买" });
  }
  return items;
}

let claimingLevelState = null;
function levelDialog(selected) {
  const info = M.levelInfo(state.xp);
  const lv = Number.isInteger(selected) ? Math.max(1, Math.min(R.levels.length, selected)) : info.lv;
  const start = Math.floor((lv - 1) / 5) * 5 + 1, end = Math.min(start + 4, R.levels.length);
  const pending = M.pendingLevelRewards(state);
  const rewardState = (n) => Object.hasOwn(state.rewards, `level-${n}`) ? "claimed" : n <= info.lv ? "ready" : "locked";
  const labels = { claimed: "已领取", ready: "待领取", locked: "未解锁" };
  const status = rewardState(lv), special = lv % 5 === 0;
  const busy = claimingLevelState === state ? "disabled" : "";
  const route = Array.from({ length: end - start + 1 }, (_, i) => {
    const n = start + i, phase = rewardState(n), milestone = n % 5 === 0;
    const feature = levelUnlockItems(n)[0];
    const art = milestone ? FarmArt.giftPack() : feature?.art || levelRewardItems(M.LEVEL_REWARDS[n])[0].art;
    const name = feature ? `，解锁${feature.name}` : milestone ? "，里程碑" : "";
    return `<button type="button" class="level-stop ${phase}${milestone ? " milestone" : ""}"
      data-action="level-select" data-level="${n}" aria-pressed="${n === lv}" aria-label="Lv.${n}${name}，${labels[phase]}">
      <span class="level-stop-art" aria-hidden="true">${art}</span><strong>Lv.${n}</strong><small>${labels[phase]}</small>
    </button>`;
  }).join("");
  const currentXp = info.next ? state.xp - info.at : 1, maxXp = info.next ? info.next - info.at : 1;
  const newItems = levelUnlockItems(lv);
  const unlocked = newItems.length ? `<ul class="level-unlock-list">${newItems.map(({ art, name, use }) => `<li>
    <span class="level-unlock-art" aria-hidden="true">${art}</span><span><strong>${name}</strong><small>${use}</small></span>
  </li>`).join("")}</ul>` : "<p>本级可领取成长补给。</p>";
  const giftTitle = lv === 1 ? "初见庄园" : special ? "里程碑礼包" : "成长补给";
  const claim = status === "ready"
    ? `<button class="button primary" data-action="level-claim" data-level="${lv}" ${busy}>领取 Lv.${lv} ${special ? "礼包" : "奖励"}</button>`
    : `<span class="level-claim-state">${status === "claimed" ? `Lv.${lv} 奖励已领取` : `再获 ${R.levels[lv - 1] - state.xp} 经验解锁`}</span>`;
  const reward = M.LEVEL_REWARDS[lv];
  const nextAction = reward.seeds ? ["bag", "去播种"] : reward.fertilizers ? ["fert", "去施肥"] : ["fishing", "去钓鱼"];
  showDialog("庄园成长", "",
    `<section class="level-hero" aria-label="庄园经验">
      <div class="level-medal"><small>Lv.</small><b>${info.lv}</b></div>
      <div class="level-journey">
        <div><strong>${info.next ? `下一站 · Lv.${info.lv + 1}` : "庄园满级啦"}</strong>
          ${info.next ? `<span>${currentXp} / ${maxXp} 经验</span>` : ""}</div>
        <progress class="level-xp" max="${maxXp}" value="${currentXp}" aria-label="本级经验"></progress>
      </div>
    </section>
    <div class="level-route-heading">
      <div class="level-route-title"><h3>成长路线</h3>
        ${pending.length ? `<button class="level-pending" data-action="level-select" data-level="${pending[0]}">${pending.length} 级待领</button>` : ""}
      </div>
      <div class="level-route-arrows" aria-label="等级范围">
        <button data-action="level-select" data-level="${start - 1}" aria-label="前 5 级" ${start === 1 ? "disabled" : ""}>‹</button>
        <span>Lv.${start}–${end}</span>
        <button data-action="level-select" data-level="${start + 5}" aria-label="后 5 级" ${end === R.levels.length ? "disabled" : ""}>›</button>
      </div>
    </div>
    <nav class="level-route" aria-label="等级奖励路线">${route}</nav>
    <div class="level-reward-panels">
      <section class="level-unlocks"><h3>Lv.${lv} 解锁</h3>${unlocked}</section>
      <section class="level-gift" aria-label="Lv.${lv} 奖励详情">
        <div class="level-gift-heading"><h3>${giftTitle}</h3><span class="${status}">${labels[status]}</span></div>
        ${levelLoot(levelRewardItems(reward), true)}
      </section>
    </div>`,
    `<button class="button level-achievements" data-action="collections">庄园成就</button>
    <div class="level-reward-actions">
      <button class="button" data-action="close">回到庄园</button>
      ${pending.length > 1 ? `<button class="button" data-action="level-claim-all" data-level="${lv}" ${busy}>领取全部 ${pending.length} 级</button>` : ""}
      ${claim}${status === "claimed" ? `<button class="button primary" data-action="${nextAction[0]}">${nextAction[1]}</button>` : ""}
    </div>`, false, "level-dialog");
  $("#dialog .dialog-body").scrollTop = 0;
  if (Number.isInteger(selected)) $("#dialog .level-stop[aria-pressed='true']")?.focus({ preventScroll: true });
}

function levelRewardReceipt(granted, selected, waterAdded) {
  const items = new Map();
  for (const [, reward] of granted) {
    for (const item of levelRewardItems({ ...reward, water: reward.water ? waterAdded : 0 })) {
      const previous = items.get(item.key);
      items.set(item.key, previous ? { ...previous, count: previous.count + item.count } : item);
    }
  }
  const [[lv]] = granted;
  const title = granted.length > 1 ? `${granted.length} 级成长奖励` : `Lv.${lv} ${lv % 5 === 0 ? "里程碑礼包" : "成长奖励"}`;
  showDialog("奖励入袋", "", `<div class="level-receipt-hero">
    ${FarmArt.giftPack()}<h3>${title}</h3><p>${waterAdded ? "水滴已装进水桶，物品奖励已收好" : "奖励已收好"}</p>
  </div>${levelLoot([...items.values()])}`,
    `<button class="button" data-action="close">回到庄园</button>
     <button class="button primary" data-action="level-select" data-level="${selected}">${FarmArt.ui("sprout")}继续查看成长</button>`, false, "level-receipt-dialog");
}

async function claimGrowthRewards(button) {
  const session = state;
  if (claimingLevelState === session) return;
  const selected = +button.dataset.level, bulk = button.dataset.action === "level-claim-all";
  const beforeWater = session.water;
  const controls = () => document.querySelectorAll('#dialog [data-action="level-claim"],#dialog [data-action="level-claim-all"]');
  claimingLevelState = session;
  controls().forEach((control) => { control.disabled = true; });
  try {
    const result = await (bulk ? M.claimAllLevelRewards(session) : M.claimLevelReward(session, selected));
    if (state !== session) return;
    const granted = bulk ? result.map((lv) => [lv, M.LEVEL_REWARDS[lv]]) : result ? [[selected, result]] : [];
    update();
    if (!$("#modal").hidden && $("#dialog").dataset.family === "level-dialog") {
      if (granted.length) levelRewardReceipt(granted, selected, Math.max(0, session.water - beforeWater));
      else levelDialog(selected);
    } else if (granted.length) toast("成长奖励已收好");
  } finally {
    if (claimingLevelState === session) {
      claimingLevelState = null;
      controls().forEach((control) => { control.disabled = false; });
    }
  }
}

function ledgerDialog() {
  const rows = state.ledger.slice().reverse().map((e) => `<li class="ledger-entry ${e.amount > 0 ? "income" : "expense"}"><span class="ledger-mark">${e.amount > 0 ? "+" : "−"}</span><div><strong>${esc(e.text)}</strong><small>第 ${Math.floor(e.at / 24)} 天</small></div><b>${e.amount > 0 ? "+" : ""}${e.amount}</b></li>`).join("");
  showDialog("积分账本", GardenLive.testing ? "测试账本 · 不影响正式积分" : "每一份收获，都记在这里。",
  `<section class="manor-wallet"><span class="wallet-coin">${coinSprite}</span><div><small>${GardenLive.testing ? "测试积分" : "我的积分"}</small><strong>${state.wallet}</strong></div><button class="tile-btn" data-action="shop-tab" data-tab="seeds">去商店</button></section><div class="ledger-heading"><h3>庄园收支</h3><span>${GardenLive.testing ? "独立测试存档" : "与轻笺共用积分"}</span></div>${rows ? `<ol class="manor-ledger">${rows}</ol>` : '<section class="ledger-empty"><span class="ledger-empty-mark">✦</span><h3>账本翻开了新的一页</h3><p>卖出收获、领取奖励和购买物品后，记录会留在这里。</p></section>'}`,
  '<button class="button primary" data-action="close">收好账本</button>', false, "ledger-dialog");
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
  document.documentElement.style.setProperty("--garden-chrome", $(".prototype-lab > summary").getBoundingClientRect().height + 2 + "px");
  if (relayout && changed && view === "tree" && $("#tankSpot")) render();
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
    const scopeMenu = $("#modal:not([hidden]) .plot-water-menu:not([hidden])");
    if (scopeMenu && !scopeMenu.parentElement.contains(e.target)) FarmUI.closeWaterOverlay(false);
    const b = e.target.closest("[data-action]");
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
      case "manor-menu":manorMenu();break;
      case "reminder-settings":closeDialog();await GardenLive.reminders();break;
      case "music-settings":closeDialog();await GardenLive.music();break;
      case "leaderboard":closeDialog();await GardenLive.leaderboard();break;
      case "help-tab":
        if (!["plant", "fish", "tank", "facilities", "points", "collection", "keys"].includes(b.dataset.tab)) break;
        helpTab = b.dataset.tab;
        if (view === "rules") render();else {rulesDialog();$("#dialog .dialog-body").scrollTop = 0;}
        break;
      case "guide-adopt":{
          const from = b.getBoundingClientRect();
          // 收下见面礼：30 滴水 + 3 颗小萝卜种子，接着引导在第 1 块地播种
          await M.adopt(state);
          state.guide = "plant";
          update();
          GardenFX.flyTo(from, $("#waterCount"), toolSprite("water"), { size: 36 });
          break;
        }
      case "level-claim-all":
      case "level-claim":
        await claimGrowthRewards(b);
        break;
      case "collections":collectionDialog();break;
      case "collection-claim":
        if (await M.claimCollection(state, b.dataset.collection, FISH)) {update();collectionDialog();toast("成就已点亮 · 奖励种子已放进背包");}
        break;
      case "level-select":
        levelDialog(+b.dataset.level);
        break;
      case "level":
        levelDialog();
        break;
      case "release":{
          const from = b.getBoundingClientRect();
          const id = +b.dataset.fish;
          const kind = await M.release(state, id, FISH);
          if (kind) {
            if (catchResult?.fish?.id === id) catchResult = null;
            update();
            if (b.dataset.from === "farm") farmDialog();
            GardenFX.flyTo(from, FarmUI.fertilizerTarget(), toolSprite("fertilizer"), { size: 40 });
            toast(`已放生，图鉴记录保留 · +1 份${M.FERT[kind].name}`);
          }
          break;
        }
      case "daily":
        dailyDialog();
        break;
      case "complete-daily":{
          GardenLive.tasks(+b.dataset.index);
          break;
        }
      case "claim-all-daily-water":{
          const from = b.getBoundingClientRect(),reward = await M.claimAllDailyWater(state);
          if (reward) {update();dailyDialog();GardenFX.flyTo(from, $("#waterCount"), toolSprite("water"), { size: 36 });toast(`水滴 +${reward.water}${reward.pending ? ` · 余下 ${reward.pending} 滴今日可继续领取` : " · 已装入水桶"}`);}
          break;
        }
      case "bait":
        try {localStorage.setItem("manor-bait-chest-seen", "1");} catch {}
        $(".bait-chest")?.classList.remove("unseen");
        baitDialog();
        break;
      case "select-bait":
        if (!(await M.selectBait(state, b.dataset.kind))) break;
        try {localStorage.setItem("manor-preferred-bait", state.preferredBait);} catch {}
        update();
        baitDialog();
        toast(`已选${b.dataset.kind === "rainbow" ? "彩虹" : "普通"}鱼饵，下次继续使用`);
        break;
      case "growth-gifts":
        showDialog("稀有种子来源", "连签、每周挑战和庄园里程碑，都能带来新种子。", FarmUI.rewardsHTML(), '<button class="button" data-action="bag">返回背包</button>', false, "daily-dialog");
        break;
      case "cast-bait":
        await cast(null, b.dataset.kind);
        break;
      case "buy-bait":
        FarmUI.purchase("bait", +b.dataset.count, null, "bait");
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
      case "fill-residents":{
          const placed = await M.fillEmptySlots(state, FISH);
          update();
          farmDialog();
          toast(placed.length ? `${placed.length} 位新朋友已入住 · 已有住客照常积累` : "没有可安排的空位，已有住客保持原位");
          break;
        }
      case "farm":
        farmDialog();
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
            if (b.dataset.from === "farm") farmDialog();
            let flight = 0;
            for (const [kind, total] of Object.entries(state.fertilizers)) {
              for (let i = 0; i < total - before[kind]; i++) GardenFX.flyTo(from, FarmUI.fertilizerTarget(), fertilizerArt(kind), { size: 36, delay: flight++ * 100 });
            }
            toast(`收肥 +${n} · 已放入背包`);
            announce(`收集了 ${n} 份催熟肥`);
          }
          break;
        }
      case "choose":
        chooseDialog(+b.dataset.slot);
        break;
      case "choose-show":
        chooseDialog(+b.dataset.slot, null, "show");
        break;
      case "assign-show":{
          const index = state.showSlots.findIndex((x) => !x);
          if (index < 0) chooseDialog(null, +b.dataset.fish, "show");else
          if (await M.placeShow(state, +b.dataset.fish, index, FISH)) {
            update();
            toast(`住进了${tankLabel()}的观赏位`);
            farmDialog();
          }
          break;
        }
      case "place-show":
        await placeResident(+b.dataset.fish, +b.dataset.slot, "show");
        break;
      case "place-confirm":{
          const p = pendingPlacement;pendingPlacement = null;
          if (!p || p.session !== state || !$("#dialog").classList.contains("resident-dialog")) break;
          const slots = p.area === "show" ? state.showSlots : state.fishSlots;
          if (slots[p.index]?.fishId !== p.previous) {farmDialog();toast("住客已变化，请重新选择");break;}
          await placeResident(p.id, p.index, p.area, true);
          break;
        }
      case "unplace":
        if (await M.unplace(state, +b.dataset.fish, FISH)) {
          update();
          farmDialog();
          toast("已收回待养区");
        }
        break;
      case "sell-confirm":
        await doSell(+b.dataset.fish, b.getBoundingClientRect(), b.dataset.from === "shop" ? "shop" : b.dataset.from === "farm");
        break;
      case "sell":
        await sellFlow(+b.dataset.fish, b.getBoundingClientRect(), b.dataset.from === "shop" ? "shop" : b.dataset.from === "farm");
        break;
      case "assign":{
          const index = state.fishSlots.findIndex((x) => !x);
          if (index < 0) chooseDialog(null, +b.dataset.fish);else
          if (await M.place(state, +b.dataset.fish, index, FISH)) {
            catchResult = null;
            update();
            toast(`鱼儿已入住${tankLabel()}`);
            farmDialog();
          }
          break;
        }
      case "place":
        await placeResident(+b.dataset.fish, +b.dataset.slot);
        break;
      case "wildlife-detail":
        wildlifeDetail(b.dataset.kind);break;
      case "atlas":
        atlasDialog();
        break;
      case "atlas-filter":
        atlasFilter = b.dataset.kind;
        atlasDialog();
        break;
      case "fish-detail":
        fishDetail(b.dataset.kind, b.dataset.from);
        if (b.dataset.atlasEntry === "fish") void readAtlasEntry("fish", b.dataset.kind);
        break;
      case "stored-filter":
        storedFilter = b.dataset.kind;
        farmDialog();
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
        if (!(await FarmFacilities.handle(a, b))) await FarmUI.handle(a, b);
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
  // 演示选项来自真实图鉴，避免新品种只能看图、无法体验钓获或动作。
  $("#castResult").innerHTML = '<option value="random">随机</option><option value="empty">演示空竿</option>' +
  [false, true].map((creature) => `<optgroup label="${creature ? "观赏水族" : "鱼类"}">${Object.entries(FISH).
  filter(([, f]) => f.group === "creature" === creature).
  map(([k, f]) => `<option value="${esc(k)}">${esc(f.name)} · ${esc(f.quality)}</option>`).join("")}</optgroup>`).join("");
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
    $("#castResult").value = "random";
    atlasFilter = "all";
    atlasPositions.clear();
    render();
    toast("已恢复当前场景的示例数据");
  });
  window.addEventListener("resize", () => {
    applyDensity();
    requestAnimationFrame(() => {
      positionDiscoveryGuide();
      FarmStage.positionManagement();
    });
  });
  applyDensity();
  render();
  let tick = Date.now();
  setInterval(() => {
    const now = Date.now(),
      hours = (now - tick) / 3600000;
    if (state.casting) return;
    tick = now;
    M.advance(state, hours);
    if (document.hidden || view !== "tree") return;
    if ($(".garden-scene").dataset.resources !== [M.day(state), farmReady(), state.freeUsed, FarmUI.stateKey()].join("|")) update();else
    refreshClocks();
  }, 1000);
}
init();
if(typeof GardenStartup!=='undefined'){GardenStartup.mounted();GardenStartup.ready();}
