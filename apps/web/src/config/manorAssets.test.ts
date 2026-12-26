// @vitest-environment node
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { manorModel, MANOR_SPECIES } from '@lightnote/shared/manor';

const root = new URL('../../public/manor/', import.meta.url);
const source = (file: string) => readFileSync(new URL(file, root), 'utf8');
describe('庄园正式构建素材与水族契约', () => {
  it('场景和服务端使用完全相同的水族、产肥等级和获取规则', () => {
    const catalog = JSON.parse(runInNewContext(`${source('knowledge-garden-v19/fish-art.js')};JSON.stringify(FISH)`, {}));
    expect(catalog).toEqual(MANOR_SPECIES);
  });
  it('每种作物全部生长阶段、种子袋、收获图及土壤素材都能随包发布', () => {
    const context = { module: { exports: {} } };
    runInNewContext(source('knowledge-garden-v19/farm-art.js'), context);
    const art = context.module.exports as { packet(key: string): string; cropCard(key: string, stage: number, options?: object): string; icon(key: string): string; giftPack(): string; fryBag(): string };
    const html = [art.giftPack(), art.fryBag(), ...Object.keys(manorModel.CROPS).flatMap(key => [
      art.packet(key), art.icon(key), ...[0, 1, 2, 3, 4].map(stage => art.cropCard(key, stage, { dry: true, locked: true })),
    ])].join('');
    const files = [...new Set([...html.matchAll(/src="([^"]+)"/g)].map(match => match[1]))];
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter(file => !existsSync(fileURLToPath(new URL(file, root))))).toEqual([]);
  });
  it('新版作物的种子袋、五个生长阶段和收获物分别指向独立的透明 WebP', () => {
    const art = runInNewContext(`${source('knowledge-garden-v19/farm-art.js')};FarmArt`) as {
      inventoryArt(key: string, seed: boolean): string;
      cropPreview(key: string, stage: number): string;
    };
    const files = new Set<string>();
    for (const key of ['rice', 'kumquat', 'greenbean', 'okra', 'redcabbage', 'peanut', 'zucchini', 'dragonfruit', 'pineapple', 'cotton']) {
      const sprites = [art.inventoryArt(key, true), ...[0, 1, 2, 3, 4].map(stage => art.cropPreview(key, stage)), art.inventoryArt(key, false)];
      for (const sprite of sprites) {
        const file = /src="([^"]+)"/.exec(sprite)?.[1];
        if (!file) throw new Error(`缺少作物图片 ${key}`);
        const webp = readFileSync(new URL(file, root));
        expect(webp.toString('ascii', 8, 16), file).toBe('WEBPVP8X');
        expect(webp[20] & 0x10, file).toBeTruthy();
        files.add(file);
      }
    }
    expect(files.size).toBe(70);
  });
  it('电脑和手机的成熟作物允许枝叶越过后沿，根土留在地内并避开上一排提示', () => {
    type Plot = { soilOpening: [number, number][] };
    const { cal, art } = runInNewContext(
      `${source('knowledge-garden-v19/farm-calibration.js')};${source('knowledge-garden-v19/farm-art.js')};({cal:FARM_CAL,art:FarmArt})`,
    ) as {
      cal: Record<string, { plots: Plot[] }>;
      art: { cropPlacement(key: string, stage: number, plot: Plot, behind?: Plot): { x: number; y: number; size: number } };
    };
    // 512px 原图上取样的叶尖、后排根土和前排根土。
    const samples = [['strawberry', 132, 280, 479], ['tomato', 167, 288, 488], ['cucumber', 138, 246, 488]] as const;
    for (const [layout, columns] of [['desktop', 4], ['mobileGarden', 2]] as const) {
      const { plots } = cal[layout];
      plots.forEach((plot, i) => {
        const behind = plots[i - columns];
        const [a, b, c, d] = plot.soilOpening;
        for (const [key, leaf, rear, front] of samples) {
          const { y, size } = art.cropPlacement(key, 4, plot, behind);
          const heightAt = (pixel: number) => y + pixel * size / 512;
          expect(heightAt(rear)).toBeGreaterThan(Math.max(a[1], b[1]));
          expect(heightAt(front)).toBeLessThan(Math.min(c[1], d[1]));
          if (!behind) expect(heightAt(leaf)).toBeLessThan(Math.min(a[1], b[1]));
          else expect(heightAt(leaf)).toBeGreaterThan(behind.soilOpening[2][1] + 30);
        }
      });
    }
  });
  it('动物纹理和昆虫图层实际随包发布，冷启动不依赖原型目录中的缓存', () => {
    for (const path of ['animal-rabbit-r12.webp', 'wildlife-butterflyopen.webp', 'wildlife-butterflyperch.webp', 'wildlife-ladybird.webp']) {
      expect(readFileSync(new URL(`knowledge-garden-v19/courtyard/${path}`, root)).subarray(0,4).toString()).toBe('RIFF');
    }
  });
  it('正式入口不依赖被 Git 忽略的原型目录，CSS 与经典脚本文件齐全', () => {
    const files = [...source('index.html').matchAll(/(?:src|href)="([^"?]+)(?:\?[^"]*)?"/g)].map(match => match[1]);
    expect(files.filter(file => file !== 'garden-model.js' && !existsSync(fileURLToPath(new URL(file, root))))).toEqual([]);
    expect(source('index.html')).not.toContain('docs/plan/');
  });
});
