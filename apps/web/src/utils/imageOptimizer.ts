import {
  TOOLBOX_IMAGE_MAX_BYTES,
  TOOLBOX_IMAGE_MAX_FILES,
  TOOLBOX_IMAGE_TYPES,
} from '@lightnote/shared/toolbox-protocol';
import { drawEditedImage, hasImageEdit, imageCropPixels, type ImageEdit } from './imageWorkbenchGeometry';
import { optimizePngLosslessly } from './pngLosslessOptimizer';
import { safeDownloadBaseName } from '@/utils/toolboxLocal';

export const IMAGE_OPTIMIZER_MAX_FILES = TOOLBOX_IMAGE_MAX_FILES;
export const IMAGE_OPTIMIZER_MAX_BYTES = TOOLBOX_IMAGE_MAX_BYTES;
export const IMAGE_OPTIMIZER_MAX_OUTPUT_PIXELS = 24_000_000;
export type ImageOutputFormat = (typeof TOOLBOX_IMAGE_TYPES)[number];

export interface ImageOptimizerOptions {
  format: ImageOutputFormat;
  quality: number;
  maxDimension: number | null;
  targetBytes?: number | null;
  edit?: ImageEdit;
  keepOriginalIfNotSmaller?: boolean;
  optimizePngOutput?: boolean;
}

export interface OptimizedImage {
  fileName: string;
  originalName: string;
  originalSize: number;
  outputSize: number;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  blob: Blob;
  previewUrl: string;
  keptOriginal?: boolean;
  targetBytes?: number;
  targetMet?: boolean;
}

export class ImageOptimizerError extends Error {
  constructor(
    public readonly code:
      'INVALID_TYPE' | 'ANIMATED' | 'TOO_MANY' | 'TOO_LARGE' | 'TOO_MANY_PIXELS' | 'DECODE_FAILED' | 'ENCODE_FAILED',
  ) {
    super(code);
    this.name = 'ImageOptimizerError';
  }
}

const ACCEPTED_IMAGE_TYPES = new Set<string>(TOOLBOX_IMAGE_TYPES);

export function inferredImageType(file: Pick<File, 'name' | 'type'>) {
  const declared = String(file.type || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (declared) return declared;
  const extension = file.name.toLowerCase().split('.').pop();
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  return '';
}

export function validateImageFiles(files: File[]) {
  if (files.length > IMAGE_OPTIMIZER_MAX_FILES) throw new ImageOptimizerError('TOO_MANY');
  if (files.some((file) => !ACCEPTED_IMAGE_TYPES.has(inferredImageType(file)))) {
    throw new ImageOptimizerError('INVALID_TYPE');
  }
  if (files.reduce((sum, file) => sum + file.size, 0) > IMAGE_OPTIMIZER_MAX_BYTES) {
    throw new ImageOptimizerError('TOO_LARGE');
  }
}

function extensionFor(format: ImageOutputFormat) {
  if (format === 'image/jpeg') return 'jpg';
  if (format === 'image/png') return 'png';
  return 'webp';
}

async function decodeImage(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Safari / old WebView fall through to HTMLImageElement.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => undefined };
  } catch {
    throw new ImageOptimizerError('DECODE_FAILED');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Inspect the animation markers before opening a static-image workbench entry. */
export async function inspectWorkbenchImage(file: File) {
  validateImageFiles([file]);
  const type = inferredImageType(file);
  const header = new DataView(await file.slice(0, 24).arrayBuffer());
  const png = header.byteLength >= 8 && header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a;
  const webp = header.byteLength >= 12 && header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x57454250;
  const jpg = header.byteLength >= 3 && header.getUint16(0) === 0xffd8 && header.getUint8(2) === 0xff;
  if ((type === 'image/png' && !png) || (type === 'image/webp' && !webp) || (type === 'image/jpeg' && !jpg)) {
    throw new ImageOptimizerError('INVALID_TYPE');
  }
  if (
    type === 'image/webp' &&
    header.byteLength >= 21 &&
    header.getUint32(12) === 0x56503858 &&
    header.getUint8(20) & 2
  ) {
    throw new ImageOptimizerError('ANIMATED');
  }
  if (png) {
    // An APNG declares acTL before the first image chunk. Reading only headers avoids copying large JPEG/PNG data.
    let offset = 8;
    for (let chunks = 0; offset + 12 <= file.size; chunks++) {
      if (chunks >= 1_024) throw new ImageOptimizerError('DECODE_FAILED');
      const chunk = new DataView(await file.slice(offset, offset + 8).arrayBuffer());
      const kind = chunk.getUint32(4);
      if (kind === 0x6163544c) throw new ImageOptimizerError('ANIMATED');
      if (kind === 0x49444154 || kind === 0x49454e44) break;
      offset += 12 + chunk.getUint32(0);
    }
  }
  const decoded = await decodeImage(file);
  decoded.close();
  return { width: decoded.width, height: decoded.height };
}

function canvasToBlob(canvas: HTMLCanvasElement, format: ImageOutputFormat, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob?.type === format) resolve(blob);
        else reject(new ImageOptimizerError('ENCODE_FAILED'));
      },
      format,
      format === 'image/png' ? undefined : Math.min(1, Math.max(0.1, quality)),
    );
  });
}

export async function optimizeImage(file: File, options: ImageOptimizerOptions): Promise<OptimizedImage> {
  validateImageFiles([file]);
  const decoded = await decodeImage(file);
  try {
    const targetBytes =
      Number.isFinite(options.targetBytes) && Number(options.targetBytes) > 0
        ? Math.floor(Number(options.targetBytes))
        : 0;
    const edit = options.edit && hasImageEdit(options.edit) ? options.edit : null;
    const sourceSize = edit ? imageCropPixels(decoded.width, decoded.height, edit) : decoded;
    if (
      !options.maxDimension &&
      !targetBytes &&
      sourceSize.width * sourceSize.height > IMAGE_OPTIMIZER_MAX_OUTPUT_PIXELS
    ) {
      throw new ImageOptimizerError('TOO_MANY_PIXELS');
    }
    const limit = options.maxDimension && options.maxDimension > 0 ? options.maxDimension : Infinity;
    const dimensionRatio = limit / Math.max(sourceSize.width, sourceSize.height);
    const pixelRatio = Math.sqrt(IMAGE_OPTIMIZER_MAX_OUTPUT_PIXELS / Math.max(1, decoded.width * decoded.height));
    const ratio = Math.min(1, dimensionRatio, pixelRatio);
    let width = Math.max(1, Math.floor(sourceSize.width * ratio));
    let height = Math.max(1, Math.floor(sourceSize.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: options.format !== 'image/jpeg' });
    if (!context) throw new ImageOptimizerError('ENCODE_FAILED');
    const draw = () => {
      canvas.width = width;
      canvas.height = height;
      if (options.format === 'image/jpeg') {
        context.fillStyle = '#fff';
        context.fillRect(0, 0, width, height);
      }
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      if (edit) drawEditedImage(context, decoded.source, decoded.width, decoded.height, edit, width, height);
      else context.drawImage(decoded.source, 0, 0, width, height);
    };
    draw();
    let quality = Math.min(1, Math.max(0.1, options.quality));
    let blob = await canvasToBlob(canvas, options.format, quality);
    if (options.format === 'image/png' && options.optimizePngOutput) blob = await optimizePngLosslessly(blob);
    if (targetBytes && blob.size > targetBytes && options.format !== 'image/png') {
      let low = Math.min(0.35, quality),
        high = quality;
      quality = low;
      blob = await canvasToBlob(canvas, options.format, low);
      if (blob.size <= targetBytes) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const candidateQuality = (low + high) / 2;
          const candidate = await canvasToBlob(canvas, options.format, candidateQuality);
          if (candidate.size <= targetBytes) {
            low = candidateQuality;
            quality = candidateQuality;
            blob = candidate;
          } else high = candidateQuality;
        }
      }
    }
    // Bounded attempts; report a missed target instead of claiming a guaranteed size.
    for (
      let attempt = 0;
      targetBytes && blob.size > targetBytes && attempt < 4 && Math.max(width, height) > 32;
      attempt++
    ) {
      const shrink = Math.max(0.5, Math.min(0.9, Math.sqrt(targetBytes / blob.size) * 0.95));
      width = Math.max(1, Math.floor(width * shrink));
      height = Math.max(1, Math.floor(height * shrink));
      draw();
      blob = await canvasToBlob(canvas, options.format, quality);
    }
    const keptOriginal =
      options.keepOriginalIfNotSmaller &&
      !edit &&
      options.format === inferredImageType(file) &&
      width === decoded.width &&
      height === decoded.height &&
      blob.size >= file.size;
    if (keptOriginal) blob = file;
    const fileBase = safeDownloadBaseName(file.name);
    return {
      fileName: `${fileBase}${keptOriginal ? '' : '-optimized'}.${extensionFor(options.format)}`,
      originalName: file.name,
      originalSize: file.size,
      outputSize: blob.size,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      width,
      height,
      blob,
      previewUrl: URL.createObjectURL(blob),
      ...(keptOriginal ? { keptOriginal } : {}),
      ...(targetBytes ? { targetBytes, targetMet: blob.size <= targetBytes } : {}),
    };
  } finally {
    decoded.close();
  }
}
