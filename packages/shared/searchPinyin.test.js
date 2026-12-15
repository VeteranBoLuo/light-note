import { describe, expect, it } from 'vitest';
import { matchPinyin, searchNameFields, withSearchName } from './searchPinyin.js';

describe('resource name search', () => {
  it.each([
    ['jq', 3],
    ['jql', 4],
    ['jue', 2],
    ['juequling', 4],
  ])('maps %s back to the original title', (query, end) => {
    expect(matchPinyin('《绝区零内鬼吧》', query)).toMatchObject({ start: 1, end });
  });
  it('uses contextual readings and preserves ASCII and digits', () => {
    expect(searchNameFields('重庆银行')).toEqual({ search_pinyin: 'chongqingyinhang', search_initials: 'cqyh' });
    expect(matchPinyin('CS2音效', 'cs2yx')).toMatchObject({ start: 0, end: 5 });
    expect(matchPinyin('绝区零内鬼吧', 'jqll')).toBeNull();
    expect(matchPinyin('绝区零', 'j')).toBeNull();
    expect(matchPinyin('游戏攻略：绝区零', 'jql')).toBeNull();
    expect(matchPinyin('绝区零', '%_')).toBeNull();
  });
  it('keeps derived keys out of a patch without the source name', () => {
    expect(withSearchName({ description: 'a', search_initials: 'forged' }, 'name')).toEqual({ description: 'a' });
  });
});
