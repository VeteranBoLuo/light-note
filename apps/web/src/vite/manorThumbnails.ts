import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

type Sprite = { file: string; box: [number, number, number, number]; clip: string };
export type CatalogSources = {
  fish: { key: string; sprite?: Sprite }[];
  items: string[];
  sky?: { asset: string; rect: number[]; fade: number };
};

const base = 'knowledge-garden-v19/';
const cols = 7, rows = 2, width = 240, height = 144;
const sheetSize = cols * rows;

// Following collection order lets the visible page download a few
// small sheets and never the full-resolution source atlases or their SVG paths.
export async function manorThumbnails(root: URL, sources: CatalogSources) {
  const { createCanvas, loadImage, Path2D } = await import('@napi-rs/canvas');
  const files = new Map<string, Buffer>();
  const save = (name: string, bytes: Buffer) => {
    const revision = parseInt(createHash('sha256').update(bytes).digest('hex').slice(0, 12), 16);
    const url = base + 'thumbs/' + name + '-r' + revision + '.webp';
    files.set(url, bytes);
    return url;
  };
  // Both tab pictures must come from a sheet already used by the first
  // viewport. Display order itself is still controlled by the game model.
  const tabIcons = new Set(['clown', 'purplejelly']);
  const fishOrder = [...sources.fish].sort((a, b) => Number(tabIcons.has(b.key)) - Number(tabIcons.has(a.key)));
  const sheets: string[] = [];
  const fish: Record<string, number> = {};
  const items: Record<string, string> = {};
  const atlases = new Map<string, Awaited<ReturnType<typeof loadImage>>>();
  for (let start = 0; start < fishOrder.length; start += sheetSize) {
    const canvas = createCanvas(width * cols, height * rows * 2);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    for (const [i, { key, sprite }] of fishOrder.slice(start, start + sheetSize).entries()) {
      fish[key] = start + i;
      const file = sprite?.file || 'creature-' + key + '.webp';
      const image = atlases.get(file) || await loadImage(readFileSync(new URL(base + file, root)));
      if (sprite) atlases.set(file, image);
      const [x, y, w, h] = sprite?.box || [0, 0, image.width, image.height];
      // Leave a transparent gutter so fractional scaling never samples a neighbour.
      const scale = Math.min((width - 2) / w, (height - 2) / h);
      ctx.save();
      ctx.translate((i % cols + .5) * width, (Math.floor(i / cols) + .5) * height);
      ctx.scale(scale, scale);
      ctx.translate(-x - w / 2, -y - h / 2);
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      if (sprite) ctx.clip(new Path2D(sprite.clip));
      ctx.drawImage(image, 0, 0, sprite ? 1536 : image.width, sprite ? 1024 : image.height);
      ctx.restore();
    }
    // Match fishCutoutFilter, including the flattened alpha inside jellyfish.
    // The lower half has the same cell coordinates with no internal detail.
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height / 2);
    const rgba = pixels.data;
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = (rgba[i] - 15.3) * 1.06383;
    ctx.putImageData(pixels, 0, 0);
    for (let i = 0; i < rgba.length; i += 4) {
      if (!rgba[i + 3]) continue;
      rgba[i] = 135; rgba[i + 1] = 161; rgba[i + 2] = 153; rgba[i + 3] = 166;
    }
    ctx.putImageData(pixels, 0, canvas.height / 2);
    sheets.push(save('fish-' + sheets.length, await canvas.encode('webp', 84)));
  }
  // The empty-bed cursor uses up to 72 source pixels at 2x. Keep its small source
  // separate from the full-size gift bag used by inventory details.
  const seedBag = base + 'farm/seed-basic-gift.webp';
  for (const file of new Set([...sources.items, seedBag])) {
    const original = readFileSync(new URL(file, root));
    const image = await loadImage(original);
    const ratio = (file === seedBag ? 96 : 224) / Math.max(image.width, image.height);
    if (ratio >= 1) continue;
    const canvas = createCanvas(Math.round(image.width * ratio), Math.round(image.height * ratio));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const bytes = await canvas.encode('webp', 84);
    if (bytes.length < original.length) items[file] = save('item-' + Object.keys(items).length, bytes);
  }
  // The opaque scene covers the lower part of the sky. Keep the entire
  // extension, the fade and a sampling gutter. A taller stage stretches
  // the extension upwards, so it never needs more source rows below it.
  let sky: { src: string; ratio: number } | undefined;
  if (sources.sky) {
    const { asset, rect: [, y, , h], fade } = sources.sky;
    const original = readFileSync(new URL(base + asset, root));
    const image = await loadImage(original);
    const rows = Math.ceil(image.height * (fade - y) / h) + 4;
    if (rows > 0 && rows < image.height) {
      const strip = createCanvas(image.width, rows);
      strip.getContext('2d').drawImage(image, 0, 0);
      const bytes = await strip.encode('webp', 100); // lossless
      if (bytes.length < original.length) sky = { src: save('sky', bytes), ratio: rows / image.height };
    }
  }
  return { files, index: { fish, sheets, items, cols, rows, width, height, sky } };
}
