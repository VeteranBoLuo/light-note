/* 水族游动：侧面原画生成有厚度的双面网格，沿连续航向旋转。
   身体结构保持刚性，尾鳍、外缘鱼鳍和水族肢体使用局部动作。
   镜头切换只映射水域坐标，保留路线、速度、相位与转身进度。 */
const FishMotion = (() => {
  const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
  const smooth = (n) => {
    const v = clamp(n);
    return v * v * (3 - 2 * v);
  };
  const FLIP_SECONDS = 2.6;
  const NX = 48,
    NY = 28; // 网格：头尾方向 48 段、上下 28 段
  const portraits = new Map();
  const atlases = new Map();
  let current = null;

  // 按鱼种：tail 尾鳍最大摆角（弧度）、fin 鳍的扇动幅度（贴图比例）、hinge 尾柄位置、beat 每秒摆尾次数、thick 身体厚度（宽/高）
  const SPECIES = {
    neon: { tail: 0.55, fin: 0.006, hinge: 0.25, beat: 2, thick: 0.45 },
    medaka: { tail: 0.55, fin: 0.006, hinge: 0.26, beat: 1.9, thick: 0.45 },
    blue: { tail: 0.5, fin: 0.006, hinge: 0.28, beat: 1.7, thick: 0.45 },
    clown: { tail: 0.5, fin: 0.008, hinge: 0.25, beat: 1.6, thick: 0.5 },
    tang: { tail: 0.45, fin: 0.008, hinge: 0.24, beat: 1.3, thick: 0.3 },
    butterfly: { tail: 0.4, fin: 0.008, hinge: 0.22, beat: 1.2, thick: 0.25 },
    discus: { tail: 0.38, fin: 0.01, hinge: 0.2, beat: 1, thick: .42, arc: .72, roll: .38, cruise: .22, turn: 2.8 },
    angel: { tail: 0.35, fin: 0.012, hinge: 0.22, beat: 0.9, thick: .38, arc: .8, roll: .43, turn: 2.7 },
    amber: { tail: 0.5, fin: 0.008, hinge: 0.3, beat: 1.1, thick: 0.6 },
    pearl: { tail: 0.6, fin: 0.014, hinge: 0.36, beat: 1, thick: 0.7 },
    ink: { tail: 0.6, fin: 0.014, hinge: 0.36, beat: 1, thick: 0.7 },
    moon: { tail: 0.65, fin: 0.016, hinge: 0.38, beat: 0.9, thick: 0.7 },
    guppy: { tail: 0.7, fin: 0.012, hinge: 0.4, beat: 1.4, thick: 0.4 },
    betta: { tail: 0.55, fin: 0.018, hinge: 0.42, beat: 0.8, thick: 0.4 },
    arowana: { tail: 0.35, fin: 0.009, hinge: 0.24, beat: 0.8, thick: 0.5, arc: .85, head: .76 },
    lion: { tail: 0.35, fin: 0.014, hinge: 0.22, beat: 0.8, thick: 0.45 },
    turtlefish: { tail: 0.45, fin: 0.008, hinge: 0.26, beat: 1.1, thick: 0.5 },
    puffer: { tail: 0.45, fin: 0.01, hinge: 0.2, beat: 1.4, thick: 0.85 },
    tuna: { tail: 0.35, fin: 0.003, hinge: 0.25, beat: 1.2, thick: 0.75 },
    reef: { tail: 0.4, fin: 0.003, hinge: 0.3, beat: 0.6, thick: 0.7 },
    hammer: { tail: 0.4, fin: 0.003, hinge: 0.3, beat: 0.6, thick: 0.65 },
    whale: { tail: 0.3, fin: 0.005, hinge: 0.3, beat: 0.45, thick: 0.85, arc: .86, head: .68 },
    ray: { tail: 0, fin: 0, hinge: 0, beat: .55, thick: .15, dorsal: true, lane: "bottom", cruise: .21, turn: 3.2 },
    seahorse: { tail: 0, fin: 0, hinge: 0, beat: 1.2, thick: .35, upright: true, cruise: .17, turn: 2.4, hover: .6 },
  };
  // 第三批：每种鱼明确配置体型、摆尾与巡游节奏，鳗形鱼和鳐用独立身体形变。
  Object.assign(SPECIES, {
    zebra: { tail: 0.56, fin: 0.006, hinge: 0.25, beat: 2.3, thick: 0.42, cruise: 0.56, turn: 1.4, hover: 0.2 },
    platy: { tail: 0.5, fin: 0.009, hinge: 0.27, beat: 1.5, thick: 0.55, cruise: 0.34, turn: 1.8, hover: 0.3 },
    cory: { tail: 0.48, fin: 0.012, hinge: 0.28, beat: 1.8, thick: 0.65, cruise: 0.28, turn: 1.9, hover: 0.55, lane: "bottom" },
    ryukin: { tail: 0.65, fin: 0.018, hinge: 0.36, beat: 0.9, thick: 0.8, cruise: 0.24, turn: 2.2, hover: 0.4 },
    gourami: { tail: 0.4, fin: 0.014, hinge: 0.24, beat: 1, thick: 0.32, cruise: 0.26, turn: 2, hover: 0.45 },
    pleco: { tail: 0.38, fin: 0.01, hinge: 0.27, beat: 0.8, thick: 0.4, cruise: 0.13, turn: 2.4, hover: 0.65, lane: "bottom" },
    bitterling: { tail: 0.5, fin: 0.008, hinge: 0.25, beat: 1.9, thick: 0.3, cruise: 0.4, turn: 1.6, hover: 0.3 },
    loach: { tail: 0, fin: 0.005, hinge: 0, beat: 1.1, thick: 0.6, cruise: 0.26, turn: 2.1, hover: 0.5, lane: "bottom" },
    trout: { tail: 0.4, fin: 0.006, hinge: 0.25, beat: 1.5, thick: 0.62, cruise: 0.42, turn: 1.8, hover: 0.12 },
    char: { tail: 0.42, fin: 0.007, hinge: 0.25, beat: 1.3, thick: 0.62, cruise: 0.36, turn: 2, hover: 0.18 },
    salmon: { tail: 0.4, fin: 0.005, hinge: 0.26, beat: 1, thick: 0.65, cruise: 0.26, turn: 2.4, hover: 0.08 },
    sturgeon: { tail: 0.42, fin: 0.008, hinge: 0.26, beat: 0.75, thick: 0.6, cruise: 0.2, turn: 2.6, hover: 0.1, arc: 1.14, head: .68 },
    rummy: { tail: 0.6, fin: 0.006, hinge: 0.26, beat: 2.4, thick: 0.4, cruise: 0.56, turn: 1.4, hover: 0.2 },
    ram: { tail: 0.45, fin: 0.012, hinge: 0.25, beat: 1.6, thick: 0.36, cruise: 0.33, turn: 1.7, hover: 0.4 },
    oscar: { tail: 0.42, fin: 0.01, hinge: 0.24, beat: 1, thick: 0.55, cruise: 0.25, turn: 2.1, hover: 0.35 },
    redtail: { tail: 0.4, fin: 0.008, hinge: 0.28, beat: 0.8, thick: 0.72, cruise: 0.21, turn: 2.4, hover: 0.25, lane: "bottom" },
    eel: { tail: 0, fin: 0.006, hinge: 0, beat: 0.65, thick: 0.8, cruise: 0.19, turn: 3.5, hover: 0.1, serpentine: true },
    arapaima: { tail: 0.34, fin: 0.005, hinge: 0.23, beat: 0.65, thick: 0.7, cruise: 0.16, turn: 2.6, hover: 0.08 },
    damsel: { tail: 0.54, fin: 0.01, hinge: 0.24, beat: 2, thick: 0.4, cruise: 0.46, turn: 1.5, hover: 0.3 },
    chromis: { tail: 0.6, fin: 0.007, hinge: 0.26, beat: 2.2, thick: 0.35, cruise: 0.5, turn: 1.5, hover: 0.18 },
    boxfish: { tail: 0.3, fin: 0.014, hinge: 0.21, beat: 2.1, thick: 0.9, cruise: 0.19, turn: 2.3, hover: 0.55 },
    moorish: { tail: 0.36, fin: 0.018, hinge: 0.2, beat: 1, thick: .39, cruise: .28, turn: 2.6, hover: .3, arc: .78, roll: .38 },
    parrot: { tail: 0.4, fin: 0.01, hinge: 0.25, beat: 1, thick: 0.62, cruise: 0.24, turn: 2.3, hover: 0.4 },
    mandarin: { tail: 0.4, fin: 0.016, hinge: 0.27, beat: 1.4, thick: 0.55, cruise: 0.17, turn: 2.2, hover: 0.6, lane: "bottom" },
    flyingfish: { tail: 0.45, fin: 0.016, hinge: 0.24, beat: 1.8, thick: 0.5, cruise: 0.48, turn: 1.7, hover: 0.12, lane: "upper" },
    lantern: { tail: 0.5, fin: 0.008, hinge: 0.26, beat: 1.5, thick: 0.5, cruise: 0.3, turn: 1.8, hover: 0.35 },
    swordfish: { tail: 0.32, fin: 0.004, hinge: 0.18, finRig:'sword', beat: 1.1, thick: 0.65, cruise: 0.24, turn: 2.6, hover: 0.04 },
    angler: { tail: 0.28, fin: 0.012, hinge: 0.22, beat: 0.85, thick: 0.95, cruise: 0.13, turn: 2.6, hover: 0.6 },
    sunfish: { tail: 0, fin: 0.012, hinge: 0, finRig:'sun', beat: 0.7, thick: 0.34, cruise: 0.16, turn: 2.6, hover: 0.25 },
    oarfish: { tail: 0, fin: 0.006, hinge: 0, beat: 0.45, thick: 0.28, cruise: 0.14, turn: 4, hover: 0.12, serpentine: true, arc: 1.48, head: .9 },
    seabream: { tail: 0.44, fin: 0.009, hinge: 0.23, beat: 1.2, thick: 0.4, cruise: 0.32, turn: 1.9, hover: 0.25 },
    mackerel: { tail: 0.45, fin: 0.005, hinge: 0.25, beat: 1.7, thick: 0.58, cruise: 0.46, turn: 1.6, hover: 0.08 },
    flounder: { tail: 0.34, fin: 0.016, hinge: 0.2, beat: 0.85, thick: 0.18, cruise: 0.16, turn: 2.9, hover: 0.6, lane: "bottom", dorsal: true },
    garibaldi: { tail: 0.44, fin: 0.012, hinge: 0.24, beat: 1.2, thick: 0.42, cruise: 0.31, turn: 2, hover: 0.4 },
    seadragon: { tail: 0, fin: 0, hinge: 0, beat: 0.9, thick: 0.3, cruise: 0.16, turn: 2.5, hover: 0.55, upright: true },
    manta: { tail: 0, fin: 0, hinge: 0, beat: 0.4, thick: 0.24, cruise: 0.18, turn: 3.6, hover: 0.08, frontal: true },
    rasbora: { tail:.48, fin:.008, hinge:.26, beat:2.1, thick:.42, cruise:.46, turn:1.6, hover:.22 },
    galaxy: { tail:.52, fin:.014, hinge:.28, beat:2.4, thick:.48, cruise:.42, turn:1.5, hover:.3 },
    killifish: { tail:.42, fin:.018, hinge:.31, beat:1.3, thick:.38, cruise:.28, turn:2, hover:.4, lane:"upper" },
    glasscat: { tail:.34, fin:.006, hinge:.24, beat:1.6, thick:.32, cruise:.25, turn:2.2, hover:.5 },
    bichir: { tail:0, fin:.012, hinge:0, beat:.72, thick:.72, cruise:.19, turn:3.1, hover:.35, serpentine:true, lane:"bottom" },
    paddlefish: { tail:.65, fin:.010, hinge:.18, finRig:'paddle', beat:.9, thick:.56, cruise:.23, turn:3.3, hover:.05, arc: 1.1, head: .53 },
    frogfish: { tail:.12, fin:.022, hinge:.22, beat:.7, thick:1.1, cruise:.11, turn:3, hover:.7, lane:"bottom" },
    flashlight: { tail:.38, fin:.009, hinge:.26, beat:1.5, thick:.65, cruise:.28, turn:2, hover:.4 },
    jawfish: { tail:.4, fin:.014, hinge:.27, beat:1.2, thick:.7, cruise:.22, turn:2.1, hover:.55 },
    batfish: { tail:.22, fin:.025, hinge:.19, beat:.65, thick:.3, cruise:.16, turn:3, hover:.45 },
    sawfish: { tail:.75, fin:.012, hinge:.11, finRig:'saw', beat:.8, thick:.42, cruise:.19, turn:3.6, hover:.04, arc: .95, head: .49 },
    ribboneel: { tail:0, fin:.004, hinge:0, beat:.65, thick:.35, cruise:.2, turn:3.6, hover:.2, serpentine:true },
  });
  // arc 是入弯时头尾各自偏离中轴的角度，head 是吻部开始保持刚性的位置。
  // 同体型共享转弯方式，摆尾、鳍根、巡游速度仍使用各物种原有的参数。
  const turns = {
    slender: {arc: 1.12, head: .73, roll: .16},
    deep: {arc: .8, head: .72, roll: .36},
    round: {arc: .56, head: .64, roll: .17},
    flowing: {arc: .87, head: .76, roll: .28, veil: true},
    long: {arc: 1.39, head: .88},
  };
  const bodyTurns = {
    slender: ["blue","neon","medaka","zebra","bitterling","rummy","mackerel","rasbora","galaxy","killifish","glasscat","lantern","chromis","damsel","flyingfish"],
    deep: ["tang","butterfly","lion","gourami","ram","oscar","batfish","garibaldi","mandarin","parrot","sunfish"],
    round: ["puffer","boxfish","angler","frogfish","jawfish"],
    flowing: ["moon","betta","guppy","ryukin","ink","pearl"],
    long: ["eel","bichir","ribboneel"],
  };
  for (const [profile, names] of Object.entries(bodyTurns))
    for (const name of names) Object.assign(SPECIES[name], turns[profile]);
  Object.assign(SPECIES.swordfish, {arc: 1.05, head: .55});
  Object.assign(SPECIES.hammer, {arc: 1, head: .62, roll: .23});
  Object.assign(SPECIES.reef, {arc: 1.04, head: .67});
  Object.assign(SPECIES.arapaima, {arc: 1.16, head: .76});
  Object.assign(SPECIES.tuna, {arc: .88, head: .66});

  // cruise：巡游速度（体长/秒）；turn：掉头用时（秒）；hover：到点后悬停的概率
  function gait(kind) {
    if (typeof CreatureMotion !== "undefined" && CreatureMotion.PROFILES[kind]) return CreatureMotion.gait(kind);
    const group = ["whale", "reef", "hammer", "tuna", "arowana"].includes(kind)
      ? { cruise: 0.18, turn: 2.6, hover: 0.05 }
      : ["betta", "moon", "guppy", "pearl", "ink", "angel", "discus", "puffer", "butterfly", "lion"].includes(kind)
        ? { cruise: 0.3, turn: 1.9, hover: 0.4 }
        : { cruise: 0.5, turn: 1.5, hover: 0.25 };
    const g={ ...group, head: .72, ...(SPECIES[kind] || SPECIES.blue) };
    if (!g.upright && !g.frontal && !g.dorsal) g.arc ??= .96;
    return {...g,cruise:g.cruise*.62,turn:Math.max(g.turn,group.cruise===.18?3.8:2.2)};
  }

  // 鱼的轮廓：每列的中心与“身体”半高（去掉鳍的凸起），用于判断哪里是鳍
  function bodyShape(rgba, w, h) {
    const COLS = NX + 1;
    const c = new Float32Array(COLS),
      half = new Float32Array(COLS);
    for (let i = 0; i < COLS; i++) {
      const x = Math.min(w - 1, Math.round((i / (COLS - 1)) * (w - 1)));
      let top = -1,
        bottom = -1;
      for (let y = 0; y < h; y++)
        if (rgba[(y * w + x) * 4 + 3] > 60) {
          if (top < 0) top = y;
          bottom = y;
        }
      c[i] = top < 0 ? 0.5 : (top + bottom) / 2 / h;
      half[i] = top < 0 ? 0 : (bottom - top) / 2 / h;
    }
    // 鳍是轮廓上的凸起：取邻近几列的最小半高再平滑，得到身体本身的半高
    const body = new Float32Array(COLS);
    for (let i = 0; i < COLS; i++) {
      let m = Infinity;
      for (let k = -5; k <= 5; k++) m = Math.min(m, half[clamp(i + k, 0, COLS - 1)]);
      body[i] = m;
    }
    const smoothBody = body.map((_, i) => {
      let sum = 0,
        n = 0;
      for (let k = -3; k <= 3; k++) {
        sum += body[clamp(i + k, 0, COLS - 1)];
        n++;
      }
      return sum / n;
    });
    return { c, body: smoothBody };
  }
  // 某点属于鳍的程度（0 身体 → 1 鳍）：在身体轮廓之外、尾柄之前
  function finWeight(u, v, shape, g, bind={minU:0,maxU:1}) {
    const i = Math.round(u * NX);
    const q=clamp((u-bind.minU)/(bind.maxU-bind.minU));
    if(g.finRig){
      const v0=bind.minV??0,v1=bind.maxV??1,t=(v-v0)/(v1-v0),span=(a,b)=>smooth((q-a)/.04)*smooth((b-q)/.04);
      if(g.finRig==='sword')return Math.max(span(.23,.62)*smooth((.40-t)/.12),span(.22,.58)*smooth((t-.80)/.12));
      if(g.finRig==='sun')return span(.18,.48)*Math.max(smooth((.26-t)/.12),smooth((t-.77)/.12));
      // 长吻与躯干不参与形变；只绑定背鳍、臀鳍及胸鳍伸出身体的部分。
      return g.finRig==='paddle'?Math.max(span(.24,.44)*smooth((.32-t)/.15),span(.28,.55)*smooth((t-.72)/.15),span(.17,.31)*smooth((t-.70)/.15))
        :Math.max(span(.18,.40)*smooth((.30+.55*q-t)/.15),span(.24,.48)*smooth((t-(.48+.65*q))/.15));
    }
    // 高背鱼的长鳍会影响轮廓估计。给躯干留出余量，并在鳃盖前收住鳍的权重。
    const height = (bind.maxV ?? 1) - (bind.minV ?? 0);
    const root = Math.max(shape.body[i] + 0.04 * height, 0.24 * height);
    const beyondRoot = Math.abs(v - shape.c[i]) - root;
    if (!shape.body[i] || beyondRoot <= 0) return 0;
    return smooth(beyondRoot / (0.10 * height)) * smooth((q - g.hinge - 0.02) / 0.06) * smooth((0.68 - q) / 0.10);
  }
  function contentBounds(rgba,w,h) {
    let minX=w,minY=h,maxX=0,maxY=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(rgba[(y*w+x)*4+3]>40){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
    return minX>=maxX?{minU:0,maxU:1,minV:0,maxV:1}:{minU:minX/w,maxU:(maxX+1)/w,minV:minY/h,maxV:(maxY+1)/h};
  }
  // 从侧面图（RGBA，w×h，对应贴图 100×60 单位）充气出立体身体：每个网格点的半厚度、鳍的权重、正面法线
  function inflate(rgba, w, h, g) {
    const sw = Math.round(w / 2),
      sh = Math.round(h / 2),
      INF = 1e9;
    // 半分辨率上做距离变换（到轮廓外最近像素的距离）
    const dist = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        const inside=rgba[(y * 2 * w + x * 2) * 4 + 3] > (g.wholeBody ? 40 : 100);
        // 素材贴到图片边缘时，也把图片外视作轮廓外，避免距离保持无穷、整片失去厚度。
        dist[y * sw + x] = inside ? (x===0||y===0||x===sw-1||y===sh-1?1:INF) : 0;
      }
    const relax = (i, j, c) => {
      if (dist[j] + c < dist[i]) dist[i] = dist[j] + c;
    };
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++) {
        const i = y * sw + x;
        if (x) relax(i, i - 1, 1);
        if (y) {
          relax(i, i - sw, 1);
          if (x) relax(i, i - sw - 1, 1.41);
          if (x < sw - 1) relax(i, i - sw + 1, 1.41);
        }
      }
    for (let y = sh - 1; y >= 0; y--)
      for (let x = sw - 1; x >= 0; x--) {
        const i = y * sw + x;
        if (x < sw - 1) relax(i, i + 1, 1);
        if (y < sh - 1) {
          relax(i, i + sw, 1);
          if (x < sw - 1) relax(i, i + sw + 1, 1.41);
          if (x) relax(i, i + sw - 1, 1.41);
        }
      }
    let dmax = 1;
    for (const d of dist) if (d < INF && d > dmax) dmax = d;
    const shape = bodyShape(rgba, w, h),bind=contentBounds(rgba,w,h);
    const cols = NX + 1,
      total = cols * (NY + 1);
    const active = new Uint8Array(total);
    const thick = new Float32Array(total),
      fin = new Float32Array(total);
    // 半分辨率像素 → 贴图单位：贴图宽 100 单位对应 sw 像素
    const unit = 100 / sw;
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        const u = i / NX,
          v = j / NY;
        const d = dist[Math.min(sh - 1, Math.round(v * (sh - 1))) * sw + Math.min(sw - 1, Math.round(u * (sw - 1)))];
        const k = j * cols + i;
        // 只用实际有像素的网格及相邻单元计算身体边界，透明贴图留白不算鱼身。
        for (const dx of [-1,0,1]) for (const dy of [-1,0,1]) {
          const ax=clamp(Math.round((u+dx/NX)*(w-1)),0,w-1), ay=clamp(Math.round((v+dy/NY)*(h-1)),0,h-1);
          if (rgba[(ay*w+ax)*4+3]>12) active[k]=1;
        }
        fin[k] = g.wholeBody ? 0 : finWeight(u, v, shape, g,bind);
        // 圆润的截面：厚度 ∝ √(到轮廓距离 × 最大距离)；鳍、尾鳍很薄
        const q=(u-bind.minU)/(bind.maxU-bind.minU);
        const tailThin = g.hinge ? 0.15 + 0.85 * smooth((q - g.hinge + 0.06) / 0.1) : 1;
        thick[k] = !d || d >= INF ? 0 : g.thick * Math.sqrt(d * dmax) * unit * tailThin * (1 - 0.85 * fin[k]);
      }
    // 抹平网格上的台阶
    const soft = new Float32Array(total);
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        if (!thick[j * cols + i]) continue;
        let sum = 0,
          n = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const ii = i + di,
              jj = j + dj;
            if (ii < 0 || jj < 0 || ii > NX || jj > NY) continue;
            sum += thick[jj * cols + ii];
            n++;
          }
        soft[j * cols + i] = sum / n;
      }
    // 正面法线（贴图单位）：(-∂h/∂x, -∂h/∂y, 1)
    const normal = new Float32Array(total * 3),
      du = 100 / NX,
      dv = 60 / NY;
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        const k = j * cols + i;
        const hx = (soft[j * cols + Math.min(NX, i + 1)] - soft[j * cols + Math.max(0, i - 1)]) / (2 * du);
        const hy = (soft[Math.min(NY, j + 1) * cols + i] - soft[Math.max(0, j - 1) * cols + i]) / (2 * dv);
        const l = Math.hypot(hx, hy, 1);
        normal[k * 3] = -hx / l;
        normal[k * 3 + 1] = -hy / l;
        normal[k * 3 + 2] = 1 / l;
      }
    return { thick: soft, fin, normal, shape, active,bind };
  }
  // 在透明轮廓附近把正反表面焊到同一圈零厚度顶点。
  // 外侧保留单层原画，薄鳍与抗锯齿边缘不会因背面重叠形成第二道轮廓。
  function sealMesh(rgba,w,h,body,g) {
    const cols=NX+1,points=[],front=[],back=[],solidFront=[],lookup=new Map();
    const alpha=(u,v)=>rgba[(clamp(Math.round(v*(h-1)),0,h-1)*w+clamp(Math.round(u*(w-1)),0,w-1))*4+3];
    const sample=(values,u,v)=>{
      const x=clamp(u)*NX,y=clamp(v)*NY,i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;
      const at=(xx,yy)=>values[Math.min(NY,yy)*cols+Math.min(NX,xx)];
      return at(i,j)*(1-a)*(1-b)+at(i+1,j)*a*(1-b)+at(i,j+1)*(1-a)*b+at(i+1,j+1)*a*b;
    };
    const grid=Array.from({length:cols*(NY+1)},(_,k)=>{
      const u=(k%cols)/NX,v=Math.floor(k/cols)/NY;
      return {u,v,a:alpha(u,v),thick:u===0||u===1||v===0||v===1?0:body.thick[k],fin:body.fin[k],active:!!body.active[k]};
    });
    const crossing=(a,b)=>{
      const t=clamp((100-a.a)/(b.a-a.a)),u=a.u+(b.u-a.u)*t,v=a.v+(b.v-a.v)*t;
      return {u,v,a:100,thick:0,fin:sample(body.fin,u,v),active:true};
    };
    const clip=(tri,inside)=>{
      const polygon=[];
      for(let i=0;i<tri.length;i++){
        const a=tri[i],b=tri[(i+1)%tri.length],ai=(a.a>100)===inside,bi=(b.a>100)===inside;
        if(ai)polygon.push(a);
        if(ai!==bi)polygon.push(crossing(a,b));
      }
      return polygon;
    };
    const vertex=(p,side)=>{
      const sign=p.thick>1e-7?side:0,key=`${p.u.toFixed(7)}:${p.v.toFixed(7)}:${sign}`;
      if(!lookup.has(key)){lookup.set(key,points.length);points.push({...p,side:sign});}
      return lookup.get(key);
    };
    const fan=(poly,side,out)=>{
      for(let i=1;i+1<poly.length;i++){
        const tri=[poly[0],poly[i],poly[i+1]].map(p=>vertex(p,side));
        out.push(...(side<0?tri.reverse():tri));
      }
    };
    for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){
      const a=y*cols+x;
      for(const ids of [[a,a+1,a+cols],[a+cols,a+1,a+cols+1]]){
        const tri=ids.map(i=>grid[i]),inner=clip(tri,true),outer=clip(tri,false);
        fan(inner,1,front);fan(outer.map(p=>({...p,thick:0})),1,front);
        if(inner.some(p=>p.thick>1e-7)){fan(inner,1,solidFront);fan(inner,-1,back);}
      }
    }
    // 锯鳐原画只有一侧的完整胸鳍。沿鳍根共用顶点，复制外缘三角形到对侧，
    // 两翼沿深度方向展开，使用同一贴图、同一次绘制。静态模式仍只画原图。
    if (g?.finRig === "saw") {
      const opposite = new Map(), {minU,maxU,minV,maxV} = body.bind;
      points.forEach((p, i) => {
        const u = (p.u - minU) / (maxU - minU), v = (p.v - minV) / (maxV - minV);
        if (u < .19 || u > .5) return;
        const reach = clamp((v - .66 - .52 * (u - .3)) / .34) * smooth((.5 - u) / .1);
        if (!reach) return;
        p.wing = -reach;
        opposite.set(i, points.length);
        points.push({...p, wing: reach});
      });
      for (let i=0; i<front.length; i+=3) {
        const a=front[i], b=front[i+1], c=front[i+2];
        if (opposite.has(a) || opposite.has(b) || opposite.has(c))
          back.push(opposite.get(c) ?? c, opposite.get(b) ?? b, opposite.get(a) ?? a);
      }
    }
    return {points,indices:new Uint16Array([...front,...back]),frontCount:front.length,solidIndices:new Uint16Array([...solidFront,...back]),data:new Float32Array(points.length*6)};
  }
  // 尾鳍此刻绕尾柄转过的角度（弧度）：尾柄之前为 0
  function tailAngle(u, s, g) {
    const q=g.bind?(u-g.bind.minU)/(g.bind.maxU-g.bind.minU):u;
    if (!g.tail || q >= g.hinge) return 0;
    return g.tail * (s.vary || 1) * s.amp * Math.sin(s.phase) * smooth((g.hinge - q) / 0.08);
  }
  // 魟鱼扇翅、海马背鳍（贴图比例位移）
  function special(kind, u, v, phase, intensity, g) {
    if (g?.veil && u < g.hinge) {
      // 长尾的鳍缘慢于尾柄，尾根不位移。
      const trail = smooth((g.hinge - u) / g.hinge);
      const beat = phase - trail * 1.9 + v * 2;
      return [0, .029 * trail * Math.sin(beat), .043 * trail * intensity * Math.cos(beat)];
    }
    if (kind === "angler" && v < .27 && u > .48) {
      const lure = smooth((.27 - v) / .21) * smooth((u - .48) / .36);
      return [.017 * lure * Math.sin(phase), .025 * lure * Math.cos(phase), 0];
    }
    if(kind==="frogfish") {
      const paw=smooth((v-.55)/.35)*smooth((u-.2)/.25)*(1-smooth((u-.85)/.12));
      return [.012*paw*Math.cos(phase+u*12),.026*paw*Math.sin(phase+u*12),.016*paw*Math.cos(phase+u*12)];
    }
    if (kind === "loach") {
      const tail = smooth((.88 - u) / .8);
      const wave = Math.sin(phase - u * 8);
      return [0, .016 * tail * wave, .065 * tail * wave * intensity];
    }
    if (kind === "seahorse" || kind === "seadragon") {
      const fin = Math.exp(-Math.pow((u - 0.29) / 0.16, 2) - Math.pow((v - 0.48) / 0.22, 2));
      const curl = smooth((v - .62) / .35);
      const leaf = kind === "seadragon" ? smooth((Math.abs(u - .5) - .12) / .3) : 0;
      return [.014 * fin * Math.sin(phase * 4 + v * 6) + .018 * curl * Math.sin(phase - v * 4),
        .025 * leaf * Math.sin(phase + u * 10 - v * 5) + .012 * curl * Math.cos(phase - u * 4),
        .022 * fin * Math.cos(phase * 4)];
    }
    if (kind === "manta") {
      // 原画为斜前视角，翼尖分布在左下和右上，口部保持稳定。
      const wing = smooth((Math.abs(u - v) - .22) / .54);
      const wave = phase - 1.4 * wing;
      return [0, .11 * wing * Math.sin(wave) * intensity, .15 * wing * Math.cos(wave) * intensity];
    }
    if (kind === "ray") {
      const wing = smooth((Math.abs(v - .5) - .08) / .4) * smooth((u - .13) / .27);
      const a = phase + u * 6 - wing * 1.1;
      const stroke = wing * Math.sin(a) * intensity;
      return [0, .045 * smooth((.45 - u) / .4) * Math.sin(phase + u * 5) - (v - .5) * .14 * stroke * stroke,
        .06 * stroke];
    }
    if (kind === "flounder") {
      const rim = smooth((Math.abs(v - .5) - .22) / .22) * smooth((u - .1) / .23);
      return [0, .016 * rim * Math.sin(phase + u * 11), .025 * rim * Math.cos(phase + u * 11)];
    }
    if (kind === "angel" || kind === "moorish") {
      const tip = kind === "angel" ? smooth((v - .63) / .36) : smooth((.3 - v) / .28);
      if (tip) return [.039 * tip * Math.sin(phase * 1.4 + u * 5 - v * 4), 0, .03 * tip * Math.cos(phase + v * 5)];
    }
    return null;
  }
  // 直身素材沿等长脊柱蒙皮。波从头传向尾，摆幅经历舒展/弯曲周期；
  // 掉头时后半身滞后形成弧线，而不是把一张固定 S 形图片整体旋转。
  function serpentineFrames(s, g, frames = Array.from({length: NX + 1}, () => ({p: [], t: [], up: [], front: []}))) {
    const envelope = 0.12 + 0.88 * Math.pow(Math.sin(s.phase / 2), 2);
    const amp = Math.min(1.35, s.amp) * (s.vary || 1) * envelope;
    const turn = s.mode === "turn" ? Math.sin(Math.PI * clamp(s.turnT)) * Math.sign(s.yawFrom - s.yawTo) : 0;
    const bend = turn * Math.abs(turn);
    // 沿原画从尾到头计量。普通鱼只让尾柄和尾鳍推进，长尾鱼给裙边留出行程。
    // 躯干较厚时，转弯内侧比中轴更容易挤折，减小弧度但不改变航向和掉头时长。
    const tailDriven = g?.arc && !g.serpentine && g.tail > 0;
    const root = tailDriven ? (g.veil ? g.hinge + .07 : clamp(g.hinge + .16, .35, .40)) : 0;
    const turnArc = tailDriven ? g.arc * (1 - .22 * smooth((g.thick - .3) / .5)) : g?.arc;
    // 整段躯干随推进轻转一个小角度，表面的花纹不会逐列伸缩。
    const sway = tailDriven ? .11 * g.tail * s.amp * Math.sin(s.phase + .5) : 0;
    function axes(u, t, frame) {
      const tail = 1 - u;
      const wave = !g || g.serpentine ? .62 * amp * Math.sin(s.phase - tail * 5.5) * Math.pow(tail, .85) : 0;
      let yaw = wave + turn * .95 * tail * tail;
      if (g?.arc) {
        // 等长弧线的头尾切向相反。头部以后的长吻共用同一切向，转向不折弯。
        const q = g.bind ? (u - g.bind.minU) / (g.bind.maxU - g.bind.minU) : u;
        const tangent = 2 * clamp((q - .06) / (g.head - .06)) - 1;
        const stroke = g.serpentine ? wave : tailDriven && q < root
          ? 1.12 * g.tail * s.amp * Math.sin(s.phase + 3 * q) * smooth((root - q) / .24)
          : 0;
        yaw = bend * turnArc * tangent + (sway + stroke) * (1 - .86 * Math.abs(bend));
      }
      // 鳗形鱼主要沿水平侧向推进；不把侧摆复制成同幅度的上下折叠。
      const pitch = !g || g.serpentine ? .025 * amp * Math.sin(s.phase*.5) * tail * tail : 0;
      const c = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      t[0] = c * cp; t[1] = sp; t[2] = sn * cp;
      if (frame) {
        const {up, front} = frame;
        up[0] = -c * sp; up[1] = cp; up[2] = -sn * sp;
        front[0] = -sn; front[1] = 0; front[2] = c;
      }
    }
    // 复用各列坐标系，按相邻列中点的单位切向积分，换向不改变节长。
    const mid = frames[NX / 2].p, tangent = [];
    frames[NX].p[0] = 50;
    frames[NX].p[1] = frames[NX].p[2] = 0;
    for (let i = NX; i >= 0; i--) {
      axes(i / NX, frames[i].t, frames[i]);
      if (i) {
        axes((i - .5) / NX, tangent);
        for (let j = 0; j < 3; j++) frames[i-1].p[j] = frames[i].p[j] - (100 / NX) * tangent[j];
      }
    }
    for (let j = 0; j < 3; j++) {
      const center = mid[j];
      for (const frame of frames) frame.p[j] -= center;
    }
    return frames;
  }
  // 略俯视的正交镜头，让左右摆尾在侧身时也有可见行程，转身仍使用真实厚度。
  function cameraPoint(p, c = Math.cos(.32), s = Math.sin(.32), out = []) {
    const y = p[1], z = p[2];
    out[0] = p[0]; out[1] = y*c - z*s; out[2] = y*s + z*c;
    return out;
  }
  function orientation(s, g) {
    // 直立鱼靠背鳍倒游。移动航向仍完整掉头，身体只随水流倾斜。
    let yaw = s.yaw, pitch = clamp(s.pitch || 0, -.26, .26);
    if (g.upright) {
      yaw = .23 * Math.cos(s.yaw) + .06 * Math.sin(s.phase * .5);
      pitch = .1 * Math.cos(s.yaw) + .046 * Math.sin(s.phase);
    } else if (g.frontal) {
      yaw = .58 * Math.cos(s.yaw);
      pitch += .44 * (1 - Math.cos(s.yaw)) + .08 * Math.sin(s.phase);
    }
    // 左右入弯时向弯内侧倾，直游时回正。
    const sy = Math.sin(yaw), roll = -(s.dir || -1) * (g.roll || 0) * sy;
    return { cp: Math.cos(pitch), sp: Math.sin(pitch), cy: Math.cos(yaw), sy, cr: Math.cos(roll), sr: Math.sin(roll) };
  }
  // 绕竖直轴转身，有厚度的正反面在正面朝镜头时仍保持可见宽度。
  function place(s, g, x, y, z, u, skinned=false, rotation=orientation(s,g), out=[]) {
    const theta = skinned?0:tailAngle(u, s, g);
    if (theta) {
      const hinge=g.bind?g.bind.minU+g.hinge*(g.bind.maxU-g.bind.minU):g.hinge;
      const hx = (hinge - .5) * 100, dx = x - hx;
      x = hx + dx * Math.cos(theta) + z * Math.sin(theta);
      z = -dx * Math.sin(theta) + z * Math.cos(theta);
    }
    const {cp, sp, cy, sy, cr, sr} = rotation;
    // 背面朝上的水族在水底平面回旋，展翼方向始终与前进方向垂直。
    if (g.dorsal) {
      out[0] = x * cy - y * sy;
      out[1] = x * sy + y * cy;
      out[2] = z;
      return out;
    }
    if (sr) {
      const vertical = y * cr - z * sr;
      z = y * sr + z * cr;
      y = vertical;
    }
    const pitchedX = x * cp - y * sp;
    out[0] = pitchedX * cy + z * sy;
    out[1] = x * sp + y * cp;
    out[2] = -pitchedX * sy + z * cy;
    return out;
  }
  // 只改变展示比例。小型住客增幅最大，体长越大补偿越少，超大鱼沿用原尺度。
  function tankDisplayScale(base, mobile, kind) {
    const boost = Math.pow(clamp((5 - base) / 4), 1.25);
    const extra = kind === "moonjelly" ? .48 : 0;
    return base + boost * ((mobile ? 1.1 : .86) + extra);
  }

  // 镜头变化后，当前路线与转身必须连续；缩放只改变坐标和速度单位。
  function remapSwimmer(s, from, to, bodyLength) {
    const map = (v, lo, hi) => to[lo] + clamp((v-from[lo])/Math.max(1e-9,from[hi]-from[lo]))*(to[hi]-to[lo]);
    s.x=map(s.x,'minX','maxX');s.y=map(s.y,'minY','maxY');
    if(s.target) s.target={x:map(s.target.x,'minX','maxX'),y:map(s.target.y,'minY','maxY')};
    if(Number.isFinite(s.goal)) s.goal=map(s.goal,'minX','maxX');
    if(Number.isFinite(s.homeY)) s.homeY=map(s.homeY,'minY','maxY');
    const ratio=bodyLength/(s.BL||bodyLength);
    for(const key of ['speed','legSpeed','vx','vy','scale']) if(Number.isFinite(s[key])) s[key]*=ratio;
    s.BL=bodyLength;s.bounds=to;
    return s;
  }

  // 仅首次入场分配起点。先放轮廓大的住客，再在弧形水域中挑选有余量的位置。
  // x 是舱宽比例，depth 是当前水柱的相对深度。避让用投影后的坐标，不能直接比较深度。
  function startingPositions(residents, fieldPoint, rng = Math.random) {
    const placed = new Map();
    const area = f => f.waterField.rx * f.waterField.ry;
    const count = residents.length;
    const side = rng() < .5 ? .26 : .74;
    for (const f of [...residents].sort((a, b) => area(b) - area(a))) {
      const field = f.waterField;
      const layer = f.swim.habitat;
      const bottom = layer === "bottom" || f.gait.lane === "bottom";
      const upper = f.gait.lane === "upper" || layer === "drift";
      const [lo, hi] = bottom ? [1, 1] : upper ? [.06, .4] : layer === "glide" ? [.24, .72] : [.08, .87];
      const target = count === 2 ? (placed.size ? 1 - side : side) : .5;
      // 前三条优先错开到中间和两侧，空间紧张时先避让鱼身。
      const preferred = count < 3 || !placed.size ? target : placed.size === 1 ? side : 1 - side;
      const reach = count === 1 ? .13 : count === 2 ? .11 : count <= 5 ? .41 : .47;
      let best, bestScore = -Infinity;
      // 每段横向空间都试一次，避免连续随机到同一侧。贴底生物只需试一个深度。
      const columns = 16, rows = bottom ? 1 : 4;
      for (let col = 0; col < columns; col++) {
        const u = target + (2 * (col + rng()) / columns - 1) * reach;
        const x = field.minX + u * (field.maxX - field.minX);
        const preference = placed.size < 3 ? 1 - Math.abs(u - preferred) : 0;
        for (let row = 0; row < rows; row++) {
          const depth = lo + (hi - lo) * (row + rng()) / rows;
          const point = fieldPoint(field, x, depth);
          let space = 2;
          for (const [other, prior] of placed) {
            const dx = (point.x - prior.point.x) / (field.rx + other.waterField.rx);
            const dy = (point.y - prior.point.y) / (field.ry + other.waterField.ry);
            space = Math.min(space, Math.hypot(dx, dy));
          }
          // 空间充裕时保留随机性，避免所有鱼都沿边排列。满舱放不下时选最宽松处。
          const score = space < 1 ? space : space + preference + rng() * .25;
          if (score > bestScore) {
            bestScore = score;
            best = { x, depth, point };
          }
        }
      }
      placed.set(f, best);
    }
    return placed;
  }

  // 相交路线只轻推游动深度，避免小鱼长时间贴在大鱼身上；贴底生物不抬离底面。
  function separateSwimmers(residents,dt) {
    for(const a of residents) {
      if(!a.free)continue;
      let push=0;
      for(const b of residents) {
        if(a===b)continue;
        const dx=a.point.x-b.point.x,dy=a.point.y-b.point.y,rx=a.rx+b.rx,ry=a.ry+b.ry;
        if(Math.abs(dx)>=rx||Math.abs(dy)>=ry)continue;
        const direction=Math.abs(dy)>.002?Math.sign(dy):a.id<b.id?-1:1;
        push+=direction*(1-Math.abs(dx)/rx)*(1-Math.abs(dy)/ry)*.2;
      }
      const target=clamp(push,-.18,.18),s=a.state;
      s.avoidDepth??=0;s.avoidDepth+=clamp(target-s.avoidDepth,-.025*dt,.025*dt);
    }
  }

  // 优先沿当前方向游完一条长路线，到边缘才缓慢掉头，避免在狭小舱内反复折返。
  function nextLeg(s, bounds, g, rng) {
    const span = bounds.maxX - bounds.minX;
    const room = (d) => (d > 0 ? bounds.maxX - s.x : s.x - bounds.minX);
    const minLeg = Math.min(2.8 * s.BL, span * 0.68);
    let dir = s.dir;
    if (room(dir) < minLeg || room(-dir)>minLeg && rng() < 0.14) dir = -dir;
    if (room(dir) < minLeg && room(-dir) > room(dir)) dir = -dir;
    const reach = Math.max(0, room(dir) - s.BL * 0.2);
    const len = Math.min(reach, Math.max(minLeg,reach*.65) + rng() * Math.max(0, reach - Math.max(minLeg,reach*.65)));
    s.target = {
      x: s.x + dir * len,
      y: clamp(s.y + (rng() - 0.5) * (bounds.maxY - bounds.minY) * 0.75, bounds.minY, bounds.maxY),
    };
    s.legSpeed = g.cruise * s.BL * (0.85 + rng() * 0.3);
    if (dir !== s.dir) {
      s.dir = dir;
      s.mode = "turn";
      s.turnT = 0;
      s.yawFrom = s.yaw;
      s.yawTo = dir > 0 ? 0 : Math.PI;
      s.zdir = rng() < 0.5 ? -1 : 1;
    } else s.mode = "cruise";
  }

  // 互动只替换短程目的地，仍沿原来的水柱、转身和鱼体网格运动。
  function react(s, bounds, g, kind, x, y) {
    const near = kind === 'near';
    const span = bounds.maxX - bounds.minX;
    const pace = clamp(g.cruise / .31, .5, 1);
    const dx = x - s.x;
    let dir = Math.abs(dx) < 15 ? s.dir : Math.sign(dx) * (near ? 1 : -1);
    if (!near && (dir > 0 ? bounds.maxX - s.x : s.x - bounds.minX) < span * .12) dir *= -1;
    // 不在弯中重置转向进度，否则长体鱼的脊线和胸鳍会瞬间翻向另一侧。
    if (s.mode === "turn") dir = s.dir;
    const reach = near ? Math.min(span * .17, Math.max(0, Math.abs(dx) - s.BL * .48)) : span * .16 * pace;
    const rise = g.upright ? 245 : 165;
    const deeper = (y <= s.y && s.y < bounds.maxY - rise) || s.y < bounds.minY + rise;
    s.target = {
      x: clamp(s.x + dir * reach, bounds.minX, bounds.maxX),
      y: clamp(near ? y : s.y + (deeper ? rise : -rise), bounds.minY, bounds.maxY),
    };
    if (dir !== s.dir) {
      s.dir = dir;
      s.mode = "turn";
      s.turnT = 0;
      s.yawFrom = s.yaw;
      s.yawTo = dir > 0 ? 0 : Math.PI;
    } else if (s.mode !== "turn") s.mode = "cruise";
    s.response = { kind, near, turn: g.turn * (near ? .5 : .33),
      remaining: near ? 1.85 : 1.1, speed: (near ? 260 : 600) * pace, jet: 0 };
  }

  // 纯函数：推进一条鱼一个时间步，便于测试
  function step(s, dt, bounds, g, rng = Math.random) {
    const cruise = g.cruise * s.BL;
    const response = s.response;
    if (!s.mode) nextLeg(s, bounds, g, rng);
    if (response) {
      const left = Math.max(0, (s.target.x - s.x) * s.dir);
      s.legSpeed = s.mode === "turn" ? 28 : Math.min(response.speed, left * (response.near ? 1.9 : 3.6));
    } else if (s.mode === "hover") {
      s.hoverLeft -= dt;
      if (s.hoverLeft <= 0) nextLeg(s, bounds, g, rng);
    } else if (s.mode === "cruise") {
      const ahead = (s.target.x - s.x) * s.dir;
      // 掉头需要的距离：减速段大约走过 0.32 × 速度 × 掉头时长
      const stopDist = 0.32 * s.speed * g.turn + s.BL * 0.15;
      const wall = s.dir > 0 ? bounds.maxX - s.x : s.x - bounds.minX;
      if (ahead <= s.BL * 0.15 || wall < stopDist) {
        if (rng() < g.hover && wall >= stopDist) {
          s.mode = "hover";
          s.hoverLeft = 1.2 + rng() * 1.8;
        } else nextLeg(s, bounds, g, rng);
      }
    }
    if (s.mode === "turn") {
      s.turnT += dt / (response?.turn || g.turn);
      const p = smooth(s.turnT);
      s.yaw = s.yawFrom + (s.yawTo - s.yawFrom) * p;
      if (s.turnT >= 1) {
        s.yaw = s.yawTo;
        s.mode = "cruise";
      }
    }
    // 速度：巡游按每段的速度，掉头时放慢，悬停时几乎停下
    const want = s.mode === "hover" ? 0.018 * s.BL : s.mode === "turn" ? s.legSpeed * 0.6 : s.legSpeed;
    s.speed += (want - s.speed) * (1 - Math.exp(-dt * (response ? 7 : s.mode === "hover" ? 1.6 : 1.1)));
    // 俯仰：朝目标高度缓慢抬头/低头，角度很小；悬停和掉头时回平
    const dy = s.target.y - s.y;
    const wantPitch = s.mode === "cruise" ? clamp(Math.atan2(dy, Math.abs(s.target.x - s.x) + 2 * s.BL), -0.26, 0.26) : 0;
    s.pitch += clamp(wantPitch - s.pitch, -0.5 * dt, 0.5 * dt);
    // 摆尾：频率和力度随速度变化，掉头时加一点力
    const rel = s.speed / cruise;
    const wantAmp = clamp(0.28 + 0.72 * rel, 0.28, 1.25) + (s.mode === "turn" ? 0.25 : 0);
    s.amp += (wantAmp - s.amp) * (1 - Math.exp(-dt * 2));
    s.phase += dt * Math.PI * 2 * g.beat * (0.35 + 0.65 * clamp(rel, 0, 1.4)) * (s.mode === "turn" ? 1.2 : 1);
    // 每次摆尾带来一点前冲，速度不是匀速的
    const surge = 1 + 0.05 * s.amp * Math.sin(s.phase * 2);
    const v = s.speed * surge;
    s.vx = v * Math.cos(s.yaw) * Math.cos(s.pitch);
    s.vy = v * Math.sin(s.pitch);
    if (response) {
      s.vy = clamp(dy * (response.near ? 1.9 : 3.6), -285, 285) * (s.mode === "turn" ? .35 : 1);
      if (s.mode !== "turn") response.remaining -= dt;
      if (response.remaining <= 0) {
        s.response = null;
        s.legSpeed = cruise;
        s.target = { x: s.dir > 0 ? bounds.maxX : bounds.minX, y: s.y };
        if (response.near) { s.mode = "hover"; s.hoverLeft = .68; }
      }
    }
    if (g.upright) s.vy += .035 * s.BL * Math.sin(s.phase);
    s.x = clamp(s.x + s.vx * dt, bounds.minX, bounds.maxX);
    s.y = clamp(s.y + s.vy * dt, bounds.minY, bounds.maxY);
    s.drift += dt * 0.13;
    s.flip = s.mode === "turn" ? Math.max(1e-6, Math.min(0.999999, s.turnT)) : 0;
    return s;
  }

  // 多条鱼之间的远近：缓慢起伏；掉头时朝镜头或背离镜头
  function pose(s) {
    return { z: 0.6 * Math.sin(s.drift) + 0.9 * (s.zdir || 1) * Math.abs(Math.sin(s.yaw)) };
  }

  function makeSwimmer(f, i, g, rng = Math.random) {
    const BL = 86 * (f.scale || 1);
    return {
      // 个体差异：同一种鱼摆幅也不完全一样
      vary: 0.85 + rng() * 0.3,
      x: f.cx,
      y: f.cy,
      BL,
      dir: (f.facing = rng() < .5 ? -1 : 1),
      yaw: f.facing > 0 ? 0 : Math.PI,
      speed: g.cruise * BL * 0.8,
      legSpeed: g.cruise * BL,
      pitch: 0,
      amp: 0.8,
      phase: rng() * Math.PI * 2,
      drift: rng() * Math.PI * 2,
      zdir: i % 2 ? 1 : -1,
      mode: null,
      target: null,
      vx: 0,
      vy: 0,
      flip: 0,
    };
  }

  async function atlas(file) {
    if (!atlases.has(file)) {
      atlases.set(
        file,
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = "knowledge-garden-v19/" + file;
        }).catch((error) => {
          atlases.delete(file);
          throw error;
        }),
      );
    }
    return atlases.get(file);
  }

  async function portrait(kind) {
    if (!portraits.has(kind)) {
      portraits.set(
        kind,
        (async () => {
          const sprite = FISH_SPRITES[kind];
          const image = await atlas(sprite ? sprite.file : `creature-${kind}.webp`);
          const canvas = document.createElement("canvas");
          canvas.width = 500;
          canvas.height = 300;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!sprite) {
            ctx.drawImage(image, 0, 0, 500, 300);
            return canvas;
          }
          const [x, y, w, h] = sprite.box;
          const ratio = Math.min(500 / w, 300 / h);
          ctx.setTransform(ratio, 0, 0, ratio, (500 - w * ratio) / 2 - x * ratio, (300 - h * ratio) / 2 - y * ratio);
          ctx.clip(new Path2D(sprite.clip));
          ctx.drawImage(image, 0, 0);
          return canvas;
        })().catch((error) => {
          portraits.delete(kind);
          throw error;
        }),
      );
    }
    return portraits.get(kind);
  }

  // 跨重建记住每条鱼的游动状态（按 鱼编号:种类），重绘或换舱后接着游；场景切换时由界面调用 forget() 清空
  let memory = null;
  const residentKey = (el) => `${el.dataset.fish}:${el.dataset.species}`;
  const modalOpen = () => {
    const m = document.getElementById("modal");
    return !!m && !m.hidden;
  };
  function forget() {
    current?.destroy();
    current = null;
    memory = null;
  }
  function splash(art, x, surfaceY = ((+art.dataset.waterTop || 288) - 100) / 850) {
    const tank = art.parentElement;
    if (!tank) return;
    const VW = art.viewBox.baseVal.width || 1536;
    const el = document.createElement("span");
    el.className = "tank-splash";
    el.setAttribute("aria-hidden", "true");
    el.style.left = (x / VW) * 100 + "%";
    el.style.top = surfaceY * 100 + "%";
    el.innerHTML = "<i></i><i></i><i></i><i></i><i></i><b></b><b></b>";
    tank.append(el);
    setTimeout(() => el.remove(), 1400);
  }

  function mount() {
    const art = document.querySelector("#tankSpot .aquarium-art");
    if (current?.art === art) {
      current.sync();
      return;
    }
    current?.destroy();
    current = null;
    // 以文件方式打开时浏览器禁止把本地图片作为 WebGL 纹理，保留静态插画
    if (!art || location.protocol === "file:") return;
    // 鱼和水族共用单面局部动作网格和深度排序；路线及解剖形变仍各自配置。
    const residents = Array.from(art.querySelectorAll(".tank-resident")).filter((el) => FISH_SPRITES[el.dataset.species] || CreatureMotion.PROFILES[el.dataset.species]);
    // 空舱暂不创建 WebGL 上下文。空快照标记已进过场景，第一位住客仍需播放入水。
    if (!residents.length && !memory?.size) {
      memory ??= new Map();
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.className = "tank-swim-canvas";
    canvas.dataset.motion = "volume-continuous-v19";
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true, depth: true });
    if (!gl) return;
    const program = gl.createProgram();
    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      const ok = gl.getShaderParameter(shader, gl.COMPILE_STATUS);
      if (ok) gl.attachShader(program, shader);
      gl.deleteShader(shader);
      if (!ok) throw Error("Fish shader unavailable");
    }
    try {
      compile(gl.VERTEX_SHADER, "attribute vec3 p;attribute vec2 uv;attribute float l;uniform float tankFraction;varying vec2 v;varying float s;void main(){v=uv;s=l;gl_Position=vec4(p.x*2.-1.,(1.-p.y)*2.*tankFraction-1.,p.z,1.);}");
      // 几乎透明的边缘不写深度，避免挡住身后的另一面
      compile(gl.FRAGMENT_SHADER, "precision mediump float;varying vec2 v;varying float s;uniform sampler2D tex;uniform float shade;void main(){vec4 c=texture2D(tex,v);if(c.a<.06)discard;gl_FragColor=vec4(min(c.rgb*s*shade,vec3(c.a)),c.a);}");
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("Fish shader unavailable");
    } catch {
      gl.deleteProgram(program);
      return;
    }
    const vertices = gl.createBuffer();
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    for (const [name, size, offset] of [
      ["p", 3, 0],
      ["uv", 2, 12],
      ["l", 1, 20],
    ]) {
      const attr = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, size, gl.FLOAT, false, 24, offset);
    }
    const shadeLoc = gl.getUniformLocation(program, "shade");
    const tankFractionLoc = gl.getUniformLocation(program, "tankFraction");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    // 养鱼舱加宽后舱内坐标随之变宽，玻璃右边界由渲染时写入
    const VW = art.viewBox.baseVal.width || 1536,
      glassRight = +art.dataset.glassRight || 1390,
      waterTop = +art.dataset.waterTop || 288,
      waterBottom = +art.dataset.waterBottom || 680;
    const fish = [];
    const habitat = typeof GardenHabitat !== "undefined" ? GardenHabitat : null;
    const courtyard = !!art.closest?.(".seaside-courtyard");
    let layoutKey = "";
    let surfaceColumns = null, aspect = 1;
    function layoutFish(width, height) {
      if (!courtyard || !habitat || !width || !height) return;
      const mobile = document.documentElement.classList.contains("light-note-mobile-rendering");
      const key = `${width}:${height}:${mobile}:${fish.length}`;
      if (key === layoutKey) return;
      layoutKey = key;
      aspect = height / width;
      const stage = typeof FarmStage !== "undefined" ? FarmStage.habitat() : null;
      const poly = stage?.swim || habitat.water(mobile);
      surfaceColumns = stage?.waterSurface?.map(([x, y]) => [y, x]);
      // 场景镜头尺度只随视口改变。
      // 种田底图的水仓比旧舱更高更窄：按标定预览的比例（锦鲤约占舱宽 8%）放大镜头
      const camera = Math.min(stage ? 1.05 : .7, height / width * 2.1);
      const waterWidth=Math.max(...poly.map(p=>p[0]))-Math.min(...poly.map(p=>p[0]));
      for (const f of fish) {
        const visual = tankDisplayScale(f.scale, mobile, f.kind);
        let scale = Math.min(visual * camera, waterWidth*VW*.28/130), box = null;
        const halfY = (+f.element.dataset.halfHeight / f.scale || 36) + 10;
        for (let n = 0; n < 70; n++) {
          box = habitat.swimField(poly, 65 * scale / VW, halfY * scale * width / (VW * height));
          if (box && box.maxX - box.minX > .52) break;
          scale *= .96;
        }
        if (!box) continue;
        // 按放大后的轮廓避障，巡游和转向仍使用原速度单位。
        f.displayScale = scale;
        f.waterPolygon = poly;
        f.waterField = box;
        f.bounds = {minX:box.minX*VW,maxX:box.maxX*VW,minY:100+box.minY*850,maxY:100+box.maxY*850};
        if (f.creature && CreatureMotion.PROFILES[f.kind].habitat === "bottom" || f.gait.lane === "bottom") f.bounds.minY = f.bounds.maxY;
        else if (f.gait.lane === "upper") f.bounds.maxY = f.bounds.minY+(f.bounds.maxY-f.bounds.minY)*.45;
      }
      const fresh = fish.filter(f => f.waterField && !f.layoutBounds && !f.transfer);
      const starts = fresh.length ? startingPositions(fresh, habitat.fieldPoint) : null;
      for (const f of fish) {
        const { waterField: box, displayScale: scale } = f;
        if (!box) continue;
        const paceScale = Math.min(f.scale * camera, scale);
        const start = starts?.get(f);
        const previous = f.layoutBounds;
        const ratio = (axis, min, max, initial) => previous
          ? previous[max] > previous[min] ? clamp((f.swim[axis]-previous[min])/(previous[max]-previous[min])) : 1
          : Number.isFinite(+f.element.dataset[initial]) ? +f.element.dataset[initial] : .5;
        const rx = ratio("x","minX","maxX","homeX");
        // 入舱的终点取槽位深度。途中重排时，当前位置还在下落，不能拿来当新终点。
        const ry = f.transfer?.direction === "in" ? Number(f.element.dataset.homeY ?? .5) : ratio("y","minY","maxY","homeY");
        const x = start ? start.x * VW : f.bounds.minX + rx * (f.bounds.maxX-f.bounds.minX);
        const y = start ? 100 + start.depth * 850 : f.bounds.minY + ry * (f.bounds.maxY-f.bounds.minY);
        f.layoutBounds = {...f.bounds};
        if(previous) {
          const depth = f.swim.y;
          remapSwimmer(f.swim,previous,f.bounds,86*paceScale);
          if (f.transfer) f.swim.y = depth;
        }
        else {
          const s = f.swim;
          Object.assign(s, { x, y, BL: 86 * paceScale, bounds: f.bounds, homeY: y, goal: x });
          if (start && !f.creature && !reduced.matches) {
            nextLeg(s, f.bounds, f.gait, Math.random);
            s.speed = s.legSpeed;
            if (s.mode === "turn") s.turnT = Math.random() * .25;
            else if (Math.random() < f.gait.hover) {
              s.mode = "hover";
              s.hoverLeft = .5 + Math.random() * 1.5;
              s.speed = .018 * s.BL;
            }
          }
        }
        if(f.creature) f.swim.scale=paceScale;
        f.cx=x; f.cy=y;
        // 无 WebGL 或单种纹理失败时，同样保持静态备用图的比例与位置。
        const sy=scale*850*width/(VW*height),point=habitat.fieldPoint(box,x/VW,(y-100)/850);
        f.element.setAttribute("transform",`translate(${point.x*VW-50*scale} ${100+point.y*850-30*sy}) scale(${scale} ${sy})`);
        f.element.dataset.waterBounds=JSON.stringify({minX:box.minX,maxX:box.maxX,minY:box.minY,maxY:box.maxY});
        f.element.dataset.displayScale=scale.toFixed(4);
      }
    }
    function addFish(el, i, saved, transfer) {
      const f = {
        key: residentKey(el),
        element: el,
        kind: el.dataset.species,
        scale: +el.dataset.scale,
        cx: +el.dataset.cx,
        cy: +el.dataset.cy,
        facing: +el.dataset.facing,
        texture: null,
        transfer,
      };
      f.creature = !!CreatureMotion.PROFILES[f.kind];
      f.gait = gait(f.kind);
      const halfW = 58 * f.scale,
        halfH = +el.dataset.halfHeight || 36 * f.scale;
      f.bounds = {
        minX: Math.min(f.cx, 80 + halfW + 8),
        maxX: Math.max(f.cx, glassRight - halfW - 8),
        minY: Math.min(f.cy, waterTop + halfH),
        maxY: Math.max(f.cy, waterBottom - halfH),
      };
      if (f.gait.lane === "bottom") f.bounds.minY = Math.max(f.bounds.minY, f.bounds.maxY - 65);
      if (f.gait.lane === "upper") f.bounds.maxY = Math.min(f.bounds.maxY, f.bounds.minY + 85);
      if (f.creature && CreatureMotion.PROFILES[f.kind].habitat === "bottom") f.bounds.minY = f.bounds.maxY = f.cy;
      f.cy = clamp(f.cy, f.bounds.minY, f.bounds.maxY);
      f.swim = f.creature ? CreatureMotion.create(f, i) : makeSwimmer(f, i, f.gait);
      f.swim.time = 0;
      // 新住客等动画接管才首次显示，避免加载时先在槽位画出静态备用图。
      if (transfer) el.dataset.motionPending = "true";
      if (saved) {
        const previousBounds = saved.bounds;
        Object.assign(f.swim, saved.swim);
        // 换成手机窄舱时保留相对位置，不能把所有旧 x 坐标钳到右墙。
        if (previousBounds) {
          if (courtyard) f.layoutBounds = {...previousBounds};
          else remapSwimmer(f.swim,previousBounds,f.bounds,86*f.scale);
        }
      }
      if (!saved || (!courtyard && !transfer)) {
        f.swim.x = clamp(f.swim.x, f.bounds.minX, f.bounds.maxX);
        f.swim.y = clamp(f.swim.y, f.bounds.minY, f.bounds.maxY);
      }
      if (f.creature && !saved) { f.swim.homeY = f.cy; f.swim.goal = f.swim.x; }
      layoutKey = "";
      fish.push(f);
      return f;
    }
    function entry() { return { direction: "in", t: -1 }; }
    function exitFrom(y) { return { direction: "out", t: -1, fromY: y }; }
    // 首次打开直接展示住客。重建时按编号接续，也保留已移出槽位、正游向水面的生物。
    residents.forEach((el, i) => {
      const key = residentKey(el), saved = memory?.get(key);
      let transfer = saved?.transfer;
      if (transfer?.direction === "out") transfer = transfer.t < 0 ? null : entry();
      else if (!saved && memory) transfer = entry();
      addFish(el, i, saved, transfer);
      memory?.delete(key);
    });
    for (const saved of memory?.values() || []) {
      if (saved.transfer?.direction === "in" && saved.transfer.t < 0) continue;
      addFish(saved.element, fish.length, saved, saved.transfer?.direction === "out" ? saved.transfer : exitFrom(saved.swim.y));
    }
    memory = null;
    let destroyed = false,
      ready = false,
      raf = 0,
      last = 0,
      lastPaint = 0,
      visible = true,
      frame = 0;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    function syncVisibility() {
      if (destroyed) return;
      if (!visible || document.hidden) {
        cancelAnimationFrame(raf);
        raf = last = 0;
      } else if (!raf && fish.length) raf = requestAnimationFrame(draw);
    }
    const observer = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      syncVisibility();
    });
    document.addEventListener("visibilitychange", syncVisibility);
    observer.observe(art);
    async function load(f) {
      try {
        const image = await portrait(f.kind);
        if (destroyed || f.gone) return;
        const rgba=image.getContext("2d").getImageData(0,0,image.width,image.height).data;
        f.body = inflate(rgba,image.width,image.height,f.gait);
        f.mesh=sealMesh(rgba,image.width,image.height,f.body,f.gait);
        f.mesh.elements=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,f.mesh.elements);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,f.mesh.indices,gl.STATIC_DRAW);
        f.rigGait={...f.gait,bind:f.body.bind};
        const texture = gl.createTexture();
        f.texture = texture;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        f.element.dataset.motionReady = "true";
        f.element.dataset.bodyMotion = f.creature ? CreatureMotion.PROFILES[f.kind].body : f.gait.serpentine ? "spine-wave" : f.gait.tail?"tail-fin-rig":"fins";
        f.element.dataset.motionBind=JSON.stringify(f.body.bind);
        f.element.dataset.bodyDepth = Math.max(...f.body.thick).toFixed(2);
        frame = 0;
      } catch {
        if (destroyed || f.gone) return;
        f.body = null;
        if (f.transfer?.direction === "out") discard(f);
        f.transfer = null;
        if (f.texture) { gl.deleteTexture(f.texture); f.texture = null; }
        if(f.mesh?.elements){gl.deleteBuffer(f.mesh.elements);f.mesh=null;}
        delete f.element.dataset.motionReady;
        f.element.dataset.motionError = "image";
      } finally {
        if (!destroyed) delete f.element.dataset.motionPending;
      }
    }
    Promise.all(fish.map(load))
      .then(() => {
        if (destroyed || ready) return;
        ready = true;
        art.after(canvas);
        art.classList.add("fish-motion-ready");
      })
      .catch(() => {
        if (current?.art === art) {
          current.destroy();
          current = null;
        }
      });

    // 只在受惊时试走短程中点和终点，避开其他住客及同一波受惊鱼的目的地。
    function clearRoute(f) {
      const s = f.swim, b = f.bounds, aim = s.target;
      const others = fish.filter(o => o !== f && o.center && !o.gone && !o.transfer);
      if (!others.length) return;
      const point = (o, dest) => habitat.fieldPoint(o.waterField, dest.x / VW, (dest.y-100)/850);
      const neighbors = others.map(o => ({
        start: o.center, end: o.swim.response ? point(o, o.swim.target) : o.center,
        radius: f.radius + o.radius,
      }));
      let best = Infinity;
      for (const reach of [1, .65]) {
        for (const y of [aim.y, clamp(2*s.y-aim.y, b.minY, b.maxY), s.y]) {
          const x = s.x + (aim.x-s.x)*reach;
          let cost = .18*(1-reach) + .00018*Math.abs(y-aim.y);
          for (const t of [.5, 1]) {
            const p = point(f, {x:s.x+(x-s.x)*t, y:s.y+(y-s.y)*t});
            for (const { start, end, radius } of neighbors) {
              const dx = p.x - (start.x + t*(end.x-start.x));
              const dy = p.y - (start.y + t*(end.y-start.y));
              cost += t * Math.max(0, 1 - Math.hypot(dx, dy*aspect)/radius) ** 2;
            }
          }
          if (cost < best) { best = cost; s.target = {x,y}; }
          if (!best) return;
        }
      }
    }

    // 从投影后的位置选住客。水面扰动向下传到玻璃上沿附近。
    function respond(p, kind, limit) {
      if (!ready || !visible || destroyed || reduced.matches || document.hidden || modalOpen()) return 0;
      const near = kind === 'near', entry = kind === 'entry', surface = entry || kind === 'surface';
      const candidates = [];
      for (const f of fish) {
        if (!f.center || !f.body || f.gone || f.transfer || !f.waterField) continue;
        const s = f.swim;
        const dy = (f.center.y - p.y) * aspect;
        const dist = Math.hypot(f.center.x - p.x, dy);
        const radius = f.radius + .025;
        if (near && f.creature && dist < radius) return 0;
        if ((near && f.creature) || (kind === 'brush' && !f.creature)) continue;
        if (near && s.mode === "turn" && (p.x - f.center.x) * s.dir < 0) continue;
        if ((s.brush || s.response || (!entry && s.time < f.until)) && !(s.response?.near && !near)) continue;
        const range = surface ? (entry ? .24 : .16) : near ? .175 : f.creature ? radius : radius + .03;
        if (dist < range) candidates.push({ f, dist });
      }
      const closest = candidates.sort((a, b) => a.dist - b.dist).slice(0, limit);
      for (const { f } of closest) {
        const s = f.swim;
        if (f.creature) CreatureMotion.respond(s, f.center.x > p.x ? 1 : -1);
        else {
          const top = habitat.fieldPoint(f.waterField, p.x, 0).y;
          const bot = habitat.fieldPoint(f.waterField, p.x, 1).y;
          const depth = clamp((p.y - top) / Math.max(.03, bot - top));
          react(s, f.bounds, f.gait, kind, p.x * VW, 100 + depth * 850);
          if (!near) clearRoute(f);
        }
        f.until = s.time + (near ? 4 : 2.5);
        f.element.dataset.reaction = kind;
      }
      return closest.length;
    }

    function draw(now) {
      if (destroyed) return;
      raf = requestAnimationFrame(draw);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      if (!ready || !visible || document.hidden) return;
      const ratio=GardenHabitat.rasterScale(art.clientWidth,art.clientHeight,devicePixelRatio||1,document.documentElement.classList.contains('light-note-mobile-rendering'));
      const width = Math.min(2048, Math.round(art.clientWidth * ratio));
      const height = Math.round(art.clientHeight ? art.clientHeight * (width / art.clientWidth) : (width * 850) / VW);
      const still = reduced.matches, dialog = modalOpen();
      const crossing = !still && fish.some(f => f.body && !f.gone && f.transfer && (f.transfer.direction === "out" || f.transfer.t >= 0 || !dialog));
      canvas.classList.toggle("crossing-water", crossing);
      // 网格坐标、透视和鱼身大小都以原舱体为准，额外的画布只供水面以上的行程使用。
      const drawHeight = crossing && art.clientHeight ? Math.round(height * canvas.clientHeight / art.clientHeight) : height;
      const resized = canvas.width !== width || canvas.height !== drawHeight;
      if (resized) {
        canvas.width = width;
        canvas.height = drawHeight;
      }
      layoutFish(width, height);
      if (still && frame && !resized && !fish.some(f => f.body && f.transfer && (f.transfer.direction === "out" || f.transfer.t >= 0 || !dialog))) return;
      for (const f of fish) {
        const transfer = f.transfer;
        if (!transfer || !f.body || f.gone) continue;
        if (still && transfer.direction === "out") discard(f);
        else if (transfer.t >= 0 || !dialog) {
          if (still) {
            f.swim.x = f.cx; f.swim.y = f.cy; f.swim.pitch = 0;
            f.transfer = null;
          } else if (transfer.t < 0) {
            transfer.t = 0;
          }
        }
      }
      const live = fish.filter(f => f.body && !f.gone && !(f.transfer?.direction === "in" && f.transfer.t < 0));
      if (!still)
        for (const f of live) {
          const reacting = f.swim.brush || f.swim.response;
          f.swim.time += dt;
          if (f.transfer?.direction === "in") dropIn(f, dt);
          else if (f.transfer) {
            if (f.transfer.t >= 0) swimOut(f, dt);
          }
          else if (f.creature) CreatureMotion.step(f.swim, dt, f.swim.time);
          else step(f.swim, dt, f.bounds, f.gait);
          if (reacting && !f.swim.brush && !f.swim.response) delete f.element.dataset.reaction;
          if (!f.transfer && !f.gone) { f.swim.x=clamp(f.swim.x,f.bounds.minX,f.bounds.maxX); f.swim.y=clamp(f.swim.y,f.bounds.minY,f.bounds.maxY); }
        }
      for (let i = fish.length - 1; i >= 0; i--) if (fish[i].gone) fish.splice(i, 1);
      // 远的先画，近的后画；每条鱼单独做深度测试
      for (const f of live) {
        const anchored = f.creature && CreatureMotion.PROFILES[f.kind].anchored;
        f.pose = still || anchored ? { z: 0 } : pose(f.swim);
      }
      if(!still)separateSwimmers(live.filter(f=>f.waterField&&!f.transfer).map(f=>({
        id:f.key,state:f.swim,point:habitat.fieldPoint(f.waterField,f.swim.x/VW,clamp((f.swim.y-100)/850+(f.swim.avoidDepth||0))),
        rx:42*(f.displayScale||f.scale)/VW,ry:(+f.element.dataset.halfHeight/f.scale||30)*(f.displayScale||f.scale)*width/(VW*height),
        free:!(f.creature&&(CreatureMotion.PROFILES[f.kind].anchored||CreatureMotion.PROFILES[f.kind].habitat==='bottom'))&&f.gait.lane!=='bottom',
      })),dt);
      // 弹框后的模糊背景约 15 帧绘制一次，巡游与避让仍逐帧推进。进出水、重排、首帧不降频。
      if (dialog && !still && frame && !crossing && !resized && fish.length && now-lastPaint < 65) return;
      lastPaint = now;
      gl.viewport(0, 0, width, drawHeight);
      gl.uniform1f(tankFractionLoc, height / (drawHeight || 1));
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!fish.length) {
        // 最后一条离舱后只清屏一次，新增住客由 sync 恢复。
        cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
        return;
      }
      gl.enable(gl.SCISSOR_TEST);
      if(courtyard || crossing) gl.scissor(0,0,width,drawHeight);
      else gl.scissor(Math.floor((80 / VW) * width), Math.floor(((950 - waterBottom) / 850) * height), Math.ceil(((glassRight - 80) / VW) * width), Math.ceil(((waterBottom - waterTop) / 850) * height));
      const order = live.filter((f) => !f.gone).sort((a, b) => a.pose.z - b.pose.z);
      for (const f of order) {
        const s = f.swim,
          g = f.gait,
          body = f.body;
        const mesh=f.mesh,data=mesh.data,count=mesh.points.length;
        const k = f.displayScale || f.scale;
        const depth=(s.y-100)/850+(s.avoidDepth||0)-(f.transfer ? 0 : s.lift || 0);
        const position=f.waterField ? habitat.fieldPoint(f.waterField,s.x/VW,f.transfer?depth:clamp(depth)) : {x:s.x/VW,y:(s.y-100)/850};
        const spine = !still && g.arc && (!f.creature || s.mode === "turn") ? serpentineFrames(s, f.rigGait, f.spine) : null;
        if (spine) f.spine = spine;
        // 入弯时略向深水下潜，保留前后方向的投影，出弯回到原来的巡游角度。
        const rotation = orientation(s, g), placed = [];
        const bank = (g.arc || g.dorsal) && !still ? rotation.sy : 0;
        const elevation = f.creature ? bank * .82 : .32 + bank * (g.serpentine ? .48 : g.dorsal ? .45 : .31);
        const ca = Math.cos(elevation), sa = Math.sin(elevation);
        // 鲸鲨侧画的嘴角止于轮廓内，正对镜头时取口腔中部纹理衔接两侧。
        const mouth = f.kind === "whale" && spine
          ? smooth((Math.abs(rotation.sy * spine[NX].t[0] - rotation.cy * spine[NX].t[2]) - .6) / .4) : 0;
        for(let n=0;n<count;n++) {
              const point=mesh.points[n],u=point.u,v=point.v,i=Math.round(u*NX),o=n*6;
              const qu=(u-body.bind.minU)/(body.bind.maxU-body.bind.minU),qv=(v-body.bind.minV)/(body.bind.maxV-body.bind.minV);
              const extra = still || g.serpentine ? null : f.creature
                ? point.active && CreatureMotion.deform(f.kind, u, v, s.time + s.t0, s.amp, body.bind, s.pulse)
                : special(f.kind, qu, qv, s.phase, s.amp, g);
              let x = (u - 0.5) * 100,
                y = (v - 0.5) * 60,
                z = point.thick * point.side;
              if (extra) {
                x += extra[0] * 100;
                y += extra[1] * 60;
                z += (extra[2] || 0) * 100;
              } else if (!still && point.wing) {
                const span = Math.abs(point.wing);
                y += span * (-7 + 1.8 * Math.sin(s.phase - span * 1.4));
                z += point.wing * 17;
              } else if (!still && point.fin) {
                // 鳍尖前后轻摆，起伏来自侧摆的透视，背腹之间的高度保持不变。
                const a = s.phase * 1.2 - u * 7,
                  amp = g.fin * 1.8 * (s.vary || 1) * (0.6 + 0.4 * s.amp) * point.fin;
                x += amp * 50 * Math.sin(a + 0.8);
                z += amp * 50 * Math.sin(a + 1.6);
              }
              if (spine) {
                // 两侧胸鳍跟随鳍根一起滑翔，鳍尖不随尾柄卷回。
                const joint = point.wing ? Math.round(i + (.4 * NX - i) * Math.abs(point.wing)) : i;
                const b = spine[joint];
                const local=x-(joint/NX-.5)*100;
                const bx = b.p[0] + b.t[0]*local + b.up[0]*y + b.front[0]*z;
                const by = b.p[1] + b.t[1]*local + b.up[1]*y + b.front[1]*z;
                z = b.p[2] + b.t[2]*local + b.up[2]*y + b.front[2]*z;
                x = bx;
                y = by;
              }
              if (still) {
                placed[0] = x * (rotation.cy >= 0 ? 1 : -1); placed[1] = y; placed[2] = 0;
              } else {
                place(s, f.rigGait, x, y, z, u, !!spine, rotation, placed);
                if (elevation) cameraPoint(placed, ca, sa, placed);
              }
              const [px,py,pz] = placed;
              data[o] = position.x + px * k / VW;
              data[o + 1] = courtyard ? position.y + py * k * width / (VW * height) : (s.y + py * k - 100) / 850;
              data[o + 2] = clamp(-pz / 300, -0.99, 0.99);
              data[o + 3] = mouth && qu > .84 && point.a >= 100
                ? u - mouth * (u - body.bind.minU - .84 * (body.bind.maxU - body.bind.minU)) * .69
                : u;
              data[o + 4] = v;
              data[o + 5] = .93 + .07 * Math.abs(rotation.cy);
            }
        if (f.waterPolygon && !f.transfer) {
          let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
          for(let n=0;n<count;n++) { if(!mesh.points[n].active) continue; const o=n*6;l=Math.min(l,data[o]);r=Math.max(r,data[o]);t=Math.min(t,data[o+1]);b=Math.max(b,data[o+1]); }
          const center={x:(l+r)/2,y:(t+b)/2};
          const safe=habitat.fitBody(center,f.waterPolygon,(r-l)/2,(b-t)/2);
          f.center = safe;
          f.radius = Math.max(r-l, (b-t)*height/width) / 2;
          const dx=safe.x-center.x,dy=safe.y-center.y;
          for(let n=0;n<count;n++) {data[n*6]+=dx;data[n*6+1]+=dy;}
          // 尾流从经过投影和边界修正的尾鳍出发，转身时不画。
          if (s.response?.kind === 'dash' && !still && s.mode !== 'turn' && s.speed > 116
            && !g.frontal && !g.upright && !g.dorsal && s.time >= s.response.jet) {
            s.response.jet = s.time + .05;
            if (!f.tailEdge) {
              const stop = body.bind.minU + .07 * (body.bind.maxU - body.bind.minU);
              f.tailEdge = [];
              mesh.points.forEach((pt, i) => { if (pt.active && pt.a >= 100 && pt.u < stop) f.tailEdge.push(i * 6); });
            }
            let x = 0, y = 0;
            for (const o of f.tailEdge) { x += data[o]; y += data[o+1]; }
            const n = f.tailEdge.length;
            if (n) GardenLife.jet(x/n, y/n, s.vx, s.vy);
          }
          // 路线坐标存的是水柱深度；网格形变的最后一层保护不能反写导航，
          // 否则转身时轮廓变化会不断把鱼推向右侧或向上挤。
          if(!f.waterField){s.x+=dx*VW;s.y+=dy*850;}
          if(frame%10===0) f.element.dataset.bodyBox=JSON.stringify([l+dx,t+dy,r+dx,b+dy]);
        }
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(shadeLoc, 1);
        gl.bindTexture(gl.TEXTURE_2D, f.texture);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.elements);
        gl.drawElements(gl.TRIANGLES,still?mesh.frontCount:mesh.indices.length,gl.UNSIGNED_SHORT,0);
        if (frame % 10 === 0) {
          f.element.dataset.swimState = s.mode === "turn" ? "turning" : s.mode === "hover" ? "hovering" : "forward";
          f.element.dataset.at = `${Math.round(s.x)},${Math.round(s.y)}`;
          f.element.dataset.yaw = s.yaw.toFixed(2);
          f.element.dataset.motionPhase = s.phase.toFixed(3);
          f.element.dataset.motionTime = s.time.toFixed(3);
          if (spine) f.element.dataset.bodyBend = Math.hypot(...spine[0].p.map((p, axis) => p - spine[NX].p[axis])).toFixed(2);
        }
      }
      frame++;
      canvas.dataset.frame = String(frame);
    }
    // 水柱深度 0 是玻璃里的巡游上界。将画中水面与空中端点反算到同一条水柱。
    function transferLevels(f, x) {
      const field = f.waterField;
      if (!field) return { air: waterTop - 80 * f.scale, contact: waterTop, surface: (waterTop - 100) / 850 };
      const column = clamp(x / VW, field.minX, field.maxX);
      const swim = habitat.bodyInterval(field.rotated, column, field.ry, field.rx);
      const surface = surfaceColumns && habitat.bodyInterval(surfaceColumns, column, 0, 0);
      const back = surface?.left ?? swim.left;
      const contact = surface ? (back + surface.right) / 2 : back;
      const depthAt = y => 100 + 850 * ((y - swim.left) / (swim.right - swim.left) - (f.swim.avoidDepth || 0));
      return { air: depthAt(back - field.ry - .08), contact: depthAt(contact), surface: contact };
    }
    // 从水面上方落下，碰到水面时只溅一次水花。
    function dropIn(f, dt) {
      const s = f.swim,
        e = f.transfer;
      e.t += dt;
      const p = Math.min(1, e.t / 1.25), ease = smooth(p);
      const levels = transferLevels(f, f.cx), goal = clamp(f.cy, f.bounds.minY, f.bounds.maxY);
      s.x = f.cx;
      s.y = levels.air + (goal - levels.air) * ease;
      if (!e.splashed && s.y >= levels.contact) {
        e.splashed = true;
        splash(art, s.x, levels.surface);
        if (f.waterField) respond(habitat.fieldPoint(f.waterField, s.x/VW, .23), 'entry', 3);
      }
      s.pitch = 0.75 * (1 - ease);
      s.amp = 1.3;
      s.phase += dt * 9 * (1 - 0.6 * p);
      if (p >= 1) {
        f.transfer = null;
        s.pitch = 0;
        s.mode = null;
      }
    }
    // 收回：抬头加速游出水面
    function swimOut(f, dt) {
      const s = f.swim;
      const e = f.transfer;
      e.t += dt;
      const p = Math.min(1, e.t / 1.25);
      s.pitch = Math.max(-0.7, s.pitch - dt * 2);
      const top = Math.min(e.fromY, transferLevels(f, s.x).air);
      s.y = e.fromY + (top - e.fromY) * smooth(p);
      s.phase += dt * 10;
      if (p >= 1) discard(f);
    }
    function discard(f) {
      f.gone = true;
      if (f.texture) { gl.deleteTexture(f.texture); f.texture = null; }
      if (f.mesh?.elements) { gl.deleteBuffer(f.mesh.elements); f.mesh.elements = null; }
    }
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (destroyed) return;
      current?.destroy();
      current = null;
    });
    syncVisibility();
    current = {
      art, respond,
      // 同一鱼缸里增减住客：已有的鱼继续游，新来的投放，被收回的游走
      sync() {
        frame = 0;
        const els = Array.from(art.querySelectorAll(".tank-resident")).filter((el) => FISH_SPRITES[el.dataset.species] || CreatureMotion.PROFILES[el.dataset.species]);
        const keys = new Set(els.map(residentKey));
        for (const f of fish)
          if (!keys.has(f.key) && !f.gone && f.transfer?.direction !== "out") {
            if (reduced.matches || !f.body || (f.transfer && f.transfer.t < 0)) discard(f);
            else f.transfer = exitFrom(f.swim.y);
          }
        els.forEach((el, i) => {
          const f = fish.find((x) => x.key === residentKey(el) && !x.gone);
          if (f) {
            f.element = el;
            if (f.transfer?.direction === "out") f.transfer = f.transfer.t < 0 ? null : entry();
            if (f.transfer && !f.body) el.dataset.motionPending = "true";
            if (f.body) {
              el.dataset.motionReady = "true";
              el.dataset.bodyMotion = f.creature ? CreatureMotion.PROFILES[f.kind].body : f.gait.serpentine ? "spine-wave" : "fins";
              el.dataset.bodyDepth = Math.max(...f.body.thick).toFixed(2);
            }
          }
          else {
            load(addFish(el, i, null, entry()));
          }
        });
        syncVisibility();
        if (!ready && fish.length) {
          ready = true;
          art.after(canvas);
          art.classList.add("fish-motion-ready");
        }
      },
      destroy() {
        memory = new Map();
        fish.forEach((f) => {
          if (!f.gone) memory.set(f.key, { swim: f.swim, bounds: f.bounds, transfer: f.transfer, element: f.element.cloneNode(false) });
        });
        destroyed = true;
        document.removeEventListener("visibilitychange", syncVisibility);
        cancelAnimationFrame(raf);
        observer.disconnect();
        art.classList.remove("fish-motion-ready");
        art.querySelectorAll("[data-motion-ready]").forEach((el) => delete el.dataset.motionReady);
        art.querySelectorAll("[data-motion-pending]").forEach((el) => delete el.dataset.motionPending);
        canvas.remove();
        fish.forEach((f) => {
          if (f.texture) gl.deleteTexture(f.texture);
          if(f.mesh?.elements)gl.deleteBuffer(f.mesh.elements);
        });
        gl.deleteBuffer(vertices);
        gl.deleteProgram(program);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      },
    };
  }
  return { mount, forget, react, respond: (...args) => current?.respond(...args) || 0, portrait, splash, tankDisplayScale, remapSwimmer, startingPositions, separateSwimmers, gait, step, pose, makeSwimmer, inflate, sealMesh, contentBounds, bodyShape, finWeight, tailAngle, place, cameraPoint, special, serpentineFrames, SPECIES, FLIP_SECONDS, NX, NY };
})();
if (typeof module !== "undefined") module.exports = FishMotion;
