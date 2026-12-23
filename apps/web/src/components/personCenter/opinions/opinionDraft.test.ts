import { expect, it } from 'vitest';
import { claimOpinionDraft } from './opinionDraft';

it('草稿离开页面后保留，访客登录后带过去，换账号或退出后清空', () => {
  const draft = claimOpinionDraft('visitor', true);
  draft.content = '写到一半的反馈';
  expect(claimOpinionDraft('visitor', true).content).toBe('写到一半的反馈');
  expect(claimOpinionDraft('user-a', false).content).toBe('写到一半的反馈');
  expect(claimOpinionDraft('user-b', false).content).toBe('');
  draft.content = '账号 B 的反馈';
  expect(claimOpinionDraft('visitor', true).content).toBe('');
});
