/* 首日引导只提供视觉定位，播种、收获和垂钓仍由场景原有控件处理。 */
const GardenGuide = (() => {
  const sprite = key => `<img alt="" draggable="false" src="knowledge-garden-v19/incoming/farm-r2/sprites/${key}.webp">`;
  const art = html => `<span class="guide-art" aria-hidden="true">${html}</span>`;

  function welcome() {
    const gift = M.LEVEL_REWARDS[1];
    return `<div class="guide-veil"></div>
      <section class="first-gift" role="dialog" aria-modal="true" aria-labelledby="guideTitle">
        <h2 class="spec-sign" id="guideTitle">${FarmArt.ui("leaves-left")}<b>庄园见面礼</b>${FarmArt.ui("leaves-right")}</h2>
        <div class="gift-paper">
          <div class="gift-scene" aria-hidden="true">
            <i></i><i></i><i></i><i></i>
            ${toolSprite("water")}${FarmArt.packet("radish")}${FarmArt.icon("radish")}${sprite("sparrow-1")}
          </div>
          <div class="gift-copy">
            <strong>欢迎来到知识庄园</strong>
            <p>种下第一包小萝卜，浇水后 ${M.CROPS.radish.first} 小时就能收获。</p>
            <div class="gift-items">
              <span>${art(FarmArt.ui("water"))}水滴 <b>× ${gift.water}</b></span>
              <span>${art(FarmArt.packet("radish"))}小萝卜种子 <b>× ${gift.seeds.radish}</b></span>
            </div>
            <button class="guide-btn guide-cta" data-action="guide-adopt">收下见面礼</button>
          </div>
        </div>
      </section>`;
  }

  function markup() {
    const guide = state.guide || (!state.adopted && "welcome");
    if (guide === "welcome") return welcome();
    const step = guide || (state.discoveryGuide && !state.casting && discoveryStep());
    if (!step || step === "place") return "";
    const [icon, title, hint] = {
      plant: [FarmArt.packet("radish"), "点亮起的土地", "选一包小萝卜种子"],
      water: [toolSprite("water"), "再点一下这块地", `用 ${M.firstWaterCost("radish")} 滴水开始浇灌`],
      bay: [sprite("tool-rod"), "点路牌去海湾", "作物会继续生长"],
      fish: [sprite("tool-rod"), "点水面的涟漪", "浮漂猛沉时，再点水面收线"],
      observe: [dockArt("aquarium"), "去看看新住客", "点养鱼舱查看产肥进度"]
    }[step];
    return `<div class="first-focus" data-step="${step}" hidden>
      <canvas aria-hidden="true"></canvas>
      ${step === "fish" ? '<i class="cast-rings" aria-hidden="true"></i>' : ""}
      <aside class="first-tip" role="note">${art(icon)}<div><strong>${title}</strong><small>${hint}</small></div></aside>
      ${guide ? "" : '<button data-action="guide-skip">稍后探索</button>'}
    </div>`;
  }

  // 按场景原画描外沿，包含木框、水面与前玻璃。移动菜园和海湾是两张不同的底图。
  const contours = {
    plot: [1300,620,128,207,275,304,"M157 209 Q158 207 162 207 L270 207 Q277 207 274 216 L258 280 L257 298 Q257 304 250 304 L136 304 Q128 303 128 298 L129 278 Z"],
    gardenPlot: [887,1774,85,597,429,769,"M121 607 Q125 597 140 597 L400 598 Q422 598 423 619 L429 746 Q429 769 409 769 L103 768 Q81 768 85 746 Z"],
    sign: [887,1774,629,366,870,477,"M632 373 Q632 366 641 366 L823 366 L870 421 L820 477 L637 477 Q629 477 629 467 Z"],
    glass: [1300,620,721,180,1283,486,"M721 235 C728 200 830 177 953 180 C1114 180 1266 218 1282 263 Q1285 270 1283 282 L1282 349 C1281 422 1221 482 1083 486 C952 490 819 444 759 380 Q721 341 721 297 Z"],
    bayGlass: [420,782,24,387,395,639,"M24 435 C24 408 102 387 207 387 C312 387 397 408 395 435 L395 581 C378 618 294 639 212 639 C126 639 47 614 25 581 Z"]
  };
  function outline(step) {
    const cal = FarmStage.cal();
    const key = step === "bay" ? "sign" : step === "observe" ? (cal.area ? "bayGlass" : "glass") :
      (cal.area ? "gardenPlot" : "plot");
    const [w,h,x0,y0,x1,y1,d] = contours[key];
    const frame = FarmStage.frame();
    const sx = frame.sx * cal.image[0] / w, sy = frame.sy * cal.image[1] / h;
    const path = new Path2D();
    path.addPath(new Path2D(d), new DOMMatrix([sx,0,0,sy,frame.ox,frame.oy]));
    const cx = frame.ox + (x0 + x1) * sx / 2;
    const top = frame.oy + y0 * sy, bottom = frame.oy + y1 * sy;
    const selector = step === "bay" ? ".area-road-sign" : step === "observe" ? ".aquarium-hit" : '.farm-plot[data-plot="0"]';
    return { path, cx, top, bottom, selector };
  }

  // 只在步骤、区域或布局变化时绘制。缩放与裁切由 FarmStage 统一计算。
  const targets = new WeakMap();
  function position() {
    const focus = $("#gardenGuide .first-focus");
    if (!focus) return;
    focus.hidden = state.casting || !$("#modal").hidden || !!$(".catch-reveal") || !$("#tankProduction").hidden || !FarmStage.frame();
    if (focus.hidden) return;
    const step = focus.dataset.step;
    const canvas = focus.querySelector("canvas"), ctx = canvas.getContext("2d");
    const {width, height, left, top:offset} = focus.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const frame = FarmStage.frame();
    const dock = step === "observe" && $('[data-dock="farm"]')?.getBoundingClientRect();
    const hud = $("#gameHud").getBoundingClientRect().bottom-offset;
    const layout = [width,height,innerHeight,ratio,frame.ox,frame.oy,frame.sx,hud,dock?.left,dock?.top,dock?.width,dock?.height].join("/");
    if (canvas.dataset.layout === layout) return;
    canvas.dataset.layout = layout;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.scale(ratio, ratio);
    let cx, top, bottom;
    if (step === "fish") {
      // 涟漪位于可抛竿的开阔水面，避开默认浮漂和岸边障碍。
      const cal = FarmStage.cal();
      const [x,desired] = FarmStage.toScene(cal.image[0] * (cal.area ? .6 : .152),cal.image[1] * (cal.area ? .41 : .929));
      // 矮横屏的画板可以高于窗口，中心上移时仍须留在桥下的可点击水域。
      const y = cal.area ? desired : Math.max(FarmStage.toScene(0,cal.image[1]*.883)[1],Math.min(desired,innerHeight-offset-20));
      cx = x; top = y - 20; bottom = y + 20;
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(2,1);
      const spot = ctx.createRadialGradient(0,0,21,0,0,54);
      spot.addColorStop(0,"#14221700");
      spot.addColorStop(1,"#14221759");
      ctx.fillStyle = spot;
      ctx.fillRect(-x/2,-y,width/2,height);
      ctx.restore();
      const rings = focus.querySelector(".cast-rings");
      rings.style.left = x + "px";
      rings.style.top = y + "px";
    } else {
      const area = outline(step);
      targets.set(focus, area);
      ({cx,top,bottom} = area);
      const edge = new Path2D(area.path);
      if (dock?.width) {
        const box = [dock.left-left-2,dock.top-offset-2,dock.width+4,dock.height+4];
        if (edge.roundRect) edge.roundRect(...box,12);
        else edge.rect(...box);
      }
      const mask = new Path2D(edge);
      mask.rect(0,0,width,height);
      ctx.fillStyle = "#14221759";
      ctx.fill(mask, "evenodd");
      ctx.lineJoin = "round";
      ctx.shadowColor = "#ffcb41";
      ctx.shadowBlur = 9 * ratio;
      ctx.strokeStyle = "#e5a338";
      ctx.lineWidth = 4;
      ctx.stroke(edge);
      ctx.strokeStyle = "#fff7ae";
      ctx.lineWidth = 2;
      ctx.stroke(edge);
    }
    const tip = focus.querySelector(".first-tip");
    const x = Math.max(8, Math.min(width-tip.offsetWidth-8,cx-tip.offsetWidth/2));
    const above = top - tip.offsetHeight - 16;
    const below = above < Math.max(8,hud) &&
      bottom + tip.offsetHeight + 16 < height;
    tip.style.left = x + "px";
    tip.style.top = Math.max(5,below ? bottom + 16 : above) + "px";
    tip.style.setProperty("--tail", Math.min(tip.offsetWidth-20,Math.max(20,cx-x)) + "px");
    tip.classList.toggle("below",below);
  }

  // 描边中的木框和上层水面超出常规热区。仅在引导时补齐，保留真实按钮的焦点和事件。
  function extraTarget(event) {
    const focus = $("#gardenGuide .first-focus:not([hidden])");
    const area = targets.get(focus);
    if (!area || !event.detail || !event.target.closest(".garden-scene")) return null;
    const canvas = focus.querySelector("canvas"), rect = canvas.getBoundingClientRect();
    const x = (event.clientX-rect.left)*canvas.width/rect.width;
    const y = (event.clientY-rect.top)*canvas.height/rect.height;
    return canvas.getContext("2d").isPointInPath(area.path,x,y) ? $(area.selector) : null;
  }

  const filters = {all:"全部",...FarmUI.TYPE_TEXT};
  const heading = title => `<h3 class="book-heading">${title}</h3>`;
  const action = (label, command, tab = "") =>
    `<button class="guide-btn book-foot" data-action="${command}" data-tab="${tab}">${label}</button>`;

  function catalog(filter) {
    const rows = Object.entries(M.CROPS).filter(([,c]) => filter === "all" || c.type === filter);
    return heading("作物速查") + `<nav class="book-filter" aria-label="作物类别">
      ${Object.entries(filters).map(([key,label]) => `<button class="guide-btn" data-action="help-filter" data-filter="${key}" aria-pressed="${key===filter}">${label}</button>`).join("")}
      </nav><div class="book-scroll manor-scrollbar"><table><thead>
        <tr><th>作物</th><th>首浇</th><th>首轮 / 总轮</th><th>种价 / 售价</th></tr></thead>
        <tbody>${rows.map(([key,c]) => `<tr>
          <th scope="row">${c.name}<small>${c.price === null ? "奖励" : "Lv."+c.unlock}</small></th>
          <td>${M.firstWaterCost(key)} 滴</td>
          <td>${c.first}h / ${c.harvests} 轮${c.every ? `<small>之后每 ${c.every}h</small>` : ""}</td>
          <td>${c.price ?? "—"} / ${c.sell ?? "—"} 分</td></tr>`).join("")}</tbody>
      </table></div>` + action("返回种植指南","help-tab","plant");
  }

  function chapter(tab) {
    const rules = M.FACILITY_RULES, compost = M.COMPOST_RULES;
    const row = (image,title,text,tag="") => `<div class="book-row">${art(image)}
      <div><strong>${title}</strong>${tag && `<small>${tag}</small>`}<p>${text}</p></div></div>`;
    const facility = (key,desc) => {
      const purifier = key === "purifier";
      const item = purifier ? R.purifierLevels[0] : M.FACILITIES[key];
      return row(purifier ? FarmFacilities.purifierArt(1) : FarmFacilities.art(key),
        purifier ? "海水过滤器" : item.name,desc,`Lv.${item.gardenLevel} · ${item.cost} 积分`);
    };
    const page = (title,content,note,button=action("回到庄园","close")) =>
      heading(title) + `<div class="book-scroll manor-scrollbar${tab==="facilities" ? " facility-chapter" : ""}">${content}<p class="book-note">${note}</p></div>` + button;
    switch (tab) {
      case "plant":
        return page("种下第一株作物",
          row(FarmArt.packet("radish"),"点空地，选种子","每块地用一包种子。选种时点「连续播种」，先种下这块，再点其他空地。也可以从背包开始选地。") +
          row(toolSprite("water"),"浇水后开始生长","选种时能看到首浇用水量。浇过水就可以放心离开，作物不会枯萎。") +
          row(FarmArt.icon("radish"),"成熟后收进背包","单收作物收完就能换种。复收作物会继续生长，花卉采剪完还能留作观赏。"),
          `从第二轮起，复收作物每轮可补水一次。用 ${R.regrowthWater} 滴水提前 ${R.regrowthWaterShare*100}%，最多提前 ${R.regrowthWaterMaxHours} 小时。`,
          action(`查看 ${Object.keys(M.CROPS).length} 种作物`,"help-filter",""));
      case "fish":
        return page("在码头抛出一竿",
          row(sprite("tool-rod"),"点码头旁的水面",`每天免费 ${M.dailyCastLimit(state)} 竿，用完后每竿消耗 1 份鱼饵。普通鱼饵每份 ${R.baitCost} 积分，也能用玉米换。`) +
          row(fishArt("clown"),"浮漂猛地下沉时，点水面收线",`也可按空格。鱼挣扎时先等一等，停下后再收线。鱼线变红就快跑了。`) +
          row(dockArt("aquarium"),"给新伙伴安排住处","首钓的小丑鱼先入住养鱼舱。之后的鱼获也能先收着，或者卖出换积分。"),
          `首钓后基础上钩率为 ${R.success*100}%。连续空 ${R.pityCasts-1} 竿，第 ${R.pityCasts} 竿必上钩。空竿次数跨天保留，超时不累计。鱼一旦上钩，即使逃走也会清零。`,
          action("查看养鱼玩法","help-tab","tank"));
      case "tank":
        return page("给水族找个家",
          row(fishArt("clown"),`${R.farmSlots} 个产肥位`,`每尾鱼每 ${R.productionHours} 小时产 1 份肥。每个位置最多暂存 ${R.storageLimit} 份，存满暂停，收取后继续。`) +
          row(fishArt("starfish"),`${R.showSlots} 个观赏位`,"水母、海星等观赏水族有自己的位置。它们不产肥，也不占产肥位。") +
          row(FarmArt.fertilizer(),"点顶部鱼舱收肥","可以单独收，也能一次收齐。点「管理住客」安排入住或换位。换鱼会重置该位置的进度。"),
          `鱼的品质决定催熟时长，每份 1 至 4 小时。每轮施肥最多缩短 ${R.accelShare*100}% 的生长时间。`,
          action("查看设施","help-tab","facilities"));
      case "facilities":
        return page("四种庄园设施",
          facility("workshop",`普通鱼饵加小番茄或生菜，能制作两种定向鱼饵。每批 1 至 ${rules.craftMax} 份，用时 ${rules.craftHours} 小时。`) +
          facility("beehive",`用鲜花补花粉，给已浇水的复收作物授粉。下次收获多 1 份，每株限一次，每天最多 ${rules.pollinationDailyLimit} 株。茶树除外。`) +
          facility("purifier",`按等级每天可收 ${R.purifierLevels.map(t=>t.water).join("、")} 滴水，未领取的清水不跨天累积。`) +
          facility("composter",`最后一轮收获后留下残枝，提前铲除没有残枝。攒够 ${compost.residuePerBatch} 份自动堆肥，${compost.hours} 小时产 1 份，存满 ${compost.storage} 份后暂停。`),
          "每种设施限建一台，达到解锁等级后可在商店建造。");
      case "points":
        return page("水滴与积分",
          row(FarmArt.ui("water"),"做每日任务领水",`完成 1、2、3 项，累计可领 ${R.dailyWaterTiers.join("、")} 滴。水桶上限 ${R.waterCap} 滴，装不下的当天还能续领。`) +
          row(dockArt("shop"),"把收获拿去出售","种子和设施用积分购买。收获物与多余的水族可卖出换积分，部分材料能留给工坊或蜂箱。") +
          row(FarmArt.ui("coin"),"点顶栏积分查看账本","庄园和轻笺共用积分。账本可查看最近的收支明细，底部汇总收入。"),
          "稀有种子无法用积分购买，可通过连签、周挑战和图鉴收集等方式获得。",action("稀有种子来源","growth-gifts"));
      case "collection":
        return page("点亮庄园图鉴",
          row(FarmArt.icon("strawberry"),"记下第一次收获","第一次收获作物或让花朵盛开，就能点亮对应图鉴。") +
          row(fishArt("moonjelly"),"邂逅新水族","第一次发现鱼类或观赏水族就会收录。即使后来卖出，也会保留图鉴记录。") +
          row(FarmArt.icon("moonorchid"),"收集 30 种水族","鱼类和观赏水族合并计数，重复发现只算一种。达成后可领取一包月光兰种子。"),
          "点左上角庄园等级查看成长奖励。买种、浇水和铲除都不会增加经验。",action("稀有种子来源","growth-gifts"));
      case "keys": {
        const shortcuts = {
          bag:[dockArt("backpack"),"查看种子、收获和其他物品。"],
          stall:[dockArt("shop"),"购买、出售或赎回物品。"],
          atlas:[dockArt("atlas"),"查看已经发现的作物和生物。"],
          daily:[FarmArt.ui("water"),"查看今天完成的任务，领取水滴。"]
        };
        return page("常用快捷键",HOTKEYS.map(h => {
          const [image,text] = shortcuts[h.action];
          return row(image,h.key+"　"+h.name,text);
        }).join(""),
          "同键收起，其他键切换。Esc 关闭弹窗或放下工具。引导、抛竿和鱼获展示期间暂停快捷键。");
      }
    }
  }

  function book(selected, filter) {
    const pages = [
      ["plant","种植",FarmArt.ui("sprout")], ["fish","钓鱼",sprite("tool-rod")], ["tank","养鱼",dockArt("aquarium")],
      ["facilities","设施",FarmFacilities.art("beehive")], ["points","资源",FarmArt.ui("water")], ["collection","收藏",FarmArt.ui("receipt")]
    ];
    if (!isMobileView()) pages.push(["keys","按键",FarmArt.ui("clock")]);
    const tab = pages.some(([key]) => key === selected) ? selected : "plant";
    return `<div class="guide-book"><nav class="book-tabs" aria-label="玩法分类">
      ${pages.map(([key,name,image])=>`<button class="guide-btn" data-action="help-tab" data-tab="${key}" aria-pressed="${key===tab}">${art(image)}${name}</button>`).join("")}
      </nav><section class="book-page">${filter ? catalog(filter) : chapter(tab)}</section></div>`;
  }

  return { markup, position, extraTarget, book };
})();
