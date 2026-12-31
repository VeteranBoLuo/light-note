/* 养鱼管理。位置按产肥位、观赏位排列；待养区只合并展示，所有命令仍使用单个住客 ID。 */
const GardenResidents = (() => {
  let panel = null, disposeImages = () => {};
  const find = id => state.fish.find(f => f.id === id);
  const slots = () => [...state.fishSlots, ...state.showSlots];
  const show = i => i >= R.farmSlots;
  const index = i => show(i) ? i - R.farmSlots : i;
  const label = i => show(i) ? "观赏位" : "产肥位";
  const vacancy = f => slots().findIndex((slot,i) => !slot && show(i) === isCreature(f.kind));
  const effect = k => isCreature(k) ? "仅观赏" : `催熟 ${M.FERT[FISH[k].fertilizer].hours} 小时`;
  const resident = i => farmFish(slots()[i]);
  const selected = () => panel.view === "home" ? resident(panel.slot) : find(panel.id);
  const button = (op, text, cls = "wood", attrs = "") =>
    `<button type="button" data-action="resident" data-op="${op}" class="${cls}" ${attrs}>${text}</button>`;
  const primary = (op, text) => button(op, text, "wood green mainact");
  const line = (title, value) => `<div class="line">${title}<strong>${value}</strong></div>`;
  const actions = html => `<div class="actions">${html}</div>`;
  const byOp = op => $('#dialog [data-op="' + op + '"]');
  const message = text => { toast(text); announce(text); };

  let closeSort = null;
  function dismiss() {
    closeSort?.();
    disposeImages();
    disposeImages = () => {};
    panel = null;
  }

  function open(incoming = null, slot = null) {
    dismiss();
    const occupied = slots().findIndex(Boolean);
    const ready = state.fishSlots.findIndex(x => x && M.production(state,x).ready);
    panel = {
      view: incoming ? "target" : "home",
      slot: slot ?? (ready >= 0 ? ready : Math.max(0, occupied)),
      id: incoming?.id, target: -1, confirm: "", filter: "all", query: "", sort: "best", scroll: 0,
      busy: false
    };
    paint();
  }

  function place(f,i) {
    return show(i) ? M.placeShow(state,f.id,index(i),FISH) : M.place(state,f.id,i,FISH);
  }

  function candidates() {
    const groups = new Map(), active = new Set(activeFishIds());
    const {filter, query, sort, slot, view} = panel;
    for (const f of state.fish) {
      if (active.has(f.id)) continue;
      if (view === "pick" ? show(slot) !== isCreature(f.kind) :
          filter !== "all" && (filter === "show") !== isCreature(f.kind)) continue;
      if (!FISH[f.kind].name.includes(query.trim())) continue;
      const group = groups.get(f.kind) || { count:0 };
      group.count++;
      // 首钓引导中的伙伴优先入住，不供卖出或放生。
      if (group.f?.id !== state.firstCompanionPending) group.f = f;
      groups.set(f.kind,group);
    }
    const score = ({f}) => {
      if (sort === "recent") return f.id;
      if (sort === "price") return M.sellPrice(f.kind,FISH);
      const info = FISH[f.kind];
      return view === "pick" && info.fertilizer ? M.FERT[info.fertilizer].hours : R.sellPrice[info.quality];
    };
    const list = [...groups.values()].sort((a,b) => score(b)-score(a));
    if (!list.some(({f}) => f.id === panel.id)) panel.id = list[0]?.f.id;
    return list;
  }

  const harvestStatus = p => p.ready ? `可收 ${p.ready} 份` : `${duration(p.next)} 后产肥`;
  const nextHarvest = p => p.ready === R.storageLimit ? "已存满，收肥后继续" : duration(p.next)+" 后";
  const collection = n => button("collect",fertilizerArt()+"收肥 ×"+n,"wood green collect");

  function card(f, i, count) {
    const stored = i == null, op = stored ? "bag-" + f.id : "slot-" + i;
    const disabled = panel.view === "target" && show(i) !== isCreature(selected().kind);
    if (!f) return button(op, "<b>＋</b>安排入住", "hole", `aria-label="选择第 ${index(i)+1} 个${label(i)}" ${disabled ? "disabled" : ""}`);
    const k = f.kind, info = FISH[k];
    const picked = stored ? panel.id === f.id : (panel.view === "target" ? panel.target : panel.slot) === i;
    const p = !stored && !show(i) ? M.production(state,state.fishSlots[i]) : null;
    const status = stored ? effect(k) : !p ? info.quality : harvestStatus(p);
    const badge = count > 1 ? `<span class="qty">×${count}</span>` : '<i class="gem"></i>';
    const rail = p ? `<span class="rail"><i style="width:${100*p.progress}%"></i></span>` : "";
    const art = stored ? FarmArt.deferCatalogImages(fishArt(k, false, true)) : fishArt(k);
    return button(op, `${badge}${art}<strong>${info.name}</strong><small class="${p?.ready ? "available" : ""}">${status}</small>${rail}`,
      `tile ${qClass(info.quality)} ${clearBodySpecies.has(k) ? "transparent" : ""}`,
      `aria-pressed="${picked}" aria-label="${info.name}，${info.quality}，${status}${count>1 ? "，共 "+count+" 只":""}" ${disabled ? "disabled" : ""}`);
  }

  function berths() {
    return '<div class="berths">' + [state.fishSlots,state.showSlots].map((list,g) =>
      `<div class="bar">${g ? fishArt("starfish") : fertilizerArt()}${g ? "观赏位" : "产肥位"}
        <b>${list.filter(Boolean).length} / ${list.length}</b><small>${g ? "仅供观赏" : "每 "+R.productionHours+" 小时产 1 份"}</small></div>
       <div class="slots">${list.map((x,i) => card(farmFish(x),i + g*R.farmSlots)).join("")}</div>`
    ).join("") + '</div>';
  }

  function waiting() {
    const pick = panel.view === "pick", i = panel.slot;
    const filter = pick ? button("cancel", `‹ ${resident(i) ? "更换" : "入住"} · ${label(i)} ${index(i)+1}`, "goBack") :
      [["all","全部"],["fish","鱼类"],["show","水族"]].map(([key,text]) =>
        button("filter-"+key,text,"",`aria-pressed="${panel.filter===key}"`)).join("");
    const sorts = {best:pick && !show(i) ? "肥效优先" : "品质优先", recent:"最近钓获", price:"售价优先"};
    return `<div class="listbox"><div class="fields">${filter}
      <div class="resident-sort">
        ${button("sort", sorts[panel.sort], "wood sort-toggle",
          `aria-label="待养区排序，${sorts[panel.sort]}" aria-haspopup="menu" aria-expanded="false" aria-controls="residentSortMenu"`)}
        <div id="residentSortMenu" class="sort-menu" role="menu" aria-label="待养区排序" hidden>
          ${Object.entries(sorts).map(([key,text]) => button("sort-"+key,text,"sort-option",
            `role="menuitemradio" aria-checked="${panel.sort===key}" tabindex="-1"`)).join("")}
        </div>
      </div>
      <input type="search" aria-label="搜索待养住客" placeholder="搜索名称" maxlength="40" autocomplete="off"></div>
      <div class="scroll manor-scrollbar"></div></div>`;
  }

  const fishButton = '<button type="button" class="wood" data-action="fishing">去钓鱼</button>';
  function refreshList() {
    disposeImages();
    const scroll = $("#dialog .listbox .scroll"), list = candidates();
    scroll.innerHTML = FarmArt.html(list.length ?
      `<div class="slots">${list.map(({f,count}) => card(f,null,count)).join("")}</div>` :
      `<div class="empty">${dockArt("backpack")}${panel.query ?
        "没找到这位住客" + button("clear","清空搜索") : "暂无符合条件的住客" + fishButton}</div>`);
    scroll.scrollTop = panel.scroll;
    disposeImages = FarmArt.mountCatalogImages(scroll,".tile");
    refreshDetail();
  }

  function warning(i) {
    if (show(i)) return "原住客将回到待养区。";
    const p = M.production(state,state.fishSlots[i]);
    // 进度按已完成的整分钟显示，避免倒计时向上取整多报损失。
    const minutes = Math.floor((R.productionHours - p.next) * 60);
    return (p.ready ? `自动收肥 ${p.ready} 份。` : "") +
      (minutes && p.ready < R.storageLimit ? `${shortDuration(minutes / 60)}进度将清零。` : "");
  }

  function detail() {
    const {view,slot,target,confirm} = panel, home = view === "home", picking = view === "pick";
    const f = selected(), i = view === "target" ? target : slot;
    if (!f) {
      const waitingCount = state.fish.length - slots().filter(Boolean).length;
      return `<div class="empty">${FarmArt.ui("fish")}${home ? "这个位置还空着" : "选择一位住客查看详情"}
        ${home ? (waitingCount ? primary("change","安排入住") : fishButton) : picking ? button("cancel","返回舱内") : ""}</div>`;
    }
    const k = f.kind, info = FISH[k], aquatic = isCreature(k);
    const hero = `<div class="hero ${qClass(info.quality)} ${clearBodySpecies.has(k) ? "transparent" : ""}">
      ${fishArt(k)}<span class="medal">◆ ${info.quality}</span></div>`;
    const facts = text => `<div class="facts"><div class="headline">${info.name}</div><div class="meta">${text}</div></div>`;
    const profile = hero + facts(`${info.quality} · ${info.water === "fresh" ? "淡水" : "海水"} · ${fishSize(k)}`);
    const sale = `卖出 ${FarmArt.ui("coin")} ${M.sellPrice(k,FISH)}`;
    if (confirm) {
      const title = {recall:"收回",sell:"卖出",release:"放生"}[confirm];
      const price = M.sellPrice(k,FISH);
      const description = confirm === "sell" ? `卖出得 ${price} 积分，${R.buybackHours}h 内可花 ${M.buybackPrice(price)} 积分赎回。` :
        confirm === "release" ? `获得 1 份${M.FERT[info.fertilizer].name}，放生后无法找回。` : "住客会回到待养区。";
      return hero + facts("确认"+title+"？") + `<div class="notice readout">${description}${home && !aquatic ? `<span data-warning>${warning(i)}</span>` : "图鉴记录保留。"}</div>` +
        actions(button("undo","取消")+primary("commit","确认"+title));
    }
    if (picking || view === "target") {
      const old = resident(i);
      if (!old) return profile + '<div class="readout">' + line(picking ? label(i)+" "+(index(i)+1) : "请选择要换下的住客",effect(k)) + '</div>' +
        actions(button("cancel","取消")+(picking ? primary("place","确认入住") : ""));
      const side = kind => `<div>${fishArt(kind)}<b>${FISH[kind].name}</b><span>${aquatic ? FISH[kind].quality : effect(kind)}</span></div>`;
      return `<div class="headline comparetitle">更换住客</div>
        <div class="duo ${aquatic ? "water" : ""}">${side(old.kind)}<b>→</b>${side(k)}</div>
        <div class="summary">${aquatic ? line("观赏位",index(i)+1+" / "+R.showSlots) :
          line("原住客","回到待养区")+line("新鱼首次产肥",R.productionHours+" 小时后")}</div>
        <div class="notice" data-warning>${warning(i)}</div>` + actions(button("cancel","取消")+primary("place","确认更换"));
    }
    const data = home ? aquatic ? line("观赏位",index(i)+1+" / "+R.showSlots)+line("用途","仅观赏 · 不产肥") :
      line("每份肥效",effect(k))+line("下次产肥",nextHarvest(M.production(state,state.fishSlots[i]))) :
      line("适用",aquatic?"观赏位":"产肥位")+line("用途",effect(k));
    const extra = home ? button("recall","收回") : aquatic ? "" : button("release","放生");
    const main = home ? primary("change","更换住客") : primary("assign",vacancy(f)<0 ? "选择替换位" : "安排入住");
    return profile + '<div class="readout">'+data+'</div>' +
      actions(main + (state.firstCompanionPending === f.id ? "" : extra+button("sell",sale)));
  }

  function refreshDetail() {
    const node = $("#dialog .resident-detail");
    const i = panel.view === "target" ? panel.target : panel.slot;
    panel.expected = { fish: selected()?.id, previous: resident(i)?.id };
    node.innerHTML = FarmArt.html(detail());
    const plate = $(".garden-backdrop")?.currentSrc;
    if (plate && FarmStage.cal().area !== "garden") node.style.setProperty("--resident-plate", 'url("' + plate + '")');
    node.classList.toggle("bay",FarmStage.cal().area === "bay");
  }

  function search() {
    if (!panel || panel.busy) return;
    panel.query = $("#dialog .fields input").value;
    panel.confirm = "";
    panel.scroll = 0;
    refreshList();
  }

  function toggleSort() {
    if (closeSort) return closeSort(true);
    const toggle = byOp("sort"), root = toggle.parentElement, menu = $("#residentSortMenu");
    const outside = e => { if (!root.contains(e.target)) closeSort?.(); };
    closeSort = restore => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      closeSort = null;
      menu.hidden = true;
      toggle.setAttribute("aria-expanded","false");
      if (restore) toggle.focus({preventScroll:true});
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    toggle.setAttribute("aria-expanded","true");
    menu.hidden = false;
    menu.querySelector('[aria-checked="true"]').focus({preventScroll:true});
  }

  function sortKeys(e) {
    if (!["ArrowDown","ArrowUp","Home","End"].includes(e.key) || panel.busy) return;
    e.preventDefault();
    if (!closeSort) return toggleSort();
    const options = [...$("#residentSortMenu").children], n = options.length;
    const next = options.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
    options[e.key === "Home" ? 0 : e.key === "End" ? n-1 : (next+n)%n].focus();
  }

  function paint(focus) {
    closeSort?.();
    disposeImages();
    disposeImages = () => {};
    const home = ["home","target"].includes(panel.view), n = farmReady();
    panel.minute = Math.floor(state.now * 60);
    panel.ready = n;
    const count = slots().filter(Boolean).length;
    const vacant = !n && count < R.farmSlots + R.showSlots && M.residentPlan(state,FISH).length;
    const tab = (op,icon,text,on) => button(op,icon+text,"wood tab"+(on?" gold":""),`aria-pressed="${on}"`);
    const tools = tab("home",dockArt("aquarium"),`舱内 <b>${count}/${R.farmSlots+R.showSlots}</b>`,home) +
      tab("wait",dockArt("backpack"),`待养区 <b>${state.fish.length-count}</b>`,!home) +
      (n ? collection(n) :
        vacant ? button("fill","一键入住 "+vacant,"wood green collect") :
          `<span class="rest">${fertilizerArt()}${state.fishSlots.some(Boolean) ? "积累中" : "暂无产肥"}</span>`);
    showDialog(tankLabel(),"",`<button class="rod" data-action="fishing"><img src="knowledge-garden-v19/incoming/farm-r2/sprites/tool-rod.webp" alt="">去钓鱼</button>
      <div class="tools">${tools}</div><div class="resident-main">
      <div class="resident-case">${home ? berths() : waiting()}</div><div class="resident-detail" aria-live="polite"></div></div>`,"",true,"farm-dialog");
    if (home) refreshDetail();
    else {
      const input = $("#dialog .fields input");
      input.value = panel.query;
      input.oninput = search;
      $("#dialog .resident-sort").onkeydown = sortKeys;
      refreshList();
    }
    byOp(focus)?.focus({preventScroll:true});
  }

  // 复用场景时钟。待养区输入、滚动和确认操作期间不重建列表。
  function tick() {
    if (!panel || panel.busy) return;
    const minute = Math.floor(state.now * 60), n = farmReady();
    if (panel.minute === minute && panel.ready === n) return;
    panel.minute = minute;
    if (panel.ready !== n && n) {
      const action = $("#dialog .tools > :last-child");
      action.outerHTML = FarmArt.html(collection(n));
      panel.ready = n;
    }
    if (panel.view === "wait") return;
    if (panel.view !== "pick") for (const [i,slot] of state.fishSlots.entries()) {
      const tile = byOp("slot-"+i);
      if (!slot || !tile || !resident(i)) continue;
      const p = M.production(state,slot), status = tile.querySelector("small");
      status.textContent = harvestStatus(p);
      status.classList.toggle("available",!!p.ready);
      tile.querySelector(".rail i").style.width = 100*p.progress+"%";
      const info = FISH[resident(i).kind];
      tile.setAttribute("aria-label",`${info.name}，${info.quality}，${status.textContent}`);
    }
    if (panel.confirm || panel.view !== "home") {
      const notice = $("#dialog [data-warning]");
      if (notice) notice.textContent = warning(panel.view === "target" ? panel.target : panel.slot);
    } else if (!show(panel.slot) && resident(panel.slot)) {
      const p = M.production(state,state.fishSlots[panel.slot]);
      $("#dialog .readout .line:last-child strong").textContent = nextHarvest(p);
    }
  }

  function back() {
    if (closeSort) { closeSort(true); return true; }
    if (!panel) return false;
    if (panel.busy) return true;
    if (panel.confirm) {
      const focus = panel.confirm;
      panel.confirm = "";
      refreshDetail();
      byOp(focus)?.focus({preventScroll:true});
    } else if (panel.view === "target") {
      panel.view = "wait";
      panel.target = -1;
      paint("assign");
    } else if (panel.view !== "home") {
      panel.view = "home";
      paint("slot-"+panel.slot);
    } else return false;
    return true;
  }

  function sync() {
    if (!panel) return;
    const wasWaiting = panel.view === "wait";
    const scroll = $("#dialog .scroll")?.scrollTop;
    panel.confirm = "";
    panel.view = wasWaiting ? "wait" : "home";
    panel.target = -1;
    panel.scroll = wasWaiting ? scroll || 0 : 0;
    paint();
  }

  function arrival(i,delay = 0) {
    GardenFX.pop(byOp("slot-"+i)?.querySelector(".fish-art"),delay);
  }

  async function commit(op, button) {
    const session = panel, f = selected(), i = panel.view === "target" ? panel.target : panel.slot;
    const from = (op === "commit" ? $("#dialog .hero") : button).getBoundingClientRect();
    const before = {...state.fertilizers};
    if (panel.expected.fish !== f?.id || panel.expected.previous !== resident(i)?.id) {
      sync();
      message("住客已变化，请重新选择");
      return;
    }
    let text = "", focus, entered = [], returned, coins = 0;
    if (op === "collect") {
      const n = await M.collect(state,FISH);
      if (n) announce(`收集了 ${n} 份催熟肥`);
      else text = "暂无可收肥料";
    } else if (op === "fill") {
      const plan = await M.fillEmptySlots(state,FISH);
      entered = plan.map(item => item.index + (item.area === "show" ? R.farmSlots : 0));
      text = `已安排 ${entered.length} 位住客`;
    } else if (op === "place" || op === "assign") {
      const slot = op === "assign" ? vacancy(f) : i;
      if (slot < 0 || !f || isCreature(f.kind) !== show(slot) || M.placed(state,f.id)) return sync();
      if (!await place(f,slot)) return sync();
      entered = [slot];
      text = fishLabel(f)+"已入住";
    } else {
      const action = panel.confirm;
      if (!action || !f || state.firstCompanionPending === f.id) return;
      if (action === "release") {
        const key = await M.release(state,f.id,FISH);
        if (!key) return sync();
        text = "放生成功 · "+M.FERT[key].name+" +1";
      } else {
        // 沿用原有两步交易。收回已经完成后若卖出失败，必须展示实际库存。
        if (M.placed(state,f.id)) {
          if (!await M.unplace(state,f.id,FISH)) return sync();
          returned = f;
        }
        if (action === "sell") {
          try { coins = await M.sell(state,f.id,FISH); }
          catch (error) {
            if (returned) { update(); if (panel === session) sync(); }
            throw error;
          }
          if (coins) returned = null;
          text = coins ? `卖出${fishLabel(f)} · +${coins} 积分` : "未能卖出，请查看待养区";
        } else text = "已收回待养区";
      }
      if (catchResult?.fish?.id === f.id) catchResult = null;
    }
    update();
    if (panel !== session) return;
    panel.confirm = "";
    if (entered.length) {
      panel.view = "home";
      panel.slot = entered[0];
      focus = "slot-"+panel.slot;
      panel.id = null;
      panel.scroll = 0;
      catchResult = null;
    }
    if (returned) {
      panel.id = returned.id;
      panel.filter = "all";
      panel.sort = "best";
      panel.query = "";
      panel.scroll = 0;
    }
    paint(focus || (panel.view === "home" ? "home" : "wait"));
    entered.forEach((slot,j) => arrival(slot,j*55));
    if (returned) GardenFX.flyTo(from,byOp("wait"),fishArt(returned.kind),{panel:true,size:64,lift:52});
    if (coins) GardenFX.receive(from,[{key:"coin",art:coinSprite,count:coins}]);
    GardenFX.receiveFertilizers(from,before,state.fertilizers);
    if (text) message(text);
  }

  async function handle(button) {
    if (!panel || panel.busy || !button.isConnected) return;
    const op = button.dataset.op;
    if (op === "sort") return toggleSort();
    if (op.startsWith("sort-")) {
      panel.sort = op.slice(5);
      panel.confirm = "";
      panel.scroll = 0;
      return paint("sort");
    }
    if (panel.view === "wait" || panel.view === "pick") panel.scroll = $("#dialog .scroll").scrollTop;
    if (op === "cancel" || op === "undo") return back();
    if (op === "assign" && !selected()) return sync();
    if (op === "assign" && vacancy(selected()) < 0) {
      panel.view = "target";
      panel.target = -1;
      return paint("slot-"+(isCreature(selected().kind) ? R.farmSlots : 0));
    }
    if (["place","assign","commit","fill","collect"].includes(op)) {
      const session = panel;
      session.busy = true;
      button.disabled = true;
      try { await commit(op,button); }
      finally { session.busy = false; button.disabled = false; }
      return;
    }
    panel.confirm = "";
    if (op === "home" || op === "wait") {
      panel.view = op;
      panel.target = -1;
      return paint(op);
    }
    if (op.startsWith("filter-") || op === "clear") {
      if (op === "clear") panel.query = "";
      else panel.filter = op.slice(7);
      panel.scroll = 0;
      return paint(op === "clear" ? "wait" : op);
    }
    if (op.startsWith("slot-") || op === "change") {
      const i = op === "change" ? panel.slot : Number(op.slice(5));
      if (panel.view === "target") {
        if (!selected() || show(i) !== isCreature(selected().kind)) return;
        panel.target = i;
      }
      else {
        panel.slot = i;
        if (!resident(i) || op === "change") {
          Object.assign(panel,{view:"pick",id:null,sort:"best",query:"",scroll:0});
          return paint("cancel");
        }
      }
    } else if (op.startsWith("bag-")) panel.id = Number(op.slice(4));
    else if (["recall","release","sell"].includes(op)) panel.confirm = op;
    if (button.classList.contains("tile")) {
      $("#dialog .tile[aria-pressed=true]")?.setAttribute("aria-pressed","false");
      button.setAttribute("aria-pressed","true");
    }
    refreshDetail();
    if (panel.confirm) byOp("undo").focus({preventScroll:true});
  }

  return { open, handle, sync, tick, back, dismiss };
})();
