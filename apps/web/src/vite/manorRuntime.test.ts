// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext, Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { transformWithEsbuild } from 'vite';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { MANOR_VERSION } from '@lightnote/shared/manor';
import manorRuntime from './manorRuntime';
import { manorPrewarmSelections } from '../utils/manorPrewarm';

describe('庄园生产入口与经典规则脚本', () => {
  it('Vue 启动前的首帧已有 0% 进度条，使用同一加载文案', () => {
    const transform = manorRuntime().transformIndexHtml as Function;
    const result = transform('<html><head></head><body><div id="app"></div></body></html>');
    expect(result.html).toContain('class="manor-entry-loading manor-loading"');
    expect(result.html).toContain('aria-valuenow="0"');
    expect(result.html).toContain('0% ·');
    expect(result.html).toContain('正在载入庄园');
    expect(result.html).toContain('Loading your manor');
    expect(result.html).not.toContain('唤醒');
  });
  it('输出可运行的同源经典脚本，所有入口资源按内容失效缓存', { timeout: 30_000 }, async () => {
    const assets = new Map<string, string>();
    const plugin = manorRuntime();
    const generate = plugin.generateBundle as Function;
    await generate.call({
      emitFile: ({ fileName, source }: { fileName: string; source: string }) => assets.set(fileName, source),
    });
    const model = assets.get('manor/garden-model.js')!;
    const state = runInNewContext(`${model};GardenModel.create()`, {});
    expect(state).toMatchObject({ adopted: false, water: 0, wallet: 0, fish: [] });
    const entry = assets.get('manor/index.html')!;
    const links = [
      ...entry.matchAll(
        /\b(?:src|href|data-ui-script)="([^"?]+)\?v=([a-f0-9]{16})"/g,
      ),
    ];
    expect(links).toHaveLength(5);
    expect(entry).toContain(`data-manor-version="${MANOR_VERSION}"`);
    const bundle = assets.get('manor/knowledge-garden-v19/runtime.js')!;
    expect(() => new Script(bundle)).not.toThrow();
    const ui = assets.get('manor/knowledge-garden-v19/runtime-ui.js')!;
    expect(() => new Script(ui)).not.toThrow();
    // Minification keeps the globals that later scripts and the separately loaded UI read.
    for (const name of ['GardenModel', 'GardenAnimals3D', 'FarmUI', 'GardenLive', 'createManorRefreshInput']) expect(bundle).toMatch(new RegExp(`\\b${name}\\b`));
    expect(ui).toMatch(/\bfunction hudHTML\b/);
    expect(bundle.length).toBeLessThan(readFileSync(new URL('../../public/manor/knowledge-garden-v19/fish-art.js', import.meta.url), 'utf8').length * 12);
    // The deterministic rules and all classic modules retain their global order.
    const original = readFileSync(new URL('../../public/manor/index.html', import.meta.url), 'utf8');
    let offset = -1;
    for (const [, path] of original.matchAll(/<script defer src="([^"?]+)[^"]*"/g)) {
      const content =
        path === 'garden-model.js'
          ? model
          : readFileSync(new URL(`../../public/manor/${path}`, import.meta.url), 'utf8');
      const { code } = await transformWithEsbuild(content, path, { loader: 'js', minify: true, target: 'chrome105', legalComments: 'none' });
      const found = bundle.indexOf(code, offset + 1);
      expect(found).toBeGreaterThan(offset);
      offset = found;
    }
    for (const [link, path, version] of links) {
      const content =
        assets.get(`manor/${path}`) ?? readFileSync(new URL(`../../public/manor/${path}`, import.meta.url));
      const digest = createHash('sha256').update(content).digest();
      expect(digest.toString('hex').slice(0, 16)).toBe(version);
      const attribute = link.startsWith('data-ui-script') ? 'data-ui-integrity' : 'integrity';
      expect(entry).toContain(`${link} ${attribute}="sha256-${digest.toString('base64')}"`);
    }
    expect(entry).toMatch(/data-ui-script="knowledge-garden-v19\/runtime-ui\.js\?v=[a-f0-9]{16}"/);
    expect(entry).not.toContain('garden-water-worker');
    // three.js is loaded by the idle 3D enhancement, never as first-screen code.
    expect(entry).not.toContain('three-0.160');
    expect(bundle).not.toContain('WebGLRenderer=');
    const preload = JSON.parse(assets.get('manor/preload.json')!);
    for (const group of ['atlas', 'seeds', 'fish', 'creature', 'crops', 'wildlife', 'fertilizer']) {
      expect(preload.panels[group].length).toBeGreaterThan(0);
      expect(preload.catalog).toEqual(expect.arrayContaining(preload.panels[group]));
    }
    const index = JSON.parse(entry.match(/id="manor-catalog-art">([^<]+)/)![1]);
    const { cols, rows, width, height } = index;
    const sheetBytes = (file: string) => Buffer.from(assets.get('manor/' + file)!);
    const seedBag = sheetBytes(index.items['knowledge-garden-v19/farm/seed-basic-gift.webp']);
    expect(seedBag.length).toBeLessThan(8192);
    expect((await loadImage(seedBag)).width).toBeGreaterThanOrEqual(56);
    const planned = (mobile: boolean) => manorPrewarmSelections(mobile, 'scene')
      .flatMap(selection => selection.groups!).flatMap(key => preload.panels[key.slice('manor.'.length)]);
    const scheduled = new Set([...planned(false), ...planned(true)]);
    expect(scheduled).toEqual(new Set(preload.catalog));
    expect(preload.panels.thumbnails).toEqual(expect.arrayContaining(
      [...index.sheets, ...Object.values(index.items)].map(path => '/manor/' + path)));
    expect(preload.panels.workshop).toEqual(expect.arrayContaining([
      '/manor/knowledge-garden-v19/farm/workshop-bay-r1.webp',
      '/manor/knowledge-garden-v19/farm/crafted-baits-r18.webp',
      '/manor/knowledge-garden-v19/incoming/farm-r2/sprites/icon-bait-rainbow.webp',
    ]));
    for (const stage of [1, 2, 3, 4, 5, 6])
      expect(scheduled.has(`/manor/knowledge-garden-v19/farm/crop-radish-${stage}-r55.webp`)).toBe(true);
    expect(preload.panels.atlas.every((url: string) => url.includes('/thumbs/'))).toBe(true);
    expect(preload.panels.atlas.reduce((sum: number, url: string) =>
      sum + sheetBytes(url.slice('/manor/'.length)).length, 0)).toBeLessThan(500_000);
    expect(preload.panels.seeds.every((url: string) => url.includes('/thumbs/'))).toBe(true);
    expect(preload.panels.creature).toContain('/manor/knowledge-garden-v19/creature-moonjelly.webp');
    const art = readFileSync(new URL('../../public/manor/knowledge-garden-v19/fish-art.js', import.meta.url), 'utf8');
    const compact = runInNewContext(`${art}; Object.keys(FISH).map(key => [key, fishArt(key, false, true), fishArt(key, true, true)])`,
      { FarmArt: { catalog: index } }) as [string, string, string][];
    expect(Object.keys(index.fish)).toHaveLength(compact.length);
    expect(new Set(Object.values(index.fish)).size).toBe(compact.length);
    for (const [key, seen, hidden] of compact) {
      const i = index.fish[key];
      const x = i % cols * width, y = Math.floor(i / cols) % rows * height;
      expect(seen).toContain('href="' + index.sheets[Math.floor(i / (cols * rows))] + '"');
      expect(seen).toContain(`viewBox="${x} ${y} ${width} ${height}"`);
      expect(hidden).toContain(`viewBox="${x} ${y + rows * height} ${width} ${height}"`);
      expect(hidden).not.toContain('<filter');
    }
    // Inspect decoded images too. A valid URL can still point at a blank cell,
    // a cut-off neighbouring sprite or a silhouette leaking internal detail.
    for (const [n, file] of index.sheets.entries()) {
      const bytes = sheetBytes(file);
      expect(file).toContain('-r' + parseInt(createHash('sha256').update(bytes).digest('hex').slice(0, 12), 16));
      const image = await loadImage(bytes);
      const ctx = createCanvas(image.width, image.height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      for (let j = 0; j < Math.min(cols * rows, compact.length - n * cols * rows); j++) {
        const x = j % cols * width, y = Math.floor(j / cols) * height;
        const color = ctx.getImageData(x, y, width, height).data;
        const shadow = ctx.getImageData(x, y + rows * height, width, height).data;
        const alpha = new Set<number>();
        let body = 0, different = 0;
        for (let k = 3; k < color.length; k += 4) {
          if (color[k]) body++;
          if (!!color[k] !== !!shadow[k]) different++;
          alpha.add(shadow[k]);
        }
        expect(body).toBeGreaterThan(100);
        expect(different).toBe(0);
        expect([...alpha].sort()).toEqual([0, 166]);
      }
    }
    const fishImages = runInNewContext(`${art};Object.keys(FISH).map(key=>fishArt(key)).join('')`) as string;
    for (const [, path] of fishImages.matchAll(/\bhref="(knowledge-garden-v19\/[^"]+)"/g)) {
      expect(preload.catalog).toContain('/manor/' + path);
    }
    expect(preload.catalog).toContain('/manor/knowledge-garden-v19/farm/crop-radish-5-r55.webp');
    expect(preload.catalog).toContain('/manor/knowledge-garden-v19/courtyard/animal-rabbit-r12.webp');
    expect(preload.catalog).toContain('/manor/knowledge-garden-v19/farm/seed-ground-r72.webp');
    expect(preload.catalog).toContain('/manor/knowledge-garden-v19/farm/rabbit-ground-r72.webp');
    expect(preload.desktopCritical).not.toEqual(expect.arrayContaining(preload.catalog));
    expect(preload.desktop).toContain('/manor/knowledge-garden-v19/courtyard/pc-scene-r58.webp');
    expect(preload.desktopCritical).toEqual(expect.arrayContaining(['/manor/knowledge-garden-v19/courtyard/pc-scene-r58.webp']));
    const runtimeIndex = preload.desktopCritical.findIndex((url: string) => /runtime\.js\?v=/.test(url));
    expect(runtimeIndex).toBeGreaterThanOrEqual(0);
    expect(runtimeIndex).toBeLessThan(preload.desktopCritical.indexOf('/manor/knowledge-garden-v19/courtyard/pc-scene-r58.webp'));
    expect(preload.mobile).toContain('/manor/knowledge-garden-v19/courtyard/mobile-garden-scene-r56.webp');
    for (const group of ['desktop', 'mobile']) expect(preload[group]).toContain('/manor/knowledge-garden-v19/vendor/three-0.160.1.min.js');
    for (const group of ['desktopCritical', 'mobileCritical']) expect(preload[group]).not.toContain('/manor/knowledge-garden-v19/vendor/three-0.160.1.min.js');
    expect(preload.mobile).not.toContain('/manor/knowledge-garden-v19/courtyard/pc-scene-r58.webp');
    const boot = JSON.parse(entry.match(/id="manor-boot-images">([^<]+)/)![1]);
    // Validate actual pixels and the calibrated join, including the extra
    // source rows needed for interpolation when the stage is scaled.
    const { desktop } = runInNewContext(
      readFileSync(new URL('../../public/manor/knowledge-garden-v19/farm-calibration.js', import.meta.url), 'utf8') + ';FARM_CAL',
    );
    const originalSky = readFileSync(new URL('../../public/manor/knowledge-garden-v19/' + desktop.skyBleed.asset, import.meta.url));
    const strip = sheetBytes(index.sky.src);
    const [fullSky, cropped] = await Promise.all([loadImage(originalSky), loadImage(strip)]);
    expect(strip.length).toBeLessThan(originalSky.length);
    expect(cropped.width).toBe(fullSky.width);
    expect(cropped.height).toBe(fullSky.height * index.sky.ratio);
    const [, top, , span] = desktop.skyBleed.rect;
    expect(top + span * index.sky.ratio).toBeGreaterThan(48);
    const pixels = (image: typeof fullSky) => {
      const ctx = createCanvas(cropped.width, cropped.height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return Buffer.from(ctx.getImageData(0, 0, cropped.width, cropped.height).data);
    };
    expect(pixels(cropped).equals(pixels(fullSky))).toBe(true);
    expect(boot.desktop).toContainEqual(expect.objectContaining({src: index.sky.src}));
    expect(preload.desktop).not.toContain('/manor/knowledge-garden-v19/' + desktop.skyBleed.asset);
    expect(boot.mobile).toContainEqual(expect.objectContaining({src: 'knowledge-garden-v19/incoming/dock-r3/aquarium.webp'}));
    expect(preload.panels.starter.slice(0, 8)).toEqual(preload.panels.seeds.slice(0, 8));
    expect(preload.panels.starter).toContain('/manor/knowledge-garden-v19/farm/crop-radish-5-r55.webp');
    expect(preload.panels.starter).toContain('/manor/knowledge-garden-v19/farm/seed-radish.webp');
    expect(preload.panels.firstFish).toEqual(preload.panels.fish.slice(0, 1));
    for (const profile of ['desktop', 'mobile']) {
      const critical = profile === 'desktop' ? preload.desktopCritical : preload.mobileCritical;
      expect(boot[profile].every(({ src }: { src: string }) => critical.includes('/manor/' + src))).toBe(true);
    }
    expect(preload.mobileCritical).not.toContain('/manor/knowledge-garden-v19/courtyard/pc-scene-r58.webp');
    expect(boot.desktop[0]).toMatchObject({
      priority: 'high', sizes: '100vw', src: 'knowledge-garden-v19/courtyard/pc-scene-r58.webp',
    });
    expect(boot.desktop[0].srcset).toContain('pc-scene-2048-r58.webp 2048w');
    expect(boot.desktop[0].srcset).toContain('pc-scene-r58.webp 3630w');
    expect(boot.desktop.some(({src}: {src: string}) => /composter-|bed-|pc-water-|pc-smooth-/.test(src))).toBe(false);
    expect(preload.desktop).toContain('/manor/knowledge-garden-v19/farm/bed-dry-r55.webp');
    expect(boot.mobile.map(({src}: {src: string}) => src)).not.toContain('knowledge-garden-v19/farm/workshop-states-r53.webp');
    expect(boot.mobileBay.some(({src}: {src: string}) => /workshop-|purifier-|mobile-machines-/.test(src))).toBe(false);
    expect(boot.mobileBayExtras).toContain('knowledge-garden-v19/courtyard/frog-jump-r5.webp');
    expect(boot.desktop.map(({src}: {src: string}) => src)).toContain('knowledge-garden-v19/farm/workshop-states-r53.webp');
    const controls=boot.desktop.find(({src}: {src: string})=>src.endsWith('/farm/game-ui-r53.webp'));
    expect(assets.get('manor/knowledge-garden-v19/runtime.css')).toContain(`var(${controls.variable},url("farm/game-ui-r53.webp"))`);
    expect(new Set(boot.desktop.map(({src}: {src: string})=>src)).size).toBe(boot.desktop.length);
    expect(preload.desktopScene.map(({ width }: { width: number }) => width)).toEqual([2048, 2940, 3630]);
    for (const url of [...preload.catalog, ...preload.desktop, ...preload.mobile, ...preload.desktopScene.map(({ url }: { url: string }) => url)]) {
      expect(url.startsWith('/manor/')).toBe(true);
      const file = url.replace('/manor/', '').split('?')[0];
      expect(
        assets.has(`manor/${file}`) || readFileSync(new URL(`../../public/manor/${file}`, import.meta.url)).length > 0,
      ).toBe(true);
    }
  });
});
