// 日记与账本只保存本次打开期间的阅读位置。同步、切页时始终从当前存档读取内容。
const GardenJournal = (() => {
  let selection, filter, expanded, scroll;
  function reset() {
    selection = {id:null, open:false, flipped:false, top:0};
    filter = "all";
    expanded = null;
    scroll = {all:0, income:0, expense:0};
  }
  reset();

  const diaryWelcome = "来到庄园，收到见面礼";
  const diaryDayRecorded = (day) => Number.isSafeInteger(day) && day >= 0;
  const diaryLootCount = ({ key, count }) => key === "water" ? `${count} 滴` : `×${count}`;

  function diaryRecords(crops, fish) {
    const memories = state.memories.filter((entry) =>
      diaryDayRecorded(entry?.day) && typeof entry.text === "string" && entry.text.trim());
    const welcomeDays = new Set(memories.filter(({ text }) => text === diaryWelcome).map(({ day }) => day));
    const cropsByText = new Map(crops.map((entry) => [`${entry.day}:${entry.title}`, entry]));
    const records = new Map();
    // 同日延续日志顺序。早期记录被截断后，仍可由图鉴补回初次相遇和首次收获。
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
        records.set(id, { id, day, title: text, kind: "reward", group: welcome ? "庄园见面礼" : "成长奖励", level, welcome, items });
      } else {
        const name = text.split("建好了")[0];
        const key = text.includes("建好了") && facilityKey(name);
        if (key) {
          // 同名设施限建一次。旧账可能已滚出最近 60 笔；只有实际存在的建造扣款才提供跳转。
          const bill = state.ledger.find(row => row.text === `建造${name}` && row.amount < 0 && ledgerDay(row) === day);
          records.set(id, {id, day, key, name, title:text, kind:"facility", group:"设施建成", bill});
        } else records.set(id, { id, day, title: text, kind: "memory", group: "庄园记事" });
      }
    }
    for (const entry of [...crops, ...fish]) {
      if (!records.has(entry.id)) records.set(entry.id, entry);
    }
    return [...records.values()].sort((a, b) => b.day - a.day);
  }

  const facilityKey = name => name === "海水过滤器" ? "purifier" :
    Object.keys(M.FACILITIES).find(key => M.FACILITIES[key].name === name);
  const facilityArt = key => key === "purifier" ? FarmFacilities.purifierArt(1) : FarmFacilities.art(key);
  const ledgerDay = row => Math.floor(row.at / 24);
  const billId = row => JSON.stringify([row.at,row.text,row.amount]);
  const dayTitle = day => `<h3 class="journal-day">第 ${day} 天 ${day === M.day(state) ? "<small>今天</small>" : ""}</h3>`;
  const switchBook = ledger => `<button class="button journal-switch" data-action="${ledger ? "ledger" : "memories"}">
    ${FarmArt.ui(ledger ? "coin" : "receipt")}${ledger ? "积分账本" : "庄园日记"}<i aria-hidden="true">›</i></button>`;
  const empty = (art, title, text) => `<section class="journal-empty">${art}<h3>${title}</h3><p>${text}</p></section>`;

  function diaryArt(entry) {
    if (entry.kind === "facility") return facilityArt(entry.key);
    if (entry.welcome) return FarmArt.ui("house");
    if (entry.kind === "fish") return fishArt(entry.key);
    if (entry.kind === "crop") return FarmArt.icon(entry.key);
    if (entry.kind === "reward") return FarmArt.ui("crate");
    return dockArt("atlas");
  }

  function diaryFacts(facts) {
    return `<dl class="diary-facts">${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;
  }

  function diaryEntryDetail(entry, expanded = false) {
    let description = "", facts = [], catalogue = [];
    const { key, kind } = entry;
    if (kind === "facility") {
      description = entry.title;
      if (key === "purifier") facts = [["初始等级", "Lv.1"], ["每日产水", R.purifierLevels[0].water + " 滴"]];
    } else if (kind === "crop") {
      const crop = M.CROPS[key];
      description = `${crop.name}已收录到作物图鉴，之后的采收会继续累计。`;
      facts = [["累计收获", `${state.cropDex[key].count} 次`], ["基础成熟时间", shortDuration(crop.first)]];
      catalogue = [
        ["收获轮次", `${crop.harvests} 轮`],
        ["卖出价", crop.sell === null ? "不可出售" : `${crop.sell} 积分 / ${crop.fertilizer ? "束" : "份"}`],
        ["种子价", crop.price === null ? "不可购买" : `${crop.price} 积分 / 包`]
      ];
    } else if (kind === "fish") {
      const fish = FISH[key];
      description = fish.description;
      facts = [["水域", fish.water === "fresh" ? "淡水" : "海水"], ["体长", fishSize(key)]];
      catalogue = [
        ["类别", fish.group === "creature" ? "观赏水族" : "鱼类"],
        ["卖出价", `${M.sellPrice(key, FISH)} 积分`],
        fish.fertilizer ? ["产出肥料", M.FERT[fish.fertilizer].name] : ["入住位置", "观赏位"]
      ];
    } else if (kind === "reward" && !entry.welcome) {
      const lv = entry.level, { plots, crops } = M.unlocksAt(lv);
      const facilities = levelFacilityUnlocks(lv);
      const unlocks = [];
      if (plots === 1) unlocks.push(`第 ${M.plotsOpen(lv)} 块地自动开放`);
      else if (plots > 1) unlocks.push(`自动开放 ${plots} 块地`);
      if (crops.length) unlocks.push(`商店上新${crops.map((crop) => M.CROPS[crop].name).join("和")}种子`);
      if (facilities.length) unlocks.push(`开放${facilities.join("、")}`);
      if (unlocks.length) description = `升到 Lv.${lv} 时，${unlocks.join("，")}。`;
    }
    const picture = expanded && catalogue.length ? diaryFacts(catalogue) :
      `<div class="journal-object">${diaryArt(entry)}</div>${kind === "fish" ?
        `<b class="journal-rank" data-rank="${esc(FISH[key].quality)}">${esc(FISH[key].quality)}</b>` : ""}`;
    return `<div class="diary-photo" data-kind="${kind}" data-flipped="${expanded}">${picture}</div>
      <header><small>第 ${entry.day} 天 · ${entry.group}</small><h3 id="diaryEntryTitle">${esc(entry.name || entry.title)}</h3>
      ${description ? `<p>${esc(description)}</p>` : ""}</header>
      ${entry.items ? `<ul class="diary-loot">${entry.items.map(item => `<li>
        <span class="journal-object">${item.art}</span>${item.name} ${diaryLootCount(item)}</li>`).join("")}</ul>
        <strong class="diary-claimed">✓ 奖励已收下</strong>` : ""}
      ${facts.length ? diaryFacts(facts) : ""}
      ${catalogue.length ? `<button class="button primary diary-turn" aria-expanded="${expanded}">${FarmArt.ui(expanded ? "back" : "receipt")}${expanded ? "翻回纪念照" : "查看图鉴资料"}</button>` : ""}
      ${entry.bill ? `<button class="button primary diary-cost">${FarmArt.ui("coin")}查看建造支出</button>` : ""}`;
  }

  function turnBack() {
    const flip = $("#dialog .diary-turn[aria-expanded=true]");
    if (!flip?.getClientRects().length) return false;
    flip.click();
    return true;
  }

  function diary() {
    const crops = Object.entries(state.cropDex).flatMap(([key, found]) =>
      Object.hasOwn(M.CROPS, key) && diaryDayRecorded(found?.first) ? [{
        id: `crop:${key}`, key, day: found.first, kind: "crop", group: "首次收获",
        title: `第一次收获「${M.CROPS[key].name}」`
      }] : []);
    const fish = Object.entries(state.discoveries).flatMap(([key, day]) => {
      if (!Object.hasOwn(FISH, key) || !diaryDayRecorded(day)) return [];
      const f = FISH[key];
      return [{
        id: `fish:${key}`, key, day, kind: "fish", group: "初次相遇",
        title: `初次遇见「${f.name}」`
      }];
    });
    const records = diaryRecords(crops, fish);
    const remembered = records.find(entry => entry.id === selection.id);
    let selected = remembered || records[0];
    if (!remembered) selection = {id:selected?.id, open:false, flipped:false, top:0};
    const oldFocus = document.activeElement;
    const cover = `<div class="journal-head">
      <span>${FarmArt.ui("house")}相伴 <b>${M.day(state)}</b> 天</span>
      <span>${FarmArt.ui("sprout")}作物 ${crops.length}<i>种</i></span>
      <span>${FarmArt.ui("fish")}水族 ${fish.length}<i>种</i></span>
      ${switchBook(true)}</div>`;
    const list = records.map((entry,i) => {
      const label = entry.kind === "fish" ? FISH[entry.key].name : entry.kind === "crop" ? M.CROPS[entry.key].name : entry.name || entry.title;
      return `${records[i-1]?.day !== entry.day ? dayTitle(entry.day) : ""}
        <button class="diary-record" data-diary-entry="${esc(entry.id)}" data-kind="${entry.kind}"
          aria-pressed="${entry === selected}" aria-controls="diaryEntry">
          <span class="journal-object" aria-hidden="true">${FarmArt.deferCatalogImages(diaryArt(entry))}</span>
          <span><strong>${esc(label)}</strong><small>${esc(entry.group)}${entry.kind === "fish" ? " · "+esc(FISH[entry.key].quality) : ""}</small></span>
          <i aria-hidden="true">›</i></button>`;
    }).join("");
    const body = selected ? `<div class="diary-layout" data-entry-open="${selection.open}">
      <div class="diary-list manor-scrollbar" role="region" aria-label="日记记录">${list}</div>
      <div class="journal-rings" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <section class="diary-detail manor-scrollbar" id="diaryEntry" aria-labelledby="diaryEntryTitle">
        <button class="diary-back">${FarmArt.ui("back")}返回记录</button>
        <div class="diary-detail-content" aria-live="polite">${diaryEntryDetail(selected,selection.flipped)}</div>
      </section></div>` : empty(FarmArt.ui("house"), "日记还是空的", "首次收获作物和遇见水族时，日记就有了第一页。");
    showDialog("庄园日记", "", cover + `<div class="journal-paper">${body}</div>`, "", false, "diary-dialog");
    if (!selected) return;
    const layout = $(".diary-layout"), stream = $(".diary-list"), detail = $(".diary-detail");
    const content = $(".diary-detail-content"), back = $(".diary-back");
    const current = () => stream.querySelector('[aria-pressed="true"]');
    const remember = () => { if (stream.isConnected && stream.clientHeight) selection.top = stream.scrollTop; };
    stream.scrollTop = selection.top;
    stream.addEventListener("scroll", remember);
    disposeCatalogImages = FarmArt.mountCatalogImages(stream, ".diary-record");
    if (oldFocus?.matches(".diary-record,.diary-back,.diary-turn,.diary-cost")) {
      const selector = [".diary-back",".diary-turn",".diary-cost"].find(cls => oldFocus.matches(cls));
      const next = selector ? detail.querySelector(selector) : current();
      next?.focus({preventScroll:true});
    }
    layout.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button === back) {
        selection.open = false;
        layout.dataset.entryOpen = "false";
        stream.scrollTop = selection.top;
        current().focus({preventScroll:true});
        return;
      }
      if (button.matches(".diary-cost")) {
        remember();
        ledger(selected.bill);
        return;
      }
      const flip = button.matches(".diary-turn");
      if (!flip) {
        const next = records.find(e => e.id === button.dataset.diaryEntry);
        if (!next) return;
        remember();
        current().setAttribute("aria-pressed","false");
        button.setAttribute("aria-pressed","true");
        selected = next;
        selection.id = next.id;
        selection.open = true;
        layout.dataset.entryOpen = "true";
      }
      selection.flipped = flip && !selection.flipped;
      content.innerHTML = FarmArt.html(diaryEntryDetail(selected,selection.flipped));
      detail.scrollTop = 0;
      if (flip) content.querySelector(".diary-turn").focus({preventScroll:true});
      else if (back.getClientRects().length) back.focus({preventScroll:true});
    });
  }

  // 只解释已知的账本格式。旧版、混合出售等记录保留原文和实际总额，不用当前价格倒推。
  function transaction(row) {
    const {text,amount} = row;
    const build = text.match(/^建造(.+)$/);
    const key = build && facilityKey(build[1]);
    if (key) return {art:facilityArt(key), detail:"设施建造 · 1 台"};
    if (text.startsWith("海水过滤器升级") || text.startsWith("升级堆肥箱")) return {art:FarmArt.ui("build"), detail:"设施升级"};
    if (text === "淡水鱼苗袋") return {art:FarmArt.fryBag(),detail:"水族用品 · 1 袋"};
    const batch = text.match(/^(购买|卖出|兑换)(.+?) × (\d+)$/);
    if (batch) {
      const [,action,name,n] = batch, count = Number(n), seed = action === "购买";
      if (name === "待养水族" && action === "卖出") return {art:FarmArt.ui("fish"), detail:`批量卖出 · ${count} 位`};
      const crop = Object.keys(M.CROPS).find(k => M.CROPS[k].name + (seed ? "种子" : "") === name);
      const bait = name === "鱼饵";
      if (!crop && !bait) return {art:FarmArt.ui("coin"),detail:"庄园收支"};
      const art = bait ? FarmArt.ui("bait") : seed ? FarmArt.packet(crop) : FarmArt.icon(crop);
      const unit = seed ? "包" : crop && M.CROPS[crop].fertilizer ? "束" : "份";
      const detail = count && amount % count === 0 ?
        `${Math.abs(amount) / count} 积分 × ${count} ${unit}` : `${action} · ${count} ${unit}`;
      return {art,detail};
    }
    const sold = text.match(/^(卖出|赎回)(.+)$/);
    const fish = sold && Object.keys(FISH).find(k => FISH[k].name === sold[2]);
    if (fish) return {art:fishArt(fish),detail:`水族${sold[1]} · 1 位`};
    return {art:FarmArt.ui("coin"),detail:"庄园收支"};
  }

  function ledger(target) {
    if (target) {
      filter = "expense";
      expanded = billId(target);
    }
    const rows = state.ledger.slice().reverse();
    const income = rows.reduce((n,row)=>n+Math.max(0,row.amount),0);
    const filters = [["all","全部"],["income","收入"],["expense","支出"]];
    const canSell = M.quoteAllCropSales(state).sold > 0;
    const shown = rows.filter(row => filter === "all" || (filter === "income" ? row.amount>0 : row.amount<0));
    const oldFocus = document.activeElement;
    const active = shown.findIndex(row => billId(row) === expanded);
    if (active < 0) expanded = null;
    const tests = GardenLive.testing;
    const head = `<div class="journal-head"><span class="ledger-balance">${coinSprite}${tests?"测试积分":"我的积分"} <b>${state.wallet}</b></span>${switchBook(false)}</div>`;
    const tabs = filters.map(([key,name]) => `<button data-flow="${key}" aria-pressed="${filter===key}">${name}</button>`).join("");
    const list = shown.map((row,i) => {
      const {art,detail} = transaction(row), plus = row.amount > 0, day = ledgerDay(row);
      return `${!i || ledgerDay(shown[i-1]) !== day ? dayTitle(day) : ""}
        <div class="ledger-entry">
          <button data-bill="${i}" aria-expanded="${active===i}">
            <span class="journal-object">${FarmArt.deferCatalogImages(art)}</span><span>${esc(row.text)}</span>
            <b data-flow="${plus?"income":"expense"}">${plus?"+":"−"}${Math.abs(row.amount)}</b><i aria-hidden="true">›</i>
          </button>
          <div class="ledger-equation"><span>${esc(detail)}</span><b>${plus?"收入":"支出"} ${Math.abs(row.amount)} 积分</b></div>
        </div>`;
    }).join("");
    const blank = empty(coinSprite, rows.length ? filter==="income"?"暂无收入":"暂无支出" : "还没有庄园收支",
      rows.length ? "切换到全部，查看其他记录。" : "买入物品或卖出收获后，账目会记在这里。");
    const body = `<section class="journal-paper">
      ${rows.length ? `<div class="ledger-filters" role="group" aria-label="收支分类">${tabs}</div>` : ""}
      ${list ? `<div class="ledger-list manor-scrollbar" role="region" aria-label="庄园收支">${list}</div>` : blank}
      <footer><div><strong>${tests?"测试账本 · 不影响正式积分":"与轻笺共用积分"}</strong>
      <small>${rows.length ? `近 ${rows.length} 笔收支` : "仅记录庄园收支"}${income ? ` · 收入 <b data-flow="income">+${income}</b>` : ""}</small></div>
      <button class="button primary" data-action="shop-tab" data-tab="${canSell ? "sell-crops" : "seeds"}">${canSell ? FarmArt.ui("basket")+"出售收获" : dockArt("shop")+"去商店"}</button></footer></section>`;
    showDialog("积分账本","",head+body,"",false,"ledger-dialog");
    const panel = $(".ledger-dialog .journal-paper"), stream = panel.querySelector(".ledger-list");
    const selectedFilter = panel.querySelector('[aria-pressed="true"]');
    if (oldFocus?.matches(".ledger-filters button")) selectedFilter?.focus({preventScroll:true});
    if (stream) {
      stream.scrollTop = scroll[filter];
      stream.addEventListener("scroll", () => { if (stream.isConnected) scroll[filter] = stream.scrollTop; });
      disposeCatalogImages = FarmArt.mountCatalogImages(stream,".ledger-entry");
      const opened = stream.querySelector('[aria-expanded="true"]');
      if (target) opened?.parentElement.scrollIntoView({block:"nearest"});
      if (target || oldFocus?.matches("[data-bill]")) (opened || selectedFilter)?.focus({preventScroll:true});
    }
    panel.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (button?.dataset.flow && button.dataset.flow !== filter) {
        if (stream) scroll[filter] = stream.scrollTop;
        filter = button.dataset.flow;
        expanded = null;
        ledger();
        return;
      }
      if (!button?.hasAttribute("data-bill")) return;
      const open = button.getAttribute("aria-expanded") !== "true";
      stream.querySelector('[aria-expanded="true"]')?.setAttribute("aria-expanded","false");
      expanded = open ? billId(shown[button.dataset.bill]) : null;
      button.setAttribute("aria-expanded",String(open));
      if (open) button.parentElement.scrollIntoView({block:"nearest"});
    });
  }

  return {diary,ledger,reset,turnBack};
})();
