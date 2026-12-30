/* 水族动作：同一份解剖形变驱动养鱼舱的局部动作网格。
   位移单位为 100 × 60 贴图的比例；身体核心、硬壳和固着根部保持稳定。
   路线与身体动作分开：停下来也会呼吸、舒腕，转身由共享 WebGL 渲染器处理。 */
const CreatureMotion = (() => {
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const TAU = Math.PI * 2;
  // cycle 秒/周期；pace 为贴图单位/秒。不同物种保留自己的节奏、厚度和停驻习性。
  const PROFILES = {
    moonjelly:  { body: 'jelly', cycle: 2.8, rim: .36, thick: .65, pace: 2, habitat: 'drift', lean: .10 },
    purplejelly:{ body: 'jelly', cycle: 3.4, rim: .27, thick: .6, pace: 1.7, habitat: 'drift', lean: .08 },
    immortal:  { body: 'jelly', cycle: 1.8, rim: .52, thick: .7, pace: 2.2, habitat: 'drift', lean: .09 },
    peachjelly:{ body: 'jelly', cycle: 2.2, rim: .42, thick: .62, pace: 2.5, habitat: 'drift', lean: .11 },
    combjelly: { body: 'comb', cycle: 2.6, thick: .75, pace: 2.6, habitat: 'drift', lean: .13 },
    seaangel:  { body: 'wings', cycle: 1.5, thick: .52, pace: 4, habitat: 'drift', lean: .24 },
    octopus:   { body: 'octopus', cycle: 4.2, thick: .8, pace: 7, habitat: 'bottom', rest: 2.8, lean: .08 },
    blueringed:{ body: 'octopus', cycle: 3.5, thick: .75, pace: 5.5, habitat: 'bottom', rest: 3.8, lean: .09 },
    starfish:  { body: 'star', cycle: 7.5, thick: .28, pace: .65, habitat: 'bottom', radial: true, rest: 5 },
    nautilus:  { body: 'nautilus', cycle: 3.8, thick: .85, pace: 7, habitat: 'glide', lean: .12 },
    hermit:    { body: 'hermit', cycle: 1.8, thick: .7, pace: 5.5, habitat: 'bottom', rest: 3.5, lean: .06 },
    shrimp:    { body: 'shrimp', cycle: 1.1, thick: .55, pace: 8, habitat: 'bottom', rest: 2, arc: .82 },
    urchin:    { body: 'urchin', cycle: 5.5, thick: .85, pace: .7, habitat: 'bottom', radial: true, rest: 4 },
    seaslug:   { body: 'slug', cycle: 4.6, thick: .55, pace: 1.6, habitat: 'bottom', rest: 2, arc: .9 },
    crab:      { body: 'crab', cycle: 1.4, thick: .6, pace: 7, habitat: 'bottom', radial: true, rest: 3 },
    mantis:    { body: 'mantis', cycle: 1.6, thick: .6, pace: 7, habitat: 'bottom', rest: 2.6, lean: .07 },
    sanddollar:{ body: 'sanddollar', cycle: 7, thick: .16, pace: .4, habitat: 'bottom', radial: true, rest: 4 },
    scallop:   { body: 'bivalve', cycle: 4, thick: .6, pace: 0, habitat: 'bottom', anchored: true },
    featherstar:{body: 'feather', cycle: 4.8, thick: .24, pace: 2.6, habitat: 'drift', radial: true },
    seapen:    { body: 'fronds', cycle: 6.5, thick: .35, pace: 0, habitat: 'bottom', anchored: true },
    anemone:   { body: 'anemone', cycle: 5.2, thick: .65, pace: 0, habitat: 'bottom', anchored: true },
    clam:      { body: 'bivalve', cycle: 6.8, thick: .85, pace: 0, habitat: 'bottom', anchored: true },
    applesnail:{ body: 'snail', cycle: 5.8, thick: .85, pace: 1.2, habitat: 'bottom', rest: 2, arc: .08 },
    crayfish:  { body: 'crayfish', cycle: 1.7, thick: .65, pace: 6, habitat: 'bottom', rest: 3, arc: .45 },
    axolotl:   { body: 'axolotl', cycle: 3, thick: .6, pace: 5, habitat: 'bottom', rest: 4, arc: 1.02 },
    horseshoe:{ body: 'horseshoe', cycle: 3.7, thick: .35, pace: 2.4, habitat: 'bottom', rest: 3.5, dorsal: true },
    seaturtle:{ body: 'turtle', cycle: 3.4, thick: .65, pace: 12, habitat: 'glide', arc: .12 },
    krill:    { body: 'shrimp', cycle: .9, thick: .45, pace: 5, habitat: 'drift', arc: .86 },
    glasssquid:{body: 'squid', cycle: 2.6, thick: .62, pace: 7, habitat: 'drift', lean: .19 },
    seapig:   { body: 'seapig', cycle: 3.3, thick: .8, pace: 2, habitat: 'bottom', rest: 3, lean: .05 },
    vampire:  { body: 'web', cycle: 3.8, thick: .65, pace: 4, habitat: 'drift', lean: .14 },
    sealily:  { body: 'fronds', cycle: 7.2, thick: .3, pace: 0, habitat: 'bottom', anchored: true },
    dumbo:    { body: 'dumbo', cycle: 2.4, thick: .8, pace: 5, habitat: 'drift', lean: .17 },
    cuttlefish:{ body:'cuttle',cycle:2.5,thick:.7,pace:8,habitat:'glide', arc: .76 },
    lobster: { body:'crayfish',cycle:2,thick:.62,pace:4.5,habitat:'bottom',rest:3.4, arc: .46 },
    cucumber:{ body:'cucumber',cycle:5.5,thick:.8,pace:1.1,habitat:'bottom',rest:2.5, arc: .88 },
    basketstar:{body:'basket',cycle:6.2,thick:.3,pace:.7,habitat:'bottom',radial:true,rest:4.2 },
    crownjelly:{body:'jelly',cycle:3.1,rim:.52,thick:.8,pace:2.8,habitat:'drift', lean: .08 },
    siphonophore:{body:'colony',cycle:3.8,thick:.5,pace:2,habitat:'drift',lean:.12 },
  };
  function gait(kind) {
    const p = PROFILES[kind];
    return { tail: 0, fin: 0, hinge: 0, beat: 1 / p.cycle, thick: p.thick, wholeBody: true,
      arc: p.arc, dorsal: p.dorsal, head: .68, roll: p.arc ? .28 : 0,
      cruise: p.pace / 86, turn: 2.8, hover: .35 };
  }
  function deform(kind, u, v, time, activity = 1, bind = null, pulse = 0) {
    const p = PROFILES[kind];
    if (!p) return [0, 0, 0];
    // 局部动作以原画内的可见轮廓为准，排除透明留白，位移再换回贴图坐标。
    const w = bind ? bind.maxU - bind.minU : 1;
    const h = bind ? bind.maxV - bind.minV : 1;
    if (bind) {
      u = (u - bind.minU) / w;
      v = (v - bind.minV) / h;
    }
    const a = time * TAU / p.cycle, x = u - .5, y = v - .5;
    const breath = Math.sin(a), edge = smooth((Math.abs(x) - .12) / .3);
    const feet = smooth((v - .48) / .4), top = smooth((.85 - v) / .6);
    const effort = .65 + .35 * clamp(activity, 0, 1.5);
    let dx = 0, dy = 0, dz = 0;
    switch (p.body) {
      case 'cuttle': {
        const skirt=(1-smooth((u-.62)/.1))*smooth((Math.abs(y)-.12)/.25);
        const arm=smooth((u-.62)/.3);
        dy=.038*skirt*Math.sin(a-u*14)+.04*arm*Math.sin(a-v*7);
        dz=.035*skirt*Math.cos(a-u*14);dx=.02*arm*Math.cos(a+v*9);break;
      }
      case 'cucumber': {
        const plume = smooth((u - .74) / .24) * top;
        dx = .02 * feet * Math.sin(a - u * 12) + .032 * plume * Math.sin(a - v * 6);
        dy = .032 * feet * Math.sin(a * 2 - u * 16) + .054 * plume * Math.cos(a - v * 6);
        dz = .009 * (1 - edge) * Math.sin(a - u * 4);
        break;
      }
      case 'basket': {
        const radius=Math.hypot(x,y),angle=Math.atan2(y,x),tip=smooth((radius-.13)/.3);
        const curl=.055*tip*Math.sin(a-radius*6+angle*5);
        dx=Math.cos(angle+Math.PI/2)*curl;dy=Math.sin(angle+Math.PI/2)*curl;
        dz=.03*tip*Math.cos(a+angle*5);break;
      }
      case 'colony': {
        // 群体沿斜向的浮囊逐节推进，垂下的触须滞后于各自的伞体。
        const trail = smooth((v - .43 * u - .17) / .41);
        const wave = a - u * 9 - trail * 1.8;
        dy = .044 * Math.sin(wave);
        dx = (.012 + .048 * trail) * Math.cos(wave);
        dz = .022 * Math.cos(wave + .6);
        break;
      }
      case 'jelly': {
        const bell = 1 - smooth((v - p.rim + .04) / .1);
        const stroke = Math.max(1.5 * pulse, Math.pow(Math.max(0, Math.sin(a)), 2));
        const trail = smooth((v - p.rim) / (1 - p.rim));
        dx = -x * .18 * stroke * bell + .065 * trail * Math.sin(a - v * 5 + x * 2);
        dy = -.065 * stroke * bell + .05 * trail * Math.sin(a - v * 4);
        dz = .035 * stroke * bell * (1 - edge);
        break;
      }
      case 'octopus': {
        // 头囊固定在上方，八腕从根部依次传递弯曲；末端抬起、卷回，左右不同相。
        const arm = smooth((v - .34) / .52), wave = a - v * 5 + u * 13;
        dx = .052 * arm * Math.sin(wave) * effort;
        dy = .065 * arm * Math.cos(wave + x * 5) * effort;
        dz = .038 * arm * Math.sin(wave + 1.1);
        // 头囊保持原画，不随呼吸整块缩放。
        break;
      }
      case 'comb':
        // 栉板的边缘轻动，透明躯干保持原有比例。
        dx = .035 * edge * Math.sin(a - v * 6); dy = .026 * edge * Math.sin(a - v * 7);
        dz = 0; break;
      case 'wings':
        dy = .1 * edge * Math.sin(a); dz = .07 * edge * Math.cos(a); dx = -x * .12 * edge * (1 - Math.cos(a)); break;
      case 'nautilus': {
        const tentacle = smooth((u - .73) / .25);
        dy = .072 * tentacle * Math.sin(a - u * 8 + v * 5);
        dx = .033 * tentacle * Math.cos(a - u * 7); break;
      }
      case 'sanddollar': {
        // 沙钱是硬壳。按贴图的实际宽高在沙面上微旋，中心花纹与边缘一起转。
        const angle = .105 * breath + .15 * pulse, c = Math.cos(angle), s = Math.sin(angle);
        const aspect = w / (.6 * h);
        dx = x * (c - 1) - y * s / aspect;
        dy = y * (c - 1) + x * s * aspect;
        break;
      }
      case 'star': case 'urchin': {
        // 海星逐腕上抬，海胆只有棘尖随水流切向摆动。
        const star = p.body === 'star', r = Math.hypot(x, y);
        const reach = star ? smooth((r - .18) / .29) : smooth((r - .27) / .2);
        const phase = a - r * 5 + Math.atan2(y, x) * (star ? 2 : 4);
        const sway = reach * (star ? .085 : .073) * Math.sin(phase);
        dx = -y * sway;
        dy = x * sway - (star ? .078 * reach * Math.max(0, Math.cos(phase)) : 0);
        dz = .03 * reach * Math.cos(phase);
        break;
      }
      case 'feather': {
        const r = Math.hypot(x, y), angle = Math.atan2(y, x);
        const tip = smooth((r - .12) / .35);
        const amp = .069, wave = Math.sin(a - r * 7 + angle * 8);
        dx = Math.cos(angle) * amp * tip * wave;
        dy = Math.sin(angle) * amp * tip * wave;
        dz = amp * .7 * tip * Math.cos(a + angle * 5);
        break;
      }
      case 'fronds': case 'anemone': {
        // 根部 v >= .85 严格不动，摆幅向触手尖递增。
        const stem = smooth((.85 - v) / .7);
        const crown = p.body === 'anemone';
        dx = stem * ((crown ? .042 : .105) * Math.sin(a - v * 3) + .024 * Math.sin(a * 2 + u * 14));
        dy = stem * ((crown ? .06 : .03) * Math.sin(a + u * 12 - v * 3) + .09 * pulse);
        dx -= .08 * stem * pulse;
        dz = .025 * stem * Math.sin(a - v * 4 + u * 8); break;
      }
      case 'bivalve': {
        // 扇贝开合时略作停顿，砗磲的外套膜沿波浪边缘依次舒展。
        const scallop = kind === 'scallop';
        const open = scallop ? smooth(.5 + .6 * breath) : .5 + .5 * Math.sin(a - u * 4);
        const valve = smooth((.67 - v) / .44) * (1 - pulse);
        dy = -(scallop ? .12 : .075) * open * valve;
        dz = .09 * open * valve; break;
      }
      case 'snail': case 'hermit': {
        const snail = p.body === 'snail';
        const foot = smooth((v - (snail ? .73 : .56)) / .25);
        const feeler = smooth((u - .66) / .29);
        const probe = a - u * 4 + v * 5;
        dx = (snail ? .025 : .043) * foot * Math.sin(a * 2 - u * 15) + .045 * feeler * Math.cos(probe);
        dy = (snail ? .02 : .048) * foot * Math.sin(a * 2 - u * 12) + .065 * feeler * Math.sin(probe);
        dz = .026 * feeler * Math.cos(probe); break;
      }
      case 'slug':
        dx = .014 * feet * Math.sin(a - u * 13);
        dy = .025 * feet * Math.sin(a - u * 14) + .018 * top * Math.sin(a - u * 7);
        dz = .015 * top * Math.sin(a + u * 9); break;
      case 'crab': case 'crayfish': case 'shrimp': case 'mantis': {
        const leg = Math.max(feet, edge * .7), wave = a * 2 + u * 19 + v * 4;
        dx = .033 * leg * Math.cos(wave) * effort;
        dy = .036 * leg * Math.sin(wave) * effort;
        dz = .02 * leg * Math.sin(wave + .8);
        // 螯/触角慢一拍，甲壳核心没有整块橡皮式摆动。
        dx += .013 * edge * top * Math.sin(a - v * 8);
        dy += .028 * edge * top * Math.sin(a + u * 10);
        if (p.body === 'shrimp') {
          const flick = smooth((.35 - u) / .3) * Math.max(1.8 * pulse, Math.sin(a));
          dy -= .065 * flick; dz += .04 * flick;
        } else if (p.body === 'crayfish' || p.body === 'mantis') {
          dx += .023 * edge * Math.sign(x) * Math.sin(a + v * 3);
        }
        break;
      }
      case 'axolotl': {
        const tail = smooth((.42 - u) / .38), gill = Math.exp(-(((u - .72) / .14) ** 2)) * top;
        dz = .045 * tail * Math.sin(a - u * 6);
        dy = .036 * feet * Math.sin(a * 2 + u * 14) + .048 * gill * Math.sin(a * 1.6 + v * 10);
        dx = .042 * gill * Math.cos(a * 1.6 + v * 10); break;
      }
      case 'horseshoe':
        dy = .068 * smooth((u - .65) / .35) * breath + .019 * feet * Math.sin(a * 2 + u * 16);
        dz = .03 * smooth((u - .65) / .35) * Math.cos(a); break;
      case 'turtle': {
        const flipper = smooth((v - .55) / .34) * smooth((.9 - u) / .16);
        const stroke = a - u * 2 - flipper * .6;
        dy = .105 * flipper * Math.sin(stroke);
        dx = .056 * flipper * Math.cos(stroke);
        dz = .065 * flipper * Math.cos(stroke); break;
      }
      case 'squid': {
        const tentacle = smooth((u - .6) / .3);
        dx = .035 * tentacle * Math.sin(a - v * 7 + u * 5);
        dy = .05 * tentacle * Math.cos(a - v * 6);
        dz = .025 * edge * Math.sin(a + v * 9); break;
      }
      case 'web': case 'dumbo': {
        const skirt = p.body === 'dumbo' ? smooth((v - .43) / .52) : smooth((v - .35) / .55);
        dx = x * .13 * skirt * Math.sin(a - v * 3);
        dy = .045 * skirt * Math.cos(a - v * 4 + u * 6);
        dz = .045 * skirt * Math.sin(a + u * 7);
        if (p.body === 'dumbo') {
          const ear = smooth((Math.abs(x) - .07) / .22) * (1 - smooth((v - .12) / .19));
          dy += .10 * ear * Math.sin(a * 2);
          dz += .06 * ear * Math.cos(a * 2);
        }
        break;
      }
      case 'seapig':
        dy = .05 * feet * Math.sin(a * 2 + u * 18);
        dx = .038 * feet * Math.cos(a * 2 + u * 18) + .055 * smooth((.37 - v) / .35) * Math.sin(a - u * 7);
        dz = 0; break;
    }
    return [dx * w, dy * h, dz * w];
  }
  function create(f, i, rng = Math.random) {
    const p = PROFILES[f.kind];
    const dir = rng() < .5 ? -1 : 1;
    return { kind: f.kind, habitat: p.habitat, scale: f.scale, x: f.cx, y: f.cy, homeY: f.cy,
      vx: 0, vy: 0, dir, yaw: p.anchored || p.radial || p.lean ? 0 : dir > 0 ? 0 : Math.PI, pitch: 0, goal: f.cx, rest: rng() * 3, t0: rng() * 30,
      bounds: f.bounds, time: 0, phase: 0, drift: i, amp: 1, vary: 1, BL: 86 * f.scale, zdir: 1, mode: 'hover' };
  }
  // 只改变原有肢体动作的节奏。位移按栖息方式处理，固着生物和硬壳不随水流平移。
  function respond(s, side) {
    s.brush = { elapsed: 0, side };
  }
  function step(s, dt, time, rng = Math.random) {
    const p = PROFILES[s.kind], b = s.bounds;
    const brush = s.brush;
    if (brush) {
      brush.elapsed += dt;
      const age = brush.elapsed;
      const jump = p.body === 'shrimp';
      s.pulse = jump ? smooth(age / .08) * (1 - smooth((age - .08) / .22))
        : smooth(age / .22) * (1 - smooth((age - .26) / .65));
      // 累加相位，结束时不跳回原来的姿势。
      s.t0 += dt * (1 - smooth(age / 1.1)) * Math.min(3, p.cycle * .7);
      if (age >= 1.1) s.brush = null;
    }
    const t = time + s.t0, a = t * TAU / p.cycle;
    s.homeY ??= s.y; s.drift ??= 0; s.yaw ??= s.dir < 0 ? Math.PI : 0;
    let wantX = 0, wantY = 0;
    if (p.anchored) { s.vx = 0; s.vy = 0; }
    else if (p.habitat === 'bottom') {
      s.rest -= dt;
      if (s.rest <= 0 && Math.abs(s.goal - s.x) < 3 * s.scale) {
        s.goal = clamp(s.x + (rng() < .5 ? -1 : 1) * (20 + rng() * 55) * s.scale, b.minX, b.maxX);
        s.rest = p.rest + rng() * 2;
      }
      if (s.rest <= 0) wantX = clamp((s.goal - s.x) * .7, -p.pace * s.scale, p.pace * s.scale);
    } else {
      if (s.x >= b.maxX - 8 * s.scale) s.dir = -1;
      if (s.x <= b.minX + 8 * s.scale) s.dir = 1;
      wantX = s.dir * p.pace * s.scale * (p.habitat === 'drift' ? .5 + .35 * Math.sin(t * .3) : 1);
      const room = b.maxY - b.minY;
      const targetY = clamp(s.homeY + Math.sin(t * .24) * room * .22, b.minY, b.maxY);
      wantY = (targetY - s.y) * .35;
      if (p.body === 'jelly') wantY += (1 - 3 * Math.pow(Math.max(0, Math.sin(a)), 2)) * 8 * s.scale;
      else wantY += Math.sin(a) * 2 * s.scale;
    }
    // 先慢慢转身，再朝新方向走；无瞬间翻面。辐射对称的海星、蟹保持朝向，仅轻轻侧倾。
    if (Math.abs(wantX) > .05) s.dir = wantX > 0 ? 1 : -1;
    const yawTo = p.anchored ? 0 : p.lean ? .18 * s.dir + .07 * Math.sin(a * .5)
      : p.radial ? .12 * Math.sin(t * .35) : s.dir > 0 ? 0 : Math.PI;
    const delta = yawTo - s.yaw;
    if (p.arc || p.dorsal) {
      if (s.yawTo !== yawTo) {
        s.yawFrom = s.yaw;
        s.yawTo = yawTo;
        s.turnT = Math.abs(delta) < .001 ? 1 : 0;
      }
      s.turnT = Math.min(1, s.turnT + dt / 2.8);
      s.yaw = s.yawFrom + (yawTo - s.yawFrom) * smooth(s.turnT);
    } else s.yaw += p.lean ? delta * (1 - Math.exp(-dt * 1.8)) : clamp(delta, -dt * Math.PI / 2.8, dt * Math.PI / 2.8);
    if (!p.radial && Math.abs(delta) > .2) wantX *= .2;
    const blend = 1 - Math.exp(-dt * 2);
    s.vx += (wantX - s.vx) * blend; s.vy += (wantY - s.vy) * blend;
    s.x = clamp(s.x + s.vx * dt, b.minX, b.maxX);
    s.y = p.habitat === 'bottom' ? s.homeY : clamp(s.y + s.vy * dt, b.minY, b.maxY);
    // 漂游时靠惯性换向，倾角跟随实际横向速度，触壁时不翻面。
    const sway = .035 * Math.sin(a * .4);
    if (p.lean) s.pitch += (sway + p.lean * s.vx / (p.pace * s.scale) - s.pitch) * blend;
    else s.pitch = p.habitat === 'bottom' ? 0 : sway;
    s.amp = .65 + Math.min(1, Math.abs(s.vx) / Math.max(1, p.pace * s.scale)) * .5;
    if (brush) {
      const dx = s.pulse * dt;
      if (p.body === 'shrimp') {
        // 沿头部反方向弹开。抬升仅用于显示，不改变底栖路线和落点。
        const u = clamp(brush.elapsed / .83);
        s.lift = (u < .29 ? 1 - (1 - u / .29) ** 2 : 1 - smooth((u - .29) / .71)) * .28;
        s.x = clamp(s.x - Math.cos(s.yaw) * dx * 1250, b.minX, b.maxX);
        s.goal = s.x; s.rest = 2;
        s.pitch += s.lift * .65 * (1 - 1.25 * u);
      } else if (p.habitat === 'drift') {
        s.y = clamp(s.y - dx * (p.body === 'jelly' ? 480 : 260), b.minY, b.maxY);
        s.x = clamp(s.x + dx * 95 * brush.side, b.minX, b.maxX);
      } else if (p.habitat === 'glide') {
        s.x = clamp(s.x + dx * 300 * Math.cos(s.yaw), b.minX, b.maxX);
      } else if (p.body === 'crab') {
        s.x = clamp(s.x + dx * 225 * brush.side, b.minX, b.maxX);
        s.goal = s.x; s.rest = 1.5;
      }
    }
    s.phase = a; s.drift += dt * .13;
    const turning = p.arc || p.dorsal ? s.turnT < 1 : Math.abs(delta) > .2;
    s.mode = turning ? 'turn' : Math.abs(s.vx) < .5 ? 'hover' : 'cruise';
    return s;
  }
  return { PROFILES, gait, deform, create, respond, step };
})();
if (typeof module !== 'undefined') module.exports = CreatureMotion;
