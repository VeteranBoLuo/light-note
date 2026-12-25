import { describe, expect, it } from 'vitest';
import icon from '@/config/icon';
import { resourceActionMenu, toMobilePageActions } from './resourceActionMenu';

const t = (key: string) => key;
const shape = (items: ReturnType<typeof resourceActionMenu>) => items.map((item) => (item.divider ? '|' : item.key));

describe('resourceActionMenu', () => {
  it('按统一顺序分组，与传入顺序无关，单项分组并入上一组', () => {
    const items = resourceActionMenu(t, {
      trash: { key: 'delete' },
      export: true,
      share: true,
      createChild: true,
      ask: true,
      inbox: true,
      move: true,
      rename: true,
      pin: true,
    });
    expect(shape(items)).toEqual(['pin', 'rename', 'move', 'createChild', '|', 'ask', 'inbox', '|', 'share', 'export', '|', 'delete']);
    expect(items.at(-1)?.danger).toBe(true);
  });

  it('不显示值为 false 的操作，危险操作始终单独一组', () => {
    expect(shape(resourceActionMenu(t, { rename: true, move: false, attach: undefined, delete: true }))).toEqual([
      'rename',
      '|',
      'delete',
    ]);
    expect(resourceActionMenu(t, {})).toEqual([]);
  });

  it('已置顶和已加入待整理时显示相反操作，自定义名称优先', () => {
    const items = resourceActionMenu(t, {
      pin: { active: true, disabled: true },
      inbox: { active: true },
      createChild: { label: '新建子文件夹' },
    }).filter((item) => !item.divider);
    expect(items.map((item) => item.label)).toEqual(['common.unpin', '新建子文件夹', 'inbox.removeExisting']);
    expect(items[0]).toMatchObject({ icon: icon.contextMenu.unpin, disabled: true });
  });

  it('每个操作都有有效且互不相同的图标', () => {
    const items = resourceActionMenu(t, {
      rename: true, edit: true, tags: true, move: true, createChild: true, attach: true, import: true,
      ask: true, joinProject: true, inbox: true, history: true, archive: true, copyLink: true, share: true,
      export: true, download: true, trash: true,
    }).filter((item) => !item.divider);
    const icons = items.map((item) => item.icon);
    expect(icons.every((value) => Boolean(value) && value !== icon.nullImg)).toBe(true);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('手机抽屉把分隔线换成 dividerBefore', () => {
    const items = toMobilePageActions(resourceActionMenu(t, { rename: true, edit: true, delete: true }));
    expect(items.map((item) => [item.key, item.dividerBefore])).toEqual([
      ['rename', false],
      ['edit', false],
      ['delete', true],
    ]);
  });
});
