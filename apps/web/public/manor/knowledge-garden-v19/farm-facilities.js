/* R18 facilities. All inventory, time and limits belong to GardenModel; this module only renders and dispatches. */
const FarmFacilities = (() => {
  const BASE = "knowledge-garden-v19/farm/";
  const mobileHive = "hive-states-r18.webp", beeSheet = "bee-r18.webp";
  const purifierSheet = "purifier-states-r53.webp", sceneBait = "crafted-baits-scene-r1.webp";
  const machineSrc = kind => `${BASE}mobile-machines-${kind}-r48.webp`;
  // The workshop and the first purifier level share a sheet only when both
  // are built or both are sealed. Use the same sources as the scene renderers.
  function mobileImages(area, snapshot) {
    if (area === "garden") return snapshot.beehive ? [BASE + mobileHive, BASE + beeSheet] : [BASE + mobileHive];
    const level = GardenModel.purifierStatus(snapshot).level;
    const images = new Set([machineSrc(snapshot.workshop ? "built" : "sealed")]);
    images.add(level >= 2 ? BASE + purifierSheet : machineSrc(level ? "built" : "sealed"));
    if (GardenModel.workshopStatus(snapshot).phase === "ready") images.add(BASE + sceneBait);
    return [...images];
  }
  const keys = ["workshop", "beehive", "composter"];
  let workshopPane = "manual",workshopOrigin = "scene",basicRecipe = "corn",basicCount = 1;
  let recipe = "fruit",batch = 1,flower = "lavender",target = null,pendingBuild = null,
    pendingUpgrade = null,pendingCompostUpgrade = null,detailOrigin = "scene";
  const config = (key) => M.FACILITIES[key];
  const img = (file, cls = "") => `<img class="${cls}" src="${BASE}${file}" alt="" draggable="false">`;
  function compostArt(phase="idle",level=1) {
    const frame=phase==="sealed"?"sealed":`lv${Math.max(1,Math.min(3,level||1))}`;
    return `<span class="r18-sprite composter-art" data-grade="${level||1}" aria-hidden="true">${img(`composter-${frame}-r68.webp`)}</span>`;
  }
  const compostSignature = c => [c.level,c.phase,c.stock,c.residue,...Object.keys(M.FERT).map(key=>c.stored[key]||0)].join("|");
  function art(key, sealed = false, level = 1, atlas) {
    if(key==="composter")return compostArt(sealed?"sealed":"idle",level);
    const file = atlas || (typeof FarmStage !== "undefined" ? FarmStage.cal().facilitySprites?.[key] : null) || (key === "workshop" ? "workshop-states-r22.webp" : mobileHive);
    if (key === "beehive" && file === "hive-states-r53.webp") return `<span class="r18-sprite hive-native-art" data-frame="${sealed ? 1 : 0}" aria-hidden="true">${sealed ? img(file, "hive-sealed-img") : img("hive-built-r33.webp", "hive-built-img")}</span>`;
    return `<span class="r18-sprite${file === "workshop-states-r53.webp" ? " workshop-native-art" : ""}" data-frame="${sealed ? 1 : 0}" aria-hidden="true">${img(file)}</span>`;
  }
  const hiveArt = () => art("beehive", false, 1, "hive-states-r53.webp");
  // Scene-only crops preserve the approved mobile viewing angle; dialogs keep their catalog art.
  function nativeSceneArt(key, sealed = false) {
    const piece = FarmStage.cal().nativePieces?.[key];if (!piece) return "";
    const frame = (kind, i) => {
      const [l, t, r, b] = piece[kind],w = r - l,h = b - t,sourceH = kind === "built" ? 1712 : 1711;
      return `<span class="native-prop-frame" data-native-frame="${i}"><img src="${machineSrc(kind)}" alt="" draggable="false" style="left:${-l / w * 100}%;top:${-t / h * 100}%;width:${919 / w * 100}%;height:${sourceH / h * 100}%"></span>`;
    };
    return `<span class="r18-sprite scene-native-prop" data-frame="${sealed ? 1 : 0}" aria-hidden="true">${sealed ? frame("sealed", 1) : frame("built", 0)}</span>`;
  }
  const sceneArt = (key, sealed = false) => nativeSceneArt(key, sealed) || art(key, sealed);
  const baitArt = (key, scene = false) => `<span class="r18-sprite bait-jar" data-frame="${key === "herb" ? 1 : 0}" aria-hidden="true">${img(scene ? sceneBait : "crafted-baits-r18.webp")}</span>`;
  const beeArt = () => img(beeSheet, "bee-art");
  function purifierArt(level = 0) {
    const bounds = [[.05263, .11164, .87879, .98086], [.05901, .17225, .78469, .95215], [.11643, .07815, .95375, .9075], [.05742, .00319, .91228, .9362]][level];
    const [l, t, r, b] = bounds,s = Math.min(.88 / (r - l), .79 / (b - t));
    return `<span class="purifier-grade${level ? "" : " purifier-image"}" data-level="${level}" style="--grade-x:${-(level % 2) * 50}%;--grade-y:${-Math.floor(level / 2) * 50}%;--grade-size:${s * 100}%;--grade-left:${(0.5 - (l + r) / 2 * s) * 100}%;--grade-top:${(.89 - b * s) * 100}%"><span class="purifier-cell">${img(purifierSheet)}</span></span>`;
  }
  const craftClock = (hours) => {
    const m = Math.max(1, Math.ceil(hours * 60));
    return m < 60 ? `${m}分钟` : `${Math.floor(m / 60)}小时${m % 60 ? `${m % 60}分` : ""}`;
  };
  const visible = (key, d = FarmStage.cal()) => !!d.facilities?.[key] && (!d.area || d.area === (key === "workshop" ? "bay" : "garden"));
  function sceneHTML() {
    return keys.map((key) => `<button id="${key}Spot" class="scene-facility ${key}-fixture" data-action="facility-open" data-facility="${key}" type="button" hidden><span class="fixture-art"></span><span class="fixture-hit" aria-hidden="true"></span><span class="facility-bees" aria-hidden="true"></span><span class="fixture-state"></span></button>`).join("");
  }
  function sync() {
    const d = FarmStage.cal();
    for (const key of keys) {
      const el = document.getElementById(`${key}Spot`);if (!el) continue;
      el.hidden = !visible(key, d) || !state.adopted || !!state.guide;
      if (el.hidden) continue;
      const owned = !!state[key],def = config(key),pose = FarmStage.fixturePose(d, key, !owned);
      // On the small terrace, transparent atlas padding must not cover the return sign.
      const native = !!d.nativePieces?.[key];
      const trim = !native && d.area === "bay" && key === "workshop" && d.facilityVisuals?.[key];
      const bounds = trim ? FarmStage.fixtureBounds(d, key) : null;
      const site = bounds ? [bounds[0], bounds[1], bounds[2] - bounds[0], bounds[3] - bounds[1]] : pose.rect;
      const [x, y] = FarmStage.toScene(site[0], site[1]),scale = FarmStage.scale();
      el.style.left = x + "px";el.style.top = y + "px";el.style.width = site[2] * scale + "px";el.style.height = site[3] * scale + "px";
      el.style.setProperty("--fixture-shear", pose.shear);
      el.classList.toggle("trimmed-hit", !!trim);
      el.classList.toggle("native-click", native);
      const hit = d.facilityHit?.[key]?.[owned ? 'built' : 'sealed'];
      el.classList.toggle("precise-hit", !!hit);
      if (hit) el.style.setProperty("--fixture-hit", FarmStage.hitClip(hit));
      const artwork = el.querySelector(".fixture-art");
      const compost=key==="composter"?M.composterStatus(state):null;
      const workshop = key === "workshop" ? M.workshopStatus(state) : null;
      const product = workshop?.phase === "ready" ? workshop.job : null;
      const signature = `${d.asset}:${owned}:${compost?.level||0}:${product?.recipe||""}`;
      if (artwork.dataset.signature !== signature) {
        const machine = compost ? compostArt(owned ? compost.phase : "sealed", compost.level) : sceneArt(key, !owned);
        artwork.innerHTML = FarmArt.html(machine + (product ? baitArt(product.recipe, true) : ""));
        artwork.dataset.signature = signature;
      }
      const bees = el.querySelector(".facility-bees");
      if (key === "beehive" && owned && !bees.children.length) bees.innerHTML = FarmArt.html(Array.from({length:2},()=>beeArt()).join(""));
      artwork.style.left = (pose.rect[0] - site[0]) * scale + "px";artwork.style.top = (pose.rect[1] - site[1]) * scale + "px";
      artwork.style.width = pose.rect[2] * scale + "px";artwork.style.height = pose.rect[3] * scale + "px";
      const target = el.querySelector('.fixture-hit');
      for (const prop of ['left', 'top', 'width', 'height']) target.style[prop] = artwork.style[prop];
      const sprite = el.querySelector(".r18-sprite");sprite.dataset.frame = owned ? "0" : "1";
      el.classList.toggle("is-sealed", !owned);el.classList.toggle("hide-caption", state.casting || (key==="composter" && owned && !compost.stock));
      if (key==="composter") el.classList.toggle("composting", compost.phase==="working");
      let label;
      if (!owned) {el.dataset.state = "sealed";label = M.level(state) < def.gardenLevel ? `Lv.${def.gardenLevel} 解锁` : "待建造";} else
      if (workshop) {
        el.dataset.state = workshop.phase;
        label = product ? `${product.count} 份待领` : workshop.phase === "crafting" ? "研制中" : def.name;
      } else if(key==="composter") {
        el.dataset.state=compost.stock?"ready":compost.phase;
        label=compost.stock?`${compost.stock} 份肥料可领`:compost.phase==="working"?"堆肥中":`等待残枝，已有 ${compost.residue}/${M.COMPOST_RULES.residuePerBatch}`;
      } else {
        const status = M.beehiveStatus(state);el.dataset.state = !status.pollinationsRemaining ? "spent" : status.pollen ? "ready" : "empty";
        label = !status.pollinationsRemaining ? "今日授粉已用完" : status.pollen ? `花粉 ${status.pollen}/6` : "补充花粉";
      }
      el.querySelector(".fixture-state").textContent = !owned && native ? M.level(state) < def.gardenLevel ? `Lv.${def.gardenLevel}` : def.name : label;
      const description = product ? `${baitName(product.recipe)} ${label}` :
        compost?.stock && compost.phase==="working" ? label+"，堆肥中" : label;
      el.setAttribute("aria-label", `${owned ? "" : "封存的"}${def.name}，${description}，点击${owned ? "使用" : "查看建造条件"}`);
    }
    refreshClocks();
  }
  // 只从成功的操作播放，场景同步、切区和离线归来只更新静态状态。
  function compostFX(from, delay) {
    if (!GardenFX.enabled() || !$("#modal").hidden) return;
    const bin = $("#composterSpot:not([hidden]) .composter-art");
    if (!bin || !bin.firstElementChild) return;
    const duration = 480;
    GardenFX.flyTo(from, bin, img("composter-residue-r64.webp", "farm-icon"),
      { delay, duration, size: 44, lift: 56 });
    // 沿箱盖接缝裁出贴图上部，保留箱体、透视和点击范围。
    const lid = bin.firstElementChild.cloneNode();
    lid.className = "compost-lid";
    bin.append(lid);
    const motion = lid.animate([
      { transform: "none" }, { transform: "translateY(-9%) rotate(-4deg)", offset: .42 }, { transform: "none" }
    ], { duration: 300, delay: delay + duration - 145, easing: "ease-in-out" });
    motion.onfinish = motion.oncancel = () => lid.remove();
  }
  function collectWaterFX(count, panel = false) {
    const inDialog = !$("#modal").hidden;
    if (!GardenFX.enabled() || panel !== inDialog) return false;
    const machine = $(panel ? "#dialog .machine" : "#purifierSpot:not([hidden]) .purifier-art");
    const bucket = $(panel ? "#dialog .water-prize .sprite-water" : ".res-pill.water .sprite-water");
    if (!machine || !bucket) return false;
    // 手机海湾的一级过滤器朝右，其余贴图的出水口均在左侧。
    const level = machine.querySelector(".purifier-grade")?.dataset.level;
    const [x, y] = [[22, 58], [20, 59], [23, 61]][level - 1] || [90, 76];
    const splash = document.createElement("i");
    splash.className = "purifier-splash";
    splash.style.left = x + "%";
    splash.style.top = y + "%";
    machine.append(splash);
    const rect = splash.getBoundingClientRect();
    if (!rect.width || rect.bottom <= 0 || rect.top >= innerHeight) {
      splash.remove();
      if (panel) GardenFX.bump($("#dialog .bucket b"));
      return false;
    }
    const motion = splash.animate([
      { transform: "scale(.2)", opacity: 0 }, { transform: "scale(.85)", opacity: 1, offset: .38 },
      { transform: "translateY(15%) scale(1.3)", opacity: 0 }
    ], { duration: 400, easing: "ease-out" });
    motion.onfinish = motion.oncancel = () => splash.remove();
    GardenFX.flyTo(rect, bucket, FarmArt.ui("water"), { panel, count, size: 42, delay: 95, lift: panel ? 52 : 82 });
    return true;
  }
  function open(key, origin = "scene") {
    if (![...keys, "purifier"].includes(key)) return;
    // Warm only the mobile built frame the user is about to construct.
    // Its catalog preview has a different angle; the rest of the scene stays idle.
    if (!state[key] && FarmStage.cal().nativePieces?.[key]) {
      const preview = new Image();preview.decoding = "async";preview.src = machineSrc("built");
    }
    if (key === "workshop") return enterWorkshop(origin);
    if (!state[key]) return detailDialog(key,origin);
    detailOrigin=origin;
    if (key==="purifier") return purifierDialog(null,origin);
    if(key==="composter")composterDialog(origin);else beehiveDialog();
  }
  // 设施沿用工坊外框，只展示当前模型，不模拟在庄园里的位置。
  const cap = title => `<h3 class="caption">${title}</h3>`;
  const facts = rows => `<dl class="machine-facts">${rows.map(([icon,k,v]) => `<div><dt>${FarmArt.ui(icon)}${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  const go = (action,label,icon,disabled=false,attrs="") => `<button type="button" class="go" data-action="${action}" ${attrs} ${disabled?"disabled":""}>${FarmArt.ui(icon)}<strong>${label}</strong></button>`;
  const withBack = (html,action="machine-home") => `<div class="machine-actions"><button type="button" data-action="${action}">返回</button>${html}</div>`;
  function studio(key, level, rail, sheet, family) {
    const sealed = !level;
    const model = key === "purifier" ? purifierArt(level) : key === "composter" ? compostArt(sealed?"sealed":"idle",level)
      : sealed ? art("beehive",true,1,"hive-states-r53.webp") : hiveArt();
    const scrollTop = $("#dialog").dataset.family === family ? $("#dialog .machine-options")?.scrollTop : 0;
    const bees = key === "beehive" && !sealed
      ? `<span class="facility-bees">${beeArt().repeat(M.beehiveStatus(state).pollen ? 2 : 1)}</span>` : "";
    const working = key === "composter" && M.composterStatus(state).phase === "working";
    const picture = `<div class="vista" aria-hidden="true"><div class="machine${working ? " composting" : ""}">${model}${bees}</div></div>`;
    showDialog(key==="purifier"?"海水过滤器":config(key).name,"",
      `<div class="inner"><section class="studio ${sealed?"sealed":""}">${picture}${rail}</section>
      <section class="paper"><div class="sheet">${sheet}</div></section></div>`,"",false,family);
    const dialog = $("#dialog");
    dialog.classList.add("workshop-dialog","machine-dialog");
    dialog.dataset.facility = key;
    const options = dialog.querySelector(".machine-options");
    if (options && scrollTop) options.scrollTop = scrollTop;
    const header = dialog.querySelector(".dialog-head");
    header.querySelector(".info")?.remove();
    if (family==="facility-detail-dialog" && detailOrigin==="shop" && (!state[key] || key==="composter")) {
      header.insertAdjacentHTML("beforeend",`<button type="button" class="info" aria-label="返回商店" data-action="facility-shop">${FarmArt.ui("back")}<span>返回商店</span></button>`);
    } else if (state[key] && key!=="composter") {
      const info = family === "facility-detail-dialog";
      const text = info ? "返回设施" : "设施详情";
      header.insertAdjacentHTML("beforeend",`<button type="button" class="info" aria-label="${text}" data-action="${info?"machine-home":"machine-info"}">${FarmArt.ui(info?"back":"receipt")}<span>${text}</span></button>`);
    }
    return dialog;
  }
  function tiers(selected) {
    return `<h4 class="machine-ribbon">过滤器等级</h4><div class="rail">${R.purifierLevels.map(t =>
      `<button type="button" class="choice" data-action="purifier-tier" data-tier="${t.level}" aria-pressed="${selected===t.level}">
       <span class="item">${purifierArt(t.level)}</span><strong>Lv.${t.level}</strong><small>${t.water} 滴 / 日</small></button>`).join("")}</div>`;
  }
  function pollenRail(b, refill) {
    return `<div class="nectar"><div>${FarmArt.ui("pollen")}花粉仓<b>${b.pollen} / ${b.capacity} 份</b></div>
      ${pollenCells(b.pollen,b.capacity)}
      <button type="button" data-action="${refill?"hive-back":"hive-refill"}" ${!refill&&b.pollen>=b.capacity?"disabled":""}>
      ${refill?FarmArt.ui("back")+"返回授粉":b.pollen>=b.capacity?"花粉仓已满":FarmArt.icon("lavender")+"补充花粉"}</button></div>`;
  }
  function facilityYields(water) {
    const entries = water
      ? R.purifierLevels.map(t=>[purifierArt(t.level), `Lv.${t.level}`, `${t.water} 滴`])
      : Object.entries(M.FACILITY_RULES.flowerPollen).map(([key,n])=>[FarmArt.icon(key), M.CROPS[key].name, `${n} 份`]);
    const title = water ? "每日产水" : "每束可补充的花粉";
    return `<div class="facility-yields"><h4>${title}</h4>
      <div>${entries.map(([art,name,amount])=>`<div class="yield-item">
        <span class="item">${art}</span><strong>${name}</strong>
        <small>${FarmArt.ui(water?"water":"pollen")}${amount}</small>
      </div>`).join("")}</div></div>`;
  }
  function detailDialog(key, origin = detailOrigin) {
    if (![...keys,"purifier"].includes(key)) return;
    detailOrigin = origin;
    if (key==="composter") return composterDialog(origin);
    if (key==="workshop") return enterWorkshop(origin,null,state.workshop?"shop":null);
    const water = key==="purifier", owned = !!state[key], p = M.purifierStatus(state);
    const def = water ? R.purifierLevels[0] : config(key), cost = water ? R.purifierCost : def.cost;
    const level = water ? p.level : Number(owned), unlocked = M.level(state)>=def.gardenLevel;
    const rows = water ? [["water","每日产水",`${p.daily || def.water} 滴`],["clock","首批等待","24 小时"]] :
      [["pollen","花粉容量",`${M.FACILITY_RULES.pollenCapacity} 份`],["sprout","每日授粉",`${M.FACILITY_RULES.pollinationDailyLimit} 次`]];
    rows.push(["coin","建造费用",`${cost} 积分`],["house","建造条件",`Lv.${def.gardenLevel} · 限建 1 台`]);
    const hint = water ? "每天产出清水，收取后存入水桶。" : "给生长中的作物授粉，下一轮多收 1 份。";
    const action = owned ? go("machine-home","返回设施","back") : origin==="scene" ? go("facility-shop","前往商店","house") :
      go(water?"buy-purifier":"facility-build",`建造 · ${cost} 积分`,"build",!unlocked||state.wallet<cost,`data-facility="${key}"`);
    const rail = owned ? (water ? tiers(level) : pollenRail(M.beehiveStatus(state),false))
      : facilityYields(water);
    studio(key,level,rail,cap(owned?"设施详情":unlocked?"等待建造":"设施未解锁")+facts(rows)+
      `<p>${hint}</p>${!owned&&!unlocked?`<p>当前 Lv.${M.level(state)}，升至 Lv.${def.gardenLevel} 可建造。</p>`:!owned&&state.wallet<cost?`<p>还差 ${cost-state.wallet} 积分</p>`:""}${action}`,"facility-detail-dialog");
  }
  function purifierDialog(level, origin=detailOrigin) {
    detailOrigin=origin;
    const p=M.purifierStatus(state);
    if (!p.owned) return detailDialog("purifier",origin);
    const tier=R.purifierLevels[(level||p.level)-1];
    if (!tier) return;
    pendingUpgrade=null;
    let sheet;
    if (tier.level===p.level) {
      const amount=Math.min(p.ready,R.waterCap-state.water);
      const text=p.remaining?`首批还需 ${craftClock(p.remaining)}`:p.ready?`${p.ready} 滴待领`:"今日已收完";
      const drops=Array.from({length:p.daily},(_,i)=>FarmArt.ui("water",i<p.ready?"":"spent")).join("");
      sheet=cap("今日清水")+`<div class="water-prize">${toolSprite("water")}</div><strong class="water-label">${text}</strong>
        <div class="water-drops">${drops}</div><div class="bucket"><span>水桶库存</span><b>${state.water} / ${R.waterCap} 滴</b>
        <progress max="${R.waterCap}" value="${state.water}" aria-label="水桶库存"></progress></div>`+
        (amount?go("machine-collect",`收取 ${amount} 滴清水`,"water"):p.ready?go("facility-focus","水桶已满 · 去浇水","sprout",false,'data-facility="garden"'):
        R.purifierLevels[p.level]?go("purifier-tier","查看升级","build",false,`data-tier="${p.level+1}"`):go("close","回到庄园","back"));
    } else if (tier.level<p.level) {
      sheet=cap(`Lv.${tier.level} · 已建成`)+`<p>当时每日产水 ${tier.water} 滴，当前每日 ${p.daily} 滴。</p>`+go("machine-home","返回当前等级","back");
    } else {
      const next=tier.level===p.level+1, locked=M.level(state)<tier.gardenLevel;
      sheet=cap(`升级至 Lv.${tier.level}`)+facts([["water","每日产水",`${p.daily} → ${tier.water} 滴`],["house","庄园等级",`Lv.${M.level(state)} / Lv.${tier.gardenLevel}`],
        ["fish","海水底栖水族",`${tier.material.quality} × ${tier.material.count}`],["coin","升级消耗",`${tier.cost} 积分`]])+
        `<p>${!next?`请先升至 Lv.${p.level+1}`:locked?`庄园升至 Lv.${tier.gardenLevel} 后可以升级`:"从待养区选择材料，可混合不同种类。"}</p>`+
        withBack(next?go("purifier-upgrade",locked?"等级不足":"选择升级材料","build",locked):
          go("purifier-tier","查看下一级","build",false,`data-tier="${p.level+1}"`));
    }
    const dialog=studio("purifier",p.level,tiers(tier.level),sheet,"purifier-dialog");
    dialog.dataset.tier=tier.level;
    dialog.dataset.waterState=waterSignature(p);
  }
  const waterSignature = p => [p.level,p.ready,Math.ceil(p.remaining*60),state.water].join("|");
  function focusSite(key) {
    closeDialog(false);
    if (typeof setManorArea === "function") setManorArea(key === "workshop" ? "bay" : "garden");
    document.getElementById(`${key}Spot`)?.focus({ preventScroll: true });
  }
  function cards() {
    const card = ({ key, def = config(key), ...data }) => ({ key, def, ...data });
    const use = (key, text) => `<button type="button" class="wood main" data-action="facility-open" data-origin="shop" data-facility="${key}">${text}</button>`;
    const workshop = M.workshopStatus(state);
    const hive = M.beehiveStatus(state);
    const compost = M.composterStatus(state);
    const water = M.purifierStatus(state);
    const { craftHours, craftMax, pollinationDailyLimit } = M.FACILITY_RULES;
    const { residuePerBatch, levels: compostLevels } = M.COMPOST_RULES;
    const firstPurifierTier = R.purifierLevels[0];
    const canCollectWater = water.ready > 0 && state.water < R.waterCap;
    const fertilizer = M.FERT[compost.fertilizer];

    return [
      card({
        key: "workshop", owned: workshop.owned, illustration: art("workshop", false, 1, "workshop-states-r53.webp"),
        metric: `${craftHours} 小时 / 批`, description: `作物和普通鱼饵研制，每批 1–${craftMax} 份`,
        status: workshop.phase === "ready" ? "成品待领取" : workshop.phase === "crafting" ? `还需 ${craftClock(workshop.remaining)}` : "工坊空闲",
        ready: workshop.phase === "ready", primary: use("workshop", "使用工坊"),
      }),
      card({
        key: "beehive", owned: hive.owned, illustration: hiveArt(),
        metric: `每天可授粉 ${pollinationDailyLimit} 次`, description: "每株一次，下一轮多收 1 份",
        status: `花粉 ${hive.pollen} / ${hive.capacity} 份${hive.pollinationsRemaining ? "" : " · 今日授粉已用完"}`,
        primary: use("beehive", "使用蜂箱"),
      }),
      card({
        key: "composter", owned: compost.owned, level: compost.level, illustration: compostArt("idle", compost.level),
        metric: `${fertilizer.name} · −${fertilizer.hours} 小时`,
        description: `${residuePerBatch} 份残枝换 1 份 · ${compostLevels[compost.level] ? "可升级肥料品质" : "已达最高品质"}`,
        status: compost.stock ? `${compost.stock} 份肥料可领` : compost.remaining ? `还需 ${craftClock(compost.remaining)}` : `残枝 ${compost.residue} / ${residuePerBatch} 份`,
        ready: !!compost.stock,
        primary: use("composter", "使用堆肥箱"),
      }),
      card({
        key: "purifier", def: { name: "海水过滤器", cost: R.purifierCost, gardenLevel: firstPurifierTier.gardenLevel },
        owned: water.owned, level: water.level, illustration: purifierArt(water.level || 1),
        metric: `每天 ${water.daily || firstPurifierTier.water} 滴`,
        description: R.purifierLevels[water.level] ? "可用积分和水族材料升级" : "已升至最高等级",
        status: water.remaining ? `首次产水还需 ${craftClock(water.remaining)}`
          : water.ready ? `${water.ready} 滴待领${canCollectWater ? "" : " · 水桶已满"}` : "今日清水已领完",
        ready: canCollectWater,
        primary: `<button type="button" class="wood main" data-action="facility-open" data-origin="shop" data-facility="purifier">${canCollectWater ? "去收水" : "查看产水"}</button>`,
      }),
    ];
  }
  function compostRecipe(c) {
    const {residuePerBatch} = M.COMPOST_RULES;
    return `<div class="compost-recipe">
      <div>${img("composter-residue-r64.webp","farm-icon")}<strong>${residuePerBatch} 份残枝</strong></div>
      <span>${c.hours} 小时<b>→</b></span>
      <div>${FarmArt.fertilizer(c.fertilizer)}<strong>${M.FERT[c.fertilizer].name} ×1</strong></div>
    </div>`;
  }
  function composterDialog(origin=detailOrigin) {
    detailOrigin = origin;
    const c=M.composterStatus(state), def=config("composter"), rules=M.COMPOST_RULES, f=M.FERT[c.fertilizer];
    const rows = [["sprout","每份催熟",`${f.hours} 小时`],["crate","暂存肥料",`${c.stock} / ${c.storage} 份`]];
    let heading, note, actions;
    if (!c.owned) {
      const locked = M.level(state) < def.gardenLevel;
      heading = locked ? `当前 Lv.${M.level(state)} · 未解锁` : "等待建造";
      rows.push(["house","建造条件",`庄园 Lv.${def.gardenLevel}`],["coin","建造费用",`${def.cost} 积分`]);
      note = "每株作物最后一次采收留下 1 份残枝，凑齐后自动堆肥。提前铲除没有残枝。";
      actions = origin==="scene" ? go("facility-shop","前往商店","house")
        : go("facility-build",locked ? "等级不足" : state.wallet<def.cost ? "积分不足" : `建造 · ${def.cost} 积分`,"build",
          locked || state.wallet<def.cost,'data-facility="composter"');
    } else {
      const full = c.stock >= c.storage;
      heading = `Lv.${c.level} · ${full ? "肥料已满" : c.remaining ? "堆肥中" : c.stock ? "肥料待领取" : "等待残枝"}`;
      rows.push(["sprout","待用残枝",`${c.residue} 份`]);
      if (c.remaining) rows.push(["clock","本批剩余",`<span data-compost-clock>${clockTime(c.remaining)}</span>`]);
      const stored = Object.entries(c.stored).filter(([,n])=>n>0).map(([key,n])=>`${M.FERT[key].name} ×${n}`).join("、");
      note = [stored,full ? "暂存已满，领取后可继续堆肥。" : c.remaining ? "本批残枝已投入，完成后自动入库。" :
        `还差 ${rules.residuePerBatch-c.residue} 份残枝。完成最后一轮采收可得 1 份，提前铲除没有残枝。`].filter(Boolean).join("<br>");
      actions = go("compost-collect",c.stock ? `领取 ${c.stock} 份肥料` : "暂无可领肥料","crate",!c.stock);
      if (rules.levels[c.level]) actions = `<div class="machine-actions"><button type="button" data-action="compost-upgrade">查看升级</button>${actions}</div>`;
    }
    const dialog=studio("composter",c.level,compostRecipe(c),cap(heading)+facts(rows)+`<p>${note}</p>`+actions,"facility-detail-dialog");
    dialog.dataset.compostSignature = compostSignature(c);
  }
  function compostUpgradeDialog() {
    const c=M.composterStatus(state),tier=M.COMPOST_RULES.levels[c.level];
    if(!c.owned||!tier)return composterDialog();
    const plan={level:c.level+1,cost:tier.cost},locked=M.level(state)<tier.gardenLevel,short=state.wallet<tier.cost;
    const f=M.FERT[c.fertilizer],next=M.FERT[tier.fertilizer];
    pendingCompostUpgrade={session:state,plan};
    const rows = [["sprout","肥料品质",`${f.name} → ${next.name}`],["clock","每份催熟",`${f.hours} → ${next.hours} 小时`],
      ["house","庄园等级",`Lv.${M.level(state)} / Lv.${tier.gardenLevel}`],["coin","升级费用",`${plan.cost} 积分`]];
    const button = go("compost-upgrade-confirm",locked ? "等级不足" : short ? `还差 ${plan.cost-state.wallet} 积分` : `确认升级 · ${plan.cost} 积分`,"build",locked||short);
    studio("composter",c.level,compostRecipe(c),cap(`升级至 Lv.${plan.level}`)+facts(rows)+
      `<p>每 ${c.hours} 小时产 1 份，最多暂存 ${c.storage} 份。已堆好的肥料保留原品质，本批完成时间不变。</p>`+
      withBack(button,"compost-back"),"composter-upgrade-dialog");
  }
  function buildDialog(key) {
    const def = config(key);if (!def || state[key]) return;
    const locked = M.level(state) < def.gardenLevel,short = Math.max(0, def.cost - state.wallet);
    pendingBuild = { key, session: state };
    if (key === "composter") {
      const c = M.composterStatus(state);
      const rows = [["coin","建造费用",`${def.cost} 积分`],["pouch","建造后剩余",short ? `还差 ${short} 积分` : `${state.wallet-def.cost} 积分`]];
      const confirm = go("facility-build-confirm", "确认建造", "build", locked || short > 0);
      studio(key, 0, compostRecipe(c), cap("确认建造堆肥箱？") + facts(rows) +
        "<p>限建 1 台，建成后永久拥有。<br>从下一次完成采收起，自动收集残枝。</p>" +
        withBack(confirm, "compost-back"), "facility-build-dialog");
      return;
    }
    const preview = key === "beehive" ? hiveArt() : art(key);
    showDialog(`建造${def.name}`, "每种限建一台，建成后永久拥有。",
    `<div class="facility-build-preview">${preview}<p>${key === "workshop" ? "用小番茄或生菜和普通鱼饵，制作更易遇见指定类别的鱼饵。" : `放入${Object.keys(M.FACILITY_RULES.flowerPollen).map(k=>M.CROPS[k].name).join("、")}补充花粉，选择生长中的作物授粉。`}</p></div><div class="facility-build-conditions"><span class="${locked ? "unmet" : "met"}">${locked ? "◇" : "✓"} 庄园 Lv.${def.gardenLevel} · 当前 Lv.${M.level(state)}</span><span class="${short ? "unmet" : "met"}">${short ? "◇" : "✓"} ${def.cost} 积分 · 当前 ${state.wallet}${short ? `，还差 ${short}` : ""}</span></div>`,
    `<button class="button" data-action="facility-shop">返回商店</button><button class="button primary" data-action="facility-build-confirm" ${locked || short ? "disabled" : ""}>${preview}建造 · ${def.cost} 积分</button>`, false, "facility-build-dialog");
    $("#dialog").dataset.facility = key;
    if (key === "beehive") $("#dialog").classList.add("facility-panel");
  }
  // The local selection and receipt are presentation only. Stock, job identity and
  // the two-hour deadline always come from the synchronized manor snapshot.
  let workshopDetails = null, refill = false, receipt = null;
  const baitRecipe = kind => kind === "bait" ? "corn" : kind === "rainbow" ? "rainbowcorn" : kind;
  function baitInfo(kind) {
    const key = baitRecipe(kind);
    return { name: baitName(key), count: baitCount(key), art: itemArt(key) };
  }
  function openBaitRecipe(kind) {
    enterWorkshop("bait", baitRecipe(kind));
  }
  function enterWorkshop(origin, crop, details = null) {
    workshopOrigin = origin;
    workshopDetails = details;
    refill = false;
    receipt = null;
    basicRecipe = crop === "rainbowcorn" ? crop : "corn";
    basicCount = batch = 1;
    if (M.BAIT_RECIPES[crop]) recipe = crop;
    workshopPane = crop ? (basic(crop) ? "manual" : "targeted") :
      M.workshopStatus(state).phase === "idle" ? "manual" : "targeted";
    workshopDialog();
  }
  function returnFromWorkshop() {
    if (workshopOrigin === "bag") FarmUI.bagDialog("crops");
    else if (workshopOrigin === "shop") FarmUI.shopDialog("facilities");
    else if (workshopOrigin === "bait") baitDialog(workshopPane === "manual" ? basicRecipe === "corn" ? "bait" : "rainbow" : recipe);
    else closeDialog();
  }
  const basic = key => key === "corn" || key === "rainbowcorn";
  const baitName = key => basic(key) ? key === "corn" ? "普通鱼饵" : "彩虹鱼饵" : M.BAIT_RECIPES[key].name;
  const baitCount = key => (basic(key) ? state[M.CROPS[key].bait] : state.craftedBait?.[key]) || 0;
  const baitHint = key => basic(key) ? key === "corn" ? "海湾垂钓" : "下一竿必上钩" : "偏向" + M.BAIT_RECIPES[key].preference;
  const itemArt = key => {
    const visual = basic(key) ? `<img src="knowledge-garden-v19/incoming/farm-r2/sprites/icon-bait${key === "corn" ? "" : "-rainbow"}.webp" alt="" draggable="false">` : baitArt(key);
    return `<span class="item">${visual}</span>`;
  };
  const workshopTitle = title => `<h3 class="caption">${title}</h3>`;
  const sparks = '<i class="spark"></i><i class="spark two"></i>';
  const primary = (action, label, extra = "", attributes = "", style = "") =>
    `<button type="button" class="go ${style}" data-action="${action}" ${attributes}><strong>${label}</strong>${extra}</button>`;
  function workshopStudio(w, manual, selected) {
    const locked = !w.owned;
    const tabs = [["manual","基础手作","bait"],["targeted","定向研制",locked ? "lock" : "build"]].map(([key, label, icon]) =>
      `<button type="button" class="${key === "targeted" && manual && w.phase === "ready" ? "alert" : ""}" data-action="workshop-pane" data-pane="${key}" aria-pressed="${key === workshopPane}">${FarmArt.ui(icon)}${label}</button>`).join("");
    const choices = (manual ? ["corn","rainbowcorn"] : Object.keys(M.BAIT_RECIPES)).map(key =>
      `<button type="button" class="choice" data-action="${manual ? "manual-recipe" : "craft-recipe"}" data-recipe="${key}" aria-pressed="${key === selected && (manual || !locked)}" ${workshopDetails || !manual && w.phase !== "idle" ? "disabled" : ""}>
        ${itemArt(key)}<strong>${baitName(key)}</strong><small>${baitHint(key)}</small></button>`).join("");
    const illustration = locked ? `<div class="cover">${art("workshop",true,1,"workshop-states-r53.webp")}</div>`
      : '<div class="mill"><i></i><i></i><i></i></div>';
    return `<div class="studio ${locked ? "sealed" : w.phase === "crafting" ? "brewing" : ""}">
      <div class="vista" aria-hidden="true">${illustration}</div>
      <div class="workshop-tabs" aria-label="制作分类">${tabs}</div><div class="rail">${choices}</div></div>`;
  }
  function workshopFacts(w) {
    const { gardenLevel, cost } = config("workshop"), { craftHours, craftMax } = M.FACILITY_RULES;
    const level = M.level(state), short = cost - state.wallet;
    const locked = level < gardenLevel;
    const rows = [["clock","研制时间",craftHours+" 小时 / 批"],["crate","每批产出","1–"+craftMax+" 份"],
      ["coin","建造费用",cost+" 积分"],["house","建造条件","Lv."+gardenLevel+" · 限建 1 台"]];
    const note = w.owned ? Object.values(M.BAIT_RECIPES).map(r => `普通鱼饵加${M.CROPS[r.crop].name}，更易钓到${r.preference}。`).join("<br>")
      : (locked ? `当前 Lv.${level}，升至 Lv.${gardenLevel} 可建造。` : short > 0 ? `还差 ${short} 积分即可建造。` : "建成后可研制定向鱼饵。") + "<br>基础手作免费，无需建造。";
    const action = w.owned ? primary("workshop-resume",workshopDetails === "shop" ? "使用工坊" : "返回工坊",FarmArt.ui("back")) : workshopOrigin === "shop"
      ? primary("facility-build","建造 · "+cost+" 积分","",`data-facility="workshop" ${locked || short > 0 ? "disabled" : ""}`)
      : primary("facility-shop","前往商店",FarmArt.ui("house"));
    return workshopTitle(w.owned ? "诱饵工坊 · 已建成" : locked ? "定向研制 · 未解锁" : "定向研制 · 待建造") +
      `<div class="facts">${rows.map(([icon,label,value])=>`<div>${FarmArt.ui(icon)}${label}<b>${value}</b></div>`).join("")}</div><p class="footnote">${note}</p>${action}`;
  }
  function workshopQuote(manual, key) {
    const {craftMax, craftHours} = M.FACILITY_RULES;
    const crop = manual ? key : M.BAIT_RECIPES[key].crop;
    const stock = state.crops[crop] || 0;
    const max = manual ? Math.max(1, Math.min(99, stock)) : craftMax;
    if (manual) basicCount = Math.min(basicCount, max);
    const n = manual ? basicCount : batch;
    const ready = manual ? stock >= n : M.craftQuote(state,key,n).ready;
    const shortBait = !manual && state.bait < n;
    const canRefill = shortBait && stock >= n && state.crops.corn > 0;
    const slot = (visual, name, available, output = false) => {
      const short = !output && available < n;
      return `<div class="supply${output ? " product" : short ? " missing" : ""}">
        <div class="platter">${output ? sparks : ""}${visual}<b>×${n}</b></div>
        <strong>${name}</strong><small>${output ? "已有 "+available+" 份" : short ? "还差 "+(n-available)+" 份" : "库存 "+available}</small></div>`;
    };
    const quantity = manual ? "manual-quantity" : "craft-quantity";
    const hint = ready ? manual ? "1 份作物做 1 份鱼饵" : `每批 1–${craftMax} 份` : canRefill ? "可用玉米补充鱼饵"
      : stock && (!shortBait || state.bait) ? "可减少制作数量" : "去菜园种植并收获";
    const time = manual ? "免费" : FarmArt.ui("clock")+craftHours+" 小时";
    const action = ready ? primary(manual ? "manual-craft" : "craft-start",manual ? "立即制作" : "开始制作",`<span class="time">${time}</span>`)
      : canRefill ? primary("workshop-refill","去做普通鱼饵",FarmArt.ui("bait"),"","alt")
      : primary("none",(shortBait ? stock < n ? "材料" : "普通鱼饵" : M.CROPS[crop].name)+"不足","","disabled");
    return `${workshopTitle(manual ? "手作配方" : "本批配方")}
      <div class="lineup">
        ${manual ? "" : slot(itemArt("corn"),baitName("corn"),state.bait)+'<i class="operator" aria-label="加"></i>'}
        ${slot(`<span class="item crop">${FarmArt.icon(crop)}</span>`,M.CROPS[crop].name,stock)}
        <i class="operator arrow" aria-label="做成"></i>${slot(itemArt(key),baitName(key),baitCount(key),true)}
      </div>
      <div class="step-row"><div class="label">制作数量<small class="${ready ? "" : "missing"}">${hint}</small></div>
        <div class="counter"><button type="button" aria-label="减少一份" data-action="${quantity}" data-count="${n-1}" ${n<=1?"disabled":""}></button>
          <b aria-live="polite">${n}</b><button type="button" class="add" aria-label="增加一份" data-action="${quantity}" data-count="${n+1}" ${n>=max?"disabled":""}></button></div></div>${action}`;
  }
  function workshopResult(w) {
    const {recipe:key,count} = receipt || w.job;
    const working = !receipt && w.phase === "crafting";
    const title = receipt ? "已收进鱼饵箱" : working ? "正在研制" : "研制完成";
    const note = receipt ? `鱼饵箱里共有 ${baitCount(key)} 份` : working ? "离开工坊后，研制仍会继续。" : "成品会留在工坊，等你来收。";
    const bar = working ? `<div class="craft-progress" role="progressbar" aria-label="鱼饵制作进度" aria-valuemin="0" aria-valuemax="100"><i></i></div><strong data-craft-clock></strong>` : `<strong>${baitHint(key)}</strong>`;
    const back = workshopOrigin === "bait" ? "返回鱼饵箱" : workshopOrigin === "bag" ? "返回背包" : workshopOrigin === "shop" ? "返回商店" : "回到庄园";
    const action = receipt ? primary("workshop-continue",refill ? "返回定向研制" : "继续制作") : working ? primary("workshop-back",back,FarmArt.ui("back"),"","alt")
      : primary("craft-collect","收进鱼饵箱",`<span class="item chest">${img("bait-box-r57.webp")}</span>`,`data-job="${w.job.id}"`);
    return `${workshopTitle(title)}<div class="reveal"><div class="trophy">${sparks}${itemArt(key)}</div>
      <h4 role="status">${baitName(key)} ${receipt ? "+" : "×"}${count}</h4></div><div class="status">${bar}<p>${note}</p></div>${action}`;
  }
  function workshopDialog() {
    const w = M.workshopStatus(state), manual = workshopPane === "manual";
    const key = manual ? basicRecipe : w.job?.recipe || recipe;
    const facts = workshopDetails || !manual && !w.owned;
    const sheet = facts ? workshopFacts(w) : receipt || !manual && w.job ? workshopResult(w) : workshopQuote(manual,key);
    const focused = document.activeElement;
    const restore = focused?.closest(".workshop-dialog") ? focused.dataset.action : null;
    showDialog(workshopDetails ? "设施详情" : "诱饵工坊", "",
      `<div class="inner">${workshopStudio(w,manual,key)}<section class="paper"><div class="sheet">${sheet}</div></section></div>`, "",false,"workshop-dialog");
    const dialog = $("#dialog");
    dialog.dataset.workshopPane = workshopPane;
    dialog.dataset.craftPhase = w.phase;
    const head = dialog.querySelector(".dialog-head");
    head.querySelector(".info")?.remove();
    if (!facts || workshopDetails === "workshop") {
      const label = workshopDetails ? "返回工坊" : "设施详情";
      head.insertAdjacentHTML("beforeend",`<button class="info" type="button" aria-label="${label}" data-action="${workshopDetails ? "workshop-resume" : "workshop-detail"}">${FarmArt.ui(workshopDetails?"back":"receipt")}<span>${label}</span></button>`);
    }
    const close = head.querySelector(".dialog-close");
    close.dataset.action = workshopDetails === "workshop" ? "workshop-resume" : workshopOrigin === "scene" ? "close" : "workshop-back";
    close.setAttribute("aria-label",workshopDetails === "workshop" ? "返回工坊" : workshopOrigin === "bait" ? "返回鱼饵箱" : workshopOrigin === "bag" ? "返回背包" : workshopOrigin === "shop" ? "返回商店" : "关闭工坊");
    if (!facts && !manual && !receipt && w.phase === "crafting") updateWorkshopClock(dialog,w);
    if (restore && !focused.isConnected) {
      const control = dialog.querySelector(".counter "+(focused.classList.contains("add")?".add":"button:not(.add)")+":enabled");
      const next = focused.closest(".counter") ? control || dialog.querySelector(".counter button:enabled") :
        dialog.querySelector(`[data-action="${restore}"][aria-pressed="true"], .info[data-action="${restore}"]`);
      (next || dialog.querySelector(".go:enabled") || close).focus({preventScroll:true});
    }
  }
  function updateWorkshopClock(dialog,w) {
    const clock = dialog.querySelector("[data-craft-clock]");
    if (!clock) return;
    clock.textContent = "还需 " + clockTime(w.remaining);
    const percent = Math.round(100 * Math.max(0, Math.min(1, 1 - w.remaining / (w.job.readyAt - w.job.started))));
    const bar = dialog.querySelector(".craft-progress");
    bar.querySelector("i").style.width = percent + "%";
    bar.setAttribute("aria-valuenow",String(percent));
  }
  // Keep flights inside the modal. The scene's FX layer is hidden while dialogs are open.
  function workshopFlight(collect) {
    if (!GardenFX.enabled()) return;
    const dialog = $("#dialog"), box = dialog.getBoundingClientRect();
    const dest = dialog.querySelector(collect ? ".chest" : ".product .item")?.getBoundingClientRect();
    if (!dest) return;
    dialog.querySelectorAll(collect ? ".trophy .item" : ".supply:not(.product) .item").forEach(source=>{
      const a = source.getBoundingClientRect(), ghost = source.cloneNode(true);
      const dx = dest.left + dest.width/2 - a.left - a.width/2, dy = dest.top + dest.height/2 - a.top - a.height/2;
      ghost.classList.add("flying");
      Object.assign(ghost.style,{left:a.left-box.left+"px",top:a.top-box.top+"px",width:a.width+"px",height:a.height+"px"});
      dialog.append(ghost);
      ghost.animate([{transform:"none"},{transform:`translate(${dx*.5}px,${dy*.5-a.height*.6}px) scale(.8)`},
        {transform:`translate(${dx}px,${dy}px) scale(.25)`,opacity:0}],{duration:390,easing:"ease-in"}).finished.then(()=>ghost.remove(),()=>ghost.remove());
    });
  }
  async function makeBait(action, button) {
    const manual = action === "manual-craft", collect = action === "craft-collect";
    if (!button.closest(".workshop-dialog") || manual !== (workshopPane === "manual")) return;
    const key = manual ? basicRecipe : recipe, count = manual ? basicCount : batch;
    button.disabled = true;
    try {
      const result = await (manual ? M.convertBait(state,key,count) : collect ? M.collectCraft(state,Number(button.dataset.job)) : M.startCraft(state,key,count));
      const active = button.isConnected && !$("#modal").hidden;
      if (active && result) {
        workshopFlight(collect);
        receipt = manual ? {recipe:key,count} : collect ? result : null;
        if (collect) {recipe = result.recipe;batch = 1;}
        if (manual) basicCount = 1;
      }
      update();
      if (active && button.isConnected) workshopDialog();
      if (!result) toast("材料或工坊状态已变化，请重新选择");
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }
  const pollenCells = (pollen, capacity) => `<div class="pollen-tray" aria-hidden="true">${Array.from({ length: capacity }, (_, i) => `<i${i < pollen ? ' class="filled"' : ""}></i>`).join("")}</div>`;
  function beeSignature() {const b = M.beehiveStatus(state);return [b.pollen, b.pollinationsRemaining, M.pollinationTargets(state).join(",")].join("|");}
  function beehiveDialog() {
    const b=M.beehiveStatus(state);
    if (!b.owned) return detailDialog("beehive");
    const targets=M.pollinationTargets(state);
    if (!targets.includes(target)) target=targets[0]??null;
    const plot=target===null?null:state.plots[target];
    const choices=state.plots.map((p,i)=>{
      if (!p?.crop || (!p.pollinationPending && !targets.includes(i))) return "";
      const crop=state.plots[i].crop;
      return `<button type="button" class="choice pollination-target" data-action="hive-target" data-plot="${i}" aria-pressed="${i===target}" ${p.pollinationPending?"disabled":""}>
        <span class="item">${FarmArt.cropPreview(crop,M.growthStage(state,i))}</span><strong>${M.CROPS[crop].name}</strong><small>第 ${i+1} 块地</small>
        ${p.pollinationPending?'<span class="pollen-bonus" aria-label="下轮收获加一">+1</span>':""}</button>`;
    }).join("");
    const left=b.pollinationsRemaining;
    const description=left?`今天还能授粉 ${left} 次 · 每株限一次`:"今日授粉次数已用完";
    const hint=!plot&&choices?"已授粉的作物下一轮多收 1 份。":!plot?`给${M.FACILITY_RULES.pollinationCrops.map(k=>M.CROPS[k].name).join("、")}浇水后，可在生长期间授粉。`:
      !left?"明日恢复授粉机会。":!b.pollen?"花粉不足，请先补充。":"消耗 1 份花粉，下一轮多收 1 份。";
    const action=!plot||!left?go("facility-focus","回到菜园","back",false,'data-facility="beehive"'):!b.pollen?go("hive-refill","补充花粉","pollen"):
      go("hive-pollinate",`给第 ${target+1} 块地授粉`,"sprout",false,`data-plot="${target}" data-planted="${plot.planted}" data-crop="${plot.crop}"`);
    const sheet=cap(!plot&&choices?"已授粉作物":"选择授粉作物")+`<p>${description}</p><div class="machine-options">${choices||"<strong>暂无可授粉的作物</strong>"}</div><p>${hint}</p>${action}`;
    studio("beehive",1,pollenRail(b,false),sheet,"beehive-dialog").dataset.hiveSignature=beeSignature();
  }
  function refillDialog() {
    const b=M.beehiveStatus(state);
    if (!b.owned) return detailDialog("beehive");
    const space=b.capacity-b.pollen,inputs=Object.entries(M.FACILITY_RULES.flowerPollen);
    const usable=([k,n])=>state.crops[k]>0&&n<=space;
    if (!inputs.some(pair=>pair[0]===flower&&usable(pair))) flower=inputs.find(usable)?.[0]??"";
    const choices=inputs.map(([k,n])=>{
      const stock=state.crops[k]||0,reason=!stock?"花束不足":n>space?`需 ${n} 格空位`:"";
      return `<button type="button" class="choice pollen-refill" data-action="hive-flower" data-crop="${k}" aria-pressed="${k===flower}" ${reason?"disabled":""}>
        <span class="item">${FarmArt.icon(k)}</span><strong>${M.CROPS[k].name}</strong><small>${reason||`花粉 +${n}`}</small></button>`;
    }).join("");
    const sheet=cap("补充花粉")+`<p>花粉仓还可存 ${space} 份</p><div class="machine-options">${choices}</div>
      <p>${flower?`库存 ${state.crops[flower]} 束 · 1 束换 ${M.FACILITY_RULES.flowerPollen[flower]} 份花粉`:"空间不足时不会消耗花束。"}</p>`+
      go("hive-refill-confirm",flower?`放入 1 束${M.CROPS[flower].name}`:"暂无可用花束","pollen",!flower);
    studio("beehive",1,pollenRail(b,true),sheet,"hive-refill-dialog").dataset.hiveSignature=
      `${b.pollen}|${inputs.map(([k])=>state.crops[k]||0)}`;
  }
  function upgradeDialog() {
    const plan=M.purifierUpgradePlan(state,FISH);
    if (!plan) return purifierDialog();
    pendingUpgrade={session:state,plan};
    const counts={},ordinal={},ids=new Set(plan.eligible);
    state.fish.forEach(f=>counts[f.kind]=(counts[f.kind]||0)+1);
    const options=state.fish.filter(f=>ids.has(f.id)).sort((a,b)=>counts[b.kind]-counts[a.kind]||a.id-b.id).map(f=>{
      ordinal[f.kind]=(ordinal[f.kind]||0)+1;
      return `<button type="button" class="choice upgrade-creature" data-action="upgrade-material" data-fish="${f.id}" aria-pressed="false">
        <span class="item">${fishArt(f.kind)}</span><strong>${FISH[f.kind].name}</strong>${counts[f.kind]>1?`<small>重复伙伴 · 第 ${ordinal[f.kind]} 只</small>`:""}</button>`;
    }).join("");
    const hint=state.wallet<plan.cost?`还差 ${plan.cost-state.wallet} 积分。`:"";
    const sheet=cap(`升级至 Lv.${plan.level}`)+`<p>已选 <span data-selected-count>0</span> / ${plan.required} 只${plan.quality}海水底栖水族</p>
      <div class="machine-options materials">${options||"<strong>暂无可用水族，可先去海钓收集。</strong>"}</div>
      <p class="cost-hint">${hint}确认后消耗所选水族，保留图鉴记录。</p>`+
      withBack(go("upgrade-confirm",`确认升级 · ${plan.cost} 积分`,"",!plan.ready),"upgrade-back");
    const dialog=studio("purifier",plan.level-1,tiers(plan.level),sheet,"purifier-upgrade-dialog");
    dialog.dataset.tier=plan.level;
  }
  // 先让新等级及产量生效。旧设备只是短暂的装饰，切页或关闭不会留下延时业务回调。
  function celebrateUpgrade(oldArt, materials, to, delta) {
    if (!to||!GardenFX.enabled()) return;
    const delay=materials.length?560:240;
    materials.forEach(({rect,markup},i)=>GardenFX.flyTo(rect,to,markup,{panel:true,delay:i*58,lift:54,duration:410,size:46}));
    const next=to.firstElementChild;
    const old=document.createElement("div");
    old.className="machine-before";
    old.innerHTML=FarmArt.html(oldArt);
    to.append(old);
    old.animate([{scale:"1"},{scale:"1.08",offset:.68},{scale:".82",opacity:0}],
      {duration:delay+80,easing:"ease-in",fill:"both"}).finished.catch(()=>{}).then(()=>old.remove());
    GardenFX.pop(next,delay);
    const sparkle=document.createElement("div");
    sparkle.className="machine-flare";
    sparkle.textContent=delta;
    to.append(sparkle);
    sparkle.animate([{opacity:0,scale:".6"},{opacity:1,scale:"1.1",offset:.23},{opacity:1,scale:"1",offset:.8},{opacity:0,translate:"0 -40%"}],
      {duration:1300,delay,fill:"both"}).finished.catch(()=>{}).then(()=>sparkle.remove());
    document.querySelectorAll("#dialog .water-drops .game-icon").forEach((drop,i)=>GardenFX.pop(drop,delay+40*i));
    GardenFX.burst(to,{panel:true,count:13,spread:85,delay});
  }
  function machineHome() {
    if ($("#dialog").dataset.facility==="purifier") purifierDialog();else beehiveDialog();
  }
  function refreshClocks() {
    const dialog = document.getElementById("dialog");if (!dialog || document.getElementById("modal").hidden) return;
    if (dialog.dataset.family === "workshop-dialog") {
      const status = M.workshopStatus(state);
      if (dialog.dataset.craftPhase !== status.phase) return workshopDialog();
      if (status.phase === "crafting") updateWorkshopClock(dialog,status);
    }
    if(dialog.dataset.family==="facility-detail-dialog"&&dialog.dataset.facility==="composter") {
      const c=M.composterStatus(state),signature=compostSignature(c);
      if(dialog.dataset.compostSignature!==signature)return composterDialog();
      const clock=dialog.querySelector("[data-compost-clock]");if(clock)clock.textContent=clockTime(c.remaining);
    }
    if (dialog.dataset.family==="purifier-dialog" && dialog.dataset.waterState!==waterSignature(M.purifierStatus(state))) {
      purifierDialog(+dialog.dataset.tier);
    }
    if (dialog.dataset.family === "beehive-dialog" && dialog.dataset.hiveSignature !== beeSignature()) beehiveDialog();
    if (dialog.dataset.family === "hive-refill-dialog") {
      const b = M.beehiveStatus(state),sig = `${b.pollen}|${Object.keys(M.FACILITY_RULES.flowerPollen).map((k) => state.crops[k] || 0)}`;
      if (sig !== dialog.dataset.hiveSignature) refillDialog();
    }
  }
  function back() {
    const family = $("#dialog").dataset.family;
    if (family === "workshop-dialog" && workshopDetails === "workshop") {workshopDetails = null;workshopDialog();return true;}
    if (family === "workshop-dialog" && workshopOrigin !== "scene") {returnFromWorkshop();return true;}
    if (family === "composter-upgrade-dialog" || (family === "facility-build-dialog" && $("#dialog").dataset.facility === "composter")) {
      pendingBuild = pendingCompostUpgrade = null;
      composterDialog();
      return true;
    }
    if (family === "hive-refill-dialog") {beehiveDialog();return true;}
    if (family === "facility-detail-dialog") {if (detailOrigin === "shop") FarmUI.shopDialog("facilities");else closeDialog();return true;}
    if (family === "purifier-upgrade-dialog") {purifierDialog(+$("#dialog").dataset.tier);return true;}
    if (family === "purifier-dialog" && +$("#dialog").dataset.tier!==M.purifierStatus(state).level) {purifierDialog();return true;}
    if (["beehive-dialog","purifier-dialog"].includes(family) && detailOrigin==="shop") {FarmUI.shopDialog("facilities");return true;}
    if (family === "facility-build-dialog") {FarmUI.shopDialog("facilities");return true;}
    return false;
  }
  // 请求失败时允许原地重试。只有成功返回后，调用方才更新画面并播放动效。
  async function submitFacility(button, perform) {
    button.disabled = true;
    try {return await perform();}
    finally {if (button.isConnected) button.disabled = false;}
  }
  async function handle(action, button) {
    switch (action) {
      case "facility-open":open(button.dataset.facility, button.dataset.origin || "scene");break;
      case "manual-open":enterWorkshop(button.dataset.origin || "scene",button.dataset.crop || "corn");break;
      case "workshop-detail":workshopDetails = "workshop";workshopDialog();break;
      case "workshop-resume":workshopDetails = null;workshopDialog();break;
      case "workshop-pane":
        workshopDetails = null;refill = false;receipt = null;
        workshopPane = button.dataset.pane === "targeted" ? "targeted" : "manual";
        workshopDialog();break;
      case "workshop-back":returnFromWorkshop();break;
      case "workshop-refill":
        refill = true;workshopPane = "manual";basicRecipe = "corn";
        basicCount = Math.max(1,batch-state.bait);workshopDialog();break;
      case "workshop-continue":
        if (refill) workshopPane = "targeted";
        receipt = null;refill = false;workshopDialog();break;
      case "manual-recipe":
        if (basic(button.dataset.recipe)) {basicRecipe = button.dataset.recipe;basicCount = 1;receipt = null;refill = false;}
        workshopDialog();break;
      case "manual-quantity":basicCount = Math.max(1,Math.min(99,Number(button.dataset.count)||1));workshopDialog();break;
      case "manual-craft":case "craft-start":case "craft-collect":await makeBait(action,button);break;
      case "machine-home":machineHome();break;
      case "machine-info":detailDialog($("#dialog").dataset.facility);break;
      case "purifier-tier":purifierDialog(+button.dataset.tier);break;
      case "upgrade-back":purifierDialog(+$("#dialog").dataset.tier);break;
      case "machine-collect":{
          const session=state;
          const reward=await submitFacility(button, () => M.claimPurifier(session));
          if (session!==state) break;
          const active=button.isConnected&&!$("#modal").hidden;
          update();
          if (!active) break;
          if (!reward) {purifierDialog();toast("水桶容量或待领清水已变化");break;}
          collectWaterFX(reward.water, true);
          announce(`已收取 ${reward.water} 滴清水，水桶现有 ${state.water} 滴`);
          break;
        }
      case "facility-detail":detailDialog(button.dataset.facility, button.dataset.origin || "shop");break;
      case "facility-focus":focusSite(button.dataset.facility);break;
      case "facility-shop": {
        const dialog = $("#dialog");
        FarmUI.shopDialog("facilities", dialog.dataset.family === "workshop-dialog" ? "workshop" : dialog.dataset.facility);
        break;
      }
      case "facility-build":buildDialog(button.dataset.facility);break;
      case "facility-build-confirm":{
          const pending = pendingBuild;pendingBuild = null;
          if (!pending || pending.session !== state || $("#dialog").dataset.family !== "facility-build-dialog") break;
          button.disabled = true;const ok = await M.buyFacility(state, pending.key);update();
          if (!ok) {FarmUI.shopDialog("facilities");toast("未建造，积分或解锁状态已变化");break;}
          focusSite(pending.key);const el = document.getElementById(`${pending.key}Spot`);el?.classList.add("just-built");
          setTimeout(() => el?.classList.remove("just-built"), 800);toast(`${config(pending.key).name}已建成 · 点击使用`);break;
        }
      case "compost-upgrade":compostUpgradeDialog();break;
      case "compost-back":back();break;
      case "compost-upgrade-confirm":{
          const pending=pendingCompostUpgrade;
          if(!pending||pending.session!==state||$("#dialog").dataset.family!=="composter-upgrade-dialog")break;
          const old=compostArt("idle",M.composterStatus(state).level);
          const ok=await submitFacility(button, () => M.upgradeComposter(state,pending.plan));
          if (pendingCompostUpgrade === pending) pendingCompostUpgrade = null;
          const active=button.isConnected&&!$("#modal").hidden;
          update();
          if (!active) break;
          composterDialog();
          if (!ok) {toast("未升级，积分或设备状态已变化");break;}
          const label=`Lv.${M.composterStatus(state).level} 品质提升`;
          celebrateUpgrade(old,[],$("#dialog .machine"),label);
          if (!GardenFX.enabled()) toast(label);
          announce(`堆肥箱 ${label}`);break;
        }
      case "compost-collect":{
          if($("#dialog").dataset.facility!=="composter")break;
          const from=$("#dialog .machine").getBoundingClientRect(), before={...state.fertilizers};
          const count=await submitFacility(button, () => M.collectCompost(state));
          const active=button.isConnected&&!$("#modal").hidden;
          update();
          if (!active) break;
          composterDialog();
          if (!count) {toast("肥料状态已变化，请稍后再试");break;}
          GardenFX.receiveFertilizers(from,before,state.fertilizers);
          announce(`收集了 ${count} 份催熟肥`);
          break;
        }
      case "craft-recipe":
        if (M.BAIT_RECIPES[button.dataset.recipe]) {recipe = button.dataset.recipe;batch = 1;receipt = null;}
        workshopDialog();break;
      case "craft-quantity":batch = Math.max(1,Math.min(M.FACILITY_RULES.craftMax,Number(button.dataset.count)||1));workshopDialog();break;
      case "hive-target":
        target = Number(button.dataset.plot);beehiveDialog();
        $("#dialog .pollination-target[aria-pressed=true]")?.focus({ preventScroll: true });break;
      case "hive-refill":refillDialog();break;
      case "hive-back":beehiveDialog();break;
      case "hive-flower":
        flower = button.dataset.crop;refillDialog();
        $("#dialog .pollen-refill[aria-pressed=true]")?.focus({ preventScroll: true });break;
      case "hive-refill-confirm":{
          const source=$("#dialog .pollen-refill[aria-pressed=true] .item")?.getBoundingClientRect(),key=flower;
          const amount=await submitFacility(button, () => M.refillPollen(state,key));
          const active=button.isConnected&&!$("#modal").hidden;
          if (active && amount) beehiveDialog();
          update();
          if (!active) break;
          if (!amount) {refillDialog();toast("花束或库存已变化，请重新选择");break;}
          const tray=$("#dialog .pollen-tray");
          GardenFX.flyTo(source,tray,FarmArt.icon(key),{panel:true,lift:48,duration:480});
          [...tray.querySelectorAll(".filled")].slice(-amount).forEach((cell,i)=>GardenFX.pop(cell,365+i*70));
          announce(`花粉 +${amount}，已收进蜂箱`);
          break;
        }
      case "hive-pollinate":{
          const i = Number(button.dataset.plot),p = state.plots[i];
          if (!p || p.planted !== Number(button.dataset.planted) || p.crop !== button.dataset.crop) {beehiveDialog();break;}
          const from=$("#dialog .machine").getBoundingClientRect();
          const ok=await submitFacility(button, () => M.pollinate(state,i));
          const active=button.isConnected&&!$("#modal").hidden;
          update();
          if (!active) break;
          if (!ok) {beehiveDialog();toast("授粉条件已变化，请重新选择");break;}
          const to=$(`#dialog .pollination-target[data-plot="${i}"] .item`);
          GardenFX.flyTo(from,to,beeArt(),{panel:true,size:34,lift:60,duration:490});
          GardenFX.burst(to,{panel:true,count:9,spread:40,delay:415});
          announce(`第 ${i+1} 块地授粉完成，下次收获多 1 份`);
          break;
        }
      case "purifier-upgrade":upgradeDialog();break;
      case "upgrade-material":{
          if (pendingUpgrade?.session !== state || pendingUpgrade.submitting) break;
          const { ids, level } = pendingUpgrade.plan, id = Number(button.dataset.fish);
          const selected = ids.includes(id) ? ids.filter(n => n !== id) : [...ids, id];
          const plan = M.purifierUpgradePlan(state, FISH, selected);
          if (!plan || plan.level !== level || !plan.eligible.includes(id)) {upgradeDialog();break;}
          pendingUpgrade.plan = plan;
          // 不重建水族图和滚动区域，保留连续点选时的焦点。
          button.setAttribute("aria-pressed", String(selected.includes(id)));
          $("#dialog [data-selected-count]").textContent = selected.length;
          $("#dialog [data-action=upgrade-confirm]").disabled = !plan.ready;
          if (Math.max(ids.length, selected.length) === plan.required) {
            for (const option of document.querySelectorAll("#dialog .upgrade-creature")) {
              option.disabled = selected.length >= plan.required && !selected.includes(+option.dataset.fish);
            }
          }
          GardenFX.bump(button.querySelector(".item"));break;
        }
      case "upgrade-confirm":{
          const pending = pendingUpgrade;
          if (!pending || pending.session !== state || $("#dialog").dataset.family !== "purifier-upgrade-dialog") break;
          const before=M.purifierStatus(state);
          const materials=GardenFX.enabled() ? [...document.querySelectorAll('#dialog .upgrade-creature[aria-pressed="true"] .item')]
            .map(el=>({rect:el.getBoundingClientRect(),markup:el.innerHTML})) : [];
          pending.submitting = true;
          let ok;
          try {ok=await submitFacility(button, () => M.upgradePurifier(state,pending.plan,FISH));}
          finally {pending.submitting = false;}
          const active=button.isConnected&&!$("#modal").hidden&&pending.session===state;
          update();
          if (!active) break;
          if (!ok) {upgradeDialog();toast("未升级，所选个体、积分或设备状态已变化");break;}
          const after=M.purifierStatus(state);
          purifierDialog();
          const label=`Lv.${after.level} · 每日产水 +${after.daily-before.daily} 滴`;
          celebrateUpgrade(purifierArt(before.level),materials,$("#dialog .machine"),label);
          if (!GardenFX.enabled()) toast(label);
          announce(label);break;
        }
      default:return false;
    }
    return true;
  }
  const stateKey = () => {
    const hive = M.beehiveStatus(state);
    return [M.workshopStatus(state).phase, hive.pollen, hive.pollinationsRemaining, compostSignature(M.composterStatus(state))].join("|");
  };
  const dismiss = () => {pendingBuild = null;pendingUpgrade = null;pendingCompostUpgrade = null;};
  return { mobileImages, art, sceneArt, nativeSceneArt, baitInfo, openBaitRecipe, baitArt, beeArt, purifierArt, sceneHTML, sync, compostFX, collectWaterFX, cards, open, handle, back, dismiss, refreshClocks, stateKey };
})();
