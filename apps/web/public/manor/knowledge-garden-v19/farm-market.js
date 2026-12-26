// 商店只保存浏览位置和当前报价。金额、库存、赎回资格均由庄园模型决定。
const FarmMarket = (() => {
  const modes = { buy:["购买","pouch"], sell:["出售","basket"], buyback:["赎回","receipt"] };
  const tabs = { seeds:["种子","sprout"], aquatic:["水族用品","fish"], facilities:["设施","house"],
    "sell-crops":["收获物","basket"], "sell-fish":["待养水族","fish"] };
  const categories = { buy:["seeds","aquatic","facilities"], sell:["sell-crops","sell-fish"], buyback:["buyback"] };
  const icon = key => FarmArt.ui(key, "ico ico-" + key);
  const money = n => icon("coin") + n;
  const pressed = value => `aria-pressed="${!!value}"`;
  const off = value => value ? "disabled" : "";
  const button = (cmd, label, cls = "wood", attrs = "") =>
    `<button type="button" class="${cls}" data-action="market" data-cmd="${cmd}" ${attrs}>${label}</button>`;
  const main = (label, disabled = false) => button("trade", label, "wood main", off(disabled));
  const object = (art, cls = "") => `<span class="object ${cls}" aria-hidden="true">${art}</span>`;
  const line = (ic,k,v) => `<div><span>${icon(ic)}${k}</span><b>${v}</b></div>`;
  const time = until => `<span data-until="${until}">${clockTime(Math.max(0, until - state.now))}</span>`;
  const fishText = key => `${FISH[key].quality} · ${FISH[key].size} cm`;
  const cropArt = (key, seed) => `<span class="bag-art">${FarmArt.inventoryArt(key,seed)}</span>`;
  let session, panel, unmount, busy, plot, gift, recent, confirmation;
  let tab, positions, selected, last, qty, list, receipts;
  const mode = () => tab === "buyback" ? tab : tab.startsWith("sell-") ? "sell" : "buy";
  const current = () => list.find(i => i.key === selected[tab]);
  const bulk = () => confirmation?.bulk;
  const visible = () => panel?.isConnected && !$("#modal").hidden && session === state;
  const seedCount = () => Object.values(M.CROPS).filter(c => c.price !== null).length;
  const supplies = () => [
    {key:"bait",name:"普通鱼饵",price:R.baitCost,unit:"份",art:FarmArt.ui("bait","bait-art"),num:state.bait},
    {key:"fry",name:"淡水鱼苗袋",price:R.fryPrice,unit:"袋",art:FarmArt.fryBag(),num:M.fryLeft(state)}
  ];
  function items() {
    const level = M.level(state);
    switch (tab) {
      case "seeds":
        return Object.entries(M.CROPS).filter(([,c]) => c.price !== null)
          .sort(([,a],[,b]) => a.unlock - b.unlock || a.first - b.first)
          .map(([key,c]) => ({key, c, name:c.name, price:c.price, unit:"包", num:state.seeds[key] || 0,
            lock:level < c.unlock && c.unlock, art:cropArt(key,true)}));
      case "aquatic": return supplies();
      case "facilities":
        return FarmFacilities.cards().map(d => ({key:d.key, d, name:d.def.name, price:d.def.cost, unit:"台",
          lock:!d.owned && level < d.def.gardenLevel && d.def.gardenLevel, art:d.illustration}));
      case "sell-crops":
        return Object.entries(state.crops).filter(([key,n]) => n > 0 && M.CROPS[key]?.sell != null)
          .map(([key,num]) => ({key,num,name:M.CROPS[key].name,price:M.CROPS[key].sell,unit:"份",art:cropArt(key,false)}));
      case "sell-fish": {
        const groups = new Map();
        for (const {fish,points} of M.quoteWaitingFishSale(state,FISH).items) {
          const key = fish.kind;
          if (!groups.has(key)) groups.set(key,{key,fish,num:0,price:points,name:FISH[key].name,unit:"位",art:fishArt(key,false,true)});
          groups.get(key).num++;
        }
        return [...groups.values()];
      }
      case "buyback":
        return receipts.map(r => ({key:String(r.id), receipt:r, fish:r.fish, until:r.soldAt+R.buybackHours,
          name:FISH[r.fish.kind].name, price:M.buybackCost(r), art:fishArt(r.fish.kind,false,true)}));
    }
  }
  function card(i) {
    const active = pressed(i.key === selected[tab]) + ` data-market-key="${i.key}"`;
    const price = i.lock ? icon("lock")+"Lv."+i.lock : i.d?.owned ? (i.d.ready ? "可领取" : "已建成") : money(i.price);
    const cost = `<span class="cost">${price}${i.c && !i.lock ? `<small class="each"> · ${i.c.first}h</small>` : ""}</span>`;
    const art = object(i.art, i.fish && clearBodySpecies.has(i.fish.kind) ? "deep-water" : "");
    if (i.receipt) return button("pick", `${art}<span><strong>${i.name}</strong><small>剩余 ${time(i.until)}</small></span>${cost}`, "wood receipt", active);
    if (tab === "aquatic") {
      const bait = i.key === "bait";
      const label = bait ? `库存 ${i.num} 份` : i.num ? `今日余 ${i.num} / ${R.fryDaily} 袋` : "明天补货";
      return button("pick", `${art}<span class="offer"><strong>${i.name}</strong><small>${bait ? "免费次数用完后每竿 1 份" : "随机获得 1 位淡水伙伴"}</small><span class="cost">${money(i.price)} 积分 / ${i.unit}</span><em>${label}</em></span>`, "item", active);
    }
    const badge = mode() === "sell" ? `<span class="tag">×${i.num}</span>` : "";
    return button("pick", `${badge}${art}<strong>${i.name}</strong>${cost}`, "item"+(i.lock?" dim":""), active);
  }
  function maxQty(i) {
    return i.c ? 10 : i.key === "bait" ? R.baitBundleCount : tab === "sell-crops" ? i.num : 1;
  }
  function stepper(i) {
    const max = maxQty(i);
    const quick = n => button("qty:"+n,String(n),"wood",pressed(qty===n));
    return `<div class="adjust"><span class="which">数量</span>
      ${button("minus","−","wood step",off(qty<=1)+' aria-label="减少数量"')}
      <output aria-live="polite">${qty}</output>
      ${button("plus","＋","wood step",off(qty>=max)+' aria-label="增加数量"')}
      ${max>5 ? quick(5) : ""}
      ${tab==="sell-crops" ? button("qty:"+max,"全部","wood",pressed(qty===max)) : quick(max)}</div>`;
  }
  function showcase(i) {
    // 每次生成独立的 SVG 裁切 ID，详情不能引用已滚出货架的图片节点。
    if (i.fish) return `<div class="showcase spec-pool${clearBodySpecies.has(i.fish.kind)?" deep-water":""}">${object(fishArt(i.fish.kind))}</div>`;
    return `<div class="showcase"><div class="canopy"><i>${"<b></b>".repeat(11)}</i></div>
      ${object(i.art,i.c?"pair":"")}${i.c ? object(cropArt(i.key,false),"fruit") : ""}</div>`;
  }
  function details({item,title,sub,facts,note,adjust,bill="",balance="",alert,actions}) {
    return `${showcase(item)}<div class="caption"><h3>${title}</h3><p>${sub}</p></div>
      <div class="facts">${facts}</div>${adjust || `<div class="note${confirmation?" alert":""}">${note}</div>`}
      <div class="checkout"><div class="bill"><span>${bill}</span><strong class="${alert?"alert":""}">${balance}</strong></div>
      <div class="pay">${actions}</div></div>`;
  }
  function purchase(i) {
    const cost = i.key==="bait" ? M.baitPrice(qty) : i.price * qty;
    const short = cost > state.wallet, soldOut = i.key==="fry" && !i.num;
    const action = i.d ? "建造" : i.key==="fry" ? "购买并打开" : `购买 ${qty} ${i.unit}`;
    const reason = i.lock ? icon("lock")+"尚未解锁" : soldOut ? "明天补货" : short ? "积分不足" : "";
    const v = {item:i,title:i.name,bill:`单价 ${i.price} 积分 / ${i.unit}`,alert:short,
      balance:short ? `还差 ${cost-state.wallet} 积分` : `剩余 ${state.wallet-cost} 积分`,
      actions:main(reason || action+"　"+money(cost),!!reason)};
    if (i.c) {
      const c = i.c;
      v.title += "种子";
      v.sub = FarmUI.TYPE_TEXT[c.type] + ` · 首浇 ${M.firstWaterCost(i.key)} 滴 · 库存 ${i.num} 包`;
      v.facts = line("clock","首收时间",c.every ? `${c.first}h · 每 ${c.every}h 再收` : c.first+" 小时")
        + line("basket",FarmUI.harvestRounds(c),`每包全卖净赚 ${c.sell*c.harvests-c.price} 分`);
      v.adjust = !i.lock && stepper(i);
      if (plot !== null) v.actions = `<button class="wood" data-action="dialog-back">返回第 ${plot+1} 块地</button>`+v.actions;
      else if (recent===i.key && i.num && FarmUI.plotsIn("empty").length)
        v.actions = `<button class="wood" data-action="seed-select" data-seed="${i.key}">去播种</button>`+v.actions;
    } else if (i.key==="bait") {
      v.sub = `今日剩 ${remainingCasts()} 次免费 · 库存 ${i.num} 份`;
      v.facts = line("bait","单份售价",i.price+" 积分")+line("pouch","一次买 "+R.baitBundleCount+" 份","合计 "+M.baitPrice(R.baitBundleCount)+" 积分");
      if (qty === R.baitBundleCount) v.bill = `已省 ${i.price*qty-cost} 积分`;
      v.adjust = stepper(i);
    } else if (i.key==="fry") {
      v.sub = `每天限购 ${R.fryDaily} 袋 · 今日余 ${i.num} 袋`;
      v.facts = line("fish","每袋随机获得","1 位淡水伙伴")+line("crate","打开后送入","待养区");
      v.note = "购买后立即打开，可能获得已有的水族。";
      if (gift) {
        const kind = gift.fish.kind;
        v.item = {fish:gift.fish};
        v.title = FISH[kind].name;
        v.sub = (gift.discovered?"初次相遇 · ":"")+fishText(kind);
        v.note = "已送入养鱼舱的待养区";
        v.bill = "今日还可买 "+i.num+" 袋";
        v.alert = false;
        v.balance = "余额 "+state.wallet+" 积分";
        v.actions = button("cancel","继续逛逛","wood main");
      }
    } else if (i.d) {
      const d = i.d;
      v.sub = d.owned ? (d.level ? "Lv."+d.level+" · " : "")+"已建成" : `庄园 Lv.${d.def.gardenLevel} 解锁 · 限建 1 台`;
      v.facts = line("clock","设施效果",d.metric)+line("house",d.owned?"当前状态":"建造费用",d.owned?d.status:cost+" 积分");
      v.note = d.description;
      v.bill = d.owned ? "庄园内可用" : "建在庄园固定位置";
      if (d.owned) { v.balance = ""; v.actions = d.primary; }
      v.actions = `<button class="wood" data-action="facility-detail" data-facility="${i.key}" data-origin="shop">设施详情</button>`+v.actions;
      if (confirmation) {
        v.note = "确认建造"+i.name+"？将扣除 "+cost+" 积分。";
        v.actions = button("cancel","取消")+main("确认建造 "+money(cost));
      }
    }
    if (i.lock) {
      v.bill = "当前 Lv."+M.level(state);
      v.balance = "Lv."+i.lock+" 解锁";
      v.alert = false;
      v.note = i.d ? i.d.description : "提升庄园等级后即可购买。";
    }
    return details(v);
  }
  function quote(all) {
    const i = current();
    if (tab === "sell-fish") {
      const sale = M.quoteWaitingFishSale(state,FISH);
      const rows = all ? sale.items : sale.items.filter(row => row.fish.id === i.fish.id);
      return {sold:all?sale.sold:rows.length, points:all?sale.points:rows[0]?.points, ids:rows.map(row => row.fish.id)};
    }
    if (all) return M.quoteAllCropSales(state);
    return M.quoteCropSale(state,i.key,qty);
  }
  function sale(i) {
    const fish = tab === "sell-fish", all = bulk();
    const {sold,points} = confirmation?.quote || quote(false);
    const lost = Math.max(0,sold-R.buybackLimit);
    const drop = Math.max(0,receipts.length+Math.min(sold,R.buybackLimit)-R.buybackLimit);
    const warning = fish ? (lost ? `${lost} 位无法赎回。` : `${R.buybackHours} 小时内可赎回。`) + (drop ? `将移除最早 ${drop} 笔旧记录。` : "图鉴记录保留。")
      : "收获物售出后无法赎回。";
    const title = all ? "出售全部"+tabs[tab][0] : i.name;
    const sub = all ? `共 ${list.length} 种 · ${sold} ${i.unit}` : (fish?fishText(i.key):"收获物")+` · 持有 ${i.num} ${i.unit}`;
    const facts = all ? line("coin","预计获得","+"+points+" 积分")+line("crate","出售范围",tabs[tab][0])
      : line("coin","单价",i.price+" 积分")+line(fish?"fish":"basket","卖出后剩余",(i.num-sold)+" "+i.unit);
    return details({item:i,title,sub,facts,adjust:!fish && !confirmation && stepper(i),
      note:confirmation ? warning : `只出售 1 位，${R.buybackHours} 小时内可花 ${M.buybackPrice(i.price)} 积分赎回。`,
      bill:"可得 "+points+" 积分",balance:"售后余额 "+(state.wallet+points),
      actions:(confirmation ? button("cancel","取消") : "")+main((confirmation ? "确认出售" : `出售 ${sold} ${i.unit}`)+"　"+money("+"+points),!sold)});
  }
  function refund(i) {
    const fee = i.price-i.receipt.points, short = state.wallet<i.price;
    return details({item:i,title:i.name,sub:fishText(i.fish.kind)+" · 赎回后回到待养区",
      facts:line("receipt","原售价",i.receipt.points+" 积分")+line("pouch",fee ? `手续费 ${R.buybackFeePercent}%（向上取整）`:"原报价免手续费",fee+" 积分"),
      note:"剩余 "+time(i.until)+" · 到期后无法赎回",bill:"赎回价 "+i.price+" 积分",alert:short,
      balance:short ? "还差 "+(i.price-state.wallet)+" 积分" : "剩余 "+(state.wallet-i.price)+" 积分",
      actions:main(short?"积分不足":"确认赎回　"+money(i.price),short)});
  }
  function empty() {
    const [label,tip,ic] = {
      "sell-fish":["暂无待养水族","已入住的水族留在养鱼舱。","fish"],
      "sell-crops":["还没有收获物","采收后就可以来出售。","basket"],
      buyback:["赎回柜是空的",`售出的水族会在这里保留 ${R.buybackHours} 小时。`,"receipt"]
    }[tab];
    return `<div class="empty">${icon(ic)}<strong>${label}</strong>${tip}</div>`;
  }
  function counter() {
    const i = current();
    const content = panel.querySelector(".counter");
    content.scrollTop = 0;
    if (i) content.innerHTML = FarmArt.html(mode()==="sell" ? sale(i) : i.receipt ? refund(i) : purchase(i));
    else {
      const fish = tab !== "sell-crops";
      content.innerHTML = FarmArt.html(`<div class="empty">${object(fish?FarmArt.fryBag():FarmArt.packet("radish"))}
        ${button(fish?"goto:aquatic":"goto:seeds",fish?"看看水族用品" :"去挑种子")}</div>`);
    }
  }
  function remember() {
    if (visible() && !bulk()) positions[tab] = panel.querySelector(".stock").scrollTop;
  }
  function render() {
    unmount?.();
    receipts = M.buybackEntries(state).sort((a,b)=>a.soldAt-b.soldAt);
    list = items();
    if (!current()) { selected[tab] = list[0]?.key; qty = 1; }
    const m = mode(), stock = panel.querySelector(".stock");
    panel.querySelector("header").innerHTML = Object.entries(modes).map(([key,[name,ic]]) =>
      button("mode:"+key, icon(ic)+name+(key==="buyback" && receipts.length ? `<span class="count">${receipts.length}</span>` : ""), "wood",pressed(key===m))
    ).join("")+`<div class="money shop-wallet" aria-live="polite">${money(state.wallet)}<small>积分</small></div>`;
    panel.querySelector("nav").innerHTML = m==="buyback" ?
      `<div class="ttl"><b>水族 ${receipts.length} / ${R.buybackLimit}</b><span>售后 ${R.buybackHours} 小时 · 即将到期优先</span></div>` :
      categories[m].map(key => `<button type="button" data-action="shop-tab" data-tab="${key}" ${pressed(key===tab)}>${icon(tabs[key][1])+tabs[key][0]}${key==="seeds" ? " "+seedCount() : ""}</button>`).join("")
      + (m==="sell" ? button("bulk","出售全部","bulk",off(!list.length || bulk())) : "");
    const cls = tab==="aquatic" ? "supply" : tab==="facilities" ? "shelves big" : "shelves";
    const cards = bulk() ? `<div class="checklist">${list.map(i=>`<div>${object(i.art)}${i.name}<b>×${i.num}</b></div>`).join("")}</div>`
      : !list.length ? empty() : m==="buyback" ? list.map(card).join("") : `<div class="${cls}">${list.map(card).join("")}</div>`;
    stock.innerHTML = FarmArt.deferCatalogImages(FarmArt.html(cards));
    stock.scrollTop = bulk() ? 0 : positions[tab] || 0;
    unmount = FarmArt.mountCatalogImages(stock,".item,.receipt,.checklist > div");
    counter();
  }
  function open(next, target, key) {
    const restoreTabFocus = visible() && document.activeElement?.closest("nav") && next;
    const fresh = session !== state;
    if (fresh) {
      session = state;
      selected = {}; positions = {}; last = {};
      tab = "seeds"; recent = null;
    } else remember();
    plot = target;
    if (next && (tabs[next] || next==="buyback")) tab = next;
    last[mode()] = tab;
    if (key) selected[tab] = key;
    qty = 1;
    confirmation = gift = null;
    if (!visible()) {
      showDialog("商店","",`<header aria-label="交易方式"></header><div class="trade">
        <section class="goods"><nav aria-label="商品分类"></nav><div class="stock manor-scrollbar"></div></section>
        <section class="counter" aria-label="商品与结算"></section></div>`,"",false,"farm-shop-dialog",plot===null?"":"seed-picker");
      panel = $("#dialog .dialog-body");
    }
    render();
    if (restoreTabFocus) panel.querySelector("nav [aria-pressed=true]")?.focus({preventScroll:true});
    if (key) panel.querySelector('[data-market-key][aria-pressed=true]')?.scrollIntoView({block:"nearest"});
  }
  function dismiss() {
    remember();
    unmount?.();
    panel = unmount = gift = confirmation = list = receipts = null;
  }
  function back() {
    if (!visible() || (!confirmation && !gift)) return false;
    const restore = bulk();
    confirmation = gift = null;
    if (restore) render(); else counter();
    return true;
  }
  function tick() {
    if (!visible() || busy) return;
    if (receipts.some(r => r.soldAt+R.buybackHours <= state.now)) {
      remember();
      confirmation = null;
      render();
      return;
    }
    if (tab === "facilities" && current()?.d.owned) {
      const i = current();
      const d = FarmFacilities.cards().find(card => card.key === i.key);
      if (d.status !== i.d.status || d.ready !== i.d.ready) {
        i.d = d;
        panel.querySelector('[data-market-key][aria-pressed=true] .cost').textContent = d.ready ? "可领取" : "已建成";
        counter();
      }
    }
    if (tab !== "buyback") return;
    panel.querySelectorAll("[data-until]").forEach(el => {
      const text = clockTime(+el.dataset.until-state.now);
      if (el.textContent !== text) el.textContent = text;
    });
  }
  async function execute(i, all) {
    switch (tab) {
      case "seeds": return M.buySeed(state,i.key,qty);
      case "aquatic": return i.key==="bait" ? M.buyBait(state,qty) : M.buyFry(state,FISH);
      case "facilities": return i.key==="purifier" ? M.buyPurifier(state) : M.buyFacility(state,i.key);
      case "buyback": return M.buyback(state,i.receipt.id,FISH,i.price);
      case "sell-crops": return all ? M.sellAllCrops(state) : M.sellCrop(state,i.key,qty);
      case "sell-fish": return all ? M.sellAllWaitingFish(state,FISH) : M.sell(state,i.fish.id,FISH);
    }
  }
  async function trade(b) {
    const i = current(), saleMode = mode()==="sell";
    if (!i || i.lock || i.d?.owned || gift) return;
    if (!confirmation && (saleMode || i.d)) {
      confirmation = {quote:saleMode ? quote(false) : null};
      counter();
      return;
    }
    if (saleMode && JSON.stringify(quote(bulk())) !== JSON.stringify(confirmation.quote)) {
      open(tab,plot);
      return toast("库存已变化，请重新确认出售");
    }
    remember();
    const origin = panel.querySelector(".showcase").getBoundingClientRect();
    const owner = state, amount = qty;
    busy = true;
    b.disabled = true;
    try {
      const result = await execute(i,bulk());
      if (owner !== state) return;
      update();
      const here = visible() && b.isConnected;
      if (here) {
        confirmation = null;
        qty = 1;
        if (result && i.c) recent = i.key;
        if (result?.fish && i.key==="fry") gift = result;
        render();
      } else if (visible()) open(tab,plot);
      else FarmUI.refreshInventory();
      if (!result) return toast("交易未完成，请检查余额和库存");
      if (saleMode) {
        const points = result.points ?? result;
        GardenFX.receive(origin,[{key:"coin",art:icon("coin"),count:points}]);
        toast(`已售出 ${result.sold || 1} ${i.unit} · +${points} 积分`);
      } else if (i.d || i.key==="fry") {
        if (here) GardenFX.pop(panel.querySelector(".showcase .object"));
        toast(i.d ? i.name+"已建成" : "获得"+FISH[result.fish.kind].name+" · 已送入待养区");
      } else {
        const art = i.c ? FarmArt.packet(i.key) : i.fish ? fishArt(i.fish.kind) : FarmArt.ui("bait");
        GardenFX.receive(origin,[{art,count:amount}]);
        toast(i.receipt ? i.name+"已回到待养区" : `${i.name}${i.c?"种子":""} +${amount} · 已收好`);
      }
    } finally {
      busy = false;
      if (b.isConnected) b.disabled = false;
    }
  }
  async function handle(b) {
    if (!visible() || busy || !b.isConnected || b.disabled) return;
    const [cmd,value] = b.dataset.cmd.split(":");
    if (cmd==="mode") open(last[value] || categories[value][0],plot);
    else if (cmd==="goto") open(value,plot);
    else if (cmd==="cancel") back();
    else if (cmd==="trade") await trade(b);
    else if (cmd==="bulk") {
      remember();
      confirmation = {bulk:true,quote:quote(true)};
      render();
    } else {
      if (cmd==="pick") {
        selected[tab] = b.dataset.marketKey;
        qty = 1;
        confirmation = gift = null;
        panel.querySelector('[data-market-key][aria-pressed=true]')?.setAttribute("aria-pressed","false");
        b.setAttribute("aria-pressed","true");
      } else {
        const n = cmd==="plus" ? qty+1 : cmd==="minus" ? qty-1 : Number(value);
        qty = Math.max(1,Math.min(n,maxQty(current())));
      }
      counter();
      if (cmd==="pick") GardenFX.pop(panel.querySelector(".showcase .object"));
    }
    if (!b.isConnected && visible()) {
      const focus = (confirmation && panel.querySelector('[data-cmd="cancel"]')) || panel.querySelector(`[data-cmd="${b.dataset.cmd}"]:not(:disabled)`) ||
        panel.querySelector('[data-cmd="cancel"], .adjust button:enabled, .pay button:enabled');
      focus?.focus({preventScroll:true});
    }
  }
  return {open,handle,back,dismiss,tick};
})();
