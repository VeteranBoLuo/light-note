import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { posix } from 'node:path';
import { transformWithEsbuild, type Plugin } from 'vite';
import { MANOR_VERSION } from '@lightnote/shared/manor';
import { manorThumbnails, type CatalogSources } from './manorThumbnails';
import icon from '../config/icon';
import zh from '../i18n/locales/zh-CN-core';
import en from '../i18n/locales/en-US-core';
type PreloadScene = { asset: string; area?: string; assetSources?: { asset: string; width: number }[]; water: string; smooth?: string; skyBleed?: { asset: string; rect: number[] }; safe?: number[]; detailTiles?: { asset: string }[] };

// Fixed, visible controls are known before scripts and the account snapshot.
// Keep startup and idle prewarming on one list; crops/fish remain state-driven.
const firstScreenArt = (scene: PreloadScene) => [
  'farm/game-ui-r53.webp', 'garden-tools-r53.webp', 'farm/plot-canvas-r53.webp',
  'farm/bed-dry-r55.webp', 'farm/bed-wet-soil-r55.webp',
  'incoming/farm-r2/sprites/icon-sprout.webp', 'incoming/farm-r2/sprites/hand-open.webp',
  ...['backpack', 'shop', 'atlas', 'aquarium'].map(key => `incoming/dock-r3/${key}.webp`),
  ...(scene.area === 'bay' ? [] : [scene.area === 'garden' ? 'farm/hive-states-r18.webp' : 'farm/hive-states-r53.webp', 'farm/composter-sealed-r68.webp', 'farm/composter-lv1-r68.webp']),
  ...(scene.area === 'garden' ? [] : ['incoming/farm-r2/sprites/icon-bait.webp', 'courtyard/tank-lagoon-r1.webp']),
  // Mobile machines are selected from the snapshot, including mixed built/sealed states.
  ...(scene.area ? [] : [
    'farm/purifier-states-r53.webp', 'farm/purifier-plinth-r53.webp',
    'farm/workshop-states-r53.webp', 'farm/bait-box-r57.webp',
  ]),
];
// Each classic script is minified on its own: esbuild keeps top-level names, which
// later scripts and the separately loaded UI read as globals. The host only opens
// the manor on Chromium 105+ class browsers, so syntax is not lowered further.
const minified = new Map<string, Promise<string>>();
function minifyClassic(name: string, code: string) {
  const key = createHash('sha256').update(code).digest('hex');
  if (!minified.has(key)) {
    if (minified.size > 64) minified.clear();
    minified.set(key, transformWithEsbuild(code, name, { loader: 'js', minify: true, target: 'chrome105', legalComments: 'none' }).then(result => result.code));
  }
  return minified.get(key)!;
}
const threeVendor = 'knowledge-garden-v19/vendor/three-0.160.1.min.js';
const imageVariable = (path: string) => `--manor-art-${createHash('sha256').update(path).digest('hex').slice(0, 12)}`;
const curtainAsset = 'knowledge-garden-v19/courtyard/area-curtain-r17.webp';

// Classic scene scripts and the server use one copy of the confirmed deterministic rules.
export default function manorRuntime(): Plugin {
  const modelFile = fileURLToPath(new URL('../../../../packages/shared/manorModel.js', import.meta.url));
  const publicRoot = new URL('../../public/manor/', import.meta.url);
  const catalogFile = new URL('../../../../packages/shared/manorCropCatalog.js', import.meta.url);
  const classicSource = () => readFileSync(modelFile, 'utf8')
    .replace("import { manorCropCatalog } from './manorCropCatalog.js';", () =>
      readFileSync(catalogFile, 'utf8').replace('export const manorCropCatalog', 'const manorCropCatalog'))
    .replace(/^export \{ createGardenModel \};\s*$/m, '')
    .replace(/export default GardenModel;\s*$/, '');
  const artSources = () => [
    classicSource(),
    ...['fish-art.js', 'farm-art.js'].map(name => readFileSync(new URL('knowledge-garden-v19/' + name, publicRoot), 'utf8')),
  ].join(';\n');
  const fixedArt = (scene: PreloadScene) =>
    [...(scene.detailTiles || []).map(tile => tile.asset), ...firstScreenArt(scene)]
      .filter(file => !/^farm\/(?:composter-|hive-|plot-canvas-|bed-)/.test(file));
  const skyFade = 48; // .garden-backdrop mask in garden-r19.css
  const skySource = (scene: PreloadScene, strip?: { src: string }) =>
    scene.skyBleed && (strip?.src || 'knowledge-garden-v19/' + scene.skyBleed.asset);
  const calibrationSource = () => runInNewContext(
    `${readFileSync(new URL('knowledge-garden-v19/farm-calibration.js', publicRoot), 'utf8')};FARM_CAL`,
  ) as Record<'desktop' | 'mobileGarden' | 'mobileBay', PreloadScene>;
  let compiled: ReturnType<typeof manorThumbnails> | undefined;
  function thumbnails() {
    if (!compiled) {
      const sources = runInNewContext(`${artSources()};
        ({
          fish: GardenModel.collectionEntries(FISH).filter(e => e.type === 'fish')
            .map(({key}) => ({key, sprite: FISH_SPRITES[key]})),
          items: Object.keys(GardenModel.CROPS).flatMap(key => [FarmArt.packet(key), FarmArt.icon(key)])
            .map(html => html.match(/src="([^"]+)"/)[1]),
        })`) as CatalogSources;
      const sky = calibrationSource().desktop.skyBleed;
      if (sky) sources.sky = { ...sky, fade: skyFade };
      compiled = manorThumbnails(publicRoot, sources).catch(error => { compiled = undefined; throw error; });
    }
    return compiled;
  }
  const runtimeSources = async () => {
    const entry = readFileSync(new URL('index.html', publicRoot), 'utf8');
    const files = new Map<string, string>();
    const scripts = [...entry.matchAll(/<script defer src="([^"?]+)[^"]*"[^>]*><\/script>/g)];
    const styles = [...entry.matchAll(/<link rel="stylesheet" href="([^"?]+)[^"]*" \/>/g)];
    // Preserve classic global scope, script order and the CSS cascade. The UI
    // still mounts only after its authenticated snapshot. Fixed scene and water
    // inputs are compiled ahead of time, rather than recomposited on entry.
    const classic = await Promise.all(scripts.map(([, path]) =>
      minifyClassic(path, path === 'garden-model.js' ? classicSource() : readFileSync(new URL(path, publicRoot), 'utf8'))));
    files.set('knowledge-garden-v19/runtime.js', classic.map(code => `;\n${code}\n`).join(''));
    const ui = entry.match(/data-ui-script="([^"?]+)/)![1];
    files.set('knowledge-garden-v19/runtime-ui.js', await minifyClassic(ui, readFileSync(new URL(ui, publicRoot), 'utf8')));
    files.set(
      'knowledge-garden-v19/runtime.css',
      styles.map(([, path]) => readFileSync(new URL(path, publicRoot), 'utf8')).join('\n')
        .replace(/url\(["']?([^"')]+)["']?\)/g, (original, path: string) => {
          const logical = posix.normalize(`knowledge-garden-v19/${path}`);
          return logical === curtainAsset || firstScreenArt({ asset: '', water: '' }).some(file => logical === `knowledge-garden-v19/${file}`)
            ? `var(${imageVariable(logical)},${original})` : original;
        }),
    );
    let html = entry.replace(styles[0][0], '<link rel="stylesheet" href="knowledge-garden-v19/runtime.css" />');
    for (const [tag] of styles.slice(1)) html = html.replace(tag, '');
    html = html.replace(
      scripts[0][0],
      `<script defer src="knowledge-garden-v19/runtime.js" data-manor-version="${MANOR_VERSION}" data-ui-script="knowledge-garden-v19/runtime-ui.js"></script>`,
    );
    for (const [tag] of scripts.slice(1)) html = html.replace(tag, '');
    // The preload and the later script must carry the same URL and integrity.
    html = html.replace('</head>', '<link rel="preload" as="script" href="knowledge-garden-v19/runtime-ui.js"></head>');
    html = html.replace(
      /\b(src|href|data-ui-script)="([^"#]+)"/g,
      (_match, attribute: string, url: string) => {
        const path = url.split('?')[0];
        const source = files.get(path) ?? readFileSync(new URL(path, publicRoot));
        const digest = createHash('sha256').update(source).digest();
        const integrity = attribute === 'data-ui-script' ? 'data-ui-integrity' : 'integrity';
        return `${attribute}="${path}?v=${digest.toString('hex').slice(0, 16)}" ${integrity}="sha256-${digest.toString('base64')}"`;
      },
    );
    const calibration = calibrationSource();
    const { index } = await thumbnails();
    const bootImages = (scene: PreloadScene) => [
      {
        src: `knowledge-garden-v19/${scene.asset}`,
        srcset: scene.assetSources?.map(({ asset, width }) => `knowledge-garden-v19/${asset} ${width}w`).join(', '),
        sizes: scene.assetSources ? '100vw' : undefined,
        priority: 'high',
        variable: imageVariable(`knowledge-garden-v19/${scene.asset}`),
      },
      // Water inputs are requested by the post-ready renderer. Plot and
      // facility variants are picked once the player's snapshot arrives.
      ...fixedArt(scene)
        .map((file) => ({ src: `knowledge-garden-v19/${file}`, variable: imageVariable(`knowledge-garden-v19/${file}`) })),
      // The centered desktop frame includes 48 scene pixels of sky blend.
      // The stage checks the final (HUD-adjusted) view again on layout.
      ...(scene.skyBleed && scene.safe ? [{ src: skySource(scene, index.sky),
        skyRatio: (scene.safe[3] - 2 * skyFade) / scene.safe[2] }] : []),
    ];
    const mobileBayExtras = [
      calibration.mobileBay.water, calibration.mobileBay.smooth,
      'courtyard/frog-jump-r5.webp', 'incoming/farm-r2/sprites/tool-rod.webp',
    ].filter(Boolean).map(path => `knowledge-garden-v19/${path}`);
    const svgUrl = (svg: string, color?: string) =>
      'data:image/svg+xml,' + encodeURIComponent(color ? svg.replace('<svg ', `<svg style="color:${color}" `) : svg);
    const icons = {
      reset: svgUrl(icon.infrastructure.restart, '#76572c'),
      loading: svgUrl(icon.manor.entry),
      more: svgUrl(icon.noteDetail.toolbar.more, '#6e512b'),
      waterDrop: svgUrl(icon.manor.water, '#bdeef9'),
    };
    html = html.replace(
      '</head>',
      `<script type="application/json" id="manor-icon-assets">${JSON.stringify(icons)}</script><script type="application/json" id="manor-boot-images">${JSON.stringify({ desktop: bootImages(calibration.desktop), mobile: bootImages(calibration.mobileGarden), mobileBay: bootImages(calibration.mobileBay), mobileBayExtras, curtain: [{src:curtainAsset,variable:imageVariable(curtainAsset)}] })}</script></head>`,
    );
    html = html.replace('</head>', `<script type="application/json" id="manor-catalog-art">${JSON.stringify(index)}</script></head>`);
    return { html, files };
  };
  const documentSource = async () => (await runtimeSources()).html;
  // Read the existing scene calibration, so prewarming follows the shipped art.
  const preloadSource = async () => {
    const calibration = calibrationSource();
    const { index } = await thumbnails();
    const code = [
      ...(await documentSource()).matchAll(/\b(?:src|href|data-ui-script)="([^"]+)"/g),
    ].map((match) => `/manor/${match[1]}`);
    const art = (scene: PreloadScene): string[] => {
      const sky = skySource(scene, index.sky);
      const paths = [scene.asset, scene.water, scene.smooth, ...(scene.detailTiles || []).map(tile => tile.asset)]
        .filter(Boolean)
        .map(file => `/manor/knowledge-garden-v19/${file}`);
      if (sky) paths.push('/manor/' + sky);
      return paths;
    };
    const critical = (scene: PreloadScene) => {
      const sky = skySource(scene, index.sky);
      return [...new Set([...code, ...[scene.asset, ...fixedArt(scene)].map(file => `/manor/knowledge-garden-v19/${file}`),
        ...(sky ? ['/manor/' + sky] : [])])];
    };
    const common = (scene: PreloadScene) => firstScreenArt(scene).map(file => `/manor/knowledge-garden-v19/${file}`);
    // Derive the catalog from the actual renderers, including SVG image atlases
    // and their detail art. Never add it to the blocking first-screen manifest.
    const illustrations = runInNewContext(`
      ${artSources()};
      const entries = GardenModel.collectionEntries(FISH);
      const fish = entries.filter(e => e.type === 'fish');
      const crops = Object.keys(GardenModel.CROPS);
      ({
        workshop: ['corn', 'rainbowcorn', ...Object.values(GardenModel.BAIT_RECIPES).map(r => r.crop)].map(key => FarmArt.icon(key)),
        facilities: Object.keys(GardenModel.FACILITY_RULES.flowerPollen).map(key => FarmArt.icon(key)),
        growth: crops.flatMap(key => [0, 1, 2, 3].map(stage => FarmArt.cropCard(key, stage))),
        seeds: crops.map(key => FarmArt.packet(key)),
        fish: fish.filter(e => FISH[e.key].fertilizer).map(e => fishArt(e.key)),
        creature: fish.filter(e => !FISH[e.key].fertilizer).map(e => fishArt(e.key)),
        crops: crops.map(key => FarmArt.icon(key) + FarmArt.cropCard(key, 4)),
        starter: [...crops.slice(0, 3).map(key => FarmArt.cropCard(key, 4)),
          FarmArt.packet(crops[0]), FarmArt.icon(crops[0])],
        wildlife: Object.keys(FarmArt.WILDLIFE_IMAGES).map(key => FarmArt.wildlife(key)),
        fertilizer: Object.keys(GardenModel.FERT).map(key => FarmArt.fertilizer(key)),
      })
    `) as Record<string, string[]>;
    const panels = Object.fromEntries(Object.entries(illustrations).map(([name, markup]) => [
      name, [...new Set([...markup.join('').matchAll(/\b(?:src|href)="(knowledge-garden-v19\/[^"]+)"/g)].map(([, file]) => `/manor/${file}`))],
    ]));
    // Full-size art is still used by details and animations, even when a shelf uses thumbnails.
    const originals = [...panels.seeds, ...panels.crops];
    const compact = (url: string) => {
      const item = index.items[url.slice('/manor/'.length)];
      return item ? '/manor/' + item : url;
    };
    const artUrls = (...files: string[]) => files.map(file => '/manor/knowledge-garden-v19/' + file);
    const sheets = index.sheets.map(path => '/manor/' + path);
    panels.atlas = sheets.slice(0, Math.ceil(24 / (index.cols * index.rows)));
    panels.thumbnails = [...sheets, ...Object.values(index.items).map(path => '/manor/' + path)];
    panels.seeds = panels.seeds.map(compact);
    panels.crops = panels.crops.map(compact);
    panels.produce = panels.crops.filter(path => panels.thumbnails.includes(path));
    panels.starter = [...panels.seeds.slice(0, 8), ...panels.starter];
    panels.firstFish = panels.fish.slice(0, 1);
    panels.workshop.unshift(...artUrls('farm/workshop-bay-r1.webp', 'farm/crafted-baits-r18.webp',
      'incoming/farm-r2/sprites/icon-bait.webp', 'incoming/farm-r2/sprites/icon-bait-rainbow.webp',
      'farm/bait-box-r57.webp', 'farm/workshop-states-r53.webp'));
    panels.facilities.push(...artUrls('farm/hive-built-r33.webp', 'farm/hive-states-r53.webp',
      'farm/purifier-states-r53.webp', 'farm/facility-garden-r1.webp', 'farm/composter-residue-r64.webp',
      ...['lv1','lv2','lv3','sealed'].map(frame => `farm/composter-${frame}-r68.webp`)));
    panels.tools = artUrls('farm/seed-basic-gift.webp', 'farm/fish-fry-bag.webp', 'farm/seed-ground-r72.webp',
      ...['rod', 'trowel', 'can'].map(tool => `incoming/farm-r2/sprites/tool-${tool}.webp`));
    panels.effects = artUrls('farm/crafted-baits-scene-r1.webp', 'farm/bee-r18.webp',
      'farm/wildlife-rabbit-action-3-r14.webp', 'farm/rabbit-ground-r72.webp');
    panels.mobileMachines = artUrls('farm/mobile-machines-built-r48.webp', 'farm/mobile-machines-sealed-r48.webp',
      'farm/hive-states-r18.webp');
    panels.cursors = artUrls('cursors/hand-r58.svg', 'cursors/fishing-rod-r3.svg');
    // Register every group, but never schedule the whole catalog across device profiles.
    panels.originals = [...new Set(originals)];
    const catalog = [...new Set(Object.values(panels).flat())];
    return JSON.stringify({
      catalog, panels,
      // three.js serves only the idle 3D enhancement; it is prewarmed, never part of the first screen.
      desktop: [...new Set([...art(calibration.desktop), ...common(calibration.desktop), ...code, `/manor/${threeVendor}`])],
      desktopCritical: critical(calibration.desktop),
      mobileCritical: critical(calibration.mobileGarden),
      mobile: [...new Set([...art(calibration.mobileGarden), ...common(calibration.mobileGarden), ...art(calibration.mobileBay), ...common(calibration.mobileBay), `/manor/${curtainAsset}`, ...code, `/manor/${threeVendor}`])],
      desktopScene: calibration.desktop.assetSources?.map(({ asset, width }) => ({
        url: `/manor/knowledge-garden-v19/${asset}`, width,
      })),
    });
  };
  return {
    name: 'lightnote-manor-runtime',
    transformIndexHtml(html) {
      const css = readFileSync(new URL('../view/manor/manorLoading.css', import.meta.url), 'utf8');
      const loadingIcon = 'data:image/svg+xml,' + encodeURIComponent(icon.manor.entry);
      const escape = (text: string) => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
      const copy = (key: 'loading' | 'loadingHint') => `<span lang="zh-CN">${escape(zh.manor[key])}</span><span lang="en">${escape(en.manor[key])}</span>`;
      // Vue replaces these root children on mount. The first paint already has
      // the same 0% cover, even before the route and account modules are ready.
      const cover = `<section class="manor-entry-loading manor-loading"><div class="manor-loading__card" role="status"><span class="manor-loading__crest" aria-hidden="true"></span><span class="manor-loading__content"><span class="manor-loading__title" id="manor-entry-loading-title">${copy('loading')}</span><span class="manor-loading__static-progress" role="progressbar" aria-labelledby="manor-entry-loading-title" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></span><span class="manor-loading__detail">0% · ${copy('loadingHint')}</span></span></div></section>`;
      return {
        html: html.replace('<div id="app"></div>', `<div id="app">${cover}</div>`),
        tags: [{ tag: 'style', attrs: { 'data-manor-entry-loading': 'true' }, injectTo: 'head' as const,
          children: `html.light-note-manor-entry{--manor-loading-icon:url("${loadingIcon}")}\n${css}` }],
      };
    },
    configureServer(server) {
      server.watcher.on('all', (_event, path) => {
        if (/(?:manorModel|manorCropCatalog|fish-art|farm-art|farm-calibration)\.js$|\/manor\/.*\.webp$/.test(path)) compiled = undefined;
      });
      server.middlewares.use('/manor/knowledge-garden-v19/thumbs/', (req, res, next) => {
        thumbnails().then(({ files }) => {
          const bytes = files.get('knowledge-garden-v19/thumbs' + req.url?.split('?')[0]);
          if (!bytes) return next();
          res.setHeader('Content-Type', 'image/webp');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.end(bytes);
        }, next);
      });
      const serve = (path: string, type: string, source: () => Promise<string | undefined>, cache?: string) =>
        server.middlewares.use(path, (_req, res, next) => {
          source().then(body => {
            res.setHeader('Content-Type', type);
            if (cache) res.setHeader('Cache-Control', cache);
            res.end(body);
          }, next);
        });
      for (const file of ['runtime.js', 'runtime-ui.js', 'runtime.css'])
        serve(`/manor/knowledge-garden-v19/${file}`,
          file.endsWith('.js') ? 'application/javascript; charset=utf-8' : 'text/css; charset=utf-8',
          async () => (await runtimeSources()).files.get(`knowledge-garden-v19/${file}`));
      serve('/manor/preload.json', 'application/json', preloadSource, 'no-cache');
      serve('/manor/index.html', 'text/html; charset=utf-8', documentSource, 'no-cache');
      serve('/manor/garden-model.js', 'application/javascript; charset=utf-8', async () => classicSource());
    },
    async generateBundle() {
      for (const [fileName, source] of (await thumbnails()).files)
        this.emitFile({ type: 'asset', fileName: 'manor/' + fileName, source });
      for (const [fileName, source] of (await runtimeSources()).files)
        this.emitFile({ type: 'asset', fileName: `manor/${fileName}`, source });
      this.emitFile({ type: 'asset', fileName: 'manor/preload.json', source: await preloadSource() });
      this.emitFile({ type: 'asset', fileName: 'manor/garden-model.js', source: classicSource() });
      this.emitFile({ type: 'asset', fileName: 'manor/index.html', source: await documentSource() });
    },
  };
}
