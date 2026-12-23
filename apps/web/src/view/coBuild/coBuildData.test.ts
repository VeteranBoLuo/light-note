import { describe, expect, it } from 'vitest';
import type { FeatureBoardItem, FeatureRequestDetail, FeatureRequestUpdate } from '@/api/featureRequestApi';
import {
  buildConversation,
  buildSteps,
  earlierMessageCount,
  groupByMonth,
  isOpenRequest,
  LEGACY_REPLY_ID,
  plainText,
  requestStatus,
  splitMonths,
} from './coBuildData';

const update = (id: string, input: Partial<FeatureRequestUpdate>): FeatureRequestUpdate => ({
  id,
  type: 'status_change',
  actorType: 'developer',
  createTime: '2026-12-01 10:00:00',
  ...input,
});
const detail = (input: Partial<FeatureRequestDetail> = {}): FeatureRequestDetail => ({
  id: 'a',
  title: '建议',
  content: '正文',
  category: 'note',
  sourceType: 'user',
  showIdentity: true,
  moderationStatus: 'published',
  progressStatus: 'evaluating',
  voteCount: 1,
  createTime: '2026-11-02 10:00:00',
  updateTime: '2026-12-08 10:00:00',
  viewerIsOwner: false,
  viewerVoted: false,
  updates: [],
  sceneNotes: [],
  ...input,
});
const released = (id: string, releasedAt: string) => ({ id, releasedAt }) as FeatureBoardItem;
const stepsOf = (input: Partial<FeatureRequestDetail>) =>
  buildSteps(detail(input)).map(({ key, state }) => `${key}:${state}`);

describe('建议状态', () => {
  it('公开后看进度，公开前或撤下后看审核结果', () => {
    expect(requestStatus({ moderationStatus: 'published', progressStatus: 'planned' })).toBe('planned');
    expect(requestStatus({ moderationStatus: 'pending_review', progressStatus: 'evaluating' })).toBe('pending_review');
    expect(requestStatus({ moderationStatus: 'hidden', progressStatus: 'released' })).toBe('hidden');
  });

  it('只有公开且还没有结果的建议可以投票和补充场景', () => {
    expect(isOpenRequest({ moderationStatus: 'published', progressStatus: 'in_progress' })).toBe(true);
    expect(isOpenRequest({ moderationStatus: 'published', progressStatus: 'released' })).toBe(false);
    expect(isOpenRequest({ moderationStatus: 'published', progressStatus: 'declined' })).toBe(false);
    expect(isOpenRequest({ moderationStatus: 'pending_review', progressStatus: 'evaluating' })).toBe(false);
  });
});

describe('列表摘要', () => {
  it('去掉 Markdown 标记，换行接成一段', () => {
    expect(plainText('## 希望做到\n\n- **PDF** 按正文搜索；\n- 见[说明](https://a.test/b)')).toBe(
      '希望做到 PDF 按正文搜索；见说明',
    );
    expect(plainText('1. 第一步\n2、第二步\n> 引用\n`代码`')).toBe('第一步 第二步 引用 代码');
  });

  it('保留正文里的数字，空内容不报错', () => {
    expect(plainText('2.0 版本里提到\n3 个场景')).toBe('2.0 版本里提到 3 个场景');
    expect(plainText(null)).toBe('');
  });
});

describe('已上线时间线', () => {
  const now = new Date('2027-01-05T10:00:00');
  const groups = groupByMonth(
    [
      released('a', '2027-01-02 10:00:00'),
      released('b', '2026-12-20 10:00:00'),
      released('c', '2026-12-01 10:00:00'),
      released('d', '2026-10-09 10:00:00'),
    ],
    now,
  );

  it('按月分组，跨到往年时只在第一组带上年份', () => {
    expect(groups.map((group) => [group.items.length, group.withYear])).toEqual([
      [1, false],
      [2, true],
      [1, false],
    ]);
  });

  it('同一个月被收起一部分时，后一段不重复显示月份', () => {
    const [recent, earlier] = splitMonths(groups, 2);
    expect(recent.flatMap((group) => group.items.map((item) => item.id))).toEqual(['a', 'b']);
    expect(earlier.map((group) => [group.items.map((item) => item.id), Boolean(group.continued)])).toEqual([
      [['c'], true],
      [['d'], false],
    ]);
    expect(splitMonths(groups, Infinity)[1]).toEqual([]);
  });
});

describe('进度', () => {
  it('等待审核时，四个阶段都还没到', () => {
    expect(stepsOf({ moderationStatus: 'pending_review' })).toEqual([
      'submitted:done',
      'pending_review:current',
      'evaluating:upcoming',
      'planned:upcoming',
      'in_progress:upcoming',
      'released:upcoming',
    ]);
  });

  it('跳过的阶段不显示成走过，官方规划从发布算起', () => {
    expect(
      stepsOf({
        sourceType: 'official',
        progressStatus: 'released',
        updates: [update('u1', { toStatus: 'planned' }), update('u2', { type: 'release', toStatus: 'released' })],
      }),
    ).toEqual(['planPublished:done', 'planned:done', 'released:released']);
  });

  it('没有上线记录时用上线时间，走过的阶段可以按记录删除', () => {
    const steps = buildSteps(
      detail({
        progressStatus: 'released',
        releasedAt: '2026-12-05 10:00:00',
        updates: [update('u1', { toStatus: 'evaluating' })],
      }),
    );
    expect(steps.map((step) => step.updateId)).toEqual([undefined, 'u1', undefined]);
    expect(steps[2].time).toBe('2026-12-05 10:00:00');
  });

  it('暂不考虑、合并和隐藏后停在当时的位置，之前的阶段按发生先后排', () => {
    const updates = [
      update('u1', { toStatus: 'planned', createTime: '2026-11-05 10:00:00' }),
      update('u2', { toStatus: 'evaluating', createTime: '2026-11-20 10:00:00' }),
    ];
    expect(
      stepsOf({ progressStatus: 'declined', updates: [...updates, update('u3', { toStatus: 'declined' })] }),
    ).toEqual(['submitted:done', 'planned:done', 'evaluating:done', 'declined:stopped']);
    expect(stepsOf({ moderationStatus: 'merged' })).toEqual(['submitted:done', 'merged:stopped']);
    expect(stepsOf({ moderationStatus: 'hidden' })).toEqual(['submitted:done', 'hidden:stopped']);
  });
});

describe('答复与补充', () => {
  it('按时间排成一段对话，同一段话不重复显示', () => {
    const messages = buildConversation(
      detail({
        developerReply: '会先做带文字的 PDF',
        updates: [
          update('m1', { type: 'moderation', content: '欢迎补充场景' }),
          update('s1', { type: 'submitter_addition', actorType: 'submitter', content: '扫描件也需要' }),
          update('r1', { type: 'developer_reply', content: '会先做带文字的 PDF' }),
          update('x1', { toStatus: 'planned', content: '' }),
        ],
      }),
    );
    expect(messages.map(({ id, from }) => [id, from])).toEqual([
      ['m1', 'developer'],
      ['s1', 'submitter'],
      ['r1', 'developer'],
    ]);
  });

  it('早期答复没有记录时仍然显示，但不带时间', () => {
    expect(buildConversation(detail({ developerReply: '已上线' }))).toEqual([
      { id: LEGACY_REPLY_ID, from: 'developer', content: '已上线' },
    ]);
  });

  it('只把最近一次开发者答复之前的往来收起', () => {
    const message = (from: 'developer' | 'submitter') => ({ id: from, from, content: '内容' });
    expect(earlierMessageCount([])).toBe(0);
    expect(earlierMessageCount([message('submitter')])).toBe(0);
    expect(earlierMessageCount([message('developer'), message('submitter'), message('developer')])).toBe(2);
    expect(earlierMessageCount([message('developer'), message('developer'), message('submitter')])).toBe(1);
  });
});
