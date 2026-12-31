/* 种田素材：作物、种子袋、苗床状态叠加、鱼苗袋均为 Codex 生图后切好的透明图（farm/*.webp，见 tools/build-farm-assets.py）。
   作物格 512 × 512：第 1–5 格为播种、发芽、幼苗、开花/青果、成熟，按各帧可见边界定位到土面；第 6 格是收获物图标。 */
const FarmArt = (() => {
  const catalog = typeof document === "undefined" ? null :
    JSON.parse(document.getElementById?.("manor-catalog-art")?.textContent || "null");
  const BASE = "knowledge-garden-v19/farm/";
  // r71 只登记贴图，种植与商店仍由庄园模型决定。
  const R71_CROP_BOUNDS = {
    rice: [[122,327,390,488],[140,252,372,486],[78,190,435,486],[58,144,455,486],[42,132,470,486]],
    kumquat: [[122,327,390,487],[121,279,390,486],[77,191,435,486],[54,176,458,486],[42,154,470,486]],
    greenbean: [[123,327,389,488],[121,297,390,486],[77,212,435,487],[54,177,459,487],[42,155,470,487]],
    okra: [[123,327,389,487],[121,295,391,486],[77,215,435,486],[53,171,458,487],[41,156,470,487]],
    redcabbage: [[127,327,385,487],[122,296,390,486],[77,231,435,486],[54,186,458,486],[42,173,470,487]],
    peanut: [[126,327,386,487],[121,287,391,486],[77,212,435,486],[54,182,458,487],[42,177,470,486]],
    zucchini: [[121,329,392,488],[121,296,391,487],[77,222,435,486],[53,194,459,486],[42,167,470,487]],
    dragonfruit: [[121,330,391,488],[121,286,391,486],[77,202,435,486],[54,178,458,487],[42,162,470,487]],
    pineapple: [[122,327,390,487],[121,312,391,486],[77,226,435,487],[53,199,458,487],[42,140,470,487]],
    cotton: [[122,327,390,487],[121,292,391,486],[77,204,435,486],[54,164,458,487],[42,169,470,487]],
  };
  // r63 扩展作物，未重新切片的帧保持原有地址。
  const NEW_CROP_BOUNDS = {
    pea:[[139,337,374,488],[109,248,404,488],[111,188,401,488],[95,148,416,488],[71,133,440,488]],
    potato:[[129,308,382,488],[115,248,397,488],[80,188,432,488],[61,148,450,488],[61,148,451,488]],
    cucumber:[[131,308,381,488],[119,248,392,488],[97,188,415,488],[87,148,424,488],[77,138,435,488]],
    rosemary:[[121,308,391,488],[107,248,404,488],[92,188,420,488],[69,148,442,488],[66,138,445,488]],
    watermelon:[[129,308,383,488],[123,248,389,488],[79,188,432,488],[69,148,442,488],[66,138,446,488]],
    grape:[[122,308,390,488],[125,248,387,488],[100,188,412,488],[95,141,417,489],[86,138,427,488]],
    tea:[[116,308,396,488],[117,248,394,488],[81,188,430,488],[61,157,451,488],[71,138,441,488]],
  };
  const html = markup => typeof GardenStartup!=="undefined"&&GardenStartup.html?GardenStartup.html(markup):markup;
  // 第 6 帧与生长帧共用干净的透明切片，宽相框和方格都无需二次裁切。
  const REPACKED = {
    pea:[1,2,5,6], grape:[2,4,5], blueberry:[3,5,6], sunflower:[3], tea:[5],
    carrot:[6], eggplant:[6], watermelon:[6]
  };
  function cropVersion(key) {
    if (Object.hasOwn(R71_CROP_BOUNDS, key)) return "r71";
    return Object.hasOwn(NEW_CROP_BOUNDS, key) ? "r63" : "r55";
  }
  function cropSrc(key, stage) {
    const version = REPACKED[key]?.includes(stage) ? "r70" : cropVersion(key);
    return BASE + "crop-" + key + "-" + stage + "-" + version + ".webp";
  }
  const img = (src, cls) => html(`<img class="${cls}" src="${src}" alt="" draggable="false" decoding="async">`);
  // 模型的生长阶段（0 播种 … 4 成熟）对应第 1–5 格
  const spriteStage = (growthStage) => Math.max(1, Math.min(5, growthStage + 1));
  function packet(key) {
    const version = key === "blueberry" ? "r70" : cropVersion(key);
    return img(`${BASE}seed-${key}${version === "r55" ? "" : "-" + version}.webp`, "farm-packet");
  }
  const giftPack = () => img(`${BASE}seed-basic-gift.webp`, "farm-packet");
  const WILDLIFE_IMAGES = {
    rabbit: 'courtyard/animal-rabbit-r12.webp', sparrow: 'incoming/farm-r2/sprites/sparrow-1.webp',
    frog: 'courtyard/frog-jump-r5.webp', butterfly: 'courtyard/wildlife-butterflyopen.webp',
    ladybird: 'courtyard/wildlife-ladybird.webp', dragonfly: 'incoming/farm-r2/sprites/dragonfly-1.webp',
  };
  function wildlife(key) {
    const file = WILDLIFE_IMAGES[key];
    if (!file) return '';
    // Use the resting half of the existing two-pose illustration sheet.
    return key === 'frog' ? `<svg viewBox="180 300 600 470" aria-hidden="true"><image href="knowledge-garden-v19/${file}" width="1774" height="887" /></svg>` : img(`knowledge-garden-v19/${file}`, 'wildlife-illustration');
  }
  // 种子袋与第六帧收获图分别记录原图尺寸和去除邻格残片后 alpha > 18 的可见边界。
  const INVENTORY_BOUNDS = {
    rice: [[512,512,56,35,456,477],[512,512,61,58,450,455]],
    kumquat: [[512,512,53,35,460,477],[512,512,57,85,454,428]],
    greenbean: [[512,512,50,35,462,477],[512,512,58,89,455,423]],
    okra: [[512,512,50,35,462,477],[512,512,57,92,455,420]],
    redcabbage: [[512,512,53,35,458,477],[512,512,57,83,455,429]],
    peanut: [[512,512,54,35,458,477],[512,512,57,89,455,423]],
    zucchini: [[512,512,50,35,462,477],[512,512,57,100,454,412]],
    dragonfruit: [[512,512,49,35,463,477],[512,512,58,85,455,427]],
    pineapple: [[512,512,61,35,452,478],[512,512,63,57,448,455]],
    cotton: [[512,512,61,35,452,478],[512,512,60,58,451,455]],
    radish: [[384,341,66,37,317,303], [512,512,48,71,464,440]],
    tomato: [[384,341,66,37,318,304], [512,512,118,76,394,435]],
    carrot: [[384,341,66,37,318,304], [512,512,82,71,430,441]],
    corn: [[384,342,66,36,319,307], [512,512,60,51,450,461]],
    strawberry: [[384,342,66,37,319,307], [512,512,65,127,447,385]],
    lavender: [[384,342,65,36,319,306], [512,512,56,83,455,430]],
    pumpkin: [[384,342,66,37,318,306], [512,512,92,126,420,386]],
    lettuce: [[512,512,44,41,467,471], [512,512,41,82,471,429]],
    eggplant: [[512,512,57,41,455,471], [512,512,74,94,438,418]],
    sunflower: [[512,512,48,41,463,471], [512,512,41,70,471,441]],
    pepper: [[512,512,54,41,457,471], [512,512,41,76,471,435]],
    blueberry: [[512,512,40,47,473,464], [512,512,61,129,451,382]],
    pea: [[512,512,70,29,441,483], [512,512,81,106,432,406]],
    potato: [[512,512,68,30,443,483], [512,512,56,92,456,420]],
    cucumber: [[512,512,79,29,432,483], [512,512,56,64,456,448]],
    rosemary: [[512,512,74,29,437,483], [512,512,72,56,439,456]],
    watermelon: [[512,512,70,29,441,483], [512,512,74,102,439,409]],
    grape: [[512,512,74,29,437,483], [512,512,56,73,456,439]],
    tea: [[512,512,74,29,438,483], [512,512,56,103,456,409]],
    rainbowcorn: [[384,341,64,34,321,306], [512,512,73,58,439,454]],
    starpumpkin: [[384,341,63,34,322,307], [512,512,148,108,456,394]],
    moonorchid: [[384,341,63,34,321,306], [512,512,68,57,445,455]],
  };
  const icon = key => img(cropSrc(key, 6), "farm-icon");
  function inventoryArt(key, isSeed) {
    const sprite = isSeed ? packet(key) : icon(key);
    const bounds = INVENTORY_BOUNDS[key]?.[isSeed ? 0 : 1];
    if (!bounds) return sprite;
    const [width, height, left, top, right, bottom] = bounds;
    const scale = 94 / Math.max(right - left, bottom - top);
    const x = 50 - (left + right) * scale / 2;
    const y = 50 - (top + bottom) * scale / 2;
    return `<span class="bag-art-sprite" style="--bag-art-width:${(width * scale).toFixed(3)}%;--bag-art-height:${(height * scale).toFixed(3)}%;--bag-art-left:${x.toFixed(3)}%;--bag-art-top:${y.toFixed(3)}%">${sprite}</span>`;
  }
  const fryBag = () => img(`${BASE}fish-fry-bag.webp`, "farm-fry");
  // Semantic, multicolor game atlas. Each crop is measured in the native 1774×887 image.
  const UI_CROPS = {
    pouch:[19,69,278],basket:[306,70,284],receipt:[605,73,279],sprout:[896,70,280],fish:[1190,72,282],house:[1487,66,284],
    clock:[29,348,273],water:[312,350,270],coin:[606,348,274],build:[896,348,274],lock:[1197,349,272],back:[1490,350,273],
    pollen:[21,611,274],crate:[311,614,273],bait:[605,615,273],crest:[895,610,276],"leaves-left":[1194,611,274],"leaves-right":[1489,612,275],
  };
  function ui(key,cls="") {
    const crop=UI_CROPS[key];if(!crop)return "";
    const [x,y,n]=crop;
    return `<span class="game-icon ${cls}" data-icon="${key}" aria-hidden="true" style="background-size:${1774/n*100}% ${887/n*100}%;background-position:${x/(1774-n)*100}% ${y/(887-n)*100}%"></span>`;
  }
  function sceneDetails(d) {
    const details=(d.detailTiles||[]).map(tile=>{
      if(tile.matrix){
        const [w,h]=tile.pixels,pose=tile.matrix.join(','),polygon=tile.clip||[[0,0],[d.image[0],0],[d.image[0],d.image[1]],[0,d.image[1]]];
        const clip=`polygon(${polygon.map(([x,y])=>`${x/d.image[0]*100}% ${y/d.image[1]*100}%`).join(',')})`;
        return `<div class="scene-detail-tile scene-measured-detail" data-pose="${pose}" data-polygon='${JSON.stringify(polygon)}' aria-hidden="true" style="left:${-d.safe[0]}px;top:${-d.safe[1]}px;width:${d.image[0]}px;height:${d.image[1]}px;clip-path:${clip}"><img src="knowledge-garden-v19/${tile.asset}" alt="" draggable="false" style="width:${w}px;height:${h}px;transform-origin:0 0;transform:matrix(${pose})"></div>`;
      }
      const [x,y,w,h]=tile.rect,c=tile.column,row=tile.row;
      const horizontal=`linear-gradient(90deg,${c?"transparent 0%,#000 4.5%":"#000 0%"},${c<2?"#000 95.5%,transparent 100%":"#000 100%"})`;
      const vertical=`linear-gradient(180deg,${row?"transparent 0%,#000 6.2%":"transparent 0%,#000 3%"},${row?"#000 100%":"#000 93.8%,transparent 100%"})`;
      return `<div class="scene-detail-tile" aria-hidden="true" style="left:${x-d.safe[0]}px;top:${y-d.safe[1]}px;width:${w}px;height:${h}px;mask-image:${horizontal}"><img src="knowledge-garden-v19/${tile.asset}" alt="" draggable="false" style="mask-image:${vertical}"></div>`;
    }).join("");
    const patches=(d.scenePatches||[]).map(patch=>{
      const [x,y,w,h]=patch.rect;
      return `<div class="scene-detail-tile scene-terrain-patch" aria-hidden="true" style="left:${x-d.safe[0]}px;top:${y-d.safe[1]}px;width:${w}px;height:${h}px;mask-image:linear-gradient(90deg,#000 0%,#000 calc(100% - ${patch.featherRight}px),transparent 100%)"><img src="knowledge-garden-v19/${patch.asset}" alt="" draggable="false" style="mask-image:linear-gradient(180deg,transparent 0px,#000 ${patch.featherTop}px,#000 100%)"></div>`;
    }).join("");
    return details+patches;
  }
  // 各阶段透明素材的可见边界（alpha > 24）。场景和预览共用，渲染时不读取图片像素。
  const PREVIEW_BOUNDS = {
    ...NEW_CROP_BOUNDS,
    ...R71_CROP_BOUNDS,
    lettuce: [[107, 298, 405, 488], [111, 275, 401, 488], [76, 171, 436, 488], [61, 136, 451, 488], [61, 145, 451, 488]],
    eggplant: [[107, 298, 405, 488], [111, 264, 401, 488], [76, 187, 436, 488], [61, 134, 451, 488], [63, 118, 448, 488]],
    sunflower: [[122, 298, 390, 488], [125, 258, 386, 488], [85, 205, 427, 488], [61, 134, 451, 488], [80, 118, 431, 488]],
    pepper: [[104, 298, 408, 488], [111, 264, 401, 488], [78, 148, 433, 488], [63, 118, 449, 488], [66, 118, 445, 488]],
    blueberry: [[110, 298, 401, 488], [111, 287, 401, 488], [91, 193, 421, 488], [61, 124, 451, 488], [71, 134, 441, 488]],

    carrot: [[108,290,418,488],[125,269,395,488],[70,162,426,488],[44,125,487,488],[73,163,448,488]],
    corn: [[96,302,430,487],[119,241,403,487],[84,157,438,487],[89,130,426,487],[90,148,443,488]],
    lavender: [[82,297,435,487],[79,253,444,485],[64,192,464,484],[91,167,441,485],[78,158,439,486]],
    moonorchid: [[99,308,433,488],[99,262,419,487],[68,184,450,487],[102,188,437,488],[105,171,440,488]],
    pumpkin: [[116,303,401,488],[101,268,418,487],[85,251,431,488],[88,201,439,488],[78,186,437,488]],
    radish: [[107,307,422,488],[108,262,410,488],[36,142,481,488],[45,145,488,487],[96,175,451,487]],
    rainbowcorn: [[80,310,453,487],[79,245,454,486],[25,114,480,488],[88,125,444,488],[84,132,442,488]],
    sprout: [[101,302,420,488],[112,284,418,488],[72,197,449,487],[66,161,485,487],[89,190,439,488]],
    starpumpkin: [[125,318,401,488],[128,280,394,488],[86,217,426,488],[79,164,455,488],[109,193,432,488]],
    strawberry: [[132,327,407,488],[130,313,389,488],[63,205,432,488],[61,137,488,472],[49,132,488,479]],
    tomato: [[124,332,396,488],[140,285,382,488],[61,181,435,487],[89,167,449,488],[87,167,445,488]],
  };
  // 按可见边界选择前排花心或叶丛，给上一块地的状态文字留出翅膀高度。
  function cropPerch(key, growthStage, {x,y,size}, flower) {
    const [l, t, r, b] = PREVIEW_BOUNDS[key]?.[spriteStage(growthStage) - 1] || [0, 0, 512, 512];
    return {
      x: x + size * (l + (r - l) * (flower ? .74 : .23)) / 512,
      y: y + size * (t + (b - t) * (flower ? .63 : .67)) / 512,
    };
  }
  function cropPreview(key, growthStage) {
    const stage = spriteStage(growthStage);
    const [l, t, r, b] = PREVIEW_BOUNDS[key]?.[stage - 1] || [0, 0, 512, 512];
    const size = (88 * 512 / Math.max(r - l, b - t)).toFixed(3);
    const x = ((l + r) / 1024 * 100).toFixed(3), y = ((t + b) / 1024 * 100).toFixed(3);
    return `<span class="crop-preview" aria-hidden="true" style="--crop-size:${size}%;--crop-x:-${x}%;--crop-y:-${y}%">${img(cropSrc(key, stage), "crop-preview-img")}</span>`;
  }
  // 缩略图复用四株贴图。花叶取后排上沿，根茎、低垂果实取前排下沿，避开相邻植株。
  const LOW_CROPS = new Set(["radish","carrot","sprout","potato","watermelon","cucumber","grape","peanut"]);
  function cropStage(key, growthStage) {
    const stage = spriteStage(growthStage);
    const [l,t,r,b] = PREVIEW_BOUNDS[key]?.[stage-1] || [0,0,512,512];
    const front = stage === 1 || (stage >= 3 && LOW_CROPS.has(key));
    const w = r-l, h = b-t;
    // 土豆发芽时前排叶片伸到后排的土堆，取更浅的窗口。
    const [cx,cy,width,height] = key === "potato" && stage === 2
      ? [189,282,114,86]
      : [l+w*.25,front ? b-h*.215 : t+h*.205,w*.51,h*(stage === 2 ? .46 : front ? .49 : .52)];
    const scale = [84,88,93,97,100][stage-1]/Math.max(width,height);
    const frame = `width:${(width*scale).toFixed(2)}%;height:${(height*scale).toFixed(2)}%`;
    const x = (cx/512*100).toFixed(3), y = (cy/512*100).toFixed(3);
    const size = (100*512/width).toFixed(3);
    return `<span class="crop-preview" aria-hidden="true" style="${frame};--crop-size:${size}%;--crop-x:-${x}%;--crop-y:-${y}%">${img(cropSrc(key,stage),"crop-preview-img")}</span>`;
  }
  // 四株共用一张 512px 贴图。依次为成熟冠幅占土面宽度、幼苗/长大/成熟时
  // 后排根土上沿在原图中的 Y。仅根土必须落在框内，枝叶可以越过后沿。
  const CROP_FOOTPRINT = {
    rice: [0.86,331,307,304],
    kumquat: [0.88,331,313,308],
    greenbean: [0.86,335,313,308],
    okra: [0.85,335,312,308],
    redcabbage: [0.91,338,315,311],
    peanut: [0.89,335,314,312],
    zucchini: [0.9,336,316,310],
    dragonfruit: [0.84,333,313,309],
    pineapple: [0.83,337,317,305],
    cotton: [0.88,333,311,311],
    radish:     [.86, 282, 285, 305], carrot:   [.85, 288, 286, 293],
    lettuce:    [.90, 264, 277, 293], potato:   [.86, 268, 254, 255],
    strawberry: [.90, 312, 272, 280], pumpkin:  [.93, 320, 305, 302],
    starpumpkin:[.93, 312, 292, 312], watermelon:[.93, 286, 267, 265],
    tomato:     [.85, 293, 278, 288], cucumber: [.84, 267, 254, 246],
    grape:      [.85, 289, 247, 241], pea:      [.82, 291, 289, 266],
    eggplant:   [.84, 281, 282, 265], pepper:   [.84, 268, 271, 273],
    corn:       [.82, 302, 308, 310], rainbowcorn:[.82, 283, 302, 302],
    sunflower:  [.82, 275, 264, 298], lavender: [.83, 312, 304, 309],
    moonorchid: [.84, 312, 314, 307], rosemary: [.84, 290, 271, 265],
    blueberry:  [.86, 280, 255, 260], tea:      [.87, 273, 257, 257],
  };
  function cropPlacement(key, growthStage, plot, behind) {
    const stage = spriteStage(growthStage);
    const [l, t, r, b] = PREVIEW_BOUNDS[key]?.[stage - 1] || [0, 0, 512, 512];
    const corners = plot.soilOpening || plot.soil;
    const [cx, cy] = corners.reduce(([x,y], [u,v]) => [x + u / 4, y + v / 4], [0,0]);
    const w = r - l, h = b - t;
    const footprint = CROP_FOOTPRINT[key];
    if (stage >= 3 && footprint) {
      const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]] = corners;
      const back = Math.max(y0, y1), depth = Math.min(y2, y3) - back;
      const width = (x1 - x0 + x2 - x3) / 2;
      // 上一排木框和状态牌至少留出 34 个原画单位，手机行距窄时少向上伸展。
      const row = behind && (behind.soilOpening || behind.soil);
      const gap = row ? back - Math.max(row[2][1], row[3][1]) : depth;
      const clearance = row ? Math.max(0, Math.min(gap * .55, gap - 34)) : depth * .55;
      const base = back + depth * .94;
      const maxHeight = base - back + clearance;
      const rootSpan = base - back - depth * .06;
      // 从成熟倒推可用冠幅，避免长大时较宽的贴图在成熟后突然缩小。
      let visibleWidth = width * footprint[0];
      for (let s = 5; s >= stage; s--) {
        const [left, top, right, bottom] = PREVIEW_BOUNDS[key][s - 1];
        const maxScale = Math.min(rootSpan / (bottom - footprint[s - 2]), maxHeight / (bottom - top));
        visibleWidth = Math.min(visibleWidth, maxScale * (right - left));
        if (s > stage) visibleWidth *= s === 5 ? .94 : .84;
      }
      const scale = visibleWidth / w;
      return { x: cx - (l + r) * scale / 2, y: base - b * scale, size: 512 * scale };
    }
    // 播种、发芽和未标定的新素材保持整幅居中。
    let scale = Infinity;
    corners.forEach(([x,y], i) => {
      const [u,v] = corners[(i + 1) % 4], dx = u - x, dy = v - y;
      const distance = Math.abs(dx * (cy - y) - dy * (cx - x));
      scale = Math.min(scale, 2 * distance / (Math.abs(dx) * h + Math.abs(dy) * w));
    });
    scale *= [0.74, 0.79, 0.86, 0.89, 0.92][stage - 1];
    return {x:cx - (l + r) * scale / 2, y:cy - (t + b) * scale / 2, size:512 * scale};
  }
  // 弹框里的作物展示：一块土 + 这一阶段的作物（播种未浇水时是干土，未开垦时盖帆布）
  function cropCard(key, growthStage, { dry = false, locked = false } = {}) {
    const layers = [];
    if (dry) layers.push(img(`${BASE}bed-dry-r55.webp`, "card-soil-overlay"));
    if (locked) layers.push(img(`${BASE}bed-tarp.webp`, "card-soil-overlay"));
    if (key && growthStage >= 0) layers.push(img(cropSrc(key, spriteStage(growthStage)), "card-crop"));
    return `<span class="crop-card${locked ? " locked" : ""}" aria-hidden="true"><span class="card-soil"></span>${layers.join("")}</span>`;
  }
  const fertilizerSrc = (kind = "eco") => `knowledge-garden-v19/incoming/farm-r2/sprites/${kind === "rabbit" ? "fert-rabbit" : "fert-sack"}.webp`;
  const fertilizer = (kind = "eco") => `<span class="fert-sack tier-${kind}" aria-hidden="true"><img src="${fertilizerSrc(kind)}" alt="" draggable="false"><i></i></span>`;
  // 继续使用庄园已经绘制的多色道具，不向独立 HTML 引入产品的单色图标组件。
  const ACTION_ART = {
    "plot-remove": "farm-r2/sprites/tool-trowel",
    "plot-remove-yes": "farm-r2/sprites/tool-trowel",
    "seed-select": "farm-r2/sprites/icon-sprout",
    "plant-seed": "farm-r2/sprites/icon-sprout",
    "fert-select": "farm-r2/sprites/icon-sprout",
    fishing: "farm-r2/sprites/tool-rod",
    bag: "dock-r3/backpack", stall: "dock-r3/shop",
    "shop-tab": "dock-r3/shop", atlas: "dock-r3/atlas",
  };
  const SEMANTIC_ACTION = {
    close:"back","purchase-cancel":"back","facility-shop":"pouch","facility-focus":"back","hive-back":"back",
    "facility-detail":"house","facility-open":"house","facility-build":"build","facility-build-confirm":"build","purifier-upgrade":"build","upgrade-confirm":"build",
    "purifier-focus":"water","purifier-collect":"water","claim-all-daily-water":"water","craft-start":"bait","craft-collect":"crate","manual-open":"bait","manual-craft":"bait","workshop-back":"back","workshop-resume":"back",
    "hive-refill":"pollen","hive-pollinate":"pollen","hive-refill-confirm":"pollen","purchase-confirm":"pouch","sell-confirm":"basket",sell:"basket",
    "buy-bait":"pouch","buy-purifier":"build",
    "level-claim":"crate","level-claim-all":"crate","collection-claim":"crate","growth-gifts":"crate",
  };
  function decorateActions(root) {
    root.querySelectorAll("button.button,button.tile-btn").forEach(button=>{
      const semantic=SEMANTIC_ACTION[button.dataset.action];
      if(semantic&&!button.querySelector("img,.game-sprite,.fert-sack,.r18-sprite,.game-icon")) {
        button.insertAdjacentHTML("afterbegin",ui(semantic,"action-art"));button.classList.add("has-action-art");return;
      }
      const art=ACTION_ART[button.dataset.action];
      if(!art || button.querySelector("img,.game-sprite,.fert-sack,.game-icon"))return;
      button.insertAdjacentHTML("afterbegin",img(`knowledge-garden-v19/incoming/${art}.webp`,"action-art"));
      button.classList.add("has-action-art");
    });
  }
  // SVG <image> has no native loading="lazy". Defer both kinds of image before
  // insertion so opening the atlas cannot start every sprite download/paint.
  function deferCatalogImages(markup) {
    return markup.replace(/<(img|image)\b[^>]*>/g, tag => tag.replace(/\s(src|href)="([^"]+)"/g, (_, name, url) => ` data-catalog-${name}="${catalog?.items[url] || url}"`));
  }
  function mountCatalogImages(root, cardSelector = '.atlas-card') {
    const cleanups = new Set(), nearby = new Set();
    let frame = 0, disposed = false;
    const cards = root.querySelectorAll(cardSelector);
    const load = card => {
      const images = [...card.querySelectorAll('[data-catalog-src],[data-catalog-href]')];
      let remaining = images.length, failed = false;
      const settled = error => {
        failed ||= error;
        if (--remaining) return;
        card.removeAttribute('aria-busy');
        card.dataset.imageStatus = failed ? '图片暂未加载' : '';
      };
      images.forEach(el => {
        let done = false;
        const finish = error => {
          if (!done) { done = true; detach(); cleanups.delete(detach); settled(error); }
        };
        const onLoad = () => finish(false), onError = () => finish(true);
        el.addEventListener('load', onLoad, { once: true });
        el.addEventListener('error', onError, { once: true });
        const detach = () => { el.removeEventListener('load', onLoad); el.removeEventListener('error', onError); };
        cleanups.add(detach);
        if (el.tagName === 'IMG') el.decoding = 'async';
        for (const name of ['src', 'href']) {
          const value = el.getAttribute(`data-catalog-${name}`);
          if (value) { el.setAttribute(name, value); el.removeAttribute(`data-catalog-${name}`); }
        }
        if (el.tagName === 'IMG' && el.complete) finish(!el.naturalWidth);
      });
    };
    // Prioritize the actual viewport. Spread offscreen SVG work across frames
    // and skip cards that have already left the buffer during a fast flick.
    const margin = 160;
    const flush = () => {
      frame = 0;
      if (disposed) return;
      let budget = 3;
      for (const card of nearby) {
        nearby.delete(card);
        observer.unobserve(card);
        load(card);
        if (!--budget) break;
      }
      if (nearby.size) frame = requestAnimationFrame(flush);
    };
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      if (disposed) return;
      for (const { target, isIntersecting, rootBounds, boundingClientRect: rect } of entries) {
        if (!isIntersecting) { nearby.delete(target); continue; }
        if (rootBounds && (rect.top >= rootBounds.bottom - margin || rect.bottom <= rootBounds.top + margin)) {
          nearby.add(target);
        } else {
          nearby.delete(target);
          observer.unobserve(target);
          load(target);
        }
      }
      if (nearby.size && !frame) frame = requestAnimationFrame(flush);
    }, { root, rootMargin: margin + 'px' }) : null;
    // Start visible cards before the next observer tick. Read geometry together before
    // writing src/href so cached thumbnails can appear in the first painted frame.
    const bounds = root.getBoundingClientRect();
    const visible = new Set();
    if (observer && bounds.height) {
      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.top >= bounds.bottom) break;
        if (rect.bottom > bounds.top && rect.width) visible.add(card);
      }
    }
    cards.forEach(card => {
      if (!card.querySelector('[data-catalog-src],[data-catalog-href]')) return;
      // Keep the original quiet card while the browser paints the image.
      // Rebuilding cached SVGs still fires load asynchronously; that is not a
      // new download and must not replay a visible loading overlay.
      card.setAttribute('aria-busy', 'true');
      if (observer && !visible.has(card)) observer.observe(card);else load(card);
    });
    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      nearby.clear();
      observer?.disconnect();
      cleanups.forEach(cleanup => cleanup());
      cleanups.clear();
    };
  }
  return { BASE, catalog, html, ui, UI_CROPS, WILDLIFE_IMAGES, wildlife, sceneDetails, cropSrc, spriteStage, packet, giftPack, icon, inventoryArt, fryBag, cropCard, cropPreview, cropStage, cropPlacement, cropPerch, fertilizerSrc, fertilizer, decorateActions, deferCatalogImages, mountCatalogImages };
})();
if (typeof module !== "undefined") module.exports = FarmArt;
