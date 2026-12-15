/* 种田界面：场景里的 8 块地（按标定叠作物切片与苗床状态图）、商店、兔子便便、背包 / 商店 / 仓库、施肥、
   首次引导、庄园升级与稀有种子奖励演示。依赖 garden-ui.js 的全局工具（state、M、R、$、showDialog、toast…）与
   FARM_CAL（farm-calibration.js），在 garden-ui.js 之前加载。所有场景坐标均为安全区像素，由 FarmStage 统一缩放。 */
const FarmUI = (() => {
  const C = (k) => M.CROPS[k];
  const TYPE_TEXT = { once: "单次收获", multi: "连续结果", flower: "观赏花" };
  const TIER_TEXT = { basic: "基础", advanced: "进阶", rare: "稀有" };
  const RARE_SOURCE = {
    rainbowcorn: "连签 7 天、每周挑战全部完成、等级里程碑",
    starpumpkin: "连签 30 天、庄园成就、等级里程碑",
    moonorchid: "连签 100 天、图鉴发现 30 种、等级里程碑"
  };
  // 稀有种子奖励（原型演示）：正式版由连签里程碑、周挑战、成就、图鉴里程碑发放
  const REWARDS = [
  { id: "streak-7", title: "连签 7 天里程碑", seed: "rainbowcorn" },
  { id: "streak-30", title: "连签 30 天里程碑", seed: "starpumpkin" },
  { id: "week-all", title: "本周挑战全部完成", seed: null },
  { id: "dex-30", title: "图鉴发现 30 种", seed: "moonorchid" }];

  let bagTab = "seeds",
    bagTarget = null,
    shopPlot = null,
    shopTab = "seeds",
    shopMode = "buy",
    shopSellTab = "fish",
    pendingPurchase = null,
    pendingSale = null,
    lastPurchasedSeed = null,
    activeTool = null,
    toolShelfOpen = false;
  const watering = new WeakMap();
  const isWatering = (i) => watering.get(state)?.has(i);
  const fertilizing = new WeakMap();
  const isFertilizing = (i) => fertilizing.get(state)?.has(i);
  const R2_ART = "knowledge-garden-v19/incoming/farm-r2/sprites/";
  const cal = () => FarmStage.cal();
  const baitChestUnseen = () => {try {return !localStorage.getItem("manor-bait-chest-seen");} catch {return true;}};
  const plotEl = (i) => document.querySelector(`.farm-plot[data-plot="${i}"]`);
  const unlockLevel = (i) => {
    for (let lv = 1; lv <= R.levels.length; lv++) if (M.plotsOpen(lv) > i) return lv;
    return R.levels.length;
  };
  const open = () => M.plotsOpen(M.level(state));
  const plotsIn = (st) => [...Array(open()).keys()].filter((i) => M.plotState(state, i) === st);
  const count = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);
  const cycleText = (h) => h < 1 ? `${Math.round(h * 60)} 分钟` : h < 48 ? `${+h.toFixed(1)} 小时` : h % 24 === 0 ? `${h / 24} 天` : `${Math.floor(h / 24)} 天 ${h % 24} 小时`;
  // 田沿常驻读数精确到分钟；不足一分钟再显示秒，完整秒数仍在作物详情中。
  function plotTime(hours) {
    const seconds = Math.max(0, Math.ceil(hours * 3600 - 1e-7)); // 消除小时换算的浮点尾差
    if (seconds < 60) return `${seconds}秒`;
    const minutes = Math.ceil(seconds / 60),h = Math.floor(minutes / 60),m = minutes % 60;
    return h ? `${h}小时${m ? `${m}分` : ""}` : `${m}分钟`;
  }
  // 地上是散落的干燥颗粒，拾取后再作为袋装肥料收入背包。
  const poopArt = () => `<span class="rabbit-droppings" aria-hidden="true">${'<i></i>'.repeat(6)}</span>`;

  // ---------- 透视：把叠加图的土面四角投影到地块土面四角 ----------
  function squareToQuad(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2,
      dx2 = x3 - x2,
      dx3 = x0 - x1 + x2 - x3,
      dy1 = y1 - y2,
      dy2 = y3 - y2,
      dy3 = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (dx3 * dy2 - dx2 * dy3) / den,
      h = (dx1 * dy3 - dx3 * dy1) / den;
    return [
    [x1 - x0 + g * x1, x3 - x0 + h * x3, x0],
    [y1 - y0 + g * y1, y3 - y0 + h * y3, y0],
    [g, h, 1]];

  }
  function invert3(m) {
    const [[a, b, c], [d, e, f], [g, h, i]] = m;
    const A = e * i - f * h,
      B = -(d * i - f * g),
      Cc = d * h - e * g;
    const det = a * A + b * B + c * Cc;
    return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [Cc / det, -(a * h - b * g) / det, (a * e - b * d) / det]];

  }
  const mul3 = (a, b) => a.map((row) => b[0].map((_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0)));
  function quadMatrix(src, dst) {
    const m = mul3(squareToQuad(dst), invert3(squareToQuad(src)));
    // CSS clips negative homogeneous w. Normalize at the visible source plane,
    // not the transparent image origin, which may sit beyond its vanishing line.
    const center = src.reduce(([x, y], [u, v]) => [x + u / src.length, y + v / src.length], [0, 0]);
    const n = m[2][0] * center[0] + m[2][1] * center[1] + m[2][2];
    const [[a, b, c], [d, e, f], [g, h, i]] = m.map((r) => r.map((v) => v / n));
    return `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, i].map((v) => +v.toFixed(8)).join(",")})`;
  }
  function coverQuad(p) {
    // Match the same measured inner timber corners as soil; old crop anchors overhang the frame.
    return p.soilOpening || p.cover || p.soil;
  }

  // ---------- 场景 ----------
  const waterablePlot = (i) => M.quoteRegrowthWater(state, i) > 0;
  const regrowthWaterCapacity = () => Math.floor(state.water / R.regrowthWater);

  function plotKey(i) {
    const st = M.plotState(state, i);
    const { crop, pollinationPending } = state.plots[i];
    return [st, crop || "", M.growthStage(state, i), st === "locked" ? unlockLevel(i) : "", !!pollinationPending, st === "growing" && waterablePlot(i)].join("|");
  }
  function plotEdgePose(p) {
    const [[x1, y1], [x2, y2]] = p.soil.slice(2);
    return `left:${(x1 + x2) / 2}px;top:${(y1 + y2) / 2}px`;
  }
  function plotTimer(i) {
    const drop = waterablePlot(i) && manorIcons?.waterDrop
      ? `<img class="plot-water-drop" src="${manorIcons.waterDrop}" alt="" draggable="false">` : "";
    return `<span class="plot-timer" aria-hidden="true">${drop}<span data-plot-clock="${i}">${plotTime(M.remaining(state, i))}</span></span>`;
  }
  const plotPollen = (i) => state.plots[i].pollinationPending ? `<span class="plot-pollen" aria-hidden="true">${FarmFacilities.beeArt()}<span>+1</span></span>` : "";

  function plotEdgeContent(i, st) {
    const status = { ripe: ["hand-open", "可收获"], dry: ["tool-can", "待浇水"], empty: ["icon-sprout", "播种"] }[st];
    const badge = st === "growing"
      ? plotTimer(i)
      : status ? `<span class="plot-badge ${st}"><img src="${R2_ART}${status[0]}.webp" alt=""><span>${status[1]}</span></span>` : "";
    return badge + plotPollen(i);
  }
  function plotInner(i, st) {
    const p = cal().plots[i],
      [sw, sh] = cal().safe.slice(2);
    const plot = state.plots[i];
    // Locked beds have one opaque cover plane. A second crop-plane fill would show outside the timber lip.
    const layers = [];
    // 木/石框内沿独立于作物锚点；素材只取内部连续土面，透明边不参与贴合。
    const opening = p.soilOpening || p.soil;
    const overlay = (kind) => `<span class="plot-soil" style="width:${sw}px;height:${sh}px;clip-path:polygon(${opening.map(([x, y]) => `${x}px ${y}px`).join(',')})"><img class="plot-overlay" src="${FarmArt.BASE}bed-${kind}-r55.webp" alt="" draggable="false" style="transform:${quadMatrix(FARM_CAL.overlaySoil[kind], opening)}"></span>`;
    if (st === "locked") {
      // 不透明织布映射到实测木框内沿，覆盖后沿土堆；不沿用作物的旧土面坐标。
      const core = [[0, 0], [512, 0], [512, 512], [0, 512]];
      const covered = coverQuad(p);
      const lockAt = covered.reduce((point, [x, y]) => [point[0] + x / 4, point[1] + y / 4], [0, 0]);
      const clip = covered.map(([x, y]) => `${x}px ${y}px`).join(",");
      layers.push(`<span class="plot-cover" style="width:${sw}px;height:${sh}px;clip-path:polygon(${clip})"><img class="plot-overlay plot-canvas" src="${FarmArt.BASE}plot-canvas-r53.webp" alt="" draggable="false" style="transform:${quadMatrix(core, covered)}"></span>`, `<span class="plot-lock" style="left:${lockAt[0]}px;top:${lockAt[1]}px">Lv.${unlockLevel(i)}</span>`);
    }
    // Every open bed uses the same detailed soil plane. Otherwise empty beds
    // and later growth stages reveal the enlarged, low-detail background soil.
    if (st !== "locked") layers.push(overlay(st === "dry" || st === "empty" ? "dry" : "wet-soil"));
    if (st !== "locked") layers.push(`<svg class="soil-hl" width="${sw}" height="${sh}" viewBox="0 0 ${sw} ${sh}"><polygon points="${opening.map((q) => q.join(",")).join(" ")}"/></svg>`);
    if (plot.crop && st !== "locked") {
      const growth = M.growthStage(state, i),pose = FarmArt.cropPlacement(plot.crop, growth, p);
      layers.push(`<img class="plot-crop" src="${FarmArt.cropSrc(plot.crop, FarmArt.spriteStage(growth))}" alt="" draggable="false" style="left:${pose.x}px;top:${pose.y}px;width:${pose.size}px;height:${pose.size}px">`);
    }
    const edge = plotEdgeContent(i, st);
    if (edge) layers.push(`<span class="plot-edge-status${st === "growing" ? " has-timer" : ""}" style="${plotEdgePose(p)}" aria-hidden="true">${edge}</span>`);
    return `<span class="plot-art" style="left:${-p.hitRect[0]}px;top:${-p.hitRect[1]}px">${layers.join("")}</span>`;
  }
  function plotLabel(i) {
    const st = M.plotState(state, i),
      c = C(state.plots[i].crop);
    const n = `第 ${i + 1} 块地`;
    const bonus = state.plots[i].pollinationPending ? "，已授粉，下次收获多 1 份" : "";
    if (st === "locked") return `${n}，庄园 Lv.${unlockLevel(i)} 开垦`;
    if (st === "empty") return `${n}，空地，点击播种`;
    if (st === "dry") return `${n}，${c.name}待浇水`;
    if (st === "ripe") return `${n}，${c.name}${c.type === "flower" ? "盛开，点击" + (c.sell === null ? "赏花" : "剪花") : "成熟，点击收获"}${bonus}`;
    if (st === "bloom") return `${n}，${c.name}盛开中`;
    const care = waterablePlot(i) ? "，本轮可补水，点击查看" : "";
    return `${n}，${c.name}，${clockTime(M.remaining(state, i))} 后成熟${care}${bonus}`;
  }
  function layerHTML() {
    const d = cal();
    const [x, y, w, h] = d.stall.rect;
    const sign = d.areaSign ? `<button class="area-road-sign" data-action="area-${d.area === "garden" ? "bay" : "garden"}" style="left:${d.areaSign[0]}px;top:${d.areaSign[1]}px;width:${d.areaSign[2]}px;height:${d.areaSign[3]}px;--sign-angle:${d.areaSignAngle || 0}deg;--sign-font:${d.areaSignFont || 40}px">${d.nativePieces ? `<i class="road-sign-art" aria-hidden="true"><img src="knowledge-garden-v19/${d.asset}" alt="" draggable="false" style="left:${-23 / 174 * 100}%;top:${-478 / 84 * 100}%;width:${919 / 174 * 100}%;height:${1712 / 84 * 100}%"></i>` : ""}<span>${d.area === "garden" ? "去海湾 →" : "← 回菜园"}</span></button>` : "";
    return `<div class="farm-layer" id="farmLayer" data-profile="${FarmStage.profile()}">${sign}${d.area !== "bay" ? `<button class="seed-stall" data-action="stall" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px" aria-label="商店：买种子、鱼饵和淡水鱼苗袋"><span class="stall-sign">商店</span></button>` : ""}${d.area !== "garden" ? `<button class="bait-chest ${baitChestUnseen() ? "unseen" : ""}" data-action="bait" style="left:${d.pier.baitChest[0]}px;top:${d.pier.baitChest[1]}px;width:${d.pier.baitChest[2]}px;height:${d.pier.baitChest[3]}px;--bait-hit:${FarmStage.hitClip(d.pier.baitHit)}" aria-label="打开鱼饵箱，选择鱼饵">${d.pier.baitBaked ? "" : `<img class="bait-chest-art" src="${FarmArt.BASE}${d.pier.baitAsset || "bait-chest-r19.webp"}" alt="" draggable="false">`}<span class="bait-chest-hit" aria-hidden="true"></span></button>` : ""}${Object.entries(d.signs).map(([name, p]) => `<div class="scene-sign ${name}-sign" style="left:${p[0]}px;top:${p[1]}px"><span>${name === "pier" ? "钓鱼区" : "养鱼舱"}</span></div>`).join("")}${(d.area === "bay" ? [] : d.plots).
    map((p, i) => `<button class="farm-plot" data-action="plot" data-plot="${i}" style="left:${p.hitRect[0]}px;top:${p.hitRect[1]}px;width:${p.hitRect[2]}px;height:${p.hitRect[3]}px" data-key=""></button>`).
    join("")}<button class="poop-spot" id="poopSpot" data-action="poop" style="left:${d.poop[0]}px;top:${d.poop[1]}px" hidden aria-label="拾取兔子肥料，得到 1 份兔子肥" title="兔子肥料 · 点击拾取">${poopArt()}</button><button class="bird-seed-spot scene-gift" id="birdSeedSpot" data-action="bird-seed" hidden aria-label="领取麻雀带回的小萝卜种子 1 颗" data-gift-tip="领取麻雀的种子"><span class="bird-seed-packet" aria-hidden="true"><img src="knowledge-garden-v19/farm/seed-ground-r69.webp" alt="" draggable="false"></span></button></div>`;
  }
  function purifierArt() {const level = M.purifierStatus(state).level;return (level < 2 ? FarmFacilities.nativeSceneArt("purifier", !level) : "") || FarmFacilities.purifierArt(level);}
  function purifierHTML() {
    // The mobile garden has no purifier hit area; its art belongs to the bay.
    if(cal().area==="garden")return "";
    return `<button id="purifierSpot" class="scene-purifier${cal().nativePieces?.purifier ? " native-purifier" : ""}" data-action="purifier-collect" type="button" hidden><img class="purifier-plinth" src="knowledge-garden-v19/farm/purifier-plinth-r53.webp" alt="" draggable="false"><span class="purifier-art" aria-hidden="true">${purifierArt()}<span class="purifier-water"><i></i><i></i><i></i><i></i><b></b></span></span><span class="purifier-state"></span></button>`;
  }
  function syncPurifier() {
    const fixture = $("#purifierSpot");if (!fixture) return;
    const p = M.purifierStatus(state),wasHidden = fixture.hidden;
    fixture.classList.toggle("native-purifier", !!cal().nativePieces?.purifier && p.level < 2);
    fixture.hidden = FarmStage.cal().area === "garden" || !state.adopted || !!state.guide;
    fixture.classList.toggle("hide-caption", state.casting || !!state.guide);
    if (fixture.dataset.artLevel !== String(p.level)) {
      fixture.dataset.artLevel = String(p.level);
      const art = fixture.querySelector(".purifier-art");
      art.innerHTML = FarmArt.html(purifierArt() + `<span class="purifier-water"><i></i><i></i><i></i><i></i><b></b></span>`);
    }
    if (p.owned) {
      const full = state.water >= R.waterCap;
      fixture.dataset.state = p.remaining ? "working" : p.ready ? full ? "full" : "ready" : "spent";
      fixture.dataset.level = p.level;
      fixture.querySelector(".purifier-state").textContent = p.remaining ? plotTime(p.remaining) : p.ready ? `${p.ready} 滴待领` : "今日已领";
      fixture.setAttribute("aria-label", `海水过滤器，${p.remaining ? `第一批清水还需 ${plotTime(p.remaining)}` : p.ready ? `${p.ready} 滴清水${full ? "待领取，水桶已满" : "可领取"}` : "今日已领完，明天再来"}`);
    } else {
      const required = R.purifierLevels[0].gardenLevel,unlocked = M.level(state) >= required;
      fixture.dataset.state = "sealed";fixture.dataset.level = "0";
      fixture.querySelector(".purifier-state").textContent = unlocked ? cal().nativePieces?.purifier ? "海水过滤器" : "待建造" : `Lv.${required} 解锁`;
      fixture.setAttribute("aria-label", `封存的海水过滤器，${unlocked ? `待建造，需要 ${R.purifierCost} 积分` : `庄园 Lv.${required} 解锁`}，点击查看建造条件`);
    }
    if (wasHidden !== fixture.hidden && typeof FarmStage !== "undefined") FarmStage.layout();
  }
  async function collectPurifier() {
    const fixture = $("#purifierSpot"),from = fixture?.getBoundingClientRect(),p = M.purifierStatus(state);
    if (!p.owned) {FarmFacilities.open("purifier");return;}
    const result = await M.claimPurifier(state);
    if (!result) {FarmFacilities.open("purifier");return;}
    update();
    fixture?.classList.add("is-collecting");
    const session = state;setTimeout(() => {if (state === session) fixture?.classList.remove("is-collecting");}, 800);
    if (from) GardenFX.flyTo(from, $(".res-pill.water"), toolSprite("water"), { size: 24 });
    toast(`清水 +${result.water}${result.left ? ` · 还有 ${result.left} 滴留待领取` : " · 今天已收好"}`);
    announce(`收取 ${result.water} 滴清水，水桶现有 ${state.water} 滴`);
  }
  // 舞台缩放变化时调用：换端型就重画；手机矮屏把点击区域撑到至少 44 × 44 CSS 像素（不越过相邻地块）
  function relayout() {
    const layer = $("#farmLayer");
    if (!layer) return;
    if (layer.dataset.profile !== FarmStage.profile()) {
      layer.outerHTML = layerHTML();
      sync();
      return;
    }
    const s = FarmStage.scale(),
      min = 44 / s,
      plots = cal().plots;
    const road = $(".garden-scene .area-road-sign"),sign = cal().areaSign;
    if (road && sign) {
      if (cal().nativePieces) {
        const scene = $(".garden-scene");if (road.parentElement !== scene) scene.append(road);
        const [x, y] = FarmStage.toScene(sign[0] + sign[2] / 2, sign[1] + sign[3] / 2);
        road.style.left = x + "px";road.style.top = y + "px";road.style.width = Math.max(44, sign[2] * s) + "px";road.style.height = Math.max(44, sign[3] * s) + "px";
        road.style.translate = "-50% -50%";road.style.fontSize = cal().areaSignFont * s + "px";
        road.style.setProperty("--road-art-w", 174 * s + "px");road.style.setProperty("--road-art-h", 84 * s + "px");
      } else {
        const w = Math.max(sign[2], min),h = Math.max(sign[3], min);
        road.style.left = sign[0] + (sign[2] - w) / 2 + "px";road.style.top = sign[1] + (sign[3] - h) / 2 + "px";
        road.style.width = w + "px";road.style.height = h + "px";
      }
    }
    // 往某个方向最多能撑多少：到相邻地块（横向或纵向有重叠的那块）之间空隙的一半
    const room = (i, axis) => {
      const [x, y, w, h] = plots[i].hitRect;
      let lo = Infinity,
        hi = Infinity;
      plots.forEach((q, j) => {
        if (j === i) return;
        const [qx, qy, qw, qh] = q.hitRect;
        if (axis === "y" && qx < x + w && qx + qw > x) {
          if (qy >= y + h) hi = Math.min(hi, (qy - y - h) / 2);else
          if (qy + qh <= y) lo = Math.min(lo, (y - qy - qh) / 2);
        }
        if (axis === "x" && qy < y + h && qy + qh > y) {
          if (qx >= x + w) hi = Math.min(hi, (qx - x - w) / 2);else
          if (qx + qw <= x) lo = Math.min(lo, (x - qx - qw) / 2);
        }
      });
      return [lo, hi];
    };
    plots.forEach((p, i) => {
      const el = plotEl(i);
      if (!el) return;
      const [x, y, w, h] = p.hitRect;
      // 两边各撑一半，一边受限时另一边补上
      const grow = (size, [lo, hi]) => {
        const need = Math.max(0, min - size);
        let a = Math.min(need / 2, lo);
        const b = Math.min(need - a, hi);
        a = Math.min(need - b, lo);
        return [a, b];
      };
      const [gl, gr] = grow(w, room(i, "x")),
        [gt, gb] = grow(h, room(i, "y"));
      const left = x - gl,
        top = y - gt;
      el.style.cssText = `left:${left}px;top:${top}px;width:${w + gl + gr}px;height:${h + gt + gb}px`;
      const art = el.querySelector(".plot-art");
      if (art) art.style.cssText = `left:${-left}px;top:${-top}px`;
    });
  }
  function sync() {
    const layer = $("#farmLayer");
    if (!layer) return;
    if (layer.dataset.profile !== FarmStage.profile()) return relayout();
    syncPurifier();
    layer.querySelectorAll(".farm-plot").forEach((el) => {
      const i = +el.dataset.plot,
        key = plotKey(i);
      if (el.dataset.key !== key) {
        const st = M.plotState(state, i);
        el.innerHTML = FarmArt.html(plotInner(i, st));
        el.dataset.key = key;
        el.dataset.state = st;
      }
      el.setAttribute("aria-label", plotLabel(i));
    });
    relayout();
    refreshClocks();
    paintTool();
    syncToolMode();
    $("#poopSpot").hidden = cal().area === "bay" || !M.poopReady(state) || !!state.guide;
    if (cal().area !== "bay" && matchMedia("(prefers-reduced-motion: reduce)").matches) void deliverBirdSeed();
    const gift = $("#birdSeedSpot"),[gx, gy] = birdGiftPoint();
    gift.hidden = cal().area === "bay" || !M.birdSeedReady(state) || !!state.guide;
    gift.style.left = gx + "px";gift.style.top = gy + "px";
  }
  function refreshClocks() {
    if (typeof FarmFacilities !== "undefined") FarmFacilities.refreshClocks();
    if ($("#purifierSpot")) syncPurifier();
    document.querySelectorAll("[data-buyback-expiry]").forEach((el) => {
      const left = Math.max(0, Number(el.dataset.buybackExpiry) - state.now);
      el.textContent = left ? `剩余 ${clockTime(left)}` : "已过期";
      const button = el.closest(".buyback-row")?.querySelector("button");
      if (button && !left) button.disabled = true;
    });
    document.querySelectorAll("[data-plot-clock]").forEach((el) => {
      const r = M.remaining(state, +el.dataset.plotClock);
      if (r !== null) {
        const text = plotTime(r);
        if (el.textContent !== text) el.textContent = text;
      }
    });
    document.querySelectorAll("[data-card-clock]").forEach((el) => {
      const i = +el.dataset.cardClock,
        st = M.plotState(state, i);
      const overview = el.closest(".plot-overview");
      const time = el.querySelector("[data-card-time]");
      const text = plotStatusText(i, st);
      if (time.textContent !== text) time.textContent = text;
      el.querySelector("[data-card-time-unit]").hidden = st !== "growing";
      const stage = overview.querySelector("[data-card-stage]");
      const label = plotStageText(i, st);
      if (stage.textContent !== label) stage.textContent = label;
      stage.hidden = !label;
    });
    // 同一轮只更新刻度和阶段文字，保留正在过渡的轨道。
    document.querySelectorAll("[data-growth-steps]").forEach((el) => {
      const i = +el.dataset.growthSteps,
        m = growthModel(i);
      if (!m) return el.remove();
      if (el.dataset.cycle !== m.cycle || el.dataset.stage !== String(m.cur)) {
        const art = el.closest(".plot-card")?.querySelector(".plot-card-art");
        if (art) art.innerHTML = FarmArt.cropPreview(state.plots[i].crop, M.growthStage(state, i));
        el.dataset.stage = m.cur;
      }
      if (el.dataset.cycle !== m.cycle) {
        el.outerHTML = growthStepsHTML(i, m);
        return;
      }
      el.style.setProperty("--pos", m.pos.toFixed(4));
      m.steps.forEach((step, index) => {
        const marker = el.children[index];
        if (marker.className !== step.cls) {
          marker.className = step.cls;
          if (step.cls === "now") marker.setAttribute("aria-current", "step");
          else marker.removeAttribute("aria-current");
        }
        const caption = marker.querySelector("small");
        if (caption.textContent !== step.text) caption.textContent = step.text;
      });
    });
    document.querySelectorAll("[data-plot-progress]").forEach((el) => {
      el.style.width = (M.progress(state, +el.dataset.plotProgress) * 100).toFixed(1) + "%";
    });
    const fertilizer = $("#modal:not([hidden]) [data-plot-fertilizer]");
    if (fertilizer) syncPlotFertilizer(fertilizer);
    const waterCare = $("#modal:not([hidden]) .plot-water-care");
    if (waterCare) syncRegrowthWater(waterCare);
  }
  // 时钟每秒调用：地块状态或阶段变了就整体刷新
  const stateKey = () => [...state.plots.keys()].map(plotKey).join(",") + "|" + M.poopReady(state) + "|" + M.birdSeedReady(state) + "|" + FarmFacilities.stateKey();

  // ---------- 地块交互 ----------
  async function onPlot(i) {
    if (isWatering(i) || isFertilizing(i)) return;
    const st = M.plotState(state, i);
    if (!state.guide && activeTool) {
      if (activeTool.kind === "seed") {
        if (st !== "empty") return toast(st === "locked" ? "这块地还没开放" : "已有作物，种子没有消耗");
        const key = activeTool.seed;
        if (!(await plantAt(i, key))) return;
        if (!state.seeds[key] || !plotsIn("empty").length) cancelTool();
        return;
      }
      if (activeTool.kind === "fert") return await fertilizePlot(i, activeTool.fert);
      if (activeTool.kind === "shovel") return canShovel(i) ? removeConfirm(i) : toast("这块地没有可铲除的作物");
    }
    // 引导只教播种与浇水，随后自由游玩。
    if (state.guide === "plant" && i === 0 && st === "empty") return bagDialog("seeds", i);
    if (state.guide === "water" && i === 0) return await waterPlots([0]);
    if (state.guide) return;
    if (st === "locked") return toast(`庄园 Lv.${unlockLevel(i)} 时开垦这块地`);
    if (st === "empty") return bagDialog("seeds", i);
    if (st === "dry") return await waterPlots([i]);
    if (st === "ripe") return await harvestPlots([i]);
    plotCard(i);
  }
  async function plantAt(i, key) {
    if (state.guide && (state.guide !== "plant" || i !== 0 || key !== "radish")) return false;
    if (!(await M.plant(state, i, key))) return false;
    closeDialog(false);
    update();
    GardenFX.burst(plotEl(i), { count: 10, kind: "soil", spread: 50 });
    announce(`在第 ${i + 1} 块地种下了${C(key).name}`);
    if (state.guide === "plant") {
      state.guide = "water";
      update();
    } else if (state.water >= R.plantWater) GardenFX.floatText(plotEl(i), "已播种", "green");else
    toast(`种下${C(key).name}；水滴不够，完成每日任务后再来浇水`);
    return true;
  }
  async function waterPlots(list) {
    const session = state;
    const dry = [...new Set(list)].filter((i) => !isWatering(i) && M.plotState(session, i) === "dry");
    if (!dry.length) return;
    if (session.water < R.plantWater) return waterShortDialog();
    const cursor = $("#toolCursor");
    const preview = dry.length === 1 && toolPlot === dry[0] && cursor?.classList.contains("on") ?
    cursor.querySelector(".tool-art")?.getBoundingClientRect() : null;
    const origin = preview?.width > 0 && preview.height > 0 ? preview : null;
    const finishingGuide = session.guide === "water";
    const done = await M.water(session, dry);
    const pending = watering.get(session) || new Set();
    watering.set(session, pending);
    done.forEach((i) => pending.add(i));
    closeDialog(false);
    update();
    paintTool();
    try {
      await Promise.all(done.map((i, k) => wait(k * 100).then(async () => {
        if (state !== session) return;
        // 批量浇水错峰播放；场景切换后的缺失目标由动效层忽略。
        await GardenFX.pour(plotEl(i), toolSprite("water"), { origin: k === 0 ? origin : null });
        pending.delete(i);
        if (state === session) {
          GardenFX.floatText(plotEl(i), `−${R.plantWater} 滴`, "blue");
          paintTool();
        }
      })));
      if (state !== session) return;
      update();
      announce(`浇了 ${done.length} 块地，剩余 ${session.water} 滴水`);
      if (done.length < dry.length) toast(`水滴不够，还有 ${dry.length - done.length} 块地等着浇水`);
      if (finishingGuide) toast(`种好啦，${cycleText(C("radish").first)}后收获。现在可以自由逛逛`);
    } finally {
      done.forEach((i) => pending.delete(i));
      if (state === session) {syncToolMode();paintTool();}
    }
  }
  async function harvestPlots(list) {
    const lvBefore = M.level(state),
      openBefore = open();
    const knewRegrowth = Object.keys(state.cropDex).some(key => C(key)?.type === "multi");
    const res = await M.harvest(state, list);
    if (!res.length) return;
    closeDialog(false);
    const rects = res.map((r) => plotEl(r.i)?.getBoundingClientRect());
    const visuals = res.map((r) => {const image = plotEl(r.i)?.querySelector(".plot-crop");return image?.src ? { rect: image.getBoundingClientRect(), src: image.src } : null;});
    update();
    // update 重画底栏；旧背包已经脱离文档，坐标会变成 (0,0)。
    const bag = $('[data-dock="bag"]');
    res.forEach((r, k) => {
      const el = plotEl(r.i);
      if (visuals[k]) GardenFX.harvestPlot(visuals[k].rect, visuals[k].src);
      el?.classList.add("harvest-settling");
      if (el) {el.inert = true;setTimeout(() => {el.inert = false;el.classList.remove("harvest-settling");}, 650);}
      GardenFX.burst(el, { count: 10, kind: "leaf", spread: 60 });
      GardenFX.floatText(el, `+${r.xp} 经验`, "harvest-xp");
      if (r.item && rects[k]) GardenFX.flyTo({ getBoundingClientRect: () => rects[k] }, bag, FarmArt.icon(r.key), { size: 40, delay: k * 90 });
    });
    const firsts = res.filter((r) => r.first).map((r) => C(r.key).name);
    const pollinationBonus = res.reduce((total, item) => total + item.bonus, 0);
    const waterable = res.filter(({ i }) => waterablePlot(i)).length;
    const messages = [];
    if (res.some((r) => r.fertilizer)) messages.push(`剪下月光兰，花束已收好 · ${M.FERT.legend.name} +${res.filter((r) => r.fertilizer).length}`);else
    if (pollinationBonus) messages.push(`授粉加成已收好 · 收获物多 ${pollinationBonus} 份`);else
    if (firsts.length) messages.push(`新图鉴 +${firsts.length} · ${firsts.join("、")}`);
    if (!knewRegrowth && waterable) messages.push("下一轮可补水，点作物查看");
    if (messages.length) toast(messages.join(" · "));
    announce(`收获了 ${res.length} 块地${waterable ? `，${waterable} 块地可补水提前成熟` : ""}`);
    const lv = M.level(state);
    if (lv > lvBefore) setTimeout(() => levelUp(lvBefore, lv, openBefore), 700);
  }
  function levelUp(from, to, openBefore) {
    const unlockedCrops = [],unlockedFacilities = [],
      plots = open() - openBefore;
    for (let lv = from + 1; lv <= to; lv++) {
      const unlocks = M.unlocksAt(lv);
      unlockedCrops.push(...unlocks.crops.map((k) => C(k).name));
      unlockedFacilities.push(...unlocks.facilities);
    }
    const milestone = Object.keys(M.LEVEL_REWARDS).some((lv) => +lv > from && +lv <= to);
    const sub = [milestone ? "有成长奖励可领取" : "", plots ? `开垦了 ${plots} 块新地` : "", unlockedCrops.length ? `商店上新：${unlockedCrops.join("、")}` : "", unlockedFacilities.length ? `设施解锁：${unlockedFacilities.join("、")}` : ""].filter(Boolean).join(" · ");
    GardenFX.stageUp($(".garden-scene"), `庄园 Lv.${to}`, sub, "庄园升级了");
    for (let i = openBefore; i < open(); i++) {
      const el = plotEl(i);
      el?.classList.add("just-opened");
      GardenFX.burst(el, { count: 16, kind: "soil", spread: 70 });
      setTimeout(() => el?.classList.remove("just-opened"), 1600);
    }
    state.memories.push({ text: `庄园升到 Lv.${to}${plots ? `，开垦了新地` : ""}`, day: M.day(state) });
  }
  // ---------- 成长进度：这一轮的各个阶段（小图、名字、还要多久），进度条按阶段分段推进 ----------
  const STAGE_TEXT = {
    once: ["播种", "发芽", "幼苗", "长大", "成熟"],
    multi: ["播种", "发芽", "幼苗", "开花", "结果"],
    flower: ["播种", "发芽", "幼苗", "含苞", "盛开"]
  };
  // 还要多久：不足 1 分钟按秒，不足 1 小时按分，不足 1 天按“时 分”，再长按“天 时”
  function untilText(h) {
    const m = Math.ceil(h * 60);
    if (h < 1 / 60) return `${Math.max(1, Math.ceil(h * 3600))} 秒后`;
    if (m < 60) return `${m} 分钟后`;
    if (m < 24 * 60) return `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分` : ""}后`;
    const hh = Math.ceil(h);
    return `${Math.floor(hh / 24)} 天${hh % 24 ? ` ${hh % 24} 小时` : ""}后`;
  }
  function growthModel(i) {
    const p = state.plots[i],
      c = C(p.crop),
      times = M.stageTimes(state, i),
      st = M.plotState(state, i);
    if (!c || !times || !["growing", "ripe", "bloom"].includes(st)) return null;
    // 采收过一轮后，时间轴只显示最后两个阶段。
    const ks = p.done ? [3, 4] : [0, 1, 2, 3, 4],
      t = p.done ? [times[0], times[4]] : times,
      now = state.now,
      last = t.length - 1;
    let cur = 0;
    t.forEach((at, j) => {
      if (now >= at) cur = j;
    });
    const seg = cur < last ? Math.max(0, Math.min(1, (now - t[cur]) / (t[cur + 1] - t[cur]))) : 0;
    const steps = ks.map((k, j) => ({
      k,
      name: STAGE_TEXT[c.type][k],
      cls: j < cur ? "done" : j === cur ? "now" : "next",
      text: j < cur ? "完成" : j === cur ? "现在" : untilText(t[j] - now)
    }));
    const round = p.done && st !== "bloom" ? `第 ${p.done + 1} 轮${c.type === "flower" ? "剪花" : "结果"}` : "";
    return { steps, cur: ks[cur], pos: (cur + seg) / last, cycle: `${p.crop}-${p.done}`, round };
  }
  function growthStepsHTML(i, m = growthModel(i)) {
    if (!m) return "";
    return `<ol class="growth-steps" data-growth-steps="${i}" data-cycle="${m.cycle}" data-stage="${m.cur}" style="--n:${m.steps.length};--pos:${m.pos.toFixed(4)}" aria-label="成长进度${m.round ? "，" + m.round : ""}">${m.steps.
    map((x) => `<li class="${x.cls}"${x.cls === "now" ? ' aria-current="step"' : ""}><span class="gs-art">${FarmArt.cropPreview(state.plots[i].crop, x.k)}</span><b>${x.name}</b><small>${x.text}</small></li>`).
    join("")}</ol>`;
  }
  // 肥料共用麻布袋，标签区分档位；弹框、工具指针与动作使用同一素材。
  const fertIcon = (k) => `<span class="fert-icon fert-${k}" aria-hidden="true">${FarmArt.fertilizer(k)}</span>`;

  // 缺水时按今天的任务给出下一步：先领已完成的水，再去轻笺做没完成的任务；都做完了就告诉用户明天再来。
  // 把「没水」变成回到轻笺做任务的入口。
  function waterSupply() {
    const pending = M.pendingDailyWater(state);
    const claimed = M.dailyWaterClaimed(state);
    const nextTier = R.dailyWaterTiers.findIndex(water => water > claimed);
    const todo = nextTier < 0 ? [] : (GardenLive.quests || []).map((q, i) => ({ name: esc(q.label || q.key), i })).filter(({ i }) => !state.dailyDone[i]);
    return { pending, todo, nextTier, claimed };
  }
  function waterShortLink() {
    const { pending, todo } = waterSupply();
    const text = pending > 0 ? `有 ${pending} 滴水待领 · 去领取` : todo.length ? `还差 ${todo.length} 项任务 · 去补水` : "今天的水滴已领完";
    return pending > 0 || todo.length ? `<button class="text-button seed-water-link" data-action="water-short">${text}</button>` : `<small>${text}，种子会留在地里等你</small>`;
  }
  function showConfirmationDialog(title, intro, body, foot) {
    showDialog(title, intro, body, foot);
    $("#dialog").classList.add("confirmation-dialog");
  }
  function waterShortDialog() {
    const { pending, todo, nextTier, claimed } = waterSupply();
    const care = `<div class="care-preview">${toolSprite("water")}<div><strong>${state.water} <small>/ ${R.waterCap} 滴</small></strong><p>播种后浇一次水，每块地 ${R.plantWater} 滴</p></div></div>`;
    const keep = '<div class="info-box">没浇水的种子会一直留在地里等你，不会损失。</div>';
    if (pending > 0) return showConfirmationDialog(`有 ${pending} 滴水还没领`, "完成每日任务换来的水还在任务里，领取后自动浇灌待浇水的地。", care + keep,
    `<button class="button" data-action="daily">每日任务</button><button class="button primary" data-action="claim-water-pour">领取 ${pending} 滴</button>`);
    if (todo.length) {
      // 旧规则已领的水可能超过下一档，按实际还能领取的档位提示。
      const rows = todo.map(({ name, i }) => `<article class="manor-quest todo"><div class="quest-art">${toolSprite("daily")}</div><div><h3>${name}</h3><small>在轻笺完成</small></div><button class="tile-btn quest-go" data-action="complete-daily" data-index="${i}">去完成</button></article>`).join("");
      const remaining = nextTier + 1 - state.dailyDone.filter(Boolean).length;
      return showConfirmationDialog(`还差 ${todo.length} 项每日任务`, `再完成 ${remaining} 项今天可领到 ${R.dailyWaterTiers[nextTier] - claimed} 滴${remaining < todo.length ? `，全部完成共可再领 ${R.dailyWater - claimed} 滴` : ""}。`, `<div class="manor-quests">${rows}</div>${keep}`,
      `<button class="button" data-action="close">稍后</button><button class="button primary" data-action="complete-daily" data-index="${todo[0].i}">去完成：${todo[0].name}</button>`);
    }
    const purifier = !state.purifier && M.level(state) >= R.purifierLevels[0].gardenLevel ? `<div class="info-box">在商店建造海水过滤器，每天还能多收 ${R.purifierWater} 滴水。</div>` : "";
    showConfirmationDialog("今天的水滴都领过了", `明天完成每日任务还能再领 ${R.dailyWater} 滴。`, care + keep + purifier,
    '<button class="button primary" data-action="close">知道了</button>');
  }
  const fertilizerTime = (hours) => hours < 1 / 60 ? plotTime(hours) : shortDuration(hours);

  function plotFertilizerHTML(i) {
    const { crop, done, accel } = state.plots[i], c = C(crop);
    const cap = (done ? c.every : c.first) * R.accelShare;
    const kinds = Object.entries(M.FERT);
    const selected = kinds.find(([key]) => state.fertilizers[key] > 0)?.[0] || "";
    const options = kinds.map(([key, fertilizer]) => `
      <button class="fert-chip" data-action="plot-fert-kind" data-fert="${key}" aria-pressed="${key === selected}">
        ${fertIcon(key)}<b>−${fertilizer.hours < 1 ? `${Math.round(fertilizer.hours * 60)} 分` : shortDuration(fertilizer.hours)}</b><span>${fertilizer.name}</span><small data-fert-stock></small>
      </button>`).join("");
    return `<section data-plot-fertilizer="${i}" data-kind="${selected}" data-quantity="1" aria-labelledby="plot-fertilizer-title">
      <div class="plot-section-head"><h3 id="plot-fertilizer-title">施肥加速</h3><span data-fert-hint></span></div>
      <div class="fert-row" role="group" aria-label="选择肥料">${options}</div>
      <div class="plot-fert-controls">
        <div class="plot-acceleration">
          <strong>施肥额度 <b data-card-accel>${accel ? fertilizerTime(accel) : "0"}</b> / ${shortDuration(cap)}</strong>
          <div class="plot-quota-meter" role="progressbar" aria-label="本轮已占用的施肥加速额度（小时）"
            aria-valuemin="0" aria-valuemax="${cap}" aria-valuenow="${accel}" style="--used:${accel / cap}"><i></i></div>
        </div>
        <div class="plot-fert-actions">
          <div class="quantity-picker" role="group" aria-label="施肥份数">
            <button data-action="plot-fert-count" data-step="-1" aria-label="减少施肥份数">−</button>
            <b data-fert-quantity aria-live="polite">1 份</b>
            <button data-action="plot-fert-count" data-step="1" aria-label="增加施肥份数">+</button>
            <button data-action="plot-fert-count" data-step="max" aria-label="选择最多可用份数">最多</button>
          </div>
          <button class="tile-btn primary" data-action="plot-fert-apply">施肥</button>
        </div>
      </div>
    </section>`;
  }
  function syncPlotFertilizer(panel) {
    const i = +panel.dataset.plotFertilizer, kind = panel.dataset.kind;
    const { max, used, gain } = M.quoteFertilizer(state, i, kind, +panel.dataset.quantity);
    const busy = isFertilizing(i);
    const st = M.plotState(state, i);
    const room = M.fertilizerRoom(state, i);
    const count = used || 1;
    panel.dataset.quantity = String(count);
    panel.setAttribute("aria-busy", String(!!busy));
    const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };
    let hasStock = false;
    for (const button of panel.querySelectorAll("[data-fert]")) {
      const key = button.dataset.fert, stock = state.fertilizers[key] || 0;
      hasStock ||= stock > 0;
      button.disabled = !room || !stock;
      button.setAttribute("aria-pressed", String(key === kind && stock > 0 && room > 0));
      setText(button.querySelector("[data-fert-stock]"), `库存 ${stock}`);
    }
    const hint = st !== "growing" ? "已成熟，回庄园收获" : !room ? "本轮施肥已达上限"
      : gain ? `预计缩短 ${fertilizerTime(gain)}` : hasStock ? "请另选一种肥料" : "暂无肥料";
    setText(panel.querySelector("[data-fert-hint]"), hint);
    setText(panel.querySelector("[data-fert-quantity]"), `${used} 份`);
    const accel = state.plots[i].accel;
    setText(panel.querySelector("[data-card-accel]"), accel ? fertilizerTime(accel) : "0");
    const meter = panel.querySelector(".plot-quota-meter");
    if (meter.getAttribute("aria-valuenow") !== String(accel)) {
      meter.setAttribute("aria-valuenow", String(accel));
      meter.style.setProperty("--used", accel / Number(meter.getAttribute("aria-valuemax")));
    }
    panel.querySelector('[data-step="-1"]').disabled = count <= 1;
    panel.querySelector('[data-step="1"]').disabled = count >= max;
    panel.querySelector('[data-step="max"]').disabled = count >= max;
    const apply = panel.querySelector('[data-action="plot-fert-apply"]');
    apply.setAttribute("aria-disabled", String(!!busy || !used));
    setText(apply, busy ? "施肥中…" : used ? `施肥 ${count} 份` : "施肥");
  }

  function plotStatusText(i, status) {
    if (status === "growing") return clockTime(M.remaining(state, i));
    return { dry: "待浇水", ripe: "已成熟", bloom: "盛开中" }[status] || "";
  }

  function plotStageText(i, status) {
    if (status !== "growing") return "";
    const stage = M.growthStage(state, i);
    const crop = C(state.plots[i].crop);
    return stage === 0 ? "已播种" : STAGE_TEXT[crop.type][stage];
  }

  function regrowthWaterStatus(i, eligible) {
    if (eligible) {
      const missing = R.regrowthWater - state.water;
      return missing > 0 ? ["水滴不足", `本块补水还差 ${missing} 滴`] : null;
    }
    const plot = state.plots[i], st = M.plotState(state, i);
    const crop = C(plot.crop);
    if (st === "locked") return ["地块未解锁", "解锁并播种后可浇水"];
    if (!crop) return ["地块空闲", "播种后可浇水"];
    if (st === "dry") return ["待浇水", "播种后先浇水，作物才会生长"];
    const hasNextRound = crop.type === "multi" && plot.done + 1 < crop.harvests;
    if (crop.type === "multi" && plot.done > 0 && plot.wateredRound === plot.done) {
      const hint = hasNextRound ? "下次收获后可再补水" : "等待最后一次收获";
      return ["本轮已补水", st === "ripe" ? "作物已成熟，可以收获" : hint];
    }
    if (st === "ripe") return ["本轮已成熟", hasNextRound ? "收获后可给下一轮补水" : "本轮生长结束，无需补水"];
    if (st === "bloom") return ["无需补水", "花束已剪完，可留园观赏"];
    if (crop.type !== "multi") return ["已浇水", crop.type === "flower" ? "观赏花无需补水" : "单收作物无需补水"];
    if (!plot.done) return ["首轮生长中", "首次收获后可补水"];
    return ["即将成熟", "本轮生长即将结束，无需补水"];
  }

  const waterCanIcon = `<img class="plot-water-icon" src="${R2_ART}tool-can.webp" alt="" draggable="false">`;

  function regrowthWaterActions(i, targets, capacity) {
    const cost = R.regrowthWater;
    const count = targets.length;
    const canWaterAll = capacity >= count;
    const scope = count > 1 ? `<button type="button" class="plot-water-scope" data-action="regrowth-scope"
      aria-label="补水范围" aria-expanded="false" aria-controls="plotWaterMenu">范围</button>` : "";
    const menu = count > 1 ? `<div id="plotWaterMenu" class="plot-water-menu" role="group" aria-label="补水范围" hidden>
      <button type="button" data-action="regrowth-water" data-plot="${i}"><b>给这块地补水</b><small>${cost} 滴</small></button>
      <button type="button" data-action="regrowth-batch" data-plot="${i}" data-plots="${targets.join(",")}"
        ${canWaterAll ? "" : 'aria-controls="plotWaterPicker"'}><b>${canWaterAll ? `给全部 ${count} 块补水` : "选择补水地块"}</b>
        <small>${canWaterAll ? `共 ${count * cost} 滴` : `最多 ${capacity} 块`}</small></button>
    </div>` : "";
    return `<div class="plot-water-group">
      <div class="plot-water-actions">
        <button type="button" class="plot-water-main" data-action="regrowth-water" data-plot="${i}" aria-describedby="plotWaterNote">${waterCanIcon}补水</button>${scope}
      </div>${menu}
    </div>
    <p class="plot-water-note" id="plotWaterNote"><strong>本块补水消耗 ${cost} 滴</strong>
      <span>可减少最多 ${Math.round(R.regrowthWaterShare * 100)}% 生长时间</span></p>`;
  }

  function syncRegrowthWater(care) {
    if (care.getAttribute("aria-busy") === "true") return;
    const i = Number(care.dataset.waterPlot);
    const targets = plotsIn("growing").filter(waterablePlot);
    const capacity = regrowthWaterCapacity();
    const status = regrowthWaterStatus(i, targets.includes(i));
    const key = status ? status.join("|") : `${targets.join(",")}|${Math.min(capacity, targets.length)}`;
    if (care.dataset.waterKey !== key) {
      const station = care.querySelector(".plot-water-station");
      const hadFocus = station.contains(document.activeElement);
      station.innerHTML = status
        ? `<div class="plot-water-status" role="status"><strong>${waterCanIcon}${status[0]}</strong><small>${status[1]}</small></div>`
        : regrowthWaterActions(i, targets, capacity);
      care.dataset.waterKey = key;
      if (hadFocus) (station.querySelector("button:not(:disabled)") || $("#dialog")).focus({ preventScroll: true });
    }
    const picker = care.querySelector(".plot-water-picker");
    if (!picker.hidden) {
      if (status || targets.length < 2) closeWaterPicker(care);
      else syncWaterPicker(picker);
    }
  }

  function setWaterMenu(care, open, restoreFocus = false) {
    const menu = care.querySelector(".plot-water-menu");
    if (!menu) return;
    const toggle = care.querySelector(".plot-water-scope");
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) menu.querySelector("button").focus({ preventScroll: true });
    else if (restoreFocus) toggle.focus({ preventScroll: true });
  }

  function closeWaterOverlay(restoreFocus = true) {
    const care = $("#modal:not([hidden]) .plot-water-care");
    if (care?.querySelector(".plot-water-menu:not([hidden])")) {
      setWaterMenu(care, false, restoreFocus);
      return true;
    }
    if (care?.querySelector(".plot-water-picker:not([hidden])")) {
      closeWaterPicker(care);
      return true;
    }
    return false;
  }

  function syncWaterPicker(picker) {
    const options = [...picker.querySelectorAll("input")];
    const available = options.filter(input => {
      const eligible = waterablePlot(Number(input.value));
      input.closest("label").hidden = !eligible;
      if (!eligible) input.checked = false;
      return eligible;
    });
    const selected = available.filter(input => input.checked).map(input => Number(input.value));
    const limit = Math.min(regrowthWaterCapacity(), available.length);
    if (picker.closest(".plot-water-care").getAttribute("aria-busy") !== "true") {
      available.forEach(input => {input.disabled = !input.checked && selected.length >= limit;});
      picker.querySelector('[data-action="regrowth-selected"]').disabled = !selected.length || selected.length > limit;
    }
    const status = picker.querySelector("[data-water-selection]");
    const text = limit ? `最多补 ${limit} 块 · 已选 ${selected.length} 块 · 共 ${selected.length * R.regrowthWater} 滴` : "暂时没有可补水的地块或水滴不足";
    if (status.textContent !== text) status.textContent = text;
    return selected;
  }

  function closeWaterPicker(care) {
    const picker = care.querySelector(".plot-water-picker");
    const trigger = care.querySelector(".plot-water-scope:not(:disabled)") || care.querySelector(".plot-water-main:not(:disabled)");
    picker.hidden = true;
    picker.replaceChildren();
    (trigger || $("#dialog")).focus({ preventScroll: true });
  }

  function openWaterPicker(trigger, targets, origin) {
    const care = trigger.closest(".plot-water-care");
    const picker = care.querySelector(".plot-water-picker");
    setWaterMenu(care, false);
    picker.innerHTML = `<fieldset><legend>选择补水地块</legend>
      ${targets.filter(waterablePlot).map(i => `<label><input type="checkbox" value="${i}"><span>第 ${i + 1} 块地 · ${C(state.plots[i].crop).name}</span></label>`).join("")}
      </fieldset><div class="plot-water-picker-footer">
        <small role="status" data-water-selection></small>
        <button type="button" class="tile-btn" data-action="regrowth-cancel">取消</button>
        <button type="button" class="tile-btn primary" data-action="regrowth-selected" data-plot="${origin}" disabled>补水</button>
      </div>`;
    picker.hidden = false;
    picker.onchange = () => syncWaterPicker(picker);
    syncWaterPicker(picker);
    picker.querySelector('input:not(:disabled), [data-action="regrowth-cancel"]')?.focus();
  }

  async function applyRegrowthWater(targets, origin, button, batch = false) {
    const care = button.closest(".plot-water-care");
    if (care.getAttribute("aria-busy") === "true") return;
    if (!targets.some(waterablePlot) || !regrowthWaterCapacity()) {
      return toast(batch ? "选中的地块暂时无法补水" : "这块地暂时无法补水");
    }
    setWaterMenu(care, false);
    const session = state;
    const controls = [...care.querySelectorAll("button:not(:disabled), input:not(:disabled)")];
    care.setAttribute("aria-busy", "true");
    controls.forEach(control => {control.disabled = true;});
    try {
      const done = await M.waterRegrowth(session, targets);
      if (session !== state) return;
      update();
      if (care.isConnected && !$("#modal").hidden) {
        if (!care.querySelector(".plot-water-picker").hidden) closeWaterPicker(care);
        const st = M.plotState(state, origin);
        const fertilizer = care.parentElement.querySelector("[data-plot-fertilizer]");
        if (fertilizer && st !== "growing") fertilizer.outerHTML = plotCareNoteHTML(st);
      }
      if (!done.length) toast(batch ? "选中的地块暂时无法补水" : "这块地暂时无法补水");
      else if (batch) toast(`已为 ${done.length} 块地补水${done.length < targets.length ? ` · ${targets.length - done.length} 块状态已变化` : ""}`);
      else toast(`已补水 · 生长时间减少 ${fertilizerTime(done[0].gain)}`);
    } finally {
      if (care.isConnected) {
        care.removeAttribute("aria-busy");
        controls.forEach(control => {control.disabled = false;});
        syncRegrowthWater(care);
      }
    }
  }

  // 生长中 / 盛开的地：看剩余时间、施肥、铲除
  function plotCareNoteHTML(st) {
    return `<p class="plot-care-note" role="status">${st === "bloom" ? "花束已剪完，植株会一直盛开供观赏。想换种时可以铲除。" : st === "dry" ? "浇水后开始生长。" : "成熟后随时收获，不会枯萎。"}</p>`;
  }
  function plotCard(i) {
    const p = state.plots[i],
      c = C(p.crop),
      st = M.plotState(state, i);
    if (!c) return;
    const stage = plotStageText(i, st);
    const rounds = c.type === "multi" ? ` · 已收 ${p.done} / ${c.harvests} 次`
      : c.type === "flower" && c.harvests > 1 ? ` · 已剪 ${p.done} / ${c.harvests} 束` : "";
    const pollination = p.pollinated ? `<p class="plot-pollination-note">${FarmFacilities.beeArt()}${p.pollinationPending ? "已授粉 · 下一轮多收 1 份" : "这株已授过粉"}</p>` : "";
    const care = st === "growing" ? plotFertilizerHTML(i) : plotCareNoteHTML(st);
    showDialog(
      `${c.name} · 第 ${i + 1} 块地`, "",
      `<div class="plot-card">
        <div class="plot-water-care" data-water-plot="${i}">
          <div class="plot-overview">
            <div class="plot-card-art">${FarmArt.cropPreview(p.crop, M.growthStage(state, i))}</div>
            <div class="plot-status">
              <small><span class="plot-current-stage" data-card-stage ${stage ? "" : "hidden"}>${stage}</span>${TIER_TEXT[c.tier]} · ${c.typeLabel || TYPE_TEXT[c.type]}${rounds}</small>
              <strong class="plot-countdown" data-card-clock="${i}"><b data-card-time>${plotStatusText(i, st)}</b><small data-card-time-unit ${st === "growing" ? "" : "hidden"}>后成熟</small></strong>
            </div>
            <div class="plot-water-station"></div>
          </div>
          <div class="plot-water-picker" id="plotWaterPicker" hidden></div>
        </div>
        ${growthStepsHTML(i)}${pollination}${care}
      </div>`,
      `<button class="button" data-action="plot-remove" data-plot="${i}">铲除</button><button class="button" data-action="close">回到庄园</button>`
    );
    $("#dialog").classList.add("plot-dialog");
    const waterCare = $("#dialog .plot-water-care");
    syncRegrowthWater(waterCare);
    waterCare.addEventListener("focusout", event => {
      const group = event.target.closest(".plot-water-group");
      if (group && event.relatedTarget && !group.contains(event.relatedTarget)) setWaterMenu(waterCare, false);
    });
    const fertilizer = $("#dialog [data-plot-fertilizer]");
    if (fertilizer) syncPlotFertilizer(fertilizer);
  }
  function canFertilize(i) {
    return M.fertilizerRoom(state, i) > 0;
  }
  const TOOL_NAMES = { hand: "手形", fert: "施肥", shovel: "铲除" };
  const TOOL_ART = { hand: "hand-open", shovel: "tool-trowel" };
  const toolName = () => activeTool?.kind === "seed" ? "播种" : TOOL_NAMES[activeTool?.kind];
  function toolIcon(kind) {
    if (kind === "seed") return `<span class="farm-tool-icon seed-tool-art">${FarmArt.packet(activeTool.seed)}</span>`;
    if (kind === "fert") return `<span class="farm-tool-icon">${FarmArt.fertilizer(activeTool?.fert || "eco")}</span>`;
    const file = TOOL_ART[kind];
    return `<img class="farm-tool-icon" src="${R2_ART}${file}.webp" alt="" draggable="false">`;
  }
  function toolsHTML() {
    return `<div class="farm-tools" id="farmToolShelf" role="group" aria-label="农具">${Object.entries(TOOL_NAMES).filter(([kind]) => kind !== "fert" || document.documentElement.classList.contains("light-note-mobile-rendering")).map(([kind, name]) => `<button class="farm-tool" data-action="tool-select" data-tool="${kind}" aria-pressed="${(activeTool?.kind || "hand") === kind}" aria-label="${name}${kind === "hand" ? "，恢复自动照料" : ""}">${toolIcon(kind)}<span>${name}</span></button>`).join("")}</div>`;
  }
  function fertilizerTarget() {
    return $('[data-dock="bag"]');
  }
  function canShovel(i) {
    return !!state.plots[i]?.crop && M.plotState(state, i) !== "locked";
  }
  function toolEligible(i) {
    if (!activeTool) return false;
    if (activeTool.kind === "seed") return M.plotState(state, i) === "empty";
    if (activeTool.kind === "fert") return canFertilize(i);
    return canShovel(i);
  }
  function cancelTool(restoreFocus = false) {
    const wasActive = !!activeTool || toolShelfOpen;
    activeTool = null;
    toolShelfOpen = false;
    toolPlot = -1;
    syncToolMode();
    paintTool();
    if (restoreFocus && wasActive) (document.documentElement.classList.contains("light-note-mobile-rendering") ? $('[data-dock="tools"]') : $('[data-tool="hand"]'))?.focus({ preventScroll: true });
  }
  function syncToolMode() {
    const bar = $("#farmToolMode"),scene = $(".garden-scene"),dock = $("#gameTools");
    if (!bar || !scene) return;
    if (activeTool?.kind === "fert" && !state.fertilizers[activeTool.fert]) activeTool = null;
    if (activeTool?.kind === "seed" && !state.seeds[activeTool.seed]) activeTool = null;
    bar.hidden = !activeTool;
    scene.classList.toggle("farm-tool-selected", !!activeTool);
    scene.dataset.tool = activeTool?.kind || "hand";
    dock?.classList.toggle("tools-open", toolShelfOpen);
    const toggle = $('[data-dock="tools"]');
    if (toggle) {
      toggle.setAttribute("aria-expanded", String(toolShelfOpen));
      toggle.setAttribute("aria-controls", "farmToolShelf");
      const art = toggle.querySelector(".farm-tool-icon");
      if (art) art.outerHTML = toolIcon(activeTool?.kind || "hand");
      toggle.setAttribute("aria-label", `农具${activeTool ? "，当前" + toolName() : ""}`);
      toggle.classList.toggle("tool-chosen", !!activeTool);
    }
    document.querySelectorAll("[data-tool]").forEach((el) => {
      if (!el.classList.contains("farm-tool")) return;
      el.setAttribute("aria-pressed", String(el.dataset.tool === (activeTool?.kind || "hand")));
      el.disabled = !!state.guide;
    });
    document.querySelectorAll(".farm-plot").forEach((el) => {
      const i = +el.dataset.plot,eligible = toolEligible(i);
      el.dataset.toolEligible = String(eligible);
      el.setAttribute("aria-label", activeTool ?
      `第 ${i + 1} 块地，${eligible ? "点击" + toolName() : "当前不能" + toolName()}` :
      plotLabel(i));
    });
    if (activeTool) {
      const kind = activeTool.kind;
      const title = kind === "seed" ? `${C(activeTool.seed).name} × ${state.seeds[activeTool.seed]}` : kind === "fert" ? `${M.FERT[activeTool.fert].name} × ${state.fertilizers[activeTool.fert]}` : "铲除中";
      const hint = kind === "seed" ? "连续点空地播种" : kind === "fert" ? "点作物施肥" : "点作物，确认后铲除";
      bar.innerHTML = `${toolIcon(kind)}<span><b>${title}</b><small>${hint}</small></span><button data-action="tool-cancel" aria-label="收起农具，Esc">取消</button>`;
    }
    if (typeof positionFeedback === "function") positionFeedback();
  }
  function selectTool(kind) {
    if (state.guide || !TOOL_NAMES[kind]) return;
    if (kind === "hand") return cancelTool(true);
    if (kind === "fert") return fertDialog();
    activeTool = { kind };
    toolShelfOpen = false;
    toolPlot = -1;
    syncToolMode();
    paintTool();
    focusToolTarget();
    announce(`已选择${TOOL_NAMES[kind]}，点击地块使用，按 Escape 取消`);
    toast("已拿起铲子 · 点作物后确认铲除");
  }
  function focusToolTarget() {
    if (!document.documentElement.classList.contains("kbd-nav")) return;
    (plotEl([...Array(open()).keys()].find(toolEligible)) || $("#farmToolMode button"))?.focus({ preventScroll: true });
  }
  function selectFertilizer(kind) {
    if (!M.FERT[kind] || !state.fertilizers[kind]) return;
    cancelTool();
    closeDialog(false);
    if (typeof setManorArea === "function") setManorArea("garden");
    toast("点生长中的作物，在详情里选肥使用");
  }
  function selectSeed(key) {
    if (state.guide || !C(key) || !state.seeds[key]) return;
    if (!plotsIn("empty").length) return toast("暂时没有空地，种子先留在背包");
    closeDialog(false);
    if (typeof setManorArea === "function") setManorArea("garden");
    activeTool = { kind: "seed", seed: key };
    toolShelfOpen = false;
    toolPlot = -1;
    syncToolMode();
    paintTool();
    focusToolTarget();
    announce(`已选择${C(key).name}，连续点空地播种，按 Escape 取消`);
  }
  async function fertilizePlot(i, kind, quantity = 1, panel = null) {
    if (isFertilizing(i) || isWatering(i)) return;
    if (panel && !M.quoteFertilizer(state, i, kind, quantity).used) {
      syncPlotFertilizer(panel);
      return;
    }
    const st = M.plotState(state, i);
    if (!canFertilize(i)) return toast(st === "dry" ? "先浇水，再施肥" : st === "growing" ? "本轮施肥已达上限" : "请选择生长中的作物");
    const session = state;
    const pending = fertilizing.get(session) || new Set();
    fertilizing.set(session, pending);
    pending.add(i);
    try {
      if (panel) syncPlotFertilizer(panel);
      // 旧的单份请求与收据继续使用两参数形态。
      const gain = await M.fertilize(session, i, kind, ...(quantity > 1 ? [quantity] : []));
      if (state !== session) return;
      if (panel) {
        if (panel.isConnected && !$("#modal").hidden) {
          panel.dataset.quantity = "1";
          toast(gain ? `已施肥 · 生长时间减少 ${fertilizerTime(gain)}` : "这次没有消耗肥料，状态已更新");
        }
        update();
        return;
      }
      if (!gain) {cancelTool();return toast("这种肥料已用完");}
      const cursor = $("#toolCursor");
      const preview = toolPlot === i && cursor?.classList.contains("on") ? cursor.querySelector(".tool-art")?.getBoundingClientRect() : null;
      const origin = preview?.width > 0 && preview.height > 0 ? preview : null;
      const plant = session.plots[i];
      update();
      await GardenFX.sprinkle(plotEl(i), FarmArt.fertilizer(kind), { origin });
      if (state !== session || state.plots[i] !== plant) return;
      update();
      GardenFX.floatText(plotEl(i), `−${fertilizerTime(gain)}`, "blue");
      GardenFX.burst(plotEl(i), { count: 6, kind: "spark", spread: 28 });
      announce(`施肥后缩短了 ${fertilizerTime(gain)}`);
    } finally {
      pending.delete(i);
      if (state === session) {
        if (panel?.isConnected && !$("#modal").hidden) syncPlotFertilizer(panel);
        syncToolMode();paintTool();
      }
    }
  }
  function removeConfirm(i) {
    const c = C(state.plots[i]?.crop);
    if (!c || !canShovel(i)) return;
    cancelTool();
    showConfirmationDialog(
      `铲除${c.name}？`,
      c.tier === "rare" ? "这是稀有作物，铲除后种子不会退回，也买不到。" : "铲除后种子不会退回。",
      `<div class="plot-card-art small">${FarmArt.cropCard(state.plots[i].crop, M.growthStage(state, i))}</div>`,
      `<button class="button" data-action="close">再想想</button><button class="button danger" data-action="plot-remove-yes" data-plot="${i}">确认铲除</button>`
    );
  }

  // ---------- 背包与独立商店 ----------
  function seedTile(k, target) {
    const c = C(k),
      n = state.seeds[k] || 0;
    const guide = state.guide === "plant" && target === 0 && k === "radish";
    // 指定地块的选种卡保留首次播种引导与直接种下入口。
    const metric = (label, value) => `<div><small>${label}</small><b>${value}</b></div>`;
    const type = c.type === "once" ? "单收" : c.type === "multi" ? "复收" : "剪花";
    const bait = c.bait ? `<span class="seed-bait-badge" title="收获后可在工坊手作鱼饵"><img src="${R2_ART}icon-bait${k === "rainbowcorn" ? "-rainbow" : ""}.webp" alt="">鱼饵</span>` : "";
    const harvest = c.sell === null ?
    `<div class="market-stock"><span>观赏作物</span><span>库存 <b>${n}</b></span></div><div class="market-estimate">${FarmArt.ui("house")}<span>盛开后长久观赏</span></div>` :
    `<div class="market-stock"><span>收获 <b>${c.sell}</b> 积分 / ${c.fertilizer ? "束" : "份"}</span><span>库存 <b>${n}</b></span></div><div class="market-estimate">${FarmArt.ui("crate")}<span>全收约 <b>${c.harvests * c.sell}</b> 积分</span></div>`;
    const note = c.fertilizer ? `<small class="seed-output-note">每轮另得 1 份${M.FERT[c.fertilizer].name}</small>` : "";
    const action = `<button class="tile-btn primary${guide ? " guide-plant-seed" : ""}" data-action="plant-seed" data-plot="${target}" data-seed="${k}">种下</button>`;
    return `<article class="market-card seed-card ${c.tier}" data-seed-kind="${k}"><header><h3>${c.name}</h3><span class="market-type ${c.type}">${type}</span></header><div class="market-display"><div class="market-art">${FarmArt.packet(k)}${bait}</div><div class="market-stats">${metric(c.sell === null ? "盛开" : "首收", cycleText(c.first))}${metric("可收", `${c.harvests} 轮`)}${c.harvests > 1 ? `<small>每隔 ${cycleText(c.every)} 再收</small>` : ""}</div></div>${harvest}${note}${guide ? '<span class="plant-seed-cue">点击“种下”播种</span>' : ""}<div class="market-actions">${action}</div></article>`;
  }
  const waitingFish = () => state.fish.filter((f) => !M.placed(state, f.id));
  const panelPositions = new Map();
  const bagSelections = new Map();
  let panelSession = null;

  function syncPanelSession() {
    if (panelSession === state) return;
    panelPositions.clear();
    bagSelections.clear();
    shopPlot = null;
    panelSession = state;
  }

  function rememberPanel() {
    const dialog = $("#dialog"), key = dialog?.dataset.panelKey;
    if (!key || $("#modal").hidden || panelSession !== state) return;
    const body = dialog.querySelector(".dialog-body");
    panelPositions.set(key, { body: body.scrollTop, shelf: body.querySelector(".bag-slots")?.scrollTop ?? 0 });
  }

  function panelNavigation(key, selectors, kind) {
    syncPanelSession();
    const dialog = $("#dialog"), body = dialog.querySelector(".dialog-body");
    const nodes = selectors.map((selector) => body.querySelector(selector)).filter(Boolean);
    if (nodes.length) {
      const nav = document.createElement("div");
      nav.className = `panel-navigation ${kind}-navigation`;
      const focused = document.activeElement;
      dialog.insertBefore(nav, body);
      nav.append(...nodes);
      if (focused?.isConnected && nav.contains(focused)) focused.focus({ preventScroll: true });
    }
    dialog.dataset.panelKey = key;
    const position = panelPositions.get(key);
    body.scrollTop = position?.body ?? 0;
    const shelf = body.querySelector(".bag-slots");
    if (shelf) shelf.scrollTop = position?.shelf ?? 0;
  }

  const bagCropKeys = () => Object.keys(M.CROPS).filter((key) => state.crops[key] > 0);

  function bagItemDetail(tab, key) {
    const crop = C(key);
    const isSeed = tab === "seeds";
    const stock = state[tab][key];
    const type = crop.typeLabel || { once: "单收", multi: "复收", flower: "剪花" }[crop.type];
    const metric = (label, value, unit = "") =>
      `<div><dt>${label}</dt><dd>${value}${unit ? ` <span class="bag-metric-unit">${unit}</span>` : ""}</dd></div>`;
    const note = (icon, copy) => `<p>${FarmArt.ui(icon)}<span>${copy}</span></p>`;
    const basicBait = crop.bait === "rainbowBait" ? "彩虹鱼饵" : "普通鱼饵";
    let facts = "";
    let notes = "";
    let actions = "";
    if (isSeed) {
      facts = metric(crop.sell === null ? "盛开" : "首收", crop.first, "小时") +
        metric("可收", crop.harvests, "轮") +
        (crop.sell === null ? metric("用途", "观赏") : metric(crop.fertilizer ? "每束积分" : "每份积分", crop.sell, "积分"));
      if (crop.harvests > 1) notes += note("clock", `每隔 ${cycleText(crop.every)} 再收`);
      notes += crop.sell === null ? note("house", "盛开后长久观赏") :
        note("crate", `完整采收预计 <b>${crop.harvests * crop.sell}</b> 积分`);
      if (crop.bait) notes += note("bait", `收获后可手作${basicBait}`);
      if (crop.fertilizer) notes += note("sprout", `每轮另得 1 份${M.FERT[crop.fertilizer].name}`);
      actions = `<button class="tile-btn primary" data-action="seed-select" data-seed="${key}">去播种</button>`;
    } else {
      facts = crop.sell === null ? metric("用途", "观赏") : metric("商店收购", crop.sell, "积分 / 份");
      const recipe = Object.values(M.BAIT_RECIPES).find((entry) => entry.crop === key);
      if (crop.bait) {
        notes = note("bait", `可用来手作${basicBait}`);
        actions = `<button class="tile-btn bag-secondary" data-action="manual-open" data-origin="bag" data-crop="${key}">去工坊</button>`;
      } else if (recipe) notes = note("bait", `可用来研制${recipe.name}`);
      else if (M.FACILITY_RULES.flowerPollen[key]) notes = note("pollen", "可为花园蜂箱补充花粉");
      actions += '<button class="tile-btn primary" data-action="shop-tab" data-tab="sell-crops">前往商店</button>';
    }

    return `<div class="bag-detail-overview">
        <div class="bag-detail-art bag-art" aria-hidden="true">${FarmArt.inventoryArt(key, isSeed)}</div>
        <div class="bag-detail-copy">
          <div class="bag-detail-name"><h3>${crop.name}</h3>${isSeed ? `<span class="bag-crop-type">${type}</span>` : ""}</div>
          <p class="bag-detail-stock">库存 <b>${stock}</b> ${isSeed ? "颗" : "份"}</p>
        </div>
      </div>
      <dl class="bag-metrics">${facts}</dl>
      ${notes ? `<div class="bag-detail-notes">${notes}</div>` : ""}
      <div class="bag-detail-actions">${actions}</div>`;
  }

  function bagStock(tab, keys) {
    const isSeed = tab === "seeds";
    const title = isSeed ? "种子库存" : "收获库存";
    const selected = keys.includes(bagSelections.get(tab)) ? bagSelections.get(tab) : keys[0];
    bagSelections.set(tab, selected);
    const slots = keys.map((key) => {
      const name = C(key).name, stock = state[tab][key];
      return `<button type="button" class="bag-slot" data-action="bag-item" data-bag-item="${key}" aria-label="${name}，库存 ${stock} ${isSeed ? "颗" : "份"}" aria-pressed="${key === selected}">
        <span class="bag-slot-art bag-art" aria-hidden="true">${FarmArt.inventoryArt(key, isSeed)}</span>
        <span class="bag-slot-name">${name}</span>
        <b class="bag-slot-count" aria-hidden="true">×${stock}</b>
      </button>`;
    }).join("");

    return `<div class="bag-layout">
      <section class="bag-shelf" aria-labelledby="bagShelfTitle">
        <div class="bag-shelf-head"><h3 id="bagShelfTitle">${title}</h3><span>${keys.length} 种</span></div>
        <div class="bag-slots manor-scrollbar">${slots}</div>
      </section>
      <section class="bag-detail" aria-label="所选物品" aria-live="polite">${bagItemDetail(tab, selected)}</section>
    </div>`;
  }

  function selectBagItem(button) {
    if (bagTab !== "seeds" && bagTab !== "crops") return;
    const detail = button.closest(".bag-layout")?.querySelector(".bag-detail");
    const key = button.dataset.bagItem;
    if (!detail || button.getAttribute("aria-pressed") === "true" || !(state[bagTab][key] > 0)) return;
    const previous = button.parentElement.querySelector('.bag-slot[aria-pressed="true"]');
    previous?.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-pressed", "true");
    bagSelections.set(bagTab, key);
    detail.innerHTML = FarmArt.html(bagItemDetail(bagTab, key));
    FarmArt.decorateActions(detail);
    const body = detail.closest(".dialog-body");
    if (body.scrollHeight > body.clientHeight && detail.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom) {
      detail.scrollIntoView({ block: "nearest" });
    }
  }

  function buySeedsButton(target, className) {
    return `<button class="${className}" data-action="shop-tab" data-tab="seeds" data-plot="${target}">去买种子</button>`;
  }

  function bagBody(tab, target, seedKeys) {
    const tabs = [
      ["seeds", "种子", count(state.seeds), FarmArt.packet("radish")],
      ["crops", "收获", count(state.crops), FarmArt.ui("basket")],
      ["fish", "待养", waitingFish().length, '<img src="knowledge-garden-v19/incoming/dock-r3/aquarium.webp" alt="">'],
      ["fert", "肥料", count(state.fertilizers), FarmArt.fertilizer("eco")],
    ];
    let body = target === null ? `<div class="bag-tabs" role="tablist" aria-label="背包分类">${tabs.map(([key, label, total, art]) =>
      `<button type="button" role="tab" aria-selected="${tab === key}" data-action="bag-tab" data-tab="${key}" class="${tab === key ? "active" : ""}"><span class="bag-tab-art">${art}</span><span class="bag-tab-label">${label}</span><span class="bag-tab-count">${total}</span></button>`
    ).join("")}</div>` : "";

    if (tab === "seeds") {
      const previous = target !== null ? M.replantSeed(state, target) : null;
      if (previous) body += `<div class="replant-row"><span class="replant-art">${FarmArt.packet(previous)}</span><div><strong>上次种了${C(previous).name}</strong><small>背包还有 ${state.seeds[previous]} 颗 · 种后照常浇水</small></div><button class="tile-btn" data-action="plant-seed" data-plot="${target}" data-seed="${previous}">再种一颗</button></div>`;
      if (!seedKeys.length) {
        const buy = target === null ? '<button class="tile-btn primary" data-action="shop-tab" data-tab="seeds">去商店</button>'
          : state.guide ? "" : buySeedsButton(target, "tile-btn primary");
        body += `<section class="inventory-empty"><div class="empty-art">${FarmArt.giftPack()}</div><h3>给这片土地挑一颗种子吧</h3><p>背包暂时空了。去商店挑选，或从成长奖励和庄园成就获取种子。</p><div>${buy}<button class="tile-btn" data-action="daily">查看每日任务</button></div></section>`;
      } else if (target === null) body += bagStock(tab, seedKeys);
      else body += `<div class="seed-market-grid">${seedKeys.map((key) => seedTile(key, target)).join("")}</div>`;
      if (target !== null) body += `<div class="seed-care-strip"><span>${toolSprite("water")}<span>每块地 <b>${R.plantWater}</b> 滴 · 现有 <b>${state.water}</b> 滴</span></span>${state.water < R.plantWater ? waterShortLink() : "<small>成熟后随时收获，不会枯萎</small>"}</div>`;
    } else if (tab === "crops") {
      const keys = bagCropKeys();
      body += keys.length ? bagStock(tab, keys) :
        `<section class="inventory-empty"><div class="empty-art">${FarmArt.icon("carrot")}</div><h3>菜篮正等着第一份收获</h3><p>成熟的果实收进背包，可以带去商店出售。</p><button class="tile-btn primary" data-action="close">回田里看看</button></section>`;
    }
    if (tab === "fert") body += fertilizerInventory();
    if (tab === "fish") {
      const fish = waitingFish();
      body += fish.length ? `<div class="bag-fish-grid">${fish.map((f) => `<article class="bag-fish-slot ${qClass(FISH[f.kind].quality) || "common"}"><div class="bag-fish-art">${fishArt(f.kind)}</div><strong>${FISH[f.kind].name}</strong><small>${FISH[f.kind].quality} · ${isCreature(f.kind) ? "观赏水族" : "可入住产肥"}</small><button class="tile-btn primary" data-action="${isCreature(f.kind) ? "assign-show" : "assign"}" data-fish="${f.id}">放入水舱</button></article>`).join("")}</div>` : `<section class="inventory-empty fish-empty"><div class="empty-art">${fishArt("clown")}</div><h3>下一位水中朋友还在路上</h3><p>去海边抛一竿，把新朋友带回来。</p><div><button class="tile-btn primary" data-action="fishing">去钓鱼</button><button class="tile-btn" data-action="tank-manage">看看已入住的伙伴</button></div></section>`;
      if (fish.length) body += '<p class="bag-hint">选一位伙伴，放进养鱼舱。</p>';
    }
    return body;
  }

  function bagDialog(tab = bagTab, target = null) {
    syncPanelSession();
    shopPlot = null;
    const overview = target === null;
    bagTab = tab = overview && ["crops", "fish", "fert"].includes(tab) ? tab : "seeds";
    bagTarget = target;
    const seedKeys = tab === "seeds" ? M.seedChoices(state) : [];
    const intro = overview ? "" : state.guide === "plant" ? "点击小萝卜旁的“种下”，播下第一颗种子。" : "选一种种子种下去。";
    const relatedAction = {
      seeds: '<button class="button" data-action="growth-gifts">稀有种子来源</button>',
      fert: '<button class="button" data-action="farm">去养鱼舱收肥</button>',
      fish: '<button class="button" data-action="shop-tab" data-tab="sell-fish">前往商店</button>',
      crops: tab === "crops" && !bagCropKeys().length ? '<button class="button" data-action="shop-tab" data-tab="sell-crops">前往商店</button>' : "",
    };
    const buy = !state.guide && seedKeys.length && !overview ? buySeedsButton(target, "button") : "";
    const foot = (overview ? relatedAction[tab] : buy) + `<button class="button${overview || !seedKeys.length ? "" : " primary"}" data-action="close">回到庄园</button>`;
    showDialog(overview ? "背包" : `第 ${target + 1} 块地 · 选种子`, intro, bagBody(tab, target, seedKeys), foot, true, "inventory-dialog");
    $("#dialog").classList.toggle("bag-overview", overview);
    panelNavigation(`bag:${target ?? "all"}:${tab}`, [".bag-tabs"], "bag");
  }

  function refreshInventory() {
    const dialog = $("#dialog");
    if ($("#modal").hidden || dialog.dataset.family !== "inventory-dialog") return;
    if (bagTarget !== null && M.plotState(state, bagTarget) !== "empty") {
      closeDialog();
      return;
    }
    const focused = dialog.querySelector(".bag-slot:focus")?.dataset.bagItem;
    bagDialog(bagTab, bagTarget);
    if (focused) dialog.querySelector(`[data-bag-item="${focused}"]`)?.focus({ preventScroll: true });
  }

  function shopSeedCards(buy) {
    const level = M.level(state);
    const cards = Object.entries(M.CROPS).filter(([, crop]) => crop.price !== null)
      .sort(([, a], [, b]) => a.unlock - b.unlock || a.first - b.first)
      .map(([key, crop]) => {
        const { name, type, first, every, harvests, unlock, price, sell } = crop;
        const locked = level < unlock;
        const typeLabel = crop.typeLabel || { once: "单收", multi: "复收", flower: "剪花" }[type];
        const actions = locked
          ? `<span class="shop-seed-lock">${FarmArt.ui("lock")}Lv.${unlock} 解锁</span>`
          : [1, 5].map((count) => {
            const cost = price * count;
            return buy("buy-seed", count, cost,
              `data-seed="${key}" aria-label="买 ${count} 颗${name}种子${state.wallet < cost ? "，积分不足" : ""}"`);
          }).join("");
        const [firstValue, firstUnit] = first < 1 ? [Math.round(first * 60), "分钟"]
          : first >= 48 && first % 24 === 0 ? [first / 24, "天"] : [first, "小时"];
        return `<article class="shop-seed-card${locked ? " is-locked" : ""}">
          <header class="shop-seed-display">
            <div class="shop-seed-art bag-art" aria-hidden="true">${FarmArt.inventoryArt(key, true)}</div>
            <div class="shop-seed-summary">
              <div class="shop-seed-title"><h3>${name}</h3><span class="market-type ${type}">${typeLabel}</span></div>
              ${every ? `<small class="shop-seed-interval">每 ${cycleText(every)}${type === "flower" ? "再剪" : "再收"}</small>` : ""}
            </div>
          </header>
          <dl class="shop-seed-facts">
            <div><dt>${sell === null ? "盛开" : "首收"}</dt><dd><b>${firstValue}</b><span>${firstUnit}</span></dd></div>
            <div><dt>可收</dt><dd><b>${harvests}</b><span>轮</span></dd></div>
            <div class="shop-seed-yield"><dt>全收</dt><dd>${sell === null ? "<span>观赏</span>" : `<b>${harvests * sell}</b><span>积分</span>`}</dd></div>
          </dl>
          <div class="shop-seed-stock">
            <span class="shop-seed-price">${FarmArt.ui("coin")}<b>${price}</b> 积分 / 颗</span>
            <span>库存 <b>${state.seeds[key] || 0}</b></span>
          </div>
          <div class="shop-seed-actions">${actions}</div>
        </article>`;
      }).join("");
    return `<section class="shop-seed-grid" aria-label="种子商品">${cards}</section>
      <p class="market-note">完整采收所得按基础产量估算。稀有种子可在成长奖励中获得。</p>`;
  }

  function shopDialog(tab) {
    syncPanelSession();
    if (tab === "seeds" || tab === "aquatic" || tab === "facilities") {shopTab = tab;shopMode = "buy";}
    if (tab === "sell-fish" || tab === "sell-crops") {shopMode = "sell";shopSellTab = tab === "sell-fish" ? "fish" : "crops";}
    const buy = (action, count, price, attrs = "", label = `买 ${count}`) =>
      `<button class="tile-btn${count === 1 ? " primary" : ""}" data-action="${action}" data-count="${count}" ${attrs} ${state.wallet >= price ? "" : "disabled"}>${label}</button>`;
    const buying = shopMode === "buy";
    const activeTab = buying ? shopTab : shopSellTab;
    const focusedTab = $("#dialog .shop-tabs > button:focus")?.dataset.tab;
    const modes = [["buy", "购买", "pouch"], ["sell", "出售", "basket"], ["buyback", "赎回", "receipt"]]
      .map(([key, label, icon]) => `<button type="button" data-action="shop-mode" data-mode="${key}" aria-pressed="${shopMode === key}" class="${shopMode === key ? "active" : ""}">${FarmArt.ui(icon)}${label}</button>`).join("");
    const categories = buying
      ? [["seeds", "种子", "sprout"], ["aquatic", "水族用品", "fish"], ["facilities", "设施", "house"]]
      : [["crops", "收获物"], ["fish", "待养水族"]];
    const categoryBar = shopMode === "buyback" ? "" : `<div class="fish-tabs shop-tabs" aria-label="${buying ? "商品分类" : "出售分类"}">
      ${categories.map(([key, label, icon]) => `<button type="button" data-action="${buying ? "shop-tab" : "shop-sell-tab"}" data-tab="${key}" aria-pressed="${activeTab === key}" class="${activeTab === key ? "active" : ""}">${icon ? FarmArt.ui(icon) : ""}${label}</button>`).join("")}
    </div>`;

    let content;
    if (!buying) content = tradeContent();
    else if (shopTab === "seeds") content = shopSeedCards(buy);
    else if (shopTab === "facilities") content = `<div class="facility-grid">${FarmFacilities.cards()}</div>`;
    else content = `<div class="supply-grid"><article class="supply-card"><header><h3>普通鱼饵</h3><span>已有 ${state.bait} 份</span></header><div class="supply-art"><img src="${R2_ART}icon-bait.webp" alt=""></div><div class="supply-copy"><p>海边垂钓 · 每竿使用 1 份</p><div class="supply-offers"><div><small>单份</small><strong>${R.baitCost} <small>积分</small></strong>${buy("shop-buy-bait", 1, R.baitCost)}</div><div class="bundle-offer"><span class="market-discount">9.5 折</span><small>10 份装</small><strong>${M.baitPrice(10)} <small>积分</small><del>${R.baitCost * 10}</del></strong>${buy("shop-buy-bait", 10, M.baitPrice(10), "", "买 10")}</div></div></div></article><article class="supply-card"><header><h3>淡水鱼苗袋</h3><span>今日可购 ${M.fryLeft(state)} / ${R.fryDaily}</span></header><div class="supply-art">${FarmArt.fryBag()}</div><div class="supply-copy"><p>打开必得 1 位淡水伙伴，也可通过垂钓遇见</p><div class="fry-offer"><small>每袋 1 位 · 收进待养区</small><div class="market-price">${FarmArt.ui("coin")}<strong>${R.fryPrice}</strong><span>积分 / 袋</span></div><div class="market-actions">${M.fryLeft(state) ? buy("buy-fry", 1, R.fryPrice, "", "买 1 袋") : '<span class="market-lock">明天补货</span>'}</div></div></div></article></div>`;

    const plant = buying && lastPurchasedSeed && state.seeds[lastPurchasedSeed]
      ? `<button class="button primary" data-action="seed-select" data-seed="${lastPurchasedSeed}">去播种${C(lastPurchasedSeed).name}</button>` : "";
    const foot = shopPlot === null ? `<button class="button" data-action="close">回到庄园</button>${plant}`
      : `<button class="button" data-action="dialog-back">返回第 ${shopPlot + 1} 块地</button>`;
    showDialog("商店", "",
      `<div class="shop-toolbar"><div class="fish-tabs shop-main-tabs" aria-label="商店交易">${modes}</div></div>
      <div class="shop-category-bar">${categoryBar}</div>${content}`,
      foot, false, "farm-shop-dialog", shopPlot === null ? "" : "seed-picker");
    const dialog = $("#dialog");
    dialog.classList.toggle("shop-facilities", buying && shopTab === "facilities");
    const head = dialog.querySelector(".dialog-head");
    let badge = head.querySelector(".shop-wallet");
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "shop-wallet";
      head.append(badge);
    }
    badge.innerHTML = `${FarmArt.ui("coin")}积分 <b>${state.wallet}</b>`;
    panelNavigation(`shop:${shopMode}:${activeTab}`, [".shop-toolbar", ".shop-category-bar"], "shop");
    if (focusedTab) dialog.querySelector(`.shop-tabs > [data-tab="${focusedTab}"]`)?.focus({ preventScroll: true });
  }
  function groupFishSales({ items }) {
    const groups = new Map();
    for (const { fish, points } of items) {
      if (!groups.has(fish.kind)) groups.set(fish.kind, { fish, price: points, count: 0 });
      groups.get(fish.kind).count++;
    }
    return [...groups.values()];
  }
  function tradeContent() {
    const history = M.buybackEntries(state);
    const row = (r) => `<article class="buyback-row"><div class="buyback-art">${fishArt(r.fish.kind)}</div><div><strong>${FISH[r.fish.kind].name}</strong><small data-buyback-expiry="${r.soldAt + R.buybackHours}">剩余 ${clockTime(Math.max(0, r.soldAt + R.buybackHours - state.now))}</small></div><button class="tile-btn" data-action="shop-buyback" data-sale="${r.id}" data-quote="${M.buybackCost(r)}" ${state.wallet < M.buybackCost(r) ? "disabled" : ""}>赎回 · ${M.buybackCost(r)} 积分</button></article>`;
    if (shopMode === "buyback") return `<p class="trade-note">支持赎回的物品在出售后保留 ${R.buybackHours} 小时，过期离柜。新售出水族赎回加收 ${R.buybackFeePercent}%（向上取整、至少 1 积分），已有记录按原报价 · 最多保留最近 ${R.buybackLimit} 笔。</p><div class="buyback-list">${history.map(row).join("") || `<div class="farm-empty buyback-empty">${FarmArt.ui("receipt")}<strong>暂时没有可赎回的物品</strong><p>支持赎回的物品售出后，会在这里暂存。</p></div>`}</div>`;

    const sellingFish = shopSellTab === "fish";
    const category = sellingFish ? "待养水族" : "收获物";
    const unit = sellingFish ? "位" : "份";
    const quote = sellingFish ? M.quoteWaitingFishSale(state, FISH) : M.quoteAllCropSales(state);
    const items = sellingFish
      ? groupFishSales(quote).map(({ fish, count, price }) => ({
        name: FISH[fish.kind].name, count, price, art: fishArt(fish.kind),
        action: `data-action="sell" data-fish="${fish.id}" data-from="shop"`,
      }))
      : Object.entries(state.crops).filter(([key, count]) => count > 0 && C(key)?.sell != null)
        .map(([key, count]) => ({
          name: C(key).name, count, price: C(key).sell, art: FarmArt.inventoryArt(key, false),
          action: `data-action="shop-sell-crop" data-crop="${key}"`,
        }));
    const quantity = items.reduce((total, item) => total + item.count, 0);
    const rows = items.map(({ name, count, price, art, action }) => `<tr>
      <th scope="row"><span class="shop-sale-name"><span class="shop-sale-art bag-art" aria-hidden="true">${art}</span><strong>${name}</strong></span></th>
      <td><b>${count}</b> ${unit}</td>
      <td class="shop-sale-price"><b>${price}</b> 积分</td>
      <td class="shop-sale-action"><button class="tile-btn" ${action} aria-label="出售${name}${sellingFish ? " 1 位" : ""}">${sellingFish ? "出售 1 位" : "出售"}</button></td>
    </tr>`).join("");
    const empty = sellingFish ? "待养区没有可出售的水族" : "仓库里还没有可出售的收获物";
    return `<div class="shop-sale-layout${sellingFish ? " is-fish" : ""}">
      <section class="shop-sale-list" aria-labelledby="shop-sale-title">
        <header>
          <h3 id="shop-sale-title">${sellingFish ? dockArt("aquarium") : FarmArt.ui("basket")}${sellingFish ? "待养清单" : "收获清单"}</h3>
          <span>${items.length} 种 · ${quantity} ${unit}</span>
        </header>
        ${items.length ? `<table class="shop-sale-table" aria-labelledby="shop-sale-title">
          <colgroup><col><col class="shop-sale-quantity-col"><col class="shop-sale-price-col"><col class="shop-sale-action-col"></colgroup>
          <thead><tr><th scope="col">${category}</th><th scope="col">库存</th><th scope="col">单价</th><th scope="col" aria-label="操作"></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>` : `<div class="shop-sale-empty">${sellingFish ? dockArt("aquarium") : FarmArt.ui("crate")}<strong>${empty}</strong></div>`}
      </section>
      <aside class="shop-sale-summary" aria-labelledby="shop-sale-total">
        <h3 id="shop-sale-total">全部出售预计入账</h3>
        <div class="shop-sale-points">${FarmArt.ui("coin")}<strong>${quote.points ? "+" : ""}${quote.points}</strong> 积分</div>
        <button class="tile-btn primary" data-action="shop-sell-all-${shopSellTab}" aria-label="出售全部${category}" ${quote.sold ? "" : "disabled"}>出售全部</button>
      </aside>
      ${sellingFish ? '<p class="trade-note shop-sale-note">已入住的伙伴需先从养鱼舱收回。</p>' : ""}
    </div>${history.length ? `<section class="recent-buyback"><h3>最近售出</h3>${row(history[0])}</section>` : ""}`;
  }
  function purchase(type, count = 1, seed = null, origin = "shop") {
    count = Number(count);
    const crop = C(seed);
    if (type === "seed" && (!crop || crop.price === null || !Number.isInteger(count) || count < 1 || count > 10 || M.level(state) < crop.unlock) ||
    type === "bait" && (!Number.isInteger(count) || count < 1 || count > R.baitBundleCount) || type === "fry" && (count !== 1 || !M.fryLeft(state)) ||
    type === "purifier" && (count !== 1 || state.purifier || M.level(state) < R.purifierLevels[0].gardenLevel) || !["seed", "bait", "fry", "purifier"].includes(type)) return;
    const name = type === "seed" ? crop.name + "种子" : type === "bait" ? "普通鱼饵" : type === "purifier" ? "海水过滤器" : "淡水鱼苗袋";
    const total = type === "bait" ? M.baitPrice(count) : count * (type === "seed" ? crop.price : type === "purifier" ? R.purifierCost : R.fryPrice);
    const art = type === "seed" ? FarmArt.packet(seed) : type === "purifier" ? purifierArt() : type === "fry" ? FarmArt.fryBag() : `<img src="${R2_ART}icon-bait.webp" alt="">`;
    const fixed = type === "fry" || type === "purifier";
    const seedNote = type === "seed" && crop.sell !== null
      ? `<p class="bag-hint">每${crop.fertilizer ? "束" : "份"}可卖 ${crop.sell} 积分 · 完整采收预计 ${crop.harvests * crop.sell} 积分${crop.bait ? " · 可用于制饵" : ""}</p>`
      : "";
    pendingPurchase = { type, count, seed, origin, session: state };
    showDialog("确认购买", "",
    `<div class="purchase-item"><div class="purchase-art">${art}</div><div><h3>${name}</h3><div class="quantity-picker" aria-label="购买数量"><button data-action="purchase-quantity" data-count="${count - 1}" aria-label="减少购买数量" ${count <= 1 || fixed ? "disabled" : ""}>−</button><b>${count}</b><button data-action="purchase-quantity" data-count="${count + 1}" aria-label="增加购买数量" ${fixed || count >= (type === "seed" ? 10 : R.baitBundleCount) ? "disabled" : ""}>＋</button></div></div></div><div class="purchase-total"><span>合计${type === "bait" && count === R.baitBundleCount ? " · 10 份装 9.5 折" : ""}</span><strong>${total} 积分</strong></div><p class="purchase-balance">当前 ${state.wallet} 积分 · 购买后 ${Math.max(0, state.wallet - total)} 积分</p>${seedNote}${type === "fry" ? '<p class="bag-hint">确认后立即打开，随机获得一种淡水生物。</p>' : type === "purifier" ? `<p class="bag-hint">${document.documentElement.classList.contains("light-note-mobile-rendering") ? "建在海湾左侧石台" : "建在养鱼舱后侧的独立石台"}，每天可收 ${R.purifierWater} 滴水。</p>` : ""}`,
    `<button class="button" data-action="purchase-cancel">再想想</button><button class="button primary" data-action="purchase-confirm" ${state.wallet < total ? "disabled" : ""}>确认购买 · ${total} 积分</button>`,
    false, "", type === "seed" && shopPlot !== null ? "seed-shop" : "");
    $("#dialog").classList.add("purchase-dialog");
  }
  function dismissDialog() {pendingPurchase = null;pendingSale = null;shopPlot = null;}
  const saleLabel = ({ sold, points }, unit = "份") => `卖 ${sold} ${unit} · +${points} 积分`;
  const saleFooter = (quote, unit) =>
    `<button class="button" data-action="sale-cancel">暂不卖</button><button class="button primary" data-action="sale-confirm" ${quote.sold ? "" : "disabled"}><span data-sale-confirm-label>${saleLabel(quote, unit)}</span></button>`;

  function saleDialog(key, origin = "bag") {
    const c = C(key),stock = state.crops[key] || 0;
    if (!c || !stock || c.sell === null) return;
    const count = 1, quote = M.quoteCropSale(state, key);
    pendingSale = { key, count, origin, session: state };
    showDialog(`卖出${c.name}`, "选择数量，剩下的继续留在背包。",
    `<div class="purchase-item">
      <div class="purchase-art">${FarmArt.icon(key)}</div>
      <div class="sale-item-copy">
        <h3>${c.name} · 库存 ${stock}</h3>
        <div class="quantity-picker" role="group" aria-label="卖出数量">
          <button data-action="sale-quantity" data-step="-1" aria-label="减少卖出数量" ${count <= 1 ? "disabled" : ""}>−</button>
          <b data-sale-count>${count}</b>
          <button data-action="sale-quantity" data-step="1" aria-label="增加卖出数量" ${count >= stock ? "disabled" : ""}>＋</button>
          <button data-action="sale-quantity" data-step="all" aria-label="选择全部${c.name}" ${count >= stock ? "disabled" : ""}>全部</button>
        </div>
      </div>
    </div><div class="purchase-total" role="status"><span data-sale-sold>本次卖出 ${quote.sold} 份</span><strong data-sale-points>+${quote.points} 积分</strong></div>
    <p class="purchase-balance" data-sale-left>卖出后保留 ${quote.left} 份</p>
    ${c.bait ? '<p class="bag-hint">每份也可换 1 份鱼饵，想去海钓可以留一些。</p>' : c.tier === "rare" ? '<p class="bag-hint">这是稀有收获，种子无法在商店购买。</p>' : ""}`,
    saleFooter(quote));
    $("#dialog").classList.add("sale-dialog", "purchase-dialog");
  }
  function changeSaleQuantity(step) {
    const sale = pendingSale;
    if (!sale?.key || sale.session !== state) return;
    const stock = state.crops[sale.key] || 0;
    const requested = step === "all" ? stock : sale.count + Number(step);
    if (!Number.isSafeInteger(requested)) return;
    const quantity = Math.max(1, Math.min(stock, requested));
    const quote = M.quoteCropSale(state, sale.key, quantity);
    sale.count = quantity;
    const dialog = $("#dialog");
    dialog.querySelector("[data-sale-count]").textContent = quantity;
    dialog.querySelector("[data-sale-sold]").textContent = `本次卖出 ${quote.sold} 份`;
    dialog.querySelector("[data-sale-points]").textContent = `+${quote.points} 积分`;
    dialog.querySelector("[data-sale-left]").textContent = `卖出后保留 ${quote.left} 份`;
    dialog.querySelector('[data-step="-1"]').disabled = quantity <= 1;
    dialog.querySelector('[data-step="1"]').disabled = quantity >= stock;
    dialog.querySelector('[data-step="all"]').disabled = quantity >= stock;
    const confirm = dialog.querySelector('[data-action="sale-confirm"]');
    confirm.disabled = !quote.sold;
    confirm.querySelector("[data-sale-confirm-label]").textContent = saleLabel(quote);
  }
  function bulkSaleDialog(tab) {
    const fish = tab === "fish";
    const quote = fish ? M.quoteWaitingFishSale(state, FISH) : M.quoteAllCropSales(state);
    if (!quote.sold) return shopDialog(fish ? "sell-fish" : "sell-crops");
    pendingSale = { tab, origin: "shop", session: state };
    const label = fish ? "待养水族" : "收获物";
    const unit = fish ? "位" : "份";
    const groups = fish ? groupFishSales(quote).map(({ fish, count }) => ({ name: FISH[fish.kind].name, count }))
      : quote.items.map(({ key, sold }) => ({ name: C(key).name, count: sold }));
    const rows = groups.map(({ name, count }) => `<li><span>${name}</span><b>${count} ${unit}</b></li>`).join("");
    let note = "";
    if (fish) {
      const redeemable = Math.min(quote.sold, R.buybackLimit);
      const displaced = Math.max(0, M.buybackEntries(state).length + redeemable - R.buybackLimit);
      note = `${redeemable} 位会进入赎回柜，${R.buybackHours} 小时内可赎回。${quote.sold > redeemable ? `其余 ${quote.sold - redeemable} 位无法赎回。` : ""}${displaced ? `本次将移出 ${displaced} 笔旧赎回记录。` : ""}`;
    }
    showDialog(`出售全部${label}`, note,
      `<ul class="bulk-sale-list" aria-label="待出售${label}">${rows}</ul>
      <div class="purchase-total"><span>共 ${groups.length} 种 · ${quote.sold} ${unit}</span><strong>+${quote.points} 积分</strong></div>`,
      saleFooter(quote, unit));
    $("#dialog").classList.add("sale-dialog", "purchase-dialog");
  }
  function returnFromSale(sale) {
    pendingSale = null;
    if (sale.origin === "shop") shopDialog(sale.tab === "fish" ? "sell-fish" : "sell-crops");else bagDialog("crops");
  }
  async function confirmSale(button) {
    const sale = pendingSale;
    if (!sale || sale.session !== state || !$("#dialog").classList.contains("sale-dialog")) return;
    button.disabled = true;
    try {
      const result = sale.tab === "fish" ? await M.sellAllWaitingFish(sale.session, FISH)
        : sale.key ? await M.sellCrop(sale.session, sale.key, sale.count) : await M.sellAllCrops(sale.session);
      if (sale.session !== state) return;
      update();
      if (!$("#modal").hidden) {
        if (pendingSale === sale && button.isConnected) returnFromSale(sale);
        else if (sale.origin === "shop" && $("#dialog").dataset.family === "farm-shop-dialog") shopDialog();
        else if (sale.origin === "bag") refreshInventory();
      }
      const name = sale.tab === "fish" ? "待养水族" : sale.key ? C(sale.key).name : "收获物";
      toast(result?.sold ? `卖出${name} × ${result.sold} · +${result.points} 积分` : "库存已变化，请重新确认出售");
    } finally {
      if (pendingSale === sale && button.isConnected) button.disabled = false;
    }
  }
  function cancelPurchase() {
    const p = pendingPurchase;pendingPurchase = null;
    if (p?.origin === "bait") baitDialog();else shopDialog();
  }
  function back() {
    const backTarget = $("#dialog .dialog-close").dataset.dialogBack;
    if (backTarget === "seed-picker" && shopPlot !== null) {
      if (M.plotState(state, shopPlot) === "empty") bagDialog("seeds", shopPlot);
      else {
        closeDialog();
        toast("这块地已不是空地，种子可以从背包使用");
      }
      return true;
    }
    if (backTarget === "seed-shop") {cancelPurchase();return true;}
    if (pendingSale?.session === state && $("#dialog").classList.contains("sale-dialog")) {
      returnFromSale(pendingSale);
      return true;
    }
    if (pendingPurchase?.session === state && $("#dialog").classList.contains("purchase-dialog")) {cancelPurchase();return true;}
    return false;
  }
  async function confirmPurchase(button) {
    const p = pendingPurchase;pendingPurchase = null;
    if (!p || p.session !== state || !$("#dialog").classList.contains("purchase-dialog")) return;
    button.disabled = true;
    if (p.type === "fry") return await buyFry(button);
    if (p.type === "purifier") {
      const ok = await M.buyPurifier(state);
      if (!ok) {update();shopDialog("facilities");return toast("未建造，余额或设施状态已变化");}
      closeDialog(false);if (typeof setManorArea === "function") setManorArea("bay");update();
      const fixture = $("#purifierSpot");fixture?.classList.add("just-built");
      const session = state;setTimeout(() => {if (state === session) fixture?.classList.remove("just-built");}, 900);
      toast("海水过滤器已建成 · 24 小时后可收第一批清水");
      fixture?.focus({ preventScroll: true });return;
    }
    const ok = p.type === "seed" ? await M.buySeed(state, p.seed, p.count) : await M.buyBait(state, p.count);
    if (p.session !== state) return;
    if (ok && p.type === "seed") lastPurchasedSeed = p.seed;
    update();
    if (button.isConnected && !$("#modal").hidden) {
      if (p.origin === "bait") baitDialog();else shopDialog();
    } else if (!$("#modal").hidden && $("#dialog").dataset.family === "farm-shop-dialog") shopDialog();
    else refreshInventory();
    toast(ok ? `${p.type === "seed" ? C(p.seed).name + "种子" : "鱼饵"} +${p.count} · 已收好` : "未购买，余额或解锁状态已变化");
  }
  async function buyFry(btn) {
    const result = await M.buyFry(state, FISH);
    if (!result) return toast(M.fryLeft(state) ? "积分不够" : "今天的鱼苗袋买完了，明天再来");
    closeDialog(false);
    update();
    await revealCaught(result, $(".seed-stall") || btn, { source: "fry" });
  }

  // 背包保管肥料；施用与铲除都在作物详情里完成。
  function fertilizerInventory() {
    const rows = Object.entries(M.FERT).map(([key, f]) => {
      const stock = state.fertilizers[key] || 0;
      const qualities = [...new Set(Object.values(FISH).filter((fish) => fish.fertilizer === key).map((fish) => fish.quality))];
      const flowers = Object.values(M.CROPS).filter((crop) => crop.fertilizer === key).map((crop) => crop.name);
      const source = key === "rabbit" ? "野兔每日赠送" : flowers.length ? `${qualities.join("、")}鱼类产出 · ${flowers.join("、")}剪花` : `${qualities.join("、")}鱼类在产肥位产出`;
      return `<tr role="row" class="${stock ? "" : "bag-fert-empty"}">
        <th scope="row" role="rowheader" class="bag-fert-item"><span class="bag-fert-art">${FarmArt.fertilizer(key)}</span><strong class="bag-fert-name">${f.name}</strong></th>
        <td role="cell" class="bag-fert-source">${source}</td>
        <td role="cell" class="bag-fert-effect">−${shortDuration(f.hours)}</td>
        <td role="cell" class="bag-fert-stock"><span>库存 </span><b>${stock}</b> 份</td>
        <td role="cell" class="bag-fert-action"><button class="tile-btn ${stock ? "primary" : ""}" data-action="fert-select" data-fert="${key}" aria-label="${stock ? `去选作物使用${f.name}` : `${f.name}暂无库存`}" ${stock ? "" : "disabled"}>${stock ? "去选作物" : "暂无"}</button></td>
      </tr>`;
    }).join("");

    return `<section class="bag-fertilizers">
      <p class="bag-fert-rule">${FarmArt.ui("sprout")}<span>在作物详情中施用 · 每轮最多缩短一半时长</span></p>
      <table class="bag-fert-table" role="table" aria-label="肥料库存">
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">肥料</th><th scope="col" role="columnheader">来源</th>
          <th scope="col" role="columnheader">缩短生长</th><th scope="col" role="columnheader">库存</th>
          <th scope="col" role="columnheader">操作</th>
        </tr></thead>
        <tbody role="rowgroup">${rows}</tbody>
      </table>
    </section>`;
  }
  function fertDialog() {bagDialog("fert");}

  // ---------- 图鉴：作物 ----------
  function cropAtlasCard(k) {
    const got = !!state.cropDex[k];
    return `<button class="atlas-card ${got ? "discovered" : ""} ${C(k).tier}" data-action="crop-detail" data-crop="${k}" data-atlas-entry="crop" aria-label="${got ? C(k).name : "尚未收获的作物"}${M.atlasEntryUnread(state, "crop", k) ? "，新物种未查看" : ""}">${M.atlasEntryUnread(state, "crop", k) ? '<i class="atlas-unread-dot" aria-hidden="true"></i>' : ""}<span class="crop-card-art ${got ? "" : "silhouette"}">${FarmArt.icon(k)}</span></button>`;
  }
  function cropDetail(k) {
    const c = C(k), found = state.cropDex[k];
    const source = c.tier === "rare" ? RARE_SOURCE[k] : `商店有售 · 庄园 Lv.${c.unlock} 解锁`;
    const portrait = `<div class="fish-detail-art crop-detail-art ${found ? "" : "silhouette"}">${FarmArt.cropPreview(k, 4)}</div>`;
    const body = found ? `<div class="atlas-specimen-layout">
      <div class="atlas-specimen-portrait is-crop">
        ${portrait}
        <div class="atlas-specimen-meta"><span>${TIER_TEXT[c.tier]} · ${c.typeLabel || TYPE_TEXT[c.type]}</span><span>第 ${found.first} 天首次收获 · 共 ${found.count} 次</span></div>
      </div>
      <section class="atlas-specimen-details" aria-label="${c.name}资料">
        <dl class="atlas-specimen-facts">
          <div><dt>首次成熟</dt><dd>${cycleText(c.first)}</dd></div>
          <div><dt>收获经验</dt><dd>${c.xp}</dd></div>
          <div><dt>卖出价</dt><dd>${c.sell === null ? "不可出售" : `${c.sell} 积分 / ${c.fertilizer ? "束" : "份"}`}</dd></div>
          <div><dt>种子价</dt><dd>${c.price === null ? "不可购买" : `${c.price} 积分`}</dd></div>
        </dl>
        ${c.fertilizer ? `<div class="atlas-specimen-resident">${FarmArt.fertilizer(c.fertilizer)}<div>
          <strong>每轮另得 1 份${M.FERT[c.fertilizer].name}</strong>
          <small>每 ${cycleText(c.every)} 可剪一轮，共 ${c.harvests} 轮。剪完可留在田里观赏。</small>
          <small>每份缩短 ${shortDuration(M.FERT[c.fertilizer].hours)}</small>
        </div></div>` : c.every ? `<p>首次收获后，每 ${cycleText(c.every)} 再收一轮，共 ${c.harvests} 轮。</p>` : ""}
        <div class="atlas-specimen-source"><h3>获取方式</h3><p>${source}</p></div>
      </section>
    </div>` : portrait;
    showDialog(
      found ? c.name : "尚未收获",
      found ? "" : source,
      body,
      `${state.seeds[k] ? `<button class="button primary" data-action="seed-select" data-seed="${k}">去播种</button>` : c.price !== null ? `<button class="button primary" data-action="shop-tab" data-tab="seeds">去商店</button>` : `<button class="button primary" data-action="level">查看成长奖励</button>`}`, false, "", "atlas"
    );
    $("#dialog").classList.add("atlas-specimen-dialog");
    $("#dialog").classList.toggle("species-preview-dialog", !found);
  }

  // ---------- 兔子便便与奖励演示 ----------
  function birdGiftPoint() {
    const d = cal(),mobile = FarmStage.profile() === "mobile";
    // 手机礼物落在右侧台阶左边的完整石板上，和兔子、肥料分开。
    if (mobile) return d.area ? [565, 1495] : d.birdGift;
    return [d.plots[5].center[0], Math.max(...d.plots.map((p) => p.hitRect[1] + p.hitRect[3])) + 75];
  }
  function birdGiftScenePoint() {const [x, y] = FarmStage.toScene(...birdGiftPoint());return { x, y };}
  async function deliverBirdSeed() {
    if (GardenLive.busy || state.casting || !M.birdCanDeliver(state)) return;
    try {
      if (!(await M.deliverBirdSeed(state))) return;
      sync();
      announce("麻雀带回了一颗小萝卜种子，落在庄园的小路上");
    } catch { /* Automatic delivery retries on a later visit without interrupting the player's action. */ }
  }
  async function pickBirdSeed(btn) {
    if (!(await M.pickBirdSeed(state))) return;
    const from = btn.getBoundingClientRect();
    update();
    GardenFX.flyTo({ getBoundingClientRect: () => from }, $('[data-dock="bag"]'), FarmArt.packet("radish"), { size: 32 });
    toast("麻雀的小礼物 · 小萝卜种子 +1");
  }
  async function pickPoop(btn) {
    if (!(await M.pickPoop(state))) return;
    const from = btn.getBoundingClientRect();
    GardenFX.flyTo({ getBoundingClientRect: () => from }, fertilizerTarget(), `${FarmArt.fertilizer("rabbit")}`, { size: 34 });
    update();
    toast("兔子肥 +1 · 已收好");
  }
  function rewardsHTML() {
    const claimed = id => !!state.rewards[id === "week-all" ? `week-all:${state.weekKey}` : id];
    return `<h3 class="sub-head">稀有种子的获取途径</h3>${REWARDS.map(
      (r) => `<div class="option-row"><div class="option-copy"><h3>${r.title}</h3><p>${r.seed ? `${C(r.seed).name}种子 × 1` : "随机一颗稀有种子"}</p></div><button class="button ${claimed(r.id) ? "soft" : ""}" data-action="reward-demo" data-reward="${r.id}" ${claimed(r.id) || !state.supplyEligibility?.[r.id] ? "disabled" : ""}>${claimed(r.id) ? "已领取 ✓" : state.supplyEligibility?.[r.id] ? "领取" : "未达成"}</button></div>`
    ).join("")}<div class="info-box">这些奖励在轻笺的连签、每周挑战、成就和图鉴里程碑中发放，稀有种子不能用积分购买。</div>`;
  }
  async function claimReward(id) {
    const r = REWARDS.find((x) => x.id === id);
    if (!r) return;
    const reward = await GardenLive.claimSupply(state, id);
    if (!reward) {toast("奖励尚未达成或已经领取");return;}
    const seed = reward.seed;
    closeDialog(false);
    update();
    await GardenFX.revealCatch(null, {
      art: FarmArt.packet(seed),
      name: `${C(seed).name}种子`,
      quality: "稀有种子",
      qualityClass: "legend",
      size: `${r.title} · 不可购买，种下后 ${cycleText(C(seed).first)}${C(seed).type === "flower" ? "盛开" : "成熟"}`,
      discovered: false,
      actions: [{ key: "ok", label: "收进背包", primary: true }]
    });
    GardenFX.bump($('[data-dock="bag"]'));
  }

  // ---------- 事件 ----------
  async function handle(a, b) {
    const i = b.dataset.plot !== undefined ? +b.dataset.plot : null;
    switch (a) {
      case "regrowth-scope": {
        const care = b.closest(".plot-water-care");
        if (!care.querySelector(".plot-water-picker").hidden) closeWaterPicker(care);
        setWaterMenu(care, b.getAttribute("aria-expanded") !== "true");
        return true;
      }
      case "regrowth-water":
        await applyRegrowthWater([i], i, b);
        return true;
      case "regrowth-batch": {
        const targets = b.dataset.plots.split(",").map(Number);
        if (b.hasAttribute("aria-controls") || regrowthWaterCapacity() < targets.filter(waterablePlot).length) {
          openWaterPicker(b, targets, i);
        } else {
          await applyRegrowthWater(targets, i, b, true);
        }
        return true;
      }
      case "regrowth-selected": {
        const targets = syncWaterPicker(b.closest(".plot-water-picker"));
        if (!b.disabled) await applyRegrowthWater(targets, i, b, true);
        return true;
      }
      case "regrowth-cancel":
        closeWaterPicker(b.closest(".plot-water-care"));
        return true;
      case "plot":
        await onPlot(i);
        return true;
      case "plot-card":
        plotCard(i);
        return true;
      case "plant-seed":
        await plantAt(i, b.dataset.seed);
        return true;
      case "bag":
        bagDialog(state.discoveryGuide === "place" ? "fish" : bagTab, null);
        return true;
      case "stall":
        shopPlot = null;
        shopDialog();
        return true;
      case "shop-mode":
        shopMode = ["sell", "buyback"].includes(b.dataset.mode) ? b.dataset.mode : "buy";
        shopDialog();return true;
      case "shop-sell-tab":
        shopSellTab = b.dataset.tab === "crops" ? "crops" : "fish";shopMode = "sell";shopDialog();return true;
      case "shop-sell-crop":
        saleDialog(b.dataset.crop, "shop");return true;
      case "shop-sell-all-crops":
        bulkSaleDialog("crops");
        return true;
      case "shop-sell-all-fish":
        bulkSaleDialog("fish");
        return true;
      case "shop-buyback":{
          const fish = await M.buyback(state, +b.dataset.sale, FISH, +b.dataset.quote);update();shopDialog();
          toast(fish ? `${FISH[fish.kind].name}已回到待养区` : "未赎回，余额或保留时间已变化");return true;
        }
      case "shop-tab":
        if (i !== null) shopPlot = i;
        shopDialog(b.dataset.tab);
        return true;
      case "buy-purifier":
        purchase("purifier", 1);return true;
      case "purifier-collect":
        await collectPurifier();return true;
      case "purifier-focus":
        closeDialog(false);if (typeof setManorArea === "function") setManorArea("bay");$("#purifierSpot")?.focus({ preventScroll: true });return true;
      case "shop-buy-bait":
        purchase("bait", +b.dataset.count);
        return true;
      case "bag-tab":
        bagDialog(b.dataset.tab, bagTarget);
        return true;
      case "bag-item":
        selectBagItem(b);
        return true;
      case "water-short":
        waterShortDialog();
        return true;
      case "claim-water-pour": {
        const reward = await M.claimAllDailyWater(state);
        if (!reward) {waterShortDialog();return true;}
        closeDialog(false);
        update();
        toast(`水滴 +${reward.water} · 已装入水桶`);
        const dry = plotsIn("dry");
        if (dry.length && state.water >= R.plantWater) await waterPlots(dry);
        return true;
      }
      case "pour-dry":
        await waterPlots(plotsIn("dry"));
        return true;
      case "seed-select":
        selectSeed(b.dataset.seed);
        return true;
      case "buy-seed":
        purchase("seed", +b.dataset.count, b.dataset.seed);
        return true;
      case "buy-fry":
        purchase("fry");
        return true;
      case "purchase-quantity":{
          const p = pendingPurchase;
          if (p?.session === state) purchase(p.type, +b.dataset.count, p.seed, p.origin);
          return true;
        }
      case "sale-quantity":
        changeSaleQuantity(b.dataset.step);
        return true;
      case "sale-cancel":
        if (pendingSale?.session === state) returnFromSale(pendingSale);
        return true;
      case "sale-confirm":
        await confirmSale(b);
        return true;
      case "purchase-confirm":
        await confirmPurchase(b);
        return true;
      case "purchase-cancel":
        cancelPurchase();
        return true;
      case "sell-crop":
        shopDialog("sell-crops");
        return true;
      case "plot-fert-kind":
      case "plot-fert-count":
      case "plot-fert-apply": {
        const panel = b.closest("[data-plot-fertilizer]");
        if (!panel || $("#modal").hidden) return true;
        const plot = +panel.dataset.plotFertilizer;
        if (isFertilizing(plot)) return true;
        if (a === "plot-fert-apply") {
          if (b.getAttribute("aria-disabled") !== "true") await fertilizePlot(plot, panel.dataset.kind, +panel.dataset.quantity, panel);
          return true;
        }
        if (a === "plot-fert-kind") {
          panel.dataset.kind = b.dataset.fert;
          panel.dataset.quantity = "1";
        } else {
          panel.dataset.quantity = String(b.dataset.step === "max"
            ? M.quoteFertilizer(state, plot, panel.dataset.kind).max : +panel.dataset.quantity + +b.dataset.step);
        }
        syncPlotFertilizer(panel);
        return true;
      }
      case "fert-select":
        selectFertilizer(b.dataset.fert);
        return true;
      case "tool-select":
        selectTool(b.dataset.tool);
        return true;
      case "tools-toggle":
        toolShelfOpen = !toolShelfOpen;
        syncToolMode();
        if (toolShelfOpen && document.documentElement.classList.contains("kbd-nav")) $('[data-tool="hand"]')?.focus({ preventScroll: true });
        return true;
      case "tool-cancel":
      case "fert-cancel":
        cancelTool(true);
        return true;
      case "plot-remove":
        removeConfirm(i);
        return true;
      case "plot-remove-yes":
        if (await M.remove(state, i)) {
          cancelTool();
          closeDialog(false);
          update();
          GardenFX.burst(plotEl(i), { count: 10, kind: "soil", spread: 50 });
          toast("已铲除，这块地空出来了");
        }
        return true;
      case "fert":
        fertDialog();
        return true;
      case "bird-seed":
        await pickBirdSeed(b);
        return true;
      case "poop":
        await pickPoop(b);
        return true;
      case "reward-demo":
        await claimReward(b.dataset.reward);
        return true;
      case "crop-detail":
        cropDetail(b.dataset.crop);
        if (b.dataset.atlasEntry === "crop") void readAtlasEntry("crop", b.dataset.crop);
        return true;
    }
    return false;
  }
  // ---------- 地块工具指针：播种、浇水、摘取与选定的肥料 ----------
  // 位图跟随指针；触屏用顶部工具状态，不显示悬浮光标。
  const TOOL_OF = { empty: "seed", dry: "water", ripe: "harvest" };
  let toolPlot = -1;
  let lastPointer = null;
  function toolFor(i) {
    if (!$("#modal").hidden) return "";
    if (state.casting) return "";
    if (activeTool && lastPointer) {
      const r = $(".garden-scene").getBoundingClientRect();
      const { x, y } = lastPointer;
      const control = document.elementFromPoint?.(x, y)?.closest?.(".game-hud,.game-dock,.farm-tool-mode");
      if (x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height && !control) return activeTool.kind;
    }
    if (i < 0 || isWatering(i) || isFertilizing(i) || !state.plots[i]) return "";
    if (activeTool) return "";
    if (state.guide && (i !== 0 || !["plant", "water"].includes(state.guide))) return "";
    return TOOL_OF[M.plotState(state, i)] || "";
  }
  function toolHTML(tool) {
    if (tool === "harvest") return `<img class="tool-art" src="${R2_ART}hand-open.webp" alt="">`;
    if (tool === "fert") return `<span class="tool-art">${FarmArt.fertilizer(activeTool.fert)}</span>`;
    if (tool === "shovel") return `<img class="tool-art" src="${R2_ART}tool-trowel.webp" alt="" draggable="false">`;
    if (tool === "seed" && activeTool?.kind === "seed") return `<span class="tool-art seed-tool-art">${FarmArt.packet(activeTool.seed)}</span>`;
    if (tool === "seed") return `<img class="tool-art" src="${FarmArt.BASE}seed-basic-gift.webp" alt="" draggable="false">`;
    return `<span class="tool-art">${toolSprite("water")}</span>`;
  }
  // 不传坐标时只按当前地块状态刷新（浇完水、收完菜后指针随之变化）
  function paintTool(x, y) {
    const cur = $("#toolCursor"),
      scene = $(".garden-scene");
    if (!cur || !scene) return;
    // 动画期间也更新坐标，结束后不会把工具重画在上一块田上。
    if (x !== undefined) {
      const r = scene.getBoundingClientRect();
      cur.style.translate = `${x - r.left}px ${y - r.top}px`;
    }
    const tool = toolFor(toolPlot);
    scene.classList.toggle("tool-active", !!tool);
    if (!tool) {
      cur.className = "tool-cursor";
      return;
    }
    const short = activeTool ? toolPlot >= 0 && !toolEligible(toolPlot) : tool === "water" && state.water < R.plantWater;
    const key = tool === "fert" ? `fert-${activeTool.fert}` : tool === "seed" ? `seed-${activeTool?.seed || "auto"}` : tool;
    if (cur.dataset.key !== key) {
      cur.innerHTML = toolHTML(tool);
      cur.dataset.key = key;
    }
    cur.className = `tool-cursor on ${tool}${short ? " short" : ""}`;
  }
  if (typeof document !== "undefined") {
    document.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType === "touch") return;
        lastPointer = { x: e.clientX, y: e.clientY };
        const plot = e.target.closest?.(".farm-plot");
        toolPlot = plot ? +plot.dataset.plot : -1;
        paintTool(e.clientX, e.clientY);
      },
      { passive: true }
    );
    // 指针移出窗口
    document.addEventListener("pointerout", (e) => {
      if (e.relatedTarget) return;
      lastPointer = null;
      toolPlot = -1;
      paintTool();
    });
    // 按下只处理输入类型。真正执行成功后再反馈，取消 / 无效操作不播放假动作。
    document.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") {lastPointer = null;toolPlot = -1;paintTool();} else
      if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
        lastPointer = { x: e.clientX, y: e.clientY };
        paintTool(e.clientX, e.clientY);
      }
    });
  }

  return { closeWaterOverlay, refreshInventory, birdGiftScenePoint, deliverBirdSeed, needsBirdSeed: () => cal().area !== "bay" && M.birdCanDeliver(state), purchase, dismissDialog, waitingFish, shopDialog, toolsHTML, toolIcon, fertilizerTarget, purifierHTML, layerHTML, sync, relayout, refreshClocks, stateKey, handle, bagDialog, fertDialog, cancelTool, cropAtlasCard, rewardsHTML, plotsIn, open, TYPE_TEXT, RARE_SOURCE, quadMatrix, coverQuad, rememberPanel, panelNavigation, back };
})();
