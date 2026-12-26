import { afterEach, expect, it } from 'vitest';
import { readCardShapes, saveCardShapes, tagShape } from './bookmarkCardShape';

const user = { id: 'u1', role: 'user' };
const shape = { lines: 3, tags: [2, 4], archive: true, pin: false };

afterEach(() => localStorage.clear());

it('按账号保存，其他账号和游客读不到', () => {
  saveCardShapes(user, [shape]);
  expect(readCardShapes(user)).toEqual([shape]);
  expect(readCardShapes({ ...user, id: 'u2' })).toEqual([]);
  saveCardShapes({ id: 'v', role: 'visitor' }, [shape]);
  expect(readCardShapes({ id: 'v', role: 'visitor' })).toEqual([]);
  expect(localStorage).toHaveLength(1);
});

it('记录损坏时不影响加载，数值限制在卡片能显示的范围', () => {
  saveCardShapes(user, [{ ...shape, lines: 99, tags: [99, -1] }]);
  expect(readCardShapes(user)[0]).toMatchObject({ lines: 3, tags: [9, 0] });
  const key = localStorage.key(0)!;
  for (const broken of ['{', '{}', '[null]', 'null']) {
    localStorage.setItem(key, broken);
    expect(readCardShapes(user)).toEqual([]);
  }
});

it('标签按汉字个数折算宽度，英文约占六成', () => {
  expect([tagShape('开发工具'), tagShape('NodeJs'), tagShape('AI'), tagShape()]).toEqual([4, 4, 1, 1]);
});
