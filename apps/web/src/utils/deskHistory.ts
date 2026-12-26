import { onScopeDispose } from 'vue';
import type { TaggableResourceType } from './globalSearchTypes';
import type { ResourceReadIdentity } from './resourceReadScope';

export type DeskVisit = { key: string; at: number };
type DeskState = { pins: string[]; opened: DeskVisit[]; guideDismissed?: boolean };

/** 账号上次打开工作台时的版面。只有数量和开关，不含资料内容，供下次首屏预留位置。 */
export type DeskShape = { rows: number; todos: number; tags: boolean; starter: boolean; member: boolean };

const storageKey = (owner: string) => 'workbench:desk:' + owner;
const shapeKey = (owner: string) => 'workbench:shape:' + owner;
const validKey = (key: unknown): key is string =>
  typeof key === 'string' && /^(bookmark|note|file)-[\w-]{1,64}$/.test(key);
const visitLimit = 12;

export function deskOwnerKey(user: ResourceReadIdentity) {
  return [
    user.id || 'visitor',
    user.role || '',
    user.adminContext?.subjectUserId || '',
    user.adminContext?.mode || '',
  ].join('|');
}

export function personalDeskOwner(user: ResourceReadIdentity) {
  return user.id && user.role !== 'visitor' && !user.visitorWorkspace && !user.adminContext ? deskOwnerKey(user) : '';
}

export function readDesk(owner: string): DeskState {
  if (!owner) return { pins: [], opened: [] };
  try {
    const data = JSON.parse(localStorage.getItem(storageKey(owner)) || '{}');
    return {
      ...(data.guideDismissed === true ? { guideDismissed: true } : {}),
      pins: Array.isArray(data.pins) ? data.pins.filter(validKey).slice(0, 3) : [],
      opened: Array.isArray(data.opened)
        ? data.opened
            .filter((entry: DeskVisit) => validKey(entry?.key) && Number.isFinite(entry.at))
            .map(({ key, at }: DeskVisit) => ({ key, at }))
            .slice(0, visitLimit)
        : [],
    };
  } catch {
    return { pins: [], opened: [] };
  }
}

function writeDesk(owner: string, state: DeskState) {
  const key = storageKey(owner);
  localStorage.setItem(key, JSON.stringify(state));
  // storage 只通知其他标签页，当前页面的工作台和查找首页也需要同步。
  window.dispatchEvent(new CustomEvent('light-note-desk-change', { detail: key }));
}

function savedDeskShape(user: ResourceReadIdentity): Partial<DeskShape> {
  const owner = personalDeskOwner(user);
  try {
    return (owner && JSON.parse(localStorage.getItem(shapeKey(owner)) || 'null')) || {};
  } catch {
    // 记录损坏或存储不可用时使用默认版面。
    return {};
  }
}

/** 这个账号存过自己的资料，且本机工作台已经确认过。没打开过工作台时按没有处理。 */
export function hasOwnDeskContent(user: ResourceReadIdentity) {
  return savedDeskShape(user).starter === false;
}

/** 没有记录时按新账号自带示例资料的样子预留，这也是游客和代管视图的默认版面。 */
export function readDeskShape(user: ResourceReadIdentity): DeskShape {
  const saved = savedDeskShape(user);
  const count = (value: unknown, fallback: number) => (Number.isInteger(value) ? Math.max(0, value as number) : fallback);
  return {
    rows: count(saved.rows, Infinity),
    todos: count(saved.todos, Infinity),
    tags: saved.tags !== false,
    starter: saved.starter === true,
    member: saved.member === true,
  };
}

export function saveDeskShape(user: ResourceReadIdentity, shape: DeskShape) {
  const owner = personalDeskOwner(user);
  if (!owner) return;
  try {
    localStorage.setItem(shapeKey(owner), JSON.stringify(shape));
  } catch {
    // 存储不可用时，下次仍用默认版面。
  }
}

export function saveDeskPins(user: ResourceReadIdentity, pins: string[]) {
  const owner = personalDeskOwner(user);
  if (owner) writeDesk(owner, { ...readDesk(owner), pins });
}

export function dismissDeskGuide(user: ResourceReadIdentity) {
  const owner = personalDeskOwner(user);
  if (owner) writeDesk(owner, { ...readDesk(owner), guideDismissed: true });
}

export function recordDeskVisit(user: ResourceReadIdentity, type: TaggableResourceType, id: string | number) {
  const owner = personalDeskOwner(user);
  const key = type + '-' + id;
  if (!owner || id == null || !validKey(key)) return;
  try {
    const desk = readDesk(owner);
    writeDesk(owner, {
      ...desk,
      opened: [{ key, at: Date.now() }, ...desk.opened.filter((entry) => entry.key !== key)].slice(0, visitLimit),
    });
  } catch {
    // 禁用存储或空间不足不能阻断资源打开。
  }
}

export function useDeskChanges(user: ResourceReadIdentity, update: (state: DeskState) => void) {
  function sync(key: string | null) {
    const owner = personalDeskOwner(user);
    if (owner && (key === null || key === storageKey(owner))) update(readDesk(owner));
  }
  const local = (event: Event) => sync((event as CustomEvent<string>).detail);
  const storage = (event: StorageEvent) => sync(event.key);
  const restore = (event: PageTransitionEvent) => {
    if (event.persisted) sync(null);
  };
  window.addEventListener('light-note-desk-change', local);
  window.addEventListener('storage', storage);
  window.addEventListener('pageshow', restore);
  onScopeDispose(() => {
    window.removeEventListener('light-note-desk-change', local);
    window.removeEventListener('storage', storage);
    window.removeEventListener('pageshow', restore);
  });
}
