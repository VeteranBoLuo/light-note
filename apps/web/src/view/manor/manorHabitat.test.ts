// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const root = new URL('../../../public/manor/knowledge-garden-v19/', import.meta.url);
const cal = runInNewContext(`${readFileSync(new URL('farm-calibration.js', root), 'utf8')};FARM_CAL`);
const load = (name: string) => {
  const module = { exports: {} as any };
  runInNewContext(readFileSync(new URL(name, root), 'utf8'), { module });
  return module.exports;
};
const habitat = load('garden-habitat.js'), life = load('garden-life.js');

describe('养鱼舱展示', () => {
  const { tankDisplayScale, startingPositions } = load('fish-motion.js');

  it.each(['desktop', 'mobileBay'])('%s 首次入舱随数量分散，保留水层和槽位顺序', key => {
    const { swimPolygon, glassPolygon, waterSurface } = cal[key].aquarium;
    const outline = [...glassPolygon, ...waterSurface];
    const axis = (i: number) => {
      const values = outline.map(p => p[i]);
      const min = Math.min(...values), span = Math.max(...values) - min;
      return (v: number) => (v - min) / span;
    };
    const x = axis(0), y = axis(1);
    const poly = swimPolygon.map(([a, b]: number[]) => [x(a), y(b)]);
    const resident = (rx: number, ry: number, layer = '', lane = '') => ({
      waterField: habitat.swimField(poly, rx, ry), swim: { habitat: layer }, gait: { lane },
    });
    const group = [
      resident(.034, .035), resident(.103, .08), resident(.062, .05),
      resident(.05, .06, '', 'upper'), resident(.08, .07), resident(.075, .064, 'glide'),
      resident(.045, .042, 'drift'), resident(.035, .03, 'bottom'), resident(.043, .058),
    ];
    const original = group.slice();
    let seed = 321;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const start = (n: number) => startingPositions(n === group.length ? group : group.slice(0, n), habitat.fieldPoint, random);
    for (let i = 0; i < 12; i++) {
      expect(Math.abs(start(1).get(group[0]).x - .5)).toBeLessThan(.16);
      const pair = start(2);
      expect((pair.get(group[0]).x - .5) * (pair.get(group[1]).x - .5)).toBeLessThan(0);
      for (const n of [4, 9]) {
        const positions = start(n);
        const xs = group.slice(0, n).map(f => positions.get(f).x);
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(n === 4 ? .28 : .45);
        expect(positions.get(group[3]).depth).toBeLessThanOrEqual(.45);
        if (n === 9) {
          expect(positions.get(group[6]).depth).toBeLessThan(.5);
          expect(positions.get(group[7]).depth).toBe(1);
        }
        for (const [f, p] of positions) {
          const field = f.waterField;
          expect(p.x).toBeGreaterThanOrEqual(field.minX);
          expect(p.x).toBeLessThanOrEqual(field.maxX);
          // 即使弧形水柱高度不同，也不能把小鱼的中心放到另一条鱼的轮廓内。
          for (const [other, q] of positions) {
            if (other === f) continue;
            expect(Math.hypot((p.x - q.x) / field.rx, (p.point.y - q.point.y) / field.ry)).toBeGreaterThan(1);
          }
        }
      }
    }
    group.forEach((f, i) => expect(f).toBe(original[i]));
  });

  it('小鱼在手机上获得更多补偿，保留体型顺序和大型鱼原有尺寸', () => {
    expect(tankDisplayScale(1, true, 'clown')).toBeGreaterThan(tankDisplayScale(1, false, 'clown'));
    for (const mobile of [false, true]) {
      const sizes = [.55, .95, 1, 1.4, 2.1, 3.4, 4.2, 5, 6].map(base => tankDisplayScale(base, mobile, 'clown'));
      expect(sizes[2]).toBeGreaterThan(1.7);
      expect(sizes.every((size, i) => i === 0 || size > sizes[i - 1])).toBe(true);
      expect(sizes.slice(-2)).toEqual([5, 6]);
    }
  });

  it.each(['desktop', 'mobileBay'])('%s 巡游边界沿弧形水线和石岸留在玻璃内', key => {
    const { swimPolygon, glassPolygon } = cal[key].aquarium;
    for (const [i, [x, y]] of swimPolygon.entries()) {
      const [nextX, nextY] = swimPolygon[(i + 1) % swimPolygon.length];
      for (let j = 0; j < 16; j++) {
        const px = x + (nextX - x) * j / 16;
        const py = y + (nextY - y) * j / 16;
        const span = habitat.bodyInterval(glassPolygon, py, 0, 0, px);
        expect(span?.left).toBeLessThan(px);
        expect(span?.right).toBeGreaterThan(px);
      }
    }
  });
});

describe('水族转向', () => {
  const fish = load('fish-motion.js'), creatures = load('creature-motion.js');
  const bounds = { minX: 0, maxX: 800, minY: 0, maxY: 400 };
  const kinds = Object.keys(fish.SPECIES).filter(kind => fish.gait(kind).arc);

  it.each(kinds.filter(kind => fish.gait(kind).tail > 0))('%s 巡游摆尾时躯干两侧的花纹不伸缩', kind => {
    // 带厚度的表面比脊柱更容易被挤压。检查偏上部的一段皮肤，覆盖原画横向留白。
    const gait = { ...fish.gait(kind), bind: { minU: .125, maxU: .875 } };
    const segment = (i: number, side: number, spine: any[]) => {
      const { p, front, up } = spine[i];
      return p.map((v: number, j: number) => v + side * 12 * front[j] - 8 * up[j]);
    };
    let spine, maxError = 0, tailTravel = 0;
    for (let i = 0; i < 32; i++) {
      const state = { mode: 'cruise', amp: 1.25, phase: i * Math.PI / 16 };
      spine = fish.serpentineFrames(state, gait, spine);
      const start = Math.ceil((.125 + .75 * (gait.veil ? .5 : .4)) * fish.NX);
      const end = Math.round(.625 * fish.NX);
      for (const side of [-1, 1]) {
        const a = segment(start, side, spine), b = segment(end, side, spine);
        const length = Math.hypot(...a.map((v: number, j: number) => v - b[j]));
        maxError = Math.max(maxError, Math.abs(length - (end - start) * 100 / fish.NX));
      }
      tailTravel = Math.max(tailTravel, Math.abs(spine[6].p[2]));
    }
    expect(maxError).toBeLessThan(1e-6);
    expect(tailTravel).toBeGreaterThan(12 * gait.tail);
  });

  it.each(kinds)('%s 在左右边缘掉头时维持体长和横向轮廓，吻部不会反折', kind => {
    const gait = fish.gait(kind);
    for (const right of [false, true]) {
      const s = fish.makeSwimmer({ cx: right ? 800 : 0, cy: 200 }, 0, gait, () => right ? .8 : .2);
      let maxError = 0, minWidth = Infinity, maxAngleStep = 0, maxSnoutBend = 0;
      let spine;
      for (let i = 0; i < Math.ceil(gait.turn * 30); i++) {
        const before = s.yaw;
        fish.step(s, 1 / 30, bounds, gait, () => .5);
        maxAngleStep = Math.max(maxAngleStep, Math.abs(s.yaw - before));
        spine = fish.serpentineFrames(s, gait, spine);
        let left = Infinity, edge = -Infinity;
        for (let j = 0; j <= fish.NX; j++) {
          const { p, t } = spine[j];
          const x = fish.place(s, gait, p[0], p[1], p[2], j / fish.NX, true)[0];
          left = Math.min(left, x);
          edge = Math.max(edge, x);
          if (!j) continue;
          const prev = spine[j-1].p;
          const distance = Math.hypot(p[0]-prev[0], p[1]-prev[1], p[2]-prev[2]);
          maxError = Math.max(maxError, Math.abs(distance - 100 / fish.NX));
          if (j / fish.NX > .6 && ['sawfish', 'paddlefish', 'swordfish'].includes(kind)) {
            const nose = spine[fish.NX].t;
            maxSnoutBend = Math.max(maxSnoutBend, Math.hypot(t[0]-nose[0], t[1]-nose[1], t[2]-nose[2]));
          }
        }
        minWidth = Math.min(minWidth, edge - left);
      }
      expect(s.yaw).toBeCloseTo(right ? Math.PI : 0);
      expect(maxAngleStep).toBeLessThan(.08);
      expect(maxError).toBeLessThan(1e-6);
      expect(maxSnoutBend).toBeLessThan(1e-6);
      expect(minWidth).toBeGreaterThan(12);
    }
  });

  it.each(['seadragon', 'seahorse', 'manta'])('%s 转向时身体正面不会缩成一条线', kind => {
    const g = fish.gait(kind);
    for (let i = 0; i <= 30; i++) {
      const s = { yaw: i * Math.PI / 30, phase: i / 3 };
      const [x, y] = fish.place(s, g, 50, 0, 0, 1);
      expect(Math.hypot(x, y)).toBeGreaterThan(40);
    }
  });

  it.each(['ray', 'flounder', 'horseshoe'])('%s 在水平面掉头，背面始终向上', kind => {
    const g = kind === 'horseshoe' ? creatures.gait(kind) : fish.gait(kind);
    for (let i = 0; i <= 30; i++) {
      const s = { yaw: i * Math.PI / 30 };
      const [x, y, z] = fish.place(s, g, 20, -15, 2, .7);
      expect(Math.hypot(x, y)).toBeCloseTo(25);
      expect(z).toBeCloseTo(2);
    }
  });

  it.each(['scallop', 'clam'])('%s 开合时下壳固定在水底', kind => {
    const at = (v: number, t: number) => creatures.deform(kind, .65, v, t);
    const quarter = creatures.PROFILES[kind].cycle / 4;
    expect(at(.2, 0)).not.toEqual(at(.2, quarter));
    expect(at(.9, 0)).toEqual(at(.9, quarter));
  });

  it.each([
    ['starfish', .5, .5, .5, .04], ['urchin', .5, .5, .95, .5],
    ['hermit', .35, .3, .85, .88], ['applesnail', .3, .4, .92, .24],
    ['nautilus', .5, .5, .96, .55], ['seapen', .5, .92, .6, .1],
    ['sealily', .5, .95, .4, .15], ['anemone', .5, .9, .7, .12],
  ] as const)('%s 停驻时核心或根部稳定，末端仍有可见动作', (kind, x, y, u, v) => {
    const cycle = creatures.PROFILES[kind].cycle;
    const samples = Array.from({ length: 16 }, (_, i) => {
      const time = cycle * i / 16;
      const core = creatures.deform(kind, x, y, time, .65);
      expect(Math.hypot(...core)).toBeLessThan(1e-6);
      return creatures.deform(kind, u, v, time, .65);
    });
    const range = (axis: number) => {
      const values = samples.map(sample => sample[axis]);
      return Math.max(...values) - Math.min(...values);
    };
    expect(Math.max(range(0), range(1))).toBeGreaterThan(.05);
  });

  it('沙钱在非方形贴图上微旋时仍保持硬壳直径', () => {
    const bind = { minU: .14, maxU: .86, minV: .1, maxV: .9 };
    const at = (time: number) => {
      const [dx, dy] = creatures.deform('sanddollar', .8, .5, time, 1, bind);
      return [(.3 + dx) * 100, dy * 60];
    };
    const quarter = creatures.PROFILES.sanddollar.cycle / 4;
    expect(Math.hypot(...at(quarter))).toBeCloseTo(30, 6);
    expect(at(quarter)[1]).toBeGreaterThan(2);
  });

  it.each(['shrimp', 'applesnail', 'crayfish', 'axolotl', 'horseshoe'])('%s 贴底转弯时逐渐变向且不离底', kind => {
    const s = creatures.create({kind, cx: 800, cy: 350, scale: 1, bounds}, 0, () => .8);
    s.rest = 0;
    s.goal = 0;
    let maxStep = 0;
    for (let i = 0; i < 90; i++) {
      const before = s.yaw;
      creatures.step(s, 1 / 30, i / 30);
      maxStep = Math.max(maxStep, Math.abs(s.yaw - before));
      expect(s.y).toBe(350);
    }
    expect(s.yaw).toBeCloseTo(Math.PI);
    expect(maxStep).toBeLessThan(.08);
    expect(s.x).toBeLessThan(800);
  });

  it.each(['immortal', 'dumbo', 'siphonophore', 'moonjelly', 'purplejelly', 'combjelly', 'seaangel', 'glasssquid', 'vampire'])('%s 触壁后能反向漂游，保持正面和局部动画', kind => {
    const s = creatures.create({ kind, cx: 800, cy: 200, scale: 1, bounds }, 0, () => .8);
    for (const edge of [800, 0]) {
      s.x = edge;
      let maxYaw = 0;
      for (let i = 0; i < 90; i++) {
        creatures.step(s, 1 / 30, i / 30);
        maxYaw = Math.max(maxYaw, Math.abs(s.yaw));
      }
      expect(maxYaw).toBeLessThan(.3);
      expect(Math.sign(s.vx)).toBe(edge ? -1 : 1);
      expect(Number.isFinite(s.pitch)).toBe(true);
    }
    const at = (t: number) => creatures.deform(kind, .75, .85, t);
    expect(at(0)).not.toEqual(at(creatures.PROFILES[kind].cycle / 4));
  });
});

it('高背鱼的背鳍可以摆动，靠近躯干和鳃盖的像素保持固定', () => {
  const motion = load('fish-motion.js'), gait = motion.gait('ram');
  const shape = {
    c: new Float32Array(motion.NX + 1).fill(.5),
    body: new Float32Array(motion.NX + 1).fill(.2),
  };
  // 高身鱼居中绘入横向贴图，两侧留白。用原画内的相对位置检查鳍根和鳃盖。
  const bind = { minU: .2, maxU: .8, minV: .05, maxV: .95 };
  const weight = (x: number, y: number) =>
    motion.finWeight(bind.minU + x * (bind.maxU - bind.minU), y, shape, gait, bind);
  expect(weight(.5, .3)).toBe(0);
  expect(weight(.5, .7)).toBe(0);
  expect(weight(.74, .23)).toBe(0);
  expect(weight(.5, .1)).toBeGreaterThan(0);
});

it('麻雀在窗口重排后尚未更新姿态时仍能正常绘制', () => {
  const critters = load('garden-critters.js');
  let gradients = 0;
  const ctx = new Proxy({} as any, {
    get(_, key) {
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return (...values: number[]) => {
        if (!values.every(Number.isFinite)) throw new Error('Invalid gradient coordinates');
        gradients++;
        return { addColorStop() {} };
      };
      return () => {};
    },
  });
  expect(() => critters.drawSparrow(ctx, { pose: {} })).not.toThrow();
  expect(gradients).toBeGreaterThan(0);
});

describe('动物活动区与掉落物避让', () => {
  it.each(['desktop', 'mobileGarden'])('%s 的越界落点投影回石板路，便便按整个兔身占位避让', key => {
    const scene = cal[key], r = scene.rabbitLawn;
    const region = { ...r, cx: r.center[0], cy: r.center[1] };
    const [x, y] = scene.poop, pickups = [{ x, y, rx: 50, ry: 38 }];
    // Exercise both inside and outside candidates, including the pickup itself.
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const next = habitat.onLawn({ x: region.cx + i * r.rx, y: region.cy + j * r.ry }, region);
      expect(habitat.inLawn(next, region)).toBe(true);
    }
    expect(habitat.pickupClear(habitat.onLawn({x:region.cx,y:region.cy},region), pickups, 160, 180)).toBe(true);
    expect(habitat.pickupClear({ x, y: y + 100 }, pickups, 160, 180)).toBe(false);
    expect(habitat.inLawn({ x, y }, region)).toBe(false);
  });

  it('旧的椭圆活动区仍可用，候选点不因新增多边形规则丢失', () => {
    const r = { cx: 100, cy: 100, rx: 60, ry: 30 };
    expect(habitat.inLawn(habitat.onLawn({ x: 600, y: 700 }, r), r)).toBe(true);
    expect(habitat.pickupClear({ x: 5, y: 8 }, [], 30, 40)).toBe(true);
  });
});

it('舱内气泡缓慢上升，并在玻璃轮廓外完全消失', () => {
  const poly = [[0, 0], [1000, 0], [1000, 600], [0, 600]];
  for (let i = 0; i < 16; i++) {
    const a = life.bubbleAt(i, 0.2, 1000, 600), b = life.bubbleAt(i, 0.3, 1000, 600);
    expect(b.y).toBeLessThan(a.y);
    expect(Math.abs(b.x - a.x)).toBeLessThan(4);
    expect(a.alpha).toBeGreaterThan(0);
    expect(a.alpha).toBeLessThanOrEqual(0.48);
    expect(life.edgeAlpha(a.x, a.y, poly, 20)).toBeGreaterThan(0);
  }
  expect(life.edgeAlpha(-10, 200, poly, 20)).toBe(0);
});
