// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { MANOR_SPECIES } from '@lightnote/shared/manor';
import { describe, expect, it } from 'vitest';

const root = new URL('../../../public/manor/knowledge-garden-v19/', import.meta.url);
const load = (file: string, expression: string) =>
  runInNewContext(readFileSync(new URL(file, root), 'utf8') + '\n' + expression);
const fish = load('fish-motion.js', 'FishMotion');
const animals = load('creature-motion.js', 'CreatureMotion');
const art = load('fish-art.js', '({ FISH, FISH_SPRITES })');
const kinds = Object.keys(MANOR_SPECIES);
const creatures = kinds.filter(k => MANOR_SPECIES[k].group === 'creature');
const swimmers = kinds.filter(k => !creatures.includes(k));
const fixed = () => .72;
const dt = 1 / 30;

describe('养鱼舱按正式图鉴逐种检查互动', () => {
  it('每个住客都有贴图与明确的动作配置，不落到默认鱼种', () => {
    expect(Object.keys(art.FISH).sort()).toEqual([...kinds].sort());
    expect(Object.keys(art.FISH_SPRITES).sort()).toEqual([...swimmers].sort());
    expect(Object.keys(fish.SPECIES).sort()).toEqual([...swimmers].sort());
    expect(Object.keys(animals.PROFILES).sort()).toEqual([...creatures].sort());
  });

  it.each(swimmers)('%s 靠近和避让时保持转身连续、遵守水层并结束反应', kind => {
    const gait = fish.gait(kind);
    const bounds = { minX: 150, maxX: 2400, minY: gait.lane === 'bottom' ? 950 : 100,
      maxY: gait.lane === 'upper' ? 482.5 : 950 };
    const s = fish.makeSwimmer({ cx: 1150, cy: (bounds.minY + bounds.maxY)/2, scale: 1.5 }, 0, gait, fixed);
    for (const action of ['near', 'dash', 'entry']) {
      const start = s.x;
      const pointer = start + 250;
      fish.react(s, bounds, gait, action, pointer, s.y - 100);
      let within = true, maxTurn = 0;
      for (let n = 0; n < 150 && s.response; n++) {
        const yaw = s.yaw;
        fish.step(s, dt, bounds, gait, fixed);
        maxTurn = Math.max(maxTurn, Math.abs(yaw - s.yaw));
        within &&= s.x >= bounds.minX && s.x <= bounds.maxX && s.y >= bounds.minY && s.y <= bounds.maxY
          && Number.isFinite(s.phase + s.pitch + s.speed);
      }
      expect(within).toBe(true);
      expect(maxTurn).toBeLessThan(.25);
      expect(s.response).toBeNull();
      expect((s.x - start) * (action === 'near' ? 1 : -1)).toBeGreaterThan(30);
    }
  });

  it.each(creatures)('%s 有局部肢体反应，固着点、贴底位置和弹起后的落点正确', kind => {
    const profile = animals.PROFILES[kind];
    const bottom = profile.habitat === 'bottom';
    const bounds = { minX: 150, maxX: 2400, minY: bottom ? 950 : 100, maxY: 950 };
    const s = animals.create({ kind, cx: 1150, cy: bottom ? 950 : 560, scale: 1.6, bounds }, 0, fixed);
    const idle = { ...s };
    animals.respond(s, 1);
    let changed = false, lift = 0;
    for (let n = 1; n <= 45; n++) {
      animals.step(s, dt, n*dt, fixed);
      animals.step(idle, dt, n*dt, fixed);
      const sample = (u: number, v: number, state = s) =>
        animals.deform(kind, u, v, n*dt + state.t0, state.amp, null, state.pulse);
      for (const [u,v] of [[.08,.25],[.82,.08],[.92,.79],[.28,.87]]) {
        const calm = sample(u,v,idle);
        changed ||= sample(u,v).some((x: number, i: number) => Math.abs(x - calm[i]) > .002);
      }
      if (profile.anchored) {
        expect(s.x).toBe(1150);
        expect(sample(.5,.95).every((x: number) => x === 0)).toBe(true);
      }
      if (bottom) expect(s.y).toBe(950);
      lift = Math.max(lift, s.lift || 0);
    }
    expect(changed).toBe(true);
    expect(s.brush).toBeNull();
    expect(s.pulse).toBe(0);
    expect(s.lift || 0).toBe(0);
    if (profile.body === 'shrimp') {
      expect(lift).toBeGreaterThan(.2);
      expect(s.x).toBeLessThan(1150);
    }
    if (profile.body === 'jelly') expect(s.y).toBeLessThan(idle.y);
  });
});
