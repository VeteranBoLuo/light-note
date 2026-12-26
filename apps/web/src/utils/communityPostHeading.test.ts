import { expect, it } from 'vitest';
import { communityPostHeading } from './communityPostHeading';

it('keeps the title and falls back to the opening of the body', () => {
  expect(communityPostHeading({ title: ' 整理书签 ', body: '正文' })).toBe('整理书签');
  expect(communityPostHeading({ title: '', body: '## 小标题\n\n- **先** 看 [说明](https://example.com)\n' })).toBe(
    '小标题 先 看 说明',
  );
  expect(communityPostHeading({ title: '', body: '一二三四五六' }, 4)).toBe('一二三四…');
  expect(communityPostHeading({})).toBe('');
});
