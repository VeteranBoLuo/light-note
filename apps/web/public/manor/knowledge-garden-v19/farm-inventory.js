// 背包和空地选种共享格子与详情。只保留浏览状态，库存和报价始终取自当前存档。
const FarmInventory = (() => {
  const tabs = {seeds:["种子","sprout"], crops:["收获物","basket"], fish:["水族","fish"], fert:["肥料","sprout"]};
  const types = {all:"全部", ...FarmUI.TYPE_TEXT};
  const icon = k => FarmArt.ui(k);
  const button = (action, label, attrs = "", primary = false) =>
    `<button type="button" data-action="${action}" ${attrs} class="sat-btn${primary ? " main" : ""}">${label}</button>`;
  function repeatButton(key, limit, plot = null) {
    const attrs = limit ? `disabled data-game-tip="${limit}" aria-label="${limit}"` :
      plot === null ? "" : 'data-game-tip="先种下这块，再点其他空地"';
    const action = plot === null ? "seed-select" : "plant-repeat";
    const targetAttr = plot === null ? "" : `data-plot="${plot}"`;
    return button(action,icon("sprout")+"连续播种",`data-seed="${key}" ${targetAttr} ${attrs}`,plot === null && !limit);
  }
  const cmd = (op, label, primary = false, disabled = false) =>
    button("inventory",label,`data-inv="${op}" ${disabled ? "disabled" : ""}`,primary);
  const line = (art, label, value) => `<div><span>${icon(art)}${label}</span><b>${value}</b></div>`;
  const art = (k, seed) => `<span class="bag-art">${FarmArt.inventoryArt(k,seed)}</span>`;
  const amount = hours => hours < 1 ? Math.round(hours*60)+" 分钟" : hours+" 小时";
  const available = () => FarmUI.plotsIn("growing").filter(i => M.fertilizerRoom(state,i)>0).length;
  const rooms = k => isCreature(k) ? state.showSlots : state.fishSlots;
  const roomLabel = k => isCreature(k) ? "观赏位" : "产肥位";
  let owner, tab = "seeds", target = null, filter, panel, edit, busy, items;
  let selected = {}, positions = {}, dispose;
  const group = () => target === null ? tab : "plot:"+target+":"+filter;
  const current = () => items.find(i => i.key === selected[group()]);
  const visible = () => panel?.isConnected && !$("#modal").hidden && state === owner;
  const stock = () => panel.querySelector(".sat-stock,.seed-stock");

  function inventory() {
    if (tab === "fish") {
      const groups = new Map(), resident = new Set(activeFishIds());
      for (const f of state.fish) {
        if (resident.has(f.id)) continue;
        if (!groups.has(f.kind)) groups.set(f.kind,{key:f.kind, name:FISH[f.kind].name, n:0, fish:f});
        const row = groups.get(f.kind);
        row.n++;
        if (f.id === state.firstCompanionPending) row.fish = f;
      }
      return [...groups.values()];
    }
    if (tab === "fert") return Object.entries(M.FERT).filter(([k]) => state.fertilizers[k]>0)
      .map(([key,f]) => ({key, name:f.name, n:state.fertilizers[key]}));
    const keys = tab === "seeds" ? M.seedChoices(state).filter(k =>
      (!state.guide || k === "radish") && (filter === "all" || M.CROPS[k].type === filter))
      : Object.keys(M.CROPS).filter(k => state.crops[k]>0);
    return keys.map(key => ({key,name:M.CROPS[key].name,n:state[tab][key]}));
  }

  function object(key, compact = false) {
    if (tab === "fish") return fishArt(key, false, compact);
    if (tab === "fert") return FarmArt.fertilizer(key);
    return art(key,tab === "seeds");
  }

  function slot(key, name, n, index) {
    const replacing = index !== undefined;
    const active = replacing ? edit.index === index : selected[group()] === key;
    const attrs = replacing ? `data-action="inventory" data-inv="room" data-index="${index}"` :
      `data-action="bag-item" data-bag-item="${key}"`;
    const quality = tab === "fish" ? " "+(qClass(FISH[key].quality)||"common") : "";
    return `<button type="button" class="sat-slot${quality}" ${attrs} aria-pressed="${active}" ${state.guide?"disabled":""}>
      <span class="sat-art${tab === "fish" && clearBodySpecies.has(key)?" deep":""}">${object(key, true)}
      ${replacing ? "" : `<b>×${n}</b>`}</span><strong>${name}</strong>
      ${replacing ? `<small>${roomLabel(key)} ${index+1}</small>` : ""}</button>`;
  }

  function shelf() {
    const total = items.reduce((s,i) => s+i.n,0);
    const replacement = edit?.mode === "swap";
    const count = tab === "seeds" ? `空地 ${FarmUI.plotsIn("empty").length} / ${FarmUI.open()}` :
      tab === "fish" ? `待养 ${total} 只` : tab === "fert" ? `可施肥 ${available()} 块` : `持有 ${total} 份`;
    const heading = replacement ? "选择换出的住客" : tabs[tab][0]+" · "+items.length+" 种";
    const tiles = replacement ? rooms(current().key).map((s,i) => {
      const kind = farmFish(s).kind;
      return slot(kind,FISH[kind].name,null,i);
    }) : items.map(i => slot(i.key,i.name,i.n));
    const padding = Math.max(12,Math.ceil(tiles.length/4)*4)-tiles.length;
    return `<section class="sat-shelf">
      <div class="sat-summary"><strong>${dockArt("backpack")}${heading}</strong><span>${replacement ? roomLabel(current().key)+"已满" : count}</span></div>
      <div class="sat-stock manor-scrollbar${replacement?" rooms":""}">
      ${tiles.length ? FarmArt.deferCatalogImages(tiles.join(""))+(replacement?"":'<i class="sat-blank" aria-hidden="true"></i>'.repeat(padding)) :
        `<div class="sat-empty">${dockArt("backpack")}${filter === "all" ? "暂无"+tabs[tab][0] : "暂无这类种子"}</div>`}
      </div></section>`;
  }

  function shop(label, category, product = "", primary = false) {
    return button("shop-tab",label,`data-tab="${category}" data-product="${product}"${target === null ? "" : ` data-plot="${target}"`}`,primary);
  }

  function details() {
    const i = current(), key = i?.key, c = M.CROPS[key], seed = tab === "seeds";
    const close = button("close","回菜园");
    let title = i?.name, sub = "", rows = "", actions = "", note = "", hero = i ? object(key) : dockArt("backpack");
    if (!i) {
      title = "暂无"+tabs[tab][0];
      if (filter !== "all") {
        title = "暂无这类种子"; note = "换个分类看看其他种子。"; actions = cmd("all","查看全部",true);
      } else if (seed) {
        title = "种子用完了"; hero = FarmArt.giftPack(); note = "可以去商店补充，也可以从成长奖励中获取。";
        actions = button("growth-gifts","种子来源")+shop("去买种子","seeds","",true);
      } else if (tab === "fish") {
        title = "没有待养水族";note = "去海边钓鱼，或看看已入住的伙伴。";
        actions = button("farm","养鱼舱")+button("fishing","去钓鱼","",true);
      } else if (tab === "fert") {
        note = "养鱼舱、堆肥箱和野兔都能提供肥料。";actions = close+button("farm","去养鱼舱","",true);
      } else {
        note = "成熟后点击地块，收获物就会放进背包。";actions = close+shop("前往商店","sell-crops","",true);
      }
    } else if (seed) {
      const empty = FarmUI.plotsIn("empty").length;
      hero = `<div class="sat-pair">${hero}${art(key,false)}</div>`;
      title += "种子";
      sub = `库存 ${i.n} 包 · 每块地用 1 包`;
      rows = line("clock",c.harvests>1?"首收 "+c.first+"h":"成熟时间",c.harvests>1?`每 ${c.every}h 再收`:amount(c.first)) +
        line("basket",c.type === "flower"?"每轮 1 束":"每轮 1 份",FarmUI.harvestRounds(c)) +
        line("water",`首浇 ${M.firstWaterCost(key)} 滴`,c.type==="multi" ? `复收可补 ${R.regrowthWater} 滴` : `水桶 ${state.water} 滴`);
      if (c.fertilizer) sub += " · 另产肥";
      if (c.bait) sub += " · 可制饵";
      if (!empty) actions = button("close","暂无空地 · 回菜园","",true);
      else {
        const limit = FarmUI.repeatLimit(key,empty);
        actions = button("seed-select","选地播种",`data-seed="${key}" data-single="true"`,!!limit) +
          repeatButton(key,limit);
      }
    } else if (tab === "crops") {
      const recipe = Object.values(M.BAIT_RECIPES).find(entry => entry.crop===key);
      const pollen = M.FACILITY_RULES.flowerPollen[key];
      sub = `库存 ${i.n} 份`;
      const use = c.bait ? "手作鱼饵" : recipe ? recipe.name : pollen ? `每束补 ${pollen} 份花粉` : "出售换积分";
      rows = line("basket","用途",use) + (c.sell == null ? "" :
        line("coin","单份售价",c.sell+" 积分")+line("pouch","全部卖出",c.sell*i.n+" 积分"));
      actions = c.bait ? button("manual-open","去工坊",`data-origin="bag" data-crop="${key}"`) : close;
      if (c.sell != null) actions += cmd("sell","选择卖出数量",true);
    } else if (tab === "fish") {
      const slots = rooms(key), f = FISH[key], full = slots.every(Boolean);
      sub = `${f.quality} · ${f.size} cm · 待养 ${i.n} 只`;
      rows = line("house",roomLabel(key),`${slots.filter(Boolean).length} / ${slots.length}`) +
        (isCreature(key) ? line("fish","饲养效果","观赏 · 不产肥") :
        line("clock",`每 ${R.productionHours} 小时`,`催熟 ${M.FERT[f.fertilizer].hours} 小时`)) +
        line("coin","单只售价",M.sellPrice(key,FISH)+" 积分");
      actions = cmd("sell","卖出",false,i.fish.id===state.firstCompanionPending) +
        cmd(full?"swap":"place",icon("fish")+(full?"选择换入":"入住 1 只"),true);
    } else {
      const qualities = [...new Set(Object.values(FISH).filter(f=>f.fertilizer===key).map(f=>f.quality))];
      sub = `库存 ${i.n} 份 · ${key==="rabbit"?"野兔赠送":qualities.join("、")+"鱼类产出"}`;
      const n = available();
      rows = line("clock","每份催熟",amount(M.FERT[key].hours)) + line("sprout","可用地块",n+" 块") + line("basket","每轮上限","缩短一半时长");
      actions = button("fert-select",n?"选择施肥地块":"暂无可施肥地块",`data-fert="${key}" ${n?"":"disabled"}`,true);
    }
    if (edit?.mode === "swap") {
      const out = farmFish(rooms(key)[edit.index]);
      note = `${FISH[out.kind].name}将回到背包。${isCreature(key)?"":"已产肥料自动收取，重新计时。"}`;
      actions = cmd("cancel","取消")+cmd("place","确认换入",true,out.kind===key);
    }
    if (edit?.mode === "sell") {
      const fish = tab === "fish";
      const points = fish ? M.sellPrice(key,FISH) : M.quoteCropSale(state,key,edit.n).points;
      if (fish) note = `卖出 1 只，图鉴保留。${R.buybackHours} 小时内可赎回。${M.buybackEntries(state).length>=R.buybackLimit?"将挤出最早一笔赎回记录。":""}`;
      else rows = `<div class="sat-qty">${cmd("minus","−",false,edit.n===1)}<strong>${edit.n} 份</strong>${cmd("plus","＋",false,edit.n>=i.n)}${cmd("max","全部")}</div>`;
      actions = cmd("cancel","取消")+cmd("commit",`卖出 · ${points} 积分`,true,!points);
    }
    const sea = tab==="fish" && i;
    return `<div class="sat-display${sea?" spec-pool"+(clearBodySpecies.has(key)?" deep-water":""):""}">${hero}</div>
      <div class="sat-caption"><h3>${title}</h3><span>${sub}</span></div>
      ${note ? `<div class="sat-note">${note}</div>` : `<div class="sat-facts">${rows}</div>`}
      <div class="sat-actions">${actions}</div>`;
  }

  function remember() {
    if (visible() && edit?.mode !== "swap" && stock()) positions[group()] = stock().scrollTop;
  }
  function dismiss() {
    dispose?.();
    dispose = panel = edit = null;
  }
  // 选种沿用背包的分类、记忆位置与延迟加载。切换种子只刷新左侧预览和播种按钮。
  function picker(nav) {
    const choices = items.map(({key,n,name}) => `<button class="seed-packet" data-action="bag-item"
      data-bag-item="${key}" aria-pressed="${key===current().key}" ${state.guide?"disabled":""}>
      ${FarmArt.packet(key)}<b>${name} × ${n}</b></button>`);
    const empty = filter === "all" ? "种子用完了" : "暂无这类种子";
    return `<div class="care-layout care-picker">
      <div class="care-display"></div><div class="care-info">
      <div class="care-row"><b>可用种子 · ${items.length} 种</b><span>水桶 ${state.water} 滴</span>${state.guide ? "" : button("water-short","去领水")}</div>
      ${state.guide ? "" : `<nav class="sat-tabs" aria-label="筛选种子">${nav.join("")}</nav>`}
      <div class="seed-stock manor-scrollbar">${choices.length ? FarmArt.deferCatalogImages(choices.join("")) :
        `<div class="sat-empty">${empty}</div>`}</div>
      <div class="seed-cost" aria-live="polite"></div>
      <div class="care-actions"></div></div></div>`;
  }

  function seedDetail() {
    const key = current()?.key;
    const cost = key && M.firstWaterCost(key);
    const short = key && state.water < cost;
    const supply = panel.querySelector('[data-action="water-short"]');
    if (supply) supply.style.visibility = short ? "visible" : "hidden";
    panel.querySelector(".seed-cost").textContent = !key ? "暂无可选种子" :
      `首浇 ${cost} 滴 · ` + (short ? `差 ${cost-state.water} 滴，可先播种` :
        M.CROPS[key].type === "multi" ? `复收每轮可补 ${R.regrowthWater} 滴` : "浇水后开始生长");
    const empty = filter === "all" ? "从商店或成长奖励中获取种子" : "换个分类看看其他种子";
    panel.querySelector(".care-display").innerHTML = FarmArt.html(key ? FarmCare.display(target,key,0,true) :
      `<div class="seed-empty">${FarmArt.giftPack()}${empty}</div>`);
    const secondary = state.guide ? "" : key ? shop("去买种子","seeds") : button("growth-gifts","种子来源",`data-plot="${target}"`);
    panel.querySelector(".care-actions").innerHTML = FarmArt.html(secondary + (key ?
      button("plant-seed",icon("sprout")+"种下 1 包",`data-plot="${target}" data-seed="${key}"`,true) +
        (state.guide ? "" : repeatButton(key,FarmUI.repeatLimit(key),target)) :
      filter !== "all" ? cmd("all","查看全部",true) : shop("去买种子","seeds","",true)));
  }
  function renderDetail() {
    if (target !== null) return seedDetail();
    panel.querySelector(".sat-detail").innerHTML = FarmArt.html(details());
    const shopLink = panel.querySelector('.sat-summary [data-tab="sell-crops"]');
    if (shopLink) shopLink.dataset.product = current()?.key || "";
  }
  function paint(reveal = false) {
    dispose?.();
    items = inventory();
    if (!current()) selected[group()] = items[0]?.key;
    const picking = target !== null;
    const first = state.guide === "plant" && target === 0 && current()?.key === "radish";
    $("#dialog").classList.toggle("first-seed", first);
    if (first) {
      const {key, name, n} = current();
      panel.innerHTML = FarmArt.html(`<section class="book-page guide-seed">
        <div>${FarmArt.packet(key)}<div><strong>${name}</strong>
        <p>单收 · 背包有 ${n} 包</p><p>首浇 ${M.firstWaterCost(key)} 滴 · ${M.CROPS[key].first} 小时成熟</p></div></div>
        ${button("plant-seed","播种 1 包",`data-plot="${target}" data-seed="${key}"`,true)}
      </section>`);
      return;
    }
    const nav = picking ? Object.entries(types).map(([k,name]) =>
      button("inventory",name,`data-inv="filter" data-filter="${k}" aria-pressed="${filter===k}" ${state.guide?"disabled":""}`)) :
      Object.entries(tabs).map(([k,[name,ic]]) =>
        button("bag-tab",(k==="fert"?FarmArt.fertilizer("eco"):icon(ic))+name,`data-tab="${k}" aria-pressed="${tab===k}"`));
    const extra = picking ? "" :
      tab==="seeds" ? button("growth-gifts","稀有种子来源") : tab==="crops" ? shop("前往商店","sell-crops") :
      tab==="fish" ? button("farm","养鱼舱") : button("farm","去收肥");
    panel.innerHTML = FarmArt.html(picking ? picker(nav) : `<nav class="sat-tabs" aria-label="背包分类">${nav.join("")}</nav>
      <div class="sat-layout">${shelf()}<section class="sat-detail" aria-live="polite"></section></div>`);
    if (!picking && extra && items.length) panel.querySelector(".sat-summary").insertAdjacentHTML("beforeend",extra);
    const list = stock();
    if (edit?.mode !== "swap") list.scrollTop = positions[group()] || 0;
    if (reveal) {
      const item = list.querySelector('[aria-pressed=true]');
      if (item) {
        const rect = item.getBoundingClientRect(), box = list.getBoundingClientRect();
        if (rect.bottom>box.bottom || rect.top<box.top) {
          const css = getComputedStyle(list);
          const step = item.offsetHeight + parseFloat(css.rowGap);
          const rows = Math.round(list.clientHeight / step);
          const row = Math.floor([...list.children].indexOf(item) / (picking ? 2 : 4));
          list.scrollTop = Math.max(0, row - Math.floor(rows / 2)) * step;
        }
      }
    }
    dispose = FarmArt.mountCatalogImages(list,picking ? ".seed-packet" : ".sat-slot");
    renderDetail();
  }

  function open(next, plot = null) {
    remember();
    if (owner !== state) {
      owner = state;
      positions = {};
      selected = {};
      tab = "seeds";
    }
    target = plot;
    tab = plot !== null ? "seeds" : next && tabs[next] ? next : tab;
    edit = null;
    filter = "all";
    if (plot !== null) selected[group()] = M.replantSeed(state,plot);
    showDialog(plot === null ? "背包" : "选择种子","","","",true,"inventory-dialog");
    panel = $("#dialog .dialog-body");
    panel.classList.toggle("picking",plot !== null);
    paint(true);
  }

  function refresh() {
    if (!visible()) return;
    if (target !== null && M.plotState(state,target)!=="empty") return closeDialog();
    remember();
    const focused = document.activeElement?.dataset?.bagItem;
    edit = null;
    paint();
    if (focused) panel.querySelector('[data-bag-item="'+focused+'"]')?.focus({preventScroll:true});
  }
  function focus(selector) {
    if (document.documentElement.classList.contains("kbd-nav"))
      (panel.querySelector(selector) || panel.querySelector(".sat-tabs [aria-pressed=true]"))?.focus({preventScroll:true});
  }
  function back() {
    if (!visible() || !edit) return false;
    edit = null;
    paint(true);
    focus(".sat-slot[aria-pressed=true]");
    return true;
  }

  // 库存校准或切走时不沿用旧的交易确认，水族按实际 ID 操作，不按格子索引扣除。
  async function commit(sale, b) {
    const row = current(), k = row.key, fish = row.fish, session = state;
    const origin = panel.querySelector(".sat-display").getBoundingClientRect();
    const slots = fish && rooms(k);
    const index = edit?.mode === "swap" ? edit.index : slots && slots.indexOf(null);
    if (fish && (!state.fish.some(f=>f.id===fish.id) || M.placed(state,fish.id))) return refresh();
    let result, message;
    if (sale) {
      if (edit?.mode !== "sell" || edit.key !== k) return;
      if (fish ? fish.id!==edit.id || state.firstCompanionPending===fish.id :
          state.crops[k]!==row.n || M.quoteCropSale(state,k,edit.n).sold!==edit.n) return refresh();
      const sold = fish ? await M.sell(state,fish.id,FISH) : await M.sellCrop(state,k,edit.n);
      result = fish ? sold : sold?.points;
      message = `已卖出${row.name} · 积分 +${result}`;
    } else {
      if (!fish || index<0 || (edit && (edit.id!==fish.id || slots[index]?.fishId!==edit.old))) return refresh();
      const previous = farmFish(slots[index]);
      if (previous?.kind === k) return;
      result = isCreature(k) ? await M.placeShow(state,fish.id,index,FISH) : await M.place(state,fish.id,index,FISH);
      message = row.name+"已入住"+(previous?" · "+FISH[previous.kind].name+"已收回":"");
    }
    if (state !== session) return;
    update();
    if (!visible() || !b.isConnected) return;
    refresh();
    if (!result) return toast("库存已变化，请重新选择");
    if (sale) GardenFX.receive(origin,[{art:icon("coin"),key:"coin",count:result}]);
    else GardenFX.flyTo(origin,$("#tankSpot"),fishArt(k),{size:58});
    announce(message);
    toast(message);
    focus(".sat-slot[aria-pressed=true]");
  }

  async function handle(b) {
    if (!visible() || busy || b.disabled || !panel.contains(b)) return;
    const {action, inv, bagItem} = b.dataset;
    const row = current();
    if (action==="bag-tab" || inv==="filter" || inv==="all") {
      remember();
      if (action==="bag-tab") tab=b.dataset.tab;
      filter = b.dataset.filter || "all";
      edit = null;
      paint(true);
      focus(".sat-tabs [aria-pressed=true]");
    } else if (action==="bag-item") {
      if (!items.some(i=>i.key===bagItem)) return;
      edit = null;
      selected[group()] = bagItem;
      stock().querySelector('[aria-pressed=true]')?.setAttribute("aria-pressed","false");
      b.setAttribute("aria-pressed","true");
      renderDetail();
      GardenFX.pop(panel.querySelector(".sat-display > :first-child,.care-art"));
    } else if (inv==="cancel") back();
    else if (row && (inv==="swap" || inv==="room")) {
      const list = rooms(row.key);
      if (list.some(s=>!farmFish(s))) return refresh();
      const index = inv==="room" ? Number(b.dataset.index) : list.findIndex(s=>farmFish(s).kind!==row.key);
      if (index<0) return toast("舱内都是同种水族");
      remember();
      edit = {mode:"swap",id:row.fish.id,index,old:list[index].fishId};
      paint(true);
      focus(".sat-slot[aria-pressed=true]");
    } else if (inv==="sell" && row) {
      edit = {mode:"sell",n:1,key:row.key,id:row.fish?.id};
      renderDetail();
      focus('[data-inv="cancel"]');
    } else if (edit?.mode==="sell" && ["plus","minus","max"].includes(inv)) {
      edit.n = inv==="max" ? row.n : Math.max(1,Math.min(row.n,edit.n+(inv==="plus"?1:-1)));
      renderDetail();
      focus('[data-inv="'+inv+'"]:not(:disabled),[data-inv="commit"]');
    } else if (row && (inv==="place" || inv==="commit")) {
      busy = b.disabled = true;
      try { await commit(inv==="commit", b); }
      finally { busy = b.disabled = false; }
    }
  }
  return {open,refresh,handle,back,dismiss,remember};
})();
