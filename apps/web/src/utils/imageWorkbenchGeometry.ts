export type ImageQuarterTurn = 0 | 1 | 2 | 3;
export type ImageCropCorner = 'nw' | 'ne' | 'sw' | 'se';

export interface ImageCrop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ImageEdit {
  turns: ImageQuarterTurn;
  crop: ImageCrop;
}

export function fullImageEdit(): ImageEdit {
  return { turns: 0, crop: { left: 0, top: 0, right: 1, bottom: 1 } };
}

export function hasImageEdit({ turns, crop }: ImageEdit) {
  return turns !== 0 || crop.left !== 0 || crop.top !== 0 || crop.right !== 1 || crop.bottom !== 1;
}

export function rotateImageEdit(edit: ImageEdit, direction: -1 | 1): ImageEdit {
  const { left, top, right, bottom } = edit.crop;
  const turns = ((edit.turns + direction + 4) % 4) as ImageQuarterTurn;
  const crop =
    direction === 1
      ? { left: 1 - bottom, top: left, right: 1 - top, bottom: right }
      : { left: top, top: 1 - right, right: bottom, bottom: 1 - left };
  return { turns, crop };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function moveImageCrop(crop: ImageCrop, dx: number, dy: number): ImageCrop {
  const x = clamp(dx, -crop.left, 1 - crop.right);
  const y = clamp(dy, -crop.top, 1 - crop.bottom);
  return { left: crop.left + x, top: crop.top + y, right: crop.right + x, bottom: crop.bottom + y };
}

export function resizeImageCrop(crop: ImageCrop, corner: ImageCropCorner, dx: number, dy: number): ImageCrop {
  const changed = { ...crop };
  const minWidth = Math.min(0.025, crop.right - crop.left);
  const minHeight = Math.min(0.025, crop.bottom - crop.top);
  if (corner.endsWith('w')) changed.left = clamp(crop.left + dx, 0, crop.right - minWidth);
  else changed.right = clamp(crop.right + dx, crop.left + minWidth, 1);
  if (corner.startsWith('n')) changed.top = clamp(crop.top + dy, 0, crop.bottom - minHeight);
  else changed.bottom = clamp(crop.bottom + dy, crop.top + minHeight, 1);
  return changed;
}

export function orientedImageSize(width: number, height: number, turns: ImageQuarterTurn) {
  return turns % 2 ? { width: height, height: width } : { width, height };
}

export function imageCropPixels(width: number, height: number, edit: ImageEdit) {
  const oriented = orientedImageSize(width, height, edit.turns);
  const x = clamp(Math.round(edit.crop.left * oriented.width), 0, oriented.width - 1);
  const y = clamp(Math.round(edit.crop.top * oriented.height), 0, oriented.height - 1);
  return {
    x,
    y,
    width: clamp(Math.round(edit.crop.right * oriented.width) - x, 1, oriented.width - x),
    height: clamp(Math.round(edit.crop.bottom * oriented.height) - y, 1, oriented.height - y),
  };
}

export function drawEditedImage(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  edit: ImageEdit,
  outputWidth: number,
  outputHeight: number,
) {
  const crop = imageCropPixels(width, height, edit);
  context.save();
  context.scale(outputWidth / crop.width, outputHeight / crop.height);
  context.translate(-crop.x, -crop.y);
  if (edit.turns === 1 || edit.turns === 2) context.translate(edit.turns === 1 ? height : width, 0);
  if (edit.turns === 2 || edit.turns === 3) context.translate(0, edit.turns === 2 ? height : width);
  context.rotate((edit.turns * Math.PI) / 2);
  context.drawImage(source, 0, 0, width, height);
  context.restore();
}
