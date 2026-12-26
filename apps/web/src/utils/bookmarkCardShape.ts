import { personalDeskOwner } from './deskHistory';
import type { ResourceReadIdentity } from './resourceReadScope';

/** 书签卡片的版面，供下次加载占位使用。只有数量和开关，不含书签内容。tags 是每个标签约几个汉字宽。 */
export type BookmarkCardShape = { lines: number; tags: number[]; archive: boolean; pin: boolean };

/** 没有记录时预留的常见样子，也是游客和代管视图的占位。 */
export const DEFAULT_CARD_SHAPE: BookmarkCardShape = { lines: 2, tags: [4], archive: true, pin: false };

const shapeKey = (owner: string) => 'bookmark:cards:' + owner;
const count = (value: unknown, max: number) =>
  Number.isInteger(value) ? Math.min(Math.max(value as number, 0), max) : 0;

/** 标签宽度折算成汉字个数，让占位标签在相同的位置换行。 */
export function tagShape(name = '') {
  return Math.max(1, Math.round([...name].reduce((width, char) => width + (char > '\u00ff' ? 1 : 0.6), 0)));
}

export function readCardShapes(user: ResourceReadIdentity): BookmarkCardShape[] {
  const owner = personalDeskOwner(user);
  try {
    const saved = (owner && JSON.parse(localStorage.getItem(shapeKey(owner)) || '[]')) || [];
    return saved.map((shape: Partial<BookmarkCardShape>) => ({
      lines: count(shape.lines, 3),
      tags: Array.isArray(shape.tags) ? shape.tags.slice(0, 12).map((width) => count(width, 9)) : [],
      archive: shape.archive === true,
      pin: shape.pin === true,
    }));
  } catch {
    // 记录损坏或存储不可用时使用常见样子。
    return [];
  }
}

export function saveCardShapes(user: ResourceReadIdentity, shapes: BookmarkCardShape[]) {
  const owner = personalDeskOwner(user);
  if (!owner) return;
  try {
    localStorage.setItem(shapeKey(owner), JSON.stringify(shapes));
  } catch {
    // 存储不可用时，下次仍用常见样子。
  }
}
