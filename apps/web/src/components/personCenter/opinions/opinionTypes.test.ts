import { describe, expect, it } from 'vitest';
import { describeOpinionType, opinionStatus, parseOpinionImages, type OpinionRecord } from './opinionTypes';

const t = (key: string) => `T:${key}`;
const record = (value: Partial<OpinionRecord>) => ({ status: 'pending', ...value }) as OpinionRecord;

describe('反馈类型与状态', () => {
  it('新类型随界面语言显示，旧类型保留提交时的名称并沿用对应图标', () => {
    expect(describeOpinionType('遇到问题', t)).toMatchObject({
      key: 'bug',
      label: 'T:personCenter.opinions.kinds.bug',
    });
    expect(describeOpinionType('功能故障', t)).toMatchObject({ key: 'bug', label: '功能故障' });
    expect(describeOpinionType('Product Suggestion', t)).toMatchObject({ key: 'idea', label: 'Product Suggestion' });
    const other = describeOpinionType('其他问题', t);
    expect(other).toMatchObject({ key: 'ask', label: '其他问题' });
    expect(other.icon).toBeTruthy();
  });

  it('只有已回复且未查看的反馈标为新回复', () => {
    expect(opinionStatus(record({ status: 'pending', replyViewed: 0 }))).toBe('pending');
    expect(opinionStatus(record({ status: 'replied', replyViewed: 0 }))).toBe('new');
    expect(opinionStatus(record({ status: 'replied', replyViewed: 1 }))).toBe('replied');
    expect(opinionStatus(record({ status: 'viewed' }))).toBe('replied');
  });

  it('截图字段为空或损坏时按没有截图处理', () => {
    expect(parseOpinionImages(null)).toEqual([]);
    expect(parseOpinionImages('not-json')).toEqual([]);
    expect(parseOpinionImages('{"a":1}')).toEqual([]);
    expect(parseOpinionImages('["a",""]')).toEqual(['a']);
  });
});
