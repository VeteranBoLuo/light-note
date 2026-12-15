/* 种田素材：作物、种子袋、苗床状态叠加、鱼苗袋均为 Codex 生图后切好的透明图（farm/*.webp，见 tools/build-farm-assets.py）。
   作物格 512 × 512：第 1–5 格为播种、发芽、幼苗、开花/青果、成熟，默认根部锚点 (256, 400)，播种组可按土面居中；第 6 格是收获物图标。 */
const FarmArt = (() => {
  const BASE = "knowledge-garden-v19/farm/";
  // New transparent sheets use the same 512px canvas/root anchor. Old paintings
  // keep their original URLs and alpha; only the added crops select r63 art.
  const NEW_CROP_BOUNDS = {
    pea:[[138,308,373,488],[91,248,420,488],[111,188,401,488],[95,148,416,488],[86,138,425,488]],
    potato:[[129,308,382,488],[115,248,397,488],[80,188,432,488],[61,148,450,488],[61,148,451,488]],
    cucumber:[[131,308,381,488],[119,248,392,488],[97,188,415,488],[87,148,424,488],[77,138,435,488]],
    rosemary:[[121,308,391,488],[107,248,404,488],[92,188,420,488],[69,148,442,488],[66,138,445,488]],
    watermelon:[[129,308,383,488],[123,248,389,488],[79,188,432,488],[69,148,442,488],[66,138,446,488]],
    grape:[[122,308,390,488],[110,248,402,488],[100,188,412,488],[93,148,419,488],[71,138,440,488]],
    tea:[[116,308,396,488],[117,248,394,488],[81,188,430,488],[61,157,451,488],[61,138,450,488]],
  };
  const html = markup => typeof GardenStartup!=="undefined"&&GardenStartup.html?GardenStartup.html(markup):markup;
  const cropSrc = (key, stage) => `${BASE}crop-${key}-${stage}-${Object.hasOwn(NEW_CROP_BOUNDS,key)?"r63":"r55"}.webp`;
  const img = (src, cls, style = "") => html(`<img class="${cls}"${style ? ` style="${style}"` : ""} src="${src}" alt="" draggable="false" decoding="async">`);
  // 模型的生长阶段（0 播种 … 4 成熟）对应第 1–5 格
  const spriteStage = (growthStage) => Math.max(1, Math.min(5, growthStage + 1));
  const packet = (key) => img(`${BASE}seed-${key}${Object.hasOwn(NEW_CROP_BOUNDS,key)?"-r63":""}.webp`, "farm-packet");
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
    radish: [[384,341,66,37,317,303], [512,512,48,71,464,440]],
    tomato: [[384,341,66,37,318,304], [512,512,118,76,394,435]],
    carrot: [[384,341,66,37,318,304], [512,512,116,71,464,441]],
    corn: [[384,342,66,36,319,307], [512,512,60,51,450,461]],
    strawberry: [[384,342,66,37,319,307], [512,512,65,127,447,385]],
    lavender: [[384,342,65,36,319,306], [512,512,56,83,455,430]],
    pumpkin: [[384,342,66,37,318,306], [512,512,92,126,420,386]],
    lettuce: [[512,512,44,41,467,471], [512,512,41,82,471,429]],
    eggplant: [[512,512,57,41,455,471], [512,512,107,94,471,418]],
    sunflower: [[512,512,48,41,463,471], [512,512,41,70,471,441]],
    pepper: [[512,512,54,41,457,471], [512,512,41,76,471,435]],
    blueberry: [[512,512,41,49,471,463], [512,512,81,129,471,382]],
    pea: [[512,512,70,29,441,483], [512,512,105,92,456,392]],
    potato: [[512,512,68,30,443,483], [512,512,56,92,456,420]],
    cucumber: [[512,512,79,29,432,483], [512,512,56,64,456,448]],
    rosemary: [[512,512,74,29,437,483], [512,512,72,56,439,456]],
    watermelon: [[512,512,70,29,441,483], [512,512,91,102,456,409]],
    grape: [[512,512,74,29,437,483], [512,512,56,73,456,439]],
    tea: [[512,512,74,29,438,483], [512,512,56,103,456,409]],
    rainbowcorn: [[384,341,64,34,321,306], [512,512,73,58,439,454]],
    starpumpkin: [[384,341,63,34,322,307], [512,512,148,108,456,394]],
    moonorchid: [[384,341,63,34,321,306], [512,512,68,57,445,455]],
  };
  // 512 方形收获图左侧混入邻格，裁切线取在残片与主体之间的透明带内。
  const HARVEST_CLIP_LEFT = { pea: 92, eggplant: 77, blueberry: 62, watermelon: 72, carrot: 77 };
  function icon(key) {
    const src = cropSrc(key, 6);
    const clip = HARVEST_CLIP_LEFT[key];
    if (!clip) return img(src, "farm-icon");
    const [width, , left, , right] = INVENTORY_BOUNDS[key][1];
    const offset = (width - left - right) * 50 / width;
    return img(src, "farm-icon", `clip-path:inset(0 0 0 ${clip * 100 / width}%);--harvest-x:${offset}%`);
  }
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
  // 各阶段透明素材的可见边界（alpha > 24）。预览按内容居中，场景仍保留原来的根部锚点。
  const PREVIEW_BOUNDS = {
    ...NEW_CROP_BOUNDS,
    lettuce: [[107, 298, 405, 488], [111, 275, 401, 488], [76, 171, 436, 488], [61, 136, 451, 488], [61, 145, 451, 488]],
    eggplant: [[107, 298, 405, 488], [111, 264, 401, 488], [76, 187, 436, 488], [61, 134, 451, 488], [63, 118, 448, 488]],
    sunflower: [[122, 298, 390, 488], [125, 258, 386, 488], [85, 148, 427, 488], [61, 134, 451, 488], [80, 118, 431, 488]],
    pepper: [[104, 298, 408, 488], [111, 264, 401, 488], [78, 148, 433, 488], [63, 118, 449, 488], [66, 118, 445, 488]],
    blueberry: [[110, 298, 401, 488], [111, 287, 401, 488], [91, 148, 421, 488], [61, 124, 451, 488], [81, 118, 431, 488]],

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
  function cropPreview(key, growthStage) {
    const stage = spriteStage(growthStage);
    const [l, t, r, b] = PREVIEW_BOUNDS[key]?.[stage - 1] || [0, 0, 512, 512];
    const size = (88 * 512 / Math.max(r - l, b - t)).toFixed(3);
    const x = ((l + r) / 1024 * 100).toFixed(3), y = ((t + b) / 1024 * 100).toFixed(3);
    return `<span class="crop-preview" aria-hidden="true" style="--crop-size:${size}%;--crop-x:-${x}%;--crop-y:-${y}%">${img(cropSrc(key, stage), "crop-preview-img")}</span>`;
  }
  function cropPlacement(key,growthStage,plot) {
    let [cx,cy]=plot.center,k=plot.cropScale,ax=256,ay=400;
    if(key==='corn'&&growthStage===0) {
      // 种子组按土面中心与可见边界留白；长成后继续使用原来的根部锚点。
      const opening=plot.soilOpening||plot.soil,[l,t,r,b]=PREVIEW_BOUNDS.corn[0];
      [cx,cy]=opening.reduce((p,q)=>[p[0]+q[0]/4,p[1]+q[1]/4],[0,0]);
      const height=((opening[2][1]+opening[3][1])-(opening[0][1]+opening[1][1]))/2;
      const width=Math.min(opening[1][0]-opening[0][0],opening[2][0]-opening[3][0]);
      k=Math.min(k,width*.82/(r-l),height*.82/(b-t));ax=(l+r)/2;ay=(t+b)/2;
    }
    return {x:cx-ax*k,y:cy-ay*k,size:512*k};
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
    "hive-refill":"pollen","hive-pollinate":"pollen","hive-refill-confirm":"pollen","purchase-confirm":"pouch","sale-confirm":"basket","sell-confirm":"basket",sell:"basket","shop-sell-crop":"basket","shop-buyback":"receipt",
    "buy-seed":"pouch","buy-fry":"pouch","shop-buy-bait":"pouch","buy-bait":"pouch","buy-purifier":"build",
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
    return markup.replace(/<(img|image)\b[^>]*>/g, tag => tag.replace(/\s(src|href)="([^"]+)"/g, ' data-catalog-$1="$2"'));
  }
  function mountCatalogImages(root, cardSelector = '.atlas-card') {
    const cleanups = [];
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
        const finish = error => { if (!done) { done = true; settled(error); } };
        const onLoad = () => finish(false), onError = () => finish(true);
        el.addEventListener('load', onLoad, { once: true });
        el.addEventListener('error', onError, { once: true });
        cleanups.push(() => { el.removeEventListener('load', onLoad); el.removeEventListener('error', onError); });
        for (const name of ['src', 'href']) {
          const value = el.getAttribute(`data-catalog-${name}`);
          if (value) { el.setAttribute(name, value); el.removeAttribute(`data-catalog-${name}`); }
        }
        if (el.tagName === 'IMG' && el.complete) finish(!el.naturalWidth);
      });
    };
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
      entries.forEach(entry => { if (entry.isIntersecting) { observer.unobserve(entry.target); load(entry.target); } });
    }, { root, rootMargin: '160px' }) : null;
    cards.forEach(card => {
      if (!card.querySelector('[data-catalog-src],[data-catalog-href]')) return;
      // Keep the original quiet card while the browser paints the image.
      // Rebuilding cached SVGs still fires load asynchronously; that is not a
      // new download and must not replay a visible loading overlay.
      card.setAttribute('aria-busy', 'true');
      if (observer) observer.observe(card);else load(card);
    });
    return () => { observer?.disconnect(); cleanups.forEach(cleanup => cleanup()); };
  }
  return { BASE, html, ui, UI_CROPS, WILDLIFE_IMAGES, wildlife, sceneDetails, cropSrc, spriteStage, packet, giftPack, icon, inventoryArt, fryBag, cropCard, cropPreview, cropPlacement, fertilizerSrc, fertilizer, decorateActions, deferCatalogImages, mountCatalogImages };
})();
if (typeof module !== "undefined") module.exports = FarmArt;
