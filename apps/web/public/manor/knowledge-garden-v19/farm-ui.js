/* 种田界面：场景里的 8 块地（按标定叠作物切片与苗床状态图）、商店、兔子便便、背包 / 商店 / 仓库、施肥、
   首次引导、庄园升级与稀有种子奖励。依赖 garden-ui.js 的全局工具（state、M、R、$、showDialog、toast…）与
   FARM_CAL（farm-calibration.js），在 garden-ui.js 之前加载。所有场景坐标均为安全区像素，由 FarmStage 统一缩放。 */
const FarmUI = (() => {
  const C = (k) => M.CROPS[k];
  const TYPE_TEXT = { once: "单收", multi: "复收", flower: "花卉" };
  const harvestRounds = c => `${c.type === "flower" ? "可采剪" : "可收获"} ${c.harvests} 轮`;
  const TIER_TEXT = { basic: "基础", advanced: "进阶", rare: "稀有" };
  const RARE_SOURCE = {
    rainbowcorn: "连签 7 天、每周挑战全部完成、等级里程碑",
    starpumpkin: "连签 30 天、庄园成就、等级里程碑",
    moonorchid: "连签 100 天、收集 30 种水族、等级里程碑"
  };
  const REWARDS = [
    { id: "streak-7", title: "连签 7 天", seed: "rainbowcorn" },
    { id: "streak-30", title: "连签 30 天", seed: "starpumpkin" },
    { id: "streak-100", title: "连签 100 天", seed: "moonorchid" },
    { id: "dex-30", title: "收集 30 种水族", seed: "moonorchid" },
    { id: "week-all", title: "本周挑战全完成", seed: null }
  ];

  let shopPlot = null,
    pendingPurchase = null,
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
  const cycleText = (h) => h < 1 ? `${Math.round(h * 60)} 分钟` : h < 48 ? `${+h.toFixed(1)} 小时` : h % 24 === 0 ? `${h / 24} 天` : `${Math.floor(h / 24)} 天 ${h % 24} 小时`;
  // 田沿和详情共用时间精度，不足一分钟显示秒。
  function plotTime(hours) {
    const seconds = Math.max(0, Math.ceil(hours * 3600 - 1e-7)); // 消除小时换算的浮点尾差
    if (seconds < 60) return `${seconds}秒`;
    const minutes = Math.ceil(seconds / 60),h = Math.floor(minutes / 60),m = minutes % 60;
    return h ? `${h}小时${m ? `${m}分` : ""}` : `${m}分钟`;
  }
  // 地上是散落的干燥颗粒，拾取后再作为袋装肥料收入背包。
  const groundGift = kind => `<img src="knowledge-garden-v19/farm/${kind}-ground-r72.webp" alt="" draggable="false" decoding="async">`;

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

  function plotKey(i) {
    const st = M.plotState(state, i);
    const { crop, pollinationPending } = state.plots[i];
    return [st, crop || "", M.growthStage(state, i), st === "locked" ? unlockLevel(i) : "", !!pollinationPending, st === "growing" && waterablePlot(i)].join("|");
  }
  function plotEdgePose(p) {
    const [[x1, y1], [x2, y2]] = (p.soilOpening || p.soil).slice(2);
    return `left:${(x1 + x2) / 2}px;top:${(y1 + y2) / 2}px`;
  }
  function plotTimer(i) {
    const drop = waterablePlot(i) && manorIcons?.waterDrop
      ? `<img class="plot-water-drop" src="${manorIcons.waterDrop}" alt="" draggable="false">` : "";
    return `<span class="plot-timer" aria-hidden="true">${drop}<span data-plot-clock="${i}">${plotTime(M.remaining(state, i))}</span></span>`;
  }
  const plotPollen = (i) => state.plots[i].pollinationPending ? `<span class="plot-pollen" aria-hidden="true">${FarmFacilities.beeArt()}<span>+1</span></span>` : "";

  function plotEdgeContent(i, st) {
    const status = st === "dry" ? ["tool-can", `浇水 ${M.firstWaterCost(state.plots[i].crop)}滴`] :
      { ripe: ["hand-open", "可收获"], empty: ["icon-sprout", "播种"] }[st];
    const badge = st === "growing"
      ? plotTimer(i)
      : status ? `<span class="plot-badge ${st}"><img src="${R2_ART}${status[0]}.webp" alt=""><span>${status[1]}</span></span>` : "";
    return badge + plotPollen(i);
  }
  function cropPose(layout, i, growth) {
    const columns = layout.area === "garden" ? 2 : 4;
    return FarmArt.cropPlacement(state.plots[i].crop, growth, layout.plots[i], layout.plots[i - columns]);
  }
  // 只在地块变化时提取停靠点，使用和贴图相同的原图坐标，不读取屏幕布局。
  function wildlifePlots() {
    const layout = cal(), spots = [];
    if (layout.area === "bay") return spots;
    layout.plots.forEach((_, i) => {
      const stage = M.growthStage(state, i);
      if (stage < 2) return;
      const key = state.plots[i].crop, flower = C(key).type === "flower";
      if (flower && stage !== 4) return;
      const point = FarmArt.cropPerch(key, stage, cropPose(layout, i, stage), flower);
      spots.push({ i, key, flower, waterable: waterablePlot(i), ...point });
    });
    return spots;
  }
  function plotInner(i, st) {
    const layout = cal(), p = layout.plots[i],
      [sw, sh] = layout.safe.slice(2);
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
      const growth = M.growthStage(state, i);
      const pose = cropPose(layout, i, growth);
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
    if (st === "dry") {
      const cost = M.firstWaterCost(state.plots[i].crop);
      return `${n}，${c.name}待浇水，需要 ${cost} 滴，` +
        (cost > state.water ? `还缺 ${cost - state.water} 滴，点击查看领水方式` : "点击浇水");
    }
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
    join("")}
      <button class="poop-spot scene-gift" id="poopSpot" data-action="poop" style="left:${d.poop[0]}px;top:${d.poop[1]}px"
        hidden aria-label="拾取兔子便便肥 1 份" data-game-tip="兔子便便肥 × 1">${groundGift("rabbit")}</button>
      <button class="bird-seed-spot scene-gift" id="birdSeedSpot" data-action="bird-seed"
        hidden aria-label="领取麻雀带回的小萝卜种子 1 包" data-game-tip="小萝卜种子 × 1">${groundGift("seed")}</button></div>`;
  }
  function purifierArt() {const level = M.purifierStatus(state).level;return (level < 2 ? FarmFacilities.nativeSceneArt("purifier", !level) : "") || FarmFacilities.purifierArt(level);}
  function purifierHTML() {
    // The mobile garden has no purifier hit area; its art belongs to the bay.
    if(cal().area==="garden")return "";
    const plinth = cal().area === "bay" ? "" : '<img class="purifier-plinth" src="knowledge-garden-v19/farm/purifier-plinth-r53.webp" alt="" draggable="false">';
    return `<button id="purifierSpot" class="scene-purifier${cal().nativePieces?.purifier ? " native-purifier" : ""}" data-action="purifier-collect" type="button" hidden>${plinth}<span class="purifier-art" aria-hidden="true">${purifierArt()}<span class="purifier-water"><i></i><i></i><i></i><i></i><b></b></span></span><span class="purifier-state"></span></button>`;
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
      fixture.querySelector(".purifier-state").textContent = p.remaining ? plotTime(p.remaining)
        : p.ready ? full ? `桶满 · ${p.ready} 滴待领` : `${p.ready} 滴待领` : "今日已领";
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
    const session = state,p = M.purifierStatus(session);
    if (!p.owned || !p.ready || state.water >= R.waterCap) {FarmFacilities.open("purifier");return;}
    const result = await M.claimPurifier(session);
    if (state !== session) return;
    if (!result) {FarmFacilities.open("purifier");return;}
    update();
    // 水桶和过滤器已分别显示到账量和待领余量。
    FarmFacilities.collectWaterFX(result.water);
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
  // 铲子与地块是独立按钮，保留点地浇水，也允许零水量直接铲除。
  function syncDryShovel(el, i) {
    const button = el.nextElementSibling?.matches(".dry-shovel") ? el.nextElementSibling : null;
    if (el.dataset.state !== "dry" || state.guide) {
      button?.remove();
      return;
    }
    const label = `铲除第 ${i+1} 块地的${C(state.plots[i].crop).name}`;
    if (button) {
      button.setAttribute("aria-label", label);
      return;
    }
    const plot = cal().plots[i], [x,y] = (plot.soilOpening || plot.soil)[1];
    el.insertAdjacentHTML("afterend", `<button type="button" class="dry-shovel" data-action="plot-remove" data-plot="${i}"
      style="left:${x}px;top:${y}px" aria-label="${label}">${toolIcon("shovel")}</button>`);
  }
  function sync() {
    const layer = $("#farmLayer");
    if (!layer) return;
    if (layer.dataset.profile !== FarmStage.profile()) return relayout();
    syncPurifier();
    let plotsChanged = false;
    layer.querySelectorAll(".farm-plot").forEach((el) => {
      const i = +el.dataset.plot,
        key = plotKey(i);
      if (el.dataset.key !== key) {
        plotsChanged = true;
        const st = M.plotState(state, i);
        el.innerHTML = FarmArt.html(plotInner(i, st));
        el.dataset.key = key;
        el.dataset.state = st;
      }
      syncDryShovel(el, i);
      el.setAttribute("aria-label", plotLabel(i));
    });
    relayout();
    if (plotsChanged) GardenCompanions.syncPlots();
    refreshClocks();
    syncToolMode();
    $("#poopSpot").hidden = cal().area === "bay" || !M.poopReady(state) || !!state.guide;
    if (cal().area !== "bay" && matchMedia("(prefers-reduced-motion: reduce)").matches) scheduleBirdSeed();
    const gift = $("#birdSeedSpot"),[gx, gy] = birdGiftPoint();
    gift.hidden = cal().area === "bay" || !M.birdSeedReady(state) || !!state.guide;
    gift.style.left = gx + "px";gift.style.top = gy + "px";
  }
  function refreshClocks() {
    if (typeof FarmFacilities !== "undefined") FarmFacilities.refreshClocks();
    if ($("#purifierSpot")) syncPurifier();
    if (typeof FarmMarket !== "undefined") FarmMarket.tick();
    document.querySelectorAll("[data-plot-clock]").forEach((el) => {
      const r = M.remaining(state, +el.dataset.plotClock);
      if (r !== null) {
        const text = plotTime(r);
        if (el.textContent !== text) el.textContent = text;
      }
    });
    if (typeof FarmCare !== "undefined") FarmCare.tick();
  }
  // 时钟每秒调用：地块状态或阶段变了就整体刷新
  const stateKey = () => [...state.plots.keys()].map(plotKey).join(",") + "|" + M.poopReady(state) + "|" + M.birdSeedReady(state) + "|" + FarmFacilities.stateKey();

  // ---------- 地块交互 ----------
  async function onPlot(i, event) {
    if (isWatering(i) || isFertilizing(i)) return;
    const st = M.plotState(state, i);
    if (!state.guide && activeTool) {
      if (activeTool.kind === "seed") {
        if (st !== "empty") return toast(st === "locked" ? "这块地还没开放" : "已有作物，种子没有消耗");
        const tool = activeTool, key = tool.seed;
        if (tool.single && tool.pending) return;
        if (tool.single) tool.pending = true;
        try {
          if (!(await plantAt(i, key)) || tool !== activeTool) return;
        } finally {
          if (tool.single) tool.pending = false;
        }
        if (tool.single || !state.seeds[key] || !plotsIn("empty").length) cancelTool();
        return;
      }
      if (activeTool.kind === "fert") return await fertilizePlot(i, activeTool.fert, event);
      if (activeTool.kind === "shovel") return canShovel(i) ? removeConfirm(i) : toast("这块地没有可铲除的作物");
    }
    // 引导只教播种与浇水，随后自由游玩。
    if (state.guide === "plant" && i === 0 && st === "empty") return bagDialog("seeds", i);
    if (state.guide === "water" && i === 0) return await waterPlots([0], event);
    if (state.guide) return;
    if (st === "locked") return toast(`庄园 Lv.${unlockLevel(i)} 时开垦这块地`);
    if (st === "empty") return bagDialog("seeds", i);
    if (st === "dry") return await waterPlots([i], event);
    if (st === "ripe") return await harvestPlots([i]);
    plotCard(i);
  }
  async function plantAt(i, key, pickerButton) {
    if (state.guide && (state.guide !== "plant" || i !== 0 || key !== "radish")) return false;
    const session = state;
    if (!(await M.plant(session, i, key)) || state !== session) return false;
    // 等待结算时可以关闭选种框。保留已种的地块，不重新启用连播或关闭随后打开的面板。
    if (pickerButton && !pickerButton.isConnected && !state.guide) {
      update();
      return false;
    }
    closeDialog(false);
    if (state.guide === "plant") state.guide = "water";
    update();
    GardenFX.sow(plotEl(i), FarmArt.packet(key));
    announce(`在第 ${i + 1} 块地种下了${C(key).name}`);
    return true;
  }
  async function waterPlots(list, event) {
    const session = state;
    const dry = [...new Set(list)].filter((i) => !isWatering(i) && M.plotState(session, i) === "dry");
    if (!dry.length) return;
    const quote = M.quoteWater(session,dry);
    if (!quote.done.length) return waterShortDialog(dry.length === 1 ? dry[0] : null);
    const origin = dry.length === 1 ? toolOrigin(event, "water") : null;
    const finishingGuide = session.guide === "water";
    const costs = new Map(quote.done.map(i => [i, M.firstWaterCost(session.plots[i].crop)]));
    const done = await M.water(session, quote.done);
    if (state !== session || !done.length) return;
    const pending = watering.get(session) || new Set();
    watering.set(session, pending);
    done.forEach((i) => pending.add(i));
    closeDialog(false);
    update();
    try {
      await Promise.all(done.map((i, k) => wait(k * 100).then(async () => {
        if (state !== session) return;
        // 批量浇水错峰播放；场景切换后的缺失目标由动效层忽略。
        await GardenFX.pour(plotEl(i), toolSprite("water"), { origin: k === 0 ? origin : null });
        pending.delete(i);
        if (state === session) GardenFX.floatText(plotEl(i), `−${costs.get(i)} 滴`, "blue");
      })));
      if (state !== session) return;
      update();
      announce(finishingGuide ? `小萝卜已浇水，${cycleText(C("radish").first)}后收获` : `浇了 ${done.length} 块地，剩余 ${session.water} 滴水`);
      if (done.length < dry.length) toast(`水滴不够，还有 ${dry.length - done.length} 块地等着浇水`);
    } finally {
      done.forEach((i) => pending.delete(i));
      if (state === session) syncToolMode();
    }
  }
  async function harvestPlots(list) {
    const lvBefore = M.level(state),
      openBefore = open();
    const knewRegrowth = Object.keys(state.cropDex).some(key => C(key)?.type === "multi");
    const session = state;
    const res = await M.harvest(session, list);
    if (session !== state || !res.length) return;
    closeDialog(false);
    const carrot = res.find(r => r.key === "carrot");
    if (carrot) GardenCritters.act("carrot", cal().plots[carrot.i]?.center);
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
      if (r.item && rects[k]) GardenFX.flyTo(rects[k], bag, FarmArt.icon(r.key), { size: 40, delay: 120 + k * 55, count:r.quantity });
      if (r.fertilizer) GardenFX.flyTo(rects[k], bag, FarmArt.fertilizer(r.fertilizer), { size: 38, delay: 225 + k * 55, count:1 });
      // 末轮采完会清地或留下观赏花。第三份残枝可能立即投入生产，不能按库存增量判断。
      if (state.composter && rects[k] && ["empty", "bloom"].includes(M.plotState(state, r.i))) {
        FarmFacilities.compostFX(rects[k], 240 + k * 55);
      }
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
  // 缺水时按今天的任务给出下一步：先领已完成的水，再去轻笺做没完成的任务；都做完了就告诉用户明天再来。
  // 把「没水」变成回到轻笺做任务的入口。
  function waterSupply() {
    const claimed = M.dailyWaterClaimed(state);
    const nextTier = R.dailyWaterTiers.findIndex(water => water > claimed);
    const todo = nextTier < 0 ? [] : (GardenLive.quests || []).map((q, i) => ({ name: esc(q.label || q.key), i })).filter(({ i }) => !state.dailyDone[i]);
    return { todo, nextTier, claimed };
  }
  function showConfirmationDialog(title, intro, body, foot) {
    showDialog(title, intro, body, foot);
    $("#dialog").classList.add("confirmation-dialog");
  }
  function waterShortDialog(i = null) {
    const { todo, nextTier, claimed } = waterSupply();
    const key = i !== null && M.plotState(state,i) === "dry" ? state.plots[i].crop : null;
    const cost = key ? M.firstWaterCost(key) : 0;
    // 领水时另一端可能已经补足水量，不能再显示过期的缺水提示或代为扣水。
    if (key && state.water >= cost) {
      closeDialog(false);
      update();
      return toast("水量已补足，请重新点击浇水");
    }
    const need = key ? `${C(key).name}<span>首浇 ${cost} 滴，</span><span>还差 ${cost - state.water} 滴</span>` : "水桶当前储量";
    const care = `<div class="care-preview">${toolSprite("water")}<div><strong>${state.water} <small>/ ${R.waterCap} 滴</small></strong><p>${need}</p></div></div>`;
    const keep = `<div class="info-box">${key ? "未浇水的种子会留在地里，不会损失。" : "可以先播种再浇水，复收时补水可加快生长。"}</div>`;
    const amount = M.availableDailyWater(state);
    if (amount > 0) {
      // 只为明确点中的地块提供连浇。选种和复收缺水时，补给只入桶。
      const pour = key && state.water + amount >= cost;
      const hint = pour ? `浇灌第 ${i+1} 块地后，水桶剩余 ${state.water+amount-cost} 滴。` :
        key ? `领取后首浇还差 ${cost-state.water-amount} 滴。` : "领取后存入水桶，可自行选择浇灌地块。";
      return showConfirmationDialog(`有 ${amount} 滴水可领`,hint,pour ? care : care + keep,
        `<button class="button" data-action="daily">每日任务</button><button class="button primary" data-action="claim-water-pour" ${pour ? `data-plot="${i}" data-seed="${key}"` : ""}>${pour ? "领取并浇水" : `领取 ${amount} 滴`}</button>`);
    }
    const ready = Math.min(M.purifierStatus(state).ready, R.waterCap-state.water);
    if (ready > 0) return showConfirmationDialog("海水过滤器有清水", `可收取 ${ready} 滴清水。`, care + keep,
      '<button class="button" data-action="close">稍后</button><button class="button primary" data-action="facility-open" data-facility="purifier">去收水</button>');
    if (todo.length) {
      // 旧规则已领的水可能超过下一档，按实际还能领取的档位提示。
      const rows = todo.map(({ name, i }) => `<article class="manor-quest todo"><div class="quest-art">${toolSprite("daily")}</div><div><h3>${name}</h3><small>在轻笺完成</small></div><button class="tile-btn quest-go" data-action="complete-daily" data-index="${i}">去完成</button></article>`).join("");
      const remaining = nextTier + 1 - state.dailyDone.filter(Boolean).length;
      return showConfirmationDialog(key ? `${C(key).name}首浇还差 ${cost-state.water} 滴` : "完成每日任务领水", `再完成 ${remaining} 项今天可领到 ${R.dailyWaterTiers[nextTier] - claimed} 滴${remaining < todo.length ? `，全部完成共可再领 ${R.dailyWater - claimed} 滴` : ""}。`, `<div class="manor-quests">${rows}</div>${keep}`,
      `<button class="button" data-action="close">稍后</button><button class="button primary" data-action="complete-daily" data-index="${todo[0].i}">去完成：${todo[0].name}</button>`);
    }
    const purifier = !state.purifier && M.level(state) >= R.purifierLevels[0].gardenLevel ? `<div class="info-box">在商店建造海水过滤器，每天还能多收 ${R.purifierWater} 滴水。</div>` : "";
    showConfirmationDialog("今日任务水滴已领完", `明天完成每日任务还能再领 ${R.dailyWater} 滴。`, care + keep + purifier,
    '<button class="button primary" data-action="close">知道了</button>');
  }
  const fertilizerTime = (hours) => hours < 1 / 60 ? plotTime(hours) : shortDuration(hours);

  function plotCard(i, removing = false) {
    if (canShovel(i) && !isWatering(i) && !isFertilizing(i)) FarmCare.open(i, plotTime, removing);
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
    syncToolMode();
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
      const guided = state.guide && (i !== 0 || !["plant", "water"].includes(state.guide));
      const tool = guided || isWatering(i) || isFertilizing(i) ? "" : AUTO_TOOLS[M.plotState(state, i)];
      el.dataset.cursor = tool === "water" && state.water < M.firstWaterCost(state.plots[i].crop) ? "short" : tool || "";
      el.setAttribute("aria-label", activeTool ?
      `第 ${i + 1} 块地，${eligible ? "点击" + toolName() : "当前不能" + toolName()}` :
      plotLabel(i));
    });
    if (activeTool) {
      const kind = activeTool.kind;
      const title = kind === "seed" ? `${C(activeTool.seed).name} × ${state.seeds[activeTool.seed]}` : kind === "fert" ? `${M.FERT[activeTool.fert].name} × ${state.fertilizers[activeTool.fert]}` : "铲除中";
      const hint = kind === "seed" ? (activeTool.single ? "点一块空地播种" : "连续播种 · 每块 1 包") : kind === "fert" ? "点作物施肥" : "点作物，确认后铲除";
      bar.innerHTML = `${toolIcon(kind)}<span><b>${title}</b><small>${hint}</small></span>${kind === "shovel" ? "" : `<button data-action="bag" data-tab="${kind === "seed" ? "seeds" : "fert"}">换一种</button>`}<button data-action="tool-cancel" aria-label="收起农具，Esc">完成</button>`;
    }
    prepareCursors(scene, bar);
    if (typeof positionFeedback === "function") positionFeedback();
  }
  function selectTool(kind) {
    if (state.guide || !TOOL_NAMES[kind]) return;
    if (kind === "hand") return cancelTool(true);
    if (kind === "fert") return fertDialog();
    activeTool = { kind };
    toolShelfOpen = false;
    syncToolMode();
    focusToolTarget();
    announce(`已选择${TOOL_NAMES[kind]}，点击地块使用，按 Escape 取消`);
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
    activeTool = { kind: "fert", fert: kind };
    syncToolMode();
    focusToolTarget();
    announce("点一块生长中的土地施肥，按 Escape 取消");
  }
  function repeatLimit(key, empty = plotsIn("empty").length) {
    if (empty < 2) return "连续播种需要至少 2 块空地";
    if (!(state.seeds[key] >= 2)) return "连续播种需要至少 2 包同种种子";
    return "";
  }
  function selectSeed(key, single) {
    if (state.guide || !C(key) || !state.seeds[key]) return;
    if (!plotsIn("empty").length) return toast("暂时没有空地，种子先留在背包");
    closeDialog(false);
    if (typeof setManorArea === "function") setManorArea("garden");
    armSeed(key, single);
  }
  function armSeed(key, single) {
    activeTool = { kind: "seed", seed: key, single };
    toolShelfOpen = false;
    syncToolMode();
    focusToolTarget();
    announce(`已选择${C(key).name}，${single ? "点一块空地播种" : "连续点空地播种"}，按 Escape 取消`);
  }
  async function fertilizePlot(i, kind, event) {
    if (isFertilizing(i) || isWatering(i)) return;
    const st = M.plotState(state, i);
    if (!canFertilize(i)) return toast(st === "dry" ? "先浇水，再施肥" : st === "growing" ? "本轮施肥已达上限" : "请选择生长中的作物");
    const session = state;
    const pending = fertilizing.get(session) || new Set();
    fertilizing.set(session, pending);
    pending.add(i);
    try {
      const gain = await M.fertilize(session, i, kind);
      if (state !== session) return;
      if (!gain) {cancelTool();return toast("这种肥料已用完");}
      const origin = toolOrigin(event, "fert");
      const plant = session.plots[i];
      cancelTool();
      update();
      await GardenFX.sprinkle(plotEl(i), FarmArt.fertilizer(kind), { origin });
      if (state !== session || state.plots[i] !== plant) return;
      update();
      GardenFX.floatText(plotEl(i), `−${fertilizerTime(gain)}`, "blue");
      GardenFX.burst(plotEl(i), { count: 6, kind: "spark", spread: 28 });
      announce(`施肥后缩短了 ${fertilizerTime(gain)}`);
    } finally {
      pending.delete(i);
      if (state === session) syncToolMode();
    }
  }
  function removeConfirm(i) {
    plotCard(i, true);
  }

  // ---------- 背包与独立商店 ----------
  function bagDialog(tab, target = null) {
    shopPlot = null;
    FarmInventory.open(tab, target);
  }
  function refreshInventory() {
    FarmInventory.refresh();
  }
  function rememberPanel() {
    FarmInventory.remember();
  }
  function shopDialog(tab, key) {
    FarmMarket.open(tab, shopPlot, key);
  }
  // 鱼饵箱与设施详情仍有各自的确认入口。
  function purchase(type, count = 1) {
    count = Number(count);
    const fixed = type === "purifier";
    if (fixed ? count !== 1 || state.purifier || M.level(state) < R.purifierLevels[0].gardenLevel
      : type !== "bait" || !Number.isInteger(count) || count < 1 || count > R.baitBundleCount) return;
    pendingPurchase = { type, count, session: state };
    if (!fixed) {
      baitDialog("bait", count);
      $("#dialog").dataset.baitPurchase = "true";
      return;
    }
    const name = "海水过滤器", total = R.purifierCost, art = FarmFacilities.purifierArt(1);
    showDialog("确认购买", "",
    `<div class="purchase-item"><div class="purchase-art">${art}</div><div><h3>${name}</h3></div></div><div class="purchase-total"><span>合计</span><strong>${total} 积分</strong></div><p class="purchase-balance">当前 ${state.wallet} 积分 · 购买后 ${Math.max(0, state.wallet - total)} 积分</p><p class="bag-hint">${document.documentElement.classList.contains("light-note-mobile-rendering") ? "建在海湾左侧石台" : "建在养鱼舱后侧的独立石台"}，每天可收 ${R.purifierWater} 滴水。</p>`,
    `<button class="button" data-action="purchase-cancel">再想想</button><button class="button primary" data-action="purchase-confirm" ${state.wallet < total ? "disabled" : ""}>确认购买 · ${total} 积分</button>`,
    false);
    $("#dialog").classList.add("purchase-dialog");
    $("#dialog").classList.add("facility-panel");
  }
  function dismissDialog() {
    if (typeof FarmCare !== "undefined") FarmCare.dismiss();
    FarmInventory.dismiss();
    pendingPurchase = null;
    shopPlot = null;
  }
  function cancelPurchase() {
    const p = pendingPurchase;pendingPurchase = null;
    if (p?.type === "bait") baitDialog("bait");else shopDialog();
  }
  function back() {
    if (FarmInventory.back()) return true;
    const backTarget = $("#dialog .dialog-close").dataset.dialogBack;
    if (backTarget === "seed-picker" && shopPlot !== null) {
      if (M.plotState(state, shopPlot) === "empty") bagDialog("seeds", shopPlot);
      else {
        closeDialog();
        toast("这块地已不是空地，种子可以从背包使用");
      }
      return true;
    }
    if (pendingPurchase?.session === state && $("#dialog").matches(".purchase-dialog,[data-bait-purchase]")) {cancelPurchase();return true;}
    return false;
  }
  async function confirmPurchase(button) {
    const p = pendingPurchase;pendingPurchase = null;
    if (!p || p.session !== state || !$("#dialog").matches(".purchase-dialog,[data-bait-purchase]")) return;
    button.disabled = true;
    if (p.type === "purifier") {
      const ok = await M.buyPurifier(state);
      if (!ok) {update();shopDialog("facilities");return toast("未建造，余额或设施状态已变化");}
      closeDialog(false);if (typeof setManorArea === "function") setManorArea("bay");update();
      const fixture = $("#purifierSpot");fixture?.classList.add("just-built");
      const session = state;setTimeout(() => {if (state === session) fixture?.classList.remove("just-built");}, 900);
      toast("海水过滤器已建成 · 24 小时后可收第一批清水");
      fixture?.focus({ preventScroll: true });return;
    }
    const from = ($("#dialog .bait-hero") || button).getBoundingClientRect();
    const ok = await M.buyBait(state, p.count);
    if (p.session !== state) return;
    update();
    if (button.isConnected && !$("#modal").hidden) {
      baitDialog("bait");
    } else if (!$("#modal").hidden && $("#dialog").dataset.family === "farm-shop-dialog") shopDialog();
    else refreshInventory();
    if (ok) GardenFX.receive(from, [{art:FarmArt.ui("bait"), count:p.count}]);
    toast(ok ? `鱼饵 +${p.count} · 已收好` : "未购买，余额或解锁状态已变化");
  }
  function fertDialog() {bagDialog("fert");}

  // ---------- 图鉴：作物 ----------
  function cropDetail(key) {
    const crop = C(key), found = state.cropDex[key];
    const source = crop.tier === "rare" ? RARE_SOURCE[key] : `商店有售 · 庄园 Lv.${crop.unlock} 解锁`;
    const stages = ["播种","生长","成熟"].map((label,i) =>
      `<span>${FarmArt.cropPreview(key,i*2)}${label}</span>`).join("›");
    const yieldInfo = crop.fertilizer ?
      `每 ${cycleText(crop.every)} 可剪一轮，共 ${crop.harvests} 轮，剪完可留田观赏。每轮另得 1 份${M.FERT[crop.fertilizer].name}，催熟 ${shortDuration(M.FERT[crop.fertilizer].hours)}。` :
      crop.every ? `每 ${cycleText(crop.every)} 再收一轮，共 ${crop.harvests} 轮。` : "";
    atlasPage({type:"crop",key,title:"作物图鉴",land:true,art:`<div class="spec-crop ${found ? "" : "silhouette"}">${FarmArt.cropPreview(key,4)}</div>`,
      name:found ? crop.name : "???",badge:TIER_TEXT[crop.tier],
      meta:found ? `${crop.typeLabel || TYPE_TEXT[crop.type]} · 第 ${found.first} 天首收 · 共 ${found.count} 次` : "尚未收获",
      notes:found ? `<h3>生长记录</h3><div class="spec-stages">${stages}</div>
        <div>${FarmArt.ui("clock")}首次成熟<b>${cycleText(crop.first)}</b></div>
        <div>${FarmArt.ui("sprout")}收获经验<b>+${crop.xp}</b></div>
        <div>${FarmArt.ui("coin")}卖出价<b>${crop.sell === null ? "不可出售" : crop.sell+" 积分 / "+(crop.fertilizer ? "束" : "份")}</b></div>
        ${yieldInfo ? `<p>${yieldInfo}</p>` : ""}
        <p class="spec-note">${source} · ${crop.price === null ? "不可购买" : "种子 "+crop.price+" 积分"}</p>` :
        `<h3>发现线索</h3><p class="spec-note">${source}，种植后首次收获或盛开即可点亮。</p>`,
      action:state.seeds[key] ? `<button class="button primary" data-action="seed-select" data-seed="${key}">去播种</button>` :
        crop.price !== null ? '<button class="button primary" data-action="shop-tab" data-tab="seeds">去商店</button>' :
        '<button class="button primary" data-action="level">成长奖励</button>'});
  }

  // ---------- 兔子便便与奖励演示 ----------
  function birdGiftPoint() {
    const d = cal(),mobile = FarmStage.profile() === "mobile";
    // 手机礼物落在右侧台阶左边的完整石板上，和兔子、肥料分开。
    if (mobile) return d.area ? [565, 1495] : d.birdGift;
    return [d.plots[5].center[0], Math.max(...d.plots.map((p) => p.hitRect[1] + p.hitRect[3])) + 75];
  }
  function birdGiftScenePoint() {const [x, y] = FarmStage.toScene(...birdGiftPoint());return { x, y };}
  let birdSeedQueued = false;
  function scheduleBirdSeed() {
    // 减弱动效时没有麻雀飞行的等待时间。首屏解码完成后再送种，避免并发校准重绘背景。
    if (birdSeedQueued || GardenLive.busy || !M.birdCanDeliver(state)) return;
    if (typeof GardenStartup === "undefined") return void deliverBirdSeed();
    birdSeedQueued = true;
    GardenStartup.afterReady(() => {
      birdSeedQueued = false;
      if ($("#farmLayer") && cal().area !== "bay") void deliverBirdSeed();
    }, { idle: false });
  }
  async function deliverBirdSeed() {
    if (GardenLive.busy || state.casting || !M.birdCanDeliver(state)) return;
    try {
      if (!(await M.deliverBirdSeed(state))) return;
      sync();
      announce("麻雀带回了一包小萝卜种子，落在庄园的小路上");
    } catch { /* Automatic delivery retries on a later visit without interrupting the player's action. */ }
  }
  async function pickBirdSeed(btn) {
    if (!(await M.pickBirdSeed(state))) return;
    GardenCritters.act("seed");
    const from = btn.getBoundingClientRect();
    update();
    GardenFX.flyTo({ getBoundingClientRect: () => from }, $('[data-dock="bag"]'), FarmArt.packet("radish"), { size: 32 });
    announce("拾取了麻雀带来的 1 包小萝卜种子");
  }
  async function pickPoop(btn) {
    if (!(await M.pickPoop(state))) return;
    const from = btn.getBoundingClientRect();
    GardenFX.flyTo({ getBoundingClientRect: () => from }, fertilizerTarget(), `${FarmArt.fertilizer("rabbit")}`, { size: 34 });
    update();
    announce("拾取了 1 份兔子便便肥");
  }
  function rewardsHTML() {
    const stock = M.RARE.map(key => `<div data-stock="${key}">${FarmArt.icon(key)}${C(key).name} <b>× ${state.seeds[key] || 0}</b></div>`);
    const rows = REWARDS.map(({id, title, seed}) => {
      const claimed = state.rewards[id === "week-all" ? `week-all:${state.weekKey}` : id];
      const ready = !claimed && state.supplyEligibility?.[id];
      return `<div class="book-row">
        <span class="guide-art">${seed ? FarmArt.icon(seed) : FarmArt.ui("crate")}</span>
        <div><strong>${title}</strong><p>${seed ? C(seed).name : "随机稀有"}种子 × 1</p></div>
        <button class="guide-btn" data-action="claim-supply" data-reward="${id}" ${ready ? "" : "disabled"}>
          ${claimed ? "✓ 已领取" : ready ? "领取" : "未达成"}</button></div>`;
    });
    return `<section class="book-page seed-supply">
      <div class="seed-stocks">${stock.join("")}</div>
      <div class="book-scroll manor-scrollbar">${rows.join("")}</div>
      <p class="book-note" role="status">周挑战每周限领一次，里程碑各限一次。</p></section>`;
  }
  async function claimReward(button) {
    const id = button.dataset.reward;
    if (!REWARDS.some(r => r.id === id) || button.disabled) return;
    const from = button.getBoundingClientRect();
    button.disabled = true;
    let reward;
    try {
      reward = await GardenLive.claimSupply(state, id);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
    const open = $("#dialog.supply-dialog") && !$("#modal").hidden;
    if (open) supplyDialog();
    if (!reward) { toast("奖励尚未达成或已经领取"); return; }
    update();
    const seed = reward.seed;
    const stock = open && $(`#dialog [data-stock="${seed}"]`);
    if (stock) {
      GardenFX.flyTo({getBoundingClientRect: () => from}, stock, FarmArt.packet(seed), {panel:true,count:1});
      $("#dialog .book-note").textContent = `${C(seed).name}种子 × 1 已放进背包`;
    } else toast(`${C(seed).name}种子 +1`);
  }

  // ---------- 事件 ----------
  async function handle(a, b, event) {
    const i = b.dataset.plot !== undefined ? +b.dataset.plot : null;
    if (b.closest(".care-view") && await FarmCare.handle(a, b)) return true;
    switch (a) {
      case "care-harvest":
        await harvestPlots([i]);
        return true;
      case "care-water":
        await waterPlots([i]);
        return true;
      case "plot":
        await onPlot(i, event);
        return true;
      case "plot-card":
        plotCard(i);
        return true;
      case "plant-seed":
      case "plant-repeat": {
        const key = b.dataset.seed, repeat = a === "plant-repeat";
        if (repeat && (state.guide || repeatLimit(key))) return true;
        // 选地进入时只给当前地块播种，成功后才接续背包的选地工具。
        const planted = await plantAt(i, key, b);
        if (planted && repeat && state.seeds[key] > 0 && plotsIn("empty").length) armSeed(key, false);
        return true;
      }
      case "bag":
        bagDialog(state.discoveryGuide === "place" ? "fish" : b.dataset.tab);
        return true;
      case "stall":
        shopPlot = null;
        shopDialog();
        return true;
      case "market":
        await FarmMarket.handle(b);
        return true;
      case "shop-tab":
        if (i !== null) shopPlot = i;
        shopDialog(b.dataset.tab, b.dataset.product);
        return true;
      case "buy-purifier":
        purchase("purifier", 1);return true;
      case "purifier-collect":
        await collectPurifier();return true;
      case "purifier-focus":
        closeDialog(false);if (typeof setManorArea === "function") setManorArea("bay");$("#purifierSpot")?.focus({ preventScroll: true });return true;
      case "bag-tab":
      case "bag-item":
      case "inventory":
        await FarmInventory.handle(b);
        return true;
      case "water-short":
        waterShortDialog();
        return true;
      case "claim-water-pour": {
        const from = b.getBoundingClientRect();
        const session = state;
        const reward = await M.claimAllDailyWater(session);
        if (state !== session) return true;
        if (!reward) {waterShortDialog(i);return true;}
        closeDialog(false);
        update();
        GardenFX.receive(from, [{key:"water", art:FarmArt.ui("water"), count:reward.water}]);
        announce(`已领取 ${reward.water} 滴水`);
        if (i !== null && state.plots[i]?.crop === b.dataset.seed && M.quoteWater(state,[i]).done.length) {
          await waterPlots([i]);
        }
        return true;
      }
      case "pour-dry":
        await waterPlots(plotsIn("dry"));
        return true;
      case "seed-select":
        selectSeed(b.dataset.seed, b.dataset.single === "true");
        return true;
      case "purchase-quantity":{
          const p = pendingPurchase;
          if (p?.session === state) purchase(p.type, +b.dataset.count);
          return true;
        }
      case "purchase-confirm":
        await confirmPurchase(b);
        return true;
      case "purchase-cancel":
        cancelPurchase();
        return true;
      case "sell-crop":
        shopDialog("sell-crops");
        return true;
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
      case "plot-remove-yes": {
        const session = state, plot = state.plots[i];
        if (!canShovel(i) || plot.crop !== b.dataset.crop || String(plot.planted) !== b.dataset.planted) {
          closeDialog(false);
          toast("这块地已变化，请重新选择");
          return true;
        }
        if (await M.remove(session, i) && session === state) {
          const active = b.isConnected && !$("#modal").hidden;
          if (active) {
            cancelTool();
            closeDialog(false);
            GardenFX.uproot(plotEl(i), toolIcon("shovel"));
            announce(`已铲除第 ${i + 1} 块地的作物`);
          }
          update();
        }
        return true;
      }
      case "fert":
        fertDialog();
        return true;
      case "bird-seed":
        await pickBirdSeed(b);
        return true;
      case "poop":
        await pickPoop(b);
        return true;
      case "growth-gifts":
        shopPlot = i;
        supplyDialog(i !== null ? "seed-picker" : b.closest(".help-dialog") ? "guide" : b.closest(".inventory-dialog") ? "inventory" : "");
        return true;
      case "claim-supply":
        await claimReward(b);
        return true;
      case "crop-detail":
        cropDetail(b.dataset.crop);
        if (b.dataset.atlasEntry === "crop") void readAtlasEntry("crop", b.dataset.crop);
        return true;
    }
    return false;
  }
  // 工具光标由浏览器定位。场景固定 --d=1，热点与浇水、撒肥动效共用同一组 CSS 像素。
  const AUTO_TOOLS = { empty: "seed", dry: "water", ripe: "harvest" };
  // 按可见图案对齐 32px 的默认手势。素材各自留白不同，先在离屏画布量一次，移动时不读像素。
  const TOOL_SIZE = 32, CURSOR_PAD = 6;
  const handAnchor = [TOOL_SIZE / 2 - 4, TOOL_SIZE / 2 - 13];
  const HOTSPOT = { harvest: handAnchor, seed: handAnchor, water: [3, 9], shovel: [23, 28], fert: [16, 29] };
  function toolOrigin(event, kind) {
    if (!event?.detail || event.pointerType === "touch" || state.casting) return null;
    if (kind === "water") return { clientX: event.clientX, clientY: event.clientY };
    const [x, y] = HOTSPOT[kind];
    return { left: event.clientX - x, top: event.clientY - y, width: TOOL_SIZE, height: TOOL_SIZE };
  }
  function toolArtwork(img, kind) {
    const side = TOOL_SIZE * 4;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.translate(side / 2, side / 2);
    const w = img.naturalWidth / (kind === "water" ? 3 : 1);
    const h = img.naturalHeight / (kind === "water" ? 2 : 1);
    const k = side / Math.max(w, h) * (kind === "seed" ? .82 : 1);
    if (kind === "seed") ctx.rotate(-Math.PI / 15);
    ctx.drawImage(img, 0, 0, w, h, -w*k/2, -h*k/2, w*k, h*k);
    const pixels = ctx.getImageData(0, 0, side, side).data;
    let left = side, top = side, right = -1, bottom = -1;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      if (pixels[(y * side + x) * 4 + 3] < 96) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    if (right < left) return null;
    const scale = TOOL_SIZE / Math.max(right - left + 1, bottom - top + 1);
    return [canvas, -(left + right + 1) * scale / 2, -(top + bottom + 1) * scale / 2, side * scale, side * scale];
  }
  function cursorBitmap(art, kind, blocked, dot, density) {
    const canvas = document.createElement("canvas");
    const size = TOOL_SIZE;
    canvas.width = canvas.height = (size + CURSOR_PAD * 2) * density;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingQuality = "high";
    ctx.scale(density, density);
    ctx.translate(CURSOR_PAD + size / 2, CURSOR_PAD + size / 2);
    ctx.shadowColor = "#2a1e0e59";
    // Canvas 阴影不跟随变换矩阵，按实际像素单独缩放。
    ctx.shadowBlur = 2 * density;
    ctx.shadowOffsetY = density;
    if (blocked) ctx.filter = kind === "water" ? "grayscale(70%)" : "grayscale(100%) opacity(65%)";
    ctx.drawImage(...art);
    if (dot) {
      ctx.fillStyle = dot;
      ctx.strokeStyle = "#fff9df";
      ctx.beginPath();
      ctx.arc(size * .32, size * .3, size * .1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    return `url("${canvas.toDataURL()}")`;
  }
  function nativeCursor(img, kind, blocked = false, dot = "") {
    // 由浏览器按屏幕密度选图，跨屏不重算热点，也不在鼠标移动时绘制。
    const art = toolArtwork(img, kind);
    if (!art) return "pointer";
    const base = cursorBitmap(art, kind, blocked, dot, 1);
    if (!base) return "pointer";
    const retina = CSS.supports("cursor", 'image-set(url("cursor.png") 2x) 0 0, pointer') &&
      cursorBitmap(art, kind, blocked, dot, 2);
    const image = retina ? `image-set(${base} 1x, ${retina} 2x)` : base;
    const [x, y] = HOTSPOT[kind];
    return `${image} ${x + CURSOR_PAD} ${y + CURSOR_PAD}, pointer`;
  }

  const requested = new Set();
  function prepareAuto(kind, src) {
    if (requested.has(kind)) return;
    requested.add(kind);
    // 同一种工具只启动一条加载流程。重试与鼠标移动、地块刷新无关。
    async function load() {
      for (const delay of [0, 500, 2000]) {
        if (delay) {
          await new Promise(resolve => setTimeout(resolve, delay));
          if (navigator.onLine === false) {
            await new Promise(resolve => window.addEventListener("online", resolve, { once: true }));
          }
        }
        const img = await GardenStartup.image(src, kind === "seed").catch(() => null);
        if (!img) continue;
        const style = document.documentElement.style;
        style.setProperty(`--${kind}-cursor`, nativeCursor(img, kind));
        if (kind === "water") style.setProperty("--short-cursor", nativeCursor(img, kind, true));
        return;
      }
    }
    load().catch(() => { /* 画布不可用时保留浏览器手形。 */ });
  }
  function prepareCursors(scene, bar) {
    if (typeof GardenStartup === "undefined" || !matchMedia("(any-pointer: fine)").matches) return;
    if (!requested.has("harvest") && scene.querySelector('[data-cursor="harvest"]')) prepareAuto("harvest", R2_ART + "hand-open.webp");
    if (!requested.has("water") && scene.querySelector('[data-cursor="water"],[data-cursor="short"]')) prepareAuto("water", "knowledge-garden-v19/garden-tools-r53.webp");
    // 有空地时低优先级准备缩略图，不在跨地块时才下载、解码或修改光标。
    if (!requested.has("seed") && scene.querySelector('[data-cursor="seed"]')) {
      const bag = FarmArt.BASE + "seed-basic-gift.webp";
      prepareAuto("seed", FarmArt.catalog?.items[bag] || bag);
    }

    // 手选工具直接复用提示条的图片。只留当前选择，避免逐个缓存所有种子原图。
    const tool = activeTool;
    if (!tool) return;
    const key = tool.kind + "-" + (tool.seed || tool.fert || "");
    if (scene.dataset.cursorKey === key) return;
    const img = bar.querySelector("img");
    if (!img) return;
    scene.dataset.cursorKey = key;
    scene.style.removeProperty("--held-cursor");
    scene.style.removeProperty("--blocked-cursor");
    img.decode().then(() => {
      if (!scene.isConnected || scene.dataset.cursorKey !== key) return;
      const mark = bar.querySelector(".fert-sack > i");
      const dot = mark && tool.fert !== "rabbit" ? getComputedStyle(mark).backgroundColor : "";
      const normal = nativeCursor(img, tool.kind, false, dot);
      scene.style.setProperty("--held-cursor", normal);
      scene.style.setProperty("--blocked-cursor", tool.kind === "seed" ? normal : nativeCursor(img, tool.kind, true, dot));
    }).catch(() => {
      if (scene.dataset.cursorKey === key) delete scene.dataset.cursorKey;
    });
  }

  return { refreshInventory, wildlifePlots, birdGiftScenePoint, deliverBirdSeed, needsBirdSeed: () => cal().area !== "bay" && M.birdCanDeliver(state), purchase, dismissDialog, shopDialog, toolsHTML, toolIcon, fertilizerTarget, purifierHTML, layerHTML, sync, relayout, refreshClocks, stateKey, handle, bagDialog, fertDialog, cancelTool, TIER_TEXT, rewardsHTML, plotsIn, repeatLimit, open, TYPE_TEXT, harvestRounds, RARE_SOURCE, quadMatrix, coverQuad, rememberPanel, back };
})();
