// 地块预览只读模型，照料动作使用与农具、蜂箱相同的结算入口。
const FarmCare = (() => {
  let view;
  const icon = key => FarmArt.ui(key);
  const btn = (action, label, attrs = "", cls = "") =>
    `<button type="button" class="${cls}" data-action="${action}" ${attrs}>${label}</button>`;
  const primary = (action, label, disabled = false, attrs = "") =>
    btn(action, label, (disabled ? "disabled " : "") + attrs, "care-main");
  const row = (left, right, cls = "care-row") => `<div class="${cls}"><b>${left}</b><span>${right}</span></div>`;
  const note = (art, title, hint) =>
    `<div class="care-note"><div>${art}</div><strong>${title}</strong><span>${hint}</span></div>`;
  const plotNo = i => `第 ${i+1} 块地`;
  const plus = p => p.pollinationPending ? 2 : 1;
  const stages = (c, again) => ["播种","发芽","幼苗",c.type === "multi" ? (again ? "再结果" : "开花") :
    c.type === "flower" ? "含苞" : "长大", c.type === "flower" ? "盛开" : "成熟"];

  // 选种和作物详情共用同一个画框。复收时保留五个阶段，不把已开花的植株退回幼苗。
  function display(i, key, stage, picking = false) {
    const p = state.plots[i], c = M.CROPS[key], names = stages(c, p.done);
    const finished = p.done >= c.harvests;
    const round = picking || c.harvests === 1 ? FarmUI.harvestRounds(c) :
      `第 ${Math.min(c.harvests, p.done+1)} / ${c.harvests} 轮`;
    const yieldText = picking ? "每块地用 1 包" : finished ? "留园观赏" :
      `<span>本轮预计收获</span>${FarmArt.icon(key)}<b>${c.name} × ${plus(p)}</b>${p.pollinationPending ? "<em>已授粉</em>" : ""}`;
    return `<div class="care-scenic">
      ${row(plotNo(i), round, "care-tags")}
      <div class="care-art">${picking ? FarmArt.packet(key) : FarmArt.cropPreview(key,stage)}</div>
      ${picking ? `<div class="care-seed-name"><strong>${c.name}</strong>首收 ${c.first}小时${c.every ? `<span>每 ${c.every}小时再收</span>` : ""}</div>` : ""}
      <div class="care-output">${yieldText}</div></div>
      <ol class="care-steps" aria-label="生长阶段">${names.map((name,j) =>
        `<li ${j === stage ? 'aria-current="step"' : ""}><div>${FarmArt.cropStage(key,j)}</div><b>${name}</b></li>`).join("")}</ol>`;
  }

  function feed(v) {
    const f = M.FERT[v.kind], stock = state.fertilizers[v.kind] || 0;
    const {max, used} = M.quoteFertilizer(state,v.i,v.kind,v.qty);
    v.qty = used || 1;
    const hasRoom = M.fertilizerRoom(state,v.i) > 0;
    const hasStock = Object.values(state.fertilizers).some(n => n > 0);
    const unavailable = !hasRoom ? "本轮施肥已达上限" :
      !stock ? (hasStock ? "请选择有库存的肥料" : "暂无肥料，可去养鱼舱收集") : "";
    const choice = Object.entries(M.FERT).map(([k,item]) => {
      const n = state.fertilizers[k] || 0;
      return btn("care-kind", FarmArt.fertilizer(k) + `<b>${item.hours < 1 ? item.hours*60+"分" : item.hours+"小时"}</b>`,
        `data-kind="${k}" aria-label="${item.name}，库存 ${n} 份" aria-pressed="${k === v.kind}"`, n ? "" : "depleted");
    }).join("");
    const step = (n, text, label, disabled) => btn("care-count",text,
      `data-step="${n}" aria-label="${label}" ${disabled ? "disabled" : ""}`);
    const available = used > 0;
    const body = `<div class="care-feed">${row(f.name, `库存 ${stock} 份`)}
      <div class="care-choice">${choice}</div>
      <div class="care-count"><span>使用数量</span>${step(-1,"−","减少一份",used<=1)}
      <b>${used}</b>${step(1,"+","增加一份",used>=max)}${step("max","最大","最多可用份数",used>=max)}</div>
      ${row(unavailable,"","care-estimate")}</div>`;
    return [body, !hasStock && hasRoom
      ? primary("farm","去养鱼舱") : primary("care-apply",available ? FarmArt.fertilizer(v.kind)+`<span class="care-apply-label">施肥 · ${used} 份</span>` : hasRoom ? "库存不足" : "已达上限",!available)];
  }

  function pollen(v,p) {
    const h = M.beehiveStatus(state);
    const title = p.pollinationPending ? "本轮将多收 1 份" : p.pollinated ? "这株已授过粉" : "本轮收获 1 份 → 2 份";
    const body = note(FarmFacilities.beeArt() + " → " + FarmArt.icon(v.key),title,
      !h.owned ? "建造花园蜂箱后，可用花粉增加收成。" : "每株只能授粉一次，下次收获生效。") +
      row(h.owned ? `花粉 ${h.pollen} / ${h.capacity}` : "花园蜂箱", h.owned ? `今日还可授粉 ${h.pollinationsRemaining} 次` : "待建造","care-estimate");
    const go = !h.owned || !h.pollen;
    return [body, p.pollinated ? primary("care-pollinate","已授粉",true) :
      go ? primary("facility-open",h.owned ? "去补充花粉" : "查看蜂箱",false,'data-facility="beehive"') :
      primary("care-pollinate",h.pollinationsRemaining ? "授粉 · 1 份花粉" : "今日次数已用完",!h.pollinationsRemaining)];
  }

  const targets = () => FarmUI.plotsIn("growing").filter(i => M.quoteRegrowthWater(state,i) > 0);
  function water(v,p,c) {
    const cost = M.RULES.regrowthWater, limit = Math.floor(state.water / cost);
    const gain = M.quoteRegrowthWater(state,v.i), plots = targets();
    if (v.selected) {
      const chosen = v.selected.filter(i => plots.includes(i)).slice(0,limit);
      v.selected = chosen;
      const tiles = plots.map(i => btn("care-toggle",`${i+1} · ${M.CROPS[state.plots[i].crop].name}`,
        `data-index="${i}" aria-pressed="${chosen.includes(i)}" ${!chosen.includes(i) && chosen.length >= limit ? "disabled" : ""}`)).join("");
      return [row("选择补水地块",`水桶 ${state.water} 滴`) + `<div class="care-batch">${tiles}</div>`,
        primary("care-refill",`补水 ${chosen.length} 块 · ${chosen.length*cost} 滴`,!chosen.length)];
    }
    const batch = (gain ? plots.length>1 : plots.length>0) && limit ? btn("care-many","批量补水") : "";
    const hint = gain ? `可选补水 ${cost} 滴，不补水也会继续生长。` :
      p.done + 1 < c.harvests ? "下轮结果后可再补水。" : "最后一轮，成熟后即可采收。";
    const body = note(icon("water"),gain ? `本轮提前 ${v.time(gain)}` : "本轮已补水",hint) +
      row(gain && !limit ? `还差 ${cost-state.water} 滴` : `水桶 ${state.water} 滴`,
        gain ? "" : `本轮已用 ${cost} 滴`,"care-estimate");
    return [body, batch + (gain && !limit ? primary("water-short","去领水") :
      primary("care-refill",gain ? `补水 · ${cost} 滴` : "已补水",!gain))];
  }

  function special(v,p,c,status) {
    const attrs = `data-plot="${v.i}"`;
    const left = c.harvests-p.done, flower = c.type === "flower";
    if (v.removing) {
      const warning = c.tier === "rare" ? "稀有种子不会退回" : "种子不会退回";
      const lost = left ? `剩余 ${left} 轮收获将失去。${state.composter ? "提前铲除不产生残枝。" : ""}` : "铲除后可以重新播种。";
      return [`<div class="uproot-summary">${row(`确认铲除这株${c.name}？`,plotNo(v.i))}${note(icon("sprout"),warning,lost)}</div>`,
        btn("plot-remove-yes",FarmUI.toolIcon("shovel")+"确认铲除",`${attrs} data-crop="${v.key}" data-planted="${v.planted}"`,"care-main danger")];
    }
    if (status === "dry") {
      const cost = M.firstWaterCost(v.key);
      return [note(icon("water"),`首浇 ${cost} 滴 · 水桶 ${state.water} 滴`,`浇水后开始生长，${c.first}小时后可收获。`),
        primary("care-water",icon("water")+(state.water < cost ? "去领水" : `浇水 · ${cost} 滴`),false,attrs)];
    }
    if (status === "bloom") return [note(FarmArt.icon(v.key),`已剪完 ${c.harvests} 束`,"可以留在田里观赏，想换种时再铲除。"),primary("close","留园观赏")];
    const extra = c.fertilizer ? `另得${M.FERT[c.fertilizer].name} × 1。` : "";
    const hint = left>1 ? `采收后 ${c.every}小时再收，还剩 ${left-1} 轮。` : flower ? "剪完后可留园观赏。" : "收获后可以重新播种。";
    return [row(flower ? "采剪花束" : "收获作物",plotNo(v.i)) +
      note(FarmArt.icon(v.key),`${c.name} × ${plus(p)}${p.pollinationPending ? " · 已授粉" : ""}`,extra+hint),
      primary("care-harvest",icon("basket")+(flower ? "剪花入包" : "收进背包"),false,attrs)];
  }

  function controls(v,p,c,status) {
    let tabs = "", body, actions;
    if (v.removing || status !== "growing") {
      [body,actions] = special(v,p,c,status);
    } else {
      const bee = M.FACILITY_RULES.pollinationCrops.includes(v.key);
      const refill = c.type === "multi" && p.done > 0;
      const tab = (id,art,label) => btn("care-tab",art+label,`data-mode="${id}" aria-pressed="${v.mode === id}"`);
      tabs = bee || refill ? `<div class="care-tabs">${tab("feed",FarmArt.fertilizer("eco"),"施肥")}
        ${bee ? tab("bee",FarmFacilities.beeArt(),p.pollinated ? "已授粉" : "授粉") : ""}
        ${refill ? tab("water",icon("water"),"补水") : ""}</div>` :
        row("施肥催熟",`每轮最多缩短 ${M.RULES.accelShare*100}%`);
      [body,actions] = v.mode === "bee" ? pollen(v,p) : v.mode === "water" ? water(v,p,c) : feed(v);
    }
    const cancel = v.removing || v.selected ? btn("care-cancel",v.removing ? "再想想" : "取消") : btn("plot-remove",FarmUI.toolIcon("shovel")+"铲除");
    return `${tabs}${body}<div class="care-actions">${cancel}${actions}</div>`;
  }

  function set(root,selector,text) {
    const node = root.querySelector(selector);
    if (node && node.textContent !== text) node.textContent = text;
  }
  function progressBar(track,tag,percent) {
    // 首次挂载前设置实际长度，避免从默认满格过渡。后续更新复用原节点。
    const bar = track.querySelector(tag) || document.createElement(tag);
    // 预计加速部分保持等宽斜纹，实际进度沿用 transform 过渡。
    if (tag === "i") {
      if (bar.style.width !== percent+"%") bar.style.width = percent+"%";
    } else {
      const transform = "scaleX(" + percent/100 + ")";
      if (bar.style.transform !== transform) bar.style.transform = transform;
    }
    if (!bar.parentNode) track.append(bar);
  }
  function clock(v,p,c,status,stage) {
    const left = M.remaining(state,v.i), growing = status === "growing";
    const percent = growing ? Math.min(99,Math.floor(M.progress(state,v.i)*100)) : status === "dry" ? 0 : 100;
    const label = status === "dry" ? "等待浇水" : status === "bloom" ? "留园观赏" :
      status === "ripe" ? (c.type === "flower" ? "可以剪花" : "可以收获") : v.time(left);
    const phase = p.done && c.type === "flower" && growing ? "再次开花" : stages(c,p.done)[stage];
    set(v.root,".care-time b",label);
    set(v.root,".care-time small",growing ? (c.type==="flower" ? "后可剪花" : "后成熟") : "");
    set(v.root,".care-phase b",stage === 0 && growing ? "已浇水" : phase);
    set(v.root,".care-phase span",percent+"%");
    const feeding = v.mode === "feed";
    const preview = growing && !v.selected && !v.removing && v.mode !== "bee";
    const gain = !preview ? 0 : feeding ? M.quoteFertilizer(state,v.i,v.kind,v.qty).gain : M.quoteRegrowthWater(state,v.i);
    const track = v.root.querySelector(".care-track");
    const after = gain ? Math.min(100,Math.round((M.progress(state,v.i)+gain/(p.done ? c.every : c.first))*100)) : percent;
    progressBar(track,"i",after);
    progressBar(track,"b",percent);
    if (!gain) return;
    const partial = feeding && gain + 1e-7 < M.FERT[v.kind].hours*v.qty;
    set(v.root,feeding ? ".care-estimate b" : ".care-note strong",
      `${feeding && !partial ? "施肥后" : ""}提前 ${v.time(gain)}${partial ? " · 部分生效" : ""}`);
    const remaining = left <= gain ? "立即成熟" : "还需 "+v.time(left-gain);
    set(v.root,".care-estimate span",feeding ? remaining : "补后"+remaining);
  }

  // 共用庄园时钟。仅跨生长阶段时替换图像；普通时钟更新不动按钮、焦点或图片。
  function tick(force = false) {
    const v = view;
    if (!v || v.busy || !v.root.isConnected || $("#modal").hidden) return;
    const p = state.plots[v.i], c = M.CROPS[v.key];
    if (v.owner !== state || p?.crop !== v.key || p.planted !== v.planted || p.done !== v.round) return closeDialog(false);
    const status = M.plotState(state,v.i), stage = M.growthStage(state,v.i);
    if (status !== "growing") v.selected = null;
    const imageKey = [stage,!!p.pollinationPending].join();
    if (imageKey !== v.imageKey) {
      const grown = v.imageKey && status === "ripe" && !force;
      v.root.querySelector(".care-display").innerHTML = FarmArt.html(display(v.i,v.key,stage));
      if (grown) GardenFX.burst(v.root.querySelector(".care-art"),{panel:true,count:6,spread:42});
      v.imageKey = imageKey;
    }
    const signature = [status, state.water, M.day(state), M.quoteFertilizer(state,v.i,v.kind).max,
      v.mode === "water" ? targets().join() : ""].join("|");
    if (force || signature !== v.signature) {
      const region = v.root.querySelector(".care-controls");
      const focused = region.contains(document.activeElement) ? document.activeElement.dataset : null;
      region.innerHTML = FarmArt.html(controls(v,p,c,status));
      v.signature = signature;
      if (focused) {
        const next = [...region.querySelectorAll("button:enabled")].find(b =>
          Object.keys(focused).every(key => b.dataset[key] === focused[key]));
        (next || region.querySelector('[data-action="care-cancel"],.care-main:enabled') || $("#dialog")).focus({preventScroll:true});
      }
    }
    clock(v,p,c,status,stage);
  }

  function open(i,time,removing) {
    const p = state.plots[i];
    showDialog(M.CROPS[p.crop].name,"",`<section class="care-view">
      <div class="care-display"></div><div class="care-info">
        <div class="care-clock"><div class="care-time">${icon("clock")}<b></b><small></small></div>
          ${row("","","care-phase")}<div class="care-track"></div></div>
        <div class="care-controls"></div></div></section>`,"",true,"care-dialog");
    const kind = Object.keys(M.FERT).find(k => state.fertilizers[k]>0) || "eco";
    view = {i, time, owner:state, root:$("#dialog .care-view"), key:p.crop, planted:p.planted, round:p.done,
      mode:"feed", kind, qty:1, removing, selected:null};
    tick();
  }
  function back() {
    if (!view || !(view.removing || view.selected)) return false;
    if (!view.busy) {
      view.removing = false;
      view.selected = null;
      tick(true);
    }
    return true;
  }

  async function apply(v,b) {
    const from = b.getBoundingClientRect();
    v.busy = true;
    v.root.setAttribute("aria-busy","true");
    let message, art, currentPlot = true;
    try {
      if (v.mode === "feed") {
        const {used} = M.quoteFertilizer(state,v.i,v.kind,v.qty);
        if (!used) return;
        const gain = await M.fertilize(state,v.i,v.kind,...(used>1 ? [used] : []));
        art = FarmArt.fertilizer(v.kind);
        if (gain) message = "已施肥 · 提前 "+v.time(gain);
        v.qty = 1;
      } else if (v.mode === "bee") {
        if (!M.pollinationEligible(state,v.i)) return;
        if (await M.pollinate(state,v.i)) message = "已授粉 · 本轮增收 1 份";
        art = FarmFacilities.beeArt();
      } else {
        const list = v.selected || [v.i];
        const done = await M.waterRegrowth(state,list);
        if (v.owner === state && done.length) GardenCompanions.water(done, i =>
          GardenFX.pour(document.querySelector('.farm-plot[data-plot="' + i + '"]'), toolSprite("water")));
        art = icon("water");
        currentPlot = done.some(entry => entry.i === v.i);
        if (done.length) message = v.selected ? `已为 ${done.length} 块地补水` : "已补水 · 提前 "+v.time(done[0].gain);
        v.selected = null;
      }
      if (v.owner !== state) return;
      update();
    } finally {
      v.busy = false;
      if (view === v) {
        v.root.removeAttribute("aria-busy");
        tick(true);
      }
    }
    if (v !== view) return;
    toast(message || "状态已变化，请重新选择");
    if (message) {
      const to = v.root.querySelector(currentPlot ? ".care-art .crop-preview" : ".care-tabs [aria-pressed=true] .game-icon");
      GardenFX.flyTo(from,to,art,{panel:true,size:44,lift:46,duration:480});
      GardenFX.burst(to,{panel:true,count:6,kind:"spark",spread:33,delay:390});
    }
  }
  // 连续按加减时保留原按钮及肥料图片，只同步数量、禁用态和预计时间。
  function quantity(v,step) {
    const request = step === "max" ? Number.MAX_SAFE_INTEGER : v.qty + Number(step);
    const {max,used} = M.quoteFertilizer(state,v.i,v.kind,request);
    if (!used) return tick(true);
    v.qty = used;
    set(v.root,".care-count b",String(used));
    set(v.root,".care-apply-label","施肥 · "+used+" 份");
    for (const b of v.root.querySelectorAll("[data-step]")) {
      b.disabled = b.dataset.step === "-1" ? used <= 1 : used >= max;
    }
    tick();
  }
  async function handle(a,b) {
    const v = view;
    if (!v || v.busy || !v.root.contains(b)) return true;
    switch (a) {
      case "plot-remove": v.removing = true; break;
      case "care-cancel": return back();
      case "care-tab": v.mode = b.dataset.mode; v.selected = null; break;
      case "care-kind": v.kind = b.dataset.kind; v.qty = 1; break;
      case "care-count": quantity(v,b.dataset.step); return true;
      case "care-many": {
        const available = targets();
        v.selected = available.length <= Math.floor(state.water/M.RULES.regrowthWater) ? available : [v.i].filter(i => available.includes(i));
        break;
      }
      case "care-toggle": {
        const i = Number(b.dataset.index);
        v.selected = v.selected.includes(i) ? v.selected.filter(n => n !== i) : [...v.selected,i];
        break;
      }
      case "care-apply":
      case "care-pollinate":
      case "care-refill": await apply(v,b); return true;
      default: return false;
    }
    tick(true);
    return true;
  }
  return {open,display,tick,back,handle,dismiss() {view = null;}};
})();
