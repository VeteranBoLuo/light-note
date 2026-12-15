import { effectScope, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSearchIdentity } from '@/api/searchCache';
import { useTodoRecommendations } from './useTodoRecommendations';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock('@/api/aiSkillApi', () => ({
  createAiSkillRequest: (request: unknown) => request,
  executeAiSkill: execute,
}));

function pendingResult() {
  let finish!: (id: string) => void;
  const promise = new Promise((resolve) => {
    finish = (id) =>
      resolve({
        result: { kind: 'field_suggestions', items: [{ id, type: 'file', title: id, kind: 'fileName', evidence: id }] },
      });
  });
  return { promise, finish };
}

describe('待办推荐的草稿状态', () => {
  beforeEach(() => execute.mockReset());
  it('相同内容共享进行中的请求，标题和说明变更按需加载，旧请求晚到不会替换新内容', async () => {
    const scope = effectScope();
    try {
      const title = ref(' 远山  报价 '),
        description = ref('');
      const picker = scope.run(() => useTodoRecommendations(title, description))!;
      const first = pendingResult(),
        second = pendingResult();
      execute.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      const firstLoad = picker.load();
      title.value = '远山 报价';
      await picker.load();
      expect(execute).toHaveBeenCalledTimes(1);
      description.value = '核对运费';
      expect(picker.stale.value).toBe(true);
      expect(picker.current.value).toBeUndefined();
      expect(execute).toHaveBeenCalledTimes(1);
      const latest = picker.load();
      second.finish('运费');
      await latest;
      first.finish('旧报价');
      await firstLoad;
      expect(picker.current.value?.rows?.[0].id).toBe('运费');
      const revalidate = pendingResult();
      execute.mockReturnValueOnce(revalidate.promise);
      const reopen = picker.load();
      expect(picker.current.value?.rows?.[0].id).toBe('运费');
      revalidate.finish('运费');
      await reopen;
      title.value = '准备采购';
      expect(picker.stale.value).toBe(true);
      expect(execute).toHaveBeenCalledTimes(3);
    } finally {
      scope.stop();
    }
  });
  it('空白草稿跳过请求，切换账户后丢弃原账户的在途响应', async () => {
    const scope = effectScope();
    try {
      const title = ref(''),
        description = ref(' ');
      const picker = scope.run(() => useTodoRecommendations(title, description))!;
      await picker.load();
      expect(execute).not.toHaveBeenCalled();
      title.value = '采购';
      const pending = pendingResult();
      execute.mockReturnValueOnce(pending.promise);
      const request = picker.load();
      resetSearchIdentity();
      pending.finish('原账户的文件');
      await request;
      expect(picker.current.value).toBeUndefined();
    } finally {
      scope.stop();
    }
  });
});
